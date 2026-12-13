import Link from "next/link";
import { addDays } from "@/lib/dates";

/** ← [date] Show → for admin day boards. Plain links + GET form. */
export function DayPicker({ basePath, date, label }: { basePath: string; date: string; label: string }) {
  const arrow = "flex min-h-12 items-center rounded-xl px-3 text-base font-medium text-brand-700 ring-1 ring-slate-300";
  return (
    <div className="mb-4 flex items-center justify-between gap-2">
      <Link href={`${basePath}?date=${addDays(date, -1)}`} className={arrow} aria-label="Previous day">
        ←
      </Link>
      <form method="get" action={basePath} className="flex flex-1 items-center gap-2">
        <input type="date" name="date" defaultValue={date} aria-label={label} className="min-h-12 flex-1 rounded-xl border border-slate-300 bg-white px-3 text-base" />
        <button type="submit" className="min-h-12 rounded-xl bg-brand-600 px-4 text-base font-semibold text-white">
          Show
        </button>
      </form>
      <Link href={`${basePath}?date=${addDays(date, 1)}`} className={arrow} aria-label="Next day">
        →
      </Link>
    </div>
  );
}
