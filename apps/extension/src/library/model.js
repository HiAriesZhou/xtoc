import { normalizeClipTags } from './tags.js';

// The storage key keeps its published name so existing highlights remain readable.
export const KEYS = {
  articles: 'twitterTocArticles',
  highlights: 'twitterTocExcerpts',
  bookmarks: 'xtocLibraryItems'
};

const X_HOSTS = ['x.com', 'twitter.com', 'www.x.com', 'www.twitter.com'];
const RESERVED_IDS = ['__proto__', 'constructor', 'prototype'];

export const now = () => new Date().toISOString();
export const cleanText = (value, max = 1000000) =>
  typeof value === 'string' ? value.slice(0, max) : '';
export const validId = (value) =>
  typeof value === 'string' && /^[\w-]{1,160}$/.test(value) && !RESERVED_IDS.includes(value);

export function safeUrl(value) {
  try {
    const url = new URL(value);
    const allowed = ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password;
    return allowed ? url.href : '';
  } catch {
    return '';
  }
}

export function xUrl(value) {
  const href = safeUrl(value);
  if (!href) return '';
  const url = new URL(href);
  if (url.protocol !== 'https:' || !X_HOSTS.includes(url.hostname)) return '';
  url.hostname = 'x.com';
  url.search = '';
  url.hash = '';
  return url.href;
}

export function contentId(value) {
  const url = xUrl(value);
  if (!url) throw new Error('Only X/Twitter sources can be saved.');
  const status = url.match(/\/(?:status|statuses|article)\/(\d+)/)?.[1];
  if (status) return `article_${status}`;
  let hash = 0;
  for (const ch of url) hash = ((hash << 5) - hash + ch.charCodeAt(0)) | 0;
  return `article_${Math.abs(hash)}`;
}

export function readState(raw = {}) {
  const highlights = raw[KEYS.highlights] || {};
  return {
    articles: raw[KEYS.articles] || {},
    highlights,
    // Compatibility alias for callers and data created before the rename.
    clips: highlights,
    bookmarks: raw[KEYS.bookmarks] || {}
  };
}

export function writeState(state) {
  return {
    [KEYS.articles]: state.articles,
    [KEYS.highlights]: state.highlights || state.clips || {},
    [KEYS.bookmarks]: state.bookmarks
  };
}

export function cleanArticle(article) {
  if (!article || !validId(article.id)) throw new Error('Invalid article ID.');
  // Identity and dedupe use canonical only; url keeps the safe original visit link.
  const canonicalUrl = xUrl(article.canonicalUrl || article.url);
  if (!canonicalUrl) throw new Error('Invalid X source URL.');
  const url = safeUrl(article.url) || canonicalUrl;
  return {
    id: article.id,
    url,
    canonicalUrl,
    title: cleanText(article.title, 1000),
    authorName: cleanText(article.authorName, 300),
    authorHandle: cleanText(article.authorHandle, 100),
    publishedAt: cleanText(article.publishedAt, 50) || null,
    platform: 'x.com',
    createdAt: cleanText(article.createdAt, 50) || now(),
    updatedAt: cleanText(article.updatedAt, 50) || now()
  };
}

function cleanOffset(value) {
  return Number.isInteger(value) && value >= 0 && value <= 10000000 ? value : null;
}

export const HIGHLIGHT_STYLES = ['highlight', 'underline', 'comment'];
export const normalizeHighlightStyle = (value) =>
  HIGHLIGHT_STYLES.includes(value) ? value : 'highlight';

