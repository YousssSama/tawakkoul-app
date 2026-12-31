import test from 'node:test';
import assert from 'node:assert/strict';
import { findCerts, toText, SKIP } from './outils/maj-viande.mjs';

const names = (html) => findCerts(toText(html)).map((c) => c.name);

test('un certificateur nommé près de la viande est reconnu', () => {
  assert.deepEqual(names('<p>Toutes nos viandes sont certifiées <b>AVS</b>.</p>'), ['AVS']);
  assert.deepEqual(names('<p>Poulet halal Achahada et bœuf HMC</p>'), ['Achahada', 'HMC']);
});
test('le sigle AVS sans rapport avec la viande est ignoré', () => {
  assert.deepEqual(names('<p>AVS Informatique a réalisé ce site internet.</p>'), []);
});
test('une phrase négative ne compte pas', () => {
  assert.deepEqual(names('<p>Notre viande est halal mais non certifiée AVS.</p>'), []);
});
test('les commentaires et scripts de la page ne comptent pas', () => {
  assert.deepEqual(names('<!-- viande halal AVS --><script>"viande AVS"</script><p>Bienvenue</p>'), []);
});
test('les mosquées de Paris et d’Évry ne sont pas reconnues comme labels', () => {
  assert.deepEqual(names('<p>Viande halal certifiée par la Mosquée de Paris (SFCVH) et la Mosquée d’Évry (ACMIF)</p>'), []);
  assert.deepEqual(names('<p>Poulet halal Mosquée de Paris, bœuf halal AVS</p>'), ['AVS']);
});
test('halal sans certificateur ne donne rien', () => {
  assert.deepEqual(names('<p>Restaurant 100 % halal</p>'), []);
});
test('« certification AVS non trouvée » ne compte pas', () => {
  assert.deepEqual(names('<p>Certification externe de la viande (AVS, Achahada…) Non trouvée</p>'), []);
});
test('les accents codés sont lus', () => {
  assert.match(toText('<p>fra&icirc;che r&ocirc;tisserie go&ucirc;ts</p>'), /fraîche rôtisserie goûts/);
});
test('Halal Services et Alajna sont reconnus, pas l’expression anglaise', () => {
  assert.deepEqual(names('<p>Viande certifiée Halal-Services et poulet halal Al Ajna</p>'), ['Halal Services', 'Alajna']);
  assert.deepEqual(names('<p>We offer halal services for your wedding</p>'), []);
});
test('une page d’annuaire n’est jamais prise pour le site du resto', () => {
  assert.ok(SKIP.test('mon-resto-halal.com') && SKIP.test('www.pagesjaunes.fr'));
  assert.ok(!SKIP.test('monresto-halal.fr'));
});
