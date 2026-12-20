"use client";

import { useId, useState, useTransition, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { EmptyState } from "@/components/ui/empty-state";
import { Modal } from "@/components/ui/modal";
import {
  CheckCircleIcon,
  SettingsIcon,
  XIcon,
} from "@/components/layout/icons";
import type { ActionFieldErrors } from "@/lib/errors";
import {
  archiveGroupRoleAction,
  createGroupRoleAction,
  updateGroupRoleAction,
} from "../actions";
import type {
  GroupPermissionMatrixRow,
  GroupRoleSummary,
} from "../queries";

type DialogState =
  | { kind: "create" }
  | { kind: "edit"; role: GroupRoleSummary }
  | { kind: "archive"; role: GroupRoleSummary };

const fieldClass =
  "min-h-11 w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-base aria-invalid:border-danger";

const moduleLabels: Record<string, string> = {
  warga: "Warga",
  keuangan: "Keuangan",
  kegiatan: "Kegiatan",
  dokumentasi: "Dokumentasi",
  struktur: "Struktur",
  pengaturan: "Pengaturan",
};

const actionLabels: Record<string, string> = {
  lihat: "Lihat",
  tambah: "Tambah",
  ubah: "Ubah",
  arsip: "Arsip",
  publikasi: "Publikasi",
  ekspor: "Ekspor",
  lihatSensitif: "Lihat data sensitif",
  kelolaKredensial: "Kelola kredensial akun",
};

function permissionKey(module: string, action: string) {
  return `${module}.${action}`;
}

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

export function GroupRoleManager({
  groupName,
  roles,
  permissionMatrix,
}: {
  groupName: string;
  roles: GroupRoleSummary[];
  permissionMatrix: GroupPermissionMatrixRow[];
}) {
  const baseId = useId();
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const [selectedPermissions, setSelectedPermissions] = useState<Set<string>>(
    () => new Set(),
  );
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<ActionFieldErrors>({});
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const activeRoles = roles.filter((role) => !role.archived);

  function fieldId(name: string) {
    return `${baseId}-${name}`;
  }

  function fieldErrorId(name: string) {
    return `${fieldId(name)}-error`;
  }

  function openDialog(
    next: DialogState,
    permissions: Set<string> = new Set(),
  ) {
    setNotice(null);
    setError("");
    setFieldErrors({});
    setSelectedPermissions(permissions);
    setDialog(next);
  }

  function closeDialog() {
    setError("");
    setFieldErrors({});
    setDialog(null);
  }

  function togglePermission(key: string, checked: boolean) {
    setSelectedPermissions((current) => {
      const next = new Set(current);

      if (checked) {
        next.add(key);
      } else {
        next.delete(key);
      }

      return next;
    });
  }

  function copyPermissionsFrom(roleId: string) {
    if (!roleId) return;

    const source = activeRoles.find((role) => role.id === roleId);
    if (!source) return;

    setSelectedPermissions(
      new Set(
        source.permissions.map((permission) =>
          permissionKey(permission.module, permission.action),
        ),
      ),
    );
  }

  function selectedPermissionList() {
    return [...selectedPermissions].map((key) => {
      const separator = key.indexOf(".");
      return {
        module: key.slice(0, separator),
        action: key.slice(separator + 1),
      };
    });
  }

  function submitCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;

    const form = new FormData(event.currentTarget);
    const fields = {
      name: String(form.get("name") ?? ""),
      description: String(form.get("description") ?? ""),
      permissions: selectedPermissionList(),
    };
    setNotice(null);
    setError("");
    setFieldErrors({});

    startTransition(async () => {
      try {
        const result = await createGroupRoleAction(fields);

        if (!result.ok) {
          setError(result.error);
          setFieldErrors(
            result.code === "ROLE_NAME_TAKEN"
              ? { name: [result.error] }
              : (result.fieldErrors ?? {}),
          );
          return;
        }

        setNotice(
          `Peran ${result.data.name} berhasil dibuat dengan ${result.data.permissions.length} izin.`,
        );
        setDialog(null);
      } catch {
        setError("Perubahan gagal disimpan. Silakan coba lagi.");
      }
    });
  }

  function submitEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || dialog?.kind !== "edit") return;

    const role = dialog.role;
    const form = new FormData(event.currentTarget);
    const fields = {
      roleId: role.id,
      name: String(form.get("name") ?? ""),
      description: String(form.get("description") ?? ""),
      permissions: selectedPermissionList(),
    };
    setNotice(null);
    setError("");
    setFieldErrors({});

    startTransition(async () => {
      try {
        const result = await updateGroupRoleAction(fields);

        if (!result.ok) {
          setError(result.error);
          setFieldErrors(
            result.code === "ROLE_NAME_TAKEN"
              ? { name: [result.error] }
              : (result.fieldErrors ?? {}),
          );
          return;
        }

        setNotice(
          role.isDefault
            ? `Izin peran ${result.data.name} berhasil diperbarui. Perubahan berlaku pada permintaan berikutnya.`
            : `Peran ${result.data.name} berhasil diperbarui. Perubahan izin berlaku pada permintaan berikutnya.`,
        );
        setDialog(null);
      } catch {
        setError("Perubahan gagal disimpan. Silakan coba lagi.");
      }
    });
  }

  function submitArchive(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || dialog?.kind !== "archive") return;

    const role = dialog.role;
    const form = new FormData(event.currentTarget);
    const fields = {
      roleId: role.id,
      reason: String(form.get("reason") ?? ""),
    };
    setNotice(null);
    setError("");
    setFieldErrors({});

    startTransition(async () => {
      try {
        const result = await archiveGroupRoleAction(fields);

        if (!result.ok) {
          setError(result.error);
          setFieldErrors(result.fieldErrors ?? {});
          return;
        }

        setNotice(`Peran ${result.data.name} berhasil diarsipkan.`);
        setDialog(null);
      } catch {
        setError("Perubahan gagal disimpan. Silakan coba lagi.");
      }
    });
  }

  function permissionModulesForRole(role: GroupRoleSummary) {
    return permissionMatrix.flatMap(({ module }) => {
      const count = role.permissions.filter(
        (permission) => permission.module === module,
      ).length;

      return count > 0 ? [{ module, count }] : [];
    });
  }

  function copyRoleOptions() {
    return (
      <>
        <option value="">Tidak menyalin</option>
        {activeRoles.map((role) => (
          <option key={role.id} value={role.id}>
            {role.name}
          </option>
        ))}
      </>
    );
  }

  function permissionMatrixFields() {
    return (
      <div className="space-y-2">
        <div>
          <p className="text-sm font-semibold text-neutral-900">
            Matriks izin
          </p>
          <p className="text-xs leading-5 text-neutral-600">
            Izin yang tidak dipilih ditolak secara default.
          </p>
        </div>
        <div className="divide-y divide-neutral-200 rounded-md border border-neutral-200">
          {permissionMatrix.map(({ module, actions }) => (
            <div key={module} className="p-3">
              <p className="text-sm font-semibold text-neutral-900">
                {moduleLabels[module] ?? module}
              </p>
              <div className="mt-2 grid grid-cols-2 gap-1 sm:flex sm:flex-wrap sm:gap-x-3">
                {actions.map((action) => {
                  const key = permissionKey(module, action);

                  return (
                    <label
                      key={key}
                      className="flex min-h-11 cursor-pointer items-center gap-2 rounded-md px-1 py-1.5 text-sm text-neutral-700 hover:bg-neutral-50"
                    >
                      <input
                        type="checkbox"
                        name="permissions"
                        value={key}
                        checked={selectedPermissions.has(key)}
                        onChange={(event) =>
                          togglePermission(key, event.currentTarget.checked)
                        }
                        className="h-4 w-4 shrink-0 accent-brand-600"
                      />
                      <span>{actionLabels[action] ?? action}</span>
                    </label>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="mt-4 flex flex-wrap items-start justify-between gap-3">
        <p className="max-w-2xl text-sm leading-6 text-neutral-600">
          Kelola peran kelompok{" "}
          <span className="font-semibold text-neutral-900">{groupName}</span>.
          Izin peran bawaan dapat diubah, kecuali Super Admin yang dilindungi.
        </p>
        <Button onClick={() => openDialog({ kind: "create" })}>
          Buat peran khusus
        </Button>
      </div>

      {notice ? (
        <p
          role="status"
          className="mt-4 rounded-md border border-brand-200 bg-brand-50 p-3 text-sm leading-6 text-brand-900"
        >
          {notice}
        </p>
      ) : null}

      {roles.length === 0 ? (
        <EmptyState
          className="mt-4"
          title="Belum ada peran"
          description="Buat peran khusus pertama untuk kelompok ini."
          icon={<SettingsIcon className="h-6 w-6" />}
        />
      ) : (
        <ul
          aria-label={`Peran kelompok ${groupName}`}
          className="mt-4 grid gap-3 md:grid-cols-2"
        >
          {roles.map((role) => {
            const permissionModules = permissionModulesForRole(role);

            return (
              <li
                key={role.id}
                className="flex min-w-0 flex-col rounded-lg border border-neutral-200 bg-white p-4"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-semibold wrap-anywhere text-neutral-900">
                    {role.name}
                  </p>
                  <span
                    className={cn(
                      "inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold",
                      role.archived
                        ? "bg-neutral-100 text-neutral-700"
                        : "bg-success-bg text-success",
                    )}
                  >
                    {role.archived ? (
                      <XIcon className="h-4 w-4" />
                    ) : (
                      <CheckCircleIcon className="h-4 w-4" />
                    )}
                    {role.archived ? "Arsip" : "Aktif"}
                  </span>
                  <span
                    className={cn(
                      "inline-flex items-center rounded-md px-2 py-1 text-xs font-semibold",
                      role.isDefault
                        ? "bg-info-bg text-info"
                        : "bg-brand-50 text-brand-800",
                    )}
                  >
                    {role.isDefault ? "Bawaan" : "Khusus"}
                  </span>
                  {role.isDefaultAdmin ? (
                    <span className="inline-flex items-center rounded-md bg-warning-bg px-2 py-1 text-xs font-semibold text-warning">
                      Dilindungi
                    </span>
                  ) : null}
                </div>
                {role.description ? (
                  <p className="mt-1 text-sm wrap-anywhere text-neutral-600">
                    {role.description}
                  </p>
                ) : null}
                <p className="mt-1 text-sm text-neutral-600">
                  Dipakai {role.userCount} akun · {role.permissions.length} izin
                </p>
                {permissionModules.length > 0 ? (
                  <ul
                    aria-label={`Modul izin ${role.name}`}
                    className="mt-2 flex flex-wrap gap-1.5"
                  >
                    {permissionModules.map(({ module, count }) => (
                      <li
                        key={module}
                        className="rounded-md bg-neutral-100 px-2 py-1 text-xs font-semibold text-neutral-700"
                      >
                        {moduleLabels[module] ?? module}
                        <span className="ml-1 tabular-nums text-neutral-500">
                          {count}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-2 text-xs text-neutral-500">
                    Belum ada izin.
                  </p>
                )}
                {role.archived && role.archiveReason ? (
                  <p className="mt-2 text-xs wrap-anywhere text-neutral-500">
                    Alasan arsip: {role.archiveReason}
                  </p>
                ) : null}
                {!role.archived && !role.isDefaultAdmin ? (
                  <div className="mt-auto flex flex-wrap gap-2 pt-3">
                    <Button
                      variant="secondary"
                      onClick={() =>
                        openDialog(
                          { kind: "edit", role },
                          new Set(
                            role.permissions.map((permission) =>
                              permissionKey(
                                permission.module,
                                permission.action,
                              ),
                            ),
                          ),
                        )
                      }
                      aria-label={`Ubah izin peran ${role.name}`}
                    >
                      {role.isDefault ? "Ubah izin" : "Ubah"}
                    </Button>
                    {!role.isDefault ? (
                      <Button
                        variant="danger"
                        onClick={() => openDialog({ kind: "archive", role })}
                        aria-label={`Arsipkan peran ${role.name}`}
                      >
                        Arsipkan
                      </Button>
                    ) : null}
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}

      {dialog?.kind === "create" ? (
        <Modal
          open
          onClose={closeDialog}
          title="Buat peran khusus"
          description={`Peran baru untuk kelompok ${groupName}.`}
          className="sm:max-w-2xl"
        >
          <form
            key="create-role"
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

            <fieldset disabled={pending} className="space-y-4">
              <legend className="sr-only">Data peran khusus baru</legend>
              <div className="space-y-1">
                <label
                  htmlFor={fieldId("name")}
                  className="block text-sm font-semibold text-neutral-900"
                >
                  Nama peran
                </label>
                <input
                  id={fieldId("name")}
                  name="name"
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
                  htmlFor={fieldId("description")}
                  className="block text-sm font-semibold text-neutral-900"
                >
                  Deskripsi
                </label>
                <input
                  id={fieldId("description")}
                  name="description"
                  className={fieldClass}
                  aria-invalid={
                    fieldErrors.description?.length ? true : undefined
                  }
                  aria-describedby={
                    fieldErrors.description?.length
                      ? fieldErrorId("description")
                      : `${fieldId("description")}-hint`
                  }
                />
                <p
                  id={`${fieldId("description")}-hint`}
                  className="text-xs text-neutral-600"
                >
                  Opsional, maksimal 200 karakter.
                </p>
                <FieldError
                  id={fieldErrorId("description")}
                  messages={fieldErrors.description}
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor={fieldId("copyRoleId")}
                  className="block text-sm font-semibold text-neutral-900"
                >
                  Salin izin dari peran aktif
                </label>
                <select
                  id={fieldId("copyRoleId")}
                  name="copyRoleId"
                  defaultValue=""
                  className={fieldClass}
                  onChange={(event) => copyPermissionsFrom(event.target.value)}
                >
                  {copyRoleOptions()}
                </select>
                <p className="text-xs text-neutral-600">
                  Pilih peran sebagai templat, lalu sesuaikan izin di bawah.
                </p>
              </div>

              {permissionMatrixFields()}

              <FieldError
                id={fieldErrorId("permissions")}
                messages={
                  fieldErrors.permissions ??
                  fieldErrors["permissions.0.action"] ??
                  fieldErrors["permissions.0.module"]
                }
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

      {dialog?.kind === "edit" ? (
        <Modal
          open
          onClose={closeDialog}
          title={
            dialog.role.isDefault ? "Ubah izin peran" : "Ubah peran khusus"
          }
          description={
            dialog.role.isDefault
              ? `${dialog.role.name} · peran bawaan`
              : dialog.role.name
          }
          className="sm:max-w-2xl"
        >
          <form
            key={`edit-role-${dialog.role.id}`}
            onSubmit={submitEdit}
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

            <fieldset disabled={pending} className="space-y-4">
              <legend className="sr-only">
                {dialog.role.isDefault
                  ? "Ubah izin peran bawaan"
                  : "Ubah peran khusus"}
              </legend>
              <div className="space-y-1">
                <label
                  htmlFor={fieldId("name")}
                  className="block text-sm font-semibold text-neutral-900"
                >
                  Nama peran
                </label>
                <input
                  id={fieldId("name")}
                  name="name"
                  defaultValue={dialog.role.name}
                  readOnly={dialog.role.isDefault}
                  className={cn(
                    fieldClass,
                    dialog.role.isDefault &&
                      "bg-neutral-100 text-neutral-600",
                  )}
                  aria-invalid={fieldErrors.name?.length ? true : undefined}
                  aria-describedby={
                    fieldErrors.name?.length
                      ? fieldErrorId("name")
                      : dialog.role.isDefault
                        ? `${fieldId("name")}-hint`
                        : undefined
                  }
                  required
                />
                {dialog.role.isDefault ? (
                  <p
                    id={`${fieldId("name")}-hint`}
                    className="text-xs text-neutral-600"
                  >
                    Nama peran bawaan tidak dapat diubah.
                  </p>
                ) : null}
                <FieldError
                  id={fieldErrorId("name")}
                  messages={fieldErrors.name}
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor={fieldId("description")}
                  className="block text-sm font-semibold text-neutral-900"
                >
                  Deskripsi
                </label>
                <input
                  id={fieldId("description")}
                  name="description"
                  defaultValue={dialog.role.description ?? ""}
                  className={fieldClass}
                  aria-invalid={
                    fieldErrors.description?.length ? true : undefined
                  }
                  aria-describedby={
                    fieldErrors.description?.length
                      ? fieldErrorId("description")
                      : `${fieldId("description")}-hint`
                  }
                />
                <p
                  id={`${fieldId("description")}-hint`}
                  className="text-xs text-neutral-600"
                >
                  Opsional, maksimal 200 karakter.
                </p>
                <FieldError
                  id={fieldErrorId("description")}
                  messages={fieldErrors.description}
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor={fieldId("copyRoleId")}
                  className="block text-sm font-semibold text-neutral-900"
                >
                  Salin izin dari peran aktif
                </label>
                <select
                  id={fieldId("copyRoleId")}
                  name="copyRoleId"
                  defaultValue=""
                  className={fieldClass}
                  onChange={(event) => copyPermissionsFrom(event.target.value)}
                >
                  {copyRoleOptions()}
                </select>
                <p className="text-xs text-neutral-600">
                  Memilih peran akan mengganti centang izin di bawah.
                </p>
              </div>

              {permissionMatrixFields()}

              <FieldError
                id={fieldErrorId("permissions")}
                messages={
                  fieldErrors.permissions ??
                  fieldErrors["permissions.0.action"] ??
                  fieldErrors["permissions.0.module"]
                }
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
                {pending
                  ? "Sedang menyimpan…"
                  : dialog.role.isDefault
                    ? "Simpan izin"
                    : "Simpan perubahan"}
              </Button>
            </div>
          </form>
        </Modal>
      ) : null}

      {dialog?.kind === "archive" ? (
        <Modal
          open
          onClose={closeDialog}
          title="Arsipkan peran"
          description={dialog.role.name}
        >
          <form
            key={`archive-role-${dialog.role.id}`}
            onSubmit={submitArchive}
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
              Peran arsip tidak dapat dipilih untuk akun. Pengarsipan ditolak
              selama masih ada akun yang memakai peran ini.
            </p>

            <fieldset disabled={pending} className="space-y-4">
              <legend className="sr-only">Konfirmasi pengarsipan peran</legend>
              <div className="space-y-1">
                <label
                  htmlFor={fieldId("reason")}
                  className="block text-sm font-semibold text-neutral-900"
                >
                  Alasan pengarsipan
                </label>
                <textarea
                  id={fieldId("reason")}
                  name="reason"
                  rows={2}
                  className={fieldClass}
                  aria-invalid={fieldErrors.reason?.length ? true : undefined}
                  aria-describedby={
                    fieldErrors.reason?.length
                      ? fieldErrorId("reason")
                      : `${fieldId("reason")}-hint`
                  }
                />
                <p
                  id={`${fieldId("reason")}-hint`}
                  className="text-xs text-neutral-600"
                >
                  Opsional, maksimal 300 karakter.
                </p>
                <FieldError
                  id={fieldErrorId("reason")}
                  messages={fieldErrors.reason}
                />
              </div>

              <div className="flex flex-wrap justify-end gap-2">
                <Button
                  variant="secondary"
                  onClick={closeDialog}
                  disabled={pending}
                >
                  Batal
                </Button>
                <Button type="submit" variant="danger" disabled={pending}>
                  {pending ? "Sedang mengarsipkan…" : "Arsipkan peran"}
                </Button>
              </div>
            </fieldset>
          </form>
        </Modal>
      ) : null}
    </div>
  );
}
