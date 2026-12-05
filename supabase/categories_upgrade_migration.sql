-- ==============================================================================
-- Shopcart Categories Upgrade Migration (Idempotent & Safe)
-- Preserves all existing categories (Beauty, Books, Electronics, Fashion,
-- Groceries, Home & Kitchen, Sports) and safely adds:
--   - Health & Personal Care
--   - Toys & Games
--   - Baby & Kids
--   - Automotive
--   - Pet Supplies
-- Never creates duplicates (checks id, slug, and case-insensitive name).
-- ==============================================================================

INSERT INTO public.categories (id, slug, name, description, icon)
SELECT v.id, v.slug, v.name, v.description, v.icon
FROM (
  VALUES
    ('Health & Personal Care', 'health-personal-care', 'Health & Personal Care', 'Wellness essentials, grooming & personal care products', 'HeartPulse'),
    ('Toys & Games', 'toys-games', 'Toys & Games', 'Interactive toys, board games & creative playsets', 'Gamepad2'),
    ('Baby & Kids', 'baby-kids', 'Baby & Kids', 'Gentle baby care, kids essentials & everyday gear', 'Baby'),
    ('Automotive', 'automotive', 'Automotive', 'Car accessories, detailing care & travel essentials', 'Car'),
    ('Pet Supplies', 'pet-supplies', 'Pet Supplies', 'Nutrition, toys, grooming & daily care for pets', 'PawPrint')
) AS v(id, slug, name, description, icon)
WHERE NOT EXISTS (
  SELECT 1
  FROM public.categories c
  WHERE lower(trim(c.name)) = lower(trim(v.name))
     OR lower(trim(c.slug)) = lower(trim(v.slug))
     OR lower(trim(c.id)) = lower(trim(v.id))
)
ON CONFLICT (id) DO NOTHING;
