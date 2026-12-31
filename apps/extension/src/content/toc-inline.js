// Quiet article contents that looks like part of X: a module at the top of X's
// right column on article pages, or a card beside the Focus mode column.
import { findArticleContainer } from './page-utils.js';
import { areTocEntriesEqual } from './navigation-utils.js';
import { areHighlightCountsEqual } from './reading-map-utils.js';
import { applyPageTheme, readPageThemeName, samplePageTheme } from './page-theme.js';
import { INLINE_TOC_STYLES } from './toc-styles.js';
import {
  MIN_SECTIONS,
  chooseTocPlacement,
  countSections,
  gutterCardGeometry,
  isFocusRoute
} from './toc-placement.js';
import {
  TocTracker,
  applyTocHighlightCounts,
  markActiveItem,
  renderTocList
} from './toc-view.js';

export const INLINE_TOC_ID = 'xtoc-inline-toc';

const SIDEBAR_SELECTOR = '[data-testid="sidebarColumn"]';
const FOCUS_COLUMN_SELECTOR = '[data-testid="twitterArticleReadView"]';
const SEARCH_BAR_HEIGHT = 53; // X's fixed search bar, the sticky offset fallback
// Measured on x.com: the spacer below the search bar already leaves 12px above
// the first module, and modules have a 16px bottom margin and no top margin.
const MODULE_INSET = 12;
const MODULE_GAP = 16;
const GUTTER_TOP = 56; // where the Focus mode column starts
const LIST_RESERVE = 96; // head, paddings and breathing room below the card
const MIN_LIST_HEIGHT = 160;
const HIDE_NOTICE_MS = 4000;

const CHEVRON =
  '<svg class="chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
const MORE =
  '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>';

// X's right column holds one list of modules (search bar, spacer, modules,
// footer). Climb from a module, not down from the column: the column's outer
// wrapper also has two children, a spacer and the sticky container.
function findSidebarList() {
  // New X uses a sibling <aside> with a sticky search row and a flex gap.
  // Hidden sidebars remain in the DOM at narrow widths.
  const column = document.querySelector('main + aside');
  if (column?.offsetWidth) {
    const search = column.querySelector('[role="search"]');
    for (let row = search; row && row !== column; row = row.parentElement) {
      if (getComputedStyle(row).position === 'sticky' && row.parentElement.querySelector(':scope > section')) {
        return row.parentElement;
      }
    }
  }
  const sidebar = document.querySelector(SIDEBAR_SELECTOR);
  let row = sidebar?.querySelector('aside, section, nav');
  while (row && row !== sidebar) {
    const list = row.parentElement;
    if (list && list !== sidebar && list.children.length >= 3) return list;
    row = list;
  }
  return null;
}

// Single pass over the sidebar list: finds both the fixed search bar and the
// first non-fixed content module so layout styles are read once.
function measureSidebarList(list) {
  let search = null;
  let anchor = null;
  for (const child of list.children) {
    if (child.id === INLINE_TOC_ID) continue;
    const position = getComputedStyle(child).position;
    const fixed = position === 'fixed' || (position === 'sticky' && child.querySelector('[role="search"]'));
    if (fixed) {
      if (!search) search = child;
    } else if (!anchor && child.textContent.trim()) {
      anchor = child;
    }
    if (search && anchor) break;
  }
  const bottom = search ? Math.round(search.getBoundingClientRect().bottom) : 0;
  return { anchor, top: bottom > 0 ? bottom : SEARCH_BAR_HEIGHT };
}

function focusGutter() {
  const column = document.querySelector(FOCUS_COLUMN_SELECTOR) ||
    (document.querySelector('.x-article-body') && findArticleContainer());
  if (!column) return null;
  return gutterCardGeometry({
    columnRight: column.getBoundingClientRect().right,
    viewportWidth: document.documentElement.clientWidth
  });
}

const sectionLabel = (count) => `${count} ${count === 1 ? 'section' : 'sections'}`;

