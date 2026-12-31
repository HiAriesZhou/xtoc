// Selection → persistent page highlight & comment. Coordinates flicker-free
// capsule toolbar, lazy comment drafts, inline comment badges, storage syncing,
// and in-page mark restoration across X rerenders and SPA routes.
import { contentId, normalizeHighlightStyle } from '../library/model.js';
import { parseHighlightJumpId } from '../library/highlight-link.js';
import {
  extractArticleTitle,
  extractAuthor,
  findArticleContainer,
  getCanonicalUrl,
  getPublishedAt,
  isExtensionContextAvailable,
  isExtensionUiElement
} from './page-utils.js';
import { applyPageTheme, readPageThemeName, samplePageTheme } from './page-theme.js';
import { getPageKind } from './toc-extract.js';
import {
  allAppliedMarksPresent,
  buildHighlightSignature,
  computeSelectionButtonPosition,
  findHighlightPosition,
  findMatchingHighlight,
  hasHighlightComment,
  planHighlightWraps,
  resolveDuplicateDraftAction,
  resolveHighlightToggle,
  routeKeyFromUrl,
  selectionMatchesRangeText,
  trimSelectionOffsets
} from './highlight-utils.js';
import {
  BUTTON_ID,
  COMMENT_BADGE_CLASS,
  HIGHLIGHT_CLASS,
  NOTE_BUTTON_ID,
  POPOVER_ID,
  TARGET_CLASS,
  TOOLBAR_ID,
  UNDERLINE_BUTTON_ID,
  buildNodeSpans,
  findArticleContainerForElement,
  findCommentBadgesById,
  findDraftMarks,
  findMarksById,
  getHighlightMarkTops,
  getRenderedCommentBadges,
  getRenderedHighlightIds,
  rangeData,
  removeDraftMarks,
  removeHighlightMarks,
  removeMarksById,
  rootForKey,
  rootForSelection,
  rootText,
  syncCommentBadgeById,
  textNodes,
  updateMarkStyleById,
  wrapDraftRangeInSpans,
  wrapRangeInSpans
} from './highlight-dom.js';
import { createHighlightPopoverController } from './highlight-popover.js';

const MIN_HIGHLIGHT_LENGTH = 3;
const JUMP_MAX_RETRIES = 6;
const SAVED_WINDOW_MS = 3200;
const SAVED_SCROLL_TOLERANCE = 24;
const SLOW_SAVE_SPINNER_MS = 250;

let featureInitialized = false;
let highlightToolbar = null;
let highlightButton = null;
let underlineButton = null;
let noteButton = null;
let dividerAfterHighlight = null;
let dividerBeforeNote = null;
let popoverController = null;
let currentSelection = null;
let activeHighlight = null;
let toolbarAnchorMode = 'selection';
let pointerSelecting = false;
let savedScrollY = 0;
let buttonHovered = false;
let buttonFocused = false;
let lastRouteKey = routeKeyFromUrl(window.location.href);
let lastAppliedSignature = '';
let lastAppliedHighlightIds = [];
let refreshOccurredDuringDraft = false;
let refreshTimer = null;
let refreshVersion = 0;
let toolbarActionSeq = 0;
let selectionTimer = null;
let highlightButtonTimer = null;
let slowSaveTimer = null;
let targetClearTimer = null;
let pendingJumpTimer = null;
let abortController = null;
let getTocTitle = () => null;
let onHighlightsChange = () => {};
let loadedHighlights = new Map();
const highlightMutationSeq = new Map();
let pendingJumpId = '';
let pendingJumpRetries = 0;
let handledJumpHash = '';

const pageTheme = () => readPageThemeName().theme;

function nextHighlightMutationSeq(id) {
  const next = (highlightMutationSeq.get(id) || 0) + 1;
  highlightMutationSeq.set(id, next);
  return next;
}

function syncHighlightBadge(highlight, theme = pageTheme()) {
  if (!highlight?.id) return false;
  return syncCommentBadgeById(highlight.id, {
    hasComment: hasHighlightComment(highlight),
    theme
  });
}

function syncFastPathBadges(highlights, theme) {
  const renderedBadges = getRenderedCommentBadges();
  const expectedIds = new Set();
  for (const highlight of highlights) {
    const wantsBadge = hasHighlightComment(highlight);
    const existing = renderedBadges.get(highlight.id) || [];
    if (wantsBadge) {
      expectedIds.add(highlight.id);
      if (existing.length !== 1 || existing[0].dataset.theme !== theme) {
        syncHighlightBadge(highlight, theme);
      }
    } else if (existing.length > 0) {
      existing.forEach((badge) => badge.remove());
    }
  }
  for (const [id, badges] of renderedBadges.entries()) {
    if (!expectedIds.has(id)) {
      badges.forEach((badge) => badge.remove());
    }
  }
}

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
    Boolean(document.querySelector(`mark.${HIGHLIGHT_CLASS}, .${COMMENT_BADGE_CLASS}`));
  if (!hadMarks) return;
  popoverController?.close();
  removeHighlightMarks();
  loadedHighlights.clear();
  lastAppliedSignature = '';
  lastAppliedHighlightIds = [];
  refreshOccurredDuringDraft = false;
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
    if (
      activeHighlight?.id &&
      !loadedHighlights.has(activeHighlight.id) &&
      highlightToolbar?.dataset.state !== 'saving'
    ) {
      hideHighlightButton();
    }
    if (highlights.length === 0) {
      const hadRendered =
        lastAppliedHighlightIds.length > 0 ||
        Boolean(
          document.querySelector(
            `mark.${HIGHLIGHT_CLASS}:not([data-xtoc-draft="true"]), .${COMMENT_BADGE_CLASS}`
          )
        );
      lastAppliedSignature = '';
      lastAppliedHighlightIds = [];
      if (hadRendered) {
        removeHighlightMarks({ includeDraft: false });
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
      syncFastPathBadges(highlights, theme);
      popoverController?.scheduleReposition();
      tryPendingJump();
      return;
    }

    refreshOccurredDuringDraft = findDraftMarks().length > 0;
    removeHighlightMarks({ includeDraft: false });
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
        const highlight = loadedHighlights.get(item.id);
        const style = normalizeHighlightStyle(highlight?.style);
        if (wrapRangeInSpans(spans, item.start, item.end, item.id, theme, style)) {
          appliedIds.push(item.id);
          syncHighlightBadge(highlight, theme);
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

async function removeHighlightOptimistically(id, articleId, { expectedUpdatedAt } = {}) {
  if (!id) return false;
  if (!isExtensionContextAvailable()) {
    popoverController?.showJumpNotice('Reload page to reconnect.');
    return false;
  }
  const previous = loadedHighlights.get(id) || null;
  const startArticleId = currentArticleId();
  const resolvedArticleId = articleId || previous?.articleId || startArticleId;
  const seq = nextHighlightMutationSeq(id);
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
      payload: {
        id,
        articleId: resolvedArticleId,
        ...(expectedUpdatedAt !== undefined ? { expectedUpdatedAt } : {})
      }
    });
    if (!response?.ok) throw new Error(response?.error || 'Could not delete highlight.');
    return true;
  } catch (error) {
    if (startArticleId === currentArticleId() && highlightMutationSeq.get(id) === seq) {
      if (previous) loadedHighlights.set(id, previous);
      lastAppliedSignature = '';
      lastAppliedHighlightIds = [];
      await refreshHighlights();
      popoverController?.showJumpNotice(error.message || 'Could not delete highlight.');
    }
    return false;
  }
}

