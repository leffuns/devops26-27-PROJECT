// Formulier om een mod toe te voegen (#/mods/new) of te bewerken (#/mods/12/edit).
import { api } from '../api.js';
import { html, icon } from '../html.js';
import { normalize, notFound } from '../components.js';

const EMPTY = {
  name: '', author: '', version: '', category: 'Overig', plugin: '', nexus_url: '', notes: '',
  is_active: true, requires: [], conflicts: [],
};

export function title(state, [id]) {
  return id ? 'Mod bewerken' : 'Mod toevoegen';
}

export function render(state, [idText]) {
  const editing = idText !== undefined;
  const mod = editing ? state.mods.find((candidate) => candidate.id === Number(idText)) : null;
  if (editing && !mod) return notFound();

  const values = mod ?? EMPTY;
  const others = state.mods
    .filter((other) => other.id !== mod?.id)
    .sort((a, b) => a.name.localeCompare(b.name));
  const backHref = editing ? `#/mods/${mod.id}` : '#/mods';

  return html`
    <div class="page">
      <a class="back" href="${backHref}">${icon('chevron-left')}${editing ? 'Terug naar de mod' : 'Alle mods'}</a>

      <header class="page-header">
        <div>
          <p class="eyebrow">${editing ? 'Bewerken' : 'Nieuwe mod'}</p>
          <h1>${editing ? mod.name : 'Mod toevoegen'}</h1>
        </div>
      </header>

      <form class="form" novalidate>
        <div class="form-grid">
          ${field({ name: 'name', label: 'Naam', required: true, span: true, control: html`
            <input class="input" id="f-name" name="name" value="${values.name}" maxlength="120"
              placeholder="bv. SkyUI" autocomplete="off" required>` })}

          ${field({ name: 'author', label: 'Auteur', control: html`
            <input class="input" id="f-author" name="author" value="${values.author}" maxlength="80" autocomplete="off">` })}

          ${field({ name: 'version', label: 'Versie', control: html`
            <input class="input" id="f-version" name="version" value="${values.version}" maxlength="40"
              placeholder="bv. 5.2" autocomplete="off">` })}

          ${field({ name: 'category', label: 'Categorie', control: html`
            <select class="input" id="f-category" name="category">
              ${state.categories.map((category) => html`
                <option ${category === values.category ? 'selected' : ''}>${category}</option>`)}
            </select>` })}

          ${field({
            name: 'plugin',
            label: 'Pluginbestand',
            hint: 'Komt in plugins.txt. Leeg laten als de mod geen .esp/.esm/.esl heeft.',
            control: html`
              <input class="input" id="f-plugin" name="plugin" value="${values.plugin}" maxlength="120"
                placeholder="bv. SkyUI_SE.esp" autocomplete="off" spellcheck="false">`,
          })}

          ${field({ name: 'nexus_url', label: 'Downloadpagina', span: true, control: html`
            <input class="input" id="f-nexus_url" name="nexus_url" type="url" value="${values.nexus_url}"
              maxlength="300" placeholder="https://www.nexusmods.com/skyrimspecialedition/mods/…"
              autocomplete="off" inputmode="url" spellcheck="false">` })}

          ${field({ name: 'notes', label: 'Notities', span: true, control: html`
            <textarea class="input" id="f-notes" name="notes" maxlength="2000"
              placeholder="Installatietips, MCM-instellingen, …">${values.notes}</textarea>` })}

          <label class="check span-2">
            <input type="checkbox" name="is_active" ${values.is_active ? 'checked' : ''}>
            <span>Actief in mijn modlijst</span>
          </label>
        </div>

        <div class="form-grid">
          ${picker({
            name: 'requires',
            label: 'Vereist',
            hint: 'Mods die aan moeten staan en eerder moeten laden.',
            mods: others,
            selected: values.requires,
          })}
          ${picker({
            name: 'conflicts',
            label: 'Werkt niet samen met',
            hint: 'Mods die nooit tegelijk aan mogen staan.',
            mods: others,
            selected: values.conflicts,
          })}
        </div>

        <div class="form-actions">
          <a class="btn btn-ghost" href="${backHref}">Annuleren</a>
          <button class="btn btn-primary" type="submit">${icon('check')}<span>${editing ? 'Opslaan' : 'Toevoegen'}</span></button>
        </div>
      </form>
    </div>`;
}

