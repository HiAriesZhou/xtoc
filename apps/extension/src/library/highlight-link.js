import { safeUrl, validId } from './model.js';

export const HIGHLIGHT_HASH_PREFIX = '#xindex-hl=';
const LEGACY_HASH_PREFIX = '#xtoc-hl=';

// Builds a shareable/local jump URL pointing to a saved highlight on X.
export function buildHighlightJumpUrl(baseUrl, highlightId) {
  const safe = safeUrl(baseUrl);
  if (!safe) return '';
  if (!validId(highlightId)) return safe;
  const url = new URL(safe);
  url.hash = `${HIGHLIGHT_HASH_PREFIX.slice(1)}${encodeURIComponent(highlightId)}`;
  return url.href;
}

// Extracts and validates a highlight ID from a URL or location.hash string.
export function parseHighlightJumpId(urlOrHash) {
  if (typeof urlOrHash !== 'string' || !urlOrHash) return '';
  const hashIndex = urlOrHash.indexOf('#');
  if (hashIndex === -1) return '';
  const hash = urlOrHash.slice(hashIndex);
  let raw = '';
  if (hash.startsWith(HIGHLIGHT_HASH_PREFIX)) {
    raw = hash.slice(HIGHLIGHT_HASH_PREFIX.length);
  } else if (hash.startsWith(LEGACY_HASH_PREFIX)) {
    raw = hash.slice(LEGACY_HASH_PREFIX.length);
  } else {
    return '';
  }
  try {
    const decoded = decodeURIComponent(raw);
    return validId(decoded) ? decoded : '';
  } catch {
    return '';
  }
}
