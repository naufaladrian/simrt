import type { ReactNode } from "react";
import Link from "next/link";

import { WalletIcon } from "@/components/layout/icons";
import { buttonClasses } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { EmptyState } from "@/components/ui/empty-state";
import { formatMonthYear, formatRupiah } from "@/lib/format";
import type {
  PublicCashPortal,
  PublicGroupCash,
  PublicOrganizationIdentity,
} from "../queries";

export type PublicPortalState = PublicCashPortal | { status: "error" };

function getInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const initials = words
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase() ?? "")
    .join("");

  return initials || "RT";
}

function getOrganizationLocation(
  organization: PublicOrganizationIdentity,
): string {
  return [
    organization.kelurahanDesa,
    organization.kecamatan,
    organization.kotaKabupaten,
  ]
    .filter(Boolean)
    .join(", ");
}

function PublicShell({
  organization,
  footer,
  children,
}: {
  organization?: PublicOrganizationIdentity;
  footer: string;
  children: ReactNode;
}) {
  const headerName = organization?.name ?? "SIMRT";
  const initials = organization ? getInitials(organization.name) : "RT";

  return (
    <div className="flex min-h-dvh flex-col bg-neutral-50">
      <a href="#konten-utama" className="skip-link">
        Lewati ke konten utama
      </a>

      <header className="sticky top-0 z-30 border-b border-neutral-200 bg-white print:hidden">
        <div className="mx-auto flex h-16 w-full max-w-[1080px] items-center justify-between gap-3 px-4 sm:px-6">
          <Link
            href="/"
            className="flex min-w-0 items-center gap-2.5 rounded-md"
          >
            <span
              className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-brand-700 text-[11px] font-bold text-white"
              aria-hidden="true"
            >
              {initials}
            </span>
            <span className="truncate text-sm font-bold text-neutral-900 sm:text-base">
              {headerName}
            </span>
          </Link>
          <Link
            href="/masuk"
            className={buttonClasses("secondary", "shrink-0 text-sm")}
          >
            Masuk Pengurus
          </Link>
        </div>
      </header>

      <main
        id="konten-utama"
        tabIndex={-1}
        className="mx-auto w-full max-w-[1080px] flex-1 scroll-mt-16 px-4 py-8 sm:px-6"
      >
        {children}
      </main>

      <footer className="mt-12 border-t border-neutral-200 bg-white py-6 text-center text-xs text-neutral-500 print:hidden">
        {footer}
      </footer>
    </div>
  );
}

