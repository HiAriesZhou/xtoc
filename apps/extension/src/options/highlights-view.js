import { highlightGroups, normalizeHighlightStyle } from '../library/model.js';
import { buildHighlightJumpUrl } from '../library/highlight-link.js';
import { bookmarkFiles, highlightFiles, noteName, zipFiles } from '../library/obsidian.js';
import { splitClipTagInput } from '../library/tags.js';
import { filterExcerptGroups } from './clip-utils.js';
import { renderAllJson } from './export-utils.js';
import { createDropdown } from './dropdown.js';
import {
  findRowOpener,
  libraryShellHtml,
  mountLibraryToolbar,
  reconcileDrawer,
  syncCheckboxes,
  syncOpenRow,
  syncSelectionUi
} from './library-list.js';
import {
  author,
  chips,
  download,
  emptyState,
  esc,
  formatDate,
  icon,
  iconButton,
  tagChoices,
  today
} from './ui.js';

const EXPORT_FORMATS = [
  { value: 'markdown', label: 'Markdown (Obsidian)' },
  { value: 'json', label: 'JSON' }
];

export function createHighlightsView(ctx) {
  const view = { query: '', tag: '', selected: new Set(), openId: '' };
  let main = null;
  let tagFilter = null;
  let exportMenu = null;
  let visibleIdsCache = [];

  const allTags = () => Object.values(ctx.state.highlights).flatMap((clip) => clip.tags || []);

  function filterGroups(all) {
    const groups = filterExcerptGroups(all, view.query);
    if (!view.tag) return groups;
    return groups
      .map((group) => ({
        ...group,
        excerpts: group.excerpts.filter((clip) => clip.tags.includes(view.tag))
      }))
      .filter((group) => group.excerpts.length);
  }

  const groupIds = (groups) => groups.flatMap((group) => group.excerpts.map((clip) => clip.id));

  function updateExport({ selectedCount, visibleCount }) {
    exportMenu.setLabel(selectedCount ? `Export ${selectedCount}` : 'Export');
    exportMenu.setDisabled(!selectedCount && !visibleCount);
  }

  function renderRow(clip, articleUrl) {
    const jumpUrl = buildHighlightJumpUrl(articleUrl, clip.id);
    const style = normalizeHighlightStyle(clip.style);
    const kindBadge =
      style === 'underline'
        ? '<span class="meta-kind" data-style="underline">Underline</span>'
        : style === 'comment'
          ? '<span class="meta-kind" data-style="comment">Comment</span>'
          : '';
    return `
      <div class="row ${clip.id === view.openId ? 'is-open' : ''}" data-row="${esc(clip.id)}">
        <input class="check" type="checkbox" data-select="${esc(clip.id)}" aria-label="Select highlight" ${view.selected.has(clip.id) ? 'checked' : ''}>
        <button class="row-body" type="button" data-open="${esc(clip.id)}">
          <span class="row-text clamp-3">${esc(clip.text)}</span>
          <span class="row-meta">
            <span>${esc(formatDate(clip.createdAt))}</span>
            ${kindBadge}
            ${clip.note ? `<span class="meta-icon" title="Has comment">${icon('comment', 13)}</span>` : ''}
            ${chips(clip.tags)}
          </span>
        </button>
        ${jumpUrl ? `<a class="icon-btn row-jump" href="${esc(jumpUrl)}" target="_blank" rel="noopener noreferrer" aria-label="Jump to highlight on X" data-tip="Jump on X">${icon('external', 15)}</a>` : ''}
      </div>`;
  }

  function renderGroup({ article, excerpts }) {
    const url = article.canonicalUrl || article.url;
    const meta = [
      author(article),
      `${excerpts.length} ${excerpts.length === 1 ? 'highlight' : 'highlights'}`
    ].filter(Boolean);
    return `
      <section class="group">
        <header class="group-head">
          ${url ? `<a class="group-title" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(article.title || 'Untitled')}${icon('external', 13)}</a>` : `<span class="group-title">${esc(article.title || 'Untitled')}</span>`}
          <span class="subtle">${esc(meta.join(' · '))}</span>
        </header>
        ${excerpts.map((clip) => renderRow(clip, url)).join('')}
      </section>`;
  }

  function renderList() {
    // Edits can add or remove tags; keep the filter's options current.
    view.tag = tagFilter.setOptions(tagChoices(allTags()), view.tag);
    const all = highlightGroups(ctx.state);
    const groups = filterGroups(all);
    const ids = groupIds(groups);
    visibleIdsCache = ids;
    view.selected = new Set([...view.selected].filter((id) => ctx.state.highlights[id]));
    const total = all.reduce((sum, group) => sum + group.excerpts.length, 0);
    main.querySelector('#subtitle').textContent = !total
      ? ''
      : ids.length < total
        ? `${ids.length} of ${total} shown`
        : `${all.length} ${all.length === 1 ? 'article' : 'articles'}`;
    main.querySelector('#list').innerHTML = groups.length
      ? groups.map(renderGroup).join('')
      : total
        ? emptyState('search', 'No matching highlights', 'Try another search or tag.')
        : emptyState(
            'highlights',
            'No highlights yet',
            'Select text in an X article to highlight, underline, or comment.'
          );
    syncSelectionUi(main, view, ids, { onExport: updateExport });
  }

  function exportIds() {
    return view.selected.size ? [...view.selected] : groupIds(filterGroups(highlightGroups(ctx.state)));
  }

  function exportMarkdown() {
    const files = highlightFiles(ctx.state, exportIds());
    download(`xtoc-highlights-${today()}.zip`, zipFiles(files));
  }

  function exportJson() {
    const ids = new Set(exportIds());
    const groups = highlightGroups(ctx.state)
      .map((group) => ({ ...group, excerpts: group.excerpts.filter((clip) => ids.has(clip.id)) }))
      .filter((group) => group.excerpts.length);
    const prefix = view.selected.size ? 'x-twitter-selected-highlights' : 'x-twitter-highlights';
    download(
      `${prefix}-${today()}.json`,
      renderAllJson(groups, new Date().toISOString()),
      'application/json;charset=utf-8'
    );
  }

  async function deleteClips(ids) {
    if (!confirm(ids.length === 1 ? 'Delete this highlight?' : `Delete ${ids.length} highlights?`)) return;
    await ctx.rpc('library:delete', { type: 'highlight', ids });
    ids.forEach((id) => view.selected.delete(id));
    if (ids.includes(view.openId)) closeDetail();
    await ctx.reload();
    renderList();
    ctx.toast(ids.length === 1 ? 'Highlight deleted.' : `${ids.length} highlights deleted.`);
  }

  function closeDetail() {
    view.openId = '';
    ctx.closeDrawer();
  }

  function exportOneMarkdown(clip, article, bookmark) {
    const files = bookmark ? bookmarkFiles(ctx.state, [bookmark.id]) : highlightFiles(ctx.state, [clip.id]);
    const content = Object.values(files)[0];
    if (!content) return;
    download(`${noteName(article.title || bookmark?.title, clip.articleId || clip.id)}.md`, content, 'text/markdown;charset=utf-8');
  }

  function renderLinkedBookmark(bookmark) {
    if (!bookmark) return '';
    const detail = bookmark.summary || bookmark.note || '';
    return `
      <section class="linked-bookmark" aria-label="Saved bookmark">
        <div class="linked-bookmark-head">
          <span class="eyebrow">Saved ${bookmark.kind === 'post' ? 'post' : 'article'}</span>
          <button class="btn btn-ghost btn-sm" type="button" data-action="open-bookmark">Open article &amp; notes${icon('arrow', 13)}</button>
        </div>
        ${detail ? `<p class="linked-bookmark-text clamp-2">${esc(detail)}</p>` : ''}
        ${bookmark.tags?.length ? `<div class="chips">${chips(bookmark.tags)}</div>` : ''}
      </section>`;
  }

  function openDetail(id) {
    const clip = ctx.state.highlights[id];
    if (!clip || !ctx.confirmDiscard()) return;
    view.openId = id;
    const article = ctx.state.articles[clip.articleId] || {
      id: clip.articleId,
      title: 'Untitled',
      url: clip.pageUrl || ''
    };
    const bookmark = ctx.state.bookmarks?.[clip.articleId] || null;
    const url = article.canonicalUrl || article.url;
    const jumpUrl = buildHighlightJumpUrl(url, clip.id);
    const linkUrl = jumpUrl || url;
    const style = normalizeHighlightStyle(clip.style);
    const eyebrow = style === 'underline' ? 'Underline' : style === 'comment' ? 'Comment' : 'Highlight';
    const drawer = ctx.openDrawer(`
      <header class="drawer-head">
        <span class="eyebrow">${eyebrow}</span>
        ${iconButton({ name: 'close', label: 'Close', action: 'close-drawer' })}
      </header>
      <form class="drawer-body" id="editForm">
        <blockquote class="quote">${esc(clip.text)}</blockquote>
        ${linkUrl ? `<a class="source" href="${esc(linkUrl)}" target="_blank" rel="noopener noreferrer" title="${esc(jumpUrl ? 'Jump to this highlight on X' : 'Open on X')}">${esc(article.title || 'Untitled')}${icon('external', 13)}</a>` : ''}
        ${renderLinkedBookmark(bookmark)}
        <div class="field">
          <span>Style</span>
          <div class="segment" role="group" aria-label="Style">
            <button type="button" data-style-choice="highlight" aria-pressed="${style === 'highlight'}">Highlight</button>
            <button type="button" data-style-choice="underline" aria-pressed="${style === 'underline'}">Underline</button>
            <button type="button" data-style-choice="comment" aria-pressed="${style === 'comment'}">Comment</button>
          </div>
          <input type="hidden" name="style" value="${esc(style)}">
        </div>
        <label class="field"><span>Tags</span><input class="input" name="tags" value="${esc((clip.tags || []).join(', '))}" placeholder="Separate with commas"></label>
        <label class="field"><span>Comment</span><textarea class="input" name="note" rows="6">${esc(clip.note || '')}</textarea></label>
      </form>
      <footer class="drawer-foot">
        <button class="btn btn-ghost-danger" type="button" data-action="delete-one">${icon('trash')}Delete</button>
        <div class="drawer-foot-actions">
          <button class="btn btn-secondary" type="button" data-action="export-one" title="${esc(bookmark ? 'Export this article and its highlights as an Obsidian Markdown note' : 'Export this highlight as an Obsidian Markdown note')}">${icon('download')}Export .md</button>
          <button class="btn btn-primary" type="submit" form="editForm">Save</button>
        </div>
      </footer>`,
      { returnFocus: () => findRowOpener(main, id) }
    );
    drawer.querySelector('#editForm').onsubmit = ctx.guard(async (event) => {
      event.preventDefault();
      const form = event.target.elements;
      await ctx.rpc('library:edit', {
        type: 'highlight',
        id,
        expectedUpdatedAt: clip.updatedAt || '',
        style: form.style.value,
        tags: splitClipTagInput(form.tags.value),
        note: form.note.value
      });
      ctx.dirty = false;
      await ctx.reload();
      renderList();
      openDetail(id);
      ctx.toast('Saved.');
    });
    drawer.onclick = ctx.guard(async (event) => {
      const styleBtn = event.target.closest('[data-style-choice]');
      if (styleBtn) {
        const nextStyle = normalizeHighlightStyle(styleBtn.dataset.styleChoice);
        const input = drawer.querySelector('input[name="style"]');
        if (input && input.value !== nextStyle) {
          input.value = nextStyle;
          drawer.querySelectorAll('[data-style-choice]').forEach((btn) => {
            btn.setAttribute('aria-pressed', String(btn.dataset.styleChoice === nextStyle));
          });
          ctx.dirty = true;
        }
        return;
      }
      const action = event.target.closest('[data-action]')?.dataset.action;
      if (action === 'delete-one') await deleteClips([id]);
      if (action === 'export-one') exportOneMarkdown(clip, article, bookmark);
      if (action === 'open-bookmark') ctx.openBookmark?.(clip.articleId);
    });
    syncOpenRow(main, view.openId);
  }

  function bind() {
    main.onclick = ctx.guard(async (event) => {
      const target = event.target.closest('[data-action], [data-open]');
      if (!target) return;
      if (target.dataset.open) return openDetail(target.dataset.open);
      const action = target.dataset.action;
      if (action === 'clear-selection') {
        view.selected.clear();
        syncCheckboxes(main, view.selected);
        syncSelectionUi(main, view, visibleIdsCache, { onExport: updateExport });
      }
      if (action === 'delete-selected') await deleteClips([...view.selected]);
    });
    main.onchange = (event) => {
      const id = event.target.dataset.select;
      if (id) {
        event.target.checked ? view.selected.add(id) : view.selected.delete(id);
        syncSelectionUi(main, view, visibleIdsCache, { onExport: updateExport });
      } else if (event.target.id === 'selectAll') {
        visibleIdsCache.forEach((clipId) =>
          event.target.checked ? view.selected.add(clipId) : view.selected.delete(clipId)
        );
        syncCheckboxes(main, view.selected);
        syncSelectionUi(main, view, visibleIdsCache, { onExport: updateExport });
      }
    };
    main.oninput = null;
    tagFilter = mountLibraryToolbar(main, view, {
      searchPlaceholder: 'Search highlights',
      allTags,
      onFilter: renderList
    });
    exportMenu = createDropdown(main.querySelector('#exportMenu'), {
      mode: 'menu',
      variant: 'primary',
      iconName: 'download',
      label: 'Export',
      align: 'end',
      options: EXPORT_FORMATS,
      onSelect: ctx.guard((format) => (format === 'json' ? exportJson() : exportMarkdown()))
    });
  }

  return {
    open(id) {
      if (main && ctx.state.highlights[id]) openDetail(id);
    },
    onDrawerClose() {
      view.openId = '';
      if (main) syncOpenRow(main, '');
    },
    render(container) {
      main = container;
      main.innerHTML = libraryShellHtml({
        active: 'highlights',
        actionsHtml: '<div id="exportMenu"></div>',
        selectAllLabel: 'Select all visible highlights'
      });
      bind();
      reconcileDrawer(ctx, view, (id) => Boolean(ctx.state.highlights[id]), openDetail, renderList);
    }
  };
}
