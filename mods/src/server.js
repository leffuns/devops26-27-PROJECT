// Startpunt van de app (zie CMD in de Dockerfile: "node src/server.js").
//
// Eén Express-server doet twee dingen:
//   1. de frontend serveren: de bestanden in public/ (HTML, CSS, JavaScript)
//   2. een JSON-API onder /api/... die de frontend aanspreekt met fetch()
// Frontend en API zitten dus in dezelfde container, op dezelfde poort (3000).
import path from 'node:path';
import express from 'express';
import { pool, query, transaction, waitForDatabase, migrate } from './db.js';
import { findIssues, sortByRequirements, wouldCreateCycle } from './analysis.js';
import { CATEGORIES, HttpError, parseId, parseMod, toIdList } from './validate.js';

const PORT = Number(process.env.PORT ?? 3000);
const PUBLIC_DIR = path.join(import.meta.dirname, '..', 'public');

const app = express();
app.disable('x-powered-by'); // verklap niet welke software we draaien

// Beveiligingsheaders: de browser mag alleen scripts en stijlen van deze server laden.
app.use((req, res, next) => {
  res.set({
    'Content-Security-Policy':
      "default-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'self'; frame-ancestors 'none'",
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
  });
  next();
});

app.use(express.json({ limit: '100kb' }));
app.use(express.static(PUBLIC_DIR));

// Eén logregel per API-verzoek. Te zien met: docker logs -f selfhosted-mods-1
app.use('/api', (req, res, next) => {
  const start = Date.now();
  res.on('finish', () => console.log(`${req.method} ${req.originalUrl} ${res.statusCode} ${Date.now() - start}ms`));
  next();
});

// --------------------------------------------------------------------------
// Healthcheck: "ok" als de app draait EN de database antwoordt.
// Docker gebruikt dit als healthcheck (zie docker-compose.yml).
// --------------------------------------------------------------------------
app.get('/health', async (req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ status: 'ok' });
  } catch {
    res.status(503).json({ status: 'database onbereikbaar' });
  }
});

// --------------------------------------------------------------------------
// API
// Elke wijziging antwoordt met de volledige, nieuwe toestand ("state"),
// zodat de frontend daarna gewoon alles opnieuw kan tekenen.
// --------------------------------------------------------------------------

// Alles in één keer: mods, gevonden problemen en de lijst categorieën.
app.get('/api/state', async (req, res) => {
  res.json(await loadState());
});

// Nieuwe mod. Komt onderaan de laadvolgorde.
app.post('/api/mods', async (req, res) => {
  const mod = parseMod(req.body);
  const id = await transaction(async (db) => {
    await checkRelations(db, null, mod);
    const { rows } = await db.query(
      `INSERT INTO mods (name, author, version, category, plugin, nexus_url, notes, is_active, load_order)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, (SELECT COALESCE(MAX(load_order), 0) + 1 FROM mods))
       RETURNING id`,
      [mod.name, mod.author, mod.version, mod.category, mod.plugin, mod.nexus_url, mod.notes, mod.is_active],
    );
    await saveRelations(db, rows[0].id, mod);
    return rows[0].id;
  });
  res.status(201).json({ ...(await loadState()), savedId: id });
});

// Bestaande mod volledig aanpassen.
app.put('/api/mods/:id', async (req, res) => {
  const id = parseId(req.params.id);
  const mod = parseMod(req.body);
  await transaction(async (db) => {
    await checkRelations(db, id, mod);
    const { rowCount } = await db.query(
      `UPDATE mods
       SET name = $1, author = $2, version = $3, category = $4, plugin = $5,
           nexus_url = $6, notes = $7, is_active = $8, updated_at = now()
       WHERE id = $9`,
      [mod.name, mod.author, mod.version, mod.category, mod.plugin, mod.nexus_url, mod.notes, mod.is_active, id],
    );
    if (rowCount === 0) throw new HttpError(404, 'Mod niet gevonden.');
    await saveRelations(db, id, mod);
  });
  res.json({ ...(await loadState()), savedId: id });
});

