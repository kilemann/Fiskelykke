import { VERSION } from './version.js?v=0.7.0';
import {
  esc, aarSpenn, funnTekst, arealTekst, vannNavn, alleArter, notaterFor, filtrer,
  notatOverskrift, lagNotat, inaturLenke, erInaturUrl, bboxForGeom, punktIVann, TURMAL, turPopup,
  ARTSREGLER, REGLER_URL, reglerFor, stedUrl, stederFraSvar, sokVann, sokTur, sokNotater, tipsHtml, stiFarge, GRADERING, IKKE_GRADERT, vaerUrl, vaerKode, vindFra, vaerOppsummering, lokalTidOslo,
} from './data.js?v=0.7.0';
import { lesJson, oppdaterJson, sjekkNokkel } from './github.js?v=0.7.0';

const $ = (id) => document.getElementById(id);
const NOKKEL = 'fiskelykke.nokkel';
const TOPO = 'https://cache.kartverket.no/v1/wmts/1.0.0/topo/default/webmercator/{z}/{y}/{x}.png';
const PRIKK_ZOOM = 14; // under dette: prikker. Fra dette: fiskemerke med antall arter

$('version').textContent = 'v' + VERSION;
$('versionTop').textContent = 'v' + VERSION;
$('reglerLenke').href = REGLER_URL;
$('reglerLenkeInfo').href = REGLER_URL;

const tilstand = { tips: {}, vann: [], meta: null, notater: [], lenker: {}, valgt: null, art: '', sok: '', bareNotater: false };

function lesNokkel() { try { return localStorage.getItem(NOKKEL) || ''; } catch { return ''; } }
function settNokkel(v) { try { v ? localStorage.setItem(NOKKEL, v) : localStorage.removeItem(NOKKEL); } catch { /* privat modus */ } }
const erEier = () => !!lesNokkel();

/* ---------- Kart ---------- */
const kart = L.map('kart', { preferCanvas: true, zoomControl: false, minZoom: 8, maxZoom: 17 }).setView([58.17, 7.95], 10);
L.control.zoom({ position: 'bottomright' }).addTo(kart);
L.tileLayer(TOPO, { maxZoom: 17, attribution: '© <a href="https://www.kartverket.no/">Kartverket</a> · NVE · GBIF/Artskart' }).addTo(kart);
const flater = L.layerGroup().addTo(kart);
const prikker = L.layerGroup().addTo(kart);
const merker = L.layerGroup();
const lagPerId = new Map();

function stil(p, valgt) {
  const harFisk = (p.arter || []).length > 0;
  const harNotat = tilstand.notater.some((n) => String(n.vann) === String(p.id));
  return {
    color: valgt ? '#5FD3A6' : harNotat ? '#FFC857' : harFisk ? '#1d6fa5' : '#6d8790',
    weight: valgt ? 3.5 : harNotat ? 2.5 : 1,
    fillColor: harFisk ? '#3BA4E0' : '#8FA9B3',
    fillOpacity: harFisk ? 0.55 : 0.3,
  };
}

function tegn() {
  flater.clearLayers(); prikker.clearLayers(); merker.clearLayers(); lagPerId.clear();
  let synlige = filtrer(tilstand.vann, tilstand);
  if (!synlige.length && tilstand.sok) synlige = filtrer(tilstand.vann, { ...tilstand, sok: '' }); // søk på sted/turmål: vis alle vann
  const notatIds = new Set(tilstand.notater.map((n) => String(n.vann)));
  for (const f of synlige) {
    const p = f.properties;
    const lag = L.geoJSON(f, { style: () => stil(p, tilstand.valgt === p.id) })
      .on('click', () => velg(p.id, false));
    if (p.navn) lag.bindTooltip(esc(p.navn), { className: 'vann-tip', sticky: true, direction: 'top' });
    flater.addLayer(lag);
    lagPerId.set(p.id, lag);
    const antArter = (p.arter || []).length, har = notatIds.has(String(p.id));
    if (antArter || har) {
      f._punkt ||= punktIVann(f.geometry);
      L.circleMarker(f._punkt, {
        radius: har ? 5 : 4, weight: har ? 2 : 1, color: har ? '#FFC857' : '#0e3b57', fillColor: antArter ? '#3BA4E0' : '#8FA9B3', fillOpacity: 0.9,
      }).on('click', () => velg(p.id, true)).addTo(prikker);
      L.marker(f._punkt, { icon: fiskeIkon(antArter, har), keyboard: false, title: antArter ? `${antArter} ${antArter === 1 ? 'art' : 'arter'}` : 'Notat' })
        .on('click', () => velg(p.id, false)).addTo(merker);
    }
  }
  oppdaterPrikker();
  const n = synlige.length;
  $('status').textContent = tilstand.art || tilstand.bareNotater || (tilstand.sok && n < tilstand.vann.length) ? `${n} vann` : '';
}

