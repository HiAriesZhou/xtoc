// Selection → persistent page highlight. The highlight is stored in the local
// Library and re-applied to the article after X rerenders or a page reload.
import { contentId } from '../library/model.js';
import { parseHighlightJumpId } from '../library/highlight-link.js';
import { splitClipTagInput } from '../library/tags.js';
import {
  findArticleContainer,
  getCanonicalUrl,
  getStatusId,
  isExtensionContextAvailable,
  isExtensionElement
} from './page-utils.js';
import {
  allAppliedMarksPresent,
  planHighlightWraps,
  routeKeyFromUrl
} from './highlight-utils.js';
import { pickTocTheme } from './toc-placement.js';

const BUTTON_ID = 'xtoc-highlight-button';
const POPOVER_ID = 'xtoc-highlight-popover';
const JUMP_NOTICE_ID = 'xtoc-jump-notice';
const HIGHLIGHT_CLASS = 'xtoc-highlight';
const TARGET_CLASS = 'xtoc-highlight-target';
const CONTEXT_LENGTH = 80;
const MIN_HIGHLIGHT_LENGTH = 3;
const JUMP_MAX_RETRIES = 6;
const UNDO_WINDOW_MS = 3200;
const ROOT_SELECTORS = [
  ['longform', '[data-testid="longformRichTextComponent"]'],
  ['tweet', '[data-testid="tweetText"]'],
  ['read-view', '[data-testid="twitterArticleReadView"]']
];

let featureInitialized = false;
let highlightButton = null;
let highlightPopover = null;
let jumpNotice = null;
let currentSelection = null;
let recentHighlight = null;
let lastRouteKey = routeKeyFromUrl(window.location.href);
let lastAppliedSignature = '';
let lastAppliedHighlightIds = [];
let refreshTimer = null;
let refreshVersion = 0;
let routeTimer = null;
let selectionTimer = null;
let highlightButtonTimer = null;
let popoverSaveCloseTimer = null;
let popoverPositionRaf = 0;
let jumpNoticeTimer = null;
let targetClearTimer = null;
let pendingJumpTimer = null;
let abortController = null;
let getTocTitle = () => null;
let onHighlightsChange = () => {};
let loadedHighlights = new Map();
let activePopoverId = '';
let activePopoverUpdatedAt = '';
let pendingJumpId = '';
let pendingJumpRetries = 0;
let handledJumpHash = '';

function normalizeWhitespace(value) {
  return value.replace(/\s+/g, ' ').trim();
}

function getMeaningfulArticleLine(article) {
  const lines = (article?.textContent || '')
    .split('\n')
    .map((line) => normalizeWhitespace(line))
    .filter((line) => line.length >= 8 && line.length < 180 && !/^\d+$/.test(line));

  return lines[0] || null;
}

function getArticleTitle(article, canonicalUrl) {
  const titleElement = document.querySelector('[data-testid="twitter-article-title"]');
  const titleText = titleElement?.textContent?.trim();
  if (titleText) return titleText;

  const tocTitle = getTocTitle();
  if (tocTitle) return tocTitle;

  const heading = article?.querySelector?.('h1, h2, .longform-header-one, .longform-header-two');
  const headingText = heading?.textContent?.trim();
  if (headingText) return headingText;

  const firstLine = getMeaningfulArticleLine(article);
  if (firstLine) return firstLine;

  const statusId = getStatusId(canonicalUrl);
  if (statusId) return `X / Twitter Article - ${statusId}`;

  return 'X / Twitter Article';
}

function getArticleAuthor(article) {
  const userName = article?.querySelector?.('[data-testid="User-Name"]');
  const userNameText = userName?.textContent || '';
  const handleMatch = userNameText.match(/@[\w_]+/);
  const authorHandle = handleMatch ? handleMatch[0] : null;

  let authorName = null;
  if (userName) {
    const nameCandidate = Array.from(userName.querySelectorAll('span'))
      .map((span) => span.textContent?.trim())
      .find((text) => text && !text.startsWith('@') && !/^\d+[smhd]$/.test(text));
    authorName = nameCandidate || null;
  }

  if (!authorHandle) {
    const statusMatch = getCanonicalUrl().match(/^https?:\/\/(?:x|twitter)\.com\/([^/]+)\/status/);
    return {
      authorName,
      authorHandle: statusMatch ? `@${statusMatch[1]}` : null
    };
  }

  return { authorName, authorHandle };
}

function getPublishedAt(article) {
  return article?.querySelector?.('time[datetime]')?.getAttribute('datetime') || null;
}

function extractArticleMetadata(article = findArticleContainer()) {
  const canonicalUrl = getCanonicalUrl();
  const timestamp = new Date().toISOString();
  const { authorName, authorHandle } = getArticleAuthor(article);

  return {
    id: contentId(canonicalUrl),
    url: window.location.href,
    canonicalUrl,
    title: getArticleTitle(article, canonicalUrl),
    authorName,
    authorHandle,
    publishedAt: getPublishedAt(article),
    platform: window.location.hostname,
    createdAt: timestamp,
    updatedAt: timestamp
  };
}

