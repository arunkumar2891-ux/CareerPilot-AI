import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.58.0';
import { fetchRetryingJwtIssuedAtFuture } from './postgrest-retry.ts';

function retryingFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  return fetchRetryingJwtIssuedAtFuture(globalThis.fetch.bind(globalThis), input, init);
}

export function createAdminClient() {
  const url = Deno.env.get('SUPABASE_URL')!;
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: retryingFetch },
  });
}

export function createUserClient(authHeader: string) {
  const url = Deno.env.get('SUPABASE_URL')!;
  const anon = Deno.env.get('SUPABASE_ANON_KEY')!;
  return createClient(url, anon, {
    global: { headers: { Authorization: authHeader }, fetch: retryingFetch },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export function corsHeaders(origin = '*') {
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
  };
}

export function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(), 'Content-Type': 'application/json' },
  });
}
