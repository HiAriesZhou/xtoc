import test from 'node:test';
import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';

let listener, menuListener;
const tabMessages = [];
let failWrite = false;
let localWrites = 0;
let localGetCalls = [];
let local = {},
  session = {};
const area = (ref) => ({
  async get(keys) {
    await new Promise((r) => setTimeout(r, 1));
    if (ref() === local) localGetCalls.push(keys);
    const data = ref();
    return Object.fromEntries(
      (keys === null ? Object.keys(data) : Array.isArray(keys) ? keys : [keys])
        .filter((k) => Object.hasOwn(data, k))
        .map((k) => [k, structuredClone(data[k])])
    );
  },
  async set(data) {
    await new Promise((r) => setTimeout(r, 1));
    if (failWrite && ref() === local) throw new Error('QUOTA');
    if (ref() === local) localWrites++;
    Object.assign(ref(), structuredClone(data));
  },
  async remove(key) {
    delete ref()[key];
  },
  async setAccessLevel() {}
});
globalThis.chrome = {
  runtime: {
    id: 'test-extension',
    getURL: (p) => `chrome-extension://test-extension/${p}`,
    onInstalled: { addListener() {} },
    onMessage: {
      addListener(fn) {
        listener = fn;
      }
    },
    async openOptionsPage() {}
  },
  storage: { local: area(() => local), session: area(() => session) },
  permissions: {
    async contains() {
      return true;
    }
  },
  contextMenus: { onClicked: { addListener(fn) { menuListener = fn; } } },
  tabs: { async sendMessage(id, message) { tabMessages.push({id, message}); }, onUpdated: { addListener() {} }, onRemoved: { addListener() {} } }
};
await import('../src/background.js');
const trusted = {
  id: 'test-extension',
  url: 'chrome-extension://test-extension/options/index.html'
};
const content = { id: 'test-extension', url: 'https://x.com/example/status/1', tab: { id: 1 } };
const call = (action, payload = {}, sender = trusted) =>
  new Promise((resolve) => listener({ action, payload }, sender, resolve));
test('background serializes concurrent content saves and keeps all records', async () => {
  const results = await Promise.all(
    Array.from({ length: 12 }, (_, i) =>
      call(
        'library:capture',
        {
          article: {
            id: `article_${i}`,
            canonicalUrl: `https://x.com/example/status/${i}`,
            title: `Article ${i}`
          },
          bookmark: { markdown: `Text ${i}` }
        },
        content
      )
    )
  );
  assert.ok(results.every((r) => r.ok));
  assert.equal(Object.keys(local.twitterTocArticles).length, 12);
  assert.equal(Object.keys(local.xtocLibraryItems).length, 12);
});
test('content scripts can save and restore highlights through the background writer', async () => {
  const payload = {
    article: {
      id: 'article_999',
      canonicalUrl: 'https://x.com/example/status/999',
      title: 'Highlight fixture'
    },
    highlight: {
      id: 'highlight_999',
      articleId: 'article_999',
      text: 'Persistent passage',
      contextBefore: 'Before ',
      contextAfter: ' After',
      root: 'longform',
      startOffset: 7,
      endOffset: 25,
      pageUrl: 'https://x.com/example/status/999'
    }
  };
  assert.equal((await call('library:saveHighlight', payload, content)).ok, true);
  const loaded = await call('highlights:load', { articleId: 'article_999' }, content);
  assert.equal(loaded.ok, true);
  assert.equal(loaded.data[0].startOffset, 7);
  assert.equal(loaded.data[0].text, 'Persistent passage');
});

test('content scripts cannot read the library, configure AI, edit or delete', async () => {
  for (const action of [
    'library:load',
    'ai:configure',
    'ai:suggest',
    'library:edit',
    'library:delete'
  ])
    assert.equal((await call(action, {}, content)).ok, false);
  assert.equal(
    (await call('library:capture', {}, { ...content, url: 'https://x.com.evil.test/' })).ok,
    false
  );
});

