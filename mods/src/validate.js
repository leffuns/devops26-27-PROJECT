// Controle van wat de browser naar de API stuurt. Vertrouw nooit de invoer van een client.

export const CATEGORIES = [
  'Framework',
  'Bugfix',
  'Interface',
  'Gameplay',
  'Grafisch',
  'Personage',
  'Wapens & bepantsering',
  'Quests',
  'Audio',
  'Overig',
];

const MAX_LENGTH = {
  name: 120,
  author: 80,
  version: 40,
  plugin: 120,
  nexus_url: 300,
  notes: 2000,
};

// Een fout met een HTTP-statuscode. server.js zet die om in een JSON-antwoord.
// "fields" = foutmeldingen per formulierveld, zodat de frontend ze bij het juiste veld toont.
export class HttpError extends Error {
  constructor(status, message, fields = undefined) {
    super(message);
    this.status = status;
    this.fields = fields;
  }
}

// Lijst van unieke, positieve gehele getallen. Geeft null terug als de invoer niet klopt.
export function toIdList(value) {
  if (value === undefined) return [];
  if (!Array.isArray(value)) return null;
  if (!value.every((id) => Number.isInteger(id) && id > 0)) return null;
  return [...new Set(value)];
}

export function parseId(text) {
  const id = Number(text);
  if (!Number.isInteger(id) || id < 1) throw new HttpError(404, 'Mod niet gevonden.');
  return id;
}

function isHttpsUrl(text) {
  try {
    return new URL(text).protocol === 'https:';
  } catch {
    return false;
  }
}

// Controleert een mod uit een formulier en geeft een nette versie terug.
// Klopt er iets niet, dan volgt een HttpError 400 met een melding per veld.
export function parseMod(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new HttpError(400, 'Verwacht een JSON-object.');
  }
  const errors = {};

  const text = (field) => {
    const value = body[field] ?? '';
    if (typeof value !== 'string') {
      errors[field] = 'Moet tekst zijn.';
      return '';
    }
    const trimmed = value.trim();
    if (trimmed.length > MAX_LENGTH[field]) errors[field] = `Maximaal ${MAX_LENGTH[field]} tekens.`;
    return trimmed;
  };

  const mod = {
    name: text('name'),
    author: text('author'),
    version: text('version'),
    plugin: text('plugin'),
    nexus_url: text('nexus_url'),
    notes: text('notes'),
    category: body.category ?? 'Overig',
    is_active: body.is_active ?? true,
    requires: toIdList(body.requires),
    conflicts: toIdList(body.conflicts),
  };

  if (!mod.name) errors.name = 'Geef de mod een naam.';
  if (!CATEGORIES.includes(mod.category)) errors.category = 'Kies een categorie uit de lijst.';
  if (typeof mod.is_active !== 'boolean') errors.is_active = 'Moet aan of uit zijn.';

  if (mod.plugin && /[\\/]/.test(mod.plugin)) {
    errors.plugin = 'Alleen de bestandsnaam, zonder map.';
  } else if (mod.plugin && !/\.(esp|esm|esl)$/i.test(mod.plugin)) {
    errors.plugin = 'Een plugin eindigt op .esp, .esm of .esl.';
  }

  if (mod.nexus_url && !isHttpsUrl(mod.nexus_url)) {
    errors.nexus_url = 'Geef een volledige link die begint met https://';
  }

  if (mod.requires === null) errors.requires = 'Ongeldige lijst met mods.';
  if (mod.conflicts === null) errors.conflicts = 'Ongeldige lijst met mods.';
  if (mod.requires && mod.conflicts && mod.requires.some((id) => mod.conflicts.includes(id))) {
    errors.conflicts = 'Een mod kan niet tegelijk vereist zijn én conflicteren.';
  }

  if (Object.keys(errors).length > 0) {
    throw new HttpError(400, 'Niet alle velden zijn juist ingevuld.', errors);
  }
  return mod;
}
