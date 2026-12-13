"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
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

/** Phone: one row of menu items under the top bar; the open page is a white pill. */
export function TopNav({ items }: { items: NavItem[] }) {
  const current = activeHref(items, usePathname());
  return (
    <nav aria-label="Menu" className="flex gap-1 overflow-x-auto px-3 pb-3">
      {items.map((item) => {
        const active = item.href === current;
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            ref={active ? (el) => el?.scrollIntoView({ block: "nearest", inline: "center" }) : undefined}
            className={`flex min-h-11 shrink-0 items-center gap-2 rounded-full px-4 text-base font-medium ${
              active ? "bg-white text-brand-800" : "text-white/85 active:bg-white/10"
            }`}
          >
            <Icon name={item.icon} className="h-5 w-5" />
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
