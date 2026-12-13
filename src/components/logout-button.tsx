"use client";

import { logoutAction } from "@/lib/auth/actions";
import { clearOfflineData } from "@/lib/offline/clear";

/**
 * Log out. First removes what this phone keeps for offline use (saved pages and the unsent-actions
 * list, after asking if anything is still unsent), so the next person on a shared phone cannot see it.
 */
export function LogoutButton() {
  return (
    <form
      action={async () => {
        if (await clearOfflineData()) await logoutAction();
      }}
    >
      <button type="submit" className="min-h-12 rounded-xl px-4 text-base font-medium ring-1 ring-white/60 active:bg-brand-700">
        Log out
      </button>
    </form>
  );
}
