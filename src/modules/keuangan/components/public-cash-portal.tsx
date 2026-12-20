import type { ReactNode } from "react";
import Link from "next/link";

import {
  AlertTriangleIcon,
  CalendarIcon,
  InboxIcon,
  UsersIcon,
  WalletIcon,
} from "@/components/layout/icons";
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

function LocationIcon(props: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <path d="M12 21s7-5.4 7-11a7 7 0 1 0-14 0c0 5.6 7 11 7 11Z" />
      <circle cx="12" cy="10" r="2.5" />
    </svg>
  );
}

function TrendUpIcon(props: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <path d="m4 16 5-5 4 4 7-7" />
      <path d="M15 8h5v5" />
    </svg>
  );
}

function TrendDownIcon(props: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <path d="m4 8 5 5 4-4 7 7" />
      <path d="M15 16h5v-5" />
    </svg>
  );
}

function BrandMark({
  name,
  size = "md",
}: {
  name?: string;
  size?: "sm" | "md" | "lg";
}) {
  const initials = name ? getInitials(name) : "RT";
  const sizeClasses =
    size === "lg"
      ? "h-16 w-16 text-2xl sm:h-20 sm:w-20"
      : size === "sm"
        ? "h-9 w-9 text-[11px]"
        : "h-11 w-11 text-sm";

  return (
    <span
      className={cn(
        "grid shrink-0 place-items-center rounded-full bg-brand-700 font-bold text-white",
        sizeClasses,
      )}
      aria-hidden="true"
    >
      {initials}
    </span>
  );
}

