ALTER TABLE "app"."customers" ADD COLUMN "is_guest" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "app"."customers" ADD COLUMN "merged_into_id" uuid;--> statement-breakpoint
ALTER TABLE "app"."customers" ADD COLUMN "merged_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "app"."customers" ADD COLUMN "claim_failures" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "app"."customers" ADD COLUMN "claim_failures_since" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "app"."customers" ADD CONSTRAINT "customers_merged_into_id_customers_id_fk" FOREIGN KEY ("merged_into_id") REFERENCES "app"."customers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "customers_merged_into_idx" ON "app"."customers" USING btree ("merged_into_id");