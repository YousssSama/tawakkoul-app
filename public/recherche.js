// Recherche d'un resto ou d'une ville par son nom, malgré les accents, les espaces et les fautes de frappe.
// Partagé entre le serveur, la page et les tests. Une note va de 0 (rien à voir) à 1 (identique).
import { words } from './texte.js';

const STOP = new Set('le la les l de du des d un une et a au aux chez restaurant restaurants resto halal'.split(' '));
const GENERIC = new Set('snack fast food pizza pizzeria kebab grill burger tacos cafe street'.split(' '));
export const GOOD = 0.9; // à partir d'ici, c'est bien le nom cherché ; en dessous, un nom proche
const FLOOR = 0.7;

// « crousty » et « krousti », « quick » et « kwik » s'écrivent pareil une fois passés ici
const sounds = new Map();
function sound(w) {
  if (!sounds.has(w)) {
    if (sounds.size > 50_000) sounds.clear();
    sounds.set(w, w.replace(/ph/g, 'f').replace(/qu|kw|ck|q/g, 'k').replace(/c(?=[aouklrt]|$)/g, 'k').replace(/y/g, 'i').replace(/z/g, 's')
      .replace(/(.)\1+/g, '$1').replace(/(?<=.{3})(?:es|e|s)$/, ''));
  }
  return sounds.get(w);
}

// Nombre de fautes entre deux mots (lettre oubliée, en trop, changée ou inversée). Au-delà de max, renvoie max + 1.
export function typos(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let before = [], last = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      const same = a[i - 1] === b[j - 1];
      row[j] = Math.min(last[j] + 1, row[j - 1] + 1, last[j - 1] + (same ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j], before[j - 2] + 1);
      best = Math.min(best, row[j]);
    }
    if (best > max) return max + 1;
    before = last; last = row;
  }
  return last[b.length];
}
const allowed = (n) => (n < 4 ? 0 : n < 8 ? 1 : 2);

function wordScore(typed, word) {
  if (typed === word) return 1;
  if (/\d/.test(typed) || /\d/.test(word)) return 0; // un numéro ou un code postal ne s'approche pas
  if (typed.length >= 3 && word.startsWith(typed)) return 0.92;
  if (sound(typed).length >= 3 && sound(typed) === sound(word)) return 0.9;
  const max = allowed(Math.min(typed.length, word.length));
  // Un mot court doit au moins commencer pareil : « Yara » n'est pas « Zara ».
  if (typed.length < 6 && sound(typed)[0] !== sound(word)[0]) return 0;
  const n = max ? typos(typed, word, max) : 1;
  return n <= max ? 0.86 - 0.08 * (n - 1) : 0;
}
const best = (typed, list) => list.reduce((top, w) => Math.max(top, wordScore(typed, w)), 0);

const cache = new WeakMap(); // les noms ne changent pas : on ne les découpe qu'une fois
function parts(r) {
  let p = cache.get(r);
  if (!p) {
    // Un resto d'Ixelles répond aussi à « bruxelles », comme il est écrit sur les enseignes.
    const all = words(r.name), city = [...words(r.city), ...(/^1[0-2]\d\d$/.test(r.zip) ? ['bruxelles'] : [])], core = all.filter((w) => !STOP.has(w));
    const name = core.length ? core : all;
    const own = name.filter((w) => !city.includes(w));
    p = {
      name, own: own.length ? own : name, whole: all.join(''),
      // « O'Tacos » doit répondre à « otacos » : on ajoute les mots voisins collés
      glued: all.slice(1).map((w, i) => all[i] + w).concat(all.join('')),
      place: [...city, ...words(r.zip), ...words(r.address)], city,
    };
    cache.set(r, p);
  }
  return p;
}

