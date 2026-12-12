import { PageTitle } from "@/components/app-shell";
import { Card } from "@/components/bits";
import { MachineForm } from "../machine-forms";

export const metadata = { title: "Add machine · LOFROST" };

export default function NewMachinePage() {
  return (
    <>
      <PageTitle subtitle="New machines start in the warehouse. Assign them to a partner from the machine's page.">
        Add machine
      </PageTitle>
      <Card>
        <MachineForm
          mode="create"
          machine={{ id: crypto.randomUUID(), code: "", serial_no: null, model: "", purchase_cost: "", notes: null }}
        />
      </Card>
    </>
  );
}
