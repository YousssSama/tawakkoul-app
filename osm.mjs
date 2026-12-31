// Lecture d'OpenStreetMap (données ouvertes, licence ODbL) : utilisée par le serveur et par outils/maj-osm.mjs
import { request } from './web.mjs';
import { ABROAD, isFrench, tidy, fillAbroad } from './pays.mjs';
const SERVERS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter'];

// Certaines fiches ont un e-mail ou « no » à la place du site : on ne garde qu'une vraie adresse web.
export const siteOf = (v) => String(v || '').split(/;| /)[0].match(/^(?:https?:\/\/)?[^\s@/]+\.[a-z]{2,}(?:[/?#:].*)?$/i)?.[0] || '';

const ENTITIES = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ', rsquo: '’', ndash: '–' };
export const text = (v) =>
  String(v ?? '').replace(/<[^>]*>/g, ' ').replace(/&#(\d+);/g, (_, n) => (Number(n) < 0x110000 ? String.fromCodePoint(Number(n)) : ' '))
    .replace(/&(\w+);/g, (m, n) => ENTITIES[n] ?? m).replace(/\s+/g, ' ').trim();

export async function overpass(query, timeout) {
  let data, lastError;
  for (const url of SERVERS) {
    try {
      data = JSON.parse(await request(url, {
        method: 'POST', body: new URLSearchParams({ data: query }), timeout: (timeout + 5) * 1000, tries: url === SERVERS[0] ? 2 : 1,
      }));
      if (data.remark) throw new Error('réponse incomplète');
      break;
    } catch (e) { lastError = e; data = null; }
  }
  if (!data) throw lastError;
  return data;
}

// zone : filtre Overpass, par exemple (around:5000,48.69,6.18) ou (area.f)
export async function fetchOsm(zone, { before = '', timeout = 25, country } = {}) {
  const food = '["amenity"~"^(restaurant|fast_food|cafe|food_court)$"]';
  const query = `[out:json][timeout:${timeout}];${before}(
    nwr${zone}${food}["diet:halal"~"^(yes|only|limited)$"];
    nwr${zone}${food}["name"~"halal",i]["diet:halal"!="no"];
    nwr${zone}${food}["cuisine"~"kebab|tacos|turkish|lebanese|syrian|moroccan|algerian|tunisian|pakistani|afghan"][!"diet:halal"];
  );out center meta;`;
  const data = await overpass(query, timeout);
  const items = data.elements.filter((e) => e.tags?.name).map((e) => {
    const t = e.tags;
    return tidy({
      id: `osm-${e.type}-${e.id}`, name: text(t.name), ...(country && { country }),
      address: t['addr:street'] ? text([t['addr:housenumber'], t['addr:street']].filter(Boolean).join(' ')) : '',
      zip: text(t['addr:postcode']), city: text(t['addr:city']),
      lat: e.lat ?? e.center?.lat, lng: e.lon ?? e.center?.lon,
      site: siteOf(t.website || t['contact:website']), phone: text(t.phone || t['contact:phone']), cuisine: text(t.cuisine).replace(/;/g, ', ').replace(/_/g, ' '),
      halal: t['diet:halal'] || (/halal/i.test(t.name) ? 'name' : 'unknown'),
      updated: (e.timestamp || '').slice(0, 10), link: `https://www.openstreetmap.org/${e.type}/${e.id}`,
    });
  });
  await fillAddresses(items);
  return items;
}

const csvLine = (l) =>
  [...l.matchAll(/("(?:[^"]|"")*"|[^,]*)(?:,|$)/g)].map((m) => m[1].replace(/^"|"$/g, '').replace(/""/g, '"'));

// Beaucoup de fiches n'ont pas d'adresse complète : on la retrouve d'après la position (Géoplateforme, IGN).
export async function fillAddresses(items) {
  await fillAbroad(items, neighbours);
  const missing = items.filter((r) => !(r.address && r.zip && r.city) && Number.isFinite(r.lat) && Number.isFinite(r.lng) && isFrench(r));
  for (let i = 0; i < missing.length; i += 2000) {
    const part = missing.slice(i, i + 2000);
    const form = new FormData();
    form.append('data', new Blob([`id,lat,lon\n${part.map((r, n) => `${n},${r.lat},${r.lng}`).join('\n')}\n`], { type: 'text/csv' }), 'restos.csv');
    for (const col of ['result_distance', 'result_name', 'result_postcode', 'result_city']) form.append('result_columns', col);
    try {
      const csv = await request('https://data.geopf.fr/geocodage/reverse/csv', { method: 'POST', body: form, timeout: 45_000, tries: 2 });
      const [head, ...lines] = csv.trim().split(/\r?\n/).map(csvLine);
      const col = (line, name) => line[head.indexOf(name)] || '';
      for (const line of lines) {
        const r = part[Number(col(line, 'id'))];
        const far = Number(col(line, 'result_distance'));
        if (!r || !col(line, 'result_name') || far > 2000) continue;
        if (far > 80) { // trop loin pour donner la rue : on garde seulement la ville
          if (!r.address && !r.city) Object.assign(r, { zip: r.zip || col(line, 'result_postcode'), city: col(line, 'result_city'), guessed: true });
          continue;
        }
        if (!r.address) Object.assign(r, { address: col(line, 'result_name'), guessed: true });
        r.zip ||= col(line, 'result_postcode');
        r.city ||= col(line, 'result_city');
      }
    } catch (e) { console.error('[adresses]', e.message); } // sans adresse, la fiche reste utilisable
  }
}

// Les adresses inscrites sur les bâtiments à moins de 40 m de chaque resto
async function neighbours(restos) {
  const out = [];
  for (let i = 0; i < restos.length; i += 150) {
    const around = restos.slice(i, i + 150).map((r) => `nwr(around:40,${r.lat},${r.lng})["addr:street"]["addr:housenumber"];`).join('');
    const { elements } = await overpass(`[out:json][timeout:60];(${around});out center tags;`, 60);
    out.push(...elements.map(({ tags: t, ...e }) => ({ lat: e.lat ?? e.center?.lat, lng: e.lon ?? e.center?.lon, address: `${t['addr:housenumber']} ${t['addr:street']}`, zip: t['addr:postcode'] || '' })));
  }
  return out;
}

const country = (code) => `area["ISO3166-1"="${code}"][admin_level=2]->.f;`;
export const fetchAbroad = (code) => fetchOsm('(area.f)', { before: country(code), timeout: 90, country: code });
export const fetchFrance = () => fetchOsm('(area.f)', { before: country('FR'), timeout: 150 });
// Toute la carte. Si un pays voisin ne répond pas, on garde ses restos d'avant plutôt que de les perdre.
export async function fetchAll(old = []) {
  const all = await fetchFrance();
  for (const code of Object.keys(ABROAD)) {
    all.push(...(await fetchAbroad(code).catch((e) => { console.error(`[osm, ${ABROAD[code].name}]`, e.message); return old.filter((r) => r.country === code); })));
  }
  return all;
}
