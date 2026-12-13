import { requireRole, HOME_BY_ROLE } from "@/lib/auth/session";
import { AppShell, PageTitle } from "@/components/app-shell";
import { ChangePinForm } from "./change-pin-form";

export const metadata = { title: "Change PIN · LOFROST" };

export default async function ChangePinPage() {
  const user = await requireRole("admin", "staff", "partner");
  return (
    <AppShell user={user} nav={[{ href: HOME_BY_ROLE[user.role], label: "Back", icon: "back" }]}>
      <PageTitle subtitle="Use 6 numbers that are easy for you to remember but hard to guess.">
        Change PIN
      </PageTitle>
      <ChangePinForm />
    </AppShell>
  );
}
