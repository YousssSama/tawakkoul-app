import test from 'node:test';
import assert from 'node:assert/strict';
import { niceName, niceAddress, niceCity, addressKey } from './public/texte.js';
import { mergeAll, countKinds } from './public/merge.js';

test('les adresses de la capture de Paris sont propres', () => {
  assert.equal(niceAddress('27 Bd des Italiens,'), '27 Bd des Italiens');
  assert.equal(niceAddress('27 Bd des Italiens,, '), '27 Bd des Italiens');
  assert.equal(niceAddress('15 RUE DU HUIT MAI 1945'), '15 rue du Huit Mai 1945');
  assert.equal(niceAddress('45, rue Dauphine'), '45 rue Dauphine');
  assert.equal(niceAddress('10/12 rue Mazagran, 4 avenue Foch'), '10/12 rue Mazagran, 4 avenue Foch');
});
test('les villes sont propres', () => {
  assert.deepEqual(['PARIS 06', 'Paris 19', 'NOISY-LE-SEC', 'Vandœuvre-lès-Nancy', 'LE BOURGET', 'SAINT-DENIS', 'L\'HAY LES ROSES'].map(niceCity),
    ['Paris', 'Paris', 'Noisy-le-Sec', 'Vandœuvre-lès-Nancy', 'Le Bourget', 'Saint-Denis', "L'Hay les Roses"]);
});
test('les noms en majuscules sont adoucis, les autres intacts', () => {
  assert.equal(niceName('LES DÉLICES DE LA FORGE ROYALE'), 'Les Délices de la Forge Royale');
  assert.equal(niceName("O'Tacos"), "O'Tacos");
  assert.equal(niceName('KFC'), 'KFC');
});
test('une même adresse écrite autrement a la même clé', () => {
  assert.equal(addressKey("228 Rue Jeanne d'Arc"), addressKey('228, rue Jeanne d’Arc'));
  assert.equal(addressKey('Place Carnot'), '');
});

const at = (name, more = {}) => ({ id: name, name, city: 'Nancy', zip: '54000', lat: 48.69, lng: 6.18, ...more });
test('une catégorie sans resto dans la zone est absente, quelle qu’elle soit', () => {
  const paris = mergeAll({ avs: [at('Dragon Wok')], assalam: [], mine: [], osm: [at('Yara', { halal: 'yes' })] }, at('c'));
  assert.deepEqual(Object.keys(countKinds(paris)).sort(), ['avs', 'declared']);
  const avecAjout = mergeAll({ avs: [at('Dragon Wok')], mine: [at('Chez moi', { cert: 'autre' })] }, at('c'));
  assert.equal(countKinds(avecAjout).mine, 1);
});
test('un ancien nom à la même adresse est signalé', () => {
  const out = mergeAll({ assalam: [at('Da Zietto', { address: '228 Rue Jeanne d’Arc' })], osm: [at('Dolce Pizza', { address: "228 Rue Jeanne d'Arc", halal: 'yes' })] }, at('c'));
  assert.equal(out.find((r) => r.name === 'Dolce Pizza').sameDoor, 'Da Zietto');
});
test('un agrément retiré est signalé, sauf si le resto est certifié ou ailleurs', () => {
  const w = [{ name: 'Big Food', address: '15 Boulevard Maurice Thorez', zip: '93000' }];
  const spot = { address: '15 bd Maurice Thorez', zip: '93000', halal: 'yes' };
  assert.equal(mergeAll({ osm: [at('Big Food', spot)] }, at('c'), w)[0].withdrawn, true);
  assert.equal(mergeAll({ osm: [at('Big Food', { ...spot, zip: '54000' })] }, at('c'), w)[0].withdrawn, false);
  assert.equal(mergeAll({ osm: [at('Big Food', { ...spot, address: '' })] }, at('c'), [{ ...w[0], address: 'Centre commercial' }])[0].withdrawn, false);
  assert.ok(!mergeAll({ avs: [at('Big Food', spot)] }, at('c'), w)[0].withdrawn);
});
