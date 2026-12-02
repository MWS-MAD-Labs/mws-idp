import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { isAbsolute, resolve } from "node:path";
import { sign } from "node:crypto";
import { fileURLToPath } from "node:url";
import { envValue, requiredEnv } from "./env";
import { StorageUnavailableError } from "./storage-error";

const DRIVE_API = "https://www.googleapis.com/drive/v3";
const DRIVE_UPLOAD_API = "https://www.googleapis.com/upload/drive/v3";
const DRIVE_SCOPE = "https://www.googleapis.com/auth/drive";
const DEFAULT_TOKEN_URI = "https://oauth2.googleapis.com/token";
const FOLDER_MIME_TYPE = "application/vnd.google-apps.folder";

type ServiceAccountCredentials = {
  client_email: string;
  private_key: string;
  token_uri?: string;
};

type AccessToken = {
  value: string;
  expiresAt: number;
};

export type GoogleDriveFileMetadata = {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number | null;
};

let credentialsPromise: Promise<ServiceAccountCredentials> | null = null;
let tokenPromise: Promise<AccessToken> | null = null;
let folderPromise: Promise<void> | null = null;
const childFolderPromises = new Map<string, Promise<string>>();

function serviceAccountPath(): string {
  const configured = envValue("GOOGLE_SERVICE_ACCOUNT_FILE");
  if (!configured) {
    return fileURLToPath(
      new URL(
        "../../secret/millennia-world-school-c09ea23a955c.json",
        import.meta.url,
      ),
    );
  }
  if (isAbsolute(configured)) return configured;

  const serverRoot = fileURLToPath(new URL("../..", import.meta.url));
  const candidates = [
    resolve(process.cwd(), configured),
    resolve(serverRoot, configured),
    resolve(serverRoot, "..", configured),
  ];
  return candidates.find((candidate) => existsSync(candidate)) ?? candidates[0]!;
}

function driveFolderId(): string {
  return requiredEnv("GDRIVE_ID");
}

async function loadCredentials(): Promise<ServiceAccountCredentials> {
  try {
    const encoded = envValue("GOOGLE_SERVICE_ACCOUNT_JSON_BASE64");
    const serialized = encoded
      ? Buffer.from(encoded.replaceAll(/\s/g, ""), "base64").toString("utf8")
      : await readFile(serviceAccountPath(), "utf8");
    const parsed = JSON.parse(serialized) as Partial<ServiceAccountCredentials>;
    if (!parsed.client_email || !parsed.private_key) {
      throw new Error("Service account credentials are incomplete");
    }
    return {
      client_email: parsed.client_email,
      private_key: parsed.private_key,
      token_uri: parsed.token_uri,
    };
  } catch (error) {
    console.error(
      "[google-drive] Failed to load service account credentials",
      error,
    );
    throw new StorageUnavailableError();
  }
}

function credentials(): Promise<ServiceAccountCredentials> {
  credentialsPromise ??= loadCredentials().catch((error) => {
    credentialsPromise = null;
    throw error;
  });
  return credentialsPromise;
}

function base64Url(value: string | Uint8Array): string {
  return Buffer.from(value).toString("base64url");
}

