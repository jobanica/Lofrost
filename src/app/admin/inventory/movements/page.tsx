import Link from "next/link";
import { PageTitle } from "@/components/app-shell";
import { Empty, FilterTabs } from "@/components/bits";
import { getMovements } from "@/lib/inventory/data";
import { keysOf, MOVEMENT_TYPE, type MovementType } from "@/lib/labels";
import { MovementList } from "../movement-list";

export const metadata = { title: "Movement log · LOFROST" };

export default async function MovementsPage({ searchParams }: PageProps<"/admin/inventory/movements">) {
  const { type: raw } = await searchParams;
  const type = keysOf(MOVEMENT_TYPE).includes(raw as MovementType) ? (raw as MovementType) : undefined;
  const { movements, error } = await getMovements({ type, limit: 200 });
  const chips = [
    { label: "All", href: "/admin/inventory/movements", active: !type },
    ...keysOf(MOVEMENT_TYPE).map((t) => ({ label: MOVEMENT_TYPE[t], href: `/admin/inventory/movements?type=${t}`, active: type === t })),
  ];

  return (
    <>
      <Link href="/admin/inventory" className="mb-3 inline-flex min-h-11 items-center text-base text-brand-700">
        ← Inventory
      </Link>
      <PageTitle subtitle="Every stock change, newest first (last 200). Entries can never be edited or deleted.">
        Movement log
      </PageTitle>
      <FilterTabs items={chips} label="Filter by type" />
      {error ? <p className="mb-4 text-red-700">{error}</p> : null}
      {movements.length === 0 && !error ? <Empty>No stock movements yet.</Empty> : <MovementList movements={movements} />}
    </>
  );
}
