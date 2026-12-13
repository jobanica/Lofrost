import { Badge } from "@/components/bits";
import { formatPeso } from "@/lib/money";

/** Remitted − expected: short (red), over (amber) or exact (green). */
export function DifferenceBadge({ difference }: { difference: number }) {
  if (difference < 0) return <Badge tone="red">Short {formatPeso(-difference)}</Badge>;
  if (difference > 0) return <Badge tone="amber">Over {formatPeso(difference)}</Badge>;
  return <Badge tone="green">Exact</Badge>;
}