function rootForSelection(article, range) {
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

function rootForKey(article, key) {
  if (key === 'article') return article;
  const selector = ROOT_SELECTORS.find(([name]) => name === key)?.[1];
  const candidate = selector && (article?.matches?.(selector) ? article : article?.querySelector?.(selector));
  return candidate || article;
}

function isTextNodeUsable(node) {
  const parent = node.parentElement;
  if (!parent || !node.nodeValue) return false;
  if (
    parent.closest(
      `#${BUTTON_ID}, #${POPOVER_ID}, #${JUMP_NOTICE_ID}, #twitter-toc-panel, #xtoc-inline-toc`
    )
  ) {
    return false;
  }
  return !['SCRIPT', 'STYLE', 'NOSCRIPT'].includes(parent.tagName);
}

function textNodes(root) {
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

function rootText(root, nodes = textNodes(root)) {
  return nodes.map((node) => node.nodeValue).join('');
}

function rangeOffset(root, container, offset, nodes = textNodes(root)) {
  if (container.nodeType === Node.TEXT_NODE) {
    const index = nodes.indexOf(container);
    if (index !== -1) {
      return nodes.slice(0, index).reduce((total, node) => total + node.nodeValue.length, 0) + offset;
    }
  }
  const boundary = document.createRange();
  boundary.setStart(container, offset);
  boundary.collapse(true);
  let total = 0;
  for (const node of nodes) {
    if (node === container) return total + offset;
    const nodeRange = document.createRange();
    nodeRange.selectNodeContents(node);
    if (nodeRange.compareBoundaryPoints(Range.END_TO_START, boundary) <= 0) {
      total += node.nodeValue.length;
    }
  }
  return total;
}

function rangeData(root, range, nodes = textNodes(root)) {
  const source = rootText(root, nodes);
  const rawStart = rangeOffset(root, range.startContainer, range.startOffset, nodes);
  const rawEnd = rangeOffset(root, range.endContainer, range.endOffset, nodes);
  const rawText = source.slice(rawStart, rawEnd);
  const leading = rawText.match(/^\s*/)?.[0].length || 0;
  const trailing = rawText.match(/\s*$/)?.[0].length || 0;
  const startOffset = rawStart + leading;
  const endOffset = Math.max(startOffset, rawEnd - trailing);
  const text = rawText.trim();
  return {
    text,
    startOffset,
    endOffset,
    contextBefore: source.slice(Math.max(0, startOffset - CONTEXT_LENGTH), startOffset).trim(),
    contextAfter: source.slice(endOffset, endOffset + CONTEXT_LENGTH).trim()
  };
}

function pageTheme() {
  return pickTocTheme({
    background: getComputedStyle(document.body).backgroundColor,
    colorScheme: getComputedStyle(document.documentElement).colorScheme
  });
}

function buildNodeSpans(nodes) {
  const spans = [];
  let cursor = 0;
  for (const node of nodes) {
    const length = node.nodeValue.length;
    spans.push({ node, start: cursor, end: cursor + length });
    cursor += length;
  }
  return spans;
}

function wrapRangeInSpans(spans, startOffset, endOffset, id, theme) {
  const segments = [];
  for (const span of spans) {
    if (span.end <= startOffset) continue;
    if (span.start >= endOffset) break;
    if (span.node.parentElement?.closest?.(`mark.${HIGHLIGHT_CLASS}`)) continue;
    const start = Math.max(0, startOffset - span.start);
    const end = Math.min(span.node.nodeValue.length, endOffset - span.start);
    if (start < end) segments.push({ node: span.node, start, end });
  }
  if (!segments.length) return false;
  for (const segment of segments.reverse()) {
    const range = document.createRange();
    range.setStart(segment.node, segment.start);
    range.setEnd(segment.node, segment.end);
    const mark = document.createElement('mark');
    mark.className = HIGHLIGHT_CLASS;
    mark.dataset.theme = theme;
    mark.dataset.xtocHighlightId = id;
    mark.setAttribute('role', 'button');
    mark.title = 'Click to add tags, note, or remove';
    range.surroundContents(mark);
  }
  return true;
}

function unwrapMarks(marks) {
  const parents = new Set();
  marks.forEach((mark) => {
    if (mark.parentNode) parents.add(mark.parentNode);
    mark.replaceWith(...mark.childNodes);
  });
  parents.forEach((parent) => parent.normalize());
}

function removeHighlightMarks() {
  unwrapMarks(Array.from(document.querySelectorAll(`mark.${HIGHLIGHT_CLASS}`)));
}

function removeMarksById(id) {
  unwrapMarks(findMarksById(id));
}

function findMarksById(id) {
  if (!id) return [];
  return Array.from(document.querySelectorAll(`mark.${HIGHLIGHT_CLASS}`)).filter(
    (mark) => mark.dataset.xtocHighlightId === id
  );
}

export function getHighlightMarkTops() {
  const scrollTop = window.pageYOffset || document.documentElement.scrollTop;
  const seen = new Set();
  const tops = [];
  document.querySelectorAll(`mark.${HIGHLIGHT_CLASS}`).forEach((mark) => {
    const id = mark.dataset.xtocHighlightId;
    if (!id || seen.has(id)) return;
    seen.add(id);
    const rect = mark.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) return;
    tops.push(Math.round(rect.top + scrollTop));
  });
  return tops;
}

function currentArticleId() {
  try {
    return contentId(getCanonicalUrl());
  } catch {
    return '';
  }
}

async function loadHighlights(articleId) {
  const response = await chrome.runtime.sendMessage({
    action: 'highlights:load',
    payload: { articleId }
  });
  if (!response?.ok) throw new Error(response?.error || 'Could not load highlights.');
  return Array.isArray(response.data) ? response.data : [];
}

function hideJumpNotice() {
  clearTimeout(jumpNoticeTimer);
  jumpNoticeTimer = null;
  if (jumpNotice) {
    jumpNotice.remove();
    jumpNotice = null;
  }
}

function showJumpNotice(message) {
  hideJumpNotice();
  const el = document.createElement('div');
  el.id = JUMP_NOTICE_ID;
  el.dataset.theme = pageTheme();
  el.setAttribute('role', 'status');
  const text = document.createElement('span');
  text.textContent = message;
  const dismiss = document.createElement('button');
  dismiss.type = 'button';
  dismiss.textContent = 'Dismiss';
  dismiss.addEventListener('click', hideJumpNotice);
  el.append(text, dismiss);
  document.body.appendChild(el);
  jumpNotice = el;
  jumpNoticeTimer = setTimeout(hideJumpNotice, 6000);
}

function flashTargetMarks(marks) {
  clearTimeout(targetClearTimer);
  document.querySelectorAll(`mark.${TARGET_CLASS}`).forEach((mark) => {
    mark.classList.remove(TARGET_CLASS);
  });
  marks.forEach((mark) => mark.classList.add(TARGET_CLASS));
  targetClearTimer = setTimeout(() => {
    marks.forEach((mark) => mark.classList.remove(TARGET_CLASS));
    targetClearTimer = null;
  }, 2200);
}

function tryPendingJump() {
  if (!pendingJumpId) return;
  clearTimeout(pendingJumpTimer);
  pendingJumpTimer = null;
  const marks = findMarksById(pendingJumpId);
  if (marks.length) {
    pendingJumpId = '';
    pendingJumpRetries = 0;
    hideJumpNotice();
    const first = marks[0];
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    first.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'center' });
    flashTargetMarks(marks);
    return;
  }
  if (pendingJumpRetries < JUMP_MAX_RETRIES) {
    pendingJumpRetries++;
    pendingJumpTimer = setTimeout(() => {
      refreshHighlights();
    }, 380);
    return;
  }
  pendingJumpId = '';
  pendingJumpRetries = 0;
  showJumpNotice('Could not locate this highlight on the page. It may have been edited or removed.');
}

