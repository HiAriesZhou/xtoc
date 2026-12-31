import { domToMarkdown } from '../library/markdown.js';
import { contentId, safeUrl, xUrl } from '../library/model.js';
import {
  extractArticleTitle,
  extractAuthor,
  getCanonicalUrl,
  getPublishedAt,
  findArticleContainer,
  LONGFORM_BODY,
  POST_TEXT
} from './page-utils.js';

export const sendToLibrary = async (action, payload) => {
  const result = await chrome.runtime.sendMessage({ action, payload });
  if (!result?.ok) throw new Error(result?.error || 'Could not save. Reload X and try again.');
  return result.data;
};
export function captureNode(node, sourceUrl, bookmarked = false, visitUrl = sourceUrl) {
  const longform = node.querySelector(LONGFORM_BODY);
  const body =
    longform ||
    node.querySelector('[data-testid="twitterArticleReadView"]') ||
    node.querySelector(POST_TEXT) ||
    (node.matches('[data-testid="twitterArticleReadView"]') ? node : null);
  const title = extractArticleTitle(node, { body, fallback: 'Media post — open original' });
  const { authorName, authorHandle } = extractAuthor(node, sourceUrl);
  const canonicalUrl = xUrl(sourceUrl);
  const originalUrl = safeUrl(visitUrl) || canonicalUrl;
  const time = new Date().toISOString();
  const markdown = body ? domToMarkdown(body) : '';
  if (!markdown.trim() && !bookmarked)
    throw new Error('No loaded text found. Open the original article first.');
  return {
    article: {
      id: contentId(canonicalUrl),
      canonicalUrl,
      url: originalUrl,
      title,
      authorName: authorName || '',
      authorHandle: authorHandle || '',
      publishedAt: getPublishedAt(node),
      createdAt: time
    },
    bookmark: {
      markdown,
      kind:
        longform || node.querySelector('[data-testid="twitterArticleReadView"], [data-testid="twitter-article-title"]') ||
        body?.matches('[data-testid="twitterArticleReadView"]')
          ? 'article'
          : 'post',
      fromXBookmarks: bookmarked
    }
  };
}
export function captureCurrent() {
  const visitHref = location.href;
  const sourceUrl = xUrl(getCanonicalUrl());
  if (!/\/(?:status|statuses|article)\/\d+/.test(sourceUrl))
    throw new Error('Open an individual X post or long-form article first.');
  const readView = document.querySelector('[data-testid="twitterArticleReadView"]');
  const postId = sourceUrl.match(/\/(?:status|statuses|article)\/(\d+)/)?.[1];
  const focus = /\/article\/\d+/.test(location.pathname) && document.querySelector('.x-article-body');
  const node =
    readView || (focus && findArticleContainer()) ||
    [...document.querySelectorAll('article')].find((a) =>
      a.querySelector(`a[aria-current="page"][href$="/status/${postId}"]`) ||
      [...a.querySelectorAll('time')].some((t) =>
        t.closest('a')?.pathname.endsWith(`/status/${postId}`)
      )
    );
  if (!node) throw new Error('Article body is not loaded yet. Open the full article and retry.');
  return sendToLibrary('library:capture', captureNode(node, sourceUrl, false, visitHref));
}
