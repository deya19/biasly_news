-- Biasly sample seed data
-- Run this file in Supabase Dashboard -> SQL Editor after running schema.sql.

WITH source_insert AS (
  INSERT INTO public.sources (name, listing_url, parser_strategy, active, logo_url)
  VALUES
    ('Reuters', 'https://www.reuters.com', 'reuters-default', true, NULL),
    ('BBC News', 'https://www.bbc.com/news', 'bbc-default', true, NULL)
  ON CONFLICT (listing_url) DO NOTHING
  RETURNING id, name
),
existing_sources AS (
  SELECT id, name FROM public.sources WHERE name IN ('Reuters', 'BBC News')
),
all_sources AS (
  SELECT id, name FROM source_insert
  UNION ALL
  SELECT id, name FROM existing_sources
),
article_insert AS (
  INSERT INTO public.articles (
    source_id,
    original_url,
    canonical_url,
    slug,
    title,
    image_url,
    published_date,
    raw_text,
    scraped_at,
    analyzed_at
  )
  SELECT
    s.id,
    a.original_url,
    a.canonical_url,
    a.slug,
    a.title,
    a.image_url,
    a.published_date,
    a.raw_text,
    now(),
    now()
  FROM all_sources s
  JOIN (
    VALUES
      ('Reuters', 'https://example.com/reuters-climate', 'https://example.com/reuters-climate', 'climate-scientists-warn-record-heat-abc123', 'Climate Scientists Warn of Record Heat as Emissions Rise', 'https://picsum.photos/seed/climate/800/500', now() - interval '2 hours', 'Global temperatures continued to climb this year, according to a new report from climate scientists. The study points to rising greenhouse-gas emissions as the primary driver of record heat in multiple regions.'),
      ('BBC News', 'https://example.com/bbc-tech', 'https://example.com/bbc-tech', 'tech-giants-face-new-ai-regulations-xyz789', 'Tech Giants Face New AI Regulations in Europe', 'https://picsum.photos/seed/tech/800/500', now() - interval '5 hours', 'European regulators unveiled a sweeping proposal to govern artificial intelligence systems. Major technology companies said the rules could slow innovation, while consumer groups praised stronger safeguards.'),
      ('Reuters', 'https://example.com/reuters-markets', 'https://example.com/reuters-markets', 'markets-rise-on-fed-signals-def456', 'Markets Rise as Fed Signals Steady Interest Rates', 'https://picsum.photos/seed/markets/800/500', now() - interval '8 hours', 'U.S. stocks climbed Thursday after the Federal Reserve indicated it would hold interest rates steady. Investors interpreted the central bank''s remarks as a sign that borrowing costs would remain predictable in the near term.')
  ) AS a(source_name, original_url, canonical_url, slug, title, image_url, published_date, raw_text)
  ON a.source_name = s.name
  ON CONFLICT (original_url) DO UPDATE SET image_url = EXCLUDED.image_url
  RETURNING id, slug
)
INSERT INTO public.article_analyses (
  article_id,
  summary,
  sentiment_score,
  sentiment_label,
  bias_score,
  bias_label,
  left_percentage,
  center_percentage,
  right_percentage,
  confidence,
  framing_notes,
  loaded_terms,
  disclaimer,
  model
)
SELECT
  ai.id,
  a.summary,
  a.sentiment_score,
  a.sentiment_label,
  a.bias_score,
  a.bias_label,
  a.left_percentage,
  a.center_percentage,
  a.right_percentage,
  a.confidence,
  a.framing_notes,
  a.loaded_terms,
  a.disclaimer,
  a.model
FROM article_insert ai
JOIN (
  VALUES
    ('climate-scientists-warn-record-heat-abc123', 'A new climate report ties rising global temperatures to continued greenhouse-gas emissions.', 0.0, 'neutral', -0.15, 'center', 35, 50, 15, 0.82, 'Coverage emphasizes scientific consensus and policy implications.', 'crisis, urgent', 'AI-generated summary based on article text.', 'gpt-4o-mini'),
    ('tech-giants-face-new-ai-regulations-xyz789', 'European regulators proposed broad AI rules, drawing mixed reactions from industry and advocates.', 0.0, 'neutral', -0.20, 'left', 40, 40, 20, 0.78, 'Framing focuses on consumer protection and corporate accountability.', 'sweeping, safeguard', 'AI-generated summary based on article text.', 'gpt-4o-mini'),
    ('markets-rise-on-fed-signals-def456', 'U.S. markets gained after the Federal Reserve signaled it would keep interest rates steady.', 0.2, 'positive', 0.10, 'center', 25, 50, 25, 0.80, 'Framing centers on investor reaction and monetary policy.', 'signals, climb', 'AI-generated summary based on article text.', 'gpt-4o-mini')
) AS a(slug, summary, sentiment_score, sentiment_label, bias_score, bias_label, left_percentage, center_percentage, right_percentage, confidence, framing_notes, loaded_terms, disclaimer, model)
ON a.slug = ai.slug
ON CONFLICT (article_id) DO NOTHING;