async function updateHighlightStyleOptimistically(id, articleId, style) {
  const normalized = normalizeHighlightStyle(style);
  if (!id) return null;
  if (!isExtensionContextAvailable()) {
    popoverController?.showJumpNotice('Reload page to reconnect.');
    return null;
  }
  const previous = loadedHighlights.get(id) || null;
  const previousStyle = normalizeHighlightStyle(previous?.style);
  const startArticleId = currentArticleId();
  const resolvedArticleId = articleId || previous?.articleId || startArticleId;
  const seq = nextHighlightMutationSeq(id);
  refreshVersion++;
  const optimistic = previous ? { ...previous, style: normalized } : null;
  if (optimistic) loadedHighlights.set(id, optimistic);
  const updatedOptimistically = updateMarkStyleById(id, normalized);
  if (optimistic) syncHighlightBadge(optimistic);
  if (updatedOptimistically && lastAppliedHighlightIds.includes(id)) {
    syncAppliedSignature(findArticleContainer(), resolvedArticleId);
  } else {
    lastAppliedSignature = '';
  }
  try {
    const response = await chrome.runtime.sendMessage({
      action: 'highlights:edit',
      payload: { id, articleId: resolvedArticleId, style: normalized }
    });
    if (!response?.ok) throw new Error(response?.error || 'Could not update highlight style.');
    if (startArticleId !== currentArticleId() || highlightMutationSeq.get(id) !== seq) {
      return null;
    }
    const updated =
      response.data?.highlight || (previous ? { ...previous, style: normalized } : null);
    if (updated) {
      loadedHighlights.set(id, updated);
      syncHighlightBadge(updated);
    }
    const updatedInDom = updateMarkStyleById(id, normalized);
    if (updatedInDom && lastAppliedHighlightIds.includes(id)) {
      syncAppliedSignature(findArticleContainer(), resolvedArticleId);
    } else {
      lastAppliedSignature = '';
      await refreshHighlights();
    }
    return updated;
  } catch (error) {
    if (startArticleId === currentArticleId() && highlightMutationSeq.get(id) === seq) {
      if (previous) loadedHighlights.set(id, previous);
      updateMarkStyleById(id, previousStyle);
      if (previous) syncHighlightBadge(previous);
      lastAppliedSignature = '';
      await refreshHighlights();
      popoverController?.showJumpNotice(error.message || 'Could not update highlight style.');
    }
    return null;
  }
}

