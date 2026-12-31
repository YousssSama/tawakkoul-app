// Met à jour donnees/viande-certifiee.json : restos qui annoncent, sur leur propre site, de la viande certifiée.
// Pour chaque resto d'une cuisine concernée (OpenStreetMap, Overture, et donnees/sites-a-lire.json) qui a un site,
// on lit l'accueil et au plus deux pages utiles, on cherche le nom d'un certificateur et on garde la phrase exacte comme preuve.
// Usage : node outils/maj-viande.mjs           toute la France, une quinzaine de minutes
//         node outils/maj-viande.mjs --pays=BE    un seul voisin (BE ou LU), deux minutes au plus
//         node outils/maj-viande.mjs --enseigne=quick.fr   une seule enseigne, dans toute la France
//         node outils/maj-viande.mjs --sites   seulement donnees/sites-a-lire.json, quelques secondes
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
import { readPage, isWebSite, allowedBy, dropBlocks, tagsOf, attribute } from './lire-page.mjs';
import { fillAddresses } from '../osm.mjs';
import { ABROAD, tidy } from '../pays.mjs';

const DATA = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'donnees');
const UA = 'carte-halal-locale/1.0';
const PARALLEL = 40; // sites différents lus en même temps ; un même site est toujours lu page après page
const MAX_PER_HOST = 300; // Quick a plus de 60 restos : une limite trop basse en oublie
// Plateformes et annuaires : la page ne parle pas au nom du resto, ou demande une connexion.
export const SKIP = /(^|\.)(instagram|facebook|tiktok|snapchat|ubereats|deliveroo|just-eat|google|goo|g|tripadvisor|thefork|lafourchette|linktr|order|youtube|wa|bestofhalal|mon-resto-halal|grandest-halal|restaurantguru|pagesjaunes|twitter|x)\.[a-z.]+$/i;

const MEAT = /halal|viande|certifi|agré|poulet|b(?:oe|œ)uf|volaille|abatt|label/i;
const CERTS = [
  ['AVS', /\bA\.?V\.?S\b\.?/g, true],
  ['Achahada', /\ba[cs]?chahada\b|\bashahada\b/gi],
  ['Mosquée de Lyon', /\bARGML\b|mosqu[ée]e de lyon/gi],
  ['Assalam Tomblaine', /mosqu[ée]e (?:assalam )?de tomblaine/gi],
  ['Halal Services', /\b(?:european )?halal[ -]services\b/gi, true],
  ['Alajna', /\bal[ -]?l?ajna\b/gi, true],
  ['HMC', /\bHMC\b/g, true],
  ['HAC', /\bHAC\b/g, true],
  ['EHT', /\bEHT\b/g, true],
  ['Halal Verif', /\bhalal[ -]?v[ée]rif\b/gi],
  ['Deeni', /\bdeeni\b/gi, true],
  ['Khalis', /\bkhalis\b/gi, true],
  // Mosquée de Paris (SFCVH) et Mosquée d'Évry (ACMIF) : écartées volontairement, leurs critères ne conviennent pas.
  ['Altakwa', /\bal[ -]?takwa\b/gi, true],
];
const DENIED = /\b(?:pas|non|sans|aucune?|ni|plus)\b[^.!?]{0,40}$/i;

export function findCerts(text) {
  const found = [];
  for (const [name, pattern, needsContext] of CERTS) {
    for (const m of text.matchAll(pattern)) {
      const before = text.slice(Math.max(0, m.index - 100), m.index);
      const after = text.slice(m.index + m[0].length, m.index + m[0].length + 100);
      if (needsContext && !MEAT.test(before.slice(-70) + ' ' + after.slice(0, 70))) continue;
      if (DENIED.test(before) || /^[^.!?]{0,60}\bnon (?:trouvée?|communiquée?|vérifiée?)/i.test(after)) continue;
      const quote = `${before.replace(/^\S*\s/, '')}${m[0]}${after.replace(/\s\S*$/, '')}`.replace(/\s*<[^<>]*$/, '').trim();
      found.push({ name, quote });
      break;
    }
  }
  return found;
}

