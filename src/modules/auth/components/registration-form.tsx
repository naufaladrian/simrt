"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { AuthInput } from "./auth-input";
import { submitRegistration } from "./form-actions";

export function RegistrationForm() {
  const [state, formAction, pending] = useActionState(submitRegistration, null);

  function field(name: string) {
    return {
      name,
      defaultValue: state?.values[name],
      errors: state?.fieldErrors?.[name],
    };
  }

  const groupErrors = state?.fieldErrors?.groupType;
  const groupType = state?.values.groupType ?? "";

  return (
    <form action={formAction} className="space-y-5">
      {state && (
        <div role="alert" className="rounded-md bg-danger-bg p-3 text-sm text-danger">
          <p>
            {state.error} {state.fieldErrors?._form?.join(" ")}
          </p>
          {state.registrationClosed ? (
            <Link
              href="/masuk"
              className="mt-1 inline-flex min-h-11 items-center font-semibold underline"
            >
              Masuk
            </Link>
          ) : null}
        </div>
      )}

      <fieldset disabled={pending} className="space-y-3">
        <legend className="mb-2 font-semibold text-neutral-900">Data RT</legend>
        <AuthInput {...field("orgName")} label="Nama RT/RW" required />
        <div className="grid grid-cols-2 gap-3">
          <AuthInput {...field("rt")} label="Nomor RT" required />
          <AuthInput {...field("rw")} label="Nomor RW" required />
        </div>
        <AuthInput {...field("kelurahan")} label="Kelurahan (opsional)" />
        <AuthInput {...field("kecamatan")} label="Kecamatan (opsional)" />
        <AuthInput {...field("kota")} label="Kota atau kabupaten (opsional)" />
      </fieldset>

      <fieldset disabled={pending} className="space-y-3">
        <legend className="mb-2 font-semibold text-neutral-900">Akun Super Admin</legend>
        <AuthInput {...field("admin.name")} label="Nama lengkap" autoComplete="name" required />
        <AuthInput
          {...field("admin.username")}
          label="Username"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          required
        />
        <AuthInput
          name="admin.password"
          label="Kata sandi"
          type="password"
          autoComplete="new-password"
          aria-describedby="registration-password-hint"
          errors={state?.fieldErrors?.["admin.password"]}
          required
        />
        <p id="registration-password-hint" className="text-xs text-neutral-600">
          Gunakan 8 sampai 128 karakter.
        </p>
        <div className="space-y-1">
          <label htmlFor="groupType" className="block text-sm font-semibold text-neutral-900">
            Kelompok
          </label>
          <select
            key={groupType}
            id="groupType"
            name="groupType"
            defaultValue={groupType}
            required
            aria-invalid={groupErrors?.length ? true : undefined}
            aria-describedby={groupErrors?.length ? "groupType-error" : undefined}
            className="min-h-11 w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-base aria-invalid:border-danger"
          >
            <option value="" disabled>Pilih kelompok</option>
            <option value="bapak">Bapak-bapak</option>
            <option value="ibu">Ibu-ibu</option>
          </select>
          {groupErrors?.length ? (
            <p id="groupType-error" className="text-sm text-danger">{groupErrors.join(" ")}</p>
          ) : null}
        </div>
      </fieldset>

      <Button type="submit" disabled={pending} className="w-full">
        {pending ? "Sedang mendaftarkan RT…" : "Daftarkan RT"}
      </Button>
      <span role="status" className="sr-only">
        {pending ? "Sedang mendaftarkan RT…" : ""}
      </span>
    </form>
  );
}
