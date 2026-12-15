import { afterEach, describe, expect, it } from "vitest";
import { requireTestDatabase } from "./db";

const envNames = [
  "TEST_DATABASE_URL",
  "DATABASE_URL",
  "DATABASE_URL_UNPOOLED",
  "SKIP_DB_TESTS",
] as const;

type EnvName = (typeof envNames)[number];

const originalEnv = new Map<EnvName, string | undefined>(
  envNames.map((name) => [name, process.env[name]]),
);

function setEnv(values: Partial<Record<EnvName, string | undefined>>): void {
  for (const name of envNames) {
    const value = values[name];

    if (value === undefined) {
      delete process.env[name];
    } else {
      process.env[name] = value;
    }
  }
}

afterEach(() => {
  for (const [name, value] of originalEnv) {
    if (value === undefined) {
      delete process.env[name];
    } else {
      process.env[name] = value;
    }
  }
});

describe("requireTestDatabase", () => {
  it("melempar error bila TEST_DATABASE_URL kosong", () => {
    setEnv({});

    expect(() => requireTestDatabase()).toThrow(/TEST_DATABASE_URL wajib diisi/);
  });

  it("tidak memakai DATABASE_URL sebagai pengganti", () => {
    setEnv({ DATABASE_URL: "postgresql://user:password@localhost:5432/simrt" });

    expect(() => requireTestDatabase()).toThrow(/TEST_DATABASE_URL wajib diisi/);
  });

  it("melempar error bila TEST_DATABASE_URL sama dengan DATABASE_URL", () => {
    const url = "postgresql://user:password@localhost:5432/simrt";

    setEnv({ TEST_DATABASE_URL: url, DATABASE_URL: url });

    expect(() => requireTestDatabase()).toThrow(/tidak boleh sama/);
  });

  it("melempar error bila TEST_DATABASE_URL sama dengan DATABASE_URL_UNPOOLED", () => {
    const url = "postgresql://user:password@localhost:5432/simrt";

    setEnv({ TEST_DATABASE_URL: url, DATABASE_URL_UNPOOLED: url });

    expect(() => requireTestDatabase()).toThrow(/tidak boleh sama/);
  });

  it("membandingkan URL setelah trim", () => {
    const url = "postgresql://user:password@localhost:5432/simrt";

    setEnv({
      TEST_DATABASE_URL: `  ${url}  `,
      DATABASE_URL: url,
    });

    expect(() => requireTestDatabase()).toThrow(/tidak boleh sama/);
  });

  it("mengembalikan URL uji yang valid", () => {
    const url = "postgresql://user:password@localhost:5432/simrt_test";

    setEnv({
      TEST_DATABASE_URL: ` ${url} `,
      DATABASE_URL: "postgresql://user:password@localhost:5432/simrt",
    });

    expect(requireTestDatabase()).toBe(url);
  });

  it("mengembalikan null bila SKIP_DB_TESTS=1 dan URL kosong", () => {
    setEnv({ SKIP_DB_TESTS: "1" });

    expect(requireTestDatabase()).toBeNull();
  });

  it("mengembalikan null bila SKIP_DB_TESTS=1 meski URL tersedia", () => {
    setEnv({
      SKIP_DB_TESTS: "1",
      TEST_DATABASE_URL: "postgresql://user:password@localhost:5432/simrt_test",
    });

    expect(requireTestDatabase()).toBeNull();
  });
});
