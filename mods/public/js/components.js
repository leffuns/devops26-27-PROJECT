// Kleine bouwstenen die op meerdere pagina's terugkomen.
import { html, icon } from './html.js';

export const ISSUE_TITLE = {
  missing: 'Vereiste staat uit',
  order: 'Verkeerde volgorde',
  conflict: 'Conflict',
};

export function modsById(state) {
  return new Map(state.mods.map((mod) => [mod.id, mod]));
}

export function modLink(mod) {
  return mod ? html`<a href="#/mods/${mod.id}">${mod.name}</a>` : html`<em>een verwijderde mod</em>`;
}

export function describeIssue(issue, byId) {
  const mod = byId.get(issue.modId);
  const other = byId.get(issue.otherId);
  switch (issue.type) {
    case 'missing':
      return html`${modLink(mod)} vereist ${modLink(other)}, maar die staat uit.`;
    case 'order':
      return html`${modLink(mod)} laadt vóór ${modLink(other)}, maar heeft die nodig.`;
    case 'conflict':
      return html`${modLink(mod)} en ${modLink(other)} werken niet samen.`;
    default:
      return html`Onbekend probleem.`;
  }
}

export function issueItem(issue, byId) {
  return html`
    <li class="issue issue-${issue.severity}">
      ${icon(issue.type === 'conflict' ? 'zap' : 'alert')}
      <div>
        <strong>${ISSUE_TITLE[issue.type]}</strong>
        <p>${describeIssue(issue, byId)}</p>
      </div>
    </li>`;
}

export function categoryChip(state, category) {
  const index = state.categories.indexOf(category);
  return html`<span class="chip"><i class="dot c${index === -1 ? 9 : index}"></i>${category}</span>`;
}

export function toggleSwitch(mod) {
  return html`
    <button type="button" class="switch" role="switch"
      aria-checked="${String(mod.is_active)}"
      aria-label="${mod.name} ${mod.is_active ? 'uitzetten' : 'aanzetten'}"
      data-toggle="${mod.id}"></button>`;
}

export function emptyState({ iconName, title, text, action }) {
  return html`
    <div class="empty">
      ${icon(iconName)}
      <h2>${title}</h2>
      <p>${text}</p>
      ${action ?? ''}
    </div>`;
}

export function notFound() {
  return html`
    <div class="page">
      ${emptyState({
        iconName: 'alert',
        title: 'Mod niet gevonden',
        text: 'Misschien is hij net verwijderd.',
        action: html`<a class="btn" href="#/mods">Naar alle mods</a>`,
      })}
    </div>`;
}

export function formatDate(value) {
  return new Date(value).toLocaleDateString('nl-BE', { day: 'numeric', month: 'long', year: 'numeric' });
}

// Zoeken zonder op hoofdletters of accenten te letten ("é" vindt ook "e").
export function normalize(text) {
  return text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
}
