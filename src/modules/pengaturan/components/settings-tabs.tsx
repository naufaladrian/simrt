"use client";

import Link from "next/link";

import { cn } from "@/components/ui/cn";
import { LinkPendingHint } from "@/components/ui/link-pending-hint";

type SettingsSection = "umum" | "profil" | "tata-tertib" | "akun" | "peran";

function sectionHref(section: SettingsSection): string {
  return section === "umum" ? "/pengaturan" : `/pengaturan?bagian=${section}`;
}

export function SettingsTabs({
  tabs,
  section,
}: {
  tabs: Array<{ id: SettingsSection; label: string }>;
  section: SettingsSection;
}) {
  return (
    <>
      <nav
        aria-label="Bagian pengaturan"
        className="mt-5 flex gap-2 overflow-x-auto border-b border-neutral-200 print:hidden"
      >
        {tabs.map((tab) => (
          <Link
            key={tab.id}
            href={sectionHref(tab.id)}
            aria-current={section === tab.id ? "page" : undefined}
            scroll={false}
            className={cn(
              "inline-flex min-h-11 shrink-0 items-center border-b-2 px-4 py-2.5 text-sm font-semibold whitespace-nowrap transition-colors",
              section === tab.id
                ? "border-brand-700 text-brand-700"
                : "border-transparent text-neutral-600 hover:text-neutral-900",
            )}
          >
            {tab.label}
            <LinkPendingHint label={`Memuat ${tab.label.toLowerCase()}…`} />
          </Link>
        ))}
      </nav>
    </>
  );
}
