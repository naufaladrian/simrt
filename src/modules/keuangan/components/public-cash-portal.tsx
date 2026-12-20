import type { ReactNode } from "react";
import Link from "next/link";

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

function Kicker({ children }: { children: ReactNode }) {
  return (
    <p className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-brand-700">
      <span aria-hidden="true" className="h-px w-5 bg-brand-600" />
      {children}
    </p>
  );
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

  return (
    <div className="flex min-h-dvh flex-col bg-neutral-50">
      <a href="#konten-utama" className="skip-link">
        Lewati ke konten utama
      </a>

      <header className="sticky top-0 z-30 border-b border-neutral-200 bg-neutral-50 print:hidden">
        <div className="mx-auto flex h-16 w-full max-w-[1080px] items-center justify-between gap-4 px-4 sm:px-6">
          <Link
            href="/"
            className="flex min-w-0 items-center gap-2.5 rounded-sm"
          >
            <span
              aria-hidden="true"
              className="h-2.5 w-2.5 shrink-0 bg-brand-600"
            />
            <span className="truncate text-sm font-bold tracking-tight text-neutral-900 sm:text-base">
              {headerName}
            </span>
          </Link>
          <Link
            href="/masuk"
            className="inline-flex min-h-11 shrink-0 items-center text-sm font-semibold text-neutral-700 underline decoration-neutral-300 decoration-1 underline-offset-4 transition-colors hover:text-brand-700 hover:decoration-brand-500"
          >
            Masuk pengurus
          </Link>
        </div>
      </header>

      <main
        id="konten-utama"
        tabIndex={-1}
        className="mx-auto w-full max-w-[1080px] flex-1 scroll-mt-16 px-4 pb-4 pt-8 sm:px-6 sm:pt-12"
      >
        {children}
      </main>

      <footer className="mt-16 border-t border-neutral-200 print:hidden">
        <div className="mx-auto flex w-full max-w-[1080px] flex-col gap-2 px-4 py-6 text-xs leading-5 text-neutral-500 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p className="font-semibold text-neutral-700">{footer}</p>
          <p className="max-w-md sm:text-right">
            Halaman publik SIMRT. Data pribadi warga tidak ditampilkan.
          </p>
        </div>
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
    <div className="py-8">
      <EmptyState title={title} description={description} action={action} />
    </div>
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
    <section aria-labelledby="judul-rt" className="pb-8 sm:pb-10">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Kicker>Portal warga</Kicker>
        <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-neutral-500">
          RT {organization.rt} / RW {organization.rw}
        </p>
      </div>

      <h1
        id="judul-rt"
        className="mt-5 max-w-3xl text-[2.125rem] font-bold leading-[1.08] tracking-tight text-neutral-900 wrap-anywhere sm:text-5xl"
      >
        {organization.name}
      </h1>

      {location ? (
        <p className="mt-4 max-w-2xl text-sm leading-6 text-neutral-600">
          {location}
        </p>
      ) : null}

      <dl className="mt-8 grid grid-cols-2 gap-x-6 gap-y-5 border-t border-neutral-200 pt-5 sm:mt-10 sm:grid-cols-4">
        <div>
          <dt className="text-[11px] font-semibold uppercase tracking-[0.14em] text-neutral-500">
            Saldo kas
          </dt>
          <dd className="mt-1 text-lg font-bold tabular-nums tracking-tight text-neutral-900 sm:text-2xl">
            {formatRupiah(summary.balance)}
          </dd>
        </div>
        <div>
          <dt className="text-[11px] font-semibold uppercase tracking-[0.14em] text-neutral-500">
            Pemasukan
          </dt>
          <dd className="mt-1 text-lg font-bold tabular-nums tracking-tight text-income sm:text-2xl">
            {formatRupiah(summary.income)}
          </dd>
        </div>
        <div>
          <dt className="text-[11px] font-semibold uppercase tracking-[0.14em] text-neutral-500">
            Pengeluaran
          </dt>
          <dd className="mt-1 text-lg font-bold tabular-nums tracking-tight text-expense sm:text-2xl">
            {formatRupiah(summary.expense)}
          </dd>
        </div>
        <div>
          <dt className="text-[11px] font-semibold uppercase tracking-[0.14em] text-neutral-500">
            Transaksi aktif
          </dt>
          <dd className="mt-1 text-lg font-bold tabular-nums tracking-tight text-neutral-900 sm:text-2xl">
            {summary.transactions}
          </dd>
        </div>
      </dl>
    </section>
  );
}

