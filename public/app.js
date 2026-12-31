import { mergeAll, countKinds, showDeclared, distanceKm, LABELS } from './merge.js';
import { matchResto, findRestos, decide, GOOD } from './recherche.js';
import { words } from './texte.js';
import { gallery, setupPhotos } from './photos.js';
import { drawCertifs } from './certifs.js';
import { kept, keep, forget } from './ajouts.js';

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
const SOURCES = { avs: 'AVS', achahada: 'Achahada', argml: 'Mosquée de Lyon', assalam: 'Assalam Tomblaine', mine: 'Mes ajouts', supplied: 'Viande certifiée', announced: 'Sites des restos', osm: 'OpenStreetMap', overture: 'Overture Maps' };
const MY_CERTS = {
  avs: 'Certificat AVS vu sur place', achahada: 'Certificat Achahada vu sur place',
  argml: 'Certificat Mosquée de Lyon vu sur place', assalam: 'Certificat Assalam vu sur place',
  halalservices: 'Certificat Halal Services vu sur place', alajna: 'Certificat Alajna vu sur place', halalverif: 'Certificat Halal Verif vu sur place', viande: 'Dit acheter de la viande certifiée', tawakkoul: 'Trouvé sur Tawakkoul',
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
const ICONS = {
  route: 'M5 21V11a4 4 0 0 1 4-4h10M15 3l4 4-4 4', star: 'm12 3.5 2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9-4.3-4.1 5.9-.8z',
  phone: 'M6 3h3.5l1.5 5-2.2 1.5a13 13 0 0 0 5.7 5.7L16 13l5 1.5V18a3 3 0 0 1-3 3A15 15 0 0 1 3 6a3 3 0 0 1 3-3z',
  map: 'm9 4-6 2.5V20l6-2.5 6 2.5 6-2.5V4l-6 2.5zM9 4v13.5M15 6.5V20', around: 'M12 21s-7-6-7-11a7 7 0 0 1 14 0c0 5-7 11-7 11zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  close: 'm6 6 12 12M18 6 6 18', back: 'M19 12H5M11 6l-6 6 6 6',
};
function icon(name) {
  const NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg'), path = document.createElementNS(NS, 'path');
  svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('class', 'icon'); svg.setAttribute('aria-hidden', 'true');
  path.setAttribute('d', ICONS[name]); svg.append(path);
  return svg;
}
// Le signe d'une catégorie, le même que sur la carte, dans les filtres et dans l'aide.
const dot = (k) => el('span', { className: `dot${k === 'supplied' ? ' ring' : k === 'declared' || k === 'unknown' ? ' small' : ''}`, c: k, 'aria-hidden': 'true' });
const plural = (n, word) => `${n} ${word.replace(/\(s\)/g, n > 1 ? 's' : '')}`;
const km = (d) => (d >= 100 ? `${Math.round(d)} km` : d < 1 ? `${Math.round(d * 100) * 10} m` : `${d.toFixed(1).replace('.', ',')} km`);
const frDate = (iso) => (iso ? new Date(`${iso}T12:00`).toLocaleDateString('fr-FR') : '');
const of = (name) => (/^[aeiouàâéèêîïôœ]/i.test(name) ? `d’${name}` : `de ${name}`); // d’Ixelles, de Nancy
const AT_HOME = ['localhost', '127.0.0.1'].includes(location.hostname); // sur le PC, sinon en ligne
async function api(url, options) {
  const res = await fetch(url, options).catch(() => { throw Object.assign(new Error(AT_HOME ? 'L’appli est arrêtée.' : 'Pas de connexion.'), { offline: true }); });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Le serveur ne répond pas.');
  return data;
}

// ---------- état ----------
const saved = (() => { try { return JSON.parse(localStorage.getItem('zone')) || {}; } catch { return {}; } })();
const zone = { lat: 48.6921, lng: 6.1844, label: 'Nancy', radius: 10, ...saved };
if (zone.q == null) zone.q = /^(ta position|ce point)/.test(zone.label) ? '' : zone.label;
let results = {}, status = {}, reason = {}, reach = {}, withdrawn = [], restos = [], openId = null, run = 0;
let found = null; // recherche d'un resto par son nom : { q, bySource, official, checked, more, missing, close }
let updated = {}, needFit = false, listScroll = 0;
const PAGE = 150; // restos affichés par groupe avant « Afficher la suite »
let limits = {}, osmFixed = false;
try { for (const [k, on] of Object.entries(JSON.parse(localStorage.getItem('filtres')) || {})) if (KINDS[k]) KINDS[k].on = !!on; } catch { /* rien d'enregistré */ }
let alone = false, refused = false; // « déclarés halal » affichés d'eux-mêmes, ou masqués à la main dans cette zone
function setFilter(k, on) {
  if (k === 'declared') refused = !on;
  KINDS[k].on = on;
  $(`c-${k}`).checked = on;
  try { localStorage.setItem('filtres', JSON.stringify(Object.fromEntries(Object.entries(KINDS).map(([n, v]) => [n, v.on])))); } catch { /* stockage bloqué */ }
  render();
}

// ---------- vues : liste, carte (petit écran seulement) et certifications ----------
const mobile = matchMedia('(max-width: 820px)');
const onMap = () => location.hash === '#carte';
const onCerts = () => location.hash === '#certifications';
const panel = document.querySelector('.panel');
const scrolled = (y) => { if (mobile.matches) window.scrollTo(0, y); else panel.scrollTop = y; };
let wanted = null; // certification demandée depuis une fiche
history.scrollRestoration = 'manual'; // on replace nous-mêmes la liste au bon endroit
const mapVisible = () => !mobile.matches || onMap();
// L'adresse de la page dit quelle vue est ouverte : le bouton retour du téléphone ramène donc à la liste.
function applyView() {
  const before = document.body.dataset.view, next = onCerts() ? 'certs' : onMap() && mobile.matches ? 'map' : 'list';
  if (before === 'list' && next !== 'list') listScroll = mobile.matches ? window.scrollY : panel.scrollTop;
  document.body.dataset.view = next;
  if (mobile.matches && next === 'map') window.scrollTo(0, 0);
  for (const a of $('views').children) {
    if (a.hash === { list: '#liste', map: '#carte', certs: '#certifications' }[next]) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  }
  if (next === 'certs') $('certs-open').setAttribute('aria-current', 'page'); else $('certs-open').removeAttribute('aria-current');
  if (next === 'certs' && before !== 'certs') showCertif();
  if (mapVisible() && next !== 'certs') {
    map.invalidateSize({ animate: false });
    const r = restos.find((x) => x.id === openId);
    if (r && mobile.matches) map.setView([r.lat, r.lng], Math.max(map.getZoom() || 0, 15), { animate: false });
    else if (needFit) fitZone();
  }
  render();
  // La fiche couvre le bas de la carte : le resto se place au milieu de ce qui reste visible.
  if (mobile.matches && next === 'map' && !$('card').hidden) map.panBy([0, ($('card').offsetHeight + 26) / 2], { animate: false });
  if (next === 'list' && before === 'certs') scrolled(listScroll); // exactement là où on était
  else if (mobile.matches && next === 'list' && before === 'map') {
    const open = openId && $(`r-${openId}`);
    if (open) open.scrollIntoView({ block: 'center' }); else window.scrollTo(0, listScroll);
  }
}
function fitZone() {
  needFit = !mapVisible(); // une carte masquée n'a pas de taille : on cadrera à l'ouverture
  if (needFit) return;
  if (found && restos.length) map.fitBounds(L.latLngBounds(restos.map((r) => [r.lat, r.lng])).pad(0.1), { animate: false, maxZoom: 15 });
  else map.fitBounds(ring.getBounds(), { animate: false });
}

// ---------- carte ----------
const map = L.map('map', { zoomControl: false, renderer: L.canvas({ tolerance: matchMedia('(pointer: coarse)').matches ? 10 : 2 }) }).setView([zone.lat, zone.lng], 13);
L.control.zoom({ position: mobile.matches ? 'topright' : 'bottomright', zoomInTitle: 'Zoomer', zoomOutTitle: 'Dézoomer' }).addTo(map);
L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
  maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
}).addTo(map);
// Halo autour du resto ouvert, ou de celui que la souris survole dans la liste.
const halo = L.circleMarker([0, 0], { radius: 20, weight: 2, opacity: 0, fillOpacity: 0, interactive: false }).addTo(map);
function highlight(r) {
  if (!r) return halo.setStyle({ opacity: 0, fillOpacity: 0 });
  const c = color(r.labels[0] || mainKindOf(r));
  halo.setLatLng([r.lat, r.lng]).setStyle({ color: c, fillColor: c, opacity: 1, fillOpacity: 0.22 });
}
const markers = L.layerGroup().addTo(map);
// Le contour de sélection sert au clavier, pas à la souris ni au doigt.
$('map').addEventListener('pointerdown', () => $('map').classList.add('by-pointer'), true);
$('map').addEventListener('keydown', () => $('map').classList.remove('by-pointer'), true);
$('map').addEventListener('blur', () => $('map').classList.remove('by-pointer'));
const ring = L.circle([zone.lat, zone.lng], { radius: 0, color: color('ink'), weight: 1.5, dashArray: '5 6', fill: false, interactive: false }).addTo(map);
map.on('dragend', () => { $('here').hidden = false; });
map.on('click', () => { if (mobile.matches && openId) { openId = null; render(); } });

