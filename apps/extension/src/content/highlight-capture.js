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
import { allAppliedMarksPresent, findHighlightPosition, routeKeyFromUrl } from './highlight-utils.js';
import { pickTocTheme } from './toc-placement.js';

const BUTTON_ID = 'xtoc-highlight-button';
const POPOVER_ID = 'xtoc-highlight-popover';
const JUMP_NOTICE_ID = 'xtoc-jump-notice';
const HIGHLIGHT_CLASS = 'xtoc-highlight';
const TARGET_CLASS = 'xtoc-highlight-target';
const CONTEXT_LENGTH = 80;
const MIN_HIGHLIGHT_LENGTH = 3;
const JUMP_MAX_RETRIES = 6;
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
let lastRouteKey = routeKeyFromUrl(window.location.href);
let lastAppliedSignature = '';
let lastAppliedHighlightIds = [];
let refreshTimer = null;
let refreshVersion = 0;
let routeTimer = null;
let selectionTimer = null;
let highlightButtonTimer = null;
let popoverDeleteTimer = null;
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
let popoverDeleteConfirm = false;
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

function rangeData(root, range) {
  const nodes = textNodes(root);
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

function rangeFromOffsets(root, nodes, startOffset, endOffset) {
  let cursor = 0;
  let startNode = null;
  let endNode = null;
  let startLocal = 0;
  let endLocal = 0;
  for (const node of nodes) {
    const next = cursor + node.nodeValue.length;
    if (!startNode && startOffset <= next) {
      startNode = node;
      startLocal = Math.max(0, startOffset - cursor);
    }
    if (!endNode && endOffset <= next) {
      endNode = node;
      endLocal = Math.max(0, endOffset - cursor);
      break;
    }
    cursor = next;
  }
  if (!startNode || !endNode) return null;
  const range = document.createRange();
  range.setStart(startNode, Math.min(startLocal, startNode.nodeValue.length));
  range.setEnd(endNode, Math.min(endLocal, endNode.nodeValue.length));
  return range;
}

function pageTheme() {
  return pickTocTheme({
    background: getComputedStyle(document.body).backgroundColor,
    colorScheme: getComputedStyle(document.documentElement).colorScheme
  });
}

function wrapRange(root, startOffset, endOffset, id) {
  const nodes = textNodes(root);
  let cursor = 0;
  const segments = [];
  for (const node of nodes) {
    const next = cursor + node.nodeValue.length;
    const start = Math.max(0, startOffset - cursor);
    const end = Math.min(node.nodeValue.length, endOffset - cursor);
    if (start < end) segments.push({ node, start, end });
    cursor = next;
    if (cursor >= endOffset) break;
  }
  for (const segment of segments.reverse()) {
    const range = document.createRange();
    range.setStart(segment.node, segment.start);
    range.setEnd(segment.node, segment.end);
    const mark = document.createElement('mark');
    mark.className = HIGHLIGHT_CLASS;
    mark.dataset.theme = pageTheme();
    mark.dataset.xtocHighlightId = id;
    mark.setAttribute('role', 'button');
    mark.title = 'Click to add tags, note, or remove';
    range.surroundContents(mark);
  }
}

function removeHighlightMarks() {
  document.querySelectorAll(`mark.${HIGHLIGHT_CLASS}`).forEach((mark) => {
    mark.replaceWith(...mark.childNodes);
  });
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
    const root = rootForKey(article, 'article');
    const source = rootText(root);
    const theme = pageTheme();
    const signature = `${articleId}:${theme}:${source}:${highlights
      .map((highlight) => `${highlight.id}:${highlight.startOffset}:${highlight.endOffset}:${highlight.text}`)
      .join('|')}`;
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
    for (const highlight of highlights) {
      const highlightRoot = rootForKey(article, highlight.root || 'article');
      const nodes = textNodes(highlightRoot);
      const text = rootText(highlightRoot, nodes);
      const position = findHighlightPosition(text, highlight);
      if (!position) continue;
      const range = rangeFromOffsets(highlightRoot, nodes, position.start, position.end);
      if (range) {
        wrapRange(highlightRoot, position.start, position.end, highlight.id);
        appliedIds.push(highlight.id);
      }
    }
    lastAppliedSignature = signature;
    lastAppliedHighlightIds = appliedIds;
    schedulePopoverReposition();
    onHighlightsChange();
    tryPendingJump();
  } catch (error) {
    console.error('[XIndex] Could not restore highlights:', error);
  }
}

