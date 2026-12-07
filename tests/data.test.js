import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  norm, esc, aarSpenn, arealTekst, vannNavn, alleArter, notaterFor, filtrer, maanedTekst,
  notatOverskrift, lagNotat, inaturLenke, erInaturUrl, tilBase64, fraBase64, bboxForGeom,
} from '../js/data.js';
import { oppdaterJson } from '../js/github.js';

const v = (id, navn, arter = [], kommune = 'Kristiansand') => ({
  type: 'Feature', geometry: { type: 'Polygon', coordinates: [[[8, 58], [8.1, 58], [8.1, 58.2], [8, 58]]] },
  properties: { id, navn, kommune, arter },
});
const VANN = [
  v(1, 'Store Råvatn', [{ art: 'Abbor', n: 3 }, { art: 'Ørret', n: 1 }]),
  v(2, 'Lille Øyvatn', [{ art: 'Ørret', n: 2 }], 'Vennesla'),
  v(3, null, []),
];

test('norm: små bokstaver, uten aksenter og med æøå forenklet', () => {
  assert.equal(norm('Store RÅVATN'), 'store ravatn');
  assert.equal(norm('Øyvatn Ærlig é'), 'oyvatn aerlig e');
});

test('esc gjør farlige tegn ufarlige', () => {
  assert.equal(esc('<b>"x"&\'</b>'), '&lt;b&gt;&quot;x&quot;&amp;&#39;&lt;/b&gt;');
});

test('årsspenn og areal som tekst', () => {
  assert.equal(aarSpenn(2001, 2019), '2001–2019');
  assert.equal(aarSpenn(2019, 2019), '2019');
  assert.equal(aarSpenn(null, 2019), '2019');
  assert.equal(aarSpenn(null, null), 'ukjent år');
  assert.equal(arealTekst(0.25), '250 daa');
  assert.equal(arealTekst(null), '–');
  assert.match(arealTekst(3.25), /^3,3 km²$/);
});

test('navnløse vann får et forståelig navn', () => {
  assert.equal(vannNavn({ id: 3, navn: null }), 'Navnløst vann (3)');
  assert.equal(vannNavn({ id: 1, navn: 'Tjenna' }), 'Tjenna');
});

test('alleArter teller vann per art, flest først', () => {
  assert.deepEqual(alleArter(VANN), [{ art: 'Ørret', vann: 2 }, { art: 'Abbor', vann: 1 }]);
});

test('filtrer på art, søk (med æøå) og bare notater', () => {
  const ids = (l) => l.map((f) => f.properties.id);
  assert.deepEqual(ids(filtrer(VANN, { art: 'Abbor' })), [1]);
  assert.deepEqual(ids(filtrer(VANN, { sok: 'oyvatn' })), [2]);
  assert.deepEqual(ids(filtrer(VANN, { sok: 'venn' })), [2]);
  assert.deepEqual(ids(filtrer(VANN, { bareNotater: true, notater: [{ vann: 3 }] })), [3]);
  assert.deepEqual(ids(filtrer(VANN, {})), [1, 2, 3]);
});

test('notater for et vann, nyeste fisketur først', () => {
  const n = [{ id: 'a', vann: 1, dato: '2026-05' }, { id: 'b', vann: 2, dato: '2027-01' }, { id: 'c', vann: 1, dato: '2027-06' }, { id: 'd', vann: '1', dato: '' }];
  assert.deepEqual(notaterFor(n, 1).map((x) => x.id), ['c', 'a', 'd']);
});

test('notatoverskrift: «Abbor · mark · juni 2027»', () => {
  assert.equal(maanedTekst('2027-06'), 'juni 2027');
  assert.equal(maanedTekst('2027-13'), '');
  assert.equal(notatOverskrift({ art: 'abbor', agn: 'mark', dato: '2027-06' }), 'Abbor · mark · juni 2027');
  assert.equal(notatOverskrift({ tekst: 'bare tekst' }), '');
});

