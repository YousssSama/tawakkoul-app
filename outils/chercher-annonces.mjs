// Cherche les restos qui se disent halal sur leur propre site, et sort une liste à relire. N'ajoute rien à la carte :
// un avis de client ou « nous ne sommes pas halal » contiennent aussi le mot. Les fiches retenues vont dans donnees/annonces.json.
// Usage : node outils/chercher-annonces.mjs --pays=BE [fichier de sortie]     pays : FR, BE ou LU
//         node outils/chercher-annonces.mjs --pays=FR --region=GES       une seule région, par son code ISO (GES : Grand Est, IDF : Île-de-France…)
// Compter une dizaine de minutes pour la Belgique. Relancer la même commande reprend là où elle s'est arrêtée.
import { readFile, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { overpass, siteOf, text } from '../osm.mjs';
import { ABROAD, tidy } from '../pays.mjs';
import { readPage, isWebSite, allowedBy } from './lire-page.mjs';
import { SKIP, toText, usefulLinks } from './maj-viande.mjs';

const PARALLEL = 48, MAX_PER_HOST = 300, MAX_QUOTES = 4;
// En néerlandais et en allemand, les mots se collent : « halalvlees », « Halalfleisch ».
const HALAL = /(?<![\p{L}\d_/.-])hall?al(?:(?![\p{L}_])|(?=vlees|kip|gerecht|product|ingredi|slager|keuken|snack|fleisch|menu))/giu;
const PORK = /(?<!\p{L})(?:porc|pork|lardons?|jambon|bacon|varkens?\p{L}*|spek|hesp|ham)(?!\p{L})/giu;

// Organismes à voir avant d'ajouter un resto : un label retenu va dans viande-certifiee.json, un organisme écarté
// (Mosquée de Paris, Mosquée d'Évry, HQC, Halal Expertise…) fait rejeter la fiche. Un certificat en image n'est pas lu.
const BODIES = /(?<!\p{L})(?:A\.?V\.?S|a[cs]?chahada|ARGML|SFCVH|ACMIF|HQC|EIHC|HFCE|HMC|mosqu[ée]e (?:de |d['’])\p{L}+|halal (?:quality|correct|expertise|services|control)|euro ?halal|contr[ôo]le halal|al[ -]?hikma|al[ -]?takwa|alajna)(?!\p{L})/giu;
export const bodies = (content) => [...new Set((content.match(BODIES) || []).map((w) => w.toLowerCase()))];

// Les phrases qui contiennent le mot, avec ce qu'il y a autour
export function mentions(content) {
  const out = [];
  let end = -1;
  for (const m of content.matchAll(HALAL)) {
    if (m.index < end) continue; // déjà dans la phrase précédente
    end = m.index + 110;
    out.push(content.slice(Math.max(0, m.index - 110), end).trim());
    if (out.length === MAX_QUOTES) break;
  }
  return out;
}

async function read(site, robots) {
  const start = new URL(site);
  if (!robots.has(start.origin)) robots.set(start.origin, await allowedBy(start.origin));
  const allowed = robots.get(start.origin);
  if (!allowed(start.pathname)) return null;
  const home = await readPage(start.href), base = new URL(home.url);
  if (SKIP.test(base.hostname)) return null;
  const pages = [home];
  for (const u of usefulLinks(home.body, base, allowed)) { try { pages.push(await readPage(u)); } catch { /* page absente */ } }
  const contents = pages.map((p) => ({ url: p.url, content: toText(p.body) }));
  const quotes = contents.flatMap(({ url, content }) => mentions(content).map((quote) => ({ url, quote })));
  if (!quotes.length) return null;
  return { quotes: [...new Map(quotes.map((q) => [q.quote, q])).values()].slice(0, MAX_QUOTES), bodies: [...new Set(contents.flatMap(({ content }) => bodies(content)))], pork: [...new Set(contents.flatMap(({ content }) => content.match(PORK) || []).map((w) => w.toLowerCase()))].slice(0, 5) };
}

async function main() {
  const country = process.argv.find((a) => a.startsWith('--pays='))?.slice(7);
  if (country !== 'FR' && !ABROAD[country]) throw new Error(`Indique le pays : --pays=FR, ${Object.keys(ABROAD).map((c) => `--pays=${c}`).join(' ou ')}`);
  const region = process.argv.find((a) => a.startsWith('--region='))?.slice(9);
  if (region && !/^[A-Z0-9]{2,3}$/.test(region)) throw new Error('Code de région attendu, par exemple --region=GES');
  const place = region ? `${country}-${region}` : country;
  const file = process.argv.slice(2).find((a) => !a.startsWith('--')) || fileURLToPath(new URL(`../donnees/annonces-a-relire-${place}.tmp`, import.meta.url));
  const saved = await readFile(file, 'utf8').then(JSON.parse).catch((e) => { if (e.code === 'ENOENT') return { read: [], found: [] }; throw e; });
  const already = new Set(saved.read), found = saved.found;
  const { elements } = await overpass(`[out:json][timeout:120];${region ? `area["ISO3166-2"="${place}"]` : `area["ISO3166-1"="${country}"][admin_level=2]`}->.f;
    nwr(area.f)["amenity"~"^(restaurant|fast_food|cafe|food_court)$"]["diet:halal"!="no"][~"^(website|contact:website|url)$"~"."];out center tags;`, 120);
  if (!elements.length) throw new Error(`Aucun resto trouvé pour ${place} : vérifie le code`);
  const hosts = new Map();
  for (const { tags: t, ...e } of elements) {
    const site = siteOf(t.website || t['contact:website'] || t.url);
    if (!t.name || !site) continue;
    let u;
    try { u = new URL(/^https?:/i.test(site) ? site : `https://${site}`); } catch { continue; }
    if (!isWebSite(u) || SKIP.test(u.hostname)) continue;
    const page = u.origin + u.pathname, host = u.hostname.replace(/^www\./, '');
    if (!hosts.has(host)) hosts.set(host, new Map());
    const pages = hosts.get(host);
    if (!pages.has(page)) pages.set(page, []);
    pages.get(page).push(tidy({
      id: `osm-${e.type}-${e.id}`, name: text(t.name), ...(country !== 'FR' && { country }), address: [t['addr:housenumber'], t['addr:street']].filter(Boolean).join(' '),
      zip: t['addr:postcode'] || '', city: t['addr:city'] || '', lat: e.lat ?? e.center?.lat, lng: e.lon ?? e.center?.lon, cuisine: t.cuisine || '', halal: t['diet:halal'] || 'unknown',
    }));
  }
  const queue = [...hosts].filter(([h]) => !already.has(h)).sort((a, b) => b[1].size - a[1].size);
  console.log(elements.length, 'fiches,', hosts.size, 'sites,', queue.length, 'à lire');
  for (const [h, pages] of queue) if (pages.size > MAX_PER_HOST) console.log(`${h} : ${MAX_PER_HOST} pages lues sur ${pages.size}`);
  let failed = 0, done = 0;
  const save = () => writeFile(file, JSON.stringify({ read: [...already], found }, null, 1));
  await Promise.all(Array.from({ length: PARALLEL }, async () => {
    for (let job; (job = queue.shift()); ) {
      const [host, pages] = job, robots = new Map();
      let failures = 0;
      for (const [site, restos] of [...pages].slice(0, MAX_PER_HOST)) {
        if (failures >= 3) break; // site en panne ou qui refuse : on n'insiste pas
        try {
          const said = await read(site, robots);
          if (said) found.push({ site, restos, ...said });
        } catch { failures++; failed++; }
      }
      already.add(host);
      if (++done % 500 === 0) { await save(); console.log(done, 'sites lus,', found.length, 'avec le mot halal,', failed, 'pages injoignables'); }
    }
  }));
  await save();
  console.log('Fini :', done, 'sites,', found.length, 'pages à relire dans', file, ';', failed, 'injoignables');
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  // Node ne cherche que 4 adresses de site à la fois par défaut : trop peu pour toutes ces lectures en parallèle.
  if (process.env.UV_THREADPOOL_SIZE) await main();
  else process.exitCode = spawnSync(process.execPath, process.argv.slice(1), { stdio: 'inherit', env: { ...process.env, UV_THREADPOOL_SIZE: '64' } }).status;
}
