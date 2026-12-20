CREATE TYPE "app"."contact_method" AS ENUM('phone', 'telegram', 'viber');--> statement-breakpoint
ALTER TABLE "app"."custom_requests" ADD COLUMN "contact_method" "app"."contact_method";--> statement-breakpoint
ALTER TABLE "app"."custom_requests" ADD COLUMN "contact_value" text;--> statement-breakpoint
ALTER TABLE "app"."custom_requests" ADD COLUMN "contact_phone" text;--> statement-breakpoint
ALTER TABLE "app"."customers" ADD COLUMN "contact_method" "app"."contact_method";--> statement-breakpoint
ALTER TABLE "app"."customers" ADD COLUMN "contact_value" text;--> statement-breakpoint
ALTER TABLE "app"."orders" ADD COLUMN "contact_method" "app"."contact_method";--> statement-breakpoint
ALTER TABLE "app"."orders" ADD COLUMN "contact_value" text;--> statement-breakpoint
ALTER TABLE "app"."print_requests" ADD COLUMN "contact_method" "app"."contact_method";--> statement-breakpoint
ALTER TABLE "app"."print_requests" ADD COLUMN "contact_value" text;--> statement-breakpoint
ALTER TABLE "app"."print_requests" ADD COLUMN "contact_phone" text;