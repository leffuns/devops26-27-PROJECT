// Pagina "Mods": zoeken, filteren en aan/uit zetten.
import { html, icon } from '../html.js';
import { categoryChip, emptyState, normalize, toggleSwitch } from '../components.js';

// Buiten render(), zodat je filters blijven staan als je even naar een andere pagina gaat.
const filter = { q: '', category: '', status: 'all', sort: 'order' };

const STATUS_LABEL = { all: 'Alle', active: 'Actief', inactive: 'Uit' };
const SORT_LABEL = { order: 'Laadvolgorde', name: 'Naam (A–Z)', category: 'Categorie', newest: 'Nieuwste eerst' };

export function title() {
  return 'Mods';
}

export function render(state) {
  return html`
    <div class="page">
      <header class="page-header">
        <div>
          <p class="eyebrow">Bibliotheek</p>
          <h1>Mods</h1>
          <p class="lede">Alles wat je geïnstalleerd hebt. Tik op een mod voor details, of zet hem meteen aan of uit.</p>
        </div>
        <a class="btn btn-primary" href="#/mods/new">${icon('plus')}<span>Mod toevoegen</span></a>
      </header>

      <div class="toolbar">
        <label class="search">
          <span class="sr-only">Zoeken</span>
          ${icon('search')}
          <input class="input" type="search" name="q" value="${filter.q}"
            placeholder="Zoek op naam, auteur of plugin…" autocomplete="off" enterkeyhint="search">
        </label>
        <label>
          <span class="sr-only">Categorie</span>
          <select class="input" name="category">
            <option value="">Alle categorieën</option>
            ${state.categories.map((category) => html`
              <option value="${category}" ${category === filter.category ? 'selected' : ''}>${category}</option>`)}
          </select>
        </label>
        <label>
          <span class="sr-only">Sorteren</span>
          <select class="input" name="sort">
            ${Object.entries(SORT_LABEL).map(([value, label]) => html`
              <option value="${value}" ${value === filter.sort ? 'selected' : ''}>${label}</option>`)}
          </select>
        </label>
        <div class="segmented" role="group" aria-label="Toon">
          ${Object.entries(STATUS_LABEL).map(([value, label]) => html`
            <button type="button" data-status="${value}" aria-pressed="${String(filter.status === value)}">${label}</button>`)}
        </div>
      </div>

      <div data-results>${results(state)}</div>
    </div>`;
}

export function mount(root, app) {
  const resultsBox = root.querySelector('[data-results]');
  // Bij typen alleen de lijst opnieuw tekenen, niet de hele pagina (anders verlies je de focus).
  const redraw = () => {
    resultsBox.innerHTML = String(results(app.state));
  };

  root.querySelector('[name="q"]').addEventListener('input', (event) => {
    filter.q = event.target.value;
    redraw();
  });
  root.querySelector('[name="category"]').addEventListener('change', (event) => {
    filter.category = event.target.value;
    redraw();
  });
  root.querySelector('[name="sort"]').addEventListener('change', (event) => {
    filter.sort = event.target.value;
    redraw();
  });
  root.querySelector('.segmented').addEventListener('click', (event) => {
    const button = event.target.closest('[data-status]');
    if (!button) return;
    filter.status = button.dataset.status;
    for (const other of root.querySelectorAll('[data-status]')) {
      other.setAttribute('aria-pressed', String(other === button));
    }
    redraw();
  });
  root.addEventListener('click', (event) => {
    if (event.target.closest('[data-action="clear-filters"]')) {
      Object.assign(filter, { q: '', category: '', status: 'all' });
      app.update(app.state);
    }
  });
}

function results(state) {
  if (state.mods.length === 0) {
    return emptyState({
      iconName: 'package',
      title: 'Nog geen mods',
      text: 'Voeg je eerste mod toe.',
      action: html`<a class="btn btn-primary" href="#/mods/new">${icon('plus')}<span>Mod toevoegen</span></a>`,
    });
  }

  const list = filtered(state);
  if (list.length === 0) {
    return emptyState({
      iconName: 'search',
      title: 'Niets gevonden',
      text: 'Geen enkele mod past bij deze filters.',
      action: html`<button class="btn" type="button" data-action="clear-filters">Filters wissen</button>`,
    });
  }

  const positions = new Map(state.mods.map((mod, index) => [mod.id, index + 1]));
  const issueCounts = new Map();
  for (const issue of state.issues) {
    for (const id of [issue.modId, issue.otherId]) issueCounts.set(id, (issueCounts.get(id) ?? 0) + 1);
  }

  return html`
    <p class="result-count">${list.length === state.mods.length ? `${list.length} mods` : `${list.length} van ${state.mods.length} mods`}</p>
    <div class="mod-list">
      <div class="mod-head" aria-hidden="true">
        <span>#</span><span>Mod</span><span>Categorie</span><span>Status</span><span>Aan</span>
      </div>
      ${list.map((mod) => row(state, mod, positions.get(mod.id), issueCounts.get(mod.id) ?? 0))}
    </div>`;
}

function row(state, mod, position, issueCount) {
  const sub = [mod.author, mod.version && `v${mod.version}`, mod.plugin].filter(Boolean).join(' · ');
  let status;
  if (issueCount > 0) {
    status = html`<span class="chip chip-error">${icon('alert')}${issueCount} ${issueCount === 1 ? 'probleem' : 'problemen'}</span>`;
  } else if (!mod.is_active) {
    status = html`<span class="chip chip-off">Uit</span>`;
  } else {
    status = html`<span class="chip chip-ok">${icon('check')}In orde</span>`;
  }

  return html`
    <article class="mod-row ${mod.is_active ? '' : 'is-inactive'}">
      <span class="mod-pos" title="Plaats in de laadvolgorde">${position}</span>
      <div class="mod-main">
        <h3 class="mod-name"><a href="#/mods/${mod.id}">${mod.name}</a></h3>
        <p class="mod-sub">${sub || 'Geen extra info'}</p>
      </div>
      <div class="mod-tags">
        ${categoryChip(state, mod.category)}
        ${status}
      </div>
      ${toggleSwitch(mod)}
    </article>`;
}

function filtered(state) {
  const query = normalize(filter.q.trim());
  const list = state.mods.filter((mod) => {
    if (filter.category && mod.category !== filter.category) return false;
    if (filter.status === 'active' && !mod.is_active) return false;
    if (filter.status === 'inactive' && mod.is_active) return false;
    if (!query) return true;
    return normalize(`${mod.name} ${mod.author} ${mod.plugin}`).includes(query);
  });

  // state.mods staat al in laadvolgorde; voor de rest sorteren we een kopie.
  if (filter.sort === 'name') list.sort((a, b) => a.name.localeCompare(b.name));
  if (filter.sort === 'category') list.sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name));
  if (filter.sort === 'newest') list.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  return list;
}
