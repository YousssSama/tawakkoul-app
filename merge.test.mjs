import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeAll, samePlace, distanceKm } from './public/merge.js';

const at = (name, dx = 0, more = {}) => ({ id: `${name}-${dx}`, name, city: '', lat: 48.69 + dx, lng: 6.18, ...more });

test('la distance Nancy-Metz est d’environ 47 km', () => {
  const d = distanceKm({ lat: 48.6921, lng: 6.1844 }, { lat: 49.1193, lng: 6.1757 });
  assert.ok(d > 46 && d < 49, String(d));
});
test('un même resto vu par deux sources ne fait qu’une fiche', () => {
  const out = mergeAll({ argml: [at('QUICK NANCY', 0, { city: 'NANCY' })], osm: [at('Quick', 0.0005, { halal: 'only' })] }, at('c'));
  assert.equal(out.length, 1);
  assert.deepEqual(out[0].labels, ['argml']);
  assert.deepEqual(out[0].kinds, ['argml']); // certifié : ne compte pas aussi dans « Déclaré halal »
});
test('deux restos voisins aux noms différents restent séparés', () => {
  assert.equal(samePlace(at('Paris Fast Food'), at('Monaco Fast Food')), false);
  assert.equal(samePlace(at('Five Pizza'), at('Dolce Pizza')), false);
});
test('une même enseigne éloignée reste séparée', () => {
  assert.equal(samePlace(at('Quick'), at('Quick', 0.01)), false);
});
test('un resto déclaré halal ne reçoit aucun label', () => {
  const [r] = mergeAll({ osm: [at('Yara', 0, { halal: 'only' })] }, at('c'));
  assert.deepEqual([r.labels, r.kinds], [[], ['declared']]);
});
test('un ajout personnel ne donne pas de label officiel', () => {
  const [r] = mergeAll({ mine: [at('Chez moi', 0, { cert: 'avs' })] }, at('c'));
  assert.deepEqual([r.labels, r.kinds], [[], ['mine']]);
});
test('les certifiés passent devant un resto plus proche mais non certifié', () => {
  const out = mergeAll({ osm: [at('Yara', 0, { halal: 'unknown' }), at('Naya', 0.02, { halal: 'yes' })], avs: [at('Dragon Wok', 0.05)] }, at('c'));
  assert.deepEqual(out.map((r) => r.name), ['Dragon Wok', 'Naya', 'Yara']);
});
test('un doublon Overture ne compte qu’une fois, une fiche peu sûre reste à vérifier', () => {
  const out = mergeAll({ overture: [at('Al Khal', 0, { confidence: 0.9 }), at('AL KHAL', 0.0001, { confidence: 0.8 }), at('Le Normal', 0.02, { confidence: 0.38 })] }, at('c'));
  assert.deepEqual(out.map((r) => [r.name, r.kinds[0]]), [['Al Khal', 'declared'], ['Le Normal', 'unknown']]);
});
test('viande certifiée : pas de label officiel, classé entre certifié et déclaré', () => {
  const out = mergeAll({
    osm: [at('Yara', 0, { halal: 'yes' })], supplied: [at('Kaï Sabaï', 0.01, { certs: [{ name: 'AVS' }] })], avs: [at('Dragon Wok', 0.02)],
  }, at('c'));
  assert.deepEqual(out.map((r) => r.name), ['Dragon Wok', 'Kaï Sabaï', 'Yara']);
  assert.deepEqual([out[1].labels, out[1].kinds], [[], ['supplied']]);
});
