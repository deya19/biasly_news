import { auth } from "@clerk/nextjs/server";
import Link from "next/link";
import { notFound } from "next/navigation";
import { HeaderAuth } from "../../components/header-auth";
import { getPostHogClient } from "@/lib/posthog-server";
import { getArticleBySlug, getRelatedArticles } from "@/lib/supabase/queries/articles";
import type { HomeArticleCard } from "@/lib/supabase/types";

type Distribution = {
  left: number;
  center: number;
  right: number;
};

const topics = [
  "World Cup",
  "IPL",
  "Social Media",
  "Business & Markets",
  "Health & Medicine",
  "Soccer",
  "Artificial Intelligence",
  "Arsenal FC",
  "Extreme Weather and Disasters",
];

function HamburgerIcon() {
  return <svg aria-hidden="true" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8"><path d="M4 6h16M4 12h16M4 18h16" /></svg>;
}

function InfoIcon() {
  return <svg aria-hidden="true" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8"><circle cx="12" cy="12" r="8.5" /><path d="M12 8v1m0 3v4" /></svg>;
}

function RelatedCard({ article }: { article: HomeArticleCard }) {
  const imageStyle = article.imageUrl
    ? { backgroundImage: `url(${article.imageUrl})`, backgroundSize: "cover", backgroundPosition: "center" }
    : undefined;

  return (
    <Link className="related-card" href={`/news/${article.slug}`}>
      <span className={`related-image ${article.imageUrl ? "has-image" : ""}`} style={imageStyle} />
      <span>
        <small>{article.sourceName}</small>
        <strong>{article.title}</strong>
      </span>
    </Link>
  );
}

function ShareIcon() {
  return <svg aria-hidden="true" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8"><circle cx="18" cy="5" r="2.25" /><circle cx="6" cy="12" r="2.25" /><circle cx="18" cy="19" r="2.25" /><path d="m8 11 7.75-4.8M8 13l7.75 4.8" /></svg>;
}

function SentimentBadge({ label, score }: { label: string | null; score?: number | null }) {
  if (!label) return null;
  const normalized = label.toLowerCase();
  const sentimentClass =
    normalized === "positive" ? "sentiment-positive" : normalized === "negative" ? "sentiment-negative" : "sentiment-neutral";
  const scoreText = typeof score === "number" ? ` ${Math.round(score * 100)}%` : "";
  return <span className={`sentiment-badge ${sentimentClass}`}>{label}{scoreText}</span>;
}

function BiasMeter({ distribution, compact = false }: { distribution: Distribution; compact?: boolean }) {
  return (
    <div
      aria-label={`Framing distribution: left ${distribution.left} percent, center ${distribution.center} percent, right ${distribution.right} percent`}
      className={compact ? "detail-meter detail-meter-compact" : "detail-meter"}
      role="img"
    >
      <span className="bias-left" style={{ width: `${distribution.left}%` }}>{compact ? "" : `Left ${distribution.left}%`}</span>
      <span className="bias-center" style={{ width: `${distribution.center}%` }}>{compact ? "" : `Center ${distribution.center}%`}</span>
      <span className="bias-right" style={{ width: `${distribution.right}%` }}>{compact ? "" : `Right ${distribution.right}%`}</span>
    </div>
  );
}

function DetailHeader() {
  return (
    <header className="site-header">
      <div className="biasly-container header-main">
        <button aria-label="Open menu" className="menu-button" type="button"><HamburgerIcon /></button>
        <Link className="brand" href="/" aria-label="Biasly News home">biasly<small>News</small></Link>
        <nav className="header-nav" aria-label="Primary navigation">
          <Link href="/">Home</Link><a href="#foryou">For You</a><a href="#local">Local</a><a href="#blindspot">Blindspot</a>
        </nav>
        <div className="header-actions"><button className="header-subscribe" type="button">Subscribe</button><HeaderAuth /></div>
      </div>
      <div className="topic-bar"><div className="biasly-container topic-list">{topics.map((topic) => <button className="topic-chip" key={topic} type="button">{topic} <span aria-hidden="true">+</span></button>)}</div></div>
    </header>
  );
}

