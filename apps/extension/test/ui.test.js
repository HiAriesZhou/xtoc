import test from 'node:test';
import assert from 'node:assert/strict';
import 'fake-indexeddb/auto';
import { bookmarkDate, formatDate } from '../src/options/ui.js';
import { postDrawer } from '../src/options/analytics-sections.js';
import { createSampleAnalyticsAccount } from '../src/analytics/sample-data.js';
import { summary, postList } from '../src/analytics/metrics.js';
import { digestMarkdown } from '../src/analytics/insights.js';

test('bookmarks show when the post was published, falling back to a labeled save date', () => {
  const posted = bookmarkDate({
    publishedAt: '2026-09-21T08:00:00Z',
    capturedAt: '2026-10-09T10:00:00Z'
  });
  assert.deepEqual(posted, { text: formatDate('2026-09-21T08:00:00Z'), title: 'Posted on X' });
  const saved = bookmarkDate({ publishedAt: '', capturedAt: '2026-10-09T10:00:00Z' });
  assert.deepEqual(saved, {
    text: `Saved ${formatDate('2026-10-09T10:00:00Z')}`,
    title: 'Saved to XTOC'
  });
  assert.deepEqual(bookmarkDate({}), { text: '', title: '' });
});

test('analytics sync status updates keep Data & sync link and toggle Pause sync', async () => {
  const prevChrome = globalThis.chrome;
  const prevLocation = globalThis.location;
  const prevDocument = globalThis.document;
  let onChanged;
  globalThis.chrome = {
    storage: {
      local: { async get() { return {}; }, async set() {} },
      onChanged: { addListener(fn) { onChanged = fn; } }
    }
  };
  globalThis.location = { href: 'chrome-extension://test/analytics/index.html', hash: '#analytics', search: '' };
  globalThis.document = { querySelector: () => null };
  try {
    const { createAnalyticsView } = await import('../src/options/analytics-view.js');
    let syncState = { running: false, accounts: {} };
    const syncWrapEl = { innerHTML: '' };
    const syncBtnEl = { disabled: false, textContent: 'Sync from X' };
    const pauseBtnEl = { hidden: true };
    const main = {
      _html: '',
      get innerHTML() { return this._html; },
      set innerHTML(v) {
        this._html = v;
        pauseBtnEl.hidden = /data-action="pause-sync"[^>]*hidden/.test(v) || !/data-action="pause-sync"/.test(v);
      },
      contains() { return false; },
      querySelector(sel) {
        if (sel === '.a-sync-wrap') return syncWrapEl;
        if (sel === '[data-action="sync"]') return syncBtnEl;
        if (sel === '[data-action="pause-sync"]') return pauseBtnEl;
        return null;
      },
      querySelectorAll(sel) {
        if (sel === '[data-action="sync"]') return [syncBtnEl];
        return [];
      }
    };
    const ctx = {
      ai: { configured: false },
      toast() {},
      guard: fn => fn,
      isDrawerOpen: () => false,
      async rpc(action) {
        if (action === 'analytics:load') return { data: { accounts: {} }, sync: syncState, prefs: { mode: 'manual' } };
        return {};
      }
    };
    const view = createAnalyticsView(ctx);
    await view.render(main);
    assert.match(main.innerHTML, /href="#data"/);
    assert.equal((main.innerHTML.match(/data-action="sync"/g) || []).length, 1, 'Empty state renders a single Sync from X CTA');
    assert.equal(pauseBtnEl.hidden, true);

    syncState = { running: true, accounts: {} };
    onChanged({ xtocAnalyticsSync: { newValue: syncState } }, 'local');
    await new Promise(r => setTimeout(r, 10));
    assert.match(syncWrapEl.innerHTML, /href="#data"/, 'Data & sync link must remain after sync update');
    assert.equal(syncBtnEl.disabled, true);
    assert.equal(pauseBtnEl.hidden, false, 'Pause sync button must appear while running');

    syncState = { running: false, accounts: {} };
    onChanged({ xtocAnalyticsSync: { newValue: syncState } }, 'local');
    await new Promise(r => setTimeout(r, 10));
    assert.match(syncWrapEl.innerHTML, /href="#data"/);
    assert.equal(pauseBtnEl.hidden, true, 'Pause sync button must hide when idle');
  } finally {
    globalThis.chrome = prevChrome;
    globalThis.location = prevLocation;
    globalThis.document = prevDocument;
  }
});

test('sample analytics account produces valid read-only metrics and digest', () => {
  const now = Date.parse('2026-11-16T12:00:00Z');
  const sample = createSampleAnalyticsAccount(now);
  assert.equal(sample.sample, true);
  assert.equal(Object.keys(sample.daily).length, 56);
  const s = summary(sample, { days: 28, today: now });
  assert.equal(s.coverage, 28);
  assert.ok(s.kpis[0].value > 0);
  const posts = postList(sample, { days: 28, today: now });
  assert.ok(posts.length >= 6);
  const md = digestMarkdown(sample, { days: 28, today: now });
  assert.match(md, /type: "x-analytics-digest"/);
  assert.match(md, /account: "@sample_reader"/);
});

