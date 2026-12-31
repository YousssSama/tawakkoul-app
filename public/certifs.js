// L'onglet Certifications : ce que chaque organisme dit contrôler, relevé sur son propre site le 31/12/2026.
// Chaque critère : [signe, phrase]. oui, non, ou rien (un simple trait) quand l'organisme n'en parle pas ou que c'est juste une précision.
// « Tawakkoul » dans la phrase : le critère vient de leur grille, l'organisme ne l'écrit pas lui-même.
const oui = 'oui', non = 'non', rien = 'rien';

export const CERTIFS = [
  { title: 'Leurs restos agréés sont sur la carte', text: 'Ces organismes publient la liste des restos qu’ils agréent. Ils portent un tampon.', items: [
    { id: 'avs', stamp: ['AVS', 'agréé'], name: 'AVS', line: 'Aucun étourdissement, pour tous les animaux.',
      who: 'Association créée en 1991, à Saint-Denis. Plus de cent salariés, surtout des contrôleurs.',
      facts: [[oui, 'Aucun étourdissement, volailles comprises'], [oui, 'Sacrifice à la main, selon Tawakkoul'], [oui, 'Contrôleurs présents de l’abattage à l’emballage'],
        [oui, 'Association sans but lucratif'], [oui, 'Produits scellés sous contrôle'], [rien, 'Viande séparée mécaniquement : encourage à s’en passer, sans dire l’interdire']],
      resto: 'Un resto agréé ne sert que de la viande certifiée AVS.', url: 'https://avs.fr/en/about-avs/' },
    { id: 'achahada', stamp: ['Achahada', 'agréé'], name: 'Achahada', line: 'Aucun étourdissement, ni avant ni après la saignée.',
      who: 'Association qui ne possède ni boucherie ni abattoir.',
      facts: [[oui, 'Aucun étourdissement, ni électrochoc après la saignée'], [oui, 'Sacrifice à la main'], [oui, 'Contrôleurs sur place, qui vérifient chaque bête'],
        [oui, 'Association, prestataire des abattoirs'], [oui, 'Carcasses et abats marqués, numéros relevés'], [oui, 'Pas de viande séparée mécaniquement']],
      resto: 'Annonce un contrôle tous les jours. Accepte aussi la viande d’organismes qui suivent les mêmes règles.', url: 'https://achahada.com/lassociation-achahada/' },
    { id: 'argml', stamp: ['Mosquée', 'de Lyon'], name: 'Mosquée de Lyon (ARGML)', line: 'Électronarcose acceptée pour la volaille, si l’animal reste vivant.',
      who: 'Association rituelle de la Grande Mosquée de Lyon.',
      facts: [[non, 'Électronarcose acceptée pour la volaille. Des tests de réveil vérifient que l’animal est vivant avant le sacrifice'], [oui, 'Sacrifice à la main'], [oui, 'Contrôleurs salariés de l’association, en poste sur la chaîne'],
        [oui, 'Association sans but lucratif'], [oui, 'Scellés et étiquettes gérés par ses contrôleurs'], [rien, 'Viande séparée mécaniquement : position non trouvée']],
      url: 'https://argml.com/certification-halal/viandes/electronarcose/' },
    { id: 'assalam', stamp: ['Assalam', 'Tomblaine'], name: 'Assalam Tomblaine', line: 'Aucun étourdissement. Autour de Nancy seulement.',
      who: 'Certification de la mosquée de Tomblaine, avec l’association Halal Grand Est. C’est le label « Assalam » de Tawakkoul.',
      facts: [[oui, 'Aucun étourdissement, ni avant ni après la saignée'], [oui, 'Sacrifice à la main, selon Tawakkoul'], [oui, 'Contrôleur présent à tous les abattages'],
        [oui, 'Gestion indépendante, sans but lucratif'], [oui, 'Marquage des viandes changé chaque semaine'], [rien, 'Viande séparée mécaniquement : position non trouvée']],
      resto: 'Annonce une visite par jour dans chaque resto. Le numéro d’agrément est affiché sur place.', url: 'https://mosqueetomblaine.fr/certification-halal/' },
  ] },
  { title: 'Reconnus quand un resto les annonce', text: 'Ils ne publient pas de liste de restos à suivre. Si un resto écrit leur nom sur son site, il apparaît dans « Viande certifiée ».', items: [
    { id: 'halalservices', name: 'Halal Services', line: 'Aucun étourdissement, électronarcose refusée.',
      who: 'Association European Halal Services, née d’une réflexion menée à l’UOIF en 2006 et 2007.',
      facts: [[oui, 'Aucun étourdissement'], [oui, 'Sacrifice à la main, jamais à la machine'], [oui, 'Contrôleur présent à l’abattage, à la découpe et à l’étiquetage'],
        [oui, 'Association sans but lucratif, qui contrôle sans abattre elle-même'], [oui, 'Lots identifiés, numéros d’étiquettes relevés'], [oui, 'Pas de viande séparée mécaniquement, selon Tawakkoul']],
      resto: 'Un resto agréé doit employer un contrôleur de l’association.', url: 'https://halalservices.fr/association/historique/' },
    { id: 'halalverif', name: 'Halal Verif', line: 'Aucun étourdissement. Présent en France et à Bruxelles.',
      who: 'Association de Seine-Saint-Denis, qui dit avoir l’appui de 26 mosquées. Une boucherie de Bruxelles affiche son certificat.',
      facts: [[oui, 'Aucun étourdissement : ni électronarcose, ni assommage, ni gaz, avant ou après'], [oui, 'Sacrifice à la main, jamais à la machine'], [oui, 'Contrôleurs présents de l’arrivée des animaux à l’emballage'],
        [oui, 'Association sans but lucratif'], [oui, 'Tampon posé par ses seuls contrôleurs'], [oui, 'Pas de viande séparée mécaniquement'],
        [rien, 'À éclaircir en Belgique : cette boucherie cite un abattoir de Flandre, où la loi impose l’étourdissement']],
      url: 'https://www.halal-verif.com/charte-halal-1/' },
    { id: 'alajna', name: 'Alajna', line: 'Aucun étourdissement, selon Tawakkoul.',
      who: 'Aucun site officiel trouvé. Tous les critères viennent de Tawakkoul, rien ne les confirme pour l’instant.',
      facts: [[oui, 'Aucun étourdissement, ni électrochoc'], [oui, 'Sacrifice à la main'], [oui, 'Contrôleurs présents à chaque étape'], [oui, 'Organisme indépendant'], [oui, 'Traçabilité des viandes'], [rien, 'Viande séparée mécaniquement : position non trouvée']] },
    { id: 'altakwa', name: 'Altakwa', line: 'Aucun étourdissement, « refus catégorique ».',
      who: 'Société créée en 1989 à Nantes.',
      facts: [[oui, 'Aucun étourdissement : ni électronarcose, ni assommage, ni gaz'], [oui, 'Sacrifice à la main'], [oui, 'Contrôle de l’arrivée des animaux à la mise en carton'],
        [rien, 'Société commerciale, qui fournit aussi les sacrificateurs'], [oui, 'Tampons et scellés posés par ses équipes'], [rien, 'Viande séparée mécaniquement : position non trouvée']],
      url: 'https://altakwa.fr/' },
    { id: 'eht', name: 'European Halal Trust (EHT)', line: 'Aucun étourdissement, ni avant ni après l’abattage.',
      who: 'Société créée en 2013, présente en Roumanie, en Pologne, en Allemagne et en France.',
      facts: [[oui, 'Aucun étourdissement, ni avant ni après'], [oui, 'Sacrifice à la main'], [oui, 'Inspecteurs dans chaque abattoir partenaire'],
        [rien, 'Société commerciale, pas une association'], [oui, 'Autocollant unique sur le produit final'], [rien, 'Viande séparée mécaniquement : position non trouvée']],
      url: 'https://ehthalal.com/a-propos/' },
    { id: 'hmc', name: 'HMC', line: 'Aucun étourdissement. Organisme britannique.',
      who: 'Halal Monitoring Committee, association caritative du Royaume-Uni.',
      facts: [[oui, 'Aucun étourdissement, viande et volaille'], [rien, 'Sacrifice à la main : non précisé sur les pages lues'], [oui, 'Inspecteurs présents pendant tout l’abattage'],
        [oui, 'Association indépendante, sans but lucratif'], [oui, 'Viande tamponnée, étiquetage contrôlé'], [rien, 'Viande séparée mécaniquement : position non trouvée']],
      url: 'https://halalhmc.org/faqs/' },
  ], after: 'L’appli reconnaît aussi HAC, Khalis et Deeni, mais leurs critères n’ont pas été trouvés. Demande à voir le certificat.' },
  { title: 'Écartés', text: 'Ils acceptent un étourdissement, ou n’en disent rien. Un resto qui n’a que ce label n’est jamais montré comme certifié.', items: [
    { id: 'paris', name: 'Mosquée de Paris et SFCVH', line: 'Deux labels séparés depuis 2022.',
      who: 'La Grande Mosquée de Paris a rompu avec la SFCVH, son certificateur historique, en juin 2022.',
      facts: [[rien, 'Étourdissement : le site de la SFCVH n’en dit rien']], url: 'https://www.saphirnews.com/Halal-pourquoi-la-Grande-Mosquee-de-Paris-met-fin-a-son-partenariat-avec-la-SFCVH_a28940.html', label: 'Lire l’article sur la rupture' },
    { id: 'evry', name: 'Mosquée d’Évry', line: 'Électronarcose tolérée si elle ne tue pas l’animal.',
      who: 'Grande mosquée d’Évry-Courcouronnes.',
      facts: [[non, 'Électronarcose tolérée « du moment que ce procédé ne provoque pas la mort »']], url: 'https://mosquee-evry.fr/wp-content/uploads/2022/05/Cahier_des_charges_HALAL.pdf', label: 'Lire leur cahier des charges (PDF)' },
    { id: 'hqc', name: 'Halal Quality Control (HQC)', line: 'Étourdissement accepté selon la norme demandée.',
      who: 'Organisme international, avec un bureau aux Pays-Bas. Il travaille surtout avec des industriels. Son logo figure sur des certificats de KFC France.',
      facts: [[non, 'Pas de règle propre sur l’étourdissement : il suit la norme du pays de destination'], [non, 'Sacrifice à la machine accepté pour la volaille, sous conditions']], url: 'https://hqc.eu/en/FAQ' },
    { id: 'halalcorrect', name: 'Halal Correct', line: 'Étourdissement toléré dans des cas particuliers.',
      who: 'Organisme néerlandais, actif en Europe du Nord.',
      facts: [[non, 'Principe : aucun étourdissement. Mais il le tolère dans certains cas, s’il est réversible']], url: 'https://halalcorrect.com/about/halal-meaning/' },
  ], after: 'Aussi présents en Belgique : EIHC, HFCE, Halal Expertise, EuroHalal et Service Contrôle Halal. Leur règle sur l’étourdissement n’a pas été trouvée, donc l’appli ne les reconnaît pas. Au Luxembourg, aucun organisme du pays n’a été trouvé, et la loi y impose l’étourdissement : une viande sans étourdissement vient forcément de l’étranger.' },
];

