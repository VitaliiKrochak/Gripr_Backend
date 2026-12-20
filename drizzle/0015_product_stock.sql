CREATE TABLE "app"."product_stock" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"product_id" uuid NOT NULL,
	"option_value_ids" uuid[] DEFAULT '{}'::uuid[] NOT NULL,
	"quantity" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "product_stock_choice" UNIQUE("product_id","option_value_ids"),
	CONSTRAINT "product_stock_not_negative" CHECK ("app"."product_stock"."quantity" >= 0)
);
--> statement-breakpoint
ALTER TABLE "app"."order_items" ADD COLUMN "product_stock_id" uuid;--> statement-breakpoint
ALTER TABLE "app"."product_stock" ADD CONSTRAINT "product_stock_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "app"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."order_items" ADD CONSTRAINT "order_items_product_stock_id_product_stock_id_fk" FOREIGN KEY ("product_stock_id") REFERENCES "app"."product_stock"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
INSERT INTO "app"."product_stock" ("product_id", "option_value_ids", "quantity")
SELECT p."id",
  coalesce((
    SELECT array_agg(v."id" ORDER BY v."id")
    FROM "app"."option_groups" g
    CROSS JOIN LATERAL (
      SELECT ov."id" FROM "app"."option_values" ov
      WHERE ov."group_id" = g."id"
      ORDER BY (ov."is_default" AND ov."is_available") DESC,
        ov."is_available" DESC, ov."sort_order", ov."created_at"
      LIMIT 1
    ) v
    WHERE g."product_id" = p."id" AND g."is_required"
      AND g."kind" <> 'engraving'
  ), '{}'::uuid[]),
  p."stock_quantity"
FROM "app"."products" p
WHERE p."stock_quantity" > 0 AND p."availability" = 'in_stock';
