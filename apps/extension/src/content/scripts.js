// Content script entry on x.com / twitter.com: wires the TOC panel, the
// selection highlight flow and the bookmark import, and handles popup messages.
import { areTocEntriesEqual, clampScrollTarget } from './navigation-utils.js';
import { countHighlightsBySection } from './reading-map-utils.js';
import {
  isExtensionContextAvailable,
  isExtensionContextError,
  isExtensionMutation
} from './page-utils.js';
import { extractTOC, getPageKind } from './toc-extract.js';
import { TOCPanel } from './toc-panel.js';
import { INLINE_TOC_ID, InlineToc } from './toc-inline.js';
import { MIN_SECTIONS, countSections } from './toc-placement.js';
import { TOC_PREFS_KEY, normalizeTocPrefs } from '../library/toc-prefs.js';
import {
  destroyHighlightFeature,
  getHighlightMarkTops,
  handleHighlightRouteChange,
  initHighlightFeature,
  refreshHighlights
} from './highlight-capture.js';
import { captureCurrent } from './library-capture.js';
import { initBookmarkImport } from './bookmark-import-panel.js';
import { initAnalyticsBridge } from './analytics-bridge.js';
import { createLifecycle } from './lifecycle.js';

const TOC_SCROLL_OFFSET = 70;

let bookmarkImport = null;
let analyticsBridge = null;
let pageObserver = null;
let initialExtractTimeout = null;
let tocExtractTimeout = null;
let headerFlashTimer = null;
let flashedHeader = null;
let active = true; // false once this instance is torn down
let tocData = [];
let headerElements = [];
let tocPanel = null;
let inlineToc = null;
let tocPrefs = normalizeTocPrefs();
let pendingPanelRestore = false;
let lastHref = window.location.href;
let resizeFrame = null;
let remountFrame = null;
let remountBurst = { count: 0, since: 0 };
const MAX_IMMEDIATE_REMOUNTS = 4;
const REMOUNT_WINDOW_MS = 1000;
const pendingPrefWrites = new Set(); // this tab's writes, to skip their echoes

const RECONNECT_MESSAGE = 'Reload this page to reconnect XTOC.';

function refreshTOC() {
  const { toc, headers } = extractTOC();
  tocData = toc;
  headerElements = headers;
  return toc;
}

function computeHighlightCounts() {
  if (!headerElements.length) return [];
  const scrollTop = window.pageYOffset || document.documentElement.scrollTop;
  const headerTops = headerElements.map((header) =>
    header.element ? Math.round(header.element.getBoundingClientRect().top + scrollTop) : Number.POSITIVE_INFINITY
  );
  return countHighlightsBySection(headerTops, getHighlightMarkTops());
}

// The inline contents follows the page: it appears on articles with sections,
// moves with X's layout and steps aside while the floating panel is open.
function syncInlineToc() {
  if (!active || !inlineToc) return;
  const pageKind = getPageKind();
  const panelVisible = Boolean(tocPanel?.isVisible);
  const inlineEligible =
    tocPrefs.autoShow && !panelVisible && pageKind === 'article' && countSections(tocData) >= MIN_SECTIONS;
  const highlightCounts = panelVisible || inlineEligible ? computeHighlightCounts() : [];
  inlineToc.update({
    toc: tocData,
    pageKind,
    prefs: tocPrefs,
    poppedOut: panelVisible,
    highlightCounts
  });
  if (panelVisible) {
    tocPanel.applyTheme();
    tocPanel.setHighlightCounts(highlightCounts);
  }
}

function maybeRestorePanel() {
  if (!pendingPanelRestore || !tocPanel || tocPanel.isVisible || tocData.length === 0) return;
  pendingPanelRestore = false;
  tocPanel.show(tocData, computeHighlightCounts());
}

function checkRouteChange() {
  const href = window.location.href;
  if (href === lastHref) return false;
  const previousBase = lastHref.split('#')[0];
  lastHref = href;
  if (href.split('#')[0] !== previousBase) {
    pendingPanelRestore = false;
  }
  handleHighlightRouteChange();
  bookmarkImport?.refresh();
  return true;
}

// Writes only the changed fields over the stored value, so a change made in
// Settings or another tab meanwhile is kept.
async function saveTocPrefs(patch) {
  tocPrefs = { ...tocPrefs, ...patch };
  if (!isExtensionContextAvailable()) {
    inlineToc?.showStatus(RECONNECT_MESSAGE);
    return;
  }
  try {
    const stored = await chrome.storage.local.get(TOC_PREFS_KEY);
    const next = normalizeTocPrefs({ ...stored[TOC_PREFS_KEY], ...patch });
    const serialized = JSON.stringify(next);
    // Storage reports no change for an identical value, so only a real change has an echo.
    const current = stored[TOC_PREFS_KEY];
    if (current && serialized === JSON.stringify(normalizeTocPrefs(current))) return;
    pendingPrefWrites.add(serialized);
    await chrome.storage.local.set({ [TOC_PREFS_KEY]: next });
  } catch (error) {
    if (isExtensionContextError(error)) inlineToc?.showStatus(RECONNECT_MESSAGE);
    else console.error('[XTOC] Saving contents preferences failed:', error);
  }
}

