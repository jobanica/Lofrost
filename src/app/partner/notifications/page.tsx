import { PageTitle } from "@/components/app-shell";
import { NotificationList } from "@/components/notifications/notification-list";
import { PushToggle } from "@/components/notifications/push-toggle";
import { listNotifications } from "@/lib/notifications/data";

export const metadata = { title: "Notifications · LOFROST" };

export default async function PartnerNotificationsPage() {
  const items = await listNotifications();
  return (
    <>
      <PageTitle>Notifications</PageTitle>
      <PushToggle />
      <NotificationList items={items} />
    </>
  );
}
