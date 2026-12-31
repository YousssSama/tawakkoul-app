import { mergeAll, countKinds, distanceKm, LABELS } from './merge.js';

const $ = (id) => document.getElementById(id);
const KINDS = {
  avs: { name: 'AVS', stamp: ['AVS', 'agréé'], on: true },
  achahada: { name: 'Achahada', stamp: ['Achahada', 'agréé'], on: true },
  argml: { name: 'Mosquée de Lyon', stamp: ['Mosquée', 'de Lyon'], on: true },
  assalam: { name: 'Assalam Tomblaine', stamp: ['Assalam', 'Tomblaine'], on: true },
  mine: { name: 'Mes ajouts', on: true },
  supplied: { name: 'Viande certifiée', on: true },
  declared: { name: 'Déclaré halal', on: false },
  unknown: { name: 'À vérifier', on: false },
};
const SOURCES = { avs: 'AVS', achahada: 'Achahada', argml: 'Mosquée de Lyon', assalam: 'Assalam Tomblaine', mine: 'Mes ajouts', supplied: 'Viande certifiée', osm: 'OpenStreetMap', overture: 'Overture Maps' };
const MY_CERTS = {
  avs: 'Certificat AVS vu sur place', achahada: 'Certificat Achahada vu sur place',
  argml: 'Certificat Mosquée de Lyon vu sur place', assalam: 'Certificat Assalam vu sur place', viande: 'Dit acheter de la viande certifiée', tawakkoul: 'Trouvé sur Tawakkoul',
  autre: 'Autre certificat', aucun: 'Pas de certificat',
};
const css = getComputedStyle(document.documentElement);
const color = (k) => css.getPropertyValue(`--${k}`).trim();

// ---------- petits outils ----------
function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'c') node.style.setProperty('--c', `var(--${v})`);
    else if (k in node) node[k] = v;
    else node.setAttribute(k, v);
  }
  node.append(...children.filter((c) => c != null && c !== ''));
  return node;
}
const link = (href, label) => el('a', { href, target: '_blank', rel: 'noopener' }, label);
const km = (d) => (d < 1 ? `${Math.round(d * 100) * 10} m` : `${d.toFixed(1).replace('.', ',')} km`);
const frDate = (iso) => (iso ? new Date(`${iso}T12:00`).toLocaleDateString('fr-FR') : '');
async function api(url, options) {
  const res = await fetch(url, options);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Le serveur ne répond pas.');
  return data;
}

// ---------- état ----------
const saved = (() => { try { return JSON.parse(localStorage.getItem('zone')) || {}; } catch { return {}; } })();
const zone = { lat: 48.6921, lng: 6.1844, label: 'Nancy', radius: 10, ...saved };
let results = {}, status = {}, reason = {}, reach = {}, withdrawn = [], restos = [], openId = null, run = 0;
const PAGE = 150; // restos affichés par groupe avant « Afficher la suite »
let limits = {};
try { for (const [k, on] of Object.entries(JSON.parse(localStorage.getItem('filtres')) || {})) if (KINDS[k]) KINDS[k].on = !!on; } catch { /* rien d'enregistré */ }
function setFilter(k, on) {
  KINDS[k].on = on;
  $(`c-${k}`).checked = on;
  try { localStorage.setItem('filtres', JSON.stringify(Object.fromEntries(Object.entries(KINDS).map(([n, v]) => [n, v.on])))); } catch { /* stockage bloqué */ }
  render();
}

// ---------- carte ----------
const map = L.map('map', { zoomControl: false, preferCanvas: true }).setView([zone.lat, zone.lng], 13);
L.control.zoom({ position: 'bottomright' }).addTo(map);
L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
  maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
}).addTo(map);
const markers = L.layerGroup().addTo(map);
const ring = L.circle([zone.lat, zone.lng], { radius: 0, color: color('ink'), weight: 1.5, dashArray: '5 6', fill: false, interactive: false }).addTo(map);
map.on('dragend', () => { $('here').hidden = false; });