function scheduleRefresh() {
  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(() => refreshHighlights(), 120);
}

async function saveHighlightToStorage(selectedText) {
  const selection = currentSelection;
  const articleElement = selection?.articleElement || findArticleContainer();
  const rootInfo = rootForSelection(articleElement, selection.range);
  if (!rootInfo?.element) throw new Error('Open the article text before highlighting.');
  const data = rangeData(rootInfo.element, selection.range);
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
  const response = await chrome.runtime.sendMessage({
    action: 'library:saveHighlight',
    payload: { article, highlight }
  });
  if (!response?.ok) throw new Error(response?.error || 'Could not save highlight.');
  lastAppliedSignature = '';
  await refreshHighlights();
  return response.data;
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
    const selectedText = currentSelection?.text;
    if (!selectedText) return;
    highlightButton.dataset.state = 'saving';
    highlightButton.disabled = true;
    highlightButton.textContent = 'highlighting…';
    try {
      const result = await saveHighlightToStorage(selectedText);
      if (highlightButton.dataset.state !== 'saving') return;
      highlightButton.dataset.state = result.duplicate ? 'duplicate' : 'saved';
      highlightButton.textContent = result.duplicate ? 'already highlighted' : 'highlighted';
      clearTimeout(highlightButtonTimer);
      highlightButtonTimer = setTimeout(() => {
        highlightButtonTimer = null;
        hideHighlightButton();
        window.getSelection()?.removeAllRanges();
      }, 900);
    } catch (error) {
      console.error('[XIndex] Failed to save highlight:', error);
      if (highlightButton.dataset.state !== 'saving') return;
      highlightButton.dataset.state = 'error';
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
  if (!highlightButton) return;
  highlightButton.style.display = 'none';
  highlightButton.disabled = false;
  highlightButton.dataset.state = 'idle';
  highlightButton.textContent = 'highlight';
  currentSelection = null;
}

function showHighlightButton(range, text) {
  const rect = range.getBoundingClientRect();
  if (!rect || (rect.width === 0 && rect.height === 0)) {
    hideHighlightButton();
    return;
  }
  const button = createHighlightButton();
  if (button.dataset.state !== 'idle') return;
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
  if (highlightButton?.dataset.state && highlightButton.dataset.state !== 'idle') return;
  const selectedRange = getSelectedArticleRange();
  if (!selectedRange) {
    hideHighlightButton();
    return;
  }
  showHighlightButton(selectedRange.range, selectedRange.text);
}

function scheduleSelectionUpdate() {
  clearTimeout(selectionTimer);
  selectionTimer = setTimeout(updateHighlightSelection, 60);
}

function resetPopoverDeleteState() {
  clearTimeout(popoverDeleteTimer);
  popoverDeleteTimer = null;
  popoverDeleteConfirm = false;
  const deleteBtn = highlightPopover?.querySelector('[data-action="delete"]');
  if (deleteBtn) {
    deleteBtn.textContent = 'Delete';
    deleteBtn.dataset.confirm = 'false';
  }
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
  resetPopoverDeleteState();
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
        articleId: currentArticleId(),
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
  if (!popoverDeleteConfirm) {
    popoverDeleteConfirm = true;
    const deleteBtn = highlightPopover.querySelector('[data-action="delete"]');
    if (deleteBtn) {
      deleteBtn.textContent = 'Confirm?';
      deleteBtn.dataset.confirm = 'true';
    }
    clearTimeout(popoverDeleteTimer);
    popoverDeleteTimer = setTimeout(resetPopoverDeleteState, 3500);
    return;
  }
  if (!isExtensionContextAvailable()) {
    setPopoverStatus('Reload page to reconnect.', 'error');
    return;
  }
  setPopoverBusy(true);
  setPopoverStatus('Removing…');
  try {
    const response = await chrome.runtime.sendMessage({
      action: 'highlights:delete',
      payload: { id, articleId: currentArticleId() }
    });
    if (!response?.ok) throw new Error(response?.error || 'Could not delete highlight.');
    loadedHighlights.delete(id);
    setPopoverBusy(false);
    closeHighlightPopover();
    lastAppliedSignature = '';
    lastAppliedHighlightIds = [];
    await refreshHighlights();
  } catch (error) {
    setPopoverBusy(false);
    resetPopoverDeleteState();
    setPopoverStatus(error.message || 'Could not delete.', 'error');
  }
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
  deleteBtn.dataset.confirm = 'false';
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
  resetPopoverDeleteState();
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
  clearTimeout(popoverDeleteTimer);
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
