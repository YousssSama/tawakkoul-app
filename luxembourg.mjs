// Le Luxembourg : ses localités et ses adresses, avec le service officiel du pays (geoportail.lu), qui accepte les fautes de frappe.
// Là-bas, un code postal désigne une rue : la ville de Luxembourg en a plus de 800.
import { readFileSync } from 'node:fs';
import { request } from './web.mjs';
import { words } from './public/texte.js';
import { distanceKm } from './public/merge.js';
import { best } from './public/recherche.js';
import { numberFirst } from './belgique.mjs';

const spelled = (s) => words(s).join(' ');
const MORE = { Luxembourg: ['Luxembourg-Ville', 'Luxembourg City'], 'Esch-sur-Alzette': ['Esch'] };
// donnees/communes-luxembourg.json, fabriqué par outils/maj-communes.py, la plus peuplée d'abord
const PLACES = JSON.parse(readFileSync(new URL('./donnees/communes-luxembourg.json', import.meta.url), 'utf8'))
  .map(([name, others, lat, lng, people, codes]) => ({ country: 'LU', name, names: [name, ...others, ...(MORE[name] || [])], lat, lng, people, codes: codes.split(' ').filter(Boolean) }));
const BY_CODE = new Map(), BY_NAME = new Map();
for (const p of PLACES) {
  for (const c of p.codes) if (!BY_CODE.has(c)) BY_CODE.set(c, p);
  for (const n of p.names.map(spelled)) if (!BY_NAME.has(n)) BY_NAME.set(n, p);
}
// Un quartier comme Bonnevoie n'a pas de code à lui : ses rues sont enregistrées dans sa ville.
const townOf = (p) => (p.codes.length ? p : PLACES.find((t) => t.codes.length && distanceKm(p, t) <= 6) || PLACES[0]);
// Écrit à la luxembourgeoise, le code garde le lieu reconnaissable : « Mersch L-7501 ».
const codeOf = (p) => (p.codes[0] ? `L-${p.codes[0]}` : 'Luxembourg');
export const communeFeatures = PLACES.flatMap((p) => p.names.map((city) => ({
  properties: { label: p.name, type: 'municipality', score: 1, postcode: codeOf(p), city, context: 'Luxembourg', population: p.people },
  geometry: { coordinates: [p.lng, p.lat] },
})));
export const asPlace = (p) => ({ label: p.name, type: 'municipality', score: 1, match: 1, zip: codeOf(p), city: p.name, context: 'Luxembourg', people: p.people, lat: p.lat, lng: p.lng });

// La localité écrite à la fin d'un texte. « route d'Esch » reste une rue, comme « rue du Luxembourg ».
function endsWithPlace(typed) {
  const all = typed.split(' ');
  for (let n = Math.min(5, all.length); n > 0; n--) {
    const place = BY_NAME.get(all.slice(-n).join(' ')), before = all.slice(0, -n).join(' ');
    if (place && !/(^|\s)(de|d|du|des)$/.test(before)) return { place, before };
  }
  return null;
}
// Ce qui est tapé désigne-t-il le Luxembourg ? « sure » : la localité ou le « L- » est écrit. Un code seul peut aussi être belge.
export function luxTyped(q) {
  if (/\b\d{5}\b/.test(q)) return null;
  const marked = /\bL\s?-\s?\d{4}\b/i.test(q);
  let typed = spelled(q.replace(/\bL\s?-\s?(?=\d{4}\b)/gi, ' '));
  const code = [...typed.matchAll(/\b\d{4}\b/g)].filter((m) => BY_CODE.has(m[0])).at(-1);
  // « Esch-sur-Alzette, Luxembourg » : le nom du pays ne dit rien de plus
  const country = endsWithPlace(typed);
  if (country?.place === PLACES[0] && country.before && endsWithPlace(country.before.replace(/\s?\b\d{4}$/, ''))) typed = country.before;
  if (code) {
    const before = typed.slice(0, code.index).trim(), after = typed.slice(code.index + 4).trim();
    const left = endsWithPlace(before), right = BY_NAME.get(after), here = BY_CODE.get(code[0]);
    if (after && !right) return null;
    const place = right || left?.place || here, sure = marked || !!right || !!left, street = right || !left ? before : left.before;
    return street ? { place, street, zip: code[0], sure } : { commune: place, place, sure };
  }
  const end = endsWithPlace(typed);
  if (!end) return null;
  if (!end.before) return { commune: end.place, place: end.place, sure: true };
  return end.place.people >= 1500 ? { place: end.place, street: end.before, sure: true } : null; // les petits villages portent parfois un nom français
}