export function mount(root, app, [idText]) {
  const form = root.querySelector('form');
  if (!form) return; // "niet gevonden"-pagina
  const editing = idText !== undefined;

  // Zoeken binnen een keuzelijst en het teller-bolletje bijwerken.
  for (const box of form.querySelectorAll('[data-picker]')) {
    const count = box.querySelector('[data-count]');
    box.querySelector('[data-picker-search]')?.addEventListener('input', (event) => {
      const query = normalize(event.target.value.trim());
      for (const item of box.querySelectorAll('.picker-item')) {
        item.hidden = query !== '' && !normalize(item.textContent).includes(query);
      }
    });
    box.addEventListener('change', () => {
      const checked = box.querySelectorAll('input[type="checkbox"]:checked').length;
      count.textContent = checked > 0 ? checked : '';
    });
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    clearErrors(form);

    const data = new FormData(form);
    const body = {
      name: data.get('name'),
      author: data.get('author'),
      version: data.get('version'),
      category: data.get('category'),
      plugin: data.get('plugin'),
      nexus_url: data.get('nexus_url'),
      notes: data.get('notes'),
      is_active: data.has('is_active'),
      requires: data.getAll('requires').map(Number),
      conflicts: data.getAll('conflicts').map(Number),
    };
    if (!body.name.trim()) {
      showErrors(form, { name: 'Geef de mod een naam.' });
      return;
    }

    const button = form.querySelector('[type="submit"]');
    button.disabled = true;
    try {
      const result = editing
        ? await api('PUT', `/api/mods/${idText}`, body)
        : await api('POST', '/api/mods', body);
      app.setState(result);
      app.navigate(`#/mods/${result.savedId}`);
      app.toast(editing ? 'Wijzigingen opgeslagen.' : `${body.name.trim()} is toegevoegd.`, 'success');
    } catch (error) {
      button.disabled = false;
      if (Object.keys(error.fields).length > 0) showErrors(form, error.fields);
      else app.toast(error.message, 'error');
    }
  });
}

function field({ name, label, control, hint, required = false, span = false }) {
  return html`
    <div class="field ${span ? 'span-2' : ''}">
      <label for="f-${name}">${label}${required ? html` <span class="req" aria-hidden="true">*</span>` : ''}</label>
      ${control}
      ${hint ? html`<p class="hint">${hint}</p>` : ''}
      <p class="field-error" data-error-for="${name}" hidden></p>
    </div>`;
}

function picker({ name, label, hint, mods, selected }) {
  return html`
    <fieldset class="picker" data-picker>
      <legend>${label}<span class="picker-count" data-count>${selected.length > 0 ? selected.length : ''}</span></legend>
      <p class="hint">${hint}</p>
      ${mods.length > 6
        ? html`<input class="input" type="search" data-picker-search placeholder="Zoek in ${mods.length} mods…"
            aria-label="Zoek bij ${label}" autocomplete="off">`
        : ''}
      <div class="picker-list">
        ${mods.length > 0
          ? mods.map((mod) => html`
            <label class="picker-item">
              <input type="checkbox" name="${name}" value="${mod.id}" ${selected.includes(mod.id) ? 'checked' : ''}>
              <span>${mod.name}</span>
              <small>${mod.category}</small>
            </label>`)
          : html`<p class="hint">Nog geen andere mods.</p>`}
      </div>
      <p class="field-error" data-error-for="${name}" hidden></p>
    </fieldset>`;
}

function clearErrors(form) {
  for (const element of form.querySelectorAll('[data-error-for]')) {
    element.hidden = true;
    element.textContent = '';
  }
  for (const element of form.querySelectorAll('[aria-invalid]')) element.removeAttribute('aria-invalid');
}

// fields = { name: 'melding', ... } zoals de API ze terugstuurt.
function showErrors(form, fields) {
  let first = null;
  for (const [name, message] of Object.entries(fields)) {
    const box = form.querySelector(`[data-error-for="${name}"]`);
    if (!box) continue;
    box.textContent = message;
    box.hidden = false;
    const control = form.querySelector(`#f-${name}`);
    control?.setAttribute('aria-invalid', 'true');
    first ??= control ?? box;
  }
  first?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  if (first?.focus) first.focus({ preventScroll: true });
}
