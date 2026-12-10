import { fetchRetryingJwtIssuedAtFuture, isJwtIssuedAtFuture } from './postgrest-retry.ts';

Deno.test('recognizes the PostgREST future-iat rejection', () => {
  if (!isJwtIssuedAtFuture(401, { code: 'PGRST303', message: 'JWT issued at future' })) {
    throw new Error('code');
  }
  if (!isJwtIssuedAtFuture(401, { message: 'JWT issued at future' })) throw new Error('message');
  if (isJwtIssuedAtFuture(401, { message: 'JWT expired' })) throw new Error('other 401');
  if (isJwtIssuedAtFuture(200, { code: 'PGRST303' })) throw new Error('non-401');
});

Deno.test('retries a future-iat rejection once and keeps any other response', async () => {
  const calls: string[] = [];
  const future = () => new Response(JSON.stringify({ code: 'PGRST303', message: 'JWT issued at future' }), {
    status: 401,
    headers: { 'content-type': 'application/json' },
  });
  const ok = () => new Response(JSON.stringify({ ok: true }), { status: 200 });
  const doFetch = (async (input: RequestInfo | URL) => {
    calls.push(String(input));
    return calls.length === 1 ? future() : ok();
  }) as typeof fetch;

  const retried = await fetchRetryingJwtIssuedAtFuture(doFetch, 'https://example.test/rest/v1/settings', undefined, async () => {});
  if (retried.status !== 200) throw new Error('retry should succeed');
  if (calls.length !== 2) throw new Error('one retry');

  const expired = await fetchRetryingJwtIssuedAtFuture(
    (async () => new Response(JSON.stringify({ message: 'JWT expired' }), { status: 401 })) as typeof fetch,
    'https://example.test/rest/v1/profiles',
    undefined,
    async () => { throw new Error('should not wait'); },
  );
  if (expired.status !== 401) throw new Error('other 401 is returned as-is');
});
