"use client";

import { usePathname } from "next/navigation";

import { ShieldCheckIcon } from "./icons";
import { getNavItem } from "./nav-items";

export function AppHeader({ groupName, userName, roleName }: { groupName: string; userName: string; roleName: string }) {
  const pathname = usePathname();
  const current = getNavItem(pathname);

  return (
    <header className="sticky top-0 z-30 border-b border-neutral-200 bg-neutral-50/90 backdrop-blur print:hidden">
      <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
        <div className="flex min-w-0 items-center gap-3">
          <span
            className="grid h-9 w-9 shrink-0 place-items-center rounded-md bg-brand-600 text-xs font-bold text-white lg:hidden"
            aria-hidden="true"
          >
            RT
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-neutral-900">
              {current.label}
            </p>
            <p className="truncate text-xs text-neutral-500">
              {current.description}
            </p>
          </div>
        </div>

        <div className="flex min-w-0 items-center gap-2">
          <div className="min-w-0 max-w-20 text-right sm:max-w-40">
            <p className="truncate text-xs font-semibold text-neutral-900">{userName}</p>
            <p className="truncate text-xs text-neutral-500">{roleName}</p>
          </div>
        <span className="flex max-w-32 shrink-0 items-center gap-2 truncate rounded-md border border-neutral-200 bg-white px-3 py-2 text-xs font-medium text-neutral-600 sm:max-w-48">
          <ShieldCheckIcon className="hidden h-4 w-4 text-brand-600 sm:block" aria-hidden="true" />
          {groupName}
        </span>
        </div>
      </div>
    </header>
  );
}
