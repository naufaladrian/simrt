export type ActionFieldErrors = Record<string, string[]>;

export type ActionResult<T> =
  | { ok: true; data: T }
  | {
      ok: false;
      error: string;
      code?: string;
      fieldErrors?: ActionFieldErrors;
    };

export class DomainError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "DomainError";
    this.code = code;
  }
}

export function mapDomainError(error: unknown) {
  if (error instanceof DomainError) {
    return { error: error.message, code: error.code };
  }

  return null;
}

export function databaseErrorValue(
  error: unknown,
  property: "code" | "constraint",
): string | undefined {
  let current: unknown = error;

  for (let depth = 0; depth < 5; depth += 1) {
    if (typeof current !== "object" || current === null) {
      return undefined;
    }

    const value = (current as Record<string, unknown>)[property];
    if (typeof value === "string") {
      return value;
    }

    current = (current as { cause?: unknown }).cause;
  }

  return undefined;
}

/**
 * Mengembalikan nama constraint hanya untuk pelanggaran unik (23505), agar
 * pemanggil dapat membedakan bentrok slug, username, dan constraint lain.
 */
export function uniqueViolationConstraint(error: unknown): string | null {
  if (databaseErrorValue(error, "code") !== "23505") {
    return null;
  }

  return databaseErrorValue(error, "constraint") ?? null;
}
