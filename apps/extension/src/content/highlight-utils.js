import { normalizeHighlightStyle } from '../library/model.js';

export function hasHighlightComment(highlight) {
  if (!highlight) return false;
  if (typeof highlight.note === 'string' && highlight.note.trim()) return true;
  return Array.isArray(highlight.tags) && highlight.tags.length > 0;
}

// Selection.toString() inserts newlines across block elements and <br>, while
// rootText() concatenates text nodes without synthetic separators. Compare
// non-whitespace characters so multi-paragraph selections pass while genuine
// text changes are still rejected.
export function selectionMatchesRangeText(selectionText, rangeText) {
  const selected = String(selectionText || '').replace(/\s+/g, '');
  const extracted = String(rangeText || '').replace(/\s+/g, '');
  return Boolean(selected && selected === extracted);
}

// Decouple visual mark style from comment retention: removing highlight or underline
// on an annotated passage downgrades it to a quiet 'comment' anchor instead of
// deleting the comment.
export function resolveHighlightToggle(existing, requestedStyle) {
  const targetStyle = requestedStyle === 'underline' ? 'underline' : 'highlight';
  if (!existing) return { op: 'create', style: targetStyle };
  const currentStyle = normalizeHighlightStyle(existing.style);
  if (currentStyle === targetStyle) {
    return hasHighlightComment(existing)
      ? { op: 'style', style: 'comment' }
      : { op: 'delete' };
  }
  return { op: 'style', style: targetStyle };
}

// Deleting a comment keeps an active highlight/underline mark, and deletes the
// record only when the passage has no visual mark style left ('comment').
export function resolveCommentDeletion(existing) {
  const currentStyle = normalizeHighlightStyle(existing?.style);
  return currentStyle === 'comment' ? { op: 'delete' } : { op: 'clear' };
}

// When a bare-selection comment draft collides with an existing record, attach
// the new comment only if that passage has no comment yet; otherwise reject so
// a comment created in another tab is never silently overwritten.
export function resolveDuplicateDraftAction(existing) {
  if (!existing) return { op: 'none' };
  return hasHighlightComment(existing) ? { op: 'conflict' } : { op: 'attach' };
}

const contextMatches = (source, start, end, highlight) => {
  const contextBefore = String(highlight?.contextBefore || '').trim();
  const contextAfter = String(highlight?.contextAfter || '').trim();
  const before = source.slice(Math.max(0, start - contextBefore.length - 32), start).trimEnd();
  const after = source.slice(end, end + contextAfter.length + 32).trimStart();
  return (
    (!contextBefore || before.endsWith(contextBefore)) &&
    (!contextAfter || after.startsWith(contextAfter))
  );
};

function positionsOf(source, target) {
  const positions = [];
  let from = 0;
  while (from <= source.length - target.length) {
    const index = source.indexOf(target, from);
    if (index === -1) break;
    positions.push(index);
    from = index + 1;
  }
  return positions;
}

// Prefer the saved offset when the article is unchanged, then use the quote and
// surrounding context to recover from small DOM changes after an X rerender.
export function findHighlightPosition(source, highlight) {
  const target = String(highlight?.text || '');
  if (!target) return null;
  const savedStart = Number.isInteger(highlight.startOffset) ? highlight.startOffset : -1;
  const savedEnd = Number.isInteger(highlight.endOffset)
    ? highlight.endOffset
    : savedStart + target.length;
  if (
    savedStart >= 0 &&
    savedEnd === savedStart + target.length &&
    source.slice(savedStart, savedEnd) === target &&
    contextMatches(source, savedStart, savedEnd, highlight)
  ) {
    return { start: savedStart, end: savedEnd };
  }

  const matches = positionsOf(source, target);
  if (!matches.length) return null;
  const contextual = matches.filter((start) =>
    contextMatches(source, start, start + target.length, highlight)
  );
  const candidates = contextual.length ? contextual : matches;
  const start = savedStart < 0
    ? candidates[0]
    : candidates.reduce(
        (best, candidate) =>
          Math.abs(candidate - savedStart) < Math.abs(best - savedStart) ? candidate : best,
        candidates[0]
      );
  return { start, end: start + target.length };
}

