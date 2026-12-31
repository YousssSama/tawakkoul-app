// Mise en forme des noms et des adresses, et comparaison entre fiches.
export const words = (s) =>
  String(s || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/œ/g, 'oe').split(/[^a-z0-9]+/).filter(Boolean);

const SMALL = new Set('le la les l de du des d et a à au aux en sur sous lès par pour chez'.split(' '));
const STREET = new Set('rue avenue av av. boulevard bd bd. bld blvd place pl pl. allée allee chemin impasse route quai cours square passage bis ter centre commercial'.split(' '));
// Un sigle court comme KFC reste en majuscules.
const isCaps = (s) => /\p{Lu}{3}/u.test(s) && !/\p{Ll}{2}/u.test(s) && !/^\p{Lu}{1,4}$/u.test(s);
const capital = (w) => w.replace(/\p{L}/u, (c) => c.toUpperCase());
// « LES DÉLICES DE LA FORGE » -> « Les Délices de la Forge » ; un nom déjà en minuscules n'est pas touché
function calm(s, keepLower) {
  if (!isCaps(s)) return s;
  let first = true;
  return s.toLowerCase().replace(/[\p{L}\p{N}.]+/gu, (w) => {
    const lower = !first && SMALL.has(w);
    const street = keepLower.has(w);
    if (/\p{L}/u.test(w)) first = false;
    return lower || street ? w : capital(w);
  });
}
export const niceName = (s) => calm(String(s || '').trim(), new Set());

export function niceAddress(s) {
  const clean = String(s || '').replace(/\s+/g, ' ').replace(/\s*,[\s,]*/g, ', ').replace(/^[\s,]+|[\s,]+$/g, '')
    .replace(/^(\d+(?:\s?(?:bis|ter|[a-d]))?), /i, '$1 '); // « 108, avenue » -> « 108 avenue »
  return calm(clean, STREET);
}

// « PARIS 06 » avec 75006 -> « Paris » ; « NOISY-LE-SEC » -> « Noisy-le-Sec »
export function niceCity(s) {
  const clean = String(s || '').trim().replace(/^(paris|lyon|marseille)[\s-]*(?:\d{1,2}(?:er|e|ème|eme)?(?:\s+arrondissement)?|cedex.*)$/i, '$1');
  const calmed = calm(clean, new Set());
  return calmed && calmed === calmed.toLowerCase() ? capital(calmed) : calmed.replace(/-(Le|La|Les|Sur|Sous|En|De|Du|Des|Lès|L|D)(?=[-'’])/g, (m) => m.toLowerCase());
}

const NOISE = new Set('rue avenue av boulevard bd bld blvd place pl allee chemin route quai cours square passage de du des la le les l d'.split(' '));
// Clé d'une adresse avec numéro, pour repérer deux fiches au même endroit. Vide s'il n'y a pas de numéro.
export function addressKey(s) {
  const w = words(s).filter((x) => !NOISE.has(x)).map((x) => (x === 'st' ? 'saint' : x === 'ste' ? 'sainte' : x === 'fbg' ? 'faubourg' : x));
  return /^\d+/.test(w[0] || '') && w.length > 1 ? w.join(' ') : '';
}
