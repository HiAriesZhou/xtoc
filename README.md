<h1 align="center">
  <img src="apps/extension/assets/brand/wordmark.svg" width="280" alt="XTOC">
</h1>

<p align="center">
  <strong>Read long on X. Keep what matters.</strong><br>
  A local-first Chrome extension for X/Twitter Articles: inline Reading Map table of contents, persistent in-place highlights, local bookmarks, and Obsidian Markdown export.
</p>

<p align="center">
  English · <a href="README.zh-CN.md">中文</a>
</p>

<p align="center">
  <a href="https://github.com/HiAriesZhou/xtoc/releases"><img src="https://img.shields.io/badge/version-26.12.1-blue" alt="Version 26.12.1"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-green" alt="MIT License"></a>
  <a href="https://chromewebstore.google.com/detail/nbdgpckkcfkomnmdefinikjijgljgjfp?utm_source=item-share-cb"><img src="https://img.shields.io/chrome-web-store/size/nbdgpckkcfkomnmdefinikjijgljgjfp" alt="Chrome Web Store"></a>
</p>

<p align="center">
  <a href="https://chromewebstore.google.com/detail/nbdgpckkcfkomnmdefinikjijgljgjfp?utm_source=item-share-cb"><img src="https://img.shields.io/badge/Chrome-Install-4285F4?logo=googlechrome&logoColor=white" alt="Install for Chrome"></a>
</p>

**A star won't fix bugs, but it makes the person fixing them happy.**

XTOC is a local-first Chrome extension for X/Twitter Articles: inline Reading Map table of contents, persistent in-place highlights, local bookmarks, and Obsidian-ready Markdown or JSON export.

## Video demo

https://github.com/user-attachments/assets/b107995f-3b2a-4432-9530-48a93c886aa3

The 40-second recording is an earlier XTOC version: open the contents, jump between sections, save a passage, add a tag, and export. In-place highlights, reading map dots, the in-article popover, and unified article views are described below.