async function requestAccessToken(): Promise<AccessToken> {
  const serviceAccount = await credentials();
  const now = Math.floor(Date.now() / 1_000);
  const tokenUri = serviceAccount.token_uri ?? DEFAULT_TOKEN_URI;
  const header = base64Url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = base64Url(
    JSON.stringify({
      iss: serviceAccount.client_email,
      scope: DRIVE_SCOPE,
      aud: tokenUri,
      iat: now,
      exp: now + 3_600,
    }),
  );
  const unsignedToken = `${header}.${claims}`;
  const signature = sign(
    "RSA-SHA256",
    Buffer.from(unsignedToken),
    serviceAccount.private_key,
  );
  const assertion = `${unsignedToken}.${base64Url(signature)}`;

  try {
    const response = await fetch(tokenUri, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
        assertion,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    const body = (await response.json().catch(() => null)) as {
      access_token?: unknown;
      expires_in?: unknown;
      error_description?: unknown;
    } | null;
    if (!response.ok || typeof body?.access_token !== "string") {
      const detail =
        typeof body?.error_description === "string"
          ? `: ${body.error_description}`
          : "";
      throw new Error(
        `OAuth token request failed (${response.status})${detail}`,
      );
    }
    const expiresIn =
      typeof body.expires_in === "number" ? body.expires_in : 3_600;
    return {
      value: body.access_token,
      expiresAt: Date.now() + Math.max(60, expiresIn - 60) * 1_000,
    };
  } catch (error) {
    console.error("[google-drive] Authentication failed", error);
    throw new StorageUnavailableError();
  }
}

async function accessToken(): Promise<string> {
  tokenPromise ??= requestAccessToken().catch((error) => {
    tokenPromise = null;
    throw error;
  });
  const token = await tokenPromise;
  if (token.expiresAt > Date.now()) return token.value;
  tokenPromise = null;
  return accessToken();
}

async function authorizedRequest(
  url: string | URL,
  init: RequestInit = {},
  retry = true,
): Promise<Response> {
  const token = await accessToken();
  const headers = new Headers(init.headers);
  headers.set("authorization", `Bearer ${token}`);
  const response = await fetch(url, {
    ...init,
    headers,
    signal: init.signal ?? AbortSignal.timeout(20_000),
  });
  if (response.status === 401 && retry) {
    tokenPromise = null;
    return authorizedRequest(url, init, false);
  }
  return response;
}

async function googleError(response: Response): Promise<Error> {
  const body = (await response.json().catch(() => null)) as {
    error?: { message?: unknown };
  } | null;
  const detail =
    typeof body?.error?.message === "string" ? `: ${body.error.message}` : "";
  return new Error(`Google Drive request failed (${response.status})${detail}`);
}

async function ensureFolderInner(): Promise<void> {
  const folderId = driveFolderId();
  const url = new URL(`${DRIVE_API}/files/${encodeURIComponent(folderId)}`);
  url.searchParams.set(
    "fields",
    "id,mimeType,trashed,capabilities(canAddChildren)",
  );
  url.searchParams.set("supportsAllDrives", "true");
  try {
    const response = await authorizedRequest(url);
    if (!response.ok) throw await googleError(response);
    const folder = (await response.json()) as {
      mimeType?: string;
      trashed?: boolean;
      capabilities?: { canAddChildren?: boolean };
    };
    if (
      folder.mimeType !== FOLDER_MIME_TYPE ||
      folder.trashed ||
      folder.capabilities?.canAddChildren !== true
    ) {
      throw new Error("GDRIVE_ID is not a writable Google Drive folder");
    }
  } catch (error) {
    console.error("[google-drive] Folder check failed", error);
    throw error instanceof StorageUnavailableError
      ? error
      : new StorageUnavailableError();
  }
}

export async function ensureGoogleDriveFolder(): Promise<void> {
  folderPromise ??= ensureFolderInner().catch((error) => {
    folderPromise = null;
    throw error;
  });
  return folderPromise;
}

function driveQueryLiteral(value: string): string {
  return value.replaceAll("\\", "\\\\").replaceAll("'", "\\'");
}

async function findOrCreateChildFolder(folderName: string): Promise<string> {
  await ensureGoogleDriveFolder();
  const parentId = driveFolderId();
  const listUrl = new URL(`${DRIVE_API}/files`);
  listUrl.searchParams.set(
    "q",
    `'${driveQueryLiteral(parentId)}' in parents and ` +
      `name = '${driveQueryLiteral(folderName)}' and ` +
      `mimeType = '${FOLDER_MIME_TYPE}' and trashed = false`,
  );
  listUrl.searchParams.set("spaces", "drive");
  listUrl.searchParams.set("pageSize", "1");
  listUrl.searchParams.set("fields", "files(id)");
  listUrl.searchParams.set("supportsAllDrives", "true");
  listUrl.searchParams.set("includeItemsFromAllDrives", "true");

  const listed = await authorizedRequest(listUrl);
  if (!listed.ok) throw await googleError(listed);
  const existing = (await listed.json()) as {
    files?: Array<{ id?: unknown }>;
  };
  const existingId = existing.files?.[0]?.id;
  if (typeof existingId === "string" && existingId) return existingId;

  const createUrl = new URL(`${DRIVE_API}/files`);
  createUrl.searchParams.set("supportsAllDrives", "true");
  createUrl.searchParams.set("fields", "id");
  const created = await authorizedRequest(createUrl, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      name: folderName,
      mimeType: FOLDER_MIME_TYPE,
      parents: [parentId],
      appProperties: { application: "mws-myidp", kind: "unit-folder" },
    }),
  });
  if (!created.ok) throw await googleError(created);
  const result = (await created.json()) as { id?: unknown };
  if (typeof result.id !== "string" || !result.id) {
    throw new Error("Google Drive did not return a folder ID");
  }
  return result.id;
}

async function unitFolderId(folderName: string): Promise<string> {
  const cacheKey = `${driveFolderId()}:${folderName}`;
  let promise = childFolderPromises.get(cacheKey);
  if (!promise) {
    promise = findOrCreateChildFolder(folderName).catch((error) => {
      childFolderPromises.delete(cacheKey);
      throw error;
    });
    childFolderPromises.set(cacheKey, promise);
  }
  return promise;
}

