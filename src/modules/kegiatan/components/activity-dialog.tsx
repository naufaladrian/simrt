"use client";

import { useRouter } from "next/navigation";
import {
  useId,
  useState,
  useTransition,
  type FormEvent,
} from "react";

import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { useToast } from "@/components/ui/toast";
import type { ActionFieldErrors } from "@/lib/errors";
import {
  activityStatusLabels,
  getActivityStatus,
} from "../labels";
import type { Activity } from "../queries";
import {
  formatActivityDateTime,
  formatActivitySchedule,
  fromJakartaDateTimeInput,
  toJakartaDateTimeInput,
} from "../time";
import { downloadAnnouncementPng } from "../announcement-image";
import {
  archiveActivity,
  createActivity,
  publishActivity,
  unpublishActivity,
  updateActivity,
} from "../actions";
import {
  AnnouncementPoster,
  type AnnouncementOrganization,
} from "./announcement-poster";

type Mode = "detail" | "add" | "edit" | "unpublish" | "archive" | "preview";

const titles: Record<Mode, string> = {
  detail: "Detail Kegiatan",
  add: "Buat Kegiatan",
  edit: "Ubah Kegiatan",
  unpublish: "Batalkan Publikasi",
  archive: "Arsipkan Kegiatan",
  preview: "Pratinjau Pengumuman",
};

const fieldClass =
  "min-h-11 w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm";
const footerClass = "mt-5 flex flex-wrap justify-end gap-2";

