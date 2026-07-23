import { createServiceRoleClient } from "@/lib/supabase/server";
import { generateSlug } from "@/lib/utils/slug";
import type {
  AnalysisInsert,
  AnalysisRow,
  ArticleInsert,
  ArticleRow,
  ArticleUpdate,
  ArticleWithAnalysis,
  HomeArticleCard,
} from "@/lib/supabase/types";

const DEFAULT_HOME_LIMIT = 20;
const URL_CHECK_CHUNK_SIZE = 15;

export async function getArticlesForHome(limit = DEFAULT_HOME_LIMIT): Promise<HomeArticleCard[]> {
  const client = createServiceRoleClient();

  const { data, error } = await client
    .from("articles")
    .select(
      `
      id,
      slug,
      title,
      image_url,
      published_date,
      sources!inner(id, name, logo_url),
      article_analyses(sentiment_label, bias_label, left_percentage, center_percentage, right_percentage, confidence)
    `
    )
    .not("analyzed_at", "is", null)
    .order("published_date", { ascending: false })
    .limit(limit);

  if (error) {
    throw new Error(`Failed to load articles for home: ${error.message}`);
  }

  return (data ?? []).map((row) => {
    const source = Array.isArray(row.sources) ? row.sources[0] : row.sources;
    const analysis = Array.isArray(row.article_analyses)
      ? row.article_analyses[0]
      : row.article_analyses;

    return {
      id: row.id as string,
      slug: row.slug as string,
      title: row.title as string,
      imageUrl: row.image_url as string,
      publishedDate: row.published_date as string,
      sourceName: (source?.name as string) ?? "",
      sourceLocation: (source?.name as string) ?? "Unknown",
      sentimentLabel: (analysis?.sentiment_label as string) ?? null,
      biasLabel: (analysis?.bias_label as string) ?? null,
      left: (analysis?.left_percentage as number) ?? null,
      center: (analysis?.center_percentage as number) ?? null,
      right: (analysis?.right_percentage as number) ?? null,
      confidence: (analysis?.confidence as number) ?? null,
    };
  });
}

export async function getArticleBySlug(slug: string): Promise<ArticleWithAnalysis | null> {
  const client = createServiceRoleClient();

  const { data, error } = await client
    .from("articles")
    .select(
      `
      *,
      sources(id, name, logo_url),
      article_analyses(*)
    `
    )
    .eq("slug", slug)
    .maybeSingle();

  if (error) {
    throw new Error(`Failed to load article by slug: ${error.message}`);
  }

  if (!data) {
    return null;
  }

  return normalizeArticleWithAnalysis(data);
}

export async function getArticleById(id: string): Promise<ArticleRow | null> {
  const client = createServiceRoleClient();

  const { data, error } = await client.from("articles").select("*").eq("id", id).maybeSingle();

  if (error) {
    throw new Error(`Failed to load article by id: ${error.message}`);
  }

  return (data as ArticleRow) ?? null;
}

export async function getPendingArticles(limit = 5, articleIds?: string[]): Promise<ArticleRow[]> {
  const client = createServiceRoleClient();

  let query = client
    .from("articles")
    .select("*, article_analyses(*)")
    .is("article_analyses", null)
    .order("published_date", { ascending: false })
    .limit(limit);

  if (articleIds && articleIds.length > 0) {
    query = query.in("id", articleIds);
  }

  const { data, error } = await query;

  if (error) {
    throw new Error(`Failed to load pending articles: ${error.message}`);
  }

  return (data ?? []) as ArticleRow[];
}

