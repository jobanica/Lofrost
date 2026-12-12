import type { MyStore } from "@/lib/orders/data";

/** Shown when the login is not linked to a store yet, or the store cannot order right now. */
export function StoreNotReady({ store }: { store: MyStore | null }) {
  const text = !store
    ? "Your store is not set up yet. Please contact LOFROST."
    : store.status === "paused"
      ? "Ordering is paused for your store. Please contact LOFROST."
      : "Your store is no longer active. Please contact LOFROST.";
  return <p className="rounded-2xl bg-amber-50 p-5 text-base text-amber-900 ring-1 ring-amber-200">{text}</p>;
}
