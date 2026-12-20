import { cn } from "./cn";

export function LoadingSpinner({ label = "Memuat data…" }: { label?: string }) {
  return (
    <span role="status" aria-live="polite" className="grid place-items-center">
      <span
        aria-hidden="true"
        className="size-10 rounded-full border-4 border-brand-200 border-t-brand-700 motion-safe:animate-spin"
      />
      <span className="sr-only">{label}</span>
    </span>
  );
}

export function LoadingOverlay({
  label = "Memuat data…",
  className,
}: {
  label?: string;
  className?: string;
}) {
  return (
    <div
      aria-busy="true"
      className={cn(
        "fixed inset-0 z-50 grid place-items-center bg-neutral-900/20 backdrop-blur-[1px] print:hidden",
        className,
      )}
    >
      <LoadingSpinner label={label} />
    </div>
  );
}
