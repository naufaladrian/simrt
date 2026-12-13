const MISSING_TEST_DATABASE_MESSAGE =
  "TEST_DATABASE_URL wajib diisi untuk test database. Set SKIP_DB_TESTS=1 hanya bila ingin melewati test database.";

const SAME_DATABASE_MESSAGE =
  "TEST_DATABASE_URL tidak boleh sama dengan DATABASE_URL atau DATABASE_URL_UNPOOLED. Gunakan database uji terpisah.";

/**
 * Mengembalikan URL database uji, atau null bila SKIP_DB_TESTS=1.
 * Tidak pernah memakai DATABASE_URL sebagai pengganti.
 */
export function requireTestDatabase(): string | null {
  const testDatabaseUrl = process.env.TEST_DATABASE_URL?.trim();
  const skipDbTests = process.env.SKIP_DB_TESTS === "1";

  if (!testDatabaseUrl) {
    if (skipDbTests) {
      return null;
    }

    throw new Error(MISSING_TEST_DATABASE_MESSAGE);
  }

  const applicationDatabaseUrl = process.env.DATABASE_URL?.trim();
  const unpooledDatabaseUrl = process.env.DATABASE_URL_UNPOOLED?.trim();

  if (
    testDatabaseUrl === applicationDatabaseUrl ||
    testDatabaseUrl === unpooledDatabaseUrl
  ) {
    throw new Error(SAME_DATABASE_MESSAGE);
  }

  return skipDbTests ? null : testDatabaseUrl;
}
