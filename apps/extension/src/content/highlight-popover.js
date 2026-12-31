// Anchored slim Comment popover (read/edit + lazy draft) and jump-notice banner on X pages.
import { normalizeHighlightStyle } from '../library/model.js';
import { splitClipTagInput } from '../library/tags.js';
import { isExtensionContextAvailable } from './page-utils.js';
import { applyPageTheme } from './page-theme.js';
import {
  computePopoverPosition,
  hasHighlightComment,
  resolveCommentDeletion
} from './highlight-utils.js';
import {
  JUMP_NOTICE_ID,
  POPOVER_ID,
  findCommentBadgesById,
  findDraftMarks,
  findMarksById
} from './highlight-dom.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

function createPopoverIcon(kind) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('width', '14');
  svg.setAttribute('height', '14');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('aria-hidden', 'true');
  const add = (tag, attrs) => {
    const el = document.createElementNS(SVG_NS, tag);
    for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value);
    svg.appendChild(el);
  };
  if (kind === 'close') {
    add('path', {
      d: 'M4.2 4.2 11.8 11.8M11.8 4.2 4.2 11.8',
      stroke: 'currentColor',
      'stroke-width': '1.6',
      'stroke-linecap': 'round'
    });
  } else if (kind === 'trash') {
    add('path', {
      d: 'M2.8 4.5h10.4M6.2 4.5V3.3a.8.8 0 0 1 .8-.8h2a.8.8 0 0 1 .8.8v1.2M4.3 4.5l.6 8.2a1 1 0 0 0 1 .9h4.2a1 1 0 0 0 1-.9l.6-8.2',
      stroke: 'currentColor',
      'stroke-width': '1.4',
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round'
    });
  } else if (kind === 'library') {
    add('path', {
      d: 'M9.5 2.8h3.7v3.7M7.2 8.8l6-6M12.2 9.2v3a1 1 0 0 1-1 1H3.8a1 1 0 0 1-1-1V4.8a1 1 0 0 1 1-1h3',
      stroke: 'currentColor',
      'stroke-width': '1.4',
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round'
    });
  }
  return svg;
}

