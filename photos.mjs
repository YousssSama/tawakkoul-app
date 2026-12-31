// Photos d'un resto : celles de son propre site, sinon une vue libre de la rue.
// Rien n'est copié sur le disque : on ne garde que des adresses d'images, que le navigateur affiche depuis leur site.
import { readPage, isWebSite, allowedBy, dropBlocks, tagsOf, attribute } from './outils/lire-page.mjs';
import { request } from './web.mjs';
import { distanceKm } from './public/merge.js';

// Réseaux et plateformes : leurs pages demandent une connexion ou ne montrent pas ce resto.
const PLATFORM = /(^|\.)(instagram|facebook|fb|tiktok|snapchat|ubereats|deliveroo|just-eat|google|goo|g|tripadvisor|thefork|lafourchette|linktr|youtube|wa|pagesjaunes|twitter|x)\.[a-z.]+$/i;
const NOT_A_PHOTO = /logo|icon|favicon|sprite|avatar|placeholder|default|blank|pixel|loader|flag|drapeau|badge|certif|label|halal|payment|paiement|visa|qr-?code|captcha|app-?store|google-?play|banner-?cookie|allerg/i;
const decode = (s) => s.replace(/&amp;/g, '&').replace(/&#0?38;/g, '&').trim();

// Images d'une page, les plus parlantes d'abord : celle que le site donne pour les partages, puis ses photos.
export function findImages(html, base, max = 8) {
  const found = new Map();
  const add = (raw, shared) => {
    let u;
    try { u = new URL(decode(raw), base); } catch { return; }
    if (u.protocol !== 'https:' || !isWebSite(u) || u.href.length > 1500) return;
    const file = u.pathname.slice(u.pathname.lastIndexOf('/') + 1);
    if (NOT_A_PHOTO.test(file) || /\.(svg|gif|ico)$/i.test(file)) return;
    if (!shared && !/\.(jpe?g|webp|avif)$/i.test(file)) return; // un .png est presque toujours un dessin ou un logo
    // Une même photo en plusieurs tailles ne compte qu'une fois.
    const key = u.pathname.replace(/-\d{2,4}x\d{2,4}(?=\.\w+$)/, '').replace(/-scaled(?=\.\w+$)/, '');
    if (!found.has(key)) found.set(key, u.href);
  };
  for (const { tag } of tagsOf(html, 'meta')) {
    if (/^(og:image(:secure_url)?|twitter:image)$/i.test(attribute(tag, 'property') || attribute(tag, 'name'))) add(attribute(tag, 'content'), true);
  }
  let seen = 0;
  for (const { tag } of tagsOf(dropBlocks(html), 'img')) {
    if (++seen > 200 || found.size >= max) break;
    const width = Number(attribute(tag, 'width'));
    if ((width && width < 250) || NOT_A_PHOTO.test(`${attribute(tag, 'alt')} ${attribute(tag, 'class')}`)) continue;
    // La plus grande version proposée, sans dépasser 1600 px.
    const sizes = (attribute(tag, 'data-srcset') || attribute(tag, 'srcset')).slice(0, 4000).split(/,\s+/)
      .map((s) => s.trim().split(/\s+/)).filter(([, w]) => /^\d+w$/.test(w || '') && parseInt(w, 10) <= 1600)
      .sort((a, b) => parseInt(b[1], 10) - parseInt(a[1], 10));
    const src = sizes[0]?.[0] || attribute(tag, 'data-src') || attribute(tag, 'data-lazy-src') || attribute(tag, 'src');
    if (src && !src.startsWith('data:')) add(src, false);
  }
  return [...found.values()].slice(0, max);
}

export async function sitePhotos(site) {
  const start = new URL(site);
  if (!isWebSite(start) || PLATFORM.test(start.hostname)) return null;
  const allowed = await allowedBy(start.origin);
  if (!allowed(start.pathname)) return null;
  const page = await readPage(start.href, { timeout: 7000 });
  const base = new URL(page.url);
  if (PLATFORM.test(base.hostname)) return null;
  const images = findImages(page.body, base);
  return images.length ? { page: base.href, host: base.hostname.replace(/^www\./, ''), images } : null;
}

// ---------- vue de la rue : Panoramax, photos libres de l'IGN, des villes et d'OpenStreetMap ----------
const rad = (d) => (d * Math.PI) / 180;
// Direction du resto vue de l'appareil, en degrés depuis le nord.
export function bearing(from, to) {
  const y = Math.sin(rad(to.lng - from.lng)) * Math.cos(rad(to.lat));
  const x = Math.cos(rad(from.lat)) * Math.sin(rad(to.lat)) - Math.sin(rad(from.lat)) * Math.cos(rad(to.lat)) * Math.cos(rad(to.lng - from.lng));
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}
// Seules les vues à 360° servent : on peut les tourner vers le resto. Les autres montrent surtout la chaussée.
export function pickStreet(features, resto) {
  const best = features.filter((f) => f.properties?.['pers:interior_orientation']?.field_of_view === 360 && Number.isFinite(f.properties['view:azimuth']) && /^https:/.test(f.assets?.sd?.href || ''))
    .map((f) => {
      const cam = { lng: f.geometry.coordinates[0], lat: f.geometry.coordinates[1] };
      const turn = ((bearing(cam, resto) - f.properties['view:azimuth'] + 540) % 360) - 180;
      return { f, turn, meters: distanceKm(cam, resto) * 1000 };
    })
    .filter((v) => v.meters >= 4 && v.meters <= 22 && Date.now() - new Date(v.f.properties.datetime) < 5 * 366 * 86_400_000)
    .sort((a, b) => Math.abs(a.meters - 10) - Math.abs(b.meters - 10))[0];
  if (!best) return null;
  const { f, turn } = best;
  return {
    url: f.assets.sd.href, at: Math.round((0.5 + turn / 360) * 1000) / 1000, date: (f.properties.datetime || '').slice(0, 10),
    author: (f.providers || []).map((p) => p.name).filter(Boolean).at(-1) || 'Panoramax', license: f.properties.license || '',
    link: `https://api.panoramax.xyz/#focus=pic&pic=${encodeURIComponent(f.id)}`,
  };
}
export async function streetView({ lat, lng }) {
  const q = new URLSearchParams({ limit: 30, place_position: `${lng},${lat}`, place_distance: '4-22' });
  const { features = [] } = JSON.parse(await request(`https://api.panoramax.xyz/api/search?${q}`, { tries: 1 }));
  return pickStreet(features, { lat, lng });
}