test('lagNotat lager gyldig notat og avviser tomme', () => {
  const naa = new Date('2026-12-04T20:00:00Z');
  const n = lagNotat({ vann: '12', art: ' abbor ', agn: 'mark', dato: '2027-06', tekst: '' }, naa, 'x1');
  assert.deepEqual(n, { id: 'x1', vann: 12, art: 'abbor', agn: 'mark', dato: '2027-06', tekst: '', laget: '2026-12-04T20:00:00.000Z' });
  assert.equal(lagNotat({ vann: 1, tekst: 'hei', dato: 'juni' }, naa).dato, '');
  assert.throws(() => lagNotat({ vann: 1 }, naa), /Skriv noe/);
  assert.throws(() => lagNotat({ vann: null, tekst: 'x' }, naa), /Mangler vann/);
});

test('iNatur: egen lenke brukes, ellers søk', () => {
  assert.deepEqual(inaturLenke({ id: 1, navn: 'X' }, { 1: 'https://www.inatur.no/fiske/123' }), { url: 'https://www.inatur.no/fiske/123', egen: true });
  const s = inaturLenke({ id: 2, navn: 'Lille Øyvatn', kommune: 'Vennesla' }, {});
  assert.equal(s.egen, false);
  assert.match(decodeURIComponent(s.url), /site:inatur\.no fiskekort "Lille Øyvatn" Vennesla/);
  assert.ok(erInaturUrl('https://www.inatur.no/fiske/123'));
  assert.ok(erInaturUrl('https://inatur.no/x'));
  assert.ok(!erInaturUrl('http://www.inatur.no/x'));
  assert.ok(!erInaturUrl('https://inatur.no.evil.com/x'));
  assert.ok(!erInaturUrl('javascript:alert(1)'));
});

test('base64 tåler æøå og emoji begge veier', () => {
  const t = '{"tekst":"Ørret på flue i Råvatn 🎣"}';
  assert.equal(fraBase64(tilBase64(t)), t);
  assert.equal(fraBase64(Buffer.from(t).toString('base64').replace(/(.{20})/g, '$1\n')), t);
});

test('bbox for polygon gir [[sør,vest],[nord,øst]]', () => {
  assert.deepEqual(bboxForGeom(VANN[0].geometry), [[58, 8], [58.2, 8.1]]);
});

test('oppdaterJson leser fersk fil, endrer og skriver med sha; prøver igjen ved konflikt', async () => {
  let fil = { notater: [{ id: 'a' }] }, sha = 's1', puts = 0;
  const svar = (status, body) => ({ ok: status < 300, status, json: async () => body });
  const f = async (url, opt = {}) => {
    if (!opt.method) return svar(200, { content: Buffer.from(JSON.stringify(fil)).toString('base64'), sha });
    const body = JSON.parse(opt.body);
    puts++;
    if (puts === 1) { fil = { notater: [...fil.notater, { id: 'annen' }] }; sha = 's2'; return svar(409, {}); }
    assert.equal(body.sha, 's2');
    fil = JSON.parse(Buffer.from(body.content, 'base64').toString());
    return svar(200, {});
  };
  const ny = await oppdaterJson('t', 'data/notater.json', (d) => ({ notater: [...d.notater, { id: 'b' }] }), 'm', f);
  assert.deepEqual(ny.notater.map((n) => n.id), ['a', 'annen', 'b']);
  assert.deepEqual(fil.notater.map((n) => n.id), ['a', 'annen', 'b']);
});

test('oppdaterJson gir norsk feilmelding ved ugyldig nøkkel', async () => {
  const f = async () => ({ ok: false, status: 401, json: async () => ({}) });
  await assert.rejects(oppdaterJson('t', 'x.json', (d) => d, 'm', f), /ugyldig eller utløpt/);
});

