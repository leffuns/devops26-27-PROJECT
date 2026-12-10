# Reiskaart (`/travel/`)

Eigen app: een wereldkaart met een heatmap van de steden waar ik geweest ben, en een knop om in plaats daarvan de landen in te kleuren.

- **Bekijken** (`/travel/`): iedereen.
- **Bewerken** (`/travel/edit`): stad zoeken en toevoegen, aantal dagen invullen, landen aanklikken waar ik alleen doorgereisd ben. Traefik stuurt deze pagina en elk verzoek dat iets verandert eerst langs Authelia; de app zelf heeft geen login.

## Snel, ook op een oude gsm

- **Geen kaarttegels** van een andere website: alleen de omtrek van de landen (`public/geo/countries-v1.json`, 344 kB, gecomprimeerd ~110 kB). Gewone webkaarten laden tientallen afbeeldingen per zoomstap.
- **Weinig bestanden** (9 bij het eerste bezoek), en `vendor/` en `geo/` mag de browser een jaar bewaren. De rest vraagt hij na met een ETag (meestal "304: niets veranderd").
- **Canvas**: alle landen en de heatmap worden als één tekening gemaakt, niet als 240 losse vormen.
- **Zoeken op de server**: de lijst met 34 000 steden blijft op de server, de browser krijgt alleen de 8 beste resultaten (0 tot 10 ms).
- **Mijn gegevens** in één klein bestand (`/data/places.json` in het volume `travel-data`, zit in de nachtelijke backup). Voor een paar honderd steden is een database overbodig.

## API

| Methode | Pad | Wat |
|---|---|---|
| `GET` | `/api/map` | mijn steden (met coördinaten) en de aangevinkte landen |
| `GET` | `/api/search?q=osa` | steden zoeken (ook op andere namen: "peking", "brussel") |
| `PUT` | `/api/places/:id` | stad toevoegen of het aantal dagen aanpassen (`{ "days": 6 }`) |
| `DELETE` | `/api/places/:id` | stad verwijderen |
| `PUT` / `DELETE` | `/api/countries/:iso` | land aan- of uitvinken (bv. `FR`) |

## Bronnen

| Wat | Bron | Licentie |
|---|---|---|
| Landen | [Natural Earth](https://www.naturalearthdata.com/), 1:50m | publiek domein |
| Steden (> 15 000 inwoners) | [GeoNames](https://www.geonames.org/), `cities15000` | CC BY 4.0 (vermeld onderaan de pagina) |
| Kaart | [Leaflet](https://leafletjs.com/) 1.9.4 en [Leaflet.heat](https://github.com/Leaflet/Leaflet.heat) 0.2.0 | BSD-2-Clause (licenties in `public/vendor/`) |

De twee gegevensbestanden zijn eenmalig gemaakt met de scripts in [tools/](tools/) (uitleg bovenaan elk script) en staan in Git.
