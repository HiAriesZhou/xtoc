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

XTOC adds an inline table of contents, an optional floating panel, and local highlights that stay on the article to X/Twitter long-form articles.

Public-facing claims should stay aligned with the released extension:

- Detect headings in X/Twitter long-form articles.
- Show the contents in X's right column, or beside the article in Focus mode. Pop them out as a floating panel. The popup saves the current post and opens Library, Analytics and Settings; it does not list headings.
- Select article text and choose `highlight`. The passage stays marked on the article.
- Review saved highlights in Library.
- Save the current post to Bookmarks, or import from X's Bookmarks page without changing those bookmarks.
- Keep an optional local copy of the user's own X Analytics. That is not telemetry.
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
