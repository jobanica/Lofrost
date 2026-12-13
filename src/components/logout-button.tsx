"use client";

import { logoutAction } from "@/lib/auth/actions";
import { clearOfflineData } from "@/lib/offline/clear";
import { Icon } from "./nav-icons";

/**
 * Log out. First removes what this phone keeps for offline use (saved pages and the unsent-actions
 * list, after asking if anything is still unsent), so the next person on a shared phone cannot see it.
 */
export function LogoutButton({ variant = "header" }: { variant?: "header" | "side" | "sheet" }) {
  return (
    <form
      action={async () => {
        if (await clearOfflineData()) await logoutAction();
      }}
    >
      <button
        type="submit"
        className={
          variant === "side"
            ? "flex min-h-12 w-full items-center gap-3 rounded-full px-5 text-base font-medium text-brand-100 hover:bg-white/10 hover:text-white"
            : variant === "sheet"
              ? "flex min-h-12 w-full items-center gap-3 rounded-2xl px-2 text-base font-medium text-red-700 active:bg-red-50"
              : "min-h-12 rounded-xl px-4 text-base font-medium ring-1 ring-white/60 active:bg-brand-800"
        }
      >
        {variant === "side" ? <Icon name="logout" className="h-5 w-5" /> : null}
        {variant === "sheet" ? (
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-red-50">
            <Icon name="logout" className="h-5 w-5" />
          </span>
        ) : null}
        Log out
      </button>
    </form>
  );
}
