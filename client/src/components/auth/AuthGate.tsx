import { ShieldAlert } from "lucide-react";
import type { ReactNode } from "react";
import { Navigate } from "react-router-dom";
import { useAuth } from "../../contexts/auth";
import {
  hasPermission,
  type AppPermission,
} from "../../lib/access-control";

function StatusScreen({
  title,
  message,
  action,
}: {
  title: string;
  message: string;
  action?: () => void;
}) {
  return (
    <main className="grid h-full w-full place-items-center bg-stone-50/60 px-6 text-center">
      <div className="max-w-md">
        <span className="mx-auto grid size-12 place-items-center rounded-2xl bg-brand-50 text-brand-700">
          <ShieldAlert aria-hidden="true" size={23} strokeWidth={1.8} />
        </span>
        <h1 className="mt-4 text-xl font-bold tracking-[-0.02em] text-brand-900">
          {title}
        </h1>
        <p className="mt-2 text-sm leading-6 text-stone-600">{message}</p>
        {action ? (
          <button
            type="button"
            onClick={action}
            className="mt-5 min-h-11 rounded-xl bg-brand-700 px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-brand-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700"
          >
            Try again
          </button>
        ) : null}
      </div>
    </main>
  );
}

export function AuthGate({ children }: { children: ReactNode }) {
  const auth = useAuth();
  if (auth.status === "loading") {
    return (
      <main
        className="grid h-full w-full place-items-center bg-white"
        aria-live="polite"
      >
        <div className="flex items-center gap-3 text-sm font-medium text-stone-600">
          <span className="size-4 animate-spin rounded-full border-2 border-brand-200 border-t-brand-700" />
          Checking your access…
        </div>
      </main>
    );
  }
  if (auth.status !== "authenticated") {
    return (
      <StatusScreen
        title={auth.status === "forbidden" ? "Access unavailable" : "Session unavailable"}
        message={auth.message}
        action={auth.status === "error" ? auth.retry : undefined}
      />
    );
  }
  return children;
}

// Staff readers, plus mentors who may open their mentees' activity pages.
export function RequireStaffOrMentor({ children }: { children: ReactNode }) {
  const auth = useAuth();
  if (
    auth.status !== "authenticated" ||
    !(hasPermission(auth.session.permissions, "staff.read") || auth.session.isMentor)
  ) {
    return <Navigate to="/" replace />;
  }
  return children;
}

export function RequireMentor({ children }: { children: ReactNode }) {
  const auth = useAuth();
  if (auth.status !== "authenticated" || !auth.session.isMentor) {
    return <Navigate to="/" replace />;
  }
  return children;
}

export function RequireMentorOrSuperAdmin({ children }: { children: ReactNode }) {
  const auth = useAuth();
  if (auth.status !== "authenticated" || (!auth.session.isMentor && auth.session.role !== "SUPER_ADMIN")) {
    return <Navigate to="/" replace />;
  }
  return children;
}

export function RequireSuperAdmin({ children }: { children: ReactNode }) {
  const auth = useAuth();
  if (auth.status !== "authenticated" || auth.session.role !== "SUPER_ADMIN") {
    return <Navigate to="/" replace />;
  }
  return children;
}

export function RequirePermission({
  permission,
  children,
}: {
  permission: AppPermission;
  children: ReactNode;
}) {
  const auth = useAuth();
  if (
    auth.status !== "authenticated" ||
    !hasPermission(auth.session.permissions, permission)
  ) {
    return <Navigate to="/" replace />;
  }
  return children;
}