function SectionHeading({
  id,
  icon,
  kicker,
  title,
  description,
}: {
  id: string;
  icon: ReactNode;
  kicker: string;
  title: string;
  description?: string;
}) {
  return (
    <div className="flex items-start gap-3">
      <span
        aria-hidden="true"
        className="grid h-10 w-10 shrink-0 place-items-center rounded-md bg-brand-100 text-brand-700"
      >
        {icon}
      </span>
      <div className="min-w-0">
        <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-brand-700">
          {kicker}
        </p>
        <h2
          id={id}
          className="mt-0.5 text-2xl font-bold tracking-tight text-neutral-900"
        >
          {title}
        </h2>
        {description ? (
          <p className="mt-1 text-sm leading-6 text-neutral-600">
            {description}
          </p>
        ) : null}
      </div>
    </div>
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

      <header className="sticky top-0 z-30 border-b border-neutral-200/80 bg-white/90 backdrop-blur print:hidden">
        <div className="mx-auto flex h-16 w-full max-w-[1080px] items-center justify-between gap-3 px-4 sm:px-6">
          <Link
            href="/"
            className="flex min-w-0 items-center gap-2.5 rounded-md"
          >
            <BrandMark name={organization?.name} size="sm" />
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
        className="mx-auto w-full max-w-[1080px] flex-1 scroll-mt-16 px-4 py-6 sm:px-6 sm:py-8"
      >
        {children}
      </main>

      <footer className="mt-12 border-t border-neutral-200 bg-white print:hidden">
        <div className="mx-auto flex w-full max-w-[1080px] flex-col gap-3 px-4 py-6 text-xs text-neutral-500 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p className="flex items-center gap-2 font-semibold text-neutral-700">
            <span
              aria-hidden="true"
              className="h-1.5 w-1.5 rounded-full bg-brand-500"
            />
            {footer}
          </p>
          <p className="max-w-md sm:text-right">
            Dikelola transparan oleh pengurus RT. Data pribadi warga tidak
            ditampilkan.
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
  return (
    <div className="py-10">
      {status === "error" ? (
        <p
          role="alert"
          className="flex items-start gap-3 rounded-lg border border-danger/30 bg-danger-bg p-6 text-sm text-danger"
        >
          <AlertTriangleIcon className="mt-0.5 h-5 w-5 shrink-0" />
          <span>{description}</span>
        </p>
      ) : (
        <EmptyState
          title={title}
          description={description}
          icon={
            status === "ambiguous" ? (
              <UsersIcon className="h-6 w-6" />
            ) : (
              <InboxIcon className="h-6 w-6" />
            )
          }
          action={action}
        />
      )}
    </div>
  );
}

function HeroStat({
  label,
  value,
  icon,
}: {
  label: string;
  value: string;
  icon: ReactNode;
}) {
  return (
    <div className="rounded-md border border-white/10 bg-white/10 px-4 py-3 backdrop-blur-sm">
      <dt className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-brand-100">
        <span aria-hidden="true" className="[&>svg]:h-3.5 [&>svg]:w-3.5">
          {icon}
        </span>
        {label}
      </dt>
      <dd className="mt-1.5 text-lg font-bold tabular-nums text-white">
        {value}
      </dd>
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
    <figure className="rounded-md border border-neutral-200 bg-neutral-50 p-3">
      <figcaption className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-neutral-600">
        <span className="font-semibold text-neutral-700">
          Arus kas 12 bulan
        </span>
        <span className="flex items-center gap-3">
          <span className="flex items-center gap-1">
            <span
              aria-hidden="true"
              className="h-2 w-2 rounded-full bg-income"
            />
            Masuk
          </span>
          <span className="flex items-center gap-1">
            <span
              aria-hidden="true"
              className="h-2 w-2 rounded-full bg-expense"
            />
            Keluar
          </span>
        </span>
      </figcaption>

      <div className="flex items-end gap-1 sm:gap-1.5" aria-hidden="true">
        {months.map((month) => (
          <div
            key={month.month}
            className="flex min-w-0 flex-1 flex-col items-center gap-1.5"
          >
            <div className="flex h-24 w-full items-end justify-center gap-[2px]">
              <span
                className="w-1/2 rounded-t-sm bg-income"
                style={{
                  height: `${month.totalIn > 0 ? Math.max(4, (month.totalIn / max) * 100) : 0}%`,
                }}
              />
              <span
                className="w-1/2 rounded-t-sm bg-expense"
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
    <article className="overflow-hidden rounded-lg border border-neutral-200 bg-white tabular-nums shadow-sm">
      <div className="flex items-center justify-between gap-3 border-b border-brand-100 bg-linear-to-r from-brand-50 to-white px-5 py-4">
        <div className="flex min-w-0 items-center gap-3">
          <span
            aria-hidden="true"
            className="grid h-10 w-10 shrink-0 place-items-center rounded-md bg-brand-700 text-white"
          >
            <WalletIcon className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-brand-700">
              Kas kelompok
            </p>
            <h3 className="truncate text-lg font-bold text-neutral-900">
              Kas {group.groupName}
            </h3>
          </div>
        </div>
        <span className="shrink-0 rounded-full bg-white px-2.5 py-1 text-xs font-semibold text-brand-800 ring-1 ring-brand-200">
          {group.transactionCount > 0
            ? `${group.transactionCount} transaksi`
            : "Belum ada transaksi"}
        </span>
      </div>

      <div className="p-5">
        <p className="text-sm text-neutral-600">Saldo saat ini</p>
        <p
          className={cn(
            "mt-1 text-3xl font-bold tracking-tight",
            group.balance < 0 ? "text-danger" : "text-neutral-900",
          )}
        >
          {formatRupiah(group.balance)}
        </p>

        <dl className="mt-5 grid grid-cols-2 gap-3 text-xs text-neutral-600">
          <div className="rounded-md bg-income-bg px-3 py-2.5">
            <dt className="flex items-center gap-1.5">
              <TrendUpIcon className="h-3.5 w-3.5 text-income" />
              Pemasukan
            </dt>
            <dd className="mt-1 font-bold text-income sm:text-base">
              {formatRupiah(group.totalIncome)}
            </dd>
          </div>
          <div className="rounded-md bg-expense-bg px-3 py-2.5">
            <dt className="flex items-center gap-1.5">
              <TrendDownIcon className="h-3.5 w-3.5 text-expense" />
              Pengeluaran
            </dt>
            <dd className="mt-1 font-bold text-expense sm:text-base">
              {formatRupiah(group.totalExpense)}
            </dd>
          </div>
        </dl>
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
          <MonthlyFlowChart group={group} />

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

type SectionLink = { href: string; label: string };

function SectionNav({ links }: { links: SectionLink[] }) {
  return (
    <nav
      aria-label="Navigasi bagian halaman"
      className="sticky top-16 z-20 -mx-4 mt-4 border-y border-neutral-200 bg-neutral-50/90 px-4 backdrop-blur sm:mx-0 sm:rounded-md sm:border sm:px-2"
    >
      <ul className="flex gap-1 overflow-x-auto py-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {links.map((link) => (
          <li key={link.href} className="shrink-0">
            <a
              href={link.href}
              className="inline-flex min-h-11 items-center rounded-full px-3.5 text-sm font-semibold text-neutral-600 transition-colors hover:bg-white hover:text-brand-700"
            >
              {link.label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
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
      <section
        aria-labelledby="judul-rt"
        className="relative overflow-hidden rounded-lg bg-linear-to-br from-brand-800 via-brand-700 to-brand-900 p-6 text-white shadow-sm sm:p-10"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-16 -top-24 h-64 w-64 rounded-full bg-brand-500/30 blur-2xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-28 -left-12 h-64 w-64 rounded-full bg-brand-400/20 blur-2xl"
        />

        <div className="relative">
          <p className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.2em] text-brand-200">
            <span
              aria-hidden="true"
              className="h-1.5 w-1.5 rounded-full bg-brand-300"
            />
            Portal Warga
          </p>

          <div className="mt-5 flex flex-col gap-5 sm:flex-row sm:items-center">
            <span className="grid h-16 w-16 shrink-0 place-items-center rounded-full bg-brand-100 text-2xl font-bold text-brand-900 ring-4 ring-white/15 sm:h-20 sm:w-20">
              {getInitials(organization.name)}
            </span>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-brand-100">
                RT {organization.rt} / RW {organization.rw}
              </p>
              <h1
                id="judul-rt"
                className="mt-1 text-3xl font-bold tracking-tight wrap-anywhere sm:text-4xl"
              >
                {organization.name}
              </h1>
              {location ? (
                <p className="mt-3 flex items-start gap-1.5 text-xs text-brand-200">
                  <LocationIcon className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{location}</span>
                </p>
              ) : null}
            </div>
          </div>

          <dl className="mt-7 grid grid-cols-2 gap-2.5 sm:mt-8 sm:grid-cols-4 sm:gap-3">
            <HeroStat
              label="Saldo kas"
              value={formatRupiah(summary.balance)}
              icon={<WalletIcon />}
            />
            <HeroStat
              label="Pemasukan"
              value={formatRupiah(summary.income)}
              icon={<TrendUpIcon />}
            />
            <HeroStat
              label="Pengeluaran"
              value={formatRupiah(summary.expense)}
              icon={<TrendDownIcon />}
            />
            <HeroStat
              label="Transaksi aktif"
              value={String(summary.transactions)}
              icon={<CalendarIcon />}
            />
          </dl>
        </div>
      </section>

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
        className="mt-8 scroll-mt-32 space-y-4"
      >
        <SectionHeading
          id="judul-transparansi-kas"
          icon={<WalletIcon className="h-5 w-5" />}
          kicker="Keuangan terbuka"
          title="Transparansi Kas"
          description="Ringkasan kas kelompok di RT ini. Data pribadi warga tidak ditampilkan."
        />

        {groups.length === 0 ? (
          <p className="rounded-md border border-neutral-200 bg-white p-5 text-sm text-neutral-600">
            Ringkasan kas belum tersedia.
          </p>
        ) : (
          <>
            <dl className="grid gap-2.5 sm:grid-cols-3 sm:gap-3">
              <div className="rounded-lg border border-brand-200 bg-brand-50 px-4 py-3">
                <dt className="flex items-center gap-1.5 text-xs font-semibold text-brand-800">
                  <WalletIcon className="h-3.5 w-3.5" />
                  Total saldo
                </dt>
                <dd className="mt-1 text-xl font-bold tabular-nums text-brand-900">
                  {formatRupiah(summary.balance)}
                </dd>
              </div>
              <div className="rounded-lg border border-neutral-200 bg-white px-4 py-3">
                <dt className="flex items-center gap-1.5 text-xs font-semibold text-neutral-600">
                  <TrendUpIcon className="h-3.5 w-3.5 text-income" />
                  Total pemasukan
                </dt>
                <dd className="mt-1 text-xl font-bold tabular-nums text-income">
                  {formatRupiah(summary.income)}
                </dd>
              </div>
              <div className="rounded-lg border border-neutral-200 bg-white px-4 py-3">
                <dt className="flex items-center gap-1.5 text-xs font-semibold text-neutral-600">
                  <TrendDownIcon className="h-3.5 w-3.5 text-expense" />
                  Total pengeluaran
                </dt>
                <dd className="mt-1 text-xl font-bold tabular-nums text-expense">
                  {formatRupiah(summary.expense)}
                </dd>
              </div>
            </dl>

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
          </>
        )}
      </section>
    </PublicShell>
  );
}
