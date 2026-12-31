import { summary } from './analytics/metrics.js';
import { validAccountId } from './analytics/store.js';
import { viewAccount } from './analytics/view-account.js';
import { contentId, KEYS, readState, writeState, mutate, validId } from './library/model.js';
import { aiInput, generateInterpretation, generateSuggestion, listModels, normalizeBaseUrl } from './library/ai.js';
import { detectProvider, findProvider, parseModelList } from './library/ai-providers.js';
import { applySeed, removeSeed, SEED_PATH } from './library/dev-seed.js';
import { reinjectionTargets } from './reinject.js';
import { createVault, idbStore, memoryStore } from './library/key-vault.js';
import { aiPermissions } from './library/ai-permissions.js';
import { IMPORT_KEY, importStatus, nextCheckpoints, usableCheckpoint, validScope } from './library/bookmark-import.js';
import { createAnalyticsService } from './analytics-service.js';
import { ALARM_NAME } from './analytics/schedule.js';
import { interpretationInput } from './analytics/insights.js';

const AI_CONFIG_KEY = 'xtocAIConfig'; // session storage: includes the key
const AI_PREFS_KEY = 'xtocAIPrefs'; // local storage: provider, URL, model, remember flag; never the key
const AI_TIMEOUT_MS = 25000;
const X_HOSTS = ['x.com', 'twitter.com'];

let writes = Promise.resolve();
let memoryConfig = null; // fallback when storage.session is unavailable
const requests = new Map();

const ALL_KEYS = Object.values(KEYS);
const HIGHLIGHT_WRITE_KEYS = [KEYS.articles, KEYS.highlights];
const BOOKMARK_WRITE_KEYS = [KEYS.articles, KEYS.bookmarks];

const loadKeys = async (keys = ALL_KEYS) => readState(await chrome.storage.local.get(keys));
const load = async () => loadKeys(ALL_KEYS);

// Every library write runs here, one at a time, so concurrent saves from
// several tabs cannot overwrite each other. Only changed keys are written.
function enqueue(fn) {
  const work = writes.then(fn);
  writes = work.catch(() => {});
  return work;
}

const analytics = createAnalyticsService({});
analytics.recover().catch(() => {});

function transaction(fn, options = {}) {
  const readKeys = options.readKeys || ALL_KEYS;
  const writeKeys = options.writeKeys || readKeys;
  return enqueue(async () => {
    const state = await loadKeys(readKeys);
    const snapshot = writeState(state);
    const before = Object.fromEntries(
      writeKeys.map((k) => [k, JSON.stringify(snapshot[k])])
    );
    const result = await fn(state);
    const nextSnapshot = writeState(state);
    const changes = Object.fromEntries(
      writeKeys
        .filter((k) => JSON.stringify(nextSnapshot[k]) !== before[k])
        .map((k) => [k, nextSnapshot[k]])
    );
    try {
      if (Object.keys(changes).length) await chrome.storage.local.set(changes);
    } catch {
      throw new Error('Could not save locally. Storage may be full; existing items were kept.');
    }
    return result;
  });
}

const fromLibrary = (sender) =>
  sender.id === chrome.runtime.id && ['options/', 'library/', 'analytics/', 'settings/'].some(path => sender.url?.startsWith(chrome.runtime.getURL(path)));
const fromPopup = sender => sender.id === chrome.runtime.id && sender.url === chrome.runtime.getURL('popup/index.html');
async function openPage(page, route = '', accountId = '') {
  if (!['library','analytics','settings'].includes(page)) throw new Error('Unknown page.');
  const url = chrome.runtime.getURL(`${page}/index.html`) + (page === 'analytics' && validAccountId(accountId) ? `?account=${accountId}` : '');
  let existing;
  try { existing = await chrome.runtime.sendMessage({ action: 'app:locate', page }); } catch {}
  if (existing) { await chrome.tabs.update(existing.id, { active: true, ...((route || accountId) ? { url: url + (route ? `#${route}` : '') } : {}) }); await chrome.windows.update(existing.windowId, { focused: true }); }
  else await chrome.tabs.create({ url: url + (route ? `#${route}` : '') });
}