// Achahada et la Mosquée de Lyon ne montrent que quelques restos à la fois, sur leur carte comme ici.
// Quand on zoome sur un quartier, on demande ceux de la zone visible et on les ajoute aux précédents.
let moving;
map.on('moveend', () => { clearTimeout(moving); moving = setTimeout(loadVisible, 500); });
async function loadVisible() {
  if (!mapVisible() || found) return;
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
async function search({ fit = true, keepFound = false } = {}) {
  const id = ++run;
  if (!keepFound) leaveFound();
  results = {}; reason = {}; limits = {}; updated = {}; openId = null; refused = false;
  say('');
  status = Object.fromEntries(Object.keys(SOURCES).map((s) => [s, 'loading']));
  $('here').hidden = true;
  $('radius').value = String(zone.radius);
  try { localStorage.setItem('zone', JSON.stringify(zone)); } catch { /* stockage bloqué */ }
  ring.setLatLng([zone.lat, zone.lng]).setRadius(zone.radius * 1000);
  if (!found) {
    if (fit) fitZone();
    if (document.activeElement !== $('q')) $('q').value = zone.q || '';
    document.title = `${zone.label}, mes restos halal`;
  }
  render();
  await Promise.all(Object.keys(SOURCES).map((s) => load(s, id)));
}
async function load(source, id = run) {
  let next;
  try {
    const data = await api(`/api/source/${source}?lat=${zone.lat}&lng=${zone.lng}&radius=${zone.radius}`);
    if (source === 'mine') data.items = [...data.items, ...kept().filter((r) => distanceKm(r, zone) <= zone.radius)];
    next = data.capped ? 'capped' : 'ok';
    if (id === run) {
      results[source] = data.items;
      updated[source] = data.updated;
      if (source === 'osm') osmFixed = !!data.fixed;
      // Une source limitée donne les plus proches : tout est là jusqu'au plus lointain reçu.
      reach[source] = Math.max(0, ...data.items.map((r) => distanceKm(r, zone)));
    }
  } catch (e) { next = e.offline ? 'offline' : 'error'; if (id === run) reason[source] = e.message; }
  if (id !== run) return; // une recherche plus récente a démarré
  status[source] = next;
  render();
}

// ---------- un resto cherché par son nom ----------
const official = ['achahada', 'argml'];
// Les restos trouvés, une fiche par adresse : les noms exacts d'abord, puis les plus proches.
function foundRestos() {
  const lists = { ...found.bySource };
  for (const s of official) {
    const seen = new Map([...(results[s] || []), ...found.official[s]].map((r) => [r.id, r]));
    lists[s] = [...seen.values()].filter((r) => matchResto(found.q, r) >= 0.7);
  }
  const all = mergeAll(lists, zone, withdrawn);
  for (const r of all) r.near = Math.max(...r.proofs.map((p) => matchResto(found.q, p))) >= GOOD ? 0 : 1;
  return all.sort((a, b) => a.near - b.near || a.distance - b.distance);
}
// Achahada et la Mosquée de Lyon : on regarde leur liste autour d'une adresse trouvée, pour savoir si elle est agréée.
async function checkOfficial(r, sources = official) {
  const mine = found;
  if (!mine || !r) return;
  await Promise.all(sources.map(async (s) => {
    const key = `${s}:${r.lat.toFixed(3)},${r.lng.toFixed(3)}`;
    if (mine.checked.has(key)) return;
    mine.checked.add(key);
    try {
      const { items } = await api(`/api/source/${s}?lat=${r.lat}&lng=${r.lng}&radius=1`);
      if (found !== mine || !items.length) return;
      mine.official[s].push(...items);
      render();
    } catch { mine.checked.delete(key); }
  }));
}
// Une fiche qui apparaît à l'écran et dont le site cite un de ces organismes est vérifiée d'elle-même, trois à la fois.
const waiting = [];
let checking = 0;
const seenRows = new IntersectionObserver((entries) => {
  for (const e of entries) {
    const r = e.isIntersecting && found && restos.find((x) => `r-${x.id}` === e.target.id);
    if (!r || r.labels.length) continue;
    const said = r.proofs.flatMap((p) => p.certs || []).map((c) => c.name);
    const sources = official.filter((s) => said.includes(KINDS[s].name));
    if (sources.length) waiting.push([found, r, sources]);
  }
  nextCheck();
});
async function nextCheck() {
  while (checking < 3 && waiting.length) {
    const [mine, r, sources] = waiting.shift();
    if (mine !== found) continue;
    checking++;
    checkOfficial(r, sources).finally(() => { checking--; nextCheck(); });
  }
}
function showFound(q, data) {
  found = { q, ...data, official: { achahada: [], argml: [] }, checked: new Set() };
  openId = null; limits = {};
  $('here').hidden = true; $('others').hidden = true;
  $('q').value = q;
  document.title = `« ${q} », mes restos halal`;
  const url = `?resto=${encodeURIComponent(q)}${location.hash}`;
  if (new URLSearchParams(location.search).get('resto') !== q) history.pushState(null, '', url);
  say('');
  render();
  fitZone();
  if (!mobile.matches) $('back').closest('.panel').scrollTop = 0; else if (!onMap()) window.scrollTo(0, 0);
  if (restos.length === 1) toggle(restos[0].id);
  restos.slice(0, 5).forEach((r) => checkOfficial(r));
}
function leaveFound() {
  if (!found && !new URLSearchParams(location.search).has('resto')) return;
  found = null; openId = null; limits = {};
  history.pushState(null, '', location.pathname + location.hash);
}
function backToZone() {
  leaveFound();
  $('q').value = zone.q || '';
  document.title = `${zone.label}, mes restos halal`;
  $('others').hidden = true; say('');
  render(); fitZone();
}
// Le resto choisi devient le centre de la carte, avec tout ce qu'il y a autour.
async function around(r) {
  const ids = r.proofs.map((p) => p.id);
  Object.assign(zone, { lat: r.lat, lng: r.lng, label: r.name, q: '' });
  $('others').hidden = true;
  await search();
  const same = restos.find((x) => x.proofs.some((p) => ids.includes(p.id)));
  if (same && openId !== same.id) toggle(same.id);
}

// ---------- écran « rien ici » : même présentation que la page d'erreur ----------
const act = (label, onclick, main = false) => el('button', { type: 'button', className: main ? 'btn main' : 'btn', onclick }, label);
const stopped = () => Object.keys(status).length > 0 && Object.values(status).every((s) => s === 'offline');
function emptyScreen() {
  const loading = Object.values(status).includes('loading');
  if (!found && stopped()) {
    if (!AT_HOME) return ['Hors ligne', 'Pas de connexion', ['Vérifie ton réseau, puis réessaie.'], [act('Réessayer', () => search(), true)]];
    return ['Hors service', 'L’appli est arrêtée', ['Le serveur sur ton PC ne répond plus. Double-clique sur lancer.cmd, puis réessaie.'], [act('Réessayer', () => search(), true)]];
  }
  if (restos.length || (loading && !found)) return null;
  if (!found && Object.values(status).some((s) => s === 'error' || s === 'offline')) {
    return ['Incomplet', 'La liste n’a pas pu se charger', ['Certaines sources ne répondent pas. Il y a peut-être des restos ici, mais on ne peut pas le savoir pour l’instant.'], [act('Réessayer', () => search(), true)]];
  }
  if (!found) {
    const wider = [5, 10, 20, 50].find((n) => n > zone.radius);
    return ['Rien ici', 'Aucun resto dans cette zone', [`On n’a rien trouvé à ${zone.radius} km autour ${of(zone.label)}.`],
      [wider && act(`Chercher à ${wider} km`, () => { zone.radius = wider; search(); }, true), act('Ajouter un resto', () => openAdd())]];
  }
  const { q, close } = found;
  return ['Introuvable', `Aucun resto nommé « ${q} »`, [
    close.length ? el('span', {}, 'Tu cherchais peut-être : ', ...close.map((name) => el('button', { type: 'button', className: 'link', onclick: () => find(name) }, name))) : 'Essaie avec moins de mots, ou seulement le début du nom.',
    'S’il existe vraiment, il n’est dans aucune de nos sources. Tu peux l’ajouter toi-même.'],
  [act(`Revenir à ${zone.label}`, backToZone, true), act('Ajouter ce resto', () => openAdd(q)), act('Chercher un lieu de ce nom', () => find(q, 'place'))]];
}
function renderEmpty() {
  const screen = emptyScreen();
  $('empty').hidden = !screen;
  document.body.classList.toggle('nothing', !!screen);
  if (!screen) return $('empty').replaceChildren();
  const [stamp, title, lines, actions] = screen;
  $('empty').replaceChildren(el('p', { className: 'stamp void', 'aria-hidden': 'true' }, el('span', {}, stamp)), el('h2', {}, title),
    ...lines.map((l) => el('p', {}, l)), el('div', { className: 'choices' }, ...actions.filter(Boolean)));
}

// ---------- affichage ----------
const checked = () => Object.keys(KINDS).filter((k) => KINDS[k].on);
function render() {
  restos = found ? foundRestos() : mergeAll(results, zone, withdrawn);
  // Une fiche peut changer de numéro quand une liste officielle arrive : on garde ouverte la même.
  if (openId && !restos.some((r) => r.id === openId)) openId = restos.find((r) => r.proofs.some((p) => p.id === openId))?.id ?? openId;
  $('filters').hidden = !!found;
  $('back').hidden = !found;
  $('back').replaceChildren(icon('back'), `Restos autour ${of(zone.label)}`);
  const total = countKinds(restos);
  for (const k of Object.keys(KINDS)) {
    const n = total[k] || 0;
    $(`n-${k}`).textContent = n;
    $(`f-${k}`).hidden = n === 0; // un filtre sans resto dans la zone n'a rien à faire là
  }
  const loading = Object.keys(SOURCES).filter((s) => status[s] === 'loading');
  alone = !found && showDeclared(total, { before: alone, loading: loading.length > 0, refused });
  const on = checked();
  if (alone && !on.includes('declared')) on.push('declared');
  $('c-declared').checked = on.includes('declared');
  const shown = found ? restos : restos.filter((r) => r.kinds.some((k) => on.includes(k))); // un resto cherché par son nom s'affiche quel que soit son label

  const certified = shown.filter((r) => r.labels.length).length;
  const area = `à ${zone.radius} km autour ${of(zone.label)}`;
  const sentence = found
    ? restos.length ? [plural(restos.length, 'adresse(s)'), `pour « ${found.q} »`] : [`Aucun resto nommé « ${found.q} »`, '']
    : certified ? [plural(certified, 'resto(s) certifié(s)'), shown.length > certified ? `et ${plural(shown.length - certified, 'autre(s)')}, ${area}` : area]
    : shown.length ? [plural(shown.length, 'resto(s)'), `aucun certifié, ${area}`]
    : loading.length ? [`Recherche autour ${of(zone.label)}…`, '']
    : [restos.length ? 'Aucun resto avec ces filtres' : 'Aucun resto trouvé', area];
  if ($('summary').textContent !== sentence.join(' ')) $('summary').replaceChildren(el('strong', {}, sentence[0]), ' ', el('span', {}, sentence[1])); // sinon un lecteur d'écran répète

  const notices = [];
  if (found) {
    if (found.more) notices.push(el('li', {}, 'Il y en a plus de 300 : voici les plus proches. Ajoute une ville pour préciser.'));
    else if (restos.length > 10) notices.push(el('li', {}, `Trop de choix ? Ajoute une ville, par exemple « ${found.q} Nancy ».`));
    if (restos.length) notices.push(el('li', {}, `Distances depuis ${zone.label}.${restos.length > 1 ? ' Les listes d’Achahada et de la Mosquée de Lyon sont vérifiées au fur et à mesure que tu défiles.' : ''}`));
    if (found.missing.length) notices.push(el('li', { className: 'bad' }, `Recherche incomplète, ces sources ne répondent pas : ${found.missing.map((s) => SOURCES[s]).join(', ')}.`));
  } else if (loading.length) notices.push(el('li', {}, `En attente : ${loading.map((s) => SOURCES[s]).join(', ')}`));
  if (alone && !KINDS.declared.on) notices.push(el('li', {}, 'Rien de certifié ici : voici les restos qui se déclarent halal. Demande le certificat sur place.'));
  $('list').setAttribute('aria-busy', String(loading.length > 0));
  for (const s of found ? [] : Object.keys(SOURCES)) {
    if (status[s] === 'error' || (status[s] === 'offline' && !stopped() && !loading.length)) {
      notices.push(el('li', { className: 'bad' }, `${/fichier/.test(reason[s] || '') ? reason[s] : `${SOURCES[s]} ne répond pas, ses restos manquent.`} `,
        el('button', { type: 'button', className: 'link', onclick: () => { status[s] = 'loading'; render(); load(s); } }, 'Réessayer')));
    }
    if (status[s] === 'capped') notices.push(el('li', {}, `${SOURCES[s]} : liste complète jusqu’à ${km(reach[s])}. Plus loin, zoome sur la carte pour voir la suite.`));
  }
  $('notices').replaceChildren(...notices);
  // Un titre par niveau de confiance
  const groups = found ? [['Adresses trouvées', (r) => !r.near], ['Noms proches', () => true]] : [['Certifiés', (r) => r.labels.length], ['Mes ajouts', (r) => r.kinds.includes('mine')],
    ['Se fournissent en viande certifiée', (r) => r.kinds.includes('supplied')],
    ['Déclarés halal, sans certificat vérifié', (r) => r.kinds.includes('declared')], ['À vérifier', () => true]];
  let left = shown;
  const focus = focusedInList();
  $('list').replaceChildren(...groups.flatMap(([label, test]) => {
    const inside = left.filter(test);
    left = left.filter((r) => !inside.includes(r));
    if (!inside.length) return [];
    const max = Math.max(limits[label] || PAGE, inside.findIndex((r) => r.id === openId) + 1);
    const more = inside.length > max && el('li', { className: 'more' },
      el('button', { type: 'button', className: 'btn', onclick: () => { limits[label] = max + PAGE; render(); focusRow(inside[max]); } }, `Afficher la suite (${inside.length - max})`));
    return [el('li', { className: 'group' }, el('h2', {}, `${label} `, el('span', {}, inside.length))), ...inside.slice(0, max).map((r) => row(r)), ...(more ? [more] : [])];
  }));
  if (!shown.length && loading.length && !found) {
    $('list').append(...Array.from({ length: 6 }, () => el('li', { className: 'ghost', 'aria-hidden': 'true' }, el('i'), el('i'), el('i'))));
  }
  // Peu de certifiés : on dit que les listes officielles s'arrêtent là, pour ne pas laisser croire à un oubli.
  const complete = ['avs', 'achahada', 'argml', 'assalam'].every((s) => status[s] === 'ok' && KINDS[s].on);
  if (!found && complete && certified < 5) {
    $('list').append(el('li', { className: 'more' }, el('p', {}, `${certified ? 'Aucun autre resto certifié' : 'Aucun resto certifié'} dans cette zone sur les listes d’AVS, d’Achahada, de la Mosquée de Lyon et d’Assalam.`)));
  }
  // Ce que les filtres masquent par défaut reste annoncé en bas de liste.
  const visible = new Set(shown);
  for (const [k, what] of [['declared', 'déclarés halal, sans certificat vérifié'], ['unknown', 'à vérifier : personne n’a précisé s’ils sont halal']]) {
    const n = found || on.includes(k) ? 0 : restos.filter((r) => !visible.has(r) && mainKindOf(r) === k).length;
    if (!n) continue;
    $('list').append(el('li', { className: 'more' },
      el('p', {}, `${n} resto${n > 1 ? 's' : ''} ${n > 1 ? what : what.replace('déclarés', 'déclaré').replace('s’ils sont', 's’il est')}`),
      el('button', { type: 'button', className: 'btn', onclick: () => { setFilter(k, true); focusRow(restos.find((r) => mainKindOf(r) === k && !r.labels.length)); } }, n > 1 ? 'Les afficher' : 'L’afficher')));
  }

  seenRows.disconnect();
  if (found) for (const li of $('list').querySelectorAll('.resto')) seenRows.observe(li);
  renderEmpty();
  restoreFocus(focus);
  renderCard();
  renderOrigins();

  ring.setStyle({ opacity: found ? 0 : 0.7 });
  highlight(shown.find((r) => r.id === openId));
  markers.clearLayers();
  // La liste va du plus sûr au moins sûr : on dessine à l'envers pour garder les certifiés au-dessus.
  for (const r of [...shown].reverse()) {
    const kind = r.labels[0] || mainKindOf(r);
    // La forme dit la même chose que la couleur : plein = certifié, anneau épais = viande certifiée, petit anneau = non vérifié.
    const c = color(kind), solid = r.labels.length || kind === 'mine', ringed = kind === 'supplied';
    L.circleMarker([r.lat, r.lng], {
      radius: r.id === openId ? 12 : solid ? 9 : ringed ? 8 : 5, color: solid ? '#fff' : c, weight: solid ? 2 : ringed ? 5 : 2.5, bubblingMouseEvents: false,
      fillColor: solid ? c : '#fff', fillOpacity: 1,
    }).bindTooltip(el('span', {}, r.name)).on('click', () => toggle(r.id, true)).addTo(markers);
  }
}

// La liste est reconstruite à chaque changement : on remet le clavier là où il était.
function focusedInList() {
  const active = document.activeElement, item = active?.closest?.('#list .resto');
  if (!item) return null;
  const all = [...item.querySelectorAll('a, button')], index = all.indexOf(active);
  return { id: item.id, index: index ? index - all.length : 0 }; // depuis la fin : les photos arrivent au début de la fiche
}
function restoreFocus(f) {
  const targets = f && $(f.id)?.querySelectorAll('a, button');
  if (targets?.length) ([...targets].at(f.index) || targets[0]).focus({ preventScroll: true });
}
const focusRow = (r) => { if (r) $(`r-${r.id}`)?.querySelector('button').focus(); };

// Sur téléphone, le resto touché s'ouvre en bas de la carte.
function renderCard() {
  const r = mobile.matches && onMap() && restos.find((x) => x.id === openId);
  $('card').hidden = !r;
  $('card').replaceChildren(...(r ? [row(r, true)] : []));
}
function renderOrigins() {
  const day = (s) => (updated[s] ? `du ${frDate(updated[s])}` : 'de date inconnue');
  const live = [['AVS, Achahada, Mosquée de Lyon', 'Lus en direct sur leurs sites à chaque recherche. Un ajout ou un retrait se voit dans l’heure.'],
    ['Assalam Tomblaine', 'Lu sur le site de la mosquée, revérifié toutes les 12 heures.'],
    ['OpenStreetMap', `Copie ${day('osm')}, ${osmFixed ? 'remise à jour quand tu republies l’appli' : 'remise à jour toute seule chaque semaine'}.`],
    ['Viande certifiée', `Sites des restos lus le ${frDate(updated.supplied) || '?'}. Ne se met pas à jour tout seul.`],
    ['Overture Maps', `Copie ${day('overture')}. Ne se met pas à jour toute seule. © Overture Maps Foundation`]];
  $('origins').replaceChildren(...live.flatMap(([t, d]) => [el('dt', {}, t), el('dd', {}, d)]));
}

const mainKindOf = (r) => ['mine', 'supplied', 'declared', 'unknown'].find((k) => r.kinds.includes(k)) || r.kinds[0];
const certNames = (r) => [...new Set(r.proofs.filter((p) => p.source === 'supplied').flatMap((p) => p.certs.map((c) => c.name)))].join(', ');
// Chaque tampon est posé un peu de travers, comme à la main, et toujours pareil pour un même resto.
const tilt = (id) => ([...String(id)].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 997, 7) % 11) - 7;
function stamp(l, r, open) {
  const ref = open && r.proofs.find((p) => p.source === l)?.ref;
  const node = el('span', { className: 'stamp', c: l }, el('span', {}, KINDS[l].stamp[0]), el('span', {}, KINDS[l].stamp[1]), ref ? el('small', {}, ref) : null);
  node.style.setProperty('--r', `${tilt(r.id)}deg`);
  return node;
}
let pressed = null; // le resto qu'on vient d'ouvrir : son tampon s'imprime une seule fois
function row(r, inCard = false) {
  const open = r.id === openId;
  const mainKind = mainKindOf(r);
  const marks = r.labels.length
    ? r.labels.map((l) => stamp(l, r, open))
    : mainKind === 'supplied'
      ? [el('span', { className: 'tag', c: 'supplied' }, el('span', {}, 'Viande'), el('b', {}, certNames(r)))]
      : [el('span', { className: 'plain', c: mainKind }, dot(mainKind), mainKind === 'mine' ? 'Ajouté par toi' : KINDS[mainKind].name)];
  const where = [r.address, [r.zip, r.city].filter(Boolean).join(' ')].filter(Boolean).join(', ') || r.cuisine || 'Adresse non renseignée';
  // Plusieurs adresses du même nom : la ville les distingue d'un coup d'œil.
  const title = found && r.city && !words(r.name).join(' ').includes(words(r.city).join(' ')) ? `${r.name}, ${r.city}` : r.name;
  const li = el(inCard ? 'div' : 'li', { className: `resto${open ? ' open' : ''}${open && pressed === r.id ? ' press' : ''}`, ...(inCard ? {} : { id: `r-${r.id}`, onmouseenter: () => highlight(r), onmouseleave: () => highlight(restos.find((x) => x.id === openId)) }) },
    el('button', { type: 'button', 'aria-expanded': String(open), onclick: () => toggle(r.id) },
      el('span', {}, el('span', { className: 'name' }, title), el('span', { className: 'where' }, el('b', {}, km(r.distance)), ` ${r.guessed ? 'vers ' : ''}${where}`)),
      el('span', { className: 'marks' }, ...marks)));
  if (r.withdrawn) li.querySelector('.where').after(el('span', { className: 'alert' }, 'Agrément Achahada retiré'));
  if (open) li.append(detail(r, inCard));
  return li;
}

