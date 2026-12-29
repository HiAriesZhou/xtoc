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