export class InlineToc {
  // getHeaders: () => heading entries; onSelect: (index) => jump; onCollapse:
  // (collapsed) => persist; onPopOut, onOpenLibrary, onHide: menu actions;
  // onSettled: () => run update() again once the hide notice is gone.
  constructor({ getHeaders, onSelect, onCollapse, onPopOut, onOpenLibrary, onHide, onSettled }) {
    this.callbacks = { onSelect, onCollapse, onPopOut, onOpenLibrary, onHide, onSettled };
    this.host = null;
    this.root = null;
    this.placement = 'none';
    this.toc = [];
    this.highlightCounts = [];
    this.collapsed = false;
    this.hideTimer = null;
    this.accentSampled = false;
    this.lastLayoutSignature = '';
    this.tracker = new TocTracker({ getHeaders, onChange: (index) => this.highlight(index) });
    this.handleOutsidePointer = (event) => {
      if (!event.composedPath().includes(this.host)) this.closeMenu(false);
    };
  }

  get isMounted() {
    return Boolean(this.host?.isConnected);
  }

  // True when X removed the host externally (e.g. React hydration) while XTOC
  // still expects the inline contents to be mounted.
  get isDetached() {
    return this.placement !== 'none' && !this.hideTimer && !this.isMounted;
  }

  // state: { toc, pageKind, prefs: { autoShow, collapsed }, poppedOut, highlightCounts }.
  // Idempotent: runs after every page change, resize and preference change.
  update({ toc, pageKind, prefs, poppedOut, highlightCounts = this.highlightCounts }) {
    // The hide notice stays for its few seconds unless the reader leaves the article.
    if (this.hideTimer) {
      if (pageKind === 'article') return;
      this.finishHide();
    }
    const sectionCount = countSections(toc);
    if (!prefs.autoShow || poppedOut || pageKind !== 'article' || sectionCount < MIN_SECTIONS) {
      this.unmount();
      return;
    }
    const focusRoute = isFocusRoute(window.location.href);
    const sidebarList = focusRoute ? null : findSidebarList();
    const gutter = focusRoute ? focusGutter() : null;
    const placement = chooseTocPlacement({
      pageKind,
      focusRoute,
      hasSidebar: Boolean(sidebarList),
      gutter,
      sectionCount,
      autoShow: prefs.autoShow,
      poppedOut
    });
    if (placement === 'none') {
      this.unmount();
      return;
    }

    if (!this.host) this.create();
    const tocChanged = !areTocEntriesEqual(this.toc, toc);
    const countsChanged = !areHighlightCountsEqual(this.highlightCounts, highlightCounts);
    if (tocChanged || !this.root.querySelector('.card')) {
      this.renderCard(toc, highlightCounts);
    } else if (countsChanged) {
      this.highlightCounts = [...highlightCounts];
      applyTocHighlightCounts(this.root, this.highlightCounts);
    }
    this.setCollapsed(prefs.collapsed);
    this.applyTheme();
    if (placement === 'sidebar') this.placeInSidebar(sidebarList);
    else this.placeInGutter(gutter);
    this.placement = placement;
    if (!this.tracker.running || tocChanged) this.tracker.start();
  }

  create() {
    this.host = document.createElement('div');
    this.host.id = INLINE_TOC_ID;
    this.root = this.host.attachShadow({ mode: 'open' });
    this.root.addEventListener('click', (event) => this.handleClick(event));
    this.root.addEventListener('keydown', (event) => this.handleKeydown(event));
  }

