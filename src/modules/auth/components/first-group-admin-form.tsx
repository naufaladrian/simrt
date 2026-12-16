"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { AuthInput } from "./auth-input";
import { submitFirstGroupAdmin } from "./form-actions";

export type FirstGroupAdminFormProps = {
  targetGroupName: string;
  canCreate: boolean;
};

export function FirstGroupAdminForm({
  targetGroupName,
  canCreate,
}: FirstGroupAdminFormProps) {
  const [state, formAction, pending] = useActionState(
    submitFirstGroupAdmin,
    null,
  );

  if (state?.ok) {
    return (
      <div
        role="status"
        className="mt-4 rounded-md border border-brand-200 bg-brand-50 p-4 text-sm text-brand-900"
      >
        <p className="font-semibold">
          Akun Super Admin {targetGroupName} berhasil dibuat.
        </p>
        <p className="mt-1">
          Username: <span className="font-semibold">{state.username}</span>
        </p>
        <p className="mt-1 text-brand-800">
          Akun dapat langsung masuk melalui halaman Masuk. Sesi Anda tetap
          aktif.
        </p>
      </div>
    );
  }

  if (!canCreate) {
    return (
      <p className="mt-4 rounded-md bg-neutral-100 p-4 text-sm leading-6 text-neutral-600">
        Kelompok {targetGroupName} sudah memiliki akun Super Admin. Admin
        pertama hanya dapat dibuat sekali untuk setiap kelompok.
      </p>
    );
  }

  const values = state && !state.ok ? state.values : undefined;
  const fieldErrors = state && !state.ok ? state.fieldErrors : undefined;

  return (
    <form action={formAction} className="mt-4 space-y-4">
      <p className="text-sm leading-6 text-neutral-600">
        Buat akun Super Admin pertama untuk kelompok{" "}
        <span className="font-semibold text-neutral-900">
          {targetGroupName}
        </span>{" "}
        di RT ini.
      </p>

      {state && !state.ok ? (
        <p
          role="alert"
          className="rounded-md bg-danger-bg p-3 text-sm text-danger"
        >
          {state.error} {fieldErrors?._form?.join(" ")}
        </p>
      ) : null}

      <fieldset disabled={pending} className="space-y-3">
        <legend className="mb-2 font-semibold text-neutral-900">
          Akun Super Admin {targetGroupName}
        </legend>
        <AuthInput
          name="name"
          label="Nama lengkap"
          autoComplete="name"
          defaultValue={values?.name}
          errors={fieldErrors?.name}
          required
        />
        <AuthInput
          name="username"
          label="Username"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          defaultValue={values?.username}
          errors={fieldErrors?.username}
          required
        />
        <AuthInput
          name="password"
          label="Kata sandi awal"
          type="password"
          autoComplete="new-password"
          aria-describedby="first-group-admin-password-hint"
          errors={fieldErrors?.password}
          required
        />
        <p
          id="first-group-admin-password-hint"
          className="text-xs text-neutral-600"
        >
          Gunakan 8 sampai 128 karakter.
        </p>
      </fieldset>

      <Button type="submit" disabled={pending} className="w-full sm:w-auto">
        {pending
          ? `Sedang membuat admin ${targetGroupName}…`
          : `Buat admin ${targetGroupName}`}
      </Button>
      <span role="status" className="sr-only">
        {pending ? `Sedang membuat admin ${targetGroupName}…` : ""}
      </span>
    </form>
  );
}
