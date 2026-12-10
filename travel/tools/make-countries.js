// Maakt public/geo/countries-v1.json uit de landen van Natural Earth (schaal 1:50m, publiek domein).
// Eenmalig gebruikt, het resultaat staat in Git.
//
//   https://github.com/nvkelso/natural-earth-vector/blob/master/geojson/ne_50m_admin_0_countries.geojson
//   node tools/make-countries.js ne_50m_admin_0_countries.geojson public/geo/countries-v1.json
//
// Het origineel is 3 MB. Kleiner maken, zonder extra tools:
//   1. per land alleen de landcode (iso) en de naam houden, van de 168 velden; Antarctica weglaten
//   2. elk punt afronden op 0,01 graad (ongeveer 1 km)
//   3. lijnen vereenvoudigen met Douglas-Peucker: punten die bijna op een rechte lijn liggen, mogen weg
// Een grens tussen twee landen wordt voor allebei op precies dezelfde manier vereenvoudigd
// (zelfde begin- en eindpunt), zodat buurlanden mooi blijven aansluiten.
// Verander je het resultaat, geef het bestand dan een nieuwe naam (v2): browsers bewaren het een jaar.
import fs from 'node:fs';

const GRID = 0.01; // graden
const TOLERANCE = 0.08; // graden, ongeveer 9 km: kleiner verschil ziet niemand op een wereldkaart

const [input, output] = process.argv.slice(2);
if (!input || !output) {
  console.error('usage: node tools/make-countries.js ne_50m_admin_0_countries.geojson public/geo/countries-v1.json');
  process.exit(1);
}

const key = ([x, y]) => `${x},${y}`;

// ---------- 1 + 2: inlezen, afronden, dubbele punten weg ----------

function snapRing(ring) {
  const out = [];
  for (const [lon, lat] of ring) {
    const point = [Number(lon.toFixed(2)), Number(lat.toFixed(2))];
    const last = out[out.length - 1];
    if (!last || key(last) !== key(point)) out.push(point);
  }
  return out;
}

const source = JSON.parse(fs.readFileSync(input, 'utf8'));
const countries = source.features
  .filter((f) => f.properties.ISO_A2_EH !== 'AQ')
  .map((f) => ({
    iso: /^[A-Z]{2}$/.test(f.properties.ISO_A2_EH) ? f.properties.ISO_A2_EH : '',
    name: f.properties.NAME,
    polygons: (f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates).map((rings) =>
      rings.map(snapRing),
    ),
  }));
const allRings = countries.flatMap((c) => c.polygons.flat());

// ---------- vaste punten: daar begint en eindigt een stuk grens of kust ----------
// owners: welke landen een punt gebruiken. Waar dat verandert (kust -> grens, grens met A -> grens met B),
// is een vast punt. Beide buurlanden hebben dus dezelfde vaste punten.

const owners = new Map();
countries.forEach((country, index) => {
  for (const ring of country.polygons.flat()) {
    for (const p of ring) {
      if (!owners.has(key(p))) owners.set(key(p), new Set());
      owners.get(key(p)).add(index);
    }
  }
});
const ownerKey = (p) => [...owners.get(key(p))].sort().join(',');

const fixed = new Set();
for (const ring of allRings) {
  let changes = false;
  for (let i = 1; i < ring.length; i++) {
    if (ownerKey(ring[i]) !== ownerKey(ring[i - 1])) {
      fixed.add(key(ring[i]));
      fixed.add(key(ring[i - 1]));
      changes = true;
    }
  }
  // Een eiland of een land helemaal binnen een ander land (Lesotho): neem het "kleinste" punt als vast punt
  if (!changes) fixed.add(ring.map(key).sort()[0]);
}

// ---------- 3: Douglas-Peucker ----------
// Hou begin en einde. Zoek het punt dat het verst van de rechte lijn ertussen ligt:
// verder dan de tolerantie? Dan houden en hetzelfde doen met beide helften. Anders: alles ertussen weg.

function distanceToSegment([px, py], [ax, ay], [bx, by]) {
  const dx = bx - ax;
  const dy = by - ay;
  const length2 = dx * dx + dy * dy;
  const t = length2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / length2));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function douglasPeucker(points, tolerance) {
  if (points.length <= 2) return points;
  const first = points[0];
  const last = points[points.length - 1];
  let farthest = 0;
  let index = 0;
  for (let i = 1; i < points.length - 1; i++) {
    const d = distanceToSegment(points[i], first, last);
    if (d > farthest) {
      farthest = d;
      index = i;
    }
  }
  if (farthest <= tolerance) return [first, last];
  const left = douglasPeucker(points.slice(0, index + 1), tolerance);
  const right = douglasPeucker(points.slice(index), tolerance);
  return [...left.slice(0, -1), ...right];
}

// Een ring laten beginnen bij een vast punt en elk stuk tussen twee vaste punten apart vereenvoudigen.
function simplifyRing(ring, tolerance) {
  const open = ring.slice(0, -1); // zonder het herhaalde beginpunt
  const start = Math.max(0, open.findIndex((p) => fixed.has(key(p))));
  const points = [...open.slice(start), ...open.slice(0, start), open[start]];
  const out = [points[0]];
  let from = 0;
  for (let i = 1; i < points.length; i++) {
    if (i === points.length - 1 || fixed.has(key(points[i]))) {
      out.push(...douglasPeucker(points.slice(from, i + 1), tolerance).slice(1));
      from = i;
    }
  }
  return out.length >= 4 ? out : null; // minstens 3 hoeken + het beginpunt opnieuw
}

function simplifyCountry(country, tolerance) {
  const polygons = [];
  for (const rings of country.polygons) {
    const [outer, ...holes] = rings.map((ring) => simplifyRing(ring, tolerance));
    if (outer) polygons.push([outer, ...holes.filter(Boolean)]);
  }
  if (polygons.length === 0) return null;
  return polygons.length === 1
    ? { type: 'Polygon', coordinates: polygons[0] }
    : { type: 'MultiPolygon', coordinates: polygons };
}

// Heel kleine landen (Vaticaanstad, eilandstaten) zouden helemaal verdwijnen: dan minder vereenvoudigen.
const features = countries.map((country) => ({
  type: 'Feature',
  properties: { iso: country.iso, name: country.name },
  geometry: [TOLERANCE, 0.01, 0].map((t) => simplifyCountry(country, t)).find(Boolean),
}));

fs.writeFileSync(output, JSON.stringify({ type: 'FeatureCollection', features }));
console.log(`${features.length} countries -> ${output}`);
