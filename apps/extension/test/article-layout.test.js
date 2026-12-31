import test from 'node:test';
import assert from 'node:assert/strict';
import { extractTOC, getPageKind } from '../src/content/toc-extract.js';
import { extractAuthor, findArticleContainer, findProfileLink } from '../src/content/page-utils.js';
import { rootForKey } from '../src/content/highlight-dom.js';
import { captureNode } from '../src/content/library-capture.js';
import { InlineToc, measureSidebarList } from '../src/content/toc-inline.js';
import { createRemountScheduler } from '../src/content/toc-placement.js';

const heading = (tagName, textContent) => ({
  tagName, textContent, classList: { contains: () => false }, closest: () => null
});

function articlePage(t, route) {
  const title = heading('H1', 'A long read');
  const headings = [heading('H3', 'First section'), heading('H4', 'Detail'), heading('H3', 'Second section')];
  const body = {
    nodeType: 1, tagName: 'DIV', classList: { contains: (name) => name === 'x-article-body' },
    childNodes: [{ nodeType: 3, textContent: 'Only the article text.' }],
    getAttribute: () => null, matches: (s) => s.includes('.x-article-body'),
    closest: (s) => s.includes('article') && route === 'status' ? article : null,
    querySelectorAll: (s) => s.includes('h3') ? headings : [], querySelector: () => null
  };
  const article = {
    matches: () => false,
    querySelector: (s) => s.includes('.x-article-body') ? body : s.includes('h1') ? title : null,
    querySelectorAll: (s) => s.includes('h3') ? [...headings, heading('H2', 'Related posts')] : []
  };
  body.parentElement = article;
  const href = `https://x.com/reader/${route}/1234`;
  const doc = {
    querySelector: (s) => s.includes('.x-article-body') ? body : s === 'article' && route === 'status' ? article : null,
    querySelectorAll: (s) => s === 'h1' ? [heading('H1', 'Home'), title] : []
  };
  t.after(() => { delete globalThis.window; delete globalThis.document; });
  globalThis.window = { location: new URL(href) };
  globalThis.document = doc;
  return { article, body, href, title, headings };
}

for (const route of ['status', 'article']) {
  test(`X ${route} layout without legacy test IDs uses the article title and only body headings`, (t) => {
    const { article, body, title, headings } = articlePage(t, route);
    assert.equal(getPageKind(), 'article');
    assert.equal(findArticleContainer(), article);
    const { toc, headers } = extractTOC();
    assert.deepEqual(toc.map(item => item.text), ['A long read', 'First section', 'Detail', 'Second section']);
    assert.deepEqual(toc.map(item => item.level), [1, 2, 3, 2]);
    assert.deepEqual(headers.map(item => item.element), [title, ...headings]);
    assert.equal(rootForKey(article, 'longform'), body);
    window.location = new URL('https://x.com/home');
    assert.deepEqual(extractTOC().toc, []);
  });
}

test('bookmarking a modern X article excludes post controls and uses its title', (t) => {
  const { article, href } = articlePage(t, 'status');
  const saved = captureNode(article, href);
  assert.equal(saved.article.title, 'A long read');
  assert.equal(saved.bookmark.kind, 'article');
  assert.equal(saved.bookmark.markdown, 'Only the article text.');
});