test('highlights:edit and highlights:delete only allow the owning X article page', async () => {
  const pageSender = { id: 'test-extension', url: 'https://x.com/example/status/999', tab: { id: 2 } };
  const otherArticleSender = { id: 'test-extension', url: 'https://x.com/example/status/1', tab: { id: 1 } };
  const evilSender = { id: 'test-extension', url: 'https://x.com.evil.test/example/status/999', tab: { id: 3 } };

  // Cross-article and non-X senders are rejected.
  assert.equal(
    (await call('highlights:edit', { id: 'highlight_999', tags: ['nope'], note: 'nope' }, otherArticleSender)).ok,
    false
  );
  assert.equal(
    (await call('highlights:edit', { id: 'highlight_999', tags: ['nope'], note: 'nope' }, evilSender)).ok,
    false
  );
  assert.equal(
    (await call('highlights:delete', { id: 'highlight_999' }, otherArticleSender)).ok,
    false
  );

  // Same-article X tab can edit tags/note and delete.
  const edited = await call(
    'highlights:edit',
    { id: 'highlight_999', tags: ['reading', 'AI'], note: 'Key insight' },
    pageSender
  );
  assert.equal(edited.ok, true);
  assert.deepEqual(edited.data.highlight.tags, ['reading', 'AI']);
  assert.equal(edited.data.highlight.note, 'Key insight');

  const deleted = await call('highlights:delete', { id: 'highlight_999' }, pageSender);
  assert.equal(deleted.ok, true);
  assert.equal(local.twitterTocExcerpts.highlight_999, undefined);
});

test('highlights:edit and highlights:delete support Focus mode /article/<id> when owning canonical status', async () => {
  const statusSender = { id: 'test-extension', url: 'https://x.com/focusauthor/status/888', tab: { id: 4 } };
  const focusSender = { id: 'test-extension', url: 'https://x.com/focusauthor/article/777777', tab: { id: 5 } };
  const otherAuthorFocusSender = { id: 'test-extension', url: 'https://x.com/otheruser/article/777777', tab: { id: 6 } };
  const otherStatusSender = { id: 'test-extension', url: 'https://x.com/focusauthor/status/111', tab: { id: 7 } };

  const saved = await call(
    'library:saveHighlight',
    {
      article: {
        id: 'article_888',
        canonicalUrl: 'https://x.com/focusauthor/status/888',
        authorHandle: '@focusauthor',
        title: 'Focus mode article'
      },
      highlight: {
        id: 'highlight_focus_1',
        articleId: 'article_888',
        text: 'Focus mode passage',
        root: 'longform',
        startOffset: 0,
        endOffset: 18,
        pageUrl: 'https://x.com/focusauthor/status/888'
      }
    },
    statusSender
  );
  assert.equal(saved.ok, true);

  // Another author's Focus-mode tab or a different status tab must be rejected even if it claims article_888.
  assert.equal(
    (
      await call(
        'highlights:edit',
        { id: 'highlight_focus_1', articleId: 'article_888', tags: ['bad'], note: 'bad' },
        otherAuthorFocusSender
      )
    ).ok,
    false
  );
  assert.equal(
    (
      await call(
        'highlights:edit',
        { id: 'highlight_focus_1', articleId: 'article_888', tags: ['bad'], note: 'bad' },
        otherStatusSender
      )
    ).ok,
    false
  );

  // Same author's Focus-mode tab claiming the canonical articleId can edit and delete.
  const edited = await call(
    'highlights:edit',
    { id: 'highlight_focus_1', articleId: 'article_888', tags: ['focus'], note: 'Edited in Focus mode' },
    focusSender
  );
  assert.equal(edited.ok, true);
  assert.deepEqual(edited.data.highlight.tags, ['focus']);
  assert.equal(edited.data.highlight.note, 'Edited in Focus mode');

  const deleted = await call(
    'highlights:delete',
    { id: 'highlight_focus_1', articleId: 'article_888' },
    focusSender
  );
  assert.equal(deleted.ok, true);
  assert.equal(local.twitterTocExcerpts.highlight_focus_1, undefined);

  // Deleting an already-deleted highlight succeeds idempotently.
  const deletedAgain = await call(
    'highlights:delete',
    { id: 'highlight_focus_1', articleId: 'article_888' },
    focusSender
  );
  assert.equal(deletedAgain.ok, true);
  assert.equal(deletedAgain.data.alreadyDeleted, true);
});

