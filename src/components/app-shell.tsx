import Link from "next/link";
import type { ReactNode } from "react";
import type { CurrentUser } from "@/lib/auth/session";
import { LogoWide } from "./brand";
import { LogoutButton } from "./logout-button";

export type NavItem = { href: string; label: string };

/** Header + simple nav shared by the admin, staff and partner sections. */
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
  return (
    <div className="mx-auto flex min-h-screen max-w-3xl flex-col">
      <header className="sticky top-0 z-10 bg-brand-900 text-white shadow print:hidden">
        <div className="flex items-center justify-between gap-3 px-4 py-3">
          <div className="min-w-0">
            <LogoWide height={36} />
            <p className="mt-1 truncate text-sm text-brand-100">{user.fullName}</p>
          </div>
          <div className="flex items-center gap-2">
            {alerts ? (
              <Link
                href={alerts.href}
                data-testid="bell"
                aria-label={alerts.unread > 0 ? `Notifications, ${alerts.unread} new` : "Notifications"}
                className="relative flex h-12 w-12 items-center justify-center rounded-xl ring-1 ring-white/60 active:bg-brand-800"
              >
                <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                  <path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9" strokeLinecap="round" strokeLinejoin="round" />
                  <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                {alerts.unread > 0 ? (
                  <span className="absolute -top-1.5 -right-1.5 min-w-6 rounded-full bg-red-600 px-1.5 text-center text-sm font-bold leading-6 text-white">
                    {alerts.unread > 99 ? "99+" : alerts.unread}
                  </span>
                ) : null}
              </Link>
            ) : null}
            <LogoutButton />
          </div>
        </div>
        {nav.length > 0 ? (
          <nav className="flex gap-1 overflow-x-auto px-2 pb-2">
            {nav.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="flex min-h-11 shrink-0 items-center rounded-lg px-3 text-base font-medium text-white/90 active:bg-brand-800"
              >
                {item.label}
              </Link>
            ))}
          </nav>
        ) : null}
      </header>
      <main className="flex-1 px-4 py-5">{children}</main>
    </div>
  );
}

export function PageTitle({ children, subtitle }: { children: ReactNode; subtitle?: ReactNode }) {
  return (
    <div className="mb-5">
      <h1 className="text-2xl font-bold text-slate-900">{children}</h1>
      {subtitle ? <p className="mt-1 text-base text-slate-600">{subtitle}</p> : null}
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
