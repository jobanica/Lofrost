// Local/dev only: creates sample logins and links them to the seed partners (supabase/seed.sql).
//   npm run seed:users
// All sample PINs are 123456.
import { ensureUser, serviceClient } from "./lib/users";

const PIN = "123456";
const db = serviceClient();

const admin = await ensureUser(db, { role: "admin", fullName: "LOFROST Admin", mobile: "09170000001", pin: PIN });
const rider = await ensureUser(db, { role: "staff", fullName: "Pedro Rider", mobile: "09170000002", pin: PIN });
const collector = await ensureUser(db, { role: "staff", fullName: "Maria Collector", mobile: "09170000003", pin: PIN });
const nena = await ensureUser(db, { role: "partner", fullName: "Nena Dela Cruz", mobile: "09171110001", pin: PIN });
const jun = await ensureUser(db, { role: "partner", fullName: "Jun Reyes", mobile: "09171110002", pin: PIN });

const links = [
  { partner: "30000000-0000-4000-8000-000000000001", profile: nena, collector },
  { partner: "30000000-0000-4000-8000-000000000002", profile: jun, collector },
  { partner: "30000000-0000-4000-8000-000000000003", profile: null, collector: rider },
];
for (const link of links) {
  const { error } = await db
    .from("partners")
    .update({ profile_id: link.profile, assigned_collector_id: link.collector })
    .eq("id", link.partner);
  if (error) throw new Error(`Linking partner ${link.partner} failed: ${error.message}`);
}

console.log(`Seeded users (PIN ${PIN} for all):
  admin      0917 000 0001  (${admin})
  staff      0917 000 0002  Pedro Rider
  staff      0917 000 0003  Maria Collector
  partner    0917 111 0001  Nena — Aling Nena Sari-Sari
  partner    0917 111 0002  Jun — Kuya Jun Snack Hub`);
