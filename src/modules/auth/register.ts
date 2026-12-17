import "server-only";

import { randomInt } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb, type Database } from "@/db";
import { groupScoped, scoped } from "@/lib/scope";
import { insertSession } from "@/lib/session";
import { getDefaultRoles } from "./default-roles";
import { hashPassword } from "./password";
import {
  auditLogs,
  groups,
  groupType,
  ORGANIZATION_SLUG_UNIQUE_CONSTRAINT,
  organizations,
  rolePermissions,
  roles,
  USER_USERNAME_UNIQUE_CONSTRAINT,
  users,
} from "./schema";
import { generateUniqueSlug, SlugGenerationError } from "./slug";
import { passwordSchema, usernameSchema } from "./validators";

const optionalText = (max: number, message: string) =>
  z
    .string()
    .trim()
    .max(max, message)
    .optional()
    .transform((value) => (value === "" ? undefined : value));

const MAX_SLUG_ATTEMPTS = 10;
const SLUG_CONFLICT_MESSAGE =
  "Alamat halaman untuk RT ini sudah dipakai. Coba nama lain.";
const SLUG_SUFFIX_ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789";

// Kunci advisory lock transaksi PostgreSQL untuk menyerialkan pendaftaran
// organisasi pertama lintas koneksi. Lock otomatis dilepas saat commit/rollback.
const REGISTRATION_ADVISORY_LOCK_KEY = 7263549081234567;
export const REGISTRATION_CLOSED_MESSAGE =
  "RT sudah terdaftar. Silakan masuk dengan akun pengurus.";

function randomSlugSuffix(): string {
  return Array.from(
    { length: 4 },
    () => SLUG_SUFFIX_ALPHABET[randomInt(SLUG_SUFFIX_ALPHABET.length)],
  ).join("");
}

export const registerOrganizationSchema = z.object({
  orgName: z
    .string()
    .trim()
    .min(1, "Nama RT/RW wajib diisi.")
    .max(120, "Nama RT/RW terlalu panjang."),
  rt: z
    .string()
    .trim()
    .min(1, "Nomor RT wajib diisi.")
    .max(10, "Nomor RT terlalu panjang."),
  rw: z
    .string()
    .trim()
    .min(1, "Nomor RW wajib diisi.")
    .max(10, "Nomor RW terlalu panjang."),
  kelurahan: optionalText(120, "Nama kelurahan terlalu panjang."),
  kecamatan: optionalText(120, "Nama kecamatan terlalu panjang."),
  kota: optionalText(120, "Nama kota terlalu panjang."),
  groupType: z.enum(groupType.enumValues, { error: "Kelompok tidak valid." }).default("bapak"),
  admin: z.object({
    name: z
      .string()
      .trim()
      .min(1, "Nama admin wajib diisi.")
      .max(120, "Nama admin terlalu panjang."),
    username: usernameSchema,
    password: passwordSchema,
  }),
});

export type RegisterOrganizationInput = z.input<
  typeof registerOrganizationSchema
>;

export type RegisterOrganizationResult =
  | {
      ok: true;
      data: {
        orgId: string;
        slug: string;
        adminUserId: string;
        sessionToken: string;
        sessionExpiresAt: Date;
      };
    }
  | {
      ok: false;
      error: string;
      code:
        | "VALIDATION"
        | "USERNAME_TAKEN"
        | "SLUG_CONFLICT"
        | "REGISTRATION_CLOSED"
        | "INTERNAL";
    };

class UsernameTakenError extends Error {
  constructor() {
    super("Username sudah digunakan");
    this.name = "UsernameTakenError";
  }
}

class RegistrationClosedError extends Error {
  constructor() {
    super("Pendaftaran organisasi sudah ditutup");
    this.name = "RegistrationClosedError";
  }
}

