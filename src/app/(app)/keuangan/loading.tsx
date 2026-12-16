import { PageHeader } from "@/components/layout/page-header";

export default function KeuanganLoading() {
  return (
    <div className="space-y-5">
      <PageHeader title="Keuangan" description="Memuat buku kas…" />
      <p
        role="status"
        className="rounded-md border border-neutral-200 bg-white p-4 text-sm text-neutral-600"
      >
        Memuat data keuangan…
      </p>
      <div
        aria-hidden="true"
        className="grid grid-cols-2 gap-3 lg:grid-cols-4"
      >
        {Array.from({ length: 4 }, (_, index) => (
          <div
            key={index}
            className="h-24 rounded-md border border-neutral-200 bg-white motion-safe:animate-pulse"
          />
        ))}
      </div>
      <div
        aria-hidden="true"
        className="h-11 rounded-md bg-neutral-100 motion-safe:animate-pulse"
      />
      <div
        aria-hidden="true"
        className="h-40 rounded-md border border-neutral-200 bg-white motion-safe:animate-pulse"
      />
    </div>
  );
}
