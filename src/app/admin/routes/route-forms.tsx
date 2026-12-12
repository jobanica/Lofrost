"use client";

import { newId } from "@/lib/ids";
import { useActionState } from "react";
import type { FormState } from "@/lib/auth/actions";
import { ActionForm, Alert, Checkbox, Field, SubmitButton } from "@/components/ui";
import { saveRouteAction } from "./actions";

type Route = { id: string; name: string; description: string | null; is_active: boolean };
type State = FormState & { nextId?: string };

export function RouteForm({ mode, route }: { mode: "create" | "edit"; route: Route }) {
  // After a successful create, switch to a fresh id (and an empty form) for the next route.
  const [state, formAction, pending] = useActionState<State, FormData>(async (prev, fd) => {
    const result = await saveRouteAction(prev, fd);
    return { ...result, nextId: mode === "create" && result.success ? newId() : prev.nextId };
  }, {});
  const id = state.nextId ?? route.id;

  return (
    <ActionForm key={id} action={formAction} pending={pending} className="space-y-3">
      <input type="hidden" name="mode" value={mode} />
      <input type="hidden" name="id" value={id} />
      <Field label="Route name" name="name" defaultValue={route.name} required />
      <Field label="Areas covered" name="description" defaultValue={route.description ?? ""} placeholder="e.g. Toril, Bago Aplaya" />
      <Checkbox label="In use" name="is_active" defaultChecked={route.is_active} />
      <Alert kind="error">{state.error}</Alert>
      <Alert kind="success">{state.success}</Alert>
      <SubmitButton pendingText="Saving…">{mode === "create" ? "Add route" : "Save"}</SubmitButton>
    </ActionForm>
  );
}