  renderCard(toc, highlightCounts = []) {
    this.toc = toc.map((entry) => ({ ...entry }));
    this.highlightCounts = [...highlightCounts];
    const count = countSections(toc);
    this.root.innerHTML = `
      <style>${INLINE_TOC_STYLES}</style>
      <nav class="card" aria-label="Article contents">
        <div class="head">
          <button class="toggle" type="button" aria-expanded="true" aria-controls="xtoc-inline-list">
            <span class="title">Contents</span>
            <span class="count">${sectionLabel(count)}</span>
            ${CHEVRON}
          </button>
          <button class="more" type="button" aria-label="Contents options" aria-haspopup="menu" aria-expanded="false">${MORE}</button>
          <div class="menu" role="menu" hidden>
            <button type="button" role="menuitem" data-action="popout">Pop out</button>
            <button type="button" role="menuitem" data-action="library">Library</button>
            <button type="button" role="menuitem" data-action="hide">Hide on articles</button>
          </div>
        </div>
        <div class="curtain"><div class="curtain-inner">
          <div class="body" id="xtoc-inline-list">${renderTocList(toc, { highlightCounts: this.highlightCounts })}</div>
        </div></div>
      </nav>`;
    this.tracker.reset();
  }

  // Replaces the list with a short message, for example after the extension
  // was updated and this page lost its connection.
  showStatus(text) {
    if (!this.isMounted) return;
    this.tracker.stop();
    this.setCollapsed(false);
    this.root.querySelector('.count').textContent = '';
    const body = this.root.querySelector('.body');
    body.innerHTML = '<p class="notice" role="status" tabindex="-1"></p>';
    const notice = body.firstElementChild;
    // Filled after insertion so screen readers announce it.
    requestAnimationFrame(() => {
      notice.textContent = text;
    });
    this.toc = [];
    return notice;
  }

  setCollapsed(collapsed) {
    this.collapsed = collapsed;
    const card = this.root.querySelector('.card');
    card.classList.toggle('collapsed', collapsed);
    this.root.querySelector('.toggle').setAttribute('aria-expanded', String(!collapsed));
    this.root.querySelector('.body').toggleAttribute('inert', collapsed);
  }

  // X's theme and accent are page settings, so read them from the page.
  applyTheme() {
    const { theme, background } = readPageThemeName();
    const unchanged =
      this.host.dataset.theme === theme && this.host.dataset.background === background;
    if (unchanged && this.accentSampled) return;
    const sampled = applyPageTheme(this.host, samplePageTheme());
    this.host.dataset.background = sampled.background;
    this.accentSampled = sampled.accentSampled;
  }

  // Sticks below X's search bar; the modules after it slide underneath.
  placeInSidebar(list) {
    const { anchor, top } = measureSidebarList(list);
    if (this.host.parentElement !== list || this.host.nextElementSibling !== anchor) {
      list.insertBefore(this.host, anchor);
    }
    // Keep an opaque band below the card when stuck so sliding modules never
    // collide with the rounded bottom edge, while preserving X's module gap at rest.
    const anchorMargin = anchor ? Number.parseFloat(getComputedStyle(anchor).marginTop) || 0 : 0;
    const gap = Number.parseFloat(getComputedStyle(list).rowGap) || 0;
    const extraGap = Math.max(0, MODULE_GAP - gap - anchorMargin);
    const paddingBottom = Math.max(MODULE_INSET, extraGap);
    const marginBottom = extraGap - paddingBottom;
    const listMax = Math.max(MIN_LIST_HEIGHT, Math.min(
      Math.round(window.innerHeight * 0.5), window.innerHeight - top - LIST_RESERVE
    ));
    const signature = `sidebar:${top}:${paddingBottom}:${marginBottom}:${listMax}`;
    if (signature === this.lastLayoutSignature) return;
    this.lastLayoutSignature = signature;
    Object.assign(this.host.style, {
      position: 'sticky',
      top: `${top}px`,
      left: '',
      width: '',
      zIndex: '2',
      // Pulled up over the spacer's inset, so the card sits where X's first
      // module did, at rest and when stuck, with an opaque band above and below.
      margin: `-${MODULE_INSET}px 0 ${marginBottom}px`,
      padding: `${MODULE_INSET}px 0 ${paddingBottom}px`,
      background: 'var(--xtoc-bg)'
    });
    this.host.style.setProperty('--xtoc-list-max', `${listMax}px`);
  }

