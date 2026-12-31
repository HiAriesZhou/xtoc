// DOM text-node, offset, and <mark> wrapping helpers for in-page highlights.
import { normalizeHighlightStyle } from '../library/model.js';
import { findArticleContainer } from './page-utils.js';
import { trimSelectionOffsets } from './highlight-utils.js';

export const TOOLBAR_ID = 'xtoc-highlight-toolbar';
export const BUTTON_ID = 'xtoc-highlight-button';
export const UNDERLINE_BUTTON_ID = 'xtoc-underline-button';
export const NOTE_BUTTON_ID = 'xtoc-note-button';
export const POPOVER_ID = 'xtoc-highlight-popover';
export const JUMP_NOTICE_ID = 'xtoc-jump-notice';
export const HIGHLIGHT_CLASS = 'xtoc-highlight';
export const TARGET_CLASS = 'xtoc-highlight-target';
export const COMMENT_BADGE_CLASS = 'xtoc-comment-badge';

const SVG_NS = 'http://www.w3.org/2000/svg';
const CONTEXT_LENGTH = 80;
const ROOT_SELECTORS = [
  ['longform', '[data-testid="longformRichTextComponent"]'],
  ['tweet', '[data-testid="tweetText"]'],
  ['read-view', '[data-testid="twitterArticleReadView"]']
];
const IGNORED_ANCESTORS = `#${TOOLBAR_ID}, #${BUTTON_ID}, #${POPOVER_ID}, #${JUMP_NOTICE_ID}, #twitter-toc-panel, #xtoc-inline-toc, .${COMMENT_BADGE_CLASS}`;

export function rootForSelection(article, range) {
  const commonAncestor =
    range.commonAncestorContainer.nodeType === Node.ELEMENT_NODE
      ? range.commonAncestorContainer
      : range.commonAncestorContainer.parentElement;
  for (const [key, selector] of ROOT_SELECTORS) {
    const candidate = article?.matches?.(selector) ? article : article?.querySelector?.(selector);
    if (candidate?.contains(commonAncestor)) return { key, element: candidate };
  }
  return article ? { key: 'article', element: article } : null;
}

export function rootForKey(article, key) {
  if (key === 'article') return article;
  const selector = ROOT_SELECTORS.find(([name]) => name === key)?.[1];
  const candidate = selector && (article?.matches?.(selector) ? article : article?.querySelector?.(selector));
  return candidate || article;
}

export function findArticleContainerForElement(element) {
  const parentElement = element.nodeType === Node.ELEMENT_NODE ? element : element.parentElement;
  return (
    parentElement?.closest?.('article') ||
    parentElement?.closest?.('[data-testid="twitterArticleReadView"]') ||
    findArticleContainer()
  );
}

function isTextNodeUsable(node) {
  const parent = node.parentElement;
  if (!parent || !node.nodeValue) return false;
  if (parent.closest(IGNORED_ANCESTORS)) return false;
  return !['SCRIPT', 'STYLE', 'NOSCRIPT'].includes(parent.tagName);
}

