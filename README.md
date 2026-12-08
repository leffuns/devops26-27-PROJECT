# devops26-27-PROJECT

Self-hosted setup voor het vak DevOps (AP Hogeschool, 2026-2027).

Mijn eigen diensten draaien in Docker-containers op hardware die ik zelf beheer, achter een reverse proxy, en zijn publiek bereikbaar via HTTPS.

Dit project wordt stap voor stap opgebouwd. De Git-historiek toont hoe het gegroeid is.

**Repo:** <https://github.com/leffuns/devops26-27-PROJECT>: de volledige historiek staat onder *Commits*, elke automatische uitrol onder *Actions*.

## Hoe het verkeer loopt

```text
browser → https://<mijn-pc>.ts.net/mods/ → Tailscale Funnel → Traefik (localhost:80) → containers
```

- **Tailscale Funnel** maakt mijn pc thuis publiek bereikbaar via HTTPS, met een certificaat van Tailscale. Op mijn router staat geen enkele poort open.
- **Traefik** luistert alleen op localhost, verdeelt het verkeer op basis van het pad en vraagt een login waar nodig.

## Diensten

| Pad | Dienst | Login |
|---|---|---|
| `/` | Infopagina: statische uitleg over deze setup (nginx, bestanden in [info/](info/)) | open |
| `/mods/` | Mod Ledger: eigen app om mijn Skyrim-mods bij te houden (met PostgreSQL) | Traefik |
| `/diary/` | Dagboek: Trilium Notes | eigen login van Trilium |
| `/files/` | Bestanden: FileBrowser Quantum (foto's van mijn gsm, saves, mod-archieven), instellingen in [filebrowser/](filebrowser/) | Traefik |

Het Traefik-dashboard staat op <http://localhost:8080/dashboard/>, alleen op de server zelf.

De Traefik-login is *basic auth*: de browser vraagt één keer gebruikersnaam en wachtwoord en onthoudt die voor de hele site.
Het wachtwoord staat nergens in Git, alleen als bcrypt-hash in `.env` en in een GitHub-secret.

## Backups

| Wanneer | Wat |
|---|---|
| 02:00 | `db-backup` maakt een dump van de database (`pg_dump`). Bewaart 7 dagen, 4 weken en 6 maanden. |
| 03:00 | `backup` zet de dumps, het dagboek en de bestanden in één archief, versleutelt het met GPG en schrijft het naar `BACKUP_DIR`. Archieven ouder dan 7 dagen worden verwijderd. |

- `BACKUP_DIR` is op de server een OneDrive-map: zo staat er ook een kopie in de cloud, buiten de pc. Door de versleuteling kan niemand anders ze lezen.
- Het dagboek maakt daarnaast elke dag zelf een veilige kopie van zijn database (map `backup/` in het volume), die zit ook in het archief.
- De backup-container leest alles read-only en heeft geen netwerk.
- Terugzetten is getest: zie [docs/bewijs/restore-test.md](docs/bewijs/restore-test.md).

Meteen een backup maken:

```powershell
docker exec selfhosted-db-backup-1 /backup.sh
docker exec selfhosted-backup-1 backup
```

### Terugzetten

1. Ontsleutelen en uitpakken (vervang de map en de bestandsnaam):

   ```powershell
   $env:BACKUP_PASSPHRASE = "<passphrase>"
   docker run --rm -e BACKUP_PASSPHRASE -v C:\pad\naar\backups:/in:ro -v ${PWD}\restore:/out alpine:3.22 sh -c 'apk add -q gnupg && echo $BACKUP_PASSPHRASE | gpg --batch --passphrase-fd 0 -d /in/backup-DATUM.tar.gz.gpg | tar -xz -C /out'
   ```

2. Database terugzetten (Mod Ledger even stoppen):

   ```powershell
   docker compose stop mods
   docker cp restore\backup\db\last\mods-DATUM.sql.gz selfhosted-db-1:/tmp/dump.sql.gz
   docker exec selfhosted-db-1 sh -c "dropdb -U mods mods && createdb -U mods mods && gunzip -c /tmp/dump.sql.gz | psql -q -U mods -d mods"
   docker compose start mods
   ```

3. Dagboek of bestanden terugzetten (voorbeeld voor het dagboek):

   ```powershell
   docker compose stop diary
   docker run --rm -v selfhosted_diary-data:/data -v ${PWD}\restore\backup\diary:/b:ro alpine:3.22 sh -c "rm -rf /data/* && cp -a /b/. /data/ && chown -R 1000:1000 /data"
   docker compose start diary
   ```

## Lokaal starten

```powershell
Copy-Item .env.example .env
docker compose up -d --build
```

Vul eerst de waarden in `.env` in (uitleg staat erbij). Open daarna <http://localhost/>.

## Publiek zetten (eenmalig, op de server)

1. Open eerst <http://localhost/diary/> op de server en kies een wachtwoord voor het dagboek.
   Zolang dat niet gebeurd is, kan iedereen die de pagina opent het wachtwoord kiezen.
2. Installeer [Tailscale](https://tailscale.com/download) en log in. Zet in het Tailscale-menu *Run unattended* aan.
3. In PowerShell:

   ```powershell
   tailscale funnel --bg 80
   ```

   De eerste keer toont dit een link om HTTPS en Funnel aan te zetten voor je Tailscale-netwerk.
   Daarna blijft Funnel aan, ook na een herstart. `tailscale funnel status` toont het publieke adres.

## Automatisch uitrollen

Bij elke push naar `main` bouwt en herstart de server alles zelf ([deploy.yml](.github/workflows/deploy.yml)).
Dat gebeurt via een *self-hosted runner*: een programma van GitHub op mijn server dat zelf werk ophaalt bij GitHub. Er hoeft dus geen poort open voor.

Eenmalig instellen op GitHub (Settings):

1. **Secrets and variables → Actions**: secrets `POSTGRES_PASSWORD`, `BASIC_AUTH_USERS` en `BACKUP_PASSPHRASE` (dezelfde waarden als in `.env`, zonder aanhalingstekens), en de variable `BACKUP_DIR` (bv. `C:/Users/<naam>/OneDrive/selfhosted-backups`).
2. **Actions → Runners → New self-hosted runner**: voer de getoonde commando's uit op de server.
3. **Actions → General → Fork pull request workflows**: kies *Require approval for all external contributors*, zodat niemand anders code kan uitvoeren op mijn server.
