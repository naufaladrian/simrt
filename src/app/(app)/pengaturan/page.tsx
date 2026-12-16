import type { Metadata } from "next";

import { PageHeader } from "@/components/layout/page-header";
import { FirstGroupAdminForm } from "@/modules/auth/components/first-group-admin-form";
import { getFirstGroupAdminSetup } from "@/modules/auth/queries";
import { requireSession } from "@/lib/session";

export const metadata: Metadata = {
  title: "Pengaturan",
};

export const instant = false;

export default async function PengaturanPage() {
  const session = await requireSession();
  const setup = await getFirstGroupAdminSetup(session);

  return (
    <div>
      <PageHeader
        title="Pengaturan"
        description="Profil RT, halaman publik, dan hak akses pengurus."
      />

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
