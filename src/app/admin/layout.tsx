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
        { href: "/admin", label: "Dashboard", icon: "dashboard" },
        { href: "/admin/orders", label: "Orders", icon: "cart" },
        { href: "/admin/deliveries", label: "Deliveries", icon: "truck" },
        { href: "/admin/payments", label: "Payments", icon: "wallet" },
        { href: "/admin/collections", label: "Collections", icon: "coins" },
        { href: "/admin/remittances", label: "Remittances", icon: "send" },
        { href: "/admin/reports", label: "Reports", icon: "chart" },
        { href: "/admin/partners", label: "Partners", icon: "store" },
        { href: "/admin/products", label: "Products", icon: "box" },
        { href: "/admin/inventory", label: "Inventory", icon: "stock" },
        { href: "/admin/machines", label: "Machines", icon: "machine" },
        { href: "/admin/routes", label: "Routes", icon: "route" },
        { href: "/admin/users", label: "Users", icon: "users" },
        { href: "/account/pin", label: "Change PIN", icon: "key" },
      ]}
    >
      {children}
    </AppShell>
  );
}
