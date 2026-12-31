import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { belgianTyped, plausible, urbisResult } from './belgique.mjs';
import { communeFeatures, tidy, withAlias } from './pays.mjs';
import { pickCities } from './public/recherche.js';
import { mergeAll } from './public/merge.js';

const BXL = { lat: 50.8467, lng: 4.3525 };
test('une commune se trouve en français, en néerlandais ou par son code postal', () => {
  for (const [q, zip] of [['1070', '1070'], ['Ixelles', '1050'], ['Elsene', '1050'], ['molenbeek', '1080'], ['Saint-Gilles 1060', '1060'], ['1000 Bruxelles', '1000'], ['4000', '4000'], ['Luik', '4000'], ['Gent', '9000'], ['Charleroi 6000', '6000'], ['mechelen', '2800']]) assert.equal(belgianTyped(q)?.commune?.zip, zip, q);
  for (const q of ['brussel', 'Bruxelles']) assert.deepEqual(pickCities(q, communeFeatures).map((c) => c.label), ['Bruxelles'], q);
});
test('une adresse bruxelloise est reconnue, une adresse française ne l’est jamais', () => {
  for (const q of ['200 chaussée de Mons, 1070 Anderlecht', 'chaussée de Mons 200 Anderlecht', 'rue Neuve 1000 Bruxelles', 'rue Saint-Gilles 10 Liège', '50 Meir 2000 Anvers', 'Veldstraat 20, 9000 Gent']) assert.ok(belgianTyped(q)?.place && !belgianTyped(q).commune, q);
  for (const q of ['12 rue de Bruxelles', '1080 route de Lyon 38200 Vienne', '1000 avenue de Paris', 'rue de Bruxelles 75009 Paris', 'Saint-Gilles 30800', 'Nancy', '12 rue Saint-Jean Nancy', '5 rue de la gare Saint-Denis', '12 rue de Liège', '1080 route de Lyon Vienne']) assert.equal(belgianTyped(q), null, q);
});
test('les adresses belges s’écrivent comme les autres', () => {
  const at = (address, zip = '1070') => tidy({ ...BXL, country: 'BE', address, zip, city: 'BRUXELLES' });
  assert.equal(at('Chaussée de Mons - Bergensesteenweg 200').address, '200 Chaussée de Mons');
  assert.equal(at('76 Rue Neuve - Nieuwstraat').address, '76 Rue Neuve');
  assert.equal(at('Rue Neuve 12b').address, '12b Rue Neuve');
  assert.equal(at('').address, '');
  assert.equal(at('').city, 'Anderlecht');
  const antwerp = tidy({ country: 'BE', lat: 51.22, lng: 4.4, address: 'Meir 50', zip: '2000', city: 'ANTWERPEN' });
  assert.deepEqual([antwerp.address, antwerp.city], ['50 Meir', 'Anvers']);
  assert.ok(withAlias(antwerp).alias.includes('Antwerpen'));
  assert.equal(tidy({ lat: 48.69, lng: 6.18, address: 'Rue X 12' }).address, 'Rue X 12');
});
test('un resto qui se dit halal ou certifié sans nommer personne reste « déclaré »', () => {
  const items = JSON.parse(readFileSync(new URL('./donnees/annonces.json', import.meta.url), 'utf8'));
  assert.ok(items.length && items.every((r) => [undefined, 'BE', 'LU'].includes(r.country) && r.quote && /^https?:\/\//.test(r.url)));
  for (const r of mergeAll({ announced: items }, BXL)) assert.deepEqual([r.labels, r.kinds], [[], ['declared']]);
});
test('« aucun résultat » à Bruxelles n’est pas pris pour une panne', () => {
  assert.deepEqual(urbisResult({ result: '', error: true, status: 'noresult' }), []);
  assert.equal(urbisResult({ result: '', error: true, status: 'failed' }), null);
});
test('une rue inventée n’est jamais placée au hasard', () => {
  const found = (score, name, postCode, municipality = '2') => ({ score, address: { street: { name, postCode } }, qualificationCode: { municipality, postCode: '2' } });
  assert.ok(!plausible('rue de rien du tout 9999 Ixelles', found(62, "Rue de l'industrie", '1000')));
  assert.ok(!plausible('rue de rien du tout 9999 Ixelles', found(70, 'Rue de Dublin', '1050', '1')));
  assert.ok(plausible('place Flagey 5 Ixelles', found(66, 'Place Eugène Flagey', '1050', '1')));
  assert.ok(plausible('rue Marie-Christine 100 Laeken', found(80, 'Rue Marie-Christine', '1020')));
});