const SIGNS = { oui: ['m5 12.5 4.5 4.5L19 7.5'], non: ['m7 7 10 10M17 7 7 17'], rien: ['M7 12h10'] };
const SAID = { oui: 'Oui : ', non: 'Attention : ', rien: '' };
function sign(kind) {
  const NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg'), path = document.createElementNS(NS, 'path');
  svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('class', `icon ${kind}`); svg.setAttribute('aria-hidden', 'true');
  path.setAttribute('d', SIGNS[kind][0]); svg.append(path);
  return svg;
}
function certif(c, el) {
  const mark = c.stamp ? el('span', { className: 'stamp', c: c.id, ariaHidden: 'true' }, ...c.stamp.map((s) => el('span', {}, s))) : null;
  return el('details', { id: `certif-${c.id}`, className: mark ? 'certif' : 'certif unlisted' },
    el('summary', {}, el('span', { className: 'what' }, el('strong', {}, c.name), el('span', {}, c.line)), mark),
    el('div', { className: 'criteria' },
      el('p', {}, c.who),
      el('ul', {}, ...c.facts.map(([kind, text]) => el('li', {}, sign(kind), el('span', {}, el('span', { className: 'sr' }, SAID[kind]), text)))),
      c.resto ? el('p', {}, el('strong', {}, 'Dans les restos. '), c.resto) : null,
      c.url ? el('a', { href: c.url, target: '_blank', rel: 'noopener' }, c.label || 'Lire leurs critères') : null));
}
export function drawCertifs(box, el) {
  box.replaceChildren(...CERTIFS.flatMap((g) => [el('h3', {}, g.title), el('p', { className: 'intro' }, g.text), ...g.items.map((c) => certif(c, el)), g.after ? el('p', { className: 'intro after' }, g.after) : null]).filter(Boolean));
}
