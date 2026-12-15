CREATE TYPE "public"."group_type" AS ENUM('bapak', 'ibu');--> statement-breakpoint
CREATE TABLE "groups" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"type" "group_type" NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "groups_org_id_type_unique" UNIQUE("org_id","type"),
	CONSTRAINT "groups_org_id_id_unique" UNIQUE("org_id","id")
);
--> statement-breakpoint
ALTER TABLE "groups" ADD CONSTRAINT "groups_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
INSERT INTO "groups" ("org_id", "type", "name")
SELECT "organizations"."id", defaults."type", defaults."name"
FROM "organizations"
CROSS JOIN (
	VALUES ('bapak'::"group_type", 'Bapak-bapak'), ('ibu'::"group_type", 'Ibu-ibu')
) AS defaults("type", "name")
ON CONFLICT ("org_id", "type") DO NOTHING;
