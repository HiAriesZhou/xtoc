import test from 'node:test';
import assert from 'node:assert/strict';
import { bookmarkDate, formatDate } from '../src/options/ui.js';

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
