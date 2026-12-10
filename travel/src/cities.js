// De lijst met steden (geodata/cities.tsv) en het zoeken erin.
// De lijst blijft op de server: de browser krijgt alleen de paar resultaten die passen.
import fs from 'node:fs';

// "Bruxelles", "BRÜSSEL " -> "bruxelles", "brussel": zonder accenten en hoofdletters, zodat zoeken makkelijker is.
// Ook gebruikt door tools/make-cities.js, zodat de zoeknamen in de lijst op dezelfde manier gemaakt zijn.
export function normalize(text) {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
}

// Eén stad per regel: id, naam, landcode, breedte, lengte, inwoners, zoeknamen (gescheiden door |).
// De lijst staat op inwoners gesorteerd (grootste eerst), en een Map onthoudt die volgorde.
export function loadCities(file) {
  const cities = new Map();
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    if (!line) continue;
    const [id, name, country, lat, lon, population, names] = line.split('\t');
    cities.set(Number(id), {
      id: Number(id),
      name,
      country,
      lat: Number(lat),
      lon: Number(lon),
      population: Number(population),
      main: normalize(name), // de gewone naam, bv. "osaka"
      names: names.split('|'), // alle namen, ook in andere talen, bv. "brussel", "bruxelles"
    });
  }
  return cities;
}

// Drie groepen, in deze volgorde:
//   1. de gewone naam begint zo        "osa"    -> Osaka
//   2. een andere naam begint zo       "peking" -> Beijing
//   3. een woord in een naam begint zo "york"   -> New York City
// De lijst staat op grootte, dus binnen elke groep komen de grootste steden vanzelf eerst.
// Zodra groep 1 vol is, kunnen we stoppen.
export function searchCities(cities, query, limit = 8) {
  const q = normalize(query);
  if (q.length < 2) return [];
  const byName = [];
  const byOtherName = [];
  const byWord = [];
  for (const city of cities.values()) {
    if (city.main.startsWith(q)) byName.push(city);
    else if (city.names.some((n) => n.startsWith(q))) byOtherName.push(city);
    else if (city.names.some((n) => n.includes(` ${q}`))) byWord.push(city);
    if (byName.length >= limit) break;
  }
  return [...byName, ...byOtherName, ...byWord].slice(0, limit);
}
