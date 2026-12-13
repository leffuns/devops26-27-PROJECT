# Restore-test

8 december 2026, op mijn laptop (testomgeving).

1. Backup gemaakt met `docker exec selfhosted-db-backup-1 /backup.sh` en `docker exec selfhosted-backup-1 backup`.
   Resultaat: `backup-2026-12-08T20-57-51.tar.gz.gpg` (163 kB). Zonder passphrase is het onleesbaar.
2. Ontsleuteld en uitgepakt met de stappen uit de README. In het archief: de database-dumps,
   het dagboek en de bestanden.
3. De database-dump geladen in een nieuwe, lege PostgreSQL 17-container:
   - tabellen: `mods`, `mod_conflicts`, `mod_requirements`
   - aantal mods: 11 in de backup, 11 in de echte database. Klopt.
4. Dagboek: `pragma integrity_check` op `document.db` gaf `ok` (106 notities).
5. Bestanden: `test-upload.txt` was terug, met dezelfde inhoud.
6. Daarna de stappen "Database terugzetten" en "Dagboek of bestanden terugzetten" uit de README
   echt uitgevoerd op de laptop. Mod Ledger en Bestanden werkten daarna gewoon verder (11 mods, bestand terug).

## Reiskaart

14 december 2026, op mijn laptop. De reiskaart bestond nog niet bij de eerste test.

1. Op de kaart: 3 steden (Brussel, Peking, Osaka) en 1 land (Frankrijk).
2. Backup gemaakt met `docker exec selfhosted-backup-1 backup`: `backup-2026-12-14T00-36-12.tar.gz.gpg` (304 kB).
3. Ramp nagebootst: het volume `travel-data` helemaal leeggemaakt.
4. Stap 1 van "Terugzetten" uit de README: ontsleuteld en uitgepakt. In het archief: `db`, `diary`, `files`, `travel`.
5. Stap 3 uit de README, met `travel` in plaats van `diary`.
6. Resultaat: `/travel/api/map` gaf exact hetzelfde antwoord als voor de test. De app kon weer schrijven in `/data`
   (eigenaar 1000:1000) en was healthy.
