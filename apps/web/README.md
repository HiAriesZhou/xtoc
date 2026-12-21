<h1 align="center">
  <img src="public/wordmark.svg" width="240" alt="XIndex"><br>
  Landing Page
</h1>

<p align="center">
  Public website for XIndex (formerly XTOC), an open-source Chrome extension for Reading Map navigation, persistent in-place highlights, local bookmarks, and Obsidian Markdown export on X/Twitter long-form articles.
</p>

<p align="center">
  English · <a href="README.zh-CN.md">中文</a>
</p>

## Repository Role

This directory contains the public landing page, interactive demo workbench, and public documentation for XIndex.

- Extension source: <https://github.com/HiAriesZhou/xtoc>
- Website source: <https://github.com/HiAriesZhou/xtoc/tree/main/apps/web>
- Chrome Web Store: <https://chromewebstore.google.com/detail/nbdgpckkcfkomnmdefinikjijgljgjfp?utm_source=item-share-cb>

## Public Product Copy

XIndex adds an inline Reading Map table of contents (with highlight dots per section), persistent in-place highlights with an anchored popover, a unified local bookmark library, and Obsidian Markdown or JSON export to X/Twitter long-form articles.

Public-facing claims should stay aligned with the released extension:

- Detect headings in X/Twitter long-form articles and show the Reading Map in X's right column, beside Focus mode, or popped out as a floating panel.
- Select article text and choose `Highlight`. The passage stays marked on the article across reloads; clicking a mark opens an in-article popover to edit notes, open Library, or remove it.
- Save the current post or article to Bookmarks, or import from X's Bookmarks page without modifying your X bookmarks.
- Inspect an article and its linked highlights in one unified Library detail drawer and jump back to the exact highlight on X.
- Export one article as Obsidian Markdown (`.md` with unified YAML frontmatter), or bulk-export selected or all items as a Markdown ZIP or JSON v1 archive.
- Optional local X Analytics module for X Premium accounts (progressive disclosure, opt-in only, stored locally in IndexedDB, never telemetry).
- Optional BYOK AI suggestions (off by default, runtime host permission scoped to the configured provider origin only).
- Store saved highlights and bookmarks locally in `chrome.storage.local`; never upload them to a developer server.
- Privacy policy: [xtoc.arieszhou.com/privacy](https://xtoc.arieszhou.com/privacy)

## Development

```bash
npm run dev
npm run lint
npm run build
```

## Content Guidelines

- Keep this README as an entry point.
- Keep public website copy aligned with the released XIndex extension.
- Keep unreleased planning in private docs.
- Do not describe unreleased integrations as shipped product features.
