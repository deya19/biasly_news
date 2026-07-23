export type SourceRow = {
  id: string;
  name: string;
  listing_url: string;
  parser_strategy: string | null;
  active: boolean;
  logo_url: string | null;
  created_at: string;
  updated_at: string;
};

export type SourceInsert = Partial<SourceRow> & Pick<SourceRow, "name" | "listing_url">;
export type SourceUpdate = Partial<Omit<SourceRow, "id" | "created_at">>;

export type ArticleRow = {
  id: string;
  source_id: string;
  original_url: string;
  canonical_url: string | null;
  slug: string;
  title: string;
  image_url: string;
  published_date: string;
  raw_text: string;
  scraped_at: string;
  analyzed_at: string | null;
  created_at: string;
  updated_at: string;
};

export type ArticleInsert = Partial<ArticleRow> &
  Pick<
    ArticleRow,
    "source_id" | "original_url" | "slug" | "title" | "image_url" | "published_date" | "raw_text"
  >;
export type ArticleUpdate = Partial<Omit<ArticleRow, "id" | "created_at">>;

export type AnalysisRow = {
  id: string;
  article_id: string;
  summary: string;
  sentiment_score: number;
  sentiment_label: string;
  bias_score: number;
  bias_label: string;
  left_percentage: number;
  center_percentage: number;
  right_percentage: number;
  confidence: number;
  framing_notes: string | null;
  loaded_terms: string | null;
  disclaimer: string | null;
  model: string;
  embedding: number[] | null;
  created_at: string;
  updated_at: string;
};

export type AnalysisInsert = Partial<AnalysisRow> &
  Pick<
    AnalysisRow,
    | "article_id"
    | "summary"
    | "sentiment_score"
    | "sentiment_label"
    | "bias_score"
    | "bias_label"
    | "left_percentage"
    | "center_percentage"
    | "right_percentage"
    | "confidence"
    | "model"
    | "embedding"
  >;

export type LogRow = {
  id: string;
  level: string;
  source: string;
  message: string;
  metadata: Record<string, unknown> | null;
  created_at: string;
};

export type LogInsert = Partial<LogRow> & Pick<LogRow, "level" | "source" | "message">;

export type OxylabsScheduleRow = {
  id: string;
  source_id: string;
  oxylabs_schedule_id: string;
  target_url: string;
  status: string;
  created_at: string;
  updated_at: string;
};

export type OxylabsScheduleInsert = Partial<OxylabsScheduleRow> &
  Pick<OxylabsScheduleRow, "source_id" | "oxylabs_schedule_id" | "target_url" | "status">;

export type OxylabsScheduleRunRow = {
  id: string;
  schedule_id: string;
  oxylabs_run_id: string;
  result_status: string;
  result_url: string | null;
  processed_at: string | null;
  created_at: string;
};

export type OxylabsScheduleRunInsert = Partial<OxylabsScheduleRunRow> &
  Pick<OxylabsScheduleRunRow, "schedule_id" | "oxylabs_run_id" | "result_status">;

export type ArticleWithAnalysis = ArticleRow & {
  sources: Pick<SourceRow, "id" | "name" | "logo_url"> | null;
  article_analyses: AnalysisRow | null;
};

export type HomeArticleCard = {
  id: string;
  slug: string;
  title: string;
  imageUrl: string;
  publishedDate: string;
  sourceName: string;
  sourceLocation: string;
  sentimentLabel: string | null;
  biasLabel: string | null;
  left: number | null;
  center: number | null;
  right: number | null;
  confidence: number | null;
};
