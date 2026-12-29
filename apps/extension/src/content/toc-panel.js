// Floating, draggable table-of-contents panel pinned beside the article.
import {
  findArticleContainer,
  isExtensionContextAvailable,
  isExtensionContextError
} from './page-utils.js';
import { applyPageTheme, readPageThemeName, samplePageTheme } from './page-theme.js';
import { PANEL_TOC_STYLES } from './toc-styles.js';
import {
  TocTracker,
  applyTocHighlightCounts,
  markActiveItem,
  renderTocList
} from './toc-view.js';
import { areHighlightCountsEqual } from './reading-map-utils.js';

// TOC Panel Class - manages floating pinnable panel in an open Shadow root.
export class TOCPanel {
  // getHeaders: () => the current heading elements; onSelect: (index) => scroll
  // to one; onVisibilityChange: (isVisible) => void after show or hide.
  constructor({ getHeaders, onSelect, onVisibilityChange = () => {} }) {
    this.onSelect = onSelect;
    this.onVisibilityChange = onVisibilityChange;
    this.panel = null;
    this.root = null;
    this.isVisible = false;
    this.isDragging = false;
    this.dragOffset = { x: 0, y: 0 };
    this.defaultPosition = { x: 20, y: 100 };
    this.hasSavedPosition = false;
    this.isCollapsed = false;
    this.accentSampled = false;
    this.highlightCounts = [];
    this.tracker = new TocTracker({ getHeaders, onChange: (index) => this.highlight(index) });
    this.handleResize = () => this.keepInViewport();
    this.handleMouseMove = (event) => this.drag(event);
    this.handleMouseUp = () => this.endDrag();
  }

  async init() {
    const storage = await chrome.storage.local.get('tocPanelPosition');
    this.hasSavedPosition = Boolean(storage.tocPanelPosition);
    this.position = storage.tocPanelPosition || this.defaultPosition;
    this.create();
  }

  create() {
    if (this.panel) {
      this.stopDragListeners();
      window.removeEventListener('resize', this.handleResize);
      this.panel.remove();
    }

    this.panel = document.createElement('div');
    this.panel.id = 'twitter-toc-panel';
    this.panel.className = 'twitter-toc-panel';
    this.panel.setAttribute('role', 'complementary');
    this.panel.setAttribute('aria-label', 'XTOC article contents');
    this.panel.style.left = `${this.position.x}px`;
    this.panel.style.top = `${this.position.y}px`;

    this.root = this.panel.attachShadow({ mode: 'open' });
    this.root.innerHTML = `
      <style>${PANEL_TOC_STYLES}</style>
      <div class="panel-shell">
        <div class="toc-panel-header">
          <span class="drag-handle" title="Drag to move" aria-hidden="true">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
              <circle cx="9" cy="6" r="1.5"/>
              <circle cx="15" cy="6" r="1.5"/>
              <circle cx="9" cy="12" r="1.5"/>
              <circle cx="15" cy="12" r="1.5"/>
              <circle cx="9" cy="18" r="1.5"/>
              <circle cx="15" cy="18" r="1.5"/>
            </svg>
          </span>
          <span class="panel-title">Contents</span>
          <span class="panel-actions">
            <button class="highlights-btn" type="button" title="Open highlights" aria-label="Open highlights">
              <svg class="panel-action-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/>
              </svg>
              <span>Highlights</span>
            </button>
            <button class="collapse-btn" type="button" title="Collapse panel" aria-label="Collapse table of contents" aria-expanded="true">
              <svg class="panel-action-icon collapse-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="m6 15 6-6 6 6"/>
              </svg>
            </button>
            <button class="close-btn" type="button" title="Hide panel" aria-label="Hide table of contents">
              <svg class="panel-action-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M18 6 6 18M6 6l12 12"/>
              </svg>
            </button>
          </span>
        </div>
        <div class="curtain"><div class="curtain-inner">
          <div class="toc-panel-body"></div>
        </div></div>
      </div>`;

    document.body.appendChild(this.panel);
    this.applyTheme();
    this.setupEventListeners();
  }

