import { shouldAskForMasterResumeId } from './master-resume-prompt.ts';

const ready = {
  pathname: '/',
  resumesFetched: true,
  settingsFetched: true,
  resumesFailed: false,
  settingsFailed: false,
  hasMasterResume: false,
  hasStoredResumeId: false,
};

Deno.test('asks for a master resume id only when nothing is saved', () => {
  if (shouldAskForMasterResumeId(ready) !== true) throw new Error('missing id should ask');
});

Deno.test('does not ask again when settings already have the resume id', () => {
  if (shouldAskForMasterResumeId({ ...ready, hasStoredResumeId: true }) !== false) {
    throw new Error('stored id must skip the prompt');
  }
});

Deno.test('does not ask when the corpus already has a master resume', () => {
  if (shouldAskForMasterResumeId({ ...ready, hasMasterResume: true }) !== false) {
    throw new Error('corpus master must skip the prompt');
  }
});

Deno.test('does not ask on the pages where the id is entered', () => {
  for (const pathname of ['/settings', '/settings/job', '/corpus', '/setup']) {
    if (shouldAskForMasterResumeId({ ...ready, pathname }) !== false) {
      throw new Error(pathname);
    }
  }
});

Deno.test('does not treat a failed load as a missing resume id', () => {
  if (shouldAskForMasterResumeId({ ...ready, resumesFetched: false }) !== false) throw new Error('still loading');
  if (shouldAskForMasterResumeId({ ...ready, settingsFailed: true }) !== false) throw new Error('settings error');
  if (shouldAskForMasterResumeId({ ...ready, resumesFailed: true }) !== false) throw new Error('resumes error');
});
