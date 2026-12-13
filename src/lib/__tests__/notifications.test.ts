import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { safeAppPath } from "../notifications/paths";
import { consoleSmsProvider, getSmsProvider, smsText } from "../notifications/sms";
import { isFinalDbError } from "../db-errors";

describe("safeAppPath", () => {
  it("keeps links inside the person's own section", () => {
    expect(safeAppPath("/partner/orders/123", "partner")).toBe("/partner/orders/123");
    expect(safeAppPath("/partner", "partner")).toBe("/partner");
    expect(safeAppPath("/admin/payments?status=pending_verification", "admin")).toBe("/admin/payments?status=pending_verification");
  });

  it("sends anything else to the notifications list", () => {
    for (const bad of ["https://evil.example", "//evil.example/x", "/\\evil.example", "javascript:alert(1)", "/admin/orders/1", "/partnerx", "", null, 42]) {
      expect(safeAppPath(bad, "partner")).toBe("/partner/notifications");
    }
    expect(safeAppPath("/partner/pay", "admin")).toBe("/admin/notifications");
  });
});

describe("SMS", () => {
  it("is short and plain", () => {
    expect(smsText("Order confirmed", "Your order LF-1 is confirmed.")).toBe("LOFROST: Order confirmed. Your order LF-1 is confirmed.");
    const long = smsText("T", "x".repeat(400));
    expect(long.length).toBe(300);
    expect(long.endsWith("...")).toBe(true);
  });

  it("uses the console provider unless another is chosen", async () => {
    expect(getSmsProvider().name).toBe("console");
    const log = vi.spyOn(console, "info").mockImplementation(() => undefined);
    await expect(consoleSmsProvider.send("+639171110001", "hi")).resolves.toEqual({ ok: true });
    expect(log).toHaveBeenCalledWith("[sms:console] to +639171110001: hi");
    log.mockRestore();
  });
});

describe("offline sync errors", () => {
  it("final errors are refused for good; others are tried again", () => {
    for (const code of ["22023", "P0002", "23505", "42501", "23514", "23503", "22P02"]) {
      expect(isFinalDbError({ code, message: "x" })).toBe(true);
    }
    for (const code of ["08006", "57014", "40001", ""]) {
      expect(isFinalDbError({ code, message: "x" })).toBe(false);
    }
  });
});
