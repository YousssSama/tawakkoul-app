// Serveur de la carte des restos halal. Aucune dépendance : node server.mjs
// Sur Vercel, api/index.mjs lance le même code en ligne, sans écrire aucun fichier.
import http from 'node:http';
import { readFile, writeFile, mkdir, rename } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { randomUUID } from 'node:crypto';
import { distanceKm } from './public/merge.js';
import { pickCities, findRestos, closeNames } from './public/recherche.js';
import { sitePhotos, streetView } from './photos.mjs';
import { request } from './web.mjs';
import { text, fetchOsm, fetchAll } from './osm.mjs';
import { communeFeatures, abroadTyped, abroadAddress, asPlace, tidy, withAlias } from './pays.mjs';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(ROOT, 'public');
const MINE = path.join(ROOT, 'donnees', 'mes-restos.json');
const PORT = Number(process.env.PORT) || 4180;
const MIN = 60_000;
let online = false;

// ---------- outils ----------
const cache = new Map();
function cached(key, ttl, load) {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < ttl) return hit.value;
  if (cache.size > 200) cache.clear();
  // On garde la promesse : deux recherches simultanées ne font qu'un appel. Un échec n'est pas gardé.
  const value = load().catch((e) => { cache.delete(key); throw e; });
  cache.set(key, { at: Date.now(), value });
  return value;
}

const getJson = async (url, options) => JSON.parse(await request(url, options));

const near = (list, lat, lng, radius) =>
  list.filter((r) => Number.isFinite(r.lat) && Number.isFinite(r.lng) && distanceKm(r, { lat, lng }) <= radius);

// ---------- sources ----------
async function avs({ lat, lng, radius }) {
  const all = await cached('avs', 60 * MIN, async () => {
    const rows = await getJson('https://equinox.avs.fr/v1/common/partners?type=2');
    // On ne garde que les infos du restaurant : le flux contient aussi des contacts personnels.
    return rows
      .filter((r) => r.active && r.displayInTheWebSite)
      .map((r) => ({
        id: `avs-${r.id}`, name: text(r.name), address: text(r.address), zip: text(r.zipCode), city: text(r.city),
        lat: Number(r.latitude), lng: Number(r.longitude), ref: text(r.agreementNumber), site: text(r.webSite),
        link: 'https://avs.fr/etablissements/',
      }));
  });
  return { items: near(all, lat, lng, radius) };
}

// ARGML et Achahada : une seule requête, celle que fait leur propre carte publique.
// Le résultat ne reste que quelques minutes en mémoire, rien n'est enregistré.
// Ces cartes donnent aussi une image par resto : une photo de façade chez l'un, souvent un logo chez l'autre.
function storeImage(thumb, own) {
  const src = text(String(thumb || '').match(/src="([^"]+)"/)?.[1]);
  return /^https:/.test(src) && !own.test(src) ? src : '';
}
function storeLocator({ key, base, max, link, filter, own, image = (u) => u }) {
  return ({ lat, lng, radius }) =>
    cached(`${key}:${lat.toFixed(3)},${lng.toFixed(3)},${radius}`, 10 * MIN, async () => {
      const q = new URLSearchParams({ action: 'store_search', lat, lng, max_results: max, search_radius: radius });
      if (filter) q.set('filter', filter);
      // Ces cartes répondent 0 quand il n'y a aucun resto dans la zone (une panne donne une erreur HTTP).
      const rows = (await getJson(`${base}/wp-admin/admin-ajax.php?${q}`)) || [];
      if (!Array.isArray(rows)) throw new Error('réponse inattendue');
      const items = rows.map((r) => ({
        id: `${key}-${r.id}`, name: text(r.store), address: text([r.address, r.address2].filter(Boolean).join(', ')),
        zip: text(r.zip), city: text(r.city), lat: Number(r.lat), lng: Number(r.lng), phone: text(r.phone), link,
        photo: image(storeImage(r.thumb, own)),
      }));
      return { items: near(items, lat, lng, radius), capped: rows.length >= max };
    });
}
const argml = storeLocator({
  key: 'argml', base: 'https://argml.com', max: 25, link: 'https://argml.com/certifies/les-restaurants-certifies/', own: /logo/i,
});
const achahada = storeLocator({
  key: 'achahada', base: 'https://achahada.com', max: 20, link: 'https://achahada.com/les-restaurants/', filter: '29',
  own: /cropped-main_logo/i, image: (u) => u.replace(/-\d+x\d+(?=\.\w+$)/, ''), // la vignette fait 150 px, on prend l'original
});

