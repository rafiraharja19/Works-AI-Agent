-- 25.3/25.4 (D-5): dari mana harga panggilan ini berasal.
ALTER TABLE usage_calls ADD COLUMN price_source TEXT NOT NULL DEFAULT 'none'
  CHECK (price_source IN ('manual', 'models_dev', 'openrouter', 'none'));
UPDATE usage_calls SET price_source = 'manual' WHERE engine = 'works' AND cost_usd IS NOT NULL;
