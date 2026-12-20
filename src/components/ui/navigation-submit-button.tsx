"use client";

import { useFormStatus } from "react-dom";

import { Button, type ButtonVariant } from "./button";
import { LoadingOverlay } from "./loading-overlay";

export function NavigationSubmitButton({
  children,
  pendingLabel,
  variant = "secondary",
  className,
}: {
  children: string;
  pendingLabel: string;
  variant?: ButtonVariant;
  className?: string;
}) {
  const { pending } = useFormStatus();

  return (
    <Button
      type="submit"
      variant={variant}
      className={className}
      disabled={pending}
      aria-busy={pending}
    >
      {pending ? pendingLabel : children}
      {pending ? <LoadingOverlay label={pendingLabel} /> : null}
      <span role="status" className="sr-only">
        {pending ? pendingLabel : ""}
      </span>
    </Button>
  );
}

export function NavigationFormStatus({ label = "Memuat data…" }: { label?: string }) {
  const { pending } = useFormStatus();

  return pending ? <LoadingOverlay label={label} /> : null;
}
