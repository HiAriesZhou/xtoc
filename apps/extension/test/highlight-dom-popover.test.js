import assert from 'node:assert/strict';
import test from 'node:test';

function createFakeDom() {
  class FakeElement {
    constructor(tagName) {
      this.nodeType = 1;
      this.tagName = tagName.toUpperCase();
      this.parentNode = null;
      this.childNodes = [];
      this.dataset = {};
      this.attrs = {};
      this.style = {
        display: '',
        top: '',
        left: '',
        setProperty(key, value) {
          this[key] = value;
        }
      };
      this.listeners = new Map();
      this.textContent = '';
      this.value = '';
      this.name = '';
      this.type = '';
      this.title = '';
      this.hidden = false;
      this.disabled = false;
      this.tabIndex = 0;
      this.id = '';
      this._className = '';
      this.classList = {
        contains: (cls) => this._className.split(/\s+/).filter(Boolean).includes(cls),
        add: (cls) => {
          if (!this.classList.contains(cls)) {
            this._className = `${this._className} ${cls}`.trim();
          }
        },
        remove: (cls) => {
          this._className = this._className
            .split(/\s+/)
            .filter((item) => item && item !== cls)
            .join(' ');
        }
      };
    }

    get className() {
      return this._className;
    }

    set className(value) {
      this._className = String(value || '');
    }

    get isConnected() {
      let cur = this;
      while (cur) {
        if (cur === doc.body) return true;
        cur = cur.parentNode;
      }
      return false;
    }

    get nextSibling() {
      if (!this.parentNode) return null;
      const idx = this.parentNode.childNodes.indexOf(this);
      return idx >= 0 && idx + 1 < this.parentNode.childNodes.length
        ? this.parentNode.childNodes[idx + 1]
        : null;
    }

    setAttribute(name, value) {
      this.attrs[name] = String(value);
    }

    getAttribute(name) {
      return this.attrs[name] ?? null;
    }

    appendChild(child) {
      if (child.parentNode) child.remove();
      child.parentNode = this;
      this.childNodes.push(child);
      return child;
    }

    append(...nodes) {
      for (const node of nodes) this.appendChild(node);
    }

    replaceChildren(...nodes) {
      for (const child of [...this.childNodes]) child.parentNode = null;
      this.childNodes = [];
      this.append(...nodes);
    }

    after(...nodes) {
      if (!this.parentNode) return;
      const parent = this.parentNode;
      let idx = parent.childNodes.indexOf(this);
      if (idx === -1) return;
      for (const node of nodes) {
        if (node.parentNode) node.remove();
        node.parentNode = parent;
        parent.childNodes.splice(idx + 1, 0, node);
        idx++;
      }
    }

    remove() {
      if (!this.parentNode) return;
      const idx = this.parentNode.childNodes.indexOf(this);
      if (idx >= 0) this.parentNode.childNodes.splice(idx, 1);
      this.parentNode = null;
    }

    addEventListener(type, fn) {
      if (!this.listeners.has(type)) this.listeners.set(type, []);
      this.listeners.get(type).push(fn);
    }

    dispatchEvent(event) {
      const fns = this.listeners.get(event.type) || [];
      for (const fn of fns) fn(event);
    }

    getBoundingClientRect() {
      return { top: 100, left: 100, right: 260, bottom: 180, width: 160, height: 80 };
    }

    focus() {
      doc.activeElement = this;
    }

    setSelectionRange() {}

    matchesSimple(sel) {
      const s = sel.trim();
      if (!s) return false;
      const tagMatch = s.match(/^[a-zA-Z]+/);
      if (tagMatch && this.tagName !== tagMatch[0].toUpperCase()) return false;
      const idMatch = s.match(/#([a-zA-Z0-9_-]+)/);
      if (idMatch && this.id !== idMatch[1]) return false;
      for (const m of s.matchAll(/\.([a-zA-Z0-9_-]+)/g)) {
        if (!this.classList.contains(m[1])) return false;
      }
      for (const m of s.matchAll(/\[([^\]=]+)(?:="([^"]*)")?\]/g)) {
        const attr = m[1];
        const expected = m[2];
        let actual;
        if (attr === 'name') actual = this.name;
        else if (attr.startsWith('data-')) {
          const key = attr
            .slice(5)
            .replace(/-([a-z])/g, (_, ch) => ch.toUpperCase());
          actual = this.dataset[key];
        } else {
          actual = this.attrs[attr];
        }
        if (expected === undefined) {
          if (actual === undefined || actual === null || actual === '') return false;
        } else if (String(actual) !== expected) {
          return false;
        }
      }
      return true;
    }

    matches(selector) {
      return selector.split(',').some((part) => this.matchesSimple(part));
    }

    closest(selector) {
      let cur = this;
      while (cur) {
        if (cur.matches(selector)) return cur;
        cur = cur.parentNode;
      }
      return null;
    }

    querySelectorAll(selector) {
      const out = [];
      const walk = (node) => {
        for (const child of node.childNodes) {
          if (child.matches(selector)) out.push(child);
          walk(child);
        }
      };
      walk(this);
      return out;
    }

    querySelector(selector) {
      return this.querySelectorAll(selector)[0] || null;
    }
  }

  const doc = {
    body: null,
    activeElement: null,
    createElement: (tag) => new FakeElement(tag),
    createElementNS: (_ns, tag) => new FakeElement(tag),
    querySelectorAll: (sel) => doc.body.querySelectorAll(sel),
    querySelector: (sel) => doc.body.querySelector(sel)
  };
  doc.body = new FakeElement('body');
  return doc;
}

function withFakeDom(fn) {
  const prevDocument = globalThis.document;
  const prevWindow = globalThis.window;
  const prevNode = globalThis.Node;
  const prevChrome = globalThis.chrome;
  const prevRaf = globalThis.requestAnimationFrame;
  const prevCancelRaf = globalThis.cancelAnimationFrame;

  const doc = createFakeDom();
  globalThis.document = doc;
  globalThis.window = { innerWidth: 1200, innerHeight: 800 };
  globalThis.Node = { ELEMENT_NODE: 1, TEXT_NODE: 3 };
  globalThis.requestAnimationFrame = (cb) => setTimeout(cb, 0);
  globalThis.cancelAnimationFrame = (id) => clearTimeout(id);

  return Promise.resolve()
    .then(() => fn(doc))
    .finally(() => {
      globalThis.document = prevDocument;
      globalThis.window = prevWindow;
      globalThis.Node = prevNode;
      globalThis.chrome = prevChrome;
      globalThis.requestAnimationFrame = prevRaf;
      globalThis.cancelAnimationFrame = prevCancelRaf;
    });
}

test('syncCommentBadgeById keeps private notes out of light DOM title and anchors outside links', async () => {
  await withFakeDom(async (doc) => {
    const {
      COMMENT_BADGE_CLASS,
      HIGHLIGHT_CLASS,
      getRenderedCommentBadges,
      syncCommentBadgeById
    } = await import('../src/content/highlight-dom.js');

    const paragraph = doc.createElement('p');
    const link = doc.createElement('a');
    const mark = doc.createElement('mark');
    mark.className = HIGHLIGHT_CLASS;
    mark.dataset.xtocHighlightId = 'hl_in_link';
    link.appendChild(mark);
    paragraph.appendChild(link);
    doc.body.appendChild(paragraph);

    const created = syncCommentBadgeById('hl_in_link', {
      hasComment: true,
      theme: 'dark',
      preview: 'Top secret personal note'
    });
    assert.equal(created, true);

    // Badge must live after <a>, never nested inside <a>.
    assert.equal(link.querySelector(`.${COMMENT_BADGE_CLASS}`), null);
    assert.equal(link.nextSibling?.classList.contains(COMMENT_BADGE_CLASS), true);
    const badge = link.nextSibling;
    assert.equal(badge.title, 'View comment');
    assert.equal(badge.getAttribute('aria-label'), 'View comment');
    assert.doesNotMatch(badge.title, /Top secret/);

    // Subsequent sync reuses the existing badge in place and updates theme.
    syncCommentBadgeById('hl_in_link', { hasComment: true, theme: 'light' });
    assert.equal(link.nextSibling, badge);
    assert.equal(badge.dataset.theme, 'light');

    // getRenderedCommentBadges indexes rendered badges in a single query.
    const map = getRenderedCommentBadges();
    assert.deepEqual(map.get('hl_in_link'), [badge]);
  });
});

test('popover clears private comment text on close and ignores stale in-flight save/delete after reopen', async () => {
  await withFakeDom(async (doc) => {
    const pendingRequests = [];
    globalThis.chrome = {
      runtime: {
        id: 'test-ext',
        sendMessage(message) {
          return new Promise((resolve, reject) => {
            pendingRequests.push({ message, resolve, reject });
          });
        }
      }
    };

    const { createHighlightPopoverController } = await import(
      '../src/content/highlight-popover.js'
    );

    const store = new Map([
      [
        'hl_1',
        {
          id: 'hl_1',
          articleId: 'article_1',
          style: 'highlight',
          note: 'Confidential comment body',
          tags: ['private-tag'],
          updatedAt: '2026-12-31T00:00:00Z'
        }
      ]
    ]);
    const anchor = doc.createElement('button');
    doc.body.appendChild(anchor);
    const mutationSeqs = new Map();

    const controller = createHighlightPopoverController({
      getHighlight: (id) => store.get(id),
      getArticleId: () => 'article_1',
      beginMutation: (id) => {
        const next = (mutationSeqs.get(id) || 0) + 1;
        mutationSeqs.set(id, next);
        return next;
      },
      onUpdated: (id, updated, seq) => {
        if (seq !== undefined && mutationSeqs.get(id) !== seq) return;
        store.set(id, updated);
      },
      onDeleteHighlight: async () => true
    });

    // Positive check: open populates read view and edit inputs with comment content.
    controller.open(store.get('hl_1'), anchor, { mode: 'read' });
    const pop = doc.querySelector('#xtoc-highlight-popover');
    assert.equal(pop.querySelector('.hl-pop-comment-text').textContent, 'Confidential comment body');
    assert.equal(pop.querySelector('.hl-pop-chips').childNodes.length, 1);
    assert.equal(pop.querySelector('textarea[name="note"]').value, 'Confidential comment body');
    assert.equal(pop.querySelector('input[name="tags"]').value, 'private-tag');

    // Negative check: close clears private content from light DOM.
    controller.close();
    assert.equal(pop.querySelector('.hl-pop-comment-text').textContent, '');
    assert.equal(pop.querySelector('.hl-pop-chips').childNodes.length, 0);
    assert.equal(pop.querySelector('textarea[name="note"]').value, '');
    assert.equal(pop.querySelector('input[name="tags"]').value, '');

    // Reopen race during save(): stale save resolving or rejecting must not close reopened popover.
    controller.open(store.get('hl_1'), anchor, { mode: 'edit' });
    const form = pop.querySelector('.hl-pop-form');
    pop.querySelector('textarea[name="note"]').value = 'First edit';
    form.dispatchEvent({ type: 'submit', preventDefault() {} });
    assert.equal(pendingRequests.length, 1);

    controller.close();
    controller.open(store.get('hl_1'), anchor, { mode: 'edit' });
    assert.equal(controller.isOpen(), true);
    assert.equal(pop.querySelector('textarea[name="note"]').disabled, false);

    // Resolve the stale save from the prior session.
    pendingRequests[0].resolve({
      ok: true,
      data: { highlight: { ...store.get('hl_1'), note: 'First edit', updatedAt: '2026-12-31T00:01:00Z' } }
    });
    await new Promise((r) => setTimeout(r, 0));
    assert.equal(controller.isOpen(), true, 'Stale save resolution must not close a reopened popover');

    // Reopen race during handleDeleteComment(): stale rejection must not stamp error on reopened session.
    const deleteBtn = form.querySelector('[data-action="delete"]');
    deleteBtn.dispatchEvent({ type: 'click', preventDefault() {} });
    assert.equal(pendingRequests.length, 2);

    controller.close();
    controller.open(store.get('hl_1'), anchor, { mode: 'read' });
    pendingRequests[1].reject(new Error('Network glitch'));
    await new Promise((r) => setTimeout(r, 0));
    assert.equal(controller.isOpen(), true);
    assert.equal(pop.querySelector('.hl-pop-status').textContent, '');

    // Dispatch-time mutation sequence prevents a stale popover save from reverting a newer style toggle.
    controller.open(store.get('hl_1'), anchor, { mode: 'edit' });
    pop.querySelector('textarea[name="note"]').value = 'New comment';
    const seqBeforeSave = mutationSeqs.get('hl_1') || 0;
    form.dispatchEvent({ type: 'submit', preventDefault() {} });
    assert.equal(mutationSeqs.get('hl_1'), seqBeforeSave + 1, 'beginMutation must run at dispatch time');
    assert.equal(pendingRequests.length, 3);

    // Simulate a newer style mutation starting before the popover edit resolves.
    mutationSeqs.set('hl_1', mutationSeqs.get('hl_1') + 1);
    store.set('hl_1', { ...store.get('hl_1'), style: 'underline' });
    controller.close();

    pendingRequests[2].resolve({
      ok: true,
      data: {
        highlight: {
          ...store.get('hl_1'),
          style: 'highlight',
          note: 'New comment',
          updatedAt: '2026-12-31T00:02:00Z'
        }
      }
    });
    await new Promise((r) => setTimeout(r, 0));
    assert.equal(
      store.get('hl_1').style,
      'underline',
      'Stale popover response must not revert a newer in-flight style change'
    );

    controller.destroy();
  });
});

test('popover preserves open-time expectedUpdatedAt across background refreshes and updates it on explicit mode transitions', async () => {
  await withFakeDom(async (doc) => {
    const sent = [];
    globalThis.chrome = {
      runtime: {
        id: 'test-ext',
        sendMessage(message) {
          sent.push(message);
          return Promise.resolve({
            ok: true,
            data: { highlight: { ...store.get(message.payload.id), updatedAt: '2026-12-31T00:05:00Z' } }
          });
        }
      }
    };

    const { createHighlightPopoverController } = await import(
      '../src/content/highlight-popover.js'
    );

    const store = new Map([
      [
        'hl_h',
        {
          id: 'hl_h',
          articleId: 'article_1',
          style: 'highlight',
          note: 'Initial note',
          tags: ['t1'],
          updatedAt: '2026-12-31T00:00:00Z'
        }
      ],
      [
        'hl_c',
        {
          id: 'hl_c',
          articleId: 'article_1',
          style: 'comment',
          note: 'Comment only',
          tags: [],
          updatedAt: '2026-12-31T00:00:00Z'
        }
      ]
    ]);
    const deleted = [];
    const anchor = doc.createElement('button');
    doc.body.appendChild(anchor);

    const controller = createHighlightPopoverController({
      getHighlight: (id) => store.get(id),
      getArticleId: () => 'article_1',
      onUpdated: (id, updated) => store.set(id, updated),
      onDeleteHighlight: async (id) => {
        deleted.push(id);
        return true;
      }
    });

    // 1. Open in edit mode at T1, then simulate another tab updating the record to T2 in the background.
    controller.open(store.get('hl_h'), anchor, { mode: 'edit' });
    const pop = doc.querySelector('#xtoc-highlight-popover');
    const form = pop.querySelector('.hl-pop-form');
    store.set('hl_h', { ...store.get('hl_h'), note: 'Other tab edit', updatedAt: '2026-12-31T00:01:00Z' });

    pop.querySelector('textarea[name="note"]').value = 'Local stale draft';
    form.dispatchEvent({ type: 'submit', preventDefault() {} });
    await new Promise((r) => setTimeout(r, 0));
    assert.equal(sent.length, 1);
    assert.equal(
      sent[0].payload.expectedUpdatedAt,
      '2026-12-31T00:00:00Z',
      'save() must send the open-time baseline updatedAt, not the background-refreshed timestamp'
    );

    // 2. Open in read mode at T2, then background refresh advances store to T3; deleting from read mode
    // must still send T2 (not T3).
    store.set('hl_h', { ...store.get('hl_h'), note: 'Version 2', updatedAt: '2026-12-31T00:02:00Z' });
    controller.open(store.get('hl_h'), anchor, { mode: 'read' });
    const readBody = pop.querySelector('.hl-pop-read-body');
    readBody.scrollTop = 120;
    store.set('hl_h', { ...store.get('hl_h'), note: 'Version 3', updatedAt: '2026-12-31T00:03:00Z' });

    const readDeleteBtn = pop.querySelector('.hl-pop-read').querySelector('[data-action="delete"]');
    readDeleteBtn.dispatchEvent({ type: 'click', preventDefault() {} });
    await new Promise((r) => setTimeout(r, 0));
    assert.equal(sent.length, 2);
    assert.equal(
      sent[1].payload.expectedUpdatedAt,
      '2026-12-31T00:02:00Z',
      'handleDeleteComment() clear must send the displayed baseline updatedAt'
    );

    // 3. Comment-only delete refuses silent deletion when another tab modified the record.
    controller.open(store.get('hl_c'), anchor, { mode: 'read' });
    assert.equal(readBody.scrollTop, 0, 'renderReadView must reset scrollTop to the top');
    store.set('hl_c', { ...store.get('hl_c'), note: 'Other tab comment', updatedAt: '2026-12-31T00:04:00Z' });
    readDeleteBtn.dispatchEvent({ type: 'click', preventDefault() {} });
    await new Promise((r) => setTimeout(r, 0));
    assert.deepEqual(deleted, [], 'Stale comment-only delete must not call onDeleteHighlight');
    assert.equal(controller.isOpen(), true);
    assert.match(pop.querySelector('.hl-pop-status').textContent, /changed in another tab/i);

    // 4. Clicking Edit loads the latest text and advances expectedUpdatedAt to match what is shown.
    const editBtn = pop.querySelector('[data-action="edit"]');
    editBtn.dispatchEvent({ type: 'click', preventDefault() {} });
    assert.equal(pop.querySelector('textarea[name="note"]').value, 'Other tab comment');
    form.dispatchEvent({ type: 'submit', preventDefault() {} });
    await new Promise((r) => setTimeout(r, 0));
    assert.equal(sent.length, 3);
    assert.equal(
      sent[2].payload.expectedUpdatedAt,
      '2026-12-31T00:04:00Z',
      'Entering Edit refreshes the form from current and must sync expectedUpdatedAt'
    );

    // 5. Cancelling back to Read refreshes the view and syncs expectedUpdatedAt.
    store.set('hl_h', { ...store.get('hl_h'), note: 'Before cancel', updatedAt: '2026-12-31T00:06:00Z' });
    controller.open(store.get('hl_h'), anchor, { mode: 'edit' });
    store.set('hl_h', { ...store.get('hl_h'), note: 'After cancel', updatedAt: '2026-12-31T00:07:00Z' });
    const cancelBtn = pop.querySelector('[data-action="cancel"]');
    cancelBtn.dispatchEvent({ type: 'click', preventDefault() {} });
    assert.equal(pop.querySelector('.hl-pop-comment-text').textContent, 'After cancel');
    readDeleteBtn.dispatchEvent({ type: 'click', preventDefault() {} });
    await new Promise((r) => setTimeout(r, 0));
    assert.equal(sent.length, 4);
    assert.equal(sent[3].payload.expectedUpdatedAt, '2026-12-31T00:07:00Z');

    controller.destroy();
  });
});
