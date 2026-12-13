import { getCurrentUser } from "@/lib/auth/session";
import { completeCollection } from "@/lib/collections/complete";
import { completeDelivery } from "@/lib/delivery/complete";

// Offline queue: a rider / collector's phone sends each action it saved while offline.
// The same checks as the screens apply (role here, RLS + the Postgres functions underneath),
// and the action's idempotency key makes a repeat harmless.
// Answers: 200 saved · 401 logged out / 503 server trouble (phone keeps it and tries again later)
// · 400 refused, with a reason to show.
export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: "Please log in again." }, { status: 401 });
  if (user.role !== "staff") return Response.json({ error: "Not allowed." }, { status: 403 });

  const body = (await request.json().catch(() => null)) as { kind?: unknown; input?: unknown } | null;
  const result =
    body?.kind === "delivery"
      ? await completeDelivery(body.input)
      : body?.kind === "collection"
        ? await completeCollection(body.input)
        : ({ ok: false, error: "Unknown action." } as const);
  if (!result.ok) return Response.json({ error: result.error }, { status: "retry" in result && result.retry ? 503 : 400 });
  return Response.json({ ok: true });
}