test('highlights:delete supports article-to-status cross-mode, sender.tab.url fallback, and scoped storage reads', async () => {
  const focusSender = { id: 'test-extension', url: 'https://x.com/bidi_author/article/555555', tab: { id: 8, url: 'https://x.com/bidi_author/article/555555' } };
  const statusSenderViaTab = { id: 'test-extension', url: 'https://x.com/home', tab: { id: 9, url: 'https://x.com/bidi_author/status/444444' } };

  localGetCalls = [];
  const saved = await call(
    'library:saveHighlight',
    {
      article: {
        id: 'article_555555',
        canonicalUrl: 'https://x.com/bidi_author/article/555555',
        authorHandle: '@bidi_author',
        title: 'Bidirectional article'
      },
      highlight: {
        id: 'highlight_bidi_1',
        articleId: 'article_555555',
        text: 'Fast highlight passage',
        root: 'longform',
        startOffset: 0,
        endOffset: 22,
        pageUrl: 'https://x.com/bidi_author/article/555555'
      }
    },
    focusSender
  );
  assert.equal(saved.ok, true);
  // Save and load should not read xtocLibraryItems (bookmarks).
  assert.ok(localGetCalls.length > 0);
  assert.ok(localGetCalls.every((keys) => Array.isArray(keys) && !keys.includes('xtocLibraryItems')));

  localGetCalls = [];
  const loaded = await call('highlights:load', { articleId: 'article_555555' }, focusSender);
  assert.equal(loaded.ok, true);
  assert.deepEqual(localGetCalls, [['twitterTocExcerpts']]);

  // Same author's status tab (matched via sender.tab.url) claiming article_555555 can delete,
  // but a stale expectedUpdatedAt is rejected so concurrent comment edits are never silently removed.
  const staleDelete = await call(
    'highlights:delete',
    { id: 'highlight_bidi_1', articleId: 'article_555555', expectedUpdatedAt: '1999-01-01T00:00:00Z' },
    statusSenderViaTab
  );
  assert.equal(staleDelete.ok, false);
  assert.match(staleDelete.error, /changed in another tab/i);
  assert.ok(local.twitterTocExcerpts.highlight_bidi_1);

  const deleted = await call(
    'highlights:delete',
    {
      id: 'highlight_bidi_1',
      articleId: 'article_555555',
      expectedUpdatedAt: local.twitterTocExcerpts.highlight_bidi_1.updatedAt || ''
    },
    statusSenderViaTab
  );
  assert.equal(deleted.ok, true);
  assert.equal(local.twitterTocExcerpts.highlight_bidi_1, undefined);
});

test('import status is bounded and scoped; duplicate imports avoid storage writes', async () => {
  const payload = {
    article: { id: 'article_900', canonicalUrl: 'https://x.com/example/status/900', title: 'Fixture' },
    bookmark: { markdown: 'Saved preview', fromXBookmarks: true, sortKey: 900 }
  };
  assert.equal((await call('library:capture', payload, content)).ok, true);
  const before = structuredClone(local);
  const writesBefore = localWrites;
  const status = await call('import:status', { ids: ['article_900', 'article_901'] }, content);
  assert.deepEqual(status.data, [{ id: 'article_900', ready: true }, { id: 'article_901', ready: false }]);
  assert.equal((await call('library:capture', payload, content)).data.duplicate, true);
  assert.deepEqual(local, before);
  assert.equal(localWrites, writesBefore);
  for (const action of ['import:status', 'import:checkpoint', 'import:finish']) {
    assert.equal((await call(action, {}, { ...content, url: 'https://example.com/' })).ok, false);
  }
  assert.equal((await call('import:status', { ids: Array(101).fill('article_900') }, content)).ok, false);
  assert.equal((await call('import:checkpoint', { scope: '__proto__' }, content)).ok, false);
});

