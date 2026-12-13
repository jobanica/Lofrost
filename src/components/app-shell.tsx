import Link from "next/link";
import type { ReactNode } from "react";
import { logoutAction } from "@/lib/auth/actions";
import type { CurrentUser } from "@/lib/auth/session";

export type NavItem = { href: string; label: string };

/** Header + simple nav shared by the admin, staff and partner sections. */
export function AppShell({
  user,
  nav,
  children,
}: {
  user: CurrentUser;
  nav: NavItem[];
  children: ReactNode;
}) {
  return (
    <div className="mx-auto flex min-h-screen max-w-3xl flex-col">
      <header className="sticky top-0 z-10 bg-brand-600 text-white shadow print:hidden">
        <div className="flex items-center justify-between gap-3 px-4 py-3">
          <div>
            <p className="text-lg font-bold tracking-wide">LOFROST</p>
            <p className="text-sm text-brand-100">{user.fullName}</p>
          </div>
          <form action={logoutAction}>
            <button type="submit" className="min-h-12 rounded-xl px-4 text-base font-medium ring-1 ring-white/60 active:bg-brand-700">
              Log out
            </button>
          </form>
        </div>
        {nav.length > 0 ? (
          <nav className="flex gap-1 overflow-x-auto px-2 pb-2">
            {nav.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="flex min-h-11 shrink-0 items-center rounded-lg px-3 text-base font-medium text-white/90 active:bg-brand-700"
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