function queueJumpFromLocation() {
  const hash = window.location.hash || '';
  if (!hash) {
    handledJumpHash = '';
    return;
  }
  const id = parseHighlightJumpId(hash);
  if (!id) {
    handledJumpHash = '';
    return;
  }
  if (hash === handledJumpHash) return;
  handledJumpHash = hash;
  pendingJumpId = id;
  pendingJumpRetries = 0;
  tryPendingJump();
}

function computeHighlightSignature(article, articleId, theme, highlights) {
  const root = rootForKey(article, 'article');
  const source = rootText(root);
  const items = Array.from(highlights)
    .sort((a, b) => String(a.id || '').localeCompare(String(b.id || '')))
    .map((highlight) => `${highlight.id}:${highlight.startOffset}:${highlight.endOffset}:${highlight.text}`)
    .join('|');
  return `${articleId}:${theme}:${source}:${items}`;
}

function syncAppliedSignature(article = findArticleContainer(), articleId = currentArticleId()) {
  if (!article || !articleId) {
    lastAppliedSignature = '';
    return;
  }
  lastAppliedSignature = computeHighlightSignature(
    article,
    articleId,
    pageTheme(),
    loadedHighlights.values()
  );
}

export async function refreshHighlights() {
  const articleId = currentArticleId();
  const article = findArticleContainer();
  if (!articleId || !article) return;
  const version = ++refreshVersion;
  try {
    const highlights = await loadHighlights(articleId);
    if (version !== refreshVersion) return;
    loadedHighlights = new Map(highlights.map((highlight) => [highlight.id, highlight]));
    if (activePopoverId && !loadedHighlights.has(activePopoverId)) closeHighlightPopover();
    const theme = pageTheme();
    const signature = computeHighlightSignature(article, articleId, theme, highlights);
    const renderedIds = Array.from(
      document.querySelectorAll(`mark.${HIGHLIGHT_CLASS}`),
      (el) => el.dataset.xtocHighlightId
    ).filter(Boolean);
    if (
      signature === lastAppliedSignature &&
      allAppliedMarksPresent(lastAppliedHighlightIds, renderedIds)
    ) {
      schedulePopoverReposition();
      tryPendingJump();
      return;
    }
    removeHighlightMarks();
    const appliedIds = [];
    const byRoot = new Map();
    for (const highlight of highlights) {
      const highlightRoot = rootForKey(article, highlight.root || 'article');
      if (!highlightRoot) continue;
      if (!byRoot.has(highlightRoot)) byRoot.set(highlightRoot, []);
      byRoot.get(highlightRoot).push(highlight);
    }
    for (const [highlightRoot, rootHighlights] of byRoot.entries()) {
      const nodes = textNodes(highlightRoot);
      const source = rootText(highlightRoot, nodes);
      const wraps = planHighlightWraps(source, rootHighlights);
      if (!wraps.length) continue;
      const spans = buildNodeSpans(nodes);
      for (const item of wraps) {
        if (wrapRangeInSpans(spans, item.start, item.end, item.id, theme)) {
          appliedIds.push(item.id);
        }
      }
    }
    lastAppliedSignature = signature;
    lastAppliedHighlightIds = appliedIds;
    schedulePopoverReposition();
    onHighlightsChange();
    tryPendingJump();
  } catch (error) {
    console.error('[XTOC] Could not restore highlights:', error);
  }
}

