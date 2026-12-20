"use client";

import { useFormStatus } from "react-dom";

import { Button, type ButtonVariant } from "./button";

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
      <span role="status" className="sr-only">
        {pending ? pendingLabel : ""}
      </span>
    </Button>
  );
}

export function NavigationFormStatus({ label = "Memuat data…" }: { label?: string }) {
  const { pending } = useFormStatus();

  return pending ? (
    <p role="status" aria-live="polite" className="mt-3 text-sm font-medium text-brand-700">
      {label}
    </p>
  ) : null;
}
