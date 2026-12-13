"use client";

import { useEffect } from "react";
import "@/lib/pwa/install"; // starts listening for the install prompt early

/** Installs the service worker (phone notifications + offline rider screens). Production only. */
export function RegisterServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch(() => undefined);
  }, []);
  return null;
}
