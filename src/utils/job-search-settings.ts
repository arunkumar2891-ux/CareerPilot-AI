import { normalizeUserSettings } from './google.ts';

/**
 * Login-time settings seed. Returns null when nothing needs writing.
 *
 * The upsert replaces the whole `jobSearch` object, so a seed that fills in a
 * default query must copy `resumeFileId` and `driveFolderId`. Omitting them, or
 * writing them as empty because the read missed an alias, wipes the master
 * resume id the user already saved.
 */
export function loginJobSearchUpdate(
  settings: Record<string, unknown>,
  email: string,
): Record<string, unknown> | null {
  const normalized = normalizeUserSettings(settings);
  const jobSearch = { ...((normalized.jobSearch as Record<string, unknown> | undefined) || {}) };
  const query = String(jobSearch.query || '').trim();
  const roles = Array.isArray(jobSearch.roles)
    ? jobSearch.roles.map((role) => String(role).trim()).filter(Boolean)
    : [];
  const resumeFileId = String(jobSearch.resumeFileId || '');
  const driveFolderId = String(jobSearch.driveFolderId || '');

  if (!query) {
    // Brand-new account, or an account whose query was never set. These seeds
    // must be neutral: the query used to default to 'Integration Architect'
    // and the India-remote fan-out defaulted on, which doubled a new user's
    // runs, AI spend, and summary emails. 'Software Engineer' matches the
    // backend fallback in `parseJobSearchRoles`.
    return {
      jobSearch: {
        ...jobSearch,
        query: 'Software Engineer',
        roles: ['Software Engineer'],
        location: String(jobSearch.location || 'United States'),
        alsoSearchIndiaRemote: jobSearch.alsoSearchIndiaRemote === true
          || jobSearch.alsoSearchIndiaRemote === 'true',
        maxJobs: String(jobSearch.maxJobs || '5'),
        minMatchScore: String(jobSearch.minMatchScore ?? '80'),
        postedWithin: String(jobSearch.postedWithin || '1d'),
        resumeFileId,
        driveFolderId,
        pdfTemplate: String(jobSearch.pdfTemplate ?? 'classic'),
      },
      notifications: { email },
      userEmail: email,
    };
  }

  const patch: Record<string, unknown> = {};
  if (!roles.length) {
    patch.query = query;
    patch.roles = [query];
  }
  // Migration guard, not a default. This branch only runs for an account that
  // already has a query — i.e. one that predates India-remote becoming opt-in.
  if (jobSearch.alsoSearchIndiaRemote === undefined) {
    patch.alsoSearchIndiaRemote = true;
  }
  if (!Object.keys(patch).length) return null;
  return {
    jobSearch: {
      ...jobSearch,
      ...patch,
      resumeFileId,
      driveFolderId,
    },
  };
}
