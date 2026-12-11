// Alles wat met de verbinding naar PostgreSQL te maken heeft.
import pg from 'pg';
import { readFile } from 'node:fs/promises';
import { setTimeout as sleep } from 'node:timers/promises';
import { SEED_MODS } from './seed.js';

// Geen instellingen nodig: pg leest zelf PGHOST, PGUSER, PGPASSWORD, PGDATABASE
// (en PGPORT) uit de omgevingsvariabelen. Die zet docker-compose.yml bij de service "mods".
export const pool = new pg.Pool();

export async function query(sql, params) {
  const result = await pool.query(sql, params);
  return result.rows;
}

// Voert "work" uit in één transactie: alles lukt, of er verandert niets.
export async function transaction(work) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

// De database kan net iets later klaar zijn dan de app (bv. na een herstart).
// Daarom een paar keer opnieuw proberen in plaats van meteen te crashen.
export async function waitForDatabase(attempts = 30) {
  for (let attempt = 1; ; attempt++) {
    try {
      await pool.query('SELECT 1');
      return;
    } catch (error) {
      if (attempt >= attempts) throw error;
      console.log(`Database nog niet bereikbaar (poging ${attempt}/${attempts}): ${error.message}`);
      await sleep(2000);
    }
  }
}

// Maakt de tabellen aan als ze nog niet bestaan.
// Is de database gloednieuw? Dan komt er ook voorbeelddata in.
export async function migrate() {
  const [{ exists }] = await query("SELECT to_regclass('public.mods') IS NOT NULL AS exists");
  const schema = await readFile(new URL('./schema.sql', import.meta.url), 'utf8');
  await pool.query(schema);
  if (!exists) await seed();
}

async function seed() {
  await transaction(async (db) => {
    const ids = new Map();
    for (const [index, mod] of SEED_MODS.entries()) {
      const { rows } = await db.query(
        `INSERT INTO mods (name, author, version, category, plugin, nexus_url, notes, is_active, load_order)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         RETURNING id`,
        [mod.name, mod.author ?? '', mod.version ?? '', mod.category, mod.plugin ?? '',
          mod.nexus_url ?? '', mod.notes ?? '', mod.is_active ?? true, index + 1],
      );
      ids.set(mod.name, rows[0].id);
    }
    for (const mod of SEED_MODS) {
      for (const name of mod.requires ?? []) {
        await db.query('INSERT INTO mod_requirements (mod_id, requires_id) VALUES ($1, $2)',
          [ids.get(mod.name), ids.get(name)]);
      }
      for (const name of mod.conflicts ?? []) {
        const [a, b] = [ids.get(mod.name), ids.get(name)].sort((x, y) => x - y);
        await db.query('INSERT INTO mod_conflicts (mod_a, mod_b) VALUES ($1, $2)', [a, b]);
      }
    }
  });
  console.log(`Nieuwe database: ${SEED_MODS.length} voorbeeldmods toegevoegd.`);
}
