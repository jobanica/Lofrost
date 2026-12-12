import { PageTitle, ComingSoon } from "@/components/app-shell";

export const metadata = { title: "Dashboard · LOFROST" };

export default function AdminHome() {
  return (
    <>
      <PageTitle>Dashboard</PageTitle>
      <div className="space-y-3">
        <ComingSoon phase={2}>Partners, machines, products and prices.</ComingSoon>
        <ComingSoon phase={8}>Today&apos;s orders, deliveries, collections and reports.</ComingSoon>
      </div>
    </>
  );
}
