export const appBasePath = import.meta.env.BASE_URL.replace(/\/+$/, "");

const configuredApiBaseUrl = (import.meta.env.VITE_API_BASE_URL as string | undefined)
  ?.trim()
  .replace(/\/+$/, "");

const apiBaseUrl = configuredApiBaseUrl
  ? configuredApiBaseUrl.endsWith(appBasePath)
    ? configuredApiBaseUrl
    : `${configuredApiBaseUrl}${appBasePath}`
  : appBasePath;

export function backendUrl(path: `/api/${string}` | `/auth/${string}`) {
  return `${apiBaseUrl}${path}`;
}

export function apiUrl(path: `/api/${string}`) {
  return backendUrl(path);
}

export class ApiError extends Error {
  readonly status: number;
  readonly code?: string;
  readonly retryAfter?: number;

  constructor(
    message: string,
    status: number,
    code?: string,
    retryAfter?: number,
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.retryAfter = retryAfter;
  }
}

type ApiRequestInit = RequestInit & {
  timeoutMs?: number;
  retries?: number;
};

const DEFAULT_TIMEOUT_MS = 30_000;
const DEFAULT_RETRIES = 2;
const RETRYABLE_STATUSES = new Set([502, 503, 504]);

function retryDelay(attempt: number) {
  const exponential = Math.min(3_000, 300 * 2 ** attempt);
  return exponential + Math.floor(Math.random() * 250);
}

function waitForRetry(delayMs: number, signal?: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason);
      return;
    }
    const onAbort = () => {
      window.clearTimeout(timer);
      reject(signal?.reason);
    };
    const timer = window.setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, delayMs);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

export async function apiRequest<T>(
  path: `/api/${string}`,
  init: ApiRequestInit = {},
): Promise<T> {
  const {
    timeoutMs = DEFAULT_TIMEOUT_MS,
    retries = DEFAULT_RETRIES,
    ...requestInit
  } = init;
  const headers = new Headers(requestInit.headers);
  headers.set("Accept", "application/json");
  if (
    requestInit.body &&
    typeof requestInit.body === "string" &&
    !headers.has("Content-Type")
  ) {
    headers.set("Content-Type", "application/json");
  }
  const method = (requestInit.method ?? "GET").toUpperCase();
  const canRetry =
    method === "GET" ||
    method === "HEAD" ||
    headers.has("Idempotency-Key");

  async function attemptRequest(attempt: number): Promise<Response> {
    const timeoutSignal = AbortSignal.timeout(timeoutMs);
    const signal = requestInit.signal
      ? AbortSignal.any([requestInit.signal, timeoutSignal])
      : timeoutSignal;
    try {
      const response = await fetch(apiUrl(path), {
        credentials: "include",
        ...requestInit,
        headers,
        signal,
      });
      if (
        canRetry &&
        attempt < retries &&
        RETRYABLE_STATUSES.has(response.status)
      ) {
        await response.body?.cancel();
        await waitForRetry(retryDelay(attempt), requestInit.signal ?? undefined);
        return attemptRequest(attempt + 1);
      }
      return response;
    } catch (error) {
      if (requestInit.signal?.aborted) throw error;
      if (canRetry && attempt < retries) {
        await waitForRetry(retryDelay(attempt), requestInit.signal ?? undefined);
        return attemptRequest(attempt + 1);
      }
      if (timeoutSignal.aborted) {
        throw new ApiError("The server took too long to respond. Try again.", 0);
      }
      if (error instanceof DOMException && error.name === "AbortError") {
        throw error;
      }
      throw new ApiError(
        "Could not connect to the server. Check your connection and try again.",
        0,
      );
    }
  }

  const response = await attemptRequest(0);

  if (response.status === 204) return undefined as T;
  const payload = (await response.json().catch(() => null)) as {
    error?: { code?: string; message?: string };
  } | null;
  if (!response.ok) {
    const retryAfterHeader = response.headers.get("Retry-After");
    const retryAfter = retryAfterHeader ? Number(retryAfterHeader) : undefined;
    const validRetryAfter =
      retryAfter !== undefined && Number.isFinite(retryAfter)
        ? retryAfter
        : undefined;
    throw new ApiError(
      response.status === 429
        ? `Too many requests. Try again in ${validRetryAfter ?? 60} seconds.`
        : payload?.error?.message || "The request could not be completed.",
      response.status,
      payload?.error?.code,
      validRetryAfter,
    );
  }
  return payload as T;
}
