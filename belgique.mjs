// La Belgique : ses communes et ses adresses. La Géoplateforme, utilisée pour la France, ne la connaît pas.
// - Bruxelles : UrbIS, le service officiel de la Région, qui accepte les fautes de frappe.
// - Le reste du pays : BeSt Address, le registre national ; et Geolocation (Flandre) pour retrouver l'adresse d'une position.
import { readFileSync } from 'node:fs';
import { request } from './web.mjs';
import { words } from './public/texte.js';
import { distanceKm } from './public/merge.js';

export const inBrussels = (zip) => /^1(?:0\d\d|1\d\d|20\d|210)$/.test(zip);

const BRUSSELS = [
  // code postal, nom, autres noms, latitude, longitude, habitants (ordre de grandeur, pour classer les villes du même nom)
  ['1000', 'Bruxelles', ['Brussel', 'Brussels', 'Bruxelles-Ville'], 50.8467, 4.3525, 1_200_000],
  ['1020', 'Laeken', ['Laken'], 50.8834, 4.3487, 60_000],
  ['1030', 'Schaerbeek', ['Schaarbeek'], 50.8676, 4.3737, 130_000],
  ['1040', 'Etterbeek', [], 50.8361, 4.3862, 48_000],
  ['1050', 'Ixelles', ['Elsene'], 50.8331, 4.3668, 87_000],
  ['1060', 'Saint-Gilles', ['Sint-Gillis'], 50.8305, 4.3422, 49_000],
  ['1070', 'Anderlecht', [], 50.8391, 4.3297, 125_000],
  ['1080', 'Molenbeek-Saint-Jean', ['Sint-Jans-Molenbeek', 'Molenbeek'], 50.8546, 4.3386, 98_000],
  ['1081', 'Koekelberg', [], 50.8622, 4.3284, 22_000],
  ['1082', 'Berchem-Sainte-Agathe', ['Sint-Agatha-Berchem'], 50.8649, 4.2947, 25_000],
  ['1083', 'Ganshoren', [], 50.8699, 4.3077, 25_000],
  ['1090', 'Jette', [], 50.876, 4.3246, 53_000],
  ['1120', 'Neder-Over-Heembeek', [], 50.8956, 4.3889, 20_000],
  ['1130', 'Haren', [], 50.8909, 4.4158, 6_000],
  ['1140', 'Evere', [], 50.8725, 4.4033, 44_000],
  ['1150', 'Woluwe-Saint-Pierre', ['Sint-Pieters-Woluwe'], 50.8373, 4.4271, 42_000],
  ['1160', 'Auderghem', ['Oudergem'], 50.8084, 4.4383, 35_000],
  ['1170', 'Watermael-Boitsfort', ['Watermaal-Bosvoorde'], 50.7981, 4.4171, 25_000],
  ['1180', 'Uccle', ['Ukkel'], 50.7971, 4.3292, 86_000],
  ['1190', 'Forest', ['Vorst'], 50.8112, 4.3189, 57_000],
  ['1200', 'Woluwe-Saint-Lambert', ['Sint-Lambrechts-Woluwe'], 50.8437, 4.4258, 59_000],
  ['1210', 'Saint-Josse-ten-Noode', ['Sint-Joost-ten-Node', 'Saint-Josse'], 50.8508, 4.3694, 27_000],
];
// Le reste du pays : donnees/communes-belges.json, fabriqué par outils/maj-communes.py, la plus peuplée d'abord
const OTHERS = JSON.parse(readFileSync(new URL('./donnees/communes-belges.json', import.meta.url), 'utf8'));
const PLACES = [...BRUSSELS, ...OTHERS].map(([zip, name, others, lat, lng, people]) => ({ country: 'BE', zip, name, names: [name, ...others], lat, lng, people }));
const spelled = (s) => words(s).join(' ');
const BY_ZIP = new Map(), BY_NAME = new Map();
for (const p of PLACES) {
  if (!BY_ZIP.has(p.zip)) BY_ZIP.set(p.zip, []);
  BY_ZIP.get(p.zip).push(p);
  for (const n of p.names.map(spelled)) if (!BY_NAME.has(n) || BY_NAME.get(n).people < p.people) BY_NAME.set(n, p);
}
const context = (p) => `${p.zip}, ${inBrussels(p.zip) && p.zip !== '1000' ? 'Bruxelles' : 'Belgique'}`;

