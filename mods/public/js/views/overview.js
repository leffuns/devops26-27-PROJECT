// Pagina "Overzicht": cijfers, problemen en mods per categorie.
import { html, icon } from '../html.js';
import { emptyState, issueItem, modsById } from '../components.js';

export function title() {
  return 'Overzicht';
}

export function render(state) {
  const { mods, issues } = state;
  const byId = modsById(state);
  const active = mods.filter((mod) => mod.is_active);
  const plugins = active.filter((mod) => mod.plugin);
  const hasOrderIssues = issues.some((issue) => issue.type === 'order');

  if (mods.length === 0) {
    return html`
      <div class="page">
        ${header()}
        ${emptyState({
          iconName: 'package',
          title: 'Nog geen mods',
          text: 'Voeg je eerste mod toe om je laadvolgorde bij te houden.',
          action: html`<a class="btn btn-primary" href="#/mods/new">${icon('plus')}<span>Mod toevoegen</span></a>`,
        })}
      </div>`;
  }

  return html`
    <div class="page">
      ${header()}

      <section class="stats" aria-label="Cijfers">
        ${stat('Mods', mods.length, 'package')}
        ${stat('Actief', active.length, 'power')}
        ${stat('Plugins', plugins.length, 'file')}
        ${stat('Problemen', issues.length, 'alert', issues.length > 0 ? 'is-bad' : 'is-good')}
      </section>

      <div class="grid-2">
        <section class="card" aria-labelledby="issues-title">
          <div class="card-head">
            <h2 id="issues-title">${icon('alert')} Problemen</h2>
            ${hasOrderIssues
              ? html`<button class="btn" type="button" data-action="autofix">${icon('sparkles')}<span>Volgorde oplossen</span></button>`
              : ''}
          </div>
          ${issues.length > 0
            ? html`<ul class="issue-list">${issues.map((issue) => issueItem(issue, byId))}</ul>`
            : html`<div class="banner banner-ok">${icon('check')}<p>Geen problemen. Alle vereisten staan aan en laden op tijd.</p></div>`}
        </section>

        <section class="card" aria-labelledby="cat-title">
          <div class="card-head">
            <h2 id="cat-title">${icon('layers')} Per categorie</h2>
          </div>
          ${categoryBars(state)}
        </section>
      </div>
    </div>`;
}

// De breedte van de balkjes zetten we via JavaScript (style.width), omdat de
// Content-Security-Policy van de server inline style="..."-attributen blokkeert.
export function mount(root) {
  requestAnimationFrame(() => {
    for (const fill of root.querySelectorAll('[data-width]')) {
      fill.style.width = `${fill.dataset.width}%`;
    }
  });
}

function header() {
  return html`
    <header class="page-header">
      <div>
        <p class="eyebrow">Skyrim Special Edition</p>
        <h1>Overzicht</h1>
        <p class="lede">Je modlijst in één oogopslag: wat aan staat, wat ontbreekt en wat in de verkeerde volgorde laadt.</p>
      </div>
      <a class="btn btn-primary" href="#/mods/new">${icon('plus')}<span>Mod toevoegen</span></a>
    </header>`;
}

function stat(label, value, iconName, className = '') {
  return html`
    <div class="stat ${className}">
      <p class="stat-label">${icon(iconName)}${label}</p>
      <p class="stat-value">${value}</p>
    </div>`;
}

function categoryBars(state) {
  const counts = new Map();
  for (const mod of state.mods) counts.set(mod.category, (counts.get(mod.category) ?? 0) + 1);
  const rows = [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const max = Math.max(...counts.values());

  return html`
    <ul class="bars">
      ${rows.map(([category, count]) => {
        const index = state.categories.indexOf(category);
        return html`
          <li class="bar-row c${index === -1 ? 9 : index}">
            <span class="bar-name"><i class="dot"></i><span>${category}</span></span>
            <span class="bar-count">${count}</span>
            <span class="bar"><span class="bar-fill" data-width="${Math.round((count / max) * 100)}"></span></span>
          </li>`;
      })}
    </ul>`;
}