// OpenStreetMap : la France et ses voisins sont gardés dans un fichier local, relu en arrière-plan une fois par semaine.
const OSM_FILE = path.join(ROOT, 'donnees', 'osm.json');
const WEEK = 7 * 24 * 60 * MIN;
let france = null, refreshing = null;
function refreshFrance() {
  refreshing ||= fetchAll(france?.items)
    .then(async (items) => {
      if (items.length < 1000) throw new Error('liste anormalement courte, ancienne liste gardée');
      france = { at: Date.now(), items };
      await writeSafe(OSM_FILE, JSON.stringify(france));
      console.log('OpenStreetMap à jour :', items.length, 'restos');
    })
    .catch((e) => console.error('[osm] mise à jour impossible :', e.message))
    .finally(() => { setTimeout(() => { refreshing = null; }, 60 * MIN).unref(); });
  return refreshing;
}
// Restos notés halal (OpenStreetMap, Overture, annonces) alors que leur propre site dit que ce n'est vrai que d'une partie
// de la carte, ou nomme un organisme non retenu (body).
async function corrected(items) {
  const list = await cached('corrections', 5 * MIN, () => readFile(path.join(ROOT, 'donnees', 'corrections.json'), 'utf8').then(JSON.parse)
    .catch((e) => { if (e.code === 'ENOENT') return []; throw e; }));
  const byId = new Map(list.map((c) => [c.id, c]));
  return items.map((r) => (byId.has(r.id) ? { ...r, halal: 'unknown', partly: byId.get(r.id) } : r));
}

async function osm({ lat, lng, radius }) {
  france ||= await readFile(OSM_FILE, 'utf8').then(JSON.parse).catch(() => null);
  if (!online && (!france || Date.now() - france.at > WEEK)) refreshFrance();
  if (france) return { items: await corrected(near(france.items, lat, lng, radius)), updated: new Date(france.at).toISOString().slice(0, 10), fixed: online };
  // Tout premier lancement, sans fichier : on lit seulement la zone demandée.
  return { items: await cached(`osm:${lat.toFixed(3)},${lng.toFixed(3)},${radius}`, 60 * MIN, () => fetchOsm(`(around:${radius * 1000},${lat},${lng})`)) };
}

// Agréments retirés, publiés par Achahada. Liste nationale, lue en direct et gardée une journée en mémoire.
async function withdrawn() {
  const items = await cached('withdrawn', 24 * 60 * MIN, async () => {
    const html = await request('https://achahada.com/resiliations/');
    const list = [...html.matchAll(/<h5[^>]*>([\s\S]*?)<\/h5>\s*<p[^>]*>([\s\S]*?)<\/p>/gi)]
      .map(([, name, address]) => ({ name: text(name), address: text(address), zip: text(address).match(/\b\d{5}\b/g)?.at(-1) || '' }))
      .filter((r) => r.name && r.zip)
      .map((r) => ({ ...r, address: r.address.slice(0, r.address.lastIndexOf(r.zip)).trim() }));
    if (!list.length) throw new Error('la page a changé, aucune fiche lue');
    return list;
  });
  return { items };
}