test('punktIVann havner på vannet, også i C-formet vann og rundt en øy midt i', async () => {
  const { punktIVann, punktIGeom } = await import('../js/data.js');
  // C-form: åpningen mot øst, midten av bbox er land
  const c = { type: 'Polygon', coordinates: [[[0, 0], [10, 0], [10, 2], [2, 2], [2, 8], [10, 8], [10, 10], [0, 10], [0, 0]]] };
  const [y, x] = punktIVann(c);
  assert.ok(punktIGeom(x, y, c), `C: ${x},${y}`);
  // Firkant med øy midt i
  const oy = { type: 'Polygon', coordinates: [[[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]], [[3, 3], [7, 3], [7, 7], [3, 7], [3, 3]]] };
  const [y2, x2] = punktIVann(oy);
  assert.ok(punktIGeom(x2, y2, oy) && !(x2 > 3 && x2 < 7 && y2 > 3 && y2 < 7), `øy: ${x2},${y2}`);
  // MultiPolygon
  const m = { type: 'MultiPolygon', coordinates: [[[[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]]], [[[5, 5], [9, 5], [9, 9], [5, 9], [5, 5]]]] };
  const [y3, x3] = punktIVann(m);
  assert.ok(punktIGeom(x3, y3, m));
});

test('turmål: avstandstekst og boble med escapet innhold', async () => {
  const { avstandTekst, turPopup, TURMAL } = await import('../js/data.js');
  assert.equal(avstandTekst(0, 'Lonevann'), 'ved Lonevann');
  assert.equal(avstandTekst(350, 'Lonevann'), '350 m fra Lonevann');
  assert.equal(avstandTekst(1000, null), '1 km fra vannet');
  const h = turPopup({ kat: 'gapahuk', navn: '<Lonehuken>', m: 120, vannNavn: 'Lonevann', kilde: 'OpenStreetMap' });
  assert.match(h, /🛖 Gapahuk/);
  assert.match(h, /&lt;Lonehuken&gt;/);
  assert.match(h, /120 m fra Lonevann/);
  assert.match(turPopup({ kat: 'rute', navn: null, nr: '12', kilde: 'Turrutebasen' }), /Rute 12/);
  assert.match(turPopup({ kat: 'rute', navn: 'Lonevannsløypa', nr: '12', merking: 'Rød T', kilde: 'Turrutebasen' }), /Lonevannsløypa<\/b><br>Rute 12<br>Merking: Rød T/);
  const ukjent = turPopup({ kat: 'rute', navn: 'Ukjent', nr: 'F_20180618', merking: 'JA', kilde: 'Turrutebasen' });
  assert.match(ukjent, /Merket tursti<\/b><br>Merket sti/);
  assert.ok(!/Ukjent|F_2018|JA/.test(ukjent));
  for (const k of ['parkering', 'gapahuk', 'bal', 'utsikt', 'bad', 'hytte', 'rasteplass', 'toalett', 'teltplass', 'servering', 'brygge', 'topp']) assert.ok(TURMAL[k], k);
});