const OSM_TEXT = {
  only: 'Déclaré 100 % halal sur OpenStreetMap', yes: 'Déclaré halal ou avec des plats halal sur OpenStreetMap',
  limited: 'Quelques plats halal selon OpenStreetMap', name: 'Le mot « halal » est dans son nom',
  unknown: 'Sa fiche OpenStreetMap ne dit pas s’il est halal. À demander sur place',
};
const proof = (kind, text, ...extra) => el('li', {}, dot(kind), el('div', {}, el('p', {}, text), ...extra));
const links = (...items) => el('div', { className: 'links' }, ...items);
const explain = (k, label) => el('button', { type: 'button', className: 'link', onclick: () => { wanted = k; location.hash = '#certifications'; } }, label);
function proofLine(p) {
  if (p.partly) {
    const { body, quote, url, checked } = p.partly;
    return proof('unknown', body ? `Son site nomme ${body}, un organisme que tu n’as pas retenu. Lu le ${frDate(checked)}.`
      : `Pas entièrement halal d’après son site, lu le ${frDate(checked)}. Demande sur place ce qui l’est.`,
    quote ? el('blockquote', {}, `« ${quote} » `, link(url, 'Voir la page')) : links(link(url, 'Voir la page')));
  }
  if (LABELS.includes(p.source)) {
    return proof(p.source, el('span', {}, `Sur la liste officielle ${KINDS[p.source].name}`, p.ref ? el('span', {}, ', agrément ', el('span', { className: 'ref' }, p.ref)) : null, '.'),
      links(link(p.link, 'Voir la liste'), explain(p.source, 'Ce que ce label vérifie')));
  }
  if (p.source === 'mine') {
    return proof('mine', `${MY_CERTS[p.cert] || 'Ajouté par toi'}, noté le ${frDate(p.updated)}. ${p.note || ''}`,
      links(el('button', { type: 'button', className: 'link', onclick: () => removeMine(p) }, 'Supprimer')));
  }
  if (p.source === 'supplied') {
    const names = p.certs.map((c) => c.name).join(' et ');
    if (p.via) return proof('supplied', `Viande ${names} selon ${p.via}, vérifiée le ${frDate(p.checked)}. Le resto lui-même n’est pas forcément agréé.`, links(explain('supplied', 'Quelle différence ?')));
    return proof('supplied', `Annonce de la viande ${names} sur son site, lu le ${frDate(p.checked)}. Le resto lui-même n’est pas forcément agréé.`,
      ...p.certs.map((c) => el('blockquote', {}, `« …${c.quote}… » `, link(c.url, 'Voir la page'))), links(explain('supplied', 'Quelle différence ?')));
  }
  if (p.source === 'announced') {
    const said = /[cz]ertifi/i.test(p.quote) && !/pas certifi/i.test(p.quote) ? 'Se dit certifié halal' : 'Se dit halal';
    return proof('declared', `${said} sur son site, lu le ${frDate(p.checked)}, sans nommer d’organisme. Demande à voir le certificat.`,
      el('blockquote', {}, `« ${p.quote} » `, link(p.url, 'Voir la page')));
  }
  if (p.source === 'overture') {
    return proof(p.confidence < 0.5 ? 'unknown' : 'declared',
      `Classé restaurant halal dans Overture Maps${p.updated ? `, fiche du ${frDate(p.updated)}` : ''}${p.confidence < 0.5 ? '. Fiche peu sûre : vérifie qu’il existe encore' : ''}.`,
      /^https?:/.test(p.site || '') ? links(link(p.site, 'Voir son site')) : null);
  }
  return proof(p.halal === 'unknown' ? 'unknown' : 'declared',
    `${OSM_TEXT[p.halal] || OSM_TEXT.yes}${p.updated ? `, fiche modifiée le ${frDate(p.updated)}` : ''}.`, links(link(p.link, 'Voir la fiche')));
}
function detail(r, inCard = false) {
  const place = encodeURIComponent([r.name, r.address, r.city].filter(Boolean).join(' '));
  return el('div', { className: 'detail' },
    gallery(r, r.name, { el, api }),
    r.withdrawn ? el('p', { className: 'warn' }, 'Achahada indique avoir retiré l’agrément d’un resto de ce nom à cet endroit. ', link('https://achahada.com/resiliations/', 'Voir leur liste')) : null,
    r.sameDoor ? el('p', { className: 'warn' }, `Même adresse que ${r.sameDoor}, qui est certifié. C’est peut-être son ancien nom.`) : null,
    el('ul', {}, ...r.proofs.map(proofLine)),
    el('div', { className: 'go' },
      go(`https://www.google.com/maps/dir/?api=1&destination=${r.lat},${r.lng}`, 'route', 'Itinéraire', true),
      go(`https://www.google.com/maps/search/?api=1&query=${place}`, 'star', 'Avis et photos'),
      r.phone ? el('a', { className: 'btn', href: `tel:${r.phone.replace(/[^\d+]/g, '')}` }, icon('phone'), r.phone) : null,
      found ? el('button', { type: 'button', className: 'btn', onclick: () => around(r) }, icon('around'), 'Restos autour') : null,
      inCard ? el('button', { type: 'button', className: 'btn square', 'aria-label': 'Fermer la fiche', onclick: () => toggle(r.id) }, icon('close')) : el('a', { href: '#carte', className: 'btn tomap' }, icon('map'), 'Sur la carte')));
}
const go = (href, sign, label, main = false) => el('a', { className: main ? 'btn main' : 'btn', href, target: '_blank', rel: 'noopener' }, icon(sign), label);
const calm = matchMedia('(prefers-reduced-motion: reduce)');
function toggle(id, fromMap = false) {
  if (onCerts()) { location.hash = '#liste'; applyView(); } // resto touché sur la carte pendant la lecture des certifications
  openId = openId === id && !fromMap ? null : id;
  pressed = openId;
  render();
  pressed = null;
  const r = restos.find((x) => x.id === openId);
  if (!r) return;
  checkOfficial(r);
  if (mobile.matches) {
    // La fiche couvre le bas de la carte : on garde le point visible au-dessus.
    if (fromMap) map.panInside([r.lat, r.lng], { paddingTopLeft: [30, 60], paddingBottomRight: [30, $('card').offsetHeight + 40], animate: false });
  } else if (fromMap) $(`r-${id}`)?.scrollIntoView({ block: 'center' });
  else map.setView([r.lat, r.lng], Math.max(map.getZoom(), 15), { animate: !calm.matches });
}

