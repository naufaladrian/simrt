import type {
  HTMLAttributes,
  ReactNode,
  TableHTMLAttributes,
  TdHTMLAttributes,
  ThHTMLAttributes,
} from "react";

import { cn } from "./cn";

export type TableProps = TableHTMLAttributes<HTMLTableElement> & {
  caption: string;
  wrapperClassName?: string;
};

export function Table({
  caption,
  wrapperClassName,
  className,
  children,
  ...props
}: TableProps) {
  return (
    <div
      className={cn(
        "w-full overflow-x-auto rounded-lg border border-neutral-200 bg-white",
        wrapperClassName,
      )}
    >
      <table className={cn("w-full text-left text-sm", className)} {...props}>
        <caption className="sr-only">{caption}</caption>
        {children}
      </table>
    </div>
  );
}

export function THead({
  className,
  ...props
}: HTMLAttributes<HTMLTableSectionElement>) {
  return (
    <thead
      className={cn("bg-neutral-50 text-neutral-500", className)}
      {...props}
    />
  );
}

export function TBody({
  className,
  ...props
}: HTMLAttributes<HTMLTableSectionElement>) {
  return (
    <tbody
      className={cn("divide-y divide-neutral-200", className)}
      {...props}
    />
  );
}

export function TR({ className, ...props }: HTMLAttributes<HTMLTableRowElement>) {
  return <tr className={cn(className)} {...props} />;
}

export function TH({
  scope = "col",
  className,
  ...props
}: ThHTMLAttributes<HTMLTableCellElement>) {
  return (
    <th
      scope={scope}
      className={cn(
        "px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-neutral-500",
        className,
      )}
      {...props}
    />
  );
}

export function TD({
  className,
  ...props
}: TdHTMLAttributes<HTMLTableCellElement>) {
  return (
    <td
      className={cn("px-4 py-3 align-middle text-neutral-700", className)}
      {...props}
    />
  );
}

export type TableEmptyRowProps = {
  colSpan: number;
  children: ReactNode;
};

export function TableEmptyRow({ colSpan, children }: TableEmptyRowProps) {
  return (
    <TR>
      <TD
        colSpan={colSpan}
        className="px-4 py-10 text-center text-sm text-neutral-500"
      >
        {children}
      </TD>
    </TR>
  );
}
