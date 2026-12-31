// Bruxelles : ses communes, et ses adresses (UrbIS, le service officiel de la Région, en français et en néerlandais).
// La Géoplateforme, utilisée pour la France, ne connaît pas la Belgique.
import { request } from './web.mjs';
import { words } from './public/texte.js';
import { distanceKm } from './public/merge.js';

// La Région et ses abords : sud, ouest, nord, est
export const BOX = [50.763, 4.243, 50.914, 4.483];
export const inBrussels = (r) => r.lat >= BOX[0] && r.lng >= BOX[1] && r.lat <= BOX[2] && r.lng <= BOX[3];

const COMMUNES = [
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
].map(([zip, name, others, lat, lng, people]) => ({ zip, name, names: [name, ...others], lat, lng, people }));
const BY_ZIP = new Map(COMMUNES.map((c) => [c.zip, c]));

// Les communes au format de la Géoplateforme, pour les classer avec les villes françaises
export const communeFeatures = COMMUNES.flatMap((c) => c.names.map((city) => ({
  properties: { label: c.name, type: 'municipality', score: 1, postcode: c.zip, city, context: `${c.zip}, ${c.zip === '1000' ? 'Belgique' : 'Bruxelles'}`, population: c.people },
  geometry: { coordinates: [c.lng, c.lat] },
})));

const spelled = (s) => words(s).join(' ');
const NAMES = COMMUNES.flatMap((c) => c.names.map((n) => [spelled(n), c]));
// Ce qui est tapé désigne-t-il Bruxelles ? Un code postal bruxellois, ou une commune en fin de texte.
// « 12 rue de Bruxelles » reste une rue, et un code à cinq chiffres reste en France.
export function brusselsTyped(q) {
  if (/\b\d{5}\b/.test(q)) return null;
  const typed = spelled(q), zip = [...typed.matchAll(/\b1[0-2]\d0\b|\b108[123]\b/g)].at(-1);
  const named = NAMES.filter(([n]) => typed === n || typed.endsWith(` ${n}`)).sort((a, b) => b[0].length - a[0].length)[0];
  if (zip && BY_ZIP.has(zip[0])) {
    const rest = typed.replace(zip[0], '').replace(/\s+/g, ' ').trim(), last = zip.index + 4 === typed.length;
    if (last || named) return { commune: !rest || NAMES.some(([n]) => n === rest) ? BY_ZIP.get(zip[0]) : null };
  }
  if (!named) return null;
  const before = typed.slice(0, -named[0].length).trim();
  if (/(^|\s)(de|d|du|des|van)$/.test(before)) return null;
  return { commune: before ? null : named[1] };
}
export const asPlace = (c) => ({ label: c.name, type: 'municipality', score: 1, match: 1, zip: c.zip, city: c.name, context: `${c.zip}, Bruxelles`, people: c.people, lat: c.lat, lng: c.lng });

// UrbIS répond toujours quelque chose, même pour une rue inventée : on vérifie la commune, et un mot de la rue ou une très bonne note.
const COMMON = new Set('rue avenue chaussee boulevard place square quai allee straat laan steenweg plein'.split(' '));
export function plausible(q, { score, address: { street }, qualificationCode: found }) {
  const typed = words(q), all = typed.join(' ');
  const here = found.municipality === '1' || found.postCode === '1' || BY_ZIP.get(street.postCode)?.names.some((n) => all.includes(spelled(n)));
  return here && score >= 60 && (score >= 90 || words(street.name).some((w) => w.length > 3 && !COMMON.has(w) && typed.includes(w)));
}
const URBIS = 'https://geoservices.irisnet.be/localization/Rest/Localize/';
const ask = async (path, params, options) => JSON.parse(await request(`${URBIS}${path}?${new URLSearchParams(params)}`, options)).result;
export async function brusselsAddress(q, limit = 5) {
  const lists = await Promise.all(['fr', 'nl'].map((language) => ask('getaddresses', { language, address: q, spatialReference: 4326 }).catch(() => null)));
  if (!lists.some(Boolean)) throw new Error('UrbIS ne répond pas');
  const [fr, nl] = lists.map((l) => l || []);
  return ((nl[0]?.score || 0) > (fr[0]?.score || 0) ? nl : fr).filter((r) => plausible(q, r)).slice(0, limit).map(({ address: a, score, point, qualificationCode: found }) => {
    const { postCode: zip, municipality: city, name } = a.street, door = a.number && found.policeNumber === '1' ? `${a.number} ` : '';
    return { label: `${door}${name}, ${zip} ${city}`, type: door ? 'housenumber' : 'street', score: score / 100, zip, city, context: `${zip}, Bruxelles`, lat: point.y, lng: point.x };
  });
}

// En Belgique le numéro suit la rue, et les rues ont souvent deux noms : « Chaussée de Mons - Bergensesteenweg 200 ».
export function tidy(r) {
  if (!inBrussels(r)) return r;
  const number = String(r.address || '').match(/^(.*?\D)[\s,]+(\d+\s?[a-z]?)$/i);
  const street = (number ? number[1] : String(r.address || '')).split(/ [-–/] /)[0].replace(/[\s,]+$/, '');
  return { ...r, address: number ? `${number[2]} ${street}` : street, city: BY_ZIP.get(r.zip)?.name || r.city };
}
// Adresse retrouvée d'après la position. Ce service attend la latitude dans x et la longitude dans y.
export async function fillBrussels(items) {
  const queue = items.filter((r) => !(r.address && r.zip && r.city));
  let failed = 0;
  await Promise.all(Array.from({ length: 5 }, async () => {
    for (let r; (r = queue.shift()); ) {
      const json = JSON.stringify({ language: 'fr', point: { x: r.lat, y: r.lng }, SRS_In: 4326 });
      const a = await ask('getaddressfromxy', { json }, { tries: 2 }).catch(() => { failed++; return null; });
      if (!a?.address?.street || distanceKm(r, { lat: a.point.y, lng: a.point.x }) > 0.08) continue;
      const { name, postCode, municipality } = a.address.street;
      if (!r.address) Object.assign(r, { address: [a.address.number, name].filter(Boolean).join(' '), guessed: true });
      r.zip ||= postCode;
      r.city = BY_ZIP.get(r.zip)?.name || r.city || municipality;
    }
  }));
  if (failed) console.error('[adresses de Bruxelles]', failed, 'sans réponse');
}
