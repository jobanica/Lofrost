import Link from "next/link";
import type { ReactNode } from "react";
import type { CurrentUser } from "@/lib/auth/session";
import { LogoWide } from "./brand";
import { LogoutButton } from "./logout-button";
import { Icon } from "./nav-icons";
import { BottomNav, SideNav, type NavItem } from "./nav-links";

export type { NavItem };

const ROLE_LABEL: Record<CurrentUser["role"], string> = { admin: "Admin", staff: "Staff", partner: "Store owner" };

/**
 * Page frame shared by the admin, staff and partner sections.
 * Computer/tablet (lg): navy menu on the left, the page in a white panel beside it.
 * Phone: white top bar (logo, bell) and a tab bar at the bottom (see BottomNav).
 */
export function AppShell({
  user,
  nav,
  alerts,
  children,
}: {
  user: CurrentUser;
  nav: NavItem[];
  /** Bell with the number of unread notifications (admin and partner). */
  alerts?: { href: string; unread: number };
  children: ReactNode;
}) {
  const home = nav[0]?.href ?? "/";
  return (
    <div className="min-h-screen lg:flex lg:p-4 print:block print:p-0">
      <aside className="hidden w-64 shrink-0 rounded-l-[28px] bg-brand-900 text-white lg:block print:hidden">
        <div className="sticky top-4 flex h-[calc(100vh-2rem)] flex-col">
          <Link href={home} className="block px-7 pt-7 pb-3" aria-label="LOFROST home">
            <LogoWide height={44} />
          </Link>
          <div className="flex-1 overflow-y-auto pt-3">
            <SideNav items={nav} />
          </div>
          <div className="border-t border-white/10 px-4 py-4">
            <LogoutButton variant="side" />
          </div>
        </div>
      </aside>

      <header className="sticky top-0 z-20 border-b border-slate-100 bg-white/95 backdrop-blur lg:hidden print:hidden">
        <div className="flex items-center justify-between gap-3 px-4 py-2.5">
          <Link href={home} aria-label="LOFROST home" className="shrink-0">
            <LogoWide height={40} />
          </Link>
          <div className="flex items-center gap-2">
            {alerts ? <Bell alerts={alerts} variant="header" /> : null}
            <span
              className="flex h-12 w-12 items-center justify-center rounded-full bg-brand-100 text-base font-bold text-brand-800"
              title={user.fullName}
              aria-label={user.fullName}
            >
              {initials(user.fullName)}
            </span>
          </div>
        </div>
      </header>
      {nav.length > 0 ? <BottomNav items={nav} userName={user.fullName} roleLabel={ROLE_LABEL[user.role]} /> : null}

      <div className="min-w-0 flex-1 lg:rounded-r-[28px] lg:bg-white lg:shadow-[0_8px_30px_rgba(8,28,65,0.06)] print:shadow-none">
        <div className="hidden items-center justify-end gap-3 px-8 pt-6 lg:flex print:hidden">
          {alerts ? <Bell alerts={alerts} variant="panel" /> : null}
          <div className="flex items-center gap-3 rounded-full py-1 pr-4 pl-1 ring-1 ring-slate-200">
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-brand-100 text-base font-bold text-brand-800">
              {initials(user.fullName)}
            </span>
            <span className="leading-tight">
              <span className="block text-sm font-semibold text-slate-900">{user.fullName}</span>
              <span className="block text-xs text-slate-500">{ROLE_LABEL[user.role]}</span>
            </span>
          </div>
        </div>
        <main className="mx-auto w-full max-w-3xl px-4 pt-5 pb-[calc(var(--tabbar-h)+1.5rem)] lg:max-w-5xl lg:px-10 lg:pt-2 lg:pb-10">{children}</main>
      </div>
    </div>
  );
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const letters = parts.length > 1 ? parts[0][0] + parts[parts.length - 1][0] : (parts[0] ?? "?").slice(0, 2);
  return letters.toUpperCase();
}

function Bell({ alerts, variant }: { alerts: { href: string; unread: number }; variant: "header" | "panel" }) {
  return (
    <Link
      href={alerts.href}
      data-testid={variant === "header" ? "bell" : "bell-panel"}
      aria-label={alerts.unread > 0 ? `Notifications, ${alerts.unread} new` : "Notifications"}
      className={`relative flex h-12 w-12 items-center justify-center rounded-xl ${
        variant === "header"
          ? "rounded-full bg-slate-100 text-brand-800 active:bg-slate-200"
          : "bg-brand-50 text-brand-700 hover:bg-brand-100"
      }`}
    >
      <Icon name="bell" />
      {alerts.unread > 0 ? (
        <span className="absolute -top-1.5 -right-1.5 min-w-6 rounded-full bg-red-600 px-1.5 text-center text-sm font-bold leading-6 text-white">
          {alerts.unread > 99 ? "99+" : alerts.unread}
        </span>
      ) : null}
    </Link>
  );
}

export function PageTitle({ children, subtitle }: { children: ReactNode; subtitle?: ReactNode }) {
  return (
    <div className="mb-5">
      <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 lg:text-3xl">{children}</h1>
      {subtitle ? <p className="mt-1 text-base text-slate-500">{subtitle}</p> : null}
    </div>
  );
}

export function ComingSoon({ phase, children }: { phase: number; children: ReactNode }) {
  return (
    <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-5 text-slate-600">
      <p className="text-base">{children}</p>
      <p className="mt-2 text-sm text-slate-500">Coming in Phase {phase}.</p>
    </div>
  );
}
