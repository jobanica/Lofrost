import { PageTitle } from "@/components/app-shell";
import { Card, Section } from "@/components/bits";
import { NotificationList } from "@/components/notifications/notification-list";
import { getSmsEnabled, listNotifications } from "@/lib/notifications/data";
import { SmsForm } from "./sms-form";

export const metadata = { title: "Notifications · LOFROST" };

export default async function AdminNotificationsPage() {
  const [items, smsEnabled] = await Promise.all([listNotifications(), getSmsEnabled()]);
  return (
    <>
      <PageTitle subtitle="New orders, GCash to check, low stock and cash shortages.">Notifications</PageTitle>
      <div className="mb-8">
        <NotificationList items={items} />
      </div>
      <Section title="SMS to stores">
        <Card>
          <SmsForm enabled={smsEnabled} />
        </Card>
      </Section>
    </>
  );
}
