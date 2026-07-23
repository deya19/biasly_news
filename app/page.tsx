import Link from "next/link";
import { HeaderAuth } from "./components/header-auth";
import { getArticlesForHome } from "@/lib/supabase/queries/articles";
import type { HomeArticleCard } from "@/lib/supabase/types";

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
  return (
    <svg aria-hidden="true" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8">
      <path d="M4 6h16M4 12h16M4 18h16" />
    </svg>
  );
}

function InfoIcon() {
  return (
    <svg aria-hidden="true" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8">
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 8v1m0 3v4" />
    </svg>
  );
}

function XIcon() {
  return (
    <svg aria-hidden="true" fill="currentColor" viewBox="0 0 24 24">
      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24h-6.657l-5.214-6.817L5.5 21.75H2.193l7.727-8.835L1.667 2.25h6.822l4.713 6.231 5.042-6.231Zm-1.161 17.52h1.833L7.084 4.126H5.117L17.083 19.77Z" />
    </svg>
  );
}

function LinkedInIcon() {
  return (
    <svg aria-hidden="true" fill="currentColor" viewBox="0 0 24 24">
      <path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.852 3.37-1.852 3.601 0 4.267 2.37 4.267 5.455v6.288ZM5.337 7.433a2.062 2.062 0 0 1-2.063-2.065 2.064 2.064 0 1 1 2.063 2.065Zm1.782 13.019H3.555V9h3.564v11.452ZM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003Z" />
    </svg>
  );
}

function YouTubeIcon() {
  return (
    <svg aria-hidden="true" fill="currentColor" viewBox="0 0 24 24">
      <path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.048 0 12 0 12s0 3.952.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.952 24 12 24 12s0-3.952-.502-5.814ZM9.545 15.568V8.432L15.818 12l-6.273 3.568Z" />
    </svg>
  );
}

function SentimentBadge({ label }: { label: string | null }) {
  if (!label) return null;
  const normalized = label.toLowerCase();
  const sentimentClass =
    normalized === "positive" ? "sentiment-positive" : normalized === "negative" ? "sentiment-negative" : "sentiment-neutral";
  return <span className={`sentiment-badge ${sentimentClass}`}>{label}</span>;
}

function ArticleCard({ article }: { article: HomeArticleCard }) {
  const imageStyle = article.imageUrl
    ? { backgroundImage: `url(${article.imageUrl})`, backgroundSize: "cover", backgroundPosition: "center" }
    : undefined;
  const left = article.left ?? 0;
  const center = article.center ?? 0;
  const right = article.right ?? 0;

  return (
    <article className="article-card">
      <Link aria-label={`Read: ${article.title}`} className="article-card-link" href={`/news/${article.slug}`}>
        <div
          aria-label={`Illustration for ${article.title}`}
          className={`article-image image-warm ${article.imageUrl ? "has-image" : ""}`}
          role="img"
          style={imageStyle}
        >
          <span className="info-badge" aria-hidden="true">
            <InfoIcon />
          </span>
          <span />
        </div>
        <div className="article-content">
          <p className="article-meta">
            {article.sourceName} <span aria-hidden="true">·</span> {article.sourceLocation} <SentimentBadge label={article.sentimentLabel} />
          </p>
          <h3>{article.title}</h3>
          <div
            aria-label={`Framing distribution: left ${left} percent, center ${center} percent, right ${right} percent`}
            className="bias-meter"
            role="img"
          >
            <span className="bias-left" style={{ width: `${left}%` }}>
              {left >= 10 ? `L ${left}%` : ""}
            </span>
            <span className="bias-center" style={{ width: `${center}%` }}>
              {center >= 18 ? `Center ${center}%` : ""}
            </span>
            <span className="bias-right" style={{ width: `${right}%` }}>
              {right >= 10 ? `Right ${right}%` : ""}
            </span>
          </div>
          <p className="source-count">1 source</p>
        </div>
      </Link>
    </article>
  );
}

export default async function Page() {
  const articles = await getArticlesForHome();

  return (
    <main className="biasly-page">
      <header className="site-header">
        <div className="biasly-container header-main">
          <button aria-label="Open menu" className="menu-button" type="button">
            <HamburgerIcon />
          </button>
          <a className="brand" href="#top" aria-label="Biasly News home">
            biasly<small>News</small>
          </a>
          <nav className="header-nav" aria-label="Primary navigation">
            <a aria-current="page" href="#top">Home</a>
            <a href="#foryou">For You</a>
            <a href="#local">Local</a>
            <a href="#blindspot">Blindspot</a>
          </nav>
          <div className="header-actions">
            <button className="header-subscribe" type="button">Subscribe</button>
            <HeaderAuth />
          </div>
        </div>
        <div className="topic-bar">
          <div className="biasly-container topic-list">
            {topics.map((topic) => (
              <button className="topic-chip" key={topic} type="button">
                {topic} <span aria-hidden="true">+</span>
              </button>
            ))}
          </div>
        </div>
      </header>

      <div className="biasly-container" id="top">
        <section className="hero" aria-labelledby="page-title">
          <div>
            <p className="eyebrow">Balanced news, clearly explained</p>
            <h1 id="page-title">See the story beyond the headline.</h1>
          </div>
          <p className="hero-copy">
            Compare sentiment and AI-estimated framing across the day&apos;s most important stories.
          </p>
        </section>
      </div>

      <section className="content-section" id="top-news" aria-labelledby="top-news-heading">
        <div className="biasly-container">
          <div className="section-heading">
            <h2 id="top-news-heading">Top News</h2>
          </div>
          <div className="article-grid">
            {articles.length > 0 ? (
              articles.map((article) => <ArticleCard article={article} key={article.slug} />)
            ) : (
              <p className="empty-state">No analyzed articles yet. Run the scrape and analysis pipeline to populate stories.</p>
            )}
          </div>
          <p className="disclaimer">
            Framing indicators are AI-estimated from article text and should not be treated as objective fact.
          </p>
        </div>
      </section>

      <footer className="site-footer" id="about">
        <div className="biasly-container footer-content">
          <div className="footer-brand-block">
            <span className="footer-brand">biasly</span>
            <p className="footer-copy">Balanced news coverage,<br />powered by AI.</p>
          </div>
          <div className="footer-columns">
            <div className="footer-column">
              <h3>Company</h3>
              <a href="#about">About</a>
              <a href="#careers">Careers</a>
              <a href="#press">Press</a>
              <a href="#contact">Contact</a>
            </div>
            <div className="footer-column">
              <h3>Help</h3>
              <a href="#help">Help Center</a>
              <a href="#guides">Guides</a>
              <a href="#privacy">Privacy Policy</a>
              <a href="#terms">Terms of Service</a>
            </div>
            <div className="footer-column">
              <h3>Connect</h3>
              <div className="social-links">
                <a aria-label="X" href="#x"><XIcon /></a>
                <a aria-label="LinkedIn" href="#linkedin"><LinkedInIcon /></a>
                <a aria-label="YouTube" href="#youtube"><YouTubeIcon /></a>
              </div>
            </div>
          </div>
        </div>
        <div className="biasly-container footer-bottom">
          <p>© 2026 Biasly News. All rights reserved.</p>
        </div>
      </footer>
    </main>
  );
}