// Les communes au format de la Géoplateforme, pour les classer avec les villes françaises.
// Une ville à plusieurs codes postaux (Anvers, Liège) n'est proposée qu'une fois.
export const communeFeatures = [...new Map(PLACES.map((p) => [`${p.name}|${p.lat}`, p]).reverse()).values()].flatMap((p) => p.names.map((city) => ({
  properties: { label: p.name, type: 'municipality', score: 1, postcode: p.zip, city, context: context(p), population: p.people },
  geometry: { coordinates: [p.lng, p.lat] },
})));

// Ce qui est tapé désigne-t-il la Belgique ? Un code postal belge à la fin ou suivi de sa commune, ou une ville belge en fin de texte.
// « 12 rue de Bruxelles » reste une rue, et un code à cinq chiffres reste en France.
export function belgianTyped(q) {
  if (/\b\d{5}\b/.test(q)) return null;
  const typed = spelled(q), code = [...typed.matchAll(/\b[1-9]\d{3}\b/g)].filter((m) => BY_ZIP.has(m[0])).at(-1);
  if (code) {
    const here = BY_ZIP.get(code[0]), before = typed.slice(0, code.index).trim(), after = typed.slice(code.index + 4).trim();
    const names = here.flatMap((p) => p.names.map((n) => [spelled(n), p]));
    const exact = names.find(([n]) => n === after || (!after && n === before))?.[1];
    if (exact && (!before || !after)) return { commune: exact };
    if (!after) return before ? { commune: null, place: here[0], street: strip(before, names) } : { commune: here[0] };
    if (exact) return { commune: null, place: exact, street: before, zip: code[0] };
  }
  const tail = typed.split(' ');
  for (let n = Math.min(5, tail.length); n > 0; n--) {
    const p = BY_NAME.get(tail.slice(-n).join(' ')), before = tail.slice(0, -n).join(' ');
    if (!p) continue;
    if (!before) return { commune: p };
    // Sans code postal, seulement les villes : beaucoup de villages portent le nom d'une ville française.
    if (p.people < 10_000 || /(^|\s)(de|d|du|des|van)$/.test(before)) return null;
    return { commune: null, place: p, street: before };
  }
  return null;
}
// « Rue Neuve Liège 4000 » : la commune est écrite avant le code postal
const strip = (street, names) => names.map(([n]) => n).filter((n) => street.endsWith(` ${n}`)).reduce((s, n) => (s.endsWith(` ${n}`) ? s.slice(0, -n.length - 1) : s), street);
export const asPlace = (p) => ({ label: p.name, type: 'municipality', score: 1, match: 1, zip: p.zip, city: p.name, context: context(p), people: p.people, lat: p.lat, lng: p.lng });

export function belgianAddress(q, limit = 5) {
  const { place, street, zip } = belgianTyped(q) || {};
  if (!place) return [];
  return inBrussels(place.zip) ? urbisAddress(q, limit) : bestAddress(place, street, zip, limit);
}

