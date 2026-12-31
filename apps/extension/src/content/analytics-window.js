// Only controls the date picker in a tab created by an explicit/opted-in sync.
// It does not fetch data, replay requests, or read credentials.
import { findProfileLink } from './page-utils.js';
const abortError = () => Object.assign(new Error('Aborted'), { name: 'AbortError' });
const pause = (ms, signal) => new Promise((resolve, reject) => {
  if (signal?.aborted) return reject(abortError());
  const onAbort = () => { clearTimeout(timer); reject(abortError()); };
  const timer = setTimeout(() => { signal?.removeEventListener('abort', onAbort); resolve(); }, ms);
  signal?.addEventListener('abort', onAbort, { once: true });
});
const label = node => (node.getAttribute('aria-label') || node.textContent || '').trim();
const visible = node => node.getClientRects().length > 0;
const buttons = () => [...document.querySelectorAll('button,[role="button"]')].filter(visible);
async function waitFor(find, timeout = 12000, signal) {
  const end = Date.now() + timeout;
  do {
    if (signal?.aborted) throw abortError();
    const found = find();
    if (found) return found;
    await pause(100, signal);
  } while (Date.now() < end);
  throw new Error('X’s date controls did not become available.');
}
async function clickButton(matches, signal) {
  const node = await waitFor(() => buttons().find(n => matches(label(n))), 12000, signal);
  if (node.disabled || node.getAttribute('aria-disabled') === 'true') throw new Error('X does not allow this date range.');
  node.click();
  await pause(120, signal);
}
const dateLabel = day => new Date(`${day}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' });
async function chooseDay(day, signal) {
  const target = dateLabel(day);
  const targetMs = Date.parse(day);
  for (let i = 0; i < 25; i++) {
    if (signal?.aborted) throw abortError();
    const candidates = buttons();
    const exact = candidates.find(n => label(n) === target);
    if (exact) {
      if (exact.disabled || exact.getAttribute('aria-disabled') === 'true') throw new Error('X does not allow this date range.');
      exact.click(); await pause(120, signal); return;
    }
    const dates = candidates.map(label).filter(s => /^(Sunday|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday), /.test(s)).map(Date.parse).filter(Number.isFinite);
    if (!dates.length) throw new Error('X’s calendar format is not supported. Open X Analytics to check its date controls.');
    await clickButton(s => s === (targetMs < Math.min(...dates) ? 'Previous month' : 'Next month'), signal);
  }
  throw new Error('X’s calendar could not reach this date.');
}
export async function setAnalyticsWindow(task, rpc, signal) {
  if (!task?.from || !/^\d{4}-\d{2}-\d{2}$/.test(task.from) || !/^\d{4}-\d{2}-\d{2}$/.test(task.to)) return;
  await waitFor(() => buttons().find(n => label(n) === 'Select date range'), 12000, signal);
  // Select an alternate preset to avoid a cached no-op on the default window.
  await clickButton(s => s === '2W', signal);
  await clickButton(s => s === 'Select date range', signal);
  await clickButton(s => /^Start\b/.test(s), signal);
  await chooseDay(task.from, signal);
  // X may close the calendar after a selection; reopen only if necessary.
  if (!buttons().some(n => /^End\b/.test(label(n)))) await clickButton(s => s === 'Select date range', signal);
  await clickButton(s => /^End\b/.test(s), signal);
  // Arm before the final UI action. Captures from earlier selections cannot
  // complete this task, even if their responses arrive late.
  await rpc('analytics:window-armed', { id: task.id });
  await chooseDay(task.to, signal);
  await rpc('analytics:window-ready', { id: task.id });
  // Escape closes the date picker without changing its selected range.
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
}
export async function prepareAnalyticsWindow(rpc, signal) {
  const task = await rpc('analytics:window');
  if (!task || signal?.aborted) return;
  try {
    if (task.handle) {
      const profile = await waitFor(() => findProfileLink(document), 12000, signal);
      const href = profile.href || profile.getAttribute?.('href') || '';
      if (new URL(href, location.href).pathname.toLowerCase() !== '/' + task.handle.toLowerCase()) throw new Error('The signed-in X account changed. Resume sync for the matching account.');
    }
    await rpc('analytics:window-identity', { id: task.id });
    if (task.from) await setAnalyticsWindow(task, rpc, signal);
    else await rpc('analytics:window-ready', { id: task.id });
  }
  catch (error) {
    if (signal?.aborted || error?.name === 'AbortError') return;
    await rpc('analytics:window-error', { id: task.id, error: error.message, code: error.message === 'X does not allow this date range.' ? 'range-unavailable' : 'controls' });
  }
}
