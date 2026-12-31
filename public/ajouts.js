// Ajouts gardés sur l'appareil, quand le serveur ne peut pas les enregistrer (version en ligne).
const KEY = 'ajouts';
export function kept() {
  try { const list = JSON.parse(localStorage.getItem(KEY)); return Array.isArray(list) ? list : []; } catch { return []; }
}
const save = (list) => localStorage.setItem(KEY, JSON.stringify(list));
export function keep(item) {
  try { save([...kept(), item]); } catch { throw new Error('Ton navigateur refuse d’enregistrer. Quitte la navigation privée, puis réessaie.'); }
}
export function forget(id) {
  const list = kept(), rest = list.filter((r) => r.id !== id);
  if (rest.length === list.length) return false;
  save(rest);
  return true;
}
