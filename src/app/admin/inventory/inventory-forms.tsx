"use client";

import { useActionState, useRef, useState, useTransition } from "react";
import { adjustStockAction, recordStockInAction } from "@/lib/inventory/actions";
import type { FormState } from "@/lib/auth/actions";
import { ActionForm, Alert, Field, MoneyField, Select, SubmitButton, Textarea } from "@/components/ui";
import { centavosToInput, formatPeso, parsePesoToCentavos } from "@/lib/money";
import { ADJUSTMENT_REASON, keysOf, type AdjustmentReason } from "@/lib/labels";
import { newId } from "@/lib/ids";

export type StockInProduct = {
  id: string;
  name: string;
  unit: string;
  tracks_batches: boolean;
  is_active: boolean;
  cost_centavos: number | null;
};

type Line = { rowId: string; product_id: string; qty: string; unit_cost: string; batch_no: string; expiry_date: string };
const blankLine = (): Line => ({ rowId: newId(), product_id: "", qty: "", unit_cost: "", batch_no: "", expiry_date: "" });

/** Supplier delivery with any number of product lines. Premix lines ask for batch no. + expiry. */
export function StockInForm({ products, today, idempotencyKey }: { products: StockInProduct[]; today: string; idempotencyKey: string }) {
  const [supplier, setSupplier] = useState("");
  const [reference, setReference] = useState("");
  const [received, setReceived] = useState(today);
  const [notes, setNotes] = useState("");
  const [lines, setLines] = useState<Line[]>(() => [blankLine()]);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const submitting = useRef(false);
  const byId = new Map(products.map((p) => [p.id, p]));

  const update = (rowId: string, patch: Partial<Line>) =>
    setLines((ls) => ls.map((l) => (l.rowId === rowId ? { ...l, ...patch } : l)));

  const lineTotal = (l: Line) => {
    const cost = parsePesoToCentavos(l.unit_cost);
    const qty = Number(l.qty);
    return cost !== null && Number.isInteger(qty) && qty > 0 ? cost * qty : null;
  };
  const total = lines.reduce((sum, l) => sum + (lineTotal(l) ?? 0), 0);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting.current) return;
    submitting.current = true;
    setError(null);
    startTransition(async () => {
      try {
        const result = await recordStockInAction({
          supplier_name: supplier,
          reference_no: reference,
          received_date: received,
          notes,
          items: lines.map((l) => ({
            product_id: l.product_id,
            qty: l.qty,
            unit_cost: l.unit_cost,
            batch_no: l.batch_no,
            expiry_date: l.expiry_date,
          })),
          idempotency_key: idempotencyKey,
        });
        if (result?.error) setError(result.error);
      } catch {
        setError("Could not reach the server. Check your internet and tap Save again.");
      } finally {
        submitting.current = false;
      }
    });
  }

  return (
    <form onSubmit={submit} className="space-y-5">
      <div className="space-y-4 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
        <Field label="Supplier" value={supplier} onChange={(e) => setSupplier(e.target.value)} required maxLength={200} />
        <Field
          label="Supplier DR / invoice no. (optional)"
          value={reference}
          onChange={(e) => setReference(e.target.value)}
          maxLength={100}
        />
        <Field label="Date received" type="date" value={received} max={today} onChange={(e) => setReceived(e.target.value)} required />
      </div>

      <div className="space-y-3">
        <h2 className="text-lg font-semibold">Products received</h2>
        {lines.map((l, i) => {
          const product = byId.get(l.product_id);
          const lt = lineTotal(l);
          return (
            <fieldset key={l.rowId} className="space-y-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
              <legend className="sr-only">Line {i + 1}</legend>
              <Select
                label={`Product ${i + 1}`}
                value={l.product_id}
                onChange={(e) => {
                  const p = byId.get(e.target.value);
                  update(l.rowId, {
                    product_id: e.target.value,
                    // Start from the current cost price; change it if the supplier charged differently.
                    unit_cost: l.unit_cost || (p?.cost_centavos != null ? centavosToInput(p.cost_centavos) : ""),
                  });
                }}
                required
              >
                <option value="" disabled>
                  Choose a product
                </option>
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                    {p.is_active ? "" : " (hidden)"}
                  </option>
                ))}
              </Select>
              <div className="grid grid-cols-2 gap-3">
                <Field
                  label={`Quantity${product ? ` (${product.unit})` : ""}`}
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={999999}
                  value={l.qty}
                  onChange={(e) => update(l.rowId, { qty: e.target.value })}
                  required
                />
                <MoneyField label="Cost per unit" value={l.unit_cost} onChange={(e) => update(l.rowId, { unit_cost: e.target.value })} required />
              </div>
              {product?.tracks_batches ? (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <Field label="Batch no." value={l.batch_no} onChange={(e) => update(l.rowId, { batch_no: e.target.value })} required maxLength={100} />
                  <Field label="Expiry date" type="date" value={l.expiry_date} onChange={(e) => update(l.rowId, { expiry_date: e.target.value })} required />
                </div>
              ) : null}
              <div className="flex items-center justify-between">
                <p className="text-base text-slate-600">{lt !== null ? `Line total ${formatPeso(lt)}` : ""}</p>
                {lines.length > 1 ? (
                  <button
                    type="button"
                    onClick={() => setLines((ls) => ls.filter((x) => x.rowId !== l.rowId))}
                    className="min-h-11 rounded-lg px-3 text-base font-medium text-red-700 active:bg-red-50"
                  >
                    Remove line
                  </button>
                ) : null}
              </div>
            </fieldset>
          );
        })}
        <button
          type="button"
          onClick={() => setLines((ls) => [...ls, blankLine()])}
          disabled={lines.length >= 100}
          className="min-h-12 w-full rounded-xl border-2 border-dashed border-brand-600 bg-white px-4 text-base font-semibold text-brand-700 active:bg-brand-50"
        >
          + Add another product
        </button>
      </div>

      <Textarea label="Notes (optional)" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={1000} />

      <div className="flex items-center justify-between rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
        <p className="text-lg font-semibold">Total cost</p>
        <p className="text-xl font-bold" data-testid="stock-in-total">{formatPeso(total)}</p>
      </div>
      <Alert kind="error">{error}</Alert>
      <button
        type="submit"
        disabled={pending}
        aria-busy={pending}
        className="min-h-14 w-full rounded-xl bg-brand-600 px-4 text-lg font-bold text-white active:bg-brand-700 disabled:bg-brand-500/60"
      >
        {pending ? "Saving…" : "Save stock in"}
      </button>
    </form>
  );
}