function oppdaterPrikker() {
  const naer = kart.getZoom() >= PRIKK_ZOOM;
  if (naer) { kart.removeLayer(prikker); if (!kart.hasLayer(merker)) kart.addLayer(merker); }
  else { kart.removeLayer(merker); if (!kart.hasLayer(prikker)) kart.addLayer(prikker); }
}

const FISK_SVG = '<svg viewBox="0 0 32 20" aria-hidden="true"><path d="M2 10c4-6.5 12-8 18.5-4L28 1.5v17L20.5 14C14 18 6 16.5 2 10z"/><circle cx="8" cy="8.6" r="1.6"/></svg>';
const NOTAT_SVG = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 2h9l3 3v13H4z"/><path d="M7 8h6M7 11h6M7 14h4"/></svg>';
function fiskeIkon(antArter, harNotat) {
  const html = antArter
    ? `<div class="fiskemerke${harNotat ? ' med-notat' : ''}">${FISK_SVG}<span>${antArter}</span></div>`
    : `<div class="fiskemerke bare-notat">${NOTAT_SVG}</div>`;
  return L.divIcon({ className: 'fiskemerke-boks', html, iconSize: antArter ? [44, 26] : [26, 26], iconAnchor: antArter ? [22, 13] : [13, 13] });
}
kart.on('zoomend', oppdaterPrikker);

/* ---------- Valgt vann ---------- */
function finn(id) { return tilstand.vann.find((f) => String(f.properties.id) === String(id)); }

function velg(id, zoom) {
  const f = finn(id);
  if (!f) return;
  const forrige = tilstand.valgt;
  tilstand.valgt = f.properties.id;
  for (const i of [forrige, tilstand.valgt]) {
    const lag = lagPerId.get(i), ff = finn(i);
    if (lag && ff) lag.setStyle(stil(ff.properties, i === tilstand.valgt));
  }
  if (zoom) kart.fitBounds(bboxForGeom(f.geometry), { maxZoom: 14, padding: [40, 40] });
  history.replaceState(null, '', '#vann=' + f.properties.id);
  visArk(f.properties);
}

function lukkArk() {
  const id = tilstand.valgt;
  tilstand.valgt = null;
  const lag = lagPerId.get(id), f = finn(id);
  if (lag && f) lag.setStyle(stil(f.properties, false));
  $('ark').hidden = true;
  history.replaceState(null, '', location.pathname);
}
$('arkLukk').addEventListener('click', lukkArk);

