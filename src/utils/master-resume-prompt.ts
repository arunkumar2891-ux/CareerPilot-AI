const EXEMPT_PREFIXES = ['/settings', '/setup', '/corpus'];

/**
 * Whether login should block the app and ask for a master-resume Google Doc id.
 *
 * A saved id in settings is enough — the user already entered it. A failed
 * settings or resume fetch is not the same as a missing id.
 */
export function shouldAskForMasterResumeId(input: {
  pathname: string;
  resumesFetched: boolean;
  settingsFetched: boolean;
  resumesFailed: boolean;
  settingsFailed: boolean;
  hasMasterResume: boolean;
  hasStoredResumeId: boolean;
}): boolean {
  if (!input.resumesFetched || !input.settingsFetched) return false;
  if (input.resumesFailed || input.settingsFailed) return false;
  if (EXEMPT_PREFIXES.some((path) => input.pathname === path || input.pathname.startsWith(`${path}/`))) {
    return false;
  }
  if (input.hasMasterResume || input.hasStoredResumeId) return false;
  return true;
}