test('analytics empty state offers read-only sample preview without persisting data', async () => {
  const prevChrome = globalThis.chrome;
  const prevLocation = globalThis.location;
  const prevDocument = globalThis.document;
  let storedSets = [];
  globalThis.chrome = {
    storage: {
      local: {
        async get() { return {}; },
        async set(val) { storedSets.push(val); }
      },
      onChanged: { addListener() {} }
    }
  };
  globalThis.location = { href: 'chrome-extension://test/analytics/index.html', hash: '#analytics', search: '' };
  globalThis.document = {
    querySelector: () => null,
    createElement: () => ({ className: '', hidden: false, style: {}, setAttribute() {} }),
    body: { append() {}, appendChild() {} }
  };
  try {
    const { createAnalyticsView } = await import('../src/options/analytics-view.js');
    const rpcs = [];
    const main = {
      innerHTML: '',
      contains() { return false; },
      querySelector() { return null; },
      querySelectorAll() { return []; },
      addEventListener() {}
    };
    const ctx = {
      ai: { configured: false },
      toast() {},
      closeDrawer() {},
      guard: fn => fn,
      isDrawerOpen: () => false,
      async rpc(action) {
        rpcs.push(action);
        if (action === 'analytics:load') return { data: { accounts: {} }, sync: { running: false, accounts: {} }, prefs: { mode: 'manual' } };
        return {};
      }
    };
    const view = createAnalyticsView(ctx);
    await view.render(main);
    assert.match(main.innerHTML, /With X Premium, Sync reads your own X Analytics pages locally/);
    assert.doesNotMatch(main.innerHTML, /a-empty-note/);
    assert.equal(main.innerHTML.match(/data-action="sync"/g).length, 1);
    assert.match(main.innerHTML, /data-action="preview-sample"/);

    const setsBefore = storedSets.length;
    const rpcsBefore = rpcs.length;
    await main.onclick({
      target: {
        closest() {
          return { dataset: { action: 'preview-sample' } };
        }
      }
    });
    assert.match(main.innerHTML, /Sample preview/);
    assert.match(main.innerHTML, /data-action="exit-preview"/);
    assert.equal(storedSets.length, setsBefore, 'Sample preview must never write to storage');
    assert.equal(rpcs.length, rpcsBefore, 'Sample preview must never trigger background RPCs');

    await main.onclick({
      target: {
        closest() {
          return { dataset: { action: 'exit-preview' } };
        }
      }
    });
    assert.match(main.innerHTML, /data-action="preview-sample"/);
  } finally {
    globalThis.chrome = prevChrome;
    globalThis.location = prevLocation;
    globalThis.document = prevDocument;
  }
});