export function createHighlightPopoverController({
  getHighlight,
  getArticleId,
  beginMutation,
  onUpdated,
  onDeleteHighlight,
  onSaveDraft,
  onCancelDraft
}) {
  let popover = null;
  let jumpNotice = null;
  let activeId = '';
  let activeUpdatedAt = '';
  let draftContext = null;
  let sessionSeq = 0;
  let mode = 'read';
  let cachedAnchor = null;
  let cachedFallbackRect = null;
  let triggerElement = null;
  let positionRaf = 0;
  let jumpNoticeTimer = null;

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
    if (activeId) {
      const badge = findCommentBadgesById(activeId)[0];
      if (badge) {
        cachedAnchor = badge;
        return badge.getBoundingClientRect();
      }
      const mark = findMarksById(activeId)[0];
      if (mark) {
        cachedAnchor = mark;
        return mark.getBoundingClientRect();
      }
    } else if (draftContext) {
      const draftMark = findDraftMarks()[0];
      if (draftMark) {
        cachedAnchor = draftMark;
        return draftMark.getBoundingClientRect();
      }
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
    if ((!activeId && !draftContext) || !popover || popover.style.display !== 'block') return;
    if (positionRaf) cancelAnimationFrame(positionRaf);
    positionRaf = requestAnimationFrame(() => {
      positionRaf = 0;
      if ((!activeId && !draftContext) || !popover || popover.style.display !== 'block') return;
      const anchorRect = resolveAnchorRect();
      if (!anchorRect) return;
      positionPopover(popover, anchorRect);
    });
  }

  function syncTagsVisibility(tagsInput, tagsToggle, expanded) {
    tagsInput.hidden = !expanded;
    tagsToggle.hidden = expanded;
  }

  function renderReadView(highlight) {
    if (!popover || !highlight) return;
    const readBody = popover.querySelector('.hl-pop-read-body');
    const textEl = popover.querySelector('.hl-pop-comment-text');
    const chipsEl = popover.querySelector('.hl-pop-chips');
    const note = (highlight.note || '').trim();
    textEl.textContent = note;
    textEl.hidden = !note;

    const tags = Array.isArray(highlight.tags) ? highlight.tags : [];
    chipsEl.replaceChildren(
      ...tags.map((tag) => {
        const chip = document.createElement('span');
        chip.className = 'hl-pop-chip';
        chip.textContent = `#${tag}`;
        return chip;
      })
    );
    chipsEl.hidden = tags.length === 0;
    if (readBody) readBody.scrollTop = 0;
  }

  function applyMode(nextMode, { focus = true } = {}) {
    if (!popover) return;
    mode = nextMode;
    popover.dataset.mode = nextMode;
    const readView = popover.querySelector('.hl-pop-read');
    const editForm = popover.querySelector('.hl-pop-form');
    const isRead = nextMode === 'read';
    readView.hidden = !isRead;
    editForm.hidden = isRead;

    if (!isRead) {
      const current = activeId ? getHighlight(activeId) : null;
      const editDeleteBtn = editForm.querySelector('[data-action="delete"]');
      editDeleteBtn.hidden =
        !activeId ||
        (!hasHighlightComment(current) && normalizeHighlightStyle(current?.style) !== 'comment');
      const noteInput = editForm.querySelector('textarea[name="note"]');
      const tagsInput = editForm.querySelector('input[name="tags"]');
      const tagsToggle = editForm.querySelector('.hl-pop-tags-toggle');
      const hasTags = Boolean(tagsInput.value.trim());
      syncTagsVisibility(tagsInput, tagsToggle, hasTags);
      if (focus) {
        noteInput.focus();
        const len = noteInput.value.length;
        noteInput.setSelectionRange(len, len);
      }
    } else if (focus) {
      popover.focus({ preventScroll: true });
    }

    positionPopover(popover, resolveAnchorRect());
  }

  function close({ restoreFocus = false, keepDraft = false } = {}) {
    sessionSeq++;
    if (positionRaf) {
      cancelAnimationFrame(positionRaf);
      positionRaf = 0;
    }
    const hadDraft = Boolean(draftContext);
    const restoreTarget = restoreFocus ? triggerElement : null;
    activeId = '';
    activeUpdatedAt = '';
    draftContext = null;
    mode = 'read';
    cachedAnchor = null;
    cachedFallbackRect = null;
    triggerElement = null;
    if (popover) {
      popover.style.display = 'none';
      setStatus('');
      // Clear private comment/tag content from light DOM whenever the card closes.
      const commentText = popover.querySelector('.hl-pop-comment-text');
      const chips = popover.querySelector('.hl-pop-chips');
      const noteInput = popover.querySelector('textarea[name="note"]');
      const tagsInput = popover.querySelector('input[name="tags"]');
      if (commentText) commentText.textContent = '';
      if (chips) chips.replaceChildren();
      if (noteInput) noteInput.value = '';
      if (tagsInput) tagsInput.value = '';
    }
    if (hadDraft && !keepDraft) {
      onCancelDraft?.();
    }
    if (restoreTarget?.isConnected) {
      restoreTarget.focus();
    }
  }

  async function save() {
    if (!popover) return;
    const isDraft = Boolean(draftContext);
    const id = activeId;
    if (!id && !isDraft) return;
    if (!isExtensionContextAvailable()) {
      setStatus('Reload page to reconnect.', 'error');
      return;
    }

    const noteInput = popover.querySelector('textarea[name="note"]');
    const tagsInput = popover.querySelector('input[name="tags"]');
    const note = noteInput.value;
    const tags = splitClipTagInput(tagsInput.value);
    const hasContent = Boolean(note.trim() || tags.length > 0);
    const seq = sessionSeq;

    if (isDraft) {
      if (!hasContent) {
        close({ restoreFocus: false });
        return;
      }
      const pendingDraft = draftContext;
      setBusy(true);
      setStatus('');
      try {
        await onSaveDraft?.(pendingDraft, { note, tags });
        if (seq !== sessionSeq) return;
        setBusy(false);
        close({ keepDraft: true });
      } catch (error) {
        if (seq !== sessionSeq) return;
        setBusy(false);
        setStatus(error.message || 'Could not save.', 'error');
      }
      return;
    }

    const current = getHighlight(id);
    if (!current) {
      close();
      return;
    }

    if (!hasContent) {
      await handleDeleteComment();
      return;
    }

    const mutationSeq = beginMutation?.(id);
    setBusy(true);
    setStatus('');
    try {
      const response = await chrome.runtime.sendMessage({
        action: 'highlights:edit',
        payload: {
          id,
          articleId: current.articleId || getArticleId(),
          expectedUpdatedAt: activeUpdatedAt,
          tags,
          note
        }
      });
      if (!response?.ok) throw new Error(response?.error || 'Could not save comment.');
      if (response.data?.highlight && getHighlight(id)) {
        onUpdated?.(id, response.data.highlight, mutationSeq);
      }
      if (seq === sessionSeq) {
        setBusy(false);
        close();
      }
    } catch (error) {
      if (seq !== sessionSeq) return;
      setBusy(false);
      setStatus(error.message || 'Could not save.', 'error');
    }
  }

  async function handleDeleteComment() {
    const id = activeId;
    if (!popover) return;
    if (draftContext) {
      close();
      return;
    }
    if (!id) return;
    if (!isExtensionContextAvailable()) {
      setStatus('Reload page to reconnect.', 'error');
      return;
    }
    const current = getHighlight(id);
    if (!current) {
      close();
      return;
    }
    const decision = resolveCommentDeletion(current);
    const articleId = current.articleId || getArticleId();

    if (decision.op === 'delete') {
      if ((current.updatedAt || '') !== activeUpdatedAt) {
        setStatus('This item changed in another tab. Reopen it before deleting.', 'error');
        return;
      }
      const expectedUpdatedAt = activeUpdatedAt;
      close();
      await onDeleteHighlight?.(id, articleId, { expectedUpdatedAt });
      return;
    }

    const seq = sessionSeq;
    const mutationSeq = beginMutation?.(id);
    setBusy(true);
    setStatus('');
    try {
      const response = await chrome.runtime.sendMessage({
        action: 'highlights:edit',
        payload: {
          id,
          articleId,
          expectedUpdatedAt: activeUpdatedAt,
          tags: [],
          note: ''
        }
      });
      if (!response?.ok) throw new Error(response?.error || 'Could not delete comment.');
      if (response.data?.highlight && getHighlight(id)) {
        onUpdated?.(id, response.data.highlight, mutationSeq);
      }
      if (seq === sessionSeq) {
        setBusy(false);
        close();
      }
    } catch (error) {
      if (seq !== sessionSeq) return;
      setBusy(false);
      setStatus(error.message || 'Could not delete.', 'error');
    }
  }

  function handleCancel() {
    if (draftContext) {
      close();
      return;
    }
    const current = activeId ? getHighlight(activeId) : null;
    if (current && hasHighlightComment(current)) {
      const noteInput = popover.querySelector('textarea[name="note"]');
      const tagsInput = popover.querySelector('input[name="tags"]');
      activeUpdatedAt = current.updatedAt || '';
      noteInput.value = current.note || '';
      tagsInput.value = (current.tags || []).join(', ');
      renderReadView(current);
      setStatus('');
      applyMode('read');
      return;
    }
    close({ restoreFocus: true });
  }

  function ensurePopover() {
    if (popover) return popover;
    const pop = document.createElement('div');
    pop.id = POPOVER_ID;
    pop.tabIndex = -1;
    pop.setAttribute('role', 'dialog');
    pop.setAttribute('aria-label', 'Comment');
    applyPageTheme(pop);

    const head = document.createElement('div');
    head.className = 'hl-pop-head';
    const title = document.createElement('span');
    title.className = 'hl-pop-title';
    title.textContent = 'Comment';
    const status = document.createElement('span');
    status.className = 'hl-pop-status';
    status.setAttribute('aria-live', 'polite');
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'hl-pop-icon-btn hl-pop-close';
    closeBtn.setAttribute('aria-label', 'Close');
    closeBtn.title = 'Close';
    closeBtn.appendChild(createPopoverIcon('close'));
    closeBtn.addEventListener('click', () => close({ restoreFocus: true }));
    head.append(title, status, closeBtn);

    // Read mode view
    const readView = document.createElement('div');
    readView.className = 'hl-pop-read';

    const readBody = document.createElement('div');
    readBody.className = 'hl-pop-read-body';
    const commentText = document.createElement('p');
    commentText.className = 'hl-pop-comment-text';
    const chips = document.createElement('div');
    chips.className = 'hl-pop-chips';
    readBody.append(commentText, chips);

    const readFoot = document.createElement('div');
    readFoot.className = 'hl-pop-foot';
    const readLeft = document.createElement('div');
    readLeft.className = 'hl-pop-foot-left';

    const readDeleteBtn = document.createElement('button');
    readDeleteBtn.type = 'button';
    readDeleteBtn.className = 'hl-pop-icon-btn danger';
    readDeleteBtn.dataset.action = 'delete';
    readDeleteBtn.setAttribute('aria-label', 'Delete comment');
    readDeleteBtn.title = 'Delete';
    readDeleteBtn.appendChild(createPopoverIcon('trash'));
    readDeleteBtn.addEventListener('click', handleDeleteComment);

    const libraryBtn = document.createElement('button');
    libraryBtn.type = 'button';
    libraryBtn.className = 'hl-pop-icon-btn';
    libraryBtn.dataset.action = 'library';
    libraryBtn.setAttribute('aria-label', 'Open in Library');
    libraryBtn.title = 'Library';
    libraryBtn.appendChild(createPopoverIcon('library'));
    libraryBtn.addEventListener('click', () => {
      if (!isExtensionContextAvailable()) {
        setStatus('Reload page to reconnect.', 'error');
        return;
      }
      chrome.runtime.sendMessage({ action: 'openHighlights' }).catch(() => {});
    });

    readLeft.append(readDeleteBtn, libraryBtn);

    const readActions = document.createElement('div');
    readActions.className = 'hl-pop-actions';
    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'hl-pop-btn';
    editBtn.dataset.action = 'edit';
    editBtn.textContent = 'Edit';
    editBtn.addEventListener('click', () => {
      const current = activeId ? getHighlight(activeId) : null;
      if (!current) return;
      activeUpdatedAt = current.updatedAt || '';
      pop.querySelector('textarea[name="note"]').value = current.note || '';
      pop.querySelector('input[name="tags"]').value = (current.tags || []).join(', ');
      setStatus('');
      applyMode('edit');
    });
    readActions.append(editBtn);

    readFoot.append(readLeft, readActions);
    readView.append(readBody, readFoot);

    // Edit mode form
    const form = document.createElement('form');
    form.className = 'hl-pop-form';

    const body = document.createElement('div');
    body.className = 'hl-pop-body';

    const noteInput = document.createElement('textarea');
    noteInput.className = 'hl-pop-input hl-pop-textarea';
    noteInput.name = 'note';
    noteInput.rows = 3;
    noteInput.placeholder = 'Write a comment…';
    noteInput.setAttribute('aria-label', 'Comment');

    const tagsToggle = document.createElement('button');
    tagsToggle.type = 'button';
    tagsToggle.className = 'hl-pop-tags-toggle';
    tagsToggle.textContent = '+ Tags';

    const tagsInput = document.createElement('input');
    tagsInput.className = 'hl-pop-input hl-pop-tags-input';
    tagsInput.type = 'text';
    tagsInput.name = 'tags';
    tagsInput.placeholder = 'Tags, separated by commas';
    tagsInput.setAttribute('aria-label', 'Tags');
    tagsInput.hidden = true;

    tagsToggle.addEventListener('click', () => {
      syncTagsVisibility(tagsInput, tagsToggle, true);
      tagsInput.focus();
      scheduleReposition();
    });

    body.append(noteInput, tagsToggle, tagsInput);

    const editFoot = document.createElement('div');
    editFoot.className = 'hl-pop-foot';
    const editLeft = document.createElement('div');
    editLeft.className = 'hl-pop-foot-left';

    const editDeleteBtn = document.createElement('button');
    editDeleteBtn.type = 'button';
    editDeleteBtn.className = 'hl-pop-icon-btn danger';
    editDeleteBtn.dataset.action = 'delete';
    editDeleteBtn.setAttribute('aria-label', 'Delete comment');
    editDeleteBtn.title = 'Delete';
    editDeleteBtn.appendChild(createPopoverIcon('trash'));
    editDeleteBtn.addEventListener('click', handleDeleteComment);
    editLeft.append(editDeleteBtn);

    const editActions = document.createElement('div');
    editActions.className = 'hl-pop-actions';

    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'hl-pop-btn ghost';
    cancelBtn.dataset.action = 'cancel';
    cancelBtn.textContent = 'Cancel';
    cancelBtn.addEventListener('click', handleCancel);

    const saveBtn = document.createElement('button');
    saveBtn.type = 'submit';
    saveBtn.className = 'hl-pop-btn primary';
    saveBtn.textContent = 'Save';

    editActions.append(cancelBtn, saveBtn);
    editFoot.append(editLeft, editActions);
    form.append(body, editFoot);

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

    pop.append(head, readView, form);
    document.body.appendChild(pop);
    popover = pop;
    return pop;
  }

  function open(highlight, anchorElement, { fallbackRect = null, mode: requestedMode } = {}) {
    const anchorDom = anchorElement?.getBoundingClientRect ? anchorElement : null;
    const rectFallback = fallbackRect || (!anchorDom && anchorElement ? anchorElement : null);
    if (!highlight || (!anchorDom && !rectFallback)) return;
    sessionSeq++;
    if (draftContext) {
      draftContext = null;
      onCancelDraft?.();
    }
    const pop = ensurePopover();
    activeId = highlight.id;
    activeUpdatedAt = highlight.updatedAt || '';
    cachedAnchor = anchorDom;
    cachedFallbackRect = rectFallback;
    triggerElement = anchorDom;
    setBusy(false);
    setStatus('');
    applyPageTheme(pop);
    renderReadView(highlight);
    pop.querySelector('input[name="tags"]').value = (highlight.tags || []).join(', ');
    pop.querySelector('textarea[name="note"]').value = highlight.note || '';
    pop.style.display = 'block';
    const nextMode = requestedMode || (hasHighlightComment(highlight) ? 'read' : 'edit');
    applyMode(nextMode, { focus: true });
  }

  function openDraft(draft, anchorElement, { fallbackRect = null } = {}) {
    const anchorDom = anchorElement?.getBoundingClientRect ? anchorElement : null;
    const rectFallback = fallbackRect || (!anchorDom && anchorElement ? anchorElement : null);
    if (!draft || (!anchorDom && !rectFallback)) return;
    sessionSeq++;
    const pop = ensurePopover();
    activeId = '';
    activeUpdatedAt = '';
    draftContext = draft;
    cachedAnchor = anchorDom;
    cachedFallbackRect = rectFallback;
    triggerElement = null;
    setBusy(false);
    setStatus('');
    applyPageTheme(pop);
    pop.querySelector('input[name="tags"]').value = '';
    pop.querySelector('textarea[name="note"]').value = '';
    pop.style.display = 'block';
    applyMode('edit', { focus: true });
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
    popover?.remove();
    popover = null;
  }

  return {
    open,
    openDraft,
    close,
    scheduleReposition,
    showJumpNotice,
    hideJumpNotice,
    destroy,
    getActiveId: () => activeId,
    isDraftOpen: () => Boolean(draftContext && popover?.style.display === 'block'),
    isOpen: () => Boolean((activeId || draftContext) && popover?.style.display === 'block'),
    isJumpNoticeOpen: () => Boolean(jumpNotice),
    containsNode: (node) => Boolean(popover && node instanceof Node && popover.contains(node))
  };
}
