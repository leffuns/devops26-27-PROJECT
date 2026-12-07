// Startpunt van de frontend.
// Dit is een "single page app": er is maar één HTML-pagina. Het stuk na de # in de
// adresbalk (#/mods, #/order, ...) bepaalt welke "pagina" we in <main> tekenen.
import { api } from './api.js';
import { html, icon } from './html.js';
import * as overview from './views/overview.js';
import * as modList from './views/mods.js';
import * as detail from './views/detail.js';
import * as form from './views/form.js';
import * as order from './views/order.js';

const view = document.getElementById('view');
const toastBox = document.getElementById('toasts');
const dialog = document.getElementById('confirm');

// Adres -> pagina. De groepen tussen haakjes (\d+) worden "params" (bv. het id).
const routes = [
  { pattern: /^#?\/?$/, page: overview, nav: 'overview' },
  { pattern: /^#\/mods$/, page: modList, nav: 'mods' },
  { pattern: /^#\/mods\/new$/, page: form, nav: 'new' },
  { pattern: /^#\/mods\/(\d+)$/, page: detail, nav: 'mods' },
  { pattern: /^#\/mods\/(\d+)\/edit$/, page: form, nav: 'mods' },
  { pattern: /^#\/order$/, page: order, nav: 'order' },
];

// Alles wat de pagina's nodig hebben, op één plek.
export const app = {
  state: null,

  // Nieuwe toestand van de server: bewaren en de huidige pagina opnieuw tekenen.
  update(state) {
    this.state = state;
    render();
  },

  // Alleen bewaren, nog niet tekenen (bv. vlak voor we naar een andere pagina gaan).
  setState(state) {
    this.state = state;
  },

  async reload() {
    this.update(await api('GET', '/api/state'));
  },

  navigate(hash) {
    if (location.hash === hash) render();
    else location.hash = hash;
  },

  toast,
  confirm,
};

function render() {
  const route = routes.find((candidate) => candidate.pattern.test(location.hash));
  if (!route) {
    location.hash = '#/';
    return;
  }
  const params = location.hash.match(route.pattern).slice(1);

  view.innerHTML = String(route.page.render(app.state, params));
  // Elke pagina mag na het tekenen event listeners koppelen aan haar eigen elementen.
  route.page.mount?.(view.firstElementChild, app, params);

  document.title = `${route.page.title(app.state, params)} · Mod Ledger`;
  for (const link of document.querySelectorAll('[data-nav]')) {
    if (link.dataset.nav === route.nav) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }

  const badge = document.querySelector('[data-issue-count]');
  const count = app.state.issues.length;
  badge.textContent = count;
  badge.hidden = count === 0;
  badge.setAttribute('aria-label', `${count} problemen`);
}

// ---------------------------------------------------------------------------
// Acties die op meerdere pagina's bestaan (één listener op <main>).
// ---------------------------------------------------------------------------
view.addEventListener('click', async (event) => {
  const toggle = event.target.closest('[data-toggle]');
  if (toggle) {
    event.preventDefault();
    await toggleMod(Number(toggle.dataset.toggle), toggle);
    return;
  }
  const autofix = event.target.closest('[data-action="autofix"]');
  if (autofix) {
    await autoFixOrder(autofix);
  }
});

async function toggleMod(id, button) {
  const mod = app.state.mods.find((candidate) => candidate.id === id);
  if (!mod) return;
  const next = !mod.is_active;
  button.setAttribute('aria-checked', String(next)); // meteen tonen, niet wachten op de server
  try {
    app.update(await api('PATCH', `/api/mods/${id}`, { is_active: next }));
    toast(`${mod.name} staat nu ${next ? 'aan' : 'uit'}.`, 'success');
  } catch (error) {
    button.setAttribute('aria-checked', String(mod.is_active));
    toast(error.message, 'error');
  }
}

async function autoFixOrder(button) {
  button.disabled = true;
  const before = app.state.mods.map((mod) => mod.id).join();
  try {
    const next = await api('POST', '/api/load-order/auto');
    const changed = next.mods.map((mod) => mod.id).join() !== before;
    app.update(next);
    toast(changed ? 'Laadvolgorde opgelost.' : 'De laadvolgorde was al in orde.', 'success');
  } catch (error) {
    button.disabled = false;
    toast(error.message, 'error');
  }
}

// ---------------------------------------------------------------------------
// Meldingen (toasts) en bevestigingsvenster
// ---------------------------------------------------------------------------
function toast(message, type = 'info') {
  const element = document.createElement('div');
  element.className = `toast toast-${type}`;
  element.setAttribute('role', type === 'error' ? 'alert' : 'status');
  element.innerHTML = String(html`${icon(type === 'error' ? 'alert' : 'check')}<span>${message}</span>`);
  toastBox.append(element);
  setTimeout(() => {
    element.classList.add('leaving');
    setTimeout(() => element.remove(), 250);
  }, type === 'error' ? 5000 : 3000);
}

function confirm({ title, message, confirmLabel = 'Bevestigen', danger = false }) {
  dialog.querySelector('[data-title]').textContent = title;
  dialog.querySelector('[data-message]').textContent = message;
  const ok = dialog.querySelector('[data-ok]');
  ok.textContent = confirmLabel;
  ok.className = danger ? 'btn btn-danger' : 'btn btn-primary';
  dialog.returnValue = '';
  dialog.showModal();
  return new Promise((resolve) => {
    dialog.addEventListener('close', () => resolve(dialog.returnValue === 'ok'), { once: true });
  });
}

// Klik naast het venster = annuleren.
dialog.addEventListener('click', (event) => {
  if (event.target === dialog) dialog.close('cancel');
});

// ---------------------------------------------------------------------------
// Opstarten
// ---------------------------------------------------------------------------
window.addEventListener('hashchange', () => {
  render();
  window.scrollTo(0, 0);
  view.focus({ preventScroll: true });
});

async function start() {
  try {
    app.state = await api('GET', '/api/state');
    render();
  } catch (error) {
    view.innerHTML = String(html`
      <div class="page">
        <div class="empty">
          ${icon('alert')}
          <h2>Kan de server niet bereiken</h2>
          <p>${error.message}</p>
          <button class="btn" type="button" data-retry>Opnieuw proberen</button>
        </div>
      </div>`);
    view.querySelector('[data-retry]').addEventListener('click', () => location.reload());
  }
}

start();
