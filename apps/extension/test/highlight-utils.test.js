import assert from 'node:assert/strict';
import test from 'node:test';

import {
  allAppliedMarksPresent,
  findHighlightPosition,
  isSameAuthorCanonicalUrl,
  planHighlightWraps,
  routeKeyFromUrl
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