function visArk(p) {
  $('ark').hidden = false;
  $('arkNavn').textContent = vannNavn(p);
  $('arkFakta').textContent = [p.kommune, p.hoyde != null ? `${p.hoyde} moh.` : null, arealTekst(p.areal)].filter(Boolean).join(' · ');

  const arter = p.arter || [];
  $('arkArter').innerHTML = arter.length
    ? arter.map((a) => {
      const r = ARTSREGLER[a.art];
      const merke = r ? `<em class="merke ${r.fredet ? 'fredet' : 'regel'}" title="${esc(r.tekst)}">${esc(r.kort)}</em>` : '';
      const rad = `<div><b>${esc(a.art)}</b>${merke}</div><span>${funnTekst(a.n)} · ${esc(aarSpenn(a.fra, a.til))}</span>`;
      const tips = r ? '' : tipsHtml(tilstand.tips[a.art]);
      if (!tips) return `<li class="${r?.fredet ? 'fredet' : ''}">${rad}</li>`;
      return `<li class="med-tips"><details><summary>${rad}<i class="tips-pil" aria-hidden="true">Tips ▾</i></summary><div class="tips">${tips}</div></details></li>`;
    }).join('')
    : '<li class="ingen">Ingen fiskefunn registrert. Det betyr ikke at vannet er fisketomt, bare at ingen har rapportert fisk herfra.</li>';
  const kilder = (p.kilder || []).map((k) => tilstand.meta?.kilder?.[k]).filter(Boolean);
  $('arkKilder').textContent = kilder.length ? 'Kilder: ' + kilder.join('; ') : '';
  const regler = reglerFor(arter);
  $('arkRegler').innerHTML = regler.map((r) => `<li>${r}</li>`).join('');
  $('arkReglerBoks').hidden = !regler.length;

  const ink = inaturLenke(p, tilstand.lenker);
  const a = $('arkInatur');
  a.href = ink.url;
  a.textContent = ink.egen ? 'Fiskekort på iNatur ↗' : 'Søk etter fiskekort på iNatur ↗';
  a.classList.toggle('sok', !ink.egen);
  $('inaturUrl').value = ink.egen ? ink.url : '';
  $('inaturFjern').hidden = !ink.egen;

  visNotater(p);
  visVaer(p.id);
  const eier = erEier();
  $('inaturSkjema').hidden = !eier;
  $('notatSkjema').hidden = !eier;
  $('nStatus').textContent = '';
}

/* ---------- Vær ---------- */
const vaerBuffer = new Map(); // vann-id -> { tid, data }
const PIL = (grader) => `<span class="vaer-pil" style="transform:rotate(${(grader ?? 0) + 180}deg)">↑</span>`;

function tegnVaer(v) {
  if (!v) return '<p class="liten">Ingen værdata for dette stedet.</p>';
  const [ikon, tekst] = vaerKode(v.naa.kode);
  const fmt = (x, d = 0) => (x == null ? '–' : x.toLocaleString('nb-NO', { maximumFractionDigits: d }));
  const naa = `<div class="vaer-naa"><span class="vaer-ikon" title="${esc(tekst)}">${ikon}</span><span class="vaer-temp">${fmt(v.naa.temp)}°</span>
    <div class="vaer-detalj"><b>${fmt(v.naa.vind)} m/s</b> ${PIL(v.naa.fra)} fra ${esc(vindFra(v.naa.fra))} · kast ${fmt(v.naa.kast)}<br>
    ${v.naa.nedbor ? `${fmt(v.naa.nedbor, 1)} mm nedbør` : 'Opphold'}${v.trykk ? ` · ${v.trykk.hpa} hPa, ${esc(v.trykk.trend)}` : ''}<br>
    ${v.sol ? `Sol opp ${esc(v.sol.opp)} · ned ${esc(v.sol.ned)}` : ''}</div></div>`;
  const timer = v.timer.length ? `<div class="vaer-timer">${v.timer.map((t) => `<div>${esc(t.tid)}<b>${vaerKode(t.kode)[0]} ${fmt(t.temp)}°</b>${fmt(t.vind)} m/s ${PIL(t.fra)}</div>`).join('')}</div>` : '';
  return naa + timer + '<p class="vaer-kilde">Vær: <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo</a> / MET Norway</p>';
}

