# Mod Ledger — de mod tracker

Mijn eigen applicatie in deze setup. Ik mod Skyrim, en met veel mods verlies je snel het overzicht:
welke mod heeft welke andere nodig, welke werken niet samen, en in welke volgorde moeten ze laden?

**Wat kan de app?**

- Mods bijhouden: naam, auteur, versie, categorie, pluginbestand, downloadlink, notities
- Per mod: welke mods hij **vereist** en met welke hij **niet samenwerkt**
- Waarschuwen bij problemen: een vereiste staat uit, een mod laadt te vroeg, of twee mods botsen
- **Laadvolgorde** aanpassen met slepen (muis of vinger), pijltjes of toetsenbord
- Laadvolgorde **automatisch oplossen** (elke mod ná zijn vereisten, de rest blijft staan)
- `plugins.txt` downloaden, het bestand dat Skyrim zelf gebruikt
- Werkt op gsm, tablet en desktop

## Hoe deze map werkt (het belangrijkste)

Deze map is **één** dienst in `docker-compose.yml`:

```yaml
mods:
  build: ./mods
```

`build: ./mods` betekent: "bouw een image met de **Dockerfile** in deze map". Dat moet, want van mijn eigen code bestaat nergens een kant-en-klare image.

Wat er gebeurt bij `docker compose up -d --build`:

```text
Dockerfile
 1. FROM node:24-alpine          start van de officiële Node.js-image
 2. WORKDIR /app                 werk in /app
 3. COPY package*.json           eerst alleen de lijst met libraries
    RUN npm ci --omit=dev        installeer ze (express, pg) → wordt gecachet
 4. COPY src, public             dan de code: backend (src) en frontend (public)
 5. EXPOSE 3000                  documentatie: de app luistert op 3000
 6. USER node                    niet als root draaien
 7. CMD node src/server.js       dit start als de container start
```

Daarna start Compose een container van die image. `src/server.js` doet dan:

1. wachten tot de database antwoordt (`db.js` → `waitForDatabase`)
2. de tabellen maken als ze nog niet bestaan (`schema.sql`), en bij een lege database voorbeelddata inladen (`seed.js`)
3. luisteren op poort **3000**

Traefik stuurt `mods.localhost` door naar die poort 3000 (label in `docker-compose.yml`).

### Waarom geen aparte frontend-container?

De frontend (`public/`) is gewone HTML, CSS en JavaScript, **zonder build-stap** (geen React, geen Vite).
Express serveert die bestanden zelf mee. Dus:

- één image, één container, één poort
- de JavaScript in de browser roept `/api/...` aan op dezelfde host → geen CORS-problemen
- geen tweede Dockerfile nodig

## Mappen en bestanden

```text
mods/
├── Dockerfile           recept voor de image (zie hierboven)
├── .dockerignore        wat NIET mee in de image mag (node_modules, tests, ...)
├── package.json         naam, scripts (start, test) en libraries (express, pg)
├── package-lock.json    exacte versies van alle libraries (voor "npm ci")
│
├── src/                 BACKEND (draait in de container)
│   ├── server.js        startpunt: Express, alle API-routes, opstarten/afsluiten
│   ├── db.js            verbinding met PostgreSQL, transacties, tabellen + voorbeelddata
│   ├── schema.sql       de tabellen
│   ├── seed.js          voorbeeldmods voor een lege database
│   ├── analysis.js      de regels: problemen zoeken, kringlopen, automatisch sorteren
│   └── validate.js      invoer controleren (wat de browser stuurt)
│
├── public/              FRONTEND (wordt naar de browser gestuurd)
│   ├── index.html       de enige HTML-pagina (+ alle iconen)
│   ├── css/style.css    alle opmaak, "mobile first"
│   ├── favicon.svg, manifest.webmanifest
│   └── js/
│       ├── app.js       startpunt: router (#/mods, #/order, ...), meldingen, dialoog
│       ├── api.js       fetch() naar de backend
│       ├── html.js      veilig HTML maken (beschermt tegen XSS)
│       ├── components.js stukjes die op meerdere pagina's terugkomen
│       └── views/       één bestand per pagina
│           ├── overview.js   Overzicht
│           ├── mods.js       Mods (zoeken, filteren)
│           ├── detail.js     Eén mod
│           ├── form.js       Toevoegen / bewerken
│           └── order.js      Laadvolgorde (slepen)
│
└── test/
    └── analysis.test.js tests voor de regels (geen database nodig)
```

## Omgevingsvariabelen

Komen uit `docker-compose.yml` (`environment:` bij de service `mods`).

| Variabele | Wat | Waarde in compose |
|---|---|---|
| `PGHOST` | hostnaam van de database | `db` (de servicenaam!) |
| `PGDATABASE` | naam van de database | `mods` |
| `PGUSER` | gebruiker | `mods` |
| `PGPASSWORD` | wachtwoord | `${POSTGRES_PASSWORD}` uit `.env` |
| `PORT` | poort van de app (optioneel) | niet gezet → 3000 |

De library `pg` leest de `PG...`-variabelen zelf; daarom staat er in `db.js` geen enkele instelling.

## De API

Alles onder `/api` geeft JSON terug. Elke wijziging antwoordt met de volledige nieuwe toestand.

| Methode | Adres | Wat |
|---|---|---|
| `GET` | `/api/state` | alle mods + gevonden problemen + categorieën |
| `POST` | `/api/mods` | nieuwe mod |
| `PUT` | `/api/mods/:id` | mod aanpassen |
| `PATCH` | `/api/mods/:id` | alleen aan/uit (`{ "is_active": true }`) |
| `DELETE` | `/api/mods/:id` | verwijderen (geweigerd als een andere mod hem vereist) |
| `PUT` | `/api/load-order` | nieuwe laadvolgorde (`{ "ids": [...] }`) |
| `POST` | `/api/load-order/auto` | laadvolgorde automatisch oplossen |
| `GET` | `/api/export/plugins.txt` | `plugins.txt` downloaden |
| `GET` | `/health` | `{"status":"ok"}` als app én database werken (voor monitoring) |

Zelf proberen (PowerShell):

```powershell
curl.exe http://mods.localhost/health
curl.exe http://mods.localhost/api/state
```

## De database

Drie tabellen (`src/schema.sql`):

- `mods` — één rij per mod, met `load_order` (klein getal = laadt eerst)
- `mod_requirements` — "mod X heeft mod Y nodig". `ON DELETE RESTRICT`: de **database zelf** weigert een mod te verwijderen die nog nodig is.
- `mod_conflicts` — "mod X en mod Y werken niet samen"

Kijken in de database:

```powershell
docker compose exec db psql -U mods
```

```sql
\dt                                  -- welke tabellen
SELECT id, name, is_active, load_order FROM mods ORDER BY load_order;
\q                                   -- stoppen
```

## Tests

De regels in `analysis.js` en `validate.js` hebben tests. Die hebben geen database of Docker nodig.

```powershell
cd mods
npm install     # eenmalig, maakt node_modules (staat in .gitignore)
npm test
```

Later draait de CI-pipeline dezelfde tests vóór elke uitrol.

## Iets aangepast aan de code?

```powershell
docker compose up -d --build mods
```

Zonder `--build` blijft de oude image draaien. Herlaad daarna de pagina in je browser.