// Route identity ignores #hash fragments (such as #xtoc-hl=<id> jumps) so
// in-page highlight jump hashes do not trigger a full article teardown.
export function routeKeyFromUrl(rawUrl) {
  const value = String(rawUrl || '');
  try {
    const parsed = new URL(value);
    return `${parsed.origin}${parsed.pathname}${parsed.search}`;
  } catch {
    return value.split('#')[0];
  }
}

export function allAppliedMarksPresent(appliedIds, renderedIds) {
  const expected = [...new Set((appliedIds || []).filter(Boolean))];
  const present = new Set((renderedIds || []).filter(Boolean));
  if (!expected.length) return present.size === 0;
  return expected.every((id) => present.has(id));
}

const xPathHandle = (rawUrl) => {
  try {
    const match = new URL(rawUrl).pathname.match(/^\/([A-Za-z0-9_]{1,15})\/(?:status|statuses|article)\/\d+(?:\/|$)/i);
    return match ? match[1].toLowerCase() : '';
  } catch {
    return '';
  }
};

// Guard against stale <link rel="canonical"> left behind during X SPA navigation
// from another author's status page into a Focus-mode /<user>/article/<id> view.
export function isSameAuthorCanonicalUrl(currentUrl, canonicalHref) {
  if (!canonicalHref) return false;
  const currentHandle = xPathHandle(currentUrl);
  const canonicalHandle = xPathHandle(canonicalHref);
  if (!currentHandle || !canonicalHandle) return true;
  if (currentHandle === 'i' || canonicalHandle === 'i') return true;
  return currentHandle === canonicalHandle;
}

// Compute non-overlapping wrap ranges sorted from end to start so a single
// DOM walk can wrap every highlight in a root without invalidating earlier offsets.
export function planHighlightWraps(source, highlights) {
  const located = [];
  for (const highlight of highlights || []) {
    if (!highlight?.id) continue;
    const position = findHighlightPosition(source, highlight);
    if (!position || position.end <= position.start) continue;
    located.push({ id: highlight.id, start: position.start, end: position.end });
  }
  located.sort((a, b) => a.start - b.start || b.end - a.end);
  const nonOverlapping = [];
  let lastEnd = -1;
  for (const item of located) {
    if (item.start < lastEnd) continue;
    nonOverlapping.push(item);
    lastEnd = item.end;
  }
  return nonOverlapping.sort((a, b) => b.start - a.start);
}

// Fast 32-bit FNV-1a hash paired with string length so signatures avoid
// retaining full article text in memory.
export function hashString(value) {
  const str = String(value || '');
  let hash = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return `${str.length}:${(hash >>> 0).toString(36)}`;
}

export function buildHighlightSignature({
  articleId = '',
  theme = 'light',
  source = '',
  highlights = []
} = {}) {
  const items = Array.from(highlights || [])
    .sort((a, b) => String(a?.id || '').localeCompare(String(b?.id || '')))
    .map(
      (highlight) =>
        `${highlight.id}:${highlight.startOffset}:${highlight.endOffset}:${normalizeHighlightStyle(highlight.style)}:${hasHighlightComment(highlight) ? '1' : '0'}:${highlight.text}`
    )
    .join('|');
  return `${articleId}:${theme}:${hashString(source)}:${items}`;
}

export function trimSelectionOffsets(source, rawStart, rawEnd, contextLength = 80) {
  const textSource = String(source || '');
  const clampedStart = Math.max(0, Math.min(rawStart, textSource.length));
  const clampedEnd = Math.max(clampedStart, Math.min(rawEnd, textSource.length));
  const rawText = textSource.slice(clampedStart, clampedEnd);
  const leading = rawText.match(/^\s*/)?.[0].length || 0;
  const trailing = rawText.match(/\s*$/)?.[0].length || 0;
  const startOffset = clampedStart + leading;
  const endOffset = Math.max(startOffset, clampedEnd - trailing);
  const text = rawText.trim();
  return {
    text,
    startOffset,
    endOffset,
    contextBefore: textSource.slice(Math.max(0, startOffset - contextLength), startOffset).trim(),
    contextAfter: textSource.slice(endOffset, endOffset + contextLength).trim()
  };
}

