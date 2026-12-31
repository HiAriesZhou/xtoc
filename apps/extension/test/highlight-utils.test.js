import assert from 'node:assert/strict';
import test from 'node:test';

import {
  allAppliedMarksPresent,
  buildHighlightSignature,
  computePopoverPosition,
  computeSelectionButtonPosition,
  findHighlightPosition,
  findMatchingHighlight,
  hasHighlightComment,
  hashString,
  isSameAuthorCanonicalUrl,
  planHighlightWraps,
  resolveCommentDeletion,
  resolveDuplicateDraftAction,
  resolveHighlightToggle,
  routeKeyFromUrl,
  selectionMatchesRangeText,
  trimSelectionOffsets
} from '../src/content/highlight-utils.js';

test('highlight restoration prefers the saved offset when the quote repeats', () => {
  const source = 'Repeat once. Keep this sentence. Repeat once. Keep another sentence.';
  const first = source.indexOf('Repeat once');
  const second = source.indexOf('Repeat once', first + 1);
  const position = findHighlightPosition(source, {
    text: 'Repeat once',
    startOffset: second,
    endOffset: second + 11,
    contextBefore: 'sentence. ',
    contextAfter: '. Keep another'
  });
  assert.deepEqual(position, { start: second, end: second + 11 });
});

test('highlight restoration recovers from a moved quote using context', () => {
  const source = 'Intro. The important sentence moved here. Outro.';
  const position = findHighlightPosition(source, {
    text: 'important sentence',
    startOffset: 0,
    endOffset: 18,
    contextBefore: 'The ',
    contextAfter: ' moved'
  });
  assert.deepEqual(position, { start: 11, end: 29 });
});

test('legacy highlight records without context or offsets still restore by text', () => {
  assert.deepEqual(
    findHighlightPosition('Before. Legacy quote. After.', {
      text: 'Legacy quote'
    }),
    { start: 8, end: 20 }
  );
});

test('missing quotes are ignored instead of applying a wrong highlight', () => {
  assert.equal(findHighlightPosition('Current article text.', { text: 'Old article text' }), null);
});

test('routeKeyFromUrl ignores hash changes like #xtoc-hl jumps while tracking route changes', () => {
  assert.equal(
    routeKeyFromUrl('https://x.com/alice/status/123#xtoc-hl=highlight_1'),
    routeKeyFromUrl('https://x.com/alice/status/123')
  );
  assert.equal(
    routeKeyFromUrl('https://x.com/alice/status/123#xtoc-hl=highlight_1'),
    routeKeyFromUrl('https://x.com/alice/status/123#xtoc-hl=highlight_2')
  );
  assert.notEqual(
    routeKeyFromUrl('https://x.com/alice/status/123?tab=1#xtoc-hl=highlight_1'),
    routeKeyFromUrl('https://x.com/alice/status/123')
  );
  assert.notEqual(
    routeKeyFromUrl('https://x.com/alice/status/123'),
    routeKeyFromUrl('https://x.com/alice/status/456')
  );
});

test('allAppliedMarksPresent detects partial DOM rerenders when only some highlights remain', () => {
  assert.equal(allAppliedMarksPresent(['h1', 'h2'], ['h1', 'h2']), true);
  assert.equal(allAppliedMarksPresent(['h1', 'h2'], ['h1']), false);
  assert.equal(allAppliedMarksPresent([], []), true);
  assert.equal(allAppliedMarksPresent([], ['h1']), false);
});

test('isSameAuthorCanonicalUrl rejects stale canonical links from another author', () => {
  assert.equal(
    isSameAuthorCanonicalUrl(
      'https://x.com/alice/article/999',
      'https://x.com/alice/status/123'
    ),
    true
  );
  assert.equal(
    isSameAuthorCanonicalUrl(
      'https://x.com/Alice/article/999',
      'https://x.com/alice/status/123'
    ),
    true
  );
  assert.equal(
    isSameAuthorCanonicalUrl(
      'https://x.com/alice/article/999',
      'https://x.com/bob/status/123'
    ),
    false
  );
  assert.equal(
    isSameAuthorCanonicalUrl(
      'https://x.com/i/article/999',
      'https://x.com/bob/status/123'
    ),
    true
  );
  assert.equal(isSameAuthorCanonicalUrl('https://x.com/alice/article/999', ''), false);
});