// Achahada et la Mosquée de Lyon ne montrent que quelques restos à la fois, sur leur carte comme ici.
// Quand on zoome sur un quartier, on demande ceux de la zone visible et on les ajoute aux précédents.
let moving;
map.on('moveend', () => { clearTimeout(moving); moving = setTimeout(loadVisible, 500); });
async function loadVisible() {
  const id = run, c = map.getCenter(), corner = map.getBounds().getNorthEast();
  const radius = Math.ceil(distanceKm(c, corner) * 10) / 10;
  if (radius >= zone.radius || distanceKm(c, zone) > zone.radius) return;
  await Promise.all(Object.keys(SOURCES).filter((s) => status[s] === 'capped').map(async (s) => {
    try {
      const { items } = await api(`/api/source/${s}?lat=${c.lat}&lng=${c.lng}&radius=${Math.max(1, radius)}`);
      if (id !== run) return;
      const known = new Set(results[s].map((r) => r.id));
      const fresh = items.filter((r) => !known.has(r.id) && distanceKm(r, zone) <= zone.radius);
      if (fresh.length) { results[s] = [...results[s], ...fresh]; render(); }
    } catch { /* on garde les restos déjà affichés */ }
  }));
}

// ---------- recherche ----------
async function search({ fit = true } = {}) {
  const id = ++run;
  results = {}; reason = {}; limits = {}; openId = null;
  status = Object.fromEntries(Object.keys(SOURCES).map((s) => [s, 'loading']));
  $('here').hidden = true;
  $('radius').value = String(zone.radius);
  try { localStorage.setItem('zone', JSON.stringify(zone)); } catch { /* stockage bloqué */ }
  ring.setLatLng([zone.lat, zone.lng]).setRadius(zone.radius * 1000);
  if (fit) map.fitBounds(ring.getBounds());
  render();
  await Promise.all(Object.keys(SOURCES).map((s) => load(s, id)));
}
async function load(source, id = run) {
  let next;
  try {
    const data = await api(`/api/source/${source}?lat=${zone.lat}&lng=${zone.lng}&radius=${zone.radius}`);
    next = data.capped ? 'capped' : 'ok';
    if (id === run) {
      results[source] = data.items;
      // Une source limitée donne les plus proches : tout est là jusqu'au plus lointain reçu.
      reach[source] = Math.max(0, ...data.items.map((r) => distanceKm(r, zone)));
    }
  } catch (e) { next = 'error'; if (id === run) reason[source] = e.message; }
  if (id !== run) return; // une recherche plus récente a démarré
  status[source] = next;
  render();
}

