import { PanelLeftClose, PanelLeftOpen, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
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
  onNavigate,
}: {
  label: string;
  items: NavigationItem[];
  collapsed: boolean;
  onNavigate?: () => void;
}) {
  const auth = useAuth();
  if (auth.status !== "authenticated") return null;
  const visibleItems = items.filter(
    (item) =>
      hasPermission(auth.session.permissions, item.permission) &&
      (!item.requiresReviewAccess || auth.session.canReviewIdpRequests) &&
       (!item.requiresMentor || auth.session.isMentor) &&
       (!item.requiresMentorOrSuperAdmin || auth.session.isMentor || auth.session.role === "SUPER_ADMIN") &&
       (!item.requiresSuperAdmin || auth.session.role === "SUPER_ADMIN"),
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
            onClick={onNavigate}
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

function SidebarNavigation({
  collapsed,
  onNavigate,
}: {
  collapsed: boolean;
  onNavigate?: () => void;
}) {
  return (
    <nav
      aria-label="Application navigation"
      className={collapsed ? "space-y-6" : "space-y-7"}
    >
      <NavigationGroup
        label="My IDP"
        items={personalNavigation}
        collapsed={collapsed}
        onNavigate={onNavigate}
      />
      <NavigationGroup
        label="Administration"
        items={administrationNavigation}
        collapsed={collapsed}
        onNavigate={onNavigate}
      />
      <NavigationGroup
        label="System"
        items={systemNavigation}
        collapsed={collapsed}
        onNavigate={onNavigate}
      />
    </nav>
  );
}

type SidebarProps = {
  mobileOpen: boolean;
  onMobileClose: () => void;
};

export default function Sidebar({ mobileOpen, onMobileClose }: SidebarProps) {
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return (
        window.localStorage.getItem("mws-idp-sidebar-collapsed") === "true"
      );
    } catch {
      return false;
    }
  });
  const mobileCloseRef = useRef<HTMLButtonElement>(null);
  const mobilePanelRef = useRef<HTMLElement>(null);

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

  useEffect(() => {
    if (!mobileOpen) return;
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const frame = window.requestAnimationFrame(() =>
      mobileCloseRef.current?.focus(),
    );
    function handleDrawerKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onMobileClose();
        return;
      }
      if (event.key !== "Tab") return;
      const focusable = mobilePanelRef.current?.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])',
      );
      if (!focusable?.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
    document.addEventListener("keydown", handleDrawerKeyDown);
    return () => {
      window.cancelAnimationFrame(frame);
      document.removeEventListener("keydown", handleDrawerKeyDown);
      previouslyFocused?.focus();
    };
  }, [mobileOpen, onMobileClose]);

  return (
    <>
      <aside
        className={`relative hidden h-full shrink-0 border-r border-stone-200 bg-white transition-[width] duration-300 ease-out motion-reduce:transition-none lg:block ${
          collapsed ? "w-20" : "w-64"
        }`}
      >
        <div
          className={`h-full overflow-y-auto py-6 ${collapsed ? "px-3" : "px-4"}`}
        >
          <SidebarNavigation collapsed={collapsed} />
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

      {mobileOpen ? (
        <div
          id="mobile-sidebar"
          className="fixed inset-0 z-50 lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-labelledby="mobile-navigation-title"
        >
          <button
            type="button"
            onClick={onMobileClose}
            aria-label="Close navigation"
            className="absolute inset-0 bg-brand-950/45"
          />
          <aside
            ref={mobilePanelRef}
            className="relative flex h-full w-[min(20rem,calc(100%-3rem))] flex-col bg-white shadow-[16px_0_40px_rgba(46,7,21,0.18)]"
          >
            <div className="flex h-16 shrink-0 items-center justify-between border-b border-stone-200 px-5">
              <h2
                id="mobile-navigation-title"
                className="text-base font-bold text-brand-900"
              >
                Navigation
              </h2>
              <button
                ref={mobileCloseRef}
                type="button"
                onClick={onMobileClose}
                aria-label="Close navigation"
                className="grid size-11 place-items-center rounded-xl text-stone-600 transition-colors hover:bg-stone-100 hover:text-stone-950 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700"
              >
                <X aria-hidden="true" size={20} strokeWidth={1.8} />
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto px-4 py-6">
              <SidebarNavigation collapsed={false} onNavigate={onMobileClose} />
            </div>
          </aside>
        </div>
      ) : null}
    </>
  );
}
