import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bodies, mentions } from './outils/chercher-annonces.mjs';
import { distanceKm, kindOf } from './public/merge.js';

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
test('une correction vise une fiche réelle, avec la phrase du site ou l’organisme écarté', () => {
  const read = (f) => JSON.parse(readFileSync(new URL(`./donnees/${f}`, import.meta.url), 'utf8'));
  const announced = read('annonces.json');
  const known = new Map([...read('osm.json').items, ...announced, ...read('overture-halal.json').items.map((r) => ({ ...r, id: `overture-${r.id}` }))].map((r) => [r.id, r]));
  const list = read('corrections.json'), fixed = new Set(list.map((c) => c.id));
  assert.equal(fixed.size, list.length);
  for (const c of list) {
    assert.ok(known.has(c.id) && (c.quote || c.body) && /^https?:\/\//.test(c.url) && c.checked, c.id);
    // Une annonce non corrigée au même endroit remettrait le resto en « déclaré ».
    assert.ok(!announced.some((r) => !fixed.has(r.id) && distanceKm(r, known.get(c.id)) < 0.1 && r.name === known.get(c.id).name), c.id);
  }
});
test('un resto corrigé passe en « à vérifier », quelle que soit sa source', () => {
  const partly = { body: 'HQC', url: 'https://exemple.fr/', checked: '2026-12-31' };
  for (const p of [{ source: 'osm', halal: 'yes' }, { source: 'overture', confidence: 0.9 }, { source: 'announced' }]) {
    assert.equal(kindOf(p), 'declared');
    assert.equal(kindOf({ ...p, partly }), 'unknown');
  }
});
test('un organisme nommé sur la page est signalé, même écarté', () => {
  assert.deepEqual(bodies("poulet certifié par la Mosquée d'Évry-Courcouronnes et HQC"), ["mosquée d'évry", 'hqc']);
  assert.deepEqual(bodies('sous le contrôle de la SFCVH'), ['sfcvh']);
  assert.deepEqual(bodies('viandes halal, sans porc'), []);
});
