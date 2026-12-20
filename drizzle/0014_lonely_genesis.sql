CREATE TABLE "structure_publications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"group_id" uuid NOT NULL,
	"period_id" uuid NOT NULL,
	"published_at" timestamp with time zone DEFAULT now() NOT NULL,
	"snapshot" jsonb NOT NULL,
	CONSTRAINT "structure_publications_org_id_group_id_unique" UNIQUE("org_id","group_id"),
	CONSTRAINT "structure_publications_snapshot_object_check" CHECK (jsonb_typeof("structure_publications"."snapshot") = 'object')
);
--> statement-breakpoint
ALTER TABLE "structure_publications" ADD CONSTRAINT "structure_publications_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "structure_publications" ADD CONSTRAINT "structure_publications_org_id_group_id_fk" FOREIGN KEY ("org_id","group_id") REFERENCES "public"."groups"("org_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "structure_publications" ADD CONSTRAINT "structure_publications_period_fk" FOREIGN KEY ("org_id","group_id","period_id") REFERENCES "public"."periods"("org_id","group_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "structure_publications_org_id_idx" ON "structure_publications" USING btree ("org_id");