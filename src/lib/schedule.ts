import { formatDate } from "./dates";
import { WEEKDAYS, type CollectionFrequency } from "./labels";

export type CollectionSchedule = {
  collection_frequency: CollectionFrequency;
  collection_interval_days: number | null;
  collection_weekday: number | null;
  collection_anchor_date: string;
};

/** Human sentence for a partner's collection schedule, e.g. "Every Saturday, starting Dec 5, 2026". */
export function describeSchedule(s: CollectionSchedule): string {
  const start = `starting ${formatDate(s.collection_anchor_date)}`;
  switch (s.collection_frequency) {
    case "daily":
      return `Every day, ${start}`;
    case "every_2_days":
      return `Every 2 days, ${start}`;
    case "weekly":
      return `Every ${WEEKDAYS[s.collection_weekday ?? 0] ?? "week"}, ${start}`;
    case "custom_interval":
      return `Every ${s.collection_interval_days} days, ${start}`;
  }
}
