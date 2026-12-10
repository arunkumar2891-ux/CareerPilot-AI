# Authentication

## Purpose

User authentication and session management. Supports email/password, Google OAuth, and magic link sign-in via Supabase Auth.

Google sign-in and Google Drive connect both come back to `/`. They are different flows and must stay separate. See `src/utils/auth-return.ts`.

## Entry Points

- `/auth` route → `src/pages/AuthPage.tsx`
- App initialization → `src/App.tsx` (session restore + auth state listener)
- Return classification → `src/utils/auth-return.ts` (`classifyOAuthReturn`)
- Session kept when `profiles` cannot be read → `src/utils/auth-session.ts`

## Flow

```
AuthPage (sign-in/sign-up form)
  → useAuthStore (src/store/index.ts)
    → supabase.auth.signInWithPassword / signUp / signInWithOAuth / signInWithOtp
      → Supabase Auth
        → on success: services.user.profile()
          → if that read throws and a session exists: profileFromAuthUser()
```

Google sign-in does not pass `redirectTo`. The client default is the implicit flow (`flowType` is unset). Supabase sends the browser to Google, exchanges the code with the client secret stored on the Google provider, then redirects to the Site URL:

- Success: `/#access_token=…&refresh_token=…` (hash). Leave this URL alone so `detectSessionInUrl` can read it.
- Failure: `/?error=…&error_code=…&error_description=…` (query, sometimes the same fields in the hash).

Session restore on app load:

```
App.tsx useEffect
  → supabase.auth.getSession()
    → useAuthStore.refresh() → services.user.profile(), or the auth user
    → useNotificationStore.load()
```

`onAuthStateChange` runs profile reads in a `setTimeout(0)` so they do not hold the auth client's lock. A null session clears the user only when the event is `SIGNED_OUT` (`shouldClearAuthUser`). `INITIAL_SESSION` with no session is the logged-out startup state, not a sign-out.

After the session is in place, `AppLayout` runs `BootstrapService.ensure()`. That provisions the pipeline and reuses a master-resume Google Doc id already stored in settings. It does not ask the user to paste the id again. See `docs/features/google-drive-integration.md` and `AGENTS.md` → Master Resume Id Guardrails.

Protected routes use `<ProtectedRoute>` in `src/App.tsx`. `/auth` is public. A login page that already has a user navigates to `/`.

## Return URL

`OAuthReturnRedirect` calls `classifyOAuthReturn(pathname, search, hash)`.

| URL | Kind | Where it goes |
| --- | --- | --- |
| `/?connected=google` | Drive success | `/integrations?connected=google` |
| `/?error=<message>` and no `error_code` or `error_description` | Drive failure | `/integrations?error=…` (Integrations toasts it) |
| `?error=…&error_code=…&error_description=…` in the query or the hash | Auth failure | `/auth`, and the description is shown on the form (`role="alert"`) |
| `/#access_token=…` | Successful implicit grant | Stays put. Do not redirect; the hash is the session. |

Drive connect builds the bare `error` itself (`google-oauth-callback`). Supabase Auth adds `error_code`. Treating every `error` as Drive sends a signed-out user to `/integrations`, then `ProtectedRoute` replaces the URL with `/auth` and the reason disappears. That was BUG-019.

## Important Files

- `src/pages/AuthPage.tsx` — Login/signup UI. Renders the auth-failure alert.
- `src/store/index.ts` — `useAuthStore`. `refresh()` and `signIn` call `adoptProfile`.
- `src/utils/auth-return.ts` — `classifyOAuthReturn`. Tested in `auth-return_test.ts`.
- `src/utils/auth-session.ts` — `profileFromAuthUser`, `shouldClearAuthUser`. Tested in `auth-session_test.ts`.
- `src/lib/supabase.ts` — Supabase client (`persistSession`, `detectSessionInUrl`; implicit flow).
- `src/lib/auth.ts` — `requireUserId()` helper
- `src/services/index.ts` → `UserService.profile()` (select, or insert a row when missing)
- `src/App.tsx` — `ProtectedRoute`, `OAuthReturnRedirect`, auth state listener

