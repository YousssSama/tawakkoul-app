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
