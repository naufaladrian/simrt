import Link from "next/link";
import { buttonClasses } from "./button";

export function Pagination({ page, previous, next }: {
  page: number;
  previous: string;
  next: string | null;
}) {
  if (page === 1 && !next) return null;
  return (
    <nav aria-label="Halaman daftar" className="flex flex-wrap items-center justify-center gap-2 text-sm print:hidden">
      {page > 1 && <Link prefetch={false} href={previous} className={buttonClasses("secondary")}>Sebelumnya</Link>}
      <span aria-current="page">Halaman {page}</span>
      {next && <Link prefetch={false} href={next} className={buttonClasses("secondary")}>Berikutnya</Link>}
    </nav>
  );
}
