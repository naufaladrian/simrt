CREATE TYPE "public"."cash_transaction_type" AS ENUM('kas_rutin', 'income', 'expense');--> statement-breakpoint
CREATE TABLE "cash_categories" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"group_id" uuid NOT NULL,
	"type" "cash_transaction_type" NOT NULL,
	"name" text NOT NULL,
	"archived_at" timestamp with time zone,
	"archive_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cash_categories_org_id_group_id_id_type_unique" UNIQUE("org_id","group_id","id","type"),
	CONSTRAINT "cash_categories_name_not_blank" CHECK (length(btrim("cash_categories"."name")) > 0),
	CONSTRAINT "cash_categories_archive_check" CHECK ((("cash_categories"."archived_at" is null and "cash_categories"."archive_reason" is null) or ("cash_categories"."archived_at" is not null and "cash_categories"."archive_reason" is not null and length(btrim("cash_categories"."archive_reason")) > 0)))
);
--> statement-breakpoint
CREATE TABLE "cash_transactions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"group_id" uuid NOT NULL,
	"type" "cash_transaction_type" NOT NULL,
	"category_id" uuid NOT NULL,
	"resident_id" uuid,
	"amount" integer NOT NULL,
	"transaction_date" date NOT NULL,
	"description" text NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"cancelled_at" timestamp with time zone,
	"cancelled_by" uuid,
	"cancel_reason" text,
	CONSTRAINT "cash_transactions_amount_positive" CHECK ("cash_transactions"."amount" > 0),
	CONSTRAINT "cash_transactions_description_not_blank" CHECK (length(btrim("cash_transactions"."description")) > 0),
	CONSTRAINT "cash_transactions_resident_type_check" CHECK ((("cash_transactions"."type" = 'kas_rutin' and "cash_transactions"."resident_id" is not null) or ("cash_transactions"."type" in ('income', 'expense') and "cash_transactions"."resident_id" is null))),
	CONSTRAINT "cash_transactions_cancellation_check" CHECK ((("cash_transactions"."cancelled_at" is null and "cash_transactions"."cancelled_by" is null and "cash_transactions"."cancel_reason" is null) or ("cash_transactions"."cancelled_at" is not null and "cash_transactions"."cancelled_by" is not null and "cash_transactions"."cancel_reason" is not null and length(btrim("cash_transactions"."cancel_reason")) > 0)))
);
--> statement-breakpoint
ALTER TABLE "cash_categories" ADD CONSTRAINT "cash_categories_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cash_categories" ADD CONSTRAINT "cash_categories_org_id_group_id_fk" FOREIGN KEY ("org_id","group_id") REFERENCES "public"."groups"("org_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cash_transactions" ADD CONSTRAINT "cash_transactions_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cash_transactions" ADD CONSTRAINT "cash_transactions_org_id_group_id_fk" FOREIGN KEY ("org_id","group_id") REFERENCES "public"."groups"("org_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cash_transactions" ADD CONSTRAINT "cash_transactions_org_group_category_type_fk" FOREIGN KEY ("org_id","group_id","category_id","type") REFERENCES "public"."cash_categories"("org_id","group_id","id","type") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cash_transactions" ADD CONSTRAINT "cash_transactions_org_id_group_id_resident_id_fk" FOREIGN KEY ("org_id","group_id","resident_id") REFERENCES "public"."residents"("org_id","group_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cash_transactions" ADD CONSTRAINT "cash_transactions_org_id_created_by_fk" FOREIGN KEY ("org_id","created_by") REFERENCES "public"."users"("org_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cash_transactions" ADD CONSTRAINT "cash_transactions_org_id_cancelled_by_fk" FOREIGN KEY ("org_id","cancelled_by") REFERENCES "public"."users"("org_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "cash_categories_org_id_group_id_type_idx" ON "cash_categories" USING btree ("org_id","group_id","type");--> statement-breakpoint
CREATE INDEX "cash_transactions_org_id_group_id_transaction_date_idx" ON "cash_transactions" USING btree ("org_id","group_id","transaction_date","created_at","id");--> statement-breakpoint
CREATE INDEX "cash_transactions_org_id_group_id_category_id_idx" ON "cash_transactions" USING btree ("org_id","group_id","category_id");