async function visVaer(id) {
  const boks = $('arkVaer');
  const f = finn(id);
  if (!f) return;
  const b = vaerBuffer.get(id);
  if (b && Date.now() - b.tid < 30 * 60 * 1000) { boks.innerHTML = tegnVaer(vaerOppsummering(b.data, lokalTidOslo())); return; }
  boks.innerHTML = '<p class="liten">Henter vær …</p>';
  try {
    f._punkt ||= punktIVann(f.geometry);
    const r = await fetch(vaerUrl(f._punkt[0], f._punkt[1]));
    if (!r.ok) throw new Error(String(r.status));
    const data = await r.json();
    vaerBuffer.set(id, { tid: Date.now(), data });
    if (tilstand.valgt === id) boks.innerHTML = tegnVaer(vaerOppsummering(data, lokalTidOslo()));
  } catch {
    if (tilstand.valgt === id) boks.innerHTML = '<p class="liten">Fikk ikke hentet været akkurat nå.</p>';
  }
}

function visNotater(p) {
  const liste = notaterFor(tilstand.notater, p.id);
  const eier = erEier();
  $('arkNotater').innerHTML = liste.length
    ? liste.map((n) => `<li><div class="notat-topp"><span>${esc(notatOverskrift(n) || 'Notat')}</span>${eier ? `<button class="slett" data-id="${esc(n.id)}" aria-label="Slett notat">Slett</button>` : ''}</div>${n.tekst ? `<p class="notat-tekst">${esc(n.tekst)}</p>` : ''}</li>`).join('')
    : '<li class="ingen">Ingen notater ennå.</li>';
}

$('arkNotater').addEventListener('click', async (e) => {
  const b = e.target.closest('.slett');
  if (!b || !confirm('Slette dette notatet?')) return;
  const id = b.dataset.id;
  await lagre(
    'data/notater.json',
    (d) => ({ notater: (d?.notater || []).filter((n) => n.id !== id) }),
    'Notat slettet',
    (d) => { tilstand.notater = d.notater; },
  );
});

/* ---------- Skriving (bare eier) ---------- */
async function lagre(sti, endre, melding, ferdig) {
  const status = $('nStatus');
  status.textContent = 'Lagrer …';
  try {
    const ny = await oppdaterJson(lesNokkel(), sti, endre, melding);
    ferdig(ny);
    status.textContent = 'Lagret. Andre ser endringen om noen minutter.';
    tegn();
    const f = finn(tilstand.valgt);
    if (f) { visArk(f.properties); $('nStatus').textContent = 'Lagret. Andre ser endringen om noen minutter.'; }
    return true;
  } catch (err) {
    status.textContent = 'Feil: ' + err.message;
    return false;
  }
}

$('notatSkjema').addEventListener('submit', async (e) => {
  e.preventDefault();
  let n;
  try {
    n = lagNotat({ vann: tilstand.valgt, art: $('nArt').value, agn: $('nAgn').value, dato: $('nDato').value, tekst: $('nTekst').value });
  } catch (err) { $('nStatus').textContent = err.message; return; }
  const navn = vannNavn(finn(tilstand.valgt)?.properties);
  $('nLagre').disabled = true;
  const ok = await lagre(
    'data/notater.json',
    (d) => ({ notater: [...(d?.notater || []), n] }),
    `Notat: ${navn}`,
    (d) => { tilstand.notater = d.notater; },
  );
  $('nLagre').disabled = false;
  if (ok) { $('nArt').value = ''; $('nAgn').value = ''; $('nTekst').value = ''; }
});

$('inaturSkjema').addEventListener('submit', async (e) => {
  e.preventDefault();
  const url = $('inaturUrl').value.trim();
  if (!erInaturUrl(url)) { $('nStatus').textContent = 'Lenken må gå til inatur.no (https).'; return; }
  const id = String(tilstand.valgt);
  await lagre('data/inatur.json', (d) => ({ lenker: { ...(d?.lenker || {}), [id]: url } }), `iNatur-lenke: ${vannNavn(finn(id)?.properties)}`,
    (d) => { tilstand.lenker = d.lenker; });
});

$('inaturFjern').addEventListener('click', async () => {
  const id = String(tilstand.valgt);
  await lagre('data/inatur.json', (d) => { const l = { ...(d?.lenker || {}) }; delete l[id]; return { lenker: l }; },
    `iNatur-lenke fjernet: ${vannNavn(finn(id)?.properties)}`, (d) => { tilstand.lenker = d.lenker; });
});