function fromXPage(sender) {
  try {
    const url = new URL(sender.url);
    return (
      sender.id === chrome.runtime.id &&
      sender.tab &&
      url.protocol === 'https:' &&
      X_HOSTS.includes(url.hostname)
    );
  } catch {
    return false;
  }
}

// "Remember on this device" keeps an encrypted copy of the key in the
// extension's IndexedDB (see library/key-vault.js). Memory is used only where
// IndexedDB does not exist, such as unit tests.
const vault = createVault({ store: globalThis.indexedDB ? idbStore() : memoryStore() });

async function readSessionConfig() {
  return chrome.storage.session
    ? (await chrome.storage.session.get(AI_CONFIG_KEY))[AI_CONFIG_KEY]
    : memoryConfig;
}

async function writeSessionConfig(value) {
  if (chrome.storage.session) {
    await chrome.storage.session.setAccessLevel?.({ accessLevel: 'TRUSTED_CONTEXTS' });
    await chrome.storage.session.set({ [AI_CONFIG_KEY]: value });
  } else {
    memoryConfig = value;
  }
}

const readPrefs = async () => (await chrome.storage.local.get(AI_PREFS_KEY))[AI_PREFS_KEY] || {};
const writePrefs = async (prefs) => chrome.storage.local.set({ [AI_PREFS_KEY]: prefs });

// After a browser restart the session is empty; a remembered key for the same
// endpoint restores it.
async function readAIConfig() {
  const session = await readSessionConfig();
  if (session) return session;
  const prefs = await readPrefs();
  if (!prefs.remember) return null;
  const saved = await vault.load();
  if (!saved || saved.endpoint !== prefs.endpoint) return null;
  const restored = {
    provider: prefs.provider,
    endpoint: prefs.endpoint,
    model: prefs.model || '',
    key: saved.key
  };
  await writeSessionConfig(restored);
  return restored;
}

async function rememberKey(config, remember) {
  if (remember) await vault.save({ key: config.key, endpoint: config.endpoint });
  else await vault.clear();
}

const validKey = (key) =>
  typeof key === 'string' && key.length > 0 && key.length <= 8192 && !/[^\x21-\x7e]/.test(key);

// Saves provider, URL, model and key for this browser session. Omitting the key
// keeps the current one when the URL is unchanged, so switching models is cheap.
async function configureAI(payload) {
  const endpoint = normalizeBaseUrl(payload.endpoint);
  const current = await readAIConfig();
  const key = payload.key || (current?.endpoint === endpoint ? current.key : '');
  if (!validKey(key)) throw new Error('Enter a valid API key.');
  if (!(await chrome.permissions.contains(aiPermissions(endpoint)))) {
    throw new Error('Grant access to this API origin first.');
  }
  const provider = findProvider(payload.provider).id;
  const model = String(payload.model || '')
    .trim()
    .slice(0, 200);
  const value = { provider, endpoint, model, key };
  const remember =
    typeof payload.remember === 'boolean'
      ? payload.remember
      : Boolean((await readPrefs()).remember);
  await writeSessionConfig(value);
  await rememberKey(value, remember);
  await writePrefs({ provider, endpoint, model, remember });
  return aiStatus();
}

async function aiStatus() {
  const config = await readAIConfig();
  const prefs = await readPrefs();
  const source = config || prefs;
  return {
    connected: Boolean(config?.key),
    configured: Boolean(config?.key && config?.model),
    remember: Boolean(prefs.remember),
    provider: source.provider || (source.endpoint ? detectProvider(source.endpoint).id : ''),
    endpoint: source.endpoint || '',
    model: source.model || ''
  };
}

async function setRemember(remember) {
  const config = await readAIConfig();
  if (remember && !config?.key) throw new Error('Connect a provider first.');
  if (config?.key) await rememberKey(config, remember);
  else await vault.clear();
  await writePrefs({ ...(await readPrefs()), remember });
  return aiStatus();
}

