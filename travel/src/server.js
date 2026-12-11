// Reiskaart: een wereldkaart met een heatmap van de steden waar ik geweest ben, en de landen in kleur.
//
// Eén Express-server, net als Mod Ledger:
//   1. de frontend serveren: de bestanden in public/
//   2. een kleine JSON-API onder /api/...
// Er zit geen login in deze app. Traefik stuurt /edit en elke wijziging (alles behalve GET)
// eerst langs Authelia. Bekijken mag iedereen.
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { loadCities, searchCities } from './cities.js';

const PORT = Number(process.env.PORT ?? 3000);
const DATA_FILE = process.env.DATA_FILE ?? '/data/places.json'; // in het volume travel-data
const ROOT = path.join(import.meta.dirname, '..');
const PUBLIC_DIR = path.join(ROOT, 'public');

// ---------- Vaste gegevens: steden en landen (komen mee in het image) ----------

const cities = loadCities(path.join(ROOT, 'geodata', 'cities.tsv'));
const countryNames = new Map(
  JSON.parse(fs.readFileSync(path.join(PUBLIC_DIR, 'geo', 'countries-v1.json'), 'utf8'))
    .features.filter((f) => f.properties.iso)
    .map((f) => [f.properties.iso, f.properties.name]),
);

// ---------- Mijn gegevens: één klein JSON-bestand ----------
// { "places": { "<id van de stad>": aantal dagen }, "countries": ["FR", ...] }
// "countries" = landen die ik zelf aanvink, bv. een land waar ik alleen doorgereisd ben.
// Een paar honderd steden is klein genoeg om in het geheugen te houden: een database is hier overbodig.

function load() {
  try {
    return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return { places: {}, countries: [] }; // eerste start: nog leeg
    throw error;
  }
}

// Eerst naar een tijdelijk bestand, dan hernoemen. Zo is places.json nooit half geschreven,
// ook niet als de backup het net op dat moment kopieert.
function save() {
  fs.writeFileSync(`${DATA_FILE}.tmp`, JSON.stringify(data, null, 2));
  fs.renameSync(`${DATA_FILE}.tmp`, DATA_FILE);
}

const data = load();

// Wat de browser krijgt: mijn steden met naam, land en coördinaten, meeste dagen eerst.
function state() {
  const places = Object.entries(data.places)
    .map(([id, days]) => {
      const city = cities.get(Number(id));
      return city && { id: city.id, name: city.name, country: city.country, lat: city.lat, lon: city.lon, days };
    })
    .filter(Boolean)
    .sort((a, b) => b.days - a.days);
  return { places, countries: data.countries };
}

// ---------- Controle van de invoer ----------

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function cityFrom(param) {
  const city = cities.get(Number(param));
  if (!city) throw new HttpError(404, 'Unknown city.');
  return city;
}

function daysFrom(body) {
  const days = Number(body?.days ?? 1);
  if (!Number.isInteger(days) || days < 1 || days > 36500) throw new HttpError(400, 'Days must be a whole number from 1 to 36500.');
  return days;
}

function countryFrom(param) {
  if (!countryNames.has(param)) throw new HttpError(404, 'Unknown country.');
  return param;
}

// ---------- Server ----------

const app = express();
app.disable('x-powered-by');
// /EDIT is niet hetzelfde als /edit. Traefik let op hoofdletters bij de login-regel, dus de app ook.
app.set('case sensitive routing', true);

app.use((req, res, next) => {
  res.set({
    'Content-Security-Policy':
      "default-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'self'; frame-ancestors 'none'",
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
  });
  next();
});

// Snelheid: vendor/ (Leaflet) en geo/ (de landen) veranderen nooit. Bij een nieuwe versie krijgen ze
// een nieuwe naam, dus de browser mag ze een jaar bewaren. Mijn eigen HTML, CSS en JS vraagt de browser
// telkens even na; dankzij de ETag is het antwoord dan meestal "304: niets veranderd" (zonder inhoud).
const FOREVER = /[\\/](vendor|geo)[\\/]/;
app.use(
  express.static(PUBLIC_DIR, {
    setHeaders(res, file) {
      res.set('Cache-Control', FOREVER.test(file) ? 'public, max-age=31536000, immutable' : 'no-cache');
    },
  }),
);
app.use(express.json({ limit: '10kb' }));

app.use('/api', (req, res, next) => {
  const start = Date.now();
  res.on('finish', () => console.log(`${req.method} ${req.originalUrl} ${res.statusCode} ${Date.now() - start}ms`));
  next();
});

app.get('/health', (req, res) => res.json({ status: 'ok', cities: cities.size }));

// Bewerken: dezelfde pagina. app.js ziet aan het adres (/edit) dat de bewerkknoppen erbij moeten.
app.get('/edit', (req, res) => res.set('Cache-Control', 'no-cache').sendFile(path.join(PUBLIC_DIR, 'index.html')));

app.get('/api/map', (req, res) => res.json(state()));

app.get('/api/search', (req, res) => {
  const query = String(req.query.q ?? '').slice(0, 60);
  res.json(
    searchCities(cities, query).map((c) => ({
      id: c.id,
      name: c.name,
      country: c.country,
      countryName: countryNames.get(c.country) ?? c.country,
    })),
  );
});

// Stad toevoegen of het aantal dagen aanpassen
app.put('/api/places/:id', (req, res) => {
  const city = cityFrom(req.params.id);
  data.places[city.id] = daysFrom(req.body);
  save();
  res.json(state());
});

app.delete('/api/places/:id', (req, res) => {
  delete data.places[cityFrom(req.params.id).id];
  save();
  res.json(state());
});

// Land aanvinken zonder stad (bv. alleen doorgereisd)
app.put('/api/countries/:iso', (req, res) => {
  const iso = countryFrom(req.params.iso);
  if (!data.countries.includes(iso)) data.countries.push(iso);
  save();
  res.json(state());
});

app.delete('/api/countries/:iso', (req, res) => {
  const iso = countryFrom(req.params.iso);
  data.countries = data.countries.filter((c) => c !== iso);
  save();
  res.json(state());
});

app.use('/api', (req, res) => res.status(404).json({ error: 'Not found.' }));

// Fouten altijd als JSON, zodat de frontend ze kan tonen
app.use((error, req, res, next) => {
  const status = error.status ?? 500;
  if (status >= 500) console.error(error);
  res.status(status).json({ error: status >= 500 ? 'Something went wrong on the server.' : error.message });
});

app.listen(PORT, () => console.log(`Travel map on port ${PORT}: ${cities.size} cities, ${Object.keys(data.places).length} places`));

// "docker compose down/stop" stuurt SIGTERM. Node is hier proces 1 in de container en negeert dat dan,
// dus Docker zou 10 seconden wachten en hem hard afschieten. places.json is altijd volledig opgeslagen
// (zie save), dus meteen stoppen kan veilig.
for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, () => process.exit(0));
