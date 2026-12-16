import { describe, expect, it } from "vitest";
import { archiveResidentSchema, residentFormSchema } from "./validators";

describe("validasi form warga", () => {
  it("menolak nama kosong setelah dirapikan", () => {
    expect(residentFormSchema.safeParse({ name: "  ", age: "7" }).success).toBe(false);
  });

  it.each([undefined, null, "", "  ", "1.5", 1.5, "-1", -1, 2_147_483_648])(
    "menolak umur %j",
    (age) => {
      const result = residentFormSchema.safeParse({ name: "Warga Uji", age });
      expect(result.success).toBe(false);
      if (!result.success) expect(result.error.issues[0].path).toEqual(["age"]);
    },
  );

  it.each(["0", 0])("menerima umur %j dan menormalkan alamat kosong", (age) => {
    expect(residentFormSchema.parse({ name: " Warga Uji ", age, address: "  " }))
      .toEqual({ name: "Warga Uji", age: 0, address: null });
  });

  it("menerima alamat yang tidak dikirim dan merapikan alamat yang diisi", () => {
    expect(residentFormSchema.parse({ name: "Warga Uji", age: "7" }).address).toBeNull();
    expect(residentFormSchema.parse({ name: "Warga Uji", age: "7", address: " Gang Uji " }).address)
      .toBe("Gang Uji");
  });

  it("mewajibkan alasan arsip", () => {
    expect(archiveResidentSchema.safeParse({
      id: "10000000-0000-4000-8000-000000000001",
      reason: "  ",
    }).success).toBe(false);
  });
});
