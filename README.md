# Fiskelykke v0.7.0

Kart over fiskevann rundt Kristiansand: hvilke fiskearter som er registrert, lenke til fiskekort på iNatur og egne fiskenotater som alle kan lese.

**App:** https://kilemann.github.io/Fiskelykke/

## Data
| Hva | Kilde | Hvordan |
|---|---|---|
| Innsjøer | NVE Innsjødatabase (lag 5, `vatnlnr`) | `tools/build_data.py` via GitHub Action |
| Fiskefunn | GBIF (Artskart/Artsdatabanken, NINA m.fl.) | samme, koblet til vannet funnet ligger i (≤ 60 m fra bredden) |
| Turmål og turstier | Kartverket Turrutebasen, OpenStreetMap | `tools/build_tur.py` via samme Action → `data/tur.geojson` |
| Vær | Open-Meteo (MET Norway-modeller, CC BY 4.0) | direkte i appen når et vann åpnes |
| Stedsnavn (søk) | Kartverket stedsnavn-API | direkte i appen når du søker |
| Kart | Kartverket topo | direkte i appen |
| Fisketips | `data/tips.json` | skrevet for hånd, kan redigeres |
| Notater | `data/notater.json` | skrives fra appen med eierens GitHub-nøkkel |
| iNatur-lenker | `data/inatur.json` | samme |

Workflowen **Bygg vanndata** kjører den 3. hver måned, når uttrekket endres, eller manuelt fra Actions-fanen.

## Oppsett (én gang)
1. Settings → Pages: *Deploy from a branch*, `main`, `/ (root)`.
2. Lag en fine-grained token med tilgang bare til dette repoet og **Contents: Read and write**. Lim den inn i appen under (i) → *Skrivetilgang*.

## Utvikling
`npm test` (Node 22 + Python 3).

## Versjoner
- 0.7.0 – Fisketips per art.
- 0.6.0 – Søk i stedsnavn, turmål/stier og notater.
- 0.5.1 – Regelboks bare på vann det gjelder; generelle regler under (i).
- 0.5.0 – Turstier av som standard og farget etter gradering. Ål-regel bare der ål finnes.
- 0.4.0 – Vær, fiskeregler (ål fredet) og valg av turmålstyper.
- 0.3.1 – Ryddigere stibobler.
- 0.3.0 – Kartlaget «Tur» med turstier og turmål.
- 0.2.3 – Posisjonsknappen dekker ikke lenger zoomknappene.
- 0.2.2 – Fiskemerkene kommer senere i innzoomingen (zoom 14).
- 0.2.1 – Nettleseren henter ny kode ved ny versjon.
- 0.2.0 – Fiskemerke med antall arter når du zoomer inn.
- 0.1.0 – Første versjon.
