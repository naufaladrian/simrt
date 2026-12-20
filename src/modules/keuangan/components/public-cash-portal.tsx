import type { ReactNode } from "react";
import Link from "next/link";

import { LeafIcon, MapPinIcon } from "@/components/layout/icons";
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

function getMonthShort(month: string): string {
  return formatMonthYear(month).split(" ")[0]?.slice(0, 3) ?? month;
}

function summarizeGroups(groups: PublicGroupCash[]) {
  return groups.reduce(
    (total, group) => ({
      balance: total.balance + group.balance,
      income: total.income + group.totalIncome,
      expense: total.expense + group.totalExpense,
      transactions: total.transactions + group.transactionCount,
    }),
    { balance: 0, income: 0, expense: 0, transactions: 0 },
  );
}

function SectionTag({ children }: { children: ReactNode }) {
  return (
    <p className="mb-3 inline-flex items-center gap-2 rounded-full bg-brand-100 px-3 py-1 text-sm font-semibold text-brand-700">
      <LeafIcon className="h-4 w-4 text-brand-600" />
      {children}
    </p>
  );
}

function PublicShell({
  footerTitle,
  footerLine,
  hero,
  children,
}: {
  footerTitle: string;
  footerLine: string;
  hero?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-dvh flex-col bg-neutral-50">
      <a href="#konten-utama" className="skip-link">
        Lewati ke konten utama
      </a>

      {hero ?? (
        <header className="border-b border-neutral-200 print:hidden">
          <div className="mx-auto flex h-16 w-full max-w-[1080px] items-center justify-between gap-4 px-4 sm:px-6">
            <Link
              href="/"
              className="flex min-w-0 items-center gap-2 rounded-sm"
            >
              <span
                aria-hidden="true"
                className="h-2.5 w-2.5 shrink-0 bg-brand-600"
              />
              <span className="truncate text-sm font-bold tracking-tight text-brand-900 sm:text-base">
                SIMRT
              </span>
            </Link>
            <Link
              href="/masuk"
              className="inline-flex min-h-11 shrink-0 items-center text-sm font-semibold text-neutral-700 underline decoration-neutral-300 underline-offset-4 transition-colors hover:text-brand-700 hover:decoration-brand-500"
            >
              Masuk pengurus
            </Link>
          </div>
        </header>
      )}

      <main
        id="konten-utama"
        tabIndex={-1}
        className={cn(
          "mx-auto w-full max-w-[1080px] flex-1 scroll-mt-16 px-4 sm:px-6",
          hero ? "pb-4" : "py-10",
        )}
      >
        {children}
      </main>

      <footer className="mt-16 rounded-t-[2.5rem] bg-brand-900 px-4 py-10 text-center text-brand-100 print:hidden sm:mt-24 sm:rounded-t-[3.5rem] sm:py-12">
        <p className="text-lg font-bold tracking-tight text-white sm:text-xl">
          {footerTitle}
        </p>
        <p className="mt-1 text-sm text-brand-200">{footerLine}</p>
      </footer>
    </div>
  );
}

function StatusNotice({
  status,
  title,
  description,
  action,
}: {
  status: "empty" | "ambiguous" | "error";
  title: string;
  description: string;
  action?: ReactNode;
}) {
  if (status === "error") {
    return (
      <p
        role="alert"
        className="border-l-2 border-danger bg-danger-bg px-4 py-3 text-sm leading-6 text-danger"
      >
        {description}
      </p>
    );
  }

  return (
    <EmptyState title={title} description={description} action={action} />
  );
}

