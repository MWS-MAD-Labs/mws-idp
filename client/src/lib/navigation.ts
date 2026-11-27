import {
  ClipboardList,
  History,
  LayoutDashboard,
  UsersRound,
} from "lucide-react";
import type { AppPermission } from "./access-control";

export type NavigationItem = {
  label: string;
  to: string;
  permission: AppPermission;
  end?: boolean;
  icon: typeof LayoutDashboard;
};

export const personalNavigation: NavigationItem[] = [
  {
    label: "Dashboard",
    to: "/",
    permission: "dashboard.read",
    end: true,
    icon: LayoutDashboard,
  },
  {
    label: "Data IDP",
    to: "/idp",
    permission: "idp.read",
    end: true,
    icon: ClipboardList,
  },
];

export const administrationNavigation: NavigationItem[] = [
  {
    label: "Daftar staff",
    to: "/staff",
    permission: "staff.read",
    end: true,
    icon: UsersRound,
  },
  {
    label: "Aktivitas staff",
    to: "/staff/activities",
    permission: "staff.read",
    icon: ClipboardList,
  },
];

export const systemNavigation: NavigationItem[] = [
  {
    label: "Log sistem",
    to: "/logs",
    permission: "audit.read",
    icon: History,
  },
];
