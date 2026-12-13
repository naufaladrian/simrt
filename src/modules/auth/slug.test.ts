import { describe, expect, it } from "vitest";
import { RESERVED_SLUGS, slugify } from "./slug";

const VALID_SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

describe("slugify", () => {
  it("membuat huruf kecil dan hanya a-z0-9-strip", () => {
    expect(slugify("RT Melati 05 / RW 03")).toBe("rt-melati-05-rw-03");
    expect(slugify("  Cempaka__Putih!! ")).toBe("cempaka-putih");
    expect(slugify("Café RT")).toBe("cafe-rt");
  });

  it("tidak menyisakan strip ganda atau di ujung", () => {
    const slug = slugify("---RT  Uji---");

    expect(slug).toBe("rt-uji");
    expect(slug).toMatch(VALID_SLUG);
  });

  it("mengembalikan string kosong bila tidak ada huruf atau angka", () => {
    expect(slugify("!!!")).toBe("");
  });
});

describe("RESERVED_SLUGS", () => {
  it("memuat daftar minimal yang diwajibkan", () => {
    const required = [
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
    ];

    for (const slug of required) {
      expect(RESERVED_SLUGS.has(slug)).toBe(true);
    }
  });
});
