// Lecture d'OpenStreetMap (données ouvertes, licence ODbL) : utilisée par le serveur et par outils/maj-osm.mjs
const UA = 'carte-halal-locale/1.0';
const SERVERS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter'];

// Certains sites laissent parfois une connexion sans réponse : des essais courts valent mieux qu'une longue attente.
// Certaines fiches ont un e-mail ou « no » à la place du site : on ne garde qu'une vraie adresse web.
export const siteOf = (v) => String(v || '').split(/;| /)[0].match(/^(?:https?:\/\/)?[^\s@/]+\.[a-z]{2,}(?:[/?#:].*)?$/i)?.[0] || '';
export async function request(url, { timeout = 6_000, tries = 3, ...options } = {}) {
  for (let n = 1; ; n++) {
    try {
      const res = await fetch(url, { ...options, headers: { 'User-Agent': UA, ...options.headers }, signal: AbortSignal.timeout(timeout) });
      if (!res.ok) throw Object.assign(new Error(`réponse ${res.status}`), { fatal: res.status < 500 && res.status !== 429 });
      return await res.text();
    } catch (e) {
      if (n >= tries || e.fatal) throw e;
      await new Promise((r) => setTimeout(r, 700 * n));
    }
  }
}

const ENTITIES = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ', rsquo: '’', ndash: '–' };
export const text = (v) =>
  String(v ?? '').replace(/<[^>]*>/g, ' ').replace(/&#(\d+);/g, (_, n) => (Number(n) < 0x110000 ? String.fromCodePoint(Number(n)) : ' '))
    .replace(/&(\w+);/g, (m, n) => ENTITIES[n] ?? m).replace(/\s+/g, ' ').trim();

// zone : filtre Overpass, par exemple (around:5000,48.69,6.18) ou (area.f)
export async function fetchOsm(zone, { before = '', timeout = 25 } = {}) {
  const food = '["amenity"~"^(restaurant|fast_food|cafe|food_court)$"]';
  const query = `[out:json][timeout:${timeout}];${before}(
    nwr${zone}${food}["diet:halal"~"^(yes|only|limited)$"];
    nwr${zone}${food}["name"~"halal",i]["diet:halal"!="no"];
    nwr${zone}${food}["cuisine"~"kebab|tacos|turkish|lebanese|syrian|moroccan|algerian|tunisian|pakistani|afghan"][!"diet:halal"];
  );out center meta;`;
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
  const items = data.elements.filter((e) => e.tags?.name).map((e) => {
    const t = e.tags;
    return {
      id: `osm-${e.type}-${e.id}`, name: text(t.name),
      address: t['addr:street'] ? text([t['addr:housenumber'], t['addr:street']].filter(Boolean).join(' ')) : '',
      zip: text(t['addr:postcode']), city: text(t['addr:city']),
      lat: e.lat ?? e.center?.lat, lng: e.lon ?? e.center?.lon,
      site: siteOf(t.website || t['contact:website']), phone: text(t.phone || t['contact:phone']), cuisine: text(t.cuisine).replace(/;/g, ', ').replace(/_/g, ' '),
      halal: t['diet:halal'] || (/halal/i.test(t.name) ? 'name' : 'unknown'),
      updated: (e.timestamp || '').slice(0, 10), link: `https://www.openstreetmap.org/${e.type}/${e.id}`,
    };
  });
  await fillAddresses(items);
  return items;
}

const csvLine = (l) =>
  [...l.matchAll(/("(?:[^"]|"")*"|[^,]*)(?:,|$)/g)].map((m) => m[1].replace(/^"|"$/g, '').replace(/""/g, '"'));

// Beaucoup de fiches n'ont pas d'adresse complète : on la retrouve d'après la position (Géoplateforme, IGN).
export async function fillAddresses(items) {
  const missing = items.filter((r) => !(r.address && r.zip && r.city) && Number.isFinite(r.lat) && Number.isFinite(r.lng));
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

export const fetchFrance = () => fetchOsm('(area.f)', { before: 'area["ISO3166-1"="FR"][admin_level=2]->.f;', timeout: 150 });
