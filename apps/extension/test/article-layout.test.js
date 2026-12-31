import test from 'node:test';
import assert from 'node:assert/strict';
import { extractTOC, getPageKind } from '../src/content/toc-extract.js';
import { extractAuthor, findArticleContainer } from '../src/content/page-utils.js';
import { rootForKey } from '../src/content/highlight-dom.js';
import { captureNode } from '../src/content/library-capture.js';
import { InlineToc } from '../src/content/toc-inline.js';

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

