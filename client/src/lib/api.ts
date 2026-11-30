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

export async function apiRequest<T>(
  path: `/api/${string}`,
  init?: RequestInit,
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(apiUrl(path), {
      credentials: "include",
      ...init,
      headers: { Accept: "application/json", ...init?.headers },
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      throw error;
    }
    throw new ApiError(
      "Could not connect to the server. Check your connection and try again.",
      0,
    );
  }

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
