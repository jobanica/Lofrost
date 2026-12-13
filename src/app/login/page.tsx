import { redirect } from "next/navigation";
import { getCurrentUser, HOME_BY_ROLE } from "@/lib/auth/session";
import { LogoStacked } from "@/components/brand";
import { LoginForm } from "./login-form";

export const metadata = { title: "Log in · LOFROST" };

export default async function LoginPage() {
  const user = await getCurrentUser();
  if (user) redirect(HOME_BY_ROLE[user.role]);

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-5 py-10">
      <div className="mb-8 text-center">
        <LogoStacked width={240} className="mx-auto h-auto w-60" />
        <p className="mt-4 text-base text-slate-600">Log in with your mobile number and PIN</p>
      </div>
      <LoginForm />
      <p className="mt-8 text-center text-sm text-slate-500">
        Forgot your PIN? Message or call LOFROST to reset it.
      </p>
    </main>
  );
}