function databaseErrorValue(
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

function databaseErrorCode(error: unknown): string | undefined {
  return databaseErrorValue(error, "code");
}

/**
 * Mengembalikan nama constraint hanya untuk pelanggaran unik (23505), agar
 * pemanggil dapat membedakan bentrok slug, username, dan constraint lain.
 */
function uniqueViolationConstraint(error: unknown): string | null {
  if (databaseErrorCode(error) !== "23505") {
    return null;
  }

  return databaseErrorValue(error, "constraint") ?? null;
}

function registrationFailure(error: unknown): RegisterOrganizationResult {
  const code = databaseErrorCode(error);
  const errorName = error instanceof Error ? error.name : "UnknownError";

  console.error(
    "registerOrganization gagal:",
    code ? `${errorName} (${code})` : errorName,
  );

  return {
    ok: false,
    error: "Pendaftaran gagal. Coba lagi.",
    code: "INTERNAL",
  };
}

/**
 * Membuat organisasi RT, kelompok dan peran bawaan, izin peran,
 * akun Super Admin, audit log, dan sesi dalam satu transaksi.
 */
export async function registerOrganization(
  input: unknown,
  database?: Database,
): Promise<RegisterOrganizationResult> {
  const parsed = registerOrganizationSchema.safeParse(input);

  if (!parsed.success) {
    return {
      ok: false,
      error: "Data pendaftaran tidak valid.",
      code: "VALIDATION",
    };
  }

  const data = parsed.data;
  const passwordHash = await hashPassword(data.admin.password);
  const db = database ?? getDb();

  // Ulangi bentrok slug akibat dua pendaftaran bersamaan. Setelah bentrokan
  // pertama, tambahkan akhiran acak agar peluang bentrok berikutnya kecil.
  for (let attempt = 0; attempt < MAX_SLUG_ATTEMPTS; attempt += 1) {
    const orgNameForSlug =
      attempt === 0
        ? data.orgName
        : `${data.orgName} ${randomSlugSuffix()}`;

    try {
      const created = await db.transaction(async (tx) => {
        // Serialkan pemeriksaan organisasi pertama lintas koneksi. Di level
        // READ COMMITTED, SELECT setelah lock menunggu melihat transaksi
        // pendaftar sebelumnya yang sudah commit.
        await tx.execute(
          sql`select pg_advisory_xact_lock(${REGISTRATION_ADVISORY_LOCK_KEY}::bigint)`,
        );

        const [existingOrganization] = await tx
          .select({ id: organizations.id })
          .from(organizations)
          .limit(1);

        if (existingOrganization) {
          throw new RegistrationClosedError();
        }

        const [existingUser] = await tx
          .select({ id: users.id })
          .from(users)
          .where(eq(users.username, data.admin.username))
          .limit(1);

        if (existingUser) {
          throw new UsernameTakenError();
        }

        const slug = await generateUniqueSlug(
          tx,
          orgNameForSlug,
          data.rt,
          data.rw,
        );

        const [org] = await tx
          .insert(organizations)
          .values({
            name: data.orgName,
            slug,
            rt: data.rt,
            rw: data.rw,
            kelurahanDesa: data.kelurahan,
            kecamatan: data.kecamatan,
            kotaKabupaten: data.kota,
          })
          .returning({ id: organizations.id });

        const orgScope = scoped(org.id);
        const groupRows = await tx.insert(groups).values([
          orgScope.values(groups, { type: "bapak" as const, name: "Bapak-bapak" }),
          orgScope.values(groups, { type: "ibu" as const, name: "Ibu-ibu" }),
        ]).returning({ id: groups.id, type: groups.type });

        const defaultRoles = getDefaultRoles();
        const permissionsByRole = new Map(
          defaultRoles.map((role) => [role.name, role.permissions]),
        );

        const roleRows = await tx
          .insert(roles)
          .values(
            groupRows.flatMap((group) =>
              defaultRoles.map((role) =>
                groupScoped(org.id, group.id).values(roles, {
                  name: role.name,
                  isDefaultAdmin: role.isDefaultAdmin,
                }),
              ),
            ),
          )
          .returning({
            id: roles.id,
            groupId: roles.groupId,
            name: roles.name,
            isDefaultAdmin: roles.isDefaultAdmin,
          });

        await tx.insert(rolePermissions).values(
          roleRows.flatMap((role) => {
            const permissions = permissionsByRole.get(role.name);
            if (!permissions) {
              throw new Error("Izin peran bawaan tidak ditemukan.");
            }

            return permissions.map((permission) =>
              groupScoped(org.id, role.groupId).values(rolePermissions, {
                roleId: role.id,
                module: permission.module,
                action: permission.action,
              }),
            );
          }),
        );

        const adminGroup = groupRows.find((group) => group.type === data.groupType);
        const adminRole = roleRows.find(
          (role) => role.groupId === adminGroup?.id && role.isDefaultAdmin,
        );

        if (!adminRole) {
          throw new Error("Peran Super Admin tidak ditemukan.");
        }

        const [adminUser] = await tx
          .insert(users)
          .values(
            groupScoped(org.id, adminRole.groupId).values(users, {
              roleId: adminRole.id,
              username: data.admin.username,
              passwordHash,
              name: data.admin.name,
            }),
          )
          .returning({ id: users.id });

        await tx.insert(auditLogs).values(
          orgScope.values(auditLogs, {
            userId: adminUser.id,
            action: "org.registered",
            module: "auth",
            entityType: "organization",
            entityId: org.id,
            metadata: { slug },
          }),
        );

        const session = await insertSession(tx, adminUser.id, org.id);

        return {
          orgId: org.id,
          slug,
          adminUserId: adminUser.id,
          sessionToken: session.token,
          sessionExpiresAt: session.expiresAt,
        };
      });

      return { ok: true, data: created };
    } catch (error) {
      if (error instanceof RegistrationClosedError) {
        return {
          ok: false,
          error: REGISTRATION_CLOSED_MESSAGE,
          code: "REGISTRATION_CLOSED",
        };
      }

      if (error instanceof UsernameTakenError) {
        return {
          ok: false,
          error: "Username sudah digunakan",
          code: "USERNAME_TAKEN",
        };
      }

      if (error instanceof SlugGenerationError) {
        if (attempt === MAX_SLUG_ATTEMPTS - 1) {
          return {
            ok: false,
            error: error.message,
            code: "SLUG_CONFLICT",
          };
        }

        continue;
      }

      const constraint = uniqueViolationConstraint(error);

      if (constraint === USER_USERNAME_UNIQUE_CONSTRAINT) {
        return {
          ok: false,
          error: "Username sudah digunakan",
          code: "USERNAME_TAKEN",
        };
      }

      if (constraint === ORGANIZATION_SLUG_UNIQUE_CONSTRAINT) {
        if (attempt === MAX_SLUG_ATTEMPTS - 1) {
          return {
            ok: false,
            error: SLUG_CONFLICT_MESSAGE,
            code: "SLUG_CONFLICT",
          };
        }

        continue;
      }

      // Constraint unik lain (dan error non-unik) tidak boleh dianggap bentrok
      // slug atau username; semuanya menjadi kegagalan internal.
      return registrationFailure(error);
    }
  }

  return {
    ok: false,
    error: SLUG_CONFLICT_MESSAGE,
    code: "SLUG_CONFLICT",
  };
}
