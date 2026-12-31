import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import dns from 'node:dns';
import zlib from 'node:zlib';
import { readPage, isPublic, isWebSite, matchesRule, dropBlocks } from './outils/lire-page.mjs';
import { toText, usefulLinks } from './outils/maj-viande.mjs';
import { text } from './osm.mjs';

const quick = (job) => { const t = performance.now(); job(); assert.ok(performance.now() - t < 1500, 'trop lent'); };

test('les adresses du réseau local sont refusées', () => {
  for (const ip of ['127.0.0.1', '10.1.2.3', '172.20.0.1', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '::1', '::', 'fe80::1', 'fd00::1', '::ffff:127.0.0.1', '::ffff:7f00:1', '2002:7f00:1::']) assert.equal(isPublic(ip), false, ip);
  for (const ip of ['8.8.8.8', '172.32.0.1', '2001:4860:4860::8888']) assert.equal(isPublic(ip), true, ip);
});
test('seul un vrai nom de domaine est lu', () => {
  for (const u of ['http://localhost/', 'http://127.0.0.1/', 'http://2130706433/', 'http://[::1]/', 'ftp://a.fr/', 'http://a.fr:8080/']) assert.equal(isWebSite(new URL(u)), false, u);
  for (const u of ['https://omabeaurepaire.com/', 'https://exemple.xn--p1ai/']) assert.equal(isWebSite(new URL(u)), true, u);
});
test('redirections, taille et nom qui pointe vers le réseau local', async () => {
  const bomb = zlib.gzipSync(Buffer.alloc(40_000_000, 'a'));
  const server = http.createServer((req, res) => {
    if (req.url === '/interne') return res.writeHead(302, { Location: 'http://127.0.0.1/' }).end();
    if (req.url === '/boucle') return res.writeHead(302, { Location: '/boucle' }).end();
    if (req.url === '/bombe') return res.writeHead(200, { 'Content-Type': 'text/html', 'Content-Encoding': 'gzip' }).end(bomb);
    res.writeHead(200, { 'Content-Type': 'text/html' }).end('viande AVS');
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://localhost:${server.address().port}`;
  const local = { check: (u) => u.hostname === 'localhost', lookup: dns.lookup };
  try {
    assert.equal((await readPage(`${base}/`, local)).body, 'viande AVS');
    assert.equal((await readPage(`${base}/bombe`, local)).body.length, 3_000_000);
    await assert.rejects(readPage(`${base}/interne`, local), /adresse refusée/);
    await assert.rejects(readPage(`${base}/boucle`, local), /trop de redirections/);
    await assert.rejects(readPage(`${base}/`, { check: () => true }), /adresse locale refusée/);
  } finally { server.closeAllConnections(); server.close(); }
});
test('les règles de robots.txt sont suivies, même tordues', () => {
  const cases = [['/', '/a', true], ['/prive', '/prive/x', true], ['/prive', '/public', false], ['/*.pdf$', '/a/b.pdf', true], ['/*.pdf$', '/a.pdf/x', false], ['/a*b', '/a1b2', true], ['/a$', '/ab', false], ['/a*a$', '/a', false]];
  for (const [rule, p, expected] of cases) assert.equal(matchesRule(rule, p), expected, `${rule} ${p}`);
  quick(() => matchesRule(`/${'*a'.repeat(250)}*b$`, `/${'a'.repeat(2000)}`));
});
test('une page piégée ne bloque pas la lecture', () => {
  assert.equal(dropBlocks('a<!-- x -->b<SCRIPT>y</script>c<style>d').replace(/ /g, ''), 'abc<style>d');
  for (const piece of ['<!--', '<script>', '<', '<a ', '<meta ', '<meta name="description" ']) quick(() => toText(piece.repeat(Math.floor(3_000_000 / piece.length))));
});
test('un code de caractère impossible ne fait rien planter', () => {
  assert.equal(text('Chez &#9999999999; Ali &#233;'), 'Chez Ali é');
});
test('des milliers de liens et de règles ne bloquent pas la lecture', () => {
  const base = new URL('https://a.fr/');
  const page = '<a href="/faq">FAQ</a><a href="/prive/halal">x</a><a href="/halal">Halal</a><a href="/halal">Halal</a><a href="https://b.fr/halal">y</a>';
  assert.deepEqual(usefulLinks(page, base, (p) => !p.startsWith('/prive')), ['https://a.fr/halal', 'https://a.fr/faq']);
  const rules = Array.from({ length: 1000 }, () => `/${'*a'.repeat(249)}*b`);
  let trap = '';
  for (let i = 0; trap.length < 3_000_000; i++) trap += `<a href="/halal${i}${i % 50 ? '' : 'a'.repeat(1900)}">`;
  let asked = 0;
  quick(() => usefulLinks(trap, base, (p) => { asked++; return !rules.concat('/halal').some((r) => matchesRule(r, p)); }));
  assert.equal(asked, 200);
});
