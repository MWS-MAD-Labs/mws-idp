import { createContext, useContext } from "react";
import type { AppPermission, AppRole } from "../lib/access-control";

export type Session = {
  personId: string;
  organizationId: string;
  full_name: string | null;
  email: string;
  source: "employee" | "student";
  unit: string | null;
  unitId: string | null;
  canViewAllStaffUnits: boolean;
  canViewAllStaffActivities: boolean;
  canReviewIdpRequests: boolean;
  isMentor: boolean;
  menteeCount: number;
  avatarUrl: string | null;
  role: AppRole;
  permissions: AppPermission[];
  expiresAt: number;
};

export type AuthState =
  | { status: "loading"; session: null; message: null }
  | { status: "authenticated"; session: Session; message: null }
  | {
      status: "unauthenticated" | "forbidden" | "error";
      session: null;
      message: string;
    };

export type AuthContextValue = AuthState & { retry: () => void };

export const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used inside AuthProvider");
  return value;
}
