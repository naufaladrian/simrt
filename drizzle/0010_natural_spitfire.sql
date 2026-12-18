CREATE TABLE "activities" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"group_id" uuid NOT NULL,
	"title" text NOT NULL,
	"description" text NOT NULL,
	"location" text NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"published_at" timestamp with time zone,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_at" timestamp with time zone,
	"archive_reason" text,
	CONSTRAINT "activities_org_id_group_id_id_unique" UNIQUE("org_id","group_id","id"),
	CONSTRAINT "activities_title_not_blank" CHECK (length(btrim("activities"."title")) > 0),
	CONSTRAINT "activities_description_not_blank" CHECK (length(btrim("activities"."description")) > 0),
	CONSTRAINT "activities_location_not_blank" CHECK (length(btrim("activities"."location")) > 0),
	CONSTRAINT "activities_schedule_order_check" CHECK ("activities"."ends_at" >= "activities"."starts_at"),
	CONSTRAINT "activities_archive_check" CHECK ((("activities"."archived_at" is null and "activities"."archive_reason" is null) or ("activities"."archived_at" is not null and "activities"."archive_reason" is not null and length(btrim("activities"."archive_reason")) > 0)))
);
--> statement-breakpoint
ALTER TABLE "activities" ADD CONSTRAINT "activities_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "activities" ADD CONSTRAINT "activities_org_id_group_id_fk" FOREIGN KEY ("org_id","group_id") REFERENCES "public"."groups"("org_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "activities" ADD CONSTRAINT "activities_org_id_created_by_fk" FOREIGN KEY ("org_id","created_by") REFERENCES "public"."users"("org_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "activities_org_id_group_id_starts_at_idx" ON "activities" USING btree ("org_id","group_id","starts_at","id");--> statement-breakpoint
CREATE INDEX "activities_public_published_idx" ON "activities" USING btree ("org_id","starts_at","id") WHERE "activities"."published_at" is not null and "activities"."archived_at" is null;