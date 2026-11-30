import { Hono } from "hono";
import type { AppEnv } from "../lib/auth";
import { appPath, frontendOrigins } from "../lib/env";
import { hubSession } from "../lib/hub-session";

const authRoutes = new Hono<AppEnv>();

authRoutes.get("/session-config", (context) =>
  context.json({ data: { refreshUrl: hubSession().refreshUrl() } }),
);

function frontendUrl(path: `/${string}` = "/"): string {
  return new URL(appPath(path), frontendOrigins()[0]).toString();
}

authRoutes.get("/sso", async (context) => {
  const hub = hubSession();
  const claims = await hub.fromCookieHeader(context.req.header("cookie"));

  if (claims) return context.redirect(frontendUrl());

  const returnUrl = frontendUrl("/auth/sso");
  const step = hub.step({
    claims: null,
    restored: context.req.query("restored") !== undefined,
  });

  return context.redirect(
    step === "restore" ? hub.restoreUrl(returnUrl) : hub.homeUrl(),
  );
});

authRoutes.get("/hub", (context) =>
  context.redirect(hubSession().homeUrl()),
);

authRoutes.get("/logout", (context) =>
  context.redirect(hubSession().homeUrl()),
);

export default authRoutes;
