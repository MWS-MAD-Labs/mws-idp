import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { useEffect, useState } from "react";
import { NavLink } from "react-router-dom";
import { useAuth } from "../../contexts/auth";
import { hasPermission } from "../../lib/access-control";
import {
  administrationNavigation,
  personalNavigation,
  systemNavigation,
  type NavigationItem,
} from "../../lib/navigation";

function NavigationGroup({
  label,
  items,
  collapsed,
}: {
  label: string;
  items: NavigationItem[];
  collapsed: boolean;
}) {
  const auth = useAuth();
  if (auth.status !== "authenticated") return null;
  const visibleItems = items.filter(
    (item) =>
      hasPermission(auth.session.permissions, item.permission) &&
      (!item.requiresReviewAccess || auth.session.canReviewIdpRequests),
  );
  if (visibleItems.length === 0) return null;

  return (
    <div>
      <p
        className={
          collapsed
            ? "sr-only"
            : "px-3 text-xs font-semibold uppercase tracking-[0.08em] text-stone-400"
        }
      >
        {label}
      </p>
      <div className={collapsed ? "space-y-1" : "mt-2 space-y-1"}>
        {visibleItems.map(({ label: itemLabel, to, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            aria-label={collapsed ? itemLabel : undefined}
            title={collapsed ? itemLabel : undefined}
            className={({ isActive }) =>
              `flex min-h-11 items-center rounded-xl text-sm font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700 ${
                collapsed ? "justify-center px-0" : "gap-3 px-3"
              } ${
                isActive
                  ? "bg-brand-50 text-brand-900"
                  : "text-stone-600 hover:bg-stone-100 hover:text-stone-950"
              }`
            }
          >
            <Icon
              aria-hidden="true"
              className="shrink-0"
              size={18}
              strokeWidth={1.8}
            />
            {collapsed ? null : <span className="truncate">{itemLabel}</span>}
          </NavLink>
        ))}
      </div>
    </div>
  );
}

export default function Sidebar() {
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return window.localStorage.getItem("mws-idp-sidebar-collapsed") === "true";
    } catch {
      return false;
    }
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(
        "mws-idp-sidebar-collapsed",
        String(collapsed),
      );
    } catch {
      // The sidebar still works when browser storage is unavailable.
    }
  }, [collapsed]);

  return (
    <aside
      className={`relative hidden h-full shrink-0 border-r border-stone-200 bg-white transition-[width] duration-300 ease-out motion-reduce:transition-none lg:block ${
        collapsed ? "w-20" : "w-64"
      }`}
    >
      <div
        className={`h-full overflow-y-auto py-6 ${collapsed ? "px-3" : "px-4"}`}
      >
        <nav
          aria-label="Application navigation"
          className={collapsed ? "space-y-6" : "space-y-7"}
        >
          <NavigationGroup
            label="My IDP"
            items={personalNavigation}
            collapsed={collapsed}
          />
          <NavigationGroup
            label="Administration"
            items={administrationNavigation}
            collapsed={collapsed}
          />
          <NavigationGroup
            label="System"
            items={systemNavigation}
            collapsed={collapsed}
          />
        </nav>
      </div>

      <button
        type="button"
        onClick={() => setCollapsed((value) => !value)}
        aria-expanded={!collapsed}
        aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        className="absolute right-0 top-1/2 z-10 grid size-11 -translate-y-1/2 translate-x-1/2 place-items-center rounded-full border border-stone-200 bg-white text-brand-800 transition-colors hover:border-brand-200 hover:bg-brand-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700"
      >
        {collapsed ? (
          <PanelLeftOpen aria-hidden="true" size={18} strokeWidth={1.8} />
        ) : (
          <PanelLeftClose aria-hidden="true" size={18} strokeWidth={1.8} />
        )}
      </button>
    </aside>
  );
}
