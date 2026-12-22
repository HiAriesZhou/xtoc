import Image from "next/image";
import Link from "next/link";
import {
  ArrowRight,
  BookMarked,
  Check,
  Download,
  FileDown,
  Highlighter,
  ListTree,
  LockKeyhole,
  ShieldCheck,
} from "lucide-react";
import { chromeStoreUrl, extensionRepoUrl } from "@/lib/seo";
import { SiteFooter, SiteHeader } from "@/components/site-header";
import { XtocWorkbench } from "@/components/xtoc-workbench";

const workflowSteps = [
  {
    index: "01",
    icon: ListTree,
    title: "See the Reading Map beside every long X article",
    body: "Open any X Article with two or more sections. XTOC renders a native-feeling table of contents at the top of X's right column, or in the margin in Focus mode. Collapse it, pop it out as a movable panel, and spot annotated sections at a glance through amber highlight dots.",
  },
  {
    index: "02",
    icon: Highlighter,
    title: "Highlight passages in place and keep them on the page",
    body: "Select text and click Highlight. XTOC marks the passage directly in the article and restores it from local storage when you reload or return later. Click any mark to open the anchored popover to edit a note, remove it, or jump to your Library.",
  },
  {
    index: "03",
    icon: BookMarked,
    title: "Review articles and highlights in one unified Library",
    body: "Save the current post or article, or import from X's Bookmarks page without modifying your X bookmarks. Open an item to see its saved copy alongside every linked highlight, jump back to the exact passage on X, and search across text, authors, tags, and notes.",
  },
  {
    index: "04",
    icon: FileDown,
    title: "Export clean Obsidian Markdown or JSON locally",
    body: "Download a single article as a Markdown note with consistent YAML frontmatter (title, author, source, published, saved, type, tags, xtoc_id), or export selected or all items as a Markdown ZIP or JSON v1 archive.",
  },
];

const permissionFacts = [
  {
    scope: "https://x.com/* and https://twitter.com/*",
    detail: "Content scripts run only on X and Twitter to detect article headings, restore your local highlights, and import from X Bookmarks when you ask.",
  },
  {
    scope: "chrome.storage.local + IndexedDB",
    detail: "Highlights, bookmarks, tags, notes, and preferences stay in your Chrome profile. Optional X Analytics history stays in local IndexedDB. No cloud sync or developer backend.",
  },
  {
    scope: "Optional https://*/* (BYOK AI only)",
    detail: "Off by default. Requested at runtime only for the OpenAI-compatible provider origin you configure. Your API key lives in session storage or AES-GCM encrypted IndexedDB, never in exports.",
  },
  {
    scope: "Opt-in X Premium Analytics",
    detail: "Reads X's own analytics pages in an inactive browser tab only after you click Sync or enable scheduled updates. Not usage telemetry; never uploaded.",
  },
];

const storePreviews = [
  {
    src: "/screenshots/chrome-store-screenshot-1280x800.png",
    alt: "XTOC Reading Map with amber highlight dots and persistent in-place highlights inside an X Article",
    label: "Reading Map + In-place Highlights",
  },
  {
    src: "/screenshots/bookmarks-1280x800.png",
    alt: "XTOC Library unified detail drawer showing saved article and linked highlights with Export .md",
    label: "Unified Library & Bookmarks",
  },
  {
    src: "/screenshots/export-1280x800.png",
    alt: "XTOC Obsidian Markdown and JSON export menu in Highlights",
    label: "Obsidian Markdown & JSON Export",
  },
];