export function cleanHighlight(highlight) {
  if (!validId(highlight?.id) || !validId(highlight?.articleId))
    throw new Error('Invalid highlight.');
  const text = cleanText(highlight.text);
  const startOffset = cleanOffset(highlight.startOffset);
  const endOffset = cleanOffset(highlight.endOffset);
  const tags = normalizeClipTags(highlight.tags).slice(0, 100);
  const note = cleanText(highlight.note, 50000);
  const rawStyle = normalizeHighlightStyle(highlight.style);
  const style = rawStyle === 'comment' && !note.trim() && tags.length === 0 ? 'highlight' : rawStyle;
  return {
    id: highlight.id,
    articleId: highlight.articleId,
    text,
    contextBefore: cleanText(highlight.contextBefore, 10000),
    contextAfter: cleanText(highlight.contextAfter, 10000),
    pageUrl: safeUrl(highlight.pageUrl),
    root: cleanText(highlight.root, 100),
    startOffset,
    endOffset: endOffset === null || endOffset < startOffset ? null : endOffset,
    selectionLength: text.length,
    source: 'x.com',
    createdAt: cleanText(highlight.createdAt, 50) || now(),
    updatedAt: cleanText(highlight.updatedAt, 50) || now(),
    style,
    tags,
    note
  };
}

// Kept as a source-compatible alias for extensions that imported the old helper.
export const cleanClip = cleanHighlight;

export function cleanBookmark(bookmark, id) {
  return {
    id,
    kind: bookmark.kind === 'post' ? 'post' : 'article',
    markdown: cleanText(bookmark.markdown),
    fromXBookmarks: bookmark.fromXBookmarks === true || bookmark.bookmarked === true,
    capturedAt: cleanText(bookmark.capturedAt, 50),
    updatedAt: cleanText(bookmark.updatedAt, 50),
    tags: normalizeClipTags(bookmark.tags).slice(0, 100),
    note: cleanText(bookmark.note, 50000),
    summary: cleanText(bookmark.summary, 5000),
    summaryModel: cleanText(bookmark.summaryModel, 200),
    sortKey: Number.isFinite(bookmark.sortKey)
      ? bookmark.sortKey
      : Date.parse(bookmark.capturedAt) || 0
  };
}

function articleFields(state, id, fallbackUrl = '') {
  const article = state.articles[id] || {};
  return {
    title: article.title || 'Untitled',
    url: article.canonicalUrl || article.url || fallbackUrl,
    authorName: article.authorName || '',
    authorHandle: article.authorHandle || '',
    publishedAt: article.publishedAt || ''
  };
}

const byNewest = (field) => (a, b) => (Date.parse(b[field]) || 0) - (Date.parse(a[field]) || 0);
const highlightsOf = (state) => state.highlights || state.clips || {};

// Bookmarks joined with their article metadata, newest first.
export function bookmarkList(state) {
  const byArticle = new Map();
  for (const highlight of Object.values(highlightsOf(state))) {
    let list = byArticle.get(highlight.articleId);
    if (!list) {
      list = [];
      byArticle.set(highlight.articleId, list);
    }
    list.push({
      ...highlight,
      style: normalizeHighlightStyle(highlight.style),
      tags: highlight.tags || [],
      note: highlight.note || ''
    });
  }
  return Object.values(state.bookmarks)
    .filter((bookmark) => validId(bookmark?.id))
    .map((bookmark) => {
      const highlights = byArticle.get(bookmark.id) || [];
      return {
        ...articleFields(state, bookmark.id),
        ...cleanBookmark(bookmark, bookmark.id),
        highlights,
        // Compatibility alias for older export and AI callers.
        clips: highlights
      };
    })
    .sort((a, b) => b.sortKey - a.sortKey);
}

// Highlights grouped by article. The excerpts alias keeps the JSON v1 shape stable.
export function highlightGroups(state) {
  const groups = new Map();
  for (const highlight of Object.values(highlightsOf(state))) {
    let entry = groups.get(highlight.articleId);
    if (!entry) {
      const article = state.articles[highlight.articleId] || {
        id: highlight.articleId,
        ...articleFields(state, highlight.articleId, highlight.pageUrl)
      };
      entry = { article, highlights: [], latest: -Infinity };
      groups.set(highlight.articleId, entry);
    }
    const createdMs = Date.parse(highlight.createdAt) || 0;
    if (createdMs > entry.latest) entry.latest = createdMs;
    entry.highlights.push({
      ...highlight,
      style: normalizeHighlightStyle(highlight.style),
      tags: highlight.tags || [],
      note: highlight.note || ''
    });
  }
  return [...groups.values()]
    .sort((a, b) => b.latest - a.latest)
    .map(({ article, highlights }) => {
      highlights.sort(byNewest('createdAt'));
      return { article, highlights, excerpts: highlights };
    });
}

