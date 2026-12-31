// Lecture prudente de pages web inconnues : jamais vers le réseau local, taille et durée limitées.
import http from 'node:http';
import https from 'node:https';
import dns from 'node:dns';
import net from 'node:net';
import zlib from 'node:zlib';

const UA = 'carte-halal-locale/1.0';
const MAX_BYTES = 3_000_000;
const MAX_HOPS = 5;

const blocked = new net.BlockList();
for (const [ip, bits] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12],
  ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 3]]) blocked.addSubnet(ip, bits, 'ipv4');
// En IPv6, seules les adresses publiques (2000::/3) sont acceptées, moins les tunnels qui peuvent cacher une adresse IPv4.
const publicV6 = new net.BlockList();
publicV6.addSubnet('2000::', 3, 'ipv6');
for (const [ip, bits] of [['2001::', 32], ['2001:db8::', 32], ['2002::', 16]]) blocked.addSubnet(ip, bits, 'ipv6');

export function isPublic(ip) {
  const mapped = ip.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i);
  if (mapped) return isPublic(mapped[1]);
  if (net.isIPv4(ip)) return !blocked.check(ip, 'ipv4');
  return net.isIPv6(ip) && publicV6.check(ip, 'ipv6') && !blocked.check(ip, 'ipv6');
}

// Un vrai nom de domaine, sur le port habituel. Refuse « localhost » et les adresses IP écrites en chiffres.
export const isWebSite = (u) => /^https?:$/.test(u.protocol) && !u.port && !u.username && /\.[a-z][a-z0-9-]*[a-z0-9]$/i.test(u.hostname);

// L'adresse vérifiée est celle qui sert à la connexion : le site ne peut pas en changer entre les deux.
function publicLookup(host, options, done) {
  dns.lookup(host, { ...options, all: true }, (err, list) => {
    if (err) return done(err);
    if (!list.length || !list.every((a) => isPublic(a.address))) return done(new Error('adresse locale refusée'));
    if (options.all) done(null, list);
    else done(null, list[0].address, list[0].family);
  });
}

const DECODERS = { gzip: zlib.createGunzip, 'x-gzip': zlib.createGunzip, deflate: zlib.createInflate, br: zlib.createBrotliDecompress };
function open(url, lookup, signal) {
  return new Promise((resolve, reject) => {
    const headers = { 'User-Agent': UA, Accept: 'text/html,text/plain', 'Accept-Encoding': 'gzip, deflate, br' };
    (url.protocol === 'https:' ? https : http).get(url, { headers, lookup, signal }, resolve).on('error', reject);
  });
}

// check et lookup ne changent que dans les tests, qui lisent un serveur local.
export async function readPage(address, { check = isWebSite, lookup = publicLookup, timeout = 9000 } = {}) {
  const signal = AbortSignal.timeout(timeout);
  let url = new URL(address);
  for (let hop = 0; hop <= MAX_HOPS; hop++) {
    if (!check(url)) throw new Error('adresse refusée');
    const res = await open(url, lookup, signal);
    if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location) {
      res.destroy();
      url = new URL(res.headers.location, url);
      continue;
    }
    if (res.statusCode < 200 || res.statusCode > 299) { res.destroy(); throw new Error(String(res.statusCode)); }
    if (!/text\/(html|plain)/.test(res.headers['content-type'] || '')) { res.destroy(); throw new Error('type'); }
    return { url: url.href, body: await readBody(res) };
  }
  throw new Error('trop de redirections');
}

// Compte les octets une fois décompressés et coupe dès la limite.
function readBody(res) {
  return new Promise((resolve, reject) => {
    const decoder = DECODERS[(res.headers['content-encoding'] || '').trim().toLowerCase()]?.();
    const stream = decoder ? res.pipe(decoder) : res;
    const chunks = [];
    let size = 0;
    const finish = () => { resolve(Buffer.concat(chunks).subarray(0, MAX_BYTES).toString('utf8')); res.destroy(); decoder?.destroy(); };
    stream.on('data', (c) => { chunks.push(c); size += c.length; if (size >= MAX_BYTES) finish(); });
    stream.on('end', finish);
    for (const s of new Set([res, stream])) s.on('error', (e) => { reject(e); res.destroy(); decoder?.destroy(); });
    res.on('aborted', () => reject(new Error('connexion coupée')));
  });
}

// Règle de robots.txt : « * » remplace n'importe quoi, « $ » marque la fin. Sans expression régulière, donc toujours rapide.
export function matchesRule(rule, pathname) {
  const toEnd = rule.endsWith('$');
  const parts = (toEnd ? rule.slice(0, -1) : rule).split('*');
  if (!pathname.startsWith(parts[0])) return false;
  if (parts.length === 1) return !toEnd || pathname === parts[0];
  let at = parts[0].length;
  const last = toEnd ? parts.pop() : null;
  for (const part of parts.slice(1)) {
    const found = pathname.indexOf(part, at);
    if (found < 0) return false;
    at = found + part.length;
  }
  return last === null || (pathname.length - last.length >= at && pathname.endsWith(last));
}

// Respecte robots.txt : règles du groupe « * »
export async function allowedBy(origin) {
  let rules = [];
  try {
    const { body } = await readPage(`${origin}/robots.txt`);
    let mine = false, reading = false;
    for (const line of body.split(/\r?\n/)) {
      const [, k, v] = line.match(/^\s*([a-z-]+)\s*:\s*([^#]*)/i) || [];
      if (!k) continue;
      if (/^user-agent$/i.test(k)) { mine = (reading ? false : mine) || v.trim() === '*'; reading = false; }
      else { reading = true; if (mine && /^disallow$/i.test(k) && v.trim()) rules.push(v.trim().slice(0, 500)); }
    }
  } catch { /* pas de robots.txt lisible : rien d'interdit */ }
  rules = rules.slice(0, 1000);
  return (p) => !rules.some((r) => matchesRule(r, p.slice(0, 2000)));
}

// Enlève les commentaires, scripts et styles en un seul passage, même si une balise n'est jamais fermée.
export function dropBlocks(html) {
  const opening = /<!--|<(script|style|noscript|svg)\b/gi;
  const never = new Set(); // balises dont on sait qu'il n'y a plus de fermeture
  let out = '', at = 0;
  for (let m; (m = opening.exec(html)); ) {
    const name = m[1]?.toLowerCase() || '--';
    if (never.has(name)) continue;
    const closing = name === '--' ? /-->/g : new RegExp(`</${name}>`, 'gi');
    closing.lastIndex = opening.lastIndex;
    if (!closing.exec(html)) { never.add(name); continue; }
    out += `${html.slice(at, m.index)} `;
    at = opening.lastIndex = closing.lastIndex;
  }
  return out + html.slice(at);
}

// Balises d'un type avec leurs attributs, et le texte qui suit : [{ tag, after }]
export function* tagsOf(html, name) {
  for (const m of html.matchAll(new RegExp(`<${name}\\b[^<>]{0,4000}>`, 'gi'))) {
    const end = m.index + m[0].length;
    yield { tag: m[0], after: html.slice(end, end + 500).split(/<\/a>/i)[0] };
  }
}
export const attribute = (tag, name) => tag.match(new RegExp(`\\s${name}="([^"]*)"`, 'i'))?.[1] || '';
