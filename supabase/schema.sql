-- Biasly canonical Supabase schema
-- Run this file in Supabase Dashboard -> SQL Editor.

-- Enable required extensions
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "vector";

-- ---------------------------------------------------------------------------
-- Sources
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.sources (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  listing_url text NOT NULL UNIQUE,
  parser_strategy text,
  active boolean NOT NULL DEFAULT true,
  logo_url text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------------
-- Articles
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.articles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_id uuid NOT NULL REFERENCES public.sources(id) ON DELETE CASCADE,
  original_url text NOT NULL UNIQUE,
  canonical_url text,
  slug text NOT NULL UNIQUE,
  title text NOT NULL,
  image_url text NOT NULL,
  published_date timestamptz NOT NULL,
  raw_text text NOT NULL,
  scraped_at timestamptz NOT NULL DEFAULT now(),
  analyzed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------------
-- Article analyses
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.article_analyses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  article_id uuid NOT NULL UNIQUE REFERENCES public.articles(id) ON DELETE CASCADE,
  summary text NOT NULL,
  sentiment_score real NOT NULL,
  sentiment_label text NOT NULL,
  bias_score real NOT NULL,
  bias_label text NOT NULL,
  left_percentage integer NOT NULL,
  center_percentage integer NOT NULL,
  right_percentage integer NOT NULL,
  confidence real NOT NULL,
  framing_notes text,
  loaded_terms text,
  disclaimer text,
  model text NOT NULL,
  embedding vector(1536),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------------
-- Pipeline logs
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  level text NOT NULL,
  source text NOT NULL,
  message text NOT NULL,
  metadata jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------------
-- Oxylabs scheduler metadata
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.oxylabs_schedules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_id uuid NOT NULL UNIQUE REFERENCES public.sources(id) ON DELETE CASCADE,
  oxylabs_schedule_id text NOT NULL UNIQUE,
  target_url text NOT NULL,
  status text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------------
-- Oxylabs scheduler run results
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.oxylabs_schedule_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  schedule_id uuid NOT NULL REFERENCES public.oxylabs_schedules(id) ON DELETE CASCADE,
  oxylabs_run_id text NOT NULL,
  result_status text NOT NULL,
  result_url text,
  processed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------------
-- Indexes
-- ---------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS articles_source_id_idx ON public.articles(source_id);
CREATE INDEX IF NOT EXISTS articles_published_date_idx ON public.articles(published_date DESC);
CREATE INDEX IF NOT EXISTS articles_slug_idx ON public.articles(slug);
CREATE INDEX IF NOT EXISTS article_analyses_article_id_idx ON public.article_analyses(article_id);
CREATE INDEX IF NOT EXISTS article_analyses_embedding_idx
  ON public.article_analyses
  USING hnsw (embedding vector_cosine_ops);
CREATE INDEX IF NOT EXISTS logs_created_at_idx ON public.logs(created_at DESC);
CREATE INDEX IF NOT EXISTS oxylabs_schedule_runs_schedule_id_idx ON public.oxylabs_schedule_runs(schedule_id);
CREATE INDEX IF NOT EXISTS oxylabs_schedule_runs_created_at_idx ON public.oxylabs_schedule_runs(created_at DESC);

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
ALTER TABLE public.sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.articles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.article_analyses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.oxylabs_schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.oxylabs_schedule_runs ENABLE ROW LEVEL SECURITY;

-- Public read access for content tables
CREATE POLICY "Allow public read on sources"
  ON public.sources
  FOR SELECT
  TO anon, authenticated
  USING (true);

CREATE POLICY "Allow public read on articles"
  ON public.articles
  FOR SELECT
  TO anon, authenticated
  USING (true);

CREATE POLICY "Allow public read on article analyses"
  ON public.article_analyses
  FOR SELECT
  TO anon, authenticated
  USING (true);

-- No public policies for logs, oxylabs_schedules, oxylabs_schedule_runs.
-- Service role bypasses RLS and is used for all writes/pipeline reads.

-- ---------------------------------------------------------------------------
-- Data API grants
-- ---------------------------------------------------------------------------
GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT SELECT ON public.sources TO anon, authenticated;
GRANT SELECT ON public.articles TO anon, authenticated;
GRANT SELECT ON public.article_analyses TO anon, authenticated;

-- ---------------------------------------------------------------------------
-- Vector similarity helper for related articles
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.match_related_articles(
  target_article_id uuid,
  match_count int DEFAULT 4
)
RETURNS TABLE(
  id uuid,
  slug text,
  title text,
  image_url text,
  published_date timestamptz,
  source_name text,
  source_logo_url text,
  sentiment_label text,
  bias_label text,
  left_percentage integer,
  center_percentage integer,
  right_percentage integer,
  confidence real,
  similarity float
)
LANGUAGE sql
STABLE
AS $$
  WITH target AS (
    SELECT aa.embedding
    FROM public.article_analyses aa
    WHERE aa.article_id = target_article_id
    LIMIT 1
  )
  SELECT
    a.id,
    a.slug,
    a.title,
    a.image_url,
    a.published_date,
    s.name AS source_name,
    s.logo_url AS source_logo_url,
    aa.sentiment_label,
    aa.bias_label,
    aa.left_percentage,
    aa.center_percentage,
    aa.right_percentage,
    aa.confidence,
    1 - (aa.embedding <=> target.embedding) AS similarity
  FROM target, public.article_analyses aa
  JOIN public.articles a ON a.id = aa.article_id
  JOIN public.sources s ON s.id = a.source_id
  WHERE aa.embedding IS NOT NULL
    AND a.id <> target_article_id
  ORDER BY aa.embedding <=> target.embedding
  LIMIT match_count;
$$;

GRANT EXECUTE ON FUNCTION public.match_related_articles(uuid, int) TO anon, authenticated;
