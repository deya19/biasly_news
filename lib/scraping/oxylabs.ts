import { z } from "zod";

export type OxylabsScrapeResult = {
  url: string;
  statusCode: number;
  html: string;
  title: string | null;
  content: string;
  parsedContent: Record<string, unknown> | null;
};

const flexibleContentSchema = z.object({
  content: z.union([z.string(), z.record(z.string(), z.unknown()), z.array(z.unknown())]),
  status_code: z.number().int(),
  url: z.string(),
});

const oxylabsResponseSchema = z.object({
  results: z.array(flexibleContentSchema).min(1),
});

function getCredentials(): { username: string; password: string } {
  const username = process.env.OXY_WSA_USERNAME;
  const password = process.env.OXY_WSA_PASSWORD;

  if (!username || !password) {
    throw new Error("Missing OXY_WSA_USERNAME or OXY_WSA_PASSWORD environment variables");
  }

  return { username, password };
}

function encodeBasicAuth(username: string, password: string): string {
  return Buffer.from(`${username}:${password}`).toString("base64");
}

function extractTitleFromHtml(html: string): string | null {
  const match = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  if (!match) return null;
  const decoded = match[1]
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ");
  return decoded.trim() || null;
}

function extractHtmlFromContent(content: string | Record<string, unknown> | unknown[]): string {
  if (typeof content === "string") {
    return content;
  }
  if (Array.isArray(content)) {
    return "";
  }
  const record = content as Record<string, unknown>;
  if (typeof record.html === "string") return record.html;
  if (typeof record.content === "string") return record.content;
  if (typeof record.body === "string") return record.body;
  if (typeof record.text === "string") return record.text;
  return "";
}

export async function scrapeUrl(
  url: string,
  options: { render?: boolean; parse?: boolean } = {}
): Promise<OxylabsScrapeResult> {
  const { username, password } = getCredentials();

  const payload: Record<string, unknown> = {
    source: "universal",
    url,
  };

  if (options.parse) {
    payload.parse = true;
  }

  if (options.render) {
    payload.render = "html";
  }

  const response = await fetch("https://realtime.oxylabs.io/v1/queries", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Basic ${encodeBasicAuth(username, password)}`,
    },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    const text = await response.text().catch(() => "");
    throw new Error(`Oxylabs request failed: ${response.status} ${response.statusText} ${text}`);
  }

  const rawJson = await response.json();
  const parsed = oxylabsResponseSchema.safeParse(rawJson);

  if (!parsed.success) {
    throw new Error(`Unexpected Oxylabs response structure: ${parsed.error.message}`);
  }

  const firstResult = parsed.data.results[0];
  const rawContent = firstResult.content;
  const html = extractHtmlFromContent(rawContent);

  if (!html || html.trim().length === 0) {
    throw new Error("Oxylabs response did not contain usable HTML content");
  }

  const title = extractTitleFromHtml(html);

  let parsedContent: Record<string, unknown> | null = null;
  if (typeof rawContent === "object" && !Array.isArray(rawContent)) {
    parsedContent = rawContent as Record<string, unknown>;
  } else if (typeof (rawJson as { results?: Array<{ parsed?: Record<string, unknown> }> }).results?.[0]?.parsed === "object") {
    parsedContent = (rawJson as { results: Array<{ parsed?: Record<string, unknown> }> }).results[0].parsed ?? null;
  }

  return {
    url: firstResult.url,
    statusCode: firstResult.status_code,
    html,
    title,
    content: html,
    parsedContent,
  };
}