test('import boundaries persist separately and local deletion invalidates them', async () => {
  const ids = [];
  for (let n = 910; n < 915; n++) {
    ids.push(`article_${n}`);
    assert.equal((await call('library:capture', {
      article: { id: `article_${n}`, canonicalUrl: `https://x.com/example/status/${n}`, title: 'Fixture' },
      bookmark: { markdown: 'Saved preview', fromXBookmarks: true, sortKey: n }
    }, content)).ok, true);
  }
  const scope = '@fixture/bookmarks';
  assert.equal((await call('import:finish', { scope, head: ids, covered: ids, startedAt: 1 }, content)).ok, true);
  assert.deepEqual((await call('import:checkpoint', { scope }, content)).data.head, ids);
  assert.equal((await call('import:checkpoint', { scope }, content)).data.covered, undefined);
  assert.equal((await call('import:checkpoint', { scope: '@other/bookmarks' }, content)).data, null);
  assert.equal((await call('library:load')).data.xtocBookmarkImports, undefined);
  await call('library:delete', { type: 'bookmark', ids: [ids[4]] });
  assert.equal((await call('import:checkpoint', { scope }, content)).data, null);
});
test('failed storage write is non-destructive and does not poison subsequent transactions', async () => {
  const before = structuredClone(local);
  failWrite = true;
  assert.equal(
    (await call('library:edit', { type: 'bookmark', id: 'article_1', tags: ['lost'], note: '' }))
      .ok,
    false
  );
  assert.deepEqual(local, before);
  failWrite = false;
  assert.equal(
    (await call('library:edit', { type: 'bookmark', id: 'article_1', tags: ['kept'], note: '' }))
      .ok,
    true
  );
  assert.deepEqual(local.xtocLibraryItems.article_1.tags, ['kept']);
});
test('AI session configuration never appears in persistent library data', async () => {
  const configured = await call('ai:configure', {
    endpoint: 'https://provider.example/v1',
    model: 'test-model',
    key: 'synthetic-test-only'
  });
  assert.equal(configured.ok, true);
  assert.doesNotMatch(JSON.stringify(local), /synthetic-test-only/);
  assert.doesNotMatch(JSON.stringify(await call('ai:status')), /synthetic-test-only/);
  assert.equal((await call('ai:forget')).ok, true);
  assert.equal(session.xtocAIConfig, undefined);
});

test('switching models keeps the session key; local prefs never contain it', async () => {
  const endpoint = 'https://provider.example/v1';
  assert.equal(
    (
      await call('ai:configure', {
        provider: 'custom',
        endpoint,
        key: 'synthetic-key-2',
        model: ''
      })
    ).ok,
    true
  );
  const status = await call('ai:configure', { provider: 'custom', endpoint, model: 'model-b' });
  assert.equal(status.ok, true);
  assert.deepEqual(status.data, {
    connected: true,
    configured: true,
    remember: false,
    provider: 'custom',
    endpoint,
    model: 'model-b'
  });
  assert.equal(session.xtocAIConfig.key, 'synthetic-key-2');
  assert.deepEqual(local.xtocAIPrefs, {
    provider: 'custom',
    endpoint,
    model: 'model-b',
    remember: false
  });
  assert.equal(
    (await call('ai:configure', { endpoint: 'https://other.example/v1', model: 'x' })).ok,
    false
  );
  await call('ai:forget');
});

test('a remembered key survives a browser restart; Remove key forgets it everywhere', async () => {
  const endpoint = 'https://provider.example/v1';
  await call('ai:configure', {
    provider: 'custom',
    endpoint,
    key: 'synthetic-remembered',
    model: 'm',
    remember: true
  });
  assert.doesNotMatch(JSON.stringify(local), /synthetic-remembered/);
  delete session.xtocAIConfig; // browser restart clears session storage
  const restored = await call('ai:status');
  assert.equal(restored.data.connected, true);
  assert.equal(restored.data.remember, true);
  assert.equal(session.xtocAIConfig.key, 'synthetic-remembered');

  await call('ai:remember', { remember: false });
  delete session.xtocAIConfig;
  assert.equal((await call('ai:status')).data.connected, false);

  await call('ai:configure', {
    provider: 'custom',
    endpoint,
    key: 'synthetic-remembered',
    model: 'm',
    remember: true
  });
  await call('ai:forget');
  assert.equal((await call('ai:status')).data.connected, false);
  assert.equal(local.xtocAIPrefs.remember, false);
});

