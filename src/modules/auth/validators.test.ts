import { describe, expect, it } from "vitest";
import { normalizeUsername, usernameSchema } from "./validators";

describe("usernameSchema", () => {
  it("menormalkan spasi dan huruf besar", () => {
    expect(usernameSchema.parse("  Budi.Santoso_01  ")).toBe(
      "budi.santoso_01",
    );
  });

  it("menerima huruf, angka, titik, garis bawah, dan strip", () => {
    expect(usernameSchema.safeParse("rt.01-rw_02").success).toBe(true);
  });

  it.each([
    "",
    "   ",
    "budi santoso",
    "budi@contoh.id",
    "budi/santoso",
    "ñama",
    "a".repeat(31),
  ])("menolak username %j", (value) => {
    expect(usernameSchema.safeParse(value).success).toBe(false);
  });
});

describe("normalizeUsername", () => {
  it("mengembalikan username yang sudah dinormalkan", () => {
    expect(normalizeUsername("  ADMIN.RT-01  ")).toBe("admin.rt-01");
  });

  it("mengembalikan null untuk nilai yang bukan username valid", () => {
    expect(normalizeUsername(undefined)).toBeNull();
    expect(normalizeUsername(123)).toBeNull();
    expect(normalizeUsername("dua kata")).toBeNull();
    expect(normalizeUsername("a".repeat(31))).toBeNull();
  });
});
