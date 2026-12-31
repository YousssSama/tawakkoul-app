import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { CERTIFS } from './public/certifs.js';
import { LABELS } from './public/merge.js';
import { findCerts } from './outils/maj-viande.mjs';

const [listed, announced, refused] = CERTIFS;
test('chaque label suivi sur la carte a sa description, et aucun autre n’a de tampon', () => {
  assert.deepEqual(listed.items.map((c) => c.id), LABELS);
  assert.ok(listed.items.every((c) => c.stamp));
  assert.ok([...announced.items, ...refused.items].every((c) => !c.stamp));
});
test('les labels dits « reconnus » le sont vraiment, les écartés jamais', () => {
  for (const c of [...announced.items, ...['HAC', 'Khalis', 'Halal Verif', 'Deeni'].map((name) => ({ name }))]) {
    const name = c.name.replace(/.*\((.+)\)/, '$1');
    assert.equal(findCerts(`Notre viande halal est certifiée ${name}.`).length, 1, name);
  }
  for (const n of ['Mosquée de Paris', 'SFCVH', 'Mosquée d’Évry', 'HQC', 'Halal Correct', 'EIHC', 'HFCE', 'Halal Expertise', 'EuroHalal', 'Service Contrôle Halal']) assert.deepEqual(findCerts(`Notre viande halal est certifiée ${n}.`), []);
});
test('chaque description cite sa source, ou dit qu’elle vient de Tawakkoul', () => {
  for (const c of CERTIFS.flatMap((g) => g.items)) assert.ok(c.url?.startsWith('https://') || /Tawakkoul/.test(c.who), c.name);
});
test('le formulaire et le serveur acceptent les mêmes certificats', async () => {
  const page = await readFile('public/index.html', 'utf8'), server = await readFile('server.mjs', 'utf8');
  const form = [...page.split('name="cert"')[1].split('</select>')[0].matchAll(/value="(\w+)"/g)].map((m) => m[1]);
  assert.deepEqual(form, [...server.match(/^const CERTS = \[(.+)\]/m)[1].matchAll(/'(\w+)'/g)].map((m) => m[1]));
});
