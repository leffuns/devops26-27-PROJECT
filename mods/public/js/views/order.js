// Pagina "Volgorde": laadvolgorde aanpassen met slepen, pijltjes of het toetsenbord.
import { api } from '../api.js';
import { html, icon } from '../html.js';
import { emptyState, modsById } from '../components.js';

export function title() {
  return 'Laadvolgorde';
}

export function render(state) {
  const byId = modsById(state);
  const orderIssues = state.issues.filter((issue) => issue.type === 'order');
  // mod-id -> lijst van mods die eerder hadden moeten laden
  const loadsTooEarly = new Map();
  for (const issue of orderIssues) {
    loadsTooEarly.set(issue.modId, [...(loadsTooEarly.get(issue.modId) ?? []), byId.get(issue.otherId)]);
  }
  const activePlugins = state.mods.filter((mod) => mod.is_active && mod.plugin).length;
  const tooEarly = loadsTooEarly.size;

  return html`
    <div class="page">
      <header class="page-header">
        <div>
          <p class="eyebrow">Laadvolgorde</p>
          <h1>Volgorde</h1>
          <p class="lede">Bovenaan laadt eerst. Een mod moet altijd ná de mods laden die hij vereist.
            Sleep aan ${icon('grip', 'icon icon-inline')} of gebruik de pijltjes.</p>
        </div>
        <div class="actions">
          <button class="btn" type="button" data-action="autofix" ${orderIssues.length === 0 ? 'disabled' : ''}>
            ${icon('sparkles')}<span>Automatisch oplossen</span>
          </button>
          <a class="btn" href="/api/export/plugins.txt" download="plugins.txt">${icon('download')}<span>plugins.txt</span></a>
        </div>
      </header>

      ${tooEarly > 0
        ? html`<div class="banner banner-warning" role="status">${icon('alert')}
            <p><strong>${tooEarly} ${tooEarly === 1 ? 'mod laadt' : 'mods laden'} te vroeg.</strong>
            "Automatisch oplossen" verschuift alleen wat nodig is.</p></div>`
        : html`<div class="banner banner-ok" role="status">${icon('check')}
            <p>Alles laadt in een geldige volgorde. ${activePlugins} actieve plugins.</p></div>`}

      ${state.mods.length === 0
        ? emptyState({ iconName: 'layers', title: 'Nog geen mods', text: 'Voeg eerst een paar mods toe.' })
        : html`
          <ol class="order-list" aria-label="Laadvolgorde">
            ${state.mods.map((mod, index) => item(mod, index, state.mods.length, loadsTooEarly.get(mod.id)))}
          </ol>`}
    </div>`;
}

function item(mod, index, total, mustLoadAfter) {
  return html`
    <li class="order-item ${mod.is_active ? '' : 'is-inactive'} ${mustLoadAfter ? 'has-issue' : ''}" data-id="${mod.id}">
      <button type="button" class="handle" data-handle aria-label="${mod.name} verplaatsen met pijltje omhoog of omlaag">${icon('grip')}</button>
      <span class="order-pos">${index + 1}</span>
      <div class="order-main">
        <a href="#/mods/${mod.id}">${mod.name}</a>
        <small>${mod.plugin || 'geen plugin'}${mod.is_active ? '' : ' · uit'}</small>
        ${mustLoadAfter
          ? html`<small class="order-flag">${icon('alert')} moet ná ${mustLoadAfter.map((other) => other.name).join(', ')}</small>`
          : ''}
      </div>
      <div class="order-btns">
        <button type="button" class="btn btn-ghost btn-icon" data-move="-1" aria-label="${mod.name} omhoog"
          ${index === 0 ? 'disabled' : ''}>${icon('chevron-up')}</button>
        <button type="button" class="btn btn-ghost btn-icon" data-move="1" aria-label="${mod.name} omlaag"
          ${index === total - 1 ? 'disabled' : ''}>${icon('chevron-down')}</button>
      </div>
    </li>`;
}

