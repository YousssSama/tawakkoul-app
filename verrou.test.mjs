import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { isOpen, unlock } from './verrou.mjs';
import { createHandler } from './server.mjs';

const SECRET = 'un-mot-de-passe-long';
const cookie = unlock(SECRET, SECRET).split(';')[0];
test('seul le bon mot de passe ouvre', () => {
  assert.ok(isOpen(`autre=1; ${cookie}`, SECRET));
  for (const typed of ['', 'faux', undefined, null, [SECRET], { length: 20 }]) assert.equal(unlock(typed, SECRET), null);
  for (const c of ['', undefined, 'acces=', 'acces=faux', `x${cookie}`]) assert.equal(isOpen(c, SECRET), false);
});
test('changer le mot de passe déconnecte, et un mot de passe absent ou court ferme tout', () => {
  assert.equal(isOpen(cookie, 'un-autre-mot-de-passe'), false);
  for (const s of [undefined, '', 'court']) { assert.equal(unlock(s, s), null); assert.equal(isOpen(cookie, s), false); }
});
test('en ligne, aucune donnée ne sort sans mot de passe', async () => {
  process.env.MOT_DE_PASSE = SECRET;
  const server = http.createServer(createHandler({ online: true })).listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  const at = `http://127.0.0.1:${server.address().port}`, zone = '?lat=48.69&lng=6.18&radius=5';
  try {
    for (const p of ['config', `source/osm${zone}`, `source/mine${zone}`, 'search?q=quick&lat=48&lng=2', 'photos?lat=48&lng=2&ids=a', 'street?lat=48&lng=2', 'geocode?q=nancy', 'inconnu']) {
      assert.equal((await fetch(`${at}/api/${p}`)).status, 401, p);
    }
    const ok = await fetch(`${at}/api/source/osm${zone}`, { headers: { cookie } });
    assert.equal(ok.status, 200);
    assert.ok((await ok.json()).items.length > 0);
  } finally { server.close(); delete process.env.MOT_DE_PASSE; createHandler(); }
});
