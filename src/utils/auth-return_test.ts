import { classifyOAuthReturn } from './auth-return.ts';

Deno.test('Supabase auth failure is not treated as a Google Drive return', () => {
  // Reproduced live: GoTrue redirects a failed Google callback to the site root
  // with error, error_code, and error_description. The old classifier saw `error`
  // and sent the browser to /integrations, which then bounced a signed-out user
  // to /auth and dropped the message.
  const decision = classifyOAuthReturn(
    '/',
    '?error=server_error&error_code=unexpected_failure&error_description=Unable+to+exchange+external+code%3A+invalid_client',
  );
  if (decision.kind !== 'auth-error') {
    throw new Error(`expected auth-error, got ${decision.kind}`);
  }
  if (!decision.message.includes('invalid_client')) {
    throw new Error(`message dropped the provider reason: ${decision.message}`);
  }
  if (!decision.search.includes('error_code=unexpected_failure')) {
    throw new Error(`search lost the auth error: ${decision.search}`);
  }
});

Deno.test('a Google Drive connect error still goes to integrations', () => {
  const decision = classifyOAuthReturn('/', '?error=oauth_failed');
  if (decision.kind !== 'drive') throw new Error(`expected drive, got ${decision.kind}`);
});

Deno.test('a successful Google Drive connect still goes to integrations', () => {
  const decision = classifyOAuthReturn('/', '?connected=google');
  if (decision.kind !== 'drive') throw new Error(`expected drive, got ${decision.kind}`);
});

Deno.test('an implicit-flow failure in the URL hash is an auth error', () => {
  const decision = classifyOAuthReturn('/', '', '#error=access_denied&error_code=401&error_description=Email+link+is+invalid');
  if (decision.kind !== 'auth-error') throw new Error(`expected auth-error, got ${decision.kind}`);
  if (!decision.message.includes('Email link is invalid')) {
    throw new Error(`hash message not decoded: ${decision.message}`);
  }
});

Deno.test('a successful implicit grant hash is left alone', () => {
  const decision = classifyOAuthReturn('/', '', '#access_token=abc&refresh_token=def&token_type=bearer');
  if (decision.kind !== 'none') throw new Error(`expected none, got ${decision.kind}`);
});

Deno.test('the plain login page is not an oauth return', () => {
  const decision = classifyOAuthReturn('/auth', '');
  if (decision.kind !== 'none') throw new Error(`expected none, got ${decision.kind}`);
});