// Mosquée Assalam de Tomblaine : label local de la métropole de Nancy. La page n'a pas de positions,
// on les retrouve d'après l'adresse.
const ASSALAM = 'https://mosqueetomblaine.fr/certification-halal/';
const NAMES = {
  maddak: 'Maddak', caketus: 'Caketus', pidelice: 'Pidélice', harlem: 'Harlem Smash', 'a lancienne': 'À L’Ancienne', omiam: 'Omiam',
  osaka: 'Osaka', 'resto burger': 'Resto Burger', minko: 'Minko', 'da zietto': 'Da Zietto',
};
async function assalam({ lat, lng, radius }) {
  // Label limité à la métropole de Nancy : inutile de lire la page ailleurs.
  if (distanceKm({ lat, lng }, { lat: 48.6921, lng: 6.1844 }) > radius + 25) return { items: [] };
  const all = await cached('assalam', 12 * 60 * MIN, async () => {
    const html = await request(ASSALAM);
    // Chaque fiche : une image dont le texte dit « restaurant X », puis l'adresse.
    const cards = [...html.matchAll(/alt="restaurant ([^"]+)"[\s\S]*?<p[^>]*>([\s\S]*?\d{5}[\s\S]*?)<\/p>/gi)];
    // L'image est dans la même balise que son texte, juste avant.
    const photoOf = (card) => html.slice(html.lastIndexOf('<img', card.index), card.index).match(/\sdata-src="(https:[^"]+)"/)?.[1] || '';
    if (!cards.length) throw new Error('la page a changé, aucune fiche lue');
    const items = await Promise.all(cards.map(async (card, n) => {
      const [, alt, where] = card;
      const raw = text(alt).replace(/ nancy$/i, '').toLowerCase();
      const address = text(where);
      const [place] = await geocode(address, 1);
      if (!place || place.score < 0.5) { console.error('[assalam] adresse introuvable :', address); return null; }
      return {
        id: `assalam-${n}`, name: NAMES[raw] || raw.replace(/(^|\s)\p{L}/gu, (c) => c.toUpperCase()),
        address: address.replace(/,?\s*\d{5}.*$/, ''), zip: place.zip, city: place.city, lat: place.lat, lng: place.lng, link: ASSALAM, photo: photoOf(card),
      };
    }));
    return items.filter(Boolean);
  });
  return { items: near(all, lat, lng, radius) };
}

// Overture Maps (licence ouverte) : fichier local pour la France et ses voisins, mis à jour avec outils/maj-overture.py
async function overture({ lat, lng, radius }) {
  const all = await cached('overture', 24 * 60 * MIN, async () => {
    const raw = await readFile(path.join(ROOT, 'donnees', 'overture-halal.json'), 'utf8')
      .catch(() => { throw new HttpError(503, 'Le fichier Overture manque. Lance outils/maj-overture.py pour le créer.'); });
    const { items, release } = JSON.parse(raw);
    return { updated: String(release || '').slice(0, 10), items: items.map((r) => tidy({ ...r, id: `overture-${r.id}`, address: r.address || '', zip: r.zip || '', city: r.city || '' })) };
  });
  return { items: await corrected(near(all.items, lat, lng, radius)), updated: all.updated };
}

// Restos qui achètent de la viande certifiée sans être eux-mêmes agréés :
// ce qu'ils annoncent sur leur site (outils/maj-viande.mjs) et les signalements relevés à la main.
async function supplied({ lat, lng, radius }) {
  const all = await cached('supplied', 5 * MIN, async () => {
    const read = (f) => readFile(path.join(ROOT, 'donnees', f), 'utf8').then(JSON.parse);
    const sites = await read('viande-certifiee.json').catch((e) => { if (e.code === 'ENOENT') return { items: [] }; throw e; });
    const signals = await read('signalements.json').catch((e) => { if (e.code === 'ENOENT') return []; throw e; });
    return { updated: sites.updated, items: [...signals, ...sites.items.map((r) => ({ ...r, id: `site-${r.id}` }))] };
  });
  return { items: near(all.items, lat, lng, radius), updated: all.updated };
}

// Restos qui se disent halal ou certifiés sur leur site, sans nommer d'organisme : seulement déclarés halal.
async function announced({ lat, lng, radius }) {
  const items = await cached('announced', 5 * MIN, () => readFile(path.join(ROOT, 'donnees', 'annonces.json'), 'utf8').then(JSON.parse));
  return { items: await corrected(near(items, lat, lng, radius)) };
}

// ---------- mes restos ----------
async function readMine() {
  try { return JSON.parse(await readFile(MINE, 'utf8')); }
  catch (e) { if (e.code === 'ENOENT') return []; throw e; }
}
// Écrit à côté puis remplace : une coupure ne peut pas laisser un fichier à moitié écrit.
async function writeSafe(file, content) {
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(`${file}.tmp`, content);
  await rename(`${file}.tmp`, file);
}
const writeMine = (list) => writeSafe(MINE, JSON.stringify(list, null, 2));
let queue = Promise.resolve();
const locked = (job) => (queue = queue.catch(() => {}).then(job)); // une écriture à la fois

