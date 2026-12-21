import { cleanArticle, cleanHighlight } from './model.js';

// Sample data for local development builds only. The data file is copied into
// the dev build (<repo>/dist/chromium-dev) by tooling/build-dev.mjs and never ships in a release, and
// every sample ID carries this prefix so removal cannot touch real records.
export const SEED_PREFIX = 'mock_';
export const SEED_PATH = 'dev/seed.json';

const isMock = (id) => typeof id === 'string' && id.startsWith(SEED_PREFIX);

export function applySeed(state, seed) {
  const articles = (seed?.articles || []).map(cleanArticle);
  const highlights = (seed?.highlights || seed?.clips || []).map(cleanHighlight);
  const ids = [...articles.map((a) => a.id), ...highlights.flatMap((highlight) => [highlight.id, highlight.articleId])];
  if (!ids.length || !ids.every(isMock))
    throw new Error(`Every sample ID must start with "${SEED_PREFIX}".`);
  for (const article of articles) state.articles[article.id] ??= article;
  let added = 0;
  for (const highlight of highlights) {
    if (state.highlights[highlight.id]) continue;
    state.highlights[highlight.id] = highlight;
    added++;
  }
  return { added };
}

export function removeSeed(state) {
  let removed = 0;
  for (const id of Object.keys(state.highlights)) {
    if (!isMock(id)) continue;
    delete state.highlights[id];
    removed++;
  }
  for (const field of ['articles', 'bookmarks']) {
    for (const id of Object.keys(state[field])) if (isMock(id)) delete state[field][id];
  }
  return { removed };
}
