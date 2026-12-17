"use server";

import { revalidatePath } from "next/cache";
import { redirect, RedirectType } from "next/navigation";
import type { ActionFieldErrors } from "@/lib/errors";
import {
  createFirstGroupAdminAction,
  loginAction,
  logoutAction,
  registerOrganizationAction,
} from "../actions";

function readField(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
}

type LoginFormState = { error: string; username: string } | null;

export async function submitLogin(
  _previous: LoginFormState,
  formData: FormData,
): Promise<LoginFormState> {
  const username = readField(formData, "username");
  const result = await loginAction({
    username,
    password: readField(formData, "password"),
  });

  if (!result.ok) {
    return { error: result.error, username };
  }

  redirect("/beranda", RedirectType.replace);
}

type RegistrationFormState = {
  error: string;
  fieldErrors?: ActionFieldErrors;
  values: Record<string, string>;
  registrationClosed?: boolean;
} | null;

export async function submitRegistration(
  _previous: RegistrationFormState,
  formData: FormData,
): Promise<RegistrationFormState> {
  const read = (name: string) => readField(formData, name);
  const values = {
    orgName: read("orgName"),
    rt: read("rt"),
    rw: read("rw"),
    kelurahan: read("kelurahan"),
    kecamatan: read("kecamatan"),
    kota: read("kota"),
    groupType: read("groupType"),
    "admin.name": read("admin.name"),
    "admin.username": read("admin.username"),
  };

  const result = await registerOrganizationAction({
    orgName: values.orgName,
    rt: values.rt,
    rw: values.rw,
    kelurahan: values.kelurahan,
    kecamatan: values.kecamatan,
    kota: values.kota,
    groupType: values.groupType,
    admin: {
      name: values["admin.name"],
      username: values["admin.username"],
      password: read("admin.password"),
    },
  });

  if (!result.ok) {
    if (result.code === "REGISTRATION_CLOSED") {
      return { error: result.error, values, registrationClosed: true };
    }

    return { error: result.error, fieldErrors: result.fieldErrors, values };
  }

  redirect(
    result.data.sessionStarted ? "/beranda" : "/masuk?terdaftar=1",
    RedirectType.replace,
  );
}

type FirstGroupAdminFormState =
  | { ok: true; username: string }
  | {
      ok: false;
      error: string;
      fieldErrors?: ActionFieldErrors;
      values: { name: string; username: string };
    }
  | null;

export async function submitFirstGroupAdmin(
  _previous: FirstGroupAdminFormState,
  formData: FormData,
): Promise<FirstGroupAdminFormState> {
  const values = {
    name: readField(formData, "name"),
    username: readField(formData, "username"),
  };
  const result = await createFirstGroupAdminAction({
    ...values,
    password: readField(formData, "password"),
  });

  if (!result.ok) {
    return {
      ok: false,
      error: result.error,
      fieldErrors: result.fieldErrors,
      values,
    };
  }

  revalidatePath("/pengaturan");
  return { ok: true, username: result.data.username };
}

export async function submitLogout(): Promise<string | null> {
  const result = await logoutAction();

  if (!result.ok) {
    return result.error;
  }

  redirect("/masuk", RedirectType.replace);
}