export async function putGoogleDriveFile(
  objectName: string,
  file: File,
  options: { folderName?: string; fileName?: string } = {},
): Promise<string> {
  await ensureGoogleDriveFolder();
  const parentId = options.folderName
    ? await unitFolderId(options.folderName)
    : driveFolderId();
  const boundary = `mws-idp-${crypto.randomUUID()}`;
  const metadata = JSON.stringify({
    name:
      options.fileName ??
      objectName.split("/").at(-1) ??
      crypto.randomUUID(),
    parents: [parentId],
    appProperties: { application: "mws-myidp" },
  });
  const fileBytes = new Uint8Array(await file.arrayBuffer());
  const body = Buffer.concat([
    Buffer.from(
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n` +
        `--${boundary}\r\nContent-Type: ${file.type}\r\n\r\n`,
    ),
    fileBytes,
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);
  const url = new URL(`${DRIVE_UPLOAD_API}/files`);
  url.searchParams.set("uploadType", "multipart");
  url.searchParams.set("supportsAllDrives", "true");
  url.searchParams.set("fields", "id");

  try {
    const response = await authorizedRequest(url, {
      method: "POST",
      headers: { "content-type": `multipart/related; boundary=${boundary}` },
      body,
    });
    if (!response.ok) throw await googleError(response);
    const result = (await response.json()) as { id?: unknown };
    if (typeof result.id !== "string" || !result.id) {
      throw new Error("Google Drive did not return a file ID");
    }
    return result.id;
  } catch (error) {
    console.error("[google-drive] Upload failed", error);
    throw error instanceof StorageUnavailableError
      ? error
      : new StorageUnavailableError();
  }
}

function parseFileMetadata(value: {
  id?: unknown;
  name?: unknown;
  mimeType?: unknown;
  size?: unknown;
  trashed?: unknown;
}): GoogleDriveFileMetadata {
  if (
    typeof value.id !== "string" ||
    !value.id ||
    typeof value.name !== "string" ||
    !value.name ||
    typeof value.mimeType !== "string" ||
    !value.mimeType ||
    value.trashed === true
  ) {
    throw new Error("Google Drive returned invalid file metadata");
  }
  const size = typeof value.size === "string" ? Number(value.size) : NaN;
  return {
    id: value.id,
    name: value.name,
    mimeType: value.mimeType,
    sizeBytes: Number.isSafeInteger(size) && size >= 0 ? size : null,
  };
}

export async function getGoogleDriveFileMetadata(
  fileId: string,
  options: { logError?: boolean } = {},
): Promise<GoogleDriveFileMetadata> {
  const url = new URL(`${DRIVE_API}/files/${encodeURIComponent(fileId)}`);
  url.searchParams.set("fields", "id,name,mimeType,size,trashed");
  url.searchParams.set("supportsAllDrives", "true");
  try {
    const response = await authorizedRequest(url);
    if (!response.ok) throw await googleError(response);
    return parseFileMetadata(
      (await response.json()) as Parameters<typeof parseFileMetadata>[0],
    );
  } catch (error) {
    if (options.logError !== false) {
      console.error("[google-drive] Metadata lookup failed", error);
    }
    throw error instanceof StorageUnavailableError
      ? error
      : new StorageUnavailableError();
  }
}

export async function copyGoogleDriveFile(
  sourceFileId: string,
  options: { folderName?: string; fileName?: string } = {},
): Promise<GoogleDriveFileMetadata> {
  await ensureGoogleDriveFolder();
  const parentId = options.folderName
    ? await unitFolderId(options.folderName)
    : driveFolderId();
  const url = new URL(
    `${DRIVE_API}/files/${encodeURIComponent(sourceFileId)}/copy`,
  );
  url.searchParams.set("supportsAllDrives", "true");
  url.searchParams.set("fields", "id,name,mimeType,size,trashed");
  try {
    const response = await authorizedRequest(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        ...(options.fileName ? { name: options.fileName } : {}),
        parents: [parentId],
        appProperties: {
          application: "mws-myidp",
          kind: "google-form-import",
        },
      }),
    });
    if (!response.ok) throw await googleError(response);
    return parseFileMetadata(
      (await response.json()) as Parameters<typeof parseFileMetadata>[0],
    );
  } catch (error) {
    console.error("[google-drive] Copy failed", error);
    throw error instanceof StorageUnavailableError
      ? error
      : new StorageUnavailableError();
  }
}

export async function getGoogleDriveFile(fileId: string): Promise<Uint8Array> {
  const url = new URL(`${DRIVE_API}/files/${encodeURIComponent(fileId)}`);
  url.searchParams.set("alt", "media");
  url.searchParams.set("supportsAllDrives", "true");
  try {
    const response = await authorizedRequest(url);
    if (!response.ok) throw await googleError(response);
    return new Uint8Array(await response.arrayBuffer());
  } catch (error) {
    console.error("[google-drive] Download failed", error);
    throw error instanceof StorageUnavailableError
      ? error
      : new StorageUnavailableError();
  }
}

export async function deleteGoogleDriveFile(fileId: string): Promise<void> {
  const url = new URL(`${DRIVE_API}/files/${encodeURIComponent(fileId)}`);
  url.searchParams.set("supportsAllDrives", "true");
  try {
    const response = await authorizedRequest(url, { method: "DELETE" });
    if (!response.ok && response.status !== 404) {
      throw await googleError(response);
    }
  } catch (error) {
    console.error("[google-drive] Delete failed", error);
    throw error instanceof StorageUnavailableError
      ? error
      : new StorageUnavailableError();
  }
}
