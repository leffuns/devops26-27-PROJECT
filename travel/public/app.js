// Reiskaart in de browser.
// De kaart is Leaflet, maar zonder kaarttegels van een andere website: alleen de omtrek van de landen
// (geo/countries-v1.json, één keer geladen en daarna uit de cache) en een heatmap van mijn steden.
// Alle adressen zijn relatief ("api/map"): de app staat onder /travel/, Traefik haalt dat er weer af.
'use strict';

const EDIT = location.pathname.endsWith('/edit'); // /travel/edit = bewerken, Traefik vraagt daar eerst de login

const COLORS = {
  land: '#1a2531',
  border: '#34475a',
  visited: '#8fc3ea',
  visitedBorder: '#c3e1f6',
};

const $ = (id) => document.getElementById(id);

let state = { places: [], countries: [] }; // wat de server stuurt (zie api/map)
let view = 'heat'; // 'heat' of 'countries'
let countryNames = new Map(); // "JP" -> "Japan"
let countryLayer;

// ---------- Praten met de server ----------

async function api(method, url, body, signal) {
  const response = await fetch(url, {
    method,
    signal,
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  // Is de login verlopen, dan stuurt Traefik ons naar de loginpagina (HTML in plaats van JSON)
  if (!(response.headers.get('content-type') ?? '').includes('application/json')) {
    throw new Error('You are not logged in anymore. Reload the page.');
  }
  const json = await response.json();
  if (!response.ok) throw new Error(json.error ?? 'Something went wrong.');
  return json;
}

// Beide downloads meteen starten, tegelijk, nog voor de kaart klaar is
const countriesReady = fetch('geo/countries-v1.json').then((r) => r.json());
const stateReady = api('GET', 'api/map');

let errorTimer;
function showError(message) {
  $('error').textContent = message;
  $('error').hidden = false;
  clearTimeout(errorTimer);
  errorTimer = setTimeout(() => ($('error').hidden = true), 6000);
}

// Een wijziging naar de server sturen; die antwoordt met de nieuwe toestand
async function change(method, url, body) {
  try {
    state = await api(method, url, body);
    draw();
  } catch (error) {
    showError(error.message);
  }
}

// ---------- Kaart ----------

const map = L.map('map', {
  preferCanvas: true, // alle landen op één canvas: veel sneller dan 240 losse SVG-vormen
  zoomSnap: 0.5,
  minZoom: 0, // op een gsm past de hele wereld zo op het scherm
  maxZoom: 7,
  maxBounds: [[-75, -220], [88, 220]],
  maxBoundsViscosity: 1,
  attributionControl: false, // de bronnen staan onderaan de pagina
});
map.fitBounds([[-50, -160], [72, 170]]);

// maxZoom 0: altijd volle sterkte. Standaard wordt de heatmap 2x zwakker per zoomniveau onder het maximum.
const heat = L.heatLayer([], {
  radius: 16,
  blur: 12,
  maxZoom: 0,
  minOpacity: 0.35,
  gradient: { 0.25: '#1f4e79', 0.5: '#4f9fd8', 0.75: '#c3e1f6', 1: '#ffffff' },
});

function visitedCountries() {
  return new Set([...state.places.map((p) => p.country), ...state.countries]);
}

function countryStyle(feature, visited) {
  const on = view === 'countries' && visited.has(feature.properties.iso);
  return {
    color: on ? COLORS.visitedBorder : COLORS.border,
    weight: 0.6,
    fillColor: on ? COLORS.visited : COLORS.land,
    fillOpacity: on ? 0.8 : 1,
  };
}

// Heat per stad: meer dagen = heter, maar logaritmisch. Anders gloeit de stad waar ik woon zo hard
// dat een week Osaka onzichtbaar wordt. Elke stad krijgt minstens 0.4, zodat ook één dag te zien is.
function heatPoints() {
  const most = Math.max(1, ...state.places.map((p) => p.days));
  return state.places.map((p) => [p.lat, p.lon, 0.4 + (0.6 * Math.log1p(p.days)) / Math.log1p(most)]);
}

// Land aanvinken of uitvinken (alleen in /edit, in de weergave Countries)
function toggleCountry({ iso, name }) {
  if (!EDIT || view !== 'countries' || !iso) return;
  if (state.places.some((p) => p.country === iso)) {
    showError(`${name} is coloured because of a city. Remove the city to unmark it.`);
    return;
  }
  change(state.countries.includes(iso) ? 'DELETE' : 'PUT', `api/countries/${iso}`);
}

// ---------- Alles tekenen ----------

function draw() {
  const visited = visitedCountries();
  countryLayer.setStyle((feature) => countryStyle(feature, visited));
  heat.setLatLngs(heatPoints());
  if (view === 'heat') heat.addTo(map);
  else heat.remove();

  const cities = state.places.length;
  $('stats').textContent =
    `${cities} ${cities === 1 ? 'city' : 'cities'} · ${visited.size} ${visited.size === 1 ? 'country' : 'countries'}`;
  drawPlaces();
  drawExtraCountries();
}

function element(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text; // textContent: namen worden nooit als HTML gelezen
  return el;
}

function drawPlaces() {
  $('places').replaceChildren(
    ...state.places.map((place) => {
      const li = element('li');
      li.dataset.id = place.id;

      // Klik op de naam = naar die stad op de kaart
      const name = element('button', 'place');
      name.type = 'button';
      name.append(element('span', '', place.name), ' ', element('span', 'country', countryNames.get(place.country) ?? place.country));
      name.addEventListener('click', () => map.setView([place.lat, place.lon], 5));
      li.append(name);

      if (EDIT) {
        const days = element('input');
        days.type = 'number';
        days.min = 1;
        days.max = 36500;
        days.value = place.days;
        days.setAttribute('aria-label', `Days in ${place.name}`);
        days.addEventListener('change', () => change('PUT', `api/places/${place.id}`, { days: Number(days.value) }));
        const remove = element('button', 'remove', '×');
        remove.type = 'button';
        remove.setAttribute('aria-label', `Remove ${place.name}`);
        remove.addEventListener('click', () => change('DELETE', `api/places/${place.id}`));
        li.append(days, remove);
      } else {
        li.append(element('span', 'days', `${place.days} ${place.days === 1 ? 'day' : 'days'}`));
      }
      return li;
    }),
  );
  $('empty').hidden = state.places.length > 0;
}

function drawExtraCountries() {
  $('extra').hidden = state.countries.length === 0;
  $('countries').replaceChildren(
    ...state.countries.map((iso) => {
      const name = countryNames.get(iso) ?? iso;
      const li = element('li', '', name);
      if (EDIT) {
        const remove = element('button', 'remove', '×');
        remove.type = 'button';
        remove.setAttribute('aria-label', `Unmark ${name}`);
        remove.addEventListener('click', () => change('DELETE', `api/countries/${iso}`));
        li.append(remove);
      }
      return li;
    }),
  );
}

// ---------- Heatmap / Countries ----------

for (const button of document.querySelectorAll('[data-view]')) {
  button.addEventListener('click', () => {
    view = button.dataset.view;
    for (const b of document.querySelectorAll('[data-view]')) b.setAttribute('aria-pressed', String(b === button));
    draw();
  });
}

// ---------- Zoeken en toevoegen (alleen in /edit) ----------

let searchTimer;
let searchController;

async function search() {
  const query = $('search').value.trim();
  searchController?.abort(); // een oudere zoekopdracht die nog loopt, is niet meer nodig
  if (query.length < 2) return drawResults([]);
  searchController = new AbortController();
  try {
    drawResults(await api('GET', `api/search?q=${encodeURIComponent(query)}`, undefined, searchController.signal));
  } catch (error) {
    if (error.name !== 'AbortError') showError(error.message);
  }
}

function drawResults(results) {
  $('results').replaceChildren(
    ...results.map((city) => {
      const button = element('button');
      button.type = 'button';
      const added = state.places.some((p) => p.id === city.id);
      button.append(element('span', '', city.name), ' ', element('span', 'muted', city.countryName + (added ? ' · added' : '')));
      button.addEventListener('click', () => add(city));
      const li = element('li');
      li.append(button);
      return li;
    }),
  );
}

async function add(city) {
  if (!state.places.some((p) => p.id === city.id)) await change('PUT', `api/places/${city.id}`, { days: 1 });
  $('search').value = '';
  drawResults([]);
  // Meteen het aantal dagen kunnen invullen
  document.querySelector(`#places li[data-id="${city.id}"] input`)?.select();
}

if (EDIT) {
  $('add').hidden = false;
  $('mode').textContent = 'Done';
  $('mode').href = './';
  // Pas zoeken als je even stopt met typen: niet bij elke letter een verzoek
  $('search').addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(search, 150);
  });
  // Enter = het eerste resultaat toevoegen
  $('add').addEventListener('submit', (event) => {
    event.preventDefault();
    $('results').querySelector('button')?.click();
  });
}

// ---------- Start ----------

Promise.all([countriesReady, stateReady])
  .then(([countries, firstState]) => {
    state = firstState;
    countryNames = new Map(countries.features.map((f) => [f.properties.iso, f.properties.name]));
    countryLayer = L.geoJSON(countries, {
      onEachFeature(feature, layer) {
        layer.bindTooltip(feature.properties.name, { sticky: true, direction: 'top', className: 'tip' });
        layer.on('click', () => toggleCountry(feature.properties));
      },
    }).addTo(map);
    draw();
  })
  .catch((error) => {
    $('stats').textContent = 'Could not load the map.';
    showError(error.message);
  });
