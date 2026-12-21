import Link from "next/link";
import { pageMetadata } from "@/lib/seo";
import { SiteFooter, SiteHeader } from "@/components/site-header";
import { XIndexWorkbench } from "@/components/xindex-workbench";

export const metadata = pageMetadata("article");

export default function Page() {
  return (
    <div className="xi-page">
      <SiteHeader active="article" />
      <main id="main" className="xi-subpage-main">
        <div className="xi-container">
          <div className="xi-subpage-head">
            <p className="xi-eyebrow">Interactive Demo · Sample Data Only</p>
            <h1>Article &amp; Reading Map Playground</h1>
            <p>
              Select text in the sample article to highlight it in place, click any amber mark to
              edit its note in the popover, or switch between Default and Lights out themes.{" "}
              <Link href="/docs" className="xi-link-inline">
                Read how it works
              </Link>
            </p>
          </div>
          <XIndexWorkbench initialTab="article" />
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