const CERTS = ['avs', 'achahada', 'argml', 'assalam', 'halalservices', 'alajna', 'halalverif', 'viande', 'tawakkoul', 'autre', 'aucun'];
async function geocode(q, limit = 5) {
  const abroad = await abroadAddress(q, limit);
  if (abroad.length) return abroad;
  const data = await getJson(`https://data.geopf.fr/geocodage/search?${new URLSearchParams({ q, limit })}`);
  return (data.features || []).map((f) => ({
    label: f.properties.label, type: f.properties.type, score: f.properties.score,
    zip: f.properties.postcode, city: f.properties.city, context: f.properties.context,
    lat: f.geometry.coordinates[1], lng: f.geometry.coordinates[0],
  }));
}
// Lieu tapé dans la recherche. Sans chiffre, on cherche d'abord une ville, la plus peuplée en tête :
// sinon « Saint-Ouen » tombe sur une rue de la Manche.
async function places(q) {
  const typed = abroadTyped(q);
  if (/\d/.test(q) && typed?.communes) return typed.communes.map(asPlace); // « 4000 » ou « Saint-Gilles 1060 »
  if (!/\d/.test(q)) {
    const data = await getJson(`https://data.geopf.fr/geocodage/search?${new URLSearchParams({ q, type: 'municipality', limit: 20 })}`);
    const cities = pickCities(q, [...(data.features || []), ...communeFeatures]);
    if (cities.length) return cities;
    if (typed?.communes) return typed.communes.map(asPlace); // « Esch-sur-Alzette, Luxembourg »
  }
  // Rue étrangère inconnue du registre (« boulevard Tirou » s'y appelle « Boulevard Joseph Tirou ») : on ouvre au moins la bonne ville.
  if (typed?.place && /\d|\b(?:rue|avenue|boulevard|place|chauss[ée]e|quai|square|\w+(?:straat|laan|plein|steenweg))\b/i.test(q)) {
    const found = await abroadAddress(q);
    return found.length ? found : [{ ...asPlace(typed.place), match: 0, score: 0.7 }];
  }
  return geocode(q);
}
async function addMine(body) {
  const clip = (v, n) => String(v ?? '').trim().slice(0, n);
  const name = clip(body.name, 120), address = clip(body.address, 200);
  if (!name || address.length < 3) throw new HttpError(400, 'Indique le nom et l’adresse du resto.');
  if (!CERTS.includes(body.cert)) throw new HttpError(400, 'Choisis une certification dans la liste.');
  const [place] = await geocode(address, 1);
  if (!place || place.score < 0.5 || !['housenumber', 'street', 'locality'].includes(place.type)) {
    throw new HttpError(400, 'Adresse introuvable. Ajoute le numéro, la rue et la ville.');
  }
  const item = {
    id: `mine-${randomUUID()}`, name, address: place.label, zip: '', city: '', lat: place.lat, lng: place.lng,
    cert: body.cert, note: clip(body.note, 500), updated: new Date().toISOString().slice(0, 10),
  };
  if (online) return { ...item, keep: true }; // rien ne s'enregistre en ligne : la page garde l'ajout sur l'appareil
  await locked(async () => writeMine([...(await readMine()), item]));
  return item;
}

