import test from 'node:test';
import assert from 'node:assert/strict';
import { importScope, isBookmarkedTweet, isBookmarksRoute, postStatusUrl } from '../src/content/bookmark-import-utils.js';

test('bookmark import runs on the legacy Bookmarks route and the History page', () => {
  assert.equal(isBookmarksRoute('/i/bookmarks'), true);
  assert.equal(isBookmarksRoute('/i/bookmarks/123'), true);
  assert.equal(isBookmarksRoute('/i/history'), true);
  assert.equal(isBookmarksRoute('/i/history/bookmarks'), true);
  assert.equal(isBookmarksRoute('/home'), false);
  assert.equal(isBookmarksRoute('/i/historyx'), false);
});

test('only posts whose bookmark button is in the saved state are imported', () => {
  const tweet = (testId) => ({
    querySelector: (selector) => (selector.includes(`"${testId}"`) ? {} : null)
  });
  assert.equal(isBookmarkedTweet(tweet('removeBookmark')), true);
  assert.equal(isBookmarkedTweet(tweet('bookmark')), false);
});

test('import status stays one short line for each state', async () => {
  const { importLabel } = await import('../src/content/bookmark-import-utils.js');
  const counts = { added: 23, duplicates: 0, failed: 0 };
  assert.deepEqual(importLabel({ phase: 'idle' }), { tone: 'info', text: 'Import bookmarks' });
  assert.deepEqual(importLabel({ phase: 'running', ...counts }), {
    tone: 'info',
    text: 'Importing · 23 new'
  });
  assert.deepEqual(importLabel({ phase: 'paused', ...counts }), {
    tone: 'info',
    text: 'Paused · 23 new'
  });
  assert.deepEqual(
    importLabel({ phase: 'done', reason: 'end', added: 39, duplicates: 1, failed: 2 }),
    {
      tone: 'success',
      text: '39 imported · 1 already saved · 2 skipped'
    }
  );
  assert.deepEqual(
    importLabel({ phase: 'done', reason: 'end', added: 0, duplicates: 5, failed: 0 }),
    {
      tone: 'success',
      text: 'All 5 already saved'
    }
  );
  assert.equal(
    importLabel({ phase: 'done', reason: 'cancelled', ...counts }).text,
    'Stopped · 23 imported'
  );
  assert.deepEqual(
    importLabel({ phase: 'done', reason: 'no-bookmarks', added: 0, duplicates: 0, failed: 0 }),
    {
      tone: 'warning',
      text: 'No bookmarks on this tab'
    }
  );
  assert.equal(
    importLabel({ phase: 'done', reason: 'limit', ...counts }).text,
    '23 imported · continue for more'
  );
  assert.equal(importLabel({ phase: 'done', reason: 'storage', ...counts }).tone, 'error');
  assert.equal(
    importLabel({ phase: 'done', reason: 'error', ...counts }).text,
    'Import failed · try again'
  );
});

test('a press outside the open import menu closes it; presses inside keep it open', async () => {
  const { closeMenuOutside } = await import('../src/content/bookmark-import-utils.js');
  const menu = { open: true };
  const root = { querySelector: (selector) => (selector === '.more[open]' && menu.open ? menu : null) };
  const press = (...path) => ({ composedPath: () => path });

  assert.equal(closeMenuOutside(root, press(menu, root)), false);
  assert.equal(menu.open, true);
  assert.equal(closeMenuOutside(root, press(root)), true);
  assert.equal(menu.open, false);
  assert.equal(closeMenuOutside(root, press()), false);
});

test('progress separates new imports from bookmarks that were already saved', async () => {
  const { importLabel } = await import('../src/content/bookmark-import-utils.js');
  assert.equal(importLabel({ phase: 'running', added: 0, duplicates: 5 }).text, 'Importing · 0 new · 5 already saved');
  assert.equal(importLabel({ phase: 'paused', added: 2, duplicates: 5 }).text, 'Paused · 2 new · 5 already saved');
});

