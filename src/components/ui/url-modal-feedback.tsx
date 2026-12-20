"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useState,
  type ComponentProps,
  type ReactNode,
} from "react";

import { Modal } from "./modal";

type PendingModal = { title: string; closeHref: string } | null;

const ModalFeedbackContext = createContext<{
  show: (modal: NonNullable<PendingModal>) => void;
  clear: () => void;
} | null>(null);

export function UrlModalFeedbackProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [pendingModal, setPendingModal] = useState<PendingModal>(null);

  const clear = useCallback(() => {
    setPendingModal(null);
  }, []);
  const value = useMemo(() => ({ show: setPendingModal, clear }), [clear]);

  return (
    <ModalFeedbackContext.Provider value={value}>
      {children}
      {pendingModal ? (
        <Modal
          open
          title={pendingModal.title}
          description="Memuat data…"
          onClose={() => {
            clear();
            router.replace(pendingModal.closeHref, { scroll: false });
          }}
        >
          <div aria-busy="true" aria-live="polite" className="space-y-3">
            <p className="text-sm text-neutral-600">Memuat data…</p>
            <div aria-hidden="true" className="h-16 rounded-md bg-neutral-100 motion-safe:animate-pulse" />
            <div aria-hidden="true" className="h-11 rounded-md bg-neutral-100 motion-safe:animate-pulse" />
            <div aria-hidden="true" className="h-11 rounded-md bg-neutral-100 motion-safe:animate-pulse" />
          </div>
        </Modal>
      ) : null}
    </ModalFeedbackContext.Provider>
  );
}

type PendingModalLinkProps = Omit<ComponentProps<typeof Link>, "onNavigate"> & {
  loadingTitle: string;
  closeHref: string;
  onNavigate?: ComponentProps<typeof Link>["onNavigate"];
};

export function PendingModalLink({
  loadingTitle,
  closeHref,
  onNavigate,
  ...props
}: PendingModalLinkProps) {
  const feedback = useContext(ModalFeedbackContext);

  return (
    <Link
      {...props}
      onNavigate={(event) => {
        feedback?.show({ title: loadingTitle, closeHref });
        onNavigate?.(event);
      }}
    />
  );
}

export function UrlModalReady() {
  const feedback = useContext(ModalFeedbackContext);

  useLayoutEffect(() => {
    feedback?.clear();
  }, [feedback]);

  return null;
}
