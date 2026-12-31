import { domToMarkdown } from '../library/markdown.js';
import { contentId, safeUrl, xUrl } from '../library/model.js';
import {
  extractArticleTitle,
  extractAuthor,
  findFocusArticleContainer,
  findFocusedPost,
  getCanonicalUrl,
  getPublishedAt,
  LONGFORM_BODY,
  matchOrQuery,
  POST_TEXT
} from './page-utils.js';

export const sendToLibrary = async (action, payload) => {
  const result = await chrome.runtime.sendMessage({ action, payload });
  if (!result?.ok) throw new Error(result?.error || 'Could not save. Reload X and try again.');
  return result.data;
};
export function captureNode(node, sourceUrl, bookmarked = false, visitUrl = sourceUrl) {
  const longform = matchOrQuery(node, LONGFORM_BODY);
  const readView = matchOrQuery(node, '[data-testid="twitterArticleReadView"]');
  const body = longform || readView || matchOrQuery(node, POST_TEXT);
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
        longform || readView || node.querySelector?.('[data-testid="twitter-article-title"]')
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
  const postId = sourceUrl.match(/\/(?:status|statuses|article)\/(\d+)/)?.[1];
  const isFocus = /^\/[^/]+\/article\/\d+(?:\/|$)/.test(location.pathname);
  const node =
    (isFocus ? findFocusArticleContainer() : null) ||
    document.querySelector('[data-testid="twitterArticleReadView"]') ||
    findFocusedPost(postId);
  if (!node) throw new Error('Article body is not loaded yet. Open the full article and retry.');
  return sendToLibrary('library:capture', captureNode(node, sourceUrl, false, visitHref));
}
