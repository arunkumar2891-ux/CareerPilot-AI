import { createAdminClient } from './supabase-admin.ts';
import { fetchWithTimeout } from './fetch-timeout.ts';

export class GoogleAuthError extends Error {
  readonly code = 'google_auth_expired';

  constructor(message: string) {
    super(message);
    this.name = 'GoogleAuthError';
  }
}

export function isGoogleAuthErrorMessage(message: string): boolean {
  return /expired|revoked|invalid_grant|not connected/i.test(message);
}

async function markGoogleIntegrationExpired(
  userId: string,
  creds: Record<string, string>,
): Promise<void> {
  const admin = createAdminClient();
  await admin.from('integrations').update({
    status: 'error',
    credentials: {
      ...creds,
      access_token: '',
      refresh_token: '',
    },
    last_sync: new Date().toISOString(),
  }).eq('user_id', userId).eq('name', 'Google Drive');
}

export async function getIntegrationCredentials(
  userId: string,
  name: string,
): Promise<Record<string, string>> {
  const admin = createAdminClient();
  const { data } = await admin
    .from('integrations')
    .select('credentials')
    .eq('user_id', userId)
    .eq('name', name)
    .maybeSingle();
  return (data?.credentials as Record<string, string>) ?? {};
}

/**
 * Like `getIntegrationCredentials`, but only for an integration the user has
 * left connected. Disconnecting in Integrations keeps the stored credentials,
 * so without this a stale personal token keeps overriding the env secret.
 */
export async function getConnectedIntegrationCredentials(
  userId: string,
  name: string,
): Promise<Record<string, string>> {
  const admin = createAdminClient();
  const { data } = await admin
    .from('integrations')
    .select('credentials, status')
    .eq('user_id', userId)
    .eq('name', name)
    .maybeSingle();
  return connectedCredentials(data);
}

export function connectedCredentials(
  row: { credentials?: unknown; status?: unknown } | null | undefined,
): Record<string, string> {
  if (!row || row.status !== 'connected') return {};
  return (row.credentials as Record<string, string>) ?? {};
}

export type CredentialSource = 'integration' | 'secret' | 'none';

/**
 * Resolve a credential that can come from either the user's own connected
 * integration or a platform-wide environment secret.
 *
 * The **user's own credential wins.** The original order put
 * `Deno.env.get(secretName)` first, which meant a deployment with a global
 * `APIFY_TOKEN` silently ignored every user's connected Apify account: all
 * tenants' scrapes ran through one shared account, pooling quota and billing,
 * letting one heavy user rate-limit everyone, and collecting every user's
 * search intent in a single run history. A user who connected their own key
 * also had no way to tell it was not being used.
 *
 * The env var remains as a platform fallback for users who have not connected
 * their own account.
 */
export function getSecretOrIntegration(
  secretName: string,
  integrationCreds: Record<string, string>,
  integrationKey = 'token',
): string {
  return resolveSecretOrIntegration(secretName, integrationCreds, integrationKey).value;
}

export function resolveSecretOrIntegration(
  secretName: string,
  integrationCreds: Record<string, string>,
  integrationKey = 'token',
): { value: string; source: CredentialSource } {
  const own = integrationCreds[integrationKey] || integrationCreds.apiKey;
  if (own) return { value: own, source: 'integration' };
  const secret = Deno.env.get(secretName);
  if (secret) return { value: secret, source: 'secret' };
  return { value: '', source: 'none' };
}

/**
 * Append where a rejected credential came from. A per-user token silently
 * outranks the env secret, so "rotated the secret, still 401" is otherwise
 * indistinguishable from "the new secret is wrong".
 */
export function explainCredentialRejection(
  message: string,
  source: CredentialSource,
  secretName: string,
  integrationName: string,
): string {
  if (!/HTTP 40[13]\b/.test(message)) return message;
  if (source === 'integration') {
    return `${message} [The token used is the personal ${integrationName} token saved in Integrations, ` +
      `which overrides the ${secretName} secret. Update it there, or disconnect it to use the secret.]`;
  }
  return `${message} [The token used is the ${secretName} Edge Function secret.]`;
}

export async function getUserSettings(userId: string): Promise<Record<string, unknown>> {
  const admin = createAdminClient();
  const { data } = await admin.from('settings').select('data').eq('user_id', userId).maybeSingle();
  return (data?.data as Record<string, unknown>) ?? {};
}

export async function refreshGoogleToken(userId: string): Promise<string> {
  const creds = await getIntegrationCredentials(userId, 'Google Drive');
  const refreshToken = creds.refresh_token;
  if (!refreshToken) throw new Error('Google OAuth not connected. Connect in Integrations.');

  const clientId = Deno.env.get('GOOGLE_CLIENT_ID');
  const clientSecret = Deno.env.get('GOOGLE_CLIENT_SECRET');
  if (!clientId || !clientSecret) throw new Error('GOOGLE_CLIENT_ID/SECRET not configured');

  const res = await fetchWithTimeout(
    'https://oauth2.googleapis.com/token',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        refresh_token: refreshToken,
        grant_type: 'refresh_token',
      }),
    },
    20000,
    'Google token refresh',
  );
  const json = await res.json();
  if (!res.ok) {
    const description = String(json.error_description || json.error || 'Google token refresh failed');
    if (json.error === 'invalid_grant' || isGoogleAuthErrorMessage(description)) {
      await markGoogleIntegrationExpired(userId, creds);
      throw new GoogleAuthError(
        'Google Drive connection expired or was revoked. Open Integrations, reconnect Google Drive, then retry.',
      );
    }
    throw new Error(description);
  }

  const admin = createAdminClient();
  await admin.from('integrations').update({
    credentials: { ...creds, access_token: json.access_token, expiry: Date.now() + json.expires_in * 1000 },
    last_sync: new Date().toISOString(),
    status: 'connected',
  }).eq('user_id', userId).eq('name', 'Google Drive');

  return json.access_token as string;
}
