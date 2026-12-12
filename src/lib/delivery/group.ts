// Pure helpers for the rider's list (no server imports, so they can be unit-tested).

type Groupable = { partners: { barangay: string | null; routes: { name: string } | null } | null };

/** Group stops by route, then barangay (for the rider's daily list). */
export function groupStops<T extends Groupable>(stops: T[]): { route: string; barangays: { barangay: string; stops: T[] }[] }[] {
  const routes = new Map<string, Map<string, T[]>>();
  for (const s of stops) {
    const route = s.partners?.routes?.name ?? "No route";
    const brgy = s.partners?.barangay ?? "No barangay";
    if (!routes.has(route)) routes.set(route, new Map());
    const b = routes.get(route)!;
    if (!b.has(brgy)) b.set(brgy, []);
    b.get(brgy)!.push(s);
  }
  return [...routes.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([route, b]) => ({
      route,
      barangays: [...b.entries()].sort(([x], [y]) => x.localeCompare(y)).map(([barangay, stops]) => ({ barangay, stops })),
    }));
}