export function ActivityDialog({
  initialMode,
  activity,
  groupName,
  groupLabel,
  organization,
  closeHref,
  canEdit,
  canArchive,
  canPublish,
}: {
  initialMode: Mode;
  activity: Activity | null;
  groupName: string;
  groupLabel: string;
  organization: AnnouncementOrganization | null;
  closeHref: string;
  canEdit: boolean;
  canArchive: boolean;
  canPublish: boolean;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const formId = useId();
  const [mode, setMode] = useState<Mode>(initialMode);
  const [open, setOpen] = useState(true);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<ActionFieldErrors>({});
  const [exporting, setExporting] = useState(false);
  const [pending, startTransition] = useTransition();

  function close() {
    setOpen(false);
    router.replace(closeHref, { scroll: false });
  }

  function changeMode(nextMode: Mode) {
    setError("");
    setFieldErrors({});
    setMode(nextMode);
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

  function submitFields(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;

    const form = new FormData(event.currentTarget);
    const fields = {
      title: form.get("title"),
      description: form.get("description"),
      location: form.get("location"),
      startsAt: fromJakartaDateTimeInput(String(form.get("startsAt") ?? "")),
      endsAt: fromJakartaDateTimeInput(String(form.get("endsAt") ?? "")),
    };
    setError("");
    setFieldErrors({});

    startTransition(async () => {
      try {
        const result =
          mode === "add"
            ? await createActivity(fields)
            : await updateActivity({ id: activity?.id, ...fields });
        if (!result.ok) {
          setError(result.error);
          setFieldErrors(result.fieldErrors ?? {});
          return;
        }
        toast({
          title:
            mode === "add"
              ? "Draf kegiatan berhasil dibuat."
              : "Kegiatan berhasil disimpan.",
          tone: "success",
        });
        close();
      } catch {
        setError("Perubahan gagal disimpan. Silakan coba lagi.");
      }
    });
  }

  function submitPublish() {
    if (pending || !activity) return;
    const id = activity.id;
    setError("");

    startTransition(async () => {
      try {
        const result = await publishActivity({ id });
        if (!result.ok) {
          setError(result.error);
          return;
        }
        toast({
          title: "Kegiatan berhasil dipublikasikan.",
          tone: "success",
        });
        close();
      } catch {
        setError("Perubahan gagal disimpan. Silakan coba lagi.");
      }
    });
  }

  function submitUnpublish() {
    if (pending || !activity) return;
    const id = activity.id;
    setError("");

    startTransition(async () => {
      try {
        const result = await unpublishActivity({ id });
        if (!result.ok) {
          setError(result.error);
          return;
        }
        toast({
          title: "Publikasi kegiatan dibatalkan.",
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
    if (pending || !activity) return;

    const form = new FormData(event.currentTarget);
    const id = activity.id;
    const reason = form.get("reason");
    setError("");
    setFieldErrors({});

    startTransition(async () => {
      try {
        const result = await archiveActivity({ id, reason });
        if (!result.ok) {
          setError(result.error);
          setFieldErrors(result.fieldErrors ?? {});
          return;
        }
        toast({ title: "Kegiatan berhasil diarsipkan.", tone: "success" });
        close();
      } catch {
        setError("Perubahan gagal disimpan. Silakan coba lagi.");
      }
    });
  }

  async function handleDownloadPng() {
    if (!activity || !organization || exporting) return;
    setError("");
    setExporting(true);

    try {
      await downloadAnnouncementPng({
        organization,
        groupLabel,
        title: activity.title,
        description: activity.description,
        location: activity.location,
        startsAt: activity.startsAt,
        endsAt: activity.endsAt,
      });
      toast({
        title: "Pengumuman berhasil dicetak sebagai PNG.",
        tone: "success",
      });
    } catch {
      setError("Pengumuman gagal dicetak. Silakan coba lagi.");
    } finally {
      setExporting(false);
    }
  }

  const activityStatus = activity ? getActivityStatus(activity) : null;
  const archived = activityStatus === "archived";
  const published = activityStatus === "published";
  const showDetail = mode === "detail" && activity != null;
  const showFields =
    mode === "add" ||
    (mode === "edit" &&
      activity != null &&
      !archived &&
      (!published || canPublish));
  const showUnpublish =
    mode === "unpublish" && activity != null && published && !archived && canPublish;
  const showArchive =
    mode === "archive" && activity != null && !archived && canArchive;
  const showPreview =
    mode === "preview" && activity != null && organization != null;

  return (
    <Modal
      open={open}
      onClose={close}
      title={titles[mode]}
      description={
        showFields
          ? `Kelompok ${groupName}`
          : mode === "preview"
            ? "Tampilan pengumuman di halaman publik."
            : undefined
      }
    >
      {showDetail && (
        <>
          <dl className="grid grid-cols-2 gap-3 rounded-md border border-neutral-200 bg-neutral-50 p-4 text-sm">
            <div className="col-span-2">
              <dt className="text-neutral-600">Judul kegiatan</dt>
              <dd className="font-semibold wrap-anywhere">{activity.title}</dd>
            </div>
            <div>
              <dt className="text-neutral-600">Status</dt>
              <dd className="font-semibold">
                {activityStatusLabels[getActivityStatus(activity)]}
              </dd>
            </div>
            <div>
              <dt className="text-neutral-600">Kelompok</dt>
              <dd className="font-semibold wrap-anywhere">{groupName}</dd>
            </div>
            <div className="col-span-2">
              <dt className="text-neutral-600">Waktu</dt>
              <dd className="font-semibold">
                {formatActivitySchedule(activity.startsAt, activity.endsAt)}
              </dd>
            </div>
            <div className="col-span-2">
              <dt className="text-neutral-600">Lokasi</dt>
              <dd className="font-semibold wrap-anywhere">
                {activity.location}
              </dd>
            </div>
            <div className="col-span-2">
              <dt className="text-neutral-600">Deskripsi</dt>
              <dd className="whitespace-pre-line font-semibold wrap-anywhere">
                {activity.description}
              </dd>
            </div>
            {activity.publishedAt && (
              <div className="col-span-2">
                <dt className="text-neutral-600">Dipublikasikan pada</dt>
                <dd className="font-semibold">
                  {formatActivityDateTime(activity.publishedAt)}
                </dd>
              </div>
            )}
            {activity.archivedAt && (
              <>
                <div className="col-span-2">
                  <dt className="text-neutral-600">Alasan arsip</dt>
                  <dd className="font-semibold wrap-anywhere">
                    {activity.archiveReason ?? "—"}
                  </dd>
                </div>
                <div className="col-span-2">
                  <dt className="text-neutral-600">Diarsipkan pada</dt>
                  <dd className="font-semibold">
                    {formatActivityDateTime(activity.archivedAt)}
                  </dd>
                </div>
              </>
            )}
            <div>
              <dt className="text-neutral-600">Dicatat pada</dt>
              <dd className="font-semibold">
                {formatActivityDateTime(activity.createdAt)}
              </dd>
            </div>
            <div>
              <dt className="text-neutral-600">Diperbarui pada</dt>
              <dd className="font-semibold">
                {formatActivityDateTime(activity.updatedAt)}
              </dd>
            </div>
          </dl>

          {published && canEdit && !canPublish && (
            <p className="mt-4 rounded-md border border-warning/30 bg-warning-bg p-3 text-sm text-warning">
              Kegiatan ini sudah dipublikasikan. Batalkan publikasi terlebih
              dahulu sebelum mengubah isi kegiatan.
            </p>
          )}

          {error && (
            <p role="alert" className="mt-4 text-sm text-danger">
              {error}
            </p>
          )}

          <div className={footerClass}>
            {canEdit && !archived && (!published || canPublish) && (
              <Button
                variant="secondary"
                onClick={() => changeMode("edit")}
              >
                Ubah
              </Button>
            )}
            {canPublish && !archived && !published && (
              <Button onClick={submitPublish} disabled={pending}>
                {pending ? "Mempublikasikan…" : "Publikasikan"}
              </Button>
            )}
            {canPublish && !archived && published && (
              <Button
                variant="secondary"
                onClick={() => changeMode("unpublish")}
              >
                Batalkan Publikasi
              </Button>
            )}
            {canArchive && !archived && (
              <Button
                variant="danger"
                onClick={() => changeMode("archive")}
              >
                Arsipkan
              </Button>
            )}
          </div>
        </>
      )}

      {showFields && (
        <form key={mode} onSubmit={submitFields} aria-busy={pending}>
          <fieldset disabled={pending} className="space-y-4">
            <p className="rounded-md bg-neutral-50 px-3 py-2 text-sm text-neutral-700">
              {mode === "add"
                ? "Kegiatan baru disimpan sebagai draf. Publikasikan setelah siap agar tampil di halaman publik."
                : published
                  ? "Kegiatan ini sudah dipublikasikan. Perubahan akan langsung tampil di halaman publik."
                  : "Perubahan hanya tersimpan di kelompok ini sampai dipublikasikan."}
            </p>

            <div className="space-y-1">
              <label
                className="text-sm font-semibold"
                htmlFor={`${formId}-title`}
              >
                Judul kegiatan
              </label>
              <input
                {...fieldProps("title")}
                defaultValue={activity?.title ?? ""}
                maxLength={160}
                required
              />
              {fieldError("title")}
            </div>

            <div className="space-y-1">
              <label
                className="text-sm font-semibold"
                htmlFor={`${formId}-description`}
              >
                Deskripsi
              </label>
              <textarea
                {...fieldProps("description")}
                defaultValue={activity?.description ?? ""}
                rows={4}
                maxLength={2000}
                required
              />
              {fieldError("description")}
            </div>

            <div className="space-y-1">
              <label
                className="text-sm font-semibold"
                htmlFor={`${formId}-location`}
              >
                Lokasi
              </label>
              <input
                {...fieldProps("location")}
                defaultValue={activity?.location ?? ""}
                maxLength={300}
                required
              />
              {fieldError("location")}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1">
                <label
                  className="text-sm font-semibold"
                  htmlFor={`${formId}-startsAt`}
                >
                  Waktu mulai (WIB)
                </label>
                <input
                  {...fieldProps("startsAt")}
                  type="datetime-local"
                  defaultValue={
                    activity ? toJakartaDateTimeInput(activity.startsAt) : ""
                  }
                  required
                />
                {fieldError("startsAt")}
              </div>
              <div className="space-y-1">
                <label
                  className="text-sm font-semibold"
                  htmlFor={`${formId}-endsAt`}
                >
                  Waktu selesai (WIB)
                </label>
                <input
                  {...fieldProps("endsAt")}
                  type="datetime-local"
                  defaultValue={
                    activity ? toJakartaDateTimeInput(activity.endsAt) : ""
                  }
                  required
                />
                {fieldError("endsAt")}
              </div>
            </div>

            {error && (
              <p role="alert" className="text-sm text-danger">
                {error}
              </p>
            )}

            <div className={footerClass}>
              <Button
                variant="secondary"
                onClick={
                  mode === "edit" && activity
                    ? () => changeMode("detail")
                    : close
                }
              >
                Batal
              </Button>
              <Button type="submit">
                {pending
                  ? "Menyimpan…"
                  : mode === "add"
                    ? "Simpan Draf"
                    : "Simpan Perubahan"}
              </Button>
            </div>
          </fieldset>
        </form>
      )}

      {showUnpublish && (
        <div>
          <p className="text-sm leading-6 text-neutral-700 wrap-anywhere">
            Batalkan publikasi <strong>{activity.title}</strong>? Kegiatan akan
            hilang dari halaman publik dan kembali menjadi draf.
          </p>
          {error && (
            <p role="alert" className="mt-4 text-sm text-danger">
              {error}
            </p>
          )}
          <div className={footerClass}>
            <Button
              variant="secondary"
              onClick={() => changeMode("detail")}
              disabled={pending}
            >
              Kembali
            </Button>
            <Button
              variant="danger"
              onClick={submitUnpublish}
              disabled={pending}
            >
                {pending ? "Membatalkan publikasi…" : "Batalkan Publikasi"}
            </Button>
          </div>
        </div>
      )}

      {showArchive && (
        <form key="archive" onSubmit={submitArchive} aria-busy={pending}>
          <fieldset disabled={pending} className="space-y-4">
            <p className="text-sm leading-6 text-neutral-700 wrap-anywhere">
              Arsipkan <strong>{activity.title}</strong>? Kegiatan yang
              diarsipkan tidak tampil di halaman publik dan tidak dapat diubah.
            </p>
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
            {error && (
              <p role="alert" className="text-sm text-danger">
                {error}
              </p>
            )}
            <div className={footerClass}>
              <Button
                variant="secondary"
                onClick={() => changeMode("detail")}
              >
                Batal
              </Button>
              <Button type="submit" variant="danger">
                {pending ? "Mengarsipkan…" : "Arsipkan"}
              </Button>
            </div>
          </fieldset>
        </form>
      )}

      {showPreview && activity && organization && (
        <div>
          <div className="rounded-md bg-neutral-100 p-3 sm:p-4">
            <AnnouncementPoster
              organization={organization}
              groupLabel={groupLabel}
              title={activity.title}
              description={activity.description}
              location={activity.location}
              startsAt={activity.startsAt}
              endsAt={activity.endsAt}
            />
          </div>
          {error && (
            <p role="alert" className="mt-4 text-sm text-danger">
              {error}
            </p>
          )}
          <div className={footerClass}>
            <Button
              variant="secondary"
              onClick={close}
              disabled={exporting}
            >
              Kembali
            </Button>
            <Button onClick={handleDownloadPng} disabled={exporting}>
              {exporting ? "Mencetak…" : "Cetak sebagai PNG"}
            </Button>
          </div>
        </div>
      )}

      {!showDetail &&
        !showFields &&
        !showUnpublish &&
        !showArchive &&
        !showPreview && (
        <p role="status" className="text-sm text-neutral-700">
          Data kegiatan tidak tersedia.
        </p>
      )}
    </Modal>
  );
}