// ---------- affichage ----------
const checked = () => Object.keys(KINDS).filter((k) => KINDS[k].on);
function render() {
  restos = mergeAll(results, zone, withdrawn);
  const total = countKinds(restos);
  for (const k of Object.keys(KINDS)) {
    const n = total[k] || 0;
    $(`n-${k}`).textContent = n;
    $(`f-${k}`).hidden = n === 0; // un filtre sans resto dans la zone n'a rien à faire là
  }
  const on = checked();
  const shown = restos.filter((r) => r.kinds.some((k) => on.includes(k)));

  const loading = Object.keys(SOURCES).filter((s) => status[s] === 'loading');
  const certified = shown.filter((r) => r.labels.length).length;
  const count = `${shown.length} resto${shown.length > 1 ? 's' : ''} à ${zone.radius} km autour de ${zone.label}`;
  $('summary').textContent = shown.length
    ? `${count}, dont ${certified} certifié${certified > 1 ? 's' : ''}`
    : loading.length ? `Recherche autour de ${zone.label}…` : restos.length
        ? `Aucun resto avec ces filtres à ${zone.radius} km autour de ${zone.label}`
        : `Aucun resto trouvé à ${zone.radius} km autour de ${zone.label}. Agrandis le rayon.`;

  const notices = [];
  if (loading.length) notices.push(el('li', {}, `En attente : ${loading.map((s) => SOURCES[s]).join(', ')}`));
  for (const s of Object.keys(SOURCES)) {
    if (status[s] === 'error') {
      notices.push(el('li', { className: 'bad' }, `${/fichier/.test(reason[s] || '') ? reason[s] : `${SOURCES[s]} ne répond pas, ses restos manquent.`} `,
        el('button', { type: 'button', className: 'link', onclick: () => { status[s] = 'loading'; render(); load(s); } }, 'Réessayer')));
    }
    if (status[s] === 'capped') notices.push(el('li', {}, `${SOURCES[s]} : complet jusqu’à ${km(reach[s])}. Pour plus loin, zoome sur un quartier de la carte, ses restos s’ajoutent tout seuls.`));
  }
  $('notices').replaceChildren(...notices);
  // Un titre par niveau de confiance
  const groups = [['Certifiés', (r) => r.labels.length], ['Mes ajouts', (r) => r.kinds.includes('mine')],
    ['Se fournissent en viande certifiée', (r) => r.kinds.includes('supplied')],
    ['Déclarés halal, sans certificat vérifié', (r) => r.kinds.includes('declared')], ['À vérifier', () => true]];
  let left = shown;
  $('list').replaceChildren(...groups.flatMap(([label, test]) => {
    const inside = left.filter(test);
    left = left.filter((r) => !inside.includes(r));
    if (!inside.length) return [];
    const max = Math.max(limits[label] || PAGE, inside.findIndex((r) => r.id === openId) + 1);
    const more = inside.length > max && el('li', { className: 'more' },
      el('button', { type: 'button', className: 'btn', onclick: () => { limits[label] = max + PAGE; render(); } }, `Afficher la suite (${inside.length - max})`));
    return [el('li', { className: 'group' }, el('h2', {}, `${label} (${inside.length})`)), ...inside.slice(0, max).map(row), ...(more ? [more] : [])];
  }));
  // Ce que les filtres masquent par défaut reste annoncé en bas de liste.
  const visible = new Set(shown);
  for (const [k, what] of [['declared', 'déclarés halal, sans certificat vérifié'], ['unknown', 'à vérifier : personne n’a précisé s’ils sont halal']]) {
    const n = KINDS[k].on ? 0 : restos.filter((r) => !visible.has(r) && mainKindOf(r) === k).length;
    if (!n) continue;
    $('list').append(el('li', { className: 'more' },
      el('p', {}, `${n} resto${n > 1 ? 's' : ''} ${n > 1 ? what : what.replace('déclarés', 'déclaré').replace('s’ils sont', 's’il est')}`),
      el('button', { type: 'button', className: 'btn', onclick: () => setFilter(k, true) }, n > 1 ? 'Les afficher' : 'L’afficher')));
  }

  markers.clearLayers();
  // La liste va du plus sûr au moins sûr : on dessine à l'envers pour garder les certifiés au-dessus.
  for (const r of [...shown].reverse()) {
    const kind = r.labels[0] || mainKindOf(r);
    const c = color(kind), solid = r.labels.length || kind === 'mine' || kind === 'supplied';
    L.circleMarker([r.lat, r.lng], {
      radius: r.id === openId ? 13 : solid ? 9 : 6, color: solid ? '#fff' : c, weight: solid ? 2 : 3,
      fillColor: solid ? c : '#fff', fillOpacity: 1,
    }).bindTooltip(el('span', {}, r.name)).on('click', () => toggle(r.id, true)).addTo(markers);
  }
}

