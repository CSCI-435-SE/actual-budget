import { join, resolve } from 'node:path';

import { config } from '#load-config';

import type { BrandedId } from './types';

const ID_REGEX = /^[a-zA-Z0-9_-]+$/;

export type FileId = BrandedId<'file'>;
export type GroupId = BrandedId<'group'>;

export function isValidFileId(id: string): id is FileId {
  return ID_REGEX.test(id);
}

export function isValidGroupId(id: string): id is GroupId {
  return ID_REGEX.test(id);
}

export function getPathForUserFile(fileId: FileId) {
  return join(resolve(config.get('userFiles')), `file-${fileId}.blob`);
}

export function getPathForGroupFile(groupId: GroupId) {
  return join(resolve(config.get('userFiles')), `group-${groupId}.sqlite`);
}

// Attachment ids come from the client and become part of a path, so they
// may only contain the characters a uuid can. `.` is excluded, which also
// keeps them from clashing with `<id>.tmp` files.
export function isValidAttachmentId(id: string): boolean {
  return ID_REGEX.test(id);
}

export function getAttachmentsRoot() {
  return join(resolve(config.get('userFiles')), 'attachments');
}

export function getAttachmentsDirForFile(fileId: FileId) {
  // The FileId brand doesn't prove the id is safe in a path (it may come
  // from a cast), so check it again as a plain string
  const id: string = fileId;
  if (!isValidFileId(id)) {
    throw new Error(`Invalid file id: "${id}"`);
  }
  return join(getAttachmentsRoot(), fileId);
}

export function getPathForAttachment(fileId: FileId, attachmentId: string) {
  if (!isValidAttachmentId(attachmentId)) {
    throw new Error(`Invalid attachment id: "${attachmentId}"`);
  }
  return join(getAttachmentsDirForFile(fileId), attachmentId);
}
