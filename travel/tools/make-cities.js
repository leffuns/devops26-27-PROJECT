// Maakt geodata/cities.tsv uit cities15000.txt van GeoNames (CC BY 4.0): alle steden met meer dan
// 15 000 inwoners. Eenmalig gebruikt, het resultaat staat in Git.
//
//   https://download.geonames.org/export/dump/cities15000.zip  (uitpakken)
//   node tools/make-cities.js cities15000.txt geodata/cities.tsv
//
// Per stad één regel: id, naam, landcode, breedte, lengte, inwoners, zoeknamen (gescheiden door |).
// Zoeknamen = de naam plus andere namen in Latijnse letters ("Brussel", "Bruxelles", "Peking"),
// zodat je de stad ook in het Nederlands of Frans vindt.
import fs from 'node:fs';
import { normalize } from '../src/cities.js';

const [input, output] = process.argv.slice(2);
if (!input || !output) {
  console.error('usage: node tools/make-cities.js cities15000.txt geodata/cities.tsv');
  process.exit(1);
}

const LATIN = /^[a-z][a-z .'-]+$/; // alleen letters, spaties en . ' - (geen cijfers, geen andere schriften)
const CODE = /^[A-Z]{2,4}$/; // luchthavencodes zoals "BRU" overslaan

const rows = [];
for (const line of fs.readFileSync(input, 'utf8').split('\n')) {
  const f = line.split('\t');
  if (f.length < 15) continue;
  const [id, name, ascii, alternates, lat, lon] = f;
  const country = f[8];
  const population = Number(f[14]);

  const names = new Set([normalize(name), normalize(ascii)]);
  for (const alt of alternates.split(',')) {
    if (CODE.test(alt)) continue;
    const n = normalize(alt);
    if (n.length >= 3 && LATIN.test(n)) names.add(n);
  }

  rows.push({
    population,
    text: [id, name, country, Number(lat).toFixed(2), Number(lon).toFixed(2), population, [...names].join('|')].join('\t'),
  });
}

rows.sort((a, b) => b.population - a.population); // grootste stad eerst: zo komt die bovenaan bij het zoeken
fs.writeFileSync(output, rows.map((r) => r.text).join('\n') + '\n');
console.log(`${rows.length} cities -> ${output}`);
