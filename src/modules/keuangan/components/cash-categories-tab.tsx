import { AlertTriangleIcon } from "@/components/layout/icons";
import { buttonClasses } from "@/components/ui/button";
import { PendingModalLink } from "@/components/ui/url-modal-feedback";
import { formatMonthYear } from "@/lib/format";
import { cashTypeLabels } from "../labels";
import type { CashCategory } from "../queries";
import type { CashTransactionType } from "../schema";
import { keuanganHref } from "./cash-links";
import { PlusIcon } from "./icons";

const typeOrder: CashTransactionType[] = ["kas_rutin", "income", "expense"];

const categorySectionTitles: Record<CashTransactionType, string> = {
  kas_rutin: "Kategori Kas Rutin",
  income: "Kategori Pemasukan Lainnya",
  expense: "Kategori Pengeluaran",
};

export function CashCategoriesTab({
  categories,
  canAdd,
  canEdit,
  canArchive,
}: {
  categories: CashCategory[];
  canAdd: boolean;
  canEdit: boolean;
  canArchive: boolean;
}) {
  const archivedCategories = categories.filter(
    (category) => category.archivedAt != null,
  );

  return (
    <div className="space-y-5">
      <h2 className="sr-only">Kategori Kas</h2>
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <p className="text-sm text-neutral-600">
          Kategori nonaktif tidak muncul saat mencatat transaksi baru, tetapi
          tetap terbaca di transaksi lama.
        </p>
        {canAdd && (
          <PendingModalLink
            href={keuanganHref({ tab: "kategori", aksi: "kategori-tambah" })}
            className={buttonClasses("primary", "w-full shrink-0 sm:w-auto print:hidden")}
            scroll={false}
            loadingTitle="Tambah Kategori"
            closeHref={keuanganHref({ tab: "kategori" })}
          >
            <PlusIcon className="size-4" />
            Tambah Kategori
          </PendingModalLink>
        )}
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {typeOrder.map((type) => {
          const activeItems = categories.filter(
            (category) =>
              category.type === type && category.archivedAt == null,
          );

          return (
            <section
              key={type}
              className="rounded-md border border-neutral-200 bg-white p-4"
            >
              <h3 className="mb-3 font-bold text-neutral-900">
                {categorySectionTitles[type]}
              </h3>
              {activeItems.length === 0 ? (
                <p className="py-2 text-sm text-neutral-600">
                  Belum ada kategori aktif.
                </p>
              ) : (
                <ul className="divide-y divide-neutral-200">
                  {activeItems.map((category) => (
                    <li
                      key={category.id}
                      className="flex items-center justify-between gap-2 py-2.5"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium wrap-anywhere text-neutral-900">
                          {category.name}
                        </p>
                        {category.type === "kas_rutin" && (
                          <p className="text-xs text-neutral-500 wrap-anywhere">
                            {category.metadata.duesStartMonth
                              ? `Mulai ditagih ${formatMonthYear(category.metadata.duesStartMonth)}`
                              : "Mulai ikut setoran pertama"}
                          </p>
                        )}
                      </div>
                      <span className="flex shrink-0 items-center gap-2">
                        {canEdit && (
                          <PendingModalLink
                            href={keuanganHref({
                              tab: "kategori",
                              aksi: "kategori-ubah",
                              id: category.id,
                            })}
                            className="inline-flex min-h-11 items-center px-2 text-xs font-semibold text-brand-700 hover:underline print:hidden"
                            aria-label={`Ubah kategori ${category.name}`}
                            scroll={false}
                            prefetch={false}
                            loadingTitle="Ubah Kategori"
                            closeHref={keuanganHref({ tab: "kategori" })}
                          >
                            Ubah
                          </PendingModalLink>
                        )}
                        {canArchive ? (
                          <PendingModalLink
                            href={keuanganHref({
                              tab: "kategori",
                              aksi: "kategori-arsip",
                              id: category.id,
                            })}
                            className="inline-flex min-h-11 items-center rounded-full bg-success-bg px-2.5 text-xs font-semibold text-success transition-colors hover:bg-success/15 print:hidden"
                            aria-label={`Arsipkan kategori ${category.name}`}
                            title="Klik untuk mengarsipkan kategori"
                            scroll={false}
                            prefetch={false}
                            loadingTitle="Arsipkan Kategori"
                            closeHref={keuanganHref({ tab: "kategori" })}
                          >
                            Aktif
                          </PendingModalLink>
                        ) : (
                          <span className="inline-flex min-h-11 items-center rounded-full bg-success-bg px-2.5 text-xs font-semibold text-success">
                            Aktif
                          </span>
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          );
        })}
      </div>

      {archivedCategories.length > 0 && (
        <section className="rounded-md border border-neutral-200 bg-neutral-100 p-4">
          <h3 className="mb-2 text-sm font-bold text-neutral-800">
            Kategori Nonaktif
          </h3>
          <ul className="divide-y divide-neutral-200">
            {archivedCategories.map((category) => (
              <li
                key={category.id}
                className="flex flex-col gap-1 py-2 text-sm sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <p className="wrap-anywhere text-neutral-600">
                    {category.name} ({cashTypeLabels[category.type]})
                  </p>
                  {category.type === "kas_rutin" && (
                    <p className="text-xs text-neutral-500 wrap-anywhere">
                      {category.metadata.duesStartMonth
                        ? `Mulai ditagih ${formatMonthYear(category.metadata.duesStartMonth)}`
                        : "Mulai ikut setoran pertama"}
                    </p>
                  )}
                  {category.archiveReason && (
                    <p className="text-xs text-neutral-500 wrap-anywhere">
                      Alasan: {category.archiveReason}
                    </p>
                  )}
                </div>
                <span className="inline-flex shrink-0 items-center gap-1 self-start rounded-full bg-neutral-200 px-2.5 py-1 text-xs font-semibold text-neutral-700 sm:self-auto">
                  <AlertTriangleIcon className="size-3.5" />
                  Diarsipkan
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
