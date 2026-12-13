"use client";

import { useEffect } from "react";

/**
 * Asks the service worker to keep this list and the given pages on the phone, so the rider /
 * collector can open them later without signal. Runs once each time the list is shown online.
 */
export function CacheForOffline({ urls }: { urls: string[] }) {
  const key = urls.join("|");
  useEffect(() => {
    if (!("serviceWorker" in navigator) || !navigator.onLine) return;
    let cancelled = false;
    navigator.serviceWorker.ready
      .then((reg) => {
        if (cancelled) return;
        const pages = [window.location.pathname, ...key.split("|").filter(Boolean)];
        reg.active?.postMessage({ type: "cache-pages", urls: pages });
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [key]);
  return null;
}