/* ---------- Nøkkel ---------- */
function visEier() {
  $('eierMerke').hidden = !erEier();
  $('nokkelInput').value = '';
  $('nokkelInput').placeholder = erEier() ? 'Nøkkel lagret på denne enheten' : 'github_pat_…';
}
$('nokkelSkjema').addEventListener('submit', async (e) => {
  e.preventDefault();
  const v = $('nokkelInput').value.trim();
  if (!v) return;
  $('nokkelStatus').textContent = 'Sjekker nøkkelen …';
  try {
    await sjekkNokkel(v);
    settNokkel(v);
    $('nokkelStatus').textContent = 'Lagret. Du kan nå skrive notater og iNatur-lenker.';
    // Hent ferske notater rett fra repoet, så du ikke skriver over noe
    try { const { data } = await lesJson(v, 'data/notater.json'); if (data) tilstand.notater = data.notater || []; } catch { /* går fint */ }
  } catch (err) { $('nokkelStatus').textContent = 'Feil: ' + err.message; }
  visEier(); tegn();
  const f = finn(tilstand.valgt); if (f) visArk(f.properties);
});
$('nokkelFjern').addEventListener('click', () => {
  settNokkel(''); $('nokkelStatus').textContent = 'Nøkkelen er fjernet fra denne enheten.'; visEier();
  const f = finn(tilstand.valgt); if (f) visArk(f.properties);
});

/* ---------- Filter ---------- */
/* ---------- Søk: vann, steder, turmål, notater ---------- */
let sokTimer = 0, stedTimer = 0, stedKontroll = null;
const stedBuffer = new Map(); // søketekst -> steder
let sokResultat = []; // [{ type, data }]
let stedMerke = null;

function lukkSok() { $('sokListe').hidden = true; $('sok').setAttribute('aria-expanded', 'false'); }

function visSokTreff() {
  const q = $('sok').value.trim();
  if (q.length < 2) { lukkSok(); sokResultat = []; return; }
  const vann = sokVann(tilstand.vann, q).map((d) => ({ type: 'vann', data: d }));
  const steder = (stedBuffer.get(q.toLowerCase()) || []).map((d) => ({ type: 'sted', data: d }));
  const tur = sokTur(turFeatures, q).map((d) => ({ type: 'tur', data: d }));
  const notater = sokNotater(tilstand.notater, q).map((d) => ({ type: 'notat', data: d }));
  sokResultat = [...vann, ...steder, ...tur, ...notater];
  const venter = q.length >= 3 && !stedBuffer.has(q.toLowerCase());
  const grupper = [
    ['Vann', vann, (p) => `<b>${esc(vannNavn(p))}</b><small>${esc([p.kommune, (p.arter || []).length ? `${p.arter.length} ${p.arter.length === 1 ? 'art' : 'arter'}` : null].filter(Boolean).join(' · '))}</small>`],
    ['Steder', steder, (s) => `<b>${esc(s.navn)}</b><small>${esc([s.type, s.kommune].filter(Boolean).join(' · '))}</small>`],
    ['Turmål og stier', tur, (t) => `<b>${esc(t.tittel)}</b><small>${esc(t.under)}</small>`],
    ['Notater', notater, (n) => `<b>${esc(notatOverskrift(n) || 'Notat')}</b><small>${esc(vannNavn(finn(n.vann)?.properties))}${n.tekst ? ' · ' + esc(n.tekst.slice(0, 60)) : ''}</small>`],
  ];
  let k = 0, html = '';
  for (const [tittel, liste, mal] of grupper) {
    if (!liste.length && !(tittel === 'Steder' && venter)) continue;
    html += `<div class="sok-gruppe">${tittel}</div>`;
    if (!liste.length) html += '<div class="sok-tom">Søker …</div>';
    for (const d of liste) html += `<button type="button" class="sok-treff" role="option" data-i="${k++}">${mal(d.data)}</button>`;
  }
  if (!html) html = '<div class="sok-tom">Ingen treff.</div>';
  $('sokListe').innerHTML = html;
  $('sokListe').hidden = false;
  $('sok').setAttribute('aria-expanded', 'true');
}

