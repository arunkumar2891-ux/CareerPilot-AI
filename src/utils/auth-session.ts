import type { UserProfile } from '../types';

/** Auth user fields we can show before the profiles row loads. */
export interface AuthUserLike {
  id: string;
  email?: string | null;
  user_metadata?: Record<string, unknown> | null;
}

export function profileFromAuthUser(user: AuthUserLike): UserProfile {
  const meta = user.user_metadata ?? {};
  const fullName = String(meta.full_name || meta.name || user.email || 'New User');
  const picture = meta.avatar_url ?? meta.picture;
  return {
    id: user.id,
    email: user.email ?? '',
    fullName,
    title: '',
    avatarUrl: typeof picture === 'string' ? picture : undefined,
    plan: 'free',
    aiTokensUsed: 0,
  };
}

/**
 * A missing session on startup is not a sign-out. Only an explicit sign-out
 * clears someone who was in the app. Supabase emits INITIAL_SESSION with a
 * null session while a Google return is still being read.
 */
export function shouldClearAuthUser(event: string, hasSessionUser: boolean): boolean {
  if (hasSessionUser) return false;
  return event === 'SIGNED_OUT';
}