function DetailFooter() {
  return (
    <footer className="site-footer">
      <div className="biasly-container footer-content">
        <div className="footer-brand-block"><span className="footer-brand">biasly</span><p className="footer-copy">Balanced news coverage,<br />powered by AI.</p></div>
        <div className="footer-columns">
          <div className="footer-column"><h3>Company</h3><a href="#about">About</a><a href="#careers">Careers</a><a href="#press">Press</a><a href="#contact">Contact</a></div>
          <div className="footer-column"><h3>Help</h3><a href="#help">Help Center</a><a href="#guides">Guides</a><a href="#privacy">Privacy Policy</a><a href="#terms">Terms of Service</a></div>
          <div className="footer-column"><h3>Connect</h3><div className="social-links"><a aria-label="X" href="#x">𝕏</a><a aria-label="LinkedIn" href="#linkedin">in</a><a aria-label="YouTube" href="#youtube">▶</a></div></div>
        </div>
      </div>
      <div className="biasly-container footer-bottom"><p>© 2026 Biasly News. All rights reserved.</p></div>
    </footer>
  );
}

function AnalysisCard({ title, children }: { title: string; children: React.ReactNode }) {
  return <section className="analysis-card"><div className="analysis-card-title"><h2>{title}</h2><InfoIcon /></div>{children}</section>;
}

function formatDate(isoDate: string): string {
  const date = new Date(isoDate);
  return date.toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" });
}

function renderBody(rawText: string): React.ReactNode[] {
  return rawText
    .split("\n\n")
    .filter((paragraph) => paragraph.trim().length > 0)
    .map((paragraph, index) => <p key={index}>{paragraph.trim()}</p>);
}