async function fetchModels() {
  const config = await readAIConfig();
  if (!config?.key) throw new Error('Connect a provider first.');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), AI_TIMEOUT_MS);
  try {
    return parseModelList(await listModels(config, controller.signal));
  } catch (error) {
    if (controller.signal.aborted) throw new Error('Listing models timed out.');
    throw new Error(
      error instanceof TypeError ? 'Could not reach the provider. Check the URL.' : error.message
    );
  } finally {
    clearTimeout(timer);
  }
}

async function forgetAI() {
  for (const controller of requests.values()) controller.abort();
  memoryConfig = null;
  await chrome.storage.session?.remove(AI_CONFIG_KEY);
  await vault.clear();
  await writePrefs({ ...(await readPrefs()), remember: false });
  return {};
}

async function runAI(action, payload) {
  // Reserve the single request slot before any await, so two requests that
  // arrive together cannot both pass the check and both be billed.
  if (requests.size) throw new Error('Another AI request is running.');
  const requestId = String(payload.requestId || crypto.randomUUID());
  const controller = new AbortController();
  requests.set(requestId, controller);
  let timer = null;
  try {
    const config = await readAIConfig();
    if (!config?.key || !config.model) throw new Error('Set up AI in Settings first.');
    if (!(await chrome.permissions.contains(aiPermissions(config.endpoint)))) {
      throw new Error('API permission was removed. Save the AI settings again.');
    }
    if (action === 'analytics:interpret') {
      const data = await analytics.readAccount(payload.accountId);
      const account = data.accounts[payload.accountId];
      if (!account) throw new Error('No analytics for this account yet.');
      timer = setTimeout(() => controller.abort(), AI_TIMEOUT_MS);
      const days = [7, 28, 90].includes(payload.days) ? payload.days : 28;
      const reading = await generateInterpretation(config, interpretationInput(account, { days }), controller.signal);
      return { ...reading, model: config.model };
    }
    const input =
      action === 'ai:test'
        ? {
            id: 'test',
            title: 'Connection test',
            text: 'A short note about reading tools.',
            existingTags: []
          }
        : aiInput(await load(), payload.id);
    timer = setTimeout(() => controller.abort(), AI_TIMEOUT_MS);
    const suggestion = await generateSuggestion(config, input, controller.signal);
    return action === 'ai:test'
      ? { connected: true }
      : { ...suggestion, model: config.model, updatedAt: input.updatedAt };
  } catch (error) {
    if (controller.signal.aborted) throw new Error('The request was cancelled or timed out.');
    throw new Error(
      error instanceof TypeError ? 'Could not reach the provider. Check the URL.' : error.message
    );
  } finally {
    clearTimeout(timer);
    requests.delete(requestId);
  }
}

// The seed file exists only in local development builds (see tooling/build-dev.mjs).
async function readSeed() {
  try {
    const response = await fetch(chrome.runtime.getURL(SEED_PATH));
    if (!response.ok) throw new Error();
    return await response.json();
  } catch {
    throw new Error('Sample data is only available in development builds.');
  }
}

const xHandleFromUrl = (rawUrl) => {
  try {
    const match = new URL(rawUrl).pathname.match(/^\/([A-Za-z0-9_]{1,15})\/(?:status|statuses|article)\/\d+(?:\/|$)/i);
    return match ? match[1].toLowerCase() : '';
  } catch {
    return '';
  }
};

const isXFocusArticleUrl = (rawUrl) => {
  try {
    return /^\/([A-Za-z0-9_]{1,15})\/article\/\d+(?:\/|$)/i.test(new URL(rawUrl).pathname);
  } catch {
    return false;
  }
};

const isXStatusUrl = (rawUrl) => {
  try {
    return /^\/([A-Za-z0-9_]{1,15})\/status(?:es)?\/\d+(?:\/|$)/i.test(new URL(rawUrl).pathname);
  } catch {
    return false;
  }
};

