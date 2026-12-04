// Skriving til repoet via GitHub-API-et (bare for eieren, med egen nøkkel på telefonen).
import { tilBase64, fraBase64 } from './data.js?v=0.2.3';

export const REPO = 'kilemann/Fiskelykke';
const API = `https://api.github.com/repos/${REPO}/contents/`;

function hode(token) {
  return { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
}

async function feilTekst(r) {
  if (r.status === 401) return 'Nøkkelen er ugyldig eller utløpt.';
  if (r.status === 403 || r.status === 404) return 'Nøkkelen har ikke skrivetilgang til Fiskelykke.';
  let m = '';
  try { m = (await r.json()).message || ''; } catch { /* tom */ }
  return `GitHub svarte ${r.status}${m ? ': ' + m : ''}`;
}

/** Leser en JSON-fil fersk fra repoet. Gir { data, sha }, eller { data: null, sha: null } hvis fila ikke finnes. */
export async function lesJson(token, sti, f = fetch) {
  const r = await f(`${API}${sti}?ref=main&t=${Date.now()}`, { headers: hode(token), cache: 'no-store' });
  if (r.status === 404) return { data: null, sha: null };
  if (!r.ok) throw new Error(await feilTekst(r));
  const j = await r.json();
  return { data: JSON.parse(fraBase64(j.content)), sha: j.sha };
}

/** Leser, endrer med endre(data) og skriver tilbake. Prøver på nytt hvis noen andre skrev imens. */
export async function oppdaterJson(token, sti, endre, melding, f = fetch) {
  for (let forsok = 0; forsok < 3; forsok++) {
    const { data, sha } = await lesJson(token, sti, f);
    const ny = endre(data);
    const body = { message: melding, content: tilBase64(JSON.stringify(ny, null, 1) + '\n'), branch: 'main' };
    if (sha) body.sha = sha;
    const r = await f(API + sti, { method: 'PUT', headers: { ...hode(token), 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    if (r.ok) return ny;
    if (r.status !== 409 && r.status !== 422) throw new Error(await feilTekst(r));
  }
  throw new Error('Fila ble endret samtidig. Prøv igjen.');
}

/** Sjekker at nøkkelen kan skrive til repoet. */
export async function sjekkNokkel(token, f = fetch) {
  const r = await f(`https://api.github.com/repos/${REPO}`, { headers: hode(token) });
  if (!r.ok) throw new Error(await feilTekst(r));
  const j = await r.json();
  if (!j.permissions?.push) throw new Error('Nøkkelen har bare lesetilgang. Gi den «Contents: Read and write».');
  return true;
}