export function mount(root, app) {
  const list = root.querySelector('.order-list');
  if (!list) return;

  // Eerst passen we de lijst op het scherm aan, en pas als je even stopt
  // (350 ms) sturen we de nieuwe volgorde naar de server. Zo geeft tien keer
  // snel op een pijltje klikken maar één verzoek.
  let timer = null;
  let busy = false;
  let changedSinceSend = false;

  const currentIds = () => [...list.children].map((li) => Number(li.dataset.id));

  function renumber() {
    [...list.children].forEach((li, index) => {
      li.querySelector('.order-pos').textContent = index + 1;
      li.querySelector('[data-move="-1"]').disabled = index === 0;
      li.querySelector('[data-move="1"]').disabled = index === list.children.length - 1;
    });
  }

  function changed(focus) {
    renumber();
    changedSinceSend = true;
    clearTimeout(timer);
    timer = setTimeout(() => send(focus), 350);
  }

  async function send(focus) {
    if (busy) {
      timer = setTimeout(() => send(focus), 150);
      return;
    }
    busy = true;
    changedSinceSend = false;
    try {
      const next = await api('PUT', '/api/load-order', { ids: currentIds() });
      if (changedSinceSend) {
        app.setState(next); // er is intussen weer geschoven: niet hertekenen, de volgende send komt eraan
      } else {
        app.update(next);
        restoreFocus(focus);
      }
    } catch (error) {
      app.toast(error.message, 'error');
      await app.reload();
    } finally {
      busy = false;
    }
  }

  // Pijltjesknoppen
  list.addEventListener('click', (event) => {
    const button = event.target.closest('[data-move]');
    if (!button) return;
    const li = button.closest('.order-item');
    if (move(li, Number(button.dataset.move))) {
      changed({ id: li.dataset.id, selector: `[data-move="${button.dataset.move}"]` });
      (button.disabled ? li.querySelector('[data-handle]') : button).focus();
    }
  });

  // Toetsenbord: focus op het handvat, dan pijltje omhoog/omlaag
  list.addEventListener('keydown', (event) => {
    const handle = event.target.closest('[data-handle]');
    if (!handle) return;
    const direction = { ArrowUp: -1, ArrowDown: 1 }[event.key];
    if (!direction) return;
    event.preventDefault();
    const li = handle.closest('.order-item');
    if (move(li, direction)) {
      changed({ id: li.dataset.id, selector: '[data-handle]' });
      handle.focus();
    }
  });

  // Slepen met muis, vinger of pen
  enableDrag(list, renumber, (id) => changed({ id, selector: '[data-handle]' }));
}

function move(li, direction) {
  const sibling = direction < 0 ? li.previousElementSibling : li.nextElementSibling;
  if (!sibling) return false;
  if (direction < 0) sibling.before(li);
  else sibling.after(li);
  return true;
}

function restoreFocus(focus) {
  if (!focus) return;
  const li = document.querySelector(`.order-item[data-id="${focus.id}"]`);
  const target = li?.querySelector(focus.selector);
  (target && !target.disabled ? target : li?.querySelector('[data-handle]'))?.focus({ preventScroll: true });
}

// Slepen met "pointer events": werkt hetzelfde voor muis en touchscreen.
function enableDrag(list, onMove, onDrop) {
  let dragged = null;
  let pointerId = null;
  let startIndex = -1;

  const indexOf = (li) => [...list.children].indexOf(li);

  list.addEventListener('pointerdown', (event) => {
    const handle = event.target.closest('[data-handle]');
    if (!handle || (event.pointerType === 'mouse' && event.button !== 0)) return;
    event.preventDefault();
    dragged = handle.closest('.order-item');
    pointerId = event.pointerId;
    startIndex = indexOf(dragged);
    // De lijst (niet het item) vangt de pointer, want het item verhuist in de DOM.
    list.setPointerCapture(pointerId);
    dragged.classList.add('dragging');
    list.classList.add('is-dragging');
  });

  list.addEventListener('pointermove', (event) => {
    if (!dragged || event.pointerId !== pointerId) return;
    const others = [...list.children].filter((li) => li !== dragged);
    const before = others.find((li) => {
      const box = li.getBoundingClientRect();
      return event.clientY < box.top + box.height / 2;
    });
    if (before) {
      if (dragged.nextElementSibling !== before) list.insertBefore(dragged, before);
    } else if (list.lastElementChild !== dragged) {
      list.append(dragged);
    }
    onMove();
    autoScroll(event.clientY);
  });

  const finish = (event) => {
    if (!dragged || event.pointerId !== pointerId) return;
    const id = dragged.dataset.id;
    const moved = indexOf(dragged) !== startIndex;
    dragged.classList.remove('dragging');
    list.classList.remove('is-dragging');
    dragged = null;
    if (moved) onDrop(id);
  };
  list.addEventListener('pointerup', finish);
  list.addEventListener('pointercancel', finish);
}

// Scroll mee als je tijdens het slepen bij de rand van het scherm komt.
function autoScroll(y) {
  const edge = 80;
  const bottom = window.innerHeight - (window.innerWidth < 960 ? 80 : 0);
  if (y < edge) window.scrollBy(0, -16);
  else if (y > bottom - edge) window.scrollBy(0, 16);
}
