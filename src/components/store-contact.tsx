import { Card } from "@/components/bits";
import { formatMobile } from "@/lib/phone";

export type StoreContact = {
  owner_name: string;
  mobile: string | null;
  address: string | null;
  barangay: string | null;
  latitude: number | null;
  longitude: number | null;
};

/** Owner, address, and big Call / Directions buttons for riders and collectors. */
export function StoreContactCard({ store }: { store: StoreContact | null }) {
  return (
    <Card className="mb-6 space-y-3">
      <div>
        <p className="text-base font-semibold">{store?.owner_name}</p>
        <p className="text-base text-slate-700">
          {store?.address}
          {store?.barangay ? `, ${store.barangay}` : ""}
        </p>
      </div>
      <div className="grid grid-cols-2 gap-2">
        {store?.mobile ? (
          <a href={`tel:${store.mobile}`} className="flex min-h-12 items-center justify-center rounded-xl bg-white text-base font-semibold text-brand-700 ring-1 ring-brand-600">
            Call {formatMobile(store.mobile)}
          </a>
        ) : null}
        {store?.latitude != null && store?.longitude != null ? (
          <a
            href={`https://www.google.com/maps/dir/?api=1&destination=${store.latitude},${store.longitude}`}
            target="_blank"
            rel="noreferrer"
            className="flex min-h-12 items-center justify-center rounded-xl bg-white text-base font-semibold text-brand-700 ring-1 ring-brand-600"
          >
            Directions
          </a>
        ) : null}
      </div>
    </Card>
  );
}
