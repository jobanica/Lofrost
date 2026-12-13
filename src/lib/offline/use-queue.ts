"use client";

import { useEffect, useState } from "react";
import { listQueue, QUEUE_EVENT, type QueueItem } from "./queue";

/** The phone's unsent actions, kept up to date. null until loaded. */
export function useQueue(): QueueItem[] | null {
  const [items, setItems] = useState<QueueItem[] | null>(null);
  useEffect(() => {
    let alive = true;
    const load = () =>
      listQueue()
        .then((list) => alive && setItems(list))
        .catch(() => alive && setItems([]));
    load();
    window.addEventListener(QUEUE_EVENT, load);
    return () => {
      alive = false;
      window.removeEventListener(QUEUE_EVENT, load);
    };
  }, []);
  return items;
}
