import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createHandler } from './server.mjs';

test('en ligne, la carte s’ouvre directement et rien ne s’enregistre sur le serveur', async () => {
  const server = http.createServer(createHandler({ online: true })).listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  const at = `http://127.0.0.1:${server.address().port}`, zone = '?lat=48.69&lng=6.18&radius=5';
  try {
    assert.equal((await fetch(at)).status, 200);
    const osm = await fetch(`${at}/api/source/osm${zone}`);
    assert.equal(osm.status, 200);
    assert.ok((await osm.json()).items.length > 0);
    assert.deepEqual((await (await fetch(`${at}/api/source/mine${zone}`)).json()).items, []);
    assert.equal((await fetch(`${at}/api/mine`, { method: 'POST', headers: { origin: 'https://ailleurs.fr' }, body: '{}' })).status, 403);
  } finally { server.close(); createHandler(); }
});
test('l’icône de l’écran d’accueil : chaque image annoncée existe, à la bonne taille', async () => {
  const server = http.createServer(createHandler({ online: true })).listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  const at = `http://127.0.0.1:${server.address().port}`;
  const side = async (src) => {
    const res = await fetch(at + src);
    assert.equal(res.status, 200, src);
    assert.match(res.headers.get('content-type'), /^image\/png/);
    const b = Buffer.from(await res.arrayBuffer());
    return `${b.readUInt32BE(16)}x${b.readUInt32BE(20)}`; // largeur et hauteur écrites en tête du PNG
  };
  try {
    const html = await (await fetch(at)).text();
    const res = await fetch(at + html.match(/rel="manifest" href="([^"]+)"/)[1]);
    assert.match(res.headers.get('content-type'), /^application\/manifest\+json/);
    const app = await res.json();
    assert.equal(app.display, 'standalone');
    for (const i of app.icons) assert.equal(await side(i.src), i.sizes);
    assert.equal(await side(html.match(/rel="apple-touch-icon" href="([^"]+)"/)[1]), '180x180');
  } finally { server.close(); createHandler(); }
});
