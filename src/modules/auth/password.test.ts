import { describe, expect, it } from "vitest";
import { hashPassword, verifyPassword } from "./password";

describe("kata sandi", () => {
  it("menerima kata sandi yang benar", async () => {
    const hash = await hashPassword("KataSandi123");

    await expect(verifyPassword(hash, "KataSandi123")).resolves.toBe(true);
  });

  it("menolak kata sandi yang salah", async () => {
    const hash = await hashPassword("KataSandi123");

    await expect(verifyPassword(hash, "SalahSekali123")).resolves.toBe(false);
  });

  it("menghasilkan hash berbeda pada setiap pemanggilan", async () => {
    const first = await hashPassword("KataSandi123");
    const second = await hashPassword("KataSandi123");

    expect(first).not.toBe(second);
    await expect(verifyPassword(first, "KataSandi123")).resolves.toBe(true);
    await expect(verifyPassword(second, "KataSandi123")).resolves.toBe(true);
  });

  it("menolak hash yang tidak valid tanpa melempar error", async () => {
    await expect(verifyPassword("bukan-hash-argon2", "KataSandi123")).resolves.toBe(
      false,
    );
  });
});
