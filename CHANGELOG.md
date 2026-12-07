# Endringslogg – Fiskelykke

## [0.7.0] – 2026-12-07
- Fisketips per art i artslista («Tips ▾»). Ørret og abbor har detaljerte tips: hvor i vannet, når på året, når på døgnet, agn og sluk, utstyr og lurt å vite. Gjedde, røye, bekkerøye, regnbueørret, sik, mort og karuss har en beskrivelse og noen tips.
- Tipsene ligger i `data/tips.json` og kan redigeres der. Ål (fredet) og laks (egne regler) har ingen tips.
- Fiskeregler under (i): under 16 år fisker gratis i ferskvann, unntatt etter laks og sjøørret.

## [0.6.0] – 2026-12-07
- Utvidet søk med treffliste gruppert som Vann, Steder, Turmål og stier, Notater. Trykk på et treff for å gå dit, Enter velger det første.
- Steder: Kartverkets stedsnavn-API (api.kartverket.no/stedsnavn/v1), bare treff innenfor området. Hentes etter 3 tegn, med pause mens du skriver.
- Turmål og stier: navngitte objekter i turlaget. Velger du ett, slås laget og typen på og boblen åpnes. Stier med samme navn vises én gang.
- Notater: søk i art, agn og tekst. Treff åpner vannet.
- Søk som ikke treffer noe vann tømmer ikke lenger kartet.

## [0.5.1] – 2026-12-06
- Regelboksen i infoarket vises bare på vann der ål eller laks er registrert, og bare med regelen som gjelder.
- Generelle fiskeregler (fiskekort, levende fisk som agn, ål, laks/sjøørret) og lenke til Statsforvalteren står i info-vinduet (i).

## [0.5.0] – 2026-12-06
- Turstier er av som standard og ligger sist i valgraden (🥾). Valget lagres under ny nøkkel, så alle starter med stiene av.
- Turstier farges etter gradering fra Turrutebasen: grønn enkel, blå middels, rød krevende, svart ekspert. Ikke graderte er oransje stiplet. Tegnforklaring for stiene vises når de er på.
- `tools/build_tur.py` tar med `gradering` (G/B/R/S).
- Fiskeregler i infoarket: «Ål er fredet» vises bare der ål er registrert, «Laks og sjøørret har egne regler» bare der laks er registrert.
- Valgraden og tegnforklaringen ligger i én boks nederst, så de ikke overlapper.

## [0.4.0] – 2026-12-06
- Vær ved vannet i infoarket: temperatur, vind og vindkast med retning, nedbør, lufttrykk med trend, sol opp/ned og de neste 12 timene. Fra Open-Meteo med MET Norways modeller (CC BY 4.0). Hentes bare når et vann åpnes, og gjenbrukes i 30 min.
- Fiskeregler: ål merkes «Fredet» i artslista og «– fredet» i artsvalget. Regelboks i infoarket (ål fredet, levende fisk som agn forbudt, egne regler for laks og sjøørret) med lenke til Statsforvalteren i Agder.
- Turlaget: rad nederst for å velge hvilke typer turmål og stier som vises. Valget huskes på enheten.

## [0.3.1] – 2026-12-06
- Stibobler: navnet «Ukjent» og Turrutebasens interne løpenumre (F_…) vises ikke, «Merking: JA» vises som «Merket sti».
- Samme opprydding i `tools/build_tur.py`.

## [0.3.0] – 2026-12-06
- Nytt kartlag «Tur» (knapp med fjell og flagg): merkede fotruter og turmål nær vannene.
- Turmål: parkering (≤ 1 km), gapahuk, bålplass, utsiktspunkt, badeplass, hytte, rasteplass, toalett, teltplass, servering, brygge, topper (≤ 500 m).
- Kilder: Kartverket Turrutebasen (WFS) og OpenStreetMap (Overpass). Bygges av Action i `data/tur.geojson`, lastes bare når laget slås på.
- Laget huskes på enheten.

## [0.2.3] – 2026-12-04
- Posisjonsknappen er flyttet opp over zoomknappene (+/−), som den dekket.

## [0.2.2] – 2026-12-04
- Fiskemerkene vises fra zoom 14 (før 12). Under det vises prikker.

## [0.2.1] – 2026-12-04
- Versjonsnummer i lenkene til skript og stilark (`?v=…`), så nettleseren ikke viser gammel kode etter en oppdatering.

## [0.2.0] – 2026-12-04
- Fiskemerke med antall registrerte arter på vann med fiskefunn når du zoomer inn (fra zoom 12). Tidligere forsvant prikkene da.
- Prikker og merker plasseres alltid ute på vannet, også i krokete vann og rundt øyer.
- Vann med bare notat får et notatmerke.

## [0.1.0] – 2026-12-04
- Første versjon: kart (Kartverket topo) over vann rundt Kristiansand og nabokommunene.
- Registrerte fiskearter per vann fra GBIF (Artskart, NINAs innsjøregister m.fl.), med antall funn og årstall.
- Filter på art, søk på vann/kommune, filter for vann med notater.
- Fiskekort: egen iNatur-lenke per vann, ellers søk etter vannet på iNatur.
- Notater («abbor · mark · juni 2027») som alle kan lese. Eieren skriver fra appen med GitHub-nøkkel.
- GitHub Action bygger `data/vann.geojson` fra NVE og GBIF hver måned.
