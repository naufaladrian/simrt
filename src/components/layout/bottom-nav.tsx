"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";

import { Modal } from "@/components/ui/modal";
import { cn } from "@/components/ui/cn";
import { LogoutForm } from "@/modules/auth/components/logout-form";
import { ChevronRightIcon, MenuIcon } from "./icons";
import {
  NAV_ITEMS,
  PRIMARY_MOBILE_ITEMS,
  isNavItemActive,
} from "./nav-items";

export function BottomNav({ visibleHrefs, userName, roleName }: { visibleHrefs?: string[]; userName: string; roleName: string }) {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const visible = (item: (typeof NAV_ITEMS)[number]) =>
    !visibleHrefs || visibleHrefs.includes(item.href);
  const primaryItems = PRIMARY_MOBILE_ITEMS.filter(visible);
  const items = NAV_ITEMS.filter(visible);
  const menuActive = !primaryItems.some((item) =>
    isNavItemActive(pathname, item.href),
  );

  return (
    <>
      <nav
        aria-label="Menu utama"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-neutral-200 bg-white pb-[env(safe-area-inset-bottom)] lg:hidden print:hidden"
      >
        <ul
          className="grid"
          style={{
            gridTemplateColumns: `repeat(${primaryItems.length + 1}, minmax(0, 1fr))`,
          }}
        >
          {primaryItems.map((item) => {
            const active = isNavItemActive(pathname, item.href);
            const Icon = item.icon;

            return (
              <li key={item.href} className="min-w-0">
                <Link
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "relative flex min-h-16 flex-col items-center justify-center gap-1 px-0.5 py-2 text-[11px] min-[375px]:text-xs transition-colors",
                    active
                      ? "bg-brand-50 font-semibold text-brand-800"
                      : "font-medium text-neutral-600 hover:text-neutral-700",
                  )}
                >
                  <span
                    className={cn(
                      "absolute inset-x-3 top-0 h-0.5 rounded-full",
                      active ? "bg-brand-600" : "bg-transparent",
                    )}
                    aria-hidden="true"
                  />
                  <Icon
                    className={cn(
                      "size-5.5 shrink-0",
                      active ? "text-brand-700" : "text-neutral-400",
                    )}
                  />
                  <span className="w-full truncate text-center">
                    {item.label}
                  </span>
                </Link>
              </li>
            );
          })}
          <li className="min-w-0">
            <button
              type="button"
              onClick={() => setMenuOpen(true)}
              aria-haspopup="dialog"
              aria-expanded={menuOpen}
              className={cn(
                "relative flex min-h-16 w-full flex-col items-center justify-center gap-1 px-0.5 py-2 text-[11px] min-[375px]:text-xs transition-colors",
                menuActive
                  ? "bg-brand-50 font-semibold text-brand-800"
                  : "font-medium text-neutral-600 hover:text-neutral-700",
              )}
            >
              <span
                className={cn(
                  "absolute inset-x-3 top-0 h-0.5 rounded-full",
                  menuActive ? "bg-brand-600" : "bg-transparent",
                )}
                aria-hidden="true"
              />
              <MenuIcon
                className={cn(
                  "size-5.5 shrink-0",
                  menuActive ? "text-brand-700" : "text-neutral-400",
                )}
              />
              <span className="w-full truncate text-center">Menu</span>
            </button>
          </li>
        </ul>
      </nav>

      <Modal
        open={menuOpen}
        onClose={() => setMenuOpen(false)}
        title="Menu"
        description={`${userName} · ${roleName}`}
        footer={<LogoutForm />}
      >
        <nav aria-label="Menu lengkap">
          <ul className="space-y-1">
            {items.map((item) => {
              const active = isNavItemActive(pathname, item.href);
              const Icon = item.icon;

              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={() => setMenuOpen(false)}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "group flex min-h-14 items-center gap-3 rounded-md px-3 py-2 transition-colors",
                      active
                        ? "bg-brand-50 text-brand-800"
                        : "text-neutral-700 hover:bg-neutral-100",
                    )}
                  >
                    <span
                      className={cn(
                        "grid h-9 w-9 shrink-0 place-items-center rounded-md",
                        active
                          ? "bg-brand-100 text-brand-700"
                          : "bg-neutral-100 text-neutral-500 group-hover:text-neutral-700",
                      )}
                      aria-hidden="true"
                    >
                      <Icon className="h-5 w-5" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span
                        className={cn(
                          "block truncate text-sm",
                          active ? "font-semibold" : "font-medium",
                        )}
                      >
                        {item.label}
                      </span>
                      <span className="block truncate text-xs text-neutral-500">
                        {item.description}
                      </span>
                    </span>
                    <ChevronRightIcon className="h-4 w-4 shrink-0 text-neutral-400" />
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
        <Link
          href="/"
          onClick={() => setMenuOpen(false)}
          className="mt-3 flex min-h-11 items-center justify-center rounded-md border border-neutral-300 bg-white px-4 text-sm font-semibold text-brand-700 hover:bg-neutral-100"
        >
          Halaman publik
        </Link>
      </Modal>
    </>
  );
}