async function hentSteder(q) {
  const nokkel = q.toLowerCase();
  if (q.length < 3 || stedBuffer.has(nokkel)) return;
  stedKontroll?.abort();
  stedKontroll = new AbortController();
  try {
    const r = await fetch(stedUrl(q), { signal: stedKontroll.signal });
    if (!r.ok) throw new Error(String(r.status));
    stedBuffer.set(nokkel, stederFraSvar(await r.json(), tilstand.meta?.bbox || [7.0, 57.95, 8.5, 58.58]));
  } catch (err) {
    if (err.name === 'AbortError') return;
    stedBuffer.set(nokkel, []);
  }
  if ($('sok').value.trim().toLowerCase() === nokkel) visSokTreff();
}

async function velgTreff(t) {
  lukkSok();
  $('sok').value = ''; tilstand.sok = ''; tegn();
  $('sok').blur();
  if (t.type === 'vann') velg(t.data.id, true);
  else if (t.type === 'notat') velg(t.data.vann, true);
  else if (t.type === 'sted') {
    const ll = [t.data.lat, t.data.lon];
    kart.setView(ll, Math.max(kart.getZoom(), 14));
    if (stedMerke) kart.removeLayer(stedMerke);
    stedMerke = L.circleMarker(ll, { radius: 8, color: '#fff', weight: 2, fillColor: '#FFC857', fillOpacity: 1 })
      .bindPopup(`<b>${esc(t.data.navn)}</b><br>${esc([t.data.type, t.data.kommune].filter(Boolean).join(' · '))}<br><small>Kilde: Kartverket stedsnavn</small>`)
      .addTo(kart).openPopup();
  } else if (t.type === 'tur') {
    const { f } = t.data;
    const kat = f.properties.kat;
    if (turSkjult.has(kat)) { turSkjult.delete(kat); try { localStorage.setItem(TUR_SKJULT, JSON.stringify([...turSkjult])); } catch { /* */ } tegnTurValg(); }
    if ($('turBtn').getAttribute('aria-pressed') !== 'true') await settTur(true);
    if (kat === 'rute') kart.fitBounds(f._lag.getBounds(), { maxZoom: 15, padding: [40, 40] });
    else kart.setView([f.geometry.coordinates[1], f.geometry.coordinates[0]], Math.max(kart.getZoom(), 15));
    oppdaterTur();
    f._lag.openPopup();
  }
}

$('sok').addEventListener('input', (e) => {
  tilstand.sok = e.target.value;
  const q = e.target.value.trim();
  clearTimeout(sokTimer); sokTimer = setTimeout(() => { tegn(); visSokTreff(); }, 200);
  clearTimeout(stedTimer); stedTimer = setTimeout(() => hentSteder(q), 450);
  if (q.length >= 2 && !turFeatures.length) lastTur().then(() => visSokTreff());
});
$('sok').addEventListener('focus', () => { if ($('sok').value.trim().length >= 2) visSokTreff(); });
$('sok').addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { lukkSok(); return; }
  if (e.key !== 'Enter') return;
  e.preventDefault();
  if (sokResultat.length) velgTreff(sokResultat[0]);
});
$('sokListe').addEventListener('click', (e) => {
  const b = e.target.closest('.sok-treff');
  if (b) velgTreff(sokResultat[Number(b.dataset.i)]);
});
document.addEventListener('pointerdown', (e) => {
  if (!e.target.closest('#sokListe') && e.target !== $('sok')) lukkSok();
});
$('artValg').addEventListener('change', (e) => { tilstand.art = e.target.value; tegn(); });
$('notatFilter').addEventListener('click', (e) => {
  tilstand.bareNotater = !tilstand.bareNotater;
  e.currentTarget.setAttribute('aria-pressed', String(tilstand.bareNotater));
  tegn();
});

