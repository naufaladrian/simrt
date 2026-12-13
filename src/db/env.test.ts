import { afterEach, describe, expect, it, vi } from "vitest";
import { parseDatabaseEnv } from "../lib/env";

const databaseUrl = "postgresql://user:password@app.example.com/simrt";
const unpooledUrl = "postgresql://user:password@direct.example.com/simrt";

const originalEnv = {
  DATABASE_URL: process.env.DATABASE_URL,
  DATABASE_URL_UNPOOLED: process.env.DATABASE_URL_UNPOOLED,
  DATABASE_POOL_MAX: process.env.DATABASE_POOL_MAX,
};

async function importEnvWith(values: Record<string, string | undefined>) {
  vi.resetModules();

  for (const [name, value] of Object.entries(values)) {
    if (value === undefined) {
      delete process.env[name];
    } else {
      process.env[name] = value;
    }
  }

  return import("../lib/env");
}

afterEach(() => {
  for (const [name, value] of Object.entries(originalEnv)) {
    if (value === undefined) {
      delete process.env[name];
    } else {
      process.env[name] = value;
    }
  }
  vi.resetModules();
});

describe("parseDatabaseEnv", () => {
  it("menerima DATABASE_URL tanpa DATABASE_URL_UNPOOLED", () => {
    const parsed = parseDatabaseEnv({ DATABASE_URL: databaseUrl });

    expect(parsed.DATABASE_URL).toBe(databaseUrl);
    expect(parsed.DATABASE_URL_UNPOOLED).toBeUndefined();
    expect(parsed.DATABASE_POOL_MAX).toBeUndefined();
  });

  it("menerima URL dan DATABASE_POOL_MAX yang valid", () => {
    const parsed = parseDatabaseEnv({
      DATABASE_URL: databaseUrl,
      DATABASE_URL_UNPOOLED: unpooledUrl,
      DATABASE_POOL_MAX: "7",
    });

    expect(parsed.DATABASE_URL_UNPOOLED).toBe(unpooledUrl);
    expect(parsed.DATABASE_POOL_MAX).toBe(7);
  });

  it("memperlakukan DATABASE_URL_UNPOOLED kosong sebagai tidak diisi", () => {
    const parsed = parseDatabaseEnv({
      DATABASE_URL: databaseUrl,
      DATABASE_URL_UNPOOLED: "",
    });

    expect(parsed.DATABASE_URL_UNPOOLED).toBeUndefined();
  });

  it("memperlakukan DATABASE_POOL_MAX kosong sebagai tidak diisi", () => {
    const parsed = parseDatabaseEnv({
      DATABASE_URL: databaseUrl,
      DATABASE_POOL_MAX: "",
    });

    expect(parsed.DATABASE_POOL_MAX).toBeUndefined();
  });

  it.each(["0", "abc", "-1", "1.5"])(
    "menolak DATABASE_POOL_MAX %s",
    (value) => {
      expect(() =>
        parseDatabaseEnv({
          DATABASE_URL: databaseUrl,
          DATABASE_POOL_MAX: value,
        }),
      ).toThrow(/DATABASE_POOL_MAX/);
    },
  );

  it("menolak URL tidak valid tanpa mencetak nilainya", () => {
    const invalidUrl = "mysql://rahasia:password@localhost/simrt";

    let message = "";
    try {
      parseDatabaseEnv({ DATABASE_URL: invalidUrl });
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }

    expect(message).toMatch(/DATABASE_URL/);
    expect(message).not.toContain(invalidUrl);
    expect(message).not.toContain("rahasia");
  });

  it("menolak DATABASE_URL_UNPOOLED tidak valid tanpa mencetak nilainya", () => {
    const invalidUrl = "mysql://rahasia:password@localhost/simrt";

    let message = "";
    try {
      parseDatabaseEnv({
        DATABASE_URL: databaseUrl,
        DATABASE_URL_UNPOOLED: invalidUrl,
      });
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }

    expect(message).toMatch(/DATABASE_URL_UNPOOLED/);
    expect(message).not.toContain(invalidUrl);
    expect(message).not.toContain("rahasia");
  });
});

describe("getUnpooledDatabaseUrl", () => {
  it("jatuh ke DATABASE_URL saat DATABASE_URL_UNPOOLED kosong", async () => {
    const envModule = await importEnvWith({
      DATABASE_URL: databaseUrl,
      DATABASE_URL_UNPOOLED: "",
    });

    expect(envModule.getUnpooledDatabaseUrl()).toBe(databaseUrl);
  });

  it("memakai DATABASE_URL_UNPOOLED bila diisi", async () => {
    const envModule = await importEnvWith({
      DATABASE_URL: databaseUrl,
      DATABASE_URL_UNPOOLED: unpooledUrl,
    });

    expect(envModule.getUnpooledDatabaseUrl()).toBe(unpooledUrl);
  });
});

describe("getDatabasePoolMax", () => {
  it("mengembalikan angka untuk nilai yang valid", async () => {
    const envModule = await importEnvWith({
      DATABASE_URL: databaseUrl,
      DATABASE_POOL_MAX: "9",
    });

    expect(envModule.getDatabasePoolMax()).toBe(9);
  });

  it("mengembalikan undefined untuk nilai kosong", async () => {
    const envModule = await importEnvWith({
      DATABASE_URL: databaseUrl,
      DATABASE_POOL_MAX: "",
    });

    expect(envModule.getDatabasePoolMax()).toBeUndefined();
  });
});