function Masthead({
  organization,
  location,
  summary,
}: {
  organization: PublicOrganizationIdentity;
  location: string;
  summary: ReturnType<typeof summarizeGroups>;
}) {
  return (
    <header className="relative overflow-hidden rounded-b-[2.5rem] bg-brand-900 text-brand-100 sm:rounded-b-[3.5rem]">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          backgroundImage:
            "radial-gradient(120% 90% at 85% 0%, var(--color-brand-700) 0%, transparent 60%)",
        }}
      />
      <LeafIcon
        aria-hidden="true"
        className="pointer-events-none absolute -right-16 -top-12 h-80 w-80 rotate-[18deg] text-brand-500/20"
      />
      <LeafIcon
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-10 -left-12 h-48 w-48 -rotate-[70deg] text-brand-500/10"
      />

      <div className="relative mx-auto w-full max-w-[1080px] px-4 pb-10 pt-8 sm:px-6 sm:pb-12 sm:pt-12">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <p className="inline-flex items-center gap-2 text-sm font-semibold text-brand-200">
            <LeafIcon className="h-4 w-4 text-brand-400" />
            Portal Warga RT {organization.rt}/RW {organization.rw}
          </p>
          <Link
            href="/masuk"
            className="inline-flex min-h-11 items-center text-sm font-semibold text-brand-100 underline decoration-brand-400 underline-offset-4 transition-colors hover:text-white"
          >
            Masuk pengurus
          </Link>
        </div>

        <div className="mt-4 grid gap-10 lg:grid-cols-[1.05fr_1fr] lg:items-end">
          <div>
            <h1
              id="judul-rt"
              className="text-[clamp(2.25rem,6.5vw,4.25rem)] font-bold leading-[1.05] tracking-tight text-white wrap-anywhere"
            >
              {organization.name}
            </h1>
            {location ? (
              <p className="mt-3 flex items-start gap-1.5 text-sm text-brand-200 sm:items-center">
                <MapPinIcon className="mt-0.5 h-4 w-4 shrink-0 sm:mt-0" />
                <span>{location}</span>
              </p>
            ) : null}
          </div>

          <dl className="overflow-hidden rounded-[1.75rem] border border-brand-200/25 bg-white/[0.07] backdrop-blur-[2px]">
            <div className="border-b border-brand-200/20 px-5 py-5 sm:px-6">
              <dt className="text-sm text-brand-200">Saldo kas</dt>
              <dd className="mt-1 text-[clamp(2rem,6vw,3rem)] font-bold leading-none tracking-tight text-brand-100 tabular-nums">
                {formatRupiah(summary.balance)}
              </dd>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3">
              <div className="px-5 py-4 sm:px-6">
                <dt className="text-xs text-brand-200 sm:text-sm">Pemasukan</dt>
                <dd className="mt-1 text-base font-bold text-white tabular-nums sm:text-xl">
                  {formatRupiah(summary.income)}
                </dd>
              </div>
              <div className="border-l border-brand-200/20 px-5 py-4 sm:px-6">
                <dt className="text-xs text-brand-200 sm:text-sm">
                  Pengeluaran
                </dt>
                <dd className="mt-1 text-base font-bold text-white tabular-nums sm:text-xl">
                  {formatRupiah(summary.expense)}
                </dd>
              </div>
              <div className="col-span-2 border-t border-brand-200/20 px-5 py-4 sm:col-span-1 sm:border-l sm:border-t-0 sm:px-6">
                <dt className="text-xs text-brand-200 sm:text-sm">
                  Transaksi aktif
                </dt>
                <dd className="mt-1 text-base font-bold text-white tabular-nums sm:text-xl">
                  {summary.transactions}
                </dd>
              </div>
            </div>
          </dl>
        </div>
      </div>
    </header>
  );
}

function MonthlyFlowChart({ group }: { group: PublicGroupCash }) {
  const months = [...group.monthly].reverse();
  const max = Math.max(
    1,
    ...months.map((month) => Math.max(month.totalIn, month.totalOut)),
  );

  return (
    <figure className="mt-3">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-sm text-neutral-600">
        <span>Arus kas 12 bulan</span>
        <span className="flex items-center gap-4 text-xs">
          <span className="inline-flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="inline-block h-2 w-2 rounded-[50%_50%_50%_10%] bg-brand-500"
            />
            Masuk
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="inline-block h-2 w-2 rounded-[50%_50%_50%_10%] bg-expense"
            />
            Keluar
          </span>
        </span>
      </div>

      <div className="rounded-[1.2rem] border border-brand-200 bg-neutral-50 px-2 pb-2 pt-4">
        <div className="grid grid-cols-12 gap-0.5" aria-hidden="true">
          {months.map((month) => (
            <div
              key={month.month}
              className="flex min-w-0 flex-col items-center gap-1.5"
            >
              <div className="flex h-28 w-full items-end justify-center gap-[2px] border-b-2 border-brand-200">
                <span
                  className="w-[38%] max-w-2.5 rounded-t-md bg-brand-500"
                  style={{
                    height: `${month.totalIn > 0 ? Math.max(4, (month.totalIn / max) * 100) : 0}%`,
                  }}
                />
                <span
                  className="w-[38%] max-w-2.5 rounded-t-md bg-expense"
                  style={{
                    height: `${month.totalOut > 0 ? Math.max(4, (month.totalOut / max) * 100) : 0}%`,
                  }}
                />
              </div>
              <span className="truncate text-[10px] text-neutral-500">
                {getMonthShort(month.month)}
              </span>
            </div>
          ))}
        </div>
      </div>
    </figure>
  );
}