function handleStorageChange(changes, area) {
  if (area !== 'local' || !changes[TOC_PREFS_KEY]) return;
  const next = normalizeTocPrefs(changes[TOC_PREFS_KEY].newValue);
  // An echo of this tab's own write is older than its current state.
  if (pendingPrefWrites.delete(JSON.stringify(next))) return;
  tocPrefs = next;
  syncInlineToc();
}

function openLibrary() {
  if (isExtensionContextAvailable()) tocPanel.openHighlights();
  else inlineToc?.showStatus(RECONNECT_MESSAGE);
}

function handleResize() {
  if (resizeFrame) return;
  resizeFrame = requestAnimationFrame(() => {
    resizeFrame = null;
    syncInlineToc();
  });
}

// Re-attach inline contents quickly if X's React hydration removes the host
// node from the sidebar list, with a burst cap to avoid thrashing.
function scheduleInlineRemount() {
  if (!active || remountFrame) return;
  const now = Date.now();
  if (now - remountBurst.since > REMOUNT_WINDOW_MS) {
    remountBurst = { count: 0, since: now };
  }
  if (remountBurst.count >= MAX_IMMEDIATE_REMOUNTS) {
    clearTimeout(tocExtractTimeout);
    tocExtractTimeout = setTimeout(() => {
      if (active && inlineToc?.isDetached) syncInlineToc();
    }, 1000);
    return;
  }
  remountBurst.count += 1;
  remountFrame = requestAnimationFrame(() => {
    remountFrame = null;
    if (active && inlineToc?.isDetached) syncInlineToc();
  });
}

function showFloatingPanel() {
  if (!tocPanel) return;
  pendingPanelRestore = false;
  refreshTOC();
  tocPanel.show(tocData, computeHighlightCounts());
  tocPanel.persistLocalState({ tocPanelVisible: true });
  tocPanel.focusCurrent();
}

const tocTitle = () =>
  tocData.find((item) => item.level === 1)?.text || headerElements[0]?.text || null;

function clearHeaderFlash() {
  clearTimeout(headerFlashTimer);
  headerFlashTimer = null;
  if (flashedHeader) {
    flashedHeader.style.backgroundColor = '';
    flashedHeader.style.transition = '';
    flashedHeader = null;
  }
}

// Scroll to specific header by index
function scrollToHeader(index) {
  const header = headerElements[index];
  if (header && header.element) {
    const rect = header.element.getBoundingClientRect();
    const scrollTop = window.pageYOffset || document.documentElement.scrollTop;
    const maximumScroll = document.documentElement.scrollHeight - window.innerHeight;
    const targetScroll = clampScrollTarget(rect.top + scrollTop - TOC_SCROLL_OFFSET, maximumScroll);

    if (tocPanel?.isVisible) tocPanel.startNavigation(index, targetScroll);
    inlineToc?.startNavigation(index, targetScroll);

    window.scrollTo({
      top: targetScroll,
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'
    });

    clearHeaderFlash();
    flashedHeader = header.element;
    flashedHeader.style.transition = 'background-color 0.3s ease';
    flashedHeader.style.backgroundColor = 'rgba(29, 155, 240, 0.2)';

    headerFlashTimer = setTimeout(clearHeaderFlash, 2000);
  }
}

// Initialize
async function init() {
  bookmarkImport = initBookmarkImport();
  analyticsBridge = initAnalyticsBridge();

  tocPanel = new TOCPanel({
    getHeaders: () => headerElements,
    onSelect: scrollToHeader,
    onVisibilityChange: (isVisible) => {
      if (!isVisible) pendingPanelRestore = false;
      syncInlineToc();
    }
  });
  await tocPanel.init();
  if (!active) return tocPanel.destroy();
  inlineToc = new InlineToc({
    getHeaders: () => headerElements,
    onSelect: scrollToHeader,
    onCollapse: (collapsed) => saveTocPrefs({ collapsed }),
    onPopOut: showFloatingPanel,
    onOpenLibrary: openLibrary,
    onHide: () => saveTocPrefs({ autoShow: false }),
    onSettled: syncInlineToc
  });
  initHighlightFeature({ getTocTitle: tocTitle, onHighlightsChange: syncInlineToc });

  const storage = await chrome.storage.local.get(['tocPanelVisible', TOC_PREFS_KEY]);
  if (!active) return;
  tocPrefs = normalizeTocPrefs(storage[TOC_PREFS_KEY]);
  pendingPanelRestore = Boolean(storage.tocPanelVisible);
  chrome.storage.onChanged.addListener(handleStorageChange);
  window.addEventListener('resize', handleResize);
  window.addEventListener('popstate', checkRouteChange);
  window.addEventListener('hashchange', checkRouteChange);
  document.addEventListener('visibilitychange', checkRouteChange);

  refreshTOC();
  maybeRestorePanel();
  syncInlineToc();

  // Fallback for slow SPA hydration when the article DOM is not yet mounted at document_idle.
  if (tocData.length === 0) {
    initialExtractTimeout = setTimeout(() => {
      if (!active) return;
      refreshTOC();
      maybeRestorePanel();
      syncInlineToc();
    }, 1500);
  }

  // Watch for dynamic content (SPA navigation)
  const observer = new MutationObserver((mutations) => {
    checkRouteChange();
    if (inlineToc?.isDetached) scheduleInlineRemount();
    if (mutations.every(isExtensionMutation)) return;
    clearTimeout(tocExtractTimeout);
    tocExtractTimeout = setTimeout(() => {
      if (!active) return;
      const previous = tocData;
      const nextToc = refreshTOC();
      const tocChanged = !areTocEntriesEqual(previous, nextToc);
      maybeRestorePanel();
      if (tocPanel?.isVisible && tocChanged) {
        tocPanel.show(nextToc, computeHighlightCounts());
      }
      syncInlineToc();
      refreshHighlights();
      bookmarkImport?.syncTheme();
    }, 1000);
  });

  pageObserver = observer;
  observer.observe(document.body, {
    childList: true,
    subtree: true
  });
}

