import type { NextRequest } from "next/server";
import { requireRole } from "@/lib/auth/session";
import { todayPH } from "@/lib/dates";
import { getAging, getCollectorResults, getConsumption, getInactive, getSales } from "@/lib/reports/data";
import { agingCsv, collectorsCsv, consumptionCsv, inactiveCsv, salesCsv, type CsvFile } from "@/lib/reports/exports";
import { reportPeriod, salesGroup } from "@/lib/reports/params";

// GET /admin/reports/export?report=aging|sales|consumption|inactive|collectors (+ the report's
// own options) → CSV download. Admin only (the report functions check it again in Postgres).
export async function GET(request: NextRequest) {
  await requireRole("admin");
  const q = request.nextUrl.searchParams;
  const params = { period: q.get("period") ?? undefined, from: q.get("from") ?? undefined, to: q.get("to") ?? undefined };
  const today = todayPH();

  let result: { csv?: CsvFile; error?: string };
  switch (q.get("report")) {
    case "aging": {
      const { rows, error } = await getAging();
      result = { csv: agingCsv(rows, today), error };
      break;
    }
    case "sales": {
      const { from, to } = reportPeriod(params, today);
      const group = salesGroup(q.get("by") ?? undefined);
      const { rows, error } = await getSales(from, to, group);
      result = { csv: salesCsv(rows, group, from, to), error };
      break;
    }
    case "consumption": {
      const { rows, error } = await getConsumption();
      result = { csv: consumptionCsv(rows, today), error };
      break;
    }
    case "inactive": {
      const { rows, error } = await getInactive();
      result = { csv: inactiveCsv(rows, today), error };
      break;
    }
    case "collectors": {
      const { from, to } = reportPeriod(params, today);
      const { rows, error } = await getCollectorResults(from, to);
      result = { csv: collectorsCsv(rows, from, to), error };
      break;
    }
    default:
      result = { error: "Unknown report." };
  }

  if (result.error || !result.csv) {
    return new Response(result.error ?? "Could not make the file.", { status: 400, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }
  return new Response(result.csv.body, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${result.csv.filename}"`,
      "Cache-Control": "no-store",
    },
  });
}
