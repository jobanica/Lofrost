import { PageTitle } from "@/components/app-shell";
import { createClient } from "@/lib/supabase/server";
import { formatMobile } from "@/lib/phone";
import { CreateUserForm, UserActions } from "./user-forms";

export const metadata = { title: "Users · LOFROST" };

const ROLE_LABEL = { admin: "Admin", staff: "Staff (rider/collector)", partner: "Partner (store)" } as const;

type ProfileRow = {
  id: string;
  role: keyof typeof ROLE_LABEL;
  full_name: string;
  mobile: string;
  is_active: boolean;
};

export default async function UsersPage() {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("profiles")
    .select("id, role, full_name, mobile, is_active")
    .order("role")
    .order("full_name");
  const users = (data ?? []) as ProfileRow[];

  return (
    <>
      <PageTitle subtitle="Create logins for staff and partners. Each person logs in with their mobile number and a 6-number PIN.">
        Users
      </PageTitle>

      <section className="mb-8">
        <h2 className="mb-3 text-lg font-semibold">New account</h2>
        <CreateUserForm />
      </section>

      <section>
        <h2 className="mb-3 text-lg font-semibold">All accounts ({users.length})</h2>
        {error ? <p className="text-red-700">Could not load users.</p> : null}
        <ul className="space-y-3">
          {users.map((u) => (
            <li key={u.id} className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="text-lg font-semibold">{u.full_name}</p>
                  <p className="text-base text-slate-600">{formatMobile(u.mobile)}</p>
                  <p className="text-sm text-slate-500">{ROLE_LABEL[u.role]}</p>
                </div>
                <span
                  className={`rounded-full px-3 py-1 text-sm font-medium ${
                    u.is_active ? "bg-green-100 text-green-800" : "bg-slate-200 text-slate-700"
                  }`}
                >
                  {u.is_active ? "Active" : "Inactive"}
                </span>
              </div>
              <UserActions userId={u.id} isActive={u.is_active} />
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
