import { checkUrlsExist, insertArticles } from "@/lib/supabase/queries/articles";
import { getActiveSources } from "@/lib/supabase/queries/sources";
import { insertLog } from "@/lib/supabase/queries/logs";
import {
  getActiveSourcesWithSchedules,
  getProcessedRunIds,
  getStoredOxylabsScheduleIds,
  markScheduleRunProcessed,
  upsertOxylabsSchedule,
} from "@/lib/supabase/queries/oxylabs-schedules";
import { scrapeUrl } from "@/lib/scraping/oxylabs";
import {
  createScheduleForSource,
  deactivateOxylabsSchedule,
  fetchJobResult,
  getScheduleRuns,
  listOxylabsScheduleIds,
} from "@/lib/scraping/oxylabs-scheduler";
import { extractHomepageLinks, isArticleUrl, parseArticlePage } from "@/lib/scraping/parsers";
import { generateSlug } from "@/lib/utils/slug";
import type { SourceRow, ArticleInsert } from "@/lib/supabase/types";

export type ScrapeSummary = {
  status: "success" | "partial" | "failed";
  message?: string;
  sourcesChecked: number;
  candidatesFound: number;
  candidatesRejected: number;
  duplicatesSkipped: number;
  detailPagesScraped: number;
  articlesInserted: number;
  articlesRejected: number;
  articlesFailed: number;
  totalDurationMs: number;
  rejectionReasons: Record<string, number>;
  sourceSummaries: Array<{
    sourceName: string;
    candidatesFound: number;
    candidatesRejected: number;
    duplicatesSkipped: number;
    detailPagesScraped: number;
    articlesInserted: number;
    articlesRejected: number;
    articlesFailed: number;
    error?: string;
  }>;
};

const DEFAULT_PER_SOURCE_LIMIT = 5;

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

function log(level: "info" | "warn" | "error", source: string, message: string, metadata?: Record<string, unknown>) {
  console.log(`[${level.toUpperCase()}] [${source}] ${message}`, metadata ? JSON.stringify(metadata) : "");
  void insertLog(level, source, message, metadata).catch((err) => {
    console.error("Failed to insert log:", err);
  });
}

type HomepageInput = {
  html: string;
  statusCode?: number;
  kind: "live" | "scheduled";
};

