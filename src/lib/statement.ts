// Which dates a statement of account covers. Pure, so it can be unit-tested.
import { addDays, isIsoDate, todayPH } from "./dates";

export type PeriodKey = "this_month" | "last_month" | "custom";
export type StatementPeriod = { from: string; to: string; period: PeriodKey };

/** Reads ?period= / ?from= / ?to=. Default: this month so far. Bad custom dates fall back to it. */
export function statementPeriod(
  params: { period?: string | string[]; from?: string | string[]; to?: string | string[] },
  today: string = todayPH(),
): StatementPeriod {
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const firstOfMonth = `${today.slice(0, 7)}-01`;
  const period = one(params.period);
  if (period === "last_month") {
    const lastDay = addDays(firstOfMonth, -1);
    return { from: `${lastDay.slice(0, 7)}-01`, to: lastDay, period: "last_month" };
  }
  const from = one(params.from);
  const to = one(params.to);
  if (period === "custom" && isIsoDate(from) && isIsoDate(to) && from <= to) {
    return { from, to, period: "custom" };
  }
  return { from: firstOfMonth, to: today, period: "this_month" };
}
