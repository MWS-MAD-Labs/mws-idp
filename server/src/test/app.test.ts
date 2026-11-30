import { describe, expect, it } from "bun:test";
import app from "../app";

describe("server middleware", () => {
  it("exposes the public health endpoint", async () => {
    const response = await app.request("http://localhost/idp/health");
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "ok" });
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
  });

  it("exposes the Hub refresh address for the seven-day browser session", async () => {
    const response = await app.request("http://localhost/idp/auth/session-config");
    expect(response.status).toBe(200);
    const payload = (await response.json()) as {
      data: { refreshUrl: string };
    };
    expect(new URL(payload.data.refreshUrl).pathname).toBe("/auth/refresh");
  });

  it("rejects an API request without a Hub session", async () => {
    const response = await app.request("http://localhost/idp/api/session");
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({
      error: {
        code: "unauthorized",
        message: "Authentication is required",
      },
    });
  });

  it("rejects unsafe form requests from an untrusted origin", async () => {
    const response = await app.request("http://localhost/idp/api/session", {
      method: "POST",
      headers: {
        "content-type": "text/plain",
        origin: "https://untrusted.example",
      },
      body: "blocked",
    });

    expect(response.status).toBe(403);
  });
});
