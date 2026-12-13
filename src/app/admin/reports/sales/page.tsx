import { PageTitle } from "@/components/app-shell";
import { Card, Empty, Section } from "@/components/bits";
import { PeriodPicker } from "@/components/payments/statement-view";
import { BackToReports, Chips, CsvLink, Figure } from "@/components/reports/report-bits";
import { formatDate } from "@/lib/dates";
import { formatPeso } from "@/lib/money";
import { getSales, type SalesRow } from "@/lib/reports/data";
import { SALES_GROUPS, formatMonth, percent, reportPeriod, salesGroup, type SalesGroup } from "@/lib/reports/params";

export const metadata = { title: "Sales and profit · LOFROST" };

function rowTitle(r: SalesRow, group: SalesGroup) {
  if (group === "day") return formatDate(r.group_key);
  if (group === "week") return `Week of ${formatDate(r.group_key)}`;
  if (group === "month") return formatMonth(r.group_key);
  return r.label;
}

const margin = (profit: number, sales: number) => {
  const p = percent(profit, sales);
  return p === null ? "—" : `${p}%`;
};

export default async function SalesPage({ searchParams }: PageProps<"/admin/reports/sales">) {
  const sp = await searchParams;
  const period = reportPeriod(sp);
  const group = salesGroup(sp.by);
  const { rows, error } = await getSales(period.from, period.to, group);
  const sum = (k: "sales_centavos" | "cost_centavos" | "gross_profit_centavos") => rows.reduce((s, r) => s + r[k], 0);
  const periodQuery: Record<string, string> =
    period.period === "custom" ? { period: "custom", from: period.from, to: period.to } : period.period === "last_month" ? { period: "last_month" } : {};
  const orders = group === "product" ? null : rows.reduce((s, r) => s + r.order_count, 0);

  return (
    <>
      <BackToReports />
      <PageTitle subtitle="Delivered orders, by the day they were delivered. Profit = selling price − cost price.">Sales and profit</PageTitle>
      <Chips
        label="Group sales"
        current={group}
        items={SALES_GROUPS.map((g) => ({
          key: g.key,
          label: g.label,
          href: `/admin/reports/sales?${new URLSearchParams({ ...periodQuery, by: g.key }).toString()}`,
        }))}
      />
      <PeriodPicker basePath="/admin/reports/sales" period={period} keep={{ by: group }} />
      {error ? <p className="mb-4 text-red-700">{error}</p> : null}

      <Card className="mb-5">
        <p className="mb-2 text-sm text-slate-600">
          {formatDate(period.from)} – {formatDate(period.to)}
        </p>
        <div className="space-y-1" data-testid="sales-total">
          {orders !== null ? <Figure label="Orders delivered">{orders}</Figure> : null}
          <Figure label="Sales">{formatPeso(sum("sales_centavos"))}</Figure>
          <Figure label="Cost">{formatPeso(sum("cost_centavos"))}</Figure>
          <Figure label="Gross profit" strong testId="sales-profit">
            {formatPeso(sum("gross_profit_centavos"))}
          </Figure>
          <Figure label="Margin">{margin(sum("gross_profit_centavos"), sum("sales_centavos"))}</Figure>
        </div>
        <div className="mt-4">
          <CsvLink report="sales" params={{ ...periodQuery, by: group }} />
        </div>
      </Card>

      <Section title={SALES_GROUPS.find((g) => g.key === group)!.label}>
        {rows.length === 0 && !error ? (
          <Empty>No deliveries in these dates.</Empty>
        ) : (
          <ul className="space-y-3">
            {rows.map((r) => (
              <li key={r.group_key} className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200" data-testid="sales-row">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-lg font-semibold">{rowTitle(r, group)}</p>
                    <p className="text-sm text-slate-600">
                      {group === "product"
                        ? `${r.qty} ${r.detail ?? ""} · ${r.order_count} ${r.order_count === 1 ? "order" : "orders"}`
                        : [group === "partner" ? r.detail : null, `${r.order_count} ${r.order_count === 1 ? "order" : "orders"}`]
                            .filter(Boolean)
                            .join(" · ")}
                    </p>
                  </div>
                  <p className="shrink-0 text-lg font-bold">{formatPeso(r.sales_centavos)}</p>
                </div>
                <p className="mt-1 text-base text-slate-700">
                  Profit {formatPeso(r.gross_profit_centavos)} · {margin(r.gross_profit_centavos, r.sales_centavos)}
                </p>
              </li>
            ))}
          </ul>
        )}
      </Section>
    </>
  );
}