export function textNodes(root) {
  if (!root) return [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes = [];
  let node = walker.nextNode();
  while (node) {
    if (isTextNodeUsable(node)) nodes.push(node);
    node = walker.nextNode();
  }
  return nodes;
}

export function rootText(root, nodes = textNodes(root)) {
  return nodes.map((node) => node.nodeValue).join('');
}

export function rangeOffset(root, container, offset, nodes = textNodes(root)) {
  if (container.nodeType === Node.TEXT_NODE) {
    let total = 0;
    for (const node of nodes) {
      if (node === container) return total + offset;
      total += node.nodeValue.length;
    }
  }
  const boundary = document.createRange();
  boundary.setStart(container, offset);
  boundary.collapse(true);
  const nodeRange = document.createRange();
  let total = 0;
  for (const node of nodes) {
    if (node === container) return total + offset;
    nodeRange.selectNodeContents(node);
    if (nodeRange.compareBoundaryPoints(Range.END_TO_START, boundary) <= 0) {
      total += node.nodeValue.length;
    } else {
      break;
    }
  }
  return total;
}

export function rangeData(root, range, nodes = textNodes(root)) {
  const source = rootText(root, nodes);
  const rawStart = rangeOffset(root, range.startContainer, range.startOffset, nodes);
  const rawEnd = rangeOffset(root, range.endContainer, range.endOffset, nodes);
  return trimSelectionOffsets(source, rawStart, rawEnd, CONTEXT_LENGTH);
}

export function buildNodeSpans(nodes) {
  const spans = [];
  let cursor = 0;
  for (const node of nodes) {
    const length = node.nodeValue.length;
    spans.push({ node, start: cursor, end: cursor + length });
    cursor += length;
  }
  return spans;
}

function escapeAttrValue(id) {
  return typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
    ? CSS.escape(id)
    : String(id).replace(/["\\]/g, '\\$&');
}

function collectWrappableSegments(spans, startOffset, endOffset) {
  const segments = [];
  for (const span of spans) {
    if (span.end <= startOffset) continue;
    if (span.start >= endOffset) break;
    if (span.node.parentElement?.closest?.(`mark.${HIGHLIGHT_CLASS}`)) continue;
    const start = Math.max(0, startOffset - span.start);
    const end = Math.min(span.node.nodeValue.length, endOffset - span.start);
    if (start < end) segments.push({ node: span.node, start, end });
  }
  return segments;
}

export function wrapRangeInSpans(spans, startOffset, endOffset, id, theme, style = 'highlight') {
  const normalizedStyle = normalizeHighlightStyle(style);
  const segments = collectWrappableSegments(spans, startOffset, endOffset);
  if (!segments.length) return false;
  for (const segment of segments.reverse()) {
    const range = document.createRange();
    range.setStart(segment.node, segment.start);
    range.setEnd(segment.node, segment.end);
    const mark = document.createElement('mark');
    mark.className = HIGHLIGHT_CLASS;
    mark.dataset.theme = theme;
    mark.dataset.style = normalizedStyle;
    mark.dataset.xtocHighlightId = id;
    mark.setAttribute('role', 'button');
    mark.tabIndex = 0;
    range.surroundContents(mark);
  }
  return true;
}

export function wrapDraftRangeInSpans(spans, startOffset, endOffset, theme) {
  const segments = collectWrappableSegments(spans, startOffset, endOffset);
  if (!segments.length) return false;
  for (const segment of segments.reverse()) {
    const range = document.createRange();
    range.setStart(segment.node, segment.start);
    range.setEnd(segment.node, segment.end);
    const mark = document.createElement('mark');
    mark.className = HIGHLIGHT_CLASS;
    mark.dataset.theme = theme;
    mark.dataset.style = 'comment';
    mark.dataset.xtocDraft = 'true';
    range.surroundContents(mark);
  }
  return true;
}

export function findDraftMarks() {
  return Array.from(document.querySelectorAll(`mark.${HIGHLIGHT_CLASS}[data-xtoc-draft="true"]`));
}

export function removeDraftMarks() {
  unwrapMarks(findDraftMarks());
}

export function updateMarkStyleById(id, style) {
  const normalizedStyle = normalizeHighlightStyle(style);
  const marks = findMarksById(id);
  marks.forEach((mark) => {
    mark.dataset.style = normalizedStyle;
  });
  return marks.length > 0;
}

function createCommentBadgeIcon() {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('width', '11');
  svg.setAttribute('height', '11');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(SVG_NS, 'path');
  path.setAttribute(
    'd',
    'M3 3h10a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1H6.8L4 14.2V12H3a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1Z'
  );
  path.setAttribute('stroke', 'currentColor');
  path.setAttribute('stroke-width', '1.6');
  path.setAttribute('stroke-linejoin', 'round');
  svg.appendChild(path);
  return svg;
}

const COMMENT_BADGE_LABEL = 'View comment';

function isBadgePlacedAfter(anchorHost, badge) {
  let cursor = anchorHost?.nextSibling;
  while (cursor) {
    if (cursor === badge) return true;
    if (cursor.nodeType === Node.ELEMENT_NODE && cursor.classList?.contains(COMMENT_BADGE_CLASS)) {
      cursor = cursor.nextSibling;
      continue;
    }
    break;
  }
  return false;
}

export function getRenderedCommentBadges() {
  const byId = new Map();
  document.querySelectorAll(`.${COMMENT_BADGE_CLASS}`).forEach((badge) => {
    const id = badge.dataset.xtocHighlightId || '';
    let list = byId.get(id);
    if (!list) {
      list = [];
      byId.set(id, list);
    }
    list.push(badge);
  });
  return byId;
}

export function findCommentBadgesById(id) {
  if (!id) return [];
  return Array.from(
    document.querySelectorAll(
      `.${COMMENT_BADGE_CLASS}[data-xtoc-highlight-id="${escapeAttrValue(id)}"]`
    )
  );
}

export function removeCommentBadgesById(id) {
  findCommentBadgesById(id).forEach((badge) => badge.remove());
}

export function removeCommentBadges() {
  document.querySelectorAll(`.${COMMENT_BADGE_CLASS}`).forEach((badge) => badge.remove());
}

export function syncCommentBadgeById(id, { hasComment = false, theme = 'light' } = {}) {
  const existing = findCommentBadgesById(id);
  if (!hasComment) {
    existing.forEach((badge) => badge.remove());
    return false;
  }
  const marks = findMarksById(id);
  if (!marks.length) {
    existing.forEach((badge) => badge.remove());
    return false;
  }
  const lastMark = marks[marks.length - 1];
  // Never nest an interactive <button> inside an <a>; anchor after the link instead.
  const anchorHost = lastMark.closest('a') || lastMark;
  if (existing.length === 1 && isBadgePlacedAfter(anchorHost, existing[0])) {
    existing[0].dataset.theme = theme;
    existing[0].title = COMMENT_BADGE_LABEL;
    return true;
  }
  existing.forEach((badge) => badge.remove());
  const badge = document.createElement('button');
  badge.type = 'button';
  badge.className = COMMENT_BADGE_CLASS;
  badge.setAttribute('contenteditable', 'false');
  badge.dataset.xtocHighlightId = id;
  badge.dataset.theme = theme;
  badge.setAttribute('aria-label', COMMENT_BADGE_LABEL);
  badge.title = COMMENT_BADGE_LABEL;
  badge.appendChild(createCommentBadgeIcon());
  anchorHost.after(badge);
  return true;
}

export function unwrapMarks(marks) {
  const parents = new Set();
  marks.forEach((mark) => {
    if (mark.parentNode) parents.add(mark.parentNode);
    mark.replaceWith(...mark.childNodes);
  });
  parents.forEach((parent) => parent.normalize());
}

export function removeHighlightMarks({ includeDraft = true } = {}) {
  removeCommentBadges();
  const selector = includeDraft
    ? `mark.${HIGHLIGHT_CLASS}`
    : `mark.${HIGHLIGHT_CLASS}:not([data-xtoc-draft="true"])`;
  unwrapMarks(Array.from(document.querySelectorAll(selector)));
}

export function findMarksById(id) {
  if (!id) return [];
  return Array.from(
    document.querySelectorAll(
      `mark.${HIGHLIGHT_CLASS}[data-xtoc-highlight-id="${escapeAttrValue(id)}"]`
    )
  );
}

export function removeMarksById(id) {
  removeCommentBadgesById(id);
  unwrapMarks(findMarksById(id));
}

export function getRenderedHighlightIds() {
  return Array.from(
    document.querySelectorAll(`mark.${HIGHLIGHT_CLASS}:not([data-xtoc-draft="true"])`),
    (el) => el.dataset.xtocHighlightId
  ).filter(Boolean);
}

export function getHighlightMarkTops() {
  const scrollTop = window.pageYOffset || document.documentElement.scrollTop;
  const seen = new Set();
  const tops = [];
  document
    .querySelectorAll(`mark.${HIGHLIGHT_CLASS}:not([data-xtoc-draft="true"])`)
    .forEach((mark) => {
      const id = mark.dataset.xtocHighlightId;
      if (!id || seen.has(id)) return;
      seen.add(id);
      const rect = mark.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) return;
      tops.push(Math.round(rect.top + scrollTop));
    });
  return tops;
}