function canEditHighlightFromUrl(senderUrl, existing, article, claimedArticleId) {
  let pageArticleId;
  try {
    pageArticleId = contentId(senderUrl);
  } catch {
    return false;
  }
  if (existing.articleId === pageArticleId) return true;
  for (const url of [existing.pageUrl, article?.url, article?.canonicalUrl]) {
    if (url && contentId(url) === pageArticleId) return true;
  }
  // X Focus mode (/user/article/<articleId>) and status mode (/user/status/<statusId>)
  // can refer to the same long-form article. Allow editing when the sender is a matching
  // Focus-mode or status tab for the same author and claims the matching articleId.
  const isCrossMode =
    (isXFocusArticleUrl(senderUrl) &&
      (isXStatusUrl(article?.canonicalUrl) || isXStatusUrl(existing.pageUrl))) ||
    (isXStatusUrl(senderUrl) &&
      (isXFocusArticleUrl(article?.canonicalUrl) || isXFocusArticleUrl(existing.pageUrl)));
  if (isCrossMode && claimedArticleId === existing.articleId) {
    const senderHandle = xHandleFromUrl(senderUrl);
    const knownHandles = [
      String(article?.authorHandle || '').replace(/^@/, '').trim().toLowerCase(),
      xHandleFromUrl(article?.canonicalUrl),
      xHandleFromUrl(article?.url),
      xHandleFromUrl(existing.pageUrl)
    ].filter(Boolean);
    if (senderHandle && knownHandles.includes(senderHandle)) return true;
  }
  return false;
}

function canEditHighlightFromSender(sender, existing, article, claimedArticleId) {
  const urls = [sender?.url, sender?.tab?.url].filter(Boolean);
  return urls.some((url) => canEditHighlightFromUrl(url, existing, article, claimedArticleId));
}

