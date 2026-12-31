// Met à jour donnees/osm.json. Le serveur le fait aussi tout seul, une fois par semaine.
// Usage : node outils/maj-osm.mjs             la France et ses voisins
//         node outils/maj-osm.mjs --pays=BE   un seul voisin (BE ou LU), une minute au plus
import { readFile, writeFile } from 'node:fs/promises';
import { fetchAll, fetchAbroad } from '../osm.mjs';
import { ABROAD, isFrench } from '../pays.mjs';

const FILE = new URL('../donnees/osm.json', import.meta.url);
const old = await readFile(FILE, 'utf8').then(JSON.parse).catch((e) => { if (e.code === 'ENOENT') return { at: 0, items: [] }; throw e; });
const only = process.argv.find((a) => a.startsWith('--pays='))?.slice(7);
if (only && !ABROAD[only]) throw new Error(`Pays inconnu : ${only}. Choix : ${Object.keys(ABROAD).join(', ')}`);
const items = only ? [...old.items.filter((r) => r.country !== only), ...(await fetchAbroad(only))] : await fetchAll(old.items);
await writeFile(FILE, JSON.stringify({ at: only ? old.at : Date.now(), items }));
const show = (name, list) => { const n = (f) => list.filter(f).length; console.log(name, ':', list.length, 'restos,', n((r) => r.halal !== 'unknown'), 'déclarés halal,', n((r) => r.halal === 'unknown'), 'à vérifier,', n((r) => !r.address), 'sans adresse'); };
show('France', items.filter(isFrench));
for (const [code, { name }] of Object.entries(ABROAD)) show(name, items.filter((r) => r.country === code));