function scheduleRefresh() {
  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(() => refreshHighlights(), 120);
}

async function removeHighlightOptimistically(id, articleId) {
  if (!id) return false;
  if (!isExtensionContextAvailable()) {
    showJumpNotice('Reload page to reconnect.');
    return false;
  }
  const previous = loadedHighlights.get(id) || null;
  const resolvedArticleId = articleId || previous?.articleId || currentArticleId();
  refreshVersion++;
  if (activePopoverId === id) closeHighlightPopover();
  removeMarksById(id);
  loadedHighlights.delete(id);
  lastAppliedHighlightIds = lastAppliedHighlightIds.filter((item) => item !== id);
  syncAppliedSignature(findArticleContainer(), resolvedArticleId);
  onHighlightsChange();
  try {
    const response = await chrome.runtime.sendMessage({
      action: 'highlights:delete',
      payload: { id, articleId: resolvedArticleId }
    });
    if (!response?.ok) throw new Error(response?.error || 'Could not delete highlight.');
    return true;
  } catch (error) {
    if (previous) loadedHighlights.set(id, previous);
    lastAppliedSignature = '';
    lastAppliedHighlightIds = [];
    await refreshHighlights();
    showJumpNotice(error.message || 'Could not delete highlight.');
    return false;
  }
}

