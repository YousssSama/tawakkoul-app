// Photos, note et horaires de Google, avec leur module officiel (Places UI Kit), le seul qu'ils autorisent à côté d'une autre carte.
// Ne s'active que si donnees/cle-google.txt contient une clé. Google affiche lui-même le bloc : rien n'est copié.
let loading = null, refused = false;
window.gm_authFailure = () => { refused = true; window.dispatchEvent(new Event('google-refuse')); }; // appelé par Google quand la clé est refusée

function start(key) {
  loading ||= new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Google ne répond pas')), 12_000);
    window.googlePret = () => { clearTimeout(timer); resolve(); };
    const script = document.createElement('script');
    script.src = `https://maps.googleapis.com/maps/api/js?${new URLSearchParams({ key, v: 'weekly', loading: 'async', language: 'fr', region: 'FR', callback: 'googlePret' })}`;
    script.onerror = () => { clearTimeout(timer); reject(new Error('Google est injoignable')); };
    document.head.append(script);
  });
  return loading;
}

// Remplit la boîte avec la fiche Google du resto. Échoue s'il n'y est pas : on garde alors nos propres photos.
export async function googleBlock(r, key) {
  await start(key);
  if (refused) throw new Error('clé refusée');
  const { Place, PlaceDetailsElement } = await google.maps.importLibrary('places');
  // À 200 m au plus de l'adresse, pour ne pas montrer un autre resto du même nom. Demander l'identifiant seul est gratuit.
  const dLat = 0.0018, dLng = dLat / Math.cos((r.lat * Math.PI) / 180);
  const { places } = await Place.searchByText({
    textQuery: [r.name, r.address, r.city].filter(Boolean).join(' '), fields: ['id'], maxResultCount: 1, language: 'fr', region: 'fr',
    locationRestriction: { south: r.lat - dLat, north: r.lat + dLat, west: r.lng - dLng, east: r.lng + dLng },
  });
  if (!places?.length) throw new Error('absent de Google');
  const make = (tag, props = {}) => { const n = document.createElement(tag); for (const [k, v] of Object.entries(props)) n.setAttribute(k, v); return n; };
  const box = new PlaceDetailsElement();
  box.append(make('gmp-place-details-place-request', { place: places[0].id }), make('gmp-place-media', { 'lightbox-preferred': '' }),
    make('gmp-place-name'), make('gmp-place-rating'), make('gmp-place-opening-hours'), make('gmp-place-attribution'));
  await new Promise((resolve, reject) => {
    box.addEventListener('gmp-load', resolve, { once: true });
    box.addEventListener('gmp-error', () => reject(new Error('fiche Google refusée')), { once: true });
    window.addEventListener('google-refuse', () => reject(new Error('clé refusée')), { once: true });
    setTimeout(() => reject(new Error('Google ne répond pas')), 12_000);
    box.className = 'google-load';
    document.body.append(box); // le module ne se charge qu'une fois dans la page
  });
  box.className = 'google';
  return box;
}
