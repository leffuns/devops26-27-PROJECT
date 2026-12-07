// Pagina met de details van één mod: #/mods/12
import { api } from '../api.js';
import { html, icon } from '../html.js';
import { categoryChip, formatDate, issueItem, modsById, notFound, toggleSwitch } from '../components.js';

export function title(state, [id]) {
  return state.mods.find((mod) => mod.id === Number(id))?.name ?? 'Niet gevonden';
}

export function render(state, [idText]) {
  const id = Number(idText);
  const byId = modsById(state);
  const mod = byId.get(id);
  if (!mod) return notFound();

  const requires = mod.requires.map((otherId) => byId.get(otherId)).filter(Boolean);
  const requiredBy = state.mods.filter((other) => other.requires.includes(id));
  const conflicts = mod.conflicts.map((otherId) => byId.get(otherId)).filter(Boolean);
  const issues = state.issues.filter((issue) => issue.modId === id || issue.otherId === id);
  const position = state.mods.indexOf(mod) + 1;
  const meta = [mod.author ? `door ${mod.author}` : 'auteur onbekend', mod.version ? `versie ${mod.version}` : null, `plaats ${position} van ${state.mods.length}`];

  return html`
    <div class="page">
      <a class="back" href="#/mods">${icon('chevron-left')}Alle mods</a>

      <header class="detail-header">
        <div>
          <p class="eyebrow">${mod.category}</p>
          <h1>${mod.name}</h1>
          <p class="lede">${meta.filter(Boolean).join(' · ')}</p>
        </div>
        <div class="detail-status">
          ${toggleSwitch(mod)}
          <span>${mod.is_active ? 'Actief' : 'Uit'}</span>
        </div>
      </header>

      <div class="actions detail-actions">
        <a class="btn" href="#/mods/${mod.id}/edit">${icon('edit')}<span>Bewerken</span></a>
        ${mod.nexus_url
          ? html`<a class="btn" href="${mod.nexus_url}" target="_blank" rel="noopener noreferrer">${icon('external')}<span>Downloadpagina</span></a>`
          : ''}
        <button class="btn btn-danger" type="button" data-action="delete">${icon('trash')}<span>Verwijderen</span></button>
      </div>

      ${issues.length > 0
        ? html`<ul class="issue-list detail-issues">${issues.map((issue) => issueItem(issue, byId))}</ul>`
        : ''}

      <div class="detail-grid">
        ${relationCard({
          title: 'Vereist',
          iconName: 'link',
          mods: requires,
          empty: 'Deze mod heeft niets anders nodig.',
          note: (other) => (other.is_active ? '' : 'staat uit'),
        })}
        ${relationCard({
          title: 'Vereist door',
          iconName: 'package',
          mods: requiredBy,
          empty: 'Geen enkele mod heeft deze nodig. Veilig om te verwijderen.',
          note: (other) => (other.is_active ? '' : 'uit'),
        })}
        ${relationCard({
          title: 'Werkt niet samen met',
          iconName: 'zap',
          mods: conflicts,
          empty: 'Geen bekende conflicten.',
          note: (other) => (other.is_active ? 'staat aan' : ''),
        })}
        <section class="card">
          <div class="card-head"><h2>${icon('file')} Details</h2></div>
          <dl class="facts">
            <dt>Categorie</dt><dd>${categoryChip(state, mod.category)}</dd>
            <dt>Plugin</dt><dd>${mod.plugin ? html`<code>${mod.plugin}</code>` : html`<span class="muted">geen</span>`}</dd>
            <dt>Toegevoegd</dt><dd>${formatDate(mod.created_at)}</dd>
            <dt>Gewijzigd</dt><dd>${formatDate(mod.updated_at)}</dd>
          </dl>
          ${mod.notes ? html`<p class="notes">${mod.notes}</p>` : ''}
        </section>
      </div>
    </div>`;
}

export function mount(root, app, [idText]) {
  const id = Number(idText);
  root.querySelector('[data-action="delete"]')?.addEventListener('click', async () => {
    const mod = app.state.mods.find((candidate) => candidate.id === id);
    const requiredBy = app.state.mods.filter((other) => other.requires.includes(id));
    if (requiredBy.length > 0) {
      app.toast(`Kan niet: ${requiredBy.map((other) => other.name).join(', ')} heeft deze mod nog nodig.`, 'error');
      return;
    }
    const ok = await app.confirm({
      title: `${mod.name} verwijderen?`,
      message: 'De mod en zijn vereisten en conflicten verdwijnen uit je lijst. Dit kan je niet ongedaan maken.',
      confirmLabel: 'Verwijderen',
      danger: true,
    });
    if (!ok) return;
    try {
      app.setState(await api('DELETE', `/api/mods/${id}`));
      app.navigate('#/mods');
      app.toast(`${mod.name} is verwijderd.`, 'success');
    } catch (error) {
      app.toast(error.message, 'error');
    }
  });
}

function relationCard({ title, iconName, mods, empty, note }) {
  return html`
    <section class="card">
      <div class="card-head"><h2>${icon(iconName)} ${title}</h2></div>
      ${mods.length > 0
        ? html`<ul class="relation-list">
            ${mods.map((other) => html`
              <li>
                <a href="#/mods/${other.id}">${other.name}</a>
                ${note(other) ? html`<span class="chip ${note(other) === 'staat aan' ? 'chip-error' : 'chip-off'}">${note(other)}</span>` : ''}
              </li>`)}
          </ul>`
        : html`<p class="empty-inline">${empty}</p>`}
    </section>`;
}
