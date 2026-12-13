"use client";

import { useSyncExternalStore } from "react";
import { canInstall, promptInstall, subscribeInstall } from "@/lib/pwa/install";

const HIDE_KEY = "lofrost-install-hidden";
const hideListeners = new Set<() => void>();

type Mode = "none" | "android" | "ios";

function subscribe(listener: () => void) {
  const off = subscribeInstall(listener);
  hideListeners.add(listener);
  return () => {
    off();
    hideListeners.delete(listener);
  };
}

function currentMode(): Mode {
  const standalone =
    window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
  if (standalone || localStorage.getItem(HIDE_KEY) === "1") return "none";
  if (canInstall()) return "android";
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
  return ios ? "ios" : "none";
}

function hide() {
  localStorage.setItem(HIDE_KEY, "1");
  hideListeners.forEach((l) => l());
}

/** "Add LOFROST to your home screen": Chrome's install box, or steps for iPhone. */
export function InstallPrompt() {
  const mode = useSyncExternalStore(subscribe, currentMode, () => "none" as Mode);
  if (mode === "none") return null;
  return (
    <div className="mb-5 rounded-2xl bg-brand-50 p-4 ring-1 ring-brand-100" data-testid="install-prompt">
      <p className="text-lg font-semibold">Add LOFROST to your home screen</p>
      {mode === "android" ? (
        <p className="mt-1 text-base text-slate-700">Open LOFROST like an app, without the browser.</p>
      ) : (
        <p className="mt-1 text-base text-slate-700">
          In Safari, tap the <span className="font-semibold">Share</span> button, then{" "}
          <span className="font-semibold">Add to Home Screen</span>.
        </p>
      )}
      <div className="mt-3 flex gap-2">
        {mode === "android" ? (
          <button
            type="button"
            onClick={() => void promptInstall().then((yes) => yes && hide())}
            className="min-h-12 flex-1 rounded-xl bg-brand-600 px-4 text-base font-semibold text-white active:bg-brand-700"
          >
            Install
          </button>
        ) : null}
        <button type="button" onClick={hide} className="min-h-12 flex-1 rounded-xl bg-white px-4 text-base font-semibold ring-1 ring-slate-300">
          Not now
        </button>
      </div>
    </div>
  );
}
