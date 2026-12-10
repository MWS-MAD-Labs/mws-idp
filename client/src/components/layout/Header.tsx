import { ExternalLink, Menu, UserRound } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../../contexts/auth";
import { backendUrl } from "../../lib/api";
import { hasPermission } from "../../lib/access-control";
import { personalNavigation } from "../../lib/navigation";

type HeaderProps = {
  showNavigationTrigger: boolean;
  mobileNavigationOpen: boolean;
  onToggleMobileNavigation: () => void;
};

export default function Header({
  showNavigationTrigger,
  mobileNavigationOpen,
  onToggleMobileNavigation,
}: HeaderProps) {
  const auth = useAuth();
  const [failedPhotoUrl, setFailedPhotoUrl] = useState<string | null>(null);
  const [profileOpen, setProfileOpen] = useState(false);
  const profileRef = useRef<HTMLDivElement>(null);
  const profileButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!profileOpen) return;
    function closeOnOutsidePress(event: PointerEvent) {
      if (!profileRef.current?.contains(event.target as Node)) {
        setProfileOpen(false);
      }
    }
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      setProfileOpen(false);
      profileButtonRef.current?.focus();
    }
    document.addEventListener("pointerdown", closeOnOutsidePress);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsidePress);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [profileOpen]);

  if (auth.status !== "authenticated") return null;
  const { session } = auth;
  const showPhoto =
    session.avatarUrl !== null && session.avatarUrl !== failedPhotoUrl;

  const profileNavigation = personalNavigation.filter((item) =>
    hasPermission(session.permissions, item.permission),
  );

  return (
    <header className="relative z-30 shrink-0 border-b border-stone-200 bg-white">
      <div className="flex min-h-16 items-center justify-between gap-2 px-3 sm:gap-4 sm:px-6 lg:px-8">
        {showNavigationTrigger ? (
          <button
            type="button"
            onClick={onToggleMobileNavigation}
            aria-expanded={mobileNavigationOpen}
            aria-controls="mobile-sidebar"
            aria-label={mobileNavigationOpen ? "Close navigation" : "Open navigation"}
            className="grid size-11 shrink-0 place-items-center rounded-xl text-brand-800 transition-colors hover:bg-brand-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700 lg:hidden"
          >
            <Menu aria-hidden="true" size={21} strokeWidth={1.8} />
          </button>
        ) : null}
        <div className="min-w-0">
          <Link to="/" className="block">
            <p className="truncate text-base font-bold tracking-[-0.01em] text-brand-900 sm:text-lg">
              My IDP Self Learning Report
            </p>
          </Link>
        </div>

        <div
          ref={profileRef}
          className="relative ml-auto flex items-center gap-3"
        >
          <span className="hidden min-w-0 text-right sm:block">
            <span className="block max-w-56 truncate text-sm font-semibold text-stone-900">
              {session.full_name ?? session.email}
            </span>
            <span className="mt-0.5 block max-w-56 truncate text-xs text-stone-500">
              {session.unit ?? "Unit not available"}
            </span>
          </span>
          <button
            ref={profileButtonRef}
            type="button"
            onClick={() => setProfileOpen((value) => !value)}
            aria-expanded={profileOpen}
            aria-controls="profile-menu"
            aria-label={profileOpen ? "Close profile menu" : "Open profile menu"}
            className="grid size-11 shrink-0 place-items-center rounded-full transition-colors hover:bg-stone-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700"
          >
            <span className="grid size-10 place-items-center overflow-hidden rounded-full bg-brand-50 text-brand-800">
              {showPhoto ? (
                <img
                  src={session.avatarUrl ?? undefined}
                  alt=""
                  className="size-full object-cover"
                  referrerPolicy="no-referrer"
                  onError={() => setFailedPhotoUrl(session.avatarUrl)}
                />
              ) : (
                <UserRound aria-hidden="true" size={19} strokeWidth={1.8} />
              )}
            </span>
          </button>

          {profileOpen ? (
            <div
              id="profile-menu"
              aria-label="Profile menu"
              className="absolute right-0 top-[calc(100%+0.5rem)] w-72 overflow-hidden rounded-2xl bg-white shadow-[0_14px_36px_rgba(46,7,21,0.16)]"
            >
              <div className="border-b border-stone-100 px-4 py-4 sm:hidden">
                <p className="truncate text-sm font-semibold text-stone-900">
                  {session.full_name ?? session.email}
                </p>
                <p className="mt-1 truncate text-xs text-stone-500">
                  {session.unit ?? "Unit not available"}
                </p>
              </div>
              <div className="p-2">
                {profileNavigation.map(({ label, to, icon: Icon }) => (
                  <Link
                    key={to}
                    to={to}
                    onClick={() => setProfileOpen(false)}
                    className="flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-semibold text-stone-700 transition-colors hover:bg-brand-50 hover:text-brand-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700"
                  >
                    <Icon aria-hidden="true" size={18} strokeWidth={1.8} />
                    {label}
                  </Link>
                ))}
                <a
                  href={backendUrl("/auth/hub")}
                  className="flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-semibold text-stone-700 transition-colors hover:bg-brand-50 hover:text-brand-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700"
                >
                  <ExternalLink
                    aria-hidden="true"
                    size={18}
                    strokeWidth={1.8}
                  />
                  Back to Hub
                </a>
              </div>
            </div>
          ) : null}

        </div>
      </div>
    </header>
  );
}
