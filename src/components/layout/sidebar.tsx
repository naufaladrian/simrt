"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { cn } from "@/components/ui/cn";
import { LogoutForm } from "@/modules/auth/components/logout-form";
import { NAV_ITEMS, isNavItemActive } from "./nav-items";

export function Sidebar({ visibleHrefs }: { visibleHrefs?: string[] }) {
  const pathname = usePathname();
  const items = visibleHrefs
    ? NAV_ITEMS.filter((item) => visibleHrefs.includes(item.href))
    : NAV_ITEMS;

  return (
    <aside className="fixed inset-y-0 left-0 z-40 hidden w-64 flex-col border-r border-neutral-200 bg-white lg:flex print:hidden">
      <div className="flex h-16 shrink-0 items-center gap-3 border-b border-neutral-200 px-5">
        <span
          className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-brand-600 text-sm font-bold text-white"
          aria-hidden="true"
        >
          RT
        </span>
        <div className="min-w-0">
          <p className="text-sm font-bold tracking-tight text-neutral-900">
            SIMRT
          </p>
          <p className="truncate text-xs text-neutral-500">
            Sistem Manajemen Warga
          </p>
        </div>
      </div>

      <nav aria-label="Menu utama" className="flex-1 overflow-y-auto px-3 py-4">
        <ul className="space-y-1">
          {items.map((item) => {
            const active = isNavItemActive(pathname, item.href);
            const Icon = item.icon;

            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "group flex min-h-11 items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors",
                    active
                      ? "bg-brand-50 font-semibold text-brand-800"
                      : "font-medium text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900",
                  )}
                >
                  <Icon
                    className={cn(
                      "h-5 w-5 shrink-0",
                      active
                        ? "text-brand-700"
                        : "text-neutral-400 group-hover:text-neutral-600",
                    )}
                  />
                  <span className="truncate">{item.label}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      <div className="border-t border-neutral-200 p-4">
        <p className="text-xs font-semibold text-neutral-700">Area pengurus</p>
        <p className="mt-1 text-xs leading-5 text-neutral-500">
          Data warga bersifat sensitif. Akses disesuaikan dengan peran Anda.
        </p>
        <Link
          href="/"
          className="mt-3 flex min-h-11 items-center rounded-md px-1 text-sm font-semibold text-brand-700 hover:text-brand-800"
        >
          Halaman publik
        </Link>
        <div className="mt-2">
          <LogoutForm />
        </div>
      </div>
    </aside>
  );
}
