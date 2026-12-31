// DOM and extension-context helpers shared by the content-script features.
import { isSameAuthorCanonicalUrl } from './highlight-utils.js';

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

  if (!authorHandle && fallbackUrl) {
    const statusMatch = fallbackUrl.match(/^https?:\/\/(?:x|twitter)\.com\/([^/]+)\/status/);
    authorHandle = statusMatch ? `@${statusMatch[1]}` : null;
  }

  return { authorName, authorHandle };
}

export function extractArticleTitle(
  node,
  { body = null, tocTitle = null, canonicalUrl = '', fallback = '', allowDocumentTitle = false } = {}
) {
  const titleEl =
    node?.querySelector?.('[data-testid="twitter-article-title"]') ||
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
