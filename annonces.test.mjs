import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bodies, mentions } from './outils/chercher-annonces.mjs';
import { distanceKm } from './public/merge.js';

test('le mot halal est repéré dans un texte, pas dans une adresse ou un code', () => {
  assert.equal(mentions('Al ons vlees is 100% halal gecertificeerd.').length, 1);
  assert.equal(mentions('Wij gebruiken enkel halalvlees.').length, 1);
  assert.equal(mentions('Viande Hallal et Halal.').length, 1); // une seule phrase
  for (const s of ['attributes/serves_halal_food', 'https://x.be/halal.png', 'marshallal']) assert.equal(mentions(s).length, 0, s);
});
test('chaque annonce a sa phrase, son lien et une fiche unique', () => {
  const all = JSON.parse(readFileSync(new URL('./donnees/annonces.json', import.meta.url), 'utf8'));
  assert.equal(new Set(all.map((r) => r.id)).size, all.length);
  for (const r of all) assert.ok(r.name && r.quote.length > 5 && /^https?:\/\//.test(r.url) && Number.isFinite(r.lat) && Number.isFinite(r.lng) && r.city, r.id);
});
test('une correction vise une fiche réelle et cite le site du resto', () => {
  const read = (f) => JSON.parse(readFileSync(new URL(`./donnees/${f}`, import.meta.url), 'utf8'));
  const known = new Map(read('osm.json').items.map((r) => [r.id, r]));
  for (const c of read('corrections.json')) {
    assert.ok(known.has(c.id) && c.quote && /^https?:\/\//.test(c.url) && c.checked, c.id);
    // Une annonce au même endroit remettrait le resto en « déclaré ».
    assert.ok(!read('annonces.json').some((r) => distanceKm(r, known.get(c.id)) < 0.1 && r.name === known.get(c.id).name), c.id);
  }
});
test('un organisme nommé sur la page est signalé, même écarté', () => {
  assert.deepEqual(bodies("poulet certifié par la Mosquée d'Évry-Courcouronnes et HQC"), ["mosquée d'évry", 'hqc']);
  assert.deepEqual(bodies('sous le contrôle de la SFCVH'), ['sfcvh']);
  assert.deepEqual(bodies('viandes halal, sans porc'), []);
});
