// DOM and extension-context helpers shared by the content-script features.
import { isSameAuthorCanonicalUrl } from './highlight-utils.js';

export const LONGFORM_BODY = '[data-testid="longformRichTextComponent"], .x-article-body';
export const POST_TEXT = '[data-testid="tweetText"], div[dir="auto"][lang].whitespace-pre-wrap';

const X_RESERVED_PATHS = new Set([
  'home', 'explore', 'notifications', 'messages', 'search', 'settings', 'compose',
  'i', 'tos', 'privacy', 'logout', 'login', 'signup', 'jobs', 'lists',
  'bookmarks', 'communities', 'premium', 'grok'
]);

// Finds the signed-in account's Profile link in X's primary nav across legacy
// and current DOMs, without relying solely on English aria-labels.
export function findProfileLink(doc) {
  const legacy = doc?.querySelector?.('[data-testid="AppTabBar_Profile_Link"]');
  if (legacy?.getAttribute?.('href')) return legacy;
  const labeled = doc?.querySelector?.('nav a[aria-label="Profile"]');
  if (labeled?.getAttribute?.('href')) return labeled;
  const navLinks = doc?.querySelectorAll?.('nav a[href]') || [];
  for (const link of navLinks) {
    if (!link.getAttribute?.('aria-label')) continue;
    const href = link.getAttribute('href') || '';
    const match = href.match(/^\/(\w{1,15})\/?$/);
    if (match && !X_RESERVED_PATHS.has(match[1].toLowerCase())) return link;
  }
  return null;
}

const EXTENSION_UI_SELECTOR = [
  '#twitter-toc-panel',
  '#xtoc-highlight-toolbar',
  '#xtoc-highlight-button',
  '#xtoc-highlight-popover',
  '#xtoc-jump-notice',
  '#xtoc-inline-toc',
  '#xtoc-library-capture',
  '.xtoc-comment-badge'
].join(', ');

const EXTENSION_SELECTOR = `${EXTENSION_UI_SELECTOR}, mark.xtoc-highlight`;

export function isExtensionUiElement(element) {
  return Boolean(element?.closest?.(EXTENSION_UI_SELECTOR));
}

export function isExtensionElement(element) {
  return Boolean(element?.closest?.(EXTENSION_SELECTOR));
}

export function isExtensionMutation(mutation) {
  const changedNodes = [...mutation.addedNodes, ...mutation.removedNodes];
  if (changedNodes.length === 0) return isExtensionElement(mutation.target);

  return changedNodes.every((node) => {
    const element = node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement;
    return isExtensionElement(element);
  });
}

export function isExtensionContextAvailable() {
  try {
    return Boolean(globalThis.chrome?.runtime?.id);
  } catch {
    return false;
  }
}

export function isExtensionContextError(error) {
  return /extension context invalidated/i.test(error?.message || '');
}

export function getCanonicalUrl() {
  const currentUrl = `${window.location.origin}${window.location.pathname}`;
  if (getStatusId(currentUrl)) {
    return currentUrl;
  }

  if (/\/article\/\d+/.test(currentUrl)) {
    const canonicalLink = document.querySelector('link[rel="canonical"]');
    if (
      canonicalLink?.href &&
      getStatusId(canonicalLink.href) &&
      isSameAuthorCanonicalUrl(currentUrl, canonicalLink.href)
    ) {
      return canonicalLink.href.split('?')[0].split('#')[0];
    }
  }

  return currentUrl;
}

export function getStatusId(url = getCanonicalUrl()) {
  const match = url.match(/\/status(?:es)?\/(\d+)/);
  return match ? match[1] : null;
}

function normalizeWhitespace(value) {
  return value.replace(/\s+/g, ' ').trim();
}

function getMeaningfulArticleLine(article) {
  const lines = (article?.textContent || '')
    .split('\n')
    .map((line) => normalizeWhitespace(line))
    .filter((line) => line.length >= 8 && line.length < 180 && !/^\d+$/.test(line));
  return lines[0] || null;
}

