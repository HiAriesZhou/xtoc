import assert from 'node:assert/strict';
import test from 'node:test';

import { renderTocList } from '../src/content/toc-view.js';

test('contents rows carry the full escaped title for the truncated single-line label', () => {
  const html = renderTocList([
    { id: 'title', text: 'Article', level: 1 },
    { id: 'a', text: 'Quotes "and" <tags> & more', level: 2 }
  ]);
  const escaped = 'Quotes &quot;and&quot; &lt;tags&gt; &amp; more';
  assert.match(html, new RegExp(`<li class="toc-row level-2">\\s*<button class="toc-item" type="button" data-index="1" title="${escaped}"><span class="toc-label">${escaped}</span></button>`));
  assert.doesNotMatch(html, /<tags>/);
  assert.equal(html.match(/class="toc-item"/g).length, 2);
});

test('an empty contents list says so', () => {
  assert.match(renderTocList([]), /No sections found/);
});

test('contents rows render highlight dot for 1 highlight and count for multiple', () => {
  const html = renderTocList(
    [
      { id: 't', text: 'Title', level: 1 },
      { id: 's1', text: 'First section', level: 2 },
      { id: 's2', text: 'Second section', level: 2 }
    ],
    { highlightCounts: [0, 1, 3] }
  );
  assert.doesNotMatch(html, /data-index="0"[^>]*>.*toc-hl/);
  assert.match(
    html,
    /data-index="1"[^>]*>.*<span class="toc-hl" aria-label="1 highlight" title="1 highlight"><span class="toc-hl-dot" aria-hidden="true"><\/span><\/span><\/button>/
  );
  assert.match(
    html,
    /data-index="2"[^>]*>.*<span class="toc-hl" aria-label="3 highlights" title="3 highlights"><span class="toc-hl-dot" aria-hidden="true"><\/span><span class="toc-hl-count">3<\/span><\/span><\/button>/
  );
});
