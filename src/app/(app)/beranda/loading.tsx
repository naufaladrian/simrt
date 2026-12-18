import { PageHeader } from "@/components/layout/page-header";

export default function BerandaLoading() {
  return (
    <div className="space-y-5">
      <PageHeader title="Beranda" description="Memuat ringkasan kelompok…" />
      <p
        role="status"
        className="rounded-md border border-neutral-200 bg-white p-4 text-sm text-neutral-600"
      >
        Memuat ringkasan beranda…
      </p>
      <div
        aria-hidden="true"
        className="grid grid-cols-2 gap-3 lg:grid-cols-4"
      >
        {Array.from({ length: 4 }, (_, index) => (
          <div
            key={index}
            className="h-24 rounded-lg border border-neutral-200 bg-white motion-safe:animate-pulse"
          />
        ))}
      </div>
      <div
        aria-hidden="true"
        className="grid grid-cols-2 gap-3 lg:grid-cols-4"
      >
        {Array.from({ length: 4 }, (_, index) => (
          <div
            key={index}
            className="h-28 rounded-lg border border-neutral-200 bg-white motion-safe:animate-pulse"
          />
        ))}
      </div>
      <div
        aria-hidden="true"
        className="h-48 rounded-lg border border-neutral-200 bg-white motion-safe:animate-pulse"
      />
    </div>
  );
}
