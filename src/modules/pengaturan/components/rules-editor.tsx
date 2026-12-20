"use client";

import { useId, useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { formatDateTime } from "@/lib/format";
import type { ActionFieldErrors } from "@/lib/errors";
import { publishRules, saveRulesDraft, unpublishRules } from "../actions";
import { MAX_RULES_LENGTH } from "../validators";
import { splitPlainTextParagraphs } from "../plain-text";

type RulesEditorProps = {
  initialDraft: string;
  initialPublished: string | null;
  initialPublishedAtLabel: string | null;
  canEdit: boolean;
  canPublish: boolean;
};

export function RulesEditor({
  initialDraft,
  initialPublished,
  initialPublishedAtLabel,
  canEdit,
  canPublish,
}: RulesEditorProps) {
  const textareaId = useId();
  const errorId = `${textareaId}-error`;
  const [draft, setDraft] = useState(initialDraft);
  const [savedDraft, setSavedDraft] = useState(initialDraft);
  const [published, setPublished] = useState<string | null>(initialPublished);
  const [publishedAtLabel, setPublishedAtLabel] = useState<string | null>(
    initialPublishedAtLabel,
  );
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<ActionFieldErrors>({});
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmUnpublish, setConfirmUnpublish] = useState(false);
  const [pending, startTransition] = useTransition();

  const isDirty = draft !== savedDraft;
  const previewParagraphs = splitPlainTextParagraphs(draft);
  const hasPublished = published !== null;
  const publishedIsOutdated =
    hasPublished && published !== null && published !== savedDraft;
  const publishDisabledReason = !canPublish
    ? null
    : isDirty
      ? "Simpan draf terlebih dahulu agar perubahan ikut dipublikasikan."
      : savedDraft.trim().length === 0
        ? "Tulis dan simpan draf sebelum mempublikasikan tata tertib."
        : null;

  function resetMessages() {
    setNotice(null);
    setError("");
    setFieldErrors({});
  }

  function handleSaveDraft() {
    if (pending || !canEdit) return;
    resetMessages();

    startTransition(async () => {
      try {
        const result = await saveRulesDraft({ draft });

        if (!result.ok) {
          setError(result.error);
          setFieldErrors(result.fieldErrors ?? {});
          return;
        }

        setDraft(result.data.draft);
        setSavedDraft(result.data.draft);
        setNotice(
          result.data.draft.length === 0
            ? "Draf tata tertib dikosongkan."
            : hasPublished
              ? "Draf tata tertib berhasil disimpan. Versi publik belum berubah sampai dipublikasikan ulang."
              : "Draf tata tertib berhasil disimpan.",
        );
      } catch {
        setError("Draf tata tertib gagal disimpan. Silakan coba lagi.");
      }
    });
  }

  function handlePublish() {
    if (pending || !canPublish || publishDisabledReason) return;
    resetMessages();

    startTransition(async () => {
      try {
        const result = await publishRules({});

        if (!result.ok) {
          setError(result.error);
          return;
        }

        setPublished(result.data.published);
        setPublishedAtLabel(formatDateTime(result.data.publishedAt));
        setNotice("Tata tertib berhasil dipublikasikan ke halaman publik.");
      } catch {
        setError("Tata tertib gagal dipublikasikan. Silakan coba lagi.");
      }
    });
  }

  function handleUnpublish() {
    if (pending || !canPublish) return;
    resetMessages();

    startTransition(async () => {
      try {
        const result = await unpublishRules({});

        if (!result.ok) {
          setError(result.error);
          setConfirmUnpublish(false);
          return;
        }

        setPublished(null);
        setPublishedAtLabel(null);
        setConfirmUnpublish(false);
        setNotice(
          "Publikasi tata tertib ditarik dari halaman publik. Draf tetap tersimpan.",
        );
      } catch {
        setError("Publikasi tata tertib gagal ditarik. Silakan coba lagi.");
      }
    });
  }

  return (
    <div className="space-y-5" aria-busy={pending}>
      <span role="status" aria-live="polite" className="sr-only">
        {pending ? "Menyimpan perubahan tata tertib…" : ""}
      </span>
      {!canEdit && !canPublish ? (
        <p className="rounded-md bg-neutral-100 p-3 text-sm leading-6 text-neutral-600">
          Anda hanya dapat melihat tata tertib. Pengurus dengan izin mengubah
          atau mempublikasikan pengaturan dapat mengelola draf dan publikasi.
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

      <div className="flex flex-wrap items-center gap-2 rounded-md border border-neutral-200 bg-neutral-50 p-3 text-sm">
        {hasPublished ? (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-success-bg px-3 py-1 text-xs font-semibold text-success">
            <span aria-hidden="true">●</span>
            Dipublikasikan
          </span>
        ) : (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-neutral-200 px-3 py-1 text-xs font-semibold text-neutral-700">
            <span aria-hidden="true">○</span>
            Belum dipublikasikan
          </span>
        )}
        {publishedAtLabel ? (
          <span className="text-neutral-600">
            Versi publik diperbarui {publishedAtLabel}
          </span>
        ) : (
          <span className="text-neutral-600">
            Halaman publik hanya menampilkan tata tertib yang dipublikasikan.
          </span>
        )}
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-2">
        <div className="space-y-3">
          <div>
            <label
              htmlFor={textareaId}
              className="block text-sm font-semibold text-neutral-900"
            >
              Draf tata tertib
            </label>
            <p className="mt-1 text-sm leading-6 text-neutral-600">
              Tulis sebagai teks biasa. Setiap baris akan tampil sebagai
              paragraf di halaman publik. HTML tidak diizinkan. Simpan draf
              tidak mengubah versi publik.
            </p>
          </div>

          <textarea
            id={textareaId}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            rows={14}
            disabled={!canEdit || pending}
            aria-invalid={fieldErrors.draft?.length ? true : undefined}
            aria-describedby={
              fieldErrors.draft?.length ? errorId : undefined
            }
            placeholder="Contoh:&#10;1. Setiap warga wajib menjaga kebersihan lingkungan.&#10;2. Iuran kas dibayarkan paling lambat tanggal 10 setiap bulan."
            className="min-h-72 w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-base leading-6 aria-invalid:border-danger disabled:bg-neutral-100 disabled:text-neutral-500"
          />

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-neutral-500">
            <span>Maksimal {MAX_RULES_LENGTH} karakter.</span>
            <span className="tabular-nums">
              {draft.length} / {MAX_RULES_LENGTH}
            </span>
          </div>

          {fieldErrors.draft?.length ? (
            <p id={errorId} className="text-sm text-danger">
              {fieldErrors.draft.join(" ")}
            </p>
          ) : null}

          {publishDisabledReason ? (
            <p className="rounded-md bg-warning-bg p-3 text-sm leading-6 text-warning">
              {publishDisabledReason}
            </p>
          ) : null}

          <div className="flex flex-wrap gap-2">
            {canEdit ? (
              <Button
                type="button"
                variant="secondary"
                onClick={handleSaveDraft}
                disabled={pending}
              >
                {pending ? "Menyimpan draf…" : "Simpan draf"}
              </Button>
            ) : null}

            {canPublish ? (
              <Button
                type="button"
                onClick={handlePublish}
                disabled={pending || publishDisabledReason !== null}
              >
                {pending ? "Mempublikasikan…" : "Publikasikan"}
              </Button>
            ) : null}

            {canPublish && hasPublished ? (
              <Button
                type="button"
                variant="danger"
                onClick={() => {
                  resetMessages();
                  setConfirmUnpublish(true);
                }}
                disabled={pending}
              >
                Tarik publikasi
              </Button>
            ) : null}
          </div>

          {hasPublished && publishedIsOutdated ? (
            <p className="text-sm leading-6 text-neutral-600">
              Draf yang tersimpan berbeda dari versi publik. Publikasikan ulang
              untuk memperbarui halaman publik.
            </p>
          ) : null}
        </div>

        <section
          aria-labelledby={`${textareaId}-preview-heading`}
          className="rounded-lg border border-neutral-200 bg-neutral-50 p-4 sm:p-5"
        >
          <div className="mb-3 flex items-center justify-between gap-2">
            <h3
              id={`${textareaId}-preview-heading`}
              className="text-sm font-semibold text-neutral-900"
            >
              Pratinjau draf
            </h3>
            <span className="rounded-full bg-info-bg px-2.5 py-0.5 text-xs font-semibold text-info">
              Teks biasa
            </span>
          </div>

          {previewParagraphs.length === 0 ? (
            <p className="text-sm text-neutral-500">
              Pratinjau akan tampil di sini setelah Anda menulis draf tata
              tertib.
            </p>
          ) : (
            <div className="space-y-2.5 text-sm leading-6 text-neutral-700">
              {previewParagraphs.map((paragraph, index) => (
                <p key={`${index}-${paragraph.slice(0, 24)}`}>{paragraph}</p>
              ))}
            </div>
          )}
        </section>
      </div>

      <Modal
        open={confirmUnpublish}
        onClose={() => {
          if (!pending) setConfirmUnpublish(false);
        }}
        title="Tarik publikasi tata tertib?"
        description="Tata tertib akan dihapus dari halaman publik. Draf tetap tersimpan dan dapat dipublikasikan kembali kapan saja."
        footer={
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setConfirmUnpublish(false)}
              disabled={pending}
            >
              Batal
            </Button>
            <Button
              type="button"
              variant="danger"
              onClick={handleUnpublish}
              disabled={pending}
            >
                {pending ? "Menarik publikasi…" : "Tarik publikasi"}
            </Button>
          </div>
        }
      >
        <p className="text-sm leading-6 text-neutral-700">
          Versi publik saat ini akan dihapus. Anda dapat mempublikasikan ulang
          draf kapan saja tanpa kehilangan isi tata tertib.
        </p>
      </Modal>
    </div>
  );
}
