import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { matchResto, findRestos, closeNames, pickCities, decide, typos, GOOD } from './public/recherche.js';

const r = (name, city = 'Paris', more = {}) => ({ id: name + city, name, city, zip: '75000', address: '', lat: 48, lng: 2, ...more });

test('un accent, un espace, une apostrophe ou une faute n’empêchent pas de trouver', () => {
  const cases = [['kai sabai', 'Kaï Sabaï'], ['KAÏSABAÏ', 'Kaï Sabaï'], ['otacos', 'O’Tacos'], ['o tacos', "O'Tacos"], ['dragonwok', 'Dragon Wok'], ['dragon wock', 'Dragon Wok'],
    ['quik', 'Quick'], ['qiuck', 'Quick'], ['kwick', 'Quick'], ['tasty krousti', 'Tasty Crousty'], ['magnifico', 'Magnifiko'], ['piccolo magnifiko', 'Magnifiko Picolo'], ['pidelice', 'Pidélice'], ['istambul', 'Istanbul Kebab'], ['restaurant dragon wok', 'Dragon Wok'], ['méditeranée', 'Le Méditerranée']];
  for (const [typed, name] of cases) assert.ok(matchResto(typed, r(name)) >= 0.7, `${typed} -> ${name} : ${matchResto(typed, r(name))}`);
});
test('un nom différent n’est pas proposé', () => {
  for (const [typed, name] of [['quick', 'Pizza Hut'], ['kfc', 'KFT'], ['yara', 'Zara Grill Marrakech Palace'], ['dragon wok', 'Dragon Kebab'], ['nancy', 'Dragon Wok'], ['', 'Quick'], ['zzzzqq', 'SSK Abarki']]) assert.equal(matchResto(typed, r(name)), 0, `${typed} -> ${name}`);
});
test('le nom avec une ville ou un code postal précise la recherche', () => {
  const nancy = r('Quick', 'Nancy', { zip: '54000' }), paris = r('Quick', 'Paris');
  for (const q of ['quick nancy', 'nancy quick', 'quick 54000', 'quik nanci']) assert.ok(matchResto(q, nancy) >= 0.7 && matchResto(q, paris) === 0, q);
  assert.equal(matchResto('nancy', nancy), 0, 'une ville seule ne cherche pas un resto');
});
test('le nom exact passe avant les noms proches, puis le plus près', () => {
  const list = [r('Quick Sushi Wok Palace', 'A', { d: 1 }), r('Quick', 'B', { d: 300 }), r('Quick', 'C', { d: 2 })];
  const { bySource, best } = findRestos('quick', { osm: list }, (x) => x.d);
  assert.deepEqual(bySource.osm.map((x) => x.city), ['C', 'B', 'A']);
  assert.ok(best >= GOOD);
});
test('quand rien ne correspond, les noms ressemblants sont proposés', () => {
  assert.deepEqual(closeNames('margnifikoo palas', [r('Magnifiko Palace'), r('Quick'), r('Yara')]), ['Magnifiko Palace']);
  assert.deepEqual(closeNames('xxxxxx', [r('Quick')]), []);
});
test('ville, adresse ou resto : le bon choix', () => {
  const f = (label, population) => ({ properties: { label, city: label, postcode: '1', population, type: 'municipality' }, geometry: { coordinates: [2, 48] } });
  assert.equal(decide('Paris', pickCities('Paris', [f('Paris', 2e6)]), matchResto('Paris', r('Paris Kebab', 'Lille'))), 'place');
  assert.equal(decide('marseile', pickCities('marseile', [f('Marseille', 8e5), f('Marseillette', 700)]), matchResto('marseile', r('Marseille Kebab', 'Lille'))), 'place');
  assert.equal(pickCities('marseile', [f('Marseillette', 700), f('Marseille', 8e5)])[0].label, 'Marseille');
  assert.equal(decide('quick', [], 1), 'resto');
  assert.equal(decide('12 rue Saint-Jean Nancy', [{ score: 0.97 }], 0.75), 'place');
  assert.equal(decide('zzz', [{ score: 0.4 }], 0), 'none');
});
test('les fautes sont comptées juste', () => {
  assert.deepEqual([typos('quick', 'quick', 2), typos('quick', 'qiuck', 2), typos('quick', 'quik', 2), typos('abcdef', 'uvwxyz', 2)], [0, 1, 1, 3]);
});
test('chercher dans toute la France reste rapide', () => {
  const { items } = JSON.parse(readFileSync(new URL('./donnees/osm-france.json', import.meta.url), 'utf8'));
  findRestos('quick', { osm: items }, () => 0);
  const t = performance.now();
  const { bySource } = findRestos('tasty krousti nancy', { osm: items }, () => 0);
  closeNames('introuvablissime', items);
  assert.ok(performance.now() - t < 500, `${Math.round(performance.now() - t)} ms`);
  assert.ok(bySource !== undefined);
});
