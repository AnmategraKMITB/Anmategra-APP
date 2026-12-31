ALTER TABLE "anmategra_application_choice" ADD COLUMN "status_reason" varchar(16);--> statement-breakpoint
ALTER TABLE "anmategra_application_choice" ADD CONSTRAINT "application_choice_status_reason_check" CHECK ("status_reason" IS NULL OR "status_reason" IN ('gugur','nilai_minimum','di_luar_kuota','seri_di_batas'));--> statement-breakpoint
ALTER TABLE "anmategra_placement_decision" DROP CONSTRAINT "placement_decision_tag_check";--> statement-breakpoint
ALTER TABLE "anmategra_placement_decision" ADD CONSTRAINT "placement_decision_tag_check" CHECK ("tag" IS NULL OR "tag" IN ('pindahan','lewat_banding','di_luar_pilihan','melebihi_kuota','pengisian_kursi'));