export async function checkUrlsExist(urls: string[]): Promise<Set<string>> {
  const client = createServiceRoleClient();
  const existing = new Set<string>();
  const normalizedUrls = urls.map(normalizeUrl);

  for (let i = 0; i < normalizedUrls.length; i += URL_CHECK_CHUNK_SIZE) {
    const chunk = normalizedUrls.slice(i, i + URL_CHECK_CHUNK_SIZE);

    const { data: originalMatches, error: originalError } = await client
      .from("articles")
      .select("original_url, canonical_url")
      .in("original_url", chunk);

    if (originalError) {
      throw new Error(`Failed to check original_url existence: ${originalError.message}`);
    }

    const { data: canonicalMatches, error: canonicalError } = await client
      .from("articles")
      .select("original_url, canonical_url")
      .in("canonical_url", chunk);

    if (canonicalError) {
      throw new Error(`Failed to check canonical_url existence: ${canonicalError.message}`);
    }

    for (const row of [...(originalMatches ?? []), ...(canonicalMatches ?? [])]) {
      if (row.original_url) existing.add(normalizeUrl(row.original_url));
      if (row.canonical_url) existing.add(normalizeUrl(row.canonical_url));
    }
  }

  return existing;
}

export async function insertArticles(articles: ArticleInsert[]): Promise<ArticleRow[]> {
  if (articles.length === 0) {
    return [];
  }

  const client = createServiceRoleClient();

  const withSlugs = articles.map((article) => ({
    ...article,
    slug: article.slug ?? generateSlug(article.title),
  }));

  const { data, error } = await client
    .from("articles")
    .insert(withSlugs)
    .select("*");

  if (error) {
    throw new Error(`Failed to insert articles: ${error.message}`);
  }

  return (data ?? []) as ArticleRow[];
}

export async function markArticleAnalyzed(id: string): Promise<void> {
  const client = createServiceRoleClient();

  const update: ArticleUpdate = {
    analyzed_at: new Date().toISOString(),
  };

  const { error } = await client.from("articles").update(update).eq("id", id);

  if (error) {
    throw new Error(`Failed to mark article analyzed: ${error.message}`);
  }
}

export async function insertAnalysis(analysis: AnalysisInsert): Promise<AnalysisRow> {
  const client = createServiceRoleClient();

  const { data, error } = await client
    .from("article_analyses")
    .insert(analysis)
    .select("*")
    .single();

  if (error) {
    throw new Error(`Failed to insert analysis: ${error.message}`);
  }

  return data as AnalysisRow;
}

function normalizeUrl(url: string): string {
  try {
    const trimmed = url.trim();
    const urlObj = new URL(trimmed);
    urlObj.hash = "";
    urlObj.search = "";
    return urlObj.toString().replace(/\/$/, "").toLowerCase();
  } catch {
    return url.trim().toLowerCase();
  }
}

export async function getRelatedArticles(articleId: string, limit = 4): Promise<HomeArticleCard[]> {
  const client = createServiceRoleClient();

  const { data, error } = await client.rpc("match_related_articles", {
    target_article_id: articleId,
    match_count: limit,
  });

  if (error) {
    throw new Error(`Failed to load related articles: ${error.message}`);
  }

  return (data ?? []).map((row: Record<string, unknown>) => ({
    id: row.id as string,
    slug: row.slug as string,
    title: row.title as string,
    imageUrl: row.image_url as string,
    publishedDate: row.published_date as string,
    sourceName: (row.source_name as string) ?? "",
    sourceLocation: (row.source_name as string) ?? "Unknown",
    sentimentLabel: (row.sentiment_label as string) ?? null,
    biasLabel: (row.bias_label as string) ?? null,
    left: (row.left_percentage as number) ?? null,
    center: (row.center_percentage as number) ?? null,
    right: (row.right_percentage as number) ?? null,
    confidence: (row.confidence as number) ?? null,
  }));
}

function normalizeArticleWithAnalysis(row: Record<string, unknown>): ArticleWithAnalysis {
  const source = Array.isArray(row.sources) ? row.sources[0] : row.sources;
  const analysis = Array.isArray(row.article_analyses)
    ? row.article_analyses[0]
    : row.article_analyses;

  return {
    ...(row as ArticleRow),
    sources: source ?? null,
    article_analyses: analysis ?? null,
  };
}
