import test from 'node:test';
import assert from 'node:assert/strict';
import { findImages, pickStreet, bearing } from './photos.mjs';
import { siteOf } from './osm.mjs';

const base = new URL('https://resto.fr/menu/');
test('les photos du site sont gardées, pas les logos ni les pictogrammes', () => {
  const html = `<meta property="og:image" content="https://resto.fr/salle.png?a=1&amp;b=2">
    <img src="/img/logo.jpg"><img src="/img/icon-tel.webp"><img src="plat.jpg"><img src="/deco.png"><img src="/mini.jpg" width="80">
    <img src="data:image/gif;base64,R0" data-src="/paresseux.webp"><img src="http://resto.fr/ancien.jpg">`;
  assert.deepEqual(findImages(html, base), ['https://resto.fr/salle.png?a=1&b=2', 'https://resto.fr/menu/plat.jpg', 'https://resto.fr/paresseux.webp']);
});
test('une même photo en plusieurs tailles ne compte qu’une fois, et on prend la plus grande raisonnable', () => {
  assert.deepEqual(findImages('<img src="/a-300x200.jpg"><img src="/a-1024x680.jpg">', base).length, 1);
  assert.deepEqual(findImages('<img src="/a.jpg" srcset="/a-400.jpg 400w, /a-1200.jpg 1200w, /a-4000.jpg 4000w">', base), ['https://resto.fr/a-1200.jpg']);
});
test('aucune image vers la machine ou le réseau local', () => {
  assert.deepEqual(findImages('<img src="https://127.0.0.1/a.jpg"><img src="https://localhost/a.jpg"><img src="https://u:p@x.fr/a.jpg"><img src="javascript:a.jpg">', base), []);
});
test('une page piégée reste rapide à lire', () => {
  const t = Date.now();
  assert.ok(findImages('<img src="/x.jpg" '.repeat(100_000) + '<img src="/a.jpg">'.repeat(50_000), base).length <= 8);
  assert.ok(Date.now() - t < 2000);
});
test('la vue de rue se tourne vers le resto', () => {
  assert.equal(Math.round(bearing({ lat: 48, lng: 2 }, { lat: 48.001, lng: 2 })), 0);
  assert.equal(Math.round(bearing({ lat: 48, lng: 2 }, { lat: 48, lng: 2.001 })), 90);
  const view = (fov, lat, more = {}) => ({ id: 'x', geometry: { coordinates: [2, lat] }, assets: { sd: { href: 'https://p.fr/sd.jpg' } }, properties: { datetime: new Date().toISOString(), 'view:azimuth': 90, 'pers:interior_orientation': { field_of_view: fov }, ...more } });
  const resto = { lat: 48.0001, lng: 2 }; // 11 m au nord ; l'appareil regarde à l'est
  assert.equal(pickStreet([view(360, 48)], resto).at, 0.25);
  assert.equal(pickStreet([view(70, 48)], resto), null);
  assert.equal(pickStreet([view(360, 47.99)], resto), null);
  assert.equal(pickStreet([view(360, 48, { datetime: '2015-01-01' })], resto), null);
});
test('un e-mail à la place du site n’est jamais gardé', () => {
  assert.equal(siteOf('contact@exemple.com'), '');
  assert.equal(siteOf('no'), '');
  assert.equal(siteOf('www.resto.fr'), 'www.resto.fr');
  assert.equal(siteOf('https://resto.fr/a?b=1;https://autre.fr'), 'https://resto.fr/a?b=1');
});
