-- Corrections of approved expenses (FR-EXP-03, ADR-0056): a new version names the approved expense
-- it replaces, as a reversal names the one it cancels, each once and each its own member's.
ALTER TABLE "expenses" DROP CONSTRAINT "expenses_refund_unpaired_held";--> statement-breakpoint
ALTER TABLE "expenses" DROP CONSTRAINT "expenses_reversal_fk";
--> statement-breakpoint
ALTER TABLE "expenses" ADD COLUMN "replaces_id" uuid;--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_replaces_fk" FOREIGN KEY ("org_id","member_id","replaces_id") REFERENCES "public"."expenses"("org_id","member_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_reversal_fk" FOREIGN KEY ("org_id","member_id","reversal_of_id") REFERENCES "public"."expenses"("org_id","member_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_reversal_of_key" UNIQUE("org_id","reversal_of_id");--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_replaces_key" UNIQUE("org_id","replaces_id");--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_reversal_below_zero" CHECK ("expenses"."reversal_of_id" IS NULL OR ("expenses"."amount_minor" < 0 AND "expenses"."reversal_of_id" <> "expenses"."id" AND "expenses"."refund_of_id" IS NULL AND "expenses"."replaces_id" IS NULL));--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_version_replaces" CHECK (("expenses"."version" = 1) = ("expenses"."replaces_id" IS NULL));--> statement-breakpoint
-- A reversal is below zero and pairs with no purchase. Not valid yet, as in 0067: the release step
-- holdUnpairedRefunds() validates it.
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_refund_unpaired_held" CHECK ("expenses"."amount_minor" IS NULL OR "expenses"."amount_minor" >= 0 OR "expenses"."refund_of_id" IS NOT NULL OR "expenses"."reversal_of_id" IS NOT NULL OR "expenses"."status" IN ('submitted', 'approved', 'settled') OR ("expenses"."status" <> 'ready' AND "expenses"."trip_id" IS NULL AND "expenses"."report_id" IS NULL)) NOT VALID;
