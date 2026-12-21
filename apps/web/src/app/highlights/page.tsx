import Link from "next/link";
import { pageMetadata } from "@/lib/seo";
import { SiteFooter, SiteHeader } from "@/components/site-header";
import { XIndexWorkbench } from "@/components/xindex-workbench";

export const metadata = pageMetadata("clips");

export default function Page() {
  return (
    <div className="xi-page">
      <SiteHeader active="highlights" />
      <main id="main" className="xi-subpage-main">
        <div className="xi-container">
          <div className="xi-subpage-head">
            <p className="xi-eyebrow">Interactive Demo · Sample Data Only</p>
            <h1>Highlights &amp; Unified Library Playground</h1>
            <p>
              Search highlights, edit tags and notes, jump directly back to a passage in the sample
              article, or download Obsidian Markdown and JSON exports.{" "}
              <Link href="/privacy" className="xi-link-inline">
                Local-first privacy details
              </Link>
            </p>
          </div>
          <XIndexWorkbench initialTab="highlights" />
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