async function dispatch(message, sender) {
  const { action, payload = {} } = message;
  if (action === 'app:open') {
    if (!fromPopup(sender) && !fromLibrary(sender)) throw new Error('Not allowed.');
    const route = payload.route === 'clips' ? 'highlights' : payload.route;
    await openPage(payload.page, ['highlights','bookmarks','analytics','data'].includes(route) ? route : '', payload.accountId); return {};
  }
  if (action === 'popup:summary') {
    if (!fromPopup(sender)) throw new Error('Not allowed.');
    const state = await load();
    const recent = [
      ...Object.values(state.bookmarks)
        .filter((item) => validId(item?.id))
        .map((item) => {
          const article = state.articles[item.id] || {};
          return {
            title: article.title || 'Untitled',
            url: article.canonicalUrl || article.url || '',
            at: typeof item.capturedAt === 'string' ? item.capturedAt.slice(0, 50) : '',
            kind: 'Bookmark'
          };
        }),
      ...Object.values(state.highlights).map((item) => ({
        title: item.text,
        url: state.articles[item.articleId]?.url || item.pageUrl,
        at: item.createdAt,
        kind:
          item.style === 'underline'
            ? 'Underline'
            : item.style === 'comment'
              ? 'Comment'
              : 'Highlight'
      }))
    ]
      .sort((a, b) => (Date.parse(b.at) || 0) - (Date.parse(a.at) || 0))
      .slice(0, 2);
    const status = await analytics.status();
    const accounts = Object.values(status.data.accounts);
    const id = viewAccount(accounts, { current: payload.accountId, bound: status.prefs.accountId }) || undefined;
    const account = id ? (await analytics.readOverview(id)).accounts[id] : null;
    const stats = account ? summary(account, { days: 7 }) : null;
    const q = status.sync.accounts?.[id] || {};
    const highlightCount = Object.keys(state.highlights).length;
    return { bookmarks: Object.keys(state.bookmarks).length, highlights: highlightCount, clips: highlightCount, recent, accounts: accounts.map(a => ({ id:a.id, handle:a.handle })), accountId:id, stats: stats ? { coverage:stats.coverage, kpis:stats.kpis.slice(0,3), start:stats.start, end:stats.end } : null, sync: { running:status.sync.running, paused:q.paused, queued:q.pending?.length || 0, capturedAt:q.lastCaptureAt, error:q.error, mode:status.prefs.mode } };
  }
  if (action === 'openClips' || action === 'openHighlights' || action === 'openLibrary') {
    if (sender.id !== chrome.runtime.id) throw new Error('Not allowed.');
    await openPage('library', action === 'openLibrary' ? 'bookmarks' : 'highlights');
    return {};
  }
  if (action === 'highlights:load') {
    if (!fromXPage(sender) || !validId(payload.articleId)) throw new Error('Not allowed.');
    await writes;
    const state = await loadKeys([KEYS.highlights]);
    return Object.values(state.highlights).filter((highlight) => highlight.articleId === payload.articleId);
  }
  if (action === 'highlights:edit' || action === 'highlights:delete') {
    if (!fromXPage(sender) || !validId(payload.id)) throw new Error('Not allowed.');
    const txOptions =
      action === 'highlights:edit'
        ? { readKeys: HIGHLIGHT_WRITE_KEYS, writeKeys: HIGHLIGHT_WRITE_KEYS }
        : { readKeys: ALL_KEYS, writeKeys: HIGHLIGHT_WRITE_KEYS };
    return transaction((state) => {
      const existing = state.highlights[payload.id];
      if (!existing) {
        if (action === 'highlights:delete') return { deleted: payload.id, alreadyDeleted: true };
        throw new Error('This item no longer exists.');
      }
      const article = state.articles[existing.articleId];
      if (!canEditHighlightFromSender(sender, existing, article, payload.articleId)) {
        throw new Error('Not allowed.');
      }
      if (action === 'highlights:edit') {
        mutate(state, 'edit', {
          type: 'highlight',
          id: payload.id,
          expectedUpdatedAt: payload.expectedUpdatedAt,
          tags: payload.tags,
          note: payload.note,
          style: payload.style
        });
        return { highlight: state.highlights[payload.id] };
      }
      if (
        payload.expectedUpdatedAt !== undefined &&
        payload.expectedUpdatedAt !== (existing.updatedAt || '')
      ) {
        throw new Error('This item changed in another tab. Reopen it before deleting.');
      }
      mutate(state, 'delete', { type: 'highlight', ids: [payload.id] });
      return { deleted: payload.id };
    }, txOptions);
  }
  if (action === 'library:capture' || action === 'library:saveClip' || action === 'library:saveHighlight') {
    if (!fromXPage(sender)) throw new Error('Saving must start on X.');
    const isHighlightSave = action === 'library:saveHighlight' || action === 'library:saveClip';
    const mutation = action === 'library:saveHighlight' ? 'saveHighlight' : action.slice('library:'.length);
    const keys = isHighlightSave ? HIGHLIGHT_WRITE_KEYS : BOOKMARK_WRITE_KEYS;
    return transaction((state) => mutate(state, mutation, payload), { readKeys: keys, writeKeys: keys });
  }
  if (action.startsWith('analytics:window')) {
    if (!fromXPage(sender)) throw new Error('Sync controls must come from X.');
    return analytics.window(action, payload, sender);
  }
  if (action === 'analytics:capture' || action === 'analytics:visit' || action === 'analytics:seen') {
    if (!fromXPage(sender)) throw new Error('Analytics data must come from X.');
    if (action === 'analytics:seen') return analytics.seen(payload, sender);
    return action === 'analytics:capture' ? analytics.capture(payload, sender) : analytics.visit();
  }
  if (['import:status', 'import:checkpoint', 'import:finish'].includes(action)) {
    if (!fromXPage(sender)) throw new Error('Importing must start on X.');
    return enqueue(async () => {
      const state = await loadKeys(BOOKMARK_WRITE_KEYS);
      if (action === 'import:status') return importStatus(state, payload.ids);
      if (!validScope(payload.scope)) throw new Error('Invalid import scope.');
      const checkpoints = (await chrome.storage.local.get(IMPORT_KEY))[IMPORT_KEY] || {};
      if (action === 'import:checkpoint') {
        const checkpoint = usableCheckpoint(state, checkpoints[payload.scope]);
        // Page code needs only the boundary, never the historical list of IDs.
        return checkpoint ? { head: checkpoint.head, startedAt: checkpoint.startedAt } : null;
      }
      const next = nextCheckpoints(state, checkpoints, payload);
      if (next !== checkpoints) await chrome.storage.local.set({ [IMPORT_KEY]: next });
      return {};
    });
  }
  if (!fromLibrary(sender)) throw new Error('Open the Library to do this.');
  if (action === 'library:load') {
    await writes;
    return load();
  }
  if (action === 'library:edit') {
    const keys = ['highlight', 'clip'].includes(payload.type) ? [KEYS.highlights] : [KEYS.bookmarks];
    return transaction((state) => mutate(state, 'edit', payload), { readKeys: keys, writeKeys: keys });
  }
  if (action === 'library:delete') {
    return transaction((state) => mutate(state, 'delete', payload));
  }
  if (action === 'library:seed') {
    const seed = await readSeed();
    return transaction((state) =>
      payload.mode === 'remove' ? removeSeed(state) : applySeed(state, seed)
    );
  }
  if (action === 'ai:configure') return configureAI(payload);
  if (action === 'ai:status') return aiStatus();
  if (action === 'ai:models') return fetchModels();
  if (action === 'ai:forget') return forgetAI();
  if (action === 'ai:remember') return setRemember(payload.remember === true);
  if (action === 'ai:cancel') {
    requests.get(payload.requestId)?.abort();
    return {};
  }
  if (action === 'analytics:load') return analytics.status();
  if (action === 'analytics:pause') return analytics.pause();
  if (action === 'analytics:sync') return analytics.sync(payload);
  if (action === 'analytics:prefs') return analytics.setPrefs(payload);
  if (action === 'analytics:clear') return analytics.clear(payload);
  if (action === 'analytics:diagnostics') return analytics.diagnostics();
  if (action === 'analytics:importCsv') return analytics.importCsv(payload);
  if (action === 'ai:suggest' || action === 'ai:test' || action === 'analytics:interpret')
    return runAI(action, payload);
  throw new Error('Unsupported action.');
}