function PublicCashCard({ group }: { group: PublicGroupCash }) {
  return (
    <article className="overflow-hidden rounded-[2rem] border border-brand-200 bg-brand-50 p-5 tabular-nums sm:p-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-xl font-bold tracking-tight text-brand-900 sm:text-2xl">
          Kas {group.groupName}
        </h3>
        <span className="rounded-full bg-brand-100 px-3 py-1 text-xs font-semibold text-brand-700">
          {group.transactionCount > 0
            ? `${group.transactionCount} transaksi aktif`
            : "Belum ada transaksi"}
        </span>
      </div>

      <div className="mt-6">
        <p className="text-sm text-neutral-600">Saldo saat ini</p>
        <p
          className={cn(
            "mt-1 text-[clamp(2rem,6vw,2.75rem)] font-bold leading-none tracking-tight",
            group.balance < 0 ? "text-danger" : "text-brand-700",
          )}
        >
          {formatRupiah(group.balance)}
        </p>
      </div>

      <dl className="mt-6 grid grid-cols-2 gap-3">
        <div className="rounded-[1.1rem] border border-brand-200 bg-neutral-50 px-4 py-3">
          <dt className="flex items-center gap-2 text-xs text-neutral-600 sm:text-sm">
            <span
              aria-hidden="true"
              className="inline-block h-2 w-2 rounded-[50%_50%_50%_10%] bg-brand-500"
            />
            Pemasukan
          </dt>
          <dd className="mt-1 text-sm font-bold text-neutral-900 sm:text-base">
            {formatRupiah(group.totalIncome)}
          </dd>
        </div>
        <div className="rounded-[1.1rem] border border-brand-200 bg-neutral-50 px-4 py-3">
          <dt className="flex items-center gap-2 text-xs text-neutral-600 sm:text-sm">
            <span
              aria-hidden="true"
              className="inline-block h-2 w-2 rounded-[50%_50%_50%_10%] bg-expense"
            />
            Pengeluaran
          </dt>
          <dd className="mt-1 text-sm font-bold text-neutral-900 sm:text-base">
            {formatRupiah(group.totalExpense)}
          </dd>
        </div>
      </dl>

      <h4 className="mt-6 text-base font-bold tracking-tight text-brand-900 sm:text-lg">
        Rincian 12 bulan terakhir
      </h4>

      <MonthlyFlowChart group={group} />

      <details className="group mt-2">
        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 py-2 text-sm font-semibold text-brand-700 transition-colors hover:text-brand-800 [&::-webkit-details-marker]:hidden">
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
            className="h-4 w-4 shrink-0 transition-transform group-open:rotate-180"
          >
            <path d="m6 9 6 6 6-6" />
          </svg>
          Lihat tabel per bulan
        </summary>

        <div className="mt-2 overflow-x-auto rounded-[1.2rem] border border-brand-200 bg-neutral-50">
          <table className="w-full text-left text-sm">
            <caption className="sr-only">
              Rekap pemasukan dan pengeluaran bulanan kas {group.groupName} 12
              bulan terakhir
            </caption>
            <thead className="bg-brand-100 text-brand-800">
              <tr>
                <th
                  scope="col"
                  className="px-4 py-2.5 text-xs font-semibold sm:px-5"
                >
                  Bulan
                </th>
                <th
                  scope="col"
                  className="px-4 py-2.5 text-right text-xs font-semibold sm:px-5"
                >
                  Masuk
                </th>
                <th
                  scope="col"
                  className="px-4 py-2.5 text-right text-xs font-semibold sm:px-5"
                >
                  Keluar
                </th>
              </tr>
            </thead>
            <tbody>
              {group.monthly.map((month) => (
                <tr
                  key={month.month}
                  className="border-b border-brand-100 last:border-b-0"
                >
                  <th
                    scope="row"
                    className="whitespace-nowrap px-4 py-2.5 text-left font-medium text-neutral-700 sm:px-5"
                  >
                    {formatMonthYear(month.month)}
                  </th>
                  <td
                    className={cn(
                      "whitespace-nowrap px-4 py-2.5 text-right tabular-nums sm:px-5",
                      month.totalIn === 0
                        ? "text-neutral-400"
                        : "text-income",
                    )}
                  >
                    {formatRupiah(month.totalIn)}
                  </td>
                  <td
                    className={cn(
                      "whitespace-nowrap px-4 py-2.5 text-right tabular-nums sm:px-5",
                      month.totalOut === 0
                        ? "text-neutral-400"
                        : "text-expense",
                    )}
                  >
                    {formatRupiah(month.totalOut)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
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
      <PublicShell
        footerTitle="SIMRT"
        footerLine="Sistem Manajemen Warga RT/RW"
      >
        <StatusNotice
          status="empty"
          title="RT belum terdaftar"
          description="Belum ada RT yang terdaftar di aplikasi ini. Daftarkan RT terlebih dahulu untuk menampilkan halaman publik."
          action={
            <Link href="/daftar" className={buttonClasses()}>
              Daftarkan RT
            </Link>
          }
        />
      </PublicShell>
    );
  }

  if (state.status === "ambiguous") {
    return (
      <PublicShell
        footerTitle="SIMRT"
        footerLine="Sistem Manajemen Warga RT/RW"
      >
        <StatusNotice
          status="ambiguous"
          title="Halaman publik tidak dapat ditentukan"
          description="Terdapat lebih dari satu RT terdaftar. Halaman publik untuk alamat ini belum dapat ditentukan."
        />
      </PublicShell>
    );
  }

  if (state.status === "error") {
    return (
      <PublicShell
        footerTitle="SIMRT"
        footerLine="Sistem Manajemen Warga RT/RW"
      >
        <StatusNotice
          status="error"
          title="Halaman publik gagal dimuat"
          description="Halaman publik gagal dimuat. Coba muat ulang beberapa saat lagi."
        />
      </PublicShell>
    );
  }

  const { organization, groups } = state;
  const location = getOrganizationLocation(organization);
  const summary = summarizeGroups(groups);
  const footerLine = [
    `RT ${organization.rt} / RW ${organization.rw}`,
    location,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <PublicShell
      footerTitle={organization.name}
      footerLine={footerLine}
      hero={
        <Masthead
          organization={organization}
          location={location}
          summary={summary}
        />
      }
    >
      {profile ? <div id="profil" className="scroll-mt-8">{profile}</div> : null}

      {structure ? (
        <div id="struktur" className="scroll-mt-8">
          {structure}
        </div>
      ) : null}

      {announcements ? (
        <div id="pengumuman" className="scroll-mt-8">
          {announcements}
        </div>
      ) : null}

      <section
        id="kas"
        aria-labelledby="judul-transparansi-kas"
        className="mt-12 scroll-mt-8 sm:mt-20"
      >
        <div className="mb-7 max-w-2xl">
          <SectionTag>Keuangan Terbuka</SectionTag>
          <h2
            id="judul-transparansi-kas"
            className="text-[clamp(1.6rem,4vw,2.25rem)] font-bold leading-tight tracking-tight text-brand-900"
          >
            Transparansi Kas
          </h2>
          <p className="mt-2 text-[15px] leading-7 text-neutral-600">
            Ringkasan kas kelompok di RT ini. Data pribadi warga tidak
            ditampilkan.
          </p>
        </div>

        {groups.length === 0 ? (
          <p className="rounded-[1.5rem] border-2 border-dashed border-brand-200 bg-brand-50 p-5 text-sm text-neutral-600">
            Ringkasan kas belum tersedia.
          </p>
        ) : (
          <div
            className={cn(
              "grid items-start gap-6",
              groups.length > 1 && "lg:grid-cols-2",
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
