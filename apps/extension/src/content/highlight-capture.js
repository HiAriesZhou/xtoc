// Selection → persistent page highlight. Coordinates selection UI, storage
// syncing, and in-page mark restoration across X rerenders and SPA routes.
import { contentId } from '../library/model.js';
import { parseHighlightJumpId } from '../library/highlight-link.js';
import {
  extractArticleTitle,
  extractAuthor,
  findArticleContainer,
  getCanonicalUrl,
  getPublishedAt,
  isExtensionContextAvailable,
  isExtensionElement
} from './page-utils.js';
import { applyPageTheme, readPageThemeName } from './page-theme.js';
import { getPageKind } from './toc-extract.js';
import {
  allAppliedMarksPresent,
  buildHighlightSignature,
  computeSelectionButtonPosition,
  planHighlightWraps,
  routeKeyFromUrl
} from './highlight-utils.js';
import {
  BUTTON_ID,
  HIGHLIGHT_CLASS,
  POPOVER_ID,
  TARGET_CLASS,
  buildNodeSpans,
  findArticleContainerForElement,
  findMarksById,
  getHighlightMarkTops,
  getRenderedHighlightIds,
  rangeData,
  removeHighlightMarks,
  removeMarksById,
  rootForKey,
  rootForSelection,
  rootText,
  textNodes,
  wrapRangeInSpans
} from './highlight-dom.js';
import { createHighlightPopoverController } from './highlight-popover.js';

const MIN_HIGHLIGHT_LENGTH = 3;
const JUMP_MAX_RETRIES = 6;
const UNDO_WINDOW_MS = 3200;
const UNDO_SCROLL_TOLERANCE = 24;

let featureInitialized = false;
let highlightButton = null;
let popoverController = null;
let currentSelection = null;
let recentHighlight = null;
let undoScrollY = 0;
let buttonHovered = false;
let buttonFocused = false;
let lastRouteKey = routeKeyFromUrl(window.location.href);
let lastAppliedSignature = '';
let lastAppliedHighlightIds = [];
let refreshTimer = null;
let refreshVersion = 0;
let selectionTimer = null;
let highlightButtonTimer = null;
let targetClearTimer = null;
let pendingJumpTimer = null;
let abortController = null;
let getTocTitle = () => null;
let onHighlightsChange = () => {};
let loadedHighlights = new Map();
let pendingJumpId = '';
let pendingJumpRetries = 0;
let handledJumpHash = '';

const pageTheme = () => readPageThemeName().theme;