async function processSource(
  source: SourceRow,
  perSourceLimit: number,
  globalRejectionReasons: Record<string, number>,
  startTime: number,
  homepages?: HomepageInput[]
): Promise<{
  sourceName: string;
  candidatesFound: number;
  candidatesRejected: number;
  duplicatesSkipped: number;
  detailPagesScraped: number;
  articlesInserted: number;
  articlesRejected: number;
  articlesFailed: number;
  error?: string;
}> {
  const result: {
    sourceName: string;
    candidatesFound: number;
    candidatesRejected: number;
    duplicatesSkipped: number;
    detailPagesScraped: number;
    articlesInserted: number;
    articlesRejected: number;
    articlesFailed: number;
    error?: string;
  } = {
    sourceName: source.name,
    candidatesFound: 0,
    candidatesRejected: 0,
    duplicatesSkipped: 0,
    detailPagesScraped: 0,
    articlesInserted: 0,
    articlesRejected: 0,
    articlesFailed: 0,
  };

  try {
  log("info", "scrape", `Starting source: ${source.name}`, { url: source.listing_url });

  let rawLinks: string[];

  if (homepages && homepages.length > 0) {
    log("info", "scrape", `Loading ${homepages.length} scheduled homepage result(s) for ${source.name}`);
    rawLinks = extractHomepageLinks(homepages[0].html, source.listing_url);

    if (homepages.length > 1) {
      const seen = new Set(rawLinks.map(normalizeUrl));
      for (let i = 1; i < homepages.length; i++) {
        const links = extractHomepageLinks(homepages[i].html, source.listing_url);
        for (const link of links) {
          const normalized = normalizeUrl(link);
          if (!seen.has(normalized)) {
            seen.add(normalized);
            rawLinks.push(link);
          }
        }
      }
    }
  } else {
    let homepageHtml: string;
    try {
      const homepageResult = await scrapeUrl(source.listing_url);
      homepageHtml = homepageResult.html;
      log("info", "scrape", `Homepage fetched for ${source.name}`, { status: homepageResult.statusCode });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      result.error = message;
      log("error", "scrape", `Failed to fetch homepage for ${source.name}`, { error: message });
      return result;
    }

    rawLinks = extractHomepageLinks(homepageHtml, source.listing_url);
  }
  const candidateLinks: string[] = [];
  const rejectedLinks: string[] = [];

  for (const link of rawLinks) {
    if (isArticleUrl(link, source.name)) {
      candidateLinks.push(link);
    } else {
      rejectedLinks.push(link);
    }
  }

  result.candidatesFound = candidateLinks.length;
  result.candidatesRejected = rejectedLinks.length;
  globalRejectionReasons.non_article_url = (globalRejectionReasons.non_article_url ?? 0) + rejectedLinks.length;

  log("info", "scrape", `Candidates for ${source.name}`, {
    found: candidateLinks.length,
    rejected: rejectedLinks.length,
    sample: candidateLinks.slice(0, 5),
  });

  const uniqueCandidates = [...new Set(candidateLinks.map(normalizeUrl))].map((normalized) => {
    return candidateLinks.find((link) => normalizeUrl(link) === normalized) ?? normalized;
  });

  let existingUrls: Set<string>;
  try {
    existingUrls = await checkUrlsExist(uniqueCandidates);
    result.duplicatesSkipped = existingUrls.size;
    globalRejectionReasons.duplicate = (globalRejectionReasons.duplicate ?? 0) + existingUrls.size;
    log("info", "scrape", `URL existence check for ${source.name}`, { existing: existingUrls.size });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    result.error = message;
    log("error", "scrape", `Failed URL existence check for ${source.name}`, { error: message });
    return result;
  }

  const newCandidates = uniqueCandidates.filter((url) => !existingUrls.has(normalizeUrl(url)));

  const articlesToInsert: ArticleInsert[] = [];

  for (const candidateUrl of newCandidates) {
    if (result.articlesInserted >= perSourceLimit) {
      log("info", "scrape", `Reached per-source limit for ${source.name}`, { limit: perSourceLimit });
      break;
    }

    result.detailPagesScraped += 1;

    let detailResult: Awaited<ReturnType<typeof scrapeUrl>>;
    try {
      detailResult = await scrapeUrl(candidateUrl);
    } catch (err) {
      result.articlesFailed += 1;
      globalRejectionReasons.detail_scrape_failed = (globalRejectionReasons.detail_scrape_failed ?? 0) + 1;
      log("warn", "scrape", `Failed to scrape detail page for ${source.name}`, {
        url: candidateUrl,
        error: err instanceof Error ? err.message : String(err),
      });
      continue;
    }

    const parseResult = parseArticlePage(detailResult.html, detailResult.url);

    if (!parseResult.ok) {
      result.articlesRejected += 1;
      globalRejectionReasons[parseResult.reason] = (globalRejectionReasons[parseResult.reason] ?? 0) + 1;
      log("warn", "scrape", `Rejected article for ${source.name}`, {
        url: candidateUrl,
        reason: parseResult.reason,
      });
      continue;
    }

    const article = parseResult.article;

    if (article.title.length < 10) {
      result.articlesRejected += 1;
      globalRejectionReasons.missing_title = (globalRejectionReasons.missing_title ?? 0) + 1;
      log("warn", "scrape", `Rejected article: title too short for ${source.name}`, {
        url: candidateUrl,
        title: article.title,
      });
      continue;
    }

    articlesToInsert.push({
      source_id: source.id,
      original_url: detailResult.url,
      canonical_url: article.canonicalUrl,
      slug: generateSlug(article.title),
      title: article.title,
      image_url: article.imageUrl,
      published_date: article.publishedDate,
      raw_text: article.rawText,
      scraped_at: new Date().toISOString(),
    });

    result.articlesInserted += 1;
    log("info", "scrape", `Validated article for ${source.name}`, {
      url: candidateUrl,
      title: article.title,
    });
  }

  if (articlesToInsert.length > 0) {
    try {
      const inserted = await insertArticles(articlesToInsert);
      log("info", "scrape", `Inserted ${inserted.length} articles for ${source.name}`);
      // Reset and recount based on actual inserts
      result.articlesInserted = inserted.length;
      result.articlesRejected = result.detailPagesScraped - result.articlesFailed - inserted.length;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      result.error = message;
      result.articlesFailed += articlesToInsert.length;
      result.articlesInserted = 0;
      log("error", "scrape", `Failed to insert articles for ${source.name}`, { error: message });
    }
  }

  result.articlesRejected = Math.max(0, result.detailPagesScraped - result.articlesInserted - result.articlesFailed);

  log("info", "scrape", `Finished source: ${source.name}`, {
    durationMs: Date.now() - startTime,
    ...result,
  });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    result.error = message;
    log("error", "scrape", `Unexpected error processing source ${source.name}`, { error: message });
  }

  return result;
}