const ACCENTS = { acute: '\u0301', grave: '\u0300', circ: '\u0302', uml: '\u0308', cedil: '\u0327' };
const ENT = { amp: '&', quot: '"', apos: "'", nbsp: ' ', oelig: 'œ', rsquo: '’', lsquo: '‘', laquo: '«', raquo: '»', ndash: '–', mdash: '—', hellip: '…' };
export const toText = (html) => {
  const metas = [...tagsOf(html, 'meta')].filter(({ tag }) => /^(og:)?description$/i.test(attribute(tag, 'name') || attribute(tag, 'property')))
    .map(({ tag }) => attribute(tag, 'content')).join(' . ');
  return dropBlocks(`${metas} . ${html}`).replace(/<[^<>]*>/g, ' ')
    .replace(/&#(\d+);/g, (_, n) => (n < 0x110000 ? String.fromCodePoint(n) : ' ')).replace(/&#x([\da-f]{1,5});/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-z])(acute|grave|circ|uml|cedil);/gi, (_, l, a) => (l + ACCENTS[a.toLowerCase()]).normalize('NFC'))
    .replace(/&(\w+);/g, (m, n) => ENT[n] ?? m).replace(/\s+/g, ' ');
};

// Au plus deux pages du même site qui peuvent parler du label, les plus prometteuses d'abord.
// robots.txt n'est consulté que pour 200 adresses au plus : une page piégée peut contenir des milliers de liens.
export function usefulLinks(html, base, allowed) {
  const found = new Map();
  for (const { tag, after } of tagsOf(html, 'a')) {
    const href = attribute(tag, 'href').split('#')[0];
    if (!href || !/halal|certif|engagement|qualit|kwaliteit|viande|vlees|propos|over[ -]ons|histoire|concept|faq/i.test(`${href} ${after.replace(/<[^<>]*>/g, '')}`)) continue;
    let u;
    try { u = new URL(href, base); } catch { continue; }
    if (u.origin === base.origin && u.pathname !== base.pathname && !/\.(pdf|jpe?g|png|webp)$/i.test(u.pathname)) found.set(u.href, u);
  }
  const best = (u) => /halal|certif/i.test(u.href);
  const out = [];
  for (const u of [...found.values()].sort((a, b) => best(b) - best(a)).slice(0, 200)) {
    if (allowed(u.pathname)) out.push(u.href);
    if (out.length === 2) break;
  }
  return out;
}

export async function inspect(site, robots) {
  const start = new URL(site);
  if (!robots.has(start.origin)) robots.set(start.origin, await allowedBy(start.origin));
  const allowed = robots.get(start.origin);
  if (!allowed(start.pathname)) return { status: 'robots' };
  const home = await readPage(start.href);
  const base = new URL(home.url);
  if (SKIP.test(base.hostname)) return { status: 'plateforme' };
  const pages = [home];
  for (const u of usefulLinks(home.body, base, allowed)) { try { pages.push(await readPage(u)); } catch { /* page absente */ } }
  const certs = new Map();
  for (const p of pages) for (const c of findCerts(toText(p.body))) if (!certs.has(c.name)) certs.set(c.name, { ...c, url: p.url });
  return { status: certs.size ? 'trouvé' : 'rien', certs: [...certs.values()] };
}

// Sites ajoutés à la main : [{ name, address, site }], avec lat et lng si l'adresse ne se trouve pas (centre commercial)
async function seeds() {
  const list = await readFile(path.join(DATA, 'sites-a-lire.json'), 'utf8').then(JSON.parse).catch((e) => { if (e.code === 'ENOENT') return []; throw e; });
  const out = [];
  for (const s of list) {
    if (s.lat && s.lng) { out.push({ id: `main-${s.name}`, zip: '', city: '', phone: '', ...s }); continue; }
    const res = await fetch(`https://data.geopf.fr/geocodage/search?${new URLSearchParams({ q: s.address, limit: 1 })}`, { signal: AbortSignal.timeout(9000) });
    const f = (await res.json()).features?.[0];
    if (!f || f.properties.score < 0.5) { console.log('adresse introuvable :', s.name, s.address); continue; }
    const [lng, lat] = f.geometry.coordinates;
    out.push({ id: `main-${s.name}`, name: s.name, address: f.properties.name, zip: f.properties.postcode, city: f.properties.city, lat, lng, phone: '', site: s.site });
  }
  return out;
}

// country : BE ou LU ; rien pour la France
async function restaurants(country) {
  const query = `[out:json][timeout:120];area["ISO3166-1"="${country || 'FR'}"][admin_level=2]->.f;
    (nwr(area.f)["amenity"~"^(restaurant|fast_food|cafe|food_court)$"]["diet:halal"~"^(yes|only)$"][~"^(website|contact:website|url)$"~"."];
     nwr(area.f)["amenity"~"^(restaurant|fast_food)$"]["diet:halal"!="no"]["cuisine"~"burger|chicken|kebab|tacos|turkish|lebanese|syrian|moroccan|algerian|tunisian|couscous|oriental|arab|persian|afghan|indian|pakistani|african|senegalese|thai|asian|wok|chinese|vietnamese|grill|steak|barbecue|american|pizza|sandwich|bagel|mexican"][~"^(website|contact:website|url)$"~"."];
    );out center tags;`;
  const res = await fetch('https://overpass-api.de/api/interpreter', {
    method: 'POST', headers: { 'User-Agent': UA }, body: new URLSearchParams({ data: query }), signal: AbortSignal.timeout(130_000),
  });
  if (!res.ok) throw new Error(`OpenStreetMap : réponse ${res.status}`);
  const osm = (await res.json()).elements.filter((e) => e.tags.name).map(({ tags: t, ...e }) => ({
    id: `osm-${e.type}-${e.id}`, name: t.name, ...(country && { country }), address: t['addr:street'] ? [t['addr:housenumber'], t['addr:street']].filter(Boolean).join(' ') : '',
    zip: t['addr:postcode'] || '', city: t['addr:city'] || '', lat: e.lat ?? e.center?.lat, lng: e.lon ?? e.center?.lon,
    phone: t.phone || t['contact:phone'] || '', site: t.website || t['contact:website'] || t.url,
  }));
  const { items } = JSON.parse(await readFile(path.join(DATA, 'overture-halal.json'), 'utf8'));
  const ov = items.filter((r) => r.site && r.confidence >= 0.5).map(({ confidence, type, updated, ...r }) => ({ ...r, id: `overture-${r.id}` }));
  return [...(country ? [] : await seeds()), ...ov.filter((r) => r.country === country), ...osm].map(tidy);
}

async function main() {
  const onlySeeds = process.argv.includes('--sites'), only = process.argv.find((a) => a.startsWith('--pays='))?.slice(7);
  const chain = process.argv.find((a) => a.startsWith('--enseigne='))?.slice(11);
  const hostOf = (site) => { try { return new URL(/^https?:/i.test(site) ? site : `https://${site}`).hostname.replace(/^www\./, ''); } catch { return ''; } };
  if (only && !ABROAD[only]) throw new Error(`Pays inconnu : ${only}. Choix : ${Object.keys(ABROAD).join(', ')}`);
  const everywhere = async () => { const all = []; for (const c of [undefined, ...Object.keys(ABROAD)]) all.push(...(await restaurants(c))); return all; };
  const bySite = new Map();
  for (const r of await (onlySeeds ? seeds() : only || chain ? restaurants(only) : everywhere())) {
    try {
      const u = new URL(/^https?:/i.test(r.site) ? r.site : `https://${r.site}`);
      if (!isWebSite(u) || SKIP.test(u.hostname) || (chain && hostOf(u.href) !== chain)) continue;
      u.hash = ''; u.search = '';
      if (!bySite.has(u.href)) bySite.set(u.href, []);
      bySite.get(u.href).push(r);
    } catch { /* adresse web invalide */ }
  }
  // Regroupés par nom de domaine, pour ne jamais ouvrir plusieurs pages d'un même site à la fois.
  const hosts = new Map();
  for (const job of bySite) {
    const h = new URL(job[0]).hostname.replace(/^www\./, '');
    if (!hosts.has(h)) hosts.set(h, []);
    hosts.get(h).push(job);
  }
  let total = 0;
  for (const [h, jobs] of hosts) {
    if (jobs.length > MAX_PER_HOST) { console.log(`${h} : ${MAX_PER_HOST} pages lues sur ${jobs.length}`); jobs.length = MAX_PER_HOST; }
    total += jobs.length;
  }
  console.log(total, 'pages de restos à lire,', hosts.size, 'sites');
  // Les grosses enseignes d'abord : elles se lisent page après page et finiraient sinon en dernier.
  const queue = [...hosts.values()].sort((x, y) => y.length - x.length), out = [], count = {};
  const today = new Date().toISOString().slice(0, 10);
  let done = 0;
  const retry = [];
  const readAll = (last) => Promise.all(Array.from({ length: PARALLEL }, async () => {
    for (let jobs; (jobs = queue.shift()); ) {
      const robots = new Map();
      let failures = 0;
      for (const [site, restos] of jobs) {
        if (failures >= 3) break; // site en panne ou qui refuse : on n'insiste pas
        let r;
        try { r = await inspect(site, robots); failures = 0; } catch (e) {
          failures++;
          // Un refus du site (403, 404…) est définitif ; une connexion ratée mérite un second essai.
          if (!last && !/^\d{3}$/.test(e.message)) { retry.push([[site, restos]]); continue; }
          r = { status: 'injoignable' };
        }
        count[r.status] = (count[r.status] || 0) + 1;
        if (r.certs?.length) for (const x of restos) out.push({ ...x, certs: r.certs, checked: today });
        if (++done % 1000 === 0) console.log(done, 'lues', JSON.stringify(count));
      }
    }
  }));
  await readAll(false);
  console.log('second essai pour', retry.length, 'sites');
  queue.push(...retry);
  await readAll(true);
  if (chain && !out.length) throw new Error(`Rien trouvé pour ${chain} : le fichier n'est pas modifié`);
  if (onlySeeds || only || chain) {
    const old = JSON.parse(await readFile(path.join(DATA, 'viande-certifiee.json'), 'utf8')).items;
    out.push(...old.filter((r) => (chain ? r.id.startsWith('main-') || r.country !== only || hostOf(r.site) !== chain : onlySeeds ? !r.id.startsWith('main-') : r.id.startsWith('main-') || r.country !== only)));
  }
  await fillAddresses(out); // adresse retrouvée d'après la position quand la fiche n'en a pas
  out.sort((a, b) => a.name.localeCompare(b.name));
  await writeFile(path.join(DATA, 'viande-certifiee.json'), JSON.stringify({ updated: today, items: out }, null, 1));
  console.log(out.length, 'restos avec un certificateur nommé', JSON.stringify(count));
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  // Node ne cherche que 4 adresses de site à la fois par défaut : trop peu pour 40 lectures en parallèle.
  if (process.env.UV_THREADPOOL_SIZE) await main();
  else process.exitCode = spawnSync(process.execPath, process.argv.slice(1), { stdio: 'inherit', env: { ...process.env, UV_THREADPOOL_SIZE: '64' } }).status;
}
