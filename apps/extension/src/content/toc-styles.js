// Shared Shadow DOM tokens and heading-list styles for both the inline article
// contents module and the popped-out floating panel. Colors, borders, radii and
// type sizes follow X's own modules in its Default and Lights out themes.
const TOC_SHARED_STYLES = `
  :host {
    --xtoc-bg: rgb(255, 255, 255);
    --xtoc-border: rgb(239, 243, 244);
    --xtoc-text: rgb(15, 20, 25);
    --xtoc-muted: rgb(83, 100, 113);
    --xtoc-hover: rgba(15, 20, 25, 0.03);
    --xtoc-accent: rgb(29, 155, 240);
    --xtoc-active: color-mix(in srgb, var(--xtoc-accent) 10%, transparent);
    --xtoc-hl-dot: rgb(217, 155, 0);
    --xtoc-menu-shadow: rgba(101, 119, 134, 0.2) 0 0 15px, rgba(101, 119, 134, 0.15) 0 0 3px 1px;
    box-sizing: border-box;
    color: var(--xtoc-text);
    font-family: var(--xtoc-font, TwitterChirp, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif);
    -webkit-font-smoothing: antialiased;
  }

  :host([data-theme="dark"]) {
    --xtoc-bg: rgb(0, 0, 0);
    --xtoc-border: rgb(47, 51, 54);
    --xtoc-text: rgb(231, 233, 234);
    --xtoc-muted: rgb(113, 118, 123);
    --xtoc-hover: rgba(231, 233, 234, 0.06);
    --xtoc-active: color-mix(in srgb, var(--xtoc-accent) 16%, transparent);
    --xtoc-hl-dot: rgb(255, 212, 0);
    --xtoc-menu-shadow: rgba(255, 255, 255, 0.2) 0 0 15px, rgba(255, 255, 255, 0.15) 0 0 3px 1px;
  }

  *, *::before, *::after { box-sizing: border-box; }

  button {
    margin: 0;
    border: 0;
    background: none;
    color: inherit;
    font: inherit;
    cursor: pointer;
  }

  button:focus-visible {
    outline: 2px solid var(--xtoc-accent);
    outline-offset: -2px;
  }

  .curtain {
    display: grid;
    grid-template-rows: 1fr;
    opacity: 1;
    transition:
      grid-template-rows 0.26s cubic-bezier(0.2, 0.8, 0.2, 1),
      opacity 0.16s ease;
  }

  .collapsed .curtain {
    grid-template-rows: 0fr;
    opacity: 0;
  }

  .curtain-inner {
    min-height: 0;
    overflow: hidden;
  }

  .toc-list {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .toc-row { margin: 0; }

  .toc-item {
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    padding: 7px 16px;
    color: var(--xtoc-muted);
    font-size: 15px;
    line-height: 20px;
    text-align: left;
    transition: color 0.12s ease, background-color 0.12s ease;
  }

  .toc-item:hover {
    background: var(--xtoc-hover);
    color: var(--xtoc-text);
  }

  .toc-item.active {
    background: var(--xtoc-active);
    color: var(--xtoc-text);
    font-weight: 600;
  }

  /* One line per row: long titles end in an ellipsis instead of wrapping. */
  .toc-label {
    flex: 1;
    min-width: 0;
    display: block;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .toc-hl {
    display: inline-flex;
    flex: none;
    align-items: center;
    gap: 4px;
    color: var(--xtoc-muted);
    font-size: 11px;
    font-weight: 600;
    line-height: 1;
    font-variant-numeric: tabular-nums;
  }

  .toc-hl-dot {
    width: 6px;
    height: 6px;
    border-radius: 999px;
    background: var(--xtoc-hl-dot);
  }

  .level-1 .toc-item { padding-left: 16px; }
  .level-2 .toc-item { padding-left: 24px; }
  .level-3 .toc-item { padding-left: 32px; font-size: 14px; }
  .level-4 .toc-item { padding-left: 40px; font-size: 13px; }

  .toc-empty,
  .notice {
    margin: 0;
    padding: 4px 16px 12px;
    color: var(--xtoc-muted);
    font-size: 13px;
    line-height: 18px;
  }
`;

