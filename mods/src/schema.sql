-- Tabellen van de mod tracker.
-- De app voert dit bestand uit bij ELKE start (zie db.js). Door "IF NOT EXISTS"
-- gebeurt er niets als de tabellen al bestaan, en gaat er dus geen data verloren.

CREATE TABLE IF NOT EXISTS mods (
    id          SERIAL PRIMARY KEY,
    name        TEXT NOT NULL UNIQUE,
    author      TEXT NOT NULL DEFAULT '',
    version     TEXT NOT NULL DEFAULT '',
    category    TEXT NOT NULL DEFAULT 'Overig',
    plugin      TEXT NOT NULL DEFAULT '',      -- bv. SkyUI_SE.esp (leeg = geen plugin)
    nexus_url   TEXT NOT NULL DEFAULT '',
    notes       TEXT NOT NULL DEFAULT '',
    is_active   BOOLEAN NOT NULL DEFAULT TRUE,
    load_order  INTEGER NOT NULL DEFAULT 0,   -- klein getal = laadt eerst
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Eén rij = "mod_id heeft requires_id nodig".
--   CASCADE:  verwijder je een mod, dan verdwijnen ook zijn eigen vereisten.
--   RESTRICT: een mod die nog door een andere mod vereist wordt, kan niet weg.
CREATE TABLE IF NOT EXISTS mod_requirements (
    mod_id      INTEGER NOT NULL REFERENCES mods(id) ON DELETE CASCADE,
    requires_id INTEGER NOT NULL REFERENCES mods(id) ON DELETE RESTRICT,
    PRIMARY KEY (mod_id, requires_id),
    CHECK (mod_id <> requires_id)
);

-- Eén rij = "mod_a en mod_b werken niet samen".
-- mod_a is altijd het kleinste id, zodat elk paar maar één keer kan voorkomen.
CREATE TABLE IF NOT EXISTS mod_conflicts (
    mod_a INTEGER NOT NULL REFERENCES mods(id) ON DELETE CASCADE,
    mod_b INTEGER NOT NULL REFERENCES mods(id) ON DELETE CASCADE,
    PRIMARY KEY (mod_a, mod_b),
    CHECK (mod_a < mod_b)
);
