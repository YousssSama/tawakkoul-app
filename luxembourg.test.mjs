import test from 'node:test';
import assert from 'node:assert/strict';
import { luxTyped, plausible } from './luxembourg.mjs';
import { abroadTyped, communeFeatures, tidy, withAlias } from './pays.mjs';
import { pickCities } from './public/recherche.js';

const commune = (q) => abroadTyped(q)?.communes?.map((p) => p.name);
test('une localité luxembourgeoise se trouve dans ses langues, par son code ou avec son pays', () => {
  for (const [q, name] of [['Luxembourg', 'Luxembourg'], ['Lëtzebuerg', 'Luxembourg'], ['Esch', 'Esch-sur-Alzette'], ['Düdelingen', 'Dudelange'], ['4010', 'Esch-sur-Alzette'], ['L-1611', 'Luxembourg'], ['L-1320', 'Luxembourg'], ['Esch-sur-Alzette, Luxembourg', 'Esch-sur-Alzette'], ['Kirchberg Luxembourg', 'Kirchberg']]) assert.deepEqual(commune(q), [name], q);
  assert.equal(pickCities('luxembour', communeFeatures)[0].label, 'Luxembourg');
});
test('un code postal commun aux deux pays propose les deux', () => {
  assert.deepEqual(commune('1050'), ['Ixelles', 'Luxembourg']);
  assert.deepEqual(commune('4000'), ['Liège']);
});
test('une adresse luxembourgeoise est reconnue, une rue du Luxembourg reste ailleurs', () => {
  for (const [q, place, street] of [['5 avenue de la Gare, 1611 Luxembourg', 'Luxembourg', '5 avenue de la gare'], ["10 rue de l'Alzette Esch", 'Esch-sur-Alzette', '10 rue de l alzette'], ['12 rue X Dudelange Luxembourg', 'Dudelange', '12 rue x'], ["2 route d'Esch, L-1470 Luxembourg", 'Luxembourg', '2 route d esch']]) {
    const t = luxTyped(q);
    assert.deepEqual([t.place.name, t.street], [place, street], q);
  }
  for (const q of ['12 rue du Luxembourg', '12 rue du Luxembourg 75006 Paris', 'jardin du Luxembourg', '10 rue de Luxembourg Nancy', '1050 avenue de Paris']) assert.equal(luxTyped(q), null, q);
});
test('une rue inconnue n’est jamais placée au hasard', () => {
  const asked = luxTyped('rue inventee zzz 12 Luxembourg'), at = (street, locality = 'Luxembourg', accuracy = 6) => ({ accuracy, AddressDetails: { street, locality, zip: '1899' } });
  assert.ok(!plausible(asked, at('Route de Bettembourg')));
  assert.ok(!plausible(luxTyped('5 avenue de la Gare Luxembourg'), at('Avenue de la Gare', 'Bettembourg')));
  assert.ok(plausible(luxTyped('5 avenu de la garre Luxembourg'), at('Avenue de la Gare')));
  assert.ok(plausible(luxTyped('Grand-Rue 20 Ettelbruck'), at('Grand-Rue', 'Ettelbruck')));
  assert.ok(plausible(luxTyped('10 rue de Bonnevoie Bonnevoie'), at('Rue de Bonnevoie')));
});
test('les fiches luxembourgeoises s’écrivent comme les autres', () => {
  const r = tidy({ country: 'LU', address: "12, Rue de l'Alzette", zip: 'L-4010', city: 'ESCH-UELZECHT' });
  assert.deepEqual([r.address, r.zip, r.city], ["12 Rue de l'Alzette", '4010', 'Esch-sur-Alzette']);
  assert.ok(withAlias(r).alias.includes('Luxembourg'));
});