// Alleen aan/uit zetten.
app.patch('/api/mods/:id', async (req, res) => {
  const id = parseId(req.params.id);
  const isActive = req.body?.is_active;
  if (typeof isActive !== 'boolean') throw new HttpError(400, 'Verwacht { "is_active": true of false }.');
  const rows = await query('UPDATE mods SET is_active = $1, updated_at = now() WHERE id = $2 RETURNING id', [isActive, id]);
  if (rows.length === 0) throw new HttpError(404, 'Mod niet gevonden.');
  res.json(await loadState());
});

// Verwijderen. Niet toegelaten als een andere mod deze nog vereist.
app.delete('/api/mods/:id', async (req, res) => {
  const id = parseId(req.params.id);
  const dependents = await query(
    `SELECT m.name FROM mod_requirements r JOIN mods m ON m.id = r.mod_id
     WHERE r.requires_id = $1 ORDER BY m.name`,
    [id],
  );
  if (dependents.length > 0) {
    const names = dependents.map((row) => row.name).join(', ');
    throw new HttpError(409, `Kan niet verwijderen: ${names} ${dependents.length === 1 ? 'heeft' : 'hebben'} deze mod nog nodig.`);
  }
  const rows = await query('DELETE FROM mods WHERE id = $1 RETURNING id', [id]);
  if (rows.length === 0) throw new HttpError(404, 'Mod niet gevonden.');
  res.json(await loadState());
});

// Nieuwe laadvolgorde opslaan. Verwacht { ids: [...] } met ALLE mods, bovenste eerst.
app.put('/api/load-order', async (req, res) => {
  const ids = toIdList(req.body?.ids);
  if (!ids || ids.length !== req.body.ids.length) throw new HttpError(400, 'Verwacht { "ids": [...] } met unieke ids.');
  await transaction(async (db) => {
    const { rows } = await db.query('SELECT id FROM mods');
    const existing = new Set(rows.map((row) => row.id));
    if (ids.length !== existing.size || !ids.every((id) => existing.has(id))) {
      throw new HttpError(409, 'De volgorde klopt niet meer met de database. Herlaad de pagina.');
    }
    await saveOrder(db, ids);
  });
  res.json(await loadState());
});

// Laadvolgorde automatisch oplossen: elke mod ná zijn vereisten (zie analysis.js).
app.post('/api/load-order/auto', async (req, res) => {
  await transaction(async (db) => {
    const mods = await loadMods(db);
    await saveOrder(db, sortByRequirements(mods));
  });
  res.json(await loadState());
});

// plugins.txt: het bestand waarmee Skyrim zelf zijn laadvolgorde kent.
// Een * vooraan betekent "actief". Mods zonder plugin komen er niet in.
app.get('/api/export/plugins.txt', async (req, res) => {
  const mods = await loadMods();
  const lines = mods.filter((mod) => mod.plugin).map((mod) => `${mod.is_active ? '*' : ''}${mod.plugin}`);
  const header = `# Laadvolgorde uit Mod Ledger, ${new Date().toISOString().slice(0, 10)}`;
  res.type('text/plain; charset=utf-8')
    .attachment('plugins.txt')
    .send([header, ...lines, ''].join('\r\n'));
});

// Onbekend API-adres.
app.use('/api', (req, res) => {
  res.status(404).json({ error: 'Onbekend API-adres.' });
});

// Foutafhandeling. Express 5 vangt ook fouten uit async functies op en stuurt ze hierheen.
app.use((error, req, res, next) => {
  if (error instanceof HttpError) {
    return res.status(error.status).json({ error: error.message, fields: error.fields });
  }
  if (error.code === '23505') { // PostgreSQL: unieke waarde bestaat al (de naam)
    const message = 'Er bestaat al een mod met deze naam.';
    return res.status(409).json({ error: message, fields: { name: message } });
  }
  if (error.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Ongeldige JSON.' });
  }
  console.error(error);
  res.status(500).json({ error: 'Er ging iets mis op de server.' });
});

// --------------------------------------------------------------------------
// Hulpfuncties voor de database
// --------------------------------------------------------------------------

