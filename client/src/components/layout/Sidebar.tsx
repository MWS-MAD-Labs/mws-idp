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
}: {
  label: string;
  items: NavigationItem[];
}) {
  const auth = useAuth();
  if (auth.status !== "authenticated") return null;
  const visibleItems = items.filter((item) =>
    hasPermission(auth.session.permissions, item.permission),
  );
  if (visibleItems.length === 0) return null;

  return (
    <div>
      <p className="px-3 text-xs font-semibold uppercase tracking-[0.08em] text-stone-400">
        {label}
      </p>
      <div className="mt-2 space-y-1">
        {visibleItems.map(({ label: itemLabel, to, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            className={({ isActive }) =>
              `flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700 ${
                isActive
                  ? "bg-brand-50 text-brand-900"
                  : "text-stone-600 hover:bg-stone-100 hover:text-stone-950"
              }`
            }
          >
            <Icon aria-hidden="true" size={18} strokeWidth={1.8} />
            <span className="truncate">{itemLabel}</span>
          </NavLink>
        ))}
      </div>
    </div>
  );
}

export default function Sidebar() {
  return (
    <aside className="hidden w-64 shrink-0 overflow-y-auto border-r border-stone-200 bg-white px-4 py-6 lg:block">
      <nav aria-label="Navigasi aplikasi" className="space-y-7">
        <NavigationGroup label="IDP Saya" items={personalNavigation} />
        <NavigationGroup label="Administrasi" items={administrationNavigation} />
        <NavigationGroup label="Sistem" items={systemNavigation} />
      </nav>
    </aside>
  );
}
