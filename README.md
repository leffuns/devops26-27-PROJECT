# devops26-27-PROJECT

Self-hosted setup voor het vak DevOps (AP Hogeschool, 2026-2027).

Mijn eigen diensten draaien in Docker-containers op hardware die ik zelf beheer, achter een reverse proxy, en zijn publiek bereikbaar via HTTPS.

## Voor de docenten

- **Site:** <https://angeles.tail152d30.ts.net/>
- **Repo:** <https://github.com/leffuns/devops26-27-PROJECT>. De volledige historiek staat onder *Commits*, elke automatische uitrol onder *Actions*.
- **Login** voor `/mods/`, `/files/`, `/dashboard/` en `/travel/edit`: gebruiker `docent`. Het wachtwoord staat in `LOGIN-DOCENTEN.txt` in de zip en in mijn inzending op DigitAP, niet in Git: de repo is publiek.
- Met dat account kan je alles wat ik kan, ook iets toevoegen of aanpassen. Elke nacht wordt er een backup gemaakt.
- **Zonder login:** de infopagina `/`, de reiskaart `/travel/` en de loginpagina `/auth/`.
- **Dagboek** (`/diary/`): Trilium heeft maar één wachtwoord, en dat opent mijn persoonlijke dagboek. Dat geef ik niet door; ik toon het tijdens de verdediging.

## Hoe het verkeer loopt

```text
browser → https://angeles.tail152d30.ts.net/mods/ → Tailscale Funnel → Traefik (localhost:80) → containers
```

- **Tailscale Funnel** maakt mijn server thuis publiek bereikbaar via HTTPS, met een certificaat van Tailscale. Op mijn router staat geen enkele poort open.
- **Traefik** luistert alleen op localhost, verdeelt het verkeer op basis van het pad en stuurt bezoekers zonder login naar Authelia.
- **Netwerken:** elke app heeft een eigen netwerk dat hij alleen met Traefik deelt. Een app kan dus niet rechtstreeks bij een andere app, en zo ook niet langs de login. De database zit op een intern netwerk zonder internet (`backend`), samen met Mod Ledger en `db-backup`.

## De server

Alles draait op de Mac bij ons thuis, met Docker Desktop.

- Docker Desktop start vanzelf bij het inloggen. De runner van GitHub draait als dienst (`./svc.sh install`), dus ook zonder open Terminal-venster.
- De Mac mag niet slapen als het scherm uit is (Systeeminstellingen → Energie), anders draaien de nachtelijke backups niet.
- Na een stroompanne start alles pas weer als iemand inlogt: Docker Desktop draait alleen binnen een aangemelde gebruiker.

## Diensten

Vijf diensten (infopagina, Mod Ledger, dagboek, bestanden, reiskaart), plus de loginpagina en het Traefik-dashboard:

