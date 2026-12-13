import type { Metadata } from "next";
import Link from "next/link";

import { PageHeader } from "@/components/layout/page-header";
import {
  AlertTriangleIcon,
  CalendarIcon,
  ChevronRightIcon,
  UsersIcon,
  WalletIcon,
} from "@/components/layout/icons";
import { NAV_ITEMS } from "@/components/layout/nav-items";
import { buttonClasses } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import {
  Table,
  TBody,
  TH,
  THead,
  TR,
  TableEmptyRow,
} from "@/components/ui/table";

export const metadata: Metadata = {
  title: "Beranda",
};

const stats = [
  {
    label: "Saldo kas",
    value: "—",
    note: "Belum ada transaksi",
    icon: WalletIcon,
    tone: "bg-brand-50 text-brand-700",
  },
  {
    label: "Warga terdaftar",
    value: "—",
    note: "Data warga belum diisi",
    icon: UsersIcon,
    tone: "bg-info-bg text-info",
  },
  {
    label: "Kegiatan bulan ini",
    value: "—",
    note: "Belum ada agenda",
    icon: CalendarIcon,
    tone: "bg-brand-50 text-brand-700",
  },
  {
    label: "Iuran tertunggak",
    value: "—",
    note: "Belum ada tagihan",
    icon: AlertTriangleIcon,
    tone: "bg-warning-bg text-warning",
  },
];

const quickLinks = NAV_ITEMS.filter((item) =>
  ["/warga", "/keuangan", "/kegiatan", "/pengaturan"].includes(item.href),
);

export default function BerandaPage() {
  return (
    <div>
      <PageHeader
        title="Beranda"
        description="Ringkasan singkat kondisi warga, kas, dan kegiatan RT/RW."
      />

      <dl className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stats.map((stat) => {
          const Icon = stat.icon;

          return (
            <div
              key={stat.label}
              className="rounded-lg border border-neutral-200 bg-white p-4"
            >
              <div className="flex items-start justify-between gap-2">
                <dt className="text-xs font-medium leading-5 text-neutral-500">
                  {stat.label}
                </dt>
                <span
                  className={`grid h-8 w-8 shrink-0 place-items-center rounded-md ${stat.tone}`}
                  aria-hidden="true"
                >
                  <Icon className="h-4 w-4" />
                </span>
              </div>
              <dd className="mt-2 text-2xl font-bold tracking-tight text-neutral-900 tabular-nums">
                {stat.value}
                <span className="sr-only"> (belum tersedia)</span>
              </dd>
              <p className="mt-1 text-xs leading-5 text-neutral-500">
                {stat.note}
              </p>
            </div>
          );
        })}
      </dl>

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

      <div className="mt-8 grid gap-6 lg:grid-cols-3">
        <section className="lg:col-span-2" aria-labelledby="transaksi-terbaru">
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
            <Table caption="Daftar transaksi terbaru. Belum ada transaksi yang tercatat.">
              <THead>
                <TR>
                  <TH className="w-28">Tanggal</TH>
                  <TH>Keterangan</TH>
                  <TH className="text-right">Jumlah</TH>
                </TR>
              </THead>
              <TBody>
                <TableEmptyRow colSpan={3}>
                  Belum ada transaksi tercatat.
                </TableEmptyRow>
              </TBody>
            </Table>
          </div>
        </section>

        <section aria-labelledby="agenda-mendatang">
          <h2
            id="agenda-mendatang"
            className="text-base font-semibold text-neutral-900"
          >
            Agenda mendatang
          </h2>
          <div className="mt-3">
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
          </div>
        </section>
      </div>
    </div>
  );
}