  setupEventListeners() {
    const header = this.root.querySelector('.toc-panel-header');
    const body = this.root.querySelector('.toc-panel-body');
    const highlightsBtn = header.querySelector('.highlights-btn');
    const collapseBtn = header.querySelector('.collapse-btn');
    const closeBtn = header.querySelector('.close-btn');

    header.addEventListener('mousedown', (event) => {
      if (!event.target.closest('button')) this.startDrag(event);
    });

    body.addEventListener('click', (event) => {
      const item = event.target.closest('.toc-item');
      if (item) this.onSelect(Number(item.dataset.index));
    });

    highlightsBtn.addEventListener('click', () => this.openHighlights());
    collapseBtn.addEventListener('click', () => this.toggleCollapsed(collapseBtn));
    closeBtn.addEventListener('click', () => this.hide());
    this.root.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        this.hide();
      }
    });
    window.addEventListener('resize', this.handleResize);
  }

  applyTheme() {
    if (!this.panel) return;
    const { theme, background } = readPageThemeName();
    const unchanged =
      this.panel.dataset.theme === theme && this.panel.dataset.background === background;
    if (unchanged && this.accentSampled) return;
    const sampled = applyPageTheme(this.panel, samplePageTheme());
    this.panel.dataset.background = sampled.background;
    this.accentSampled = sampled.accentSampled;
  }

  toggleCollapsed(button) {
    this.setCollapsed(!this.isCollapsed, button);
    this.keepInViewport();
  }

  setCollapsed(isCollapsed, button = this.root?.querySelector('.collapse-btn')) {
    this.isCollapsed = isCollapsed;
    this.panel?.classList.toggle('collapsed', isCollapsed);
    this.root?.querySelector('.panel-shell')?.classList.toggle('collapsed', isCollapsed);
    const body = this.root?.querySelector('.toc-panel-body');
    const curtain = this.root?.querySelector('.curtain');
    body?.toggleAttribute('inert', isCollapsed);
    curtain?.setAttribute('aria-hidden', String(isCollapsed));
    if (!button) return;

    button.setAttribute('aria-expanded', String(!isCollapsed));
    button.setAttribute(
      'aria-label',
      isCollapsed ? 'Expand table of contents' : 'Collapse table of contents'
    );
    button.setAttribute('title', isCollapsed ? 'Expand panel' : 'Collapse panel');
  }

  openHighlights() {
    if (!isExtensionContextAvailable()) {
      this.showReconnectMessage();
      return;
    }

    try {
      const pendingMessage = chrome.runtime.sendMessage({ action: 'openHighlights' });
      pendingMessage?.catch((error) => this.handleExtensionError(error));
    } catch (error) {
      this.handleExtensionError(error);
    }
  }

  persistLocalState(values) {
    if (!isExtensionContextAvailable()) {
      this.showReconnectMessage();
      return;
    }

    try {
      const pendingWrite = chrome.storage.local.set(values);
      pendingWrite?.catch((error) => this.handleExtensionError(error));
    } catch (error) {
      this.handleExtensionError(error);
    }
  }

  handleExtensionError(error) {
    if (isExtensionContextError(error) || !isExtensionContextAvailable()) {
      this.showReconnectMessage();
      return;
    }

    console.error('[XTOC] Extension action failed:', error);
  }

  showReconnectMessage() {
    const title = this.root?.querySelector('.panel-title');
    const highlightsButton = this.root?.querySelector('.highlights-btn');
    if (title) {
      title.textContent = 'Reload page to reconnect XTOC';
      title.classList.add('context-invalid');
    }
    if (highlightsButton) {
      highlightsButton.disabled = true;
      highlightsButton.setAttribute('title', 'Reload this page to reconnect XTOC');
      highlightsButton.setAttribute('aria-label', 'Reload this page to reconnect XTOC');
    }
  }

  stopDragListeners() {
    document.removeEventListener('mousemove', this.handleMouseMove);
    document.removeEventListener('mouseup', this.handleMouseUp);
  }

  startDrag(e) {
    this.isDragging = true;
    const rect = this.panel.getBoundingClientRect();
    this.dragOffset.x = e.clientX - rect.left;
    this.dragOffset.y = e.clientY - rect.top;
    this.panel.classList.add('dragging');
    document.addEventListener('mousemove', this.handleMouseMove);
    document.addEventListener('mouseup', this.handleMouseUp);
    e.preventDefault();
  }

  drag(e) {
    if (!this.isDragging) return;

    let newX = e.clientX - this.dragOffset.x;
    let newY = e.clientY - this.dragOffset.y;

    const maxX = window.innerWidth - this.panel.offsetWidth - 10;
    const maxY = window.innerHeight - this.panel.offsetHeight - 10;
    newX = Math.max(10, Math.min(newX, maxX));
    newY = Math.max(10, Math.min(newY, maxY));

    this.panel.style.left = `${newX}px`;
    this.panel.style.top = `${newY}px`;
  }

  endDrag() {
    if (!this.isDragging) return;
    this.isDragging = false;
    this.stopDragListeners();
    this.panel.classList.remove('dragging');

    this.position = {
      x: parseInt(this.panel.style.left, 10),
      y: parseInt(this.panel.style.top, 10)
    };
    this.hasSavedPosition = true;
    this.persistLocalState({ tocPanelPosition: this.position });
  }

  show(toc, highlightCounts = this.highlightCounts) {
    if (!this.panel) {
      this.create();
    }

    this.applyTheme();
    this.highlightCounts = [...highlightCounts];
    const body = this.root.querySelector('.toc-panel-body');
    body.innerHTML = renderTocList(toc, { highlightCounts: this.highlightCounts });
    if (!this.hasSavedPosition) {
      const placement = this.getArticleSidePlacement();
      this.position = { x: placement.x, y: placement.y };
      this.panel.style.width = `${placement.width}px`;
      this.panel.style.left = `${this.position.x}px`;
      this.panel.style.top = `${this.position.y}px`;
      this.setCollapsed(placement.collapsed);
    }
    this.panel.style.display = 'flex';
    this.isVisible = true;
    this.keepInViewport();
    this.tracker.start();
    this.onVisibilityChange(true);
  }

  setHighlightCounts(highlightCounts = []) {
    if (areHighlightCountsEqual(this.highlightCounts, highlightCounts)) return;
    this.highlightCounts = [...highlightCounts];
    if (this.root) applyTocHighlightCounts(this.root, this.highlightCounts);
  }

  getArticleSidePlacement() {
    const viewportPadding = 10;
    const articleGap = 18;
    const minimumExpandedWidth = 320;
    const preferredWidth = Math.min(440, Math.max(320, window.innerWidth * 0.3));
    const articleRect = findArticleContainer()?.getBoundingClientRect();
    const availableRight = articleRect
      ? window.innerWidth - articleRect.right - articleGap - viewportPadding
      : preferredWidth;
    const hasExpandedSpace = availableRight >= minimumExpandedWidth;
    const width = hasExpandedSpace ? Math.min(preferredWidth, availableRight) : preferredWidth;
    const preferredX = articleRect
      ? articleRect.right + articleGap
      : window.innerWidth - width - 20;
    const x = Math.max(
      viewportPadding,
      Math.min(preferredX, window.innerWidth - width - viewportPadding)
    );
    const y = Math.max(72, Math.min(articleRect?.top || 100, window.innerHeight - 180));
    return { x, y, width, collapsed: !hasExpandedSpace };
  }

  startNavigation(index, targetScroll) {
    this.tracker.startNavigation(index, targetScroll);
  }

  // Moves keyboard focus into the panel, on the current section when known.
  focusCurrent() {
    const item =
      this.root?.querySelector('.toc-item.active') || this.root?.querySelector('.toc-item');
    item?.focus();
  }

  highlight(index) {
    if (!this.root) return;
    markActiveItem(this.root, this.root.querySelector('.toc-panel-body'), index);
  }

  hide() {
    if (this.panel) {
      this.panel.style.display = 'none';
    }
    this.isVisible = false;
    this.tracker.stop();
    this.persistLocalState({ tocPanelVisible: false });
    this.onVisibilityChange(false);
  }

  keepInViewport() {
    if (!this.panel || !this.isVisible) return;
    const rect = this.panel.getBoundingClientRect();
    const maxX = window.innerWidth - rect.width - 10;
    const maxY = window.innerHeight - rect.height - 10;
    const nextX = Math.max(10, Math.min(rect.left, maxX));
    const nextY = Math.max(10, Math.min(rect.top, maxY));

    this.panel.style.left = `${nextX}px`;
    this.panel.style.top = `${nextY}px`;
  }

  toggle(toc) {
    if (this.isVisible) {
      this.hide();
    } else {
      this.show(toc);
      this.persistLocalState({ tocPanelVisible: true });
    }
  }

  destroy() {
    this.isDragging = false;
    this.stopDragListeners();
    if (this.panel) {
      this.panel.remove();
      this.panel = null;
      this.root = null;
    }
    window.removeEventListener('resize', this.handleResize);
    this.tracker.stop();
  }
}