export const clipGroups = highlightGroups;

const sameCanonical = (existing, canonicalId) => {
  const url = existing?.canonicalUrl || existing?.url;
  return Boolean(xUrl(url) && contentId(url) === canonicalId);
};

const isReadyImport = (bookmark, article) =>
  Boolean(
    bookmark?.fromXBookmarks &&
      bookmark.markdown?.trim() &&
      article?.title &&
      Number.isFinite(bookmark.sortKey)
  );

function upsertArticle(state, payload, time) {
  const article = cleanArticle(payload.article);
  const incomingId = article.id;
  const canonicalId = contentId(article.canonicalUrl);
  const direct = sameCanonical(state.articles[canonicalId], canonicalId)
    ? state.articles[canonicalId]
    : incomingId !== canonicalId && sameCanonical(state.articles[incomingId], canonicalId)
      ? state.articles[incomingId]
      : null;
  const sameSource =
    direct || Object.values(state.articles).find((existing) => sameCanonical(existing, canonicalId));
  if (sameSource) article.id = sameSource.id;
  else if (state.articles[article.id])
    throw new Error('Source identity conflicts with an existing article.');
  const old = state.articles[article.id];
  // A bookmark preview keeps the title of a previously saved article.
  const keepTitle = payload.bookmark?.fromXBookmarks && old?.title;
  state.articles[article.id] = {
    ...article,
    createdAt: old?.createdAt || article.createdAt,
    updatedAt: time,
    title: keepTitle ? old.title : article.title || old?.title || 'Untitled',
    authorName: article.authorName || old?.authorName || '',
    authorHandle: article.authorHandle || old?.authorHandle || '',
    publishedAt: article.publishedAt || old?.publishedAt || null
  };
  return { id: article.id, incomingId };
}

function sortKeyFor(old, incoming, time) {
  if (Number.isFinite(old?.sortKey)) return old.sortKey;
  if (Number.isFinite(incoming?.sortKey)) return incoming.sortKey;
  return old ? cleanBookmark(old, old.id).sortKey : Date.parse(time);
}

function capture(state, payload, time) {
  // A repeated bookmark-page preview must not rewrite an already usable record.
  if (payload.bookmark?.fromXBookmarks) {
    const article = cleanArticle(payload.article);
    const canonicalId = contentId(article.canonicalUrl);
    const directBookmark = state.bookmarks[canonicalId];
    const directArticle = state.articles[canonicalId];
    if (directBookmark && sameCanonical(directArticle, canonicalId)) {
      if (isReadyImport(directBookmark, directArticle)) return { duplicate: true, id: canonicalId };
    } else {
      const existing = importedBookmarks(state).get(canonicalId);
      if (existing?.ready) return { duplicate: true, id: existing.id };
    }
  }
  const { id } = upsertArticle(state, payload, time);
  const old = state.bookmarks[id];
  const input = cleanBookmark({ ...payload.bookmark, capturedAt: time, updatedAt: time }, id);
  const keepText = old?.markdown && (input.fromXBookmarks || !input.markdown);
  state.bookmarks[id] = {
    ...input,
    ...old,
    ...(keepText
      ? {}
      : { markdown: input.markdown, kind: input.kind, capturedAt: old?.capturedAt || time }),
    fromXBookmarks: Boolean(old?.fromXBookmarks || input.fromXBookmarks),
    sortKey: sortKeyFor(old, payload.bookmark, time),
    updatedAt: time
  };
  return { duplicate: Boolean(old), id };
}

export function importedBookmarks(state) {
  const items = new Map();
  for (const [id, bookmark] of Object.entries(state.bookmarks)) {
    const article = state.articles[id];
    const url = xUrl(article?.canonicalUrl || article?.url);
    if (!url) continue;
    items.set(contentId(url), {
      id,
      ready: isReadyImport(bookmark, article)
    });
  }
  return items;
}

