import { SEED_PATH } from '../library/dev-seed.js';
import { TOC_PREFS_KEY, normalizeTocPrefs } from '../library/toc-prefs.js';
import { createAISettings } from './ai-settings.js';
import { download, today } from './ui.js';

// Keeps the checkbox current when a tab hides or shows the contents.
chrome.storage.onChanged.addListener((changes, area) => {
  const input = document.getElementById('autoShowContents');
  if (area !== 'local' || !changes[TOC_PREFS_KEY] || !input) return;
  input.checked = normalizeTocPrefs(changes[TOC_PREFS_KEY].newValue).autoShow;
});

export function createSettingsView(ctx) {
  let main = null;

  // Only development builds show developer tools; release builds hide both cards.
  async function showDevTools() {
    if (!/Development/.test(chrome.runtime.getManifest().name)) return;
    main.querySelector('#devDiagnostics').hidden = false;
    try {
      const response = await fetch(chrome.runtime.getURL(SEED_PATH), { method: 'HEAD' });
      main.querySelector('#sampleData').hidden = !response.ok;
    } catch {
      // Missing seed file: leave sample data hidden.
    }
  }

  // A display preference read and written by the content script too, so it is
  // stored directly rather than through the background's Library transaction.
  async function bindContentsToggle() {
    const input = main.querySelector('#autoShowContents');
    const stored = await chrome.storage.local.get(TOC_PREFS_KEY);
    input.checked = normalizeTocPrefs(stored[TOC_PREFS_KEY]).autoShow;
    input.disabled = false;
    input.onchange = ctx.guard(async () => {
      const current = await chrome.storage.local.get(TOC_PREFS_KEY);
      const prefs = { ...normalizeTocPrefs(current[TOC_PREFS_KEY]), autoShow: input.checked };
      await chrome.storage.local.set({ [TOC_PREFS_KEY]: prefs });
      ctx.toast(input.checked ? 'Contents will show beside articles.' : 'Contents hidden beside articles.');
    });
  }

  async function runSeed(mode) {
    const result = await ctx.rpc('library:seed', { mode });
    if (mode === 'remove') ctx.toast(`Removed ${result.removed} sample highlights.`);
    else
      ctx.toast(
        result.added ? `Added ${result.added} sample highlights.` : 'Sample highlights are already loaded.'
      );
  }

  async function downloadDiagnostics() {
    const report = await ctx.rpc('analytics:diagnostics');
    download(
      `xtoc-analytics-diagnostics-${today()}.json`,
      JSON.stringify(report, null, 2),
      'application/json;charset=utf-8'
    );
  }

  function render() {
    main.innerHTML = `
      <div class="page-top"><header class="page-head"><div class="page-title"><h1>Settings</h1></div></header></div>
      <section class="card" id="contentsCard">
        <div class="card-head"><h2>Article contents</h2></div>
        <label class="check-row">
          <input class="check" type="checkbox" id="autoShowContents" disabled>
          <span>Show contents beside articles<small>A quiet contents list in X's right column, or beside the article in Focus mode.</small></span>
        </label>
      </section>
      <section class="card" id="aiCard"></section>
      <section class="card" id="sampleData" hidden>
        <div class="card-head"><h2>Sample data</h2><span class="badge">Development build</span></div>
        <p class="subtle">Adds 20 sample highlights for testing. Remove deletes only sample items.</p>
        <div class="inline-actions start">
          <button class="btn btn-secondary" type="button" data-action="seed-load">Load sample highlights</button>
          <button class="btn btn-ghost-danger" type="button" data-action="seed-remove">Remove sample data</button>
        </div>
      </section>
      <section class="card" id="devDiagnostics" hidden>
        <div class="card-head"><h2>Analytics diagnostics</h2><span class="badge">Development build</span></div>
        <p class="subtle">Structure of the last X responses (field names and types, no values) and stored counts, for checking the parsers.</p>
        <div class="inline-actions start">
          <button class="btn btn-secondary" type="button" data-action="analytics-diagnostics">Download analytics diagnostics</button>
        </div>
      </section>
      <section class="card">
        <h2>About XTOC</h2>
        <p class="subtle">Version ${chrome.runtime.getManifest().version}. Your library and analytics stay on this device. AI sends selected text or aggregates only when you request it.</p>
        <a href="https://github.com/HiAriesZhou/xtoc" target="_blank" rel="noopener noreferrer">Help and source on GitHub</a>
      </section>`;

    createAISettings(ctx, main.querySelector('#aiCard'));

    main.onclick = (event) => {
      const action = event.target.closest('[data-action]')?.dataset.action;
      if (action === 'analytics-diagnostics') return ctx.guard(downloadDiagnostics)();
      if (action === 'seed-load' || action === 'seed-remove') {
        ctx.guard(() => runSeed(action === 'seed-remove' ? 'remove' : 'load'))();
      }
    };
    main.onchange = null;
    main.oninput = null;
    showDevTools();
    ctx.guard(bindContentsToggle)();
  }

  return {
    render(container) {
      main = container;
      render();
    }
  };
}
