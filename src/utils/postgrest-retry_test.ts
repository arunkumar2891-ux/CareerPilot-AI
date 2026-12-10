import {
  fetchRetryingJwtIssuedAtFuture,
  isJwtIssuedAtFuture,
  JWT_FUTURE_RETRY_DELAYS_MS,
} from './postgrest-retry.ts';

Deno.test('recognizes a future-iat rejection in either wording', () => {
  if (!isJwtIssuedAtFuture(401, { code: 'PGRST303', message: 'JWT issued at future' })) {
    throw new Error('code');
  }
  if (!isJwtIssuedAtFuture(401, { message: 'JWT issued at future by 35 seconds' })) throw new Error('detail');
  if (!isJwtIssuedAtFuture(401, { message: 'JWT issued in the future' })) throw new Error('in the future');
  if (!isJwtIssuedAtFuture(401, { error: { message: 'JWT issued at future' } })) throw new Error('nested');
  if (!isJwtIssuedAtFuture(401, 'JWT issued at future')) throw new Error('text');
  if (isJwtIssuedAtFuture(401, { message: 'JWT expired' })) throw new Error('other 401');
  if (isJwtIssuedAtFuture(200, { code: 'PGRST303' })) throw new Error('non-401');
});

Deno.test('retries a future-iat rejection until it clears', async () => {
  let calls = 0;
  const doFetch = (async () => {
    calls += 1;
    if (calls < 3) {
      return new Response(JSON.stringify({ code: 'PGRST303', message: 'JWT issued at future' }), { status: 401 });
    }
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  }) as typeof fetch;

  const retried = await fetchRetryingJwtIssuedAtFuture(doFetch, 'https://example.test/rest/v1/settings', undefined, async () => {});
  if (retried.status !== 200) throw new Error('retry should succeed');
  if (calls !== 3) throw new Error(`expected 3 calls, got ${calls}`);
});

Deno.test('stops after the delay budget and explains the upgrade', async () => {
  let calls = 0;
  const doFetch = (async () => {
    calls += 1;
    return new Response(JSON.stringify({ code: 'PGRST303', message: 'JWT issued at future' }), { status: 401 });
  }) as typeof fetch;

  const stuck = await fetchRetryingJwtIssuedAtFuture(doFetch, 'https://example.test/rest/v1/profiles', undefined, async () => {});
  if (calls !== JWT_FUTURE_RETRY_DELAYS_MS.length + 1) throw new Error(`budget ${calls}`);
  const body = await stuck.json();
  if (!String(body.message).includes('PostgREST is 14.18')) throw new Error(body.message);
});

Deno.test('does not retry any other 401', async () => {
  const expired = await fetchRetryingJwtIssuedAtFuture(
    (async () => new Response(JSON.stringify({ message: 'JWT expired' }), { status: 401 })) as typeof fetch,
    'https://example.test/rest/v1/profiles',
    undefined,
    async () => { throw new Error('should not wait'); },
  );
  if (expired.status !== 401) throw new Error('other 401 is returned as-is');
  const body = await expired.json();
  if (body.message !== 'JWT expired') throw new Error('message changed');
});
