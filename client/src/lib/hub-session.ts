type KeepFreshOptions = {
  refreshUrl: string;
  initialExpiresIn: number;
  onEnded: () => void;
};

const RETRY_BASE_MS = 5_000;
const RETRY_MAX_MS = 120_000;
const MAX_RETRIES = 5;
const REFRESH_SKEW_MS = 60_000;

function retryDelay(retryNumber: number) {
  const exponential = Math.min(
    RETRY_MAX_MS,
    RETRY_BASE_MS * 2 ** Math.max(0, retryNumber - 1),
  );
  return exponential + Math.floor(Math.random() * 1_000);
}

export async function refreshHubSession(
  refreshUrl: string,
  signal?: AbortSignal,
): Promise<"refreshed" | "ended" | "error"> {
  try {
    const timeoutSignal = AbortSignal.timeout(15_000);
    const response = await fetch(refreshUrl, {
      method: "POST",
      credentials: "include",
      headers: { "X-Requested-With": "mws" },
      cache: "no-store",
      signal: signal ? AbortSignal.any([signal, timeoutSignal]) : timeoutSignal,
    });
    if (response.status === 401) return "ended";
    return response.ok ? "refreshed" : "error";
  } catch {
    return "error";
  }
}

export function keepHubSessionFresh({
  refreshUrl,
  initialExpiresIn,
  onEnded,
}: KeepFreshOptions) {
  let stopped = false;
  let timer: number | null = null;
  let dueAt = 0;
  let retries = 0;
  let running = false;

  function schedule(expiresInSeconds: number) {
    if (timer !== null) window.clearTimeout(timer);
    const delay = Math.max(expiresInSeconds * 1_000 - REFRESH_SKEW_MS, 5_000);
    dueAt = Date.now() + delay;
    timer = window.setTimeout(() => void refresh(), delay);
  }

  async function refresh() {
    if (stopped || running) return;
    running = true;
    try {
      const response = await fetch(refreshUrl, {
        method: "POST",
        credentials: "include",
        headers: { "X-Requested-With": "mws" },
        cache: "no-store",
        signal: AbortSignal.timeout(15_000),
      });
      if (stopped) return;
      if (response.status === 401) {
        stopped = true;
        onEnded();
        return;
      }
      if (!response.ok) throw new Error("hub_refresh_failed");
      const payload = (await response.json().catch(() => null)) as {
        data?: { expires_in?: number };
      } | null;
      retries = 0;
      schedule(Number(payload?.data?.expires_in) || 300);
    } catch {
      if (stopped) return;
      retries += 1;
      if (retries <= MAX_RETRIES) {
        const delay = retryDelay(retries);
        dueAt = Date.now() + delay;
        timer = window.setTimeout(() => void refresh(), delay);
      }
    } finally {
      running = false;
    }
  }

  function recheck() {
    if (stopped || document.visibilityState !== "visible") return;
    if (Date.now() >= dueAt - 5_000) void refresh();
  }

  schedule(initialExpiresIn);
  document.addEventListener("visibilitychange", recheck);
  window.addEventListener("focus", recheck);

  return () => {
    stopped = true;
    if (timer !== null) window.clearTimeout(timer);
    document.removeEventListener("visibilitychange", recheck);
    window.removeEventListener("focus", recheck);
  };
}
