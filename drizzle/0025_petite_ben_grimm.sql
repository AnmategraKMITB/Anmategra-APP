CREATE TABLE IF NOT EXISTS "anmategra_organization_membership" (
	"id" varchar(255) PRIMARY KEY NOT NULL,
	"unit_id" varchar(255) NOT NULL,
	"user_id" varchar(255) NOT NULL,
	"joined_at" timestamp with time zone DEFAULT now() NOT NULL,
	"left_at" timestamp with time zone,
	"status" varchar(255) DEFAULT 'aktif' NOT NULL,
	"created_at" timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
	"updated_at" timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
ALTER TABLE "anmategra_organization_unit" ADD COLUMN "position_type" varchar(255);--> statement-breakpoint
ALTER TABLE "anmategra_organization_unit" ADD COLUMN "unit_category" varchar(255);--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "anmategra_organization_membership" ADD CONSTRAINT "anmategra_organization_membership_unit_id_anmategra_organization_unit_id_fk" FOREIGN KEY ("unit_id") REFERENCES "public"."anmategra_organization_unit"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "anmategra_organization_membership" ADD CONSTRAINT "anmategra_organization_membership_user_id_anmategra_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."anmategra_user"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
