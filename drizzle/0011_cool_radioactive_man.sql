CREATE TABLE "periods" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"group_id" uuid NOT NULL,
	"name" text NOT NULL,
	"start_date" date NOT NULL,
	"end_date" date NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "periods_org_id_group_id_id_unique" UNIQUE("org_id","group_id","id"),
	CONSTRAINT "periods_name_not_blank" CHECK (length(btrim("periods"."name")) > 0),
	CONSTRAINT "periods_date_order_check" CHECK ("periods"."end_date" >= "periods"."start_date")
);
--> statement-breakpoint
CREATE TABLE "positions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"group_id" uuid NOT NULL,
	"period_id" uuid NOT NULL,
	"name" text NOT NULL,
	"parent_id" uuid,
	"resident_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_at" timestamp with time zone,
	"archive_reason" text,
	CONSTRAINT "positions_org_id_group_id_period_id_id_unique" UNIQUE("org_id","group_id","period_id","id"),
	CONSTRAINT "positions_name_not_blank" CHECK (length(btrim("positions"."name")) > 0),
	CONSTRAINT "positions_parent_not_self" CHECK ("positions"."parent_id" is null or "positions"."parent_id" <> "positions"."id"),
	CONSTRAINT "positions_archive_check" CHECK ((("positions"."archived_at" is null and "positions"."archive_reason" is null) or ("positions"."archived_at" is not null and "positions"."archive_reason" is not null and length(btrim("positions"."archive_reason")) > 0)))
);
--> statement-breakpoint
ALTER TABLE "periods" ADD CONSTRAINT "periods_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "periods" ADD CONSTRAINT "periods_org_id_group_id_fk" FOREIGN KEY ("org_id","group_id") REFERENCES "public"."groups"("org_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "positions" ADD CONSTRAINT "positions_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "positions" ADD CONSTRAINT "positions_org_id_group_id_fk" FOREIGN KEY ("org_id","group_id") REFERENCES "public"."groups"("org_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "positions" ADD CONSTRAINT "positions_org_id_group_id_period_id_fk" FOREIGN KEY ("org_id","group_id","period_id") REFERENCES "public"."periods"("org_id","group_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "positions" ADD CONSTRAINT "positions_org_id_group_id_resident_id_fk" FOREIGN KEY ("org_id","group_id","resident_id") REFERENCES "public"."residents"("org_id","group_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "positions" ADD CONSTRAINT "positions_org_id_group_id_period_id_parent_id_fk" FOREIGN KEY ("org_id","group_id","period_id","parent_id") REFERENCES "public"."positions"("org_id","group_id","period_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "periods_org_id_group_id_start_date_idx" ON "periods" USING btree ("org_id","group_id","start_date","id");--> statement-breakpoint
CREATE INDEX "positions_org_id_group_id_period_id_idx" ON "positions" USING btree ("org_id","group_id","period_id","id");--> statement-breakpoint
CREATE INDEX "positions_org_id_group_id_resident_id_idx" ON "positions" USING btree ("org_id","group_id","resident_id");