export const INLINE_TOC_STYLES = `
  ${TOC_SHARED_STYLES}

  :host {
    display: block;
  }

  .card {
    position: relative;
    border: 1px solid var(--xtoc-border);
    border-radius: 16px;
    background: var(--xtoc-bg);
  }

  .head {
    display: flex;
    align-items: center;
    gap: 4px;
    padding: 6px 8px 6px 4px;
  }

  .toggle {
    display: flex;
    flex: 1;
    min-width: 0;
    align-items: center;
    gap: 8px;
    border-radius: 12px;
    padding: 6px 12px;
    text-align: left;
  }

  .toggle:hover,
  .more:hover,
  .more[aria-expanded="true"] { background: var(--xtoc-hover); }

  .title {
    color: var(--xtoc-text);
    font-size: 15px;
    font-weight: 700;
    line-height: 20px;
  }

  .count {
    color: var(--xtoc-muted);
    font-size: 13px;
    line-height: 16px;
  }

  .chevron {
    width: 16px;
    height: 16px;
    margin-left: auto;
    color: var(--xtoc-muted);
    transition: transform 0.26s cubic-bezier(0.2, 0.8, 0.2, 1);
  }

  .collapsed .chevron { transform: rotate(-90deg); }

  .more {
    display: grid;
    flex: none;
    width: 32px;
    height: 32px;
    place-items: center;
    border-radius: 999px;
    color: var(--xtoc-muted);
  }

  .more svg { width: 18px; height: 18px; }

  .body {
    max-height: var(--xtoc-list-max, 60vh);
    overflow-x: hidden;
    overflow-y: auto;
    overscroll-behavior: contain;
    margin-bottom: 8px;
    padding: 0;
    scrollbar-width: thin;
    scrollbar-color: var(--xtoc-border) transparent;
  }

  .menu {
    position: absolute;
    z-index: 1;
    top: 44px;
    right: 8px;
    min-width: 220px;
    overflow: hidden;
    border-radius: 12px;
    background: var(--xtoc-bg);
    box-shadow: var(--xtoc-menu-shadow);
  }

  .menu[hidden] { display: none; }

  .menu button {
    display: block;
    width: 100%;
    padding: 12px 16px;
    font-size: 15px;
    font-weight: 700;
    line-height: 20px;
    text-align: left;
  }

  .menu button:hover,
  .menu button:focus-visible { background: var(--xtoc-hover); }

  @media (prefers-reduced-motion: reduce) {
    .curtain,
    .chevron,
    .toc-item { transition: none; }
  }
`;

export const PANEL_TOC_STYLES = `
  ${TOC_SHARED_STYLES}

  :host {
    position: fixed;
    z-index: 999999;
    display: none;
    flex-direction: column;
    width: clamp(320px, 30vw, 440px);
    min-width: 280px;
    max-width: calc(100vw - 20px);
    max-height: 60vh;
    border: 1px solid var(--xtoc-border);
    border-radius: 16px;
    background: var(--xtoc-bg);
    overflow: hidden;
    resize: horizontal;
  }

  :host(.collapsed) {
    resize: none;
  }

  :host(.dragging) {
    opacity: 0.85;
    cursor: grabbing;
  }

  .panel-shell {
    display: flex;
    flex-direction: column;
    min-height: 0;
  }

  .toc-panel-header {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 8px 8px 8px 10px;
    border-bottom: 1px solid var(--xtoc-border);
    background: var(--xtoc-bg);
    user-select: none;
    cursor: grab;
  }

  .collapsed .toc-panel-header {
    border-bottom-color: transparent;
  }

  .drag-handle {
    display: grid;
    flex: none;
    width: 28px;
    height: 28px;
    place-items: center;
    border-radius: 999px;
    color: var(--xtoc-muted);
    cursor: grab;
    transition: background-color 0.15s ease, color 0.15s ease;
  }

  .drag-handle:hover {
    background: var(--xtoc-hover);
    color: var(--xtoc-text);
  }

  .drag-handle:active {
    cursor: grabbing;
  }

  .panel-title {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--xtoc-text);
    font-size: 15px;
    font-weight: 700;
    line-height: 20px;
  }

  .panel-title.context-invalid {
    font-size: 12px;
    font-weight: 600;
  }

  .panel-actions {
    display: flex;
    flex: none;
    align-items: center;
    gap: 2px;
  }

  .highlights-btn,
  .collapse-btn,
  .close-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    height: 30px;
    min-width: 30px;
    border-radius: 999px;
    color: var(--xtoc-muted);
    transition: background-color 0.15s ease, color 0.15s ease;
  }

  .collapse-btn,
  .close-btn {
    width: 30px;
  }

  .highlights-btn {
    gap: 5px;
    padding: 0 10px;
    font-size: 13px;
    font-weight: 600;
    white-space: nowrap;
  }

  .highlights-btn:disabled {
    cursor: default;
    opacity: 0.55;
  }

  .panel-action-icon {
    width: 16px;
    height: 16px;
    flex: 0 0 16px;
  }

  .highlights-btn:hover:not(:disabled),
  .collapse-btn:hover,
  .close-btn:hover {
    background: var(--xtoc-hover);
    color: var(--xtoc-text);
  }

  .collapse-icon {
    transition: transform 0.24s cubic-bezier(0.2, 0.8, 0.2, 1);
  }

  .collapsed .collapse-icon {
    transform: rotate(180deg);
  }

  .toc-panel-body {
    max-height: calc(60vh - 48px);
    overflow-x: hidden;
    overflow-y: auto;
    overscroll-behavior: contain;
    padding: 4px 0 8px;
    scrollbar-width: thin;
    scrollbar-color: var(--xtoc-border) transparent;
  }

  .toc-empty {
    padding: 16px;
    text-align: center;
  }

  @media (prefers-reduced-motion: reduce) {
    .curtain,
    .collapse-icon,
    .toc-item,
    .drag-handle,
    .highlights-btn,
    .collapse-btn,
    .close-btn { transition: none; }
  }
`;
