# Fiskelykke
Kart over fiskevann rundt Kristiansand med registrerte fiskearter (GBIF: Artskart/NINA), iNatur-lenker og notater.
Filer: `index.html`, `css/app.css`, `js/*.js` (ES-moduler), `data/` (vann.geojson og tur.geojson bygges av Action; notater.json og inatur.json skrives fra appen; tips.json er fisketips skrevet for hånd), `tools/build_data.py`, `tools/build_tur.py` (turmål/stier → data/tur.geojson), `.github/workflows/data.yml`.
Nettside: https://kilemann.github.io/Fiskelykke/

## Regler for alt arbeid i dette repoet
- Svar brukeren på norsk. Commit-meldinger på norsk, med versjon først (f.eks. «Fiskelykke 0.2.0: kort beskrivelse»).
- Hver endring får nytt versjonsnummer (MAJOR.MINOR.PATCH) og en linje i endringsloggen. Versjonen skal være lik på alle stedene under.
- Lever rett på `main` når resultatet er godt nok og testene er grønne. Kjør `git fetch origin main` og rebase før push (Action og appen committer data).
- Testdrevet utvikling (TDD) bare når brukeren ber om det. Eksisterende tester kjøres alltid før push.
- Tekniske påstander skal sjekkes mot dokumentasjon eller kilde, ikke gjettes.
- Appen står på samlesida (kilemann.github.io). Den skal vise navn, versjon og en (i)-knapp øverst til venstre. Oppdater versjonslista i info-vinduet ved hver ny versjon.
- GitHub Actions skal ikke lagre artefakter.
- Ingen kalking (brukeren har valgt det bort).

## Versjon står her
- `?v=X.Y.Z` i `index.html` (css/app.css, js/app.js) og i alle `import` i `js/*.js` (hindrer gammel kode i nettleseren)
- `js/version.js`, `package.json`, `CHANGELOG.md` (øverst), versjonslista i info-vinduet i `index.html`, `README.md` (tittel og «Versjoner»)

## Tester
`npm test`: `tests/*.test.js` (Node) og `tests/test_build_data.py` (Python, uten nett).
Kan ikke testes her: selve henting fra NVE/GBIF (bare i Action) og skriving til GitHub fra appen.
