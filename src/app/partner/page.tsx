import { PageTitle, ComingSoon } from "@/components/app-shell";
import { getCurrentUser } from "@/lib/auth/session";

export const metadata = { title: "Home · LOFROST" };

export default async function PartnerHome() {
  const user = await getCurrentUser();
  return (
    <>
      <PageTitle>Hi, {user?.fullName.split(" ")[0]}!</PageTitle>
      <div className="space-y-3">
        <ComingSoon phase={3}>Order ice cream supplies, order again, and track your orders here.</ComingSoon>
        <ComingSoon phase={6}>Your balance, payments and statement will show here.</ComingSoon>
      </div>
    </>
  );
}