test('analytics sample preview disables Digest download, strips external sample links, and clears after real data', async () => {
  const prevChrome = globalThis.chrome;
  const prevLocation = globalThis.location;
  const prevDocument = globalThis.document;
  const prevConfirm = globalThis.confirm;
  globalThis.confirm = () => true;
  const storageData = {};
  globalThis.chrome = {
    storage: {
      local: {
        async get(keys) {
          if (typeof keys === 'string') return { [keys]: storageData[keys] };
          return { ...storageData };
        },
        async set(values) {
          Object.assign(storageData, values);
        }
      },
      onChanged: {
        addListener() {}
      }
    }
  };
  globalThis.location = { href: 'chrome-extension://test/analytics/index.html', hash: '#analytics', search: '' };
  globalThis.document = {
    querySelector: () => null,
    createElement: () => ({ className: '', hidden: false, style: {}, setAttribute() {}, click() {} }),
    body: { append() {}, appendChild() {} }
  };
  try {
    const { createAnalyticsView } = await import('../src/options/analytics-view.js');
    const { createAnalyticsRepository } = await import('../src/analytics-db.js');
    const todayKey = new Date().toISOString().slice(0, 10);
    const realAccount = {
      id: '123456',
      handle: 'real_reader',
      daily: { [todayKey]: { Impressions: 1200, Engagements: 80, Likes: 30, Replies: 8, Reposts: 5, Bookmarks: 14 } },
      posts: {
        '999001': {
          id: '999001',
          createdAt: Date.now() - 86400000,
          kind: 'post',
          text: 'Real synced post',
          metrics: { Impressions: 1200, Engagements: 80, Likes: 30, Replies: 8, Reposts: 5, Bookmarks: 14 }
        }
      }
    };
    let hasRealAccount = false;
    let drawerHtml = '';
    const main = {
      innerHTML: '',
      contains() { return false; },
      querySelector() { return null; },
      querySelectorAll() { return []; },
      addEventListener() {}
    };
    const ctx = {
      ai: { configured: false },
      toast() {},
      openDrawer(html) { drawerHtml = html; return {}; },
      closeDrawer() { drawerHtml = ''; },
      guard: fn => fn,
      isDrawerOpen: () => Boolean(drawerHtml),
      async rpc(action) {
        if (action === 'analytics:load') {
          return {
            data: { accounts: hasRealAccount ? { '123456': { id: '123456', handle: 'real_reader' } } : {} },
            sync: { running: false, accounts: {} },
            prefs: { mode: 'manual' }
          };
        }
        if (action === 'analytics:clear') {
          hasRealAccount = false;
          delete storageData.xtocAnalytics;
          return { data: { accounts: {} }, sync: { running: false, accounts: {} }, prefs: { mode: 'manual' } };
        }
        return {};
      }
    };
    const view = createAnalyticsView(ctx);
    await view.render(main);

    await main.onclick({
      target: { closest() { return { dataset: { action: 'preview-sample' } }; } }
    });
    assert.match(main.innerHTML, /Sample preview/);
    assert.doesNotMatch(main.innerHTML, /data-action="digest"/, 'Sample preview must not expose Digest download');
    assert.doesNotMatch(main.innerHTML, /class="a-sync"/, 'Sample preview must not show idle sync status line');

    // Open a sample post drawer and verify no broken external links to sample_reader.
    const sample = createSampleAnalyticsAccount(Date.now());
    const firstPostId = Object.keys(sample.posts)[0];
    const firstPost = postList(sample, { days: 3650 }).find((p) => p.id === firstPostId);
    // Paired positive assertion: non-sample postDrawer DOES emit X links.
    const realDrawerHtml = postDrawer(sample, firstPost, null, { isSample: false });
    assert.match(realDrawerHtml, /https:\/\/x\.com\/sample_reader\/status\//);
    assert.match(realDrawerHtml, /https:\/\/x\.com\/i\/account_analytics\/content\//);

    await main.onclick({
      target: { closest() { return { dataset: { post: firstPostId } }; } }
    });
    assert.ok(drawerHtml.length > 0, 'Sample post drawer should open');
    assert.doesNotMatch(drawerHtml, /https:\/\/x\.com\/sample_reader\/status\//);
    assert.doesNotMatch(drawerHtml, /https:\/\/x\.com\/i\/account_analytics\/content\//);

    // Paired positive assertion: once real data arrives, preview clears, stale sample drawer closes, and Digest appears.
    hasRealAccount = true;
    storageData.xtocAnalytics = { version: 1, accounts: { '123456': realAccount } };
    await view.render(main);
    assert.equal(drawerHtml, '', 'Arriving real data must close stale sample post drawer');
    assert.doesNotMatch(main.innerHTML, /Sample preview/, 'Real data must clear sample preview');
    assert.match(main.innerHTML, /data-action="digest"/, 'Real account must expose Digest download');
    assert.match(main.innerHTML, /class="a-sync"/, 'Real account must show sync status line');

    // Deleting the last real account via #data must return to the opt-in intro card, not resurrect Sample preview.
    await ctx.rpc('analytics:clear', { accountId: '123456' });
    await view.render(main);
    assert.match(main.innerHTML, /data-action="preview-sample"/);
    assert.doesNotMatch(main.innerHTML, /Sample preview/);

    const repo = createAnalyticsRepository({ storage: globalThis.chrome.storage.local });
    await repo.clear();
    await repo.close();
  } finally {
    globalThis.chrome = prevChrome;
    globalThis.location = prevLocation;
    globalThis.document = prevDocument;
    globalThis.confirm = prevConfirm;
  }
});

test('highlights and bookmarks views close an open drawer when its item disappears externally and isolate drawer clicks', async () => {
  const prevDocument = globalThis.document;
  const prevWindow = globalThis.window;
  const prevConfirm = globalThis.confirm;
  globalThis.confirm = () => true;
  globalThis.window = {
    addEventListener() {},
    removeEventListener() {}
  };
  const makeEl = () => ({
    innerHTML: '',
    textContent: '',
    hidden: false,
    disabled: false,
    checked: false,
    indeterminate: false,
    dataset: {},
    style: {},
    classList: { toggle() {}, add() {}, remove() {} },
    addEventListener() {},
    setAttribute() {},
    querySelector() { return makeEl(); },
    querySelectorAll() { return []; },
    append() {},
    appendChild() {}
  });
  globalThis.document = {
    createElement: () => makeEl(),
    querySelector: () => null,
    addEventListener() {},
    removeEventListener() {},
    body: { append() {}, appendChild() {} }
  };
  try {
    const { createHighlightsView } = await import('../src/options/highlights-view.js');
    const { createBookmarksView } = await import('../src/options/bookmarks-view.js');

    const rpcs = [];
    let drawerOpen = false;
    let closeCalls = 0;
    const sharedDrawer = {
      innerHTML: '',
      onclick: null,
      querySelector(sel) {
        if (sel === '#editForm') return { onsubmit: null, elements: { tags: { value: '' }, note: { value: '' } } };
        if (sel === '[data-action="delete-one"]') return { onclick: null };
        if (sel === '[data-action="export-one"]') return { onclick: null };
        return null;
      },
      querySelectorAll() { return []; }
    };
    const state = {
      articles: {
        article_1: { id: 'article_1', title: 'Article 1', canonicalUrl: 'https://x.com/a/status/1', url: 'https://x.com/a/status/1' }
      },
      bookmarks: {
        article_1: { id: 'article_1', title: 'Article 1', markdown: 'Body', tags: [], note: '', capturedAt: '2026-10-01T00:00:00Z' }
      },
      highlights: {
        hl_1: { id: 'hl_1', articleId: 'article_1', text: 'Saved quote', tags: [], note: '', createdAt: '2026-10-01T00:00:00Z', updatedAt: '2026-10-01T00:00:00Z' }
      }
    };
    const ctx = {
      state,
      ai: { configured: false },
      dirty: false,
      toast() {},
      guard: fn => fn,
      confirmDiscard: () => true,
      openDrawer(html) {
        sharedDrawer.innerHTML = html;
        drawerOpen = true;
        return sharedDrawer;
      },
      isDrawerOpen: () => drawerOpen,
      closeDrawer() {
        drawerOpen = false;
        closeCalls++;
      },
      async reload() {},
      async rpc(action, payload) {
        rpcs.push({ action, payload });
        return {};
      }
    };

    const makeContainer = () => {
      const ids = {
        list: makeEl(),
        subtitle: makeEl(),
        selectAll: makeEl(),
        selectionBar: makeEl(),
        selectionCount: makeEl(),
        search: makeEl(),
        tagFilter: makeEl(),
        exportMenu: makeEl(),
        exportLabel: makeEl()
      };
      return {
        innerHTML: '',
        onclick: null,
        onchange: null,
        oninput: null,
        querySelector(sel) {
          const id = sel.startsWith('#') ? sel.slice(1) : '';
          return ids[id] || makeEl();
        },
        querySelectorAll() { return []; }
      };
    };

    const bookmarksView = createBookmarksView(ctx);
    const highlightsView = createHighlightsView(ctx);

    // 1. Open bookmark drawer (binds sharedDrawer.onclick), then open highlight drawer on the same drawer element.
    bookmarksView.render(makeContainer());
    bookmarksView.open('article_1');
    assert.equal(typeof sharedDrawer.onclick, 'function');

    const hlMain = makeContainer();
    highlightsView.render(hlMain);
    await hlMain.onclick({ target: { closest() { return { dataset: { open: 'hl_1' } }; } } });
    assert.equal(drawerOpen, true);

    // Clicking delete-one in the highlight drawer must NOT invoke bookmark deletion via stale sharedDrawer.onclick.
    await sharedDrawer.onclick?.({ target: { closest() { return { dataset: { action: 'delete-one' } }; } } });
    assert.ok(
      !rpcs.some((r) => r.action === 'library:delete' && r.payload?.type === 'bookmark'),
      'Highlight drawer delete-one must never fire stale bookmark drawer handler'
    );

    // 2. External deletion while highlight drawer is open must close the drawer on re-render.
    await hlMain.onclick({ target: { closest() { return { dataset: { open: 'hl_1' } }; } } });
    assert.equal(drawerOpen, true);
    delete state.highlights.hl_1;
    const closesBefore = closeCalls;
    highlightsView.render(hlMain);
    assert.equal(drawerOpen, false, 'Highlight view must close zombie drawer when open highlight disappears');
    assert.equal(closeCalls, closesBefore + 1);

    // 3. External deletion while bookmark drawer is open must close the drawer on re-render.
    const bmMain = makeContainer();
    bookmarksView.render(bmMain);
    bookmarksView.open('article_1');
    assert.equal(drawerOpen, true);
    delete state.bookmarks.article_1;
    const bmClosesBefore = closeCalls;
    bookmarksView.render(bmMain);
    assert.equal(drawerOpen, false, 'Bookmarks view must close zombie drawer when open bookmark disappears');
    assert.equal(closeCalls, bmClosesBefore + 1);
  } finally {
    globalThis.document = prevDocument;
    globalThis.window = prevWindow;
    globalThis.confirm = prevConfirm;
  }
});

test('library views preserve list DOM on checkbox/drawer toggles, expose row jump and openHighlight, and disable empty filtered export', async () => {
  const prevDocument = globalThis.document;
  const prevWindow = globalThis.window;
  globalThis.window = { addEventListener() {}, removeEventListener() {} };
  const makeEl = () => {
    const listeners = {};
    const children = [];
    const el = {
      innerHTML: '',
      textContent: '',
      value: '',
      hidden: false,
      disabled: false,
      checked: false,
      indeterminate: false,
      dataset: {},
      style: {},
      classList: {
        _set: new Set(),
        toggle(cls, force) { force === undefined ? (this._set.has(cls) ? this._set.delete(cls) : this._set.add(cls)) : (force ? this._set.add(cls) : this._set.delete(cls)); },
        add(cls) { this._set.add(cls); },
        remove(cls) { this._set.delete(cls); },
        contains(cls) { return this._set.has(cls); }
      },
      addEventListener(type, fn) { (listeners[type] ||= []).push(fn); },
      dispatch(type, event) { (listeners[type] || []).forEach((fn) => fn(event)); },
      setAttribute() {},
      focus() {},
      querySelector(sel) {
        if (sel === 'input') return el._input || (el._input = makeEl());
        if (sel === '[data-action="clear-search"]') return el._clear || (el._clear = makeEl());
        if (sel === 'button') return el._button || (el._button = makeEl());
        return makeEl();
      },
      querySelectorAll() { return children; },
      append(...nodes) { children.push(...nodes); },
      appendChild(node) { children.push(node); }
    };
    return el;
  };
  globalThis.document = {
    createElement: () => makeEl(),
    querySelector: () => null,
    addEventListener() {},
    removeEventListener() {},
    body: { append() {}, appendChild() {} }
  };
  try {
    const { createHighlightsView } = await import('../src/options/highlights-view.js');
    const { createBookmarksView } = await import('../src/options/bookmarks-view.js');
    let openedHighlight = '';
    const sharedDrawer = {
      innerHTML: '',
      onclick: null,
      querySelector() { return { onsubmit: null, elements: { tags: { value: '' }, note: { value: '' } } }; }
    };
    const state = {
      articles: {
        article_1: { id: 'article_1', title: 'Local-first', canonicalUrl: 'https://x.com/a/status/1', url: 'https://x.com/a/status/1' }
      },
      bookmarks: {
        article_1: { id: 'article_1', title: 'Local-first', markdown: 'Body', tags: ['sync'], note: '', capturedAt: '2026-10-01T00:00:00Z' }
      },
      highlights: {
        hl_1: { id: 'hl_1', articleId: 'article_1', text: 'CRDTs solved text', tags: ['sync'], note: '', createdAt: '2026-10-01T00:00:00Z', updatedAt: '2026-10-01T00:00:00Z' }
      }
    };
    const ctx = {
      state,
      ai: { configured: false },
      dirty: false,
      toast() {},
      guard: (fn) => fn,
      confirmDiscard: () => true,
      openDrawer(html) { sharedDrawer.innerHTML = html; return sharedDrawer; },
      isDrawerOpen: () => Boolean(sharedDrawer.innerHTML),
      closeDrawer() { sharedDrawer.innerHTML = ''; },
      openHighlight(id) { openedHighlight = id; },
      async reload() {},
      async rpc() { return {}; }
    };
    const makeContainer = () => {
      const list = makeEl();
      let listWrites = 0;
      const listProxy = new Proxy(list, {
        set(target, prop, value) {
          if (prop === 'innerHTML') listWrites++;
          target[prop] = value;
          return true;
        }
      });
      const els = {
        '#list': listProxy,
        '#subtitle': makeEl(),
        '#selectAll': makeEl(),
        '#selectionCount': makeEl(),
        '#search': makeEl(),
        '#tagFilter': makeEl(),
        '#exportMenu': makeEl(),
        '#exportLabel': makeEl(),
        '.toolbar': makeEl(),
        '[data-action="export"]': makeEl()
      };
      return {
        els,
        get listWrites() { return listWrites; },
        innerHTML: '',
        onclick: null,
        onchange: null,
        oninput: null,
        querySelector(sel) { return els[sel] || makeEl(); },
        querySelectorAll() { return []; }
      };
    };

    const hlView = createHighlightsView(ctx);
    const hlMain = makeContainer();
    hlView.render(hlMain);
    assert.match(hlMain.els['#list'].innerHTML, /class="icon-btn row-jump"/);
    assert.match(hlMain.els['#list'].innerHTML, /#xtoc-hl=hl_1/);
    assert.equal(hlMain.els['#subtitle'].textContent, '1 article');
    const writesAfterRender = hlMain.listWrites;

    // Checkbox toggle and drawer open/close must not wipe #list.
    hlMain.onchange({ target: { dataset: { select: 'hl_1' }, checked: true } });
    assert.equal(hlMain.listWrites, writesAfterRender);
    await hlMain.onclick({ target: { closest() { return { dataset: { open: 'hl_1' } }; } } });
    assert.equal(hlMain.listWrites, writesAfterRender);
    hlView.onDrawerClose();
    assert.equal(hlMain.listWrites, writesAfterRender);

    // Bookmark drawer links to ctx.openHighlight and disables Export when filtered to zero.
    const bmView = createBookmarksView(ctx);
    const bmMain = makeContainer();
    bmView.render(bmMain);
    assert.equal(bmMain.els['#subtitle'].textContent, '');
    assert.equal(bmMain.els['[data-action="export"]'].disabled, false);
    bmView.open('article_1');
    assert.match(sharedDrawer.innerHTML, /data-action="open-highlight" data-id="hl_1"/);
    await sharedDrawer.onclick({ target: { closest() { return { dataset: { action: 'open-highlight', id: 'hl_1' } }; } } });
    assert.equal(openedHighlight, 'hl_1');

    // Filter bookmarks to zero matches -> Export becomes disabled.
    const searchInput = bmMain.els['#search'].querySelector('input');
    searchInput.value = 'no-match-xyz';
    searchInput.dispatch('input', { stopPropagation() {} });
    assert.equal(bmMain.els['[data-action="export"]'].disabled, true);
  } finally {
    globalThis.document = prevDocument;
    globalThis.window = prevWindow;
  }
});

test('data view hides single/empty account picker, disables inert buttons, and keeps CSV input keyboard-reachable', async () => {
  const prevChrome = globalThis.chrome;
  const prevLocation = globalThis.location;
  const prevDocument = globalThis.document;
  globalThis.chrome = {
    storage: { local: { async get() { return {}; }, async set() {} } }
  };
  globalThis.location = { href: 'chrome-extension://test/analytics/index.html#data', hash: '#data', search: '' };
  globalThis.document = {
    createElement: () => ({ value: '', textContent: '' })
  };
  try {
    const { createDataView } = await import('../src/options/data-view.js');
    const makeEl = () => ({ hidden: false, disabled: false, value: '', textContent: '', replaceChildren() {} });
    const els = {
      '#accountField': makeEl(),
      '[data-action="sync-account"]': makeEl(),
      '#dataCounts': makeEl(),
      '#dataStatus': makeEl(),
      '[data-action="sync-now"]': makeEl(),
      '[data-action="pause-sync"]': makeEl(),
      '[data-action="clear-analytics"]': makeEl(),
      '[data-action="sync-mode"]': makeEl()
    };
    const main = {
      innerHTML: '',
      onclick: null,
      onchange: null,
      oninput: null,
      querySelector(sel) { return els[sel] || makeEl(); }
    };
    let payload = { data: { accounts: {} }, sync: { running: false, accounts: {} }, prefs: { mode: 'manual' } };
    const ctx = { toast() {}, guard: (fn) => fn, async rpc() { return payload; } };
    const view = createDataView(ctx);
    await view.render(main);
    assert.match(main.innerHTML, /class="visually-hidden" type="file"/);
    assert.doesNotMatch(main.innerHTML, /type="file"[^>]*\bhidden\b/);
    assert.equal(els['#accountField'].hidden, true);
    assert.equal(els['[data-action="pause-sync"]'].disabled, true);
    assert.equal(els['[data-action="clear-analytics"]'].disabled, true);

    payload = {
      data: {
        accounts: {
          '1': { id: '1', handle: 'one', counts: { daily: 7, posts: 2 } },
          '2': { id: '2', handle: 'two', counts: { daily: 3, posts: 1 } }
        }
      },
      sync: { running: true, accounts: {} },
      prefs: { mode: 'visit' }
    };
    await view.render(main);
    assert.equal(els['#accountField'].hidden, false);
    assert.equal(els['[data-action="sync-now"]'].disabled, true);
    assert.equal(els['[data-action="pause-sync"]'].disabled, false);
    assert.equal(els['[data-action="clear-analytics"]'].disabled, false);
  } finally {
    globalThis.chrome = prevChrome;
    globalThis.location = prevLocation;
    globalThis.document = prevDocument;
  }
});

test('analytics CSV hints link to #data and charts/posts expose keyboard accessibility', async () => {
  const { coverageNote, findingsCard, postsCard } = await import('../src/options/analytics-sections.js');
  const { barList, divergingColumns, heatmap } = await import('../src/options/analytics-charts.js');
  assert.match(coverageNote({ coverage: 3, days: 28 }), /<a href="#data">Import an overview CSV<\/a>/);
  assert.match(findingsCard([], { comparable: false }), /<a href="#data">Import daily overview data<\/a>/);
  const sample = createSampleAnalyticsAccount(Date.parse('2026-11-16T12:00:00Z'));
  const posts = postList(sample, { days: 28, today: Date.parse('2026-11-16T12:00:00Z') });
  const postsHtml = postsCard(sample, posts, { sort: 'impressions', kind: 'all', limit: 5 });
  assert.match(postsHtml, /<button type="button" class="a-post-btn" data-post="/);
  assert.doesNotMatch(postsHtml, /<tr[^>]*tabindex="0"/);
  assert.match(divergingColumns({ days: ['2026-11-15'], up: [2], down: [1], upLabel: 'Follows', downLabel: 'Unfollows' }), /class="viz-col" tabindex="0"/);
  assert.match(barList([{ label: 'Text', value: 100 }]), /class="viz-bar-row" tabindex="0"/);
  const grid = Array.from({ length: 7 }, () => Array.from({ length: 24 }, () => ({ value: null })));
  grid[1][9] = { value: 42, count: 2 };
  const heatHtml = heatmap(grid, { label: 'Posts', unit: 'impressions' });
  assert.match(heatHtml, /<details class="viz-table">/);
  assert.match(heatHtml, /<td>Mon<\/td><td>09:00<\/td><td>42<\/td>/);
});

test('in-flight Analytics and Data async actions do not overwrite main after route switches', async () => {
  const prevChrome = globalThis.chrome;
  const prevLocation = globalThis.location;
  const prevDocument = globalThis.document;
  globalThis.chrome = {
    storage: {
      local: { async get() { return {}; }, async set() {} },
      onChanged: { addListener() {} }
    }
  };
  globalThis.location = { href: 'chrome-extension://test/analytics/index.html#analytics', hash: '#analytics', search: '' };
  globalThis.document = {
    querySelector: () => null,
    createElement: () => ({ value: '', textContent: '', className: '', hidden: false, style: {}, setAttribute() {} }),
    body: { append() {}, appendChild() {} }
  };
  try {
    const { createAnalyticsView } = await import('../src/options/analytics-view.js');
    const { createDataView } = await import('../src/options/data-view.js');
    let resolvePause;
    let resolveDataLoad;
    const main = {
      innerHTML: '',
      contains() { return false; },
      querySelector() { return null; },
      querySelectorAll() { return []; },
      addEventListener() {}
    };
    const analyticsCtx = {
      ai: { configured: false },
      toast() {},
      closeDrawer() {},
      guard: (fn) => fn,
      isDrawerOpen: () => false,
      async rpc(action) {
        if (action === 'analytics:pause') {
          await new Promise((r) => { resolvePause = r; });
          return {};
        }
        return { data: { accounts: {} }, sync: { running: true, accounts: {} }, prefs: { mode: 'manual' } };
      }
    };
    const analyticsView = createAnalyticsView(analyticsCtx);
    await analyticsView.render(main);
    assert.match(main.innerHTML, /data-action="pause-sync"/);

    // Start pause-sync on #analytics, then switch to #data before it resolves.
    const pausing = main.onclick({ target: { closest() { return { dataset: { action: 'pause-sync' } }; } } });
    globalThis.location.hash = '#data';
    main.innerHTML = '<section id="data-view-sentinel"></section>';
    resolvePause();
    await pausing;
    assert.equal(
      main.innerHTML,
      '<section id="data-view-sentinel"></section>',
      'Late Analytics render must not overwrite #data DOM'
    );

    // Sibling: start Data refresh on #data, then switch back to #analytics before it resolves.
    const touched = [];
    const dataMain = {
      innerHTML: '',
      querySelector(sel) {
        touched.push(sel);
        return { hidden: false, disabled: false, value: '', textContent: '', replaceChildren() {} };
      }
    };
    const dataCtx = {
      toast() {},
      guard: (fn) => fn,
      async rpc() {
        await new Promise((r) => { resolveDataLoad = r; });
        return { data: { accounts: {} }, sync: { running: false, accounts: {} }, prefs: { mode: 'manual' } };
      }
    };
    const dataView = createDataView(dataCtx);
    const refreshing = dataView.render(dataMain);
    globalThis.location.hash = '#analytics';
    touched.length = 0;
    resolveDataLoad();
    await refreshing;
    assert.deepEqual(touched, [], 'Late Data refresh must not touch #analytics controls');
  } finally {
    globalThis.chrome = prevChrome;
    globalThis.location = prevLocation;
    globalThis.document = prevDocument;
  }
});

test('analytics view handles unknown hashes, focuses post button on drawer close, and recovers from failed sync', async () => {
  const prevChrome = globalThis.chrome;
  const prevLocation = globalThis.location;
  const prevDocument = globalThis.document;
  const prevCSS = globalThis.CSS;
  globalThis.chrome = {
    storage: {
      local: { async get() { return {}; }, async set() {} },
      onChanged: { addListener() {} }
    }
  };
  globalThis.location = { href: 'chrome-extension://test/analytics/index.html#unknown', hash: '#unknown', search: '' };
  globalThis.document = {
    querySelector: () => null,
    createElement: () => ({ className: '', hidden: false, style: {}, setAttribute() {} }),
    body: { append() {}, appendChild() {} }
  };
  globalThis.CSS = { escape: (value) => String(value) };
  try {
    const { createAnalyticsView } = await import('../src/options/analytics-view.js');
    const queriedSelectors = [];
    let drawerOpts = null;
    const postBtn = { tagName: 'BUTTON', isConnected: true };
    const postRow = { tagName: 'TR', isConnected: true };
    const main = {
      innerHTML: '',
      contains() { return false; },
      querySelector(sel) {
        queriedSelectors.push(sel);
        if (sel.startsWith('button[data-post=')) return postBtn;
        if (sel.startsWith('[data-post=')) return postRow;
        return null;
      },
      querySelectorAll() { return []; },
      addEventListener() {}
    };
    const ctx = {
      ai: { configured: false },
      toast() {},
      openDrawer(_html, opts) { drawerOpts = opts; return {}; },
      closeDrawer() {},
      guard: (fn) => fn,
      isDrawerOpen: () => false,
      async rpc(action) {
        if (action === 'analytics:sync') throw new Error('Sync failed');
        return { data: { accounts: {} }, sync: { running: false, accounts: {} }, prefs: { mode: 'manual' } };
      }
    };
    const view = createAnalyticsView(ctx);
    await view.render(main);
    assert.match(main.innerHTML, /data-action="preview-sample"/, 'Unrecognized hash must fall back to Analytics view');

    // Open sample preview and click a post row; returnFocus must target the focusable button, not <tr>.
    await main.onclick({ target: { closest() { return { dataset: { action: 'preview-sample' } }; } } });
    const sample = createSampleAnalyticsAccount(Date.now());
    const firstPostId = Object.keys(sample.posts)[0];
    await main.onclick({ target: { closest() { return { dataset: { post: firstPostId } }; } } });
    assert.equal(typeof drawerOpts?.returnFocus, 'function');
    const target = drawerOpts.returnFocus();
    assert.equal(target, postBtn, 'returnFocus must return button[data-post], not non-focusable <tr>');
    assert.ok(queriedSelectors.some((sel) => sel === `button[data-post="${firstPostId}"]`));

    // Exit preview and trigger a failing Sync from X; button must not stay stuck in Syncing….
    await main.onclick({ target: { closest() { return { dataset: { action: 'exit-preview' } }; } } });
    await assert.rejects(
      () => main.onclick({ target: { closest() { return { dataset: { action: 'sync' } }; } } }),
      /Sync failed/
    );
    assert.doesNotMatch(main.innerHTML, /Syncing…/, 'Failed sync must clear optimistic Syncing… state');
    assert.match(main.innerHTML, /data-action="sync">Sync from X</);
    assert.match(main.innerHTML, /Sync failed/);
  } finally {
    globalThis.chrome = prevChrome;
    globalThis.location = prevLocation;
    globalThis.document = prevDocument;
    globalThis.CSS = prevCSS;
  }
});

test('highlights view renders Underline and Comment badges and saves style switches from the detail drawer', async () => {
  const prevDocument = globalThis.document;
  const prevWindow = globalThis.window;
  globalThis.window = { addEventListener() {}, removeEventListener() {} };
  const makeEl = () => ({
    innerHTML: '',
    textContent: '',
    value: '',
    hidden: false,
    disabled: false,
    checked: false,
    indeterminate: false,
    dataset: {},
    style: {},
    classList: { toggle() {}, add() {}, remove() {} },
    addEventListener() {},
    setAttribute() {},
    querySelector() { return makeEl(); },
    querySelectorAll() { return []; },
    append() {},
    appendChild() {}
  });
  globalThis.document = {
    createElement: () => makeEl(),
    querySelector: () => null,
    addEventListener() {},
    removeEventListener() {},
    body: { append() {}, appendChild() {} }
  };
  try {
    const { createHighlightsView } = await import('../src/options/highlights-view.js');
    const { mutate } = await import('../src/library/model.js');
    const rpcs = [];
    const styleInput = { value: '' };
    const tagsInput = { value: '' };
    const noteInput = { value: '' };
    const styleBtns = [
      { dataset: { styleChoice: 'highlight' }, attrs: {}, setAttribute(k, v) { this.attrs[k] = v; } },
      { dataset: { styleChoice: 'underline' }, attrs: {}, setAttribute(k, v) { this.attrs[k] = v; } },
      { dataset: { styleChoice: 'comment' }, attrs: {}, setAttribute(k, v) { this.attrs[k] = v; } }
    ];
    const editForm = {
      onsubmit: null,
      elements: {
        style: styleInput,
        tags: tagsInput,
        note: noteInput
      }
    };
    const drawer = {
      innerHTML: '',
      onclick: null,
      querySelector(sel) {
        if (sel === '#editForm') return editForm;
        if (sel === 'input[name="style"]') return styleInput;
        return null;
      },
      querySelectorAll(sel) {
        if (sel === '[data-style-choice]') return styleBtns;
        return [];
      }
    };
    const state = {
      articles: {
        article_1: { id: 'article_1', title: 'Systems', canonicalUrl: 'https://x.com/a/status/1', url: 'https://x.com/a/status/1' }
      },
      bookmarks: {},
      highlights: {
        hl_u: {
          id: 'hl_u',
          articleId: 'article_1',
          text: 'Underlined sentence',
          style: 'underline',
          tags: ['reading'],
          note: '',
          createdAt: '2026-10-01T00:00:00Z',
          updatedAt: '2026-10-01T00:00:00Z'
        },
        hl_c: {
          id: 'hl_c',
          articleId: 'article_1',
          text: 'Commented sentence',
          style: 'comment',
          tags: [],
          note: 'Interesting framing',
          createdAt: '2026-10-01T00:00:00Z',
          updatedAt: '2026-10-01T00:00:00Z'
        },
        hl_h: {
          id: 'hl_h',
          articleId: 'article_1',
          text: 'Highlighted sentence',
          style: 'highlight',
          tags: [],
          note: '',
          createdAt: '2026-10-01T00:00:00Z',
          updatedAt: '2026-10-01T00:00:00Z'
        }
      }
    };
    const ctx = {
      state,
      ai: { configured: false },
      dirty: false,
      toast() {},
      guard: (fn) => fn,
      confirmDiscard: () => true,
      openDrawer(html) {
        drawer.innerHTML = html;
        const styleMatch = html.match(/name="style"\s+value="([^"]*)"/);
        const tagsMatch = html.match(/name="tags"\s+value="([^"]*)"/);
        const noteMatch = html.match(/name="note"[^>]*>([\s\S]*?)<\/textarea>/);
        styleInput.value = styleMatch ? styleMatch[1] : '';
        tagsInput.value = tagsMatch ? tagsMatch[1] : '';
        noteInput.value = noteMatch ? noteMatch[1] : '';
        for (const btn of styleBtns) {
          const pressedMatch = html.match(
            new RegExp(`data-style-choice="${btn.dataset.styleChoice}"\\s+aria-pressed="([^"]*)"`)
          );
          btn.attrs['aria-pressed'] = pressedMatch ? pressedMatch[1] : '';
        }
        return drawer;
      },
      isDrawerOpen: () => Boolean(drawer.innerHTML),
      closeDrawer() { drawer.innerHTML = ''; },
      async reload() {},
      async rpc(action, payload) {
        rpcs.push({ action, payload });
        if (action === 'library:edit') {
          mutate(state, 'edit', payload, '2026-12-31T00:00:00Z');
        }
        return {};
      }
    };
    const els = {
      '#list': makeEl(),
      '#subtitle': makeEl(),
      '#selectAll': makeEl(),
      '#selectionCount': makeEl(),
      '#search': makeEl(),
      '#tagFilter': makeEl(),
      '#exportMenu': makeEl(),
      '#exportLabel': makeEl(),
      '.toolbar': makeEl()
    };
    const main = {
      innerHTML: '',
      onclick: null,
      onchange: null,
      oninput: null,
      querySelector(sel) { return els[sel] || makeEl(); },
      querySelectorAll() { return []; }
    };

    const view = createHighlightsView(ctx);
    view.render(main);
    assert.match(els['#list'].innerHTML, /class="meta-kind" data-style="underline">Underline</);
    assert.match(els['#list'].innerHTML, /class="meta-kind" data-style="comment">Comment</);
    assert.match(els['#list'].innerHTML, /title="Has comment"/);
    assert.equal(
      (els['#list'].innerHTML.match(/data-style="underline"/g) || []).length,
      1,
      'Only underlined highlights should show the Underline badge'
    );
    assert.equal(
      (els['#list'].innerHTML.match(/data-style="comment"/g) || []).length,
      1,
      'Only comment-style highlights should show the Comment badge'
    );

    await main.onclick({ target: { closest() { return { dataset: { open: 'hl_u' } }; } } });
    assert.match(drawer.innerHTML, /<span class="eyebrow">Underline<\/span>/);
    assert.equal(styleInput.value, 'underline');
    assert.equal(tagsInput.value, 'reading');
    assert.equal(noteInput.value, '');
    assert.match(drawer.innerHTML, /data-style-choice="underline" aria-pressed="true"/);
    assert.match(drawer.innerHTML, /data-style-choice="comment" aria-pressed="false"/);
    assert.match(drawer.innerHTML, /<span>Comment<\/span><textarea class="input" name="note"/);

    await drawer.onclick({ target: { closest() { return { dataset: { styleChoice: 'comment' } }; } } });
    assert.equal(styleInput.value, 'comment');
    assert.equal(styleBtns[0].attrs['aria-pressed'], 'false');
    assert.equal(styleBtns[1].attrs['aria-pressed'], 'false');
    assert.equal(styleBtns[2].attrs['aria-pressed'], 'true');
    assert.equal(ctx.dirty, true);

    noteInput.value = 'Worth revisiting';
    await editForm.onsubmit({ preventDefault() {}, target: editForm });
    assert.equal(rpcs.length, 1);
    assert.equal(rpcs[0].action, 'library:edit');
    assert.equal(rpcs[0].payload.style, 'comment');
    assert.equal(rpcs[0].payload.note, 'Worth revisiting');
    assert.deepEqual(rpcs[0].payload.tags, ['reading']);
    assert.equal(ctx.dirty, false);

    // Opening a comment-only highlight hydrates Comment eyebrow and active comment style choice.
    await main.onclick({ target: { closest() { return { dataset: { open: 'hl_c' } }; } } });
    assert.match(drawer.innerHTML, /<span class="eyebrow">Comment<\/span>/);
    assert.equal(styleInput.value, 'comment');
    assert.equal(noteInput.value, 'Interesting framing');
    assert.equal(tagsInput.value, '');
    assert.equal(styleBtns[2].attrs['aria-pressed'], 'true');

    // Submitting a comment-only highlight with empty note and tags is rejected by model validation.
    noteInput.value = '   ';
    tagsInput.value = '';
    ctx.dirty = true;
    await assert.rejects(
      () => editForm.onsubmit({ preventDefault() {}, target: editForm }),
      /Add a comment or tag, or choose Highlight or Underline\./
    );
    assert.equal(ctx.dirty, true);
  } finally {
    globalThis.document = prevDocument;
    globalThis.window = prevWindow;
  }
});

test('bookmarks drawer renders Underline and Comment badges for linked highlights', async () => {
  const prevDocument = globalThis.document;
  const prevWindow = globalThis.window;
  globalThis.window = { addEventListener() {}, removeEventListener() {} };
  const makeEl = () => ({
    innerHTML: '',
    textContent: '',
    value: '',
    hidden: false,
    disabled: false,
    checked: false,
    indeterminate: false,
    dataset: {},
    style: {},
    classList: { toggle() {}, add() {}, remove() {} },
    addEventListener() {},
    setAttribute() {},
    querySelector() { return makeEl(); },
    querySelectorAll() { return []; },
    append() {},
    appendChild() {}
  });
  globalThis.document = {
    createElement: () => makeEl(),
    querySelector: () => null,
    addEventListener() {},
    removeEventListener() {},
    body: { append() {}, appendChild() {} }
  };
  try {
    const { createBookmarksView } = await import('../src/options/bookmarks-view.js');
    const drawer = {
      innerHTML: '',
      onclick: null,
      querySelector() { return makeEl(); },
      querySelectorAll() { return []; }
    };
    const state = {
      articles: {
        article_1: {
          id: 'article_1',
          title: 'Systems',
          canonicalUrl: 'https://x.com/a/status/1',
          url: 'https://x.com/a/status/1'
        }
      },
      bookmarks: {
        article_1: {
          id: 'article_1',
          markdown: 'Article body',
          tags: [],
          note: '',
          capturedAt: '2026-10-01T00:00:00Z',
          updatedAt: '2026-10-01T00:00:00Z'
        }
      },
      highlights: {
        hl_u: {
          id: 'hl_u',
          articleId: 'article_1',
          text: 'Underlined sentence',
          style: 'underline',
          tags: [],
          note: '',
          createdAt: '2026-10-01T00:00:00Z',
          updatedAt: '2026-10-01T00:00:00Z'
        },
        hl_c: {
          id: 'hl_c',
          articleId: 'article_1',
          text: 'Commented sentence',
          style: 'comment',
          tags: [],
          note: 'My note',
          createdAt: '2026-10-02T00:00:00Z',
          updatedAt: '2026-10-02T00:00:00Z'
        },
        hl_h: {
          id: 'hl_h',
          articleId: 'article_1',
          text: 'Highlighted sentence',
          style: 'highlight',
          tags: [],
          note: '',
          createdAt: '2026-10-03T00:00:00Z',
          updatedAt: '2026-10-03T00:00:00Z'
        }
      }
    };
    const ctx = {
      state,
      ai: { configured: false },
      dirty: false,
      toast() {},
      guard: (fn) => fn,
      confirmDiscard: () => true,
      openDrawer(html) {
        drawer.innerHTML = html;
        return drawer;
      },
      isDrawerOpen: () => Boolean(drawer.innerHTML),
      closeDrawer() { drawer.innerHTML = ''; },
      async reload() {},
      async rpc() { return {}; }
    };
    const els = {
      '#list': makeEl(),
      '#subtitle': makeEl(),
      '#selectAll': makeEl(),
      '#selectionCount': makeEl(),
      '#search': makeEl(),
      '#tagFilter': makeEl(),
      '#exportMenu': makeEl(),
      '#exportLabel': makeEl(),
      '.toolbar': makeEl()
    };
    const main = {
      innerHTML: '',
      onclick: null,
      onchange: null,
      oninput: null,
      querySelector(sel) { return els[sel] || makeEl(); },
      querySelectorAll() { return []; }
    };

    const view = createBookmarksView(ctx);
    view.render(main);
    await main.onclick({ target: { closest() { return { dataset: { open: 'article_1' } }; } } });
    assert.match(drawer.innerHTML, /class="meta-kind" data-style="underline">Underline</);
    assert.match(drawer.innerHTML, /class="meta-kind" data-style="comment">Comment</);
    assert.doesNotMatch(drawer.innerHTML, /class="meta-kind" data-style="highlight"/);
  } finally {
    globalThis.document = prevDocument;
    globalThis.window = prevWindow;
  }
});
