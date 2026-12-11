/**
 * Credential resolution precedence.
 *
 * Pins the fix for the audit finding where a platform-wide `APIFY_TOKEN`
 * overrode every user's own connected Apify credential, pooling all tenants'
 * scrape quota, billing, and run history into one account.
 */
import {
  connectedCredentials,
  explainCredentialRejection,
  getSecretOrIntegration,
  resolveSecretOrIntegration,
} from './credentials.ts';

function assertEquals(actual: unknown, expected: unknown, msg?: string) {
  if (actual !== expected) {
    throw new Error(`${msg ?? 'mismatch'}\n  actual:   ${actual}\n  expected: ${expected}`);
  }
}

const ENV_KEY = 'TEST_SHARED_TOKEN';

Deno.test("the user's own credential wins over the global secret", () => {
  Deno.env.set(ENV_KEY, 'platform-wide-token');
  try {
    assertEquals(
      getSecretOrIntegration(ENV_KEY, { token: 'user-own-token' }),
      'user-own-token',
      'global secret shadowed the per-user credential',
    );
  } finally {
    Deno.env.delete(ENV_KEY);
  }
});

Deno.test('the apiKey alias also wins over the global secret', () => {
  Deno.env.set(ENV_KEY, 'platform-wide-token');
  try {
    assertEquals(
      getSecretOrIntegration(ENV_KEY, { apiKey: 'user-own-key' }),
      'user-own-key',
    );
  } finally {
    Deno.env.delete(ENV_KEY);
  }
});

Deno.test('the global secret is still used when the user has no credential', () => {
  Deno.env.set(ENV_KEY, 'platform-wide-token');
  try {
    assertEquals(getSecretOrIntegration(ENV_KEY, {}), 'platform-wide-token');
  } finally {
    Deno.env.delete(ENV_KEY);
  }
});

Deno.test('an empty per-user value falls through to the global secret', () => {
  Deno.env.set(ENV_KEY, 'platform-wide-token');
  try {
    assertEquals(getSecretOrIntegration(ENV_KEY, { token: '' }), 'platform-wide-token');
  } finally {
    Deno.env.delete(ENV_KEY);
  }
});

Deno.test('returns empty string when neither source has a value', () => {
  Deno.env.delete(ENV_KEY);
  assertEquals(getSecretOrIntegration(ENV_KEY, {}), '');
});

Deno.test('honours a custom integration key', () => {
  Deno.env.delete(ENV_KEY);
  assertEquals(
    getSecretOrIntegration(ENV_KEY, { secret_key: 'scoped' }, 'secret_key'),
    'scoped',
  );
});

Deno.test('resolve reports which source supplied the credential', () => {
  Deno.env.set(ENV_KEY, 'platform-wide-token');
  try {
    const own = resolveSecretOrIntegration(ENV_KEY, { token: 'user-own-token' });
    assertEquals(own.value, 'user-own-token');
    assertEquals(own.source, 'integration');
    const shared = resolveSecretOrIntegration(ENV_KEY, {});
    assertEquals(shared.value, 'platform-wide-token');
    assertEquals(shared.source, 'secret');
  } finally {
    Deno.env.delete(ENV_KEY);
  }
  assertEquals(resolveSecretOrIntegration(ENV_KEY, {}).source, 'none');
});

Deno.test('a disconnected integration does not shadow the secret', () => {
  const stale = { status: 'disconnected', credentials: { token: 'stale-token' } };
  assertEquals(Object.keys(connectedCredentials(stale)).length, 0);
  assertEquals(Object.keys(connectedCredentials({ status: 'error', credentials: { token: 'x' } })).length, 0);
  assertEquals(Object.keys(connectedCredentials(null)).length, 0);
  assertEquals(
    connectedCredentials({ status: 'connected', credentials: { token: 'live-token' } }).token,
    'live-token',
  );
});

Deno.test('a 401 from a personal token names the Integrations override', () => {
  const msg = explainCredentialRejection(
    'Apify start run failed: HTTP 401 — user-or-token-not-found',
    'integration',
    'APIFY_TOKEN',
    'Apify',
  );
  assertEquals(msg.includes('HTTP 401'), true, 'original status must survive for 4xx fail-fast checks');
  assertEquals(msg.includes('personal Apify token saved in Integrations'), true);
  assertEquals(msg.includes('overrides the APIFY_TOKEN secret'), true);
});

Deno.test('a 403 from the secret names the secret', () => {
  const msg = explainCredentialRejection('Apify status check failed: HTTP 403 — x', 'secret', 'APIFY_TOKEN', 'Apify');
  assertEquals(msg.endsWith('[The token used is the APIFY_TOKEN Edge Function secret.]'), true);
});

Deno.test('non-auth failures are passed through unchanged', () => {
  const original = 'Apify start run failed: HTTP 500 — boom';
  assertEquals(explainCredentialRejection(original, 'integration', 'APIFY_TOKEN', 'Apify'), original);
  assertEquals(explainCredentialRejection('HTTP 4010', 'secret', 'APIFY_TOKEN', 'Apify'), 'HTTP 4010');
});