export default async function NewsDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { isAuthenticated, redirectToSignIn, userId } = await auth();

  if (!isAuthenticated) {
    return redirectToSignIn();
  }

  const { slug } = await params;
  const article = await getArticleBySlug(slug);
  const relatedArticles = article ? await getRelatedArticles(article.id) : [];

  if (!article) {
    notFound();
  }

  const analysis = article.article_analyses;
  const source = article.sources;
  const distribution: Distribution = {
    left: analysis?.left_percentage ?? 0,
    center: analysis?.center_percentage ?? 0,
    right: analysis?.right_percentage ?? 0,
  };
  const heroStyle = article.image_url
    ? { backgroundImage: `url(${article.image_url})`, backgroundSize: "cover", backgroundPosition: "center" }
    : undefined;

  const posthog = getPostHogClient();
  posthog.capture({
    distinctId: userId,
    event: "article_opened",
    properties: {
      article_id: article.id,
      source_id: article.source_id,
      has_analysis: Boolean(analysis),
      bias_label: analysis?.bias_label,
      sentiment_label: analysis?.sentiment_label,
    },
  });
  await posthog.flush();

  return (
    <main className="biasly-page detail-page">
      <DetailHeader />
      <div className="biasly-container detail-layout">
        <article className="detail-article">
          <p className="detail-category">{source?.name ?? "News"} <span>·</span> {source?.name ?? "Unknown"}</p>
          <h1>{article.title}</h1>
          <div className="detail-byline"><span>{source?.name ?? "Unknown source"}</span><span>{formatDate(article.published_date)}</span><span>5 min read</span><div className="detail-actions"><button type="button">Save</button><button aria-label="Share article" type="button"><ShareIcon /></button><button aria-label="More actions" type="button">•••</button></div></div>
          <div aria-label={`Illustration for ${article.title}`} className={`detail-hero ${article.image_url ? "has-image" : ""}`} role="img" style={heroStyle}><span /></div>
          <p className="image-caption">Image from {source?.name ?? "article source"}.</p>

          <section className="distribution-panel" aria-labelledby="distribution-title">
            <div className="distribution-heading"><h2 id="distribution-title">Bias Distribution</h2><InfoIcon /></div>
            <BiasMeter distribution={distribution} />
            <p>1 source</p>
          </section>

          <div className="article-body">
            {renderBody(article.raw_text)}
          </div>

          {relatedArticles.length > 0 && (
            <section className="related-stories" aria-labelledby="related-title">
              <h2 id="related-title">Related Stories</h2>
              <div className="related-grid">{relatedArticles.map((relatedArticle) => <RelatedCard article={relatedArticle} key={relatedArticle.slug} />)}</div>
            </section>
          )}

          <section className="newsletter-cta" aria-labelledby="newsletter-title">
            <div><h2 id="newsletter-title">Stay Informed. Stay Balanced.</h2><p>Get the top stories and bias analysis delivered to your inbox.</p></div>
            <form><label className="sr-only" htmlFor="news-email">Email address</label><input id="news-email" name="email" placeholder="Enter your email" type="email" /><button type="submit">Subscribe</button></form>
          </section>
        </article>

        <aside className="analysis-sidebar" aria-label="Article analysis">
          <AnalysisCard title="Bias Analysis">
            <p className="analysis-overall">Overall Bias</p><strong className="bias-score">{analysis?.bias_label ?? "Unknown"} {analysis ? `${Math.round(Math.abs(analysis.bias_score) * 100)}%` : ""}</strong><p className="analysis-caption">Confidence: {analysis ? `${Math.round(analysis.confidence * 100)}%` : "N/A"} <span aria-hidden="true">·</span> Sentiment: <SentimentBadge label={analysis?.sentiment_label ?? null} score={analysis?.sentiment_score ?? null} /></p>
            <div className="distribution-rows"><div><span>Left</span><b>{distribution.left}%</b><i className="bar-left" style={{ width: `${distribution.left}%` }} /></div><div><span>Center</span><b>{distribution.center}%</b><i className="bar-center" style={{ width: `${distribution.center}%` }} /></div><div><span>Right</span><b>{distribution.right}%</b><i className="bar-right" style={{ width: `${distribution.right}%` }} /></div></div>
            {analysis?.framing_notes ? <p className="analysis-copy">{analysis.framing_notes}</p> : null}
            {analysis?.loaded_terms ? <p className="analysis-copy">Loaded terms: {analysis.loaded_terms}</p> : null}
            <p className="analysis-disclaimer">{analysis?.disclaimer ?? "AI analysis is estimated and should not be treated as objective fact."}</p>
            <button className="outline-button" type="button">How We Analyze Bias</button>
          </AnalysisCard>
          <AnalysisCard title="AI Summary">
            <p className="analysis-caption">Generated by {analysis?.model ?? "AI"}</p>
            {analysis?.summary ? (
              <ul className="summary-list">
                {analysis.summary.split("\n").filter((s) => s.trim()).map((point, index) => (
                  <li key={index}>{point.trim().replace(/^[-*]\s*/, "")}</li>
                ))}
              </ul>
            ) : (
              <p className="analysis-copy">No summary available.</p>
            )}
            <p className="analysis-disclaimer">AI summaries can make mistakes.</p>
            <button className="outline-button" type="button">Provide Feedback</button>
          </AnalysisCard>
          <AnalysisCard title="Source Breakdown">
            <p className="analysis-caption">1 Total Source</p><BiasMeter distribution={distribution} compact />
            <div className="source-list"><div><span>{source?.name ?? "Unknown"}</span><b>{analysis?.bias_label ?? "Unknown"}</b></div></div>
            <button className="outline-button" type="button">View All Sources</button>
          </AnalysisCard>
        </aside>
      </div>
      <DetailFooter />
    </main>
  );
}
