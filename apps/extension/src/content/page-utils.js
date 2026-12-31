// DOM and extension-context helpers shared by the content-script features.
import { isSameAuthorCanonicalUrl } from './highlight-utils.js';

export const LONGFORM_BODY = '[data-testid="longformRichTextComponent"], .x-article-body';
export const POST_TEXT = '[data-testid="tweetText"], div[dir="auto"][lang].whitespace-pre-wrap';

const X_RESERVED_PATHS = new Set([
  'home', 'explore', 'notifications', 'messages', 'search', 'settings', 'compose',
  'i', 'tos', 'privacy', 'logout', 'login', 'signup', 'jobs', 'lists',
  'bookmarks', 'communities', 'premium', 'grok', 'chat', 'calls', 'articles',
  'spaces', 'verified', 'monetization', 'ads', 'live', 'history', 'following',
  'followers', 'analytics', 'pro', 'business', 'creators', 'download', 'about',
  'help', 'support', 'more', 'status', 'statuses', 'intent', 'share', 'oauth',
  'account', 'accounts', 'hashtag'
]);

// Non-user prefixes that can appear before /status(es)/<id> or /article/<id>.
// Kept minimal so real official accounts such as @Support, @Creators, @Business,
// or @verified are never rejected when extracting a post's author.
const NON_AUTHOR_URL_PATHS = new Set(['i', 'intent', 'share', 'web']);

const PROFILE_ARIA_LABELS = new Set([
  'profile', '个人资料', '個人資料', 'プロフィール', 'perfil', 'profil',
  '프로필', 'профиль', 'profilo', 'الملف الشخصي', 'प्रोफ़ाइल', 'โปรไฟล์', 'hồ sơ'
]);

const STATUS_PATH_RE = /^(?:https?:\/\/(?:x|twitter)\.com)?\/[^/]+\/status(?:es)?\/\d+\/?$/;

export function matchOrQuery(node, selector) {
  if (!node) return null;
  if (node.matches?.(selector)) return node;
  return node.querySelector?.(selector) || null;
}

function isChromeElement(el) {
  return Boolean(el?.closest?.('nav, footer, header'));
}

// Finds the first heading matching selector that is not inside page chrome.
export function findContentHeading(root, selector = 'h1') {
  if (!root) return null;
  const list = root.querySelectorAll ? Array.from(root.querySelectorAll(selector)) : [];
  if (list.length > 0) {
    return list.find((el) => !isChromeElement(el)) || null;
  }
  const single = root.querySelector?.(selector) || null;
  return single && !isChromeElement(single) ? single : null;
}