test('artsregler: ål er fredet, laks har egne regler', async () => {
  const { ARTSREGLER, REGLER_URL } = await import('../js/data.js');
  assert.equal(ARTSREGLER['Ål'].fredet, true);
  assert.match(ARTSREGLER['Ål'].tekst, /ikke lov å fiske/);
  assert.equal(ARTSREGLER['Abbor'], undefined);
  assert.match(REGLER_URL, /^https:\/\/www\.statsforvalteren\.no\/agder\//);
});

test('vær: URL, koder, vindretning og oppsummering', async () => {
  const { vaerUrl, vaerKode, vindFra, vaerOppsummering, lokalTidOslo } = await import('../js/data.js');
  const u = new URL(vaerUrl(58.123456, 8.0));
  assert.equal(u.searchParams.get('latitude'), '58.1235');
  assert.equal(u.searchParams.get('models'), 'metno_seamless');
  assert.equal(u.searchParams.get('wind_speed_unit'), 'ms');
  assert.deepEqual(vaerKode(0), ['☀️', 'Klart']);
  assert.equal(vaerKode(63)[1], 'Regn');
  assert.equal(vaerKode(81)[1], 'Regn');
  assert.equal(vindFra(225), 'SV');
  assert.equal(vindFra(359), 'N');
  assert.equal(vindFra(null), '');
  const tider = Array.from({ length: 24 }, (_, k) => `2026-12-07T${String(k).padStart(2, '0')}:00`);
  const j = {
    hourly: {
      time: tider, temperature_2m: tider.map((_, k) => k), precipitation: tider.map(() => 0.2),
      weather_code: tider.map(() => 3), wind_speed_10m: tider.map(() => 4), wind_gusts_10m: tider.map(() => 9),
      wind_direction_10m: tider.map(() => 200), pressure_msl: tider.map((_, k) => 1000 + k * 0.5),
    },
    daily: { time: ['2026-12-07'], sunrise: ['2026-12-07T09:12'], sunset: ['2026-12-07T15:31'] },
  };
  const v = vaerOppsummering(j, '2026-12-07T10:41');
  assert.equal(v.naa.tid, '10:00');
  assert.equal(v.naa.temp, 10);
  assert.deepEqual(v.timer.map((t) => t.tid), ['13:00', '16:00', '19:00', '22:00']);
  assert.deepEqual(v.trykk, { hpa: 1005, trend: 'stigende' });
  assert.deepEqual(v.sol, { opp: '09:12', ned: '15:31' });
  assert.equal(vaerOppsummering({}, '2026-12-07T10:00'), null);
  assert.equal(lokalTidOslo(new Date('2026-07-01T10:30:00Z')), '2026-07-01T12:30');
  assert.equal(lokalTidOslo(new Date('2026-12-07T23:30:00Z')), '2026-12-08T00:30');
});

test('fiskeregler per vann: ål og laks bare når de er registrert', async () => {
  const { reglerFor } = await import('../js/data.js');
  assert.deepEqual(reglerFor([{ art: 'Abbor' }]), []);
  const r = reglerFor([{ art: 'Ål' }, { art: 'Laks' }]);
  assert.equal(r.length, 2);
  assert.match(r[0], /Ål er fredet/);
  assert.match(r[1], /Laks og sjøørret/);
  assert.deepEqual(reglerFor(), []);
});

test('turstier: farge og tekst etter gradering', async () => {
  const { stiFarge, turPopup, GRADERING, IKKE_GRADERT } = await import('../js/data.js');
  assert.equal(stiFarge('B'), GRADERING.B.farge);
  assert.equal(stiFarge(null), IKKE_GRADERT.farge);
  assert.equal(stiFarge('I'), IKKE_GRADERT.farge);
  assert.match(turPopup({ kat: 'rute', navn: 'Lonevannsløypa', gradering: 'R', kilde: 'Turrutebasen' }), /Gradering: Krevende \(rød\)/);
  assert.ok(!/Gradering/.test(turPopup({ kat: 'rute', navn: 'X', kilde: 'Turrutebasen' })));
});

test('søk: vann, steder, turmål og notater', async () => {
  const { sokVann, sokTur, sokNotater, stederFraSvar, stedUrl } = await import('../js/data.js');
  const vann = [
    { properties: { id: 1, navn: 'Store Råvatn', kommune: 'Kristiansand', areal: 0.5 } },
    { properties: { id: 2, navn: 'Råvasstjønna', kommune: 'Vennesla', areal: 0.1 } },
    { properties: { id: 3, navn: 'Lonevann', kommune: 'Vennesla', areal: 0.3 } },
  ];
  assert.deepEqual(sokVann(vann, 'rav').map((p) => p.id), [2, 1]);         // starter med > nytt ord
  assert.deepEqual(sokVann(vann, 'venne').map((p) => p.id), [3, 2]);      // kommune, størst først
  assert.deepEqual(sokVann(vann, 'r'), []);                                // minst 2 tegn

  const tur = [
    { properties: { kat: 'gapahuk', navn: 'Bikjebu dagsturhytte', m: 180, vannNavn: 'Hemmesvann' } },
    { properties: { kat: 'rute', navn: 'Kongeveien' } },
    { properties: { kat: 'rute', navn: 'Kongeveien' } },
    { properties: { kat: 'rute', navn: 'Ukjent' } },
    { properties: { kat: 'parkering', navn: null } },
  ];
  const t = sokTur(tur, 'bikje');
  assert.equal(t.length, 1);
  assert.match(t[0].under, /Gapahuk · 180 m fra Hemmesvann/);
  assert.equal(sokTur(tur, 'kongev').length, 1);                          // stibiter slås sammen
  assert.equal(sokTur(tur, 'ukjent').length, 0);

  const notater = [{ vann: 3, art: 'abbor', agn: 'spinner', tekst: '', dato: '2027-06' }, { vann: 1, art: 'ørret', agn: 'flue', tekst: 'Ved utløpet', dato: '2027-07' }];
  assert.deepEqual(sokNotater(notater, 'spinn').map((n) => n.vann), [3]);
  assert.deepEqual(sokNotater(notater, 'utlop').map((n) => n.vann), [1]);  // uten ø

  const svar = { navn: [
    { 'skrivemåte': 'Kjevik', navneobjekttype: 'Flyplass', kommuner: [{ kommunenavn: 'Kristiansand' }], representasjonspunkt: { nord: 58.20241, 'øst': 8.07451 } },
    { 'skrivemåte': 'Kjevik', navneobjekttype: 'Vik i sjø', kommuner: [{ kommunenavn: 'Hyllestad' }], representasjonspunkt: { nord: 61.13247, 'øst': 5.27503 } },
  ] };
  assert.deepEqual(stederFraSvar(svar, [7.0, 57.95, 8.5, 58.58]), [{ navn: 'Kjevik', type: 'Flyplass', kommune: 'Kristiansand', lat: 58.20241, lon: 8.07451 }]);
  const u = new URL(stedUrl(' Kjevik '));
  assert.equal(u.searchParams.get('sok'), 'Kjevik');
  assert.equal(u.searchParams.get('utkoordsys'), '4258');
});

test('fisketips: alle arter i tips.json har gyldig innhold, ål og laks har ingen', async () => {
  const { tipsHtml } = await import('../js/data.js');
  const { readFileSync } = await import('node:fs');
  const tips = JSON.parse(readFileSync(new URL('../data/tips.json', import.meta.url), 'utf8'));
  const arter = Object.keys(tips).filter((k) => !k.startsWith('_'));
  assert.deepEqual(arter.sort(), ['Abbor', 'Bekkerøye', 'Gjedde', 'Karuss', 'Mort', 'Regnbueørret', 'Røye', 'Sik', 'Ørret'].sort());
  assert.equal(tips['Ål'], undefined);
  assert.equal(tips['Laks'], undefined);
  for (const a of ['Ørret', 'Abbor']) {
    assert.equal(tips[a].niva, 'detaljert');
    for (const k of ['hvor', 'aar', 'dogn', 'agn', 'utstyr']) assert.ok(tips[a][k]?.length >= 2, `${a}.${k}`);
    const h = tipsHtml(tips[a]);
    assert.match(h, /<h4>Hvor i vannet<\/h4>/);
    assert.match(h, /<h4>Agn og sluk<\/h4>/);
  }
  for (const a of arter.filter((x) => tips[x].niva === 'generell')) {
    assert.ok(tips[a].beskrivelse && tips[a].tips.length >= 2, a);
  }
  assert.match(tipsHtml(tips.Gjedde), /stålfortom/);
  assert.equal(tipsHtml(undefined), '');
  assert.match(tipsHtml({ niva: 'generell', beskrivelse: '<x>', tips: [] }), /&lt;x&gt;/);
});