// ---------- le registre national ----------
const BEST = 'https://best.pr.fedservices.be/api/opendata/best/v1/belgianAddress/v2/addresses?';
async function bestAddress(place, typed, zip, limit) {
  const number = typed.match(/^(\d+\s?[a-z]?)\s+|\s(\d+\s?[a-z]?)$/), street = typed.replace(number?.[0] || '', '').trim();
  if (!street) return [];
  const where = zip ? { postCode: zip } : { municipalityName: place.name };
  const ask = async (more) => JSON.parse(await request(`${BEST}${new URLSearchParams({ ...where, streetName: street, ...more })}`, { tries: 2, timeout: 9000 })).items || [];
  let items = [];
  // La commune est enregistrée dans sa langue : « Antwerpen », pas « Anvers ».
  for (const name of zip ? [null] : place.names) {
    if (name) where.municipalityName = name;
    items = number ? await ask({ houseNumber: (number[1] || number[2]).replace(/\s/g, '') }) : [];
    if (!items.length) items = (await ask({ pageSize: 1 })).slice(0, 1).map((i) => ({ ...i, houseNumber: '' }));
    if (items.length) break;
  }
  const seen = new Set();
  return items.filter((i) => i.addressPosition?.wgs84).map((i) => {
    const name = i.hasStreetName.name, line = name.fr || name.nl || name.de, code = i.hasPostalInfo?.postCode || place.zip;
    const city = BY_ZIP.get(code)?.[0].name || place.name, door = i.houseNumber ? `${i.houseNumber} ` : '';
    return { label: `${door}${line}, ${code} ${city}`, type: door ? 'housenumber' : 'street', score: 0.95, zip: code, city, context: `${code}, Belgique`, lat: i.addressPosition.wgs84.lat, lng: i.addressPosition.wgs84.long };
  }).filter((p) => !seen.has(p.label) && seen.add(p.label)).slice(0, limit);
}

// ---------- Bruxelles ----------
// UrbIS répond toujours quelque chose, même pour une rue inventée : on vérifie la commune, et un mot de la rue ou une très bonne note.
const COMMON = new Set('rue avenue chaussee boulevard place square quai allee straat laan steenweg plein'.split(' '));
export function plausible(q, { score, address: { street }, qualificationCode: found }) {
  const typed = words(q), all = typed.join(' ');
  const here = found.municipality === '1' || found.postCode === '1' || BY_ZIP.get(street.postCode)?.some((p) => p.names.some((n) => all.includes(spelled(n))));
  return here && score >= 60 && (score >= 90 || words(street.name).some((w) => w.length > 3 && !COMMON.has(w) && typed.includes(w)));
}
const URBIS = 'https://geoservices.irisnet.be/localization/Rest/Localize/';
// Sans résultat, UrbIS répond « noresult » avec un texte vide : ce n'est pas une panne.
export const urbisResult = ({ result, status }) => result || (status === 'noresult' ? [] : null);
const ask = async (path, params, options) => urbisResult(JSON.parse(await request(`${URBIS}${path}?${new URLSearchParams(params)}`, options)));
async function urbisAddress(q, limit = 5) {
  const lists = await Promise.all(['fr', 'nl'].map((language) => ask('getaddresses', { language, address: q, spatialReference: 4326 }).catch(() => null)));
  if (!lists.some(Boolean)) throw new Error('UrbIS ne répond pas');
  const [fr, nl] = lists.map((l) => l || []);
  return ((nl[0]?.score || 0) > (fr[0]?.score || 0) ? nl : fr).filter((r) => plausible(q, r)).slice(0, limit).map(({ address: a, score, point, qualificationCode: found }) => {
    const { postCode: zip, municipality: city, name } = a.street, door = a.number && found.policeNumber === '1' ? `${a.number} ` : '';
    return { label: `${door}${name}, ${zip} ${city}`, type: door ? 'housenumber' : 'street', score: score / 100, zip, city, context: `${zip}, Bruxelles`, lat: point.y, lng: point.x };
  });
}


