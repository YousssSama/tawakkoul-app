// Met à jour donnees/osm-france.json. Le serveur le fait aussi tout seul, une fois par semaine.
// Usage : node outils/maj-osm.mjs
import { writeFile } from 'node:fs/promises';
import { fetchFrance } from '../osm.mjs';

const items = await fetchFrance();
await writeFile(new URL('../donnees/osm-france.json', import.meta.url), JSON.stringify({ at: Date.now(), items }));
const n = (f) => items.filter(f).length;
console.log(items.length, 'restos :', n((r) => r.halal !== 'unknown'), 'déclarés halal,', n((r) => r.halal === 'unknown'), 'à vérifier,', n((r) => !r.address), 'sans adresse');