[Try the interactive demo](https://xtoc.arieszhou.com/)

## How it works

1. **Navigate with the reading map.** Open a long-form article and its contents appear in X's right column, above the recommendations, and stay in view while you read. In Focus mode they sit beside the article. Headings with saved highlights display an amber indicator dot.
2. **Highlight, underline, and comment in place.** Select text and use the floating capsule to highlight, underline, or write a comment. XTOC marks the passage directly in the article and stores it locally with its article, author when available, timestamps, and surrounding context. Click any saved mark to switch or remove its style or open its comment; click the inline comment badge beside an annotated passage to read, edit, delete, or open it in Library. Marks and badges return when you reopen the article.
3. **Organize and export.** Open Library to read saved articles alongside all their linked highlights, jump back to the exact highlighted passage on X, tag or annotate items, and export a single note or a full ZIP in Obsidian-style Markdown or JSON v1.

## Features

- **Article navigation & reading map** — heading detection for X.com and Twitter.com long-form articles. Articles with two or more sections show a quiet contents module that follows X's Default or Lights out theme and accent color, highlights the current section, marks sections that contain your highlights with an amber indicator, and collapses to one line. Its menu pops it out as a draggable floating panel that remembers its position, or hides it on articles (turn it back on in **Settings**). Narrow windows without X's right column show no module; use the floating panel there.
- **In-place highlights, underlines, comments & jump-back** — select text to highlight, underline, or comment in the article from a compact floating capsule. XTOC stores each item locally with its article, author when available, timestamps and surrounding context, then restores it when you return. Clicking a saved mark reopens the capsule to switch or remove the style (preserving any comment on a quiet dotted anchor) or open its comment; annotated marks show an inline comment badge that opens a compact card to read, edit, delete, or open in Library. From Library, clicking the article link in a highlight detail drawer or **Jump** on a linked highlight in a bookmark returns to the article and scrolls straight to that passage.
- **Bookmarks & unified article detail** — save the current article or post with **Save to Bookmarks** in the popup, or import from your X Bookmarks page. Open any saved item in Library to see its full saved text, tags, notes, and linked highlights together, and export that single article as `.md`. Imports only read loaded previews and never change your X bookmarks.
  Repeat imports can stop at the previous import for the same account and list. **Scan all bookmarks** in the import menu checks older bookmarks too. The first run, an unrecognized list, or an invalid import record requires a full scan; page loading failures can still require a retry. On the Bookmarks page, the XTOC popup offers the same import controls and progress, so you can start again after closing the import bar. Keep the tab visible while importing; it waits while the tab is in the background.
- **Opt-in local X Analytics** — for X Premium accounts, a separate, opt-in local reading of your own X Analytics. Before syncing, Analytics stays out of the way with a clear introduction and a local sample preview; once synced, it shows the period in brief, reach and engagement trends, follows versus unfollows, separate account activity totals, content medians and top-post concentration, when your posts and your audience are most active, which formats work, which accounts your replies pay off with, captured incoming and outgoing interactions, and audience breakdowns. Overview, Content, Interactions and Audience have separate views. Date ranges use complete UTC days; incomplete periods are not compared. Missing metrics remain unknown. Posts show captured lifetime totals; relative scores require at least five earlier same-kind captures at 48–50 hours.
  **Sync from X** opens X Analytics in a background tab of the same browser, where you are signed in, so X loads its own data, then reads your Mentions timeline the same way; XTOC keeps a copy of those responses and closes the tab. It sends no requests of its own and needs no API key. If sync stops working, the account overview and content CSVs exported from X Analytics can be imported instead. Sync checks history in resumable date windows: first 56 daily totals, then up to one year available through X’s controls. Incomplete windows stay marked; missing values are never zero. Analytics → Data & Sync offers manual, daily-on-visit, or six-hour background updates; automatic updates are off by default and existing consent is preserved. Brief inactive tabs do not take focus; Pause stops automatic work. History stays in local IndexedDB, with the previous storage copy retained during migration. Repeated syncs build a longer history than X shows and record how each post grew; opening a post's own X analytics page adds its first 48 hours and audience. You can download a Markdown digest or, with AI set up, ask for a short reading that receives only aggregate numbers.
- **No reload after updates** — X tabs that were already open keep working when XTOC is installed or updated.

Open **Library** from the popup or the contents menu. Library contains Bookmarks and Highlights. Analytics and Settings have independent entries in the popup and shared page navigation:

- **Bookmarks** — search, tag, annotate, inspect linked highlights in the article detail view, delete and export saved articles and posts.
- **Highlights** — search, filter, tag, annotate, jump back to the original passage on X, delete and export your saved passages.
- **Analytics** — opt-in local reading of your X Premium account's performance; Data & Sync manages accounts, CSV imports and automatic updates.
- **Settings** — article contents display, optional AI, about and privacy.

Highlights and bookmarks export as Obsidian-style Markdown: a ZIP with one note per article or post (or a single `.md` from an article detail view), unified YAML properties (`title`, `author`, `source`, `published`, `saved`, `type`, `tags`, `xtoc_id`), and highlights as quote callouts. Highlights can also be exported as JSON v1. You can export everything or only selected items.

Optional AI suggests up to three tags and a short summary for one bookmark at a time. In **Settings**, pick a provider (OpenAI, Anthropic Claude, Google Gemini, DeepSeek, OpenRouter, Qwen, Moonshot Kimi, xAI Grok, or any OpenAI-compatible URL), paste your API key and connect; XTOC lists that provider's models and preselects a fast one. It sends only that bookmark's saved text and your existing tag names; notes are never sent. Nothing changes until you choose **Apply**. By default the key is kept only for the browser session; turn on **Remember on this device** to keep it encrypted in the extension's own storage on this device. It is never synced, exported or readable by X pages. Provider charges apply.

Everything stays in your browser, with no separate XTOC account; analytics data is never exported with highlights and can be deleted per account in Analytics → Data & Sync. XTOC restores saved highlights in the original article from local data and does not sync them to a cloud service.

## Install

Install XTOC from the [Chrome Web Store](https://chromewebstore.google.com/detail/nbdgpckkcfkomnmdefinikjijgljgjfp?utm_source=item-share-cb).

<details>
<summary>Install from source</summary>

```bash
git clone https://github.com/HiAriesZhou/xtoc.git
cd xtoc/apps/extension
npm install
npm run build
```

Then open `chrome://extensions/`, enable Developer mode, choose **Load unpacked**, and select `dist/chromium`.

</details>

## Development

Run extension commands, including DashBye, from `apps/extension/`. Paths below are relative to that directory. The website lives in [`apps/web/`](apps/web/README.md); each app has its own npm lockfile, with no root workspace.

```bash
npm run dev
npm test
npm run build
```

For day-to-day debugging, `npm run build:dev` additionally writes `dist/chromium-dev` at the repository root (other builds stay in `apps/extension/dist/`): the same build renamed **XTOC (Development)** with an orange, striped toolbar icon, so it is easy to tell apart from the store version. Load that folder instead of `dist/chromium`; it gets its own extension ID and local storage, which stay with that folder path, so later `build:dev` runs update it in place. Release ZIPs always use the unbranded builds.

`npm run build:zip` builds Chrome and writes `release/xtoc-chrome-v<version>.zip` for store upload. It checks the archive, manifest version and production branding.

XTOC is maintained and tested for Chrome. The unpacked build uses Manifest V3 in `dist/chromium`.

## Privacy

Saved text, highlights, tags, notes, settings and bookmark import progress (your X handle and recent bookmark IDs, so repeat imports can stop early) remain in `chrome.storage.local`; the `unlimitedStorage` permission keeps saved article bodies from hitting the default local quota and grants no site access. The `scripting` permission lets XTOC restart itself in X tabs that were already open when it is installed or updated, so they work without a reload; it adds no sites beyond X/Twitter. The `alarms` permission only continues an X Analytics sync you started, or runs one you opted into. Your own X Analytics history stays in the extension's IndexedDB on this device and is not part of highlight exports. Exports are user-triggered downloads. Optional AI sends one bookmark's saved text and your tag names directly to the configured provider, only when you ask. AI host access is requested for that provider only; page scripts remain limited to X/Twitter. The API key lives in extension session storage, or, if you choose **Remember on this device**, encrypted (AES-GCM, non-extractable browser key) in the extension's IndexedDB; this keeps it out of plain-text files but does not protect against someone who controls the device. It is never synced, exported or saved with your library. **Remove key** deletes it everywhere and revokes that provider permission. There is no telemetry, X credential collection, cloud library storage or automatic upload.

## Project links

[Product website](https://xtoc.arieszhou.com) · [By AriesZhou](https://x.com/AriesZhou) · [Contributing](apps/extension/CONTRIBUTING.md)

## License

MIT. See [LICENSE](LICENSE).
