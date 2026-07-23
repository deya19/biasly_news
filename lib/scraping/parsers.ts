import { load, type CheerioAPI } from "cheerio";

const NON_ARTICLE_PATH_SEGMENTS = new Set([
  "category",
  "categories",
  "section",
  "sections",
  "topic",
  "topics",
  "tag",
  "tags",
  "author",
  "search",
  "nav",
  "menu",
  "footer",
  "show",
  "shows",
  "program",
  "programs",
  "podcast",
  "podcasts",
  "live",
  "lives",
  "game",
  "games",
  "product",
  "products",
  "review",
  "reviews",
  "shop",
  "shopping",
  "cart",
  "corporate",
  "support",
  "help",
  "newsletter",
  "subscription",
  "subscribe",
  "login",
  "signup",
  "register",
  "account",
  "video",
  "videos",
  "watch",
  "playlist",
  "channel",
  "about",
  "contact",
  "careers",
  "press",
  "advertise",
  "privacy",
  "terms",
  "cookies",
  "sitemap",
  "rss",
  "feed",
]);

const GENERIC_NON_ARTICLE_PATTERNS = [
  /\/(index|home|default)\./i,
  /\.(pdf|jpg|jpeg|png|gif|svg|mp4|mp3|wav|zip)$/i,
];

function resolveUrl(href: string, baseUrl: string): string | null {
  try {
    return new URL(href, baseUrl).toString();
  } catch {
    return null;
  }
}

export function extractHomepageLinks(html: string, baseUrl: string): string[] {
  const $ = load(html, { baseURI: baseUrl });
  const seen = new Set<string>();
  const links: string[] = [];

  $("a[href]").each((_, el) => {
    const href = $(el).attr("href");
    if (!href) return;

    const absolute = resolveUrl(href, baseUrl);
    if (!absolute) return;

    const urlObj = new URL(absolute);
    if (urlObj.hostname.replace(/^www\./, "") !== new URL(baseUrl).hostname.replace(/^www\./, "")) {
      return;
    }

    const normalized = urlObj.toString().split("#")[0].split("?")[0];
    if (seen.has(normalized)) return;
    seen.add(normalized);
    links.push(absolute);
  });

  return links;
}

function looksLikeArticlePath(url: string, sourceName?: string): boolean {
  try {
    const urlObj = new URL(url);
    const pathname = urlObj.pathname.toLowerCase();
    const segments = pathname.split("/").filter(Boolean);

    if (pathname === "/" || pathname === "") return false;

    for (const pattern of GENERIC_NON_ARTICLE_PATTERNS) {
      if (pattern.test(url)) return false;
    }

    for (const segment of segments) {
      if (NON_ARTICLE_PATH_SEGMENTS.has(segment)) return false;
    }

    if (sourceName) {
      const name = sourceName.toLowerCase();
      if (name.includes("reuters")) {
        return /^\/\w+\/[^/]+-[^/]+-\d{4}-\d{2}-\d{2}\/?$/.test(pathname) || /^\/[^/]+\/\d{4}\/\d{2}\/\d{2}\/[^/]+\/?$/.test(pathname);
      }
      if (name.includes("bbc")) {
        return /^\/news\/articles\/[a-z0-9]+\/?$/i.test(pathname) || /^\/news\/\w+\-\d+\/?$/i.test(pathname);
      }
      if (name.includes("npr")) {
        return /\/\d{4}\/\d{2}\/\d{2}\/\d+\/[^/]+\/?$/.test(pathname);
      }
      if (name.includes("guardian")) {
        return /\/\d{4}\/\w+\/\d{2}\/[^/]+\/?$/.test(pathname);
      }
      if (name.includes("fox")) {
        return /\/[^/]+\/[^/]+\/?$/.test(pathname) && !pathname.includes("/shows/") && !pathname.includes("/live/");
      }
    }

    const hasDatePattern = /\/\d{4}[\/\-]\d{2}[\/\-]\d{2}\//.test(pathname);
    const hasIdPattern = /\/(\d{7,}|\d{4}-\d{4}-\d{4})/.test(pathname);
    const hasLongSlug = segments.length >= 2 && segments.some((s) => s.length > 30 && s.includes("-"));

    return hasDatePattern || hasIdPattern || hasLongSlug;
  } catch {
    return false;
  }
}

