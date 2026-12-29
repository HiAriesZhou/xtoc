// Shared module shell. Each module owns its local views and state.
import { icon } from '../ui/icons.js';
import { highlightGroups, KEYS } from '../library/model.js';

const moduleName = location.pathname.split('/')[1];
const isLibrary = moduleName === 'library';
const ROUTES = isLibrary ? ['bookmarks', 'highlights'] : moduleName === 'analytics' ? ['analytics', 'data'] : ['settings'];
document.title = `XTOC ${moduleName[0].toUpperCase() + moduleName.slice(1)}`;
document.body.insertAdjacentHTML('afterbegin', `
  <a class="skip-link" href="#main">Skip to content</a>
  <header class="global-nav">
    <div class="global-nav-inner">
      <a class="brand" href="../library/index.html" aria-label="XTOC Library"><img id="brandIcon" alt="" width="24" height="24">XTOC</a>
      <nav aria-label="XTOC">
        <a href="../library/index.html" ${isLibrary ? 'aria-current="page"' : ''}>Library</a>
        <a href="../analytics/index.html" ${moduleName === 'analytics' ? 'aria-current="page"' : ''}>Analytics</a>
      </nav>
      <a class="settings-link" href="../settings/index.html" aria-label="Settings" ${moduleName === 'settings' ? 'aria-current="page"' : ''}>${icon('settings')}<span>Settings</span></a>
    </div>
  </header>
  <div class="app"><main class="main" id="main" tabindex="-1"></main><aside class="drawer" id="drawer" role="dialog" aria-label="Details" tabindex="-1" hidden></aside></div>
  <div class="toast" id="toast" role="status" aria-live="polite" hidden></div>`);

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (sender.id !== chrome.runtime.id || message.action !== 'app:locate' || message.page !== moduleName) return false;
  chrome.tabs.getCurrent().then(tab => respond({ id:tab.id, windowId:tab.windowId })); return true;
});
const TOAST_MS = 3200;

const main = document.getElementById('main');
const drawer = document.getElementById('drawer');
const toastEl = document.getElementById('toast');
let toastTimer = null;
let drawerOpener = null;
let drawerReturnFocus = null;

async function rpc(action, payload = {}) {
  const response = await chrome.runtime.sendMessage({ action, payload });
  if (!response?.ok) throw new Error(response?.error || 'XTOC is unavailable. Reload this page.');
  return response.data;
}

const ctx = {
  state: { articles: {}, highlights: {}, bookmarks: {} },
  ai: { configured: false },
  dirty: false,
  rpc,
  toast(message, tone = 'info') {
    toastEl.textContent = message;
    toastEl.dataset.tone = tone;
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (toastEl.hidden = true), TOAST_MS);
  },
  // Wraps a handler so failures surface as an error toast.
  guard(fn) {
    return async (...args) => {
      try {
        await fn(...args);
      } catch (error) {
        ctx.toast(error.message, 'error');
      }
    };
  },
  confirmDiscard() {
    if (ctx.dirty && !confirm('Discard unsaved changes?')) return false;
    ctx.dirty = false;
    return true;
  },
  openDrawer(html, { returnFocus = null } = {}) {
    const active = document.activeElement;
    if (!drawer.contains(active)) {
      drawerOpener =
        active && active !== document.body && active !== document.documentElement && active !== main
          ? active
          : null;
    }
    drawerReturnFocus = returnFocus;
    drawer.onclick = null;
    drawer.onchange = null;
    drawer.oninput = null;
    drawer.onkeydown = null;
    drawer.innerHTML = html;
    drawer.hidden = false;
    ctx.dirty = false;
    drawer.querySelector('form')?.addEventListener('input', () => (ctx.dirty = true));
    drawer.focus({ preventScroll: true });
    return drawer;
  },
  isDrawerOpen: () => !drawer.hidden,
  closeDrawer({ restoreFocus = false } = {}) {
    const opener = restoreFocus ? drawerOpener : null;
    const fallback = restoreFocus ? drawerReturnFocus : null;
    drawerOpener = null;
    drawerReturnFocus = null;
    drawer.hidden = true;
    drawer.onclick = null;
    drawer.onchange = null;
    drawer.oninput = null;
    drawer.onkeydown = null;
    drawer.innerHTML = '';
    ctx.dirty = false;
    if (restoreFocus) {
      const target = opener?.isConnected ? opener : typeof fallback === 'function' ? fallback() : null;
      (target?.isConnected ? target : main).focus({ preventScroll: true });
    }
  },
  async reload() {
    ctx.state = await rpc('library:load');
    renderCounts();
  },
  openBookmark: (id) => openRouteItem('bookmarks', 'bookmarks', id),
  openHighlight: (id) => openRouteItem('highlights', 'highlights', id),
  render: () => render()
};