function sameHighlightOccurrence(existing, incoming) {
  if (existing.text !== incoming.text) return false;
  const existingHasOffsets =
    Number.isInteger(existing.startOffset) && Number.isInteger(existing.endOffset);
  const incomingHasOffsets =
    Number.isInteger(incoming.startOffset) && Number.isInteger(incoming.endOffset);
  if (existingHasOffsets && incomingHasOffsets) {
    if (existing.startOffset !== incoming.startOffset || existing.endOffset !== incoming.endOffset) {
      return false;
    }
    if (existing.root && incoming.root && existing.root !== incoming.root) {
      return false;
    }
  }
  return true;
}

function saveHighlight(state, payload, time) {
  const { id, incomingId } = upsertArticle(state, payload, time);
  const highlight = cleanHighlight(payload.highlight || payload.clip);
  if (highlight.articleId !== incomingId) throw new Error('Highlight source mismatch.');
  highlight.articleId = id;
  const duplicate = Object.values(highlightsOf(state)).find(
    (item) => item.articleId === id && sameHighlightOccurrence(item, highlight)
  );
  if (duplicate) return { duplicate: true, highlight: duplicate };
  state.highlights[highlight.id] = highlight;
  return { duplicate: false, article: state.articles[id], highlight, excerpt: highlight };
}

function edit(state, payload, time) {
  const field = ['highlight', 'clip'].includes(payload.type) ? 'highlights' : 'bookmarks';
  const records = field === 'highlights' ? highlightsOf(state) : state.bookmarks;
  const record = records[payload.id];
  if (!record) throw new Error('This item no longer exists.');
  if (
    payload.expectedUpdatedAt !== undefined &&
    payload.expectedUpdatedAt !== (record.updatedAt || '')
  ) {
    throw new Error('This item changed in another tab. Reopen it before saving.');
  }
  const tags =
    payload.tags !== undefined
      ? normalizeClipTags(payload.tags).slice(0, 100)
      : normalizeClipTags(record.tags).slice(0, 100);
  const note =
    payload.note !== undefined ? cleanText(payload.note, 50000) : cleanText(record.note, 50000);
  const nextStyle =
    field === 'highlights'
      ? normalizeHighlightStyle(payload.style !== undefined ? payload.style : record.style)
      : undefined;
  if (field === 'highlights' && nextStyle === 'comment' && !note.trim() && tags.length === 0) {
    throw new Error('Add a comment or tag, or choose Highlight or Underline.');
  }
  records[payload.id] = {
    ...record,
    tags,
    note,
    ...(field === 'highlights' ? { style: nextStyle } : {}),
    ...(field === 'bookmarks' && payload.summary !== undefined
      ? {
          summary: cleanText(payload.summary, 5000),
          summaryModel: cleanText(payload.summaryModel, 200)
        }
      : {}),
    updatedAt: time
  };
  return {};
}

// Deleting a highlight or bookmark removes its article only when nothing else uses it.
function remove(state, payload) {
  const ids = Array.isArray(payload.ids) ? payload.ids : [];
  if (ids.some((id) => !validId(id))) throw new Error('Invalid selection.');
  const touched = new Set();
  const highlights = highlightsOf(state);
  for (const id of ids) {
    if (['highlight', 'clip'].includes(payload.type)) {
      if (highlights[id]) touched.add(highlights[id].articleId);
      delete highlights[id];
    } else {
      touched.add(id);
      delete state.bookmarks[id];
    }
  }
  if (touched.size) {
    const remainingHighlightArticles = new Set(
      Object.values(highlights).map((highlight) => highlight.articleId)
    );
    for (const articleId of touched) {
      if (!state.bookmarks[articleId] && !remainingHighlightArticles.has(articleId)) {
        delete state.articles[articleId];
      }
    }
  }
  return {};
}

const ACTIONS = {
  capture,
  saveHighlight,
  // Old action name remains accepted for already injected content scripts.
  saveClip: saveHighlight,
  edit,
  delete: remove
};

// The background worker is the sole writer; reducers stay pure for tests.
export function mutate(state, action, payload = {}, time = now()) {
  const handler = ACTIONS[action];
  if (!handler) throw new Error('Unsupported library action.');
  return handler(state, payload, time);
}
