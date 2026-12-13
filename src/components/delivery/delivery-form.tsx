"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { completeDeliveryAction } from "@/lib/delivery/actions";
import { PhotoInput } from "@/components/photo-input";
import { Alert, Field, MoneyField } from "@/components/ui";
import { centavosToInput, formatPeso, parsePesoToCentavos } from "@/lib/money";
import { saveOrQueue } from "@/lib/offline/save";
import { useQueue } from "@/lib/offline/use-queue";
import { deliverySchema, firstError } from "@/lib/validation";
import { QueuedNotice } from "@/components/offline/queued-notice";

type Gps = { latitude: number; longitude: number; accuracy: number } | null;
type Method = "cash" | "gcash" | "none";

const METHODS: { value: Method; label: string; hint: string }[] = [
  { value: "cash", label: "Paid cash", hint: "Full or partial" },
  { value: "gcash", label: "Paid GCash", hint: "Ref no. + screenshot" },
  { value: "none", label: "Not paid", hint: "Goes to their balance" },
];

/**
 * Proof of delivery + payment, saved in one go. GPS is taken automatically (the delivery can still
 * be saved if the phone refuses). The time is the phone's time when the photo was taken.
 */
export function DeliveryForm({
  orderId,
  partnerId,
  orderTotal,
  balanceBefore,
  idempotencyKey,
  storeName,
  backHref = "/staff",
  offline = false,
}: {
  storeName: string;
  backHref?: string;
  /** Rider screen: keep the delivery on the phone when there is no signal. */
  offline?: boolean;
  orderId: string;
  partnerId: string;
  orderTotal: number;
  /** What the store already owed before this order (negative = advance). */
  balanceBefore: number;
  idempotencyKey: string;
}) {
  const [photoPath, setPhotoPath] = useState("");
  const [capturedAt, setCapturedAt] = useState<string | null>(null);
  const [receiver, setReceiver] = useState("");
  const [gps, setGps] = useState<Gps>(null);
  const [gpsMessage, setGpsMessage] = useState("Getting location…");
  const [method, setMethod] = useState<Method | null>(null);
  const [amount, setAmount] = useState(centavosToInput(orderTotal));
  const [gcashRef, setGcashRef] = useState("");
  const [proofPath, setProofPath] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const submitting = useRef(false);

  // Location callbacks only (safe to start from an effect).
  function requestLocation() {
    if (!("geolocation" in navigator)) {
      queueMicrotask(() => setGpsMessage("This phone cannot share its location. You can still save."));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGps({ latitude: pos.coords.latitude, longitude: pos.coords.longitude, accuracy: pos.coords.accuracy });
        setGpsMessage(`Location captured (accurate to about ${Math.round(pos.coords.accuracy)} m).`);
      },
      () => setGpsMessage("Could not get the location. You can still save, or allow location and try again."),
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 60000 },
    );
  }

  function retryLocation() {
    setGpsMessage("Getting location…");
    requestLocation();
  }

  // Take the location once when the form opens.
  useEffect(() => requestLocation(), []);

  const paid = method && method !== "none" ? (parsePesoToCentavos(amount) ?? 0) : 0;
  const owedAfter = balanceBefore + orderTotal - (method === "cash" ? paid : 0);
  const everything = balanceBefore + orderTotal;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting.current) return;
    if (!method) {
      setError("Choose how the store paid.");
      return;
    }
    const input = {
      order_id: orderId,
      receiver_name: receiver,
      photo_path: photoPath,
      latitude: gps ? Number(gps.latitude.toFixed(6)) : null,
      longitude: gps ? Number(gps.longitude.toFixed(6)) : null,
      gps_accuracy_m: gps ? Math.round(gps.accuracy * 10) / 10 : null,
      captured_at: capturedAt ?? new Date().toISOString(),
      payment_method: method,
      amount,
      gcash_ref_no: gcashRef,
      proof_photo_path: proofPath,
      idempotency_key: idempotencyKey,
    };
    // Same checks as the server, so something saved on the phone is not refused later.
    const check = deliverySchema.safeParse(input);
    if (!check.success) {
      setError(firstError(check.error));
      return;
    }
    submitting.current = true;
    setError(null);
    startTransition(async () => {
      try {
        const outcome = await saveOrQueue({
          kind: "delivery",
          id: idempotencyKey,
          targetId: orderId,
          label: storeName,
          input,
          photoPaths: [photoPath, method === "gcash" ? proofPath : null],
          run: () => completeDeliveryAction(input),
          canQueue: offline,
        });
        if ("error" in outcome) setError(outcome.error);
      } finally {
        submitting.current = false;
      }
    });
  }

  const queued = useQueue()?.find((i) => i.kind === "delivery" && i.targetId === orderId);
  if (queued && offline) return <QueuedNotice item={queued} backHref={backHref} />;

  return (
    <form onSubmit={submit} className="space-y-5">
      <div className="space-y-4 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
        <h3 className="text-lg font-semibold">1. Proof of delivery</h3>
        <PhotoInput
          label="Photo of the delivered items"
          name="photo_path"
          bucket="delivery-proofs"
          folder={orderId}
          allowOffline={offline}
          addLabel="Take photo"
          onChange={(paths) => {
            setPhotoPath(paths[0] ?? "");
            if (paths[0]) setCapturedAt(new Date().toISOString());
          }}
        />
        <Field
          label="Received by"
          value={receiver}
          onChange={(e) => setReceiver(e.target.value)}
          placeholder="Name of the person who received it"
          autoComplete="off"
          required
          maxLength={200}
        />
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm text-slate-600" data-testid="gps-status">{gpsMessage}</p>
          {!gps ? (
            <button type="button" onClick={retryLocation} className="min-h-11 shrink-0 rounded-lg px-3 text-base font-medium text-brand-700 ring-1 ring-brand-600">
              Try again
            </button>
          ) : null}
        </div>
      </div>

      <div className="space-y-4 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
        <h3 className="text-lg font-semibold">2. Payment</h3>
        <div className="space-y-1 text-base">
          <p className="flex justify-between"><span>This order</span><span className="font-semibold">{formatPeso(orderTotal)}</span></p>
          {balanceBefore !== 0 ? (
            <p className="flex justify-between">
              <span>{balanceBefore > 0 ? "Unpaid from before" : "Advance from before"}</span>
              <span className="font-semibold">{formatPeso(Math.abs(balanceBefore))}</span>
            </p>
          ) : null}
        </div>
        <fieldset>
          <legend className="sr-only">How did the store pay?</legend>
          <div className="grid grid-cols-3 gap-2">
            {METHODS.map((m) => (
              <label
                key={m.value}
                className={`flex min-h-16 cursor-pointer flex-col items-center justify-center rounded-xl px-1 text-center ring-1 ${
                  method === m.value ? "bg-brand-600 text-white ring-brand-600" : "bg-white text-slate-800 ring-slate-300"
                }`}
              >
                <input type="radio" name="payment_method" value={m.value} checked={method === m.value} onChange={() => setMethod(m.value)} className="sr-only" />
                <span className="text-base font-semibold">{m.label}</span>
                <span className={`text-xs ${method === m.value ? "text-white/90" : "text-slate-500"}`}>{m.hint}</span>
              </label>
            ))}
          </div>
        </fieldset>

        {method === "cash" || method === "gcash" ? (
          <>
            <MoneyField label={method === "cash" ? "Cash received" : "Amount sent by GCash"} value={amount} onChange={(e) => setAmount(e.target.value)} required />
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => setAmount(centavosToInput(orderTotal))} className="min-h-11 rounded-full px-4 text-sm font-medium ring-1 ring-slate-300">
                This order {formatPeso(orderTotal)}
              </button>
              {balanceBefore > 0 ? (
                <button type="button" onClick={() => setAmount(centavosToInput(everything))} className="min-h-11 rounded-full px-4 text-sm font-medium ring-1 ring-slate-300">
                  Everything owed {formatPeso(everything)}
                </button>
              ) : null}
            </div>
          </>
        ) : null}

        {method === "gcash" ? (
          <>
            <Field label="GCash reference no." value={gcashRef} onChange={(e) => setGcashRef(e.target.value)} inputMode="numeric" autoComplete="off" required maxLength={40} />
            <PhotoInput
              label="GCash screenshot"
              name="proof_photo_path"
              bucket="payment-proofs"
              folder={partnerId}
              allowOffline={offline}
              addLabel="Add screenshot"
              onChange={(paths) => setProofPath(paths[0] ?? "")}
            />
            <p className="text-sm text-slate-600">The office checks GCash payments before they reduce the balance.</p>
          </>
        ) : null}

        {method ? (
          <p className="rounded-xl bg-slate-50 px-4 py-3 text-base" data-testid="owed-after">
            {method === "gcash" ? "Before the GCash is checked, the store owes " : "After this, the store owes "}
            <span className="font-bold">{owedAfter < 0 ? `${formatPeso(0)} (advance ${formatPeso(-owedAfter)})` : formatPeso(owedAfter)}</span>
          </p>
        ) : null}
      </div>

      <Alert kind="error">{error}</Alert>
      <button
        type="submit"
        disabled={pending}
        aria-busy={pending}
        className="min-h-14 w-full rounded-xl bg-green-700 px-4 text-lg font-bold text-white active:bg-green-800 disabled:bg-green-700/60"
      >
        {pending ? "Saving…" : "Save delivery"}
      </button>
    </form>
  );
}
