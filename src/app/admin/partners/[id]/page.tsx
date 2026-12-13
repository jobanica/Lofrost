import Link from "next/link";
import { notFound } from "next/navigation";
import { PageTitle } from "@/components/app-shell";
import { Badge, Card, Detail, Empty, LinkButton, Section } from "@/components/bits";
import { createClient } from "@/lib/supabase/server";
import { signedUrls } from "@/lib/storage";
import { formatDate } from "@/lib/dates";
import { formatMobile } from "@/lib/phone";
import { formatBalance, formatPeso } from "@/lib/money";
import { getBalanceSummary } from "@/lib/payments/data";
import { describeSchedule } from "@/lib/schedule";
import { PARTNER_STATUS, PARTNER_STATUS_TONE, PAYMENT_PREFERENCE } from "@/lib/labels";
import { PARTNER_COLUMNS, type PartnerRow } from "../data";
import { SpecialPrices } from "./special-prices";

export const metadata = { title: "Partner · LOFROST" };


type AssignmentRow = {
  id: string;
  start_date: string;
  end_date: string | null;
  machines: { id: string; code: string; model: string };
};

export default async function PartnerPage(props: PageProps<"/admin/partners/[id]">) {
  const { id } = await props.params;
  const supabase = await createClient();
  const { data } = await supabase.from("partners").select(PARTNER_COLUMNS).eq("id", id).maybeSingle();
  if (!data) notFound();
  const partner = data as unknown as PartnerRow;

  const [login, collector, route, assignments, prices, products, photos, summary] = await Promise.all([
    partner.profile_id
      ? supabase.from("profiles").select("full_name, mobile, is_active").eq("id", partner.profile_id).maybeSingle()
      : Promise.resolve({ data: null }),
    partner.assigned_collector_id
      ? supabase.from("profiles").select("full_name").eq("id", partner.assigned_collector_id).maybeSingle()
      : Promise.resolve({ data: null }),
    partner.route_id
      ? supabase.from("routes").select("name").eq("id", partner.route_id).maybeSingle()
      : Promise.resolve({ data: null }),
    supabase
      .from("machine_assignments")
      .select("id, start_date, end_date, machines(id, code, model)")
      .eq("partner_id", id)
      .order("start_date", { ascending: false }),
    supabase.from("partner_prices").select("product_id, price_centavos").eq("partner_id", id),
    supabase.from("products").select("id, name, unit, selling_price_centavos, is_active").order("name"),
    signedUrls("partner-photos", partner.store_photo_path ? [partner.store_photo_path] : []),
    getBalanceSummary(id),
  ]);

  const machineRows = (assignments.data ?? []) as unknown as AssignmentRow[];
  const current = machineRows.filter((a) => a.end_date === null);
  const past = machineRows.filter((a) => a.end_date !== null);
  const photoUrl = partner.store_photo_path ? photos[partner.store_photo_path] : undefined;
  const mapsUrl =
    partner.latitude !== null && partner.longitude !== null
      ? `https://www.google.com/maps/search/?api=1&query=${partner.latitude},${partner.longitude}`
      : null;

  return (
    <>
      <p className="mb-2">
        <Link href="/admin/partners" className="text-base text-brand-700">
          ← All partners
        </Link>
      </p>
      <div className="mb-4 flex items-start justify-between gap-3">
        <PageTitle subtitle={partner.owner_name}>{partner.store_name}</PageTitle>
        <Badge tone={PARTNER_STATUS_TONE[partner.status]}>{PARTNER_STATUS[partner.status]}</Badge>
      </div>

      <Card className="mb-8">
        <p className="text-base text-slate-600">{summary.balance < 0 ? "Advance payment (credit)" : "Unpaid balance"}</p>
        <p className="text-3xl font-bold" data-testid="balance">{formatBalance(summary.balance).replace(" advance", "")}</p>
        {summary.pendingGcash > 0 ? (
          <p className="mt-1 text-base text-amber-800">{formatPeso(summary.pendingGcash)} GCash waiting for check</p>
        ) : null}
        <div className="mt-3 grid grid-cols-2 gap-2">
          <LinkButton href={`/admin/payments/new?partner=${id}`}>Record payment</LinkButton>
          <LinkButton href={`/admin/partners/${id}/statement`} variant="secondary">
            Statement
          </LinkButton>
        </div>
      </Card>

      <Section title="Details" action={<LinkButton href={`/admin/partners/${id}/edit`} variant="secondary">Edit</LinkButton>}>
        <Card>
          {photoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL
            <img src={photoUrl} alt={`${partner.store_name} store`} className="mb-3 h-48 w-full rounded-xl object-cover" />
          ) : null}
          <dl className="divide-y divide-slate-100">
            <Detail label="Store mobile">{partner.mobile ? formatMobile(partner.mobile) : null}</Detail>
            <Detail label="Address">{[partner.address, partner.barangay].filter(Boolean).join(", ")}</Detail>
            <Detail label="GPS pin">
              {mapsUrl ? (
                <a href={mapsUrl} target="_blank" rel="noreferrer" className="text-brand-700 underline">
                  Open in Google Maps
                </a>
              ) : null}
            </Detail>
            <Detail label="Usually pays by">{PAYMENT_PREFERENCE[partner.payment_preference]}</Detail>
            <Detail label="Collection">{describeSchedule(partner)}</Detail>
            <Detail label="Collector">{collector.data?.full_name}</Detail>
            <Detail label="Route">{route.data?.name}</Detail>
            <Detail label="Login">
              {login.data
                ? `${login.data.full_name} · ${formatMobile(login.data.mobile)}${login.data.is_active ? "" : " (inactive)"}`
                : "No login yet"}
            </Detail>
            <Detail label="Notes">{partner.notes}</Detail>
          </dl>
        </Card>
      </Section>

      <Section title="Machines">
        {current.length === 0 ? <Empty>No machine at this store right now.</Empty> : null}
        <ul className="space-y-2">
          {current.map((a) => (
            <li key={a.id}>
              <Link href={`/admin/machines/${a.machines.id}`} className="block rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
                <p className="text-lg font-semibold">{a.machines.code}</p>
                <p className="text-base text-slate-600">
                  {a.machines.model} · since {formatDate(a.start_date)}
                </p>
              </Link>
            </li>
          ))}
        </ul>
        {past.length > 0 ? (
          <details className="mt-3">
            <summary className="min-h-11 cursor-pointer py-2 text-base text-brand-700">Past machines ({past.length})</summary>
            <ul className="space-y-1 text-base text-slate-700">
              {past.map((a) => (
                <li key={a.id}>
                  {a.machines.code}: {formatDate(a.start_date)} – {formatDate(a.end_date!)}
                </li>
              ))}
            </ul>
          </details>
        ) : null}
      </Section>

      <Section title="Special prices">
        <SpecialPrices
          partnerId={id}
          products={(products.data ?? []).map((p) => ({
            id: p.id,
            label: `${p.name} (${p.unit})`,
            normalPrice: formatPeso(p.selling_price_centavos),
            isActive: p.is_active,
          }))}
          prices={(prices.data ?? []).map((p) => ({ productId: p.product_id, price: formatPeso(p.price_centavos) }))}
        />
      </Section>
    </>
  );
}
