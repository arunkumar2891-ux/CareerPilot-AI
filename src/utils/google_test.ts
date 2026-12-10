import {
  googleDocResumeFileId,
  googleDriveFolderId,
  hasGoogleDocResumeId,
  normalizeUserSettings,
} from './google.ts';

const DOC_ID = 'abcdefghijklmnopqrstuvwxyz123456';
const FOLDER_ID = 'zyxwvutsrqponmlkjihg654321';

Deno.test('reads the master resume id and drive folder from jobSearch', () => {
  const settings = { jobSearch: { resumeFileId: DOC_ID, driveFolderId: FOLDER_ID } };
  if (googleDocResumeFileId(settings) !== DOC_ID) throw new Error('resume id');
  if (googleDriveFolderId(settings) !== FOLDER_ID) throw new Error('folder id');
  if (!hasGoogleDocResumeId(settings)) throw new Error('stored id should count');
});

Deno.test('parses a saved Google Doc link and Drive folder link', () => {
  const settings = {
    jobSearch: {
      resumeFileId: `https://docs.google.com/document/d/${DOC_ID}/edit`,
      driveFolderId: `https://drive.google.com/drive/folders/${FOLDER_ID}`,
    },
  };
  if (googleDocResumeFileId(settings) !== DOC_ID) throw new Error('doc link');
  if (googleDriveFolderId(settings) !== FOLDER_ID) throw new Error('folder link');
});

Deno.test('reads resume and drive ids stored under older keys', () => {
  const settings = {
    jobSearch: { googleDocId: DOC_ID, driveLinkId: FOLDER_ID, query: 'Engineer' },
  };
  const normalized = normalizeUserSettings(settings);
  const jobSearch = normalized.jobSearch as Record<string, string>;
  if (jobSearch.resumeFileId !== DOC_ID) throw new Error('canonical resume id');
  if (jobSearch.driveFolderId !== FOLDER_ID) throw new Error('canonical folder id');
  if (jobSearch.query !== 'Engineer') throw new Error('other job search fields must stay');
});

Deno.test('unwraps a stringified settings blob and a data wrapper', () => {
  const blob = JSON.stringify({ jobSearch: { resumeFileId: DOC_ID, driveFolderId: FOLDER_ID } });
  const fromString = normalizeUserSettings(JSON.stringify(blob));
  const fromWrapper = normalizeUserSettings({ data: { jobSearch: { masterResumeId: DOC_ID, driveLinkId: FOLDER_ID } } });
  const stringJob = fromString.jobSearch as Record<string, string>;
  const wrapperJob = fromWrapper.jobSearch as Record<string, string>;
  if (stringJob.resumeFileId !== DOC_ID || stringJob.driveFolderId !== FOLDER_ID) {
    throw new Error('stringified settings');
  }
  if (wrapperJob.resumeFileId !== DOC_ID || wrapperJob.driveFolderId !== FOLDER_ID) {
    throw new Error('wrapped settings');
  }
});

Deno.test('a missing resume id stays empty', () => {
  if (hasGoogleDocResumeId({}) !== false) throw new Error('empty settings');
  if (hasGoogleDocResumeId(null) !== false) throw new Error('null settings');
  if (googleDriveFolderId({ jobSearch: { resumeFileId: DOC_ID } }) !== '') throw new Error('no folder');
});
