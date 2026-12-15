"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { submitLogout } from "./form-actions";

export function LogoutForm() {
  const [error, formAction, pending] = useActionState(submitLogout, null);

  return (
    <form action={formAction} className="space-y-2">
      {error && (
        <p role="alert" className="rounded-md bg-danger-bg p-3 text-sm text-danger">
          {error}
        </p>
      )}
      <Button type="submit" variant="secondary" disabled={pending} className="w-full">
        {pending ? "Sedang keluar…" : "Keluar"}
      </Button>
      <span role="status" className="sr-only">{pending ? "Sedang keluar…" : ""}</span>
    </form>
  );
}
