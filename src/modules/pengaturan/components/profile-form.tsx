"use client";

import { useId, useState, useTransition, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import type { ActionFieldErrors } from "@/lib/errors";
import { saveOrganizationProfile } from "../actions";
import {
  MAX_ADDRESS_LENGTH,
  MAX_DESCRIPTION_LENGTH,
} from "../validators";

export type ProfileFormValues = {
  id: string;
  name: string;
  rt: string;
  rw: string;
  kelurahanDesa: string | null;
  kecamatan: string | null;
  kotaKabupaten: string | null;
  address: string | null;
  description: string | null;
};

type ProfileFormProps = {
  profile: ProfileFormValues;
  canEdit: boolean;
};

type FieldConfig = {
  name: keyof ProfileFormValues;
  label: string;
  maxLength?: number;
  optional?: boolean;
  multiline?: boolean;
  autoComplete?: string;
  inputMode?: "numeric" | "text";
};

const identityFields: FieldConfig[] = [
  { name: "name", label: "Nama RT/RW", maxLength: 120 },
  { name: "rt", label: "Nomor RT", maxLength: 10, inputMode: "numeric" },
  { name: "rw", label: "Nomor RW", maxLength: 10, inputMode: "numeric" },
  { name: "kelurahanDesa", label: "Kelurahan/Desa", maxLength: 120, optional: true },
  { name: "kecamatan", label: "Kecamatan", maxLength: 120, optional: true },
  { name: "kotaKabupaten", label: "Kota/Kabupaten", maxLength: 120, optional: true },
  {
    name: "address",
    label: "Alamat",
    maxLength: MAX_ADDRESS_LENGTH,
    optional: true,
    multiline: true,
  },
  {
    name: "description",
    label: "Deskripsi singkat",
    maxLength: MAX_DESCRIPTION_LENGTH,
    optional: true,
    multiline: true,
  },
];

const fieldInputNames: Record<keyof ProfileFormValues, string> = {
  id: "id",
  name: "orgName",
  rt: "rt",
  rw: "rw",
  kelurahanDesa: "kelurahan",
  kecamatan: "kecamatan",
  kotaKabupaten: "kota",
  address: "address",
  description: "description",
};

const inputClass =
  "min-h-11 w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-base aria-invalid:border-danger disabled:bg-neutral-100 disabled:text-neutral-500";

export function ProfileForm({ profile, canEdit }: ProfileFormProps) {
  const baseId = useId();
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<ActionFieldErrors>({});
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function fieldId(field: FieldConfig) {
    return `${baseId}-${fieldInputNames[field.name]}`;
  }

  function submitProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || !canEdit) return;

    const form = new FormData(event.currentTarget);
    const read = (name: keyof ProfileFormValues) =>
      String(form.get(fieldInputNames[name]) ?? "");

    const input = {
      orgName: read("name"),
      rt: read("rt"),
      rw: read("rw"),
      kelurahan: read("kelurahanDesa"),
      kecamatan: read("kecamatan"),
      kota: read("kotaKabupaten"),
      address: read("address"),
      description: read("description"),
    };

    setNotice(null);
    setError("");
    setFieldErrors({});

    startTransition(async () => {
      try {
        const result = await saveOrganizationProfile(input);

        if (!result.ok) {
          setError(result.error);
          setFieldErrors(result.fieldErrors ?? {});
          return;
        }

        setNotice(
          "Profil RT berhasil disimpan. Perubahan kini tampil di halaman publik.",
        );
      } catch {
        setError("Profil RT gagal disimpan. Silakan coba lagi.");
      }
    });
  }

  return (
    <form onSubmit={submitProfile} className="space-y-5" noValidate aria-busy={pending}>
      <p className="rounded-md border border-info/30 bg-info-bg p-3 text-sm leading-6 text-info">
        Perubahan profil akan tampil di halaman publik setelah disimpan. Nama,
        nomor RT/RW, wilayah, alamat, dan deskripsi singkat dapat dibaca
        pengunjung halaman publik.
      </p>

      {!canEdit ? (
        <p className="rounded-md bg-neutral-100 p-3 text-sm leading-6 text-neutral-600">
          Anda hanya dapat melihat profil RT. Pengurus dengan izin mengubah
          pengaturan dapat menyimpan perubahan.
        </p>
      ) : null}

      {notice ? (
        <p
          role="status"
          className="rounded-md border border-success/30 bg-success-bg p-3 text-sm text-success"
        >
          {notice}
        </p>
      ) : null}

      {error ? (
        <div
          role="alert"
          className="rounded-md border border-danger/30 bg-danger-bg p-3 text-sm text-danger"
        >
          <p>{error}</p>
          {fieldErrors._form?.length ? (
            <p className="mt-1">{fieldErrors._form.join(" ")}</p>
          ) : null}
        </div>
      ) : null}

      <fieldset disabled={pending || !canEdit} className="space-y-4">
        <legend className="sr-only">Profil RT</legend>

        <div className="grid gap-4 sm:grid-cols-2">
          {identityFields.map((field) => {
            const id = fieldId(field);
            const errorId = `${id}-error`;
            const inputName = fieldInputNames[field.name];
            const errors = fieldErrors[inputName];
            const value = profile[field.name] ?? "";
            const isDescription = field.name === "description";

            return (
              <div
                key={field.name}
                className={field.multiline ? "sm:col-span-2" : undefined}
              >
                <label
                  htmlFor={id}
                  className="block text-sm font-semibold text-neutral-900"
                >
                  {field.label}
                  {field.optional ? (
                    <span className="ml-1 font-normal text-neutral-500">
                      (opsional)
                    </span>
                  ) : null}
                </label>

                {field.multiline ? (
                  <textarea
                    id={id}
                    name={inputName}
                    defaultValue={value}
                    rows={isDescription ? 4 : 3}
                    maxLength={field.maxLength}
                    aria-invalid={errors?.length ? true : undefined}
                    aria-describedby={errors?.length ? errorId : undefined}
                    className={`${inputClass} min-h-24 resize-y`}
                  />
                ) : (
                  <input
                    id={id}
                    name={inputName}
                    type="text"
                    defaultValue={value}
                    maxLength={field.maxLength}
                    inputMode={field.inputMode}
                    aria-invalid={errors?.length ? true : undefined}
                    aria-describedby={errors?.length ? errorId : undefined}
                    className={inputClass}
                  />
                )}

                {isDescription ? (
                  <p className="mt-1 text-xs text-neutral-500">
                    Deskripsi singkat tentang RT, maksimal{" "}
                    {MAX_DESCRIPTION_LENGTH} karakter.
                  </p>
                ) : null}

                {errors?.length ? (
                  <p id={errorId} className="mt-1 text-sm text-danger">
                    {errors.join(" ")}
                  </p>
                ) : null}
              </div>
            );
          })}
        </div>

        {canEdit ? (
          <div>
            <Button type="submit" disabled={pending}>
              {pending ? "Menyimpan profil…" : "Simpan profil"}
            </Button>
            <span role="status" aria-live="polite" className="sr-only">
              {pending ? "Menyimpan profil…" : ""}
            </span>
          </div>
        ) : null}
      </fieldset>
    </form>
  );
}
