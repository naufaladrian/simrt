import type { ReactNode } from "react";

import { cn } from "./cn";

export type EmptyStateProps = {
  title: string;
  description?: string;
  icon?: ReactNode;
  action?: ReactNode;
  className?: string;
};

export function EmptyState({
  title,
  description,
  icon,
  action,
  className,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center rounded-lg border border-dashed border-neutral-300 bg-white px-6 py-10 text-center",
        className,
      )}
    >
      {icon ? (
        <span
          className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-neutral-100 text-neutral-400"
          aria-hidden="true"
        >
          {icon}
        </span>
      ) : null}
      <p className="text-base font-semibold text-neutral-900">{title}</p>
      {description ? (
        <p className="mt-1 max-w-sm text-sm leading-6 text-neutral-600">
          {description}
        </p>
      ) : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}
