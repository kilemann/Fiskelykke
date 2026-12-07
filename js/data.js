// Rene hjelpefunksjoner (ingen DOM), så de kan testes i Node.

export const MANEDER = ['januar', 'februar', 'mars', 'april', 'mai', 'juni', 'juli',
  'august', 'september', 'oktober', 'november', 'desember'];

export function norm(s) {
  return String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/ø/g, 'o').replace(/æ/g, 'ae').replace(/å/g, 'a');
}

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/** «2001–2019», «2019» eller «ukjent år». */
export function aarSpenn(fra, til) {
  if (fra == null && til == null) return 'ukjent år';
  if (fra == null || til == null || fra === til) return String(fra ?? til);
  return `${fra}–${til}`;
}

export function funnTekst(n) {
  return n === 1 ? '1 funn' : `${n} funn`;
}

/** Areal i km² som tekst: små vann i dekar, store i km². */
export function arealTekst(km2) {
  if (km2 == null) return '–';
  if (km2 < 1) return `${Math.round(km2 * 1000)} daa`;
  return `${km2.toLocaleString('nb-NO', { maximumFractionDigits: 1 })} km²`;
}

/** Visningsnavn for et vann. */
export function vannNavn(p) {
  return p?.navn || `Navnløst vann (${p?.id ?? '?'})`;
}

/** Alle arter i datasettet, med antall vann, sortert etter flest vann. */
export function alleArter(features) {
  const teller = new Map();
  for (const f of features) for (const a of f.properties.arter || []) teller.set(a.art, (teller.get(a.art) || 0) + 1);
  return [...teller].map(([art, vann]) => ({ art, vann })).sort((a, b) => b.vann - a.vann || a.art.localeCompare(b.art, 'nb'));
}

/** Notater for ett vann, nyeste først. */
export function notaterFor(notater, id) {
  return (notater || []).filter((n) => String(n.vann) === String(id))
    .sort((a, b) => String(b.dato || '').localeCompare(String(a.dato || '')) || String(b.laget || '').localeCompare(String(a.laget || '')));
}

/** Filtrerer vann på art, navnesøk og «bare med notater». */
export function filtrer(features, { art = '', sok = '', bareNotater = false, notater = [] } = {}) {
  const q = norm(sok.trim());
  const medNotat = bareNotater ? new Set(notater.map((n) => String(n.vann))) : null;
  return features.filter((f) => {
    const p = f.properties;
    if (art && !(p.arter || []).some((a) => a.art === art)) return false;
    if (q && !norm(`${p.navn || ''} ${p.kommune || ''}`).includes(q)) return false;
    if (medNotat && !medNotat.has(String(p.id))) return false;
    return true;
  });
}

/** «2027-06» → «juni 2027». */
export function maanedTekst(ym) {
  const m = /^(\d{4})-(\d{2})$/.exec(ym || '');
  if (!m) return '';
  const i = Number(m[2]) - 1;
  return i >= 0 && i < 12 ? `${MANEDER[i]} ${m[1]}` : '';
}

/** Overskrift for et notat: «Abbor · mark · juni 2027». */
export function notatOverskrift(n) {
  const art = n.art ? n.art[0].toUpperCase() + n.art.slice(1) : '';
  return [art, n.agn, maanedTekst(n.dato)].filter(Boolean).join(' · ');
}

