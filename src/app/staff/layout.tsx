import { requireRole } from "@/lib/auth/session";
import { AppShell } from "@/components/app-shell";

export default async function StaffLayout({ children }: LayoutProps<"/staff">) {
  const user = await requireRole("staff");
  return (
    <AppShell user={user} nav={[
        { href: "/staff", label: "Deliveries" },
        { href: "/staff/collections", label: "Collections" },
        { href: "/staff/cash", label: "Cash on hand" },
        { href: "/account/pin", label: "Change PIN" },
      ]}>
      {children}
    </AppShell>
  );
}
