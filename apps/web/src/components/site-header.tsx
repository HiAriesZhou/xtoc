"use client";

import Image from "next/image";
import Link from "next/link";
import { Download, Github } from "lucide-react";
import { chromeStoreUrl, extensionRepoUrl, websiteRepoUrl } from "@/lib/seo";

type ActiveNav = "home" | "article" | "highlights" | "docs" | "privacy";

export function SiteHeader({ active }: { active: ActiveNav }) {
  return (
    <header className="xi-nav-wrap">
      <div className="xi-nav">
        <Link href="/" className="xi-brand" aria-label="XIndex home">
          <Image src="/wordmark.svg" alt="XIndex" width={116} height={30} priority />
          <span className="xi-brand-formerly">formerly XTOC</span>
        </Link>

        <nav className="xi-nav-links" aria-label="Primary navigation">
          <Link href="/article" aria-current={active === "article" ? "page" : undefined} className={active === "article" ? "is-active" : undefined}>
            Article Demo
          </Link>
          <Link href="/highlights" aria-current={active === "highlights" ? "page" : undefined} className={active === "highlights" ? "is-active" : undefined}>
            Highlights
          </Link>
          <Link href="/docs" aria-current={active === "docs" ? "page" : undefined} className={active === "docs" ? "is-active" : undefined}>
            Docs
          </Link>
          <Link href="/privacy" aria-current={active === "privacy" ? "page" : undefined} className={active === "privacy" ? "is-active" : undefined}>
            Privacy
          </Link>
        </nav>

        <div className="xi-nav-actions">
          <a
            href={extensionRepoUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="xi-icon-link"
            aria-label="XIndex source code on GitHub"
          >
            <Github aria-hidden="true" size={18} />
            <span className="xi-hide-sm">GitHub</span>
          </a>
          <a
            href={chromeStoreUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="xi-btn-primary xi-btn-sm"
            aria-label="Add XIndex to desktop Chrome from the Chrome Web Store"
          >
            <Download aria-hidden="true" size={15} />
            <span className="xi-desktop-label">Add to Chrome</span>
            <span className="xi-mobile-label">Chrome</span>
          </a>
        </div>
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="xi-footer">
      <div className="xi-footer-inner">
        <div className="xi-footer-brand">
          <div className="xi-footer-brand-row">
            <Image src="/wordmark.svg" alt="XIndex" width={104} height={27} />
            <span className="xi-brand-formerly">formerly XTOC</span>
          </div>
          <p>
            Local-first reading tools for X Articles. Reading Map, persistent in-place highlights,
            unified bookmarks, and Obsidian Markdown export in Chrome.
          </p>
        </div>

        <div className="xi-footer-cols">
          <div>
            <h3>Product</h3>
            <ul>
              <li><Link href="/article">Interactive Article Demo</Link></li>
              <li><Link href="/highlights">Highlights &amp; Library Demo</Link></li>
              <li><Link href="/docs">Documentation</Link></li>
              <li><a href={chromeStoreUrl} target="_blank" rel="noopener noreferrer">Chrome Web Store</a></li>
            </ul>
          </div>
          <div>
            <h3>Transparency</h3>
            <ul>
              <li><Link href="/privacy">Privacy Policy</Link></li>
              <li><a href={extensionRepoUrl} target="_blank" rel="noopener noreferrer">Extension Source</a></li>
              <li><a href={websiteRepoUrl} target="_blank" rel="noopener noreferrer">Website Source</a></li>
              <li><a href="https://x.com/AriesZhou" target="_blank" rel="noopener noreferrer">By @AriesZhou</a></li>
            </ul>
          </div>
        </div>
      </div>
      <div className="xi-footer-bottom">
        <span>Open-source Chrome extension. No account, no telemetry, no cloud sync.</span>
        <span>Demo data on this site is sample content separate from your browser extension storage.</span>
      </div>
    </footer>
  );
}
