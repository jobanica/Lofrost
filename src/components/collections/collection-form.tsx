"use client";

import { useRef, useState, useTransition } from "react";
import { completeCollectionAction } from "@/lib/collections/actions";
import { PhotoInput } from "@/components/photo-input";
import { Alert, Field, MoneyField, Textarea } from "@/components/ui";
import { addDays } from "@/lib/dates";
import { centavosToInput, formatPeso, parsePesoToCentavos } from "@/lib/money";
import { saveOrQueue } from "@/lib/offline/save";
import { useQueue } from "@/lib/offline/use-queue";
import { collectionResultSchema, firstError } from "@/lib/validation";
import { QueuedNotice } from "@/components/offline/queued-notice";

type Result = "paid" | "not_collected";
type Reason = "store_closed" | "no_cash" | "promised_date";

const REASONS: { value: Reason; label: string }[] = [
  { value: "store_closed", label: "Store closed" },
  { value: "no_cash", label: "No cash" },
  { value: "promised_date", label: "Promised a date" },
];

function Choice({ active, onClick, children, testId }: { active: boolean; onClick: () => void; children: React.ReactNode; testId?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      data-testid={testId}
      className={`flex min-h-14 items-center justify-center rounded-xl px-2 text-center text-base font-semibold ring-1 ${
        active ? "bg-brand-600 text-white ring-brand-600" : "bg-white text-slate-800 ring-slate-300"
      }`}
    >
      {children}
    </button>
  );
}

/**
 * What happened at the store: got a payment (cash or GCash, full or partial) or not collected
 * (with reason; a promised date puts the store on the list that day). Saved in one go.
 */
