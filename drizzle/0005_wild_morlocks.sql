CREATE TABLE "residents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"group_id" uuid NOT NULL,
	"name" text NOT NULL,
	"age" integer NOT NULL,
	"address" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_at" timestamp with time zone,
	"archive_reason" text,
	CONSTRAINT "residents_org_id_group_id_id_unique" UNIQUE("org_id","group_id","id"),
	CONSTRAINT "residents_age_nonnegative" CHECK ("residents"."age" >= 0)
);
--> statement-breakpoint
ALTER TABLE "residents" ADD CONSTRAINT "residents_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "residents" ADD CONSTRAINT "residents_org_id_group_id_fk" FOREIGN KEY ("org_id","group_id") REFERENCES "public"."groups"("org_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "residents_active_list_idx" ON "residents" USING btree ("org_id","group_id","name","id") WHERE "residents"."archived_at" is null;--> statement-breakpoint
CREATE INDEX "residents_archived_list_idx" ON "residents" USING btree ("org_id","group_id","name","id") WHERE "residents"."archived_at" is not null;