chrome.runtime.onInstalled.addListener((details) => {
  chrome.contextMenus.removeAll(() =>
    chrome.contextMenus.create({
      id: 'showTOC',
      title: 'Show Table of Contents',
      contexts: ['page'],
      documentUrlPatterns: ['https://x.com/*', 'https://twitter.com/*']
    })
  );
  if (details.reason === 'install' || details.reason === 'update') {
    reinjectContentScripts().catch(() => {});
  }
});

// Open X tabs keep working after an install or update without a reload.
async function reinjectContentScripts() {
  const tabs = await chrome.tabs.query({ url: ['https://x.com/*', 'https://twitter.com/*'] });
  for (const { tabId, js, css, world } of reinjectionTargets(chrome.runtime.getManifest(), tabs)) {
    try {
      if (css.length) await chrome.scripting.insertCSS({ target: { tabId }, files: css });
      await chrome.scripting.executeScript({ target: { tabId }, files: js, world });
    } catch {
      // The tab closed, navigated or is not scriptable; it loads the script on its next visit.
    }
  }
}

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === 'showTOC' && tab?.id) chrome.tabs.sendMessage(tab.id, { action: 'showPanel' }).catch(() => {});
});

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (typeof message?.action !== 'string' || message.action === 'app:locate') return false;
  dispatch(message, sender).then(
    (data) => respond({ ok: true, data }),
    (error) => respond({ ok: false, error: error.message })
  );
  return true;
});

// Recreate a lost alarm at worker startup without keeping the worker alive.
chrome.alarms?.onAlarm.addListener(alarm => { if (alarm.name === ALARM_NAME) analytics.tick().catch(() => {}); });
chrome.runtime.onStartup?.addListener(() => analytics.initialize().catch(() => {}));
analytics.initialize().catch(() => {});
