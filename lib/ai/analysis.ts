import { embed, generateObject } from "ai";
import { z } from "zod";
import { createOpenAIProvider } from "./openai";
import type { AnalysisInsert, ArticleRow } from "@/lib/supabase/types";

const SENTIMENT_LABELS = ["positive", "neutral", "negative"] as const;
const BIAS_LABELS = ["left", "center", "right", "mixed", "unclear"] as const;
const EMBEDDING_MODEL = "text-embedding-3-small";

const analysisOutputSchema = z.object({
  summary: z.string().min(20).describe("A neutral, factual summary of the article."),
  sentimentScore: z.number().min(-1).max(1).describe("Sentiment score from -1 (negative) to 1 (positive)."),
  sentimentLabel: z.enum(SENTIMENT_LABELS).describe("Overall sentiment label."),
  leftPercentage: z.number().int().min(0).max(100).describe("Estimated left-leaning framing percentage."),
  centerPercentage: z.number().int().min(0).max(100).describe("Estimated center/neutral framing percentage."),
  rightPercentage: z.number().int().min(0).max(100).describe("Estimated right-leaning framing percentage."),
  biasLabel: z.enum(BIAS_LABELS).describe("Political framing label matching the strongest percentage, or unclear/mixed when evidence is weak."),
  confidence: z.number().min(0).max(1).describe("Confidence in the framing estimate from 0 to 1."),
  framingNotes: z.string().describe("Brief notes on how the article frames the subject politically."),
  loadedTerms: z.string().describe("Comma-separated list of emotionally or politically loaded terms."),
  disclaimer: z.string().describe("A short disclaimer that the framing is AI-estimated, not objective truth."),
});

export type AnalysisOutput = z.infer<typeof analysisOutputSchema>;

function buildPrompt(title: string, rawText: string): { system: string; user: string } {
  const system = `You are a careful news-analysis assistant. Read the article below and produce a structured analysis.

Rules:
- Summary must be neutral and based only on the article text.
- Sentiment score is a number from -1 (negative) to 1 (positive).
- Sentiment label is one of: positive, neutral, negative.
- Estimate political framing as three integer percentages (left, center, right) that sum to exactly 100.
- Choose biasLabel from: left, center, right, mixed, unclear. It should match the strongest percentage unless confidence is low or percentages are close.
- Use "unclear" when evidence is weak, and keep confidence low in that case.
- Use "mixed" when framing is genuinely split across the spectrum.
- framingNotes explains the political framing briefly.
- loadedTerms is a comma-separated list of emotionally or politically loaded words or phrases found in the text.
- disclaimer must state that the political framing is an AI estimate, not an objective measure of bias.
- Do not infer framing from the source name; use only the article content.`;

  const user = `Title: ${title}\n\nArticle text:\n${rawText.slice(0, 12000)}`;

  return { system, user };
}

function validatePercentages(output: AnalysisOutput): boolean {
  return output.leftPercentage + output.centerPercentage + output.rightPercentage === 100;
}

function toAnalysisInsert(
  articleId: string,
  output: AnalysisOutput,
  model: string,
  embedding: number[]
): AnalysisInsert {
  return {
    article_id: articleId,
    summary: output.summary,
    sentiment_score: output.sentimentScore,
    sentiment_label: output.sentimentLabel,
    bias_score: (output.rightPercentage - output.leftPercentage) / 100,
    bias_label: output.biasLabel,
    left_percentage: output.leftPercentage,
    center_percentage: output.centerPercentage,
    right_percentage: output.rightPercentage,
    confidence: output.confidence,
    framing_notes: output.framingNotes,
    loaded_terms: output.loadedTerms,
    disclaimer: output.disclaimer,
    model,
    embedding,
  };
}

async function embedArticle(article: ArticleRow, summary: string): Promise<number[]> {
  const provider = createOpenAIProvider();
  const value = `${article.title}\n\n${summary}`.slice(0, 8000);

  const { embedding } = await embed({
    model: provider.embedding(EMBEDDING_MODEL),
    value,
  });

  return embedding;
}

async function callAnalyze(article: ArticleRow): Promise<AnalysisInsert> {
  const provider = createOpenAIProvider();
  const modelName = "gpt-4o-mini";
  const { system, user } = buildPrompt(article.title, article.raw_text);

  const { object } = await generateObject({
    model: provider(modelName),
    schema: analysisOutputSchema,
    system,
    prompt: user,
  });

  if (!validatePercentages(object)) {
    throw new Error(`Invalid percentages: ${object.leftPercentage}/${object.centerPercentage}/${object.rightPercentage} do not sum to 100`);
  }

  const embedding = await embedArticle(article, object.summary);

  return toAnalysisInsert(article.id, object, modelName, embedding);
}

export async function analyzeArticle(article: ArticleRow): Promise<
  | { ok: true; analysis: AnalysisInsert }
  | { ok: false; error: string }
> {
  let lastError = "";

  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try {
      const analysis = await callAnalyze(article);
      return { ok: true, analysis };
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
      if (attempt === 1) {
        // Retry once
        continue;
      }
    }
  }

  return { ok: false, error: lastError };
}
