import {
  useCallback,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { AuthContext, type AuthState, type Session } from "./auth";
import { apiUrl, backendUrl } from "../lib/api";
import {
  keepHubSessionFresh,
  refreshHubSession,
} from "../lib/hub-session";

const SESSION_BOOTSTRAP_TIMEOUT_MS = 15_000;

export function AuthProvider({ children }: { children: ReactNode }) {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<AuthState>({
    status: "loading",
    session: null,
    message: null,
  });
  const retry = useCallback(() => {
    setState({ status: "loading", session: null, message: null });
    setAttempt((value) => value + 1);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const bootstrapSignal = AbortSignal.any([
      controller.signal,
      AbortSignal.timeout(SESSION_BOOTSTRAP_TIMEOUT_MS),
    ]);
    let stopKeepFresh = () => {};

    const requestSession = () =>
      fetch(apiUrl("/api/session"), {
        credentials: "include",
        headers: { Accept: "application/json" },
        cache: "no-store",
        signal: bootstrapSignal,
      });

    void (async () => {
      try {
        const configResponse = await fetch(backendUrl("/auth/session-config"), {
          credentials: "include",
          headers: { Accept: "application/json" },
          cache: "no-store",
          signal: bootstrapSignal,
        });
        if (!configResponse.ok) throw new Error("session_config_failed");
        const config = (await configResponse.json()) as {
          data: { refreshUrl: string };
        };

        let response = await requestSession();
        if (response.status === 401) {
          const refreshResult = await refreshHubSession(
            config.data.refreshUrl,
            bootstrapSignal,
          );
          if (refreshResult === "refreshed") response = await requestSession();
          if (refreshResult === "ended") {
            setState({
              status: "unauthenticated",
              session: null,
              message:
                "Your seven-day session has ended. Open this app again from MWS Hub.",
            });
            return;
          }
          if (refreshResult === "error") throw new Error("session_refresh_failed");
        }

        if (response.ok) {
          const payload = (await response.json()) as { data: Session };
          if (controller.signal.aborted) return;
          setState({
            status: "authenticated",
            session: payload.data,
            message: null,
          });
          stopKeepFresh = keepHubSessionFresh({
            refreshUrl: config.data.refreshUrl,
            initialExpiresIn: Math.max(
              payload.data.expiresAt - Math.floor(Date.now() / 1_000),
              5,
            ),
            onEnded: () =>
              setState({
                status: "unauthenticated",
                session: null,
                message:
                  "Your seven-day session has ended. Open this app again from MWS Hub.",
              }),
          });
          return;
        }
        if (response.status === 401) {
          setState({
            status: "unauthenticated",
            session: null,
            message:
              "Your seven-day session has ended. Open this app again from MWS Hub.",
          });
          return;
        }
        if (response.status === 403) {
          setState({
            status: "forbidden",
            session: null,
            message: "Your account does not have access to the IDP app yet.",
          });
          return;
        }
        throw new Error("session_request_failed");
      } catch (error: unknown) {
        if (controller.signal.aborted) return;
        if (error instanceof DOMException && error.name === "AbortError") return;
        setState({
          status: "error",
          session: null,
          message:
            error instanceof DOMException && error.name === "TimeoutError"
              ? "Session verification took too long. Please try again."
              : "We could not verify your session. Check your connection and try again.",
        });
      }
    })();

    return () => {
      controller.abort();
      stopKeepFresh();
    };
  }, [attempt]);

  return (
    <AuthContext.Provider value={{ ...state, retry }}>
      {children}
    </AuthContext.Provider>
  );
}
