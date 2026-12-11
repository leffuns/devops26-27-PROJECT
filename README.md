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
- **Traefik** luistert alleen op localhost, verdeelt het verkeer op basis van het pad en stuurt bezoekers zonder login naar Authelia.
- **Netwerken:** elke app heeft een eigen netwerk dat hij alleen met Traefik deelt. Een app kan dus niet rechtstreeks bij een andere app, en zo ook niet langs de login. De database zit op een intern netwerk zonder internet (`backend`).

## Diensten

| Pad | Dienst | Login |
|---|---|---|
| `/` | Infopagina: statische uitleg over deze setup (nginx, bestanden in [info/](info/)) | open |
| `/mods/` | Mod Ledger: eigen app om mijn Skyrim-mods bij te houden (met PostgreSQL) | Authelia |
| `/diary/` | Dagboek: Trilium Notes | eigen login van Trilium |
| `/files/` | Bestanden: FileBrowser Quantum (foto's van mijn gsm, saves, mod-archieven), instellingen in [filebrowser/](filebrowser/) | Authelia |
| `/auth/` | Login: Authelia, één loginpagina voor `/mods/`, `/files/` en `/dashboard/`, instellingen in [authelia/](authelia/) | open |
| `/dashboard/` | Traefik-dashboard: alle routes, middlewares en diensten (alleen bekijken) | Authelia |
| `/travel/` | Reiskaart: eigen app, wereldkaart met een heatmap van de steden waar ik geweest ben en de landen in kleur (code in [travel/](travel/)) | bekijken open, bewerken op `/travel/edit` via Authelia |

### Login

- Traefik vraagt bij elk verzoek naar `/mods/`, `/files/` of `/dashboard/` aan Authelia of de bezoeker ingelogd is. Zo niet, dan komt die eerst op de loginpagina `/auth/`.
- Bij de reiskaart mag iedereen kijken. `/travel/edit` en elk verzoek dat iets verandert (alles behalve GET) gaan langs Authelia. De app zelf heeft dus geen login-code.
- Na 3 foute wachtwoorden binnen 2 minuten is de gebruiker 5 minuten geblokkeerd.
- Het wachtwoord staat nergens in Git, alleen als hash in `.env` en in een GitHub-secret.
- Authelia werkt alleen via HTTPS op het publieke adres (`PUBLIC_HOST`). Op `http://localhost` werken `/mods/` en `/files/` dus niet, de andere paden wel.
- Het dagboek heeft zijn eigen login. Trilium raadt af om er nog een login voor te zetten.

Wachtwoord veranderen: maak een nieuwe hash, zet die in `.env` (en in het GitHub-secret `LOGIN_PASSWORD_HASH`) en rol opnieuw uit.

```powershell
docker run --rm -it authelia/authelia:4.39.28 authelia crypto hash generate argon2
```

## Backups

| Wanneer | Wat |
|---|---|
| 02:00 | `db-backup` maakt een dump van de database (`pg_dump`). Bewaart 7 dagen, 4 weken en 6 maanden. |
| 03:00 | `backup` zet de dumps, het dagboek, de bestanden en de reiskaart in één archief, versleutelt het met GPG en schrijft het naar `BACKUP_DIR`. Archieven ouder dan 7 dagen worden verwijderd. |

- `BACKUP_DIR` is een map op de server (`C:/selfhosted-backups`). Dat beschermt tegen fouten: iets per ongeluk gewist, een update die de database kapotmaakt.
- Tegen een kapotte of gestolen laptop helpt alleen een kopie ergens anders: zet `BACKUP_DIR` op een OneDrive-map, of kopieer de map naar een USB-stick. Door de versleuteling kan niemand anders de archieven lezen.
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
4. Zet dat adres (zonder `https://`) als `PUBLIC_HOST` in `.env` en in de GitHub-variable `PUBLIC_HOST`: Authelia zet zijn login-cookie op dat adres.

## Automatisch uitrollen

Bij elke push naar `main` ([deploy.yml](.github/workflows/deploy.yml)):

1. **test**: de tests van Mod Ledger draaien bij GitHub zelf (`npm test` in [mods/](mods/)).
2. **deploy**: alleen als de tests slagen, bouwt en herstart de server alles (`docker compose up -d --build`).

De uitrol gebeurt via een *self-hosted runner*: een programma van GitHub op mijn server dat zelf werk ophaalt bij GitHub. Er hoeft dus geen poort open voor.

Eenmalig instellen op GitHub (Settings):

1. **Secrets and variables → Actions** (dezelfde waarden als in `.env`, zonder aanhalingstekens):
   - secrets: `POSTGRES_PASSWORD`, `LOGIN_PASSWORD_HASH`, `AUTHELIA_SESSION_SECRET`, `AUTHELIA_STORAGE_ENCRYPTION_KEY`, `BACKUP_PASSPHRASE`
   - variables: `BACKUP_DIR` (bv. `C:/selfhosted-backups`) en `PUBLIC_HOST` (bv. `angeles.tail152d30.ts.net`)
2. **Actions → Runners → New self-hosted runner**: voer de getoonde commando's uit op de server.
3. **Actions → General → Fork pull request workflows**: kies *Require approval for all external contributors*, zodat niemand anders code kan uitvoeren op mijn server.

De workflow draait alleen bij een push naar `main` of als ik hem met de hand start, nooit bij een pull request. Code van iemand anders komt dus niet op mijn server terecht zonder dat ik ze eerst goedkeur.
