import "server-only";

import { and, eq, isNull } from "drizzle-orm";
import type { DbTransaction } from "@/db";
import { secureAction } from "@/lib/action";
import { can, loadPermissions } from "@/lib/permissions";
import { groupScoped } from "@/lib/scope";
import {
  assertNotLastSuperAdmin,
  isActiveSuperAdmin,
  LastSuperAdminError,
  revokeUser,
} from "./guards";
import { hashPassword } from "./password";
import {
  roles,
  USER_USERNAME_UNIQUE_CONSTRAINT,
  users,
  sessions,
} from "./schema";
import {
  changeGroupAccountRoleSchema,
  createGroupAccountSchema,
  disableGroupAccountSchema,
  normalizeUsername,
  type ChangeGroupAccountRoleInput,
  type CreateGroupAccountInput,
  type DisableGroupAccountInput,
  type ResetGroupAccountPasswordInput,
  type UpdateGroupAccountUsernameInput,
  resetGroupAccountPasswordSchema,
  updateGroupAccountUsernameSchema,
} from "./validators";

const USERNAME_TAKEN_MESSAGE = "Username sudah digunakan.";
const FORBIDDEN_MESSAGE =
  "Hanya Super Admin aktif yang dapat mengelola akun pengurus.";
const ACCOUNT_NOT_FOUND_MESSAGE = "Akun tidak ditemukan.";
const ROLE_NOT_FOUND_MESSAGE = "Peran tidak ditemukan atau sudah diarsipkan.";
const ALREADY_DISABLED_MESSAGE = "Akun sudah dinonaktifkan.";
const CREDENTIAL_FORBIDDEN_MESSAGE = "Anda tidak berwenang mengelola kredensial akun ini.";