const COMMON = new Set('rue avenue boulevard place square route quai allee de du des la le les am an der rei'.split(' '));
const API = 'https://apiv4.geoportail.lu/geocode/';
// Pour une rue inconnue, le service répond la ville ou une rue voisine : on vérifie la localité et un mot de la rue.
export function plausible({ place, street, zip }, { accuracy, AddressDetails: a }) {
  if (accuracy < 6 || !a?.street) return false;
  const here = a.zip === zip || spelled(a.locality) === spelled(townOf(place).name);
  const named = words(street).filter((w) => w.length > 2 && !/\d/.test(w) && !COMMON.has(w)), real = words(a.street);
  return here && (named.length ? named.some((w) => best(w, real) >= 0.7) : words(street).some((w) => real.includes(w)));
}
export async function luxAddress(q, limit = 5) {
  const asked = luxTyped(q);
  if (!asked?.street) return [];
  const { place, street, zip } = asked;
  const ask = async (line) => {
    const queryString = `${line} ${zip || ''} ${townOf(place).name}`.replace(/\s+/g, ' ');
    const { results = [] } = JSON.parse(await request(`${API}search?${new URLSearchParams({ queryString })}`, { tries: 2, timeout: 9000 }));
    return results.filter((r) => r.geomlonlat && plausible(asked, r));
  };
  // Le numéro devant et la localité derrière : c'est l'ordre que le service comprend le mieux.
  const line = numberFirst(street), bare = line.replace(/^\d+\s?[a-z]?\s+(?=\S)/, '');
  let found = await ask(line);
  const exact = line !== bare && found[0]?.accuracy >= 8;
  // Numéro inconnu : on garde la rue. Et certaines places ne sortent qu'avec un numéro.
  if (!found.length) found = await ask(line === bare ? `1 ${bare}` : bare);
  return found.filter((r) => r.AddressDetails.street === found[0].AddressDetails.street).slice(0, exact ? limit : 1).map(({ geomlonlat, AddressDetails: a }) => {
    const door = exact && a.postnumber ? `${a.postnumber} ` : '';
    return { label: `${door}${a.street}, ${a.zip} ${a.locality}`, type: door ? 'housenumber' : 'street', score: 0.95, zip: a.zip, city: a.locality, context: 'Luxembourg', lat: geomlonlat.coordinates[1], lng: geomlonlat.coordinates[0] };
  }).filter((p, i, all) => all.findIndex((x) => x.label === p.label) === i);
}

// ---------- fiches des restos ----------
const nearest = (r) => PLACES.reduce((top, p) => { const d = distanceKm(r, p); return d < top.d ? { d, p } : top; }, { d: 6, p: null }).p;
const cityOf = (r) => (BY_NAME.get(spelled(r.city)) || (r.city ? null : BY_CODE.get(r.zip)))?.name || r.city || '';
export function tidy(r) {
  const zip = String(r.zip || '').replace(/^\s*L[\s-]*/i, '').trim();
  return { ...r, address: numberFirst(String(r.address || '').replace(/^(\d+\s?[a-z]?)\s*,\s*/i, '$1 ')), zip, city: cityOf({ ...r, zip }) };
}
// « quick luxembourg » trouve tous ceux du pays, comme « quick bruxelles » ceux d'Ixelles.
export const withAlias = (r) => ({ ...r, alias: [...(BY_NAME.get(spelled(r.city))?.names.slice(1) || []), 'Luxembourg'] });

export async function fill(items) {
  const queue = items.filter((r) => !(r.address && r.zip && r.city));
  let failed = 0;
  await Promise.all(Array.from({ length: 6 }, async () => {
    for (let r; (r = queue.shift()); ) {
      try {
        const [a] = JSON.parse(await request(`${API}reverse?${new URLSearchParams({ lat: r.lat, lon: r.lng })}`, { tries: 2 })).results || [];
        if (!a || a.country_code !== 'lu' || a.distance > 80) continue;
        if (!r.address) Object.assign(r, { address: [a.number, a.street].filter(Boolean).join(' '), guessed: true });
        r.zip ||= a.postal_code;
        r.city ||= a.locality;
      } catch { failed++; }
    }
  }));
  for (const r of items) r.city = cityOf(r) || nearest(r)?.name || '';
  if (failed) console.error('[adresses du Luxembourg]', failed, 'sans réponse');
}
