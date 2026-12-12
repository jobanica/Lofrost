import { PageTitle } from "@/components/app-shell";
import { todayPH } from "@/lib/dates";
import { getPartnerFormOptions, type PartnerRow } from "../data";
import { PartnerForm } from "../partner-form";

export const metadata = { title: "Add partner · LOFROST" };

export default async function NewPartnerPage() {
  const options = await getPartnerFormOptions();
  const blank: PartnerRow = {
    id: crypto.randomUUID(),
    profile_id: null,
    store_name: "",
    owner_name: "",
    mobile: null,
    address: null,
    barangay: null,
    latitude: null,
    longitude: null,
    store_photo_path: null,
    status: "active",
    payment_preference: "cash_on_delivery",
    collection_frequency: "weekly",
    collection_interval_days: null,
    collection_weekday: null,
    collection_anchor_date: todayPH(),
    assigned_collector_id: null,
    route_id: null,
    notes: null,
  };
  return (
    <>
      <PageTitle>Add partner</PageTitle>
      <PartnerForm mode="create" partner={blank} options={options} photoPreviewUrl={null} />
    </>
  );
}