test('progress shows skipped previews while the import is still running', async () => {
  const { importLabel } = await import('../src/content/bookmark-import-utils.js');
  assert.equal(importLabel({ phase: 'running', added: 0, duplicates: 5, failed: 12 }).text,
    'Importing · 0 new · 5 already saved · 12 skipped');
  assert.equal(importLabel({ phase: 'paused', added: 1, failed: 2 }).text, 'Paused · 1 new · 2 skipped');
});

test('each import phase allows only the commands its page control offers', async () => {
  const { importCommands } = await import('../src/content/bookmark-import-utils.js');
  assert.deepEqual(importCommands({ phase: 'idle' }), ['start', 'full']);
  assert.deepEqual(importCommands({ phase: 'running' }), ['pause', 'stop']);
  assert.deepEqual(importCommands({ phase: 'paused' }), ['resume', 'stop']);
  assert.deepEqual(importCommands({ phase: 'done', reason: 'end' }), ['start', 'full']);
  assert.deepEqual(importCommands({ phase: 'done', reason: 'limit' }), ['continue', 'full']);
});

test('isBookmarkedTweet supports modern aria-pressed bookmark buttons and ignores liked posts', () => {
  const button = (ariaLabel, ariaPressed) => ({
    getAttribute: (name) => (name === 'aria-label' ? ariaLabel : name === 'aria-pressed' ? ariaPressed : null)
  });
  const modernTweet = (buttons) => ({
    querySelector: () => null,
    querySelectorAll: (selector) =>
      selector.includes('aria-pressed="true"')
        ? buttons.filter((b) => b.getAttribute('aria-pressed') === 'true')
        : []
  });

  assert.equal(
    isBookmarkedTweet(modernTweet([button('120 Likes. Liked', 'true'), button('186798 Bookmarks. Bookmarked', 'true')])),
    true
  );
  assert.equal(
    isBookmarkedTweet(modernTweet([button('120 Likes. Liked', 'true'), button('Bookmark', 'false')])),
    false
  );
  assert.equal(
    isBookmarkedTweet(modernTweet([button('已加入书签', 'true')])),
    true
  );
});

test('isBookmarkedTweet detects bookmarked posts across any UI language via bookmark icon or engagement group toggles without misclassifying likes', () => {
  const makeButton = (ariaLabel, ariaPressed, icon = '') => ({
    getAttribute: (name) => (name === 'aria-label' ? ariaLabel : name === 'aria-pressed' ? ariaPressed : null),
    querySelector: (selector) => {
      if (!icon) return null;
      if (selector.includes('bookmark') && icon.includes('bookmark')) return {};
      if (selector.includes('heart') && icon.includes('heart')) return {};
      if (selector.includes('repost') && icon.includes('repost')) return {};
      return null;
    }
  });
  const modernTweet = (buttons) => {
    const group = {
      querySelectorAll: (selector) =>
        selector.includes('button[aria-pressed]')
          ? buttons.filter((b) => b.getAttribute('aria-pressed') !== null)
          : []
    };
    return {
      querySelector: (selector) => (selector === '[role="group"]' ? group : null),
      querySelectorAll: (selector) =>
        selector.includes('aria-pressed="true"')
          ? buttons.filter((b) => b.getAttribute('aria-pressed') === 'true')
          : []
    };
  };

  // Non-English UI with X's language-independent data-icon="icon-bookmark-fill"
  assert.equal(
    isBookmarkedTweet(modernTweet([
      makeButton('12 Me gusta. Te gusta', 'true', 'icon-heart'),
      makeButton('50 Guardados. Guardado', 'true', 'icon-bookmark-fill')
    ])),
    true
  );

  // Unknown language without icon metadata: 3 engagement toggles (Repost, Like, Bookmark)
  assert.equal(
    isBookmarkedTweet(modernTweet([
      makeButton('إعادة نشر', 'false'),
      makeButton('إعجاب', 'true'),
      makeButton('محفوظة', 'true')
    ])),
    true
  );

  // History Likes tab in unknown language: Like is pressed, Bookmark is not
  assert.equal(
    isBookmarkedTweet(modernTweet([
      makeButton('إعادة نشر', 'false'),
      makeButton('إعجاب', 'true'),
      makeButton('حفظ', 'false')
    ])),
    false
  );

  // Media group before the engagement bar: must check all [role="group"] containers
  const mediaGroup = { querySelectorAll: () => [] };
  const engagementButtons = [
    makeButton('إعادة نشر', 'false'),
    makeButton('إعجاب', 'false'),
    makeButton('محفوظة', 'true')
  ];
  const engagementGroup = {
    querySelectorAll: (selector) =>
      selector.includes('button[aria-pressed]') ? engagementButtons : []
  };
  const tweetWithMediaGroup = {
    querySelector: (selector) => (selector === '[role="group"]' ? mediaGroup : null),
    querySelectorAll: (selector) =>
      selector === '[role="group"]'
        ? [mediaGroup, engagementGroup]
        : selector.includes('aria-pressed="true"')
          ? [engagementButtons[2]]
          : []
  };
  assert.equal(isBookmarkedTweet(tweetWithMediaGroup), true);
});