test('extractAuthor reads modern X status, reply, and Focus article layouts without User-Name test IDs', () => {
  const link = (href, textContent = '') => ({
    href: href.startsWith('http') ? href : `https://x.com${href}`,
    textContent,
    getAttribute: (name) => (name === 'href' ? href : null)
  });

  // Modern status longform: header links + an in-body mention that must be ignored.
  const bodyMention = link('/someone', '@someone');
  const body = { contains: (el) => el === bodyMention };
  const statusArticle = {
    querySelector: (s) => (s.includes('.x-article-body') ? body : null),
    querySelectorAll: (s) =>
      s.includes('a[href]')
        ? [link('/eladgil', ''), link('/eladgil', 'Elad Gil'), link('/eladgil', '@eladgil'), bodyMention]
        : []
  };
  assert.deepEqual(
    extractAuthor(statusArticle, 'https://x.com/eladgil/status/2133665154470683001'),
    { authorName: 'Elad Gil', authorHandle: '@eladgil' }
  );

  // Modern reply post with org badge link (/X) between display name and handle.
  const replyPost = {
    querySelector: () => null,
    querySelectorAll: (s) =>
      s.includes('a[href]')
        ? [link('/elonmusk', ''), link('/elonmusk', 'Elon Musk'), link('/X', ''), link('/elonmusk', '@elonmusk')]
        : []
  };
  assert.deepEqual(
    extractAuthor(replyPost, 'https://x.com/elonmusk/status/2133697611886694770'),
    { authorName: 'Elon Musk', authorHandle: '@elonmusk' }
  );

  // Modern Focus article: display name link only, no @handle text; URL uses /article/<id>.
  const focusContainer = {
    querySelector: (s) => (s.includes('.x-article-body') ? body : null),
    querySelectorAll: (s) => (s.includes('a[href]') ? [link('/eladgil', 'Elad Gil'), bodyMention] : [])
  };
  assert.deepEqual(
    extractAuthor(focusContainer, 'https://x.com/eladgil/article/2133665154470683001'),
    { authorName: 'Elad Gil', authorHandle: '@eladgil' }
  );

  // URL-only fallback for /article/<id> when no author link is present.
  assert.deepEqual(
    extractAuthor({ querySelector: () => null, querySelectorAll: () => [] }, 'https://x.com/eladgil/article/2133665154470683001'),
    { authorName: null, authorHandle: '@eladgil' }
  );
});

test('InlineToc.isDetached distinguishes external DOM removal from intentional unmount', (t) => {
  t.after(() => { delete globalThis.document; delete globalThis.window; });
  globalThis.document = { removeEventListener: () => {} };
  globalThis.window = { removeEventListener: () => {} };
  const toc = new InlineToc({
    getHeaders: () => [],
    onSelect: () => {},
    onCollapse: () => {},
    onPopOut: () => {},
    onOpenLibrary: () => {},
    onHide: () => {},
    onSettled: () => {}
  });
  assert.equal(toc.isDetached, false);

  toc.host = { isConnected: true, remove() { this.isConnected = false; } };
  toc.placement = 'sidebar';
  assert.equal(toc.isDetached, false);

  // External removal (e.g. X React hydration removing the sidebar child)
  toc.host.isConnected = false;
  assert.equal(toc.isDetached, true);

  // While the temporary hide notice timer is running, do not request remount
  toc.hideTimer = 1;
  assert.equal(toc.isDetached, false);
  toc.hideTimer = null;

  // Intentional unmount clears placement so isDetached stays false
  toc.unmount();
  assert.equal(toc.isDetached, false);
});

test('Focus article without an h1 never climbs into #react-root chrome and still captures markdown', (t) => {
  const chromeHeading = {
    tagName: 'H1',
    textContent: 'X',
    classList: { contains: () => false },
    closest: (s) => (s.includes('header') ? {} : null)
  };
  const body = {
    nodeType: 1,
    tagName: 'DIV',
    classList: { contains: (name) => name === 'x-article-body' },
    childNodes: [{ nodeType: 3, textContent: 'Untitled Focus article body.' }],
    getAttribute: () => null,
    matches: (s) => s.includes('.x-article-body'),
    closest: () => null,
    querySelector: () => null,
    querySelectorAll: (s) => (s.includes('h3') ? [heading('H3', 'Opening'), heading('H3', 'Closing')] : [])
  };
  const wrapper = {
    tagName: 'DIV',
    matches: () => false,
    querySelector: (s) => (s.includes('.x-article-body') ? body : null),
    querySelectorAll: () => []
  };
  const reactRoot = {
    id: 'react-root',
    tagName: 'DIV',
    matches: () => false,
    querySelector: (s) => (s.includes('h1') ? chromeHeading : s.includes('header') ? {} : s.includes('.x-article-body') ? body : null),
    querySelectorAll: (s) => (s.includes('h1') ? [chromeHeading] : [])
  };
  body.parentElement = wrapper;
  wrapper.parentElement = reactRoot;
  reactRoot.parentElement = null;

  t.after(() => { delete globalThis.window; delete globalThis.document; });
  globalThis.window = { location: new URL('https://x.com/eladgil/article/2133665154470683001') };
  globalThis.document = {
    body: {},
    querySelector: (s) => (s.includes('.x-article-body') ? body : null),
    querySelectorAll: (s) => (s === 'h1' ? [chromeHeading] : [])
  };

  const container = findArticleContainer();
  assert.equal(container, body, 'must stop before #react-root and fall back to .x-article-body');

  const { toc } = extractTOC();
  assert.deepEqual(toc.map((item) => item.text), ['Opening', 'Closing']);

  const saved = captureNode(container, 'https://x.com/eladgil/article/2133665154470683001');
  assert.equal(saved.bookmark.kind, 'article');
  assert.equal(saved.bookmark.markdown, 'Untitled Focus article body.');
});

