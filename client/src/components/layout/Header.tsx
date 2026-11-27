import { UserRound } from "lucide-react";
import { useState } from "react";
import { NavLink, Link } from "react-router-dom";
import { useAuth } from "../../contexts/auth";
import { hasPermission } from "../../lib/access-control";
import {
  administrationNavigation,
  personalNavigation,
  systemNavigation,
} from "../../lib/navigation";

export default function Header() {
  const auth = useAuth();
  const [failedPhotoUrl, setFailedPhotoUrl] = useState<string | null>(null);
  if (auth.status !== "authenticated") return null;
  const { session } = auth;
  const showPhoto =
    session.avatarUrl !== null && session.avatarUrl !== failedPhotoUrl;

  const navigation = [
    ...personalNavigation,
    ...administrationNavigation,
    ...systemNavigation,
  ].filter((item) => hasPermission(session.permissions, item.permission));

  return (
    <header className="shrink-0 border-b border-stone-200 bg-white">
      <div className="flex h-16 items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <div className="min-w-0">
          <Link to="/" className="block">
            <p className="truncate text-base font-bold tracking-[-0.01em] text-brand-900 sm:text-lg">
              My IDP Self Learning Report
            </p>
          </Link>
        </div>
        
        <div className="ml-auto flex items-center gap-3">
          <div className="hidden text-right sm:block">
            <p className="max-w-56 truncate text-sm font-semibold text-stone-900">
              {session.email}
            </p>
            <p className="mt-0.5 max-w-56 truncate text-xs text-stone-500">
              {session.unit ?? "Unit belum tersedia"}
            </p>
          </div>
          <span className="grid size-10 shrink-0 place-items-center overflow-hidden rounded-full bg-brand-50 text-brand-800">
            {showPhoto ? (
              <img
                src={session.avatarUrl ?? undefined}
                alt={`Foto profil ${session.email}`}
                className="size-full object-cover"
                referrerPolicy="no-referrer"
                onError={() => setFailedPhotoUrl(session.avatarUrl)}
              />
            ) : (
              <UserRound
                aria-label="Foto profil belum tersedia"
                size={19}
                strokeWidth={1.8}
              />
            )}
          </span>
        </div>
      </div>

      <nav
        aria-label="Navigasi utama mobile"
        className="flex h-12 items-stretch gap-1 overflow-x-auto px-3 lg:hidden"
      >
        {navigation.map(({ label, to, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            className={({ isActive }) =>
              `flex shrink-0 items-center gap-2 border-b-2 px-3 text-sm font-medium transition-colors ${
                isActive
                  ? "border-brand-700 text-brand-800"
                  : "border-transparent text-stone-500 hover:text-stone-900"
              }`
            }
          >
            <Icon aria-hidden="true" size={16} strokeWidth={1.8} />
            {label}
          </NavLink>
        ))}
      </nav>
    </header>
  );
}
