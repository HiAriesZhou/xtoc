import type { Metadata } from "next";
import Link from "next/link";
import { SiteFooter, SiteHeader } from "@/components/site-header";
import styles from "./privacy.module.css";

const title = "Privacy Policy";
const description =
  "How XIndex (formerly XTOC) uses Chrome permissions and stores highlights, bookmarks, and optional local analytics on your device, with no telemetry.";

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: "/privacy" },
  openGraph: { title: "Privacy Policy | XIndex", description, url: "/privacy" },
  twitter: { title: "Privacy Policy | XIndex", description, creator: "@AriesZhou" },
};

export default function PrivacyPage() {
  return (
    <div className="xi-page">
      <SiteHeader active="privacy" />
      <main id="main" className={styles.page}>
        <div className={styles.hero}>
          <p className={styles.eyebrow}>Your reading, on your device</p>
          <h1>Privacy Policy</h1>
          <p className={styles.lead}>
            Your highlights, bookmarks, and notes stay in your browser unless you request optional
            AI suggestions from a provider you configure. XIndex (formerly XTOC) has no telemetry,
            no uploads to the developer, and no automatic cloud sync.
          </p>
          <p className={styles.updated}>Last updated: December 21, 2026 · Extension policy</p>
        </div>

        <section className={styles.section} aria-labelledby="scope">
          <h2 id="scope">01 / What this policy covers</h2>
          <p>
            This policy describes the XIndex browser extension (formerly XTOC), maintained by Aries
            (HiAriesZhou). XIndex provides an inline Reading Map table of contents and persistent
            in-place highlights for supported X.com and Twitter.com long-form articles, a local
            bookmark library with Obsidian Markdown and JSON export, and an optional local copy of
            your own X Analytics. You do not need a separate XIndex account.
          </p>
        </section>

        <section className={styles.section} aria-labelledby="content">
          <h2 id="content">02 / What XIndex reads and saves</h2>
          <p>
            The extension reads article headings and page content to build the Reading Map, navigate
            sections, and let you select a passage. It responds to scrolling, text selection, and
            clicks locally to operate these features; it does not send an activity log to the
            developer.
          </p>
          <p>
            When you choose to highlight a passage, XIndex stores the selected text, nearby text for
            context, the source URL, article title, available author and publication information,
            and save timestamps. Tags and notes you add are also stored. Panel position, visibility,
            and highlight preferences are saved locally. When you open that article again, XIndex
            uses this local copy to mark the passage on the page and show highlight indicators on
            the Reading Map. That mark is not uploaded.
          </p>
          <p>
            Saving the current post or article, or importing from X&apos;s Bookmarks page, stores
            the text X shows, the URL, and the author and time when they are available. Import reads
            only what that page has loaded and does not change your X bookmarks. XIndex remembers
            your X handle and recent bookmark IDs so a later import of the same list can stop early.
          </p>
          <p>
            If you opt in to sync Analytics, XIndex opens X&apos;s own analytics pages and your
            Mentions timeline in an inactive tab in this browser while you are signed in to X. It
            keeps a local copy of the responses X returns: account metrics, post metrics and text,
            audience breakdowns, and the handles and times of replies and mentions. It does not send
            its own requests to X, and it does not store the text of those mentions. This is your
            own account data on this device. It is not a record of how you use the extension, and it
            is not sent to the developer.
          </p>
          <div className={styles.note}>
            <strong>About &ldquo;User activity&rdquo; and &ldquo;Website content&rdquo;</strong>
            <p>
              These Chrome Web Store data categories describe interactions and content that the
              extension handles to provide its features. Local processing is still data processing.
              Reading headings or saving a selection does not mean that XIndex uploads your activity
              or article content.
            </p>
          </div>
        </section>

        <section className={styles.section} aria-labelledby="permissions">
          <h2 id="permissions">03 / Why these permissions are needed</h2>
          <dl className={styles.permissions}>
            <div>
              <dt><code>storage</code></dt>
              <dd>
                Saves highlights, bookmarks, article metadata, tags, notes, analytics sync
                preferences, and display preferences in <code>chrome.storage.local</code> inside
                your local browser profile. Your own X Analytics history is kept in the
                extension&apos;s IndexedDB. XIndex does not use Chrome sync storage.
              </dd>
            </div>
            <div>
              <dt><code>unlimitedStorage</code></dt>
              <dd>
                Raises the local storage quota so saved article and post text can exceed the default
                limit. It grants no access to any website.
              </dd>
            </div>
            <div>
              <dt><code>activeTab</code></dt>
              <dd>
                Lets the popup identify the active tab when you open it, check whether it is an
                X/Twitter page, and communicate with the article&apos;s content script.
              </dd>
            </div>
            <div>
              <dt><code>contextMenus</code></dt>
              <dd>
                Adds the &ldquo;Show Table of Contents&rdquo; right-click menu on x.com and
                twitter.com to open the floating contents panel.
              </dd>
            </div>
            <div>
              <dt><code>scripting</code></dt>
              <dd>
                After install or update, re-injects XIndex&apos;s own script into X and Twitter tabs
                that are already open so they keep working without a reload. It is limited to those
                two sites and does not inject remote code.
              </dd>
            </div>
            <div>
              <dt><code>alarms</code></dt>
              <dd>
                Continues an X Analytics sync you started, and runs a daily or six-hour sync only
                after you opt in. Alarms do not run by default and stop when you pause sync.
              </dd>
            </div>
            <div>
              <dt>X / Twitter access</dt>
              <dd>
                Article access and content scripts are limited to <code>https://x.com/*</code> and{" "}
                <code>https://twitter.com/*</code>. This lets XIndex read supported articles,
                display the Reading Map, save what you choose, and, when you sync, read the
                analytics pages X loads. Optional AI separately requests host access only for the
                provider origin you configure.
              </dd>
            </div>
          </dl>
        </section>

        <section className={styles.section} aria-labelledby="transmission">
          <h2 id="transmission">04 / No telemetry; optional AI requests</h2>
          <p>
            The extension includes no usage telemetry, advertising trackers, or remote error
            reporting. It does not upload article content, saved highlights, bookmarks, analytics
            history, tags, notes, or usage activity to the developer. There is no XIndex backend or
            automatic cross-device synchronization. The Analytics page is a local view of data X
            already showed you; it is not analytics about how you use XIndex.
          </p>
          <p>
            <strong>Opt-in AI suggestions:</strong> If you enable AI and configure an external
            OpenAI-compatible provider endpoint and API key, requesting suggestions sends that
            bookmark&apos;s saved text, title, and existing tag names directly to your configured
            provider only. Personal notes are not sent. The provider handles these requests under
            its own privacy policy.
          </p>
          <p>
            Your API key is stored locally in extension session storage by default. If you choose
            &ldquo;Remember on this device&rdquo;, it is AES-GCM encrypted in the extension&apos;s
            IndexedDB on this device. The key is sent only to your configured provider to
            authenticate requests and is never included in exports.
          </p>
          <p>
            Normal requests made by X/Twitter and Chrome&apos;s extension distribution and update
            services are separate from XIndex&apos;s local processing.
          </p>
        </section>

        <section className={styles.section} aria-labelledby="control">
          <h2 id="control">05 / Retention, deletion, and export</h2>
          <p>
            Saved data stays in your local browser profile until you delete it or remove the
            extension&apos;s local data. There is no automatic expiry or server-side copy held by
            XIndex.
          </p>
          <ul>
            <li>
              <strong>Review or delete:</strong> Open the extension&apos;s Library page to review,
              edit, or delete highlights and bookmarks. Deleting an article&apos;s last highlight
              removes its saved article metadata unless a bookmark still uses that article. Delete
              one account&apos;s Analytics history from Analytics &gt; Data &amp; Sync. Highlight
              and bookmark exports do not include Analytics history.
            </li>
            <li>
              <strong>Remove local extension data:</strong> Uninstalling XIndex removes its local
              extension storage, including settings. Export anything you want to keep first.
            </li>
            <li>
              <strong>Export:</strong> Obsidian Markdown and JSON files are generated locally only
              when you request them. They can include passages, surrounding context, source URLs,
              author information, timestamps, tags, and notes.
            </li>
          </ul>
          <p>
            Downloaded exports are separate files. Deleting highlights or uninstalling XIndex does
            not delete those files or copies you have shared or backed up. You control where they
            go.
          </p>
        </section>

        <section className={styles.section} aria-labelledby="website">
          <h2 id="website">06 / This website and external links</h2>
          <p>
            This website is a product guide and interactive demo. It does not read your
            extension&apos;s highlight library. The demo uses sample content and does not connect to
            extension storage.
          </p>
          <p>
            Visiting the website involves normal network requests to its hosting provider, Vercel;
            local highlight storage does not mean website visits are invisible to a hosting
            provider. Links to X/Twitter, GitHub, and the Chrome Web Store open services with their
            own privacy practices.
          </p>
        </section>

        <section className={styles.section} aria-labelledby="contact">
          <h2 id="contact">07 / Questions and policy changes</h2>
          <p>
            For privacy questions, email{" "}
            <a href="mailto:aries0331.dev@email.com">aries0331.dev@email.com</a>. You can also
            inspect the{" "}
            <a href="https://github.com/HiAriesZhou/xtoc" target="_blank" rel="noopener noreferrer">
              extension source on GitHub
            </a>
            . Avoid posting private highlights or personal data in public issues.
          </p>
          <p>
            This policy will be updated when the extension&apos;s data handling changes. The date
            above identifies the latest revision.
          </p>
          <p>
            <Link href="/docs">Read how XIndex works</Link>
          </p>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
