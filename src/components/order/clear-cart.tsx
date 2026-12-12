"use client";

import { useEffect } from "react";

/** Shown on the order page right after placing it: the saved cart on this phone is done. */
export function ClearCart({ storageKey }: { storageKey: string }) {
  useEffect(() => {
    localStorage.removeItem(storageKey);
  }, [storageKey]);
  return null;
}
