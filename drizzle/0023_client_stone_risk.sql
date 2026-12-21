-- Saved settings keep the old default of 0; a value set by the owner stays.
UPDATE "app"."pricing_settings"
SET "settings" = jsonb_set("settings", '{clientStoneRisk}', '0.2')
WHERE ("settings" ->> 'clientStoneRisk')::numeric = 0;