// Finds the signed-in account's Profile link in X's primary nav across legacy
// and current DOMs, without relying solely on English aria-labels.
export function findProfileLink(doc) {
  const legacy = doc?.querySelector?.('[data-testid="AppTabBar_Profile_Link"]');
  if (legacy?.getAttribute?.('href')) return legacy;
  const labeled = doc?.querySelector?.('nav a[aria-label="Profile"]');
  if (labeled?.getAttribute?.('href')) return labeled;
  const navLinks = Array.from(doc?.querySelectorAll?.('nav a[href]') || []);
  const handleLinks = [];
  for (const link of navLinks) {
    if (link.closest?.('footer')) continue;
    const aria = (link.getAttribute?.('aria-label') || '').trim();
    if (!aria) continue;
    const href = link.getAttribute('href') || '';
    const match = href.match(/^\/(\w{1,15})\/?$/);
    if (!match || X_RESERVED_PATHS.has(match[1].toLowerCase())) continue;
    if (PROFILE_ARIA_LABELS.has(aria.toLowerCase())) return link;
    handleLinks.push(link);
  }
  return handleLinks[0] || null;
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
    urlMatch && !NON_AUTHOR_URL_PATHS.has(urlMatch[1].toLowerCase()) ? `@${urlMatch[1]}` : null;
  const lowerFallback = fallbackHandle?.toLowerCase() || null;

  if (!userName && node?.querySelectorAll) {
    const body = matchOrQuery(node, LONGFORM_BODY) || matchOrQuery(node, POST_TEXT);
    const profileLinks = [];
    for (const link of Array.from(node.querySelectorAll('a[href]'))) {
      if (body?.contains?.(link)) continue;
      const href = link.getAttribute?.('href') || link.href || '';
      const match = href.match(/^(?:https?:\/\/(?:x|twitter)\.com)?\/(\w{1,15})\/?$/);
      if (!match) continue;
      const handle = `@${match[1]}`;
      if (handle.toLowerCase() !== lowerFallback && X_RESERVED_PATHS.has(match[1].toLowerCase())) {
        continue;
      }
      profileLinks.push({
        handle,
        text: normalizeWhitespace(link.textContent || '')
      });
    }
    if (!authorHandle) {
      if (fallbackHandle) {
        const matching = profileLinks.find((item) => item.handle.toLowerCase() === lowerFallback);
        authorHandle = matching?.handle || fallbackHandle;
      } else {
        const explicit = profileLinks.find((item) => item.text.toLowerCase() === item.handle.toLowerCase());
        authorHandle =
          explicit?.handle ||
          profileLinks.find((item) => item.text)?.handle ||
          null;
      }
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
    (matchOrQuery(node, '.x-article-body') && findContentHeading(node, 'h1')) ||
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

function statusLinksOutsideBody(node) {
  const body = matchOrQuery(node, LONGFORM_BODY) || matchOrQuery(node, POST_TEXT);
  const links = node?.querySelectorAll
    ? Array.from(node.querySelectorAll('a[href*="/status/"], a[href*="/statuses/"]'))
    : [];
  const results = [];
  for (const link of links) {
    if (body?.contains?.(link)) continue;
    const raw = link.getAttribute?.('href') || link.href || '';
    if (!STATUS_PATH_RE.test(raw)) continue;
    const full = link.href || (raw.startsWith('/') ? `https://x.com${raw}` : raw);
    results.push({ link, full });
  }
  return results;
}

// Reads a post's canonical status link from legacy <time> wrappers or modern
// header links outside the post body (ignoring /analytics or /photo subpaths).
export function postStatusUrl(node) {
  const legacy = node?.querySelector?.('time')?.closest?.('a')?.href;
  if (legacy) return legacy;
  const links = statusLinksOutsideBody(node);
  const current = links.find(({ link }) => link.getAttribute?.('aria-current') === 'page');
  return current?.full || links[0]?.full || null;
}

// Finds the <article> matching the focused status ID on a status page so
// ancestor thread posts or replies with longform cards cannot hijack it.
export function findFocusedPost(statusId) {
  if (!statusId || !document?.querySelectorAll) return null;
  const articles = Array.from(document.querySelectorAll('article'));
  const matchesId = (url) => Boolean(url && getStatusId(url) === statusId);
  for (const article of articles) {
    const timeLinks = article.querySelectorAll ? Array.from(article.querySelectorAll('time')) : [];
    if (timeLinks.some((t) => matchesId(t.closest?.('a')?.href || t.closest?.('a')?.pathname || ''))) {
      return article;
    }
    const primary = postStatusUrl(article);
    if (matchesId(primary)) return article;
  }
  for (const article of articles) {
    if (statusLinksOutsideBody(article).some(({ full }) => matchesId(full))) {
      return article;
    }
  }
  return null;
}

// Finds the Focus reader container (/<user>/article/<id>), stopping before
// app-level wrappers that include site <header>/<nav> chrome.
export function findFocusArticleContainer() {
  const readView = document.querySelector?.('[data-testid="twitterArticleReadView"]');
  if (readView) return readView;
  const body = document.querySelector?.('.x-article-body');
  if (!body) return null;
  const post = body.closest?.('article');
  if (post) return post;
  for (let parent = body.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
    if (parent.id === 'react-root' || parent.querySelector?.('header, nav')) break;
    if (findContentHeading(parent, 'h1')) return parent;
  }
  return body;
}

// Find the article container (handles both regular tweet and fullscreen article views)
export function findArticleContainer() {
  const href = typeof window !== 'undefined' ? window.location?.href || '' : '';
  const pathname = typeof window !== 'undefined' ? window.location?.pathname || '' : '';
  if (/^\/[^/]+\/article\/\d+(?:\/|$)/.test(pathname)) {
    return findFocusArticleContainer() || document.querySelector?.('main[role="main"]') || null;
  }

  const statusId = getStatusId(href);
  if (statusId) {
    const focused = findFocusedPost(statusId);
    if (focused) return focused;
  }

  // Fallback for minimal or legacy DOMs without a status-matched <article>.
  const container = document.querySelector?.('article');
  if (container) return container;

  return findFocusArticleContainer() || document.querySelector?.('main[role="main"]') || null;
}
