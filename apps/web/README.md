<h1 align="center">
  <img src="public/wordmark.svg" width="280" alt="XTOC"><br>
  Landing Page
</h1>

<p align="center">
  Public website for XTOC, a browser extension for reading navigation and in-article highlights on X/Twitter long-form articles.
</p>

<p align="center">
  English · <a href="README.zh-CN.md">中文</a>
</p>

## Repository Role

This repository contains the public landing page and public docs for XTOC.

- Extension source: <https://github.com/HiAriesZhou/xtoc>
- Website source: <https://github.com/HiAriesZhou/xtoc/tree/main/apps/web>
- Chrome Web Store: <https://chromewebstore.google.com/detail/nbdgpckkcfkomnmdefinikjijgljgjfp?utm_source=item-share-cb>

## Public Product Copy

XTOC adds a table of contents, a movable reading panel, and local highlights that stay on the article to X/Twitter long-form articles.

Public-facing claims should stay aligned with the released extension:

- Detect headings in X/Twitter long-form articles.
- Show the current article table of contents in the popup.
- Pin and drag a floating TOC panel while reading.
- Select article text and choose `highlight`. The passage stays marked on the article.
- Review saved highlights in Library.
- Export all or selected highlights as Markdown or JSON.
- Store saved highlights locally with `chrome.storage.local`.
- Do not send saved highlights to an external server.

- Privacy policy: [xtoc.arieszhou.com/privacy](https://xtoc.arieszhou.com/privacy)

## Development

```bash
npm run dev
npm run lint
npm run build
```

## Content Guidelines

- Keep this README as an entry point.
- Keep public website copy aligned with the released XTOC extension.
- Keep unreleased planning in private docs.
- Do not describe unreleased integrations as shipped product features.
