"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { AuthInput } from "./auth-input";
import { submitLogin } from "./form-actions";

export function LoginForm() {
  const [state, formAction, pending] = useActionState(submitLogin, null);

  return (
    <form action={formAction} className="space-y-4">
      {state && (
        <p role="alert" className="rounded-md bg-danger-bg p-3 text-sm text-danger">
          {state.error}
        </p>
      )}
      <fieldset disabled={pending} className="space-y-4">
        <AuthInput
          label="Username"
          name="username"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          defaultValue={state?.username}
          required
        />
        <AuthInput
          label="Kata sandi"
          name="password"
          type="password"
          autoComplete="current-password"
          required
        />
        <Button type="submit" disabled={pending} className="w-full">
          {pending ? "Sedang masuk…" : "Masuk"}
        </Button>
      </fieldset>
      <span role="status" className="sr-only">{pending ? "Sedang masuk…" : ""}</span>
    </form>
  );
}
