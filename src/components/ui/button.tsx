import type { ButtonHTMLAttributes } from "react";

import { cn } from "./cn";

export type ButtonVariant = "primary" | "secondary" | "danger";

const baseClasses =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-md px-4 py-2.5 text-sm font-semibold transition-colors disabled:pointer-events-none disabled:cursor-not-allowed disabled:border-neutral-200 disabled:bg-neutral-100 disabled:text-neutral-400";

const variantClasses: Record<ButtonVariant, string> = {
  primary:
    "border border-transparent bg-brand-600 text-white hover:bg-brand-700 active:bg-brand-800",
  secondary:
    "border border-neutral-300 bg-white text-neutral-700 hover:bg-neutral-100 active:bg-neutral-200",
  danger:
    "border border-transparent bg-danger text-white hover:bg-danger/90 active:bg-danger/80",
};

export function buttonClasses(
  variant: ButtonVariant = "primary",
  className?: string,
): string {
  return cn(baseClasses, variantClasses[variant], className);
}

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
};

export function Button({
  variant = "primary",
  className,
  type = "button",
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={buttonClasses(variant, className)}
      {...props}
    />
  );
}
