import app from "./src/app";
import { serverPort } from "./src/lib/env";
import {
  cleanupIdempotencyReceipts,
  expirePendingIdpRequests,
} from "./src/services/idp-request-expiry";

const REGULAR_SWEEP_MS = 60 * 60 * 1_000;
const RETRY_BASE_MS = 30_000;
const RETRY_MAX_MS = 15 * 60 * 1_000;
let sweepFailures = 0;

function scheduleExpirySweep(delay: number) {
  const timer = setTimeout(() => void runExpirySweep(), delay);
  timer.unref();
}

async function runExpirySweep() {
  try {
    await Promise.all([
      expirePendingIdpRequests(),
      cleanupIdempotencyReceipts(),
    ]);
    sweepFailures = 0;
    scheduleExpirySweep(REGULAR_SWEEP_MS);
  } catch (error: unknown) {
    console.error("[idp-requests] Automatic expiry sweep failed", error);
    sweepFailures += 1;
    const exponential = Math.min(
      RETRY_MAX_MS,
      RETRY_BASE_MS * 2 ** Math.min(sweepFailures - 1, 8),
    );
    scheduleExpirySweep(exponential + Math.floor(Math.random() * 5_000));
  }
}

void runExpirySweep();

export { app };

export default {
  port: serverPort(),
  fetch: app.fetch,
};
