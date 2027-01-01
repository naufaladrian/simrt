import "server-only";

import type { ZodError, ZodType } from "zod";
import { getDb, type Database, type DbTransaction } from "@/db";
import { auditLogs } from "@/db/schema";
import type { ActionResult } from "./errors";
import {
  can,
  getSessionPermissions,
  loadPermissions,
  type PermissionAction,
  type PermissionModule,
} from "./permissions";
import { getFreshSession, getSession, type Session } from "./session";

type DbExecutor = Database | DbTransaction;

export type AuditOptions<TData> = {
  action: string;
  entityType: string;
  entityId: (data: TData) => string;
  metadata?: (data: TData) => Record<string, unknown>;
};

export type SecureActionContext<TInput> = {
  session: Session;
  orgId: string;
  groupId: string;
  input: TInput;
  db: DbExecutor;
};

type SecureActionError = {
  error: string;
  code?: string;
};

type SecureActionBase<TInput> = {
  module: PermissionModule;
  action: PermissionAction;
  schema: ZodType<TInput>;
  allowMustChangePassword?: boolean;
  /**
   * Memetakan error domain yang sudah dikenal menjadi hasil terstruktur tanpa
   * membocorkan detail internal. Error yang tidak dipetakan tetap menjadi
   * INTERNAL dan hanya dicatat nama jenisnya.
   */
  mapError?: (error: unknown) => SecureActionError | null;
};

export type ReadActionConfig<TInput, TData> = SecureActionBase<TInput> & {
  kind: "read";
  handler: (context: SecureActionContext<TInput>) => Promise<TData>;
  audit?: never;
  transaction?: never;
};

export type WriteActionConfig<TInput, TData> = SecureActionBase<TInput> & {
  kind: "write";
  handler: (context: SecureActionContext<TInput>) => Promise<TData>;
  audit: AuditOptions<TData>;
};

export type SecureActionConfig<TInput, TData> =
  | ReadActionConfig<TInput, TData>
  | WriteActionConfig<TInput, TData>;

const UNAUTHENTICATED_ERROR = "Sesi berakhir. Silakan masuk kembali.";
const MUST_CHANGE_PASSWORD_ERROR =
  "Anda harus mengganti kata sandi terlebih dahulu.";
const VALIDATION_ERROR = "Data yang dikirim tidak valid.";
const FORBIDDEN_ERROR = "Anda tidak memiliki izin untuk tindakan ini.";
const INTERNAL_ERROR = "Terjadi kesalahan. Coba lagi.";

function fieldErrorsFrom(error: ZodError): Record<string, string[]> {
  const fieldErrors: Record<string, string[]> = {};

  for (const issue of error.issues) {
    const key =
      issue.path.length > 0 ? issue.path.map(String).join(".") : "_form";
    const messages = fieldErrors[key] ?? (fieldErrors[key] = []);
    messages.push(issue.message);
  }

  return fieldErrors;
}

export function secureAction<TInput, TData>(
  config: SecureActionConfig<TInput, TData>,
): (input: unknown) => Promise<ActionResult<TData>> {
  return async (input) => {
    try {
      const session =
        config.kind === "write" ? await getFreshSession() : await getSession();

      if (!session) {
        return {
          ok: false,
          error: UNAUTHENTICATED_ERROR,
          code: "UNAUTHENTICATED",
        };
      }

      if (
        session.user.mustChangePassword &&
        config.allowMustChangePassword !== true
      ) {
        return {
          ok: false,
          error: MUST_CHANGE_PASSWORD_ERROR,
          code: "MUST_CHANGE_PASSWORD",
        };
      }

      const parsed = config.schema.safeParse(input);

      if (!parsed.success) {
        return {
          ok: false,
          error: VALIDATION_ERROR,
          code: "VALIDATION",
          fieldErrors: fieldErrorsFrom(parsed.error),
        };
      }

      const { orgId, groupId, roleId } = session.user;
      const permissions =
        config.kind === "write"
          ? await loadPermissions(orgId, groupId, roleId)
          : await getSessionPermissions(session);

      if (!permissions) {
        return {
          ok: false,
          error: UNAUTHENTICATED_ERROR,
          code: "UNAUTHENTICATED",
        };
      }

      if (!can(permissions, config.module, config.action)) {
        return {
          ok: false,
          error: FORBIDDEN_ERROR,
          code: "FORBIDDEN",
        };
      }

      const db = getDb();

      const context = { session, orgId, groupId, input: parsed.data };

      const data =
        config.kind === "write"
          ? await db.transaction(async (tx) => {
              const result = await config.handler({ ...context, db: tx });

              await tx.insert(auditLogs).values({
                orgId,
                userId: session.user.id,
                action: config.audit.action,
                module: config.module,
                entityType: config.audit.entityType,
                entityId: config.audit.entityId(result),
                metadata: config.audit.metadata
                  ? config.audit.metadata(result)
                  : {},
              });

              return result;
            })
          : await config.handler({ ...context, db });

      return { ok: true, data };
    } catch (error) {
      const mappedError = config.mapError?.(error);

      if (mappedError) {
        return { ok: false, ...mappedError };
      }

      // Log ringkas tanpa data pengguna; pesan asli tidak diteruskan ke UI.
      console.error(
        "secureAction gagal:",
        error instanceof Error ? error.name : "UnknownError",
      );

      return { ok: false, error: INTERNAL_ERROR, code: "INTERNAL" };
    }
  };
}
