// Report rows → CSV (header + rows). Pure, so the columns can be unit-tested.
import { csvMoney, toCsv, type CsvCell } from "@/lib/csv";
import { PARTNER_STATUS } from "@/lib/labels";
import { formatMobile } from "@/lib/phone";
import type { AgingRow, CollectorRow, ConsumptionRow, InactiveRow, SalesRow } from "./data";
import { percent, type SalesGroup } from "./params";

export type CsvFile = { filename: string; body: string };

const file = (name: string, header: string[], rows: CsvCell[][]): CsvFile => ({
  filename: `lofrost-${name}.csv`,
  body: toCsv(header, rows),
});

export function agingCsv(rows: AgingRow[], today: string): CsvFile {
  return file(
    `unpaid-by-age-${today}`,
    ["Store", "Barangay", "Status", "Collector", "Balance", "Today", "1-7 days", "8-14 days", "15-30 days", "Over 30 days",
     "Oldest unpaid delivery", "GCash waiting for check"],
    rows.map((r) => [
      r.store_name, r.barangay, PARTNER_STATUS[r.partner_status], r.collector_name,
      csvMoney(r.balance_centavos), csvMoney(r.current_centavos), csvMoney(r.days_1_7_centavos),
      csvMoney(r.days_8_14_centavos), csvMoney(r.days_15_30_centavos), csvMoney(r.days_over_30_centavos),
      r.oldest_unpaid_date, csvMoney(r.pending_gcash_centavos),
    ]),
  );
}

const SALES_FIRST_COLUMNS: Record<SalesGroup, string[]> = {
  partner: ["Store", "Barangay"],
  product: ["Product", "Unit", "Qty"],
  day: ["Day"],
  week: ["Week starting (Mon)"],
  month: ["Month"],
};

export function salesCsv(rows: SalesRow[], group: SalesGroup, from: string, to: string): CsvFile {
  return file(
    `sales-by-${group}-${from}-to-${to}`,
    [...SALES_FIRST_COLUMNS[group], "Orders", "Sales", "Cost", "Gross profit", "Margin %"],
    rows.map((r) => {
      const first: CsvCell[] =
        group === "partner" ? [r.label, r.detail] : group === "product" ? [r.label, r.detail, r.qty] : [r.group_key];
      return [
        ...first, r.order_count, csvMoney(r.sales_centavos), csvMoney(r.cost_centavos),
        csvMoney(r.gross_profit_centavos), percent(r.gross_profit_centavos, r.sales_centavos),
      ];
    }),
  );
}

export function consumptionCsv(rows: ConsumptionRow[], today: string): CsvFile {
  const weeks = rows[0]?.week_starts ?? [];
  return file(
    `premix-per-week-${today}`,
    ["Store", "Barangay", ...weeks.map((w) => `Week of ${w}`), "This week so far", "Last 4 weeks", "4 weeks before", "Change %"],
    rows.map((r) => [
      r.store_name, r.barangay, ...r.weekly_packs, r.this_week_packs, r.recent_packs, r.previous_packs, r.change_pct,
    ]),
  );
}

export function inactiveCsv(rows: InactiveRow[], today: string): CsvFile {
  return file(
    `stores-not-ordering-${today}`,
    ["Store", "Owner", "Barangay", "Mobile", "Last order", "Days without order"],
    rows.map((r) => [
      r.store_name, r.owner_name, r.barangay, r.mobile ? formatMobile(r.mobile) : null,
      r.last_order_date ?? "Never", r.days_without_order,
    ]),
  );
}

export function collectorsCsv(rows: CollectorRow[], from: string, to: string): CsvFile {
  return file(
    `collector-results-${from}-to-${to}`,
    ["Collector", "Stores to visit", "Visited", "Collected", "Partial", "Not collected", "Not visited", "Already paid",
     "Store closed", "No cash", "Promised a date", "Amount to collect", "Amount collected", "Collected %"],
    rows.map((r) => [
      r.collector_name ?? "No collector", r.tasks, r.visited, r.collected, r.partial, r.not_collected, r.not_visited,
      r.paid_elsewhere, r.store_closed, r.no_cash, r.promised_date, csvMoney(r.due_centavos),
      csvMoney(r.collected_centavos), percent(r.collected_centavos, r.due_centavos),
    ]),
  );
}