export function computeSelectionButtonPosition(
  selectionRect,
  buttonSize,
  viewport,
  { margin = 8, gap = 8 } = {}
) {
  const top =
    selectionRect.top > buttonSize.height + gap
      ? selectionRect.top - buttonSize.height - gap
      : selectionRect.bottom + gap;
  const left = selectionRect.right - buttonSize.width;
  const maxTop = Math.max(margin, viewport.height - buttonSize.height - margin);
  const maxLeft = Math.max(margin, viewport.width - buttonSize.width - margin);
  return {
    top: Math.round(Math.max(margin, Math.min(top, maxTop))),
    left: Math.round(Math.max(margin, Math.min(left, maxLeft)))
  };
}

export function computePopoverPosition(
  anchorRect,
  popoverSize,
  viewport,
  { margin = 12, gap = 8 } = {}
) {
  let top = anchorRect.bottom + gap;
  if (
    top + popoverSize.height > viewport.height - margin &&
    anchorRect.top - gap - popoverSize.height >= margin
  ) {
    top = anchorRect.top - gap - popoverSize.height;
  }
  const maxTop = Math.max(margin, viewport.height - popoverSize.height - margin);
  top = Math.max(margin, Math.min(top, maxTop));
  let left = anchorRect.left + anchorRect.width / 2 - popoverSize.width / 2;
  const maxLeft = Math.max(margin, viewport.width - popoverSize.width - margin);
  left = Math.max(margin, Math.min(left, maxLeft));
  return {
    top: Math.round(top),
    left: Math.round(left)
  };
}

// Match an active text selection against loaded highlights so the capsule
// toolbar can display remove/switch states instead of creating duplicates.
export function findMatchingHighlight(
  highlights,
  {
    root = '',
    text = '',
    startOffset = -1,
    endOffset = -1,
    containedMarkId = '',
    intersectedMarkIds = []
  } = {}
) {
  const list = Array.from(highlights || []).filter(Boolean);
  if (!list.length) return null;

  const byId = new Map(list.map((item) => [item.id, item]));
  if (containedMarkId && byId.has(containedMarkId)) {
    return byId.get(containedMarkId);
  }

  const rootMatches = (item) => !root || !item.root || item.root === root;
  const trimmedText = String(text || '').trim();
  const hasOffsets =
    Number.isInteger(startOffset) && Number.isInteger(endOffset) && endOffset > startOffset;

  if (hasOffsets) {
    const exact = list.find(
      (item) =>
        rootMatches(item) &&
        Number.isInteger(item.startOffset) &&
        Number.isInteger(item.endOffset) &&
        item.startOffset === startOffset &&
        item.endOffset === endOffset &&
        (!trimmedText || String(item.text || '').trim() === trimmedText)
    );
    if (exact) return exact;

    const containing = list.filter(
      (item) =>
        rootMatches(item) &&
        Number.isInteger(item.startOffset) &&
        Number.isInteger(item.endOffset) &&
        item.startOffset <= startOffset &&
        item.endOffset >= endOffset &&
        (!trimmedText || String(item.text || '').trim().includes(trimmedText))
    );
    if (containing.length === 1) return containing[0];
  }

  if (trimmedText) {
    const intersected = new Set((intersectedMarkIds || []).filter(Boolean));
    const byIntersectedText = list.filter(
      (item) =>
        rootMatches(item) &&
        intersected.has(item.id) &&
        String(item.text || '').trim() === trimmedText
    );
    if (byIntersectedText.length === 1) return byIntersectedText[0];

    const byLegacyText = list.filter(
      (item) =>
        rootMatches(item) &&
        String(item.text || '').trim() === trimmedText &&
        (!hasOffsets || !Number.isInteger(item.startOffset) || !Number.isInteger(item.endOffset))
    );
    if (byLegacyText.length === 1) return byLegacyText[0];
  }

  return null;
}
