import { useLayoutEffect } from "react";
import { LogOut } from "lucide-react";
import { Link, NavLink, Outlet, useLocation, useMatch, useNavigationType } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { useAuth } from "../context/AuthContext";
import { KamaMark } from "./KamaMark";
import { ThemeToggle } from "./ThemeToggle";

export function AdminLayout() {
  const { user, logout } = useAuth();
  const inPortfolio = !useMatch("/admin/methodology");
  const { pathname } = useLocation();
  const navigation = useNavigationType();
  useLayoutEffect(() => {
    if (navigation === "PUSH") window.scrollTo(0, 0);
  }, [pathname, navigation]);

  return (
    <div className="admin-layout min-h-dvh">
      <a
        href="#admin-content"
        className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-background focus:p-3"
      >
        Skip to content
      </a>
      <header className="admin-mast admin-inverse">
        <div className="admin-gutter admin-toolbar">
          <div className="flex min-w-0 items-center py-3">
            <Link to="/admin" aria-label="Kama portfolio" className="inline-flex">
              <KamaMark inverse />
            </Link>
          </div>
          <nav aria-label="Admin" className="admin-navigation">
            <Link to="/admin" className="admin-nav-link" aria-current={inPortfolio ? "page" : undefined}>
              Portfolio
            </Link>
            <NavLink to="/admin/methodology" className="admin-nav-link">
              Methodology
            </NavLink>
          </nav>
          <div className="flex min-w-0 items-center justify-self-end gap-2 sm:gap-3">
            <span className="hidden max-w-48 truncate text-sm text-muted-foreground lg:inline">
              {user?.fullName || user?.email}
            </span>
            <ThemeToggle />
            <Button variant="outline" size="icon-lg" onClick={logout} aria-label="Sign out" title="Sign out">
              <LogOut className="size-4" />
            </Button>
          </div>
        </div>
      </header>
      <main id="admin-content" className="admin-gutter min-w-0 pb-12 sm:pb-16">
        <Outlet />
      </main>
    </div>
  );
}
