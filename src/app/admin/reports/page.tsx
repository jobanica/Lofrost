import Link from "next/link";
import { PageTitle } from "@/components/app-shell";

export const metadata = { title: "Reports · LOFROST" };

const REPORTS = [
  { href: "/admin/reports/aging", label: "Unpaid by age", hint: "Who owes, and for how long" },
  { href: "/admin/reports/sales", label: "Sales and profit", hint: "By store, product, day, week or month" },
  { href: "/admin/reports/consumption", label: "Premix per week", hint: "Spot stores that slowed down" },
  { href: "/admin/reports/inactive", label: "Stores not ordering", hint: "No order for a number of days" },
  { href: "/admin/reports/collectors", label: "Collector results", hint: "Visits and amount collected" },
];

export default function ReportsPage() {
  return (
    <>
      <PageTitle subtitle="Every report can be downloaded as a CSV file for Excel or Google Sheets.">Reports</PageTitle>
      <ul className="space-y-3">
        {REPORTS.map((r) => (
          <li key={r.href}>
            <Link href={r.href} className="block rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200 active:bg-slate-50">
              <p className="text-lg font-semibold text-brand-700">{r.label}</p>
              <p className="text-base text-slate-600">{r.hint}</p>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