test('planHighlightWraps drops overlaps and orders ranges end-to-start for single-pass wrapping', () => {
  const source = 'Alpha beta gamma delta epsilon zeta.';
  const wraps = planHighlightWraps(source, [
    { id: 'h1', text: 'Alpha beta', startOffset: 0, endOffset: 10 },
    { id: 'h_overlap', text: 'beta gamma', startOffset: 6, endOffset: 16 },
    { id: 'h2', text: 'delta epsilon', startOffset: 17, endOffset: 30 },
    { id: 'h_missing', text: 'not in text' }
  ]);
  assert.deepEqual(wraps, [
    { id: 'h2', start: 17, end: 30 },
    { id: 'h1', start: 0, end: 10 }
  ]);
});

test('hashString and buildHighlightSignature stay compact and react to theme, source, and order-independent highlights', () => {
  const longSource = 'A'.repeat(4000) + 'unique tail';
  const sigA = buildHighlightSignature({
    articleId: 'article_1',
    theme: 'light',
    source: longSource,
    highlights: [
      { id: 'h2', startOffset: 10, endOffset: 20, text: 'second' },
      { id: 'h1', startOffset: 0, endOffset: 5, text: 'first' }
    ]
  });
  const sigB = buildHighlightSignature({
    articleId: 'article_1',
    theme: 'light',
    source: longSource,
    highlights: [
      { id: 'h1', startOffset: 0, endOffset: 5, text: 'first' },
      { id: 'h2', startOffset: 10, endOffset: 20, text: 'second' }
    ]
  });
  const sigDark = buildHighlightSignature({
    articleId: 'article_1',
    theme: 'dark',
    source: longSource,
    highlights: [
      { id: 'h1', startOffset: 0, endOffset: 5, text: 'first' },
      { id: 'h2', startOffset: 10, endOffset: 20, text: 'second' }
    ]
  });
  const sigEdited = buildHighlightSignature({
    articleId: 'article_1',
    theme: 'light',
    source: 'A'.repeat(4000) + 'edited tail',
    highlights: [
      { id: 'h1', startOffset: 0, endOffset: 5, text: 'first' },
      { id: 'h2', startOffset: 10, endOffset: 20, text: 'second' }
    ]
  });
  const sigUnderlined = buildHighlightSignature({
    articleId: 'article_1',
    theme: 'light',
    source: longSource,
    highlights: [
      { id: 'h1', startOffset: 0, endOffset: 5, text: 'first', style: 'underline' },
      { id: 'h2', startOffset: 10, endOffset: 20, text: 'second' }
    ]
  });
  const sigCommented = buildHighlightSignature({
    articleId: 'article_1',
    theme: 'light',
    source: longSource,
    highlights: [
      { id: 'h1', startOffset: 0, endOffset: 5, text: 'first', style: 'comment', note: 'My take' },
      { id: 'h2', startOffset: 10, endOffset: 20, text: 'second' }
    ]
  });
  const sigWithNote = buildHighlightSignature({
    articleId: 'article_1',
    theme: 'light',
    source: longSource,
    highlights: [
      { id: 'h1', startOffset: 0, endOffset: 5, text: 'first', note: 'My take' },
      { id: 'h2', startOffset: 10, endOffset: 20, text: 'second' }
    ]
  });
  assert.equal(sigA, sigB);
  assert.notEqual(sigA, sigDark);
  assert.notEqual(sigA, sigEdited);
  assert.notEqual(sigA, sigUnderlined);
  assert.notEqual(sigA, sigCommented);
  assert.notEqual(sigA, sigWithNote);
  assert.notEqual(sigCommented, sigWithNote);
  assert.ok(sigA.length < 200);
  assert.notEqual(hashString('abc'), hashString('abd'));
});

test('trimSelectionOffsets strips surrounding whitespace and captures trimmed context', () => {
  const source = 'Before text.   Selected quote here.   After text follows.';
  const rawStart = source.indexOf('   Selected');
  const rawEnd = rawStart + '   Selected quote here.   '.length;
  const result = trimSelectionOffsets(source, rawStart, rawEnd, 12);
  assert.equal(result.text, 'Selected quote here.');
  assert.equal(source.slice(result.startOffset, result.endOffset), 'Selected quote here.');
  assert.equal(result.contextBefore, 'ore text.');
  assert.equal(result.contextAfter, 'After tex');
});

