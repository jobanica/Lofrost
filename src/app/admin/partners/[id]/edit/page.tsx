import { notFound } from "next/navigation";
import { PageTitle } from "@/components/app-shell";
import { createClient } from "@/lib/supabase/server";
import { signedUrls } from "@/lib/storage";
import { getPartnerFormOptions, PARTNER_COLUMNS, type PartnerRow } from "../../data";
import { PartnerForm } from "../../partner-form";

export const metadata = { title: "Edit partner · LOFROST" };

export default async function EditPartnerPage(props: PageProps<"/admin/partners/[id]/edit">) {
  const { id } = await props.params;
  const supabase = await createClient();
  const { data } = await supabase.from("partners").select(PARTNER_COLUMNS).eq("id", id).maybeSingle();
  if (!data) notFound();
  const partner = data as unknown as PartnerRow;

  const [options, urls] = await Promise.all([
    getPartnerFormOptions(partner.id),
    signedUrls("partner-photos", partner.store_photo_path ? [partner.store_photo_path] : []),
  ]);
  return (
    <>
      <PageTitle>Edit {partner.store_name}</PageTitle>
      <PartnerForm
        mode="edit"
        partner={partner}
        options={options}
        photoPreviewUrl={partner.store_photo_path ? urls[partner.store_photo_path] ?? null : null}
      />
    </>
  );
}
