import { envValue } from "./env";
import {
  deleteGoogleDriveFile,
  getGoogleDriveFile,
  putGoogleDriveFile,
} from "./google-drive";
import {
  deleteDocumentObject as deleteMinioObject,
  getDocumentObject as getMinioObject,
  putDocumentObject as putMinioObject,
} from "./minio";
import { StorageUnavailableError } from "./storage-error";

export { StorageUnavailableError } from "./storage-error";

const GOOGLE_DRIVE_PREFIX = "gdrive:";

export function isGoogleDriveStorageKey(storageKey: string): boolean {
  return storageKey.startsWith(GOOGLE_DRIVE_PREFIX);
}

function googleDriveFileId(storageKey: string): string {
  const fileId = storageKey.slice(GOOGLE_DRIVE_PREFIX.length);
  if (!fileId) throw new StorageUnavailableError();
  return fileId;
}

function useGoogleDrive(): boolean {
  const configured = envValue("DOCUMENT_STORAGE_PROVIDER")?.toLowerCase();
  if (configured === "google-drive") return true;
  if (configured === "minio") return false;
  if (configured) {
    console.error(
      `[storage] Unsupported DOCUMENT_STORAGE_PROVIDER: ${configured}`,
    );
    throw new StorageUnavailableError();
  }
  return envValue("GDRIVE_ID") !== null;
}

export async function putDocumentObject(
  objectName: string,
  file: File,
  options: { folderName?: string; fileName?: string } = {},
): Promise<string> {
  if (useGoogleDrive()) {
    const fileId = await putGoogleDriveFile(objectName, file, options);
    return `${GOOGLE_DRIVE_PREFIX}${fileId}`;
  }
  await putMinioObject(objectName, file);
  return objectName;
}

export async function getDocumentObject(
  storageKey: string,
): Promise<Uint8Array> {
  return isGoogleDriveStorageKey(storageKey)
    ? getGoogleDriveFile(googleDriveFileId(storageKey))
    : getMinioObject(storageKey);
}

export async function deleteDocumentObject(storageKey: string): Promise<void> {
  if (isGoogleDriveStorageKey(storageKey)) {
    await deleteGoogleDriveFile(googleDriveFileId(storageKey));
    return;
  }
  await deleteMinioObject(storageKey);
}