## Data Flow

- Auth tokens are stored by `supabase-js` in localStorage.
- The `profiles` row is the in-app user. When that read throws and `getSession()` still has a user, the app enters with id, email, name, and picture from the auth user (`plan: 'free'`). A missing profile row is not a sign-out.
- Drive returns are described above and in `docs/features/google-drive-integration.md`.

## Decision

Google sign-in stays on the Supabase redirect exchange. It does not use Google Identity Services or `signInWithIdToken`.

The redirect client (`358190662911-omfekllnaukume72861nfp2hfhkf4ins`) has `https://qcywswnrknzwovvaixjl.supabase.co/auth/v1/callback` as a redirect URI. It has no Authorized JavaScript origins. A GIS button on `https://careerpilot-ai-6i93.onrender.com` and on `http://127.0.0.1:5173` was rejected with `401 invalid_client` / `no registered origin`. The ID-token grant itself is enabled (`POST /auth/v1/token?grant_type=id_token` returns `Bad ID token` for a fake token). Switching sign-in to that button requires adding those origins on the same client first.

The account picker for the redirect flow still opens. Supabase has not created a session since 2026-11-11, which means the code exchange against the provider's client secret is what failed. Restoring login is a dashboard change, not an application change: paste the current client secret into Supabase → Authentication → Providers → Google. Steps are in `DEPLOY.md`.

## External Dependencies

- Supabase Auth (email, OAuth, OTP)
- Google OAuth for the sign-in provider (client secret stored in the Supabase dashboard, not in `GOOGLE_CLIENT_SECRET`)

## Common Failure Points

- OAuth redirect may fail on static hosts without SPA rewrite rules. Returns land on `/` for that reason. `404.html` is copied from `index.html` at build time as a fallback. `/auth` on Render still responds 404 with the SPA body; the app then routes in the browser.
- A failed Google sign-in that is classified as Drive never shows `error_description`.
- A `profiles` failure used to set `user` to null and bounce a valid session back to `/auth`. `adoptProfile` keeps the auth user instead.
- `supabase/config.toml` `site_url` is `http://127.0.0.1:3000` (a local `supabase init` template). The hosted Site URL is `https://careerpilot-ai-6i93.onrender.com`. Do not `supabase config push` that file over the hosted auth settings.
- `JWT issued at future` (`PGRST303`) is PostgREST rejecting a valid session token. It is not a bad Google client secret, a stale Render build, or a deleted auth user. Sign-in can succeed and the next `/rest/v1` call still returns 401. The SPA and Edge Functions retry that response for about 7 seconds. A 100ms retry is not enough; hosted projects often need 1–2 seconds, and some need longer. If it is still there after that, upgrade the project so PostgREST is 14.18 or newer (Dashboard → Project Settings → Infrastructure) or restart the project. Edge Functions that use an `sb_secret_` key hit the same check, because the gateway mints a new JWT per call. The legacy `service_role` JWT under Settings → API Keys → Legacy does not. A browser clock that is behind real time produces a different console warning from `@supabase/gotrue-js` (`Session as retrieved from URL was issued in the future`); correct the device clock for that one.

## Important Rules

- Never expose the Supabase service role key in frontend code.
- Auth state changes go through the one `onAuthStateChange` listener in `App.tsx`. Do not add another that also loads the profile.
- Classify a return with `classifyOAuthReturn` before routing it. `error_code` or `error_description` is Supabase Auth. A bare `error` or `connected=google` is Drive.
- Do not redirect a URL whose hash contains `access_token`.
- Clear the signed-in user only on `SIGNED_OUT`.
- Do not replace the Google button with Google Identity Services until the OAuth client has Authorized JavaScript origins for every origin the button runs on.
- `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` on the Edge Functions are the Drive/Gmail client. They are not the Supabase Auth Google provider secret.
