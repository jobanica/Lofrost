import { Empty } from "@/components/bits";
import { formatDateTime } from "@/lib/dates";
import { markAllReadAction, openNotificationAction } from "@/lib/notifications/actions";
import type { NotificationRow } from "@/lib/notifications/data";

/** Newest first; unread ones stand out. Tapping one marks it read and opens what it is about. */
export function NotificationList({ items }: { items: NotificationRow[] }) {
  if (items.length === 0) return <Empty>No notifications yet.</Empty>;
  const unread = items.filter((n) => !n.read_at).length;
  return (
    <>
      {unread > 0 ? (
        <form action={markAllReadAction} className="mb-3 flex justify-end">
          <button type="submit" className="min-h-11 rounded-lg px-3 text-base font-medium text-brand-700 ring-1 ring-brand-600">
            Mark all as read
          </button>
        </form>
      ) : null}
      <ul className="space-y-2">
        {items.map((n) => (
          <li key={n.id}>
            <form action={openNotificationAction}>
              <input type="hidden" name="id" value={n.id} />
              <input type="hidden" name="link" value={n.link ?? ""} />
              <button
                type="submit"
                data-testid="notification"
                data-unread={n.read_at ? undefined : "1"}
                className={`block w-full rounded-2xl p-4 text-left ring-1 active:bg-slate-50 ${
                  n.read_at ? "bg-white ring-slate-200" : "bg-brand-50 ring-brand-500"
                }`}
              >
                <span className="flex items-start justify-between gap-3">
                  <span className={`text-base ${n.read_at ? "font-medium" : "font-bold"}`}>{n.title}</span>
                  {!n.read_at ? <span className="mt-2 h-2.5 w-2.5 shrink-0 rounded-full bg-brand-600" aria-label="New" /> : null}
                </span>
                <span className="mt-1 block text-base text-slate-700">{n.body}</span>
                <span className="mt-1 block text-sm text-slate-500">{formatDateTime(n.created_at)}</span>
              </button>
            </form>
          </li>
        ))}
      </ul>
    </>
  );
}