test('a reply containing .x-article-body does not hijack a plain status post', (t) => {
  const link = (href, { current = false } = {}) => ({
    href: href.startsWith('http') ? href : `https://x.com${href}`,
    getAttribute: (name) => (name === 'href' ? href : name === 'aria-current' && current ? 'page' : null)
  });
  const mainBody = {
    matches: (s) => s.includes('whitespace-pre-wrap'),
    contains: () => false
  };
  const mainPost = {
    matches: () => false,
    querySelector: (s) => (s.includes('whitespace-pre-wrap') ? mainBody : null),
    querySelectorAll: (s) =>
      s.includes('/status/') ? [link('/alice/status/111', { current: true })] : []
  };
  const replyHeading = heading('H3', 'Reply section');
  const replyBody = {
    matches: (s) => s.includes('.x-article-body'),
    closest: (s) => (s.includes('article') ? replyArticle : null),
    querySelector: () => null,
    querySelectorAll: (s) => (s.includes('h3') ? [replyHeading] : []),
    contains: () => false
  };
  const replyArticle = {
    matches: () => false,
    querySelector: (s) => (s.includes('.x-article-body') ? replyBody : null),
    querySelectorAll: (s) =>
      s.includes('/status/') ? [link('/bob/status/222')] : s.includes('h3') ? [replyHeading] : []
  };

  t.after(() => { delete globalThis.window; delete globalThis.document; });
  globalThis.window = { location: new URL('https://x.com/alice/status/111') };
  globalThis.document = {
    querySelector: (s) =>
      s.includes('.x-article-body') ? replyBody : s === 'article' ? mainPost : null,
    querySelectorAll: (s) => (s === 'article' ? [mainPost, replyArticle] : [])
  };

  assert.equal(findArticleContainer(), mainPost);
  assert.equal(getPageKind(), 'post');
  assert.deepEqual(extractTOC().toc, []);
});

test('extractAuthor trusts the authoritative status/article URL handle over unrelated handles and skips body mentions when node is .x-article-body', () => {
  const link = (href, textContent = '') => ({
    href: href.startsWith('http') ? href : `https://x.com${href}`,
    textContent,
    getAttribute: (name) => (name === 'href' ? href : null)
  });
  const body = { contains: () => false };
  const containerWithReplyMention = {
    querySelector: (s) => (s.includes('.x-article-body') ? body : null),
    querySelectorAll: (s) =>
      s.includes('a[href]')
        ? [link('/other', '@other'), link('/eladgil', 'Elad Gil')]
        : []
  };
  assert.deepEqual(
    extractAuthor(containerWithReplyMention, 'https://x.com/eladgil/article/2133665154470683001'),
    { authorName: 'Elad Gil', authorHandle: '@eladgil' }
  );

  const mentionInBody = link('/someone', '@someone');
  const bodyOnlyNode = {
    matches: (s) => s.includes('.x-article-body'),
    contains: (el) => el === mentionInBody,
    querySelector: () => null,
    querySelectorAll: (s) => (s.includes('a[href]') ? [mentionInBody] : [])
  };
  assert.deepEqual(
    extractAuthor(bodyOnlyNode, 'https://x.com/eladgil/article/2133665154470683001'),
    { authorName: null, authorHandle: '@eladgil' }
  );
});

