import type { ReactNode } from "react";

export type PageHeaderProps = {
  title: string;
  description?: string;
  actions?: ReactNode;
};

export function PageHeader({ title, description, actions }: PageHeaderProps) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div className="min-w-0 flex-1 basis-80">
        <h1 className="text-2xl font-bold tracking-tight text-neutral-900 sm:text-3xl">
          {title}
        </h1>
        {description ? (
          <p className="mt-2 max-w-prose text-[0.9375rem] leading-6 text-neutral-600">
            {description}
          </p>
        ) : null}
      </div>
      {actions ? <div className="w-full min-w-0 max-w-full sm:w-auto">{actions}</div> : null}
    </div>
  );
}