export async function runManualScrape(options: {
  sourceIds?: string[];
  perSourceLimit?: number;
} = {}): Promise<ScrapeSummary> {
  const startTime = Date.now();
  const rejectionReasons: Record<string, number> = {};

  log("info", "scrape", "Manual scrape started", options);

  let sources: SourceRow[];
  try {
    sources = await getActiveSources();
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    log("error", "scrape", "Failed to load active sources", { error: message });
    return {
      status: "failed",
      sourcesChecked: 0,
      candidatesFound: 0,
      candidatesRejected: 0,
      duplicatesSkipped: 0,
      detailPagesScraped: 0,
      articlesInserted: 0,
      articlesRejected: 0,
      articlesFailed: 0,
      totalDurationMs: Date.now() - startTime,
      rejectionReasons: { load_sources_failed: 1 },
      sourceSummaries: [],
    };
  }

  if (options.sourceIds && options.sourceIds.length > 0) {
    sources = sources.filter((s) => options.sourceIds?.includes(s.id));
  }

  log("info", "scrape", `Selected sources`, {
    count: sources.length,
    names: sources.map((s) => s.name),
  });

  const perSourceLimit = options.perSourceLimit ?? DEFAULT_PER_SOURCE_LIMIT;
  const sourceSummaries: ScrapeSummary["sourceSummaries"] = [];

  for (const source of sources) {
    const summary = await processSource(source, perSourceLimit, rejectionReasons, Date.now());
    sourceSummaries.push(summary);
  }

  const totals = sourceSummaries.reduce(
    (acc, s) => ({
      candidatesFound: acc.candidatesFound + s.candidatesFound,
      candidatesRejected: acc.candidatesRejected + s.candidatesRejected,
      duplicatesSkipped: acc.duplicatesSkipped + s.duplicatesSkipped,
      detailPagesScraped: acc.detailPagesScraped + s.detailPagesScraped,
      articlesInserted: acc.articlesInserted + s.articlesInserted,
      articlesRejected: acc.articlesRejected + s.articlesRejected,
      articlesFailed: acc.articlesFailed + s.articlesFailed,
    }),
    {
      candidatesFound: 0,
      candidatesRejected: 0,
      duplicatesSkipped: 0,
      detailPagesScraped: 0,
      articlesInserted: 0,
      articlesRejected: 0,
      articlesFailed: 0,
    }
  );

  const hasErrors = sourceSummaries.some((s) => s.error);
  const status: ScrapeSummary["status"] = hasErrors
    ? totals.articlesInserted > 0
      ? "partial"
      : "failed"
    : "success";

  const summary: ScrapeSummary = {
    status,
    sourcesChecked: sources.length,
    ...totals,
    totalDurationMs: Date.now() - startTime,
    rejectionReasons,
    sourceSummaries,
  };

  log("info", "scrape", "Manual scrape completed", summary);

  return summary;
}