/** Lager et gyldig notat fra skjemaet, eller kaster med en norsk feilmelding. */
export function lagNotat({ vann, art = '', agn = '', dato = '', tekst = '' }, naa = new Date(), id = null) {
  if (vann == null || vann === '') throw new Error('Mangler vann.');
  const n = {
    id: id || `${naa.getTime().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    vann: Number(vann),
    art: art.trim().slice(0, 40),
    agn: agn.trim().slice(0, 40),
    dato: /^\d{4}-\d{2}$/.test(dato) ? dato : '',
    tekst: tekst.trim().slice(0, 1000),
    laget: naa.toISOString(),
  };
  if (!n.art && !n.agn && !n.tekst) throw new Error('Skriv noe i notatet først.');
  return n;
}

/** iNatur-lenke: egen lagret lenke, ellers et søk etter vannets navn. */
export function inaturLenke(p, lenker = {}) {
  const egen = lenker[String(p.id)];
  if (egen) return { url: egen, egen: true };
  const q = `site:inatur.no fiskekort "${p.navn || ''}" ${p.kommune || ''}`.trim();
  return { url: `https://www.google.com/search?q=${encodeURIComponent(q)}`, egen: false };
}

export function erInaturUrl(u) {
  try {
    const url = new URL(u);
    return url.protocol === 'https:' && /(^|\.)inatur\.no$/.test(url.hostname);
  } catch { return false; }
}

/** UTF-8-trygg base64 (GitHub-API-et bruker base64 for filinnhold). */
export function tilBase64(tekst) {
  const bytes = new TextEncoder().encode(tekst);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

export function fraBase64(b64) {
  const s = atob(String(b64).replace(/\s/g, ''));
  return new TextDecoder().decode(Uint8Array.from(s, (c) => c.charCodeAt(0)));
}

function iRing(x, y, ring) {
  let inne = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inne = !inne;
  }
  return inne;
}

function polygonerAv(g) {
  return g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
}

export function punktIGeom(x, y, g) {
  return polygonerAv(g).some((p) => p.length && iRing(x, y, p[0]) && !p.slice(1).some((h) => iRing(x, y, h)));
}

/**
 * Et punkt som garantert ligger på vannet (ikke på land eller en øy), til fiskemerket.
 * Prøver flere vannrette linjer gjennom vannet og tar midten av det lengste vannstykket.
 * Gir [bredde, lengde].
 */
export function punktIVann(g) {
  const [[y0, x0], [y1, x1]] = bboxForGeom(g);
  const ringer = polygonerAv(g).flat();
  let best = null, bestLengde = -1;
  const N = 9;
  for (let k = 1; k <= N; k++) {
    const y = y0 + ((y1 - y0) * k) / (N + 1);
    const xs = [];
    for (const ring of ringer) {
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [xi, yi] = ring[i], [xj, yj] = ring[j];
        if ((yi > y) !== (yj > y)) xs.push(((xj - xi) * (y - yi)) / (yj - yi) + xi);
      }
    }
    xs.sort((a, b) => a - b);
    for (let i = 0; i + 1 < xs.length; i += 2) {
      const l = xs[i + 1] - xs[i], m = (xs[i] + xs[i + 1]) / 2;
      // Vekt mot midten av vannet i nord–sør, så merket ikke havner helt i kanten
      const vekt = l * (1 - Math.abs(k - (N + 1) / 2) / (N + 1));
      if (vekt > bestLengde && punktIGeom(m, y, g)) { best = [y, m]; bestLengde = vekt; }
    }
  }
  return best || [(y0 + y1) / 2, (x0 + x1) / 2];
}

/** Arealsentrum (grovt: midt i bbox) for å zoome til et vann. */
export function bboxForGeom(g) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const walk = (c) => {
    if (typeof c[0] === 'number') { x0 = Math.min(x0, c[0]); x1 = Math.max(x1, c[0]); y0 = Math.min(y0, c[1]); y1 = Math.max(y1, c[1]); } else c.forEach(walk);
  };
  walk(g.coordinates);
  return [[y0, x0], [y1, x1]];
}

/* ---------- Kartlaget «Tur» ---------- */
export const TURMAL = {
  parkering: { ikon: '🅿️', navn: 'Parkering' },
  gapahuk: { ikon: '🛖', navn: 'Gapahuk' },
  bal: { ikon: '🔥', navn: 'Bålplass' },
  utsikt: { ikon: '🔭', navn: 'Utsiktspunkt' },
  bad: { ikon: '🏊', navn: 'Badeplass' },
  hytte: { ikon: '🏠', navn: 'Hytte' },
  rasteplass: { ikon: '🪑', navn: 'Rasteplass' },
  toalett: { ikon: '🚻', navn: 'Toalett' },
  teltplass: { ikon: '⛺', navn: 'Teltplass' },
  servering: { ikon: '☕', navn: 'Servering' },
  brygge: { ikon: '⚓', navn: 'Brygge' },
  topp: { ikon: '⛰️', navn: 'Topp' },
};

