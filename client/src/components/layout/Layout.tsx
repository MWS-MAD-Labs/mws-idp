import {
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useLocation } from "react-router-dom";
import Header from "./Header";
import Sidebar from "./Sidebar";
import { useAuth } from "../../contexts/auth";
import { hasPermission } from "../../lib/access-control";

type LayoutProps = {
  children: ReactNode;
};

export default function Layout({ children }: LayoutProps) {
  const { pathname } = useLocation();
  const auth = useAuth();
  const mainRef = useRef<HTMLElement>(null);
  const [mobileNavigationOpen, setMobileNavigationOpen] = useState(false);
  const closeMobileNavigation = useCallback(
    () => setMobileNavigationOpen(false),
    [],
  );
  const hasSidebar =
    auth.status === "authenticated" &&
    (auth.session.canReviewIdpRequests ||
      auth.session.isMentor ||
      hasPermission(auth.session.permissions, "staff.read") ||
      hasPermission(auth.session.permissions, "audit.read"));

  useLayoutEffect(() => {
    window.scrollTo({ top: 0 });
    mainRef.current?.scrollTo({ top: 0 });
  }, [pathname]);

  return (
    <div className="flex h-[100dvh] min-h-0 w-full flex-col overflow-hidden bg-white">
      <Header
        showNavigationTrigger={hasSidebar}
        mobileNavigationOpen={mobileNavigationOpen}
        onToggleMobileNavigation={() =>
          setMobileNavigationOpen((value) => !value)
        }
      />
      <div className="flex min-h-0 flex-1">
        {hasSidebar ? (
          <Sidebar
            mobileOpen={mobileNavigationOpen}
            onMobileClose={closeMobileNavigation}
          />
        ) : null}
        <main
          ref={mainRef}
          className="min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain bg-stone-50/60"
        >
          {children}
        </main>
      </div>
    </div>
  );
}
