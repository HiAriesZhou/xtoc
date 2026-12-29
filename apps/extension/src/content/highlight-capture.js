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
  isExtensionUiElement
} from './page-utils.js';
import { applyPageTheme, readPageThemeName, samplePageTheme } from './page-theme.js';
import { getPageKind } from './toc-extract.js';
import {
  allAppliedMarksPresent,
  buildHighlightSignature,
  computeSelectionButtonPosition,
  findMatchingHighlight,
  planHighlightWraps,
  routeKeyFromUrl
} from './highlight-utils.js';
import {
  BUTTON_ID,
  HIGHLIGHT_CLASS,
  NOTE_BUTTON_ID,
  POPOVER_ID,
  TARGET_CLASS,
  TOOLBAR_ID,
  UNDERLINE_BUTTON_ID,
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
  updateMarkStyleById,
  wrapRangeInSpans
} from './highlight-dom.js';
import { createHighlightPopoverController } from './highlight-popover.js';

const MIN_HIGHLIGHT_LENGTH = 3;
const JUMP_MAX_RETRIES = 6;
const SAVED_WINDOW_MS = 3200;
const SAVED_SCROLL_TOLERANCE = 24;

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
let savedScrollY = 0;
let buttonHovered = false;
let buttonFocused = false;
let lastRouteKey = routeKeyFromUrl(window.location.href);
let lastAppliedSignature = '';
let lastAppliedHighlightIds = [];
let refreshTimer = null;
let refreshVersion = 0;
let toolbarActionSeq = 0;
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
    if (
      activeHighlight?.id &&
      !loadedHighlights.has(activeHighlight.id) &&
      highlightToolbar?.dataset.state !== 'saving'
    ) {
      hideHighlightButton();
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
        const style = loadedHighlights.get(item.id)?.style || 'highlight';
        if (wrapRangeInSpans(spans, item.start, item.end, item.id, theme, style)) {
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

async function updateHighlightStyleOptimistically(id, articleId, style) {
  const normalized = style === 'underline' ? 'underline' : 'highlight';
  if (!id) return null;
  if (!isExtensionContextAvailable()) {
    popoverController?.showJumpNotice('Reload page to reconnect.');
    return null;
  }
  const previous = loadedHighlights.get(id) || null;
  const previousStyle = previous?.style === 'underline' ? 'underline' : 'highlight';
  const startArticleId = currentArticleId();
  const resolvedArticleId = articleId || previous?.articleId || startArticleId;
  refreshVersion++;
  if (previous) loadedHighlights.set(id, { ...previous, style: normalized });
  const updatedOptimistically = updateMarkStyleById(id, normalized);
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
    if (startArticleId !== currentArticleId() || !loadedHighlights.has(id)) return null;
    const updated = response.data?.highlight || (previous ? { ...previous, style: normalized } : null);
    if (updated) loadedHighlights.set(id, updated);
    const updatedInDom = updateMarkStyleById(id, normalized);
    if (updatedInDom && lastAppliedHighlightIds.includes(id)) {
      syncAppliedSignature(findArticleContainer(), resolvedArticleId);
    } else {
      lastAppliedSignature = '';
      await refreshHighlights();
    }
    return updated;
  } catch (error) {
    if (startArticleId === currentArticleId() && loadedHighlights.has(id)) {
      if (previous) loadedHighlights.set(id, previous);
      updateMarkStyleById(id, previousStyle);
      lastAppliedSignature = '';
      await refreshHighlights();
    }
    popoverController?.showJumpNotice(error.message || 'Could not update highlight style.');
    return null;
  }
}

async function saveHighlightToStorage(selectedText, style = 'highlight') {
  if (!isExtensionContextAvailable()) throw new Error('Reload page to reconnect.');
  const normalizedStyle = style === 'underline' ? 'underline' : 'highlight';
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
    style: normalizedStyle,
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
    theme,
    normalizedStyle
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
  const sr = document.createElement('span');
  sr.className = 'hl-cap-sr';
  sr.textContent = srText;
  if (iconKind) {
    button.replaceChildren(createCapsuleIcon(iconKind), sr);
  } else {
    button.replaceChildren(sr);
  }
}

function hasHighlightAnnotation(highlight) {
  if (!highlight) return false;
  return Boolean(
    (typeof highlight.note === 'string' && highlight.note.trim()) ||
      (Array.isArray(highlight.tags) && highlight.tags.length > 0)
  );
}

function syncToolbarTheme(sampled = samplePageTheme()) {
  if (!highlightToolbar) return;
  applyPageTheme(highlightToolbar, sampled);
  if (highlightButton) highlightButton.dataset.theme = sampled.theme;
}

function applyToggleButtons({ activeStyle = null, hasNote = false } = {}) {
  const isHighlighted = activeStyle === 'highlight';
  const isUnderlined = activeStyle === 'underline';
  const hasExisting = isHighlighted || isUnderlined;

  dividerAfterHighlight.hidden = false;
  underlineButton.hidden = false;
  dividerBeforeNote.hidden = false;
  noteButton.hidden = false;
  highlightButton.disabled = false;
  underlineButton.disabled = false;
  noteButton.disabled = false;

  highlightButton.dataset.active = isHighlighted ? 'true' : 'false';
  const hlTitle = isHighlighted
    ? 'Remove highlight'
    : isUnderlined
      ? 'Switch to highlight'
      : 'Highlight';
  setCapsuleButtonContent(highlightButton, isHighlighted ? 'unhighlight' : 'highlight', hlTitle);
  highlightButton.title = hlTitle;
  highlightButton.setAttribute('aria-label', hlTitle);

  underlineButton.dataset.active = isUnderlined ? 'true' : 'false';
  const ulTitle = isUnderlined
    ? 'Remove underline'
    : isHighlighted
      ? 'Switch to underline'
      : 'Underline';
  setCapsuleButtonContent(underlineButton, isUnderlined ? 'ununderline' : 'underline', ulTitle);
  underlineButton.title = ulTitle;
  underlineButton.setAttribute('aria-label', ulTitle);

  const noteActive = hasExisting && hasNote;
  noteButton.dataset.active = noteActive ? 'true' : 'false';
  const noteTitle = noteActive
    ? 'Edit tags or note'
    : hasExisting
      ? 'Add tags or a note'
      : 'Highlight and add a note';
  const noteAria = noteActive ? 'Edit note' : 'Add note';
  setCapsuleButtonContent(noteButton, noteActive ? 'note-active' : 'note', noteAria);
  noteButton.title = noteTitle;
  noteButton.setAttribute('aria-label', noteAria);
}

function setToolbarState(state, options = {}) {
  if (!highlightToolbar || !highlightButton || !underlineButton || !noteButton) return;
  highlightToolbar.dataset.state = state;
  highlightButton.dataset.state = state;

  if (state === 'idle' || state === 'saved') {
    applyToggleButtons({
      activeStyle: options.activeStyle || null,
      hasNote: Boolean(options.hasNote)
    });
    return;
  }

  if (state === 'saving') {
    clearButtonHideTimer();
    highlightButton.disabled = true;
    underlineButton.disabled = true;
    noteButton.disabled = true;
    if (options.action === 'underline') {
      setCapsuleButtonContent(underlineButton, 'saving', 'Saving underline…');
      underlineButton.title = 'Saving…';
      underlineButton.setAttribute('aria-label', 'Saving underline');
    } else if (options.action === 'note') {
      setCapsuleButtonContent(noteButton, 'saving', 'Saving note…');
      noteButton.title = 'Saving…';
      noteButton.setAttribute('aria-label', 'Saving note');
    } else {
      setCapsuleButtonContent(highlightButton, 'saving', 'Saving highlight…');
      highlightButton.title = 'Saving…';
      highlightButton.setAttribute('aria-label', 'Saving highlight');
    }
    return;
  }

  if (state === 'error') {
    dividerAfterHighlight.hidden = true;
    underlineButton.hidden = true;
    dividerBeforeNote.hidden = true;
    noteButton.hidden = true;
    highlightButton.disabled = true;
    highlightButton.dataset.active = 'false';
    setCapsuleButtonContent(highlightButton, 'error', 'Highlight failed');
    highlightButton.title = 'Highlight failed';
    highlightButton.setAttribute('aria-label', 'Highlight failed');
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

function openPopoverForHighlight(highlight, fallbackRect = null) {
  if (!highlight) return;
  hideHighlightButton();
  const anchorMark = findMarksById(highlight.id)[0] || null;
  popoverController?.open(highlight, anchorMark, { fallbackRect });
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
    if (action === 'note') {
      if (existing) {
        openPopoverForHighlight(existing, target.fallbackRect || currentSelection?.rect || null);
      }
      return;
    }

    const requestedStyle = action === 'underline' ? 'underline' : 'highlight';
    if (target.style === requestedStyle) {
      window.getSelection()?.removeAllRanges();
      hideHighlightButton();
      await removeHighlightOptimistically(target.id, target.articleId);
      return;
    }

    const seq = ++toolbarActionSeq;
    const fallbackRect = target.fallbackRect || currentSelection?.rect || null;
    window.getSelection()?.removeAllRanges();
    setToolbarState('saving', { action });
    const updated = await updateHighlightStyleOptimistically(
      target.id,
      target.articleId,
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
      style: requestedStyle,
      hasNote: hasHighlightAnnotation(updated),
      fallbackRect
    };
    savedScrollY = window.scrollY || document.documentElement.scrollTop || 0;
    setToolbarState('saved', {
      activeStyle: requestedStyle,
      hasNote: activeHighlight.hasNote
    });
    restoreToolbarFocus(focusedButton);
    if (!buttonHovered && !buttonFocused) scheduleButtonHide(SAVED_WINDOW_MS);
    return;
  }

  const selectedText = currentSelection?.text;
  const selectionRect = currentSelection?.rect || null;
  if (!selectedText || state !== 'idle') return;

  const seq = ++toolbarActionSeq;
  const requestedStyle = action === 'underline' ? 'underline' : 'highlight';
  setToolbarState('saving', { action });

  try {
    const result = await saveHighlightToStorage(selectedText, requestedStyle);
    if (seq !== toolbarActionSeq || highlightToolbar?.dataset.state !== 'saving') return;

    if (result.duplicate) {
      const existing = result.highlight || null;
      if (existing) loadedHighlights.set(existing.id, existing);

      if (action === 'note' && existing) {
        openPopoverForHighlight(existing, selectionRect);
        return;
      }

      if (existing) {
        const existingStyle = existing.style === 'underline' ? 'underline' : 'highlight';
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
            style: requestedStyle,
            hasNote: hasHighlightAnnotation(updated),
            fallbackRect: selectionRect
          };
        } else {
          activeHighlight = {
            id: existing.id,
            articleId: existing.articleId || currentArticleId(),
            style: existingStyle,
            hasNote: hasHighlightAnnotation(existing),
            fallbackRect: selectionRect
          };
        }
        savedScrollY = window.scrollY || document.documentElement.scrollTop || 0;
        setToolbarState('saved', {
          activeStyle: activeHighlight.style,
          hasNote: activeHighlight.hasNote
        });
        restoreToolbarFocus(focusedButton);
        if (!buttonHovered && !buttonFocused) scheduleButtonHide(SAVED_WINDOW_MS);
        return;
      }

      hideHighlightButton();
      return;
    }

    const savedHighlight = result.highlight || null;
    if (action === 'note' && savedHighlight) {
      openPopoverForHighlight(savedHighlight, selectionRect);
      return;
    }

    const savedId = savedHighlight?.id || '';
    const savedArticleId = savedHighlight?.articleId || currentArticleId();
    activeHighlight = savedId
      ? {
          id: savedId,
          articleId: savedArticleId,
          style: requestedStyle,
          hasNote: hasHighlightAnnotation(savedHighlight),
          fallbackRect: selectionRect
        }
      : null;
    savedScrollY = window.scrollY || document.documentElement.scrollTop || 0;
    setToolbarState('saved', {
      activeStyle: activeHighlight ? requestedStyle : null,
      hasNote: Boolean(activeHighlight?.hasNote)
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
    if (state === 'saved' && !buttonFocused) {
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
    if (state === 'saved' && !buttonHovered) {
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
  buttonHovered = false;
  buttonFocused = false;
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
  const startMark = startEl?.closest?.(`mark.${HIGHLIGHT_CLASS}`) || null;
  const endMark = endEl?.closest?.(`mark.${HIGHLIGHT_CLASS}`) || null;
  const containedMarkId =
    startMark && endMark && startMark.dataset.xtocHighlightId === endMark.dataset.xtocHighlightId
      ? startMark.dataset.xtocHighlightId || ''
      : '';

  const intersectedMarkIds = [];
  if (articleElement) {
    for (const mark of articleElement.querySelectorAll(`mark.${HIGHLIGHT_CLASS}`)) {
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
  if (toolbar.dataset.state !== 'idle') hideHighlightButton();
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
  activeHighlight = matched
    ? {
        id: matched.id,
        articleId: matched.articleId || currentArticleId(),
        style: matched.style === 'underline' ? 'underline' : 'highlight',
        hasNote: hasHighlightAnnotation(matched),
        fallbackRect: selectionRect
      }
    : null;
  syncToolbarTheme();
  setToolbarState('idle', {
    activeStyle: activeHighlight?.style || null,
    hasNote: Boolean(activeHighlight?.hasNote)
  });
  toolbar.style.display = 'flex';
  const toolbarRect = toolbar.getBoundingClientRect();
  const { top, left } = computeSelectionButtonPosition(
    rect,
    { width: toolbarRect.width, height: toolbarRect.height },
    { width: window.innerWidth, height: window.innerHeight }
  );
  toolbar.style.top = `${top}px`;
  toolbar.style.left = `${left}px`;
  currentSelection = {
    text,
    range,
    rect: selectionRect,
    articleElement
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
    onUpdated: (id, highlight) => {
      if (!loadedHighlights.has(id)) return;
      if (highlight.articleId && highlight.articleId !== currentArticleId()) return;
      loadedHighlights.set(id, highlight);
      const updatedInDom = updateMarkStyleById(id, highlight.style);
      if (updatedInDom && lastAppliedHighlightIds.includes(id)) {
        syncAppliedSignature(findArticleContainer(), highlight.articleId || currentArticleId());
      } else {
        lastAppliedSignature = '';
      }
    },
    onStyleChange: (id, style) => {
      const existing = loadedHighlights.get(id);
      if (!existing) return;
      loadedHighlights.set(id, { ...existing, style });
      const updatedInDom = updateMarkStyleById(id, style);
      if (updatedInDom && lastAppliedHighlightIds.includes(id)) {
        syncAppliedSignature(findArticleContainer(), existing.articleId || currentArticleId());
      } else {
        lastAppliedSignature = '';
      }
    },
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
      if (!event.target?.closest?.(`#${TOOLBAR_ID}`)) {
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
        const state = highlightToolbar.dataset.state;
        if (state === 'saved') {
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
  clearTimeout(targetClearTimer);
  clearTimeout(pendingJumpTimer);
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
