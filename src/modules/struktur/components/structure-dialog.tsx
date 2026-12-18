"use client";

import { useRouter } from "next/navigation";
import { useId, useState, useTransition, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { useToast } from "@/components/ui/toast";
import type { ActionFieldErrors } from "@/lib/errors";
import {
  archivePosition,
  assignPositionHolder,
  createPeriod,
  createPosition,
  updatePeriod,
  updatePosition,
} from "../actions";
import { getParentCandidates } from "../hierarchy";
import {
  computeEffectiveLayers,
  getEffectiveLayer,
  getMaxEffectiveLayer,
} from "../layers";
import type { StructureDialogMode } from "../structure-href";
import type {
  StructurePeriod,
  StructurePosition,
  StructureResidentOption,
} from "../types";

const titles: Record<StructureDialogMode, string> = {
  "add-period": "Buat Periode",
  "edit-period": "Ubah Periode",
  "add-position": "Tambah Jabatan",
  "edit-position": "Ubah Jabatan",
  "assign-holder": "Pilih Pemegang Jabatan",
  "archive-position": "Arsipkan Jabatan",
};

const fieldClass =
  "min-h-11 w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm";
const footerClass = "mt-5 flex flex-wrap justify-end gap-2";

function holderText(position: StructurePosition | null) {
  if (!position) return "";
  if (position.residentId && position.residentName) {
    return position.residentName;
  }
  return "Belum ditentukan";
}

export function StructureDialog({
  initialMode,
  period,
  position,
  positions,
  activeResidents,
  groupName,
  closeHref,
}: {
  initialMode: StructureDialogMode;
  period: StructurePeriod | null;
  position: StructurePosition | null;
  positions: StructurePosition[];
  activeResidents: StructureResidentOption[];
  groupName: string;
  closeHref: string;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const formId = useId();
  const [mode] = useState<StructureDialogMode>(initialMode);
  const [open, setOpen] = useState(true);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<ActionFieldErrors>({});
  const [pending, startTransition] = useTransition();
  const [layerValue, setLayerValue] = useState(
    position?.layer != null ? String(position.layer) : "auto",
  );
  const [parentValue, setParentValue] = useState(position?.parentId ?? "");

  const editPositionId = mode === "edit-position" ? position?.id : undefined;
  const allParentCandidates = getParentCandidates(positions, editPositionId);
  const effectiveLayers = computeEffectiveLayers(positions);
  const manualLayer =
    layerValue === "auto" ? null : Number.parseInt(layerValue, 10);
  const maxLayerOption = Math.max(
    getMaxEffectiveLayer(effectiveLayers) + 1,
    manualLayer !== null && Number.isFinite(manualLayer) ? manualLayer : 0,
    4,
  );
  const parentCandidates = allParentCandidates.filter(({ position: candidate }) => {
    if (manualLayer === null) return true;
    if (manualLayer <= 1) return false;
    return getEffectiveLayer(effectiveLayers, candidate.id) < manualLayer;
  });
  const selectedParent = parentValue
    ? positions.find((candidate) => candidate.id === parentValue)
    : undefined;
  const selectedParentLayer = selectedParent
    ? getEffectiveLayer(effectiveLayers, selectedParent.id)
    : null;

  function handleLayerChange(nextLayer: string) {
    setLayerValue(nextLayer);
    if (nextLayer === "auto") {
      setParentValue((current) =>
        current &&
        allParentCandidates.some(
          ({ position: candidate }) => candidate.id === current,
        )
          ? current
          : "",
      );
      return;
    }

    const targetLayer = Number.parseInt(nextLayer, 10);
    if (!Number.isFinite(targetLayer) || targetLayer <= 1) {
      setParentValue("");
      return;
    }

    const validParentIds = allParentCandidates
      .filter(
        ({ position: candidate }) =>
          getEffectiveLayer(effectiveLayers, candidate.id) < targetLayer,
      )
      .map(({ position: candidate }) => candidate.id);
    setParentValue((current) =>
      current && validParentIds.includes(current)
        ? current
        : (validParentIds[0] ?? ""),
    );
  }

  function layerPreviewText() {
    if (manualLayer === null) {
      return selectedParentLayer !== null
        ? `Pratinjau: Layer ${selectedParentLayer + 1} (otomatis dari atasan).`
        : "Pratinjau: Layer 1 (otomatis, tanpa atasan).";
    }
    if (manualLayer === 1) {
      return "Pratinjau: Layer 1 — pimpinan tertinggi, tanpa atasan.";
    }
    if (selectedParent && selectedParentLayer !== null) {
      if (selectedParentLayer < manualLayer - 1) {
        return `Pratinjau: Layer ${manualLayer} — langsung ke ${selectedParent.name} (Layer ${selectedParentLayer}), digambar dengan garis putus-putus.`;
      }
      return `Pratinjau: Layer ${manualLayer} — atasan ${selectedParent.name} (Layer ${selectedParentLayer}).`;
    }
    return `Pratinjau: Layer ${manualLayer} — pilih atasan dari Layer 1 sampai Layer ${manualLayer - 1}.`;
  }

  const parentHelpText =
    manualLayer === 1
      ? "Layer 1 tidak memiliki atasan."
      : manualLayer !== null
        ? `Atasan dipilih dari Layer 1 sampai Layer ${manualLayer - 1} pada periode yang sama, boleh melompati layer.`
        : "Atasan dipilih dari periode yang sama dan tidak boleh jabatan itu sendiri atau bawahannya.";

  function close() {
    setOpen(false);
    router.replace(closeHref, { scroll: false });
  }

  function clearErrors() {
    setError("");
    setFieldErrors({});
  }

  function fieldError(field: string) {
    const message = fieldErrors[field]?.[0];
    return message ? (
      <p id={`${formId}-${field}-error`} className="text-sm text-danger">
        {message}
      </p>
    ) : null;
  }

  function fieldProps(field: string) {
    return {
      id: `${formId}-${field}`,
      name: field,
      className: fieldClass,
      "aria-invalid": !!fieldErrors[field],
      "aria-describedby": fieldErrors[field]
        ? `${formId}-${field}-error`
        : undefined,
    };
  }

  function handleFailure(result: { error: string; fieldErrors?: ActionFieldErrors }) {
    setError(result.error);
    setFieldErrors(result.fieldErrors ?? {});
  }

  function submitPeriodForm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    if (mode === "edit-period" && !period) return;

    const form = new FormData(event.currentTarget);
    const fields = {
      name: String(form.get("name") ?? ""),
      startDate: String(form.get("startDate") ?? ""),
      endDate: String(form.get("endDate") ?? ""),
    };
    clearErrors();

    startTransition(async () => {
      try {
        const result =
          mode === "add-period"
            ? await createPeriod(fields)
            : await updatePeriod({ id: period?.id, ...fields });
        if (!result.ok) {
          handleFailure(result);
          return;
        }
        toast({
          title:
            mode === "add-period"
              ? "Periode berhasil dibuat."
              : "Periode berhasil disimpan.",
          tone: "success",
        });
        close();
      } catch {
        setError("Perubahan gagal disimpan. Silakan coba lagi.");
      }
    });
  }

  function submitPositionForm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    if (mode === "add-position" && !period) return;
    if (mode === "edit-position" && !position) return;

    const form = new FormData(event.currentTarget);
    const fields = {
      name: String(form.get("name") ?? ""),
      parentId:
        manualLayer === 1
          ? ""
          : String(form.get("parentId") ?? ""),
      residentId: String(form.get("residentId") ?? ""),
      layer: layerValue,
    };
    clearErrors();

    startTransition(async () => {
      try {
        const result =
          mode === "add-position"
            ? await createPosition({ periodId: period?.id, ...fields })
            : await updatePosition({ id: position?.id, ...fields });
        if (!result.ok) {
          handleFailure(result);
          return;
        }
        toast({
          title:
            mode === "add-position"
              ? "Jabatan berhasil ditambahkan."
              : "Jabatan berhasil disimpan.",
          tone: "success",
        });
        close();
      } catch {
        setError("Perubahan gagal disimpan. Silakan coba lagi.");
      }
    });
  }

  function submitAssignHolder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || !position) return;

    const form = new FormData(event.currentTarget);
    const residentId = String(form.get("residentId") ?? "");
    clearErrors();

    startTransition(async () => {
      try {
        const result = await assignPositionHolder({
          id: position.id,
          residentId,
        });
        if (!result.ok) {
          handleFailure(result);
          return;
        }
        toast({
          title: "Pemegang jabatan berhasil disimpan.",
          tone: "success",
        });
        close();
      } catch {
        setError("Perubahan gagal disimpan. Silakan coba lagi.");
      }
    });
  }

  function submitArchive(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || !position) return;

    const form = new FormData(event.currentTarget);
    const reason = String(form.get("reason") ?? "");
    clearErrors();

    startTransition(async () => {
      try {
        const result = await archivePosition({
          id: position.id,
          reason,
        });
        if (!result.ok) {
          handleFailure(result);
          return;
        }
        toast({
          title: "Jabatan berhasil diarsipkan.",
          tone: "success",
        });
        close();
      } catch {
        setError("Perubahan gagal disimpan. Silakan coba lagi.");
      }
    });
  }

  const periodModes = mode === "add-period" || mode === "edit-period";
  const positionModes = mode === "add-position" || mode === "edit-position";
  const showAssign = mode === "assign-holder" && position != null;
  const showArchive = mode === "archive-position" && position != null;

  const currentHolderIsActive =
    position?.residentId != null &&
    activeResidents.some((resident) => resident.id === position.residentId);
  const showArchivedHolderOption =
    position?.residentId != null && !currentHolderIsActive;

  const directSubordinateCount =
    position != null
      ? positions.filter((item) => item.parentId === position.id).length
      : 0;

  function residentOptions() {
    return (
      <>
        <option value="">Belum ditentukan</option>
        {activeResidents.map((resident) => (
          <option key={resident.id} value={resident.id}>
            {resident.name}
            {resident.address ? ` — ${resident.address}` : ""}
          </option>
        ))}
        {showArchivedHolderOption && position ? (
          <option value={position.residentId ?? ""}>
            {position.residentName ?? "Warga diarsipkan"} (diarsipkan)
          </option>
        ) : null}
      </>
    );
  }

  const periodForm =
    periodModes && (mode === "add-period" || period != null) ? (
      <form key={mode} onSubmit={submitPeriodForm} aria-busy={pending}>
        <fieldset disabled={pending} className="space-y-4">
          <p className="rounded-md bg-neutral-50 px-3 py-2 text-sm text-neutral-700">
            {mode === "add-period"
              ? "Periode baru tersimpan untuk kelompok ini. Periode lama tetap dapat dibuka sebagai riwayat."
              : "Perubahan tanggal periode dapat mengubah status aktif periode."}
          </p>
          <div className="space-y-1">
            <label className="text-sm font-semibold" htmlFor={`${formId}-name`}>
              Nama periode
            </label>
            <input
              {...fieldProps("name")}
              defaultValue={period?.name ?? ""}
              placeholder="Contoh: Kepengurusan 2026–2028"
              maxLength={120}
              required
            />
            {fieldError("name")}
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1">
              <label
                className="text-sm font-semibold"
                htmlFor={`${formId}-startDate`}
              >
                Tanggal mulai
              </label>
              <input
                {...fieldProps("startDate")}
                type="date"
                defaultValue={period?.startDate ?? ""}
                required
              />
              {fieldError("startDate")}
            </div>
            <div className="space-y-1">
              <label
                className="text-sm font-semibold"
                htmlFor={`${formId}-endDate`}
              >
                Tanggal selesai
              </label>
              <input
                {...fieldProps("endDate")}
                type="date"
                defaultValue={period?.endDate ?? ""}
                required
              />
              {fieldError("endDate")}
            </div>
          </div>
          {error ? (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          ) : null}
          <div className={footerClass}>
            <Button variant="secondary" onClick={close}>
              Batal
            </Button>
            <Button type="submit">
              {pending
                ? "Menyimpan…"
                : mode === "add-period"
                  ? "Simpan Periode"
                  : "Simpan Perubahan"}
            </Button>
          </div>
        </fieldset>
      </form>
    ) : null;

  const positionFormView =
    positionModes &&
    (mode === "add-position" ? period != null : position != null) ? (
      <form key={mode} onSubmit={submitPositionForm} aria-busy={pending}>
        <fieldset disabled={pending} className="space-y-4">
          <p className="rounded-md bg-neutral-50 px-3 py-2 text-sm text-neutral-700">
            {mode === "add-position"
              ? `Jabatan baru disimpan pada periode ${period?.name ?? ""}.`
              : "Ubah nama, atasan, layer, atau pemegang jabatan pada periode ini."}
          </p>
          <div className="space-y-1">
            <label className="text-sm font-semibold" htmlFor={`${formId}-name`}>
              Nama jabatan
            </label>
            <input
              {...fieldProps("name")}
              defaultValue={position?.name ?? ""}
              placeholder="Contoh: Ketua"
              maxLength={120}
              required
            />
            {fieldError("name")}
          </div>
          <div className="space-y-1">
            <label
              className="text-sm font-semibold"
              htmlFor={`${formId}-parentId`}
            >
              Atasan
            </label>
            <select
              {...fieldProps("parentId")}
              value={parentValue}
              onChange={(event) => setParentValue(event.target.value)}
              disabled={manualLayer === 1}
              className={`${fieldClass} disabled:bg-neutral-100 disabled:text-neutral-500`}
            >
              {manualLayer === null ? (
                <option value="">Tidak ada atasan (pimpinan tertinggi)</option>
              ) : null}
              {manualLayer === 1 ? (
                <option value="">Tanpa atasan (Layer 1)</option>
              ) : null}
              {manualLayer !== null &&
              manualLayer > 1 &&
              parentCandidates.length === 0 ? (
                <option value="">Belum ada atasan di layer lebih rendah</option>
              ) : null}
              {parentCandidates.map(({ position: candidate, depth }) => (
                <option key={candidate.id} value={candidate.id}>
                  {`${"— ".repeat(depth)}${candidate.name} (Layer ${getEffectiveLayer(effectiveLayers, candidate.id)})`}
                </option>
              ))}
            </select>
            {fieldError("parentId")}
            <p className="text-xs text-neutral-600">{parentHelpText}</p>
          </div>
          <div className="space-y-1">
            <label
              className="text-sm font-semibold"
              htmlFor={`${formId}-layer`}
            >
              Layer
            </label>
            <select
              {...fieldProps("layer")}
              value={layerValue}
              onChange={(event) => handleLayerChange(event.target.value)}
            >
              <option value="auto">Otomatis dari atasan</option>
              {Array.from({ length: maxLayerOption }, (_, index) => index + 1).map(
                (layer) => (
                  <option key={layer} value={String(layer)}>
                    Layer {layer}
                    {layer === 1 ? " (Pimpinan Tertinggi)" : ""}
                  </option>
                ),
              )}
            </select>
            {fieldError("layer")}
            <p
              aria-live="polite"
              className="rounded-md bg-brand-50 px-3 py-2 text-xs font-medium text-brand-800"
            >
              {layerPreviewText()}
            </p>
            {mode === "edit-position" && position ? (
              <p className="text-xs text-neutral-600">
                Saat ini: Layer{" "}
                {getEffectiveLayer(effectiveLayers, position.id)} (
                {position.layer === null ? "Otomatis" : "Manual"}).
              </p>
            ) : null}
            <p className="text-xs text-neutral-600">
              Pilih Otomatis agar layer mengikuti atasan, atau pilih layer
              manual untuk menentukan posisi di bagan.
            </p>
          </div>
          <div className="space-y-1">
            <label
              className="text-sm font-semibold"
              htmlFor={`${formId}-residentId`}
            >
              Pemegang jabatan
            </label>
            <select
              {...fieldProps("residentId")}
              defaultValue={position?.residentId ?? ""}
            >
              {residentOptions()}
            </select>
            {fieldError("residentId")}
            <p className="text-xs text-neutral-600">
              Hanya warga aktif kelompok ini yang dapat dipilih sebagai
              pemegang baru.
            </p>
          </div>
          {error ? (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          ) : null}
          <div className={footerClass}>
            <Button variant="secondary" onClick={close}>
              Batal
            </Button>
            <Button type="submit">
              {pending
                ? "Menyimpan…"
                : mode === "add-position"
                  ? "Simpan Jabatan"
                  : "Simpan Perubahan"}
            </Button>
          </div>
        </fieldset>
      </form>
    ) : null;

  return (
    <Modal
      open={open}
      onClose={close}
      title={titles[mode]}
      description={
        groupName ? `Kelompok ${groupName}` : "Struktur pengurus kelompok"
      }
    >
      {periodForm}
      {positionFormView}

      {showAssign && position ? (
        <form key="assign" onSubmit={submitAssignHolder} aria-busy={pending}>
          <fieldset disabled={pending} className="space-y-4">
            <p className="text-sm leading-6 text-neutral-700 wrap-anywhere">
              Pilih pemegang untuk jabatan{" "}
              <strong>{position.name}</strong>. Saat ini:{" "}
              <strong>{holderText(position)}</strong>.
            </p>
            <div className="space-y-1">
              <label
                className="text-sm font-semibold"
                htmlFor={`${formId}-residentId`}
              >
                Pemegang jabatan
              </label>
              <select
                {...fieldProps("residentId")}
                defaultValue={position.residentId ?? ""}
              >
                {residentOptions()}
              </select>
              {fieldError("residentId")}
              <p className="text-xs text-neutral-600">
                Pilih “Belum ditentukan” untuk mengosongkan pemegang.
              </p>
            </div>
            {error ? (
              <p role="alert" className="text-sm text-danger">
                {error}
              </p>
            ) : null}
            <div className={footerClass}>
              <Button variant="secondary" onClick={close}>
                Batal
              </Button>
              <Button type="submit">
                {pending ? "Menyimpan…" : "Simpan Pemegang"}
              </Button>
            </div>
          </fieldset>
        </form>
      ) : null}

      {showArchive && position ? (
        <form key="archive" onSubmit={submitArchive} aria-busy={pending}>
          <fieldset disabled={pending} className="space-y-4">
            <p className="text-sm leading-6 text-neutral-700 wrap-anywhere">
              Arsipkan jabatan <strong>{position.name}</strong> ({holderText(position)}
              )? Jabatan yang diarsipkan tidak tampil di bagan, tetapi datanya
              tetap disimpan sebagai riwayat periode.
            </p>
            {directSubordinateCount > 0 ? (
              <p className="rounded-md border border-warning/30 bg-warning-bg p-3 text-sm text-warning">
                Jabatan ini masih memiliki {directSubordinateCount} bawahan
                aktif. Pindahkan bawahan ke atasan lain terlebih dahulu sebelum
                mengarsipkan.
              </p>
            ) : null}
            <div className="space-y-1">
              <label
                className="text-sm font-semibold"
                htmlFor={`${formId}-reason`}
              >
                Alasan arsip
              </label>
              <textarea
                {...fieldProps("reason")}
                rows={2}
                maxLength={500}
                required
              />
              {fieldError("reason")}
            </div>
            {error ? (
              <p role="alert" className="text-sm text-danger">
                {error}
              </p>
            ) : null}
            <div className={footerClass}>
              <Button variant="secondary" onClick={close}>
                Batal
              </Button>
              <Button
                type="submit"
                variant="danger"
                disabled={pending || directSubordinateCount > 0}
              >
                {pending ? "Mengarsipkan…" : "Arsipkan Jabatan"}
              </Button>
            </div>
          </fieldset>
        </form>
      ) : null}

      {!periodForm && !positionFormView && !showAssign && !showArchive ? (
        <p role="status" className="text-sm text-neutral-700">
          Data jabatan atau periode tidak tersedia.
        </p>
      ) : null}
    </Modal>
  );
}
