import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { announcementPngFileName } from "./announcement-image";
import { AnnouncementPoster } from "./components/announcement-poster";

const organization = {
  name: "Paguyuban Warga RT 05",
  rt: "05",
  rw: "02",
  kelurahanDesa: "Sukamaju",
  kecamatan: "Cibeunying Kidul",
  kotaKabupaten: "Kota Bandung",
};

const poster = {
  organization,
  groupLabel: "Bapak-bapak",
  title: "Kerja Bakti Bersih Saluran Air",
  description: "Warga dimohon membawa peralatan kebersihan.",
  location: "Gang 1 sampai Gang 3",
  startsAt: new Date("2026-12-20T01:00:00Z"),
  endsAt: new Date("2026-12-20T03:30:00Z"),
};

describe("poster pengumuman kegiatan", () => {
  it("menampilkan identitas RT, kelompok, jadwal, lokasi, dan deskripsi", () => {
    const html = renderToStaticMarkup(
      createElement(AnnouncementPoster, poster),
    );

    expect(html).toContain("Paguyuban Warga RT 05");
    expect(html).toContain("RT 05 / RW 02");
    expect(html).toContain("Bapak-bapak");
    expect(html).toContain("Pengumuman");
    expect(html).toContain("Kerja Bakti Bersih Saluran Air");
    expect(html).toContain("20 Des 2026 · 08.00–10.30 WIB");
    expect(html).toContain("Lokasi: Gang 1 sampai Gang 3");
    expect(html).toContain("Warga dimohon membawa peralatan kebersihan.");
    expect(html).toContain(
      "Sukamaju, Cibeunying Kidul, Kota Bandung",
    );
  });

  it("membuat nama berkas PNG yang aman dari judul kegiatan", () => {
    expect(announcementPngFileName("Kerja Bakti: Bersih Saluran Air!")).toBe(
      "pengumuman-kerja-bakti-bersih-saluran-air.png",
    );
    expect(announcementPngFileName("  ")).toBe("pengumuman-kegiatan.png");
  });
});
