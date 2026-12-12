import { PageTitle, ComingSoon } from "@/components/app-shell";

export const metadata = { title: "Today · LOFROST" };

export default function StaffHome() {
  return (
    <>
      <PageTitle>Today</PageTitle>
      <div className="space-y-3">
        <ComingSoon phase={5}>Your deliveries for today will show here.</ComingSoon>
        <ComingSoon phase={7}>Your collections and cash to remit will show here.</ComingSoon>
      </div>
    </>
  );
}
