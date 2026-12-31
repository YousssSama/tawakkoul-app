// Photos d'une fiche ouverte. On ne montre qu'une image chargée et assez grande : jamais de cadre cassé.
import { googleBlock } from './google.js';

const known = new Map(); // fiche -> { state, photos, street, google }
const NAMES = { argml: 'la Mosquée de Lyon', achahada: 'Achahada', assalam: 'la mosquée de Tomblaine' };
const MAX = 8;

// La même fiche peut gagner une source en cours de route, et donc une photo : ses preuves font sa clé.
const keyOf = (r) => r.proofs.map((p) => p.id).sort().join('|');

function measure(url) {
  return new Promise((resolve) => {
    const img = new Image();
    const end = (ok) => { clearTimeout(timer); resolve(ok ? { w: img.naturalWidth, h: img.naturalHeight } : null); };
    const timer = setTimeout(() => end(false), 9000);
    img.referrerPolicy = 'no-referrer';
    img.onload = () => end(true);
    img.onerror = () => end(false);
    img.src = url;
  });
}
// Un bandeau, une vignette ou un pictogramme n'est pas une photo du resto.
export const isPhoto = ({ w, h }) => w >= 400 && h >= 260 && w / h >= 0.5 && w / h <= 2.4;

async function load(r, api) {
  // 1. Les images publiées par le certificateur, resto par resto.
  const own = await Promise.all(r.proofs.filter((p) => p.photo).map(async (p) => {
    const size = await measure(p.photo);
    if (!size || size.w < 100) return null;
    return { url: p.photo, credit: `Publiée par ${NAMES[p.source]}`, page: p.link, logo: p.source !== 'argml' || !isPhoto(size) };
  }));
  const photos = own.filter(Boolean);
  // 2. Les photos du propre site du resto.
  const ids = r.proofs.filter((p) => ['avs', 'mine', 'supplied', 'osm', 'overture'].includes(p.source)).map((p) => p.id);
  if (ids.length) {
    const { sites } = await api(`/api/photos?lat=${r.lat}&lng=${r.lng}&ids=${encodeURIComponent(ids.join(','))}`).catch(() => ({ sites: [] }));
    for (const s of sites) {
      const sizes = await Promise.all(s.images.map(measure));
      photos.push(...s.images.map((url, i) => sizes[i] && isPhoto(sizes[i]) && { url, credit: `Sur ${s.host}`, page: s.page }).filter(Boolean));
    }
  }
  // 3. Sans vraie photo : un lien vers la rue devant l'adresse. Elle montre parfois le voisin, donc pas dans la fiche.
  let view = null;
  if (!photos.some((p) => !p.logo)) {
    const { street } = await api(`/api/street?lat=${r.lat}&lng=${r.lng}`).catch(() => ({}));
    if (street && await measure(street.url)) {
      const when = street.date ? new Date(`${street.date}T12:00`).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }) : '';
      view = { url: street.url, street, credit: `La rue devant l’adresse${when ? `, ${when}` : ''}. ${street.author}, Panoramax`, page: street.link };
    }
  }
  return { photos: photos.sort((a, b) => Boolean(a.logo) - Boolean(b.logo)).slice(0, MAX), street: view };
}

// Vue à 360° : on n'en montre qu'un quart, tourné vers le resto.
export const turned = (at) => `calc(50cqw - ${Math.round(at * 40000) / 100}cqw) 50%`;

function picture(p, name, el) {
  if (p.street) {
    const view = el('span', { className: 'street', role: 'img', 'aria-label': `La rue devant ${name}` });
    view.style.backgroundImage = `url("${p.url.replace(/["\\\n]/g, encodeURIComponent)}")`;
    view.style.backgroundPosition = turned(p.street.at);
    return el('span', { className: 'frame' }, view);
  }
  return el('img', { src: p.url, alt: p.logo ? `Logo de ${name}` : `Photo de ${name}`, referrerPolicy: 'no-referrer', draggable: false, className: p.logo ? 'logo' : '' });
}

