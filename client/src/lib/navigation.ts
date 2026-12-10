import {
  ClipboardList,
  ClipboardCheck,
  ChartPie,
  DatabaseBackup,
  History,
  LayoutDashboard,
  UserRoundCheck,
  CalendarCheck,
  UsersRound,
} from "lucide-react";
import type { AppPermission } from "./access-control";

export type NavigationItem = {
  label: string;
  to: string;
  permission: AppPermission;
  end?: boolean;
  icon: typeof LayoutDashboard;
  requiresReviewAccess?: boolean;
  requiresMentor?: boolean;
  requiresMentorOrSuperAdmin?: boolean;
  requiresSuperAdmin?: boolean;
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
    label: "Staff Analytics",
    to: "/analytics",
    permission: "staff.read",
    end: true,
    icon: ChartPie,
  },
  {
    label: "Edit Requests",
    to: "/requests",
    permission: "idp.read",
    requiresReviewAccess: true,
    end: true,
    icon: ClipboardCheck,
  },
  {
    label: "Mentoring Analytics",
    to: "/mentor-analytics",
    permission: "idp.read",
    requiresMentor: true,
    end: true,
    icon: ChartPie,
  },
  {
    label: "Mentored Staff",
    to: "/mentees",
    permission: "idp.read",
    requiresMentor: true,
    end: true,
    icon: UserRoundCheck,
  },
  {
    label: "Monthly Mentoring",
    to: "/mentoring-checkins",
    permission: "idp.read",
    requiresMentor: true,
    end: true,
    icon: CalendarCheck,
    requiresMentorOrSuperAdmin: true,
  },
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
    label: "Data Transfer",
    to: "/data-transfer",
    permission: "staff.read",
    icon: DatabaseBackup,
    requiresSuperAdmin: true,
  },
  {
    label: "System Logs",
    to: "/logs",
    permission: "audit.read",
    icon: History,
  },
];
