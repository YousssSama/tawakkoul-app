// Fusion des fiches venant de plusieurs sources (partagé entre le serveur, la page et les tests).
import { words, niceName, niceAddress, niceCity, addressKey } from './texte.js';

const RAD = Math.PI / 180;
export function distanceKm(a, b) {
  const h =
    Math.sin(((b.lat - a.lat) * RAD) / 2) ** 2 +
    Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin(((b.lng - a.lng) * RAD) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

const GENERIC = new Set(
  'le la les l de du des d un et a au aux chez restaurant resto snack halal fast food pizza pizzeria kebab grill burger tacos'.split(' '),
);
function nameKey(r) {
  const all = words(r.name);
  const city = new Set(words(r.city));
  const strong = all.filter((w) => !GENERIC.has(w) && !city.has(w));
  return new Set(strong.length ? strong : all);
}
export function sameName(a, b) {
  const [small, big] = [nameKey(a), nameKey(b)].sort((x, y) => x.size - y.size);
  return small.size > 0 && [...small].every((w) => big.has(w));
}
// Le resto dit sur son site être certifié par l'organisme dont la liste contient ce nom, à quelques rues :
// les deux positions sont parfois décalées, mais c'est le même.
const SAID = { avs: 'AVS', achahada: 'Achahada', argml: 'Mosquée de Lyon' };
const announced = (place, r, source) => source === 'supplied' && distanceKm(place, r) <= 0.4 && sameName(place, r)
  && place.proofs.some((p) => r.certs?.some((c) => c.name === SAID[p.source]));
// Même numéro, même rue et un mot du nom en commun : « Magnifiko Picolo » et « Piccolo Magnifiko ».
function sameDoorAndWord(a, b) {
  const door = addressKey(a.address);
  if (!door || door !== addressKey(b.address) || a.zip !== b.zip) return false;
  const other = nameKey(b);
  return [...nameKey(a)].some((w) => w.length > 3 && !GENERIC.has(w) && other.has(w));
}
export const samePlace = (a, b) => distanceKm(a, b) <= 0.2 && (sameName(a, b) || sameDoorAndWord(a, b));

export const LABELS = ['avs', 'achahada', 'argml', 'assalam'];
const ORDER = [...LABELS, 'mine', 'supplied', 'announced', 'osm', 'overture'];
const REPEATS = ['supplied', 'overture']; // sources qui peuvent citer deux fois le même resto
const RANK = ['mine', 'supplied', 'declared', 'unknown'];

// Quadrillage d'environ 300 m : on ne compare un resto qu'à ses voisins, pas à toute la ville.
const CELL = 0.004;
function grid() {
  const cells = new Map();
  const at = (r) => [Math.floor(r.lat / CELL), Math.floor(r.lng / CELL)];
  return {
    add(r) { const k = at(r).join(); if (!cells.has(k)) cells.set(k, []); cells.get(k).push(r); },
    near(r) {
      const [y, x] = at(r), out = [];
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) out.push(...(cells.get([y + i, x + j].join()) || []));
      return out;
    },
  };
}

// bySource : { avs: [...], osm: [...] } -> liste de restos avec leurs preuves.
// withdrawn : agréments retirés publiés par Achahada, [{ name, address, zip }]
export function mergeAll(bySource, center, withdrawn = []) {
  const out = [], cells = grid();
  for (const source of ORDER) {
    for (const r of bySource[source] || []) {
      const proof = { ...r, source };
      const around = cells.near(r);
      // Même nom au même endroit dans une même source : on garde la première fiche.
      if (REPEATS.includes(source) && around.some((o) => o.proofs.some((p) => p.source === source && distanceKm(p, r) < 0.06 && sameName(p, r)))) continue;
      // Le plus proche d'abord, et jamais deux fiches d'une même source ensemble.
      const twin = around
        .filter((o) => !o.proofs.some((p) => p.source === source) && (samePlace(o, r) || announced(o, r, source)))
        .sort((x, y) => distanceKm(x, r) - distanceKm(y, r))[0];
      if (twin) {
        twin.proofs.push(proof);
        if (!twin.address) Object.assign(twin, { address: niceAddress(r.address), zip: r.zip, city: niceCity(r.city), guessed: r.guessed });
        for (const f of ['phone', 'cuisine']) twin[f] ||= r[f];
      } else {
        const place = {
          id: r.id, name: niceName(r.name), address: niceAddress(r.address), zip: r.zip, city: niceCity(r.city),
          guessed: r.guessed, phone: r.phone, cuisine: r.cuisine, lat: r.lat, lng: r.lng, proofs: [proof],
        };
        out.push(place);
        cells.add(place);
      }
    }
  }
  for (const o of out) {
    o.distance = distanceKm(o, center);
    o.labels = LABELS.filter((l) => o.proofs.some((p) => p.source === l));
    // Un resto ne compte que dans sa meilleure catégorie : un filtre ne promet jamais une section vide.
    const all = new Set(o.proofs.map(kindOf));
    const best = ['supplied', 'declared', 'unknown'].find((k) => all.has(k));
    o.kinds = [...o.labels, ...(all.has('mine') ? ['mine'] : o.labels.length ? [] : [best])];
  }
  for (const o of out) {
    if (o.labels.length) continue;
    const door = addressKey(o.address);
    // Même numéro de la même rue qu'un resto certifié, sous un autre nom : souvent l'ancien nom du lieu.
    if (door) o.sameDoor = cells.near(o).find((x) => x.labels.length && distanceKm(x, o) < 0.1 && addressKey(x.address) === door)?.name;
    // Même nom et même adresse exacte, pour ne jamais accuser un autre resto.
    o.withdrawn = Boolean(door) && withdrawn.some((w) => w.zip === o.zip && addressKey(w.address) === door && sameName(w, o));
  }
  // Certifiés d'abord, puis mes ajouts, viande certifiée, déclarés et à vérifier ;
  // le plus proche en tête de chaque groupe.
  const rank = (o) => (o.labels.length ? 0 : RANK.findIndex((k) => o.kinds.includes(k)) + 1);
  return out.sort((a, b) => rank(a) - rank(b) || a.distance - b.distance);
}

// Catégorie d'une preuve, celle des filtres de la page
export function kindOf(p) {
  if (p.partly) return 'unknown';
  if (p.source === 'overture') return p.confidence < 0.5 ? 'unknown' : 'declared';
  if (p.source === 'announced') return 'declared';
  if (p.source !== 'osm') return p.source;
  return p.halal === 'unknown' ? 'unknown' : 'declared';
}

// Dans une zone sans resto certifié, fourni en viande certifiée ni ajouté, les « déclarés halal » s'affichent d'eux-mêmes.
// On attend la fin de la recherche, pour ne pas les montrer juste avant l'arrivée d'un certifié.
export function showDeclared(total, { before = false, loading = false, refused = false } = {}) {
  if (refused || !total.declared || [...LABELS, 'mine', 'supplied'].some((k) => total[k])) return false;
  return loading ? before : true;
}

// Nombre de restos par catégorie. Une catégorie absente n'a aucun resto dans la zone : la page ne la montre pas.
export function countKinds(restos) {
  const n = {};
  for (const r of restos) for (const k of r.kinds) n[k] = (n[k] || 0) + 1;
  return n;
}
