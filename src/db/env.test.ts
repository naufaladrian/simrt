import { describe, expect, it } from "vitest";
import { parseDatabaseEnv } from "../lib/env";

const validEnv = {
  DATABASE_URL: "postgresql://user:password@pooled.example.com/neondb",
  DATABASE_URL_UNPOOLED: "postgresql://user:password@direct.example.com/neondb",
};

describe("parseDatabaseEnv", () => {
  it("menerima dua URL PostgreSQL yang valid", () => {
    expect(parseDatabaseEnv(validEnv)).toEqual(validEnv);
  });

  it("menolak env yang tidak lengkap dengan pesan yang jelas", () => {
    expect(() =>
      parseDatabaseEnv({ DATABASE_URL: validEnv.DATABASE_URL }),
    ).toThrow(/DATABASE_URL_UNPOOLED/);
  });

  it("menolak URL yang bukan PostgreSQL", () => {
    expect(() =>
      parseDatabaseEnv({
        ...validEnv,
        DATABASE_URL: "mysql://user:password@localhost/neondb",
      }),
    ).toThrow(/DATABASE_URL/);
  });
});
