import { viewAccount } from '../analytics/view-account.js';
// Analytics page: reads the stored analytics, renders the sections and lets
// the user sync from X, change the period, export a digest or ask AI to
// interpret the numbers. All numbers come from src/analytics.
import { createAnalyticsRepository } from '../analytics-db.js';
import { ANALYTICS_KEYS, accountList } from '../analytics/store.js';
import { createSampleAnalyticsAccount } from '../analytics/sample-data.js';
import { postList, sortPosts, summary } from '../analytics/metrics.js';
import { digestMarkdown, inboundLedger, interactionLedger } from '../analytics/insights.js';
import { noteName } from '../library/obsidian.js';
import { attachChartHover } from './analytics-charts.js';
import {
  findingsCard,
  performanceCard,
  aiCard,
  audienceCard,
  coverageNote,
  breakdownCard,
  funnelCard,
  inboundCard,
  kpiTiles,
  ledgerCard,
  postDrawer,
  postsCard,
  timingCard,
  trendCards
} from './analytics-sections.js';
import { download, esc, icon, today as todayKey } from './ui.js';

const PERIODS = [7, 28, 90];
const PAGE = 15;
const SECTIONS = [['overview', 'Overview'], ['content', 'Content'], ['interactions', 'Interactions'], ['audience', 'Audience']];
const ANALYTICS_STORAGE = Object.values(ANALYTICS_KEYS);

