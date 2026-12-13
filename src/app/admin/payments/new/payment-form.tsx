"use client";

import { useActionState, useState } from "react";
import { recordPaymentAction } from "@/lib/payments/actions";
import type { FormState } from "@/lib/auth/actions";
import { PhotoInput } from "@/components/photo-input";
import { ActionForm, Alert, Field, MoneyField, Select, SubmitButton, Textarea } from "@/components/ui";
import { formatBalance } from "@/lib/money";

export type StoreOption = { id: string; store_name: string; status: string; balance: number; pendingGcash: number };

export function RecordPaymentForm({
  stores,
  initialPartnerId,
  today,
  idempotencyKey,
}: {
  stores: StoreOption[];
  initialPartnerId: string;
  today: string;
  idempotencyKey: string;
}) {
  const [state, formAction, pending] = useActionState<FormState, FormData>(recordPaymentAction, {});
  const [partnerId, setPartnerId] = useState(initialPartnerId);
  const [method, setMethod] = useState<"cash" | "gcash">("cash");
  const store = stores.find((s) => s.id === partnerId);

  return (
    <ActionForm action={formAction} pending={pending} className="space-y-4">
      <input type="hidden" name="idempotency_key" value={idempotencyKey} />
      <Select label="Store" name="partner_id" value={partnerId} onChange={(e) => setPartnerId(e.target.value)} required>
        <option value="" disabled>
          Choose a store
        </option>
        {stores.map((s) => (
          <option key={s.id} value={s.id}>
            {s.store_name}
            {s.status !== "active" ? ` (${s.status.replace("_", " ")})` : ""}
          </option>
        ))}
      </Select>
      {store ? (
        <p className="rounded-xl bg-slate-50 px-4 py-3 text-base" data-testid="store-balance">
          Balance now: <span className="font-bold">{formatBalance(store.balance)}</span>
          {store.pendingGcash > 0 ? ` · ${formatBalance(store.pendingGcash)} GCash waiting for check` : ""}
        </p>
      ) : null}

      <fieldset>
        <legend className="mb-1 block text-sm font-medium text-slate-700">Paid by</legend>
        <div className="grid grid-cols-2 gap-2">
          {(["cash", "gcash"] as const).map((m) => (
            <label
              key={m}
              className={`flex min-h-12 cursor-pointer items-center justify-center rounded-xl text-base font-semibold ring-1 ${
                method === m ? "bg-brand-600 text-white ring-brand-600" : "bg-white text-slate-800 ring-slate-300"
              }`}
            >
              <input type="radio" name="method" value={m} checked={method === m} onChange={() => setMethod(m)} className="sr-only" />
              {m === "cash" ? "Cash" : "GCash"}
            </label>
          ))}
        </div>
      </fieldset>

      <MoneyField label="Amount received" name="amount_centavos" required />
      <Field label="Date paid" name="paid_on" type="date" max={today} defaultValue={today} required />

      {method === "gcash" ? (
        <>
          <Field label="GCash reference no." name="gcash_ref_no" inputMode="numeric" autoComplete="off" required maxLength={40} />
          {partnerId ? (
            <PhotoInput
              key={partnerId}
              label="GCash screenshot (optional)"
              name="proof_photo_path"
              bucket="payment-proofs"
              folder={partnerId}
              addLabel="Add screenshot"
            />
          ) : null}
          <p className="text-sm text-slate-600">Check that the money is in the LOFROST GCash first. A GCash payment you record here counts at once.</p>
        </>
      ) : null}

      <Textarea label="Notes (optional)" name="notes" maxLength={500} />
      <Alert kind="error">{state.error}</Alert>
      <SubmitButton pendingText="Saving…">Save payment</SubmitButton>
    </ActionForm>
  );
}
