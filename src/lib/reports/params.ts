// Report options read from the URL. Pure, so they can be unit-tested.
import { statementPeriod, type StatementPeriod } from "@/lib/statement";
import { todayPH } from "@/lib/dates";

export const SALES_GROUPS = [
  { key: "partner", label: "By store" },
  { key: "product", label: "By product" },
  { key: "day", label: "By day" },
  { key: "week", label: "By week" },
  { key: "month", label: "By month" },
] as const;
export type SalesGroup = (typeof SALES_GROUPS)[number]["key"];

type Param = string | string[] | undefined;
const one = (v: Param) => (Array.isArray(v) ? v[0] : v);

/** ?by= for the sales report. Default: by store. */
export function salesGroup(v: Param): SalesGroup {
  const key = one(v);
  return SALES_GROUPS.find((g) => g.key === key)?.key ?? "partner";
}

/** ?period= / ?from= / ?to= — this month (default), last month, or any dates. */
export function reportPeriod(params: { period?: Param; from?: Param; to?: Param }, today: string = todayPH()): StatementPeriod {
  return statementPeriod(params, today);
}

/** Whole-number percent of part / whole, or null when whole is 0. 1 of 3 → 33. */
export function percent(part: number, whole: number): number | null {
  if (!whole) return null;
  return Math.round((part * 100) / whole);
}

/** "2026-12" → "Dec 2026" (month groups of the sales report). */
export function formatMonth(ym: string): string {
  const d = new Date(`${ym}-01T00:00:00Z`);
  return new Intl.DateTimeFormat("en-PH", { month: "short", year: "numeric", timeZone: "UTC" }).format(d);
}
