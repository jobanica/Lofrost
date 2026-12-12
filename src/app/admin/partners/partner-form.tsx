"use client";

import { useActionState, useState } from "react";
import type { FormState } from "@/lib/auth/actions";
import { ActionForm, Alert, Field, Select, SubmitButton, Textarea } from "@/components/ui";
import { PhotoInput } from "@/components/photo-input";
import {
  COLLECTION_FREQUENCY,
  keysOf,
  PARTNER_STATUS,
  PAYMENT_PREFERENCE,
  WEEKDAYS,
  type CollectionFrequency,
} from "@/lib/labels";
import { savePartnerAction } from "./actions";
import type { PartnerFormOptions, PartnerRow } from "./data";

export function PartnerForm({
  mode,
  partner,
  options,
  photoPreviewUrl,
}: {
  mode: "create" | "edit";
  partner: PartnerRow;
  options: PartnerFormOptions;
  photoPreviewUrl: string | null;
}) {
  const [state, formAction, pending] = useActionState<FormState, FormData>(savePartnerAction, {});
  const [frequency, setFrequency] = useState<CollectionFrequency>(partner.collection_frequency);
  const [lat, setLat] = useState(partner.latitude?.toString() ?? "");
  const [lng, setLng] = useState(partner.longitude?.toString() ?? "");
  const [gpsMessage, setGpsMessage] = useState<string | null>(null);

  function fillMyLocation() {
    if (!navigator.geolocation) {
      setGpsMessage("This phone cannot share its location.");
      return;
    }
    setGpsMessage("Getting location…");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLat(pos.coords.latitude.toFixed(6));
        setLng(pos.coords.longitude.toFixed(6));
        setGpsMessage(`Location saved (accurate to about ${Math.round(pos.coords.accuracy)} m).`);
      },
      () => setGpsMessage("Could not get the location. Allow location access and try again."),
      { enableHighAccuracy: true, timeout: 20000 },
    );
  }

  return (
    <ActionForm action={formAction} pending={pending} className="space-y-6">
      <input type="hidden" name="mode" value={mode} />
      <input type="hidden" name="id" value={partner.id} />

      <fieldset className="space-y-4 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
        <legend className="px-1 text-base font-semibold">Store</legend>
        <Field label="Store name" name="store_name" defaultValue={partner.store_name} required />
        <Field label="Owner's name" name="owner_name" defaultValue={partner.owner_name} required />
        <Field
          label="Store mobile number"
          name="mobile"
          type="tel"
          inputMode="tel"
          placeholder="0917 123 4567"
          defaultValue={partner.mobile?.replace(/^\+63/, "0") ?? ""}
        />
        <Field label="Address" name="address" defaultValue={partner.address ?? ""} />
        <Field label="Barangay" name="barangay" defaultValue={partner.barangay ?? ""} />
        <div className="space-y-2">
          <span className="block text-sm font-medium text-slate-700">GPS pin</span>
          <button
            type="button"
            onClick={fillMyLocation}
            className="min-h-12 w-full rounded-xl bg-white px-4 text-base font-semibold text-brand-700 ring-1 ring-brand-600 active:bg-brand-50"
          >
            Use my current location
          </button>
          {gpsMessage ? <p className="text-sm text-slate-600">{gpsMessage}</p> : null}
          <div className="grid grid-cols-2 gap-2">
            <Field label="Latitude" name="latitude" inputMode="decimal" value={lat} onChange={(e) => setLat(e.target.value)} />
            <Field label="Longitude" name="longitude" inputMode="decimal" value={lng} onChange={(e) => setLng(e.target.value)} />
          </div>
        </div>
        <PhotoInput
          label="Store photo"
          name="store_photo_path"
          bucket="partner-photos"
          folder={partner.id}
          initial={partner.store_photo_path ? [{ path: partner.store_photo_path, previewUrl: photoPreviewUrl }] : []}
        />
      </fieldset>

      <fieldset className="space-y-4 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
        <legend className="px-1 text-base font-semibold">Status &amp; payment</legend>
        <Select label="Status" name="status" defaultValue={partner.status}>
          {keysOf(PARTNER_STATUS).map((k) => (
            <option key={k} value={k}>
              {PARTNER_STATUS[k]}
            </option>
          ))}
        </Select>
        <Select label="Usually pays by" name="payment_preference" defaultValue={partner.payment_preference}>
          {keysOf(PAYMENT_PREFERENCE).map((k) => (
            <option key={k} value={k}>
              {PAYMENT_PREFERENCE[k]}
            </option>
          ))}
        </Select>
        <Select label="Partner login" name="profile_id" defaultValue={partner.profile_id ?? ""}>
          <option value="">No login yet</option>
          {options.logins.map((o) => (
            <option key={o.id} value={o.id}>
              {o.label}
            </option>
          ))}
        </Select>
        <p className="text-sm text-slate-500">Create the login first in Users (type: Partner), then pick it here.</p>
      </fieldset>

      <fieldset className="space-y-4 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
        <legend className="px-1 text-base font-semibold">Collection of unpaid balance</legend>
        <Select
          label="How often"
          name="collection_frequency"
          value={frequency}
          onChange={(e) => setFrequency(e.target.value as CollectionFrequency)}
        >
          {keysOf(COLLECTION_FREQUENCY).map((k) => (
            <option key={k} value={k}>
              {COLLECTION_FREQUENCY[k]}
            </option>
          ))}
        </Select>
        {frequency === "weekly" ? (
          <Select label="Collection day" name="collection_weekday" defaultValue={partner.collection_weekday?.toString() ?? ""} required>
            <option value="">Choose a day</option>
            {Object.entries(WEEKDAYS).map(([n, day]) => (
              <option key={n} value={n}>
                {day}
              </option>
            ))}
          </Select>
        ) : null}
        {frequency === "custom_interval" ? (
          <Field
            label="Every how many days?"
            name="collection_interval_days"
            type="number"
            inputMode="numeric"
            min={1}
            max={60}
            defaultValue={partner.collection_interval_days?.toString() ?? "3"}
            required
          />
        ) : null}
        <Field label="Start counting from" name="collection_anchor_date" type="date" defaultValue={partner.collection_anchor_date} required />
        <Select label="Collector" name="assigned_collector_id" defaultValue={partner.assigned_collector_id ?? ""}>
          <option value="">Not assigned</option>
          {options.collectors.map((o) => (
            <option key={o.id} value={o.id}>
              {o.label}
            </option>
          ))}
        </Select>
        <Select label="Delivery route" name="route_id" defaultValue={partner.route_id ?? ""}>
          <option value="">No route</option>
          {options.routes.map((o) => (
            <option key={o.id} value={o.id}>
              {o.label}
            </option>
          ))}
        </Select>
      </fieldset>

      <Textarea label="Notes" name="notes" defaultValue={partner.notes ?? ""} />

      <Alert kind="error">{state.error}</Alert>
      <SubmitButton pendingText="Saving…">{mode === "create" ? "Add partner" : "Save changes"}</SubmitButton>
    </ActionForm>
  );
}
