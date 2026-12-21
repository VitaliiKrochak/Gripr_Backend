ALTER TYPE "app"."payment_type" ADD VALUE 'metal';--> statement-breakpoint
ALTER TABLE "app"."custom_requests" ADD COLUMN "model_files" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "app"."custom_requests" ADD COLUMN "metal_offer" jsonb;--> statement-breakpoint
ALTER TABLE "app"."payments" ADD COLUMN "metal" jsonb;