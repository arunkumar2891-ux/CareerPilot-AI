const GOOGLE_FILE_ID_RE = /^[a-zA-Z0-9_-]{20,128}$/;

/** Keys a saved master-resume Doc may live under. `resumeFileId` is canonical. */
const RESUME_ID_KEYS = [
  'resumeFileId',
  'googleDocId',
  'googleDocFileId',
  'masterResumeId',
  'masterResumeFileId',
  'docId',
] as const;

/** Keys a saved Drive folder link may live under. `driveFolderId` is canonical. */
const DRIVE_FOLDER_KEYS = [
  'driveFolderId',
  'driveLinkId',
  'driveFolderLink',
  'googleDriveFolderId',
  'folderId',
] as const;

function asGoogleFileId(value: string | undefined): string {
  return value && GOOGLE_FILE_ID_RE.test(value) ? value : '';
}

export function parseGoogleDriveFolderId(raw: string): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  const folderMatch = trimmed.match(/\/folders\/([a-zA-Z0-9_-]+)/);
  if (folderMatch) return asGoogleFileId(folderMatch[1]);
  const openMatch = trimmed.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  if (openMatch) return asGoogleFileId(openMatch[1]);
  return asGoogleFileId(trimmed);
}

export function parseGoogleDocFileId(raw: string): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  const docMatch = trimmed.match(/\/document\/d\/([a-zA-Z0-9_-]+)/);
  if (docMatch) return asGoogleFileId(docMatch[1]);
  const fileMatch = trimmed.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
  if (fileMatch) return asGoogleFileId(fileMatch[1]);
  return asGoogleFileId(trimmed);
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function parseJsonValue(value: unknown, depth = 0): unknown {
  if (typeof value !== 'string' || depth > 2) return value;
  const trimmed = value.trim();
  if (!trimmed.startsWith('{') && !trimmed.startsWith('[') && !trimmed.startsWith('"')) return value;
  try {
    return parseJsonValue(JSON.parse(trimmed), depth + 1);
  } catch {
    return value;
  }
}

/**
 * The settings RPC returns `settings.data`. A stringified blob, or a wrapper
 * shaped `{ data: { jobSearch } }`, still has the saved Doc id — it just is
 * not where `settings.jobSearch` looks.
 */
function unwrapSettingsRecord(raw: unknown): Record<string, unknown> {
  const parsed = parseJsonValue(raw);
  const record = asRecord(parsed);
  if (!record) return {};
  const nested = asRecord(parseJsonValue(record.data));
  if (!nested) return record;
  const topJobSearch = asRecord(record.jobSearch);
  const nestedJobSearch = asRecord(nested.jobSearch);
  if (!topJobSearch && (nestedJobSearch || firstRaw(nested, RESUME_ID_KEYS) || firstRaw(nested, DRIVE_FOLDER_KEYS))) {
    return nested;
  }
  return record;
}

function firstRaw(source: Record<string, unknown> | null, keys: readonly string[]): string {
  if (!source) return '';
  for (const key of keys) {
    const value = String(source[key] ?? '').trim();
    if (value) return value;
  }
  return '';
}

function storedValue(settings: unknown, keys: readonly string[]): string {
  const record = unwrapSettingsRecord(settings);
  const jobSearch = asRecord(record.jobSearch);
  return firstRaw(jobSearch, keys) || firstRaw(record, keys);
}

export function googleDocResumeFileId(settings?: Record<string, unknown> | null): string {
  const raw = storedValue(settings, RESUME_ID_KEYS);
  return parseGoogleDocFileId(raw) || raw;
}

export function googleDriveFolderId(settings?: Record<string, unknown> | null): string {
  const raw = storedValue(settings, DRIVE_FOLDER_KEYS);
  return parseGoogleDriveFolderId(raw) || raw;
}

export function hasGoogleDocResumeId(settings?: Record<string, unknown> | null): boolean {
  return Boolean(googleDocResumeFileId(settings));
}

/** Shape `settings.data` so callers can read `jobSearch.resumeFileId` and `driveFolderId`. */
export function normalizeUserSettings(raw: unknown): Record<string, unknown> {
  const record = unwrapSettingsRecord(raw);
  const jobSearch = { ...(asRecord(record.jobSearch) || {}) };
  const resumeFileId = googleDocResumeFileId(record);
  const driveFolderId = googleDriveFolderId(record);
  if (resumeFileId) jobSearch.resumeFileId = resumeFileId;
  if (driveFolderId) jobSearch.driveFolderId = driveFolderId;
  return { ...record, jobSearch };
}