export function isArticleUrl(url: string, sourceName?: string): boolean {
  try {
    const urlObj = new URL(url);

    if (urlObj.searchParams.has("page") || urlObj.searchParams.has("offset") || urlObj.searchParams.has("q")) {
      return false;
    }

    if (!looksLikeArticlePath(url, sourceName)) return false;

    const pathname = urlObj.pathname.toLowerCase();
    if (
      pathname.includes("/author/") ||
      pathname.includes("/search") ||
      pathname.includes("/tag/") ||
      pathname.includes("/topic/") ||
      pathname.includes("/category/") ||
      pathname.includes("/section/") ||
      pathname.includes("/video/")
    ) {
      return false;
    }

    return true;
  } catch {
    return false;
  }
}

export type ParsedArticle = {
  url: string;
  canonicalUrl: string;
  title: string;
  publishedDate: string;
  imageUrl: string;
  rawText: string;
};

export type RejectionReason =
  | "non_article_url"
  | "duplicate"
  | "missing_title"
  | "generic_title"
  | "missing_date"
  | "missing_image"
  | "insufficient_body"
  | "detail_scrape_failed";

export type ParsedArticleResult =
  | { ok: true; article: ParsedArticle }
  | { ok: false; reason: RejectionReason };

function extractTitle($: CheerioAPI): string | null {
  const ogTitle = $('meta[property="og:title"]').attr("content");
  if (ogTitle) return ogTitle.trim();

  const twitterTitle = $('meta[name="twitter:title"]').attr("content");
  if (twitterTitle) return twitterTitle.trim();

  const h1 = $("h1").first().text();
  if (h1) return h1.trim();

  const title = $("title").text();
  if (title) return title.trim();

  return null;
}

function extractCanonicalUrl($: CheerioAPI, fallbackUrl: string): string {
  const canonical = $('link[rel="canonical"]').attr("href");
  if (canonical) {
    const resolved = resolveUrl(canonical, fallbackUrl);
    if (resolved) return resolved;
  }
  return fallbackUrl;
}

function parseIsoDate(value: string): string | null {
  const cleaned = value.trim();
  const date = new Date(cleaned);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString();
}

function extractPublishedDate($: CheerioAPI): string | null {
  const selectors = [
    'meta[property="article:published_time"]',
    'meta[name="article:published_time"]',
    'meta[property="og:article:published_time"]',
    'meta[name="publishdate"]',
    'meta[name="datePublished"]',
    'meta[itemprop="datePublished"]',
    'time[datetime]',
    'time[itemprop="datePublished"]',
    '[data-testid="timestamp"]',
  ];

  for (const selector of selectors) {
    const el = $(selector).first();
    const value = el.attr("content") || el.attr("datetime") || el.text();
    if (value) {
      const parsed = parseIsoDate(value);
      if (parsed) return parsed;
    }
  }

  const jsonLdScripts = $("script[type='application/ld+json']");
  for (const script of jsonLdScripts.toArray()) {
    try {
      const raw = $(script).text();
      const data = JSON.parse(raw) as unknown;
      const findDate = (obj: unknown): string | null => {
        if (typeof obj !== "object" || obj === null) return null;
        if (Array.isArray(obj)) {
          for (const item of obj) {
            const found = findDate(item);
            if (found) return found;
          }
          return null;
        }
        const record = obj as Record<string, unknown>;
        if (typeof record.datePublished === "string") {
          const parsed = parseIsoDate(record.datePublished);
          if (parsed) return parsed;
        }
        for (const key of Object.keys(record)) {
          const found = findDate(record[key]);
          if (found) return found;
        }
        return null;
      };
      const found = findDate(data);
      if (found) return found;
    } catch {
      // ignore malformed JSON-LD
    }
  }

  return null;
}