// Note d'un resto pour ce qui est tapé : son nom, avec éventuellement une ville, une rue ou un code postal.
export function matchResto(typed, r) {
  const all = words(typed), core = all.filter((w) => !STOP.has(w)), wanted = core.length ? core : all;
  if (!wanted.length) return 0;
  const p = parts(r), glued = all.join('');
  if (glued === p.whole) return 1;
  let whole = 0;
  if (glued.length >= 4) {
    const max = Math.min(3, Math.floor(glued.length / 5));
    const n = max ? typos(glued, p.whole, max) : 1;
    if (n <= max) whole = 0.92 - 0.06 * (n - 1);
  }
  let sum = 0, named = false, full = false;
  for (const w of wanted) {
    const direct = best(w, p.name), joined = best(w, p.glued), n = Math.max(direct, joined);
    const place = p.place.includes(w) ? 0.98 : w.length >= 5 ? best(w, p.city) * 0.95 : 0;
    if (!n && !place) return whole;
    if (n) named = true;
    if (joined > direct && wordScore(w, p.whole)) full = true;
    sum += Math.max(n, place);
  }
  if (!named) return whole;
  // « quick » correspond mieux à « Quick » qu'à « Quick Sushi Wok » ; un mot banal comme « kebab » compte peu.
  const weight = (w) => (GENERIC.has(w) ? 0.3 : 1);
  const total = p.own.reduce((n, w) => n + weight(w), 0);
  const seen = full ? total : p.own.reduce((n, w) => n + (wanted.some((t) => wordScore(t, w)) ? weight(w) : 0), 0);
  return Math.max(whole, (sum / wanted.length) * (0.8 + 0.2 * (seen / total)));
}

// Adresses trouvées par source, les plus proches d'abord à qualité égale.
export function findRestos(typed, bySource, distance, limit = 300) {
  const hits = [];
  for (const [source, list] of Object.entries(bySource)) {
    for (const r of list) {
      const score = matchResto(typed, r);
      if (score >= FLOOR) hits.push({ source, r, tier: score >= GOOD ? 0 : 1, score, distance: distance(r) });
    }
  }
  hits.sort((a, b) => a.tier - b.tier || a.distance - b.distance);
  // Quand le bon nom existe, dix noms ressemblants suffisent.
  const good = hits.filter((h) => !h.tier), shown = good.length ? [...good, ...hits.slice(good.length, good.length + 10)] : hits;
  const kept = {};
  for (const h of shown.slice(0, limit)) (kept[h.source] ||= []).push(h.r);
  return { bySource: kept, best: hits.reduce((n, h) => Math.max(n, h.score), 0), more: shown.length > limit };
}

// Quand rien ne correspond : les noms les plus ressemblants, par groupes de deux lettres.
const pairs = (s) => { const w = ` ${s} `; return new Set(Array.from({ length: w.length - 1 }, (_, i) => w.slice(i, i + 2))); };
export function closeNames(typed, restos, count = 4) {
  const wanted = pairs(sound(words(typed).join(''))), names = new Map();
  for (const r of restos) {
    const key = parts(r).whole;
    if (!key || names.has(key)) continue;
    const other = pairs(sound(key));
    let common = 0;
    for (const x of wanted) if (other.has(x)) common++;
    names.set(key, { name: r.name, score: (2 * common) / (wanted.size + other.size) });
  }
  return [...names.values()].filter((n) => n.score >= 0.5).sort((a, b) => b.score - a.score).slice(0, count).map((n) => n.name);
}

// Villes dont le nom commence par ce qui est tapé, la plus peuplée d'abord (réponse de la Géoplateforme)
export function pickCities(typed, features) {
  const wanted = words(typed);
  return features.map((f) => {
    const p = f.properties, name = words(p.city || p.label);
    const scores = wanted.map((w, i) => (name[i] ? wordScore(w, name[i]) : 0));
    const match = scores.length && scores.every(Boolean) ? (scores.reduce((a, b) => a + b) / scores.length) * (name.length === wanted.length ? 1 : 0.98) : 0;
    return { label: p.label, type: p.type, score: p.score, zip: p.postcode, city: p.city, context: p.context, people: p.population || 0, match, lat: f.geometry.coordinates[1], lng: f.geometry.coordinates[0] };
  }).filter((c) => c.match).sort((a, b) => Math.round((b.match - a.match) * 10) || b.people - a.people || b.match - a.match)
    // Une ville connue sous deux noms ne compte qu'une fois, et un nom exact écarte ceux qui lui ressemblent de loin.
    .filter((c, i, all) => all.findIndex((x) => x.zip === c.zip && x.label === c.label) === i && (c.match >= 0.9 || all.every((x) => x.match < 1))).slice(0, 5);
}

// Ville, adresse ou resto ? Renvoie 'place', 'resto' ou 'none'.
export function decide(typed, places, bestResto) {
  const [first] = places;
  if (first?.match) return first.match >= bestResto ? 'place' : 'resto';
  if (/\d/.test(typed) && first?.score >= 0.6 && bestResto < GOOD) return 'place';
  if (bestResto) return 'resto';
  return first?.score >= 0.7 ? 'place' : 'none';
}
