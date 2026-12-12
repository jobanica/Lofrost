import { PageTitle } from "@/components/app-shell";
import { Badge, Card, Section } from "@/components/bits";
import { createClient } from "@/lib/supabase/server";
import { RouteForm } from "./route-forms";

export const metadata = { title: "Routes · LOFROST" };

export default async function RoutesPage() {
  const supabase = await createClient();
  const [{ data: routes }, { data: partners }] = await Promise.all([
    supabase.from("routes").select("id, name, description, is_active").order("name"),
    supabase.from("partners").select("route_id").not("route_id", "is", null),
  ]);
  const counts = new Map<string, number>();
  for (const p of partners ?? []) counts.set(p.route_id, (counts.get(p.route_id) ?? 0) + 1);

  return (
    <>
      <PageTitle subtitle="Delivery areas. Riders' daily lists are grouped by route and barangay.">Routes</PageTitle>
      <Section title="New route">
        <Card>
          <RouteForm mode="create" route={{ id: crypto.randomUUID(), name: "", description: null, is_active: true }} />
        </Card>
      </Section>
      <Section title={`All routes (${routes?.length ?? 0})`}>
        <ul className="space-y-3">
          {(routes ?? []).map((r) => (
            <li key={r.id}>
              <Card>
                <details>
                  <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-2">
                    <span>
                      <span className="block text-lg font-semibold">{r.name}</span>
                      <span className="block text-sm text-slate-500">
                        {counts.get(r.id) ?? 0} partner(s){r.description ? ` · ${r.description}` : ""}
                      </span>
                    </span>
                    <Badge tone={r.is_active ? "green" : "gray"}>{r.is_active ? "In use" : "Not in use"}</Badge>
                  </summary>
                  <div className="mt-3">
                    <RouteForm mode="edit" route={r} />
                  </div>
                </details>
              </Card>
            </li>
          ))}
        </ul>
      </Section>
    </>
  );
}