function extractImageUrl($: CheerioAPI, pageUrl: string): string | null {
  const ogImage = $('meta[property="og:image"]').attr("content");
  if (ogImage) {
    const resolved = resolveUrl(ogImage, pageUrl);
    if (resolved) return resolved;
  }

  const twitterImage = $('meta[name="twitter:image"]').attr("content");
  if (twitterImage) {
    const resolved = resolveUrl(twitterImage, pageUrl);
    if (resolved) return resolved;
  }

  const selectors = [
    "article img",
    "main img",
    ".article-body img",
    ".story-body img",
    '[data-testid="primary-image"] img',
    ".media__image",
    "figure img",
  ];

  for (const selector of selectors) {
    const img = $(selector).first();
    const src = img.attr("src") || img.attr("data-src") || img.attr("data-lazy-src");
    if (src) {
      const resolved = resolveUrl(src, pageUrl);
      if (resolved) {
        try {
          const urlObj = new URL(resolved);
          if (!urlObj.pathname.match(/\.(gif|svg)$/i)) {
            return resolved;
          }
        } catch {
          // ignore
        }
      }
    }
  }

  return null;
}

const REMOVAL_SELECTORS = [
  "script",
  "style",
  "noscript",
  "iframe",
  "nav",
  "header",
  "footer",
  "aside",
  ".advertisement",
  ".ad",
  "[class*='ad-']",
  "[class*='ads-']",
  ".related-content",
  ".related",
  ".most-viewed",
  ".trending",
  ".popular",
  ".newsletter",
  ".subscribe",
  ".subscription",
  ".social-share",
  ".share-tools",
  ".comments",
  ".load-more",
  ".pagination",
  ".breadcrumb",
  ".byline",
  ".author-bio",
  ".tag-list",
  ".topic-list",
  ".category-list",
  ".caption",
  ".credit",
  ".metadata",
  ".timestamp",
  ".dateline",
  ".video-player",
  ".embed",
  "svg",
  "button",
  "form",
];

const ARTICLE_CONTAINER_SELECTORS = [
  "article",
  "main",
  '[role="main"]',
  ".article-body",
  ".story-body",
  ".article__body",
  ".content__article-body",
  ".article-content",
  "[data-testid='article-body']",
  ".post-content",
  ".entry-content",
];

function cleanArticleBody($: CheerioAPI): string {
  let container: ReturnType<typeof $> | null = null;

  for (const selector of ARTICLE_CONTAINER_SELECTORS) {
    const found = $(selector).first();
    if (found.length > 0 && found.text().trim().length > 200) {
      container = found.clone();
      break;
    }
  }

  if (!container) {
    container = $("body").clone();
  }

  container.find(REMOVAL_SELECTORS.join(", ")).remove();

  const paragraphs: string[] = [];
  container.find("p, h1, h2, h3, h4, h5, h6, li").each((_, el) => {
    const text = $(el).text().trim();
    if (text.length > 20) {
      paragraphs.push(text);
    }
  });

  if (paragraphs.length === 0) {
    const fallback = container.text().trim();
    if (fallback.length > 100) {
      paragraphs.push(fallback);
    }
  }

  return paragraphs.join("\n\n").replace(/\n{3,}/g, "\n\n").trim();
}

const GENERIC_PAGE_TITLE_RE = /^(home|index|search|category|section|topic|tag|author|about|contact|privacy|terms|cookies|sitemap|subscribe|newsletter|login|signup|register|account|video|watch|live|podcast|shows|products|shop)$/i;

export function parseArticlePage(html: string, pageUrl: string): ParsedArticleResult {
  const $ = load(html, { baseURI: pageUrl });

  const title = extractTitle($);
  if (!title) {
    return { ok: false, reason: "missing_title" };
  }

  const trimmedTitle = title.trim();
  if (GENERIC_PAGE_TITLE_RE.test(trimmedTitle)) {
    return { ok: false, reason: "generic_title" };
  }

  const canonicalUrl = extractCanonicalUrl($, pageUrl);
  const publishedDate = extractPublishedDate($);
  if (!publishedDate) {
    return { ok: false, reason: "missing_date" };
  }

  const imageUrl = extractImageUrl($, pageUrl);
  if (!imageUrl) {
    return { ok: false, reason: "missing_image" };
  }

  const rawText = cleanArticleBody($);
  if (!rawText || rawText.length < 150) {
    return { ok: false, reason: "insufficient_body" };
  }

  return {
    ok: true,
    article: {
      url: pageUrl,
      canonicalUrl,
      title: trimmedTitle,
      publishedDate,
      imageUrl,
      rawText,
    },
  };
}

export function isGenericPageTitle(title: string): boolean {
  return GENERIC_PAGE_TITLE_RE.test(title.trim());
}