test('computeSelectionButtonPosition places above when room exists, below otherwise, and clamps to viewport', () => {
  const above = computeSelectionButtonPosition(
    { top: 120, bottom: 140, right: 400 },
    { width: 176, height: 32 },
    { width: 1200, height: 800 }
  );
  assert.deepEqual(above, { top: 80, left: 224 });

  const belowNearTop = computeSelectionButtonPosition(
    { top: 10, bottom: 30, right: 100 },
    { width: 176, height: 32 },
    { width: 1200, height: 800 }
  );
  assert.deepEqual(belowNearTop, { top: 38, left: 8 });
});

test('computePopoverPosition flips above near the bottom edge and clamps horizontally', () => {
  const below = computePopoverPosition(
    { top: 100, bottom: 120, left: 300, width: 100 },
    { width: 320, height: 200 },
    { width: 1200, height: 800 }
  );
  assert.deepEqual(below, { top: 128, left: 190 });

  const flippedAbove = computePopoverPosition(
    { top: 680, bottom: 700, left: 1120, width: 60 },
    { width: 320, height: 200 },
    { width: 1200, height: 800 }
  );
  assert.deepEqual(flippedAbove, { top: 472, left: 868 });
});

test('findMatchingHighlight matches contained marks, exact or sub-range offsets, and ignores unhighlighted spans', () => {
  const highlights = [
    { id: 'h1', root: 'read-view', text: 'First highlighted sentence.', startOffset: 10, endOffset: 37, style: 'highlight' },
    { id: 'h2', root: 'read-view', text: 'Second underlined claim.', startOffset: 50, endOffset: 74, style: 'underline' },
    { id: 'h3', root: 'read-view', text: 'Legacy quote without offsets.' }
  ];

  // Selection strictly inside a rendered mark matches even if DOM offsets shifted.
  assert.equal(
    findMatchingHighlight(highlights, {
      root: 'read-view',
      text: 'highlighted',
      startOffset: 99,
      endOffset: 110,
      containedMarkId: 'h1'
    })?.id,
    'h1'
  );

  // Exact offset match (e.g. triple-clicking a paragraph containing the mark).
  assert.equal(
    findMatchingHighlight(highlights, {
      root: 'read-view',
      text: 'Second underlined claim.',
      startOffset: 50,
      endOffset: 74
    })?.id,
    'h2'
  );

  // Sub-range inside a saved highlight.
  assert.equal(
    findMatchingHighlight(highlights, {
      root: 'read-view',
      text: 'underlined',
      startOffset: 57,
      endOffset: 67
    })?.id,
    'h2'
  );

  // Selection spanning beyond the highlight returns null.
  assert.equal(
    findMatchingHighlight(highlights, {
      root: 'read-view',
      text: 'First highlighted sentence. Extra words.',
      startOffset: 10,
      endOffset: 49,
      intersectedMarkIds: ['h1']
    }),
    null
  );

  // Unhighlighted text returns null.
  assert.equal(
    findMatchingHighlight(highlights, {
      root: 'read-view',
      text: 'Plain text.',
      startOffset: 100,
      endOffset: 111
    }),
    null
  );

  // Legacy record without offsets falls back to exact text match.
  assert.equal(
    findMatchingHighlight(highlights, {
      root: 'read-view',
      text: 'Legacy quote without offsets.',
      startOffset: 200,
      endOffset: 229
    })?.id,
    'h3'
  );

  // Stale offsets after DOM prepend must not match unrelated unhighlighted text.
  assert.equal(
    findMatchingHighlight(highlights, {
      root: 'read-view',
      text: 'Newly prepended intro text.',
      startOffset: 10,
      endOffset: 37
    }),
    null
  );
  assert.equal(
    findMatchingHighlight(highlights, {
      root: 'read-view',
      text: 'Newly prepended',
      startOffset: 10,
      endOffset: 25
    }),
    null
  );
});