// ---------- commandes ----------
for (const [k, v] of Object.entries(KINDS)) {
  const box = el('input', { type: 'checkbox', id: `c-${k}`, checked: v.on, onchange: (e) => setFilter(k, e.target.checked) });
  $('filters').append(el('label', { c: k, id: `f-${k}`, hidden: true }, box, v.name, ' ', el('b', { id: `n-${k}` }, '0')));
}
function say(message, bad = true) { $('message').textContent = message; $('message').classList.toggle('bad', bad); }

function goTo(place, all = []) {
  // Plusieurs villes du même nom : on garde le code postal dans le champ et on propose les autres.
  const rest = all.filter((p) => p !== place && p.type === 'municipality');
  Object.assign(zone, { lat: place.lat, lng: place.lng, label: place.label, q: rest.length ? `${place.label} ${place.zip}` : place.label });
  search();
  $('others').hidden = !rest.length;
  $('others').replaceChildren('Autre ville ? ', ...rest.slice(0, 4).map((p) => el('button', { type: 'button', className: 'link', onclick: () => { goTo(p, all); $('q').focus(); } }, `${p.label} (${p.context.split(',').slice(0, 2).join(',')})`)));
}

// Ce qui est tapé peut être une ville, une adresse ou un resto : on cherche les deux et on garde le plus ressemblant.
let asked = 0;
async function find(q, only = '') {
  const id = ++asked;
  q = q.trim();
  $('q').value = q;
  say('Recherche…', false);
  const [places, hits] = await Promise.all([
    only === 'resto' ? [] : api(`/api/geocode?q=${encodeURIComponent(q)}`).catch((e) => e),
    only === 'place' ? { best: 0 } : api(`/api/search?q=${encodeURIComponent(q)}&lat=${zone.lat}&lng=${zone.lng}`).catch((e) => e),
  ]);
  if (id !== asked) return; // une recherche plus récente a démarré
  if (hits.bySource) { // les ajouts gardés sur l'appareil, que le serveur ne connaît pas
    const own = findRestos(q, { mine: kept() }, (r) => distanceKm(r, zone));
    if (own.bySource.mine) { hits.bySource.mine = [...(hits.bySource.mine || []), ...own.bySource.mine]; hits.best = Math.max(hits.best, own.best); }
  }
  const noPlaces = places instanceof Error, noHits = hits instanceof Error;
  if (noPlaces && noHits || (only && (noPlaces || noHits))) return say(!AT_HOME && (places.offline || hits.offline) ? 'Pas de connexion. Vérifie ton réseau, puis réessaie.' : places.offline || hits.offline ? 'L’appli est arrêtée. Double-clique sur lancer.cmd sur ton PC, puis réessaie.' : 'La recherche ne répond pas. Réessaie dans un instant.');
  const list = noPlaces ? [] : places, best = noHits ? 0 : hits.best;
  const choice = only || decide(q, list, best);
  if (choice === 'place') {
    if (!list.length) return say(`Aucun lieu nommé « ${q} ». Vérifie l’orthographe ou ajoute le code postal.`);
    zone.radius = Number($('radius').value);
    goTo(list[0], list);
    if (best >= GOOD) offer(`Un resto nommé « ${q} » ?`, 'Voir les adresses', () => find(q, 'resto'));
    return;
  }
  if (noHits) return say('La recherche de restos ne répond pas. Réessaie dans un instant.');
  showFound(q, hits);
  if (list[0]?.match) offer(`Tu cherchais la ville ?`, list[0].label, () => find(q, 'place'));
}
function offer(question, label, onclick) {
  if ($('others').hidden) $('others').replaceChildren();
  $('others').hidden = false;
  $('others').append(`${question} `, el('button', { type: 'button', className: 'link', onclick }, label));
}
$('search').addEventListener('submit', (e) => {
  e.preventDefault();
  $('q').blur(); // referme le clavier du téléphone
  find($('q').value);
});
$('radius').addEventListener('change', (e) => { zone.radius = Number(e.target.value); search(); });
$('here').addEventListener('click', () => {
  const c = map.getCenter();
  Object.assign(zone, { lat: c.lat, lng: c.lng, label: 'ce point de la carte', q: '' });
  $('others').hidden = true;
  search({ fit: false });
});
$('locate').addEventListener('click', () => {
  if (!navigator.geolocation) return say('Ton navigateur ne donne pas la position. Tape ta ville.');
  say('Recherche de ta position…', false);
  navigator.geolocation.getCurrentPosition(
    ({ coords }) => { Object.assign(zone, { lat: coords.latitude, lng: coords.longitude, label: 'ta position', q: '' }); $('others').hidden = true; search(); },
    () => say('Position refusée ou introuvable. Autorise-la dans le navigateur, ou tape ta ville.'),
    { timeout: 10_000 },
  );
});