/* ---------- Kartlaget «Tur» ---------- */
const TUR_ZOOM = 13; // turmål vises fra denne zoomen, stier alltid
const TUR_VALG = 'fiskelykke.tur';
const TUR_SKJULT = 'fiskelykke.turSkjult2'; // v2: turstier er av som standard
const turLag = new Map(); // kategori ('rute', 'parkering', …) -> layerGroup
let turLastet = null;
let turFeatures = []; // for søk
let turSkjult = new Set();
try { turSkjult = new Set(JSON.parse(localStorage.getItem(TUR_SKJULT) || '["rute"]')); } catch { turSkjult = new Set(['rute']); }

function lagFor(kat) {
  if (!turLag.has(kat)) turLag.set(kat, L.layerGroup());
  return turLag.get(kat);
}

function tegnTurValg() {
  const kat = [...Object.keys(TURMAL), 'rute'].filter((k) => turLag.has(k)); // turstier sist
  $('turValg').innerHTML = kat.map((k) => {
    const n = turLag.get(k).getLayers().length;
    const [ikon, navn] = k === 'rute' ? ['🥾', 'Turstier'] : [TURMAL[k].ikon, TURMAL[k].navn];
    return `<button type="button" data-kat="${k}" aria-pressed="${!turSkjult.has(k)}" title="${esc(navn)} (${n})" aria-label="${esc(navn)}">${ikon}<span>${n}</span></button>`;
  }).join('');
}

$('turValg').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-kat]');
  if (!b) return;
  const k = b.dataset.kat;
  if (turSkjult.has(k)) turSkjult.delete(k); else turSkjult.add(k);
  b.setAttribute('aria-pressed', String(!turSkjult.has(k)));
  try { localStorage.setItem(TUR_SKJULT, JSON.stringify([...turSkjult])); } catch { /* privat modus */ }
  oppdaterTur();
});

async function lastTur() {
  if (!turLastet) {
    turLastet = hent(`data/tur.geojson?v=${VERSION}`).then((d) => {
      for (const f of d.features || []) {
        const p = f.properties;
        if (p.kat === 'rute') {
          f._lag = L.geoJSON(f, { style: { color: stiFarge(p.gradering), weight: 3.5, opacity: 0.9, dashArray: p.gradering ? null : '6 5' } })
            .bindPopup(turPopup(p)).addTo(lagFor('rute'));
        } else {
          const [lon, lat] = f.geometry.coordinates;
          const t = TURMAL[p.kat] || { ikon: '📍', navn: 'Turmål' };
          f._lag = L.marker([lat, lon], {
            icon: L.divIcon({ className: 'turmal-boks', html: `<div class="turmal">${t.ikon}</div>`, iconSize: [26, 26], iconAnchor: [13, 13] }),
            title: p.navn ? `${t.navn}: ${p.navn}` : t.navn, keyboard: false,
          }).bindPopup(turPopup(p)).addTo(lagFor(p.kat));
        }
      }
      const m = d.meta || {};
      if (m.laget) $('turInfo').textContent = `Sist oppdatert ${m.laget.slice(0, 10)}: ${m.turmal} turmål og ${m.ruter} stier.`;
      turFeatures = d.features || [];
      const grader = new Set((d.features || []).filter((f) => f.properties.kat === 'rute').map((f) => f.properties.gradering || ''));
      $('lgTur').innerHTML = [...Object.entries(GRADERING).filter(([g]) => grader.has(g)), ...(grader.has('') ? [['', IKKE_GRADERT]] : [])]
        .map(([, g]) => `<span><i class="lg lg-rute" style="border-top-color:${g.farge};border-top-style:${g === IKKE_GRADERT ? 'dashed' : 'solid'}"></i>${g.navn.replace(/ \(.*\)/, '')}</span>`).join('');
      tegnTurValg();
      return true;
    }).catch(() => { turLastet = null; return false; });
  }
  return turLastet;
}