type SectionLink = { href: string; label: string };

function SectionNav({ links }: { links: SectionLink[] }) {
  return (
    <nav
      aria-label="Navigasi bagian halaman"
      className="sticky top-16 z-20 -mx-4 border-y border-neutral-200 bg-neutral-50 px-4 sm:mx-0 sm:px-0 print:hidden"
    >
      <ul className="flex gap-6 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {links.map((link) => (
          <li key={link.href} className="shrink-0">
            <a
              href={link.href}
              className="inline-flex min-h-11 items-center border-b-2 border-transparent pt-0.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-neutral-600 transition-colors hover:border-brand-600 hover:text-brand-700"
            >
              {link.label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

function SectionHeading({
  id,
  kicker,
  title,
  description,
}: {
  id: string;
  kicker: string;
  title: string;
  description?: string;
}) {
  return (
    <div className="border-b border-neutral-200 pb-5">
      <Kicker>{kicker}</Kicker>
      <h2
        id={id}
        className="mt-2 text-2xl font-bold tracking-tight text-neutral-900 sm:text-3xl"
      >
        {title}
      </h2>
      {description ? (
        <p className="mt-2 max-w-2xl text-sm leading-6 text-neutral-600">
          {description}
        </p>
      ) : null}
    </div>
  );
}

function MonthlyFlowChart({ group }: { group: PublicGroupCash }) {
  const months = [...group.monthly].reverse();
  const max = Math.max(
    1,
    ...months.map((month) => Math.max(month.totalIn, month.totalOut)),
  );

  return (
    <figure>
      <figcaption className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-neutral-600">
        <span className="font-semibold text-neutral-700">
          Arus kas 12 bulan
        </span>
        <span className="flex items-center gap-3">
          <span className="flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="h-2 w-2 bg-income"
            />
            Masuk
          </span>
          <span className="flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="h-2 w-2 bg-expense"
            />
            Keluar
          </span>
        </span>
      </figcaption>

      <div
        className="flex items-end gap-1 border-b border-neutral-200 pb-1.5 sm:gap-1.5"
        aria-hidden="true"
      >
        {months.map((month) => (
          <div
            key={month.month}
            className="flex min-w-0 flex-1 flex-col items-center gap-1.5"
          >
            <div className="flex h-20 w-full items-end justify-center gap-[2px]">
              <span
                className="w-1/2 bg-income"
                style={{
                  height: `${month.totalIn > 0 ? Math.max(4, (month.totalIn / max) * 100) : 0}%`,
                }}
              />
              <span
                className="w-1/2 bg-expense/80"
                style={{
                  height: `${month.totalOut > 0 ? Math.max(4, (month.totalOut / max) * 100) : 0}%`,
                }}
              />
            </div>
            <span className="truncate text-[9px] text-neutral-500">
              {getMonthShort(month.month)}
            </span>
          </div>
        ))}
      </div>
    </figure>
  );
}

function PublicCashCard({ group }: { group: PublicGroupCash }) {
  return (
    <article className="overflow-hidden rounded-lg border border-neutral-200 bg-white tabular-nums">
      <div className="px-5 pt-5 sm:px-6">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h3 className="text-lg font-bold tracking-tight text-neutral-900">
            Kas {group.groupName}
          </h3>
          <p className="text-xs text-neutral-500">
            {group.transactionCount > 0
              ? `${group.transactionCount} transaksi aktif`
              : "Belum ada transaksi"}
          </p>
        </div>

        <p className="mt-4 text-xs font-semibold uppercase tracking-[0.14em] text-neutral-500">
          Saldo saat ini
        </p>
        <p
          className={cn(
            "mt-1 text-3xl font-bold tracking-tight",
            group.balance < 0 ? "text-danger" : "text-neutral-900",
          )}
        >
          {formatRupiah(group.balance)}
        </p>

        <dl className="mt-5 grid grid-cols-2 gap-4 border-t border-neutral-200 py-4 text-xs">
          <div>
            <dt className="text-neutral-500">Pemasukan</dt>
            <dd className="mt-1 text-sm font-bold text-income sm:text-base">
              {formatRupiah(group.totalIncome)}
            </dd>
          </div>
          <div className="border-l border-neutral-200 pl-4">
            <dt className="text-neutral-500">Pengeluaran</dt>
            <dd className="mt-1 text-sm font-bold text-expense sm:text-base">
              {formatRupiah(group.totalExpense)}
            </dd>
          </div>
        </dl>
      </div>

      <details className="group border-t border-neutral-200 text-sm">
        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-5 py-3 font-semibold text-neutral-700 transition-colors hover:text-brand-700 sm:px-6 [&::-webkit-details-marker]:hidden">
          Rincian 12 bulan terakhir
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={1.75}
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
            className="h-4 w-4 shrink-0 text-neutral-400 transition-transform group-open:rotate-180"
          >
            <path d="m6 9 6 6 6-6" />
          </svg>
        </summary>

        <div className="space-y-5 border-t border-neutral-100 px-5 py-5 sm:px-6">
          <MonthlyFlowChart group={group} />

          <div className="overflow-x-auto rounded-md border border-neutral-200">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">
                Rekap pemasukan dan pengeluaran bulanan kas {group.groupName}{" "}
                12 bulan terakhir
              </caption>
              <thead className="bg-neutral-50 text-neutral-500">
                <tr>
                  <th
                    scope="col"
                    className="px-3 py-2 text-xs font-semibold uppercase tracking-wide sm:px-4"
                  >
                    Bulan
                  </th>
                  <th
                    scope="col"
                    className="px-3 py-2 text-right text-xs font-semibold uppercase tracking-wide sm:px-4"
                  >
                    Masuk
                  </th>
                  <th
                    scope="col"
                    className="px-3 py-2 text-right text-xs font-semibold uppercase tracking-wide sm:px-4"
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
                      className="px-3 py-2 text-left font-medium text-neutral-700 sm:px-4 sm:py-2.5"
                    >
                      {formatMonthYear(month.month)}
                    </th>
                    <td className="px-3 py-2 text-right text-income sm:px-4 sm:py-2.5">
                      {formatRupiah(month.totalIn)}
                    </td>
                    <td className="px-3 py-2 text-right text-expense sm:px-4 sm:py-2.5">
                      {formatRupiah(month.totalOut)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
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
      <PublicShell footer="SIMRT — Sistem Manajemen Warga RT/RW">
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
      <PublicShell footer="SIMRT — Sistem Manajemen Warga RT/RW">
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
  const footerParts = [
    organization.name,
    `RT ${organization.rt} / RW ${organization.rw}`,
  ];
  if (organization.kotaKabupaten) {
    footerParts.push(organization.kotaKabupaten);
  }

  const sectionLinks: SectionLink[] = [
    ...(profile ? [{ href: "#profil", label: "Profil" }] : []),
    ...(structure ? [{ href: "#struktur", label: "Pengurus" }] : []),
    ...(announcements ? [{ href: "#pengumuman", label: "Pengumuman" }] : []),
    { href: "#kas", label: "Kas" },
  ];

  return (
    <PublicShell organization={organization} footer={footerParts.join(" · ")}>
      <Masthead
        organization={organization}
        location={location}
        summary={summary}
      />

      <SectionNav links={sectionLinks} />

      {profile ? (
        <div id="profil" className="scroll-mt-32">
          {profile}
        </div>
      ) : null}

      {structure ? (
        <div id="struktur" className="scroll-mt-32">
          {structure}
        </div>
      ) : null}

      {announcements ? (
        <div id="pengumuman" className="scroll-mt-32">
          {announcements}
        </div>
      ) : null}

      <section
        id="kas"
        aria-labelledby="judul-transparansi-kas"
        className="mt-12 scroll-mt-32 sm:mt-16"
      >
        <SectionHeading
          id="judul-transparansi-kas"
          kicker="Keuangan terbuka"
          title="Transparansi Kas"
          description="Ringkasan kas kelompok di RT ini. Data pribadi warga tidak ditampilkan."
        />

        {groups.length === 0 ? (
          <p className="mt-6 text-sm leading-6 text-neutral-600">
            Ringkasan kas belum tersedia.
          </p>
        ) : (
          <div
            className={cn(
              "mt-6 grid items-start gap-5",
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