async function saveHighlightRecord({
  articleElement,
  rootKey,
  rootElement,
  nodes,
  data,
  style = 'highlight',
  note = '',
  tags = [],
  pageUrl = window.location.href
}) {
  if (!isExtensionContextAvailable()) throw new Error('Reload page to reconnect.');
  const normalizedStyle = normalizeHighlightStyle(style);
  const article = extractArticleMetadata(articleElement);
  const startArticleId = currentArticleId();
  const timestamp = new Date().toISOString();
  const highlight = {
    id: `highlight_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    articleId: article.id,
    ...data,
    root: rootKey,
    style: normalizedStyle,
    note,
    tags,
    pageUrl,
    createdAt: timestamp,
    updatedAt: timestamp,
    source: window.location.hostname
  };

  // Optimistically render immediately so feedback appears at 0ms.
  const seq = nextHighlightMutationSeq(highlight.id);
  refreshVersion++;
  const theme = pageTheme();
  const resolvedNodes = nodes || textNodes(rootElement);
  const wrappedOptimistically = wrapRangeInSpans(
    buildNodeSpans(resolvedNodes),
    data.startOffset,
    data.endOffset,
    highlight.id,
    theme,
    normalizedStyle
  );
  window.getSelection()?.removeAllRanges();
  if (wrappedOptimistically) {
    loadedHighlights.set(highlight.id, highlight);
    lastAppliedHighlightIds = [...new Set([...lastAppliedHighlightIds, highlight.id])];
    syncHighlightBadge(highlight, theme);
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
    const routeChanged = startArticleId !== currentArticleId();
    const superseded = highlightMutationSeq.get(highlight.id) !== seq;
    if (routeChanged || superseded) {
      if (wrappedOptimistically && !loadedHighlights.has(highlight.id)) {
        removeMarksById(highlight.id);
      }
      return { ...result, stale: true };
    }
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
      findCommentBadgesById(highlight.id).forEach((badge) => {
        badge.dataset.xtocHighlightId = savedHighlight.id;
      });
      loadedHighlights.delete(highlight.id);
      lastAppliedHighlightIds = lastAppliedHighlightIds.map((item) =>
        item === highlight.id ? savedHighlight.id : item
      );
    }
    loadedHighlights.set(savedHighlight.id, savedHighlight);
    const marksPresent =
      wrappedOptimistically &&
      findMarksById(savedHighlight.id).length > 0 &&
      lastAppliedHighlightIds.includes(savedHighlight.id);
    if (!marksPresent) {
      lastAppliedSignature = '';
      await refreshHighlights();
    } else {
      syncHighlightBadge(savedHighlight, theme);
      syncAppliedSignature(articleElement, article.id);
    }
    return { ...result, highlight: savedHighlight };
  } catch (error) {
    if (
      wrappedOptimistically &&
      startArticleId === currentArticleId() &&
      highlightMutationSeq.get(highlight.id) === seq
    ) {
      removeMarksById(highlight.id);
      loadedHighlights.delete(highlight.id);
      lastAppliedHighlightIds = lastAppliedHighlightIds.filter((item) => item !== highlight.id);
      syncAppliedSignature(articleElement, article.id);
      onHighlightsChange();
    }
    throw error;
  }
}

async function saveHighlightToStorage(selectedText, style = 'highlight') {
  if (!isExtensionContextAvailable()) throw new Error('Reload page to reconnect.');
  const selection = currentSelection;
  const articleElement = selection?.articleElement || findArticleContainer();
  const rootInfo = rootForSelection(articleElement, selection.range);
  if (!rootInfo?.element) throw new Error('Open the article text before highlighting.');
  const nodes = textNodes(rootInfo.element);
  const data = rangeData(rootInfo.element, selection.range, nodes);
  if (!data.text || !selectionMatchesRangeText(selectedText, data.text)) {
    throw new Error('The selection changed. Select it again.');
  }
  return saveHighlightRecord({
    articleElement,
    rootKey: rootInfo.key,
    rootElement: rootInfo.element,
    nodes,
    data,
    style
  });
}

async function saveDraftComment(draft, { note, tags }) {
  if (!draft) return null;
  if (!isExtensionContextAvailable()) throw new Error('Reload page to reconnect.');
  removeDraftMarks();
  const articleElement = draft.articleElement?.isConnected
    ? draft.articleElement
    : findArticleContainer();
  const rootElement = rootForKey(articleElement, draft.rootKey || 'article');
  if (!rootElement) throw new Error('Open the article text before commenting.');
  const startArticleId = currentArticleId();
  const nodes = textNodes(rootElement);
  const currentSource = rootText(rootElement, nodes);
  let draftData = draft.data;
  if (draftData?.text) {
    const relocated = findHighlightPosition(currentSource, draftData);
    if (!relocated) {
      throw new Error('Could not locate this passage on the page. Select it again.');
    }
    if (relocated.start !== draftData.startOffset || relocated.end !== draftData.endOffset) {
      draftData = {
        ...draftData,
        ...trimSelectionOffsets(currentSource, relocated.start, relocated.end)
      };
    }
  }
  try {
    const result = await saveHighlightRecord({
      articleElement,
      rootKey: draft.rootKey || 'article',
      rootElement,
      nodes,
      data: draftData,
      style: 'comment',
      note,
      tags,
      pageUrl: draft.pageUrl || window.location.href
    });
    if (result?.stale || startArticleId !== currentArticleId()) return null;
    if (result.duplicate && result.highlight) {
      const existing = result.highlight;
      const draftAction = resolveDuplicateDraftAction(existing);
      if (draftAction.op === 'conflict') {
        loadedHighlights.set(existing.id, existing);
        if (
          refreshOccurredDuringDraft ||
          findMarksById(existing.id).length === 0 ||
          !lastAppliedHighlightIds.includes(existing.id)
        ) {
          refreshOccurredDuringDraft = false;
          lastAppliedSignature = '';
          await refreshHighlights();
        } else {
          updateMarkStyleById(existing.id, existing.style);
          syncHighlightBadge(existing);
          syncAppliedSignature(articleElement, existing.articleId || currentArticleId());
        }
        throw new Error('This passage already has a comment. Open it to edit.');
      }
      const editSeq = nextHighlightMutationSeq(existing.id);
      const editResp = await chrome.runtime.sendMessage({
        action: 'highlights:edit',
        payload: {
          id: existing.id,
          articleId: existing.articleId || currentArticleId(),
          expectedUpdatedAt: existing.updatedAt || '',
          note,
          tags
        }
      });
      if (!editResp?.ok) throw new Error(editResp?.error || 'Could not save comment.');
      if (startArticleId !== currentArticleId() || highlightMutationSeq.get(existing.id) !== editSeq) {
        return null;
      }
      const updated = editResp.data?.highlight || { ...existing, note, tags };
      loadedHighlights.set(updated.id, updated);
      if (
        !refreshOccurredDuringDraft &&
        findMarksById(updated.id).length > 0 &&
        lastAppliedHighlightIds.includes(updated.id)
      ) {
        updateMarkStyleById(updated.id, updated.style);
        syncHighlightBadge(updated);
        syncAppliedSignature(articleElement, updated.articleId || currentArticleId());
      } else {
        refreshOccurredDuringDraft = false;
        lastAppliedSignature = '';
        await refreshHighlights();
      }
      return updated;
    }
    if (refreshOccurredDuringDraft) {
      refreshOccurredDuringDraft = false;
      lastAppliedSignature = '';
      await refreshHighlights();
    }
    return result.highlight || null;
  } catch (error) {
    // Re-wrap draft preview only if the draft popover is still open so closing mid-save never orphans a draft mark.
    if (popoverController?.isDraftOpen() && startArticleId === currentArticleId()) {
      const freshNodes = textNodes(rootElement);
      const freshSource = rootText(rootElement, freshNodes);
      const pos = draftData?.text ? findHighlightPosition(freshSource, draftData) : null;
      if (pos) {
        wrapDraftRangeInSpans(buildNodeSpans(freshNodes), pos.start, pos.end, pageTheme());
      }
    }
    throw error;
  }
}

function clearButtonHideTimer() {
  clearTimeout(highlightButtonTimer);
  highlightButtonTimer = null;
}

function clearSlowSaveTimer() {
  clearTimeout(slowSaveTimer);
  slowSaveTimer = null;
}

function scheduleButtonHide(delayMs) {
  clearButtonHideTimer();
  highlightButtonTimer = setTimeout(() => {
    highlightButtonTimer = null;
    hideHighlightButton();
  }, delayMs);
}

const SVG_NS = 'http://www.w3.org/2000/svg';

function createCapsuleIcon(kind) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('width', '16');
  svg.setAttribute('height', '16');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', `hl-cap-icon hl-cap-icon-${kind}`);
  const add = (tag, attrs) => {
    const el = document.createElementNS(SVG_NS, tag);
    for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value);
    svg.appendChild(el);
  };
  if (kind === 'highlight' || kind === 'unhighlight') {
    const isRemove = kind === 'unhighlight';
    add('rect', {
      x: '1.5',
      y: '2.2',
      width: '13',
      height: '11.6',
      rx: '2.6',
      fill: 'var(--hl-highlight-swatch)',
      'fill-opacity': isRemove ? '0.86' : '1',
      stroke: 'var(--hl-highlight-swatch-border)',
      'stroke-width': '0.6'
    });
    add('path', {
      d: 'M5.2 11.4 8 4.6l2.8 6.8',
      stroke: 'var(--hl-highlight-ink)',
      'stroke-width': isRemove ? '1.55' : '1.65',
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round'
    });
    add('path', {
      d: 'M6.1 9.4h3.8',
      stroke: 'var(--hl-highlight-ink)',
      'stroke-width': isRemove ? '1.4' : '1.5',
      'stroke-linecap': 'round'
    });
    if (isRemove) {
      add('path', {
        d: 'M2.2 2.2 13.8 13.8',
        stroke: 'var(--hl-slash-cutout)',
        'stroke-width': '3.2',
        'stroke-linecap': 'round'
      });
      add('path', {
        d: 'M2.2 2.2 13.8 13.8',
        stroke: 'currentColor',
        'stroke-width': '1.7',
        'stroke-linecap': 'round'
      });
    }
  } else if (kind === 'underline' || kind === 'ununderline') {
    const isRemove = kind === 'ununderline';
    add('path', {
      d: 'M4.5 2.8v4.6a3.5 3.5 0 0 0 7 0V2.8',
      stroke: 'currentColor',
      'stroke-opacity': isRemove ? '0.72' : '1',
      'stroke-width': isRemove ? '1.55' : '1.6',
      'stroke-linecap': 'round'
    });
    add('path', {
      d: 'M3 13.6h10',
      stroke: 'var(--hl-underline-icon)',
      'stroke-opacity': isRemove ? '0.88' : '1',
      'stroke-width': '2.2',
      'stroke-linecap': 'round'
    });
    if (isRemove) {
      add('path', {
        d: 'M2.2 2.2 13.8 13.8',
        stroke: 'var(--hl-slash-cutout)',
        'stroke-width': '3.2',
        'stroke-linecap': 'round'
      });
      add('path', {
        d: 'M2.2 2.2 13.8 13.8',
        stroke: 'currentColor',
        'stroke-width': '1.7',
        'stroke-linecap': 'round'
      });
    }
  } else if (kind === 'note' || kind === 'note-active') {
    add('path', {
      d: 'M3.2 3.2h9.6a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1H6.8l-2.8 2.2v-2.2h-.8a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1Z',
      stroke: 'currentColor',
      'stroke-width': '1.45',
      'stroke-linejoin': 'round'
    });
    add('path', {
      d: 'M5.3 6.8h5.4M5.3 9.4h3.6',
      stroke: 'currentColor',
      'stroke-width': '1.35',
      'stroke-linecap': 'round'
    });
    if (kind === 'note-active') {
      add('circle', {
        cx: '13',
        cy: '3.2',
        r: '2.3',
        fill: 'var(--hl-underline-icon)',
        stroke: 'var(--hl-pill-bg)',
        'stroke-width': '1.2'
      });
    }
  } else if (kind === 'saving') {
    add('circle', {
      cx: '8',
      cy: '8',
      r: '5.2',
      stroke: 'currentColor',
      'stroke-width': '1.7',
      'stroke-opacity': '0.28'
    });
    add('path', {
      d: 'M8 2.8A5.2 5.2 0 0 1 13.2 8',
      stroke: 'currentColor',
      'stroke-width': '1.7',
      'stroke-linecap': 'round'
    });
  } else if (kind === 'error') {
    add('circle', {
      cx: '8',
      cy: '8',
      r: '5.8',
      stroke: 'currentColor',
      'stroke-width': '1.55'
    });
    add('path', {
      d: 'M8 5v3.4',
      stroke: 'currentColor',
      'stroke-width': '1.65',
      'stroke-linecap': 'round'
    });
    add('circle', {
      cx: '8',
      cy: '11.2',
      r: '0.9',
      fill: 'currentColor'
    });
  }
  return svg;
}

function setCapsuleButtonContent(button, iconKind, srText) {
  if (!button) return;
  const kind = iconKind || '';
  if (button.dataset.iconKind === kind && button.dataset.srText === srText) {
    return;
  }
  button.dataset.iconKind = kind;
  button.dataset.srText = srText;
  const sr = document.createElement('span');
  sr.className = 'hl-cap-sr';
  sr.textContent = srText;
  if (kind) {
    button.replaceChildren(createCapsuleIcon(kind), sr);
  } else {
    button.replaceChildren(sr);
  }
}

function syncToolbarTheme(sampled = samplePageTheme()) {
  if (!highlightToolbar) return;
  applyPageTheme(highlightToolbar, sampled);
  if (highlightButton) highlightButton.dataset.theme = sampled.theme;
}

function applyToggleButtons({ activeStyle = null, hasComment = false } = {}) {
  const isHighlighted = activeStyle === 'highlight';
  const isUnderlined = activeStyle === 'underline';
  const hasExisting = isHighlighted || isUnderlined || activeStyle === 'comment';

  dividerAfterHighlight.hidden = false;
  underlineButton.hidden = false;
  dividerBeforeNote.hidden = false;
  noteButton.hidden = false;
  highlightButton.disabled = false;
  underlineButton.disabled = false;
  noteButton.disabled = false;

  highlightButton.dataset.active = isHighlighted ? 'true' : 'false';
  const hlTitle = isHighlighted ? 'Remove highlight' : 'Highlight';
  setCapsuleButtonContent(highlightButton, isHighlighted ? 'unhighlight' : 'highlight', hlTitle);
  highlightButton.title = hlTitle;
  highlightButton.setAttribute('aria-label', hlTitle);

  underlineButton.dataset.active = isUnderlined ? 'true' : 'false';
  const ulTitle = isUnderlined ? 'Remove underline' : 'Underline';
  setCapsuleButtonContent(underlineButton, isUnderlined ? 'ununderline' : 'underline', ulTitle);
  underlineButton.title = ulTitle;
  underlineButton.setAttribute('aria-label', ulTitle);

  const commentActive = hasExisting && hasComment;
  noteButton.dataset.active = commentActive ? 'true' : 'false';
  const commentTitle = commentActive ? 'View comment' : 'Comment';
  setCapsuleButtonContent(noteButton, commentActive ? 'note-active' : 'note', commentTitle);
  noteButton.title = commentTitle;
  noteButton.setAttribute('aria-label', commentTitle);
}

function setToolbarState(state, options = {}) {
  if (!highlightToolbar || !highlightButton || !underlineButton || !noteButton) return;
  clearSlowSaveTimer();
  highlightToolbar.dataset.state = state;
  highlightButton.dataset.state = state;

  if (state === 'idle' || state === 'saved') {
    applyToggleButtons({
      activeStyle: options.activeStyle || null,
      hasComment: Boolean(options.hasComment)
    });
    return;
  }

  if (state === 'saving') {
    clearButtonHideTimer();
    // Flip straight to the optimistic target state at 0ms without dimming or
    // showing a spinner; only surface a gentle spinner if local IPC takes >250ms.
    applyToggleButtons({
      activeStyle: options.optimisticStyle ?? null,
      hasComment: Boolean(options.hasComment)
    });
    slowSaveTimer = setTimeout(() => {
      slowSaveTimer = null;
      if (highlightToolbar?.dataset.state !== 'saving') return;
      highlightButton.disabled = true;
      underlineButton.disabled = true;
      noteButton.disabled = true;
      if (options.action === 'underline') {
        setCapsuleButtonContent(underlineButton, 'saving', 'Saving…');
        underlineButton.title = 'Saving…';
        underlineButton.setAttribute('aria-label', 'Saving');
      } else {
        setCapsuleButtonContent(highlightButton, 'saving', 'Saving…');
        highlightButton.title = 'Saving…';
        highlightButton.setAttribute('aria-label', 'Saving');
      }
    }, SLOW_SAVE_SPINNER_MS);
    return;
  }

  if (state === 'error') {
    dividerAfterHighlight.hidden = true;
    underlineButton.hidden = true;
    dividerBeforeNote.hidden = true;
    noteButton.hidden = true;
    highlightButton.disabled = true;
    highlightButton.dataset.active = 'false';
    setCapsuleButtonContent(highlightButton, 'error', 'Failed');
    highlightButton.title = 'Failed';
    highlightButton.setAttribute('aria-label', 'Failed');
  }
}

function restoreToolbarFocus(focusedButton) {
  if (!focusedButton || !highlightToolbar || !focusedButton.isConnected) return;
  if (focusedButton.hidden || focusedButton.disabled) return;
  const active = document.activeElement;
  if (
    !active ||
    active === document.body ||
    active === document.documentElement ||
    highlightToolbar.contains(active)
  ) {
    focusedButton.focus();
  }
}

function openPopoverForHighlight(highlight, fallbackRect = null, { mode } = {}) {
  if (!highlight) return;
  clearTimeout(selectionTimer);
  window.getSelection()?.removeAllRanges();
  hideHighlightButton();
  const anchor = findCommentBadgesById(highlight.id)[0] || findMarksById(highlight.id)[0] || null;
  popoverController?.open(highlight, anchor, { fallbackRect, mode });
}

function startDraftCommentFromSelection(selection) {
  if (!selection?.range || !selection.text) return;
  try {
    const articleElement = selection.articleElement?.isConnected
      ? selection.articleElement
      : findArticleContainer();
    const rootInfo = rootForSelection(articleElement, selection.range);
    if (!rootInfo?.element) {
      hideHighlightButton();
      popoverController?.showJumpNotice('Open the article text before commenting.');
      return;
    }
    const nodes = textNodes(rootInfo.element);
    const data = rangeData(rootInfo.element, selection.range, nodes);
    if (!data.text || !selectionMatchesRangeText(selection.text, data.text)) {
      hideHighlightButton();
      popoverController?.showJumpNotice('The selection changed. Select it again.');
      return;
    }

    removeDraftMarks();
    refreshOccurredDuringDraft = false;
    const theme = pageTheme();
    wrapDraftRangeInSpans(buildNodeSpans(nodes), data.startOffset, data.endOffset, theme);
    window.getSelection()?.removeAllRanges();
    hideHighlightButton();

    const draft = {
      articleElement,
      rootKey: rootInfo.key,
      data,
      pageUrl: window.location.href,
      selectionRect: selection.rect || null
    };
    const anchor = findDraftMarks()[0] || null;
    popoverController?.openDraft(draft, anchor, { fallbackRect: selection.rect || null });
  } catch {
    removeDraftMarks();
    hideHighlightButton();
    popoverController?.showJumpNotice('The selection changed. Select it again.');
  }
}

async function handleToolbarAction(action) {
  if (!highlightToolbar) return;
  const state = highlightToolbar.dataset.state;
  if (state === 'saving' || state === 'error') return;
  const focusedButton = highlightToolbar.contains(document.activeElement)
    ? document.activeElement
    : null;

  if (activeHighlight?.id) {
    const target = activeHighlight;
    const existing = loadedHighlights.get(target.id);
    if (!existing) {
      hideHighlightButton();
      return;
    }
    if (action === 'note') {
      openPopoverForHighlight(existing, target.fallbackRect || currentSelection?.rect || null);
      return;
    }

    const decision = resolveHighlightToggle(existing, action);
    if (decision.op === 'delete') {
      window.getSelection()?.removeAllRanges();
      hideHighlightButton();
      await removeHighlightOptimistically(target.id, target.articleId);
      return;
    }

    const nextStyle = decision.style;
    const hasComment = hasHighlightComment(existing);
    const seq = ++toolbarActionSeq;
    const fallbackRect = target.fallbackRect || currentSelection?.rect || null;
    window.getSelection()?.removeAllRanges();
    setToolbarState('saving', {
      action,
      optimisticStyle: nextStyle,
      hasComment
    });
    const updated = await updateHighlightStyleOptimistically(
      target.id,
      target.articleId,
      nextStyle
    );
    if (seq !== toolbarActionSeq || highlightToolbar?.dataset.state !== 'saving') return;
    if (!updated) {
      activeHighlight = null;
      setToolbarState('error');
      scheduleButtonHide(1400);
      return;
    }
    activeHighlight = {
      id: updated.id,
      articleId: updated.articleId || currentArticleId(),
      style: normalizeHighlightStyle(updated.style),
      hasComment: hasHighlightComment(updated),
      fallbackRect
    };
    savedScrollY = window.scrollY || document.documentElement.scrollTop || 0;
    setToolbarState('saved', {
      activeStyle: activeHighlight.style,
      hasComment: activeHighlight.hasComment
    });
    restoreToolbarFocus(focusedButton);
    if (toolbarAnchorMode !== 'mark' && !buttonHovered && !buttonFocused) {
      scheduleButtonHide(SAVED_WINDOW_MS);
    }
    return;
  }

  const selection = currentSelection;
  const selectedText = selection?.text;
  const selectionRect = selection?.rect || null;
  if (!selectedText || state !== 'idle') return;

  if (action === 'note') {
    startDraftCommentFromSelection(selection);
    return;
  }

  const seq = ++toolbarActionSeq;
  const requestedStyle = action === 'underline' ? 'underline' : 'highlight';
  setToolbarState('saving', {
    action,
    optimisticStyle: requestedStyle,
    hasComment: false
  });

  try {
    const result = await saveHighlightToStorage(selectedText, requestedStyle);
    if (result?.stale || seq !== toolbarActionSeq || highlightToolbar?.dataset.state !== 'saving') {
      return;
    }

    if (result.duplicate) {
      const existing = result.highlight || null;
      if (existing) loadedHighlights.set(existing.id, existing);

      if (existing) {
        const existingStyle = normalizeHighlightStyle(existing.style);
        if (existingStyle !== requestedStyle) {
          const updated = await updateHighlightStyleOptimistically(
            existing.id,
            existing.articleId || currentArticleId(),
            requestedStyle
          );
          if (seq !== toolbarActionSeq || highlightToolbar?.dataset.state !== 'saving') return;
          if (!updated) {
            activeHighlight = null;
            setToolbarState('error');
            scheduleButtonHide(1400);
            return;
          }
          activeHighlight = {
            id: updated.id,
            articleId: updated.articleId || currentArticleId(),
            style: normalizeHighlightStyle(updated.style),
            hasComment: hasHighlightComment(updated),
            fallbackRect: selectionRect
          };
        } else {
          if (
            findMarksById(existing.id).length === 0 ||
            !lastAppliedHighlightIds.includes(existing.id)
          ) {
            lastAppliedSignature = '';
            await refreshHighlights();
            if (seq !== toolbarActionSeq || highlightToolbar?.dataset.state !== 'saving') return;
          }
          activeHighlight = {
            id: existing.id,
            articleId: existing.articleId || currentArticleId(),
            style: existingStyle,
            hasComment: hasHighlightComment(existing),
            fallbackRect: selectionRect
          };
        }
        savedScrollY = window.scrollY || document.documentElement.scrollTop || 0;
        setToolbarState('saved', {
          activeStyle: activeHighlight.style,
          hasComment: activeHighlight.hasComment
        });
        restoreToolbarFocus(focusedButton);
        if (!buttonHovered && !buttonFocused) scheduleButtonHide(SAVED_WINDOW_MS);
        return;
      }

      hideHighlightButton();
      return;
    }

    const savedHighlight = result.highlight || null;
    const savedId = savedHighlight?.id || '';
    const savedArticleId = savedHighlight?.articleId || currentArticleId();
    activeHighlight = savedId
      ? {
          id: savedId,
          articleId: savedArticleId,
          style: normalizeHighlightStyle(savedHighlight?.style || requestedStyle),
          hasComment: hasHighlightComment(savedHighlight),
          fallbackRect: selectionRect
        }
      : null;
    savedScrollY = window.scrollY || document.documentElement.scrollTop || 0;
    setToolbarState('saved', {
      activeStyle: activeHighlight ? activeHighlight.style : null,
      hasComment: Boolean(activeHighlight?.hasComment)
    });
    restoreToolbarFocus(focusedButton);
    if (!buttonHovered && !buttonFocused) {
      scheduleButtonHide(SAVED_WINDOW_MS);
    }
  } catch (error) {
    // The feature may have been torn down (extension update) while saving.
    if (seq !== toolbarActionSeq || highlightToolbar?.dataset.state !== 'saving') return;
    console.error('[XTOC] Failed to save highlight:', error);
    activeHighlight = null;
    setToolbarState('error');
    scheduleButtonHide(1400);
  }
}

function createHighlightButton() {
  if (highlightToolbar) return highlightToolbar;
  highlightToolbar = document.createElement('div');
  highlightToolbar.id = TOOLBAR_ID;
  highlightToolbar.setAttribute('role', 'toolbar');
  highlightToolbar.setAttribute('aria-label', 'Text highlight actions');
  highlightToolbar.style.display = 'none';

  highlightButton = document.createElement('button');
  highlightButton.id = BUTTON_ID;
  highlightButton.type = 'button';
  highlightButton.className = 'hl-cap-btn hl-cap-primary';
  highlightButton.dataset.action = 'highlight';
  highlightButton.setAttribute('aria-live', 'polite');

  dividerAfterHighlight = document.createElement('span');
  dividerAfterHighlight.className = 'hl-cap-divider';
  dividerAfterHighlight.setAttribute('aria-hidden', 'true');

  underlineButton = document.createElement('button');
  underlineButton.id = UNDERLINE_BUTTON_ID;
  underlineButton.type = 'button';
  underlineButton.className = 'hl-cap-btn hl-cap-underline';
  underlineButton.dataset.action = 'underline';

  dividerBeforeNote = document.createElement('span');
  dividerBeforeNote.className = 'hl-cap-divider';
  dividerBeforeNote.setAttribute('aria-hidden', 'true');

  noteButton = document.createElement('button');
  noteButton.id = NOTE_BUTTON_ID;
  noteButton.type = 'button';
  noteButton.className = 'hl-cap-btn hl-cap-note';
  noteButton.dataset.action = 'note';
  noteButton.setAttribute('aria-haspopup', 'dialog');

  highlightToolbar.append(
    highlightButton,
    dividerAfterHighlight,
    underlineButton,
    dividerBeforeNote,
    noteButton
  );

  syncToolbarTheme();
  setToolbarState('idle');

  highlightToolbar.addEventListener('mousedown', (event) => event.preventDefault());
  highlightToolbar.addEventListener('mouseenter', () => {
    buttonHovered = true;
    const state = highlightToolbar?.dataset.state;
    if (state === 'saved') clearButtonHideTimer();
  });
  highlightToolbar.addEventListener('mouseleave', () => {
    buttonHovered = false;
    const state = highlightToolbar?.dataset.state;
    if (state === 'saved' && toolbarAnchorMode !== 'mark' && !buttonFocused) {
      scheduleButtonHide(SAVED_WINDOW_MS);
    }
  });
  highlightToolbar.addEventListener('focusin', () => {
    buttonFocused = true;
    const state = highlightToolbar?.dataset.state;
    if (state === 'saved') clearButtonHideTimer();
  });
  highlightToolbar.addEventListener('focusout', (event) => {
    if (highlightToolbar?.contains(event.relatedTarget)) return;
    buttonFocused = false;
    const state = highlightToolbar?.dataset.state;
    if (state === 'saved' && toolbarAnchorMode !== 'mark' && !buttonHovered) {
      scheduleButtonHide(SAVED_WINDOW_MS);
    }
  });
  highlightToolbar.addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    const buttons = [highlightButton, underlineButton, noteButton].filter(
      (btn) => btn && !btn.hidden && !btn.disabled
    );
    if (buttons.length < 2) return;
    const index = buttons.indexOf(document.activeElement);
    if (index === -1) return;
    event.preventDefault();
    const delta = event.key === 'ArrowRight' ? 1 : -1;
    buttons[(index + delta + buttons.length) % buttons.length].focus();
  });

  for (const [button, action] of [
    [highlightButton, 'highlight'],
    [underlineButton, 'underline'],
    [noteButton, 'note']
  ]) {
    button.addEventListener('click', async (event) => {
      event.preventDefault();
      event.stopPropagation();
      await handleToolbarAction(action);
    });
  }

  document.body.appendChild(highlightToolbar);
  return highlightToolbar;
}

function isHighlightButtonVisible() {
  return Boolean(highlightToolbar && highlightToolbar.style.display !== 'none');
}

function hideHighlightButton() {
  toolbarActionSeq++;
  clearButtonHideTimer();
  clearSlowSaveTimer();
  buttonHovered = false;
  buttonFocused = false;
  toolbarAnchorMode = 'selection';
  if (
    !highlightToolbar ||
    (highlightToolbar.style.display === 'none' &&
      highlightToolbar.dataset.state === 'idle' &&
      !activeHighlight &&
      !currentSelection)
  ) {
    activeHighlight = null;
    currentSelection = null;
    return;
  }
  activeHighlight = null;
  currentSelection = null;
  highlightToolbar.style.display = 'none';
  setToolbarState('idle');
}

function positionToolbarAtRect(toolbar, rect) {
  if (toolbar.style.display !== 'flex') {
    toolbar.style.display = 'flex';
  }
  const toolbarRect = toolbar.getBoundingClientRect();
  const { top, left } = computeSelectionButtonPosition(
    rect,
    { width: toolbarRect.width, height: toolbarRect.height },
    { width: window.innerWidth, height: window.innerHeight }
  );
  const nextTop = `${top}px`;
  const nextLeft = `${left}px`;
  if (toolbar.style.top !== nextTop) toolbar.style.top = nextTop;
  if (toolbar.style.left !== nextLeft) toolbar.style.left = nextLeft;
}

function findExistingHighlightForSelection(range, text, articleElement) {
  if (!loadedHighlights.size || !range) return null;
  const startEl =
    range.startContainer.nodeType === Node.ELEMENT_NODE
      ? range.startContainer
      : range.startContainer.parentElement;
  const endEl =
    range.endContainer.nodeType === Node.ELEMENT_NODE
      ? range.endContainer
      : range.endContainer.parentElement;
  const startMark = startEl?.closest?.(`mark.${HIGHLIGHT_CLASS}:not([data-xtoc-draft="true"])`) || null;
  const endMark = endEl?.closest?.(`mark.${HIGHLIGHT_CLASS}:not([data-xtoc-draft="true"])`) || null;
  const containedMarkId =
    startMark && endMark && startMark.dataset.xtocHighlightId === endMark.dataset.xtocHighlightId
      ? startMark.dataset.xtocHighlightId || ''
      : '';

  const intersectedMarkIds = [];
  if (articleElement) {
    for (const mark of articleElement.querySelectorAll(
      `mark.${HIGHLIGHT_CLASS}:not([data-xtoc-draft="true"])`
    )) {
      try {
        if (range.intersectsNode(mark) && mark.dataset.xtocHighlightId) {
          intersectedMarkIds.push(mark.dataset.xtocHighlightId);
        }
      } catch {
        // Ignore detached nodes during X rerenders.
      }
    }
  }

  const rootInfo = rootForSelection(articleElement, range);
  let startOffset = -1;
  let endOffset = -1;
  let selectionText = text;
  if (rootInfo?.element) {
    const data = rangeData(rootInfo.element, range);
    startOffset = data.startOffset;
    endOffset = data.endOffset;
    if (data.text) selectionText = data.text;
  }

  return findMatchingHighlight(loadedHighlights.values(), {
    root: rootInfo?.key || '',
    text: selectionText,
    startOffset,
    endOffset,
    containedMarkId,
    intersectedMarkIds
  });
}

function showHighlightButton(range, text) {
  const rect = range.getBoundingClientRect();
  if (!rect || (rect.width === 0 && rect.height === 0)) {
    hideHighlightButton();
    return;
  }
  const toolbar = createHighlightButton();
  if (toolbar.dataset.state === 'saving') return;
  clearButtonHideTimer();
  clearSlowSaveTimer();
  popoverController?.close();
  const articleElement = findArticleContainerForElement(range.commonAncestorContainer);
  const matched = findExistingHighlightForSelection(range, text, articleElement);
  const selectionRect = {
    top: rect.top,
    right: rect.right,
    bottom: rect.bottom,
    left: rect.left,
    width: rect.width,
    height: rect.height
  };
  toolbarAnchorMode = 'selection';
  activeHighlight = matched
    ? {
        id: matched.id,
        articleId: matched.articleId || currentArticleId(),
        style: normalizeHighlightStyle(matched.style),
        hasComment: hasHighlightComment(matched),
        fallbackRect: selectionRect
      }
    : null;
  syncToolbarTheme();
  setToolbarState('idle', {
    activeStyle: activeHighlight?.style || null,
    hasComment: Boolean(activeHighlight?.hasComment)
  });
  positionToolbarAtRect(toolbar, rect);
  currentSelection = {
    text,
    range,
    rect: selectionRect,
    articleElement
  };
}

function showToolbarForMark(highlight, mark, { focusFirst = false } = {}) {
  const rect = mark.getBoundingClientRect();
  if (!rect || (rect.width === 0 && rect.height === 0)) return;
  const toolbar = createHighlightButton();
  if (toolbar.dataset.state === 'saving') return;
  clearTimeout(selectionTimer);
  clearButtonHideTimer();
  clearSlowSaveTimer();
  popoverController?.close();

  const markRect = {
    top: rect.top,
    right: rect.right,
    bottom: rect.bottom,
    left: rect.left,
    width: rect.width,
    height: rect.height
  };
  toolbarAnchorMode = 'mark';
  currentSelection = null;
  activeHighlight = {
    id: highlight.id,
    articleId: highlight.articleId || currentArticleId(),
    style: normalizeHighlightStyle(highlight.style),
    hasComment: hasHighlightComment(highlight),
    fallbackRect: markRect
  };
  savedScrollY = window.scrollY || document.documentElement.scrollTop || 0;
  syncToolbarTheme();
  setToolbarState('saved', {
    activeStyle: activeHighlight.style,
    hasComment: activeHighlight.hasComment
  });
  positionToolbarAtRect(toolbar, rect);
  if (focusFirst && highlightButton) {
    highlightButton.focus();
  }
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
  if (isExtensionUiElement(commonAncestor)) return null;
  const article = findArticleContainer();
  const readView = document.querySelector('[data-testid="twitterArticleReadView"]');
  const isInArticle = Boolean(article?.contains(commonAncestor));
  const isInReadView = Boolean(readView?.contains(commonAncestor));
  if (!isInArticle && !isInReadView) return null;
  return { range, text: selectedText };
}

function updateHighlightSelection() {
  const state = highlightToolbar?.dataset.state;
  if (state === 'saving' || pointerSelecting) return;
  if (popoverController?.isOpen() && popoverController.containsNode(document.activeElement)) return;
  const selectedRange = getSelectedArticleRange();
  if (!selectedRange) {
    if (toolbarAnchorMode === 'selection' && state === 'idle') hideHighlightButton();
    return;
  }
  showHighlightButton(selectedRange.range, selectedRange.text);
}

function scheduleSelectionUpdate(delayMs = 40) {
  if (pointerSelecting) return;
  clearTimeout(selectionTimer);
  selectionTimer = setTimeout(updateHighlightSelection, delayMs);
}

function activateMark(mark, event, { focusFirst = false } = {}) {
  const id = mark.dataset.xtocHighlightId;
  if (!id || !loadedHighlights.has(id)) return;
  event.preventDefault();
  event.stopPropagation();
  clearTimeout(selectionTimer);
  if (
    isHighlightButtonVisible() &&
    toolbarAnchorMode === 'mark' &&
    activeHighlight?.id === id
  ) {
    hideHighlightButton();
    return;
  }
  showToolbarForMark(loadedHighlights.get(id), mark, { focusFirst });
}

function handleDocumentClick(event) {
  const badge = event.target?.closest?.(`.${COMMENT_BADGE_CLASS}`);
  if (badge) {
    const id = badge.dataset.xtocHighlightId;
    const highlight = id ? loadedHighlights.get(id) : null;
    if (!highlight) return;
    event.preventDefault();
    event.stopPropagation();
    clearTimeout(selectionTimer);
    window.getSelection()?.removeAllRanges();
    hideHighlightButton();
    if (popoverController?.getActiveId() === id && popoverController.isOpen()) {
      popoverController.close({ restoreFocus: true });
      return;
    }
    popoverController?.open(highlight, badge, { mode: 'read' });
    return;
  }

  const mark = event.target?.closest?.(
    `mark.${HIGHLIGHT_CLASS}:not([data-xtoc-draft="true"])`
  );
  if (!mark) return;
  const selection = window.getSelection();
  if (
    selection &&
    !selection.isCollapsed &&
    selection.toString().trim().length >= MIN_HIGHLIGHT_LENGTH
  ) {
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
    const mark = event.target?.closest?.(
      `mark.${HIGHLIGHT_CLASS}:not([data-xtoc-draft="true"])`
    );
    if (mark && event.target === mark) {
      activateMark(mark, event, { focusFirst: true });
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
  refreshOccurredDuringDraft = false;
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
  highlightMutationSeq.clear();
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
    beginMutation: (id) => nextHighlightMutationSeq(id),
    onUpdated: (id, highlight, mutationSeq) => {
      if (!loadedHighlights.has(id)) return;
      if (highlight.articleId && highlight.articleId !== currentArticleId()) return;
      if (mutationSeq !== undefined && highlightMutationSeq.get(id) !== mutationSeq) return;
      loadedHighlights.set(id, highlight);
      const updatedInDom = updateMarkStyleById(id, highlight.style);
      syncHighlightBadge(highlight);
      if (updatedInDom && lastAppliedHighlightIds.includes(id)) {
        syncAppliedSignature(findArticleContainer(), highlight.articleId || currentArticleId());
      } else {
        lastAppliedSignature = '';
      }
    },
    onDeleteHighlight: removeHighlightOptimistically,
    onSaveDraft: saveDraftComment,
    onCancelDraft: () => {
      removeDraftMarks();
      if (refreshOccurredDuringDraft) {
        refreshOccurredDuringDraft = false;
        lastAppliedSignature = '';
        refreshHighlights();
      }
    }
  });

  createHighlightButton();

  const finishPointerSelection = () => {
    if (!pointerSelecting) return;
    pointerSelecting = false;
    scheduleSelectionUpdate(25);
  };

  window.addEventListener('mouseup', finishPointerSelection, {
    ...listenerOptions,
    capture: true
  });
  window.addEventListener(
    'blur',
    () => {
      pointerSelecting = false;
    },
    listenerOptions
  );
  document.addEventListener(
    'pointercancel',
    () => {
      pointerSelecting = false;
    },
    listenerOptions
  );
  document.addEventListener(
    'dragend',
    () => {
      pointerSelecting = false;
    },
    listenerOptions
  );
  document.addEventListener(
    'contextmenu',
    () => {
      pointerSelecting = false;
    },
    { ...listenerOptions, capture: true }
  );
  document.addEventListener(
    'selectionchange',
    () => {
      if (pointerSelecting) return;
      scheduleSelectionUpdate(60);
    },
    listenerOptions
  );
  document.addEventListener('click', handleDocumentClick, {
    ...listenerOptions,
    capture: true
  });
  document.addEventListener(
    'keyup',
    (event) => {
      if (event.key === 'Shift' || event.key.startsWith('Arrow')) scheduleSelectionUpdate(40);
    },
    listenerOptions
  );
  document.addEventListener('keydown', handleDocumentKeydown, listenerOptions);
  document.addEventListener(
    'mousedown',
    (event) => {
      const inToolbar = Boolean(event.target?.closest?.(`#${TOOLBAR_ID}`));
      const inPopover = Boolean(event.target?.closest?.(`#${POPOVER_ID}`));
      const inBadge = Boolean(event.target?.closest?.(`.${COMMENT_BADGE_CLASS}`));
      const clickedMark =
        event.target?.closest?.(`mark.${HIGHLIGHT_CLASS}:not([data-xtoc-draft="true"])`) || null;

      if (event.button === 0 && !event.ctrlKey && !inToolbar && !inPopover && !inBadge) {
        pointerSelecting = true;
        clearTimeout(selectionTimer);
      }
      if (!inToolbar) {
        const clickingSameActiveMark = Boolean(
          clickedMark &&
            toolbarAnchorMode === 'mark' &&
            activeHighlight?.id &&
            clickedMark.dataset.xtocHighlightId === activeHighlight.id &&
            isHighlightButtonVisible()
        );
        if (!clickingSameActiveMark && highlightToolbar?.dataset.state !== 'saving') {
          hideHighlightButton();
        }
      }
      if (popoverController?.isOpen() && !inPopover && !inBadge) {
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
        const state = highlightToolbar.dataset.state;
        if (state === 'saved' || toolbarAnchorMode === 'mark') {
          if (isWindowScrollTarget(event.target)) {
            const currentY = window.scrollY || document.documentElement.scrollTop || 0;
            if (Math.abs(currentY - savedScrollY) > SAVED_SCROLL_TOLERANCE) {
              hideHighlightButton();
            }
          }
        } else if (state !== 'saving') {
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
  clearSlowSaveTimer();
  clearTimeout(targetClearTimer);
  clearTimeout(pendingJumpTimer);
  pointerSelecting = false;
  toolbarAnchorMode = 'selection';
  refreshVersion++;
  popoverController?.destroy();
  popoverController = null;
  removeHighlightMarks();
  hideHighlightButton();
  highlightToolbar?.remove();
  highlightToolbar = null;
  highlightButton = null;
  underlineButton = null;
  noteButton = null;
  dividerAfterHighlight = null;
  dividerBeforeNote = null;
  loadedHighlights.clear();
  highlightMutationSeq.clear();
  pendingJumpId = '';
  pendingJumpRetries = 0;
  handledJumpHash = '';
  onHighlightsChange = () => {};
  lastRouteKey = '';
  lastAppliedSignature = '';
  lastAppliedHighlightIds = [];
  refreshOccurredDuringDraft = false;
  featureInitialized = false;
}

export { HIGHLIGHT_CLASS, getHighlightMarkTops };
