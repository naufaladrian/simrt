"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";

import { cn } from "./cn";
import {
  AlertTriangleIcon,
  CheckCircleIcon,
  InfoIcon,
  XIcon,
} from "@/components/layout/icons";

export type ToastTone = "success" | "danger" | "info";

export type ToastInput = {
  title: string;
  description?: string;
  tone?: ToastTone;
};

type ToastItem = ToastInput & {
  id: number;
  tone: ToastTone;
};

type ToastContextValue = {
  toast: (input: ToastInput) => void;
  dismiss: (id: number) => void;
};

const ToastContext = createContext<ToastContextValue | null>(null);

const toneClasses: Record<ToastTone, string> = {
  success: "border-success/30 bg-success-bg text-success",
  danger: "border-danger/30 bg-danger-bg text-danger",
  info: "border-info/30 bg-info-bg text-info",
};

const toneIcons: Record<ToastTone, typeof CheckCircleIcon> = {
  success: CheckCircleIcon,
  danger: AlertTriangleIcon,
  info: InfoIcon,
};

const AUTO_DISMISS_MS = 5000;

export function Toast({
  title,
  description,
  tone = "info",
  onDismiss,
}: ToastInput & { onDismiss: () => void }) {
  const Icon = toneIcons[tone];

  return (
    <div
      className={cn(
        "toast-enter pointer-events-auto flex items-start gap-3 rounded-md border p-3 shadow-lg",
        toneClasses[tone],
      )}
    >
      <Icon className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold">{title}</p>
        {description ? (
          <p className="mt-0.5 text-sm leading-5 text-neutral-700">
            {description}
          </p>
        ) : null}
      </div>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Tutup notifikasi"
        className="-m-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-md opacity-70 transition-opacity hover:bg-white/60 hover:opacity-100"
      >
        <XIcon className="h-4 w-4" />
      </button>
    </div>
  );
}

function ToastEntry({
  item,
  dismiss,
}: {
  item: ToastItem;
  dismiss: (id: number) => void;
}) {
  const onDismiss = useCallback(() => dismiss(item.id), [dismiss, item.id]);

  useEffect(() => {
    const timer = window.setTimeout(onDismiss, AUTO_DISMISS_MS);
    return () => window.clearTimeout(timer);
  }, [onDismiss]);

  return (
    <Toast
      title={item.title}
      description={item.description}
      tone={item.tone}
      onDismiss={onDismiss}
    />
  );
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const nextId = useRef(0);

  const dismiss = useCallback((id: number) => {
    setItems((current) => current.filter((item) => item.id !== id));
  }, []);

  const toast = useCallback((input: ToastInput) => {
    const id = nextId.current++;
    setItems((current) => [
      ...current,
      { ...input, id, tone: input.tone ?? "info" },
    ]);
  }, []);

  return (
    <ToastContext.Provider value={{ toast, dismiss }}>
      {children}
      <div
        aria-live="polite"
        aria-atomic="false"
        className="pointer-events-none fixed inset-x-4 bottom-24 z-50 flex flex-col gap-2 sm:inset-x-auto sm:right-6 sm:bottom-6 sm:w-96 print:hidden"
      >
        {items.map((item) => (
          <ToastEntry key={item.id} item={item} dismiss={dismiss} />
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const context = useContext(ToastContext);

  if (!context) {
    throw new Error("useToast harus dipakai di dalam ToastProvider.");
  }

  return context;
}
