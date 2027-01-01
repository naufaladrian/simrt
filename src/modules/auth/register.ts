import "server-only";

import { randomInt } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb, type Database } from "@/db";
import { databaseErrorValue, DomainError, uniqueViolationConstraint } from "@/lib/errors";
import { organizationIdentitySchema } from "@/lib/organization";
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
import { generateUniqueSlug } from "./slug";
import { passwordSchema, usernameSchema } from "./validators";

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

export const registerOrganizationSchema = organizationIdentitySchema.extend({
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

function registrationFailure(error: unknown): RegisterOrganizationResult {
  const code = databaseErrorValue(error, "code");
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
          throw new DomainError("REGISTRATION_CLOSED", REGISTRATION_CLOSED_MESSAGE);
        }

        const [existingUser] = await tx
          .select({ id: users.id })
          .from(users)
          .where(eq(users.username, data.admin.username))
          .limit(1);

        if (existingUser) {
          throw new DomainError("USERNAME_TAKEN", "Username sudah digunakan");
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
      if (error instanceof DomainError && error.code === "REGISTRATION_CLOSED") {
        return {
          ok: false,
          error: REGISTRATION_CLOSED_MESSAGE,
          code: "REGISTRATION_CLOSED",
        };
      }

      if (error instanceof DomainError && error.code === "USERNAME_TAKEN") {
        return {
          ok: false,
          error: "Username sudah digunakan",
          code: "USERNAME_TAKEN",
        };
      }

      if (error instanceof DomainError && error.code === "SLUG_CONFLICT") {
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