/** Turstier fargelegges etter gradering (Merkehåndboka). Ikke gradert = oransje. */
export const GRADERING = {
  G: { farge: '#2E9E4F', navn: 'Enkel (grønn)' },
  B: { farge: '#2F6FD6', navn: 'Middels (blå)' },
  R: { farge: '#E2574C', navn: 'Krevende (rød)' },
  S: { farge: '#1A1A1A', navn: 'Ekspert (svart)' },
};
export const IKKE_GRADERT = { farge: '#F28C28', navn: 'Ikke gradert' };
export const stiFarge = (g) => (GRADERING[g] || IKKE_GRADERT).farge;

/** Avstand til vannet som tekst: «ved vannet», «350 m fra Lonevann». */
export function avstandTekst(m, vannNavn) {
  const hvor = vannNavn || 'vannet';
  if (m == null) return '';
  if (m < 30) return `ved ${hvor}`;
  return `${m >= 1000 ? (m / 1000).toLocaleString('nb-NO', { maximumFractionDigits: 1 }) + ' km' : m + ' m'} fra ${hvor}`;
}

/** Innhold i boblen når du trykker på et turmål eller en rute (HTML, alt escapet). */
export function turPopup(p) {
  if (p.kat === 'rute') {
    // Turrutebasen: «Ukjent» er ikke et navn, «F_20160129_02» er et internt løpenummer, merking er ofte bare «JA»
    const navn = p.navn && !/^ukjent$/i.test(p.navn.trim()) ? p.navn : null;
    const nr = p.nr && !/^F_\d/.test(p.nr) ? p.nr : null;
    const merket = /^(ja|j|true)$/i.test(String(p.merking ?? '').trim());
    const tittel = navn || (nr ? `Rute ${nr}` : merket ? 'Merket tursti' : 'Tursti');
    const merking = merket ? 'Merket sti' : p.merking && !/^(nei|n|false)$/i.test(p.merking) ? `Merking: ${p.merking}` : null;
    const grad = GRADERING[p.gradering];
    const linjer = [nr && navn ? `Rute ${nr}` : null, merking, grad ? `Gradering: ${grad.navn}` : null].filter(Boolean);
    return `<b>🥾 ${esc(tittel)}</b>${linjer.map((l) => `<br>${esc(l)}`).join('')}<br><small>Kilde: ${esc(p.kilde)}</small>`;
  }
  const t = TURMAL[p.kat] || { ikon: '📍', navn: 'Turmål' };
  const navn = p.navn && p.navn !== t.navn ? `<br>${esc(p.navn)}` : '';
  return `<b>${t.ikon} ${esc(t.navn)}</b>${navn}<br>${esc(avstandTekst(p.m, p.vannNavn))}<br><small>Kilde: ${esc(p.kilde)}</small>`;
}

/* ---------- Fiskeregler ---------- */
export const REGLER_URL = 'https://www.statsforvalteren.no/agder/miljo-og-klima/fiskeforvaltning/tema/innlandsfiske/';
/** Arter med særregler: vises som merke i artslista og i artsvalget. */
export const ARTSREGLER = {
  'Ål': { kort: 'Fredet', tekst: 'Fredet – ikke lov å fiske', fredet: true },
  'Laks': { kort: 'Egne regler', tekst: 'Egne regler for laks og sjøørret', fredet: false },
};

/** Særregler for dette vannet (ål, laks). Tom liste = ingen regelboks; generelle regler står under (i). */
export function reglerFor(arter = []) {
  const har = (art) => arter.some((a) => a.art === art);
  return [
    har('Ål') ? '<b>Ål er fredet</b>: alt fiske etter ål er forbudt.' : null,
    har('Laks') ? 'Laks og sjøørret har egne regler.' : null,
  ].filter(Boolean);
}

/* ---------- Vær (Open-Meteo, MET Norway-modeller) ---------- */
export function vaerUrl(lat, lon) {
  const q = new URLSearchParams({
    latitude: lat.toFixed(4), longitude: lon.toFixed(4), models: 'metno_seamless',
    hourly: 'temperature_2m,precipitation,weather_code,wind_speed_10m,wind_gusts_10m,wind_direction_10m,pressure_msl',
    daily: 'sunrise,sunset', timezone: 'Europe/Oslo', wind_speed_unit: 'ms', forecast_days: '2',
  });
  return `https://api.open-meteo.com/v1/forecast?${q}`;
}

