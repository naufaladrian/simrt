import type { Metadata } from "next";
import Link from "next/link";

import { PageHeader } from "@/components/layout/page-header";
import { requireSession } from "@/lib/session";
import { FirstGroupAdminForm } from "@/modules/auth/components/first-group-admin-form";
import { GroupAccountManager } from "@/modules/auth/components/group-account-manager";
import {
  getFirstGroupAdminSetup,
  getGroupAccountManagement,
} from "@/modules/auth/queries";

export const metadata: Metadata = {
  title: "Pengaturan",
};

export const instant = false;

export default async function PengaturanPage() {
  const session = await requireSession();
  const [setup, accountManagement] = await Promise.all([
    getFirstGroupAdminSetup(session),
    getGroupAccountManagement(session),
  ]);

  return (
    <div>
      <PageHeader
        title="Pengaturan"
        description="Profil RT, halaman publik, dan hak akses pengurus."
      />

      <section
        aria-labelledby="halaman-publik"
        className="mt-6 max-w-2xl rounded-lg border border-neutral-200 bg-white p-4 sm:p-6"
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
              Ringkasan kas kelompok Bapak-bapak dan Ibu-ibu tampil otomatis di
              halaman publik RT tanpa menampilkan data pribadi warga.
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

      {accountManagement ? (
        <section
          aria-labelledby="akun-pengurus"
          className="mt-6 max-w-2xl rounded-lg border border-neutral-200 bg-white p-4 sm:p-6"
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

      <section
        aria-labelledby="admin-kelompok-pasangan"
        className="mt-6 max-w-2xl rounded-lg border border-neutral-200 bg-white p-4 sm:p-6"
      >
        <h2
          id="admin-kelompok-pasangan"
          className="text-base font-semibold text-neutral-900"
        >
          Admin kelompok pasangan
        </h2>
        <p className="mt-1 text-sm leading-6 text-neutral-600">
          Setiap kelompok perlu memiliki Super Admin pertama agar pengurusnya
          dapat mengelola data kelompok sendiri.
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
  );
}
