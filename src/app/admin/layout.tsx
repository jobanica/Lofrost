import { requireRole } from "@/lib/auth/session";
import { AppShell } from "@/components/app-shell";
import { countUnread } from "@/lib/notifications/data";

export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  const user = await requireRole("admin");
  const unread = await countUnread();
  return (
    <AppShell
      user={user}
      alerts={{ href: "/admin/notifications", unread }}
      nav={[
        { href: "/admin", label: "Dashboard" },
        { href: "/admin/orders", label: "Orders" },
        { href: "/admin/deliveries", label: "Deliveries" },
        { href: "/admin/payments", label: "Payments" },
        { href: "/admin/collections", label: "Collections" },
        { href: "/admin/remittances", label: "Remittances" },
        { href: "/admin/reports", label: "Reports" },
        { href: "/admin/partners", label: "Partners" },
        { href: "/admin/products", label: "Products" },
        { href: "/admin/inventory", label: "Inventory" },
        { href: "/admin/machines", label: "Machines" },
        { href: "/admin/routes", label: "Routes" },
        { href: "/admin/users", label: "Users" },
        { href: "/account/pin", label: "Change PIN" },
      ]}
    >
      {children}
    </AppShell>
  );
}