/** WMO-værkode → [ikon, tekst]. */
export function vaerKode(k) {
  if (k === 0) return ['☀️', 'Klart'];
  if (k === 1 || k === 2) return ['🌤️', 'Lettskyet'];
  if (k === 3) return ['☁️', 'Overskyet'];
  if (k === 45 || k === 48) return ['🌫️', 'Tåke'];
  if (k >= 51 && k <= 57) return ['🌦️', 'Yr'];
  if ((k >= 61 && k <= 67) || (k >= 80 && k <= 82)) return ['🌧️', 'Regn'];
  if ((k >= 71 && k <= 77) || k === 85 || k === 86) return ['🌨️', 'Snø'];
  if (k >= 95) return ['⛈️', 'Torden'];
  return ['🌡️', ''];
}

/** Vindretning (grader, hvor vinden kommer fra) → «SV». */
export function vindFra(grader) {
  if (grader == null) return '';
  return ['N', 'NØ', 'Ø', 'SØ', 'S', 'SV', 'V', 'NV'][Math.round(((grader % 360) + 360) % 360 / 45) % 8];
}

/**
 * Gjør Open-Meteo-svaret om til det appen viser. Tider er lokal tid (timezone=Europe/Oslo),
 * «naa» sammenlignes som tekst «YYYY-MM-DDTHH:00».
 */
export function vaerOppsummering(j, naaLokal) {
  const h = j?.hourly;
  if (!h?.time?.length) return null;
  const time = naaLokal.slice(0, 13) + ':00';
  let i = h.time.findIndex((t) => t >= time);
  if (i < 0) i = h.time.length - 1;
  const rad = (k) => ({
    tid: h.time[k].slice(11, 16),
    temp: h.temperature_2m?.[k], nedbor: h.precipitation?.[k], kode: h.weather_code?.[k],
    vind: h.wind_speed_10m?.[k], kast: h.wind_gusts_10m?.[k], fra: h.wind_direction_10m?.[k],
  });
  const timer = [];
  for (let k = i + 3; k < h.time.length && timer.length < 4; k += 3) timer.push(rad(k));
  const p0 = h.pressure_msl?.[i], p3 = h.pressure_msl?.[Math.min(i + 3, h.time.length - 1)];
  let trend = '';
  if (p0 != null && p3 != null) trend = p3 - p0 >= 1 ? 'stigende' : p0 - p3 >= 1 ? 'fallende' : 'stabilt';
  const dag = naaLokal.slice(0, 10);
  const di = j.daily?.time?.indexOf(dag) ?? -1;
  return {
    naa: rad(i), timer,
    trykk: p0 != null ? { hpa: Math.round(p0), trend } : null,
    sol: di >= 0 ? { opp: j.daily.sunrise?.[di]?.slice(11, 16), ned: j.daily.sunset?.[di]?.slice(11, 16) } : null,
  };
}

