// Anchored highlight editor popover and jump-notice banner on X pages.
import { splitClipTagInput } from '../library/tags.js';
import { isExtensionContextAvailable } from './page-utils.js';
import { applyPageTheme } from './page-theme.js';
import { computePopoverPosition } from './highlight-utils.js';
import { JUMP_NOTICE_ID, POPOVER_ID, findMarksById } from './highlight-dom.js';

export function createHighlightPopoverController({
  getHighlight,
  getArticleId,
  onUpdated,
  onStyleChange,
  onDelete
}) {
  let popover = null;
  let jumpNotice = null;
  let activeId = '';
  let activeUpdatedAt = '';
  let activeStyle = 'highlight';
  let cachedAnchor = null;
  let cachedFallbackRect = null;
  let triggerElement = null;
  let saveCloseTimer = null;
  let positionRaf = 0;
  let jumpNoticeTimer = null;
  const pendingStyleSaves = new Map();
  const styleSeqById = new Map();
  const committedStyleById = new Map();

  function normalizeStyle(style) {
    return style === 'underline' ? 'underline' : 'highlight';
  }

  function syncStyleButtons(style) {
    if (!popover) return;
    const normalized = normalizeStyle(style);
    popover.querySelectorAll('.hl-pop-style-btn').forEach((button) => {
      const active = button.dataset.styleChoice === normalized;
      button.setAttribute('aria-pressed', String(active));
      button.dataset.active = active ? 'true' : 'false';
    });
  }

  function setStatus(text = '', tone = 'muted') {
    const status = popover?.querySelector('.hl-pop-status');
    if (!status) return;
    status.textContent = text;
    status.dataset.tone = tone;
  }

  function setBusy(busy) {
    if (!popover) return;
    popover.querySelectorAll('button, input, textarea').forEach((control) => {
      control.disabled = busy;
    });
  }

  function resolveAnchorRect() {
    if (cachedAnchor?.isConnected) return cachedAnchor.getBoundingClientRect();
    const mark = findMarksById(activeId)[0];
    if (mark) {
      cachedAnchor = mark;
      return mark.getBoundingClientRect();
    }
    return cachedFallbackRect;
  }

  function positionPopover(pop, anchorRect) {
    if (!anchorRect) return;
    const rect = pop.getBoundingClientRect();
    const { top, left } = computePopoverPosition(
      anchorRect,
      { width: rect.width, height: rect.height },
      { width: window.innerWidth, height: window.innerHeight }
    );
    pop.style.top = `${top}px`;
    pop.style.left = `${left}px`;
  }

  function scheduleReposition() {
    if (!activeId || !popover || popover.style.display !== 'block') return;
    if (positionRaf) cancelAnimationFrame(positionRaf);
    positionRaf = requestAnimationFrame(() => {
      positionRaf = 0;
      if (!activeId || !popover || popover.style.display !== 'block') return;
      const anchorRect = resolveAnchorRect();
      if (!anchorRect) return;
      positionPopover(popover, anchorRect);
    });
  }

  function close({ restoreFocus = false } = {}) {
    clearTimeout(saveCloseTimer);
    saveCloseTimer = null;
    if (positionRaf) {
      cancelAnimationFrame(positionRaf);
      positionRaf = 0;
    }
    const restoreTarget = restoreFocus ? triggerElement : null;
    activeId = '';
    activeUpdatedAt = '';
    activeStyle = 'highlight';
    cachedAnchor = null;
    cachedFallbackRect = null;
    triggerElement = null;
    if (popover) {
      popover.style.display = 'none';
      setStatus('');
    }
    if (restoreTarget?.isConnected) {
      restoreTarget.focus();
    }
  }

  function switchStyle(nextStyle) {
    const id = activeId;
    const normalized = normalizeStyle(nextStyle);
    if (!id || !popover || normalized === activeStyle) return;
    if (!isExtensionContextAvailable()) {
      setStatus('Reload page to reconnect.', 'error');
      return;
    }
    if (!committedStyleById.has(id)) {
      committedStyleById.set(id, activeStyle);
    }
    const seq = (styleSeqById.get(id) || 0) + 1;
    styleSeqById.set(id, seq);
    activeStyle = normalized;
    syncStyleButtons(normalized);
    onStyleChange?.(id, normalized);

    const prior = pendingStyleSaves.get(id) || Promise.resolve();
    const task = prior
      .catch(() => {})
      .then(async () => {
        const current = getHighlight(id);
        if (!current) return;
        const response = await chrome.runtime.sendMessage({
          action: 'highlights:edit',
          payload: {
            id,
            articleId: current.articleId || getArticleId(),
            expectedUpdatedAt: current.updatedAt || (activeId === id ? activeUpdatedAt : ''),
            style: normalized
          }
        });
        if (!response?.ok) throw new Error(response?.error || 'Could not update style.');
        const saved = response.data?.highlight;
        const savedStyle = normalizeStyle(saved?.style || normalized);
        committedStyleById.set(id, savedStyle);
        if (saved && getHighlight(id)) {
          onUpdated(id, saved);
          if (activeId === id) {
            activeUpdatedAt = saved.updatedAt || '';
            if (seq === styleSeqById.get(id)) setStatus('Updated');
          }
        }
      })
      .catch((error) => {
        if (seq === styleSeqById.get(id) && getHighlight(id)) {
          const rollbackStyle = committedStyleById.get(id) || 'highlight';
          onStyleChange?.(id, rollbackStyle);
          if (activeId === id) {
            activeStyle = rollbackStyle;
            syncStyleButtons(rollbackStyle);
            setStatus(error.message || 'Could not update style.', 'error');
          }
        }
      })
      .finally(() => {
        if (pendingStyleSaves.get(id) === task) {
          pendingStyleSaves.delete(id);
        }
      });
    pendingStyleSaves.set(id, task);
  }

  async function save() {
    const id = activeId;
    if (!id || !popover) return;
    if (!isExtensionContextAvailable()) {
      setStatus('Reload page to reconnect.', 'error');
      return;
    }
    setBusy(true);
    setStatus('Saving…');
    const pending = pendingStyleSaves.get(id);
    if (pending) {
      await pending.catch(() => {});
      if (activeId !== id) return;
    }
    const current = getHighlight(id);
    if (!current) {
      setBusy(false);
      return;
    }
    const tagsInput = popover.querySelector('input[name="tags"]');
    const noteInput = popover.querySelector('textarea[name="note"]');
    try {
      const response = await chrome.runtime.sendMessage({
        action: 'highlights:edit',
        payload: {
          id,
          articleId: current.articleId || getArticleId(),
          expectedUpdatedAt: current.updatedAt || activeUpdatedAt,
          style: activeStyle,
          tags: splitClipTagInput(tagsInput.value),
          note: noteInput.value
        }
      });
      if (!response?.ok) throw new Error(response?.error || 'Could not save highlight.');
      if (response.data?.highlight && getHighlight(id)) {
        committedStyleById.set(id, normalizeStyle(response.data.highlight.style));
        onUpdated(id, response.data.highlight);
        if (activeId === id) {
          activeUpdatedAt = response.data.highlight.updatedAt || '';
        }
      }
      setBusy(false);
      setStatus('Saved');
      clearTimeout(saveCloseTimer);
      saveCloseTimer = setTimeout(() => {
        saveCloseTimer = null;
        if (activeId === id) {
          close({ restoreFocus: Boolean(popover?.contains(document.activeElement)) });
        }
      }, 500);
    } catch (error) {
      setBusy(false);
      setStatus(error.message || 'Could not save.', 'error');
    }
  }

  async function handleDelete() {
    const id = activeId;
    if (!id || !popover) return;
    if (!isExtensionContextAvailable()) {
      setStatus('Reload page to reconnect.', 'error');
      return;
    }
    const current = getHighlight(id);
    await onDelete(id, current?.articleId || getArticleId());
  }

  function ensurePopover() {
    if (popover) return popover;
    const pop = document.createElement('div');
    pop.id = POPOVER_ID;
    pop.setAttribute('role', 'dialog');
    pop.setAttribute('aria-label', 'Edit highlight');
    applyPageTheme(pop);

    const head = document.createElement('div');
    head.className = 'hl-pop-head';
    const styles = document.createElement('div');
    styles.className = 'hl-pop-styles';
    styles.setAttribute('role', 'group');
    styles.setAttribute('aria-label', 'Mark style');
    for (const [value, label] of [
      ['highlight', 'Highlight'],
      ['underline', 'Underline']
    ]) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'hl-pop-style-btn';
      btn.dataset.styleChoice = value;
      btn.setAttribute('aria-pressed', value === 'highlight' ? 'true' : 'false');
      btn.dataset.active = value === 'highlight' ? 'true' : 'false';
      btn.textContent = label;
      btn.addEventListener('click', () => switchStyle(value));
      styles.append(btn);
    }
    const status = document.createElement('span');
    status.className = 'hl-pop-status';
    status.setAttribute('aria-live', 'polite');
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'hl-pop-close';
    closeBtn.setAttribute('aria-label', 'Close');
    closeBtn.textContent = '×';
    closeBtn.addEventListener('click', () => close({ restoreFocus: true }));
    head.append(styles, status, closeBtn);

    const form = document.createElement('form');
    form.className = 'hl-pop-form';

    const body = document.createElement('div');
    body.className = 'hl-pop-body';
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

    body.append(quote, tagsField, noteField);

    const foot = document.createElement('div');
    foot.className = 'hl-pop-foot';
    const deleteBtn = document.createElement('button');
    deleteBtn.type = 'button';
    deleteBtn.className = 'hl-pop-btn danger';
    deleteBtn.dataset.action = 'delete';
    deleteBtn.textContent = 'Delete';
    deleteBtn.addEventListener('click', handleDelete);

    const actions = document.createElement('div');
    actions.className = 'hl-pop-actions';
    const libraryBtn = document.createElement('button');
    libraryBtn.type = 'button';
    libraryBtn.className = 'hl-pop-btn';
    libraryBtn.textContent = 'Library';
    libraryBtn.addEventListener('click', () => {
      if (!isExtensionContextAvailable()) {
        setStatus('Reload page to reconnect.', 'error');
        return;
      }
      chrome.runtime.sendMessage({ action: 'openHighlights' }).catch(() => {});
    });

    const saveBtn = document.createElement('button');
    saveBtn.type = 'submit';
    saveBtn.className = 'hl-pop-btn primary';
    saveBtn.textContent = 'Save';

    actions.append(libraryBtn, saveBtn);
    foot.append(deleteBtn, actions);

    form.append(body, foot);
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      save();
    });
    form.addEventListener('keydown', (event) => {
      if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
        event.preventDefault();
        save();
      }
    });

    pop.append(head, form);
    document.body.appendChild(pop);
    popover = pop;
    return pop;
  }

  function open(highlight, anchorElement, { fallbackRect = null } = {}) {
    const anchorDom = anchorElement?.getBoundingClientRect ? anchorElement : null;
    const rectFallback = fallbackRect || (!anchorDom && anchorElement ? anchorElement : null);
    if (!highlight || (!anchorDom && !rectFallback)) return;
    clearTimeout(saveCloseTimer);
    saveCloseTimer = null;
    const pop = ensurePopover();
    activeId = highlight.id;
    activeUpdatedAt = highlight.updatedAt || '';
    activeStyle = normalizeStyle(highlight.style);
    if (!pendingStyleSaves.has(highlight.id)) {
      committedStyleById.set(highlight.id, activeStyle);
    }
    cachedAnchor = anchorDom;
    cachedFallbackRect = rectFallback;
    triggerElement = anchorDom;
    setBusy(false);
    setStatus('');
    applyPageTheme(pop);
    syncStyleButtons(activeStyle);
    pop.querySelector('.hl-pop-quote').textContent = highlight.text || '';
    pop.querySelector('input[name="tags"]').value = (highlight.tags || []).join(', ');
    pop.querySelector('textarea[name="note"]').value = highlight.note || '';
    pop.style.display = 'block';
    positionPopover(pop, resolveAnchorRect());
    pop.querySelector('textarea[name="note"]').focus();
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
    applyPageTheme(el);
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

  function destroy() {
    close();
    hideJumpNotice();
    pendingStyleSaves.clear();
    styleSeqById.clear();
    committedStyleById.clear();
    popover?.remove();
    popover = null;
  }

  return {
    open,
    close,
    scheduleReposition,
    showJumpNotice,
    hideJumpNotice,
    destroy,
    getActiveId: () => activeId,
    isOpen: () => Boolean(activeId && popover?.style.display === 'block'),
    isJumpNoticeOpen: () => Boolean(jumpNotice),
    containsNode: (node) => Boolean(popover && node instanceof Node && popover.contains(node))
  };
}
