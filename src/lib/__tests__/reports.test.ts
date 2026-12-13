import { describe, expect, it } from "vitest";
import { csvMoney, toCsv } from "../csv";
import { inactiveCsv, salesCsv, agingCsv } from "../reports/exports";
import { formatMonth, percent, reportPeriod, salesGroup } from "../reports/params";
import { inactiveDaysSchema } from "../validation";

const lines = (csv: string) => csv.replace(/^﻿/, "").trimEnd().split("\r\n");

describe("CSV", () => {
  it("money as plain numbers a spreadsheet can add", () => {
    expect(csvMoney(123450)).toBe("1234.50");
    expect(csvMoney(5)).toBe("0.05");
    expect(csvMoney(-500)).toBe("-5.00");
    expect(() => csvMoney(1.5)).toThrow();
  });

  it("starts with a BOM and uses CRLF", () => {
    const csv = toCsv(["A", "B"], [[1, "x"]]);
    expect(csv.startsWith("﻿")).toBe(true);
    expect(csv).toBe("﻿A,B\r\n1,x\r\n");
  });

  it("quotes commas, quotes and new lines; empty for null", () => {
    expect(toCsv(["Store", "Note"], [['Mely\'s "Best", Store', "two\nlines"], [null, undefined]])).toBe(
      '\uFEFFStore,Note\r\n"Mely\'s ""Best"", Store","two\nlines"\r\n,\r\n',
    );
  });

  it("text cannot run as a spreadsheet formula, numbers stay numbers", () => {
    expect(lines(toCsv(["x"], [["=HYPERLINK(1)"], ["+63917"], ["@SUM"], ["-5.00"], ["-x"]]))).toEqual([
      "x",
      "'=HYPERLINK(1)",
      "'+63917",
      "'@SUM",
      "-5.00",
      "'-x",
    ]);
  });
});

describe("report options", () => {
  it("sales grouping defaults to by store", () => {
    expect(salesGroup(undefined)).toBe("partner");
    expect(salesGroup("product")).toBe("product");
    expect(salesGroup(["month", "day"])).toBe("month");
    expect(salesGroup("year")).toBe("partner");
  });

  it("period: this month by default, custom dates when valid", () => {
    expect(reportPeriod({}, "2026-12-13")).toEqual({ from: "2026-12-01", to: "2026-12-13", period: "this_month" });
    expect(reportPeriod({ period: "custom", from: "2026-11-01", to: "2026-11-15" }, "2026-12-13")).toMatchObject({
      from: "2026-11-01",
      to: "2026-11-15",
    });
  });

  it("percent rounds and has no value when the total is 0", () => {
    expect(percent(1, 3)).toBe(33);
    expect(percent(53000, 227000)).toBe(23);
    expect(percent(5, 0)).toBeNull();
  });

  it("month label", () => {
    expect(formatMonth("2026-12")).toBe("Dec 2026");
  });

  it("days for the not-ordering alert: 1 to 365 whole days", () => {
    expect(inactiveDaysSchema.parse({ inactive_partner_days: "21" })).toEqual({ inactive_partner_days: 21 });
    expect(inactiveDaysSchema.safeParse({ inactive_partner_days: "0" }).success).toBe(false);
    expect(inactiveDaysSchema.safeParse({ inactive_partner_days: "2.5" }).success).toBe(false);
    expect(inactiveDaysSchema.safeParse({ inactive_partner_days: "400" }).success).toBe(false);
  });
});

describe("report CSV files", () => {
  const sale = {
    group_key: "p1", label: "Vanilla Premix 1kg", detail: "pack", order_count: 4, qty: 6,
    sales_centavos: 227000, cost_centavos: 174000, gross_profit_centavos: 53000,
  };

  it("sales by product has quantity and margin", () => {
    const f = salesCsv([sale], "product", "2026-12-01", "2026-12-13");
    expect(f.filename).toBe("lofrost-sales-by-product-2026-12-01-to-2026-12-13.csv");
    expect(lines(f.body)).toEqual([
      "Product,Unit,Qty,Orders,Sales,Cost,Gross profit,Margin %",
      "Vanilla Premix 1kg,pack,6,4,2270.00,1740.00,530.00,23",
    ]);
  });

  it("sales by week shows the week start", () => {
    const f = salesCsv([{ ...sale, group_key: "2026-12-07", qty: null }], "week", "2026-12-01", "2026-12-13");
    expect(lines(f.body)[1]).toBe("2026-12-07,4,2270.00,1740.00,530.00,23");
  });

  it("stores not ordering: local mobile format and 'Never'", () => {
    const f = inactiveCsv(
      [{ partner_id: "x", store_name: "Bago Store", owner_name: "Lito", barangay: null, mobile: "+639171110009", last_order_date: null, days_without_order: 30 }],
      "2026-12-13",
    );
    expect(lines(f.body)[1]).toBe("Bago Store,Lito,,0917 111 0009,Never,30");
  });

  it("unpaid by age: buckets in pesos", () => {
    const f = agingCsv(
      [{
        partner_id: "x", store_name: "Nena", barangay: "Bago Aplaya", partner_status: "paused", collector_name: null,
        balance_centavos: 106500, current_centavos: 22500, days_1_7_centavos: 0, days_8_14_centavos: 76000,
        days_15_30_centavos: 0, days_over_30_centavos: 8000, oldest_unpaid_date: "2026-11-03", pending_gcash_centavos: 0,
      }],
      "2026-12-13",
    );
    expect(lines(f.body)[1]).toBe("Nena,Bago Aplaya,Paused,,1065.00,225.00,0.00,760.00,0.00,80.00,2026-11-03,0.00");
  });
});
