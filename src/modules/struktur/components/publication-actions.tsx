"use client";

import { useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { publishStructure, unpublishStructure } from "../actions";

type PublicationActionsProps = {
  selectedPeriod: {
    id: string;
    name: string;
  };
  publication: {
    periodId: string;
    periodName: string;
  } | null;
  canPublish: boolean;
  preview: ReactNode;
};

type ConfirmAction = "preview" | "unpublish" | null;

export function PublicationActions({
  selectedPeriod,
  publication,
  canPublish,
  preview,
}: PublicationActionsProps) {
  const router = useRouter();
  const [confirm, setConfirm] = useState<ConfirmAction>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();

  if (!canPublish) return null;

  const hasPublication = publication !== null;
  function resetMessages() {
    setNotice(null);
    setError("");
  }

  function runPublish() {
    if (pending || !canPublish) return;
    resetMessages();

    startTransition(async () => {
      try {
        const result = await publishStructure({ periodId: selectedPeriod.id });

        if (!result.ok) {
          setError(result.error);
          setConfirm(null);
          return;
        }

        setConfirm(null);
        setNotice(
          hasPublication
            ? `Struktur ${selectedPeriod.name} berhasil dipublikasikan ulang ke halaman publik.`
            : `Struktur ${selectedPeriod.name} berhasil dipublikasikan ke halaman publik.`,
        );
        router.refresh();
      } catch {
        setError("Publikasi struktur gagal diproses. Silakan coba lagi.");
        setConfirm(null);
      }
    });
  }

  function handleUnpublish() {
    if (pending || !canPublish) return;
    resetMessages();

    startTransition(async () => {
      try {
        const result = await unpublishStructure({});

        if (!result.ok) {
          setError(result.error);
          setConfirm(null);
          return;
        }

        setConfirm(null);
        setNotice(
          "Publikasi struktur ditarik dari halaman publik. Periode dan jabatan internal tetap tersimpan.",
        );
        router.refresh();
      } catch {
        setError("Publikasi struktur gagal ditarik. Silakan coba lagi.");
        setConfirm(null);
      }
    });
  }

  return (
    <div className="space-y-3">
      {notice ? (
        <p
          role="status"
          className="rounded-md border border-success/30 bg-success-bg p-3 text-sm text-success"
        >
          {notice}
        </p>
      ) : null}

      {error ? (
        <p
          role="alert"
          className="rounded-md border border-danger/30 bg-danger-bg p-3 text-sm text-danger"
        >
          {error}
        </p>
      ) : null}

      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          onClick={() => {
            resetMessages();
            setConfirm("preview");
          }}
          disabled={pending}
        >
          {pending
            ? "Mempublikasikan…"
            : hasPublication
              ? "Publikasikan ulang"
              : "Publikasikan"}
        </Button>

        {hasPublication ? (
          <Button
            type="button"
            variant="danger"
            onClick={() => {
              resetMessages();
              setConfirm("unpublish");
            }}
            disabled={pending}
          >
            Tarik publikasi
          </Button>
        ) : null}
      </div>

      <Modal
        open={confirm === "preview"}
        onClose={() => {
          if (!pending) setConfirm(null);
        }}
        title="Pratinjau tampilan publik"
        className="sm:max-w-4xl"
        description={
          hasPublication
            ? publication?.periodId === selectedPeriod.id
              ? `Bagan periode ${selectedPeriod.name} akan menggantikan versi publik saat ini.`
              : `Bagan periode ${selectedPeriod.name} akan menggantikan periode ${publication?.periodName}.`
            : `Bagan periode ${selectedPeriod.name} akan tampil di halaman publik.`
        }
        footer={
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setConfirm(null)}
              disabled={pending}
            >
              Batal
            </Button>
            <Button type="button" onClick={runPublish} disabled={pending}>
              {pending ? "Mempublikasikan…" : "Publikasikan"}
            </Button>
          </div>
        }
      >
        <div className="max-h-[60dvh] overflow-y-auto rounded-md border border-neutral-200 bg-neutral-100/70 p-3 sm:p-4">
          {preview}
        </div>
      </Modal>

      <Modal
        open={confirm === "unpublish"}
        onClose={() => {
          if (!pending) setConfirm(null);
        }}
        title="Tarik publikasi struktur?"
        description="Bagan kelompok ini akan dihapus dari halaman publik."
        footer={
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setConfirm(null)}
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
          Periode, jabatan, dan pemegang jabatan internal tetap tersimpan.
          Anda dapat mempublikasikan kembali kapan saja.
        </p>
      </Modal>
    </div>
  );
}
