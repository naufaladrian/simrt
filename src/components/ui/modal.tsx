"use client";

import {
  useEffect,
  useId,
  useRef,
  type MouseEvent,
  type ReactNode,
} from "react";

import { cn } from "./cn";
import { XIcon } from "@/components/layout/icons";

export type ModalProps = {
  open: boolean;
  dismissible?: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
  className?: string;
};

let openModalCount = 0;
let originalBodyOverflow: string | null = null;

function lockBodyScroll() {
  if (openModalCount === 0) {
    originalBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
  }
  openModalCount += 1;
}

function unlockBodyScroll() {
  openModalCount = Math.max(0, openModalCount - 1);
  if (openModalCount === 0 && originalBodyOverflow !== null) {
    document.body.style.overflow = originalBodyOverflow;
    originalBodyOverflow = null;
  }
}

export function Modal({
  open,
  dismissible = true,
  onClose,
  title,
  description,
  children,
  footer,
  className,
}: ModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;

    lockBodyScroll();

    return unlockBodyScroll;
  }, [open]);

  function handleClose() {
    // Abaikan event close yang dipicu oleh perubahan props `open`.
    if (open) onClose();
  }

  function handleBackdropClick(event: MouseEvent<HTMLDialogElement>) {
    if (dismissible && event.target === event.currentTarget) onClose();
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      onCancel={(event) => { if (!dismissible) event.preventDefault(); }}
      onClose={handleClose}
      onClick={handleBackdropClick}
      className={cn(
        "mx-auto mt-auto mb-0 max-h-[92dvh] w-full max-w-lg overflow-hidden rounded-t-lg border border-neutral-200 bg-white p-0 text-neutral-900 shadow-xl backdrop:bg-neutral-900/40 sm:m-auto sm:rounded-lg print:hidden",
        className,
      )}
    >
      <div className="flex max-h-[calc(92dvh-2px)] flex-col pb-[env(safe-area-inset-bottom)] sm:pb-0">
        <div className="flex justify-center pt-2 pb-1 sm:hidden" aria-hidden="true">
          <span className="h-1.5 w-10 rounded-full bg-neutral-300" />
        </div>
        <div className="flex items-start justify-between gap-4 px-5 pt-2 pb-3 sm:pt-5">
          <div className="min-w-0">
            <h2 id={titleId} className="text-lg font-bold text-neutral-900">
              {title}
            </h2>
            {description ? (
              <p
                id={descriptionId}
                className="mt-1 text-sm leading-6 text-neutral-600"
              >
                {description}
              </p>
            ) : null}
          </div>
          <button
            type="button"
            disabled={!dismissible}
            onClick={onClose}
            aria-label="Tutup"
            className="-mr-2 -mt-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-neutral-500 transition-colors hover:bg-neutral-100 hover:text-neutral-700"
          >
            <XIcon className="h-5 w-5" />
          </button>
        </div>
        <div className="min-h-0 overscroll-contain overflow-y-auto px-4 pt-1 pb-5 sm:px-5">{children}</div>
        {footer ? (
          <div className="border-t border-neutral-200 bg-neutral-50 px-5 py-3">
            {footer}
          </div>
        ) : null}
      </div>
    </dialog>
  );
}