export function extractAuthor(node, fallbackUrl = '') {
  const userName = node?.querySelector?.('[data-testid="User-Name"]');
  const userNameText = userName?.textContent || '';
  const handleMatch = userNameText.match(/@[\w_]+/);
  let authorHandle = handleMatch ? handleMatch[0] : null;

  let authorName = null;
  if (userName) {
    const spans = userName.querySelectorAll ? Array.from(userName.querySelectorAll('span')) : [];
    const nameCandidate = spans
      .map((span) => span.textContent?.trim())
      .find((text) => text && !text.startsWith('@') && !/^\d+[smhd]$/.test(text));
    authorName = nameCandidate || userNameText.split('@')[0].trim() || null;
  }

  const urlMatch = fallbackUrl?.match(
    /^https?:\/\/(?:x|twitter)\.com\/([^/]+)\/(?:status(?:es)?|article)(?:\/|$)/
  );
  const fallbackHandle =
    urlMatch && !X_RESERVED_PATHS.has(urlMatch[1].toLowerCase()) ? `@${urlMatch[1]}` : null;

  if (!userName && node?.querySelectorAll) {
    const body = node.querySelector?.(LONGFORM_BODY) || node.querySelector?.(POST_TEXT);
    const profileLinks = [];
    for (const link of Array.from(node.querySelectorAll('a[href]'))) {
      if (body?.contains?.(link)) continue;
      const href = link.getAttribute?.('href') || link.href || '';
      const match = href.match(/^(?:https?:\/\/(?:x|twitter)\.com)?\/(\w{1,15})\/?$/);
      if (!match || X_RESERVED_PATHS.has(match[1].toLowerCase())) continue;
      profileLinks.push({
        handle: `@${match[1]}`,
        text: normalizeWhitespace(link.textContent || '')
      });
    }
    if (!authorHandle) {
      const explicit = profileLinks.find((item) => item.text.toLowerCase() === item.handle.toLowerCase());
      authorHandle =
        explicit?.handle ||
        fallbackHandle ||
        profileLinks.find((item) => item.text)?.handle ||
        null;
    }
    if (!authorName && authorHandle) {
      const target = authorHandle.toLowerCase();
      authorName =
        profileLinks.find(
          (item) => item.handle.toLowerCase() === target && item.text && !item.text.startsWith('@')
        )?.text || null;
    }
  }

  if (!authorHandle && fallbackHandle) {
    authorHandle = fallbackHandle;
  }

  return { authorName, authorHandle };
}

export function extractArticleTitle(
  node,
  { body = null, tocTitle = null, canonicalUrl = '', fallback = '', allowDocumentTitle = false } = {}
) {
  const titleEl =
    node?.querySelector?.('[data-testid="twitter-article-title"]') ||
    (node?.querySelector?.('.x-article-body') && node.querySelector('h1')) ||
    (allowDocumentTitle ? document.querySelector('[data-testid="twitter-article-title"]') : null);
  const titleText = titleEl?.textContent?.trim();
  if (titleText) return titleText;

  if (tocTitle) return tocTitle;

  const heading = (body || node)?.querySelector?.('h1, h2, .longform-header-one, .longform-header-two');
  const headingText = heading?.textContent?.trim();
  if (headingText) return headingText;

  if (body) {
    const preview = body.textContent?.trim().slice(0, 140);
    if (preview) return preview;
  } else {
    const firstLine = getMeaningfulArticleLine(node);
    if (firstLine) return firstLine;
  }

  if (fallback) return fallback;
  const statusId = canonicalUrl ? getStatusId(canonicalUrl) : null;
  return statusId ? `X / Twitter Article - ${statusId}` : 'X / Twitter Article';
}

export function getPublishedAt(node) {
  const time = node?.querySelector?.('time[datetime]') || node?.querySelector?.('time');
  return time?.dateTime || time?.getAttribute?.('datetime') || null;
}

// Find the article container (handles both regular tweet and fullscreen article views)
export function findArticleContainer() {
  // The current Focus reader has no <main> or <article>. Find the smallest
  // container with both title and body, excluding the surrounding timeline.
  const body = document.querySelector('.x-article-body');
  if (body) {
    const post = body.closest('article');
    if (post) return post;
    for (let parent = body.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
      if (parent.querySelector('h1')) return parent;
    }
    return body;
  }
  // Try regular tweet article first
  let container = document.querySelector('article');
  if (container) return container;

  // Try fullscreen article view: data-testid="twitterArticleReadView"
  container = document.querySelector('[data-testid="twitterArticleReadView"]');
  if (container) return container;

  // Try main element as last resort
  container = document.querySelector('main[role="main"]');
  if (container) return container;

  return null;
}
