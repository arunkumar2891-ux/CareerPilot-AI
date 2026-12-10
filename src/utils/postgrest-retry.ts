/**
 * PostgREST `PGRST303` / "JWT issued at future".
 *
 * A freshly minted Supabase Auth JWT is valid. Older PostgREST builds still
 * reject the first request on a connection because their cached clock is
 * behind the token's `iat`. The next request on that connection succeeds.
 * Rotating Google credentials, redeploying Render, or deleting the auth user
 * does not change that clock. See BUG-022.
 */
export function isJwtIssuedAtFuture(status: number, body: unknown): boolean {
  if (status !== 401 || !body || typeof body !== 'object') return false;
  const record = body as { code?: unknown; message?: unknown };
  if (record.code === 'PGRST303') return true;
  return typeof record.message === 'string' && /jwt issued at future/i.test(record.message);
}

async function bodyIsJwtIssuedAtFuture(response: Response): Promise<boolean> {
  if (response.status !== 401) return false;
  try {
    return isJwtIssuedAtFuture(response.status, await response.clone().json());
  } catch {
    return false;
  }
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

/** One retry. PostgREST did not run the request, so repeating a write is safe. */
export async function fetchRetryingJwtIssuedAtFuture(
  doFetch: typeof fetch,
  input: RequestInfo | URL,
  init?: RequestInit,
  wait: (ms: number) => Promise<void> = delay,
): Promise<Response> {
  const first = await doFetch(input, init);
  if (!(await bodyIsJwtIssuedAtFuture(first))) return first;
  await wait(100);
  return doFetch(input, init);
}
