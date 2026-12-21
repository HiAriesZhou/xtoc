// Pure Reading Map helpers: map saved highlight vertical positions to TOC sections.

const SECTION_TOP_TOLERANCE = 8;

// Assigns each highlight's vertical position to the nearest preceding TOC heading.
// Highlights appearing before the first heading attach to index 0 (article title / top).
export function countHighlightsBySection(headerTops, markTops) {
  if (!Array.isArray(headerTops) || headerTops.length === 0) return [];
  const counts = new Array(headerTops.length).fill(0);
  if (!Array.isArray(markTops) || markTops.length === 0) return counts;

  for (const markTop of markTops) {
    if (!Number.isFinite(markTop)) continue;
    let sectionIndex = 0;
    for (let i = 0; i < headerTops.length; i++) {
      if (Number.isFinite(headerTops[i]) && headerTops[i] <= markTop + SECTION_TOP_TOLERANCE) {
        sectionIndex = i;
      }
    }
    counts[sectionIndex] += 1;
  }
  return counts;
}

export function areHighlightCountsEqual(left, right) {
  const a = Array.isArray(left) ? left : [];
  const b = Array.isArray(right) ? right : [];
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if ((a[i] || 0) !== (b[i] || 0)) return false;
  }
  return true;
}
