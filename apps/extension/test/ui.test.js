import test from 'node:test';
import assert from 'node:assert/strict';
import { bookmarkDate, formatDate } from '../src/options/ui.js';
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
    title: 'Saved to XIndex'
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
    assert.match(main.innerHTML, /Optional · Requires X Premium · Local only/);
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
