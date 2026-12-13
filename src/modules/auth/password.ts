import "server-only";

import { hash, verify, type Options } from "@node-rs/argon2";

// Parameter argon2id disimpan di satu tempat agar setiap hash baru konsisten.
// 2 adalah Algorithm.Argon2id; enum dari paket ini berbentuk ambient const enum
// sehingga nilainya tidak dapat diakses langsung saat isolatedModules aktif.
export const ARGON2ID_OPTIONS: Readonly<Options> = {
  algorithm: 2 as Options["algorithm"],
  memoryCost: 19_456, // 19 MiB
  timeCost: 2,
  parallelism: 1,
};

export async function hashPassword(plain: string): Promise<string> {
  return hash(plain, ARGON2ID_OPTIONS);
}

export async function verifyPassword(
  passwordHash: string,
  plain: string,
): Promise<boolean> {
  try {
    return await verify(passwordHash, plain, ARGON2ID_OPTIONS);
  } catch {
    return false;
  }
}
