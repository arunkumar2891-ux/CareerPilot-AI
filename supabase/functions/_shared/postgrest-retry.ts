/**
 * PostgREST `PGRST303` / "JWT issued at future".
 *
 * The gateway or Auth mints a valid JWT. Older PostgREST builds compare `iat`
 * to a cached clock and reject it. The same credential often succeeds once
 * that clock catches up, but the gap is frequently longer than one quick
 * retry. See BUG-022.
 */
const FUTURE_JWT = /jwt issued (?:at|in)(?: the)? future/i;

/** Four gaps: 0.5s + 1s + 2s + 4s. A single 100ms retry still surfaced the 401. */
export const JWT_FUTURE_RETRY_DELAYS_MS = [500, 1000, 2000, 4000];

export function isJwtIssuedAtFuture(status: number, body: unknown): boolean {
  if (status !== 401) return false;
  return mentionsFutureJwt(body);
}

function mentionsFutureJwt(body: unknown): boolean {
  if (typeof body === 'string') return FUTURE_JWT.test(body);
  if (!body || typeof body !== 'object') return false;
  const record = body as Record<string, unknown>;
  if (record.code === 'PGRST303') return true;
  if (typeof record.message === 'string' && FUTURE_JWT.test(record.message)) return true;
  if (typeof record.msg === 'string' && FUTURE_JWT.test(record.msg)) return true;
  if (typeof record.error === 'string' && FUTURE_JWT.test(record.error)) return true;
  if (record.error && typeof record.error === 'object') return mentionsFutureJwt(record.error);
  return false;
}

async function bodyIsJwtIssuedAtFuture(response: Response): Promise<boolean> {
  if (response.status !== 401) return false;
  const text = await response.clone().text();
  if (!text) return false;
  try {
    return isJwtIssuedAtFuture(response.status, JSON.parse(text));
  } catch {
    return isJwtIssuedAtFuture(response.status, text);
  }
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function upgradeHintResponse(response: Response): Response {
  return new Response(
    JSON.stringify({
      code: 'PGRST303',
      message:
        'Supabase rejected this session (JWT issued at future). Upgrade the project so PostgREST is 14.18 or newer (Dashboard → Project Settings → Infrastructure), or restart the project.',
    }),
    { status: response.status, headers: { 'content-type': 'application/json' } },
  );
}

/**
 * Retry a rejected JWT. PostgREST does not run the query, so repeating a write
 * is safe. Gives up after the delay list and replaces the cryptic 401 with
 * the project-upgrade hint.
 */
export async function fetchRetryingJwtIssuedAtFuture(
  doFetch: typeof fetch,
  input: RequestInfo | URL,
  init?: RequestInit,
  wait: (ms: number) => Promise<void> = delay,
): Promise<Response> {
  let response = await doFetch(input, init);
  for (const pause of JWT_FUTURE_RETRY_DELAYS_MS) {
    if (!(await bodyIsJwtIssuedAtFuture(response))) return response;
    await wait(pause);
    try {
      response = await doFetch(input, init);
    } catch {
      return upgradeHintResponse(response);
    }
  }
  if (await bodyIsJwtIssuedAtFuture(response)) return upgradeHintResponse(response);
  return response;
}
