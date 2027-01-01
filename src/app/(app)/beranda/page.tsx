import type { Metadata } from "next";
import Link from "next/link";

import { PageHeader } from "@/components/layout/page-header";
import {
  AlertTriangleIcon,
  CalendarIcon,
  ChevronRightIcon,
  HomeIcon,
  UsersIcon,
  WalletIcon,
} from "@/components/layout/icons";
import { NAV_ITEMS } from "@/components/layout/nav-items";
import { buttonClasses } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { EmptyState } from "@/components/ui/empty-state";
import {
  Table,
  TBody,
  TD,
  TH,
  THead,
  TR,
  TableEmptyRow,
} from "@/components/ui/table";
import { formatDateShort, formatRupiah } from "@/lib/format";
import {
  can,
  getSessionPermissions,
  type PermissionModule,
} from "@/lib/permissions";
import { requireSession } from "@/lib/session";
import {
  getSessionGroupIdentity,
  getSessionOrganizationIdentity,
} from "@/modules/auth/queries";
import { formatActivityDate, formatActivitySchedule } from "@/modules/kegiatan/time";
import { cashTypeLabels } from "@/modules/keuangan/labels";
import { loadBerandaData } from "./data";

export const metadata: Metadata = {
  title: "Beranda",
};

export const instant = false;

const quickLinkModules: Record<string, PermissionModule> = {
  "/warga": "warga",
  "/keuangan": "keuangan",
  "/kegiatan": "kegiatan",
  "/pengaturan": "pengaturan",
};

const quickLinkHrefs = ["/warga", "/keuangan", "/kegiatan", "/pengaturan"];

type Stat = {
  label: string;
  value: string;
  note: string;
  icon: typeof WalletIcon;
  tone: string;
  error?: boolean;
};