const mainKindOf = (r) => ['mine', 'supplied', 'declared', 'unknown'].find((k) => r.kinds.includes(k)) || r.kinds[0];
const certNames = (r) => [...new Set(r.proofs.filter((p) => p.source === 'supplied').flatMap((p) => p.certs.map((c) => c.name)))].join(', ');
function row(r) {
  const open = r.id === openId;
  const mainKind = mainKindOf(r);
  const marks = r.labels.length
    ? r.labels.map((l) => el('span', { className: 'stamp', c: l }, el('span', {}, KINDS[l].stamp[0]), el('span', {}, KINDS[l].stamp[1])))
    : mainKind === 'supplied'
      ? [el('span', { className: 'tag', c: 'supplied' }, el('span', {}, 'Viande'), el('b', {}, certNames(r)))]
      : [el('span', { className: 'plain', c: mainKind }, mainKind === 'mine' ? 'Ajouté par toi' : KINDS[mainKind].name)];
  const where = [r.address, [r.zip, r.city].filter(Boolean).join(' ')].filter(Boolean).join(', ') || r.cuisine || 'Adresse non renseignée';
  const li = el('li', { className: open ? 'resto open' : 'resto', id: `r-${r.id}` },
    el('button', { type: 'button', 'aria-expanded': String(open), onclick: () => toggle(r.id) },
      el('span', {}, el('span', { className: 'name' }, r.name), el('span', { className: 'where' }, `${km(r.distance)}, ${r.guessed ? 'vers ' : ''}${where}`)),
      el('span', { className: 'marks' }, ...marks)));
  if (r.withdrawn) li.querySelector('.where').after(el('span', { className: 'alert' }, 'Agrément Achahada retiré'));
  if (open) li.append(detail(r));
  return li;
}

const OSM_TEXT = {
  only: 'Déclaré 100 % halal sur OpenStreetMap', yes: 'Déclaré halal ou avec des plats halal sur OpenStreetMap',
  limited: 'Quelques plats halal selon OpenStreetMap', name: 'Le mot « halal » est dans son nom',
  unknown: 'Personne n’a précisé s’il est halal. À demander sur place',
};
function proofLine(p) {
  if (LABELS.includes(p.source)) {
    return el('li', { c: p.source }, `Présent sur la liste officielle ${KINDS[p.source].name}${p.ref ? `, agrément ${p.ref}` : ''}. `, link(p.link, 'Voir la liste'));
  }
  if (p.source === 'mine') {
    return el('li', { c: 'mine' }, `${MY_CERTS[p.cert] || 'Ajouté par toi'}, noté le ${frDate(p.updated)}. ${p.note || ''} `,
      el('button', { type: 'button', className: 'link', onclick: () => removeMine(p) }, 'Supprimer'));
  }
  if (p.source === 'supplied') {
    const names = p.certs.map((c) => c.name).join(' et ');
    if (p.via) return el('li', { c: 'supplied' }, `Viande ${names} selon ${p.via}, vérifiée le ${frDate(p.checked)}. Le resto lui-même n’est pas forcément agréé.`);
    return el('li', { c: 'supplied' }, `Annonce de la viande ${names} sur son site, lu le ${frDate(p.checked)}. Le resto lui-même n’est pas forcément agréé.`,
      ...p.certs.map((c) => el('blockquote', {}, `« …${c.quote}… » `, link(c.url, 'Voir la page'))));
  }
  if (p.source === 'overture') {
    return el('li', { c: p.confidence < 0.5 ? 'unknown' : 'declared' },
      `Classé restaurant halal dans Overture Maps${p.updated ? `, fiche du ${frDate(p.updated)}` : ''}${p.confidence < 0.5 ? '. Fiche peu sûre : vérifie qu’il existe encore' : ''}. `,
      /^https?:/.test(p.site || '') ? link(p.site, 'Voir son site') : null);
  }
  return el('li', { c: p.halal === 'unknown' ? 'unknown' : 'declared' },
    `${OSM_TEXT[p.halal] || OSM_TEXT.yes}${p.updated ? `, fiche modifiée le ${frDate(p.updated)}` : ''}. `, link(p.link, 'Voir la fiche'));
}
function detail(r) {
  const place = encodeURIComponent([r.name, r.address, r.city].filter(Boolean).join(' '));
  return el('div', { className: 'detail' },
    r.withdrawn ? el('p', { className: 'warn' }, 'Achahada indique avoir retiré l’agrément d’un resto de ce nom à cet endroit. ', link('https://achahada.com/resiliations/', 'Voir leur liste')) : null,
    r.sameDoor ? el('p', { className: 'warn' }, `Même adresse que ${r.sameDoor}, qui est certifié. C’est peut-être son ancien nom.`) : null,
    el('ul', {}, ...r.proofs.map(proofLine)),
    el('div', { className: 'go' },
      link(`https://www.google.com/maps/dir/?api=1&destination=${r.lat},${r.lng}`, 'Itinéraire'),
      link(`https://www.google.com/maps/search/?api=1&query=${place}`, 'Avis et horaires'),
      r.phone ? el('a', { href: `tel:${r.phone.replace(/[^\d+]/g, '')}` }, r.phone) : null));
}
function toggle(id, fromMap = false) {
  openId = openId === id && !fromMap ? null : id;
  render();
  const r = restos.find((x) => x.id === openId);
  if (!r) return;
  if (fromMap) $(`r-${id}`)?.scrollIntoView({ block: 'center' });
  else { map.setView([r.lat, r.lng], Math.max(map.getZoom(), 15)); $(`r-${id}`)?.firstChild.focus(); }
}

