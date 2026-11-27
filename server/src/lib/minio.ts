import { createHash, createHmac } from "node:crypto";
import { envValue, requiredEnv } from "./env";

type MinioConfig = {
  origin: string;
  accessKey: string;
  secretKey: string;
  bucket: string;
  region: string;
};

export class StorageUnavailableError extends Error {
  constructor(message = "Document storage is temporarily unavailable") {
    super(message);
    this.name = "StorageUnavailableError";
  }
}

let bucketPromise: Promise<void> | null = null;

function config(): MinioConfig {
  const rawEndpoint = envValue("MINIO_ENDPOINT") ?? "localhost";
  const explicitUrl = rawEndpoint.includes("://")
    ? new URL(rawEndpoint)
    : null;
  const useSsl = explicitUrl
    ? explicitUrl.protocol === "https:"
    : ["1", "true", "yes", "on"].includes(
        (envValue("MINIO_USE_SSL") ?? "false").toLowerCase(),
      );
  const port = Number(
    envValue("MINIO_PORT") ?? explicitUrl?.port ?? (useSsl ? 443 : 9000),
  );
  const hostname = explicitUrl?.hostname ?? rawEndpoint;
  return {
    origin: `${useSsl ? "https" : "http"}://${hostname}:${port}`,
    accessKey:
      envValue("MINIO_ACCESS_KEY") ??
      envValue("MINIO_ROOT_USER") ??
      requiredEnv("MINIO_ACCESS_KEY"),
    secretKey:
      envValue("MINIO_SECRET_KEY") ??
      envValue("MINIO_ROOT_PASSWORD") ??
      requiredEnv("MINIO_SECRET_KEY"),
    bucket: envValue("MINIO_BUCKET") ?? "idp-evidence",
    region: envValue("MINIO_REGION") ?? "us-east-1",
  };
}

function sha256(value: Uint8Array): string {
  return createHash("sha256").update(value).digest("hex");
}

function hmac(key: string | Buffer, value: string): Buffer {
  return createHmac("sha256", key).update(value).digest();
}

function encodedPath(bucket: string, objectName?: string): string {
  const segments = [bucket, ...(objectName?.split("/") ?? [])];
  return `/${segments.map((segment) => encodeURIComponent(segment)).join("/")}`;
}

async function signedRequest(
  method: "GET" | "HEAD" | "PUT" | "DELETE",
  objectName?: string,
  body = new Uint8Array(),
  contentType?: string,
): Promise<Response> {
  const value = config();
  const path = encodedPath(value.bucket, objectName);
  const url = new URL(path, value.origin);
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const date = amzDate.slice(0, 8);
  const payloadHash = sha256(body);
  const canonicalHeaders =
    `host:${url.host}\n` +
    `x-amz-content-sha256:${payloadHash}\n` +
    `x-amz-date:${amzDate}\n`;
  const signedHeaders = "host;x-amz-content-sha256;x-amz-date";
  const canonicalRequest = [
    method,
    path,
    "",
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join("\n");
  const scope = `${date}/${value.region}/s3/aws4_request`;
  const stringToSign = [
    "AWS4-HMAC-SHA256",
    amzDate,
    scope,
    createHash("sha256").update(canonicalRequest).digest("hex"),
  ].join("\n");
  const dateKey = hmac(`AWS4${value.secretKey}`, date);
  const regionKey = hmac(dateKey, value.region);
  const serviceKey = hmac(regionKey, "s3");
  const signingKey = hmac(serviceKey, "aws4_request");
  const signature = createHmac("sha256", signingKey)
    .update(stringToSign)
    .digest("hex");

  return fetch(url, {
    method,
    headers: {
      Authorization:
        `AWS4-HMAC-SHA256 Credential=${value.accessKey}/${scope}, ` +
        `SignedHeaders=${signedHeaders}, Signature=${signature}`,
      "x-amz-content-sha256": payloadHash,
      "x-amz-date": amzDate,
      ...(contentType ? { "content-type": contentType } : {}),
    },
    body: method === "PUT" ? body : undefined,
    signal: AbortSignal.timeout(10_000),
  });
}

async function ensureBucketInner(): Promise<void> {
  try {
    const existing = await signedRequest("HEAD");
    if (existing.ok) return;
    if (existing.status !== 404) throw new Error(`MinIO status ${existing.status}`);
    const created = await signedRequest("PUT");
    if (!created.ok && created.status !== 409) {
      throw new Error(`MinIO status ${created.status}`);
    }
  } catch (error) {
    console.error("[minio] Bucket check failed", error);
    throw new StorageUnavailableError();
  }
}

export async function ensureDocumentBucket(): Promise<void> {
  bucketPromise ??= ensureBucketInner().catch((error) => {
    bucketPromise = null;
    throw error;
  });
  return bucketPromise;
}

export async function putDocumentObject(
  objectName: string,
  file: File,
): Promise<void> {
  await ensureDocumentBucket();
  try {
    const body = new Uint8Array(await file.arrayBuffer());
    const response = await signedRequest("PUT", objectName, body, file.type);
    if (!response.ok) throw new Error(`MinIO status ${response.status}`);
  } catch (error) {
    console.error("[minio] Upload failed", error);
    throw error instanceof StorageUnavailableError
      ? error
      : new StorageUnavailableError();
  }
}

export async function deleteDocumentObject(objectName: string): Promise<void> {
  await ensureDocumentBucket();
  try {
    const response = await signedRequest("DELETE", objectName);
    if (!response.ok && response.status !== 404) {
      throw new Error(`MinIO status ${response.status}`);
    }
  } catch (error) {
    console.error("[minio] Delete failed", error);
    throw error instanceof StorageUnavailableError
      ? error
      : new StorageUnavailableError();
  }
}

export async function getDocumentObject(objectName: string): Promise<Uint8Array> {
  await ensureDocumentBucket();
  try {
    const response = await signedRequest("GET", objectName);
    if (!response.ok) throw new Error(`MinIO status ${response.status}`);
    return new Uint8Array(await response.arrayBuffer());
  } catch (error) {
    console.error("[minio] Download failed", error);
    throw error instanceof StorageUnavailableError
      ? error
      : new StorageUnavailableError();
  }
}
