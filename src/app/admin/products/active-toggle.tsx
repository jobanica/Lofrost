"use client";

import { useActionState } from "react";
import type { FormState } from "@/lib/auth/actions";
import { SubmitButton } from "@/components/ui";
import { setProductActiveAction } from "./actions";

export function ActiveToggle({ id, isActive }: { id: string; isActive: boolean }) {
  const [state, formAction] = useActionState<FormState, FormData>(setProductActiveAction, {});
  return (
    <form action={formAction}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="active" value={isActive ? "false" : "true"} />
      <SubmitButton variant={isActive ? "danger" : "secondary"} pendingText="…">
        {isActive ? "Hide from partners" : "Show to partners"}
      </SubmitButton>
      {state.error ? <p className="mt-1 text-sm text-red-700">{state.error}</p> : null}
    </form>
  );
}