// ---------- commandes ----------
for (const [k, v] of Object.entries(KINDS)) {
  const box = el('input', { type: 'checkbox', id: `c-${k}`, checked: v.on, onchange: (e) => setFilter(k, e.target.checked) });
  $('filters').append(el('label', { c: k, id: `f-${k}`, hidden: true }, box, v.name, el('b', { id: `n-${k}` }, '0')));
}
function say(message) { $('notices').replaceChildren(el('li', { className: 'bad' }, message)); }

$('search').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    const [place] = await api(`/api/geocode?q=${encodeURIComponent($('q').value)}`);
    if (!place) return say('Lieu introuvable. Vérifie l’orthographe ou ajoute le code postal.');
    Object.assign(zone, { lat: place.lat, lng: place.lng, label: place.label, radius: Number($('radius').value) });
    search();
  } catch { say('La recherche de lieu ne répond pas. Déplace la carte puis choisis « Chercher dans cette zone ».'); }
});
$('radius').addEventListener('change', (e) => { zone.radius = Number(e.target.value); search(); });
$('here').addEventListener('click', () => {
  const c = map.getCenter();
  Object.assign(zone, { lat: c.lat, lng: c.lng, label: 'ce point de la carte' });
  search({ fit: false });
});
$('locate').addEventListener('click', () => {
  if (!navigator.geolocation) return say('Ton navigateur ne donne pas la position. Tape ta ville.');
  navigator.geolocation.getCurrentPosition(
    ({ coords }) => { Object.assign(zone, { lat: coords.latitude, lng: coords.longitude, label: 'ta position' }); search(); },
    () => say('Position refusée ou introuvable. Autorise-la dans le navigateur, ou tape ta ville.'),
    { timeout: 10_000 },
  );
});

$('add-open').addEventListener('click', () => { $('add-error').textContent = ''; $('add').showModal(); });
$('add-cancel').addEventListener('click', () => $('add').close());
$('add-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.target, button = form.querySelector('.main');
  button.disabled = true; $('add-error').textContent = '';
  try {
    const item = await api('/api/mine', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.fromEntries(new FormData(form))),
    });
    form.reset(); $('add').close();
    Object.assign(zone, { lat: item.lat, lng: item.lng, label: item.name });
    await search();
  } catch (err) { $('add-error').textContent = err.message; }
  finally { button.disabled = false; }
});
async function removeMine(p) {
  if (!confirm(`Supprimer « ${p.name} » de tes ajouts ?`)) return;
  try { await api(`/api/mine/${encodeURIComponent(p.id)}`, { method: 'DELETE' }); await load('mine'); }
  catch (err) { say(err.message); }
}

search();
api('/api/source/withdrawn?lat=0&lng=0&radius=1').then((d) => { withdrawn = d.items; render(); }).catch(() => { /* avertissement facultatif */ });
