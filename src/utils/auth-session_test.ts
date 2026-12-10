import { profileFromAuthUser, shouldClearAuthUser } from './auth-session.ts';

Deno.test('a Google account becomes a profile when the profiles row is missing', () => {
  const profile = profileFromAuthUser({
    id: 'user-1',
    email: 'ada@example.com',
    user_metadata: { name: 'Ada Lovelace', picture: 'https://example.com/a.png' },
  });
  if (profile.id !== 'user-1') throw new Error('id');
  if (profile.email !== 'ada@example.com') throw new Error('email');
  if (profile.fullName !== 'Ada Lovelace') throw new Error('name');
  if (profile.avatarUrl !== 'https://example.com/a.png') throw new Error('picture');
  if (profile.plan !== 'free') throw new Error('plan');
});

Deno.test('startup with no session does not count as a sign-out', () => {
  if (shouldClearAuthUser('INITIAL_SESSION', false) !== false) {
    throw new Error('INITIAL_SESSION must leave the login page alone');
  }
  if (shouldClearAuthUser('SIGNED_IN', true) !== false) {
    throw new Error('a session must not be cleared');
  }
});

Deno.test('an explicit sign-out clears the user', () => {
  if (shouldClearAuthUser('SIGNED_OUT', false) !== true) {
    throw new Error('SIGNED_OUT should clear');
  }
});