function oppdaterTur() {
  const paa = $('turBtn').getAttribute('aria-pressed') === 'true';
  $('lgTur').hidden = !paa || turSkjult.has('rute');
  $('turValg').hidden = !paa || !turLag.size;
  const naer = kart.getZoom() >= TUR_ZOOM;
  for (const [k, lag] of turLag) {
    const vis = paa && !turSkjult.has(k) && (k === 'rute' || naer);
    if (vis) { if (!kart.hasLayer(lag)) kart.addLayer(lag); } else kart.removeLayer(lag);
  }
}
kart.on('zoomend', oppdaterTur);

async function settTur(paa) {
  $('turBtn').setAttribute('aria-pressed', String(paa));
  try { localStorage.setItem(TUR_VALG, paa ? '1' : ''); } catch { /* privat modus */ }
  if (paa) {
    $('status').textContent = 'Laster turmål …';
    const ok = await lastTur();
    $('status').textContent = ok ? (kart.getZoom() < TUR_ZOOM ? 'Zoom inn for å se turmålene' : '') : 'Turdataene er ikke klare ennå.';
    if (!ok) { $('turBtn').setAttribute('aria-pressed', 'false'); }
    else if (kart.getZoom() < TUR_ZOOM) setTimeout(() => { if ($('status').textContent.startsWith('Zoom inn')) $('status').textContent = ''; }, 3000);
  }
  oppdaterTur();
}
$('turBtn').addEventListener('click', () => settTur($('turBtn').getAttribute('aria-pressed') !== 'true'));

/* ---------- Posisjon ---------- */
let posMerke = null;
$('posBtn').addEventListener('click', () => {
  if (!navigator.geolocation) return;
  $('posBtn').classList.add('aktiv');
  navigator.geolocation.getCurrentPosition((p) => {
    const ll = [p.coords.latitude, p.coords.longitude];
    if (posMerke) posMerke.setLatLng(ll); else posMerke = L.circleMarker(ll, { radius: 7, color: '#fff', weight: 2, fillColor: '#5FD3A6', fillOpacity: 1 }).addTo(kart);
    kart.setView(ll, Math.max(kart.getZoom(), 13));
  }, () => { $('posBtn').classList.remove('aktiv'); $('status').textContent = 'Fikk ikke tak i posisjonen.'; }, { enableHighAccuracy: true, timeout: 15000 });
});

/* ---------- Oppstart ---------- */
async function hent(sti) {
  const r = await fetch(sti, { cache: 'no-cache' });
  if (!r.ok) throw new Error(`${sti}: ${r.status}`);
  return r.json();
}

async function start() {
  visEier();
  const [vann, notater, lenker, tips] = await Promise.allSettled([hent('data/vann.geojson'), hent('data/notater.json'), hent('data/inatur.json'), hent(`data/tips.json?v=${VERSION}`)]);
  if (tips.status === 'fulfilled') tilstand.tips = tips.value;
  if (notater.status === 'fulfilled') tilstand.notater = notater.value.notater || [];
  if (lenker.status === 'fulfilled') tilstand.lenker = lenker.value.lenker || {};
  if (vann.status !== 'fulfilled') {
    $('status').textContent = 'Vanndataene er ikke bygget ennå. Prøv igjen om litt.';
    return;
  }
  tilstand.vann = vann.value.features || [];
  tilstand.meta = vann.value.meta || null;
  if (tilstand.meta?.laget) $('dataInfo').textContent = `Sist oppdatert ${tilstand.meta.laget.slice(0, 10)}: ${tilstand.meta.antallVann} vann og ${tilstand.meta.antallFunn} fiskefunn.`;
  const arter = alleArter(tilstand.vann);
  $('artValg').insertAdjacentHTML('beforeend', arter.map((a) => `<option value="${esc(a.art)}">${esc(a.art)} (${a.vann})${ARTSREGLER[a.art]?.fredet ? ' – fredet' : ''}</option>`).join(''));
  $('artListe').innerHTML = arter.map((a) => `<option value="${esc(a.art.toLowerCase())}">`).join('');
  tegn();
  try { if (localStorage.getItem(TUR_VALG)) settTur(true); } catch { /* privat modus */ }
  const m = /vann=(\d+)/.exec(location.hash);
  if (m) velg(Number(m[1]), true);
}
start();
