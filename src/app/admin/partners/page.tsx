import Link from "next/link";
import { PageTitle } from "@/components/app-shell";
import { Badge, Empty, LinkButton } from "@/components/bits";
import { createClient } from "@/lib/supabase/server";
import { PARTNER_STATUS, PARTNER_STATUS_TONE, type PartnerStatus } from "@/lib/labels";
import { formatMobile } from "@/lib/phone";

export const metadata = { title: "Partners · LOFROST" };

const FILTERS: { value: string; label: string }[] = [
  { value: "", label: "All" },
  { value: "active", label: "Active" },
  { value: "paused", label: "Paused" },
  { value: "pulled_out", label: "Pulled out" },
];

type Row = {
  id: string;
  store_name: string;
  owner_name: string;
  mobile: string | null;
  barangay: string | null;
  status: PartnerStatus;
  routes: { name: string } | null;
  collector: { full_name: string } | null;
};

export default async function PartnersPage(props: PageProps<"/admin/partners">) {
  const sp = await props.searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim() : "";
  const status = typeof sp.status === "string" && sp.status in PARTNER_STATUS ? sp.status : "";

  const supabase = await createClient();
  let query = supabase
    .from("partners")
    .select("id, store_name, owner_name, mobile, barangay, status, routes(name), collector:profiles!partners_assigned_collector_id_fkey(full_name)")
    .order("store_name");
  if (status) query = query.eq("status", status);
  if (q) {
    const term = `%${q.replace(/[%_,()]/g, " ")}%`;
    query = query.or(`store_name.ilike.${term},owner_name.ilike.${term},barangay.ilike.${term}`);
  }
  const { data, error } = await query;
  const partners = (data ?? []) as unknown as Row[];

  return (
    <>
      <div className="mb-4 flex items-start justify-between gap-3">
        <PageTitle>Partners</PageTitle>
        <LinkButton href="/admin/partners/new">+ Add</LinkButton>
      </div>

      <form className="mb-3">
        {status ? <input type="hidden" name="status" value={status} /> : null}
        <input
          name="q"
          defaultValue={q}
          placeholder="Search store, owner or barangay"
          className="min-h-12 w-full rounded-xl border border-slate-300 bg-white px-4 text-lg"
        />
      </form>
      <div className="mb-4 flex gap-2 overflow-x-auto">
        {FILTERS.map((f) => (
          <Link
            key={f.value}
            href={{ pathname: "/admin/partners", query: { ...(q ? { q } : {}), ...(f.value ? { status: f.value } : {}) } }}
            className={`flex min-h-11 shrink-0 items-center rounded-full px-4 text-base ${
              status === f.value ? "bg-brand-600 text-white" : "bg-white text-slate-700 ring-1 ring-slate-300"
            }`}
          >
            {f.label}
          </Link>
        ))}
      </div>

      {error ? <p className="text-red-700">Could not load partners.</p> : null}
      {partners.length === 0 && !error ? <Empty>No partners found.</Empty> : null}
      <ul className="space-y-3">
        {partners.map((p) => (
          <li key={p.id}>
            <Link href={`/admin/partners/${p.id}`} className="block rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200 active:bg-slate-50">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-lg font-semibold">{p.store_name}</p>
                  <p className="text-base text-slate-600">
                    {p.owner_name}
                    {p.mobile ? ` · ${formatMobile(p.mobile)}` : ""}
                  </p>
                  <p className="text-sm text-slate-500">
                    {[p.barangay, p.routes?.name ? `Route: ${p.routes.name}` : null, p.collector ? `Collector: ${p.collector.full_name}` : null]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                </div>
                <Badge tone={PARTNER_STATUS_TONE[p.status]}>{PARTNER_STATUS[p.status]}</Badge>
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
