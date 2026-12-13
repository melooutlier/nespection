-- Apply the supplied PRICE values to existing products by exact reference.
-- PRICE/UNT is intentionally not used; product names, stock and catalogue relationships remain unchanged.
WITH supplied_prices(code, price) AS (
  VALUES
    ('8996001301760', 1795.00),
    ('310905', 3040.00),
    ('320692', 1150.00),
    ('329326', 775.00),
    ('320464', 1150.00),
    ('320508', 1795.00),
    ('328601', 1400.00),
    ('310843', 2040.00),
    ('323150', 1485.00),
    ('312664', 1485.00),
    ('327965', 3985.00),
    ('329397', 3295.00),
    ('329891', 1200.00),
    ('329890', 1200.00),
    ('329825', 1840.00),
    ('329069', 1355.00),
    ('320783', 1165.00),
    ('329193', 1165.00),
    ('328785', 990.00),
    ('326452', 990.00),
    ('329198', 990.00),
    ('329199', 990.00)
)
UPDATE public.products AS p
SET price = supplied_prices.price,
    updated_at = now()
FROM supplied_prices
WHERE p.code = supplied_prices.code;

-- Report references from the supplied list that are not currently present in the catalogue.
DO $$
DECLARE missing_codes text;
BEGIN
  SELECT string_agg(supplied_codes.code, ', ' ORDER BY supplied_codes.code)
    INTO missing_codes
  FROM (VALUES
    ('8996001301760'),
    ('310905'),
    ('320692'),
    ('329326'),
    ('320464'),
    ('320508'),
    ('328601'),
    ('310843'),
    ('323150'),
    ('312664'),
    ('327965'),
    ('329397'),
    ('329891'),
    ('329890'),
    ('329825'),
    ('329069'),
    ('320783'),
    ('329193'),
    ('328785'),
    ('326452'),
    ('329198'),
    ('329199')
  ) AS supplied_codes(code)
  WHERE NOT EXISTS (
    SELECT 1 FROM public.products p WHERE p.code = supplied_codes.code
  );

  IF missing_codes IS NOT NULL THEN
    RAISE NOTICE 'NESPECTION price update: these references were not found and were skipped: %', missing_codes;
  END IF;
END $$;
