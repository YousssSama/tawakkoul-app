// Verrou de la version en ligne : sans le bon mot de passe, l'appli ne donne aucun resto.
// Le mot de passe est dans la variable MOT_DE_PASSE de Vercel, jamais dans le code.
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

const NAME = 'acces', YEAR = 365 * 24 * 3600;
export const MIN_LENGTH = 12;
const same = (a, b) => timingSafeEqual(createHash('sha256').update(String(a)).digest(), createHash('sha256').update(String(b)).digest());
const token = (secret) => createHmac('sha256', secret).update('mes-restos-halal').digest('base64url');

// Un mot de passe absent ou trop court ferme tout, au lieu de laisser ouvert.
export const ready = (secret) => typeof secret === 'string' && secret.length >= MIN_LENGTH;
export function isOpen(cookies, secret) {
  if (!ready(secret)) return false;
  const mine = String(cookies || '').split(/;\s*/).find((c) => c.startsWith(`${NAME}=`));
  return !!mine && same(mine.slice(NAME.length + 1), token(secret));
}
// Le bon mot de passe donne un cookie, illisible par la page. Changer le mot de passe déconnecte tous les appareils.
export function unlock(typed, secret) {
  if (!ready(secret) || typeof typed !== 'string' || !same(typed, secret)) return null;
  return `${NAME}=${token(secret)}; Path=/; Max-Age=${YEAR}; HttpOnly; Secure; SameSite=Lax`;
}
