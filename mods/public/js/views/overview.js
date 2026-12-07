// Pagina "Overzicht": de stand van zaken, problemen en mods per categorie.
import { html } from '../html.js';
import { emptyState, issueItem, modsById } from '../components.js';

export function title() {
  return 'Overzicht';
}

export function render(state) {
  const { mods, issues } = state;

  if (mods.length === 0) {
    return html`
      <div class="page">
        <header class="page-header"><h1>Overzicht</h1></header>
        ${emptyState({
          title: 'Nog geen mods',
          text: 'Voeg je eerste mod toe om je laadvolgorde bij te houden.',
          action: html`<a class="btn btn-primary" href="#/mods/new">Mod toevoegen</a>`,
        })}
      </div>`;
  }

  const byId = modsById(state);
  const active = mods.filter((mod) => mod.is_active);
  const plugins = active.filter((mod) => mod.plugin);
  const hasOrderIssues = issues.some((issue) => issue.type === 'order');

  return html`
    <div class="page">
      <header class="page-header">
        <h1>Overzicht</h1>
        <p class="tally">
          <span><b>${mods.length}</b> mods</span>
          <span><b>${active.length}</b> aan</span>
          <span><b>${plugins.length}</b> plugins</span>
          <span class="${issues.length > 0 ? 'is-bad' : ''}"><b>${issues.length}</b> ${issues.length === 1 ? 'probleem' : 'problemen'}</span>
        </p>
      </header>

      <div class="columns">
        <section aria-labelledby="issues-title">
          <h2 class="section-title" id="issues-title">Problemen</h2>
          ${issues.length > 0
            ? html`<ul class="issue-list">${issues.map((issue) => issueItem(issue, byId))}</ul>`
            : html`<p class="empty-inline">Geen problemen.</p>`}
          ${hasOrderIssues
            ? html`<button class="btn section-action" type="button" data-action="autofix">Volgorde oplossen</button>`
            : ''}
        </section>

        <section aria-labelledby="cat-title">
          <h2 class="section-title" id="cat-title">Per categorie</h2>
          ${categoryList(mods)}
        </section>
      </div>
    </div>`;
}

function categoryList(mods) {
  const counts = new Map();
  for (const mod of mods) counts.set(mod.category, (counts.get(mod.category) ?? 0) + 1);
  const rows = [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));

  return html`
    <ul class="ledger">
      ${rows.map(([category, count]) => html`
        <li><span>${category}</span><i aria-hidden="true"></i><span>${count}</span></li>`)}
    </ul>`;
}
