// Les pays voisins de la France : un fichier par pays, réunis ici pour le reste de l'appli.
// Pour en ajouter un : écrire son fichier avec les mêmes fonctions, puis l'inscrire dans ABROAD.
import * as belgium from './belgique.mjs';
import * as luxembourg from './luxembourg.mjs';

export const ABROAD = { BE: { name: 'Belgique', ...belgium }, LU: { name: 'Luxembourg', ...luxembourg } };
export const isFrench = (r) => !r.country; // les fiches françaises n'ont pas de pays inscrit
export const communeFeatures = Object.values(ABROAD).flatMap((c) => c.communeFeatures);
export const asPlace = (p) => (p.country === 'LU' ? luxembourg : belgium).asPlace(p);

// « 1320 » existe en Belgique et au Luxembourg : on donne les deux, la Belgique d'abord.
export function abroadTyped(q) {
  const be = belgium.belgianTyped(q), lu = luxembourg.luxTyped(q);
  const found = lu && (!be || lu.sure) ? { ...lu, find: luxembourg.luxAddress } : be && { ...be, find: belgium.belgianAddress };
  if (found?.commune) found.communes = [found.commune, ...(be?.commune && lu?.commune && !lu.sure ? [lu.commune] : [])];
  return found;
}
export const abroadAddress = async (q, limit) => (await abroadTyped(q)?.find(q, limit)) || [];

export const tidy = (r) => ABROAD[r.country]?.tidy(r) || r;
export const withAlias = (r) => ABROAD[r.country]?.withAlias(r) || r;
export async function fillAbroad(items, neighbours) {
  await Promise.all(Object.entries(ABROAD).map(([code, c]) => c.fill(items.filter((r) => r.country === code), neighbours)));
}