export default async function BerandaPage() {
  const session = await requireSession();
  const [permissionsResult, group, organization] = await Promise.all([
    getSessionPermissions(session),
    getSessionGroupIdentity(session),
    getSessionOrganizationIdentity(session),
  ]);
  const permissions = permissionsResult ?? { isDefaultAdmin: false, modules: {} };
  const data = await loadBerandaData(permissions);

  const groupName = group?.name ?? "Kelompok";
  const orgName = organization?.name ?? "RT";
  const region = organization
    ? `RT ${organization.rt}/RW ${organization.rw}`
    : "";
  const description = `Ringkasan ${groupName} di ${orgName}${region ? ` (${region})` : ""}.`;

  const stats: Stat[] = [];

  if (data.warga.allowed) {
    if (data.warga.activeCount.ok) {
      const count = data.warga.activeCount.data;
      stats.push({
        label: "Warga aktif",
        value: String(count),
        note: count === 0 ? "Belum ada warga aktif" : `${count} warga aktif di kelompok`,
        icon: UsersIcon,
        tone: "bg-info-bg text-info",
      });
    } else {
      stats.push({
        label: "Warga aktif",
        value: "—",
        note: data.warga.activeCount.error,
        icon: UsersIcon,
        tone: "bg-info-bg text-info",
        error: true,
      });
    }
  }

  if (data.keuangan.allowed) {
    if (data.keuangan.summary.ok) {
      const summary = data.keuangan.summary.data;
      stats.push({
        label: "Saldo kas",
        value: formatRupiah(summary.balance),
        note:
          summary.transactionCount === 0
            ? "Belum ada transaksi aktif"
            : `${summary.transactionCount} transaksi aktif`,
        icon: WalletIcon,
        tone: "bg-brand-50 text-brand-700",
      });
    } else {
      stats.push({
        label: "Saldo kas",
        value: "—",
        note: data.keuangan.summary.error,
        icon: WalletIcon,
        tone: "bg-brand-50 text-brand-700",
        error: true,
      });
    }

    if (data.keuangan.dues.ok) {
      const dues = data.keuangan.dues.data;
      stats.push({
        label: "Iuran tertunggak",
        value: formatRupiah(dues.arrearsAmount),
        note:
          dues.startMonth === null
            ? "Belum ada periode iuran"
            : dues.arrearsCount > 0
              ? `${dues.arrearsCount} warga menunggak`
              : "Tidak ada tunggakan",
        icon: AlertTriangleIcon,
        tone: "bg-warning-bg text-warning",
      });
    } else {
      stats.push({
        label: "Iuran tertunggak",
        value: "—",
        note: data.keuangan.dues.error,
        icon: AlertTriangleIcon,
        tone: "bg-warning-bg text-warning",
        error: true,
      });
    }
  }

  if (data.kegiatan.allowed) {
    if (data.kegiatan.upcoming.ok) {
      const upcoming = data.kegiatan.upcoming.data;
      const nearest = upcoming[0];
      stats.push({
        label: "Kegiatan terdekat",
        value: nearest ? formatActivityDate(nearest.startsAt) : "—",
        note: nearest ? nearest.title : "Belum ada agenda mendatang",
        icon: CalendarIcon,
        tone: "bg-brand-50 text-brand-700",
      });
    } else {
      stats.push({
        label: "Kegiatan terdekat",
        value: "—",
        note: data.kegiatan.upcoming.error,
        icon: CalendarIcon,
        tone: "bg-brand-50 text-brand-700",
        error: true,
      });
    }
  }

  const quickLinks = NAV_ITEMS.filter((item) => {
    if (!quickLinkHrefs.includes(item.href)) return false;
    const permissionModule = quickLinkModules[item.href];
    return permissionModule
      ? can(permissions, permissionModule, "lihat")
      : false;
  });

  const showKeuangan = data.keuangan.allowed;
  const showKegiatan = data.kegiatan.allowed;

  return (
    <div>
      <PageHeader title="Beranda" description={description} />

      {stats.length === 0 ? (
        <div className="mt-6">
          <EmptyState
            icon={<HomeIcon className="h-6 w-6" />}
            title="Belum ada ringkasan yang dapat ditampilkan"
            description="Akun Anda belum memiliki akses untuk melihat data warga, keuangan, atau kegiatan."
          />
        </div>
      ) : (
        <dl className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
          {stats.map((stat) => {
            const Icon = stat.icon;

            return (
              <div
                key={stat.label}
                className="rounded-lg border border-neutral-200 bg-white p-3 shadow-xs sm:p-4"
              >
                <div className="flex min-h-10 items-center justify-between gap-1">
                  <dt className="text-[0.8125rem] font-semibold leading-5 text-neutral-600">
                    {stat.label}
                  </dt>
                  <span
                    className={`grid h-8 w-8 shrink-0 place-items-center rounded-md ${stat.tone}`}
                    aria-hidden="true"
                  >
                    <Icon className="h-4 w-4" />
                  </span>
                </div>
                <dd className="mt-2 text-lg font-bold tracking-tight sm:text-2xl text-neutral-900 tabular-nums">
                  {stat.value}
                </dd>
                <p
                  role={stat.error ? "alert" : undefined}
                  className={cn(
                    "mt-1.5 text-[0.8125rem] leading-5",
                    stat.error ? "text-danger" : "text-neutral-600",
                  )}
                >
                  {stat.note}
                </p>
              </div>
            );
          })}
        </dl>
      )}

      {quickLinks.length > 0 && (
        <section className="mt-8" aria-labelledby="akses-cepat">
          <h2
            id="akses-cepat"
            className="text-base font-semibold text-neutral-900"
          >
            Akses cepat
          </h2>
          <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
            {quickLinks.map((item) => {
              const Icon = item.icon;

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className="group flex min-h-24 flex-col justify-between rounded-lg border border-neutral-200 bg-white p-4 transition-colors hover:border-brand-300 hover:bg-brand-50/60"
                >
                  <span className="flex items-center justify-between">
                    <span
                      className="grid h-9 w-9 place-items-center rounded-md bg-neutral-100 text-neutral-500 transition-colors group-hover:bg-brand-100 group-hover:text-brand-700"
                      aria-hidden="true"
                    >
                      <Icon className="h-5 w-5" />
                    </span>
                    <ChevronRightIcon className="h-4 w-4 text-neutral-400 transition-colors group-hover:text-brand-700" />
                  </span>
                  <span className="mt-3 block text-sm font-semibold text-neutral-900">
                    {item.label}
                  </span>
                  <span className="mt-0.5 hidden text-xs leading-5 text-neutral-500 sm:block">
                    {item.description}
                  </span>
                </Link>
              );
            })}
          </div>
        </section>
      )}

      {(showKeuangan || showKegiatan) && (
        <div className="mt-8 grid gap-6 lg:grid-cols-3">
          {showKeuangan && data.keuangan.allowed && (
            <section
              className={showKegiatan ? "lg:col-span-2" : "lg:col-span-3"}
              aria-labelledby="transaksi-terbaru"
            >
              <div className="flex items-center justify-between gap-3">
                <h2
                  id="transaksi-terbaru"
                  className="text-base font-semibold text-neutral-900"
                >
                  Transaksi terbaru
                </h2>
                <Link
                  href="/keuangan"
                  className="inline-flex min-h-11 items-center gap-1 rounded-md px-2 text-sm font-semibold text-brand-700 hover:text-brand-800"
                >
                  Lihat keuangan
                  <ChevronRightIcon className="h-4 w-4" />
                </Link>
              </div>
              <div className="mt-3">
                <Table caption={`Daftar transaksi aktif terbaru ${groupName}.`}>
                  <THead>
                    <TR>
                      <TH className="w-28">Tanggal</TH>
                      <TH>Keterangan</TH>
                      <TH className="text-right">Jumlah</TH>
                    </TR>
                  </THead>
                  <TBody>
                    {!data.keuangan.recentTransactions.ok ? (
                      <TableEmptyRow colSpan={3}>
                        <span role="alert" className="text-danger">
                          {data.keuangan.recentTransactions.error}
                        </span>
                      </TableEmptyRow>
                    ) : data.keuangan.recentTransactions.data.length === 0 ? (
                      <TableEmptyRow colSpan={3}>
                        Belum ada transaksi aktif tercatat.
                      </TableEmptyRow>
                    ) : (
                      data.keuangan.recentTransactions.data.map((transaction) => {
                        const isExpense = transaction.type === "expense";

                        return (
                          <TR key={transaction.id}>
                            <TD className="whitespace-nowrap">
                              {formatDateShort(transaction.transactionDate)}
                            </TD>
                            <TD>
                              <span className="block text-neutral-900">
                                {transaction.description}
                              </span>
                              <span className="mt-0.5 block text-xs text-neutral-500">
                                {cashTypeLabels[transaction.type]}
                              </span>
                            </TD>
                            <TD
                              className={cn(
                                "text-right font-semibold whitespace-nowrap tabular-nums",
                                isExpense ? "text-expense" : "text-income",
                              )}
                            >
                              {isExpense ? "−" : "+"}{" "}
                              {formatRupiah(transaction.amount)}
                            </TD>
                          </TR>
                        );
                      })
                    )}
                  </TBody>
                </Table>
              </div>
            </section>
          )}

          {showKegiatan && data.kegiatan.allowed && (
            <section
              className={showKeuangan ? "" : "lg:col-span-3"}
              aria-labelledby="agenda-mendatang"
            >
              <h2
                id="agenda-mendatang"
                className="text-base font-semibold text-neutral-900"
              >
                Agenda mendatang
              </h2>
              <div className="mt-3">
                {!data.kegiatan.upcoming.ok ? (
                  <p
                    role="alert"
                    className="rounded-md bg-danger-bg p-4 text-sm text-danger"
                  >
                    {data.kegiatan.upcoming.error}
                  </p>
                ) : data.kegiatan.upcoming.data.length === 0 ? (
                  <EmptyState
                    icon={<CalendarIcon className="h-6 w-6" />}
                    title="Belum ada agenda"
                    description="Kegiatan RT yang akan datang akan tampil di sini."
                    action={
                      <Link
                        href="/kegiatan"
                        className={buttonClasses("secondary")}
                      >
                        Buka kegiatan
                      </Link>
                    }
                  />
                ) : (
                  <ul className="space-y-3">
                    {data.kegiatan.upcoming.data.map((activity) => (
                      <li
                        key={activity.id}
                        className="rounded-lg border border-neutral-200 bg-white p-4"
                      >
                        <p className="text-sm font-semibold text-neutral-900">
                          {activity.title}
                        </p>
                        <p className="mt-1 flex items-start gap-1.5 text-xs leading-5 text-neutral-600">
                          <CalendarIcon
                            className="mt-0.5 h-3.5 w-3.5 shrink-0"
                            aria-hidden="true"
                          />
                          {formatActivitySchedule(
                            activity.startsAt,
                            activity.endsAt,
                          )}
                        </p>
                        <p className="mt-1.5 text-[0.8125rem] leading-5 text-neutral-500">
                          {activity.location}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
