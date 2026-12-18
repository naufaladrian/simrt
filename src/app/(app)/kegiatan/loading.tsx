import { PageHeader } from "@/components/layout/page-header";

export default function KegiatanLoading() {
  return (
    <div className="space-y-5">
      <PageHeader title="Kegiatan" />
      <p
        role="status"
        className="rounded-md border border-neutral-200 bg-white p-4 text-sm text-neutral-600"
      >
        Memuat data kegiatan…
      </p>
    </div>
  );
}