// Alle mods in laadvolgorde, elk met een lijst "requires" en "conflicts" (ids).
// "db" is de pool, of een client binnen een transactie.
async function loadMods(db = pool) {
  const { rows } = await db.query(`
    SELECT m.id, m.name, m.author, m.version, m.category, m.plugin, m.nexus_url, m.notes,
           m.is_active, m.load_order, m.created_at, m.updated_at,
           ARRAY(SELECT r.requires_id FROM mod_requirements r
                 WHERE r.mod_id = m.id ORDER BY r.requires_id) AS requires,
           ARRAY(SELECT CASE WHEN c.mod_a = m.id THEN c.mod_b ELSE c.mod_a END
                 FROM mod_conflicts c WHERE m.id IN (c.mod_a, c.mod_b) ORDER BY 1) AS conflicts
    FROM mods m
    ORDER BY m.load_order, m.id`);
  return rows;
}

async function loadState() {
  const mods = await loadMods();
  return { mods, issues: findIssues(mods), categories: CATEGORIES };
}

// Bestaan alle gekozen mods, en maakt de nieuwe vereiste geen kringloop?
// modId is null bij een nieuwe mod.
async function checkRelations(db, modId, mod) {
  const ids = [...new Set([...mod.requires, ...mod.conflicts])];
  if (modId !== null && ids.includes(modId)) {
    throw new HttpError(400, 'Een mod kan niet naar zichzelf verwijzen.');
  }
  const { rows } = await db.query('SELECT id FROM mods WHERE id = ANY($1::int[])', [ids]);
  if (rows.length !== ids.length) {
    throw new HttpError(400, 'Een van de gekozen mods bestaat niet meer. Herlaad de pagina.');
  }
  if (modId !== null) {
    const { rows: edges } = await db.query('SELECT mod_id, requires_id FROM mod_requirements');
    const pairs = edges.map((edge) => [edge.mod_id, edge.requires_id]);
    if (wouldCreateCycle(modId, mod.requires, pairs)) {
      throw new HttpError(400, 'Dat zou een kringloop maken.', {
        requires: 'Een van deze mods vereist (rechtstreeks of via een andere mod) deze mod al. Dan kan geen van beide als eerste laden.',
      });
    }
  }
}

// Vervangt de vereisten en conflicten van één mod door de nieuwe lijsten.
async function saveRelations(db, id, mod) {
  await db.query('DELETE FROM mod_requirements WHERE mod_id = $1::int', [id]);
  await db.query(
    'INSERT INTO mod_requirements (mod_id, requires_id) SELECT $1::int, unnest($2::int[])',
    [id, mod.requires],
  );
  await db.query('DELETE FROM mod_conflicts WHERE $1::int IN (mod_a, mod_b)', [id]);
  await db.query(
    `INSERT INTO mod_conflicts (mod_a, mod_b)
     SELECT LEAST($1::int, other), GREATEST($1::int, other) FROM unnest($2::int[]) AS other`,
    [id, mod.conflicts],
  );
}

// ids staan in de gewenste volgorde: de eerste krijgt load_order 1, enz.
async function saveOrder(db, ids) {
  await db.query(
    `UPDATE mods SET load_order = v.position
     FROM unnest($1::int[]) WITH ORDINALITY AS v(id, position)
     WHERE mods.id = v.id`,
    [ids],
  );
}

// --------------------------------------------------------------------------
// Opstarten en netjes afsluiten
// --------------------------------------------------------------------------
await waitForDatabase();
await migrate();

const server = app.listen(PORT, () => {
  console.log(`Mod Ledger luistert op poort ${PORT}`);
});

// "docker compose down/stop" stuurt SIGTERM. Zonder deze code wacht Docker 10 seconden
// en schiet de container dan hard af. Zo sluiten we meteen en netjes.
for (const signal of ['SIGTERM', 'SIGINT']) {
  process.on(signal, () => {
    console.log(`${signal} ontvangen, afsluiten...`);
    server.close(() => pool.end().finally(() => process.exit(0)));
    setTimeout(() => process.exit(0), 5000).unref();
  });
}