test('a remembered key is not reused for a different endpoint', async () => {
  await call('ai:configure', {
    provider: 'custom',
    endpoint: 'https://a.example/v1',
    key: 'synthetic-a',
    model: 'm',
    remember: true
  });
  local.xtocAIPrefs = { ...local.xtocAIPrefs, endpoint: 'https://b.example/v1' };
  delete session.xtocAIConfig;
  assert.equal((await call('ai:status')).data.connected, false);
  await call('ai:forget');
});

test('only one AI request runs at a time, even when two arrive together', async () => {
  const endpoint = 'https://provider.example/v1';
  await call('ai:configure', { provider: 'custom', endpoint, key: 'synthetic-key', model: 'm' });
  const originalFetch = globalThis.fetch;
  let requests = 0;
  globalThis.fetch = async () => {
    requests++;
    await new Promise((resolve) => setTimeout(resolve, 20));
    const content = JSON.stringify({ tags: [], summary: '' });
    const body = JSON.stringify({ choices: [{ finish_reason: 'stop', message: { content } }] });
    return { ok: true, status: 200, text: async () => body };
  };
  try {
    // ai:suggest reads the library before sending, which is where the race was.
    const results = await Promise.all([
      call('ai:suggest', { id: 'article_2', requestId: 'a' }),
      call('ai:suggest', { id: 'article_2', requestId: 'b' })
    ]);
    assert.deepEqual(results.map((r) => r.ok).sort(), [false, true]);
    assert.match(results.find((r) => !r.ok).error, /Another AI request/);
    assert.equal(requests, 1);
    assert.equal(
      (await call('ai:test', { requestId: 'c' })).ok,
      true,
      'the slot is released afterwards'
    );
  } finally {
    globalThis.fetch = originalFetch;
    await call('ai:forget');
  }
});

test('analytics messages are limited to their senders', async () => {
  const fromLibraryCapture = await call('analytics:capture', { operation: 'contentPageQuery', body: {} });
  assert.match(fromLibraryCapture.error, /must come from X/);
  const fromXLoad = await call('analytics:load', {}, content);
  assert.match(fromXLoad.error, /Open the Library/);
  const loaded = await call('analytics:load');
  assert.equal(loaded.ok, true);
  assert.deepEqual(loaded.data.data.accounts, {});
  assert.equal(loaded.data.prefs.autoSync, false);
  const elsewhere = await call('analytics:capture', { operation: 'contentPageQuery', body: { data: null } }, content);
  assert.deepEqual(elsewhere.data, { stored: false });
  const analyticsPage = { ...content, url: 'https://x.com/i/account_analytics/content/' };
  const bad = await call('analytics:capture', { operation: 'contentPageQuery', body: { data: null } }, analyticsPage);
  assert.match(bad.error, /no analytics data/);
});

test('Show Table of Contents opens the article panel directly', async () => {
  menuListener({ menuItemId:'showTOC' }, {id:7});
  assert.deepEqual(tabMessages.at(-1), { id:7, message:{ action:'showPanel' } });
});

test('popup:summary ignores a stale prefs.accountId and falls back to an existing account', async () => {
  const { ACCOUNT_ID, overviewDaily } = await import('./analytics-fixtures.js');
  const popup = { id: 'test-extension', url: 'chrome-extension://test-extension/popup/index.html' };
  const analyticsPage = { ...content, url: 'https://x.com/i/account_analytics/overview' };
  const cap = await call('analytics:capture', {
    operation: 'accountOverviewDailyQuery',
    body: overviewDaily({ days: 3, start: Date.now() - 4 * 86400000 })
  }, analyticsPage);
  assert.equal(cap.ok, true);
  local.xtocAnalyticsPrefs = { mode: 'manual', autoSync: false, accountId: 'stale-missing-account' };
  const res = await call('popup:summary', {}, popup);
  assert.equal(res.ok, true);
  assert.equal(res.data.accounts.length, 1);
  assert.equal(res.data.accountId, ACCOUNT_ID);
  assert.ok(res.data.stats, 'existing account stats should load even when prefs.accountId is stale');
  assert.ok(Array.isArray(res.data.recent) && res.data.recent.length <= 2);
  for (const item of res.data.recent) {
    assert.deepEqual(Object.keys(item).sort(), ['at', 'kind', 'title', 'url']);
  }
  await call('analytics:clear', {});
});