export type SyncSummary = {
  created: number;
  unchanged: number;
  deactivated: number;
};

export async function syncOxylabsSchedules(): Promise<SyncSummary> {
  const sources = await getActiveSources();
  const activeWithSchedules = await getActiveSourcesWithSchedules();
  const scheduleBySourceId = new Map(activeWithSchedules.map((s) => [s.id, s.schedule]));

  let created = 0;
  let unchanged = 0;

  for (const source of sources) {
    const existing = scheduleBySourceId.get(source.id);
    if (existing && existing.target_url === source.listing_url && existing.status === "active") {
      unchanged++;
      continue;
    }

    if (existing) {
      await deactivateOxylabsSchedule(existing.oxylabs_schedule_id).catch((err) => {
        log(
          "warn",
          "scheduler",
          `Failed to deactivate old schedule ${existing.oxylabs_schedule_id} for ${source.name}`,
          { error: err instanceof Error ? err.message : String(err) }
        );
      });
    }

    const newSchedule = await createScheduleForSource(source);
    await upsertOxylabsSchedule({
      source_id: source.id,
      oxylabs_schedule_id: newSchedule.oxylabsScheduleId,
      target_url: newSchedule.targetUrl,
      status: "active",
    });
    created++;
  }

  let deactivated = 0;
  try {
    const dbIds = await getStoredOxylabsScheduleIds();
    const allIds = await listOxylabsScheduleIds();
    const dbIdSet = new Set(dbIds.map((id) => id.trim()));

    for (const id of allIds) {
      if (!dbIdSet.has(id.trim())) {
        await deactivateOxylabsSchedule(id).catch((err) => {
          log(
            "warn",
            "scheduler",
            `Failed to deactivate orphan schedule ${id}`,
            { error: err instanceof Error ? err.message : String(err) }
          );
        });
        deactivated++;
      }
    }
  } catch (err) {
    log("error", "scheduler", "Failed to deactivate orphaned schedules", {
      error: err instanceof Error ? err.message : String(err),
    });
  }

  const summary: SyncSummary = { created, unchanged, deactivated };
  log("info", "scheduler", "Oxylabs schedule sync complete", summary);
  return summary;
}