function openAdd(name = '') {
  $('add-error').textContent = '';
  if (name) $('add-form').elements.name.value = name;
  $('add').showModal();
}
// L'onglet s'ouvre sur la certification demandée depuis une fiche, sinon en haut.
function showCertif() {
  const target = wanted && $(`certif-${wanted}`);
  for (const d of $('certs-list').querySelectorAll('details')) d.open = d === target;
  for (const li of $('certs').querySelectorAll('.labels li')) li.classList.toggle('lit', li === target);
  scrolled(0);
  if (target) target.scrollIntoView({ block: 'center' });
  const focus = target ? target.querySelector('summary') || target : $('certs-title');
  if (!focus.matches('summary')) focus.tabIndex = -1;
  focus.focus({ preventScroll: true });
  wanted = null;
}
setupPhotos();
drawCertifs($('certs-list'), el);
$('certs-open').addEventListener('click', () => { location.hash = onCerts() ? '#liste' : '#certifications'; });
$('certs-back').addEventListener('click', () => { location.hash = '#liste'; });
$('add-open').addEventListener('click', () => openAdd());
$('back').addEventListener('click', backToZone);
$('add-cancel').addEventListener('click', () => $('add').close());
$('add-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.target, button = form.querySelector('.main');
  button.disabled = true; $('add-error').textContent = '';
  try {
    const item = await api('/api/mine', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.fromEntries(new FormData(form))),
    });
    if (item.keep) { delete item.keep; keep(item); }
    form.reset(); $('add').close();
    Object.assign(zone, { lat: item.lat, lng: item.lng, label: item.name, q: '' });
    $('others').hidden = true;
    if (!KINDS.mine.on) setFilter('mine', true); // sinon le resto ajouté serait invisible
    await search();
    const added = restos.find((r) => r.proofs.some((p) => p.id === item.id));
    if (added && openId !== added.id) toggle(added.id);
    focusRow(added);
  } catch (err) { $('add-error').textContent = err.message; }
  finally { button.disabled = false; }
});
async function removeMine(p) {
  if (!confirm(`Supprimer « ${p.name} » de tes ajouts ?`)) return;
  try { if (!forget(p.id)) await api(`/api/mine/${encodeURIComponent(p.id)}`, { method: 'DELETE' }); await load('mine'); }
  catch (err) { say(err.message); }
}

// Boutons précédent et suivant du navigateur : on retrouve la recherche ou la zone d'avant.
window.addEventListener('popstate', () => {
  const q = new URLSearchParams(location.search).get('resto');
  if (q && q !== found?.q) find(q, 'resto');
  else if (!q && found) { found = null; openId = null; $('q').value = zone.q || ''; document.title = `${zone.label}, mes restos halal`; render(); fitZone(); }
});
window.addEventListener('hashchange', applyView);
mobile.addEventListener('change', applyView);
applyView();

const start = new URLSearchParams(location.search);
search({ keepFound: true });
if (start.get('resto')) find(start.get('resto'), 'resto');
else if (start.get('q')) { history.replaceState(null, '', location.pathname); find(start.get('q')); } // venu de la page d'erreur
api('/api/source/withdrawn?lat=0&lng=0&radius=1').then((d) => { withdrawn = d.items; render(); }).catch(() => { /* avertissement facultatif */ });
