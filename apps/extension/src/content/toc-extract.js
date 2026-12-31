// Reads the table of contents from a long-form X article.
import { classifyXPage } from './navigation-utils.js';
import {
  findArticleContainer,
  findContentHeading,
  LONGFORM_BODY,
  matchOrQuery
} from './page-utils.js';

// Get heading level from element (handles Twitter/X custom classes)
function getHeaderLevel(header) {
  if (header.classList.contains('longform-header-one')) return 2;
  if (header.classList.contains('longform-header-two')) return 3;
  if (header.classList.contains('longform-header-three')) return 4;
  // Fallback for standard h2-h6
  return parseInt(header.tagName.charAt(1));
}

const LONGFORM_MARKERS = [
  '[data-testid="twitterArticleReadView"]',
  '[data-testid="twitter-article-title"]',
  LONGFORM_BODY,
  '.longform-header-one, .longform-header-two, .longform-header-three'
].join(', ');

export function getPageKind() {
  const href = window.location.href;
  const baseKind = classifyXPage(href, false);
  if (baseKind !== 'post') return baseKind;
  const container = findArticleContainer();
  return classifyXPage(href, Boolean(matchOrQuery(container, LONGFORM_MARKERS)));
}

// Extract headers from the article. Returns the serializable entries and the
// matching elements used for scrolling and active-section tracking.
export function extractTOC() {
  // Timelines, profiles and plain posts have no article structure; their page
  // headings (for example "Your Home Timeline") must not become a contents list.
  if (getPageKind() !== 'article') {
    return { toc: [], headers: [] };
  }

  const article = findArticleContainer();

  if (!article) {
    return { toc: [], headers: [] };
  }

  const toc = [];
  const headerElements = [];

  // First, try to find the article title using data-testid="twitter-article-title"
  let titleText = null;
  const body = matchOrQuery(article, '.x-article-body');
  let titleElement =
    (body && findContentHeading(article, 'h1')) ||
    document.querySelector('[data-testid="twitter-article-title"]');

  // If not found, try h1 outside of nav/header/footer
  if (!titleElement) {
    const h1Elements = document.querySelectorAll('h1');
    for (const h1 of h1Elements) {
      if (!h1.closest('nav') && !h1.closest('footer') && !h1.closest('header')) {
        const text = h1.textContent?.trim();
        if (text && text.length >= 2 && !/^\d+$/.test(text) && text.length < 200) {
          titleElement = h1;
          break;
        }
      }
    }
  }

  // Get the text from the title element
  if (titleElement) {
    titleText = titleElement.textContent?.trim();
  }

  // Add article title as level 1 if found
  if (titleText && titleText.length >= 2 && !/^\d+$/.test(titleText)) {
    headerElements.push({
      id: 'toc-header-title',
      element: titleElement,
      text: titleText,
      level: 1
    });
    toc.push({
      id: 'toc-header-title',
      text: titleText,
      level: 1
    });
  }

  // Get all other headers (h2-h6) from the article
  const headers = (body || article).querySelectorAll(
    '.longform-header-one, .longform-header-two, .longform-header-three, h2, h3, h4, h5, h6'
  );

  const sectionEntries = [];
  headers.forEach((header, index) => {
    if (header.closest('nav') || header.closest('footer') || header.closest('header')) {
      return;
    }

    const text = header.textContent?.trim();

    if (!text || text.length < 2) {
      return;
    }

    if (/^\d+$/.test(text)) {
      return;
    }

    sectionEntries.push({
      id: `toc-header-${index}`,
      element: header,
      text,
      level: getHeaderLevel(header)
    });
  });

  // Normalize section levels so articles whose top body headings are <h3>
  // (such as current X articles) start at level 2 instead of indenting every row.
  const minLevel = sectionEntries.reduce((min, item) => Math.min(min, item.level), Infinity);
  const levelShift = Number.isFinite(minLevel) && minLevel > 2 ? minLevel - 2 : 0;

  for (const entry of sectionEntries) {
    const level = Math.min(4, Math.max(2, entry.level - levelShift));
    headerElements.push({
      id: entry.id,
      element: entry.element,
      text: entry.text,
      level
    });
    toc.push({
      id: entry.id,
      text: entry.text,
      level
    });
  }

  return { toc, headers: headerElements };
}
