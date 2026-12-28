CREATE TABLE "anmategra_security_event" (
	"id" varchar(255) PRIMARY KEY NOT NULL,
	"type" varchar(64) NOT NULL,
	"severity" varchar(16) DEFAULT 'info' NOT NULL,
	"actor_id" varchar(255),
	"ip" varchar(64),
	"ua" varchar(255),
	"request_id" varchar(64),
	"entity" varchar(255),
	"metadata" jsonb,
	"created_at" timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
CREATE TABLE "anmategra_security_incident" (
	"id" varchar(255) PRIMARY KEY NOT NULL,
	"title" varchar(255) NOT NULL,
	"severity" varchar(16) NOT NULL,
	"status" varchar(16) DEFAULT 'open' NOT NULL,
	"rule_id" varchar(16) NOT NULL,
	"dedup_key" varchar(255) NOT NULL,
	"first_seen" timestamp with time zone NOT NULL,
	"last_seen" timestamp with time zone NOT NULL,
	"related_events" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"indicators" jsonb,
	"assignee_id" varchar(255),
	"notes" text,
	"resolution" text,
	"root_cause" text,
	"notified_at" timestamp with time zone,
	"triaged_at" timestamp with time zone,
	"closed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);
--> statement-breakpoint
CREATE TABLE "anmategra_security_rate_limit" (
	"key" varchar(255) PRIMARY KEY NOT NULL,
	"count" integer DEFAULT 0 NOT NULL,
	"reset_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "anmategra_user" ADD COLUMN "session_version" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "anmategra_security_incident" ADD CONSTRAINT "anmategra_security_incident_assignee_id_anmategra_user_id_fk" FOREIGN KEY ("assignee_id") REFERENCES "public"."anmategra_user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "security_event_type_created_idx" ON "anmategra_security_event" USING btree ("type","created_at");--> statement-breakpoint
CREATE INDEX "security_event_ip_created_idx" ON "anmategra_security_event" USING btree ("ip","created_at");--> statement-breakpoint
CREATE INDEX "security_event_actor_created_idx" ON "anmategra_security_event" USING btree ("actor_id","created_at");--> statement-breakpoint
CREATE INDEX "security_incident_status_idx" ON "anmategra_security_incident" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "security_incident_dedup_idx" ON "anmategra_security_incident" USING btree ("rule_id","dedup_key");