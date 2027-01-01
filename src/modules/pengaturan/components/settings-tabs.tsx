"use client";

import Link from "next/link";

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
        className="mt-5 section-tabs print:hidden"
      >
        {tabs.map((tab) => (
          <Link
            key={tab.id}
            href={sectionHref(tab.id)}
            aria-current={section === tab.id ? "page" : undefined}
            scroll={false}
          >
            {tab.label}
            <LinkPendingHint label={`Memuat ${tab.label.toLowerCase()}…`} />
          </Link>
        ))}
      </nav>
    </>
  );
}
