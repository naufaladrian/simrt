import type { Metadata } from "next";
import Link from "next/link";

import { PageHeader } from "@/components/layout/page-header";
import { cn } from "@/components/ui/cn";
import { requireSession } from "@/lib/session";
import { FirstGroupAdminForm } from "@/modules/auth/components/first-group-admin-form";
import { GroupAccountManager } from "@/modules/auth/components/group-account-manager";
import { GroupRoleManager } from "@/modules/auth/components/group-role-manager";
import {
  getFirstGroupAdminSetup,
  getGroupAccountManagement,
  getGroupRoleManagement,
} from "@/modules/auth/queries";

export const metadata: Metadata = {
  title: "Pengaturan",
};

export const instant = false;

type PengaturanSection = "umum" | "akun" | "peran";

const sectionValues = ["umum", "akun", "peran"] as const;

function normalizeSection(value: unknown): PengaturanSection {
  return typeof value === "string" &&
    (sectionValues as readonly string[]).includes(value)
    ? (value as PengaturanSection)
    : "umum";
}

function sectionHref(section: PengaturanSection): string {
  return section === "umum" ? "/pengaturan" : `/pengaturan?bagian=${section}`;
}

export default async function PengaturanPage({
  searchParams,
}: PageProps<"/pengaturan">) {
  const [params, session] = await Promise.all([searchParams, requireSession()]);
  const [setup, accountManagement, roleManagement] = await Promise.all([
    getFirstGroupAdminSetup(session),
    getGroupAccountManagement(session),
    getGroupRoleManagement(session),
  ]);

  const tabs: Array<{ id: PengaturanSection; label: string }> = [
    { id: "umum", label: "Umum" },
  ];

  if (accountManagement) {
    tabs.push({ id: "akun", label: "Akun Pengurus" });
  }

  if (roleManagement) {
    tabs.push({ id: "peran", label: "Peran dan Izin" });
  }

  const requestedSection = normalizeSection(params.bagian);
  const section = tabs.some((tab) => tab.id === requestedSection)
    ? requestedSection
    : "umum";

  return (
    <div>
      <PageHeader
        title="Pengaturan"
        description="Profil RT, halaman publik, dan hak akses pengurus."
      />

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
          </Link>
        ))}
      </nav>

      <div className="mt-6">
        {section === "umum" ? (
          <div className="grid items-start gap-6 md:grid-cols-2">
            <section
              aria-labelledby="halaman-publik"
              className="rounded-lg border border-neutral-200 bg-white p-4 sm:p-6"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2
                    id="halaman-publik"
                    className="text-base font-semibold text-neutral-900"
                  >
                    Halaman publik
                  </h2>
                  <p className="mt-1 text-sm leading-6 text-neutral-600">
                    Ringkasan kas kelompok Bapak-bapak dan Ibu-ibu tampil
                    otomatis di halaman publik RT tanpa menampilkan data
                    pribadi warga.
                  </p>
                </div>
                <Link
                  href="/"
                  className="inline-flex min-h-11 shrink-0 items-center rounded-md px-2 text-sm font-semibold text-brand-700 underline hover:text-brand-800"
                >
                  Halaman publik
                </Link>
              </div>
            </section>

            <section
              aria-labelledby="admin-kelompok-pasangan"
              className="rounded-lg border border-neutral-200 bg-white p-4 sm:p-6"
            >
              <h2
                id="admin-kelompok-pasangan"
                className="text-base font-semibold text-neutral-900"
              >
                Admin kelompok pasangan
              </h2>
              <p className="mt-1 text-sm leading-6 text-neutral-600">
                Setiap kelompok perlu memiliki Super Admin pertama agar
                pengurusnya dapat mengelola data kelompok sendiri.
              </p>

              {setup.isSuperAdmin ? (
                <FirstGroupAdminForm
                  targetGroupName={setup.targetGroupName ?? "kelompok pasangan"}
                  canCreate={setup.canCreate}
                />
              ) : (
                <p className="mt-4 rounded-md bg-neutral-100 p-4 text-sm leading-6 text-neutral-600">
                  Hanya Super Admin aktif yang dapat membuat akun admin pertama
                  kelompok pasangan.
                </p>
              )}
            </section>
          </div>
        ) : null}

        {section === "akun" && accountManagement ? (
          <section
            aria-labelledby="akun-pengurus"
            className="max-w-3xl rounded-lg border border-neutral-200 bg-white p-4 sm:p-6"
          >
            <h2
              id="akun-pengurus"
              className="text-base font-semibold text-neutral-900"
            >
              Akun Pengurus
            </h2>
            <GroupAccountManager
              groupName={accountManagement.groupName}
              accounts={accountManagement.accounts}
              roles={accountManagement.roles}
              currentUserId={session.user.id}
            />
          </section>
        ) : null}

        {section === "peran" && roleManagement ? (
          <section
            aria-labelledby="peran-dan-izin"
            className="max-w-5xl rounded-lg border border-neutral-200 bg-white p-4 sm:p-6"
          >
            <h2
              id="peran-dan-izin"
              className="text-base font-semibold text-neutral-900"
            >
              Peran dan Izin
            </h2>
            <GroupRoleManager
              groupName={roleManagement.groupName}
              roles={roleManagement.roles}
              permissionMatrix={roleManagement.permissionMatrix}
            />
          </section>
        ) : null}
      </div>
    </div>
  );
}