// ---------- HTTP ----------
class HttpError extends Error { constructor(status, message) { super(message); this.status = status; } }
const SOURCES = { avs, argml, achahada, assalam, supplied, announced, osm, overture, withdrawn, mine: async (p) => ({ items: online ? [] : near(await readMine(), p.lat, p.lng, p.radius) }) };
const TYPES = { '.woff2': 'font/woff2', '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };

// Un resto cherché par son nom, sur toute la carte. Achahada et la Mosquée de Lyon ne le permettent pas :
// la page va lire leurs listes autour des adresses trouvées.
// La recherche garde en mémoire les mots de chaque fiche : on lui rend toujours le même objet.
const named = new WeakMap();
const withNames = (r) => {
  if (!r.country) return r;
  if (!named.has(r)) named.set(r, withAlias(r));
  return named.get(r);
};
const EVERYWHERE = { lat: 46.6, lng: 2.4, radius: 25_000 };
async function searchByName(q, from) {
  const names = ['avs', 'assalam', 'mine', 'supplied', 'announced', 'osm', 'overture'];
  const lists = {}, missing = [];
  await Promise.all(names.map(async (s) => {
    try { lists[s] = (await SOURCES[s](EVERYWHERE)).items; }
    catch (e) { console.error(`[recherche, ${s}]`, e.message); missing.push(s); }
  }));
  if (missing.length === names.length) throw new HttpError(502, 'La recherche ne répond pas.');
  for (const s of names) if (lists[s]) lists[s] = lists[s].map(withNames);
  const found = findRestos(q, lists, (r) => distanceKm(r, from));
  return { ...found, missing, close: found.best ? [] : closeNames(q, Object.values(lists).flat()) };
}

// Sites connus d'un resto affiché : on part de ses numéros de fiche, jamais d'une adresse envoyée par la page.
async function sitesOf(ids, at) {
  const lists = await Promise.all(['avs', 'mine', 'supplied', 'announced', 'osm', 'overture'].map((s) => SOURCES[s]({ ...at, radius: 0.5 }).then((d) => d.items, () => [])));
  const all = lists.flat().filter((r) => ids.includes(r.id)).map((r) => r.site || r.certs?.[0]?.url).filter((u) => URL.canParse(u || ''));
  return [...new Map(all.map((u) => [new URL(u).hostname, u])).values()].slice(0, 2);
}
async function photosOf(ids, at) {
  const found = await Promise.all((await sitesOf(ids, at)).map((site) =>
    cached(`photos:${site}`, 12 * 60 * MIN, () => sitePhotos(site)).catch((e) => { console.error('[photos]', new URL(site).hostname, e.message); return null; })));
  return { sites: found.filter(Boolean) };
}

// Page d'erreur pour un navigateur ; les appels de l'appli reçoivent toujours du JSON.
const escape = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const ERRORS = {
  404: ['Introuvable', 'Cette page n’existe pas', 'L’adresse est peut-être mal écrite, ou la page a changé de place. Tu peux chercher directement ce que tu voulais.'],
  500: ['En panne', 'Quelque chose a cassé', 'L’erreur vient de l’appli, pas de toi. Recharge la page. Si ça continue, ferme la fenêtre noire du serveur et relance lancer.cmd.'],
};
async function errorPage(status) {
  const [stamp, title, message] = ERRORS[status] || ERRORS[500];
  const html = await readFile(path.join(ROOT, 'pages', 'erreur.html'), 'utf8');
  const values = { stamp, title, message: online && status !== 404 ? 'L’erreur vient de l’appli, pas de toi. Recharge la page dans un instant.' : message };
  return html.replace(/\{\{(\w+)\}\}/g, (_, k) => escape(values[k] ?? ''));
}

async function readBody(req) {
  // Vercel a déjà lu le message ; y accéder échoue s'il est mal écrit.
  let given;
  try { given = req.body; } catch { throw new HttpError(400, 'Message illisible.'); }
  if (given && typeof given === 'object' && !Buffer.isBuffer(given)) return given;
  let raw = given ? String(given) : '';
  if (given === undefined) for await (const chunk of req) { raw += chunk; if (raw.length > 20_000) break; }
  if (raw.length > 20_000) throw new HttpError(413, 'Message trop long.');
  try { return JSON.parse(raw); } catch { throw new HttpError(400, 'Message illisible.'); }
}

async function route(req, url) {
  const p = url.pathname;
  // Empêche un autre site ouvert dans le navigateur d'écrire dans tes données.
  if (req.method !== 'GET' && req.headers.origin !== `${online ? 'https' : 'http'}://${req.headers.host}`) throw new HttpError(403, 'Origine refusée.');
  if (req.method !== 'GET') {
    if (p === '/api/mine' && req.method === 'POST') return addMine(await readBody(req));
    if (p.startsWith('/api/mine/') && req.method === 'DELETE') {
      const id = decodeURIComponent(p.slice('/api/mine/'.length));
      await locked(async () => writeMine((await readMine()).filter((r) => r.id !== id)));
      return { ok: true };
    }
    throw new HttpError(405, 'Action inconnue.');
  }
  if (p === '/api/geocode') {
    const q = (url.searchParams.get('q') || '').trim().slice(0, 200);
    return q.length < 3 ? [] : places(q);
  }
  if (p === '/api/config') return { google: (process.env.CLE_GOOGLE || await readFile(path.join(ROOT, 'donnees', 'cle-google.txt'), 'utf8').catch(() => '')).trim() };
  if (p === '/api/photos' || p === '/api/street') {
    const [lat, lng] = ['lat', 'lng'].map((k) => Number(url.searchParams.get(k) || NaN));
    if (!(Math.abs(lat) <= 90 && Math.abs(lng) <= 180)) throw new HttpError(400, 'Zone invalide.');
    if (p === '/api/photos') return photosOf((url.searchParams.get('ids') || '').split(',').slice(0, 10), { lat, lng });
    return { street: await cached(`rue:${lat.toFixed(5)},${lng.toFixed(5)}`, 12 * 60 * MIN, () => streetView({ lat, lng })).catch((e) => { console.error('[rue]', e.message); return null; }) };
  }
  if (p === '/api/search') {
    const q = (url.searchParams.get('q') || '').trim().slice(0, 100);
    const [lat, lng] = ['lat', 'lng'].map((k) => Number(url.searchParams.get(k) || NaN));
    if (!(Math.abs(lat) <= 90 && Math.abs(lng) <= 180)) throw new HttpError(400, 'Zone invalide.');
    return q.length < 2 ? { bySource: {}, best: 0, more: false, missing: [], close: [] } : searchByName(q, { lat, lng });
  }
  if (p.startsWith('/api/source/')) {
    const name = p.slice('/api/source/'.length);
    if (!Object.hasOwn(SOURCES, name)) throw new HttpError(404, 'Source inconnue.');
    const [lat, lng, radius] = ['lat', 'lng', 'radius'].map((k) => Number(url.searchParams.get(k) || NaN));
    if (!(Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && radius >= 1 && radius <= 50)) throw new HttpError(400, 'Zone invalide.');
    try { return await SOURCES[name]({ lat, lng, radius }); }
    catch (e) {
      console.error(`[${name}]`, e.message);
      throw e instanceof HttpError ? e : new HttpError(502, 'Source injoignable.');
    }
  }
  throw new HttpError(404, 'Page introuvable.');
}

async function handle(req, res) {
  const json = (status, data) => {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(data));
  };
  try {
    if (!online && ![`localhost:${PORT}`, `127.0.0.1:${PORT}`].includes(req.headers.host)) throw new HttpError(403, 'Hôte refusé.');
    const url = new URL(req.url, `http://${req.headers.host}`);
    if (url.pathname.startsWith('/api/')) return json(200, await route(req, url));
    let name;
    try { name = decodeURIComponent(url.pathname); } catch { throw new HttpError(404, 'Page introuvable.'); }
    const file = path.normalize(path.join(PUBLIC, name === '/' ? 'index.html' : name));
    if (!file.startsWith(PUBLIC + path.sep)) throw new HttpError(404, 'Page introuvable.');
    const data = await readFile(file).catch(() => { throw new HttpError(404, 'Page introuvable.'); });
    res.writeHead(200, { 'Content-Type': `${TYPES[path.extname(file)] || 'application/octet-stream'}; charset=utf-8`, 'Cache-Control': 'no-cache' });
    res.end(data);
  } catch (e) {
    if (!e.status) console.error(e);
    const status = e.status || 500;
    if ((status === 404 || status >= 500) && !req.url.startsWith('/api/') && /text\/html/.test(req.headers.accept || '')) {
      const html = await errorPage(status).catch(() => null);
      if (html) { res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }); return res.end(html); }
    }
    json(e.status || 500, { error: e.status ? e.message : 'Erreur du serveur.' });
  }
}
export function createHandler(options = {}) {
  online = !!options.online;
  return handle;
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  http.createServer(createHandler()).listen(PORT, '127.0.0.1', () => console.log(`Carte prête : http://localhost:${PORT}`));
}