// Listen for messages from popup or background
function handleMessage(message, sender, sendResponse) {
  if (message.action === 'captureCurrent') {
    captureCurrent().then(
      (data) => sendResponse({ ok: true, data }),
      (error) => sendResponse({ ok: false, error: error.message })
    );
    return true;
  }
  if (message.action === 'bookmarkImport') {
    // Without a command this only reports progress (the popup polls it).
    try {
      const status = message.command ? bookmarkImport.perform(message.command) : bookmarkImport.status();
      sendResponse({ ok: true, data: status });
    } catch (error) {
      sendResponse({ ok: false, error: error.message });
    }
    return false;
  }
  if (message.action === 'getTOC') {
    sendResponse({
      toc: tocData,
      isPanelVisible: tocPanel?.isVisible || false,
      inlineToc: { autoShow: tocPrefs.autoShow, shown: Boolean(inlineToc?.isMounted) },
      pageKind: getPageKind(),
      bookmarkImport: bookmarkImport?.status()
    });
    return false;
  }
  if (message.action === 'showPanel') {
    if (!tocPanel) {
      sendResponse({ isVisible: false });
      return false;
    }
    showFloatingPanel();
    sendResponse({ isVisible: true });
    return false;
  }
  return false;
}
chrome.runtime.onMessage.addListener(handleMessage);

// Removes everything this instance added to the page. Runs when a newer
// instance replaces it, when the extension context is invalidated, or on
// Extension.js hot reload.
function teardown() {
  active = false;
  clearTimeout(initialExtractTimeout);
  clearTimeout(tocExtractTimeout);
  clearHeaderFlash();
  pageObserver?.disconnect();
  tocPanel?.destroy();
  inlineToc?.destroy();
  window.removeEventListener('resize', handleResize);
  window.removeEventListener('popstate', checkRouteChange);
  window.removeEventListener('hashchange', checkRouteChange);
  document.removeEventListener('visibilitychange', checkRouteChange);
  if (resizeFrame) {
    cancelAnimationFrame(resizeFrame);
    resizeFrame = null;
  }
  if (remountFrame) {
    cancelAnimationFrame(remountFrame);
    remountFrame = null;
  }
  destroyHighlightFeature();
  bookmarkImport?.destroy();
  analyticsBridge?.destroy();
  try {
    chrome.runtime.onMessage.removeListener(handleMessage);
    chrome.storage.onChanged.removeListener(handleStorageChange);
  } catch {
    // The extension context is already gone.
  }
}

// UI left behind by an older build that predates the replace event.
const STALE_ELEMENT_IDS = [
  'twitter-toc-panel',
  'xtoc-highlight-toolbar',
  'xtoc-highlight-button',
  'xtoc-highlight-popover',
  'xtoc-jump-notice',
  'xtoc-save-excerpt-button',
  'xtoc-library-capture',
  INLINE_TOC_ID
];

const isExtensionAlive = () => {
  try {
    return Boolean(chrome.runtime?.id);
  } catch {
    return false;
  }
};

const lifecycle = createLifecycle({ isAlive: isExtensionAlive, onTeardown: teardown });
lifecycle.start();
STALE_ELEMENT_IDS.forEach((id) => document.getElementById(id)?.remove());
document.querySelectorAll('.xtoc-comment-badge').forEach((el) => el.remove());
document.querySelectorAll('mark.xtoc-highlight[data-xtoc-draft="true"]').forEach((mark) => {
  const parent = mark.parentNode;
  mark.replaceWith(...mark.childNodes);
  parent?.normalize();
});

// Start when DOM is ready
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}

// Export for Extension.js hot reload
export default function main() {
  return () => lifecycle.teardown();
}