// Le bloc de photos d'une fiche. Il se remplit tout seul, sans reconstruire la liste.
let config = null;
async function googleKey(api) {
  config ||= api('/api/config').then((c) => c.google, () => '');
  return config;
}
export function gallery(r, name, { el, api }) {
  const key = keyOf(r);
  let entry = known.get(key);
  if (entry?.state === 'done' && !entry.google && !entry.photos.length && Date.now() - entry.at > 30_000) entry = null; // un site a pu être en panne : on réessaie
  if (!entry) {
    entry = { state: 'loading', photos: [] };
    known.set(key, entry);
    const fromGoogle = googleKey(api).then((k) => k && googleBlock(r, k)).catch((e) => { console.warn('[google]', e.message); for (const n of document.querySelectorAll('body > .google-load')) n.remove(); return null; });
    fromGoogle.then((google) => (google ? { google } : load(r, api))).catch(() => ({})).then((result) => {
      Object.assign(entry, { state: 'done', at: Date.now() }, result);
      for (const box of document.querySelectorAll('.photos')) if (box.dataset.key === key) box.replaceWith(build(entry, key, name, el));
    });
  }
  return build(entry, key, name, el);
}
function build(entry, key, name, el) {
  const box = el('div', { className: 'photos' });
  box.dataset.key = key;
  if (entry.state === 'loading') {
    box.append(el('div', { className: 'waiting', role: 'status' }, el('span', { className: 'sr' }, 'Recherche de photos…')));
    return box;
  }
  if (entry.google) { box.append(entry.google); return box; } // le même bloc est déplacé, jamais redemandé
  const street = entry.street && el('button', { type: 'button', className: 'link', onclick: () => enlarge([entry.street], 0, name, el) }, 'Voir la rue');
  if (!entry.photos.length) {
    box.classList.add('none');
    box.append(el('p', {}, 'Pas encore de photo ici. Regarde celles de Google avec « Avis et photos »', street ? ', ou : ' : '.', street || ''));
    return box;
  }
  const strip = el('ul', { className: entry.photos.length === 1 ? 'strip one' : 'strip' }, ...entry.photos.map((p, i) => el('li', {},
    el('button', { type: 'button', 'aria-label': `Agrandir la photo ${i + 1} sur ${entry.photos.length}`, onclick: () => enlarge(entry.photos, i, name, el) }, picture(p, name, el)))));
  const credits = [...new Set(entry.photos.map((p) => p.credit))];
  box.append(strip, el('p', { className: 'credit' }, credits.join('. '), street ? '. ' : '', street || ''));
  return box;
}

// ---------- photo en grand ----------
let shown = null;
function enlarge(photos, i, name, el) {
  shown = { photos, i, name, el };
  draw();
  document.getElementById('photo').showModal();
}
function draw() {
  const { photos, i, name, el } = shown, p = photos[i], $ = (id) => document.getElementById(id);
  $('photo-view').replaceChildren(picture(p, name, el));
  $('photo-title').textContent = photos.length > 1 ? `${name}, ${i + 1} sur ${photos.length}` : name;
  $('photo-credit').replaceChildren(`${p.credit}. `.replace('.. ', '. '), el('a', { href: p.page, target: '_blank', rel: 'noopener' }, p.street ? 'Regarder autour' : 'Voir la page'));
  $('photo-prev').hidden = $('photo-next').hidden = photos.length < 2;
}
export function setupPhotos() {
  const box = document.getElementById('photo');
  const move = (n) => { if (shown.photos.length > 1) { shown.i = (shown.i + n + shown.photos.length) % shown.photos.length; draw(); } };
  document.getElementById('photo-prev').addEventListener('click', () => move(-1));
  document.getElementById('photo-next').addEventListener('click', () => move(1));
  document.getElementById('photo-close').addEventListener('click', () => box.close());
  box.addEventListener('click', (e) => { if (e.target === box) box.close(); });
  box.addEventListener('keydown', (e) => { if (e.key === 'ArrowLeft') move(-1); if (e.key === 'ArrowRight') move(1); });
  let from = null; // glisser du doigt
  box.addEventListener('touchstart', (e) => { from = e.touches.length === 1 ? e.touches[0].clientX : null; }, { passive: true });
  box.addEventListener('touchend', (e) => { const d = from === null ? 0 : e.changedTouches[0].clientX - from; if (Math.abs(d) > 50) move(d < 0 ? 1 : -1); from = null; });
}
