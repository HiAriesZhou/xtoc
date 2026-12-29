// Shared shell, toolbar, selection, and drawer helpers for Library list views.
import { getSelectionState } from './clip-utils.js';
import { createDropdown } from './dropdown.js';
import { createSearch, esc, libraryTabs, selectionActions, tagChoices } from './ui.js';

export function libraryShellHtml({ active, actionsHtml, selectAllLabel }) {
  return `
    <div class="page-top">
      <header class="page-head">
        <div class="page-title"><h1>Library</h1><span class="subtle" id="subtitle"></span></div>
        ${actionsHtml}
      </header>
      ${libraryTabs(active)}
      <div class="toolbar">
        <input class="check" type="checkbox" id="selectAll" aria-label="${esc(selectAllLabel)}">
        <div class="toolbar-filters"><div id="search"></div><div id="tagFilter"></div></div>
        ${selectionActions()}
      </div>
    </div>
    <div class="list" id="list"></div>`;
}

export function mountLibraryToolbar(main, view, { searchPlaceholder, allTags, onFilter }) {
  createSearch(main.querySelector('#search'), {
    placeholder: searchPlaceholder,
    value: view.query,
    onInput: (query) => {
      view.query = query;
      onFilter();
    }
  });
  return createDropdown(main.querySelector('#tagFilter'), {
    ariaLabel: 'Filter by tag',
    align: 'end',
    options: tagChoices(allTags()),
    value: view.tag,
    onSelect: (tag) => {
      view.tag = tag;
      onFilter();
    }
  });
}

export function syncCheckboxes(main, selected) {
  for (const box of main.querySelectorAll('input[data-select]')) {
    box.checked = selected.has(box.dataset.select);
  }
}

export function syncSelectionUi(main, view, visibleIds, { onExport }) {
  // With a selection, the toolbar switches to selection mode in place (same height).
  main.querySelector('.toolbar').classList.toggle('is-selecting', view.selected.size > 0);
  main.querySelector('#selectionCount').textContent = `${view.selected.size} selected`;
  const { allSelected, someSelected } = getSelectionState(visibleIds, view.selected);
  const selectAll = main.querySelector('#selectAll');
  selectAll.checked = allSelected;
  selectAll.indeterminate = someSelected;
  selectAll.disabled = !visibleIds.length;
  onExport({ selectedCount: view.selected.size, visibleCount: visibleIds.length });
}

export function syncOpenRow(main, openId) {
  for (const row of main.querySelectorAll('.row[data-row]')) {
    row.classList.toggle('is-open', row.dataset.row === openId);
  }
}

export function findRowOpener(main, id) {
  if (!main || !id || typeof CSS === 'undefined' || !CSS.escape) return null;
  return main.querySelector(`[data-open="${CSS.escape(id)}"]`);
}

export function reconcileDrawer(ctx, view, exists, openDetail, renderList) {
  if (view.openId && ctx.isDrawerOpen() && exists(view.openId)) {
    renderList();
    openDetail(view.openId);
  } else {
    if (view.openId && ctx.isDrawerOpen()) ctx.closeDrawer();
    view.openId = '';
    renderList();
  }
}
