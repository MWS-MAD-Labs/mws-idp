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
    label: "IDP History",
    to: "/history",
    permission: "idp.read",
    end: true,
    icon: ClipboardList,
  },
];

export const administrationNavigation: NavigationItem[] = [
  {
    label: "Staff Directory",
    to: "/staff",
    permission: "staff.read",
    end: true,
    icon: UsersRound,
  },
];

export const systemNavigation: NavigationItem[] = [
  {
    label: "System Logs",
    to: "/logs",
    permission: "audit.read",
    icon: History,
  },
];