test('findProfileLink skips modern top-level X nav routes like /chat, /articles, and /spaces in non-English UIs', () => {
  const navLink = (href, ariaLabel) => ({
    closest: () => null,
    getAttribute: (name) => (name === 'href' ? href : name === 'aria-label' ? ariaLabel : null)
  });
  const links = [
    navLink('/home', '主页'),
    navLink('/chat', '聊天'),
    navLink('/articles', '文章'),
    navLink('/spaces', '空间'),
    navLink('/verified', '认证'),
    navLink('/alice_dev', '个人资料')
  ];
  const doc = {
    querySelector: () => null,
    querySelectorAll: (s) => (s.includes('nav a[href]') ? links : [])
  };
  assert.equal(findProfileLink(doc)?.getAttribute('href'), '/alice_dev');
});

test('extractAuthor preserves official X account handles that also appear in nav reserved paths', () => {
  const link = (href, textContent = '') => ({
    href: href.startsWith('http') ? href : `https://x.com${href}`,
    textContent,
    getAttribute: (name) => (name === 'href' ? href : null)
  });
  const supportPost = {
    querySelector: () => null,
    querySelectorAll: (s) =>
      s.includes('a[href]')
        ? [link('/Support', 'Support'), link('/Support', '@Support'), link('/other', '@other')]
        : []
  };
  assert.deepEqual(
    extractAuthor(supportPost, 'https://x.com/Support/status/1234567890'),
    { authorName: 'Support', authorHandle: '@Support' }
  );

  // /i/web/status/... is still excluded as a non-author prefix
  assert.deepEqual(
    extractAuthor({ querySelector: () => null, querySelectorAll: () => [] }, 'https://x.com/i/status/1234567890'),
    { authorName: null, authorHandle: null }
  );
});

test('measureSidebarList recognizes a sticky child that directly matches [role="search"]', (t) => {
  const prevGetComputedStyle = globalThis.getComputedStyle;
  t.after(() => {
    if (prevGetComputedStyle === undefined) delete globalThis.getComputedStyle;
    else globalThis.getComputedStyle = prevGetComputedStyle;
  });
  const searchRow = {
    id: '',
    textContent: 'Search',
    matches: (s) => s === '[role="search"]',
    querySelector: () => null,
    getBoundingClientRect: () => ({ bottom: 64 })
  };
  const firstModule = {
    id: '',
    textContent: 'Relevant people',
    matches: () => false,
    querySelector: () => null,
    getBoundingClientRect: () => ({ bottom: 260 })
  };
  globalThis.getComputedStyle = (el) => ({ position: el === searchRow ? 'sticky' : 'static' });
  const measured = measureSidebarList({ children: [searchRow, firstModule] });
  assert.equal(measured.anchor, firstModule);
  assert.equal(measured.top, 64);
});

test('createRemountScheduler caps bursts onto its own backoff timer and cancels cleanly', () => {
  let clock = 100;
  let remounts = 0;
  let nextId = 1;
  const frames = new Map();
  const timers = new Map();
  const scheduler = createRemountScheduler({
    maxImmediate: 2,
    windowMs: 1000,
    backoffMs: 1000,
    now: () => clock,
    requestFrame: (fn) => {
      const id = nextId++;
      frames.set(id, fn);
      return id;
    },
    cancelFrame: (id) => frames.delete(id),
    setTimer: (fn) => {
      const id = nextId++;
      timers.set(id, fn);
      return id;
    },
    clearTimer: (id) => timers.delete(id),
    onRemount: () => { remounts += 1; }
  });

  // First two remounts run immediately via requestFrame
  scheduler.schedule();
  assert.equal(frames.size, 1);
  assert.equal(timers.size, 0);
  [...frames.entries()].forEach(([id, fn]) => { frames.delete(id); fn(); });
  scheduler.schedule();
  [...frames.entries()].forEach(([id, fn]) => { frames.delete(id); fn(); });
  assert.equal(remounts, 2);

  // Third remount inside the burst window schedules the isolated backoff timer
  scheduler.schedule();
  assert.equal(frames.size, 0);
  assert.equal(timers.size, 1);

  // Cancelling drops both pending timers and resets burst accounting
  scheduler.cancel();
  assert.equal(timers.size, 0);
  scheduler.schedule();
  assert.equal(frames.size, 1);
  scheduler.cancel();
  assert.equal(frames.size, 0);
});



