import Link from "next/link";
import {
  BarChart3,
  BookMarked,
  Download,
  FileDown,
  Highlighter,
  ListTree,
  LockKeyhole,
  Search,
} from "lucide-react";
import { chromeStoreUrl, extensionRepoUrl, websiteRepoUrl } from "@/lib/seo";
import { SiteFooter, SiteHeader } from "@/components/site-header";

const steps = [
  {
    icon: ListTree,
    title: "1. Open a supported X Article",
    body: "Visit any long-form article on x.com or twitter.com with two or more sections. XIndex inserts the Reading Map at the top of X's right column, or beside the prose in Focus mode, matching X's Default or Lights out theme.",
  },
  {
    icon: Highlighter,
    title: "2. Highlight passages in place",
    body: "Select text in the article and choose Highlight. XIndex marks the passage on the page and saves it locally with surrounding context, author metadata, and timestamp. Clicking any mark opens a popover to edit notes, open Library, or remove the highlight.",
  },
  {
    icon: BookMarked,
    title: "3. Build one unified local Library",
    body: "Save the current post or article from the popup, or import from X's Bookmarks page without modifying your X bookmarks. Open an item in Library to review the saved text together with its linked highlights and jump directly back to any passage on X.",
  },
  {
    icon: FileDown,
    title: "4. Export Obsidian Markdown or JSON",
    body: "Download one article as a single .md file with unified YAML frontmatter (title, author, source, published, saved, type, tags, xtoc_id), or bulk-export selected or all items as an Obsidian Markdown ZIP or JSON v1 archive.",
  },
];

const docNav = [
  { id: "start", label: "Start here" },
  { id: "workflow", label: "Reading workflow" },
  { id: "library", label: "Library & export" },
  { id: "analytics", label: "Opt-in analytics" },
  { id: "boundaries", label: "Current boundaries" },
  { id: "questions", label: "Common questions" },
];