export function CollectionForm({
  taskId,
  partnerId,
  dueAmount,
  owedNow,
  today,
  idempotencyKey,
  storeName,
  backHref = "/staff/collections",
}: {
  storeName: string;
  backHref?: string;
  taskId: string;
  partnerId: string;
  /** Amount due when the list was made (decides Collected vs Partial). */
  dueAmount: number;
  /** What the store owes right now, minus GCash waiting for check. */
  owedNow: number;
  today: string;
  idempotencyKey: string;
}) {
  const [result, setResult] = useState<Result | null>(null);
  const [method, setMethod] = useState<"cash" | "gcash">("cash");
  const [amount, setAmount] = useState(owedNow > 0 ? centavosToInput(owedNow) : "");
  const [gcashRef, setGcashRef] = useState("");
  const [proofPath, setProofPath] = useState("");
  const [reason, setReason] = useState<Reason | null>(null);
  const [promisedDate, setPromisedDate] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const submitting = useRef(false);

  const paid = parsePesoToCentavos(amount) ?? 0;
  const remaining = owedNow - (method === "cash" ? paid : 0);

  function save(kind: "paid" | "not_collected" | "already_paid") {
    if (submitting.current) return;
    const input = {
      task_id: taskId,
      result: kind,
      payment_method: kind === "paid" ? method : "",
      amount,
      gcash_ref_no: gcashRef,
      proof_photo_path: kind === "paid" && method === "gcash" ? proofPath : "",
      reason: kind === "not_collected" ? (reason ?? "") : "",
      promised_date: promisedDate,
      notes,
      captured_at: new Date().toISOString(),
      idempotency_key: idempotencyKey,
    };
    // Same checks as the server, so something saved on the phone is not refused later.
    const check = collectionResultSchema.safeParse(input);
    if (!check.success) {
      setError(firstError(check.error));
      return;
    }
    submitting.current = true;
    setError(null);
    startTransition(async () => {
      try {
        const outcome = await saveOrQueue({
          kind: "collection",
          id: idempotencyKey,
          targetId: taskId,
          label: storeName,
          input,
          photoPaths: [input.proof_photo_path],
          run: () => completeCollectionAction(input),
        });
        if ("error" in outcome) setError(outcome.error);
      } finally {
        submitting.current = false;
      }
    });
  }

  const queued = useQueue()?.find((i) => i.kind === "collection" && i.targetId === taskId);

  const saveButton = (label: string, kind: "paid" | "not_collected" | "already_paid") => (
    <button
      type="button"
      onClick={() => save(kind)}
      disabled={pending}
      aria-busy={pending}
      className="min-h-14 w-full rounded-xl bg-green-700 px-4 text-lg font-bold text-white active:bg-green-800 disabled:bg-green-700/60"
    >
      {pending ? "Saving…" : label}
    </button>
  );

  if (queued) return <QueuedNotice item={queued} backHref={backHref} />;

  if (owedNow <= 0) {
    return (
      <div className="space-y-4">
        <p className="rounded-xl bg-green-50 px-4 py-3 text-base text-green-900 ring-1 ring-green-200">
          Nothing to collect: this store already paid (or sent GCash that is waiting for checking).
        </p>
        <Alert kind="error">{error}</Alert>
        {saveButton("Close — already paid", "already_paid")}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-2">
        <Choice active={result === "paid"} onClick={() => setResult("paid")}>
          Got payment
        </Choice>
        <Choice active={result === "not_collected"} onClick={() => setResult("not_collected")}>
          Not collected
        </Choice>
      </div>

      {result === "paid" ? (
        <div className="space-y-4 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
          <div className="grid grid-cols-2 gap-2">
            <Choice active={method === "cash"} onClick={() => setMethod("cash")}>
              Cash
            </Choice>
            <Choice active={method === "gcash"} onClick={() => setMethod("gcash")}>
              GCash
            </Choice>
          </div>
          <MoneyField label={method === "cash" ? "Cash received" : "Amount sent by GCash"} value={amount} onChange={(e) => setAmount(e.target.value)} required />
          <button type="button" onClick={() => setAmount(centavosToInput(owedNow))} className="min-h-11 rounded-full px-4 text-sm font-medium ring-1 ring-slate-300">
            Everything owed {formatPeso(owedNow)}
          </button>
          {method === "gcash" ? (
            <>
              <Field label="GCash reference no." value={gcashRef} onChange={(e) => setGcashRef(e.target.value)} inputMode="numeric" autoComplete="off" required maxLength={40} />
              <PhotoInput label="GCash screenshot" name="proof_photo_path" bucket="payment-proofs" folder={partnerId} allowOffline addLabel="Add screenshot" onChange={(p) => setProofPath(p[0] ?? "")} />
              <p className="text-sm text-slate-600">The office checks GCash payments before they reduce the balance.</p>
            </>
          ) : null}
          {paid > 0 ? (
            <p className="rounded-xl bg-slate-50 px-4 py-3 text-base" data-testid="collect-summary">
              {paid < dueAmount ? <span className="font-semibold text-amber-800">Partial payment. </span> : null}
              {method === "gcash" ? "Before the GCash is checked, the store owes " : "After this, the store owes "}
              <span className="font-bold">{formatPeso(Math.max(remaining, 0))}</span>
            </p>
          ) : null}
        </div>
      ) : null}

      {result === "not_collected" ? (
        <div className="space-y-4 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
          <p className="text-base font-medium">Why?</p>
          <div className="grid grid-cols-3 gap-2">
            {REASONS.map((r) => (
              <Choice key={r.value} active={reason === r.value} onClick={() => setReason(r.value)}>
                {r.label}
              </Choice>
            ))}
          </div>
          {reason === "promised_date" ? (
            <Field
              label="Date they will pay"
              type="date"
              min={addDays(today, 1)}
              max={addDays(today, 60)}
              value={promisedDate}
              onChange={(e) => setPromisedDate(e.target.value)}
              required
              hint="This store will be on your list on that day."
            />
          ) : null}
        </div>
      ) : null}

      {result ? (
        <>
          <Textarea label="Note (optional)" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={500} rows={2} />
          <Alert kind="error">{error}</Alert>
          {saveButton("Save", result)}
        </>
      ) : null}
    </div>
  );
}