// ---------- fiches des restos ----------
// En Belgique le numéro suit la rue, et les rues ont souvent deux noms : « Chaussée de Mons - Bergensesteenweg 200 ».
export function numberFirst(address) {
  const number = String(address || '').match(/^(.*?\D)[\s,]+(\d+\s?[a-z]?)$/i);
  const street = (number ? number[1] : String(address || '')).split(/ [-–/] /)[0].replace(/[\s,]+$/, '');
  return number ? `${number[2]} ${street}` : street;
}
export const tidy = (r) => ({ ...r, address: numberFirst(r.address), city: cityOf(r) });
// Les autres noms de sa ville, pour la recherche par nom
export function withAlias(r) {
  const own = spelled(r.city || ''), names = BY_ZIP.get(r.zip)?.find((p) => spelled(p.name) === own)?.names.slice(1) || [];
  return { ...r, alias: inBrussels(r.zip) ? [...names, 'Bruxelles', 'Brussel'] : names };
}
// Un seul nom par ville, en français quand il existe : « Antwerpen » et « ANVERS » deviennent « Anvers ».
function cityOf(r) {
  const here = BY_ZIP.get(r.zip) || [], typed = spelled(r.city || '');
  if (inBrussels(r.zip)) return here[0]?.name || r.city;
  return (here.find((p) => p.names.some((n) => spelled(n) === typed)) || BY_NAME.get(typed) || (typed ? null : here[0]))?.name || r.city;
}

const REVERSE = { urbis: async (r) => {
  // Ce service attend la latitude dans x et la longitude dans y.
  const a = await ask('getaddressfromxy', { json: JSON.stringify({ language: 'fr', point: { x: r.lat, y: r.lng }, SRS_In: 4326 }) }, { tries: 2 });
  return a?.address?.street && { lat: a.point.y, lng: a.point.x, address: [a.address.number, a.address.street.name].filter(Boolean).join(' '), zip: a.address.street.postCode };
}, flanders: async (r) => {
  const a = JSON.parse(await request(`https://geo.api.vlaanderen.be/geolocation/v4/Location?${new URLSearchParams({ latlon: `${r.lat},${r.lng}`, c: 1 })}`, { tries: 2 })).LocationResult?.[0];
  return a?.Thoroughfarename && { lat: a.Location.Lat_WGS84, lng: a.Location.Lon_WGS84, address: [a.Housenumber, a.Thoroughfarename].filter(Boolean).join(' '), zip: a.Zipcode };
} };
const nearest = (r) => PLACES.reduce((best, p) => { const d = distanceKm(r, p); return d < best.d ? { d, p } : best; }, { d: 6, p: null }).p;
const isFlemish = (zip) => /^(1[5-9]|[23]|[89])\d+$/.test(zip);
// Adresse retrouvée d'après la position. En Wallonie, sans service pour cela, on demande à OpenStreetMap le numéro voisin (osm.mjs).
export async function fill(items, neighbours) {
  const queue = items.filter((r) => !(r.address && r.zip && r.city)), later = [];
  let failed = 0;
  const complete = (r, a) => {
    if (a && distanceKm(r, a) <= 0.08) {
      if (!r.address) Object.assign(r, { address: a.address, guessed: true });
      r.zip ||= a.zip;
    }
  };
  await Promise.all(Array.from({ length: 6 }, async () => {
    for (let r; (r = queue.shift()); ) {
      const zip = r.zip || nearest(r)?.zip || '', find = inBrussels(zip) ? REVERSE.urbis : isFlemish(zip) ? REVERSE.flanders : null;
      if (!find) { later.push(r); continue; }
      await find(r).then((a) => complete(r, a), () => { failed++; });
    }
  }));
  if (later.length && neighbours) {
    const found = await neighbours(later).catch((e) => { console.error('[adresses de Wallonie]', e.message); return []; });
    for (const r of later) complete(r, found.map((a) => ({ a, d: distanceKm(r, a) })).sort((x, y) => x.d - y.d)[0]?.a);
  }
  for (const r of items) {
    r.zip ||= nearest(r)?.zip || '';
    r.city = cityOf(r) || nearest(r)?.name || '';
  }
  if (failed) console.error('[adresses de Belgique]', failed, 'sans réponse');
}
