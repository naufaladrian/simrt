import "server-only";

import type { ZodError, ZodType } from "zod";
import { getDb, type Database, type DbTransaction } from "@/db";
import { auditLogs } from "@/db/schema";
import type { ActionResult } from "./errors";
import {
  can,
  getSessionPermissions,
  type PermissionAction,
  type PermissionModule,
} from "./permissions";
import { getSession, type Session } from "./session";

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
  input: TInput;
  db: DbExecutor;
};

type SecureActionBase<TInput> = {
  module: PermissionModule;
  action: PermissionAction;
  schema: ZodType<TInput>;
  allowMustChangePassword?: boolean;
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
      const session = await getSession();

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

      const permissions = await getSessionPermissions();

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

      const orgId = session.user.orgId;
      const db = getDb();

      const data =
        config.kind === "write"
          ? await db.transaction(async (tx) => {
              const result = await config.handler({
                session,
                orgId,
                input: parsed.data,
                db: tx,
              });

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
          : await config.handler({
              session,
              orgId,
              input: parsed.data,
              db,
            });

      return { ok: true, data };
    } catch (error) {
      // Log ringkas tanpa data pengguna; pesan asli tidak diteruskan ke UI.
      console.error(
        "secureAction gagal:",
        error instanceof Error ? error.name : "UnknownError",
      );

      return { ok: false, error: INTERNAL_ERROR, code: "INTERNAL" };
    }
  };
}
