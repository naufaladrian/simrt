ALTER TABLE "role_permissions" ADD COLUMN "group_id" uuid;--> statement-breakpoint
ALTER TABLE "roles" ADD COLUMN "group_id" uuid;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "group_id" uuid;--> statement-breakpoint
-- Asumsi migrasi: semua akun, peran, dan izin lama masuk kelompok bapak di RT asal.
-- ID dan slug tetap dipertahankan.
DO $$
DECLARE
  missing_org_id uuid;
BEGIN
  SELECT o.id INTO missing_org_id
  FROM "organizations" o
  WHERE NOT EXISTS (
    SELECT 1 FROM "groups" g WHERE g.org_id = o.id AND g.type = 'bapak'
  )
  LIMIT 1;

  IF FOUND THEN
    RAISE EXCEPTION 'Migrasi cakupan kelompok gagal: organisasi % tidak memiliki kelompok bapak.', missing_org_id;
  END IF;
END $$;--> statement-breakpoint
UPDATE "roles" AS row
SET "group_id" = g.id
FROM "groups" g
WHERE g.org_id = row.org_id AND g.type = 'bapak';--> statement-breakpoint
UPDATE "role_permissions" AS row
SET "group_id" = g.id
FROM "groups" g
WHERE g.org_id = row.org_id AND g.type = 'bapak';--> statement-breakpoint
UPDATE "users" AS row
SET "group_id" = g.id
FROM "groups" g
WHERE g.org_id = row.org_id AND g.type = 'bapak';--> statement-breakpoint
ALTER TABLE "roles" ALTER COLUMN "group_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "role_permissions" ALTER COLUMN "group_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ALTER COLUMN "group_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "role_permissions" DROP CONSTRAINT "role_permissions_org_id_role_id_fk";--> statement-breakpoint
ALTER TABLE "users" DROP CONSTRAINT "users_org_id_role_id_fk";--> statement-breakpoint
ALTER TABLE "roles" DROP CONSTRAINT "roles_org_id_name_unique";--> statement-breakpoint
ALTER TABLE "roles" DROP CONSTRAINT "roles_org_id_id_unique";--> statement-breakpoint
ALTER TABLE "roles" ADD CONSTRAINT "roles_org_id_group_id_name_unique" UNIQUE("org_id","group_id","name");--> statement-breakpoint
ALTER TABLE "roles" ADD CONSTRAINT "roles_org_id_group_id_id_unique" UNIQUE("org_id","group_id","id");--> statement-breakpoint
DROP INDEX "role_permissions_org_id_role_id_idx";--> statement-breakpoint
DROP INDEX "users_org_id_role_id_idx";--> statement-breakpoint
ALTER TABLE "role_permissions" ADD CONSTRAINT "role_permissions_org_id_group_id_fk" FOREIGN KEY ("org_id","group_id") REFERENCES "public"."groups"("org_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "role_permissions" ADD CONSTRAINT "role_permissions_org_id_group_id_role_id_fk" FOREIGN KEY ("org_id","group_id","role_id") REFERENCES "public"."roles"("org_id","group_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "roles" ADD CONSTRAINT "roles_org_id_group_id_fk" FOREIGN KEY ("org_id","group_id") REFERENCES "public"."groups"("org_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_org_id_group_id_fk" FOREIGN KEY ("org_id","group_id") REFERENCES "public"."groups"("org_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_org_id_group_id_role_id_fk" FOREIGN KEY ("org_id","group_id","role_id") REFERENCES "public"."roles"("org_id","group_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "role_permissions_org_id_group_id_role_id_idx" ON "role_permissions" USING btree ("org_id","group_id","role_id");--> statement-breakpoint
CREATE INDEX "users_org_id_group_id_role_id_idx" ON "users" USING btree ("org_id","group_id","role_id");
