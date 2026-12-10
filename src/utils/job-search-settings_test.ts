import { loginJobSearchUpdate } from './job-search-settings.ts';

const DOC_ID = 'abcdefghijklmnopqrstuvwxyz123456';
const FOLDER_ID = 'zyxwvutsrqponmlkjihg654321';

Deno.test('a first login keeps a resume id that was saved before a search query', () => {
  const patch = loginJobSearchUpdate({
    jobSearch: { resumeFileId: DOC_ID, driveFolderId: FOLDER_ID },
  }, 'ada@example.com');
  const jobSearch = patch?.jobSearch as Record<string, unknown>;
  if (jobSearch.resumeFileId !== DOC_ID) throw new Error('resume id wiped');
  if (jobSearch.driveFolderId !== FOLDER_ID) throw new Error('drive folder wiped');
  if (jobSearch.query !== 'Software Engineer') throw new Error('default query');
  if (jobSearch.alsoSearchIndiaRemote !== false) throw new Error('india remote must stay opt-in');
});

Deno.test('a first login keeps resume and drive ids stored under older keys', () => {
  const patch = loginJobSearchUpdate({
    jobSearch: { googleDocId: `https://docs.google.com/document/d/${DOC_ID}/edit`, driveLinkId: FOLDER_ID },
  }, 'ada@example.com');
  const jobSearch = patch?.jobSearch as Record<string, unknown>;
  if (jobSearch.resumeFileId !== DOC_ID) throw new Error('alias resume id');
  if (jobSearch.driveFolderId !== FOLDER_ID) throw new Error('alias drive id');
});

Deno.test('an account that is already configured is not rewritten', () => {
  const patch = loginJobSearchUpdate({
    jobSearch: {
      query: 'Product Manager',
      roles: ['Product Manager'],
      alsoSearchIndiaRemote: false,
      resumeFileId: DOC_ID,
      driveFolderId: FOLDER_ID,
    },
  }, 'ada@example.com');
  if (patch !== null) throw new Error('no write expected');
});

Deno.test('filling missing roles does not clear the saved resume id', () => {
  const patch = loginJobSearchUpdate({
    jobSearch: { query: 'Product Manager', resumeFileId: DOC_ID, driveFolderId: FOLDER_ID },
  }, 'ada@example.com');
  const jobSearch = patch?.jobSearch as Record<string, unknown>;
  if (jobSearch.resumeFileId !== DOC_ID) throw new Error('resume id');
  if (jobSearch.driveFolderId !== FOLDER_ID) throw new Error('drive folder');
  if (JSON.stringify(jobSearch.roles) !== JSON.stringify(['Product Manager'])) throw new Error('roles');
});
