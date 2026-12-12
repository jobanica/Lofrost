import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { CollectionFrequency, PartnerStatus, PaymentPreference } from "@/lib/labels";

export type PartnerRow = {
  id: string;
  profile_id: string | null;
  store_name: string;
  owner_name: string;
  mobile: string | null;
  address: string | null;
  barangay: string | null;
  latitude: number | null;
  longitude: number | null;
  store_photo_path: string | null;
  status: PartnerStatus;
  payment_preference: PaymentPreference;
  collection_frequency: CollectionFrequency;
  collection_interval_days: number | null;
  collection_weekday: number | null;
  collection_anchor_date: string;
  assigned_collector_id: string | null;
  route_id: string | null;
  notes: string | null;
};

export const PARTNER_COLUMNS =
  "id, profile_id, store_name, owner_name, mobile, address, barangay, latitude, longitude, store_photo_path, status, " +
  "payment_preference, collection_frequency, collection_interval_days, collection_weekday, collection_anchor_date, " +
  "assigned_collector_id, route_id, notes";

export type Option = { id: string; label: string };

export type PartnerFormOptions = {
  collectors: Option[];
  routes: Option[];
  logins: Option[];
};

/** Choices for the partner form. `currentPartnerId` keeps its own linked login selectable. */
export async function getPartnerFormOptions(currentPartnerId?: string): Promise<PartnerFormOptions> {
  const supabase = await createClient();
  const [staff, routes, partnerProfiles, linked] = await Promise.all([
    supabase.from("profiles").select("id, full_name").eq("role", "staff").eq("is_active", true).order("full_name"),
    supabase.from("routes").select("id, name").eq("is_active", true).order("name"),
    supabase.from("profiles").select("id, full_name, mobile").eq("role", "partner").order("full_name"),
    supabase.from("partners").select("id, profile_id").not("profile_id", "is", null),
  ]);

  const takenBy = new Map((linked.data ?? []).map((p) => [p.profile_id as string, p.id as string]));
  return {
    collectors: (staff.data ?? []).map((s) => ({ id: s.id, label: s.full_name })),
    routes: (routes.data ?? []).map((r) => ({ id: r.id, label: r.name })),
    logins: (partnerProfiles.data ?? [])
      .filter((p) => !takenBy.has(p.id) || takenBy.get(p.id) === currentPartnerId)
      .map((p) => ({ id: p.id, label: `${p.full_name} (${p.mobile.replace(/^\+63/, "0")})` })),
  };
}
