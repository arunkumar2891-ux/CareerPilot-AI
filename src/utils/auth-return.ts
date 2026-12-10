export type OAuthReturn =
  | { kind: 'drive'; search: string }
  | { kind: 'auth-error'; search: string; message: string }
  | { kind: 'none' };

const AUTH_KEYS = ['error', 'error_code', 'error_description'] as const;

function queryOf(search: string): URLSearchParams {
  return new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
}

function fragmentOf(hash: string): URLSearchParams {
  return new URLSearchParams(hash.startsWith('#') ? hash.slice(1) : hash);
}

/** Supabase Auth failures carry error_code or error_description. Drive connect does not. */
function authErrorFrom(params: URLSearchParams): string | null {
  const code = params.get('error_code');
  const description = params.get('error_description');
  const error = params.get('error');
  if (!code && !description) return null;
  if (!error && !code) return null;
  return description || error || 'Sign-in failed';
}

function authSearch(params: URLSearchParams): string {
  const next = new URLSearchParams();
  for (const key of AUTH_KEYS) {
    const value = params.get(key);
    if (value) next.set(key, value);
  }
  return next.toString();
}

/**
 * Google sign-in and Google Drive connect both return to `/` with an `error` query.
 * Auth failures also include `error_code` (query or hash). Drive connect only sets
 * `connected=google` or a bare `error` message.
 */
export function classifyOAuthReturn(_pathname: string, search: string, hash = ''): OAuthReturn {
  const query = queryOf(search);
  const fragment = fragmentOf(hash);
  const fromQuery = authErrorFrom(query);
  const fromHash = authErrorFrom(fragment);
  if (fromQuery) return { kind: 'auth-error', search: authSearch(query), message: fromQuery };
  if (fromHash) return { kind: 'auth-error', search: authSearch(fragment), message: fromHash };
  if (query.get('connected') === 'google' || query.get('error')) {
    return { kind: 'drive', search: query.toString() };
  }
  return { kind: 'none' };
}