export function DocsPageView() {
  return (
    <div className="xi-page">
      <SiteHeader active="docs" />

      <main id="main" className="xi-docs-main">
        <div className="xi-container xi-docs-layout">
          <aside className="xi-docs-aside" aria-label="Documentation sections">
            <p className="xi-eyebrow">Documentation</p>
            <nav>
              {docNav.map((item, idx) => (
                <a key={item.id} href={`#${item.id}`}>
                  <span>0{idx + 1}</span>
                  <strong>{item.label}</strong>
                </a>
              ))}
            </nav>
            <div className="xi-docs-aside-note">
              <p>XIndex was formerly named XTOC. Existing Chrome Web Store installs and local data migrate automatically without losing highlights or bookmarks.</p>
            </div>
          </aside>

          <div className="xi-docs-content">
            <section className="xi-docs-sec" id="start">
              <p className="xi-eyebrow">How XIndex works</p>
              <h1>Read long X articles with structure. Keep what matters locally.</h1>
              <p className="xi-docs-lead">
                XIndex (formerly XTOC) is an open-source Chrome extension for X/Twitter Articles. It
                adds an inline Reading Map, persistent in-place highlights, local bookmarks, and
                Obsidian Markdown or JSON export, with an optional local Analytics module for X
                Premium accounts.
              </p>
              <div className="xi-hero-actions">
                <a
                  className="xi-btn-primary"
                  href={chromeStoreUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <Download aria-hidden="true" size={16} />
                  <span>Add to Chrome</span>
                </a>
                <Link className="xi-btn-secondary" href="/article">
                  <span>Open interactive demo</span>
                </Link>
              </div>
            </section>

            <section className="xi-docs-sec" id="workflow">
              <p className="xi-eyebrow">01 / Reading workflow</p>
              <h2>From article to lasting notes</h2>
              <div className="xi-docs-cards">
                {steps.map((step) => {
                  const Icon = step.icon;
                  return (
                    <article key={step.title} className="xi-doc-card">
                      <Icon aria-hidden="true" size={18} />
                      <h3>{step.title}</h3>
                      <p>{step.body}</p>
                    </article>
                  );
                })}
              </div>
            </section>

            <section className="xi-docs-sec" id="library">
              <p className="xi-eyebrow">02 / Library &amp; export</p>
              <h2>Local storage, portable plain text</h2>
              <div className="xi-docs-cards">
                <article className="xi-doc-card">
                  <Search aria-hidden="true" size={18} />
                  <h3>Search across everything you kept</h3>
                  <p>
                    Filter highlights and bookmarks by passage text, article title, author handle,
                    tags, or notes. Highlights stay grouped under their source article and link back
                    to the exact spot on X.
                  </p>
                </article>
                <article className="xi-doc-card">
                  <Highlighter aria-hidden="true" size={18} />
                  <h3>Reading Map highlight dots</h3>
                  <p>
                    Each heading in the Reading Map shows an amber dot (and count when two or more
                    highlights exist) whenever that section contains saved highlights, so you can
                    re-find annotations at a glance.
                  </p>
                </article>
                <article className="xi-doc-card">
                  <FileDown aria-hidden="true" size={18} />
                  <h3>Obsidian Markdown &amp; JSON v1</h3>
                  <p>
                    Export a single article note or a ZIP of Obsidian-ready Markdown files with
                    YAML frontmatter, or export JSON (version 1) for scripts and backups. Exports
                    are local downloads only.
                  </p>
                </article>
                <article className="xi-doc-card">
                  <LockKeyhole aria-hidden="true" size={18} />
                  <h3>Optional BYOK AI suggestions</h3>
                  <p>
                    AI tag and summary suggestions are off by default. When you configure an
                    OpenAI-compatible endpoint, XIndex requests host access only for that provider
                    origin and keeps your API key in session storage or AES-GCM encrypted IndexedDB.
                  </p>
                </article>
              </div>
            </section>

            <section className="xi-docs-sec" id="analytics">
              <p className="xi-eyebrow">03 / Opt-in analytics</p>
              <h2>Secondary local module for X Premium creators</h2>
              <div className="xi-doc-callout">
                <BarChart3 aria-hidden="true" size={18} />
                <div>
                  <h3>Quiet until you opt in</h3>
                  <p>
                    If you do not use X Premium Analytics, you can ignore the Analytics tab
                    completely. When you choose to connect it, XIndex opens X&apos;s own analytics
                    pages in an inactive tab while you are signed in and keeps a local history in
                    IndexedDB. It is your own account data on this device, never usage telemetry and
                    never uploaded.
                  </p>
                </div>
              </div>
            </section>

            <section className="xi-docs-sec" id="boundaries">
              <p className="xi-eyebrow">04 / Current boundaries</p>
              <h2>What XIndex does today</h2>
              <p>
                XIndex targets desktop Chrome on supported <code>x.com</code> and{" "}
                <code>twitter.com</code> long-form articles and posts. Heading navigation depends on
                headings present in the article.
              </p>
              <div className="xi-doc-callout">
                <LockKeyhole aria-hidden="true" size={18} />
                <div>
                  <p>
                    Saved highlights and bookmarks stay in <code>chrome.storage.local</code>; XIndex
                    does not sync to a cloud server, run on arbitrary web pages, or collect usage
                    analytics.
                  </p>
                </div>
              </div>
            </section>

            <section className="xi-docs-sec" id="questions">
              <p className="xi-eyebrow">05 / Common questions</p>
              <h2>Before you start</h2>
              <div className="xi-docs-cards">
                <article className="xi-doc-card">
                  <h3>Does it work on every X post?</h3>
                  <p>
                    The Reading Map appears on long-form X Articles that contain at least two
                    sections. You can still save ordinary posts to your local Bookmarks from the
                    extension popup or import them from X&apos;s Bookmarks page.
                  </p>
                </article>
                <article className="xi-doc-card">
                  <h3>How do I open or restore the Reading Map?</h3>
                  <p>
                    Open a long article on X. The contents appear at the top of the right column or
                    beside the article in Focus mode. Pop them out into a floating panel from the
                    contents menu, or right-click the page and choose Show Table of Contents. Re-enable
                    hidden contents in Settings.
                  </p>
                </article>
                <article className="xi-doc-card">
                  <h3>Will upgrading from XTOC keep my existing data?</h3>
                  <p>
                    Yes. XIndex keeps the same Chrome Web Store item ID and the same local storage
                    keys, so existing highlights, bookmarks, settings, and exports continue working
                    without migration steps.
                  </p>
                </article>
                <article className="xi-doc-card">
                  <h3>Is this website connected to my extension library?</h3>
                  <p>
                    No. The interactive demos on this website run entirely on sample data and never
                    read or write your browser extension storage.
                  </p>
                </article>
              </div>

              <div className="xi-docs-links">
                <Link href="/privacy">Privacy Policy</Link>
                <a href={extensionRepoUrl} target="_blank" rel="noopener noreferrer">
                  Extension source
                </a>
                <a href={websiteRepoUrl} target="_blank" rel="noopener noreferrer">
                  Website source
                </a>
                <a href={chromeStoreUrl} target="_blank" rel="noopener noreferrer">
                  Chrome Web Store
                </a>
              </div>
            </section>
          </div>
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}