class AccountManagementError extends Error {
  constructor(
    message: string,
    readonly code: string,
  ) {
    super(message);
    this.name = "AccountManagementError";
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

function uniqueViolationConstraint(error: unknown): string | null {
  if (databaseErrorValue(error, "code") !== "23505") {
    return null;
  }

  return databaseErrorValue(error, "constraint") ?? null;
}

function mapAccountManagementError(error: unknown): {
  error: string;
  code: string;
} | null {
  if (error instanceof AccountManagementError) {
    return { error: error.message, code: error.code };
  }

  if (error instanceof LastSuperAdminError) {
    return { error: error.message, code: error.code };
  }

  if (uniqueViolationConstraint(error) === USER_USERNAME_UNIQUE_CONSTRAINT) {
    return { error: USERNAME_TAKEN_MESSAGE, code: "USERNAME_TAKEN" };
  }

  return null;
}

async function requireSuperAdmin(
  db: Parameters<typeof isActiveSuperAdmin>[0],
  session: { user: { orgId: string; groupId: string; roleId: string } },
): Promise<void> {
  const allowed = await isActiveSuperAdmin(db, {
    orgId: session.user.orgId,
    groupId: session.user.groupId,
    roleId: session.user.roleId,
  });

  if (!allowed) {
    throw new AccountManagementError(FORBIDDEN_MESSAGE, "FORBIDDEN");
  }
}

export type CreatedGroupAccountData = {
  userId: string;
  username: string;
  name: string;
  groupId: string;
  roleId: string;
  roleName: string;
};

export const createGroupAccount = secureAction<
  CreateGroupAccountInput,
  CreatedGroupAccountData
>({
  kind: "write",
  module: "pengaturan",
  action: "tambah",
  schema: createGroupAccountSchema,
  mapError: mapAccountManagementError,
  audit: {
    action: "user.created",
    entityType: "user",
    entityId: (data) => data.userId,
    metadata: (data) => ({
      groupId: data.groupId,
      roleId: data.roleId,
      username: data.username,
    }),
  },
  handler: async ({ db, session, orgId, groupId, input }) => {
    await requireSuperAdmin(db, session);

    const scope = groupScoped(orgId, groupId);
    const [role] = await db
      .select({ id: roles.id, name: roles.name })
      .from(roles)
      .where(
        scope.where(
          roles,
          eq(roles.id, input.roleId),
          isNull(roles.archivedAt),
        ),
      )
      .limit(1)
      .for("update");

    if (!role) {
      throw new AccountManagementError(ROLE_NOT_FOUND_MESSAGE, "ROLE_NOT_FOUND");
    }

    const username = normalizeUsername(input.username);

    if (!username) {
      throw new AccountManagementError("Username tidak valid.", "VALIDATION");
    }

    const passwordHash = await hashPassword(input.password);
    const [created] = await db
      .insert(users)
      .values(
        scope.values(users, {
          roleId: role.id,
          username,
          passwordHash,
          name: input.name,
        }),
      )
      .returning({ id: users.id });

    return {
      userId: created.id,
      username,
      name: input.name,
      groupId,
      roleId: role.id,
      roleName: role.name,
    };
  },
});

export type ChangedGroupAccountRoleData = {
  userId: string;
  username: string;
  groupId: string;
  previousRoleId: string;
  roleId: string;
  roleName: string;
};

export const changeGroupAccountRole = secureAction<
  ChangeGroupAccountRoleInput,
  ChangedGroupAccountRoleData
>({
  kind: "write",
  module: "pengaturan",
  action: "ubah",
  schema: changeGroupAccountRoleSchema,
  mapError: mapAccountManagementError,
  audit: {
    action: "user.role.changed",
    entityType: "user",
    entityId: (data) => data.userId,
    metadata: (data) => ({
      groupId: data.groupId,
      username: data.username,
      previousRoleId: data.previousRoleId,
      roleId: data.roleId,
    }),
  },
  handler: async ({ db, session, orgId, groupId, input }) => {
    await requireSuperAdmin(db, session);

    const scope = groupScoped(orgId, groupId);
    const [account] = await db
      .select({
        id: users.id,
        username: users.username,
        roleId: users.roleId,
      })
      .from(users)
      .where(scope.where(users, eq(users.id, input.userId)))
      .limit(1);

    if (!account) {
      throw new AccountManagementError(ACCOUNT_NOT_FOUND_MESSAGE, "NOT_FOUND");
    }

    const [role] = await db
      .select({ id: roles.id, name: roles.name })
      .from(roles)
      .where(
        scope.where(
          roles,
          eq(roles.id, input.roleId),
          isNull(roles.archivedAt),
        ),
      )
      .limit(1)
      .for("update");

    if (!role) {
      throw new AccountManagementError(ROLE_NOT_FOUND_MESSAGE, "ROLE_NOT_FOUND");
    }

    const data = {
      userId: account.id,
      username: account.username,
      groupId,
      previousRoleId: account.roleId,
      roleId: role.id,
      roleName: role.name,
    };

    if (account.roleId === role.id) {
      return data;
    }

    await assertNotLastSuperAdmin(
      db as DbTransaction,
      { orgId, groupId },
      account.id,
    );

    const [updated] = await db
      .update(users)
      .set({ roleId: role.id })
      .where(scope.where(users, eq(users.id, account.id)))
      .returning({ id: users.id });

    if (!updated) {
      throw new AccountManagementError(ACCOUNT_NOT_FOUND_MESSAGE, "NOT_FOUND");
    }

    return data;
  },
});

export type DisabledGroupAccountData = {
  userId: string;
  username: string;
  groupId: string;
  roleId: string;
};

export const disableGroupAccount = secureAction<
  DisableGroupAccountInput,
  DisabledGroupAccountData
>({
  kind: "write",
  module: "pengaturan",
  action: "ubah",
  schema: disableGroupAccountSchema,
  mapError: mapAccountManagementError,
  audit: {
    action: "user.revoked",
    entityType: "user",
    entityId: (data) => data.userId,
    metadata: (data) => ({
      groupId: data.groupId,
      username: data.username,
      roleId: data.roleId,
      status: "disabled",
    }),
  },
  handler: async ({ db, session, orgId, groupId, input }) => {
    await requireSuperAdmin(db, session);

    const scope = groupScoped(orgId, groupId);
    const [account] = await db
      .select({
        id: users.id,
        username: users.username,
        roleId: users.roleId,
        status: users.status,
      })
      .from(users)
      .where(scope.where(users, eq(users.id, input.userId)))
      .limit(1);

    if (!account) {
      throw new AccountManagementError(ACCOUNT_NOT_FOUND_MESSAGE, "NOT_FOUND");
    }

    if (account.status === "disabled") {
      throw new AccountManagementError(
        ALREADY_DISABLED_MESSAGE,
        "ALREADY_DISABLED",
      );
    }

    // secureAction kind "write" selalu memberikan transaksi database.
    await revokeUser(
      db as DbTransaction,
      { orgId, groupId, id: session.user.id },
      account.id,
      { status: "disabled", skipAudit: true },
    );

    return {
      userId: account.id,
      username: account.username,
      groupId,
      roleId: account.roleId,
    };
  },
});

async function assertCanManageCredentials(
  db: Parameters<typeof isActiveSuperAdmin>[0],
  session: { user: { orgId: string; groupId: string; roleId: string } },
  targetRoleId: string,
): Promise<void> {
  const actorIsSuperAdmin = await isActiveSuperAdmin(db, session.user);
  const [targetRole] = await db
    .select({ id: roles.id, isDefaultAdmin: roles.isDefaultAdmin })
    .from(roles)
    .where(
      groupScoped(session.user.orgId, session.user.groupId).where(
        roles,
        eq(roles.id, targetRoleId),
        isNull(roles.archivedAt),
      ),
    )
    .limit(1);

  if (!targetRole || (targetRole.isDefaultAdmin && !actorIsSuperAdmin)) {
    throw new AccountManagementError(CREDENTIAL_FORBIDDEN_MESSAGE, "FORBIDDEN");
  }

  if (actorIsSuperAdmin) return;

  const actorPermissions = await loadPermissions(
    session.user.orgId,
    session.user.groupId,
    session.user.roleId,
  );
  const targetPermissions = await loadPermissions(
    session.user.orgId,
    session.user.groupId,
    targetRoleId,
  );
  for (const [module, actions] of Object.entries(targetPermissions.modules)) {
    for (const action of actions) {
      if (!can(actorPermissions, module as keyof typeof actorPermissions.modules, action)) {
        throw new AccountManagementError(CREDENTIAL_FORBIDDEN_MESSAGE, "FORBIDDEN");
      }
    }
  }
}

export type CredentialChangeData = { userId: string; username: string; self: boolean };

async function findCredentialTarget(
  db: Parameters<typeof isActiveSuperAdmin>[0],
  orgId: string,
  groupId: string,
  userId: string,
) {
  const [account] = await db
    .select({ id: users.id, username: users.username, roleId: users.roleId })
    .from(users)
    .where(groupScoped(orgId, groupId).where(users, eq(users.id, userId)))
    .limit(1)
    .for("update");
  if (!account) throw new AccountManagementError(ACCOUNT_NOT_FOUND_MESSAGE, "NOT_FOUND");
  return account;
}

export const updateGroupAccountUsername = secureAction<
  UpdateGroupAccountUsernameInput,
  CredentialChangeData
>({
  kind: "write", module: "pengaturan", action: "kelolaKredensial",
  schema: updateGroupAccountUsernameSchema, mapError: mapAccountManagementError,
  audit: { action: "user.username.changed", entityType: "user", entityId: (data) => data.userId,
    metadata: (data) => ({ username: data.username }) },
  handler: async ({ db, session, orgId, groupId, input }) => {
    const account = await findCredentialTarget(db, orgId, groupId, input.userId);
    await assertCanManageCredentials(db, session, account.roleId);
    const username = normalizeUsername(input.username);
    if (!username) throw new AccountManagementError("Username tidak valid.", "VALIDATION");
    await db.update(users).set({ username }).where(groupScoped(orgId, groupId).where(users, eq(users.id, account.id)));
    await db.delete(sessions).where(and(eq(sessions.orgId, orgId), eq(sessions.userId, account.id)));
    return { userId: account.id, username, self: account.id === session.user.id };
  },
});

export const resetGroupAccountPassword = secureAction<
  ResetGroupAccountPasswordInput,
  CredentialChangeData
>({
  kind: "write", module: "pengaturan", action: "kelolaKredensial",
  schema: resetGroupAccountPasswordSchema, mapError: mapAccountManagementError,
  audit: { action: "user.password.reset", entityType: "user", entityId: (data) => data.userId,
    metadata: (data) => ({ username: data.username }) },
  handler: async ({ db, session, orgId, groupId, input }) => {
    const account = await findCredentialTarget(db, orgId, groupId, input.userId);
    await assertCanManageCredentials(db, session, account.roleId);
    await db.update(users).set({ passwordHash: await hashPassword(input.password), passwordChangedAt: new Date(), mustChangePassword: false }).where(groupScoped(orgId, groupId).where(users, eq(users.id, account.id)));
    await db.delete(sessions).where(and(eq(sessions.orgId, orgId), eq(sessions.userId, account.id)));
    return { userId: account.id, username: account.username, self: account.id === session.user.id };
  },
});
