// Met à jour donnees/osm.json. Le serveur le fait aussi tout seul, une fois par semaine.
// Usage : node outils/maj-osm.mjs               la France et Bruxelles
//         node outils/maj-osm.mjs --bruxelles   seulement Bruxelles, une minute au plus
import { readFile, writeFile } from 'node:fs/promises';
import { fetchAll, fetchBrussels } from '../osm.mjs';
import { inBrussels } from '../bruxelles.mjs';

const FILE = new URL('../donnees/osm.json', import.meta.url);
const old = await readFile(FILE, 'utf8').then(JSON.parse).catch((e) => { if (e.code === 'ENOENT') return { at: 0, items: [] }; throw e; });
const only = process.argv.includes('--bruxelles');
const items = only ? [...old.items.filter((r) => !inBrussels(r)), ...(await fetchBrussels())] : await fetchAll(old.items);
await writeFile(FILE, JSON.stringify({ at: only ? old.at : Date.now(), items }));
const show = (name, list) => { const n = (f) => list.filter(f).length; console.log(name, list.length, 'restos :', n((r) => r.halal !== 'unknown'), 'déclarés halal,', n((r) => r.halal === 'unknown'), 'à vérifier,', n((r) => !r.address), 'sans adresse'); };
show('France :', items.filter((r) => !inBrussels(r)));
show('Bruxelles :', items.filter(inBrussels));