const VIEW_LOADERS = {
  highlights: async () => (await import('./highlights-view.js')).createHighlightsView(ctx),
  bookmarks: async () => (await import('./bookmarks-view.js')).createBookmarksView(ctx),
  analytics: async () => (await import('./analytics-view.js')).createAnalyticsView(ctx),
  data: async () => (await import('./data-view.js')).createDataView(ctx),
  settings: async () => (await import('./settings-view.js')).createSettingsView(ctx)
};

const views = {};
const pendingViews = {};
let renderToken = 0;

async function getView(route) {
  if (views[route]) return views[route];
  if (!pendingViews[route]) {
    pendingViews[route] = VIEW_LOADERS[route]()
      .then((view) => (views[route] = view))
      .finally(() => delete pendingViews[route]);
  }
  return pendingViews[route];
}

async function openRouteItem(route, bucket, id) {
  if (!isLibrary || !id || !ctx.state[bucket][id]) return;
  if (!ctx.confirmDiscard()) return;
  let token = renderToken;
  if (currentRoute() !== route) {
    lastRoute = route;
    history.replaceState(null, '', `#${route}`);
    ctx.closeDrawer();
    const rendering = render();
    token = renderToken;
    await rendering;
  }
  const view = await getView(route);
  if (currentRoute() !== route || token !== renderToken || !ctx.state[bucket][id]) return;
  view.open(id);
}

const currentRoute = () => {
  const route = location.hash.slice(1) === 'clips' ? 'highlights' : location.hash.slice(1);
  return ROUTES.includes(route) ? route : ROUTES[0];
};

function renderCounts() {
  if (!isLibrary) return;
  const highlightCount = highlightGroups(ctx.state).reduce((sum, group) => sum + group.highlights.length, 0);
  const highlights = document.getElementById('count-highlights');
  const bookmarks = document.getElementById('count-bookmarks');
  if (highlights) highlights.textContent = highlightCount || '';
  if (bookmarks) bookmarks.textContent = Object.keys(ctx.state.bookmarks).length || '';
}

async function render() {
  const route = currentRoute();
  const token = ++renderToken;
  main.onclick = null;
  main.onchange = null;
  main.oninput = null;
  main.onkeydown = null;
  main.onpointermove = null;
  main.onpointerleave = null;
  main.onfocusin = null;
  main.onfocusout = null;
  document.querySelector('.viz-tip')?.setAttribute('hidden', '');
  if (isLibrary) chrome.storage.local.set({ xtocLibraryRoute: route });
  const view = await getView(route);
  if (token !== renderToken) return;
  lastRoute = route;
  view.render(main);
  renderCounts();
}

document.querySelector('.global-nav').addEventListener('click', event => { if (event.target.closest('a') && !ctx.confirmDiscard()) event.preventDefault(); });
document.querySelector('.skip-link').addEventListener('click', event => {
  event.preventDefault(); // The hash belongs to the module router, not focus targets.
  main.focus();
  main.scrollIntoView({ block: 'start' });
});
let lastRoute = currentRoute();
window.addEventListener('hashchange', () => {
  if (!ctx.confirmDiscard()) {
    history.replaceState(null, '', `#${lastRoute}`);
    return;
  }
  lastRoute = currentRoute();
  ctx.closeDrawer();
  render();
});

function dismissDrawer() {
  if (!ctx.confirmDiscard()) return;
  ctx.closeDrawer({ restoreFocus: true });
  views[currentRoute()]?.onDrawerClose?.();
}

drawer.addEventListener('click', (event) => {
  if (event.target.closest('[data-action="close-drawer"]')) dismissDrawer();
});

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !drawer.hidden) dismissDrawer();
});

// Saves from X tabs show up live unless an edit is in progress.
// Only library keys matter here; settings such as AI preferences do not re-render.
const LIBRARY_KEYS = Object.values(KEYS);
chrome.storage.onChanged.addListener(async (changes, area) => {
  if (!isLibrary || area !== 'local' || ctx.dirty) return;
  if (!Object.keys(changes).some((key) => LIBRARY_KEYS.includes(key))) return;
  await ctx.reload();
  render();
});

// Shadow under the sticky page header once content scrolls beneath it.
window.addEventListener(
  'scroll',
  () => main.querySelector('.page-top')?.classList.toggle('is-stuck', window.scrollY > 0),
  { passive: true }
);

window.addEventListener('beforeunload', (event) => {
  if (ctx.dirty) event.preventDefault();
});

const brandIcon = chrome.runtime.getManifest().icons?.['32'];
if (brandIcon) document.getElementById('brandIcon').src = chrome.runtime.getURL(brandIcon);

try {
  ctx.ai = await rpc('ai:status');
  if (isLibrary) {
    if (!location.hash) {
      const saved = await chrome.storage.local.get('xtocLibraryRoute');
      const savedRoute = saved.xtocLibraryRoute === 'clips' ? 'highlights' : saved.xtocLibraryRoute;
      if (ROUTES.includes(savedRoute)) {
        history.replaceState(null, '', `#${savedRoute}`);
        lastRoute = savedRoute;
      }
    }
    await ctx.reload();
  }
} catch (error) {
  ctx.toast(error.message, 'error');
}
render();
