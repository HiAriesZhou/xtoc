import assert from 'node:assert/strict';
import test from 'node:test';

import {
  areHighlightCountsEqual,
  countHighlightsBySection
} from '../src/content/reading-map-utils.js';
import {
  HIGHLIGHT_HASH_PREFIX,
  buildHighlightJumpUrl,
  parseHighlightJumpId
} from '../src/library/highlight-link.js';

test('countHighlightsBySection maps marks to the preceding heading', () => {
  const headerTops = [100, 420, 900];
  const markTops = [40, 180, 415, 510, 920, 1200];
  // 40 -> fallback section 0; 180 -> section 0; 415 is within 8px of 420 -> section 1;
  // 510 -> section 1; 920 and 1200 -> section 2
  assert.deepEqual(countHighlightsBySection(headerTops, markTops), [2, 2, 2]);
});

test('countHighlightsBySection returns zeros when marks are absent and empty when headers are absent', () => {
  assert.deepEqual(countHighlightsBySection([], [100, 200]), []);
  assert.deepEqual(countHighlightsBySection([100, 300], []), [0, 0]);
  assert.deepEqual(countHighlightsBySection([100, 300], [Number.NaN, Infinity, 350]), [0, 1]);
});

test('areHighlightCountsEqual compares count arrays cleanly', () => {
  assert.equal(areHighlightCountsEqual([0, 1, 2], [0, 1, 2]), true);
  assert.equal(areHighlightCountsEqual([0, 1], [0, 2]), false);
  assert.equal(areHighlightCountsEqual([0, 1], [0, 1, 0]), false);
  assert.equal(areHighlightCountsEqual([], []), true);
});

test('buildHighlightJumpUrl appends encoded hash and strips any existing fragment', () => {
  const url = buildHighlightJumpUrl(
    'https://x.com/alice/status/12345#old',
    'highlight_1700000000_ab12cd'
  );
  assert.equal(
    url,
    `https://x.com/alice/status/12345${HIGHLIGHT_HASH_PREFIX}highlight_1700000000_ab12cd`
  );
  assert.equal(
    parseHighlightJumpId(url),
    'highlight_1700000000_ab12cd'
  );
  assert.equal(
    parseHighlightJumpId('#xtoc-hl=highlight_legacy_1'),
    'highlight_legacy_1'
  );
});

test('highlight link helpers reject unsafe URLs and fall back on invalid highlight IDs', () => {
  assert.equal(buildHighlightJumpUrl('javascript:alert(1)', 'highlight_1'), '');
  assert.equal(
    buildHighlightJumpUrl('https://x.com/alice/status/12345', '../bad id'),
    'https://x.com/alice/status/12345'
  );
  assert.equal(parseHighlightJumpId('#other=highlight_1'), '');
  assert.equal(parseHighlightJumpId('#xindex-hl=invalid space'), '');
});