function PublicCashCard({ group }: { group: PublicGroupCash }) {
  return (
    <article className="overflow-hidden rounded-lg border border-neutral-200 bg-white tabular-nums">
      <div className="flex items-center justify-between gap-3 bg-brand-50 px-5 py-4 text-brand-800">
        <h3 className="text-lg font-bold">Kas {group.groupName}</h3>
        <WalletIcon className="h-5 w-5 shrink-0" />
      </div>

      <div className="p-5">
        <p className="text-sm text-neutral-600">Saldo saat ini</p>
        <p
          className={cn(
            "mt-1 text-3xl font-bold",
            group.balance < 0 ? "text-danger" : "text-neutral-900",
          )}
        >
          {formatRupiah(group.balance)}
        </p>

        <dl className="mt-5 grid grid-cols-2 gap-2 text-xs text-neutral-600 sm:text-sm">
          <div>
            <dt>Pemasukan</dt>
            <dd className="mt-1 font-bold text-income sm:text-base">
              {formatRupiah(group.totalIncome)}
            </dd>
          </div>
          <div className="border-l border-neutral-200 pl-3 sm:pl-5">
            <dt>Pengeluaran</dt>
            <dd className="mt-1 font-bold text-expense sm:text-base">
              {formatRupiah(group.totalExpense)}
            </dd>
          </div>
        </dl>

        <p className="mt-4 text-xs text-neutral-500">
          {group.transactionCount > 0
            ? `${group.transactionCount} transaksi aktif`
            : "Belum ada transaksi"}
        </p>
      </div>

      <details className="group border-t border-neutral-200 text-sm">
        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-5 py-3 font-semibold text-brand-700 hover:bg-neutral-50 [&::-webkit-details-marker]:hidden">
          Rincian kas
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={1.75}
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
            className="h-4 w-4 shrink-0 transition-transform group-open:rotate-180"
          >
            <path d="m6 9 6 6 6-6" />
          </svg>
        </summary>

        <div className="space-y-4 px-5 pb-5">
          <div>
            <h4 className="mb-2 font-bold text-neutral-900">
              Rekap bulanan
            </h4>
            <div className="overflow-x-auto rounded-lg border border-neutral-200 bg-white">
              <table className="w-full text-left text-sm">
                <caption className="sr-only">
                  Rekap pemasukan dan pengeluaran bulanan kas{" "}
                  {group.groupName} 12 bulan terakhir
                </caption>
                <thead className="bg-neutral-50 text-neutral-500">
                  <tr>
                    <th
                      scope="col"
                      className="px-4 py-2.5 text-xs font-semibold uppercase tracking-wide"
                    >
                      Bulan
                    </th>
                    <th
                      scope="col"
                      className="px-4 py-2.5 text-right text-xs font-semibold uppercase tracking-wide"
                    >
                      Masuk
                    </th>
                    <th
                      scope="col"
                      className="px-4 py-2.5 text-right text-xs font-semibold uppercase tracking-wide"
                    >
                      Keluar
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-200">
                  {group.monthly.map((month) => (
                    <tr key={month.month}>
                      <th
                        scope="row"
                        className="px-4 py-2.5 text-left font-medium text-neutral-700"
                      >
                        {formatMonthYear(month.month)}
                      </th>
                      <td className="px-4 py-2.5 text-right text-income tabular-nums">
                        {formatRupiah(month.totalIn)}
                      </td>
                      <td className="px-4 py-2.5 text-right text-expense tabular-nums">
                        {formatRupiah(month.totalOut)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </details>
    </article>
  );
}

export function PublicPortal({
  state,
  profile,
  structure,
  announcements,
}: {
  state: PublicPortalState;
  profile?: ReactNode;
  structure?: ReactNode;
  announcements?: ReactNode;
}) {
  if (state.status === "empty") {
    return (
      <PublicShell footer="SIMRT — Sistem Manajemen Warga RT/RW">
        <div className="py-10">
          <EmptyState
            title="RT belum terdaftar"
            description="Belum ada RT yang terdaftar di aplikasi ini. Daftarkan RT terlebih dahulu untuk menampilkan halaman publik."
            action={
              <Link href="/daftar" className={buttonClasses()}>
                Daftarkan RT
              </Link>
            }
          />
        </div>
      </PublicShell>
    );
  }

  if (state.status === "ambiguous") {
    return (
      <PublicShell footer="SIMRT — Sistem Manajemen Warga RT/RW">
        <div className="py-10">
          <EmptyState
            title="Halaman publik tidak dapat ditentukan"
            description="Terdapat lebih dari satu RT terdaftar. Halaman publik untuk alamat ini belum dapat ditentukan."
          />
        </div>
      </PublicShell>
    );
  }

  if (state.status === "error") {
    return (
      <PublicShell footer="SIMRT — Sistem Manajemen Warga RT/RW">
        <p
          role="alert"
          className="rounded-lg border border-danger/30 bg-danger-bg p-6 text-sm text-danger"
        >
          Halaman publik gagal dimuat. Coba muat ulang beberapa saat lagi.
        </p>
      </PublicShell>
    );
  }

  const { organization, groups } = state;
  const location = getOrganizationLocation(organization);
  const footerParts = [
    organization.name,
    `RT ${organization.rt} / RW ${organization.rw}`,
  ];
  if (organization.kotaKabupaten) {
    footerParts.push(organization.kotaKabupaten);
  }

  return (
    <PublicShell organization={organization} footer={footerParts.join(" · ")}>
      <section
        aria-labelledby="judul-rt"
        className="rounded-lg bg-brand-700 p-6 text-white shadow-sm sm:p-10"
      >
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
          <div
            className="grid h-16 w-16 shrink-0 place-items-center rounded-full bg-brand-100 text-2xl font-bold text-brand-900 sm:h-20 sm:w-20"
            aria-hidden="true"
          >
            {getInitials(organization.name)}
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-brand-100">
              RT {organization.rt} / RW {organization.rw}
            </p>
            <h1 id="judul-rt" className="mt-1 text-3xl font-bold sm:text-4xl">
              {organization.name}
            </h1>
            {location ? (
              <p className="mt-3 text-xs text-brand-200">{location}</p>
            ) : null}
          </div>
        </div>
      </section>

      {profile}

      {structure}

      {announcements}

      <section
        aria-labelledby="judul-transparansi-kas"
        className="mt-8 space-y-4"
      >
        <div>
          <h2
            id="judul-transparansi-kas"
            className="text-2xl font-bold text-neutral-900"
          >
            Transparansi Kas
          </h2>
          <p className="mt-1 text-sm leading-6 text-neutral-600">
            Ringkasan kas kelompok di RT ini. Data pribadi warga tidak
            ditampilkan.
          </p>
        </div>

        {groups.length === 0 ? (
          <p className="rounded-md border border-neutral-200 bg-white p-5 text-sm text-neutral-600">
            Ringkasan kas belum tersedia.
          </p>
        ) : (
          <div
            className={cn(
              "grid items-start gap-4",
              groups.length > 1 && "md:grid-cols-2",
            )}
          >
            {groups.map((group, index) => (
              <PublicCashCard
                key={`${group.groupName}-${index}`}
                group={group}
              />
            ))}
          </div>
        )}
      </section>
    </PublicShell>
  );
}