  placeInGutter(gutter) {
    if (this.host.parentElement !== document.body) document.body.appendChild(this.host);
    const listMax = Math.max(MIN_LIST_HEIGHT, window.innerHeight - GUTTER_TOP - LIST_RESERVE);
    const signature = `gutter:${gutter.left}:${gutter.width}:${listMax}`;
    if (signature === this.lastLayoutSignature) return;
    this.lastLayoutSignature = signature;
    Object.assign(this.host.style, {
      position: 'fixed',
      top: `${GUTTER_TOP}px`,
      left: `${gutter.left}px`,
      width: `${gutter.width}px`,
      // Above the article text, below X's own menus and dialogs.
      zIndex: '0',
      margin: '0',
      padding: '0',
      background: 'transparent'
    });
    this.host.style.setProperty('--xtoc-list-max', `${listMax}px`);
  }

  startNavigation(index, targetScroll) {
    if (this.isMounted) this.tracker.startNavigation(index, targetScroll);
  }

  highlight(index) {
    if (!this.root) return;
    markActiveItem(this.root, this.root.querySelector('.body'), index);
  }

  handleClick(event) {
    const item = event.target.closest('.toc-item');
    if (item) {
      this.callbacks.onSelect(Number(item.dataset.index));
      return;
    }
    if (event.target.closest('.toggle')) {
      this.setCollapsed(!this.collapsed);
      this.callbacks.onCollapse(this.collapsed);
      return;
    }
    if (event.target.closest('.more')) {
      if (this.root.querySelector('.menu').hidden) this.openMenu();
      else this.closeMenu();
      return;
    }
    const action = event.target.closest('[data-action]')?.dataset.action;
    if (!action) return;
    this.closeMenu(false);
    if (action === 'popout') this.callbacks.onPopOut();
    else if (action === 'library') this.callbacks.onOpenLibrary();
    else if (action === 'hide') this.showHideNotice();
  }

  handleKeydown(event) {
    const menu = this.root.querySelector('.menu');
    if (!menu || menu.hidden) return;
    const items = [...menu.querySelectorAll('[role="menuitem"]')];
    const current = items.indexOf(this.root.activeElement);
    if (event.key === 'Escape') {
      event.preventDefault();
      this.closeMenu();
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      items[(current + step + items.length) % items.length].focus();
    } else if (event.key === 'Tab') {
      this.closeMenu(false);
    }
  }

  openMenu() {
    const menu = this.root.querySelector('.menu');
    menu.hidden = false;
    this.root.querySelector('.more').setAttribute('aria-expanded', 'true');
    menu.querySelector('[role="menuitem"]').focus();
    document.addEventListener('pointerdown', this.handleOutsidePointer, true);
  }

  closeMenu(returnFocus = true) {
    const menu = this.root?.querySelector('.menu');
    document.removeEventListener('pointerdown', this.handleOutsidePointer, true);
    if (!menu || menu.hidden) return;
    menu.hidden = true;
    const more = this.root.querySelector('.more');
    more.setAttribute('aria-expanded', 'false');
    if (returnFocus) more.focus();
  }

  // Saves at once, then says where to turn the contents back on before it
  // disappears. The controls are inert meanwhile.
  showHideNotice() {
    this.callbacks.onHide();
    this.root.querySelector('.head').inert = true;
    this.showStatus('Hidden on articles. Re-enable in Settings.')?.focus();
    this.hideTimer = setTimeout(() => {
      this.finishHide();
      // Preferences may have changed while the notice was showing.
      this.callbacks.onSettled();
    }, HIDE_NOTICE_MS);
  }

  finishHide() {
    clearTimeout(this.hideTimer);
    this.hideTimer = null;
    this.unmount();
    this.root.querySelector('.head').inert = false;
  }

  unmount() {
    this.closeMenu(false);
    this.tracker.stop();
    this.host?.remove();
    this.placement = 'none';
    this.lastLayoutSignature = '';
  }

  destroy() {
    clearTimeout(this.hideTimer);
    this.hideTimer = null;
    this.unmount();
    this.host = null;
    this.root = null;
    this.toc = [];
  }
}
