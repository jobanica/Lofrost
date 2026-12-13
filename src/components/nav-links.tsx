"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { LogoutButton } from "./logout-button";
import { Icon, type IconName } from "./nav-icons";

export type NavItem = { href: string; label: string; icon: IconName };

/** The menu item for this page: the longest href that is the path or a folder above it. */
function activeHref(items: NavItem[], pathname: string): string | undefined {
  let best: string | undefined;
  for (const { href } of items) {
    if ((pathname === href || pathname.startsWith(`${href}/`)) && (!best || href.length > best.length)) best = href;
  }
  return best;
}

/** Computer/tablet: the left menu. The open page is a white tab joined to the white panel. */
export function SideNav({ items }: { items: NavItem[] }) {
  const current = activeHref(items, usePathname());
  return (
    <nav aria-label="Menu" className="flex flex-col gap-1 py-3">
      {items.map((item) => {
        const active = item.href === current;
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={
              active
                ? "nav-tab relative ml-4 flex min-h-12 items-center gap-3 rounded-l-full bg-white pl-5 text-base font-semibold text-brand-700"
                : "mx-4 flex min-h-12 items-center gap-3 rounded-full px-5 text-base font-medium text-brand-100 hover:bg-white/10 hover:text-white"
            }
          >
            <Icon name={item.icon} className="h-5 w-5 shrink-0" />
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}

const PIN_HREF = "/account/pin";

/**
 * Phone: tab bar fixed at the bottom with the first 4 menu items and "More". More opens a sheet with
 * the rest of the menu, Change PIN and Log out.
 */
export function BottomNav({ items, userName, roleLabel }: { items: NavItem[]; userName: string; roleLabel: string }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const current = activeHref(items, pathname);
  const main = items.filter((i) => i.href !== PIN_HREF);
  const tabs = main.slice(0, 4);
  const rest = [...main.slice(4), ...items.filter((i) => i.href === PIN_HREF)];
  const moreActive = rest.some((i) => i.href === current);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const tab = (active: boolean) =>
    `flex min-h-16 flex-1 flex-col items-center justify-center gap-1 px-1 text-xs leading-tight ${
      active ? "font-semibold text-brand-600" : "font-medium text-slate-500 active:text-slate-800"
    }`;
  const iconWrap = (active: boolean) =>
    `flex h-8 w-12 items-center justify-center rounded-full ${active ? "bg-brand-100" : ""}`;

  return (
    <>
      <nav
        aria-label="Menu"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_16px_rgba(8,28,65,0.06)] lg:hidden print:hidden"
      >
        <div className="mx-auto flex max-w-xl">
          {tabs.map((item) => {
            const active = item.href === current;
            return (
              <Link key={item.href} href={item.href} aria-current={active ? "page" : undefined} className={tab(active)}>
                <span className={iconWrap(active)}>
                  <Icon name={item.icon} className="h-6 w-6" />
                </span>
                <span className="max-w-full truncate">{item.label}</span>
              </Link>
            );
          })}
          <button type="button" onClick={() => setOpen(true)} aria-expanded={open} className={tab(moreActive)}>
            <span className={iconWrap(moreActive)}>
              <Icon name="more" className="h-6 w-6" />
            </span>
            <span>More</span>
          </button>
        </div>
      </nav>

      {open ? (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="More">
          <button type="button" aria-label="Close" className="absolute inset-0 bg-brand-900/40" onClick={() => setOpen(false)} />
          <div className="absolute inset-x-0 bottom-0 max-h-[85vh] overflow-y-auto rounded-t-3xl bg-white px-4 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom))] shadow-2xl">
            <div className="mx-auto mb-3 h-1.5 w-12 rounded-full bg-slate-300" aria-hidden />
            <div className="mb-3 flex items-center justify-between gap-3 px-2">
              <div className="min-w-0">
                <p className="truncate text-lg font-bold text-slate-900">{userName}</p>
                <p className="text-sm text-slate-500">{roleLabel}</p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close"
                className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-700"
              >
                <Icon name="close" />
              </button>
            </div>
            <ul className={`grid gap-1 ${rest.length > 5 ? "grid-cols-2" : "grid-cols-1"}`}>
              {rest.map((item) => {
                const active = item.href === current;
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      onClick={() => setOpen(false)}
                      aria-current={active ? "page" : undefined}
                      className={`flex min-h-12 items-center gap-3 rounded-2xl px-2 text-base ${
                        active ? "bg-brand-50 font-semibold text-brand-700" : "font-medium text-slate-800 active:bg-slate-100"
                      }`}
                    >
                      <span className="flex h-10 w-10 items-center justify-center rounded-full bg-brand-50 text-brand-600">
                        <Icon name={item.icon} className="h-5 w-5" />
                      </span>
                      {item.label}
                    </Link>
                  </li>
                );
              })}
            </ul>
            <div className="mt-3 border-t border-slate-100 pt-3">
              <LogoutButton variant="sheet" />
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