const relative = (iso) => {
  const ms = Date.parse(iso || '');
  if (!Number.isFinite(ms)) return '';
  const minutes = Math.round((Date.now() - ms) / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `${hours} h ago`;
  return new Date(ms).toLocaleDateString();
};

export function createAnalyticsView(ctx) {
  let main = null;
  const repository = createAnalyticsRepository({ storage: chrome.storage.local });
  let reloadId = 0;
  let loaded = null; // { data, prefs, sync }
  const view = { accountId: '', days: 28, section: 'overview', sort: 'impressions', kind: 'post', limit: PAGE, preview: false, ai: { loading: false, result: null } };
  let sampleAccount = null;
  const isAnalyticsRoute = () => Boolean(main) && location.hash !== '#data';

  function activeAccount(accounts, today = Date.now()) {
    const real = accounts.find((a) => a.id === view.accountId);
    if (real) return { account: real, isSample: false };
    if (view.preview) {
      if (!sampleAccount) sampleAccount = createSampleAnalyticsAccount(today);
      return { account: sampleAccount, isSample: true };
    }
    return { account: null, isSample: false };
  }

  async function reload() {
    const id = ++reloadId;
    const next = await ctx.rpc('analytics:load');
    const accounts = accountList(next.data);
    if (accounts.length && view.preview) {
      view.preview = false;
      ctx.closeDrawer();
    }
    const remembered = (await chrome.storage.local.get('xtocAnalyticsViewAccount')).xtocAnalyticsViewAccount;
    view.accountId = viewAccount(accounts, { query:new URLSearchParams(location.search).get('account'), remembered, current:view.accountId });
    await chrome.storage.local.set({ xtocAnalyticsViewAccount:view.accountId });
    if (view.accountId) {
      const data = await repository.read({ accountId: view.accountId, since: Date.now() - 181 * 86400000 });
      next.data.accounts[view.accountId] = data.accounts[view.accountId];
    }
    if (id === reloadId) loaded = next;
  }

  function syncLine(sync, hasAccount) {
    const q = sync.accounts?.[view.accountId] || sync.accounts?.pending || {};
    const pending = q.pending?.length || 0;
    const error = q.error || sync.error;
    if (!hasAccount && !sync.running && !q.paused && !pending && !error) return '';
    const status = sync.running ? 'Syncing in an inactive tab' : q.paused ? 'Sync paused' : pending ? 'History sync queued' : 'Sync idle';
    const freshness = q.lastCaptureAt ? `Last capture ${relative(new Date(q.lastCaptureAt).toISOString())}` : sync.lastSuccessAt ? `Last capture ${relative(sync.lastSuccessAt)}` : 'No captures yet';
    return `<p class="a-sync" role="status">${esc(status)} · ${esc(freshness)}${loaded.prefs.mode === 'background' ? ' · updates every 6 hours' : ''}</p>
      ${error ? `<p class="a-sync is-error">${esc(error)}</p>` : ''}`;
  }

  function header(accounts, account, isSample) {
    const picker =
      accounts.length > 1
        ? `<select class="input input-sm" data-action="account" aria-label="Account">${accounts
            .map((a) => `<option value="${esc(a.id)}"${a.id === view.accountId ? ' selected' : ''}>@${esc(a.handle || a.id)}</option>`)
            .join('')}</select>`
        : isSample
          ? '<span class="badge">Sample preview</span>'
          : account?.handle
            ? `<span class="subtle">@${esc(account.handle)}</span>`
            : '';
    const running = Boolean(loaded.sync.running);
    const hasAccount = Boolean(account);
    return `
      <div class="page-top">
        <header class="page-head">
          <div class="page-title"><h1>Analytics</h1>${picker}</div>
          <div class="inline-actions">
            ${hasAccount ? `<div class="segment" role="group" aria-label="Period">${PERIODS.map((d) => `<button type="button" data-days="${d}" aria-pressed="${view.days === d}">${d}D</button>`).join('')}</div>` : ''}
            ${hasAccount && !isSample ? `<button type="button" class="btn btn-secondary" data-action="digest">${icon('download')}Digest</button>` : ''}
            <button type="button" class="btn btn-secondary" data-action="pause-sync"${running ? '' : ' hidden'}>Pause sync</button>
            ${hasAccount ? `<button type="button" class="btn btn-primary" data-action="sync"${running ? ' disabled' : ''}>${running ? 'Syncing…' : 'Sync from X'}</button>` : ''}
          </div>
        </header>
        <div class="a-sync-wrap">${syncWrap(loaded.sync, hasAccount)}</div>
      </div>`;
  }

  function syncWrap(sync, hasAccount) {
    return `${syncLine(sync, hasAccount)}<a class="data-link" href="#data" data-route="data">Data &amp; sync ${icon('arrow')}</a>`;
  }

  function empty() {
    const running = Boolean(loaded.sync.running);
    return `
      <section class="empty a-empty-card">
        <span class="empty-icon">${icon('sparkles', 20)}</span>
        <h2>Local X Analytics, only if you want it</h2>
        <p>Reading tools work on any X account. With X Premium, Sync reads your own X Analytics pages locally in IndexedDB and uploads nothing.</p>
        <div class="a-empty-actions">
          <button type="button" class="btn btn-primary" data-action="sync"${running ? ' disabled' : ''}>${running ? 'Syncing…' : 'Sync from X'}</button>
          <button type="button" class="btn btn-secondary" data-action="preview-sample">Preview sample data</button>
        </div>
      </section>`;
  }

  function sampleBanner() {
    return `
      <div class="a-sample-banner" role="status">
        <span><strong>Sample preview</strong> · Synthetic data only. Nothing is saved to your browser.</span>
        <button type="button" class="btn btn-secondary btn-sm" data-action="exit-preview">Exit preview</button>
      </div>`;
  }

  function render() {
    if (!isAnalyticsRoute()) return;
    const focused = main.contains(document.activeElement) ? document.activeElement : null;
    const focusSelector = focused?.dataset.days ? `[data-days="${focused.dataset.days}"]` : focused?.dataset.kind ? `[data-kind="${focused.dataset.kind}"]` : focused?.dataset.action ? `[data-action="${focused.dataset.action}"]` : null;
    if (!loaded) {
      main.innerHTML = '<div class="page-top"><header class="page-head"><div class="page-title"><h1>Analytics</h1></div></header></div>';
      return;
    }
    const accounts = accountList(loaded.data);
    const today = Date.now();
    const { account, isSample } = activeAccount(accounts, today);
    if (!account) {
      main.innerHTML = header(accounts, null, false) + empty();
      return;
    }
    const s = summary(account, { days: view.days, today });
    const posts = postList(account, { days: view.days, today, kind: 'all' });
    const shown = sortPosts(view.kind === 'all' ? posts : posts.filter((p) => p.kind === view.kind), view.sort);
    const originals = posts.filter(p => p.kind !== 'reply');
    const replies = posts.filter(p => p.kind === 'reply');
    const content = view.section === 'overview'
      ? `${kpiTiles(s)}<div class="a-overview-grid">${trendCards(s)}<div class="a-side">${findingsCard(posts, s)}${funnelCard(s.current)}</div></div>${isSample ? '' : aiCard(view.ai, ctx.ai?.configured)}`
      : view.section === 'content'
        ? `<div class="a-grid-2">${performanceCard(originals)}${performanceCard(replies, 'Replies')}</div>${postsCard(account, shown, view)}${breakdownCard(posts)}`
        : view.section === 'interactions'
          ? `${ledgerCard(interactionLedger(account, { days: view.days, today }))}${inboundCard(inboundLedger(account, { days: view.days, today }), Boolean(account.inbound))}`
          : `${audienceCard(account)}${timingCard(account, posts)}`;
    main.innerHTML = `
      ${header(accounts, account, isSample)}
      <div class="a-page">
        ${isSample ? sampleBanner() : ''}
        <nav class="tabs a-tabs" aria-label="Analytics sections">${SECTIONS.map(([key,label]) => `<button type="button" data-section="${key}" aria-current="${view.section === key ? 'page' : 'false'}">${label}</button>`).join('')}</nav>
        <div class="a-period"><strong>${esc(s.start)} – ${esc(s.end)} · UTC</strong><span>${view.section === 'audience' ? 'Audience: latest captured X snapshot; its range is set on X.' : 'Complete days. Posts: captured lifetime results of content published in this window.'}</span></div>
        ${view.section === 'overview' ? coverageNote(s) : ''}
        ${content}
      </div>`;
    attachChartHover(main);
    if (focusSelector) main.querySelector(focusSelector)?.focus({ preventScroll: true });
  }

  function downloadDigest(account) {
    const markdown = digestMarkdown(account, { days: view.days, today: Date.now() });
    const name = noteName(`${account.handle || 'x'} analytics ${todayKey()}`, 'xtoc-analytics');
    download(`${name}.md`, markdown, 'text/markdown;charset=utf-8');
  }

  async function interpret(account) {
    view.ai = { loading: true, result: view.ai.result };
    render();
    try {
      view.ai = { loading: false, result: await ctx.rpc('analytics:interpret', { accountId: account.id, days: view.days }) };
    } catch (error) {
      view.ai = { loading: false, result: null };
      ctx.toast(error.message, 'error');
    }
    render();
  }

  async function onClick(event) {
    const target = event.target.closest('[data-action], [data-days], [data-kind], [data-section], [data-post]');
    if (!target) return;
    const accounts = accountList(loaded?.data || { accounts: {} });
    const { account, isSample } = activeAccount(accounts);
    if (target.dataset.section) {
      view.section = target.dataset.section;
      ctx.closeDrawer();
      render();
      main.querySelector(`[data-section="${view.section}"]`)?.focus({ preventScroll: true });
      return;
    }
    if (target.dataset.days) {
      view.days = Number(target.dataset.days);
      view.limit = PAGE;
      view.ai = { loading: false, result: null };
      return render();
    }
    if (target.dataset.kind) {
      view.kind = target.dataset.kind;
      view.limit = PAGE;
      return render();
    }
    if (target.dataset.post && account) {
      const post = postList(account, { days: 3650 }).find((p) => p.id === target.dataset.post);
      if (post) {
        ctx.openDrawer(postDrawer(account, post, account.postDetails?.[post.id] || null, { isSample }), {
          returnFocus: () =>
            typeof CSS !== 'undefined' && CSS.escape ? main.querySelector(`button[data-post="${CSS.escape(post.id)}"]`) : null
        });
      }
      return;
    }
    const action = target.dataset.action;
    if (action === 'preview-sample') {
      view.preview = true;
      view.section = 'overview';
      view.days = 28;
      ctx.closeDrawer();
      return render();
    } else if (action === 'exit-preview') {
      view.preview = false;
      ctx.closeDrawer();
      return render();
    } else if (action === 'sync') {
      const prevSync = loaded.sync;
      view.preview = false;
      loaded.sync = { ...prevSync, running: true, error: null };
      render();
      try {
        await ctx.rpc('analytics:sync', { accountId: view.accountId });
        ctx.toast('Syncing in a background tab. Keep this browser signed in to X.');
      } catch (error) {
        loaded.sync = { ...(loaded?.sync || prevSync), running: false, error: error?.message || null };
        render();
        throw error;
      }
    } else if (action === 'pause-sync') {
      await ctx.rpc('analytics:pause');
      await reload(); render();
    } else if (action === 'more-posts') {
      view.limit += PAGE;
      render();
    } else if (action === 'digest' && account && !isSample) {
      downloadDigest(account);
    } else if (action === 'interpret' && account && !isSample) {
      await interpret(account);
    }
  }

  async function onChange(event) {
    const action = event.target.dataset.action;
    if (action === 'sort') view.sort = event.target.value;
    if (action === 'account') {
      view.accountId = event.target.value;
      const url = new URL(location.href); url.searchParams.set('account', view.accountId); history.replaceState(null, '', url);
      await chrome.storage.local.set({ xtocAnalyticsViewAccount:view.accountId });
      await reload();
      view.ai = { loading: false, result: null };
    }
    if (action === 'sort' || action === 'account') render();
  }

  // Captures and sync progress arrive while the page is open.
  let reloadTimer;
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || !isAnalyticsRoute()) return;
    if (!Object.keys(changes).some(key => ANALYTICS_STORAGE.includes(key))) return;
    if (changes[ANALYTICS_KEYS.revision] || changes[ANALYTICS_KEYS.data]) {
      clearTimeout(reloadTimer);
      reloadTimer = setTimeout(() => ctx.guard(async () => { await reload(); if (isAnalyticsRoute() && !ctx.isDrawerOpen()) render(); })(), 500);
    } else ctx.guard(async () => {
      const next = await ctx.rpc('analytics:load');
      if (!loaded || !isAnalyticsRoute()) return;
      loaded.sync = next.sync; loaded.prefs = next.prefs;
      const hasAccount = Boolean(activeAccount(accountList(loaded.data)).account);
      const line = main.querySelector('.a-sync-wrap');
      if (line) line.innerHTML = syncWrap(next.sync, hasAccount);
      const pause = main.querySelector('[data-action="pause-sync"]');
      if (pause) pause.hidden = !next.sync.running;
      for (const button of main.querySelectorAll('[data-action="sync"]')) {
        button.disabled = Boolean(next.sync.running);
        button.textContent = next.sync.running ? 'Syncing…' : 'Sync from X';
      }
    })();
  });

  return {
    async render(container) {
      main = container;
      main.onclick = ctx.guard(onClick);
      main.onchange = ctx.guard(onChange);
      main.oninput = null;
      main.onkeydown = null;
      render();
      try {
        await reload();
      } catch (error) {
        ctx.toast(error.message, 'error');
      }
      render();
    }
  };
}
