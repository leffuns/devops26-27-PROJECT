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