function extractArticleMetadata(article = findArticleContainer()) {
  const canonicalUrl = getCanonicalUrl();
  const timestamp = new Date().toISOString();
  const { authorName, authorHandle } = extractAuthor(article, canonicalUrl);

  return {
    id: contentId(canonicalUrl),
    url: window.location.href,
    canonicalUrl,
    title: extractArticleTitle(article, {
      tocTitle: getTocTitle(),
      canonicalUrl,
      allowDocumentTitle: true
    }),
    authorName,
    authorHandle,
    publishedAt: getPublishedAt(article),
    platform: window.location.hostname,
    createdAt: timestamp,
    updatedAt: timestamp
  };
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
    popoverController?.hideJumpNotice();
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
  popoverController?.showJumpNotice(
    'Could not locate this highlight on the page. It may have been edited or removed.'
  );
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

function syncAppliedSignature(article = findArticleContainer(), articleId = currentArticleId()) {
  if (!article || !articleId || loadedHighlights.size === 0) {
    lastAppliedSignature = '';
    return;
  }
  const root = rootForKey(article, 'article');
  lastAppliedSignature = buildHighlightSignature({
    articleId,
    theme: pageTheme(),
    source: rootText(root),
    highlights: loadedHighlights.values()
  });
}

function clearAppliedStateIfNeeded() {
  const hadMarks =
    lastAppliedHighlightIds.length > 0 ||
    loadedHighlights.size > 0 ||
    Boolean(document.querySelector(`mark.${HIGHLIGHT_CLASS}`));
  if (!hadMarks) return;
  popoverController?.close();
  removeHighlightMarks();
  loadedHighlights.clear();
  lastAppliedSignature = '';
  lastAppliedHighlightIds = [];
  onHighlightsChange();
}

export async function refreshHighlights() {
  if (getPageKind() === 'other') {
    clearAppliedStateIfNeeded();
    return;
  }
  const articleId = currentArticleId();
  const article = findArticleContainer();
  if (!articleId || !article) return;
  const version = ++refreshVersion;
  try {
    const highlights = await loadHighlights(articleId);
    if (version !== refreshVersion) return;
    loadedHighlights = new Map(highlights.map((highlight) => [highlight.id, highlight]));
    if (popoverController?.getActiveId() && !loadedHighlights.has(popoverController.getActiveId())) {
      popoverController.close();
    }
    if (highlights.length === 0) {
      const hadRendered =
        lastAppliedHighlightIds.length > 0 || Boolean(document.querySelector(`mark.${HIGHLIGHT_CLASS}`));
      lastAppliedSignature = '';
      lastAppliedHighlightIds = [];
      if (hadRendered) {
        removeHighlightMarks();
        onHighlightsChange();
      }
      tryPendingJump();
      return;
    }

    const theme = pageTheme();
    const articleNodes = textNodes(article);
    const articleSource = rootText(article, articleNodes);
    const signature = buildHighlightSignature({
      articleId,
      theme,
      source: articleSource,
      highlights
    });
    const renderedIds = getRenderedHighlightIds();
    if (
      signature === lastAppliedSignature &&
      allAppliedMarksPresent(lastAppliedHighlightIds, renderedIds)
    ) {
      popoverController?.scheduleReposition();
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
      const nodes = highlightRoot === article ? articleNodes : textNodes(highlightRoot);
      const source = highlightRoot === article ? articleSource : rootText(highlightRoot, nodes);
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
    popoverController?.scheduleReposition();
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
    popoverController?.showJumpNotice('Reload page to reconnect.');
    return false;
  }
  const previous = loadedHighlights.get(id) || null;
  const resolvedArticleId = articleId || previous?.articleId || currentArticleId();
  refreshVersion++;
  if (popoverController?.getActiveId() === id) popoverController.close();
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
    popoverController?.showJumpNotice(error.message || 'Could not delete highlight.');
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
      syncAppliedSignature(articleElement, article.id);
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

function clearButtonHideTimer() {
  clearTimeout(highlightButtonTimer);
  highlightButtonTimer = null;
}

function scheduleButtonHide(delayMs) {
  clearButtonHideTimer();
  highlightButtonTimer = setTimeout(() => {
    highlightButtonTimer = null;
    hideHighlightButton();
  }, delayMs);
}

function createHighlightButton() {
  if (highlightButton) return highlightButton;
  highlightButton = document.createElement('button');
  highlightButton.id = BUTTON_ID;
  highlightButton.type = 'button';
  highlightButton.textContent = 'Highlight';
  highlightButton.dataset.state = 'idle';
  applyPageTheme(highlightButton);
  highlightButton.setAttribute('aria-live', 'polite');
  highlightButton.style.display = 'none';
  highlightButton.addEventListener('mousedown', (event) => event.preventDefault());
  highlightButton.addEventListener('mouseenter', () => {
    buttonHovered = true;
    if (highlightButton?.dataset.state === 'saved') clearButtonHideTimer();
  });
  highlightButton.addEventListener('mouseleave', () => {
    buttonHovered = false;
    if (highlightButton?.dataset.state === 'saved' && !buttonFocused) {
      scheduleButtonHide(UNDO_WINDOW_MS);
    }
  });
  highlightButton.addEventListener('focus', () => {
    buttonFocused = true;
    if (highlightButton?.dataset.state === 'saved') clearButtonHideTimer();
  });
  highlightButton.addEventListener('blur', () => {
    buttonFocused = false;
    if (highlightButton?.dataset.state === 'saved' && !buttonHovered) {
      scheduleButtonHide(UNDO_WINDOW_MS);
    }
  });
  highlightButton.addEventListener('click', async (event) => {
    event.preventDefault();
    event.stopPropagation();
    const state = highlightButton.dataset.state;
    if (state === 'saved' && recentHighlight?.id) {
      const target = recentHighlight;
      hideHighlightButton();
      await removeHighlightOptimistically(target.id, target.articleId);
      return;
    }
    const selectedText = currentSelection?.text;
    if (!selectedText || state !== 'idle') return;
    highlightButton.dataset.state = 'saving';
    highlightButton.disabled = true;
    highlightButton.textContent = 'Highlighting…';
    try {
      const result = await saveHighlightToStorage(selectedText);
      if (highlightButton?.dataset.state !== 'saving') return;
      if (result.duplicate) {
        recentHighlight = null;
        highlightButton.disabled = true;
        highlightButton.dataset.state = 'duplicate';
        highlightButton.textContent = 'Already highlighted';
        highlightButton.removeAttribute('title');
        highlightButton.removeAttribute('aria-label');
        scheduleButtonHide(UNDO_WINDOW_MS);
        return;
      }
      const savedId = result.highlight?.id || '';
      const savedArticleId = result.highlight?.articleId || currentArticleId();
      recentHighlight = savedId ? { id: savedId, articleId: savedArticleId } : null;
      undoScrollY = window.scrollY || document.documentElement.scrollTop || 0;
      highlightButton.disabled = !recentHighlight;
      highlightButton.dataset.state = 'saved';
      highlightButton.textContent = recentHighlight ? 'Highlighted · Undo' : 'Highlighted';
      if (recentHighlight) {
        highlightButton.title = 'Click to undo highlight';
        highlightButton.setAttribute('aria-label', 'Undo highlight');
      }
      if (!buttonHovered && !buttonFocused) {
        scheduleButtonHide(UNDO_WINDOW_MS);
      }
    } catch (error) {
      // The feature may have been torn down (extension update) while saving.
      if (highlightButton?.dataset.state !== 'saving') return;
      console.error('[XTOC] Failed to save highlight:', error);
      recentHighlight = null;
      highlightButton.dataset.state = 'error';
      highlightButton.disabled = true;
      highlightButton.textContent = 'Highlight failed';
      scheduleButtonHide(1400);
    }
  });
  document.body.appendChild(highlightButton);
  return highlightButton;
}

function isHighlightButtonVisible() {
  return Boolean(highlightButton && highlightButton.style.display !== 'none');
}

function hideHighlightButton() {
  clearButtonHideTimer();
  buttonHovered = false;
  buttonFocused = false;
  if (
    !highlightButton ||
    (highlightButton.style.display === 'none' &&
      highlightButton.dataset.state === 'idle' &&
      !recentHighlight &&
      !currentSelection)
  ) {
    recentHighlight = null;
    currentSelection = null;
    return;
  }
  recentHighlight = null;
  currentSelection = null;
  highlightButton.style.display = 'none';
  highlightButton.disabled = false;
  highlightButton.dataset.state = 'idle';
  highlightButton.textContent = 'Highlight';
  highlightButton.removeAttribute('title');
  highlightButton.removeAttribute('aria-label');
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
  applyPageTheme(button);
  button.style.display = 'flex';
  button.disabled = false;
  button.textContent = 'Highlight';
  const buttonRect = button.getBoundingClientRect();
  const { top, left } = computeSelectionButtonPosition(
    rect,
    { width: buttonRect.width, height: buttonRect.height },
    { width: window.innerWidth, height: window.innerHeight }
  );
  button.style.top = `${top}px`;
  button.style.left = `${left}px`;
  currentSelection = {
    text,
    range,
    articleElement: findArticleContainerForElement(range.commonAncestorContainer)
  };
}

function getSelectedArticleRange() {
  if (getPageKind() === 'other') return null;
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
  const isInArticle = Boolean(article?.contains(commonAncestor));
  const isInReadView = Boolean(readView?.contains(commonAncestor));
  if (!isInArticle && !isInReadView) return null;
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

function activateMark(mark, event, { restoreFocus = false } = {}) {
  const id = mark.dataset.xtocHighlightId;
  if (!id || !loadedHighlights.has(id)) return;
  event.preventDefault();
  event.stopPropagation();
  if (popoverController?.getActiveId() === id && popoverController.isOpen()) {
    popoverController.close({ restoreFocus });
    return;
  }
  hideHighlightButton();
  popoverController?.open(loadedHighlights.get(id), mark);
}

function handleMarkClick(event) {
  const mark = event.target?.closest?.(`mark.${HIGHLIGHT_CLASS}`);
  if (!mark) return;
  const selection = window.getSelection();
  if (selection && !selection.isCollapsed && selection.toString().trim().length >= MIN_HIGHLIGHT_LENGTH) {
    return;
  }
  activateMark(mark, event);
}

function handleDocumentKeydown(event) {
  if (event.key === 'Escape') {
    if (popoverController?.isOpen()) popoverController.close({ restoreFocus: true });
    if (isHighlightButtonVisible()) hideHighlightButton();
    if (popoverController?.isJumpNoticeOpen()) popoverController.hideJumpNotice();
    return;
  }
  if (event.key === 'Enter' || event.key === ' ') {
    const mark = event.target?.closest?.(`mark.${HIGHLIGHT_CLASS}`);
    if (mark && event.target === mark) {
      activateMark(mark, event, { restoreFocus: true });
    }
  }
}

function isWindowScrollTarget(target) {
  return (
    target === window ||
    target === document ||
    target === document.documentElement ||
    target === document.body
  );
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
  popoverController?.close();
  popoverController?.hideJumpNotice();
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

  popoverController = createHighlightPopoverController({
    getHighlight: (id) => loadedHighlights.get(id),
    getArticleId: currentArticleId,
    onUpdated: (id, highlight) => loadedHighlights.set(id, highlight),
    onDelete: removeHighlightOptimistically
  });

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
  document.addEventListener('keydown', handleDocumentKeydown, listenerOptions);
  document.addEventListener(
    'mousedown',
    (event) => {
      if (!isExtensionElement(event.target)) {
        hideHighlightButton();
      }
      if (
        popoverController?.isOpen() &&
        !event.target?.closest?.(`#${POPOVER_ID}`) &&
        !event.target?.closest?.(`mark.${HIGHLIGHT_CLASS}`)
      ) {
        popoverController.close();
      }
    },
    listenerOptions
  );
  window.addEventListener('hashchange', queueJumpFromLocation, listenerOptions);
  window.addEventListener(
    'scroll',
    (event) => {
      if (popoverController?.containsNode(event.target)) return;
      if (isHighlightButtonVisible()) {
        if (highlightButton.dataset.state === 'saved') {
          if (isWindowScrollTarget(event.target)) {
            const currentY = window.scrollY || document.documentElement.scrollTop || 0;
            if (Math.abs(currentY - undoScrollY) > UNDO_SCROLL_TOLERANCE) {
              hideHighlightButton();
            }
          }
        } else {
          hideHighlightButton();
        }
      }
      popoverController?.scheduleReposition();
    },
    {
      ...listenerOptions,
      capture: true,
      passive: true
    }
  );
  window.addEventListener(
    'resize',
    () => popoverController?.scheduleReposition(),
    listenerOptions
  );
  queueJumpFromLocation();
  scheduleRefresh();
}

export function destroyHighlightFeature() {
  abortController?.abort();
  abortController = null;
  clearTimeout(refreshTimer);
  clearTimeout(selectionTimer);
  clearButtonHideTimer();
  clearTimeout(targetClearTimer);
  clearTimeout(pendingJumpTimer);
  refreshVersion++;
  popoverController?.destroy();
  popoverController = null;
  removeHighlightMarks();
  hideHighlightButton();
  highlightButton?.remove();
  highlightButton = null;
  loadedHighlights.clear();
  pendingJumpId = '';
  pendingJumpRetries = 0;
  handledJumpHash = '';
  onHighlightsChange = () => {};
  lastRouteKey = '';
  lastAppliedSignature = '';
  lastAppliedHighlightIds = [];
  featureInitialized = false;
}

export { HIGHLIGHT_CLASS, getHighlightMarkTops };
