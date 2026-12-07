# devops26-27-PROJECT

Self-hosted setup voor het vak DevOps (AP Hogeschool, 2026-2027).

Mijn eigen diensten draaien in Docker-containers op hardware die ik zelf beheer, achter een reverse proxy, en zijn publiek bereikbaar via HTTPS.

Dit project wordt stap voor stap opgebouwd. De Git-historiek toont hoe het gegroeid is.

## Diensten

| Adres | Dienst |
|---|---|
| `mods.<domein>` | Mod Ledger: eigen app om mijn Skyrim-mods bij te houden (met PostgreSQL) |

## Lokaal starten

```powershell
Copy-Item .env.example .env
docker compose up -d --build
```

Vul eerst een wachtwoord in `.env` in. Open daarna <http://mods.localhost>.

## Automatisch uitrollen

Bij elke push naar `main` bouwt en herstart de server alles zelf ([deploy.yml](.github/workflows/deploy.yml)).
Dat gebeurt via een *self-hosted runner*: een programma van GitHub op mijn server dat zelf werk ophaalt bij GitHub. Er hoeft dus geen poort open voor.

Eenmalig instellen op GitHub (Settings):

1. **Secrets and variables → Actions**: secret `POSTGRES_PASSWORD` (zelfde als in `.env`) en variable `DOMAIN`.
2. **Actions → Runners → New self-hosted runner**: voer de getoonde commando's uit op de server en installeer de runner als service.
3. **Actions → General → Fork pull request workflows**: kies *Require approval for all external contributors*, zodat niemand anders code kan uitvoeren op mijn server.
