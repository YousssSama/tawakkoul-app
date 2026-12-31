import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mentions } from './outils/chercher-annonces.mjs';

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