test('hasHighlightComment detects non-empty note text or tags without trusting ad-hoc flags', () => {
  assert.equal(hasHighlightComment(null), false);
  assert.equal(hasHighlightComment({ note: '', tags: [] }), false);
  assert.equal(hasHighlightComment({ note: '   \n\t  ', tags: [] }), false);
  assert.equal(hasHighlightComment({ note: 'Good point', tags: [] }), true);
  assert.equal(hasHighlightComment({ note: '', tags: ['reading'] }), true);
  assert.equal(hasHighlightComment({ hasComment: true }), false);
});

test('selectionMatchesRangeText tolerates cross-paragraph whitespace while rejecting text changes', () => {
  assert.equal(
    selectionMatchesRangeText('First paragraph.\n\nSecond paragraph.', 'First paragraph.Second paragraph.'),
    true
  );
  assert.equal(selectionMatchesRangeText('Line one\nLine two', 'Line one Line two'), true);
  assert.equal(selectionMatchesRangeText('First paragraph.', 'First paragraphs.'), false);
  assert.equal(selectionMatchesRangeText('   ', '   '), false);
  assert.equal(selectionMatchesRangeText('', 'anything'), false);
});

test('resolveHighlightToggle preserves comments by downgrading to comment style and deletes bare marks', () => {
  // Unmarked text creates the requested style.
  assert.deepEqual(resolveHighlightToggle(null, 'highlight'), { op: 'create', style: 'highlight' });
  assert.deepEqual(resolveHighlightToggle(null, 'underline'), { op: 'create', style: 'underline' });

  // Clicking the active style on an uncommented mark deletes it.
  assert.deepEqual(
    resolveHighlightToggle({ style: 'highlight', note: '', tags: [] }, 'highlight'),
    { op: 'delete' }
  );
  assert.deepEqual(
    resolveHighlightToggle({ style: 'underline', note: '   ', tags: [] }, 'underline'),
    { op: 'delete' }
  );

  // Clicking the active style on an annotated mark downgrades it to comment-only.
  assert.deepEqual(
    resolveHighlightToggle({ style: 'highlight', note: 'Keep this', tags: [] }, 'highlight'),
    { op: 'style', style: 'comment' }
  );
  assert.deepEqual(
    resolveHighlightToggle({ style: 'underline', note: '', tags: ['ai'] }, 'underline'),
    { op: 'style', style: 'comment' }
  );

  // Switching styles or upgrading a comment-only mark applies the requested style.
  assert.deepEqual(
    resolveHighlightToggle({ style: 'highlight', note: 'Keep', tags: [] }, 'underline'),
    { op: 'style', style: 'underline' }
  );
  assert.deepEqual(
    resolveHighlightToggle({ style: 'comment', note: 'Keep', tags: [] }, 'highlight'),
    { op: 'style', style: 'highlight' }
  );
  assert.deepEqual(
    resolveHighlightToggle({ style: 'comment', note: 'Keep', tags: [] }, 'underline'),
    { op: 'style', style: 'underline' }
  );
});

test('resolveCommentDeletion deletes comment-only records and clears comments on highlights/underlines', () => {
  assert.deepEqual(resolveCommentDeletion({ style: 'comment', note: 'Mine' }), { op: 'delete' });
  assert.deepEqual(resolveCommentDeletion({ style: 'highlight', note: 'Mine' }), { op: 'clear' });
  assert.deepEqual(resolveCommentDeletion({ style: 'underline', note: 'Mine' }), { op: 'clear' });
  assert.deepEqual(resolveCommentDeletion({ note: 'Legacy highlight' }), { op: 'clear' });
});

test('resolveDuplicateDraftAction attaches only to uncommented records and flags existing comments as conflicts', () => {
  assert.deepEqual(resolveDuplicateDraftAction(null), { op: 'none' });
  assert.deepEqual(
    resolveDuplicateDraftAction({ id: 'hl_1', style: 'highlight', note: '', tags: [] }),
    { op: 'attach' }
  );
  assert.deepEqual(
    resolveDuplicateDraftAction({ id: 'hl_2', style: 'underline', note: '   ', tags: [] }),
    { op: 'attach' }
  );
  assert.deepEqual(
    resolveDuplicateDraftAction({ id: 'hl_3', style: 'highlight', note: 'Existing note', tags: [] }),
    { op: 'conflict' }
  );
  assert.deepEqual(
    resolveDuplicateDraftAction({ id: 'hl_4', style: 'comment', note: '', tags: ['reading'] }),
    { op: 'conflict' }
  );
});