test('postStatusUrl extracts legacy time permalinks and modern status links outside the body', () => {
  const link = (href, { current = false } = {}) => ({
    href: href.startsWith('http') ? href : `https://x.com${href}`,
    getAttribute: (name) => (name === 'href' ? href : name === 'aria-current' && current ? 'page' : null)
  });

  // Legacy layout with <time> inside <a>
  const legacy = {
    querySelector: (s) => (s === 'time' ? { closest: () => ({ href: 'https://x.com/alice/status/100' }) } : null),
    querySelectorAll: () => []
  };
  assert.equal(postStatusUrl(legacy), 'https://x.com/alice/status/100');

  // Modern layout without <time>: ignores body links and /analytics or /photo subpaths.
  const bodyLink = link('/other/status/999');
  const body = { contains: (el) => el === bodyLink };
  const modern = {
    querySelector: (s) => (s.includes('.x-article-body') || s.includes('whitespace-pre-wrap') ? body : null),
    querySelectorAll: (s) =>
      s.includes('/status/')
        ? [
            link('/alice/status/200/analytics'),
            bodyLink,
            link('/alice/status/200/photo/1'),
            link('/alice/status/200', { current: true })
          ]
        : []
  };
  assert.equal(postStatusUrl(modern), 'https://x.com/alice/status/200');
});

test('importScope identifies modern nav Profile links across languages and ignores system nav links', () => {
  const navLink = (href, ariaLabel = null) => ({
    getAttribute: (name) => (name === 'href' ? href : name === 'aria-label' ? ariaLabel : null)
  });
  const doc = (links) => ({
    querySelector: (s) =>
      s.includes('aria-label="Profile"') ? links.find((l) => l.getAttribute('aria-label') === 'Profile') || null : null,
    querySelectorAll: (s) => (s.includes('nav a[href]') ? links : [])
  });

  const english = doc([
    navLink('/home', 'Home'),
    navLink('/explore', 'Search and explore'),
    navLink('/heywenxuan', 'Profile'),
    navLink('https://x.com/tos', null)
  ]);
  assert.equal(importScope(english, '/i/bookmarks'), '@heywenxuan/bookmarks');

  const localized = doc([
    navLink('/home', '主页'),
    navLink('/explore', '探索'),
    navLink('/notifications', '通知'),
    navLink('/i/history', '历史记录'),
    navLink('/alice_dev', '个人资料'),
    navLink('https://x.com/privacy', null)
  ]);
  assert.equal(importScope(localized, '/i/bookmarks/42'), '@alice_dev/bookmarks/42');
});