| Pad | Dienst | Login |
|---|---|---|
| `/` | Infopagina: statische uitleg over deze setup (nginx, bestanden in [info/](info/)) | open |
| `/mods/` | Mod Ledger: eigen app om mijn Skyrim-mods bij te houden (met PostgreSQL) | Authelia |
| `/diary/` | Dagboek: Trilium Notes | eigen login van Trilium |
| `/files/` | Bestanden: FileBrowser Quantum (foto's van mijn gsm, saves, mod-archieven), instellingen in [filebrowser/](filebrowser/) | Authelia |
| `/auth/` | Login: Authelia, één loginpagina voor `/mods/`, `/files/`, `/dashboard/` en `/travel/edit`, instellingen in [authelia/](authelia/) | open |
| `/dashboard/` | Traefik-dashboard: alle routes, middlewares en diensten (alleen bekijken) | Authelia |
| `/travel/` | Reiskaart: eigen app, wereldkaart met een heatmap van de steden waar ik geweest ben en de landen in kleur (code in [travel/](travel/)) | bekijken open, bewerken op `/travel/edit` via Authelia |

### Login

- Traefik vraagt bij elk verzoek naar `/mods/`, `/files/` of `/dashboard/` aan Authelia of de bezoeker ingelogd is. Zo niet, dan komt die eerst op de loginpagina `/auth/`.
- Bij de reiskaart mag iedereen kijken. `/travel/edit` en elk verzoek dat iets verandert (alles behalve GET) gaan langs Authelia. De app zelf heeft dus geen login-code.
- Draait Authelia even niet (bv. tijdens een uitrol), dan geeft Traefik een foutmelding en blijven de beveiligde paden dicht. Daarom staat de middleware `login` bij Traefik, niet bij Authelia.
- Authelia heeft één regel voor het hele adres: inloggen. Welke paden publiek zijn, beslist Traefik (alleen die routes gebruiken de middleware `login`). Zet dus nooit regels per pad in Authelia: Authelia leest het pad uit headers die een bezoeker zelf kan meesturen.
- Na 3 foute wachtwoorden binnen 2 minuten is de gebruiker 5 minuten geblokkeerd (per gebruiker, niet per IP-adres).
- Er zijn twee gebruikers: `angeles` (ik) en `docent` (voor de docenten). De wachtwoorden staan nergens in Git, alleen als hash in `.env` en in GitHub-secrets (`LOGIN_PASSWORD_HASH` en `DOCENT_PASSWORD_HASH`).
- Authelia werkt alleen via HTTPS op het publieke adres (`PUBLIC_HOST`). Op `http://localhost` werken `/mods/`, `/files/`, `/dashboard/` en `/travel/edit` dus niet, de andere paden wel.
- Het dagboek staat niet achter Authelia: Trilium heeft zijn eigen login. Met Authelia ervoor zou ik twee keer moeten inloggen, en de desktop-app van Trilium kan niet synchroniseren via een loginpagina.

Wachtwoord veranderen: maak een nieuwe hash, zet die in het GitHub-secret `LOGIN_PASSWORD_HASH` (voor `docent`: `DOCENT_PASSWORD_HASH`), en in `.env` als je lokaal test, en rol opnieuw uit.

```sh
docker run --rm -it authelia/authelia:4.39.28 authelia crypto hash generate argon2
```

## Backups

| Wanneer | Wat |
|---|---|
| 02:00 | `db-backup` maakt een dump van de database (`pg_dump`). Bewaart 7 dagen, 4 weken en 6 maanden. |
| 03:00 | `backup` zet de dumps, het dagboek, de bestanden en de reiskaart in één archief, versleutelt het met GPG en schrijft het naar `BACKUP_DIR`. Archieven ouder dan 7 dagen worden verwijderd. |

- `BACKUP_DIR` is een map op de Mac (`/Users/Shared/selfhosted-backups`). Dat beschermt tegen fouten: iets per ongeluk gewist, een update die de database kapotmaakt.
- Tegen een kapotte of gestolen Mac helpt alleen een kopie ergens anders: zie *Kopie in iCloud Drive* hieronder.
- Het dagboek maakt daarnaast elke dag zelf een veilige kopie van zijn database (map `backup/` in het volume), die zit ook in het archief.
- De backup-container leest alles read-only en heeft geen netwerk.
- Terugzetten is getest op mijn laptop (Windows, dezelfde stappen in PowerShell), nog niet op de Mac zelf: zie [docs/bewijs/restore-test.md](docs/bewijs/restore-test.md).

Meteen een backup maken:

```sh
docker exec selfhosted-db-backup-1 /backup.sh
docker exec selfhosted-backup-1 backup
```

### Kopie in iCloud Drive (klaar, bewust niet aan)

Een kopie buiten de Mac is één instelling: zet de GitHub-variable `BACKUP_DIR` op een map in iCloud Drive en rol opnieuw uit.

```text
BACKUP_DIR=/Users/<gebruiker>/Library/Mobile Documents/com~apple~CloudDocs/selfhosted-backups
```

Dan staat elk archief op de Mac én in iCloud. Door de GPG-versleuteling kan ook Apple de archieven niet lezen. Compose leest dat pad goed (getest met `docker compose config`, ook met de spatie erin).

Ik zet het bewust niet aan:

- De Mac is de computer van het gezin, en iCloud Drive hoort bij hun Apple-account. Daar wil ik hun opslag niet mee vullen.
- Elke nacht komt er een volledig archief bij en ik bewaar er 7. Zodra er meer foto's en bestanden in `/files/` staan, past dat niet meer in de gratis 5 GB van iCloud en is er een betaald abonnement nodig.

Er staat nu dus geen automatische kopie buiten de Mac. Op een server met mijn eigen Apple-account zou ik dit wel aanzetten.

### Terugzetten

Op de server, in Terminal. Er staat daar geen `.env` (de waarden komen van GitHub), daarom `docker stop` en niet `docker compose stop`.

1. Ontsleutelen en uitpakken (vervang de bestandsnaam):

   ```sh
   export BACKUP_PASSPHRASE='<passphrase>'
   docker run --rm -e BACKUP_PASSPHRASE -v /Users/Shared/selfhosted-backups:/in:ro -v "$PWD/restore":/out alpine:3.22 sh -c 'apk add -q gnupg && echo "$BACKUP_PASSPHRASE" | gpg --batch --passphrase-fd 0 -d /in/backup-DATUM.tar.gz.gpg | tar -xz -C /out'
   ```

2. Database terugzetten (Mod Ledger even stoppen):

   ```sh
   docker stop selfhosted-mods-1
   docker cp restore/backup/db/last/mods-DATUM.sql.gz selfhosted-db-1:/tmp/dump.sql.gz
   docker exec selfhosted-db-1 sh -c "dropdb -U mods mods && createdb -U mods mods && gunzip -c /tmp/dump.sql.gz | psql -q -U mods -d mods"
   docker start selfhosted-mods-1
   ```

3. Dagboek, bestanden of reiskaart terugzetten (voorbeeld voor het dagboek; vervang `diary` door `files` of `travel` voor de andere twee):

   ```sh
   docker stop selfhosted-diary-1
   docker run --rm -v selfhosted_diary-data:/data -v "$PWD/restore/backup/diary":/b:ro alpine:3.22 sh -c "rm -rf /data/* && cp -a /b/. /data/ && chown -R 1000:1000 /data"
   docker start selfhosted-diary-1
   ```

## Lokaal starten

```sh
cp .env.example .env   # Windows: Copy-Item .env.example .env
```

Vul de waarden in `.env` in (uitleg staat erbij) en start dan:

```sh
docker compose up -d --build
```

Open daarna <http://localhost/>.

## Automatisch uitrollen

Bij elke push naar `main` ([deploy.yml](.github/workflows/deploy.yml)):

1. **test**: de tests van Mod Ledger draaien bij GitHub zelf (`npm test` in [mods/](mods/)).
2. **deploy**: alleen als de tests slagen. De server haalt de nieuwste versies van de images op (`docker compose pull` en `docker compose build --pull`, zodat beveiligingsupdates binnenkomen) en herstart wat veranderd is (`docker compose up -d`).

Alle uitrols met hun log: [Actions → Deploy](https://github.com/leffuns/devops26-27-PROJECT/actions/workflows/deploy.yml). GitHub bewaart die logs maar 90 dagen, daarom staat de log van één uitrol ook in [docs/bewijs/uitrol-log.txt](docs/bewijs/uitrol-log.txt).

De uitrol gebeurt via een *self-hosted runner*: een programma van GitHub op mijn server dat zelf werk ophaalt bij GitHub. Er hoeft dus geen poort open voor.

Eenmalig instellen op GitHub (Settings):

1. **Secrets and variables → Actions** (dezelfde waarden als in `.env`, zonder aanhalingstekens):
   - secrets: `POSTGRES_PASSWORD`, `LOGIN_PASSWORD_HASH`, `DOCENT_PASSWORD_HASH`, `AUTHELIA_SESSION_SECRET`, `AUTHELIA_STORAGE_ENCRYPTION_KEY`, `BACKUP_PASSPHRASE`
   - variables: `BACKUP_DIR` (bv. `/Users/Shared/selfhosted-backups`) en `PUBLIC_HOST` (het adres van de server bij Tailscale, bv. `angeles.tail152d30.ts.net`)
2. **Actions → Runners → New self-hosted runner** (macOS): voer de getoonde commando's uit op de server. Start de runner daarna als dienst met `./svc.sh install` en `./svc.sh start`, zodat hij vanzelf meestart.
3. **Actions → General → Fork pull request workflows**: kies *Require approval for all external contributors*, zodat niemand anders code kan uitvoeren op mijn server.

De workflow draait alleen bij een push naar `main` of als ik hem met de hand start, nooit bij een pull request. Code van iemand anders komt dus niet op mijn server terecht zonder dat ik ze eerst goedkeur.

## Publiek zetten (eenmalig, op de server)

Na de eerste uitrol draaien alle containers op de server, maar alleen op localhost.

1. Open eerst <http://localhost/diary/> op de server en kies een wachtwoord voor het dagboek.
   Zolang dat niet gebeurd is, kan iedereen die de pagina opent het wachtwoord kiezen.
2. Installeer [Tailscale](https://tailscale.com/download) en log in.
3. In Terminal (op de Mac staat het commando in de app: `/Applications/Tailscale.app/Contents/MacOS/Tailscale`):

   ```sh
   tailscale funnel --bg 80
   ```

   De eerste keer toont dit een link om HTTPS en Funnel aan te zetten voor je Tailscale-netwerk.
   Daarna blijft Funnel aan, ook na een herstart. `tailscale funnel status` toont het publieke adres.
4. Controleer dat dat adres (zonder `https://`) hetzelfde is als de GitHub-variable `PUBLIC_HOST`. Zo niet: aanpassen en opnieuw uitrollen. Authelia zet zijn login-cookie op dat adres, dus met een verkeerd adres werkt de login niet.