/** Manual adjustment with a required reason. Damaged / expired can only remove. */
export function AdjustStockForm({ productId, unit, initialKey }: { productId: string; unit: string; initialKey: string }) {
  const [reason, setReason] = useState<AdjustmentReason | "">("");
  const [direction, setDirection] = useState<"remove" | "add">("remove");
  const [state, formAction, pending] = useActionState<FormState & { nextKey?: string }, FormData>(async (prev, fd) => {
    const result = await adjustStockAction(prev, fd);
    return { ...result, nextKey: result.success ? newId() : prev.nextKey };
  }, {});
  const key = state.nextKey ?? initialKey;
  const canAdd = reason === "count_correction";

  return (
    <ActionForm key={key} action={formAction} pending={pending} className="space-y-4">
      <input type="hidden" name="product_id" value={productId} />
      <input type="hidden" name="idempotency_key" value={key} />
      <Select
        label="Reason"
        name="reason"
        value={reason}
        onChange={(e) => {
          const r = e.target.value as AdjustmentReason;
          setReason(r);
          if (r !== "count_correction") setDirection("remove");
        }}
        required
      >
        <option value="" disabled>
          Choose a reason
        </option>
        {keysOf(ADJUSTMENT_REASON).map((r) => (
          <option key={r} value={r}>
            {ADJUSTMENT_REASON[r]}
          </option>
        ))}
      </Select>
      <fieldset>
        <legend className="mb-1 block text-sm font-medium text-slate-700">Add or remove</legend>
        <div className="grid grid-cols-2 gap-2">
          {(["remove", "add"] as const).map((d) => (
            <label
              key={d}
              className={`flex min-h-12 items-center justify-center gap-2 rounded-xl text-base font-semibold ring-1 ${
                direction === d ? "bg-brand-600 text-white ring-brand-600" : "bg-white text-slate-700 ring-slate-300"
              } ${d === "add" && !canAdd ? "opacity-40" : ""}`}
            >
              <input
                type="radio"
                name="direction"
                value={d}
                checked={direction === d}
                disabled={d === "add" && !canAdd}
                onChange={() => setDirection(d)}
                className="sr-only"
              />
              {d === "remove" ? "− Remove" : "+ Add"}
            </label>
          ))}
        </div>
        {!canAdd ? <p className="mt-1 text-sm text-slate-500">Only a count correction can add stock.</p> : null}
      </fieldset>
      <Field label={`How many (${unit})`} name="qty" type="number" inputMode="numeric" min={1} max={999999} required />
      <Textarea label="Notes (optional)" name="notes" rows={2} maxLength={500} />
      <Alert kind="error">{state.error}</Alert>
      <Alert kind="success">{state.success}</Alert>
      <SubmitButton pendingText="Saving…">Save adjustment</SubmitButton>
    </ActionForm>
  );
}