async function saveHighlightToStorage(selectedText) {
  if (!isExtensionContextAvailable()) throw new Error('Reload page to reconnect.');
  const selection = currentSelection;
  const articleElement = selection?.articleElement || findArticleContainer();
  const rootInfo = rootForSelection(articleElement, selection.range);
  if (!rootInfo?.element) throw new Error('Open the article text before highlighting.');
  const nodes = textNodes(rootInfo.element);
  const data = rangeData(rootInfo.element, selection.range, nodes);
  if (!data.text || data.text !== selectedText) throw new Error('The selection changed. Select it again.');
  const article = extractArticleMetadata(articleElement);
  const timestamp = new Date().toISOString();
  const highlight = {
    id: `highlight_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    articleId: article.id,
    ...data,
    root: rootInfo.key,
    pageUrl: window.location.href,
    createdAt: timestamp,
    source: window.location.hostname
  };

  // Optimistically render the highlight immediately so the user sees feedback at 0ms.
  refreshVersion++;
  const theme = pageTheme();
  const wrappedOptimistically = wrapRangeInSpans(
    buildNodeSpans(nodes),
    data.startOffset,
    data.endOffset,
    highlight.id,
    theme
  );
  window.getSelection()?.removeAllRanges();
  if (wrappedOptimistically) {
    loadedHighlights.set(highlight.id, highlight);
    lastAppliedHighlightIds = [...new Set([...lastAppliedHighlightIds, highlight.id])];
    syncAppliedSignature(articleElement, article.id);
    onHighlightsChange();
  }

  try {
    const response = await chrome.runtime.sendMessage({
      action: 'library:saveHighlight',
      payload: { article, highlight }
    });
    if (!response?.ok) throw new Error(response?.error || 'Could not save highlight.');
    const result = response.data || {};
    if (result.duplicate) {
      if (wrappedOptimistically) {
        removeMarksById(highlight.id);
        loadedHighlights.delete(highlight.id);
        lastAppliedHighlightIds = lastAppliedHighlightIds.filter((item) => item !== highlight.id);
      }
      if (result.highlight?.id) {
        loadedHighlights.set(result.highlight.id, result.highlight);
        if (!findMarksById(result.highlight.id).length) {
          lastAppliedSignature = '';
          await refreshHighlights();
        } else {
          syncAppliedSignature(articleElement, article.id);
        }
      } else {
        syncAppliedSignature(articleElement, article.id);
      }
      onHighlightsChange();
      return result;
    }

    const savedHighlight = result.highlight || highlight;
    if (savedHighlight.id !== highlight.id && wrappedOptimistically) {
      findMarksById(highlight.id).forEach((mark) => {
        mark.dataset.xtocHighlightId = savedHighlight.id;
      });
      loadedHighlights.delete(highlight.id);
      lastAppliedHighlightIds = lastAppliedHighlightIds.map((item) =>
        item === highlight.id ? savedHighlight.id : item
      );
    }
    loadedHighlights.set(savedHighlight.id, savedHighlight);
    if (!wrappedOptimistically) {
      lastAppliedSignature = '';
      await refreshHighlights();
    } else {
      syncAppliedSignature(articleElement, article.id);
    }
    return { ...result, highlight: savedHighlight };
  } catch (error) {
    if (wrappedOptimistically) {
      removeMarksById(highlight.id);
      loadedHighlights.delete(highlight.id);
      lastAppliedHighlightIds = lastAppliedHighlightIds.filter((item) => item !== highlight.id);
      syncAppliedSignature(articleElement, article.id);
      onHighlightsChange();
    }
    throw error;
  }
}

function createHighlightButton() {
  if (highlightButton) return highlightButton;
  highlightButton = document.createElement('button');
  highlightButton.id = BUTTON_ID;
  highlightButton.type = 'button';
  highlightButton.textContent = 'highlight';
  highlightButton.dataset.state = 'idle';
  highlightButton.dataset.theme = pageTheme();
  highlightButton.setAttribute('aria-live', 'polite');
  highlightButton.style.display = 'none';
  highlightButton.addEventListener('mousedown', (event) => event.preventDefault());
  highlightButton.addEventListener('click', async (event) => {
    event.preventDefault();
    event.stopPropagation();
    const state = highlightButton.dataset.state;
    if ((state === 'saved' || state === 'duplicate') && recentHighlight?.id) {
      const target = recentHighlight;
      hideHighlightButton();
      await removeHighlightOptimistically(target.id, target.articleId);
      return;
    }
    const selectedText = currentSelection?.text;
    if (!selectedText || state !== 'idle') return;
    highlightButton.dataset.state = 'saving';
    highlightButton.disabled = true;
    highlightButton.textContent = 'highlighting…';
    try {
      const result = await saveHighlightToStorage(selectedText);
      if (highlightButton.dataset.state !== 'saving') return;
      const savedId = result.highlight?.id || '';
      const savedArticleId = result.highlight?.articleId || currentArticleId();
      recentHighlight = savedId ? { id: savedId, articleId: savedArticleId } : null;
      highlightButton.disabled = !recentHighlight;
      highlightButton.dataset.state = result.duplicate ? 'duplicate' : 'saved';
      if (result.duplicate) {
        highlightButton.textContent = recentHighlight ? 'Already saved · Undo' : 'Already highlighted';
      } else {
        highlightButton.textContent = recentHighlight ? 'Highlighted · Undo' : 'Highlighted';
      }
      if (recentHighlight) {
        highlightButton.title = 'Click to undo highlight';
        highlightButton.setAttribute('aria-label', 'Undo highlight');
      }
      clearTimeout(highlightButtonTimer);
      highlightButtonTimer = setTimeout(() => {
        highlightButtonTimer = null;
        hideHighlightButton();
      }, UNDO_WINDOW_MS);
    } catch (error) {
      console.error('[XTOC] Failed to save highlight:', error);
      if (highlightButton.dataset.state !== 'saving') return;
      recentHighlight = null;
      highlightButton.dataset.state = 'error';
      highlightButton.disabled = true;
      highlightButton.textContent = 'highlight failed';
      clearTimeout(highlightButtonTimer);
      highlightButtonTimer = setTimeout(() => {
        highlightButtonTimer = null;
        hideHighlightButton();
      }, 1400);
    }
  });
  document.body.appendChild(highlightButton);
  return highlightButton;
}

function hideHighlightButton() {
  clearTimeout(highlightButtonTimer);
  highlightButtonTimer = null;
  recentHighlight = null;
  if (!highlightButton) return;
  highlightButton.style.display = 'none';
  highlightButton.disabled = false;
  highlightButton.dataset.state = 'idle';
  highlightButton.textContent = 'highlight';
  highlightButton.removeAttribute('title');
  highlightButton.removeAttribute('aria-label');
  currentSelection = null;
}

function showHighlightButton(range, text) {
  const rect = range.getBoundingClientRect();
  if (!rect || (rect.width === 0 && rect.height === 0)) {
    hideHighlightButton();
    return;
  }
  const button = createHighlightButton();
  if (button.dataset.state === 'saving') return;
  if (button.dataset.state !== 'idle') hideHighlightButton();
  button.dataset.theme = pageTheme();
  button.style.display = 'flex';
  button.disabled = false;
  button.textContent = 'highlight';
  const buttonRect = button.getBoundingClientRect();
  const gap = 8;
  const top =
    rect.top > buttonRect.height + gap ? rect.top - buttonRect.height - gap : rect.bottom + gap;
  const left = rect.right - buttonRect.width;
  button.style.top = `${Math.max(8, Math.min(top, window.innerHeight - buttonRect.height - 8))}px`;
  button.style.left = `${Math.max(8, Math.min(left, window.innerWidth - buttonRect.width - 8))}px`;
  currentSelection = {
    text,
    range,
    articleElement: findArticleContainerForElement(range.commonAncestorContainer)
  };
}

function findArticleContainerForElement(element) {
  const parentElement = element.nodeType === Node.ELEMENT_NODE ? element : element.parentElement;
  return (
    parentElement?.closest?.('article') ||
    parentElement?.closest?.('[data-testid="twitterArticleReadView"]') ||
    findArticleContainer()
  );
}

function getSelectedArticleRange() {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0 || selection.isCollapsed) return null;
  const selectedText = selection.toString().trim();
  if (selectedText.length < MIN_HIGHLIGHT_LENGTH) return null;
  const range = selection.getRangeAt(0);
  const commonAncestor =
    range.commonAncestorContainer.nodeType === Node.ELEMENT_NODE
      ? range.commonAncestorContainer
      : range.commonAncestorContainer.parentElement;
  if (isExtensionElement(commonAncestor)) return null;
  const article = findArticleContainer();
  const readView = document.querySelector('[data-testid="twitterArticleReadView"]');
  const isInArticle = article?.contains(commonAncestor);
  const isInReadView = readView?.contains(commonAncestor);
  if ((article || readView) && !isInArticle && !isInReadView) return null;
  return { range, text: selectedText };
}

function updateHighlightSelection() {
  const state = highlightButton?.dataset.state;
  if (state === 'saving') return;
  const selectedRange = getSelectedArticleRange();
  if (!selectedRange) {
    if (state === 'idle') hideHighlightButton();
    return;
  }
  showHighlightButton(selectedRange.range, selectedRange.text);
}

function scheduleSelectionUpdate() {
  clearTimeout(selectionTimer);
  selectionTimer = setTimeout(updateHighlightSelection, 60);
}

function setPopoverStatus(text = '', tone = 'muted') {
  const status = highlightPopover?.querySelector('.hl-pop-status');
  if (!status) return;
  status.textContent = text;
  status.dataset.tone = tone;
}

function schedulePopoverReposition() {
  if (!activePopoverId || !highlightPopover || highlightPopover.style.display !== 'block') return;
  if (popoverPositionRaf) cancelAnimationFrame(popoverPositionRaf);
  popoverPositionRaf = requestAnimationFrame(() => {
    popoverPositionRaf = 0;
    if (!activePopoverId || !highlightPopover || highlightPopover.style.display !== 'block') return;
    const anchor = findMarksById(activePopoverId)[0];
    if (!anchor) return;
    positionHighlightPopover(highlightPopover, anchor.getBoundingClientRect());
  });
}

function closeHighlightPopover() {
  clearTimeout(popoverSaveCloseTimer);
  popoverSaveCloseTimer = null;
  if (popoverPositionRaf) {
    cancelAnimationFrame(popoverPositionRaf);
    popoverPositionRaf = 0;
  }
  activePopoverId = '';
  activePopoverUpdatedAt = '';
  if (highlightPopover) {
    highlightPopover.style.display = 'none';
    setPopoverStatus('');
  }
}

function setPopoverBusy(busy) {
  if (!highlightPopover) return;
  highlightPopover.querySelectorAll('button, input, textarea').forEach((control) => {
    control.disabled = busy;
  });
}

async function savePopoverHighlight() {
  const id = activePopoverId;
  const current = loadedHighlights.get(id);
  if (!id || !current || !highlightPopover) return;
  if (!isExtensionContextAvailable()) {
    setPopoverStatus('Reload page to reconnect.', 'error');
    return;
  }
  const tagsInput = highlightPopover.querySelector('input[name="tags"]');
  const noteInput = highlightPopover.querySelector('textarea[name="note"]');
  setPopoverBusy(true);
  setPopoverStatus('Saving…');
  try {
    const response = await chrome.runtime.sendMessage({
      action: 'highlights:edit',
      payload: {
        id,
        articleId: current.articleId || currentArticleId(),
        expectedUpdatedAt: activePopoverUpdatedAt,
        tags: splitClipTagInput(tagsInput.value),
        note: noteInput.value
      }
    });
    if (!response?.ok) throw new Error(response?.error || 'Could not save highlight.');
    if (response.data?.highlight) {
      loadedHighlights.set(id, response.data.highlight);
      activePopoverUpdatedAt = response.data.highlight.updatedAt || '';
    }
    setPopoverBusy(false);
    setPopoverStatus('Saved');
    clearTimeout(popoverSaveCloseTimer);
    popoverSaveCloseTimer = setTimeout(() => {
      popoverSaveCloseTimer = null;
      if (activePopoverId === id) closeHighlightPopover();
    }, 500);
  } catch (error) {
    setPopoverBusy(false);
    setPopoverStatus(error.message || 'Could not save.', 'error');
  }
}

async function deletePopoverHighlight() {
  const id = activePopoverId;
  if (!id || !highlightPopover) return;
  if (!isExtensionContextAvailable()) {
    setPopoverStatus('Reload page to reconnect.', 'error');
    return;
  }
  const current = loadedHighlights.get(id);
  await removeHighlightOptimistically(id, current?.articleId || currentArticleId());
}

function createHighlightPopover() {
  if (highlightPopover) return highlightPopover;
  const pop = document.createElement('div');
  pop.id = POPOVER_ID;
  pop.setAttribute('role', 'dialog');
  pop.setAttribute('aria-label', 'Edit highlight');
  pop.dataset.theme = pageTheme();

  const head = document.createElement('div');
  head.className = 'hl-pop-head';
  const title = document.createElement('span');
  title.className = 'hl-pop-title';
  title.textContent = 'Highlight';
  const status = document.createElement('span');
  status.className = 'hl-pop-status';
  status.setAttribute('aria-live', 'polite');
  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'hl-pop-close';
  closeBtn.setAttribute('aria-label', 'Close');
  closeBtn.textContent = '×';
  closeBtn.addEventListener('click', closeHighlightPopover);
  head.append(title, status, closeBtn);

  const form = document.createElement('form');
  form.className = 'hl-pop-body';
  const quote = document.createElement('p');
  quote.className = 'hl-pop-quote';

  const tagsField = document.createElement('label');
  tagsField.className = 'hl-pop-field';
  const tagsLabel = document.createElement('span');
  tagsLabel.textContent = 'Tags';
  const tagsInput = document.createElement('input');
  tagsInput.className = 'hl-pop-input';
  tagsInput.type = 'text';
  tagsInput.name = 'tags';
  tagsInput.placeholder = 'Separate with commas';
  tagsField.append(tagsLabel, tagsInput);

  const noteField = document.createElement('label');
  noteField.className = 'hl-pop-field';
  const noteLabel = document.createElement('span');
  noteLabel.textContent = 'Note';
  const noteInput = document.createElement('textarea');
  noteInput.className = 'hl-pop-input';
  noteInput.name = 'note';
  noteInput.rows = 3;
  noteInput.placeholder = 'Add a quick note…';
  noteField.append(noteLabel, noteInput);

  form.append(quote, tagsField, noteField);

  const foot = document.createElement('div');
  foot.className = 'hl-pop-foot';
  const deleteBtn = document.createElement('button');
  deleteBtn.type = 'button';
  deleteBtn.className = 'hl-pop-btn danger';
  deleteBtn.dataset.action = 'delete';
  deleteBtn.textContent = 'Delete';
  deleteBtn.addEventListener('click', deletePopoverHighlight);

  const actions = document.createElement('div');
  actions.className = 'hl-pop-actions';
  const libraryBtn = document.createElement('button');
  libraryBtn.type = 'button';
  libraryBtn.className = 'hl-pop-btn';
  libraryBtn.textContent = 'Library';
  libraryBtn.addEventListener('click', () => {
    if (!isExtensionContextAvailable()) {
      setPopoverStatus('Reload page to reconnect.', 'error');
      return;
    }
    chrome.runtime.sendMessage({ action: 'openHighlights' }).catch(() => {});
  });

  const saveBtn = document.createElement('button');
  saveBtn.type = 'submit';
  saveBtn.className = 'hl-pop-btn primary';
  saveBtn.textContent = 'Save';
  saveBtn.addEventListener('click', (event) => {
    event.preventDefault();
    savePopoverHighlight();
  });

  actions.append(libraryBtn, saveBtn);
  foot.append(deleteBtn, actions);

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    savePopoverHighlight();
  });
  form.addEventListener('keydown', (event) => {
    if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
      event.preventDefault();
      savePopoverHighlight();
    }
  });

  pop.append(head, form, foot);
  document.body.appendChild(pop);
  highlightPopover = pop;
  return pop;
}

function positionHighlightPopover(pop, anchorRect) {
  const margin = 12;
  const gap = 8;
  const rect = pop.getBoundingClientRect();
  let top = anchorRect.bottom + gap;
  if (top + rect.height > window.innerHeight - margin && anchorRect.top - gap - rect.height >= margin) {
    top = anchorRect.top - gap - rect.height;
  }
  top = Math.max(margin, Math.min(top, window.innerHeight - rect.height - margin));
  let left = anchorRect.left + anchorRect.width / 2 - rect.width / 2;
  left = Math.max(margin, Math.min(left, window.innerWidth - rect.width - margin));
  pop.style.top = `${Math.round(top)}px`;
  pop.style.left = `${Math.round(left)}px`;
}

function openHighlightPopover(highlightId, anchorElement) {
  const highlight = loadedHighlights.get(highlightId);
  if (!highlight) return;
  hideHighlightButton();
  clearTimeout(popoverSaveCloseTimer);
  popoverSaveCloseTimer = null;
  const pop = createHighlightPopover();
  activePopoverId = highlightId;
  activePopoverUpdatedAt = highlight.updatedAt || '';
  setPopoverBusy(false);
  setPopoverStatus('');
  pop.dataset.theme = pageTheme();
  pop.querySelector('.hl-pop-quote').textContent = highlight.text || '';
  pop.querySelector('input[name="tags"]').value = (highlight.tags || []).join(', ');
  pop.querySelector('textarea[name="note"]').value = highlight.note || '';
  pop.style.display = 'block';
  positionHighlightPopover(pop, anchorElement.getBoundingClientRect());
  pop.querySelector('textarea[name="note"]').focus();
}

function handleMarkClick(event) {
  const mark = event.target?.closest?.(`mark.${HIGHLIGHT_CLASS}`);
  if (!mark) return;
  const selection = window.getSelection();
  if (selection && !selection.isCollapsed && selection.toString().trim().length >= MIN_HIGHLIGHT_LENGTH) {
    return;
  }
  const id = mark.dataset.xtocHighlightId;
  if (!id || !loadedHighlights.has(id)) return;
  event.preventDefault();
  event.stopPropagation();
  if (activePopoverId === id && highlightPopover?.style.display === 'block') {
    closeHighlightPopover();
    return;
  }
  openHighlightPopover(id, mark);
}

export function handleHighlightRouteChange() {
  const nextRouteKey = routeKeyFromUrl(window.location.href);
  if (nextRouteKey === lastRouteKey) {
    queueJumpFromLocation();
    return;
  }
  lastRouteKey = nextRouteKey;
  lastAppliedSignature = '';
  lastAppliedHighlightIds = [];
  handledJumpHash = '';
  refreshVersion++;
  closeHighlightPopover();
  hideJumpNotice();
  clearTimeout(pendingJumpTimer);
  pendingJumpTimer = null;
  pendingJumpId = '';
  pendingJumpRetries = 0;
  removeHighlightMarks();
  hideHighlightButton();
  loadedHighlights.clear();
  onHighlightsChange();
  queueJumpFromLocation();
  scheduleRefresh();
}

export function initHighlightFeature(options = {}) {
  if (featureInitialized) return;
  getTocTitle = options.getTocTitle || (() => null);
  onHighlightsChange = options.onHighlightsChange || (() => {});
  lastRouteKey = routeKeyFromUrl(window.location.href);
  featureInitialized = true;
  abortController = new AbortController();
  const listenerOptions = { signal: abortController.signal };
  createHighlightButton();
  document.addEventListener('mouseup', scheduleSelectionUpdate, listenerOptions);
  document.addEventListener('selectionchange', scheduleSelectionUpdate, listenerOptions);
  document.addEventListener('click', handleMarkClick, listenerOptions);
  document.addEventListener(
    'keyup',
    (event) => {
      if (event.key === 'Shift' || event.key.startsWith('Arrow')) scheduleSelectionUpdate();
    },
    listenerOptions
  );
  document.addEventListener(
    'keydown',
    (event) => {
      if (event.key === 'Escape' && activePopoverId) closeHighlightPopover();
    },
    listenerOptions
  );
  document.addEventListener(
    'mousedown',
    (event) => {
      if (!isExtensionElement(event.target)) {
        hideHighlightButton();
      }
      if (
        activePopoverId &&
        !event.target?.closest?.(`#${POPOVER_ID}`) &&
        !event.target?.closest?.(`mark.${HIGHLIGHT_CLASS}`)
      ) {
        closeHighlightPopover();
      }
    },
    listenerOptions
  );
  window.addEventListener('hashchange', queueJumpFromLocation, listenerOptions);
  window.addEventListener(
    'scroll',
    (event) => {
      if (highlightPopover && event.target instanceof Node && highlightPopover.contains(event.target)) return;
      hideHighlightButton();
      schedulePopoverReposition();
    },
    {
      ...listenerOptions,
      capture: true
    }
  );
  window.addEventListener('resize', schedulePopoverReposition, listenerOptions);
  routeTimer = setInterval(() => {
    if (routeKeyFromUrl(window.location.href) !== lastRouteKey) handleHighlightRouteChange();
  }, 500);
  queueJumpFromLocation();
  scheduleRefresh();
}

export function destroyHighlightFeature() {
  abortController?.abort();
  abortController = null;
  clearTimeout(refreshTimer);
  clearTimeout(selectionTimer);
  clearTimeout(highlightButtonTimer);
  clearTimeout(popoverSaveCloseTimer);
  clearTimeout(jumpNoticeTimer);
  clearTimeout(targetClearTimer);
  clearTimeout(pendingJumpTimer);
  if (popoverPositionRaf) {
    cancelAnimationFrame(popoverPositionRaf);
    popoverPositionRaf = 0;
  }
  clearInterval(routeTimer);
  routeTimer = null;
  refreshVersion++;
  closeHighlightPopover();
  hideJumpNotice();
  removeHighlightMarks();
  hideHighlightButton();
  highlightButton?.remove();
  highlightButton = null;
  highlightPopover?.remove();
  highlightPopover = null;
  loadedHighlights.clear();
  pendingJumpId = '';
  pendingJumpRetries = 0;
  handledJumpHash = '';
  onHighlightsChange = () => {};
  lastRouteKey = '';
  lastAppliedSignature = '';
  lastAppliedHighlightIds = [];
  activePopoverUpdatedAt = '';
  featureInitialized = false;
}

export { HIGHLIGHT_CLASS };
