import "server-only";

import { eq } from "drizzle-orm";
import type { DbTransaction } from "@/db";
import { organizations } from "./schema";

// Slug yang tidak boleh dipakai agar tidak bertabrakan dengan rute aplikasi.
export const RESERVED_SLUGS: ReadonlySet<string> = new Set([
  "masuk",
  "daftar",
  "api",
  "admin",
  "app",
  "beranda",
  "warga",
  "keuangan",
  "kegiatan",
  "dokumentasi",
  "struktur",
  "pengaturan",
  "publik",
  "static",
  "public",
  "assets",
  "_next",
  "login",
  "register",
  "www",
]);

const MAX_SLUG_ATTEMPTS = 20;

export class SlugGenerationError extends Error {
  constructor() {
    super("Tidak dapat membuat alamat halaman unik. Coba nama lain.");
    this.name = "SlugGenerationError";
  }
}

/**
 * Mengubah teks menjadi slug: huruf kecil, hanya a-z0-9 dan strip, tanpa strip
 * ganda atau strip di awal/akhir.
 */
export function slugify(text: string): string {
  return text
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

async function slugExists(
  tx: DbTransaction,
  slug: string,
): Promise<boolean> {
  const [row] = await tx
    .select({ id: organizations.id })
    .from(organizations)
    .where(eq(organizations.slug, slug))
    .limit(1);

  return Boolean(row);
}

/**
 * Menghasilkan slug unik untuk organisasi baru. Dasar slug diambil dari nama;
 * bila kosong, dipakai gabungan nomor RT dan RW. Reserved slug atau slug yang
 * sudah dipakai diberi akhiran -2, -3, dan seterusnya.
 */
export async function generateUniqueSlug(
  tx: DbTransaction,
  nama: string,
  rt: string,
  rw: string,
): Promise<string> {
  const base =
    slugify(nama) || slugify(`rt ${rt} rw ${rw}`) || "rt";

  for (let attempt = 0; attempt < MAX_SLUG_ATTEMPTS; attempt += 1) {
    const candidate = attempt === 0 ? base : `${base}-${attempt + 1}`;

    if (RESERVED_SLUGS.has(candidate)) {
      continue;
    }

    if (!(await slugExists(tx, candidate))) {
      return candidate;
    }
  }

  throw new SlugGenerationError();
}
