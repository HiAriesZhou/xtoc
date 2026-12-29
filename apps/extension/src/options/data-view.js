import { icon } from '../ui/icons.js';
import { viewAccount } from '../analytics/view-account.js';

const MAX_CSV_BYTES = 10 * 1024 * 1024;

export function createDataView(ctx) {
  let main = null;
  let accountId = '';
  const isDataRoute = () => Boolean(main) && location.hash === '#data';

  async function refresh() {
    try {
      const { prefs, data, sync } = await ctx.rpc('analytics:load');
      if (!isDataRoute()) return;
      const accounts = Object.values(data.accounts);
      const remembered = (await chrome.storage.local.get('xtocAnalyticsViewAccount')).xtocAnalyticsViewAccount;
      if (!isDataRoute()) return;
      accountId = viewAccount(accounts, {
        query: new URLSearchParams(location.search).get('account'),
        remembered,
        current: accountId,
        bound: prefs.accountId
      });
      const field = main.querySelector('#accountField');
      const picker = main.querySelector('[data-action="sync-account"]');
      picker.replaceChildren(
        ...accounts.map((a) => {
          const option = document.createElement('option');
          option.value = a.id;
          option.textContent = `@${a.handle || a.id}`;
          return option;
        })
      );
      picker.value = accountId;
      field.hidden = accounts.length <= 1;

      const q = sync.accounts?.[accountId] || {};
      const meta = accounts.find((a) => a.id === accountId);
      const handlePrefix = accounts.length === 1 && meta?.handle ? `@${meta.handle} · ` : '';
      main.querySelector('#dataCounts').textContent = meta
        ? `${handlePrefix}${meta.counts?.daily || 0} days · ${meta.counts?.posts || 0} posts saved locally. Missing days remain unknown.`
        : 'No account saved yet. Sync from X to start.';
      main.querySelector('#dataStatus').textContent =
        `${sync.running ? 'Syncing' : q.paused ? 'Paused' : 'Idle'} · ${Object.keys(q.windows || {}).length} windows checked · ${q.pending?.length || 0} queued${q.error ? ' · ' + q.error : ''}`;

      const syncBtn = main.querySelector('[data-action="sync-now"]');
      syncBtn.disabled = Boolean(sync.running);
      syncBtn.textContent = sync.running ? 'Syncing…' : 'Sync from X';
      main.querySelector('[data-action="pause-sync"]').disabled = !sync.running;
      main.querySelector('[data-action="clear-analytics"]').disabled = !accountId;

      const modeInput = main.querySelector('[data-action="sync-mode"]');
      modeInput.value = prefs.mode || (prefs.autoSync ? 'visit' : 'manual');
      modeInput.disabled = false;
    } catch {
      // Background unavailable; controls stay disabled.
    }
  }

  async function setSyncMode(mode) {
    try {
      await ctx.rpc('analytics:prefs', { mode, accountId });
      ctx.toast(
        mode === 'background'
          ? 'Background updates enabled. You can pause them in Analytics.'
          : 'Automatic update preference saved.'
      );
    } finally {
      await refresh();
    }
  }

  async function clearAnalytics() {
    if (!accountId || !confirm('Delete local analytics for the selected account? Your X account is not affected.')) return;
    await ctx.rpc('analytics:clear', { accountId });
    accountId = '';
    await refresh();
    ctx.toast('Analytics data deleted.');
  }

  function render() {
    main.innerHTML = `
      <div class="page-top">
        <a class="back-link" href="#analytics">${icon('arrow')}Back to Analytics</a>
        <header class="page-head"><div class="page-title"><h1>Data &amp; Sync</h1></div></header>
      </div>
      <section class="card" id="analyticsCard">
        <div class="card-head"><h2>Account data</h2></div>
        <label class="field" id="accountField" hidden><span>Account</span><select class="input" data-action="sync-account" aria-label="Sync account"></select></label>
        <p class="hint" id="dataCounts"></p>
        <p class="hint" id="dataStatus" role="status"></p>
        <div class="inline-actions start">
          <button class="btn btn-primary" type="button" data-action="sync-now">Sync from X</button>
          <button class="btn btn-secondary" type="button" data-action="pause-sync" disabled>Pause sync</button>
          <label class="btn btn-secondary file-btn">Import X CSV<input class="visually-hidden" type="file" accept=".csv,text/csv" multiple data-action="import-data"></label>
        </div>
        <p class="subtle">Sync reads your own X Analytics (X Premium) by opening its pages in a background tab of this browser. Data stays on this device.</p>
        <label class="sync-preference"><span>Automatic updates<small>Inactive X tabs may briefly appear. They do not take focus. Browser sleep delays updates; missed runs are combined on return.</small></span>
          <select class="input" data-action="sync-mode" aria-label="Automatic analytics updates" disabled>
            <option value="manual">Manual only</option>
            <option value="visit">Daily when I open X</option>
            <option value="background">Every 6 hours while Chrome is running</option>
          </select>
        </label>
        <p class="hint">Off by default. Existing daily-on-visit preferences stay unchanged. Sync reads only the selected signed-in account, saves history locally, and stops if login or account access changes.</p>
        <div class="inline-actions start">
          <button class="btn btn-ghost-danger" type="button" data-action="clear-analytics" disabled>Delete selected account data</button>
        </div>
      </section>`;

    main.onclick = (event) => {
      const action = event.target.closest('[data-action]')?.dataset.action;
      if (action === 'sync-now' || action === 'pause-sync') {
        return ctx.guard(async () => {
          await ctx.rpc(action === 'sync-now' ? 'analytics:sync' : 'analytics:pause', { accountId });
          await refresh();
        })();
      }
      if (action === 'clear-analytics') return ctx.guard(clearAnalytics)();
    };

    main.onchange = (event) => {
      const action = event.target.dataset.action;
      if (action === 'sync-account') {
        accountId = event.target.value;
        const url = new URL(location.href);
        url.searchParams.set('account', accountId);
        history.replaceState(null, '', url);
        chrome.storage.local.set({ xtocAnalyticsViewAccount: accountId });
        refresh();
      }
      if (action === 'import-data') {
        ctx.guard(async () => {
          for (const file of event.target.files) {
            if (file.size > MAX_CSV_BYTES) throw new Error('Choose a CSV under 10 MB.');
            await ctx.rpc('analytics:importCsv', { text: await file.text(), accountId });
          }
          event.target.value = '';
          await refresh();
          ctx.toast('CSV imported.');
        })();
      }
      if (action === 'sync-mode') ctx.guard(() => setSyncMode(event.target.value))();
    };

    main.oninput = null;
    return refresh();
  }

  return {
    render(container) {
      main = container;
      return render();
    }
  };
}