export function HomePage() {
  return (
    <div className="xi-page">
      <SiteHeader active="home" />

      <main id="main">
        <section className="xi-hero">
          <div className="xi-container xi-hero-grid">
            <div className="xi-hero-copy">
              <p className="xi-eyebrow">Chrome Extension · Local-First</p>
              <h1>Turn long X articles into a quiet, local reading library.</h1>
              <p className="xi-hero-lead">
                XTOC is a local-first Chrome extension for X/Twitter Articles: inline Reading Map
                table of contents, persistent in-place highlights with notes, local bookmarks, and
                one-click Obsidian Markdown export. Zero account, zero telemetry.
              </p>
              <div className="xi-hero-actions">
                <a
                  href={chromeStoreUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="xi-btn-primary"
                  aria-label="Add XTOC to desktop Chrome from the Chrome Web Store"
                >
                  <Download aria-hidden="true" size={16} />
                  <span>Add to Chrome</span>
                </a>
                <a href="#workbench" className="xi-btn-secondary">
                  <span>Try interactive demo</span>
                  <ArrowRight aria-hidden="true" size={15} />
                </a>
              </div>
              <ul className="xi-facts-strip" aria-label="Key product guarantees">
                <li><Check aria-hidden="true" size={14} /> 100% local in Chrome</li>
                <li><Check aria-hidden="true" size={14} /> Default &amp; Lights out themes</li>
                <li><Check aria-hidden="true" size={14} /> Open source on GitHub</li>
              </ul>
            </div>

            <div className="xi-hero-card" aria-label="Reading Map preview snapshot">
              <div className="xi-hero-card-head">
                <span>Reading Map</span>
                <span className="xi-hero-card-badge">Inline on X</span>
              </div>
              <ol className="xi-hero-toc">
                <li className="is-active">
                  <span>Why long reads break on a timeline</span>
                  <span className="xi-toc-dot-wrap"><span className="xi-toc-dot" /></span>
                </li>
                <li>
                  <span>Keep a Reading Map beside the prose</span>
                  <span className="xi-toc-dot-wrap">
                    <span className="xi-toc-dot" />
                    <span className="xi-toc-dot-num">2</span>
                  </span>
                </li>
                <li>
                  <span>Highlight in place, never lose context</span>
                  <span className="xi-toc-dot-wrap"><span className="xi-toc-dot" /></span>
                </li>
                <li>
                  <span>One unified library, owned locally</span>
                </li>
              </ol>
              <div className="xi-hero-card-quote">
                <p>
                  <mark className="xi-hl-sample">
                    Good reading is not about remembering every paragraph. It is about knowing
                    where to return.
                  </mark>
                </p>
                <span>Restored automatically on reload · Exportable to Obsidian</span>
              </div>
            </div>
          </div>
        </section>

        <section className="xi-section" id="workbench">
          <div className="xi-container">
            <div className="xi-section-head">
              <p className="xi-eyebrow">Interactive Workbench</p>
              <h2>Try the reader workflow before installing</h2>
              <p>
                Select a passage in the sample article to highlight it in place, click a mark to
                edit its note, inspect the unified Library drawer, or switch between Default and
                Lights out.
              </p>
            </div>
            <XtocWorkbench initialTab="article" />
          </div>
        </section>

        <section className="xi-section xi-section-tinted" id="workflow">
          <div className="xi-container">
            <div className="xi-section-head">
              <p className="xi-eyebrow">Reader-First Architecture</p>
              <h2>Built for reading first, without cluttering X</h2>
            </div>

            <div className="xi-workflow-list">
              {workflowSteps.map((step) => {
                const Icon = step.icon;
                return (
                  <article key={step.index} className="xi-workflow-item">
                    <div className="xi-workflow-num">
                      <span>{step.index}</span>
                      <Icon aria-hidden="true" size={18} />
                    </div>
                    <div>
                      <h3>{step.title}</h3>
                      <p>{step.body}</p>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        <section className="xi-section" id="screens">
          <div className="xi-container">
            <div className="xi-section-head">
              <p className="xi-eyebrow">Inside Chrome</p>
              <h2>What XTOC looks like in practice</h2>
              <p>
                Real extension views rendered from the same source used for the Chrome Web Store
                listing, with mock sample content.
              </p>
            </div>

            <div className="xi-gallery-grid">
              {storePreviews.map((shot) => (
                <figure key={shot.src} className="xi-gallery-card">
                  <div className="xi-gallery-frame">
                    <Image
                      src={shot.src}
                      alt={shot.alt}
                      width={1280}
                      height={800}
                      sizes="(max-width: 900px) 100vw, 33vw"
                    />
                  </div>
                  <figcaption>{shot.label}</figcaption>
                </figure>
              ))}
            </div>
          </div>
        </section>

        <section className="xi-section xi-section-tinted" id="privacy-summary">
          <div className="xi-container">
            <div className="xi-privacy-grid">
              <div className="xi-privacy-intro">
                <p className="xi-eyebrow">Local-First Privacy</p>
                <h2>Narrow permissions. Verifiable claims.</h2>
                <p>
                  XTOC has no account system, no remote sync server, and no usage telemetry. Read
                  the complete permission breakdown or inspect the open-source code directly.
                </p>
                <div className="xi-privacy-links">
                  <Link href="/privacy" className="xi-btn-secondary">
                    <ShieldCheck aria-hidden="true" size={15} />
                    <span>Read Privacy Policy</span>
                  </Link>
                  <a
                    href={extensionRepoUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="xi-link-inline"
                  >
                    <span>Inspect source on GitHub</span>
                    <ArrowRight aria-hidden="true" size={14} />
                  </a>
                </div>
              </div>

              <dl className="xi-perm-list">
                {permissionFacts.map((item) => (
                  <div key={item.scope} className="xi-perm-item">
                    <dt>
                      <LockKeyhole aria-hidden="true" size={14} />
                      <code>{item.scope}</code>
                    </dt>
                    <dd>{item.detail}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>
        </section>

        <section className="xi-cta-band">
          <div className="xi-container xi-cta-inner">
            <div>
              <h2>Read long on X. Keep what matters.</h2>
              <p>Install XTOC for desktop Chrome, or read the short guide first.</p>
            </div>
            <div className="xi-cta-actions">
              <a
                href={chromeStoreUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="xi-btn-primary"
              >
                <Download aria-hidden="true" size={16} />
                <span>Add to Chrome</span>
              </a>
              <Link href="/docs" className="xi-btn-secondary">
                <span>Read documentation</span>
              </Link>
            </div>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
