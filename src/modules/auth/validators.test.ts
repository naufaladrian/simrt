import { describe, expect, it } from "vitest";
import { normalizeUsername, rolePermissionSchema, usernameSchema } from "./validators";

describe("rolePermissionSchema", () => {
  it("hanya menerima izin kredensial untuk pengaturan", () => {
    expect(rolePermissionSchema.safeParse({ module: "pengaturan", action: "kelolaKredensial" }).success).toBe(true);
    expect(rolePermissionSchema.safeParse({ module: "warga", action: "kelolaKredensial" }).success).toBe(false);
    expect(rolePermissionSchema.safeParse({ module: "keuangan", action: "kelolaKredensial" }).success).toBe(false);
    expect(rolePermissionSchema.safeParse({ module: "warga", action: "lihatSensitif" }).success).toBe(true);
    expect(rolePermissionSchema.safeParse({ module: "pengaturan", action: "lihatSensitif" }).success).toBe(false);
  });
});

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
