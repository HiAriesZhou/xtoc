import test from 'node:test';
import assert from 'node:assert/strict';
import { syncView } from '../src/popup/bookmark-sync.js';
import { icon } from '../src/ui/icons.js';

const status = (phase, commands, extra = {}) =>
  ({ available: true, phase, reason: '', tone: 'info', text: '', commands, ...extra });

test('idle offers only an import and a full scan, without a status line', () => {
  const view = syncView(status('idle', ['start', 'full']));
  assert.deepEqual(view.buttons.map((b) => [b.command, b.label, b.variant]), [
    ['start', 'Import bookmarks', 'primary'],
    ['full', 'Scan all bookmarks', 'link']
  ]);
  assert.equal(view.busy, false);
  assert.equal(view.text, '');
});

test('running and paused show the same line as the page control and its controls', () => {
  const running = syncView(status('running', ['pause', 'stop'], { text: 'Importing · 3 new' }));
  assert.equal(running.text, 'Importing · 3 new');
  assert.equal(running.busy, true);
  assert.deepEqual(running.buttons.map((b) => b.command), ['pause', 'stop']);
  assert.equal(running.hint, 'Keep this tab visible.');
  const paused = syncView(status('paused', ['resume', 'stop'], { text: 'Paused · 3 new' }));
  assert.equal(paused.busy, false);
  assert.deepEqual(paused.buttons.map((b) => [b.command, b.variant]), [['resume', 'primary'], ['stop', 'secondary']]);
});

test('finished imports can run again, or continue after reaching the per-run limit', () => {
  const done = syncView(status('done', ['start', 'full'], { tone: 'success', text: '4 imported' }));
  assert.equal(done.buttons[0].label, 'Import again');
  assert.equal(done.tone, 'success');
  const limit = syncView(status('done', ['continue', 'full'], { reason: 'limit' }));
  assert.deepEqual(limit.buttons.map((b) => [b.command, b.variant]), [['continue', 'primary'], ['full', 'link']]);
});

test('unknown commands from a page are never rendered', () => {
  assert.deepEqual(syncView(status('idle', ['start', 'deleteEverything'])).buttons.map((b) => b.command), ['start']);
});

test('every bookmark import command has a drawable shared icon', async () => {
  const { icon } = await import('../src/ui/icons.js');
  for (const phase of ['idle', 'running', 'paused', 'done']) {
    const view = syncView(status(phase, ['start','continue','resume','pause','stop','full']));
    for (const button of view.buttons.filter(button => button.icon)) {
      assert.match(icon(button.icon), /<(path|rect|circle)\b/, `${button.command} needs a drawn icon`);
    }
  }
});

test('popup header, fallback, deep links, static recent items, and describePage stay lean', async () => {
  const prevChrome = globalThis.chrome;
  globalThis.chrome = {
    runtime: {
      getManifest: () => ({ icons: { '32': 'icons/icon32.png' } }),
      getURL: (p) => `chrome-extension://id/${p}`
    },
    tabs: {
      sendMessage: async () => ({ pageKind: 'article', toc: [{ id: 'a' }], isPanelVisible: true, inlineToc: { autoShow: false }, bookmarkImport: null })
    }
  };
  try {
    const { renderHeader, summaryFallback, homeSummary, describePage } = await import('../src/popup/scripts.js');
    const header = renderHeader();
    assert.match(header, /data-tip="Settings"/);
    assert.doesNotMatch(header, /title="Settings"/);

    const fallback = summaryFallback('Loading local summary…');
    assert.match(fallback, /class="optional-module"/);
    assert.match(fallback, /role="status">Loading local summary…<\/p><\/section><div class="optional-module"/);

    const summary = homeSummary({
      bookmarks: 1,
      highlights: 4,
      recent: [
        { kind: 'Highlight', title: 'Quoted insight', url: 'https://x.com/alice/status/1' },
        { kind: 'Underline', title: 'Underlined claim', url: 'https://x.com/alice/status/2' },
        { kind: 'Comment', title: 'Commented passage', url: 'https://x.com/alice/status/3' },
        { kind: 'Bookmark', title: 'Missing URL item', url: 'javascript:alert(1)' }
      ],
      accounts: [],
      accountId: null,
      stats: null,
      sync: { running: false, paused: false, queued: 0, error: '' }
    });
    assert.match(summary, /data-page="library" data-route="bookmarks">1 bookmark<\/a>/);
    assert.match(summary, /data-page="library" data-route="highlights">4 highlights<\/a>/);
    assert.match(summary, /<a class="recent-item" href="https:\/\/x\.com\/alice\/status\/1"/);
    assert.notEqual(icon('comment'), icon('highlights'));
    assert.ok(
      summary.includes(
        `title="Underline: Underlined claim"><span class="recent-icon" aria-hidden="true">${icon('highlights')}</span><span class="visually-hidden">Underline: </span>`
      ),
      'Underline recent item should render the highlights icon'
    );
    assert.ok(
      summary.includes(
        `title="Comment: Commented passage"><span class="recent-icon" aria-hidden="true">${icon('comment')}</span><span class="visually-hidden">Comment: </span>`
      ),
      'Comment recent item should render the distinct comment icon'
    );
    assert.match(summary, /<span class="recent-item is-static"/);
    assert.doesNotMatch(summary, /<small>Highlight<\/small>/);

    const page = await describePage({ id: 7, url: 'https://x.com/alice/status/1', title: 'Post' });
    assert.deepEqual(Object.keys(page).sort(), ['bookmarkImport', 'kind', 'title']);
  } finally {
    globalThis.chrome = prevChrome;
  }
});