export async function runScheduledScrape(options: { perSourceLimit?: number } = {}): Promise<ScrapeSummary> {
  const startTime = Date.now();
  const rejectionReasons: Record<string, number> = {};

  log("info", "scheduler", "Scheduled scrape started", options);

  let syncSummary: SyncSummary;
  try {
    syncSummary = await syncOxylabsSchedules();
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    log("error", "scheduler", "Schedule sync failed", { error: message });
    return {
      status: "failed",
      message,
      sourcesChecked: 0,
      candidatesFound: 0,
      candidatesRejected: 0,
      duplicatesSkipped: 0,
      detailPagesScraped: 0,
      articlesInserted: 0,
      articlesRejected: 0,
      articlesFailed: 0,
      totalDurationMs: Date.now() - startTime,
      rejectionReasons: { schedule_sync_failed: 1 },
      sourceSummaries: [],
    };
  }

  let activeWithSchedules: Awaited<ReturnType<typeof getActiveSourcesWithSchedules>>;
  try {
    activeWithSchedules = await getActiveSourcesWithSchedules();
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    log("error", "scheduler", "Failed to load active sources with schedules", { error: message });
    return {
      status: "failed",
      message,
      sourcesChecked: 0,
      candidatesFound: 0,
      candidatesRejected: 0,
      duplicatesSkipped: 0,
      detailPagesScraped: 0,
      articlesInserted: 0,
      articlesRejected: 0,
      articlesFailed: 0,
      totalDurationMs: Date.now() - startTime,
      rejectionReasons: { load_sources_failed: 1 },
      sourceSummaries: [],
    };
  }

  const perSourceLimit = options.perSourceLimit ?? DEFAULT_PER_SOURCE_LIMIT;
  const sourceSummaries: ScrapeSummary["sourceSummaries"] = [];
  let sourcesChecked = 0;

  for (const { schedule, ...source } of activeWithSchedules) {
    if (!schedule) {
      log("warn", "scheduler", `No schedule found for source ${source.name}`);
      continue;
    }

    sourcesChecked += 1;

    try {
      const runs = await getScheduleRuns(schedule.oxylabs_schedule_id);
      const runIds = runs.map((r) => r.runId);
      const processedIds = await getProcessedRunIds(schedule.id, runIds);

      const homepages: HomepageInput[] = [];
      const runsToMark: string[] = [];

      for (const run of runs) {
        if (processedIds.has(run.runId)) {
          continue;
        }

        const allDone = run.jobs.every((job) => job.resultStatus === "done");
        if (!allDone) {
          log("info", "scheduler", `Skipping run ${run.runId} for ${source.name} until all jobs are done`, {
            pending: run.jobs.filter((job) => job.resultStatus !== "done").length,
          });
          continue;
        }

        let allFetched = true;
        for (const job of run.jobs) {
          try {
            const result = await fetchJobResult(job.id);
            homepages.push({ html: result.html, statusCode: result.statusCode, kind: "scheduled" });
          } catch (err) {
            allFetched = false;
            log("error", "scheduler", `Failed to fetch job result for ${source.name}`, {
              runId: run.runId,
              jobId: job.id,
              error: err instanceof Error ? err.message : String(err),
            });
          }
        }

        if (allFetched) {
          runsToMark.push(run.runId);
        }
      }

      if (homepages.length === 0) {
        log("info", "scheduler", `No completed homepage results to process for ${source.name}`);
        continue;
      }

      const summary = await processSource(source, perSourceLimit, rejectionReasons, Date.now(), homepages);
      sourceSummaries.push(summary);

      for (const runId of runsToMark) {
        await markScheduleRunProcessed(schedule.id, runId).catch((err) => {
          log("error", "scheduler", `Failed to mark run ${runId} processed for ${source.name}`, {
            error: err instanceof Error ? err.message : String(err),
          });
        });
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      log("error", "scheduler", `Failed to process schedule for ${source.name}`, { error: message });
      sourceSummaries.push({
        sourceName: source.name,
        candidatesFound: 0,
        candidatesRejected: 0,
        duplicatesSkipped: 0,
        detailPagesScraped: 0,
        articlesInserted: 0,
        articlesRejected: 0,
        articlesFailed: 0,
        error: message,
      });
    }
  }

  const totals = sourceSummaries.reduce(
    (acc, s) => ({
      candidatesFound: acc.candidatesFound + s.candidatesFound,
      candidatesRejected: acc.candidatesRejected + s.candidatesRejected,
      duplicatesSkipped: acc.duplicatesSkipped + s.duplicatesSkipped,
      detailPagesScraped: acc.detailPagesScraped + s.detailPagesScraped,
      articlesInserted: acc.articlesInserted + s.articlesInserted,
      articlesRejected: acc.articlesRejected + s.articlesRejected,
      articlesFailed: acc.articlesFailed + s.articlesFailed,
    }),
    {
      candidatesFound: 0,
      candidatesRejected: 0,
      duplicatesSkipped: 0,
      detailPagesScraped: 0,
      articlesInserted: 0,
      articlesRejected: 0,
      articlesFailed: 0,
    }
  );

  const hasErrors = sourceSummaries.some((s) => s.error);
  const status: ScrapeSummary["status"] = hasErrors
    ? totals.articlesInserted > 0
      ? "partial"
      : "failed"
    : "success";

  const summary: ScrapeSummary = {
    status,
    sourcesChecked,
    ...totals,
    totalDurationMs: Date.now() - startTime,
    rejectionReasons,
    sourceSummaries,
  };

  log("info", "scheduler", "Scheduled scrape completed", { ...summary, syncSummary });

  return summary;
}