test('bookmark capture, import, and library edits scope storage reads while delete reads all keys', async () => {
  localGetCalls = [];
  const cap = await call(
    'library:capture',
    {
      article: { id: 'article_777', canonicalUrl: 'https://x.com/example/status/777', title: 'Scoped' },
      bookmark: { markdown: 'Scoped body', fromXBookmarks: true, sortKey: 777 }
    },
    content
  );
  assert.equal(cap.ok, true);
  assert.deepEqual(localGetCalls, [['twitterTocArticles', 'xtocLibraryItems']]);

  localGetCalls = [];
  assert.equal((await call('import:status', { ids: ['article_777'] }, content)).ok, true);
  assert.deepEqual(localGetCalls, [['twitterTocArticles', 'xtocLibraryItems']]);

  localGetCalls = [];
  assert.equal((await call('library:edit', { type: 'bookmark', id: 'article_777', tags: ['scoped'], note: 'n' })).ok, true);
  assert.deepEqual(localGetCalls, [['xtocLibraryItems']]);

  assert.equal(
    (
      await call(
        'library:saveHighlight',
        {
          article: { id: 'article_777', canonicalUrl: 'https://x.com/example/status/777', title: 'Scoped' },
          highlight: { id: 'hl_777', articleId: 'article_777', text: 'Scoped hl', pageUrl: 'https://x.com/example/status/777' }
        },
        content
      )
    ).ok,
    true
  );

  localGetCalls = [];
  assert.equal((await call('library:edit', { type: 'highlight', id: 'hl_777', tags: ['h'], note: '' })).ok, true);
  assert.deepEqual(localGetCalls, [['twitterTocExcerpts']]);

  localGetCalls = [];
  assert.equal((await call('library:delete', { type: 'highlight', ids: ['hl_777'] })).ok, true);
  assert.deepEqual(localGetCalls, [['twitterTocArticles', 'twitterTocExcerpts', 'xtocLibraryItems']]);
});

test('highlights:edit updates highlight style in place without clearing tags or note', async () => {
  const pageSender = { id: 'test-extension', url: 'https://x.com/example/status/555', tab: { id: 9 } };
  const saved = await call(
    'library:saveHighlight',
    {
      article: { id: 'article_555', canonicalUrl: 'https://x.com/example/status/555', title: 'Style test' },
      highlight: {
        id: 'hl_style_555',
        articleId: 'article_555',
        text: 'Style passage',
        style: 'underline',
        tags: ['keep'],
        note: 'keep note',
        pageUrl: 'https://x.com/example/status/555'
      }
    },
    pageSender
  );
  assert.equal(saved.ok, true);
  assert.equal(saved.data.highlight.style, 'underline');

  const toggled = await call(
    'highlights:edit',
    { id: 'hl_style_555', articleId: 'article_555', style: 'comment' },
    pageSender
  );
  assert.equal(toggled.ok, true);
  assert.equal(toggled.data.highlight.style, 'comment');
  assert.deepEqual(toggled.data.highlight.tags, ['keep']);
  assert.equal(toggled.data.highlight.note, 'keep note');

  const popup = { id: 'test-extension', url: 'chrome-extension://test-extension/popup/index.html' };
  const summary = await call('popup:summary', {}, popup);
  assert.equal(summary.ok, true);
  assert.equal(
    summary.data.recent.some((item) => item.kind === 'Comment' && item.title === 'Style passage'),
    true
  );

  const upgraded = await call(
    'highlights:edit',
    { id: 'hl_style_555', articleId: 'article_555', style: 'highlight' },
    pageSender
  );
  assert.equal(upgraded.ok, true);
  assert.equal(upgraded.data.highlight.style, 'highlight');

  await call('highlights:delete', { id: 'hl_style_555', articleId: 'article_555' }, pageSender);
});
