# Google Drive Integration

## Purpose

OAuth-based Google Drive/Docs integration for importing resumes from Google Docs, syncing generated PDFs to Drive, and managing the career corpus via linked documents.

## Entry Points

- `/integrations` route → `src/pages/IntegrationsPage.tsx`
- OAuth start → `supabase/functions/google-oauth-start/index.ts`
- OAuth callback → `supabase/functions/google-oauth-callback/index.ts`
- Token refresh → `supabase/functions/google-access-token/index.ts`

## Flow

### OAuth Connection
```
IntegrationsPage → "Connect Google Drive"
  → supabase.functions.invoke('google-oauth-start')
    → redirects to Google consent screen
      → Google callback → google-oauth-callback Edge Function
        → stores tokens in integrations table (credentials column)
          → redirects to /?connected=google
```

`google-oauth-callback` always redirects to the site root, not to `/integrations`. Success is `/?connected=google`. Failure is `/?error=<message>` with no `error_code` and no `error_description`. `classifyOAuthReturn` (`src/utils/auth-return.ts`) sends those to `/integrations`. A Supabase Auth failure uses the same `error` key and also sets `error_code`; that one stays on `/auth`. See `docs/features/authentication.md`.

### Google Doc Import
```
CorpusPage → import from Google Doc URL
  → services.resume.importGoogleDoc()
    → supabase.functions.invoke('resume-actions', { action: 'import_google_doc' })
      → google-doc-sync.ts → reads doc content via Drive API
        → stores as corpus resume
```

### PDF Sync to Drive
```
resume-actions { action: 'sync_drive' }
  → resume-pdf.ts (compile to PDF)
    → resume-drive.ts → resolveDriveFolderId() → uploadOrUpdateDrivePdf()
      → Google Drive API upload
```

> **Drive sync is manual, from the Resume workspace.** The job-search pipeline no longer
> contains an `Upload to Drive` node — it was removed from the seed in `5d682c32`. The
> `gdrive` node executor still exists (and self-skips unless `jobSearch.autoUploadDrive`
> is `true`), but the built-in graph does not use it, and `repairDefaultPipelineGraph`
> deletes leftover copies. See `src/utils/pipeline-repair.ts` → `RETIRED_SEED_SIGNATURES`.
>
> The pipeline's `gdocs` step (resume *import*) is unaffected and still runs first; note it
> is skipped for every run after the first in a batch, so the doc is fetched once per search.

## Important Files

- `src/pages/IntegrationsPage.tsx` — Integration management UI
- `supabase/functions/google-oauth-start/index.ts` — Initiates OAuth flow
- `supabase/functions/google-oauth-callback/index.ts` — Handles OAuth callback
- `supabase/functions/google-access-token/index.ts` — Token refresh endpoint
- `supabase/functions/_shared/google-drive.ts` — Drive API operations (upload, folder, file ID parsing)
- `supabase/functions/_shared/google-doc-sync.ts` — Google Docs content extraction
- `supabase/functions/_shared/credentials.ts` — OAuth token storage/retrieval, `GoogleAuthError`
- `supabase/functions/_shared/resume-drive.ts` — Resume-specific Drive operations
- `src/utils/google.ts` — Frontend Google Doc URL parsing
- `src/components/RequireGoogleDocGate.tsx` — UI gate for Google Doc connection

## Data Flow

- OAuth credentials stored in `integrations` table (encrypted `credentials` column).
- Access tokens refreshed via `google-access-token` Edge Function.
- Drive file IDs stored on resume records (`drive_file_id` column).
- `RequireGoogleDocGate` asks for a master resume only when settings have no Google Doc id and the corpus has no usable master. A saved `jobSearch.resumeFileId` is reused on login; the user is not asked to paste it again.

## External Dependencies

- Google OAuth 2.0
- Google Drive API v3
- Google Docs API v1

## Common Failure Points

- Token expiration → `GoogleAuthError` → user must reconnect
- Drive folder creation race conditions
- File ID parsing from various Google Doc URL formats
- Integration credentials column is protected — frontend uses `get_integrations_safe()` RPC

## Important Rules

- Credentials are NEVER exposed to the frontend (security invoker RPC pattern)
- Token refresh is handled server-side only
- `RequireGoogleDocGate` checks the corpus and `settings.jobSearch.resumeFileId` on app load. It does not check whether Google is connected.
- The `connected=google` query, and a bare `error` with no `error_code`, trigger `OAuthReturnRedirect` in `App.tsx`. Do not treat every `error` query as Drive — Supabase Auth failures include `error_code` and belong on `/auth` (`classifyOAuthReturn`).
