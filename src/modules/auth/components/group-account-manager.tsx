"use client";

import { useId, useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { EmptyState } from "@/components/ui/empty-state";
import { Modal } from "@/components/ui/modal";
import {
  CheckCircleIcon,
  UsersIcon,
  XIcon,
} from "@/components/layout/icons";
import type { ActionFieldErrors } from "@/lib/errors";
import {
  changeGroupAccountRoleAction,
  createGroupAccountAction,
  disableGroupAccountAction,
  resetGroupAccountPasswordAction,
  updateGroupAccountUsernameAction,
} from "../actions";
import type { GroupAccount, GroupRoleOption } from "../queries";

type DialogState =
  | { kind: "create" }
  | { kind: "role"; account: GroupAccount }
  | { kind: "disable"; account: GroupAccount }
  | { kind: "credentials"; account: GroupAccount };

const fieldClass =
  "min-h-11 w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-base aria-invalid:border-danger";

function FieldError({
  id,
  messages,
}: {
  id: string;
  messages?: string[];
}) {
  if (!messages?.length) {
    return null;
  }

  return (
    <p id={id} className="text-sm text-danger">
      {messages.join(" ")}
    </p>
  );
}

export function GroupAccountManager({
  groupName,
  accounts,
  roles,
  currentUserId,
  canManageCredentials,
  canManageAccounts,
}: {
  groupName: string;
  accounts: GroupAccount[];
  roles: GroupRoleOption[];
  currentUserId: string;
  canManageCredentials: boolean;
  canManageAccounts: boolean;
}) {
  const baseId = useId();
  const router = useRouter();
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<ActionFieldErrors>({});
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function fieldId(name: string) {
    return `${baseId}-${name}`;
  }

  function fieldErrorId(name: string) {
    return `${fieldId(name)}-error`;
  }

  function openDialog(next: DialogState) {
    setNotice(null);
    setError("");
    setFieldErrors({});
    setDialog(next);
  }

  function closeDialog() {
    setError("");
    setFieldErrors({});
    setDialog(null);
  }

  function submitCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || roles.length === 0) return;

    const form = new FormData(event.currentTarget);
    const fields = {
      name: String(form.get("name") ?? ""),
      username: String(form.get("username") ?? ""),
      roleId: String(form.get("roleId") ?? ""),
      password: String(form.get("password") ?? ""),
    };
    setNotice(null);
    setError("");
    setFieldErrors({});

    startTransition(async () => {
      try {
        const result = await createGroupAccountAction(fields);

        if (!result.ok) {
          setError(result.error);
          setFieldErrors(
            result.code === "USERNAME_TAKEN"
              ? { username: [result.error] }
              : (result.fieldErrors ?? {}),
          );
          return;
        }

        setNotice(
          `Akun ${result.data.username} berhasil dibuat dengan peran ${result.data.roleName}. Akun dapat langsung masuk melalui halaman Masuk.`,
        );
        setDialog(null);
      } catch {
        setError("Perubahan gagal disimpan. Silakan coba lagi.");
      }
    });
  }

  function submitRole(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || dialog?.kind !== "role") return;

    const account = dialog.account;
    const form = new FormData(event.currentTarget);
    const roleId = String(form.get("roleId") ?? "");
    setNotice(null);
    setError("");
    setFieldErrors({});

    startTransition(async () => {
      try {
        const result = await changeGroupAccountRoleAction({
          userId: account.id,
          roleId,
        });

        if (!result.ok) {
          setError(result.error);
          setFieldErrors(result.fieldErrors ?? {});
          return;
        }

        setNotice(
          `Peran akun ${result.data.username} berhasil diubah menjadi ${result.data.roleName}.`,
        );
        setDialog(null);
      } catch {
        setError("Perubahan gagal disimpan. Silakan coba lagi.");
      }
    });
  }

  function submitDisable(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || dialog?.kind !== "disable") return;

    const account = dialog.account;
    setNotice(null);
    setError("");
    setFieldErrors({});

    startTransition(async () => {
      try {
        const result = await disableGroupAccountAction({ userId: account.id });

        if (!result.ok) {
          setError(result.error);
          setFieldErrors(result.fieldErrors ?? {});
          return;
        }

        setNotice(
          `Akun ${result.data.username} berhasil dinonaktifkan dan semua sesi aktifnya telah dicabut.`,
        );
        setDialog(null);
      } catch {
        setError("Perubahan gagal disimpan. Silakan coba lagi.");
      }
    });
  }

  function submitCredential(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || dialog?.kind !== "credentials") return;
    const form = new FormData(event.currentTarget);
    const account = dialog.account;
    const username = String(form.get("username") ?? "");
    const password = String(form.get("password") ?? "");
    setError(""); setFieldErrors({}); setNotice(null);
    startTransition(async () => {
      const usernameResult = await updateGroupAccountUsernameAction({
        userId: account.id,
        username,
      });
      if (!usernameResult.ok) {
        setError(usernameResult.error);
        setFieldErrors(usernameResult.fieldErrors ?? {});
        return;
      }
      if (password) {
        const passwordResult = await resetGroupAccountPasswordAction({
          userId: account.id,
          password,
        });
        if (!passwordResult.ok) {
          setError(passwordResult.error);
          setFieldErrors(passwordResult.fieldErrors ?? {});
          return;
        }
      }
      setNotice(`Kredensial akun berhasil diperbarui. Semua sesi lama telah dicabut.`);
      setDialog(null);
      if (usernameResult.data.self) router.push("/masuk");
    });
  }

  const roleOptions = (defaultValue: string) => (
    <>
      {dialog?.kind === "create" ? (
        <option value="" disabled>
          Pilih peran
        </option>
      ) : null}
      {dialog?.kind === "role" &&
      !roles.some((role) => role.id === defaultValue) ? (
        <option value={defaultValue} disabled>
          Peran saat ini tidak aktif
        </option>
      ) : null}
      {roles.map((role) => (
        <option key={role.id} value={role.id}>
          {role.name}
        </option>
      ))}
      {roles.length === 0 ? (
        <option value="" disabled>
          Belum ada peran aktif
        </option>
      ) : null}
    </>
  );

  return (
    <div>
      <div className="mt-4 flex flex-wrap items-start justify-between gap-3">
        <p className="text-sm leading-6 text-neutral-600">
          Kelola akun pengurus kelompok{" "}
          <span className="font-semibold text-neutral-900">{groupName}</span>.{" "}
          Akun baru dapat langsung masuk sesuai izin perannya.
        </p>
        {canManageAccounts ? <Button
          onClick={() => openDialog({ kind: "create" })}
          disabled={roles.length === 0}
        >
          Tambah akun
        </Button> : null}
      </div>

      {notice ? (
        <p
          role="status"
          className="mt-4 rounded-md border border-brand-200 bg-brand-50 p-3 text-sm leading-6 text-brand-900"
        >
          {notice}
        </p>
      ) : null}

      {accounts.length === 0 ? (
        <EmptyState
          className="mt-4"
          title="Belum ada akun pengurus"
          description="Tambahkan akun pengurus pertama untuk kelompok ini."
          icon={<UsersIcon className="h-6 w-6" />}
        />
      ) : (
        <ul
          aria-label={`Akun pengurus kelompok ${groupName}`}
          className="mt-4 divide-y divide-neutral-200 rounded-lg border border-neutral-200 bg-white"
        >
          {accounts.map((account) => {
            const active = account.status === "active";

            return (
              <li
                key={account.id}
                className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <p className="font-semibold wrap-anywhere text-neutral-900">
                    {account.name}
                    {account.id === currentUserId ? (
                      <span className="ml-1 text-sm font-normal text-neutral-500">
                        (Anda)
                      </span>
                    ) : null}
                  </p>
                  <p className="mt-0.5 text-sm wrap-anywhere text-neutral-600">
                    Username:{" "}
                    <span className="font-medium text-neutral-900">
                      {account.username}
                    </span>
                  </p>
                  <p className="mt-0.5 text-sm wrap-anywhere text-neutral-600">
                    Peran:{" "}
                    <span className="font-medium text-neutral-900">
                      {account.roleName}
                    </span>
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={cn(
                      "inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold",
                      active
                        ? "bg-success-bg text-success"
                        : "bg-neutral-100 text-neutral-700",
                    )}
                  >
                    {active ? (
                      <CheckCircleIcon className="h-4 w-4" />
                    ) : (
                      <XIcon className="h-4 w-4" />
                    )}
                    {active ? "Aktif" : "Nonaktif"}
                  </span>
                  {canManageAccounts ? <Button
                    variant="secondary"
                    onClick={() => openDialog({ kind: "role", account })}
                    aria-label={`Ubah peran ${account.name}`}
                  >
                    Ubah peran
                  </Button> : null}
                  {canManageCredentials ? (
                    <Button variant="secondary" onClick={() => openDialog({ kind: "credentials", account })}>Ubah kredensial</Button>
                  ) : null}
                  {active && canManageAccounts ? (
                    <Button
                      variant="danger"
                      onClick={() => openDialog({ kind: "disable", account })}
                      aria-label={`Nonaktifkan ${account.name}`}
                    >
                      Nonaktifkan
                    </Button>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {dialog?.kind === "create" ? (
        <Modal
          open
          onClose={closeDialog}
          title="Tambah akun pengurus"
          description={`Akun baru untuk kelompok ${groupName}.`}
        >
          <form
            key="create"
            onSubmit={submitCreate}
            aria-busy={pending}
            className="space-y-4"
          >
            {error ? (
              <p
                role="alert"
                className="rounded-md bg-danger-bg p-3 text-sm text-danger"
              >
                {error}
              </p>
            ) : null}

            <fieldset disabled={pending} className="space-y-3">
              <legend className="sr-only">Data akun pengurus baru</legend>
              <div className="space-y-1">
                <label
                  htmlFor={fieldId("name")}
                  className="block text-sm font-semibold text-neutral-900"
                >
                  Nama lengkap
                </label>
                <input
                  id={fieldId("name")}
                  name="name"
                  autoComplete="name"
                  className={fieldClass}
                  aria-invalid={fieldErrors.name?.length ? true : undefined}
                  aria-describedby={
                    fieldErrors.name?.length
                      ? fieldErrorId("name")
                      : undefined
                  }
                  required
                />
                <FieldError
                  id={fieldErrorId("name")}
                  messages={fieldErrors.name}
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor={fieldId("username")}
                  className="block text-sm font-semibold text-neutral-900"
                >
                  Username
                </label>
                <input
                  id={fieldId("username")}
                  name="username"
                  autoComplete="username"
                  autoCapitalize="none"
                  spellCheck={false}
                  className={fieldClass}
                  aria-invalid={
                    fieldErrors.username?.length ? true : undefined
                  }
                  aria-describedby={
                    fieldErrors.username?.length
                      ? fieldErrorId("username")
                      : `${fieldId("username")}-hint`
                  }
                  required
                />
                <p
                  id={`${fieldId("username")}-hint`}
                  className="text-xs text-neutral-600"
                >
                  Huruf, angka, titik, garis bawah, atau strip. Unik di seluruh
                  RT.
                </p>
                <FieldError
                  id={fieldErrorId("username")}
                  messages={fieldErrors.username}
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor={fieldId("roleId")}
                  className="block text-sm font-semibold text-neutral-900"
                >
                  Peran
                </label>
                <select
                  id={fieldId("roleId")}
                  name="roleId"
                  defaultValue=""
                  className={fieldClass}
                  aria-invalid={fieldErrors.roleId?.length ? true : undefined}
                  aria-describedby={
                    fieldErrors.roleId?.length
                      ? fieldErrorId("roleId")
                      : undefined
                  }
                  required
                >
                  {roleOptions("")}
                </select>
                <FieldError
                  id={fieldErrorId("roleId")}
                  messages={fieldErrors.roleId}
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor={fieldId("password")}
                  className="block text-sm font-semibold text-neutral-900"
                >
                  Kata sandi awal
                </label>
                <input
                  id={fieldId("password")}
                  name="password"
                  type="password"
                  autoComplete="new-password"
                  className={fieldClass}
                  aria-invalid={
                    fieldErrors.password?.length ? true : undefined
                  }
                  aria-describedby={
                    fieldErrors.password?.length
                      ? fieldErrorId("password")
                      : `${fieldId("password")}-hint`
                  }
                  required
                />
                <p
                  id={`${fieldId("password")}-hint`}
                  className="text-xs text-neutral-600"
                >
                  Gunakan 8 sampai 128 karakter.
                </p>
                <FieldError
                  id={fieldErrorId("password")}
                  messages={fieldErrors.password}
                />
              </div>
            </fieldset>

            <div className="flex flex-wrap justify-end gap-2">
              <Button
                variant="secondary"
                onClick={closeDialog}
                disabled={pending}
              >
                Batal
              </Button>
              <Button type="submit" disabled={pending}>
                {pending ? "Sedang menyimpan…" : "Simpan akun"}
              </Button>
            </div>
          </form>
        </Modal>
      ) : null}

      {dialog?.kind === "role" ? (
        <Modal
          open
          onClose={closeDialog}
          title="Ubah peran pengurus"
          description={`${dialog.account.name} (@${dialog.account.username})`}
        >
          <form
            key={`role-${dialog.account.id}`}
            onSubmit={submitRole}
            aria-busy={pending}
            className="space-y-4"
          >
            {error ? (
              <p
                role="alert"
                className="rounded-md bg-danger-bg p-3 text-sm text-danger"
              >
                {error}
              </p>
            ) : null}

            <fieldset disabled={pending} className="space-y-1">
              <legend className="sr-only">Pilih peran baru</legend>
              <label
                htmlFor={fieldId("roleId")}
                className="block text-sm font-semibold text-neutral-900"
              >
                Peran
              </label>
              <select
                id={fieldId("roleId")}
                name="roleId"
                defaultValue={dialog.account.roleId}
                className={fieldClass}
                aria-invalid={fieldErrors.roleId?.length ? true : undefined}
                aria-describedby={
                  fieldErrors.roleId?.length
                    ? fieldErrorId("roleId")
                    : undefined
                }
                required
              >
                {roleOptions(dialog.account.roleId)}
              </select>
              <FieldError
                id={fieldErrorId("roleId")}
                messages={fieldErrors.roleId}
              />
            </fieldset>

            <div className="flex flex-wrap justify-end gap-2">
              <Button
                variant="secondary"
                onClick={closeDialog}
                disabled={pending}
              >
                Batal
              </Button>
              <Button type="submit" disabled={pending}>
                {pending ? "Sedang menyimpan…" : "Simpan peran"}
              </Button>
            </div>
          </form>
        </Modal>
      ) : null}

      {dialog?.kind === "disable" ? (
        <Modal
          open
          onClose={closeDialog}
          title="Nonaktifkan akun"
          description={`${dialog.account.name} (@${dialog.account.username})`}
        >
          <form
            key={`disable-${dialog.account.id}`}
            onSubmit={submitDisable}
            aria-busy={pending}
            className="space-y-4"
          >
            {error ? (
              <p
                role="alert"
                className="rounded-md bg-danger-bg p-3 text-sm text-danger"
              >
                {error}
              </p>
            ) : null}

            <p className="text-sm leading-6 text-neutral-600">
              Akun tidak dapat masuk lagi dan semua sesi aktifnya akan dicabut
              segera. Tindakan ini tidak dapat dibatalkan dari halaman ini.
            </p>

            <fieldset disabled={pending} className="flex flex-wrap justify-end gap-2">
              <legend className="sr-only">Konfirmasi penonaktifan akun</legend>
              <Button
                variant="secondary"
                onClick={closeDialog}
                disabled={pending}
              >
                Batal
              </Button>
              <Button type="submit" variant="danger" disabled={pending}>
                {pending ? "Sedang menonaktifkan…" : "Nonaktifkan akun"}
              </Button>
            </fieldset>
          </form>
        </Modal>
      ) : null}
      {dialog?.kind === "credentials" ? (
        <Modal open onClose={closeDialog} title="Ubah kredensial akun" description={`${dialog.account.name} (@${dialog.account.username})`}>
          <form onSubmit={submitCredential} aria-busy={pending} className="space-y-4">
            {error ? <p role="alert" className="rounded-md bg-danger-bg p-3 text-sm text-danger">{error}</p> : null}
            <fieldset disabled={pending} className="space-y-4">
              <div className="space-y-1">
                <label htmlFor={fieldId("username")} className="block text-sm font-semibold text-neutral-900">Username baru</label>
                <input id={fieldId("username")} name="username" type="text" defaultValue={dialog.account.username} autoComplete="username" className={fieldClass} required />
              </div>
              <div className="space-y-1">
                <label htmlFor={fieldId("password")} className="block text-sm font-semibold text-neutral-900">Kata sandi baru</label>
                <input id={fieldId("password")} name="password" type="password" autoComplete="new-password" className={fieldClass} />
                <p className="text-xs text-neutral-600">Kosongkan bila kata sandi tidak perlu diubah. Jika diisi, gunakan 8 sampai 128 karakter.</p>
              </div>
            </fieldset>
            <p className="text-sm leading-6 text-neutral-600">Semua sesi aktif akun ini akan dicabut.</p>
            <div className="flex justify-end gap-2"><Button variant="secondary" onClick={closeDialog} disabled={pending}>Batal</Button><Button type="submit" disabled={pending}>{pending ? "Sedang menyimpan…" : "Simpan"}</Button></div>
          </form>
        </Modal>
      ) : null}
    </div>
  );
}