/** Lokal tid i Norge som «YYYY-MM-DDTHH:MM». */
export function lokalTidOslo(d = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Europe/Oslo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false,
  }).formatToParts(d).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour === '24' ? '00' : p.hour}:${p.minute}`;
}

/* ---------- Søk: vann, steder, turmål, notater ---------- */
export const STEDSNAVN_API = 'https://api.kartverket.no/stedsnavn/v1/navn';

export function stedUrl(q) {
  const p = new URLSearchParams({ sok: q.trim(), fuzzy: 'true', utkoordsys: '4258', treffPerSide: '50', side: '1' });
  return `${STEDSNAVN_API}?${p}`;
}

/** Steder fra Kartverkets svar, bare innenfor området [vest, sør, øst, nord]. */
export function stederFraSvar(j, bbox, maks = 6) {
  const [x0, y0, x1, y1] = bbox;
  const sett = new Set();
  const ut = [];
  for (const n of j?.navn || []) {
    const lat = n.representasjonspunkt?.nord, lon = n.representasjonspunkt?.['øst'];
    if (lat == null || lon == null || lon < x0 || lon > x1 || lat < y0 || lat > y1) continue;
    const navn = n['skrivemåte'];
    const kommune = n.kommuner?.[0]?.kommunenavn || '';
    const nokkel = `${navn}|${n.navneobjekttype}|${Math.round(lat * 100)}|${Math.round(lon * 100)}`;
    if (!navn || sett.has(nokkel)) continue;
    sett.add(nokkel);
    ut.push({ navn, type: n.navneobjekttype || '', kommune, lat, lon });
    if (ut.length >= maks) break;
  }
  return ut;
}

/** Rangering: starter med søket > nytt ord starter med søket > inneholder. */
function treffRang(tekst, q) {
  const t = norm(tekst);
  if (t.startsWith(q)) return 0;
  if (t.includes(' ' + q) || t.includes('-' + q)) return 1;
  return t.includes(q) ? 2 : -1;
}

export function sokVann(features, sok, maks = 8) {
  const q = norm(sok.trim());
  if (q.length < 2) return [];
  return features
    .map((f) => ({ f, r: Math.min(...[treffRang(f.properties.navn || '', q), treffRang(f.properties.kommune || '', q) >= 0 ? 3 : -1].filter((x) => x >= 0).concat(9)) }))
    .filter((x) => x.r < 9)
    .sort((a, b) => a.r - b.r || (b.f.properties.areal || 0) - (a.f.properties.areal || 0))
    .slice(0, maks)
    .map(({ f }) => f.properties);
}

/** Navngitte turmål og stier. Gir { f, tittel, under } der f er GeoJSON-objektet. */
export function sokTur(features, sok, maks = 6) {
  const q = norm(sok.trim());
  if (q.length < 2) return [];
  const ut = [];
  for (const f of features) {
    const p = f.properties;
    const navn = p.kat === 'rute' ? (p.navn && !/^ukjent$/i.test(p.navn) ? p.navn : null) : p.navn;
    if (!navn) continue;
    const r = treffRang(navn, q);
    if (r < 0) continue;
    const type = p.kat === 'rute' ? '🥾 Tursti' : `${TURMAL[p.kat]?.ikon || '📍'} ${TURMAL[p.kat]?.navn || 'Turmål'}`;
    ut.push({ f, r, tittel: navn, under: p.kat === 'rute' ? type : `${type} · ${avstandTekst(p.m, p.vannNavn)}` });
  }
  // Samme sti er ofte delt i mange biter: vis hvert navn én gang
  const sett = new Set();
  return ut.sort((a, b) => a.r - b.r || a.tittel.localeCompare(b.tittel, 'nb'))
    .filter((x) => { const k = `${x.tittel}|${x.under}`; if (sett.has(k)) return false; sett.add(k); return true; })
    .slice(0, maks);
}

/** Notater som inneholder søket (art, agn eller tekst). */
export function sokNotater(notater, sok, maks = 6) {
  const q = norm(sok.trim());
  if (q.length < 2) return [];
  return (notater || []).filter((n) => norm(`${n.art} ${n.agn} ${n.tekst}`).includes(q))
    .sort((a, b) => String(b.dato || '').localeCompare(String(a.dato || '')))
    .slice(0, maks);
}

/* ---------- Fisketips ---------- */
const TIPS_DELER = [['hvor', 'Hvor i vannet'], ['aar', 'Når på året'], ['dogn', 'Når på døgnet'], ['agn', 'Agn og sluk'], ['utstyr', 'Utstyr'], ['ekstra', 'Lurt å vite']];

/** HTML for tipsene til én art (alt escapet). Tom streng hvis arten ikke har tips. */
export function tipsHtml(t) {
  if (!t) return '';
  const liste = (a) => `<ul>${(a || []).map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`;
  if (t.niva === 'detaljert') {
    return TIPS_DELER.filter(([k]) => t[k]?.length).map(([k, tittel]) => `<h4>${tittel}</h4>${liste(t[k])}`).join('')
      + '<p class="tips-merk">Generelle tips. Sjekk alltid reglene på fiskekortet.</p>';
  }
  return `<p>${esc(t.beskrivelse || '')}</p>${liste(t.tips)}<p class="tips-merk">Generelle tips. Sjekk alltid reglene på fiskekortet.</p>`;
}
