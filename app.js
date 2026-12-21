'use strict';

// Ouverte par un double-clic sur index.html (file:), la page n'a pas accès
// aux notes : on passe aussitôt par le serveur local, qui tourne en permanence.
if (location.protocol === 'file:') location.replace('http://localhost:8765/');

// En ligne (GitHub Pages, téléphone) : les notes sont lues et écrites directement
// dans le dépôt privé GitHub par depot-github.js. Sur le Mac : par serveur.py.
// « ?api=/… » sur le Mac : essai de la version en ligne avec un faux GitHub local.
const EN_LIGNE = !['localhost', '127.0.0.1'].includes(location.hostname)
  || new URLSearchParams(location.search).has('api');

/*
 * Mes Notes : « une feuille, une idée ».
 * Au centre, la page : la salutation et une page blanche, ou la note ouverte
 * (modifiable directement, editeur.js), ou le graphe en grand.
 * À gauche, deux volets qu'on appelle et qui se rangent : les carnets
 * (toutes les notes, raccourcis, piles, carnets, tags, corbeille) et la liste
 * des notes de la vue choisie. Cmd + K ouvre la palette : chercher, ouvrir, agir.
 * Les notes sont des fichiers Markdown, lus et écrits par serveur.py.
 */

/* ---------- Thème : automatique, clair ou sombre (mémorisé sur cet appareil) ---------- */
const CLE_THEME = 'mes-notes-theme';
const THEMES = ['auto', 'clair', 'sombre'];
let theme = THEMES.includes(localStorage.getItem(CLE_THEME)) ? localStorage.getItem(CLE_THEME) : 'auto';
if (theme !== 'auto') document.documentElement.dataset.theme = theme;

const PRENOM = 'Alain';

const ANCIENNE_CLE_STOCKAGE = 'mes-notes';
const CLE_TRI = 'mes-notes-tri';
const DELAI_SAUVEGARDE = 600;
const DELAI_RECHERCHE = 250;

/* ---------- Références DOM ---------- */
const el = {
  app: document.querySelector('.app'),
  voile: document.getElementById('voile'),
  btnFermerNavigation: document.getElementById('btn-fermer-navigation'),
  btnFermerListe: document.getElementById('btn-fermer-liste'),
  btnMarque: document.getElementById('btn-marque'),
  btnEpinglerVolet: document.getElementById('btn-epingler-volet'),
  btnVoletCarnets: document.getElementById('btn-volet-carnets'),
  btnVoletListe: document.getElementById('btn-volet-liste'),
  btnPalette: document.getElementById('btn-palette'),
  btnInfo: document.getElementById('btn-info'),
  btnTheme: document.getElementById('btn-theme'),
  panneauInfo: document.getElementById('panneau-info'),
  colonneListe: document.querySelector('.colonne-liste'),
  page: document.getElementById('page'),
  salutation: document.getElementById('salutation'),
  accueilEcrire: document.getElementById('accueil-ecrire'),
  accueilMicro: document.getElementById('accueil-micro'),
  btnJourAccueil: document.getElementById('btn-jour-accueil'),
  btnRecentes: document.getElementById('btn-recentes'),
  accueilRecentes: document.getElementById('accueil-recentes'),
  barreBlocs: document.getElementById('barre-blocs'),
  btnNouvelle: document.getElementById('btn-nouvelle'),
  recherche: document.getElementById('recherche'),
  titresSeulement: document.getElementById('titres-seulement'),
  navigation: document.querySelector('.navigation'),
  compteToutes: document.getElementById('compte-toutes'),
  compteRaccourcis: document.getElementById('compte-raccourcis'),
  compteCorbeille: document.getElementById('compte-corbeille'),
  btnNouveauCarnet: document.getElementById('btn-nouveau-carnet'),
  listeCarnets: document.getElementById('liste-carnets'),
  listeTags: document.getElementById('liste-tags'),
  titreVue: document.getElementById('titre-vue'),
  compteur: document.getElementById('compteur'),
  tri: document.getElementById('tri'),
  filtreTag: document.getElementById('filtre-tag'),
  filtresActifs: document.getElementById('filtres-actifs'),
  alerte: document.getElementById('alerte'),
  listeVide: document.getElementById('liste-vide'),
  listeNotes: document.getElementById('liste-notes'),
  accueil: document.getElementById('accueil'),
  note: document.getElementById('note'),
  carnet: document.getElementById('carnet'),
  btnEpingle: document.getElementById('btn-epingle'),
  btnSource: document.getElementById('btn-source'),
  btnSupprimer: document.getElementById('btn-supprimer'),
  bandeauCorbeille: document.getElementById('bandeau-corbeille'),
  btnRestaurer: document.getElementById('btn-restaurer'),
  titre: document.getElementById('titre'),
  infosNote: document.getElementById('infos-note'),
  tags: document.getElementById('tags'),
  tagsConnus: document.getElementById('liste-tags-connus'),
  barreOutils: document.getElementById('barre-outils'),
  btnDicter: document.getElementById('btn-dicter'),
  dictee: document.getElementById('dictee'),
  dicteeTexte: document.getElementById('dictee-texte'),
  dicteeArreter: document.getElementById('dictee-arreter'),
  fichier: document.getElementById('fichier'),
  fichierAccueil: document.getElementById('fichier-accueil'),
  btnJoindre: document.getElementById('btn-joindre'),
  btnCorbeille: document.getElementById('btn-corbeille'),
  zone: document.getElementById('zone'),
  source: document.getElementById('source'),
  statut: document.getElementById('statut'),
  dialogueConfirmer: document.getElementById('dialogue-confirmer'),
  confirmerTitre: document.getElementById('confirmer-titre'),
  confirmerTexte: document.getElementById('confirmer-texte'),
  confirmerBouton: document.getElementById('confirmer-bouton'),
  dialogueSaisie: document.getElementById('dialogue-saisie'),
  saisieTitre: document.getElementById('saisie-titre'),
  saisieLibelle: document.getElementById('saisie-libelle'),
  saisieValeur: document.getElementById('saisie-valeur'),
  saisieBouton: document.getElementById('saisie-bouton'),
  menu: document.getElementById('menu'),
  piedEnLigne: document.getElementById('pied-en-ligne'),
  etatSynchro: document.getElementById('etat-synchro'),
  pensee: document.getElementById('pensee'),
  penseeVerbe: document.getElementById('pensee-verbe'),
  fil: document.getElementById('fil'),
  trace: document.getElementById('trace'),
  accueilInvite: document.getElementById('accueil-invite'),
  accueilSource: document.getElementById('accueil-source'),
  btnDeconnecter: document.getElementById('btn-deconnecter'),
  dialogueConnexion: document.getElementById('dialogue-connexion'),
  formConnexion: document.getElementById('form-connexion'),
  connexionJeton: document.getElementById('connexion-jeton'),
  connexionErreur: document.getElementById('connexion-erreur'),
  connexionBouton: document.getElementById('connexion-bouton'),
  dialogueChoix: document.getElementById('dialogue-choix'),
  choixTitre: document.getElementById('choix-titre'),
  choixPile: document.getElementById('choix-pile'),
  choixNouvelleLigne: document.getElementById('choix-nouvelle-ligne'),
  choixNouvelle: document.getElementById('choix-nouvelle'),
  btnNouvelleOptions: document.getElementById('btn-nouvelle-options'),
  btnGrapheLocal: document.getElementById('btn-graphe-local'),
  panneauLiens: document.getElementById('panneau-liens'),
  dialogueOuvrir: document.getElementById('dialogue-ouvrir'),
  ouvrirTitre: document.getElementById('ouvrir-titre'),
  ouvrirRecherche: document.getElementById('ouvrir-recherche'),
  ouvrirListe: document.getElementById('ouvrir-liste'),
  vueGraphe: document.getElementById('vue-graphe'),
  grapheTitre: document.getElementById('graphe-titre'),
  grapheFiltre: document.getElementById('graphe-filtre'),
  grapheApparentees: document.getElementById('graphe-apparentees'),
  grapheIsolees: document.getElementById('graphe-isolees'),
  grapheModeles: document.getElementById('graphe-modeles'),
  grapheFermer: document.getElementById('graphe-fermer'),
  grapheCanvas: document.getElementById('graphe-canvas'),
  grapheInfo: document.getElementById('graphe-info'),
  grapheCarte: document.getElementById('graphe-carte'),
  grapheLegende: document.getElementById('graphe-legende'),
};

/* ---------- État ---------- */
let notes = [];               // résumés de toutes les notes
let carnetsServeur = [];      // noms des carnets (y compris vides)
let piles = [];               // [{ nom, carnets: [...] }], dans l'ordre d'affichage
const CLE_PILES_REPLIEES = 'mes-notes-piles-repliees';
const NOUVELLE_PILE = '__nouvelle-pile__'; // valeur de l'option « Nouvelle pile… »
const pilesRepliees = new Set(JSON.parse(localStorage.getItem(CLE_PILES_REPLIEES) || '[]'));
let corbeille = [];           // résumés des notes de la corbeille
let vue = { type: 'toutes', valeur: null }; // toutes | raccourcis | carnet | tag | corbeille
let filtreTag = '';
let recherche = { texte: '', titres: false, resultats: null, termes: [] };
let numeroRecherche = 0;
let noteActive = null;        // note complète ouverte (avec dansCorbeille)
let fileSauvegarde = Promise.resolve();
let minuteurSauvegarde = null;
let minuteurRecherche = null;
let contenus = null;          // { id: texte } de toutes les notes, pour les liens et le graphe (chargé à la demande)
let contenusCharges = 0;      // date du dernier chargement
let chargementContenus = null;
let minuteurLiens = null;
const CLE_TAGS_REPLIES = 'mes-notes-tags-replies';
const tagsReplies = new Set(JSON.parse(localStorage.getItem(CLE_TAGS_REPLIES) || '[]'));
const CLE_LIENS_OUVERTS = 'mes-notes-liens-ouverts';
const sectionsLiensOuvertes = new Set(JSON.parse(localStorage.getItem(CLE_LIENS_OUVERTS) || '["retroliens","suites","apparentees"]'));
const CARNET_JOURNAL = 'Journal';
const PILE_JOURNAL = 'À ouvrir maintenant';
const CARNET_MODELES = 'Modèles';

// Le fil du raisonnement : les notes suivies de lien en lien (ids), et comment la prochaine s'ouvre.
let fil = [];
let origineOuverture = null; // 'lien' | 'fil' | null
// Patine et « Vous étiez ici » : gardés dans ce navigateur seulement (jamais dans les notes).
const CLE_OUVERTURES = 'mes-notes-ouvertures';
const CLE_POSITIONS = 'mes-notes-positions';
const ouvertures = lireStockage(CLE_OUVERTURES); // id → date de dernière ouverture (ISO)
const positions = lireStockage(CLE_POSITIONS);   // id → [caractère du curseur, défilement, date]
let encreEnAttente = [];      // lots d'encre fraîche pas encore à l'abri
let invite = null;            // question du jour sur l'accueil : { texte, id }

/* ---------- Échanges avec le serveur ---------- */

async function api(methode, chemin, corps, options = {}) {
  if (EN_LIGNE) return DepotGithub.api(methode, chemin, corps);
  const init = { method: methode, headers: {}, keepalive: options.keepalive };
  if (corps !== undefined) {
    init.headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(corps);
  }
  const reponse = await fetch(chemin, init);
  let donnees = null;
  try { donnees = await reponse.json(); } catch { /* réponse vide */ }
  if (!reponse.ok) throw new Error(donnees?.erreur || `Erreur ${reponse.status}`);
  return donnees;
}

async function televerser(fichier) {
  if (EN_LIGNE) return DepotGithub.televerser(fichier);
  const reponse = await fetch('/api/pieces-jointes', {
    method: 'POST',
    headers: {
      'Content-Type': fichier.type || 'application/octet-stream',
      'X-Nom-Fichier': encodeURIComponent(fichier.name || 'fichier'),
    },
    body: fichier,
  });
  const donnees = await reponse.json().catch(() => null);
  if (!reponse.ok) throw new Error(donnees?.erreur || `Erreur ${reponse.status}`);
  return donnees;
}

/* ---------- Utilitaires ---------- */

const formatHeure = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' });
const formatJour = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short' });
const formatJourAnnee = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });
const formatLong = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });

function dateCourte(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  const maintenant = new Date();
  if (d.toDateString() === maintenant.toDateString()) return formatHeure.format(d);
  if (d.getFullYear() === maintenant.getFullYear()) return formatJour.format(d);
  return formatJourAnnee.format(d);
}

function dateLongue(iso) {
  return iso ? formatLong.format(new Date(iso)) : '';
}

function normaliser(texte) {
  return (texte || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

function comparerTextes(a, b) {
  return (a || '').localeCompare(b || '', 'fr', { sensitivity: 'base', numeric: true });
}

function lireTags(texte) {
  const vus = new Set();
  return texte.split(',').map((t) => t.trim()).filter((t) => {
    const cle = t.toLowerCase();
    if (!t || vus.has(cle)) return false;
    vus.add(cle);
    return true;
  });
}

let minuteurAlerte = null;
function afficherAlerte(message, type = 'erreur') {
  clearTimeout(minuteurAlerte);
  el.alerte.textContent = message;
  el.alerte.classList.toggle('info', type === 'info');
  el.alerte.hidden = !message;
  if (message && type === 'info') minuteurAlerte = setTimeout(() => { el.alerte.hidden = true; }, 5000);
}

function lireStockage(cle) {
  try {
    const valeur = JSON.parse(localStorage.getItem(cle) || '{}');
    return valeur && typeof valeur === 'object' && !Array.isArray(valeur) ? valeur : {};
  } catch {
    return {};
  }
}

/** Garde au plus `max` entrées, les plus récentes d'après date(valeur). */
function ecrireStockage(cle, objet, date, max = 400) {
  const entrees = Object.entries(objet);
  if (entrees.length > max) {
    entrees.sort((a, b) => (date(b[1]) > date(a[1]) ? 1 : -1));
    for (const [id] of entrees.slice(max)) delete objet[id];
  }
  try {
    localStorage.setItem(cle, JSON.stringify(objet));
  } catch { /* stockage plein : ce n'est qu'un confort */ }
}

// ∴ qui pense : les trois points tournent pendant que l'app travaille, avec un verbe de chercheur.
const VERBES_PENSEE = {
  rassembler: 'je rassemble…',
  chercher: 'je cherche…',
  relier: 'je relie…',
  deduire: 'je déduis…',
  envoyer: 'j\u2019envoie…',
};
const travaux = new Map();
let minuteurPensee = null;

/** Signale un travail en cours ; renvoie la fonction à appeler quand il est fini. */
function penser(verbe) {
  const jeton = Symbol(verbe);
  travaux.set(jeton, verbe);
  majPensee();
  return () => {
    travaux.delete(jeton);
    majPensee();
  };
}

function majPensee() {
  clearTimeout(minuteurPensee);
  if (!travaux.size) {
    el.pensee.classList.remove('visible');
    minuteurPensee = setTimeout(() => { if (!travaux.size) el.pensee.hidden = true; }, 320);
    return;
  }
  const verbe = [...travaux.values()].at(-1);
  // Une attente très courte ne mérite pas d'être montrée.
  minuteurPensee = setTimeout(() => {
    if (!travaux.size) return;
    el.penseeVerbe.textContent = VERBES_PENSEE[verbe] || verbe;
    el.pensee.hidden = false;
    requestAnimationFrame(() => el.pensee.classList.add('visible'));
  }, el.pensee.hidden ? 350 : 0);
}

/** L'état de l'enregistrement. Avec l'encre fraîche, c'est le texte qui le dit : le message n'est lu que par les lecteurs d'écran. */
function afficherStatut(texte, discret = Editeur.encrePossible()) {
  el.statut.textContent = texte;
  el.statut.classList.toggle('lecteur-seul', discret && !!texte);
}

/** Toutes les encres fraîches à l'abri sèchent. */
function secherEncre() {
  for (const lot of encreEnAttente.splice(0)) Editeur.secherEncre(lot);
}

/** Une bulle avec un bouton « Annuler », plutôt qu'une question avant d'agir. */
function afficherAnnulation(message, annuler) {
  afficherProposition(message, [{ libelle: 'Annuler', faire: annuler }], 7000);
}

/** Une bulle avec un message et des boutons ([{ libelle, faire }]) ; elle s'efface seule après `duree` ms. */
function afficherProposition(message, actions, duree) {
  clearTimeout(minuteurAlerte);
  const boutons = actions.map(({ libelle, faire }) => {
    const bouton = creer('button', 'alerte-action', libelle);
    bouton.type = 'button';
    bouton.addEventListener('click', () => {
      el.alerte.hidden = true;
      faire();
    }, { once: true });
    return bouton;
  });
  el.alerte.replaceChildren(creer('span', null, message), ...boutons);
  el.alerte.classList.add('info');
  el.alerte.hidden = false;
  minuteurAlerte = setTimeout(() => { el.alerte.hidden = true; }, duree);
}

function creer(balise, classe, texte) {
  const element = document.createElement(balise);
  if (classe) element.className = classe;
  if (texte !== undefined) element.textContent = texte;
  return element;
}

/** Ajoute le texte à parent en entourant de <mark> les mots recherchés. */
function texteSurligne(parent, texte, termes) {
  const normalise = normaliser(texte);
  if (!termes.length || normalise.length !== texte.length) {
    parent.append(texte);
    return;
  }
  const zones = [];
  for (const terme of termes) {
    let i = normalise.indexOf(terme);
    while (i !== -1) { zones.push([i, i + terme.length]); i = normalise.indexOf(terme, i + terme.length); }
  }
  zones.sort((a, b) => a[0] - b[0]);
  let position = 0;
  for (const [debut, fin] of zones) {
    if (debut < position) continue;
    parent.append(texte.slice(position, debut), creer('mark', null, texte.slice(debut, fin)));
    position = fin;
  }
  parent.append(texte.slice(position));
}

/* ---------- Fenêtres ---------- */

function confirmer({ titre, texte, bouton, danger = true }) {
  el.confirmerTitre.textContent = titre;
  el.confirmerTexte.textContent = texte;
  el.confirmerBouton.textContent = bouton;
  el.confirmerBouton.className = 'btn ' + (danger ? 'btn-danger' : 'btn-primary');
  el.dialogueConfirmer.returnValue = '';
  el.dialogueConfirmer.showModal();
  return new Promise((resoudre) => {
    el.dialogueConfirmer.addEventListener('close', () => resoudre(el.dialogueConfirmer.returnValue === 'confirmer'), { once: true });
  });
}

function saisir({ titre, libelle, valeur = '', bouton = 'Valider' }) {
  el.saisieTitre.textContent = titre;
  el.saisieLibelle.textContent = libelle;
  el.saisieValeur.value = valeur;
  el.saisieBouton.textContent = bouton;
  el.dialogueSaisie.returnValue = '';
  el.dialogueSaisie.showModal();
  el.saisieValeur.select();
  return new Promise((resoudre) => {
    el.dialogueSaisie.addEventListener('close', () => {
      const texte = el.saisieValeur.value.trim();
      resoudre(el.dialogueSaisie.returnValue === 'valider' && texte ? texte : null);
    }, { once: true });
  });
}

/* ---------- Données ---------- */

async function chargerTout() {
  const fin = penser('rassembler');
  const [listeNotes, carnets, notesCorbeille] = await Promise.all([
    api('GET', '/api/notes'),
    api('GET', '/api/carnets'),
    api('GET', '/api/corbeille'),
  ]).finally(fin);
  notes = listeNotes;
  carnetsServeur = carnets.carnets.map((c) => c.nom);
  piles = carnets.piles || [];
  corbeille = notesCorbeille;
}

function remplacerResume(resume) {
  if (contenus) {
    if (resume.contenu !== undefined) contenus[resume.id] = resume.contenu;
    else if (!(resume.id in contenus)) contenusCharges = 0; // note revenue de la corbeille : recharger
    reconstruireLiens();
  }
  const i = notes.findIndex((n) => n.id === resume.id);
  if (i >= 0) notes[i] = { ...notes[i], ...resume, extrait: resume.extrait ?? notes[i].extrait };
  else notes.unshift(resume);
  if (recherche.resultats) {
    const j = recherche.resultats.findIndex((n) => n.id === resume.id);
    if (j >= 0) recherche.resultats[j] = { ...recherche.resultats[j], ...resume, extrait: recherche.resultats[j].extrait };
  }
}

function retirerResume(id) {
  if (contenus) {
    delete contenus[id];
    reconstruireLiens();
  }
  notes = notes.filter((n) => n.id !== id);
  if (recherche.resultats) recherche.resultats = recherche.resultats.filter((n) => n.id !== id);
}

/** Carnets connus et nombre de notes de chacun. */
function compterCarnets() {
  const comptes = new Map(carnetsServeur.map((nom) => [nom, 0]));
  let sansCarnet = 0;
  for (const n of notes) {
    if (!n.carnet) sansCarnet++;
    else comptes.set(n.carnet, (comptes.get(n.carnet) || 0) + 1);
  }
  const liste = [...comptes].map(([nom, nombre]) => ({ nom, nombre })).sort((a, b) => comparerTextes(a.nom, b.nom));
  return { liste, sansCarnet };
}

function compterTags() {
  const comptes = new Map();
  for (const n of notes) {
    for (const tag of n.tags || []) {
      const cle = tag.toLowerCase();
      const actuel = comptes.get(cle);
      if (actuel) actuel.nombre++;
      else comptes.set(cle, { nom: tag, nombre: 1 });
    }
  }
  return [...comptes.values()].sort((a, b) => comparerTextes(a.nom, b.nom));
}

/** Tags en arbre : « projet/livre » est rangé sous « projet ». Compte les notes de chaque branche. */
function arbreTags() {
  const racine = new Map(); // clé -> { nom, chemin, nombre, enfants }
  for (const n of notes) {
    const vus = new Set();
    for (const tag of n.tags || []) {
      let niveau = racine;
      let chemin = '';
      for (const partie of tag.split('/').map((p) => p.trim()).filter(Boolean)) {
        chemin = chemin ? chemin + '/' + partie : partie;
        const cle = chemin.toLowerCase();
        if (!niveau.has(cle)) niveau.set(cle, { nom: partie, chemin, nombre: 0, enfants: new Map() });
        const noeud = niveau.get(cle);
        if (!vus.has(cle)) {
          noeud.nombre++;
          vus.add(cle);
        }
        niveau = noeud.enfants;
      }
    }
  }
  return racine;
}

/** Les branches de l'arbre, à plat, dans l'ordre d'affichage : [{ noeud, profondeur }]. */
function tagsAPlat(niveau = arbreTags(), profondeur = 0, sortie = []) {
  for (const noeud of [...niveau.values()].sort((a, b) => comparerTextes(a.nom, b.nom))) {
    sortie.push({ noeud, profondeur });
    tagsAPlat(noeud.enfants, profondeur + 1, sortie);
  }
  return sortie;
}

/** Le tag de la note correspond-il au filtre ? « projet » inclut « projet/livre ». */
function tagCorrespond(tag, filtre) {
  const t = tag.toLowerCase();
  const f = filtre.toLowerCase();
  return t === f || t.startsWith(f + '/');
}

function elementsTags(niveau, profondeur = 0) {
  return [...niveau.values()].sort((a, b) => comparerTextes(a.nom, b.nom)).map((noeud) => {
    const li = creer('li', 'nav-tag');
    const ligne = creer('div', 'nav-ligne');
    const replie = tagsReplies.has(noeud.chemin.toLowerCase());
    if (noeud.enfants.size) {
      const bascule = creer('button', 'nav-bascule', replie ? '▸' : '▾');
      bascule.type = 'button';
      bascule.dataset.basculeTag = noeud.chemin.toLowerCase();
      bascule.setAttribute('aria-expanded', String(!replie));
      bascule.setAttribute('aria-label', `${replie ? 'Déplier' : 'Replier'} le tag « ${noeud.chemin} »`);
      ligne.append(bascule);
    } else if (profondeur || [...niveau.values()].some((n) => n.enfants.size)) {
      ligne.append(creer('span', 'nav-bascule-vide'));
    }
    const bouton = elementNav({
      icone: '#', nom: noeud.nom, nombre: noeud.nombre,
      actif: vue.type === 'tag' && vue.valeur.toLowerCase() === noeud.chemin.toLowerCase(),
      donnees: { vue: 'tag', valeur: noeud.chemin },
    });
    bouton.title = noeud.chemin;
    ligne.append(bouton);
    li.append(ligne);
    if (noeud.enfants.size && !replie) {
      const sous = creer('ul', 'nav-liste nav-sous-liste');
      sous.append(...elementsTags(noeud.enfants, profondeur + 1));
      li.append(sous);
    }
    return li;
  });
}

/* ---------- Navigation (colonne 1) ---------- */

function elementNav({ icone, nom, nombre, actif, donnees }) {
  const bouton = creer('button', 'nav-element' + (actif ? ' actif' : ''));
  bouton.type = 'button';
  Object.assign(bouton.dataset, donnees);
  if (actif) bouton.setAttribute('aria-current', 'true');
  bouton.append(creer('span', 'nav-icone', icone), creer('span', 'nav-nom', nom), creer('span', 'nav-compte', String(nombre)));
  bouton.querySelector('.nav-icone').setAttribute('aria-hidden', 'true');
  bouton.title = nom;
  return bouton;
}

function boutonMenu(type, nom, titre) {
  const menu = creer('button', 'nav-menu', '⋯');
  menu.type = 'button';
  menu.dataset.menuType = type;
  menu.dataset.menuNom = nom;
  menu.title = titre;
  menu.setAttribute('aria-label', titre);
  menu.setAttribute('aria-haspopup', 'menu');
  return menu;
}

function elementCarnet({ nom, nombre }) {
  const li = creer('li', 'nav-ligne');
  const bouton = elementNav({
    icone: '', nom, nombre,
    actif: vue.type === 'carnet' && vue.valeur === nom,
    donnees: { vue: 'carnet', valeur: nom, carnet: nom },
  });
  bouton.draggable = true;
  li.append(bouton, boutonMenu('carnet', nom, `Options du carnet « ${nom} »`));
  return li;
}

/** La pile qui contient ce carnet, ou null. */
function pileDuCarnet(nom) {
  return piles.find((p) => p.carnets.some((c) => c.toLowerCase() === (nom || '').toLowerCase())) || null;
}

function afficherNavigation() {
  Atelier.majNavigation();
  el.compteToutes.textContent = notes.length;
  el.compteRaccourcis.textContent = notes.filter((n) => n.epingle).length;
  el.compteCorbeille.textContent = corbeille.length;
  for (const bouton of document.querySelectorAll('.nav-element[data-vue]')) {
    const actif = bouton.dataset.vue === vue.type && !bouton.dataset.valeur;
    bouton.classList.toggle('actif', actif && ['toutes', 'raccourcis', 'corbeille'].includes(vue.type));
  }

  // Carnets, rangés en piles
  const { liste, sansCarnet } = compterCarnets();
  const parNom = new Map(liste.map((c) => [c.nom.toLowerCase(), c]));
  const ranges = new Set();
  const elementsCarnets = [];
  for (const pile of piles) {
    const carnets = pile.carnets.map((nom) => parNom.get(nom.toLowerCase())).filter(Boolean);
    carnets.forEach((c) => ranges.add(c.nom.toLowerCase()));
    const repliee = pilesRepliees.has(pile.nom);
    const li = creer('li', 'nav-pile' + (repliee ? ' repliee' : ''));
    const ligne = creer('div', 'nav-ligne');
    const bascule = creer('button', 'nav-bascule', repliee ? '▸' : '▾');
    bascule.type = 'button';
    bascule.dataset.basculePile = pile.nom;
    bascule.setAttribute('aria-expanded', String(!repliee));
    bascule.setAttribute('aria-label', `${repliee ? 'Déplier' : 'Replier'} la pile « ${pile.nom} »`);
    const bouton = elementNav({
      icone: '', nom: pile.nom, nombre: carnets.reduce((t, c) => t + c.nombre, 0),
      actif: vue.type === 'pile' && vue.valeur === pile.nom,
      donnees: { vue: 'pile', valeur: pile.nom, pile: pile.nom },
    });
    bouton.classList.add('nav-element-pile');
    ligne.append(bascule, bouton, boutonMenu('pile', pile.nom, `Options de la pile « ${pile.nom} »`));
    li.append(ligne);
    if (!repliee) {
      const sous = creer('ul', 'nav-liste nav-sous-liste');
      sous.append(...carnets.map(elementCarnet));
      if (!carnets.length) sous.append(creer('li', 'nav-vide', 'Pile vide : glissez un carnet ici'));
      li.append(sous);
    }
    elementsCarnets.push(li);
  }
  for (const c of liste) if (!ranges.has(c.nom.toLowerCase())) elementsCarnets.push(elementCarnet(c));
  if (sansCarnet) {
    const li = creer('li', 'nav-ligne');
    li.append(elementNav({
      icone: '', nom: 'Sans carnet', nombre: sansCarnet,
      actif: vue.type === 'carnet' && vue.valeur === '',
      donnees: { vue: 'carnet', valeur: '', carnet: '' },
    }));
    elementsCarnets.push(li);
  }
  el.listeCarnets.replaceChildren(...elementsCarnets);

  // Tags, en arbre (« projet/livre » sous « projet »)
  const tags = compterTags();
  const arbre = arbreTags();
  el.listeTags.replaceChildren(...(arbre.size ? elementsTags(arbre) : [creer('li', 'nav-vide', 'Aucun tag pour le moment')]));

  // Choix du carnet dans la note, tags connus et filtre par tag
  const carnetChoisi = el.carnet.value;
  const options = [new Option('Sans carnet', '')];
  for (const pile of piles) {
    const groupe = document.createElement('optgroup');
    groupe.label = pile.nom;
    groupe.append(...pile.carnets.filter((n) => parNom.has(n.toLowerCase())).map((n) => new Option(parNom.get(n.toLowerCase()).nom, parNom.get(n.toLowerCase()).nom)));
    if (groupe.children.length) options.push(groupe);
  }
  const horsPile = liste.filter((c) => !ranges.has(c.nom.toLowerCase()));
  if (horsPile.length) {
    const groupe = document.createElement('optgroup');
    groupe.label = piles.length ? 'Hors pile' : 'Carnets';
    groupe.append(...horsPile.map(({ nom }) => new Option(nom, nom)));
    options.push(groupe);
  }
  el.carnet.replaceChildren(...options);
  el.carnet.value = noteActive ? noteActive.carnet : carnetChoisi;
  el.tagsConnus.replaceChildren(...tags.map(({ nom }) => new Option(nom)));
  const branches = tagsAPlat(arbre);
  el.filtreTag.replaceChildren(new Option('Tous les tags', ''), ...branches.map(({ noeud, profondeur }) =>
    new Option(`${'\u00a0\u00a0'.repeat(profondeur)}${profondeur ? '› ' : ''}${noeud.nom} (${noeud.nombre})`, noeud.chemin)));
  el.filtreTag.value = branches.some((b) => b.noeud.chemin === filtreTag) ? filtreTag : '';
  filtreTag = el.filtreTag.value;
}

async function choisirVue(type, valeur = null) {
  await enregistrerMaintenant();
  vue = { type, valeur };
  filtreTag = '';
  fermerNavigation();
  if (type === 'corbeille') {
    try { corbeille = await api('GET', '/api/corbeille'); } catch (e) { afficherAlerte(e.message); }
  }
  afficherNavigation();
  afficherListe();
  basculerVolet('liste', true);
  el.app.dataset.ecran = 'liste';
}

/* ---------- Volets (carnets, liste) : fermés par défaut, appelés au besoin ---------- */

const CLE_VOLETS = 'mes-notes-volets';
const petitEcran = matchMedia('(max-width: 700px)');
const volets = { carnets: false, liste: false, epingle: false };
try {
  const memo = JSON.parse(localStorage.getItem(CLE_VOLETS) || '{}');
  volets.epingle = !!memo.epingle;
  if (!petitEcran.matches) {
    volets.carnets = !!memo.carnets;
    volets.liste = !!memo.liste;
  }
} catch { /* réglage illisible : volets fermés */ }

function majVolets() {
  el.app.classList.toggle('carnets-ouverts', volets.carnets);
  el.app.classList.toggle('liste-ouverte', volets.liste);
  el.navigation.inert = !volets.carnets;
  el.colonneListe.inert = !volets.liste;
  el.voile.hidden = !(petitEcran.matches && (volets.carnets || volets.liste));
  el.btnVoletCarnets.setAttribute('aria-pressed', String(volets.carnets));
  el.btnVoletListe.setAttribute('aria-pressed', String(volets.liste));
  el.btnEpinglerVolet.setAttribute('aria-pressed', String(volets.epingle));
  const libelle = volets.epingle ? 'Ne plus garder ce volet ouvert' : 'Garder ce volet ouvert';
  el.btnEpinglerVolet.title = libelle;
  el.btnEpinglerVolet.setAttribute('aria-label', libelle);
  if (!petitEcran.matches) localStorage.setItem(CLE_VOLETS, JSON.stringify(volets));
}

function basculerVolet(nom, ouvert = !volets[nom]) {
  if (volets[nom] === ouvert) return;
  volets[nom] = ouvert;
  // Sur un téléphone, un seul tiroir à la fois.
  if (ouvert && petitEcran.matches) volets[nom === 'carnets' ? 'liste' : 'carnets'] = false;
  majVolets();
}

function fermerVolets() {
  volets.carnets = false;
  volets.liste = false;
  majVolets();
}

/** Après un choix dans les carnets : le volet se range, sauf s'il est épinglé (sur ordinateur). */
function fermerNavigation() {
  if (petitEcran.matches || !volets.epingle) basculerVolet('carnets', false);
}

function voletsOuverts() {
  return volets.carnets || volets.liste;
}

/* ---------- Liste des notes (colonne 2) ---------- */

function titreDeVue() {
  switch (vue.type) {
    case 'raccourcis': return 'Raccourcis';
    case 'carnet': return vue.valeur || 'Sans carnet';
    case 'pile': return vue.valeur;
    case 'tag': return '# ' + vue.valeur;
    case 'corbeille': return 'Corbeille';
    case 'stade': return Atelier.nomStade(vue.valeur);
    default: return 'Toutes les notes';
  }
}

function notesAffichees() {
  let liste;
  if (vue.type === 'corbeille') {
    liste = corbeille;
    if (recherche.texte) {
      const termes = recherche.termes;
      liste = liste.filter((n) => {
        const texte = normaliser(recherche.titres ? n.titre : `${n.titre} ${n.extrait} ${n.carnet} ${(n.tags || []).join(' ')}`);
        return termes.every((t) => texte.includes(t));
      });
    }
  } else {
    liste = recherche.resultats || notes;
    if (vue.type === 'raccourcis') liste = liste.filter((n) => n.epingle);
    if (vue.type === 'stade') liste = liste.filter((n) => n.stade === vue.valeur);
    if (vue.type === 'carnet') liste = liste.filter((n) => (n.carnet || '') === vue.valeur);
    if (vue.type === 'pile') {
      const carnets = new Set((piles.find((p) => p.nom === vue.valeur)?.carnets || []).map((c) => c.toLowerCase()));
      liste = liste.filter((n) => carnets.has((n.carnet || '').toLowerCase()));
    }
    if (vue.type === 'tag') liste = liste.filter((n) => (n.tags || []).some((t) => tagCorrespond(t, vue.valeur)));
  }
  if (filtreTag) liste = liste.filter((n) => (n.tags || []).some((t) => tagCorrespond(t, filtreTag)));
  return trier(liste);
}

function trier(liste) {
  const tri = el.tri.value;
  if (tri === 'pertinence') return liste; // ordre donné par le serveur
  const copie = [...liste];
  const champDate = vue.type === 'corbeille' && tri.startsWith('modifie') ? 'supprime' : (tri.startsWith('cree') ? 'cree' : 'modifie');
  switch (tri) {
    case 'titre': return copie.sort((a, b) => comparerTextes(a.titre, b.titre));
    case 'titre-inverse': return copie.sort((a, b) => comparerTextes(b.titre, a.titre));
    case 'modifie-ancien':
    case 'cree-ancien': return copie.sort((a, b) => (a[champDate] || '').localeCompare(b[champDate] || ''));
    default: return copie.sort((a, b) => (b[champDate] || '').localeCompare(a[champDate] || ''));
  }
}

function creerElementNote(note) {
  const li = creer('li', 'note-item');
  li.dataset.id = note.id;
  li.tabIndex = 0;
  li.setAttribute('role', 'button');
  li.draggable = vue.type !== 'corbeille';
  if (noteActive && noteActive.id === note.id) {
    li.classList.add('active');
    li.setAttribute('aria-current', 'true');
  }

  const titre = creer('h3', 'note-item-titre');
  if (note.epingle && vue.type !== 'corbeille') {
    const etoile = creer('span', 'etoile', '★');
    etoile.title = 'Dans les raccourcis';
    etoile.setAttribute('aria-label', 'Raccourci');
    titre.append(etoile);
  }
  const texteTitre = creer('span', 'texte-titre');
  texteSurligne(texteTitre, note.titre || 'Sans titre', recherche.termes);
  titre.append(texteTitre);

  li.append(titre);
  const age = vue.type === 'corbeille' ? 0 : patine(note);
  if (age) li.dataset.patine = String(age);
  // Rien que le titre ; pendant une recherche, le passage où les mots ont été trouvés.
  if (recherche.texte && note.extrait) {
    const extrait = creer('p', 'note-item-extrait');
    texteSurligne(extrait, note.extrait, recherche.titres ? [] : recherche.termes);
    li.append(extrait);
  }
  if (vue.type === 'corbeille') li.title = 'Supprimée le ' + dateLongue(note.supprime);
  return li;
}

/**
 * La patine : une note qu'on n'a pas ouverte depuis longtemps a une encre plus pâle et plus chaude.
 * 0 (moins de 45 jours) à 3 (plus d'un an et demi). Sans ouverture connue sur cet appareil, sa date de modification.
 */
function patine(note) {
  const reference = ouvertures[note.id] || note.modifie || note.cree;
  const temps = reference ? Date.parse(reference) : NaN;
  if (Number.isNaN(temps)) return 0;
  const jours = (Date.now() - temps) / 86400000;
  return jours < 45 ? 0 : jours < 180 ? 1 : jours < 540 ? 2 : 3;
}

function afficherListe() {
  const liste = notesAffichees();
  el.titreVue.textContent = titreDeVue();
  const n = liste.length;
  el.compteur.textContent = n === 0 ? '' : `${n} note${n > 1 ? 's' : ''}`;
  el.listeNotes.replaceChildren(...liste.map(creerElementNote));

  let vide = '';
  if (n === 0) {
    if (recherche.texte) vide = `Aucune note ne contient « ${recherche.texte} »${vue.type === 'toutes' && !filtreTag ? '' : ' dans cette vue'}.`;
    else if (vue.type === 'corbeille') vide = 'La corbeille est vide.';
    else if (vue.type === 'raccourcis') vide = 'Aucun raccourci. Cliquez sur ☆ dans une note pour l\'ajouter ici.';
    else if (filtreTag) vide = 'Aucune note avec ce tag ici.';
    else vide = 'Aucune note ici. Cliquez sur « Nouvelle note » pour commencer.';
  }
  el.listeVide.textContent = vide;
  el.listeVide.hidden = n !== 0;

  // Pastilles des filtres en cours
  const pastilles = [];
  if (recherche.texte) {
    const p = creer('button', 'filtre-pastille', `« ${recherche.texte} »${recherche.titres ? ' (titres)' : ''}`);
    p.type = 'button';
    p.dataset.retirer = 'recherche';
    p.title = 'Effacer la recherche';
    pastilles.push(p);
  }
  if (filtreTag) {
    const p = creer('button', 'filtre-pastille', '#' + filtreTag);
    p.type = 'button';
    p.dataset.retirer = 'tag';
    p.title = 'Retirer le filtre de tag';
    pastilles.push(p);
  }
  el.filtresActifs.replaceChildren(...pastilles);
}

/* ---------- La note (colonne 3) ---------- */

function afficherInfos() {
  const n = noteActive;
  const morceaux = [];
  if (n.dansCorbeille) morceaux.push('Supprimée le ' + dateLongue(n.supprime));
  morceaux.push('Créée le ' + dateLongue(n.cree), 'Modifiée le ' + dateLongue(n.modifie));
  el.infosNote.replaceChildren(morceaux.join(' · '));
  if (n.url && /^https?:\/\//i.test(n.url)) {
    let hote = n.url;
    try { hote = new URL(n.url).hostname; } catch { /* adresse inhabituelle */ }
    const a = creer('a', null, hote);
    a.href = n.url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.title = n.url;
    el.infosNote.append(' · Source : ', a);
  }
}

function afficherNote() {
  const n = noteActive;
  if (!el.vueGraphe.hidden) fermerGraphe();
  el.accueil.hidden = true;
  el.note.hidden = false;
  el.btnInfo.hidden = false;
  majBtnCorbeille();
  el.page.scrollTop = 0;
  const corbeilleOuverte = !!n.dansCorbeille;
  el.bandeauCorbeille.hidden = !corbeilleOuverte;
  el.titre.value = n.titre === 'Sans titre' ? '' : n.titre;
  el.titre.placeholder = 'Titre';
  el.titre.readOnly = corbeilleOuverte;
  ajusterTitre();
  el.tags.value = (n.tags || []).join(', ');
  el.tags.readOnly = corbeilleOuverte;
  el.carnet.value = n.carnet || '';
  el.carnet.disabled = corbeilleOuverte;
  el.btnEpingle.hidden = corbeilleOuverte;
  el.btnSupprimer.hidden = corbeilleOuverte;
  el.btnSource.hidden = corbeilleOuverte;
  majEpingle();
  el.btnSource.setAttribute('aria-pressed', 'false');
  el.btnSource.querySelector('.libelle').textContent = 'Voir le Markdown';
  afficherInfos();
  Editeur.charger(n.contenu, {
    lecture: corbeilleOuverte,
    termes: recherche.titres ? [] : recherche.termes,
  });
  el.statut.textContent = '';
  el.btnGrapheLocal.hidden = corbeilleOuverte;
  afficherFil();
  viderMurmure();
  afficherPanneauLiens();
  Atelier.majNote();
  if (!corbeilleOuverte) chargerContenus().catch(() => {});
}

function majEpingle() {
  const epingle = !!noteActive?.epingle;
  el.btnEpingle.setAttribute('aria-pressed', String(epingle));
  el.btnEpingle.querySelector('.libelle').textContent = epingle ? 'Dans les raccourcis' : 'Ajouter aux raccourcis';
  el.btnEpingle.title = epingle ? 'Retirer des raccourcis' : 'Ajouter aux raccourcis';
}

/** Le titre s'écrit sur plusieurs lignes s'il le faut (grand titre). */
function ajusterTitre() {
  for (const champ of [el.titre, el.accueilEcrire]) {
    if (champ.offsetParent === null) continue;
    champ.style.height = 'auto';
    champ.style.height = champ.scrollHeight + 'px';
  }
}

async function ouvrirNote(id) {
  const origine = origineOuverture;
  origineOuverture = null;
  if (petitEcran.matches) fermerVolets();
  if (noteActive && noteActive.id === id) {
    if (!el.vueGraphe.hidden) fermerGraphe();
    el.app.dataset.ecran = 'note';
    return;
  }
  memoriserPosition();
  const depuis = noteActive && !noteActive.dansCorbeille ? noteActive.id : null;
  await enregistrerMaintenant();
  if (depuis && notesNouvelles.get(depuis) === false) proposerSuite(depuis);
  try {
    if (vue.type === 'corbeille') {
      noteActive = { ...(await api('GET', '/api/corbeille/' + encodeURIComponent(id))), dansCorbeille: true };
    } else {
      noteActive = await api('GET', '/api/notes/' + encodeURIComponent(id));
    }
  } catch (e) {
    afficherAlerte('Impossible d\'ouvrir la note : ' + e.message);
    return;
  }
  if (!noteActive.dansCorbeille) {
    ouvertures[id] = new Date().toISOString();
    ecrireStockage(CLE_OUVERTURES, ouvertures, (v) => v);
  }
  majFil(origine, depuis, id);
  murmuresRelies.clear();
  afficherNote();
  marquerActive();
  el.app.dataset.ecran = 'note';
  reprendrePosition();
}

/* --- Le fil du raisonnement --- */

function majFil(origine, depuis, vers) {
  if (origine !== 'lien' && origine !== 'fil') {
    fil = [];
    return;
  }
  const deja = fil.indexOf(vers);
  if (deja >= 0) {
    fil = fil.slice(0, deja + 1); // retour sur le chemin déjà suivi
    return;
  }
  if (!fil.length || fil[fil.length - 1] !== depuis) fil = depuis ? [depuis] : [];
  fil.push(vers);
}

function afficherFil() {
  const n = noteActive;
  const parId = new Map(notes.map((x) => [x.id, x]));
  if (n) fil = fil.filter((id) => id === n.id || parId.has(id));
  if (!n || n.dansCorbeille || fil.length < 2 || fil[fil.length - 1] !== n.id) {
    el.fil.hidden = true;
    el.fil.replaceChildren();
    return;
  }
  const visibles = fil.slice(-5);
  const morceaux = fil.length > visibles.length ? [creer('span', 'fil-ellipse', '…')] : [];
  visibles.forEach((id, i) => {
    if (i || morceaux.length) morceaux.push(creer('span', 'fil-donc', '∴'));
    const derniere = i === visibles.length - 1;
    const titre = (derniere ? n.titre : parId.get(id)?.titre) || 'Sans titre';
    if (derniere) {
      const ici = creer('span', 'fil-ici', titre);
      ici.setAttribute('aria-current', 'page');
      morceaux.push(ici);
    } else {
      const etape = creer('button', 'fil-etape', titre);
      etape.type = 'button';
      etape.dataset.fil = id;
      morceaux.push(etape);
    }
  });
  el.fil.replaceChildren(...morceaux);
  el.fil.hidden = false;
}

/* --- « Vous étiez ici » : la page revient là où on l'avait laissée --- */

let minuteurPosition = null;
let minuteurTrace = null;

function memoriserPosition() {
  clearTimeout(minuteurPosition);
  const n = noteActive;
  if (!n || n.dansCorbeille || el.note.hidden) return;
  const curseur = Editeur.positionCurseur();
  const avant = positions[n.id];
  positions[n.id] = [curseur ?? (avant ? avant[0] : 0), Math.round(el.page.scrollTop), Date.now()];
  ecrireStockage(CLE_POSITIONS, positions, (v) => v[2]);
}

function programmerPosition() {
  clearTimeout(minuteurPosition);
  minuteurPosition = setTimeout(memoriserPosition, 500);
}

function reprendrePosition() {
  const n = noteActive;
  const position = n && positions[n.id];
  if (!position || n.dansCorbeille || (recherche.termes.length && !recherche.titres)) return;
  const [curseur, defilement] = position;
  if (curseur <= 0 && defilement < 40) return;
  el.page.scrollTop = defilement;
  const cible = Editeur.plageA(curseur);
  if (!cible) return;
  // Pas de clavier qui surgit sur le téléphone, et la liste garde le clavier si on la parcourt aux flèches.
  if (!petitEcran.matches && !el.colonneListe.contains(document.activeElement)) {
    el.zone.focus({ preventScroll: true });
    const selection = document.getSelection();
    selection.removeAllRanges();
    selection.addRange(cible.plage);
  }
  const page = el.page.getBoundingClientRect();
  const r = cible.rect;
  if (r.top < page.top + 40 || r.bottom > page.bottom - 20) return; // hors de vue : pas de trait
  const feuille = el.trace.parentElement.getBoundingClientRect();
  el.trace.style.top = (r.top - feuille.top) + 'px';
  el.trace.style.height = Math.max(r.height, 18) + 'px';
  el.trace.hidden = false;
  el.trace.classList.remove('visible');
  void el.trace.offsetWidth; // relance l'animation
  el.trace.classList.add('visible');
  clearTimeout(minuteurTrace);
  minuteurTrace = setTimeout(() => {
    el.trace.hidden = true;
    el.trace.classList.remove('visible');
  }, 2600);
}

function marquerActive() {
  for (const li of el.listeNotes.children) {
    const active = !!noteActive && li.dataset.id === noteActive.id;
    li.classList.toggle('active', active);
    if (active) li.setAttribute('aria-current', 'true'); else li.removeAttribute('aria-current');
  }
}

function fermerNote() {
  Atelier.quitterNote();
  Editeur.arreterDictee();
  memoriserPosition();
  const depuis = noteActive?.id;
  if (depuis && notesNouvelles.get(depuis) === false) enregistrerMaintenant().then(() => proposerSuite(depuis));
  fil = [];
  el.fil.hidden = true;
  noteActive = null;
  el.panneauLiens.hidden = true;
  el.note.hidden = true;
  el.btnInfo.hidden = true;
  majBtnCorbeille();
  basculerInfo(false);
  el.statut.textContent = '';
  el.accueil.hidden = false;
  afficherAccueil();
  marquerActive();
  el.app.dataset.ecran = 'liste';
}

/* ---------- Enregistrement ---------- */

function modifications() {
  const n = noteActive;
  if (!n || n.dansCorbeille) return null;
  const changements = {};
  const titre = el.titre.value.trim();
  if (titre !== n.titre && !(titre === '' && n.titre === 'Sans titre')) changements.titre = titre;
  const tags = lireTags(el.tags.value);
  if (tags.join('\u0000') !== (n.tags || []).join('\u0000')) changements.tags = tags;
  if (Editeur.estSale() || Editeur.enModeSource()) {
    const contenu = Editeur.contenu();
    if (contenu.trim() !== (n.contenu || '').trim()) changements.contenu = contenu;
  }
  return Object.keys(changements).length ? changements : null;
}

function programmerSauvegarde() {
  clearTimeout(minuteurSauvegarde);
  afficherStatut('Modifications en cours…');
  minuteurSauvegarde = setTimeout(() => enregistrerMaintenant(), DELAI_SAUVEGARDE);
}

/** Enregistre la note ouverte si elle a changé. Les sauvegardes passent une par une. */
function enregistrerMaintenant(options = {}) {
  clearTimeout(minuteurSauvegarde);
  const note = noteActive;
  const changements = modifications();
  if (!changements) {
    if (note && el.statut.textContent === 'Modifications en cours…') el.statut.textContent = '';
    return fileSauvegarde;
  }
  // On considère ces changements comme pris en compte tout de suite, pour ne pas les renvoyer.
  Object.assign(note, changements);
  const lot = changements.contenu !== undefined ? Editeur.lotEncre() : [];
  Editeur.marquerPropre();
  afficherStatut('Enregistrement…');
  fileSauvegarde = fileSauvegarde.then(async () => {
    try {
      const resultat = await api('PUT', '/api/notes/' + encodeURIComponent(note.id), changements, options);
      Object.assign(note, resultat);
      remplacerResume(resultat);
      // L'encre sèche quand le texte est à l'abri : sur le Mac tout de suite, en ligne une fois envoyé sur GitHub.
      encreEnAttente.push(lot);
      if (!(EN_LIGNE && DepotGithub.enAttente())) secherEncre();
      if (noteActive === note) {
        afficherStatut('Enregistré à ' + formatHeure.format(new Date()));
        if (el.titre.value.trim() === '' && resultat.titre) el.titre.placeholder = resultat.titre;
        afficherInfos();
      }
      afficherNavigation();
      afficherListe();
    } catch (e) {
      encreEnAttente.push(lot); // reste fraîche : pas encore à l'abri
      if (noteActive === note) afficherStatut('Non enregistré : ' + e.message, false);
      afficherAlerte('La note n\'a pas pu être enregistrée : ' + e.message);
    }
  });
  return fileSauvegarde;
}

/* ---------- Actions sur les notes ---------- */

/**
 * Crée une note et l'ouvre. Par défaut, dans le carnet ou avec le tag de la vue en cours.
 * imposees : { titre, contenu, carnet, tags } (note du jour, modèle, lien vers une note absente).
 */
async function creerNote(imposees = {}) {
  await enregistrerMaintenant();
  const donnees = { titre: '', contenu: '', carnet: '', tags: [] };
  if (!imposees.neutre) {
    if (vue.type === 'carnet') donnees.carnet = vue.valeur || '';
    if (vue.type === 'pile') donnees.carnet = piles.find((p) => p.nom === vue.valeur)?.carnets[0] || '';
    if (vue.type === 'tag') donnees.tags = [vue.valeur];
    if (filtreTag) donnees.tags = [...new Set([...donnees.tags, filtreTag])];
  }
  if (imposees.titre !== undefined) donnees.titre = imposees.titre;
  if (imposees.contenu !== undefined) donnees.contenu = imposees.contenu;
  if (imposees.carnet !== undefined) donnees.carnet = imposees.carnet;
  if (imposees.tags) donnees.tags = [...new Set([...donnees.tags, ...imposees.tags])];
  if (imposees.neutre) donnees.stade = 'graine'; // une idée qui vient de naître
  if (vue.type === 'corbeille') vue = { type: 'toutes', valeur: null };
  try {
    const note = await api('POST', '/api/notes', donnees);
    if (vue.type === 'raccourcis' && !imposees.neutre) {
      Object.assign(note, await api('PUT', '/api/notes/' + encodeURIComponent(note.id), { epingle: true }));
    }
    remplacerResume(note);
    if (imposees.neutre) notesNouvelles.set(note.id, false);
    noteActive = note;
    if (recherche.texte) effacerRecherche(false);
    afficherNavigation();
    afficherListe();
    afficherNote();
    el.app.dataset.ecran = 'note';
    if (petitEcran.matches) fermerVolets();
    if (imposees.sansFocus) return note;
    if (donnees.titre) Editeur.focus();
    else {
      el.titre.value = '';
      el.titre.focus();
    }
    return note;
  } catch (e) {
    afficherAlerte('Impossible de créer la note : ' + e.message);
    return null;
  }
}

async function changerCarnet(id, carnet) {
  await enregistrerMaintenant();
  try {
    const resultat = await api('PUT', '/api/notes/' + encodeURIComponent(id), { carnet });
    remplacerResume(resultat);
    if (noteActive && noteActive.id === id) {
      noteActive.carnet = resultat.carnet;
      el.carnet.value = resultat.carnet;
      el.statut.textContent = resultat.carnet ? `Déplacée dans « ${resultat.carnet} »` : 'Retirée de son carnet';
    }
    afficherNavigation();
    afficherListe();
  } catch (e) {
    afficherAlerte('Impossible de déplacer la note : ' + e.message);
    if (noteActive) el.carnet.value = noteActive.carnet;
  }
}

async function basculerEpingle() {
  if (!noteActive || noteActive.dansCorbeille) return;
  await enregistrerMaintenant();
  const note = noteActive;
  try {
    const resultat = await api('PUT', '/api/notes/' + encodeURIComponent(note.id), { epingle: !note.epingle });
    note.epingle = resultat.epingle;
    remplacerResume(resultat);
    majEpingle();
    afficherNavigation();
    afficherListe();
  } catch (e) {
    afficherAlerte(e.message);
  }
}

/**
 * Pas de « Êtes-vous sûr ? » : la note se replie et part à la corbeille,
 * et « Annuler » la ramène pendant quelques secondes.
 */
async function supprimerNoteActive() {
  if (!noteActive || noteActive.dansCorbeille) return;
  const titre = el.titre.value.trim() || 'Sans titre';
  basculerInfo(false);
  await enregistrerMaintenant();
  const id = noteActive.id;
  const suivante = volets.liste ? voisine(id) : null;
  const vite = matchMedia('(prefers-reduced-motion: reduce)').matches;
  el.note.classList.add('se-replie');
  try {
    await Promise.all([
      api('DELETE', '/api/notes/' + encodeURIComponent(id)),
      new Promise((r) => setTimeout(r, vite ? 0 : 240)),
    ]);
    retirerResume(id);
    corbeille = await api('GET', '/api/corbeille');
    noteActive = null;
    afficherNavigation();
    afficherListe();
    if (suivante) await ouvrirNote(suivante);
    else fermerNote();
    afficherProposition(`« ${titre} » est dans la corbeille.`, [
      { libelle: 'Annuler', faire: () => annulerSuppression(id) },
      { libelle: 'Voir la corbeille', faire: () => choisirVue('corbeille') },
    ], 7000);
  } catch (e) {
    afficherAlerte('Impossible de supprimer la note : ' + e.message);
  } finally {
    el.note.classList.remove('se-replie');
  }
}

/** « Annuler » : la note revient à sa place et se rouvre. */
async function annulerSuppression(id) {
  try {
    await enregistrerMaintenant();
    const note = await api('POST', '/api/corbeille/' + encodeURIComponent(id) + '/restaurer', {});
    corbeille = corbeille.filter((n) => n.id !== id);
    remplacerResume(note);
    afficherNavigation();
    afficherListe();
    await ouvrirNoteParId(note.id);
  } catch (e) {
    afficherAlerte('Impossible de remettre la note : ' + e.message);
  }
}

/** La note affichée juste après (ou avant) celle-ci dans la liste. */
function voisine(id) {
  const ids = [...el.listeNotes.children].map((li) => li.dataset.id);
  const i = ids.indexOf(id);
  if (i < 0) return null;
  return ids[i + 1] || ids[i - 1] || null;
}

async function restaurerNoteActive() {
  if (!noteActive?.dansCorbeille) return;
  const id = noteActive.id;
  const suivante = volets.liste ? voisine(id) : null;
  try {
    const note = await api('POST', '/api/corbeille/' + encodeURIComponent(id) + '/restaurer', {});
    corbeille = corbeille.filter((n) => n.id !== id);
    remplacerResume(note);
    noteActive = null;
    afficherNavigation();
    afficherListe();
    if (suivante) await ouvrirNote(suivante);
    else fermerNote();
    afficherAlerte(`« ${note.titre} » est restaurée${note.carnet ? ` dans « ${note.carnet} »` : ''}.`, 'info');
  } catch (e) {
    afficherAlerte('Impossible de restaurer la note : ' + e.message);
  }
}

/* ---------- Carnets ---------- */

async function rechargerApresCarnet() {
  await chargerTout();
  if (noteActive && !noteActive.dansCorbeille) {
    const resume = notes.find((n) => n.id === noteActive.id);
    if (resume) noteActive.carnet = resume.carnet;
    else fermerNote();
  }
  if (recherche.texte) await lancerRecherche();
  afficherNavigation();
  afficherListe();
}

async function nouveauCarnet() {
  const nom = await saisir({ titre: 'Nouveau carnet', libelle: 'Nom du carnet', bouton: 'Créer' });
  if (!nom) return;
  try {
    const carnet = await api('POST', '/api/carnets', { nom, pile: vue.type === 'pile' ? vue.valeur : null });
    await rechargerApresCarnet();
    await choisirVue('carnet', carnet.nom);
  } catch (e) {
    afficherAlerte(e.message);
  }
}

async function renommerCarnet(ancien) {
  const nom = await saisir({ titre: 'Renommer le carnet', libelle: 'Nouveau nom', valeur: ancien, bouton: 'Renommer' });
  if (!nom || nom === ancien) return;
  await enregistrerMaintenant();
  try {
    const resultat = await api('PUT', '/api/carnets/' + encodeURIComponent(ancien), { nom });
    if (vue.type === 'carnet' && vue.valeur === ancien) vue.valeur = resultat.nom;
    await rechargerApresCarnet();
    afficherAlerte(`Carnet renommé en « ${resultat.nom} ».`, 'info');
  } catch (e) {
    afficherAlerte(e.message);
  }
}

async function supprimerCarnet(nom) {
  const nombre = notes.filter((n) => n.carnet === nom).length;
  const ok = await confirmer({
    titre: `Supprimer le carnet « ${nom} » ?`,
    texte: nombre
      ? `Ses ${nombre} note${nombre > 1 ? 's' : ''} iront dans la corbeille, d'où vous pourrez les restaurer.`
      : 'Ce carnet est vide.',
    bouton: 'Supprimer le carnet',
  });
  if (!ok) return;
  await enregistrerMaintenant();
  try {
    await api('DELETE', '/api/carnets/' + encodeURIComponent(nom));
    if (noteActive && noteActive.carnet === nom) fermerNote();
    if (vue.type === 'carnet' && vue.valeur === nom) vue = { type: 'toutes', valeur: null };
    await rechargerApresCarnet();
    afficherAlerte(`Carnet « ${nom} » supprimé${nombre ? ' : ses notes sont dans la corbeille' : ''}.`, 'info');
  } catch (e) {
    afficherAlerte(e.message);
  }
}

/* ---------- Piles ---------- */

async function enregistrerPiles(nouvelles) {
  try {
    piles = (await api('PUT', '/api/piles', { piles: nouvelles })).piles;
  } catch (e) {
    afficherAlerte('Impossible d\'enregistrer les piles : ' + e.message);
  }
  if (vue.type === 'pile' && !piles.some((p) => p.nom === vue.valeur)) vue = { type: 'toutes', valeur: null };
  afficherNavigation();
  afficherListe();
}

/** Copie des piles sans ce carnet. */
function pilesSans(carnet) {
  return piles.map((p) => ({ nom: p.nom, carnets: p.carnets.filter((c) => c.toLowerCase() !== carnet.toLowerCase()) }));
}

async function rangerCarnet(carnet, nomPile) {
  const nouvelles = pilesSans(carnet);
  if (nomPile) {
    let pile = nouvelles.find((p) => p.nom.toLowerCase() === nomPile.toLowerCase());
    if (!pile) {
      pile = { nom: nomPile, carnets: [] };
      nouvelles.push(pile);
    }
    pile.carnets.push(carnet);
    pilesRepliees.delete(pile.nom);
    memoriserReplis();
  }
  await enregistrerPiles(nouvelles);
}

async function deplacerCarnetVersPile(carnet) {
  const actuelle = pileDuCarnet(carnet)?.nom || '';
  const choix = await choisirPile({ titre: `Ranger le carnet « ${carnet} »`, actuelle });
  if (choix === null || choix === actuelle) return;
  await rangerCarnet(carnet, choix);
}

async function nouvellePile() {
  const nom = await saisir({ titre: 'Nouvelle pile', libelle: 'Nom de la pile (elle regroupe des carnets)', bouton: 'Créer' });
  if (!nom) return;
  if (piles.some((p) => p.nom.toLowerCase() === nom.toLowerCase())) {
    afficherAlerte(`La pile « ${nom} » existe déjà.`);
    return;
  }
  await enregistrerPiles([...piles, { nom, carnets: [] }]);
  afficherAlerte(`Pile « ${nom} » créée. Glissez-y des carnets, ou utilisez le menu ⋯ d'un carnet.`, 'info');
}

async function renommerPile(ancien) {
  const nom = await saisir({ titre: 'Renommer la pile', libelle: 'Nouveau nom', valeur: ancien, bouton: 'Renommer' });
  if (!nom || nom === ancien) return;
  if (piles.some((p) => p.nom !== ancien && p.nom.toLowerCase() === nom.toLowerCase())) {
    afficherAlerte(`La pile « ${nom} » existe déjà.`);
    return;
  }
  if (pilesRepliees.delete(ancien)) { pilesRepliees.add(nom); memoriserReplis(); }
  if (vue.type === 'pile' && vue.valeur === ancien) vue.valeur = nom;
  await enregistrerPiles(piles.map((p) => (p.nom === ancien ? { nom, carnets: p.carnets } : p)));
}

async function supprimerPile(nom) {
  const pile = piles.find((p) => p.nom === nom);
  const n = pile?.carnets.length || 0;
  const ok = await confirmer({
    titre: `Supprimer la pile « ${nom} » ?`,
    texte: n ? `Ses ${n} carnet${n > 1 ? 's' : ''} et leurs notes restent : ils passent simplement hors pile.` : 'Cette pile est vide.',
    bouton: 'Supprimer la pile',
  });
  if (!ok) return;
  await enregistrerPiles(piles.filter((p) => p.nom !== nom));
}

function basculerPile(nom) {
  if (!pilesRepliees.delete(nom)) pilesRepliees.add(nom);
  memoriserReplis();
  afficherNavigation();
}

function memoriserReplis() {
  localStorage.setItem(CLE_PILES_REPLIEES, JSON.stringify([...pilesRepliees]));
}

/** Fenêtre de choix d'une pile. Renvoie le nom choisi, '' (hors pile) ou null (annulé). */
function choisirPile({ titre, actuelle }) {
  el.choixTitre.textContent = titre;
  el.choixPile.replaceChildren(
    new Option('Hors pile', ''),
    ...piles.map((p) => new Option(p.nom, p.nom)),
    new Option('Nouvelle pile…', NOUVELLE_PILE),
  );
  el.choixPile.value = actuelle;
  el.choixNouvelle.value = '';
  el.choixNouvelleLigne.hidden = true;
  el.dialogueChoix.returnValue = '';
  el.dialogueChoix.showModal();
  return new Promise((resoudre) => {
    el.dialogueChoix.addEventListener('close', () => {
      if (el.dialogueChoix.returnValue !== 'valider') return resoudre(null);
      if (el.choixPile.value === NOUVELLE_PILE) return resoudre(el.choixNouvelle.value.trim() || null);
      resoudre(el.choixPile.value);
    }, { once: true });
  });
}

/* ---------- Menus (carnet, pile, bouton +) ---------- */

const ACTIONS_MENU = {
  carnet: [
    ['renommer-carnet', 'Renommer…'],
    ['ranger-carnet', 'Ranger dans une pile…'],
    ['supprimer-carnet', 'Supprimer le carnet…', true],
  ],
  pile: [
    ['renommer-pile', 'Renommer la pile…'],
    ['supprimer-pile', 'Supprimer la pile…', true],
  ],
  ajout: [
    ['nouveau-carnet', 'Nouveau carnet…'],
    ['nouvelle-pile', 'Nouvelle pile…'],
  ],
  nouvelle: [
    ['depuis-modele', 'Nouvelle note depuis un modèle…'],
    ['note-du-jour', 'Note du jour'],
  ],
};
let cibleMenu = null;

function ouvrirMenu(bouton, type, nom) {
  cibleMenu = nom;
  el.menu.replaceChildren(...ACTIONS_MENU[type].map(([action, libelle, danger]) => {
    const b = creer('button', danger ? 'menu-danger' : null, libelle);
    b.type = 'button';
    b.setAttribute('role', 'menuitem');
    b.dataset.action = action;
    return b;
  }));
  const rect = bouton.getBoundingClientRect();
  el.menu.hidden = false;
  const largeur = el.menu.offsetWidth;
  el.menu.style.left = Math.max(8, Math.min(rect.left, window.innerWidth - largeur - 8)) + 'px';
  el.menu.style.top = (rect.bottom + 4) + 'px';
  el.menu.querySelector('button').focus();
}

function fermerMenu() {
  el.menu.hidden = true;
  cibleMenu = null;
}

/* ---------- Recherche ---------- */

function programmerRecherche() {
  clearTimeout(minuteurRecherche);
  minuteurRecherche = setTimeout(lancerRecherche, DELAI_RECHERCHE);
}

function majTriRecherche(active) {
  const option = el.tri.querySelector('option[value="pertinence"]');
  if (active && !option) {
    el.tri.prepend(new Option('Pertinence', 'pertinence'));
    el.tri.value = 'pertinence';
  } else if (!active && option) {
    option.remove();
    el.tri.value = localStorage.getItem(CLE_TRI) || 'modifie';
  }
}

async function lancerRecherche() {
  const texte = el.recherche.value.trim();
  const titres = el.titresSeulement.checked;
  const numero = ++numeroRecherche;
  const encours = { texte, titres, resultats: null, termes: normaliser(texte).split(/\s+/).filter(Boolean) };
  recherche = encours;
  majTriRecherche(!!texte);
  if (texte && vue.type !== 'corbeille') {
    const fin = penser('chercher');
    try {
      const resultats = await api('GET', `/api/recherche?q=${encodeURIComponent(texte)}${titres ? '&titres=1' : ''}`).finally(fin);
      if (numero !== numeroRecherche) return; // une recherche plus récente est partie (ou effacée)
      encours.resultats = resultats;
    } catch (e) {
      afficherAlerte('La recherche a échoué : ' + e.message);
      return;
    }
  }
  afficherListe();
}

function effacerRecherche(afficher = true) {
  numeroRecherche++; // une recherche encore en cours sera ignorée
  clearTimeout(minuteurRecherche);
  el.recherche.value = '';
  recherche = { texte: '', titres: el.titresSeulement.checked, resultats: null, termes: [] };
  majTriRecherche(false);
  if (afficher) afficherListe();
}

/* ---------- Liens entre notes, note du jour, modèles, ouverture rapide ---------- */

/** Charge le texte de toutes les notes (au plus toutes les 10 s, sauf si forcer). */
function chargerContenus(forcer = false) {
  if (chargementContenus) return chargementContenus;
  if (contenus && !forcer && contenusCharges && Date.now() - contenusCharges < 10000) return Promise.resolve(contenus);
  chargementContenus = (async () => {
    const fin = penser('relier');
    try {
      contenus = await api('GET', '/api/contenus');
      contenusCharges = Date.now();
      reconstruireLiens(true);
      Atelier.majNavigation();
      return contenus;
    } finally {
      fin();
      chargementContenus = null;
    }
  })();
  return chargementContenus;
}

/** Recalcule liens, rétroliens et notes apparentées (après un court délai, sauf si maintenant). */
function reconstruireLiens(maintenant = false) {
  clearTimeout(minuteurLiens);
  if (!contenus) return;
  const faire = () => {
    Liens.construire(notes, contenus);
    Editeur.remplirIntegrees();
    afficherPanneauLiens();
  };
  if (maintenant) faire();
  else minuteurLiens = setTimeout(faire, 800);
}

/** La note qui porte ce titre (la plus récente s'il y en a plusieurs), d'après la liste. */
function resoudreTitre(cible) {
  const cle = Liens.cle(cible);
  let trouvee = null;
  for (const n of notes) {
    if (Liens.cle(n.titre) === cle && (!trouvee || (n.modifie || '') > (trouvee.modifie || ''))) trouvee = n;
  }
  return trouvee;
}

/** Titres proposés quand on tape [[ dans une note. */
function titresPourLien(requete) {
  const termes = normaliser(requete).split(/\s+/).filter(Boolean);
  const debut = normaliser(requete.trim());
  return notes
    .filter((n) => n.id !== noteActive?.id && n.titre && termes.every((t) => normaliser(n.titre).includes(t)))
    .sort((a, b) => (normaliser(b.titre).startsWith(debut) - normaliser(a.titre).startsWith(debut))
      || (b.modifie || '').localeCompare(a.modifie || ''))
    .slice(0, 8)
    .map((n) => ({ titre: n.titre, carnet: n.carnet }));
}

/** Contenu d'une note intégrée ![[ ]] : texte, null (absente) ou undefined (pas encore chargé). */
function contenuIntegre(titre) {
  if (!contenus) {
    chargerContenus().catch(() => {});
    return undefined;
  }
  const note = resoudreTitre(titre);
  if (!note) return null;
  return contenus[note.id] ?? undefined;
}

async function ouvrirNoteParId(id) {
  if (vue.type === 'corbeille') {
    vue = { type: 'toutes', valeur: null };
    afficherNavigation();
    afficherListe();
  }
  await ouvrirNote(id);
}

/** Clic sur un lien [[ ]] : ouvre la note, ou propose de la créer. */
async function ouvrirLien(cible) {
  const note = resoudreTitre(cible);
  if (note) {
    origineOuverture = 'lien';
    return ouvrirNoteParId(note.id);
  }
  const titre = cible.split('#')[0].trim();
  if (!titre) return;
  const ok = await confirmer({
    titre: 'Cette note n\'existe pas encore',
    texte: `Aucune note ne s'appelle « ${titre} ». La créer maintenant ?`,
    bouton: 'Créer la note',
    danger: false,
  });
  if (ok) await creerNote({ titre, carnet: noteActive?.carnet ?? '' });
}

/* --- Panneau sous la note : rétroliens, mentions non liées, notes apparentées --- */

function sectionLiens(cle, titre, elements, action, vide, aide) {
  const details = creer('details', 'liens-section');
  details.dataset.section = cle;
  details.open = sectionsLiensOuvertes.has(cle);
  const resume = creer('summary', null, `${titre} (${elements.length})`);
  if (aide) resume.title = aide;
  details.append(resume);
  if (!elements.length) {
    details.append(creer('p', 'liens-vide', vide));
    return details;
  }
  const liste = creer('ul', 'liens-liste');
  for (const e of elements) {
    const li = creer('li', 'liens-element');
    const ouvrir = creer('button', 'liens-titre', e.titre || 'Sans titre');
    ouvrir.type = 'button';
    ouvrir.dataset.ouvrir = e.id;
    li.append(ouvrir);
    if (e.contexte) li.append(creer('p', 'liens-contexte', e.contexte));
    if (action) {
      const bouton = creer('button', 'btn btn-secondaire btn-petit', 'Relier');
      bouton.type = 'button';
      bouton.dataset.relier = action;
      bouton.dataset.id = e.id;
      bouton.title = action === 'mention'
        ? `Transformer la mention en lien [[ ]] dans « ${e.titre} »`
        : `Ajouter un lien vers « ${e.titre} » à la fin de cette note`;
      li.append(bouton);
    }
    liste.append(li);
  }
  details.append(liste);
  return details;
}

function afficherPanneauLiens() {
  const n = noteActive;
  const panneau = el.panneauLiens;
  if (!n || n.dansCorbeille) {
    panneau.hidden = true;
    return;
  }
  panneau.hidden = false;
  if (!contenus || !Liens.etat.notes.has(n.id)) {
    panneau.replaceChildren(creer('p', 'liens-vide', 'Recherche des liens…'));
    return;
  }
  // Un titre avec [ ] | ou # ne peut pas servir de lien [[ ]] : pas de bouton « Relier » vers lui.
  const titreLiable = !/[[\]|#]/.test(n.titre);
  panneau.replaceChildren(
    Atelier.remarques(),
    murmure(),
    sectionLiens('retroliens', '∵ parce que', Liens.retroliens(n.id), null,
      'Aucune note ne mène à celle-ci. Tapez [[ dans une autre note pour en créer.', 'Les notes qui mènent à celle-ci (rétroliens)'),
    sectionLiens('suites', '∴ donc', Liens.suites(n.id), null,
      'Cette note ne mène encore à aucune autre. Tapez [[ pour relier une idée.', 'Les notes vers lesquelles celle-ci mène (ses liens [[ ]])'),
    sectionLiens('mentions', 'Mentions non liées', titreLiable ? Liens.mentionsNonLiees(n.id) : [], 'mention', 'Aucune autre note ne cite ce titre.'),
    sectionLiens('apparentees', 'Notes apparentées', Liens.apparentees(n.id).filter((a) => !/[[\]|#]/.test(a.titre)), 'apparentee',
      'Aucune note proche trouvée (calculé sur cet appareil, d\'après les mots en commun).'),
  );
}

/** « Relier » une mention : dans l'autre note, la mention devient [[Titre]]. */
async function relierMention(id) {
  const cible = noteActive;
  if (!cible) return;
  await enregistrerMaintenant();
  await fileSauvegarde;
  try {
    const autre = await api('GET', '/api/notes/' + encodeURIComponent(id));
    const position = Liens.trouverMention(autre.contenu, cible.titre);
    if (position < 0) {
      afficherAlerte(`La mention n'a pas été retrouvée dans « ${autre.titre} ».`);
      return;
    }
    const trouve = autre.contenu.substr(position, cible.titre.length);
    const lien = trouve === cible.titre ? `[[${cible.titre}]]` : `[[${cible.titre}|${trouve}]]`;
    const contenu = autre.contenu.slice(0, position) + lien + autre.contenu.slice(position + cible.titre.length);
    const resultat = await api('PUT', '/api/notes/' + encodeURIComponent(id), { contenu });
    remplacerResume({ ...resultat, contenu });
    reconstruireLiens(true);
    afficherListe();
    afficherAlerte(`« ${autre.titre} » pointe maintenant vers cette note.`, 'info');
  } catch (e) {
    afficherAlerte('Impossible de relier les notes : ' + e.message);
  }
}

/** « Relier » une note apparentée : ajoute [[Autre]] à la ligne « Voir aussi » en fin de note. */
function relierApparentee(id) {
  const autre = notes.find((n) => n.id === id);
  if (!autre || !noteActive) return;
  const lien = `[[${autre.titre}]]`;
  const lignes = Editeur.contenu().replace(/\s+$/, '').split('\n');
  const derniere = lignes[lignes.length - 1];
  if (/^Voir aussi\s?:/.test(derniere)) lignes[lignes.length - 1] = derniere + ', ' + lien;
  else lignes.push('', 'Voir aussi : ' + lien);
  const curseur = Editeur.positionCurseur();
  Editeur.remplacerContenu(lignes.join('\n').replace(/^\n+/, ''));
  const cible = curseur === null ? null : Editeur.plageA(curseur);
  if (cible) {
    el.zone.focus({ preventScroll: true });
    const selection = document.getSelection();
    selection.removeAllRanges();
    selection.addRange(cible.plage);
  }
}

/* --- La marge qui murmure : pendant qu'on écrit, les notes que le paragraphe rappelle --- */

let elementMurmure = null;
let minuteurMurmure = null;
const murmuresRelies = new Set(); // reliées depuis la marge, pour cette note

function murmure() {
  if (!elementMurmure) {
    elementMurmure = creer('div', 'murmure');
    elementMurmure.setAttribute('aria-live', 'polite');
    // Le clic ne doit pas sortir le curseur de la note.
    elementMurmure.addEventListener('mousedown', (e) => { if (e.target.closest('button')) e.preventDefault(); });
  }
  return elementMurmure;
}

function viderMurmure() {
  clearTimeout(minuteurMurmure);
  const boite = murmure();
  boite.classList.remove('visible');
  boite.dataset.cle = '';
  boite.replaceChildren();
}

function programmerMurmure() {
  clearTimeout(minuteurMurmure);
  minuteurMurmure = setTimeout(majMurmure, 1200);
}

function majMurmure() {
  const n = noteActive;
  if (!n || n.dansCorbeille || !contenus || !Liens.etat.vocabulaire?.index || Editeur.enModeSource()) return;
  const texte = Editeur.texteCourant();
  if (texte.trim().length < 40) return; // trop peu pour en juger : on laisse la marge comme elle est
  const exclure = new Set([n.id, ...Liens.relies(n.id), ...murmuresRelies]);
  for (const autre of Liens.etat.notes.values()) if (Liens.estModele(autre)) exclure.add(autre.id);
  // Déjà relié dans le texte en cours : pas la peine de le rappeler.
  for (const l of Liens.extraire(texte)) {
    const id = Liens.resoudre(l.cible);
    if (id) exclure.add(id);
  }
  const trouvees = Liens.proches(texte, { exclure, max: 2 }).filter((t) => !/[[\]|#]/.test(t.titre));
  const boite = murmure();
  const cle = trouvees.map((t) => t.id).join(',');
  if (cle === boite.dataset.cle) return;
  boite.dataset.cle = cle;
  if (!trouvees.length) {
    boite.classList.remove('visible');
    return;
  }
  boite.replaceChildren(...trouvees.map((t) => {
    const ligne = creer('p', 'murmure-ligne');
    const ouvrir = creer('button', 'murmure-titre', t.titre || 'Sans titre');
    ouvrir.type = 'button';
    ouvrir.dataset.ouvrir = t.id;
    ouvrir.title = 'Ouvrir cette note';
    const relier = creer('button', 'murmure-relier', 'relier');
    relier.type = 'button';
    relier.dataset.relier = 'murmure';
    relier.dataset.id = t.id;
    relier.title = `Ajouter un lien vers « ${t.titre} » à la fin de cette note`;
    ligne.append(creer('span', 'murmure-donc', '∴ ça rappelle '), ouvrir, ' ', relier);
    return ligne;
  }));
  boite.classList.remove('visible');
  requestAnimationFrame(() => boite.classList.add('visible'));
}

/** Après un changement de titre : proposer de mettre à jour les liens [[ancien titre]]. */
async function proposerMajLiens(note, ancien) {
  try {
    await chargerContenus(true);
  } catch {
    return;
  }
  // Une autre note porte encore l'ancien titre : les liens vont désormais vers elle.
  if (notes.some((n) => n.id !== note.id && Liens.cle(n.titre) === Liens.cle(ancien))) return;
  if (/[[\]|]/.test(note.titre)) return;
  const sources = Object.entries(contenus)
    .filter(([id, texte]) => id !== note.id && Liens.extraire(texte).some((l) => Liens.cle(l.cible) === Liens.cle(ancien)))
    .map(([id]) => id);
  if (!sources.length) return;
  const n = sources.length;
  const ok = await confirmer({
    titre: 'Mettre à jour les liens ?',
    texte: `${n} note${n > 1 ? 's pointent' : ' pointe'} vers « ${ancien} ». Les faire pointer vers « ${note.titre} » ?`,
    bouton: 'Mettre à jour',
    danger: false,
  });
  if (!ok) return;
  let faits = 0;
  for (const id of sources) {
    try {
      const autre = await api('GET', '/api/notes/' + encodeURIComponent(id));
      const contenu = Liens.renommerLiens(autre.contenu, ancien, note.titre);
      if (contenu === autre.contenu) continue;
      const resultat = await api('PUT', '/api/notes/' + encodeURIComponent(id), { contenu });
      remplacerResume({ ...resultat, contenu });
      faits++;
    } catch (e) {
      afficherAlerte('Un lien n\'a pas pu être mis à jour : ' + e.message);
    }
  }
  reconstruireLiens(true);
  afficherListe();
  if (faits) afficherAlerte(`${faits} note${faits > 1 ? 's' : ''} mise${faits > 1 ? 's' : ''} à jour.`, 'info');
}

el.panneauLiens.addEventListener('click', (e) => {
  const ouvrir = e.target.closest('[data-ouvrir]');
  if (ouvrir) {
    origineOuverture = 'lien';
    return ouvrirNoteParId(ouvrir.dataset.ouvrir);
  }
  const relier = e.target.closest('[data-relier]');
  if (!relier) return;
  if (relier.dataset.relier === 'murmure') {
    murmuresRelies.add(relier.dataset.id);
    relierApparentee(relier.dataset.id);
    viderMurmure();
    return;
  }
  if (relier.dataset.relier === 'mention') relierMention(relier.dataset.id);
  else relierApparentee(relier.dataset.id);
});
el.panneauLiens.addEventListener('toggle', (e) => {
  const cle = e.target.dataset?.section;
  if (!cle) return;
  if (e.target.open) sectionsLiensOuvertes.add(cle); else sectionsLiensOuvertes.delete(cle);
  localStorage.setItem(CLE_LIENS_OUVERTS, JSON.stringify([...sectionsLiensOuvertes]));
}, true);

/* --- Note du jour et modèles --- */

function dateDuJour() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const formatJourLong = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

/** Remplace {{date}}, {{date-longue}}, {{heure}} et {{titre}} dans le texte d'un modèle. */
function remplirVariables(texte, titre) {
  const maintenant = new Date();
  const valeurs = { date: dateDuJour(), 'date-longue': formatJourLong.format(maintenant), heure: formatHeure.format(maintenant), titre };
  return (texte || '').replace(/\{\{\s*(date-longue|date|heure|titre)\s*\}\}/gi, (m, nom) => valeurs[nom.toLowerCase()]);
}

function modeles() {
  return notes.filter((n) => Liens.cle(n.carnet) === Liens.cle(CARNET_MODELES)).sort((a, b) => comparerTextes(a.titre, b.titre));
}

/** Crée le carnet s'il n'existe pas (rangé dans la pile donnée si elle existe). Renvoie son nom. */
async function assurerCarnet(nom, pile) {
  const existant = carnetsServeur.find((c) => Liens.cle(c) === Liens.cle(nom));
  if (existant) return existant;
  const pileExistante = pile && piles.find((p) => Liens.cle(p.nom) === Liens.cle(pile))?.nom;
  const cree = await api('POST', '/api/carnets', { nom, pile: pileExistante || undefined });
  const carnets = await api('GET', '/api/carnets');
  carnetsServeur = carnets.carnets.map((c) => c.nom);
  piles = carnets.piles || [];
  return cree.nom;
}

/** Ouvre la note d'aujourd'hui (titre AAAA-MM-JJ, carnet « Journal »), ou la crée. */
async function noteDuJour() {
  fermerNavigation();
  await enregistrerMaintenant();
  const titre = dateDuJour();
  const existantes = notes.filter((n) => n.titre === titre)
    .sort((a, b) => (Liens.cle(b.carnet) === Liens.cle(CARNET_JOURNAL)) - (Liens.cle(a.carnet) === Liens.cle(CARNET_JOURNAL)));
  if (existantes.length) return ouvrirNoteParId(existantes[0].id);
  try {
    const carnet = await assurerCarnet(CARNET_JOURNAL, PILE_JOURNAL);
    const modele = modeles().find((m) => Liens.cle(m.titre) === 'note du jour');
    let contenu = '';
    let tags = [];
    if (modele) {
      const complet = await api('GET', '/api/notes/' + encodeURIComponent(modele.id));
      contenu = remplirVariables(complet.contenu, titre);
      tags = complet.tags || [];
    }
    await creerNote({ titre, contenu, tags, carnet });
  } catch (e) {
    afficherAlerte('Impossible de créer la note du jour : ' + e.message);
  }
}

const MODELE_EXEMPLE = `## {{date-longue}}

### À faire
- [ ] Première tâche

### Notes

`;

async function choisirModele() {
  fermerNavigation();
  if (modeles().length) return ouvrirRapide('modele');
  const ok = await confirmer({
    titre: 'Aucun modèle pour le moment',
    texte: `Les modèles sont les notes du carnet « ${CARNET_MODELES} ». Créer ce carnet avec un premier modèle, « Note du jour » (utilisé aussi par le bouton Note du jour) ?`,
    bouton: 'Créer le modèle',
    danger: false,
  });
  if (!ok) return;
  try {
    const carnet = await assurerCarnet(CARNET_MODELES);
    await creerNote({ titre: 'Note du jour', contenu: MODELE_EXEMPLE, carnet });
    afficherAlerte('Modèle créé : modifiez-le à votre goût. {{date}}, {{date-longue}}, {{heure}} et {{titre}} sont remplacés à la création.', 'info');
  } catch (e) {
    afficherAlerte('Impossible de créer le modèle : ' + e.message);
  }
}

async function creerDepuisModele(id) {
  try {
    const modele = await api('GET', '/api/notes/' + encodeURIComponent(id));
    const titre = /\{\{/.test(modele.titre) ? remplirVariables(modele.titre, '') : '';
    // La nouvelle note ne va pas dans le carnet des modèles.
    const imposees = { titre, contenu: remplirVariables(modele.contenu, titre), tags: modele.tags || [] };
    if (vue.type === 'carnet' && Liens.cle(vue.valeur) === Liens.cle(CARNET_MODELES)) imposees.carnet = '';
    await creerNote(imposees);
  } catch (e) {
    afficherAlerte('Impossible d\'utiliser ce modèle : ' + e.message);
  }
}

/* --- Palette (Cmd + K) : chercher, ouvrir une note, lancer une commande ; et choix d'un modèle --- */

let ouverture = { mode: 'palette', elements: [], choix: 0, texte: [], requete: '' };
let minuteurPalette = null;
let numeroPalette = 0;

function ouvrirRapide(mode = 'palette') {
  if (el.dialogueOuvrir.open) return;
  ouverture = { mode, elements: [], choix: 0, texte: [], requete: '' };
  el.ouvrirTitre.textContent = mode === 'modele' ? 'Nouvelle note depuis un modèle' : 'Chercher ou aller à';
  el.ouvrirRecherche.placeholder = mode === 'modele' ? 'Nom du modèle…' : 'Chercher une note ou une commande…';
  el.ouvrirRecherche.value = '';
  majOuverture();
  el.dialogueOuvrir.showModal();
  el.ouvrirRecherche.focus();
  // La recherche par idée a besoin du texte des notes.
  if (!contenus) chargerContenus().then(() => { if (el.dialogueOuvrir.open && ouverture.requete) majOuverture(); }).catch(() => {});
}

const NOMS_THEMES = { auto: 'automatique', clair: 'clair', sombre: 'sombre' };

/** Les commandes de la palette (celles d'une note seulement si une note est ouverte). */
function commandesPalette() {
  const n = noteActive && !noteActive.dansCorbeille ? noteActive : null;
  const suivant = THEMES[(THEMES.indexOf(theme) + 1) % THEMES.length];
  return [
    { cle: 'nouvelle', libelle: 'Nouvelle note', icone: 'i-plume', mots: 'creer ecrire' },
    { cle: 'jour', libelle: 'Note du jour', icone: 'i-soleil', raccourci: '⌘⇧J', mots: 'journal aujourd hui date' },
    { cle: 'revue', libelle: 'Revue de la semaine', icone: 'i-soleil', mots: 'recapitulatif resume bilan semaine dernieres notes' },
    { cle: 'modele', libelle: 'Nouvelle note depuis un modèle…', icone: 'i-plume' },
    Editeur.dicteeIntegree() && (Editeur.modeleVoix() === 'precis'
      ? { cle: 'voix-rapide', libelle: 'Dictée : modèle rapide (77 Mo)', icone: 'i-micro', mots: 'voix whisper vitesse leger' }
      : { cle: 'voix-precis', libelle: 'Dictée : modèle précis (249 Mo, plus lent)', icone: 'i-micro', mots: 'voix whisper qualite precision' }),
    { cle: 'joindre', libelle: n ? 'Joindre une photo ou un fichier…' : 'Nouvelle note depuis une photo ou un fichier…', icone: 'i-trombone', mots: 'piece jointe image pdf photo document fichier ajouter' },
    { cle: 'graphe', libelle: 'Graphe des idées', icone: 'i-graphe', mots: 'carte liens connexions reseau' },
    n && { cle: 'graphe-local', libelle: 'Graphe de cette note', icone: 'i-graphe' },
    { cle: 'carnets', libelle: volets.carnets ? 'Ranger les carnets' : 'Afficher les carnets', icone: 'i-carnets', raccourci: '⌘1' },
    { cle: 'liste', libelle: volets.liste ? 'Ranger la liste des notes' : 'Afficher la liste des notes', icone: 'i-liste', raccourci: '⌘2' },
    { cle: 'raccourcis', libelle: 'Raccourcis', icone: 'i-etoile' },
    n && { cle: 'epingle', libelle: n.epingle ? 'Retirer cette note des raccourcis' : 'Ajouter cette note aux raccourcis', icone: 'i-etoile' },
    n && { cle: 'info', libelle: 'Carnet, tags et dates de cette note', icone: 'i-info' },
    n && { cle: 'source', libelle: Editeur.enModeSource() ? 'Revenir à la note mise en forme' : 'Voir le Markdown de cette note', icone: 'i-code', raccourci: '⌘E' },
    { cle: 'theme', libelle: `Thème : passer en ${NOMS_THEMES[suivant]}`, icone: 'i-theme', mots: 'theme clair sombre nuit jour apparence couleurs' },
    { cle: 'accueil', libelle: "Page d'accueil", icone: 'i-plume' },
    { cle: 'corbeille', libelle: 'Corbeille', icone: 'i-corbeille', mots: 'supprimees restaurer' },
    ...Atelier.commandes(n),
  ].filter(Boolean).map((c) => ({ type: 'commande', groupe: 'Commandes', ...c }));
}

function majOuverture() {
  const brut = el.ouvrirRecherche.value.trim();
  const termes = normaliser(brut).split(/\s+/).filter(Boolean);
  const debut = normaliser(brut);
  ouverture.requete = brut;
  const parTitre = (liste) => liste
    .filter((n) => termes.every((t) => normaliser(n.titre).includes(t)))
    .sort((a, b) => (normaliser(b.titre).startsWith(debut) - normaliser(a.titre).startsWith(debut))
      || (b.modifie || '').localeCompare(a.modifie || ''));
  const versElement = (groupe) => (n) => ({ type: 'note', groupe, id: n.id, titre: n.titre, carnet: n.carnet });

  let elements = [];
  if (ouverture.mode === 'modele') {
    elements = parTitre(modeles()).slice(0, 30).map(versElement(null));
  } else if (!termes.length) {
    const recentes = [...notes].sort((a, b) => (b.modifie || '').localeCompare(a.modifie || '')).slice(0, 5);
    elements = [...recentes.map(versElement('Récemment')), ...commandesPalette()];
  } else {
    const titres = parTitre(notes).slice(0, 8).map(versElement('Notes'));
    const dejaLa = new Set(titres.map((e) => e.id));
    const textes = ouverture.texte.filter((r) => !dejaLa.has(r.id)).slice(0, 6)
      .map((r) => ({ type: 'texte', groupe: 'Dans le texte', id: r.id, titre: r.titre, carnet: r.carnet, extrait: r.extrait }));
    const commandes = commandesPalette().filter((c) => termes.every((t) => normaliser(c.libelle + ' ' + (c.mots || '')).includes(t)));
    elements = [...titres, ...commandes, ...textes, ...notesParIdee(brut, new Set([...dejaLa, ...textes.map((r) => r.id)]))];
    if (!notes.some((n) => normaliser(n.titre).trim() === debut)) elements.push({ type: 'nouvelle', groupe: 'Aller plus loin', titre: brut });
    elements.push({ type: 'chercher', groupe: 'Aller plus loin', titre: brut });
  }
  ouverture.elements = elements;
  ouverture.choix = 0;
  dessinerOuverture();
}

/**
 * Recherche par idée : une phrase (« l'idée où je disais que… ») trouve les notes qui partagent
 * ses mots rares, même sans tous les mots ni dans le même ordre. Calculé dans le navigateur.
 */
function notesParIdee(phrase, exclure) {
  if (ouverture.mode !== 'palette' || !contenus) return [];
  const motsCles = Liens.motsUtiles(phrase);
  if (motsCles.length < 2) return [];
  return Liens.proches(phrase, { exclure, max: 5, seuil: 0.08 }).map((p) => {
    const n = notes.find((x) => x.id === p.id);
    return n && { type: 'texte', groupe: 'Par idée', id: n.id, titre: n.titre, carnet: n.carnet,
      extrait: phraseQuiParle(contenus[n.id] || '', motsCles), termes: motsCles };
  }).filter(Boolean);
}

/** La phrase de la note qui contient le plus de ces mots. */
function phraseQuiParle(texte, motsCles) {
  const cles = new Set(motsCles);
  let meilleure = '';
  let score = 0;
  const propre = texte.replace(/```[\s\S]*?```/g, ' ').replace(/!?\[\[([^\]|]*)\|?([^\]]*)\]\]/g, (m, a, b) => b || a);
  for (const brute of propre.split(/\n+|(?<=[.!?…])\s+/)) {
    const p = brute.replace(/^[\s>#*+\-\d.)[\]xX]+/, '').replace(/[*_`|]/g, '').trim();
    if (p.length < 12) continue;
    const n = Liens.motsUtiles(p).filter((m) => cles.has(m)).length;
    if (n > score) {
      score = n;
      meilleure = p;
    }
  }
  return meilleure.length > 170 ? meilleure.slice(0, 167).replace(/\s+\S*$/, '') + '…' : meilleure;
}

/** Recherche dans le texte des notes, un peu après la frappe ; les titres s'affichent tout de suite. */
function programmerTextePalette() {
  clearTimeout(minuteurPalette);
  const requete = el.ouvrirRecherche.value.trim();
  const numero = ++numeroPalette;
  if (ouverture.mode !== 'palette' || normaliser(requete).length < 2) return;
  minuteurPalette = setTimeout(async () => {
    try {
      const resultats = await api('GET', `/api/recherche?q=${encodeURIComponent(requete)}`).finally(penser('chercher'));
      if (numero !== numeroPalette || !el.dialogueOuvrir.open) return;
      const choix = ouverture.choix;
      ouverture.texte = resultats;
      majOuverture();
      ouverture.choix = Math.min(choix, ouverture.elements.length - 1);
      dessinerOuverture();
    } catch { /* la recherche dans le texte est un plus : les titres restent */ }
  }, 180);
}

function icone(nom) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('class', 'ic');
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS(ns, 'use');
  use.setAttribute('href', '#' + nom);
  svg.append(use);
  return svg;
}

function dessinerOuverture() {
  const { elements, choix } = ouverture;
  if (!elements.length) {
    el.ouvrirListe.replaceChildren(creer('li', 'ouvrir-vide', ouverture.mode === 'modele' ? 'Aucun modèle ne correspond.' : 'Rien ne correspond.'));
    el.ouvrirRecherche.removeAttribute('aria-activedescendant');
    return;
  }
  const termes = normaliser(ouverture.requete).split(/\s+/).filter(Boolean);
  const lignes = [];
  let groupe = null;
  elements.forEach((e, i) => {
    if (e.groupe && e.groupe !== groupe) {
      groupe = e.groupe;
      const titreGroupe = creer('li', 'ouvrir-groupe', groupe);
      titreGroupe.setAttribute('role', 'presentation');
      lignes.push(titreGroupe);
    }
    const classes = ['ouvrir-element'];
    if (i === choix) classes.push('choisi');
    if (e.type === 'commande') classes.push('ouvrir-commande');
    if (e.type === 'nouvelle' || e.type === 'chercher') classes.push('ouvrir-nouvelle');
    const li = creer('li', classes.join(' '));
    li.id = 'palette-' + i;
    li.setAttribute('role', 'option');
    li.setAttribute('aria-selected', String(i === choix));
    li.dataset.index = i;
    if (e.type === 'commande') li.append(icone(e.icone));
    else if (e.type === 'nouvelle') li.append(icone('i-plus'));
    else if (e.type === 'chercher') li.append(icone('i-chercher'));
    const corps = creer('span', 'ouvrir-element-corps');
    const titre = creer('span', 'ouvrir-element-titre');
    if (e.type === 'nouvelle') titre.textContent = `Créer la note « ${e.titre} »`;
    else if (e.type === 'chercher') titre.textContent = `Chercher « ${e.titre} » dans toutes les notes`;
    else if (e.type === 'commande') titre.textContent = e.libelle;
    else texteSurligne(titre, e.titre || 'Sans titre', e.termes || termes);
    corps.append(titre);
    if (e.type === 'texte' && e.extrait) {
      const extrait = creer('span', 'ouvrir-extrait');
      texteSurligne(extrait, e.extrait, e.termes || termes);
      corps.append(extrait);
    }
    li.append(corps);
    const aDroite = e.raccourci || ((e.type === 'note' || e.type === 'texte') ? e.carnet : '');
    if (aDroite) li.append(creer('small', null, aDroite));
    lignes.push(li);
  });
  el.ouvrirListe.replaceChildren(...lignes);
  el.ouvrirRecherche.setAttribute('aria-activedescendant', 'palette-' + choix);
  el.ouvrirListe.querySelector('.choisi')?.scrollIntoView({ block: 'nearest' });
}

/** Met la recherche de la liste sur ce texte, dans toutes les notes (mots surlignés dans la note ouverte). */
async function chercherPartout(texte, montrerListe = true) {
  if (vue.type !== 'toutes') {
    vue = { type: 'toutes', valeur: null };
    filtreTag = '';
    afficherNavigation();
  }
  el.recherche.value = texte;
  el.titresSeulement.checked = false;
  await lancerRecherche();
  if (montrerListe) {
    basculerVolet('liste', true);
    el.listeNotes.querySelector('.note-item')?.focus();
  }
}

async function validerOuverture(index) {
  const choix = ouverture.elements[index];
  if (!choix) return;
  const requete = ouverture.requete;
  el.dialogueOuvrir.close();
  if (ouverture.mode === 'modele') {
    fermerNavigation();
    return creerDepuisModele(choix.id);
  }
  switch (choix.type) {
    case 'nouvelle': return creerNote({ titre: choix.titre });
    case 'chercher': return chercherPartout(requete);
    case 'texte':
      await chercherPartout(requete, false);
      return ouvrirNoteParId(choix.id);
    case 'commande': return executerCommande(choix.cle);
    default: return ouvrirNoteParId(choix.id);
  }
}

function executerCommande(cle) {
  switch (cle) {
    case 'nouvelle': return creerNote();
    case 'jour': return noteDuJour();
    case 'revue': return ouvrirRevue();
    case 'joindre': return el.btnJoindre.click();
    case 'voix-precis':
    case 'voix-rapide': {
      const modele = cle === 'voix-precis' ? 'precis' : 'rapide';
      Editeur.choisirModeleVoix(modele);
      afficherAlerte(modele === 'precis'
        ? 'La dictée utilisera le modèle précis : plus juste, plus lent. Il se télécharge (249 Mo) à la prochaine dictée.'
        : 'La dictée utilisera le modèle rapide.', 'info');
      return;
    }
    case 'modele': return choisirModele();
    case 'graphe': return ouvrirGraphe();
    case 'graphe-local': return noteActive && ouvrirGraphe(noteActive.id);
    case 'carnets': return basculerVolet('carnets');
    case 'liste': return basculerVolet('liste');
    case 'raccourcis': return choisirVue('raccourcis');
    case 'corbeille': return choisirVue('corbeille');
    case 'epingle': return basculerEpingle();
    case 'info': return basculerInfo(true);
    case 'source': return basculerSource();
    case 'theme': return changerTheme();
    case 'accueil': return allerAccueil();
    case 'supprimer': return supprimerNoteActive();
    default: return Atelier.executer(cle) ?? null;
  }
}

el.ouvrirRecherche.addEventListener('input', () => {
  ouverture.texte = [];
  majOuverture();
  programmerTextePalette();
});
el.ouvrirRecherche.addEventListener('keydown', (e) => {
  const n = ouverture.elements.length;
  if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && n) {
    e.preventDefault();
    ouverture.choix = (ouverture.choix + (e.key === 'ArrowDown' ? 1 : n - 1)) % n;
    dessinerOuverture();
  } else if (e.key === 'Enter' && !e.isComposing) {
    e.preventDefault();
    validerOuverture(ouverture.choix);
  }
});
el.ouvrirListe.addEventListener('click', (e) => {
  const li = e.target.closest('[data-index]');
  if (li) validerOuverture(Number(li.dataset.index));
});
el.dialogueOuvrir.addEventListener('click', (e) => {
  if (e.target === el.dialogueOuvrir) el.dialogueOuvrir.close(); // clic à côté de la fenêtre
});

/* ---------- Graphe ---------- */

let grapheCentre = null;   // id de la note du graphe local, ou null pour le graphe global
let couleursPiles = new Map();

function couleurNoeud(noeud) {
  const pile = pileDuCarnet(noeud.carnet);
  return couleursPiles.get(pile ? pile.nom : '') || '#9ca3af';
}

async function ouvrirGraphe(centre = null) {
  const fin = penser('deduire');
  try {
    await ouvrirGrapheSansAttente(centre);
  } finally {
    fin();
  }
}

async function ouvrirGrapheSansAttente(centre) {
  Atelier.fermerTaches();
  fermerVolets();
  basculerInfo(false);
  await enregistrerMaintenant();
  grapheCentre = centre;
  el.page.hidden = true;
  el.vueGraphe.hidden = false;
  document.body.classList.add('graphe-ouvert');
  el.grapheFiltre.hidden = !!centre;
  if (!centre) {
    const options = [new Option('Toutes les notes', '')];
    const groupePiles = document.createElement('optgroup');
    groupePiles.label = 'Piles';
    groupePiles.append(...piles.map((p) => new Option(p.nom, 'pile:' + p.nom)));
    const groupeCarnets = document.createElement('optgroup');
    groupeCarnets.label = 'Carnets';
    groupeCarnets.append(...compterCarnets().liste.filter((c) => c.nombre).map((c) => new Option(c.nom, 'carnet:' + c.nom)));
    options.push(groupePiles, groupeCarnets);
    const branches = tagsAPlat();
    if (branches.length) {
      const groupeTags = document.createElement('optgroup');
      groupeTags.label = 'Tags';
      groupeTags.append(...branches.map(({ noeud }) => new Option('#' + noeud.chemin, 'tag:' + noeud.chemin)));
      options.push(groupeTags);
    }
    const valeur = el.grapheFiltre.value;
    el.grapheFiltre.replaceChildren(...options);
    el.grapheFiltre.value = [...el.grapheFiltre.options].some((o) => o.value === valeur) ? valeur : '';
  }
  el.grapheInfo.textContent = 'Chargement des notes…';
  el.grapheFermer.focus();
  try {
    await chargerContenus();
  } catch (e) {
    el.grapheInfo.textContent = 'Impossible de charger les notes : ' + e.message;
    return;
  }
  dessinerGraphe();
}

function dessinerGraphe() {
  if (el.vueGraphe.hidden) return;
  const donnees = Liens.graphe({
    apparentees: el.grapheApparentees.checked,
    modeles: el.grapheModeles.checked,
    centre: grapheCentre,
    profondeur: 2,
  });
  let { noeuds, aretes } = donnees;
  const filtre = grapheCentre ? '' : el.grapheFiltre.value;
  if (filtre) {
    const [type, valeur] = [filtre.slice(0, filtre.indexOf(':')), filtre.slice(filtre.indexOf(':') + 1)];
    const garder = (n) => {
      if (type === 'pile') return pileDuCarnet(n.carnet)?.nom === valeur;
      if (type === 'carnet') return n.carnet === valeur;
      return (n.tags || []).some((t) => tagCorrespond(t, valeur));
    };
    noeuds = noeuds.filter(garder);
  }
  let ids = new Set(noeuds.map((n) => n.id));
  aretes = aretes.filter((e) => ids.has(e.a) && ids.has(e.b));
  const degre = new Map();
  for (const e of aretes) {
    degre.set(e.a, (degre.get(e.a) || 0) + 1);
    degre.set(e.b, (degre.get(e.b) || 0) + 1);
  }
  if (el.grapheIsolees.checked) noeuds = noeuds.filter((n) => degre.get(n.id) || n.id === grapheCentre);
  noeuds = noeuds.map((n) => ({ ...n, liens: degre.get(n.id) || 0 }));

  // Une couleur par pile (variables CSS --graphe-1 à --graphe-8, autre couleur hors pile).
  const style = getComputedStyle(el.vueGraphe);
  couleursPiles = new Map(piles.map((p, i) => [p.nom, style.getPropertyValue(`--graphe-${(i % 8) + 1}`).trim()]));
  couleursPiles.set('', style.getPropertyValue('--graphe-autre').trim());
  const presentes = new Set(noeuds.map((n) => pileDuCarnet(n.carnet)?.nom || ''));
  el.grapheLegende.replaceChildren(...[...piles.map((p) => p.nom), ''].filter((nom) => presentes.has(nom)).map((nom) => {
    const li = creer('li');
    const pastille = creer('span', 'graphe-pastille');
    pastille.style.background = couleursPiles.get(nom);
    li.append(pastille, nom || 'Hors pile');
    return li;
  }));

  const centre = grapheCentre && notes.find((n) => n.id === grapheCentre);
  el.grapheTitre.textContent = centre ? `Graphe de « ${centre.titre || 'Sans titre'} »` : 'Graphe des notes';
  const liens = aretes.filter((e) => e.type === 'lien').length;
  const proches = aretes.length - liens;
  el.grapheInfo.textContent = `${noeuds.length} note${noeuds.length > 1 ? 's' : ''} · ${liens} lien${liens > 1 ? 's' : ''} [[ ]]`
    + (el.grapheApparentees.checked ? ` · ${proches} rapprochement${proches > 1 ? 's' : ''} (pointillés)` : '');
  const resumes = new Map(notes.map((n) => [n.id, n]));
  const OPACITES = [1, 0.85, 0.7, 0.55];
  Graphe.afficher(el.grapheCanvas, { noeuds, aretes }, {
    couleur: couleurNoeud,
    opacite: (noeud) => OPACITES[resumes.has(noeud.id) ? patine(resumes.get(noeud.id)) : 0],
    centre: grapheCentre,
    groupe: (noeud) => noeud.carnet || '',
    nomGroupe: (cle) => cle || 'Sans carnet',
    surSelection: afficherCarteGraphe,
    zoneLibre: () => {
      const cadre = el.grapheCanvas.getBoundingClientRect();
      const entete = el.vueGraphe.querySelector('.graphe-entete').getBoundingClientRect();
      const bas = Math.min(el.grapheInfo.getBoundingClientRect().top, el.grapheLegende.getBoundingClientRect().top || Infinity);
      return {
        haut: Math.max(0, entete.bottom - cadre.top + 6),
        bas: Math.min(cadre.height, (Number.isFinite(bas) && bas > cadre.top ? bas - cadre.top : cadre.height) - 6),
      };
    },
    surClic: ouvrirDepuisGraphe,
  });
  afficherCarteGraphe(null);
}

async function ouvrirDepuisGraphe(id) {
  fermerGraphe();
  await ouvrirNoteParId(id);
}

/** La petite carte de la note mise en lumière dans le graphe (texte seulement, textContent). */
function afficherCarteGraphe(noeud, entourage) {
  const carte = el.grapheCarte;
  if (!noeud) {
    carte.hidden = true;
    return;
  }
  const pile = pileDuCarnet(noeud.carnet);
  const lieu = creer('p', 'graphe-carte-lieu');
  const point = creer('span', 'graphe-pastille');
  point.style.background = couleurNoeud(noeud);
  lieu.append(point, [noeud.carnet || 'Sans carnet', pile?.nom].filter(Boolean).join(' · '));
  const titre = creer('h3', 'graphe-carte-titre');
  titre.textContent = noeud.titre || 'Sans titre';
  const resume = notes.find((n) => n.id === noeud.id);
  const extrait = creer('p', 'graphe-carte-extrait');
  extrait.textContent = resume?.extrait || '';
  extrait.hidden = !extrait.textContent;
  const liens = creer('p', 'graphe-carte-liens');
  const morceaux = [`∵ ${entourage.entrants}`, `∴ ${entourage.sortants}`];
  if (entourage.proches) morceaux.push(`${entourage.proches} apparentée${entourage.proches > 1 ? 's' : ''}`);
  liens.textContent = morceaux.join('   ·   ');
  liens.title = '∵ notes qui mènent à elle · ∴ notes vers lesquelles elle mène';
  const actions = creer('div', 'graphe-carte-actions');
  const ouvrir = creer('button', 'graphe-carte-ouvrir');
  ouvrir.type = 'button';
  ouvrir.textContent = 'Ouvrir la note';
  ouvrir.addEventListener('click', () => ouvrirDepuisGraphe(noeud.id));
  actions.append(ouvrir);
  if (grapheCentre !== noeud.id) {
    const autour = creer('button', 'graphe-carte-autour');
    autour.type = 'button';
    autour.textContent = 'Autour d\u2019elle';
    autour.title = 'Le graphe de cette note et de ses voisines';
    autour.addEventListener('click', () => ouvrirGraphe(noeud.id));
    actions.append(autour);
  }
  carte.replaceChildren(lieu, titre, extrait, liens, actions);
  carte.hidden = false;
}

function fermerGraphe() {
  Graphe.arreter();
  el.grapheCarte.hidden = true;
  el.vueGraphe.hidden = true;
  el.page.hidden = false;
  document.body.classList.remove('graphe-ouvert');
}

el.grapheFermer.addEventListener('click', fermerGraphe);
for (const champ of [el.grapheFiltre, el.grapheApparentees, el.grapheIsolees, el.grapheModeles]) {
  champ.addEventListener('change', dessinerGraphe);
}
el.vueGraphe.addEventListener('click', (e) => {
  const zoom = e.target.closest('[data-zoom]');
  if (zoom) Graphe.zoom(Number(zoom.dataset.zoom));
});
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
  if (theme === 'auto') appliquerTheme();
});

/* ---------- Reprise des notes de l'ancienne version ---------- */

async function migrerStockageLocal() {
  let anciennes;
  try {
    anciennes = JSON.parse(localStorage.getItem(ANCIENNE_CLE_STOCKAGE));
  } catch {
    return 0;
  }
  if (!Array.isArray(anciennes) || anciennes.length === 0) return 0;
  const total = anciennes.length;
  const iso = (t) => new Date(t || Date.now()).toISOString().replace(/\.\d+Z$/, 'Z');
  while (anciennes.length) {
    const n = anciennes[0];
    await api('POST', '/api/notes', {
      titre: n.titre || '', contenu: n.contenu || '', carnet: '', tags: [],
      cree: iso(n.creeLe), modifie: iso(n.modifieLe),
    });
    anciennes.shift();
    // On retire chaque note dès qu'elle est enregistrée : pas de doublon si on recommence.
    localStorage.setItem(ANCIENNE_CLE_STOCKAGE, JSON.stringify(anciennes));
  }
  localStorage.removeItem(ANCIENNE_CLE_STOCKAGE);
  return total;
}

/* ---------- Événements ---------- */

Editeur.initialiser(
  {
    zone: el.zone, source: el.source, barre: el.barreOutils, outilBloc: null, champFichier: el.fichier, blocs: el.barreBlocs,
    btnDicter: el.btnDicter, dictee: el.dictee, dicteeTexte: el.dicteeTexte, dicteeArreter: el.dicteeArreter,
  },
  {
    surChangement: () => {
      programmerSauvegarde();
      programmerMurmure();
      programmerSuite();
      noterFrappe();
    },
    prefixe: () => (el.carnet.value ? '../' : ''),
    televerser,
    alerte: afficherAlerte,
    corrigerDictee: (texte) => Atelier.corrigerDictee(texte),
    surDictee: () => Atelier.nommerNoteVocale(),
    demanderGeste: (reprendre) => afficherProposition('Touchez « Parler » pour lancer la dictée.', [
      { libelle: 'Parler', faire: reprendre },
    ], 30000),
    accordModele: (taille) => new Promise((resoudre) => {
      let repondu = false;
      const repondre = (oui) => { if (!repondu) { repondu = true; resoudre(oui); } };
      afficherProposition(`La dictée télécharge son modèle (${taille}), une seule fois. Votre voix restera sur cet appareil.`, [
        { libelle: 'Télécharger', faire: () => repondre(true) },
        { libelle: 'Plus tard', faire: () => repondre(false) },
      ], 20000);
      setTimeout(() => repondre(false), 20500);
    }),
    demanderLien: () => saisir({ titre: 'Insérer un lien', libelle: 'Adresse du lien', valeur: 'https://', bouton: 'Insérer' }),
    titres: titresPourLien,
    ouvrirLien,
    integrer: contenuIntegre,
  },
);

el.btnNouvelle.addEventListener('click', () => {
  fermerNavigation();
  creerNote();
});
el.btnNouvelleOptions.addEventListener('click', (e) => {
  e.stopPropagation();
  ouvrirMenu(el.btnNouvelleOptions, 'nouvelle', null);
});
el.btnGrapheLocal.addEventListener('click', () => noteActive && ouvrirGraphe(noteActive.id));

/* --- Barre du haut, volets --- */
el.btnPalette.addEventListener('click', () => ouvrirRapide());
el.btnVoletCarnets.addEventListener('click', () => basculerVolet('carnets'));
el.btnVoletListe.addEventListener('click', () => basculerVolet('liste'));
el.btnFermerNavigation.addEventListener('click', () => basculerVolet('carnets', false));
el.btnFermerListe.addEventListener('click', () => basculerVolet('liste', false));
el.btnEpinglerVolet.addEventListener('click', () => {
  volets.epingle = !volets.epingle;
  majVolets();
});
el.voile.addEventListener('click', fermerVolets);
el.btnMarque.addEventListener('click', allerAccueil);
petitEcran.addEventListener('change', () => {
  if (petitEcran.matches) fermerVolets();
  else majVolets();
});

/* --- Thème : automatique → clair → sombre --- */
function appliquerTheme() {
  if (theme === 'auto') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = theme;
  const libelle = `Thème : ${NOMS_THEMES[theme]}${theme === 'auto' ? ' (comme le système)' : ''}`;
  el.btnTheme.title = libelle + '. Cliquer pour changer.';
  el.btnTheme.setAttribute('aria-label', libelle);
  const fond = getComputedStyle(document.documentElement).getPropertyValue('--fond').trim();
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', fond);
  if (!el.vueGraphe.hidden) dessinerGraphe();
}

function changerTheme() {
  theme = THEMES[(THEMES.indexOf(theme) + 1) % THEMES.length];
  localStorage.setItem(CLE_THEME, theme);
  appliquerTheme();
}
el.btnTheme.addEventListener('click', changerTheme);

/* --- Panneau ⓘ : carnet, tags, dates, raccourci, Markdown, corbeille --- */
function basculerInfo(ouvert = el.panneauInfo.hidden) {
  if (ouvert && !noteActive) return;
  el.panneauInfo.hidden = !ouvert;
  el.btnInfo.setAttribute('aria-expanded', String(ouvert));
}
el.btnInfo.addEventListener('click', (e) => {
  e.stopPropagation();
  basculerInfo();
});
document.addEventListener('click', (e) => {
  if (!el.panneauInfo.hidden && !el.panneauInfo.contains(e.target) && !el.btnInfo.contains(e.target)
      && !e.target.closest('dialog')) basculerInfo(false);
});

/* --- Dictée : dans la note ouverte, ou dans une nouvelle note depuis l'accueil --- */
el.btnDicter.hidden = !Editeur.dicteePossible();
el.btnDicter.addEventListener('mousedown', (e) => e.preventDefault()); // garder le curseur dans la note
el.btnDicter.addEventListener('click', async () => {
  if (!noteActive || noteActive.dansCorbeille) {
    const note = await creerNote({ neutre: true, sansFocus: true });
    if (!note) return;
    Editeur.focus();
  }
  Editeur.dicter();
});

/* --- La poubelle de la barre du haut ---
 * Une note ouverte : elle part à la corbeille (sans question, « Annuler » la ramène).
 * Sinon (accueil, note déjà dans la corbeille) : la poubelle ouvre la corbeille. */
function majBtnCorbeille() {
  const supprimer = !!(noteActive && !noteActive.dansCorbeille);
  const libelle = supprimer ? 'Mettre cette note à la corbeille' : 'Ouvrir la corbeille';
  el.btnCorbeille.title = libelle;
  el.btnCorbeille.setAttribute('aria-label', libelle);
  el.btnCorbeille.classList.toggle('btn-poubelle-note', supprimer);
}
el.btnCorbeille.addEventListener('click', () => {
  if (noteActive && !noteActive.dansCorbeille) supprimerNoteActive();
  else choisirVue('corbeille');
});
majBtnCorbeille();

/* --- Pièces jointes : le trombone de la barre du haut ---
 * Dans une note : choisir des fichiers les insère au curseur (ou à la fin).
 * Depuis l'accueil : choisir d'abord, puis une note naît, nommée d'après le fichier. */
el.btnJoindre.addEventListener('mousedown', (e) => e.preventDefault()); // garder le curseur dans la note
el.btnJoindre.addEventListener('click', () => {
  if (noteActive && !noteActive.dansCorbeille) Editeur.joindre();
  else el.fichierAccueil.click();
});
el.fichierAccueil.addEventListener('change', async () => {
  const fichiers = [...el.fichierAccueil.files];
  el.fichierAccueil.value = '';
  if (!fichiers.length) return;
  const premier = fichiers[0];
  const nom = premier.name.replace(/\.[^.]+$/, '').trim();
  const maintenant = new Date();
  const jour = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short' }).format(maintenant);
  const heure = `${maintenant.getHours()}h${String(maintenant.getMinutes()).padStart(2, '0')}`;
  // Les photos du téléphone ont des noms sans intérêt (IMG_2041, 20261221_104012…).
  const nomParlant = nom && !/^(img|image|photo|pxl|dsc|screenshot|capture)?[\s_-]*[\d_\s-]+$/i.test(nom);
  const titre = nomParlant ? nom : `${premier.type.startsWith('image/') ? 'Photo' : 'Pièce jointe'}, ${jour} à ${heure}`;
  const note = await creerNote({ titre, neutre: true, sansFocus: true });
  if (!note) return;
  Editeur.focus();
  await Editeur.joindreFichiers(fichiers);
});

/* --- La voix d'abord : le grand micro de l'accueil crée une note et on parle --- */
async function dicterNouvelleNote() {
  const maintenant = new Date();
  const jour = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short' }).format(maintenant);
  const heure = `${maintenant.getHours()}h${String(maintenant.getMinutes()).padStart(2, '0')}`;
  const note = await creerNote({ titre: `Note vocale, ${jour} à ${heure}`, neutre: true, sansFocus: true });
  if (!note) return;
  Editeur.focus();
  if (Editeur.dicteePossible()) {
    Editeur.dicter();
    return;
  }
  // Ailleurs que dans Safari, c'est la dictée du clavier (ou du système) qui écrit : la page ne peut pas l'allumer elle-même.
  const toucher = window.matchMedia('(pointer: coarse)').matches;
  afficherAlerte(toucher
    ? 'Touchez le micro de votre clavier et parlez : le texte s\u2019écrit dans la note.'
    : 'Lancez la dictée du système (deux fois Fn sur Mac, Windows + H sur Windows) et parlez.', 'info');
}
el.accueilMicro.addEventListener('click', dicterNouvelleNote);

/* --- Premier écran : la salutation, et une page blanche où une note naît --- */
function salutation() {
  const heure = new Date().getHours();
  return `${heure >= 18 || heure < 5 ? 'Bonsoir' : 'Bonjour'}, ${PRENOM}.`;
}

function afficherAccueil() {
  el.salutation.textContent = salutation();
  if (!el.accueilRecentes.hidden) remplirRecentes();
  afficherInvite();
  Atelier.afficherAccueilGraines();
  Atelier.fermerTaches();
  if (!invite && notes.length && !contenus) chargerContenus().then(afficherInvite).catch(() => {});
  ajusterTitre();
}

/* --- Vos propres questions : la page blanche porte une question écrite un jour dans une note --- */

const CARNETS_SANS_QUESTIONS = new Set(['mes documents', 'modèles', 'textes bibliques']);
// Comme pour l'export Gemini : rien qui ressemble à des identifiants.
const RE_TITRE_SENSIBLE = /credential|mot de passe|password|code de confirmation|identifiants?\b/;
const RE_CONTENU_SENSIBLE = /(mot de passe|password|passwd|\bmdp|identifiant|\blogin|\bpwd|nom d.utilisateur|username)\s*[:=]/;

/* --- « La suite de… » : une nouvelle note qui prolonge une ancienne --- */

// Les notes nées dans cette session depuis l'accueil (micro ou page blanche) : id → déjà proposée ?
const notesNouvelles = new Map();
let minuteurSuite = null;
const CARNETS_PRIVES = new Set(['mes documents']);
const RE_TITRE_VOCAL = /^Note vocale, /;

function notePrivee(n) {
  return CARNETS_PRIVES.has(Liens.cle(n.carnet || ''))
    || RE_TITRE_SENSIBLE.test(normaliser(n.titre || ''))
    || RE_CONTENU_SENSIBLE.test(normaliser(contenus?.[n.id] || ''));
}

/** Après une pause dans une note nouvelle, ou en la quittant : propose la note qu'elle semble prolonger. */
function programmerSuite() {
  clearTimeout(minuteurSuite);
  const id = noteActive?.id;
  if (!id || notesNouvelles.get(id) !== false) return;
  minuteurSuite = setTimeout(() => proposerSuite(id), 6000);
}

async function proposerSuite(id) {
  clearTimeout(minuteurSuite);
  if (notesNouvelles.get(id) !== false) return;
  let titre;
  let texte;
  try {
    if (noteActive?.id === id) {
      titre = el.titre.value.trim();
      texte = Editeur.contenu();
    } else {
      ({ titre, contenu: texte } = await api('GET', '/api/notes/' + encodeURIComponent(id)));
    }
    await chargerContenus();
  } catch {
    return; // note jetée entre-temps, ou hors ligne
  }
  const sens = `${RE_TITRE_VOCAL.test(titre) ? '' : titre} ${texte}`;
  if (normaliser(sens).split(/\s+/).filter((m) => m.length > 2).length < 8) return; // trop court pour juger
  const exclure = new Set([id, ...notesNouvelles.keys()]);
  for (const n of notes) {
    const carnet = Liens.cle(n.carnet || '');
    if (carnet === Liens.cle(CARNET_MODELES) || carnet === Liens.cle(CARNET_JOURNAL) || notePrivee(n)) exclure.add(n.id);
  }
  const [cible] = Liens.proches(sens, { exclure, max: 1, seuil: 0.22 });
  if (!cible) return Atelier.proposerDecoupage(id);
  if (notesNouvelles.get(id) !== false) return;
  notesNouvelles.set(id, true); // une seule proposition par note
  afficherProposition(`Ça ressemble à la suite de « ${cible.titre || 'Sans titre'} ». L'ajouter à la fin ?`, [
    { libelle: 'Ajouter', faire: () => ajouterALaSuite(id, cible.id) },
    { libelle: 'Garder à part', faire: () => {} },
  ], 15000);
}

/** Recopie la note `id` à la fin de `cibleId`, puis met `id` à la corbeille ; « Annuler » défait les deux. */
async function ajouterALaSuite(id, cibleId) {
  await enregistrerMaintenant();
  try {
    const [source, cible] = await Promise.all([
      api('GET', '/api/notes/' + encodeURIComponent(id)),
      api('GET', '/api/notes/' + encodeURIComponent(cibleId)),
    ]);
    const aujourdhui = new Date();
    const lignes = [`*Ajouté le ${formatJourMois.format(aujourdhui)} ${aujourdhui.getFullYear()}*`];
    if (source.titre && !RE_TITRE_VOCAL.test(source.titre)) lignes.push(`**${source.titre}**`);
    const ajout = [lignes.join('\n'), source.contenu.trim()].filter(Boolean).join('\n\n');
    const avant = cible.contenu;
    const apres = `${avant.replace(/\s+$/, '')}${avant.trim() ? '\n\n' : ''}${ajout}\n`;
    const resultat = await api('PUT', '/api/notes/' + encodeURIComponent(cibleId), { contenu: apres });
    remplacerResume({ ...resultat, contenu: apres });
    await api('DELETE', '/api/notes/' + encodeURIComponent(id));
    retirerResume(id);
    notesNouvelles.delete(id);
    corbeille = await api('GET', '/api/corbeille');
    if (noteActive?.id === id || noteActive?.id === cibleId) {
      noteActive = null;
      await ouvrirNote(cibleId);
    }
    afficherNavigation();
    afficherListe();
    afficherAnnulation(`Ajouté à la suite de « ${cible.titre || 'Sans titre'} ».`, () => annulerSuite(id, cibleId, avant, apres));
  } catch (e) {
    afficherAlerte("Impossible d'ajouter la note à la suite : " + e.message);
  }
}

async function annulerSuite(id, cibleId, avant, apres) {
  await enregistrerMaintenant();
  try {
    const cible = await api('GET', '/api/notes/' + encodeURIComponent(cibleId));
    if (cible.contenu === apres) {
      const resultat = await api('PUT', '/api/notes/' + encodeURIComponent(cibleId), { contenu: avant });
      remplacerResume({ ...resultat, contenu: avant });
    }
    if (noteActive?.id === cibleId) noteActive = null;
    await annulerSuppression(id); // rouvre la note revenue de la corbeille
  } catch (e) {
    afficherAlerte("Impossible d'annuler : " + e.message);
  }
}

/* --- La revue de la semaine : chaque lundi, une note qui rassemble la semaine écoulée --- */

const TAG_REVUE = 'revue';
const formatJourMois = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long' });

/** Le lundi à 0 h de la semaine qui contient `date`. */
function lundiDe(date) {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d;
}

function titreRevue(lundi) {
  return `Revue de la semaine du ${formatJourMois.format(lundi)} ${lundi.getFullYear()}`;
}

/** Première phrase lisible d'une note, sans syntaxe Markdown. */
function premierePhrase(texte) {
  const propre = (texte || '').replace(/```[\s\S]*?```/g, ' ')
    .replace(/!?\[\[([^\]|]*)\|?([^\]]*)\]\]/g, (m, a, b) => b || a)
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1');
  for (const brute of propre.split('\n')) {
    const ligne = brute.replace(/^\s*(#+|>|[-*+]\s+\[[ xX]\]|[-*+]|\d+[.)])\s*/, '').replace(/[*_`|]/g, '').trim();
    if (ligne.length < 3 || /^-{3,}$/.test(ligne)) continue;
    const phrase = (ligne.match(/^.*?[.!?…](\s|$)/) || [ligne])[0].trim();
    return phrase.length > 160 ? phrase.slice(0, 157).replace(/\s+\S*$/, '') + '…' : phrase;
  }
  return '';
}

/** Un lien [[ ]] vers la note, si son titre la désigne sans erreur ; sinon son titre entre guillemets. */
function lienPossible(n) {
  return n.titre && n.titre !== 'Sans titre' && !/[[\]|#]/.test(n.titre)
    && notes.filter((x) => Liens.cle(x.titre) === Liens.cle(n.titre)).length === 1;
}

function lienVers(n) {
  return lienPossible(n) ? `[[${n.titre}]]` : `« ${n.titre || 'Sans titre'} »`;
}

/** Le texte de la revue de la semaine qui commence `lundi`, ou null s'il ne s'est rien passé. */
function texteRevue(lundi) {
  const fin = new Date(lundi);
  fin.setDate(fin.getDate() + 7);
  const debutIso = lundi.toISOString();
  const finIso = fin.toISOString();
  const dans = (iso) => iso && iso >= debutIso && iso < finIso;
  const retenues = notes.filter((n) => !(n.tags || []).includes(TAG_REVUE)
    && Liens.cle(n.carnet || '') !== Liens.cle(CARNET_MODELES) && !notePrivee(n));
  const nouvelles = retenues.filter((n) => dans(n.cree)).sort((a, b) => a.cree.localeCompare(b.cree));
  const modifiees = retenues.filter((n) => !dans(n.cree) && dans(n.modifie)).sort((a, b) => b.modifie.localeCompare(a.modifie));
  if (!nouvelles.length && !modifiees.length) return null;

  const pileDe = new Map();
  for (const p of piles) for (const c of p.carnets) pileDe.set(Liens.cle(c), p.nom);
  const groupe = (n) => {
    if (!n.carnet) return 'Sans carnet';
    const pile = pileDe.get(Liens.cle(n.carnet));
    return pile ? `${pile} › ${n.carnet}` : n.carnet;
  };
  const parGroupe = (liste, avecPhrase) => {
    const groupes = new Map();
    for (const n of liste) {
      if (!groupes.has(groupe(n))) groupes.set(groupe(n), []);
      groupes.get(groupe(n)).push(n);
    }
    const lignes = [];
    for (const [nom, elements] of [...groupes].sort((a, b) => comparerTextes(a[0], b[0]))) {
      lignes.push('', `**${nom}**`, '');
      for (const n of elements) {
        const phrase = avecPhrase ? premierePhrase(contenus?.[n.id]) : '';
        lignes.push(`- ${lienVers(n)}${phrase && phrase !== n.titre ? ' : ' + phrase : ''}`);
      }
    }
    return lignes;
  };

  const dernier = new Date(fin);
  dernier.setDate(dernier.getDate() - 1);
  const pluriel = (k, un, plusieurs) => `${k} ${k > 1 ? plusieurs : un}`;
  const lignes = [`Du lundi ${formatJourMois.format(lundi)} au dimanche ${formatJourMois.format(dernier)} : `
    + [nouvelles.length && pluriel(nouvelles.length, 'nouvelle note', 'nouvelles notes'),
      modifiees.length && pluriel(modifiees.length, 'note reprise', 'notes reprises')].filter(Boolean).join(', ') + '.'];
  if (nouvelles.length) lignes.push('', '## Nouvelles notes', ...parGroupe(nouvelles, true));
  if (modifiees.length) lignes.push('', '## Notes reprises', ...parGroupe(modifiees, false));

  const aRanger = nouvelles.filter((n) => !n.carnet || Liens.cle(n.carnet) === Liens.cle('Boîte de réception'));
  if (aRanger.length) lignes.push('', '## À ranger', '', ...aRanger.map((n) => `- ${lienVers(n)}`));

  // Des notes de la semaine qui parlent de la même chose qu'une autre, sans lien entre elles.
  if (contenus) {
    const exclure = new Set(notes.filter((n) => !retenues.includes(n) || Liens.cle(n.carnet || '') === Liens.cle(CARNET_JOURNAL)).map((n) => n.id));
    const paires = [];
    const vues = new Set();
    for (const n of nouvelles.slice(0, 40)) {
      const deja = Liens.relies(n.id);
      const [proche] = Liens.proches(`${n.titre} ${contenus[n.id] || ''}`, { exclure: new Set([...exclure, n.id, ...deja]), max: 1, seuil: 0.22 });
      const autre = proche && notes.find((x) => x.id === proche.id);
      const cle = proche && [n.id, proche.id].sort().join();
      if (!autre || vues.has(cle) || !lienPossible(n) || !lienPossible(autre)) continue;
      vues.add(cle);
      paires.push(`- ${lienVers(n)} et ${lienVers(autre)}`);
      if (paires.length >= 5) break;
    }
    if (paires.length) lignes.push('', '## Rapprochements', '', 'Ces notes ont des mots rares en commun, mais aucun lien entre elles :', '', ...paires);
  }
  return lignes.join('\n') + '\n';
}

let revueVerifiee = false;

/** La revue déjà préparée cette semaine (même jetée depuis, si `avecCorbeille`), quelle que soit sa langue. */
function revueDeCetteSemaine(avecCorbeille) {
  const debut = lundiDe(new Date()).toISOString();
  return [...notes, ...(avecCorbeille ? corbeille : [])]
    .find((n) => (n.tags || []).includes(TAG_REVUE) && (n.cree || '') >= debut);
}

/** Au démarrage : si la revue de la semaine dernière n'existe pas encore, la prépare. */
async function verifierRevue() {
  if (revueVerifiee) return;
  revueVerifiee = true;
  const lundi = lundiDe(new Date());
  lundi.setDate(lundi.getDate() - 7);
  const titre = titreRevue(lundi);
  if (revueDeCetteSemaine(true)) return; // déjà faite (ou jetée : ne pas la refaire)
  try { await chargerContenus(); } catch { return; }
  const contenu = texteRevue(lundi);
  if (!contenu) return;
  const note = await creerRevue(titre, contenu).catch(() => null);
  if (note) afficherProposition(`Votre revue de la semaine du ${formatJourMois.format(lundi)} est prête.`, [
    { libelle: 'Ouvrir', faire: () => ouvrirNoteParId(note.id) },
  ], 12000);
}

async function creerRevue(titre, contenu) {
  const carnet = await assurerCarnet(CARNET_JOURNAL, PILE_JOURNAL);
  const note = await api('POST', '/api/notes', { titre, contenu, carnet, tags: [TAG_REVUE] });
  remplacerResume({ ...note, contenu });
  afficherNavigation();
  afficherListe();
  return note;
}

/** Commande « Revue de la semaine » : ouvre la dernière revue, ou la prépare. */
async function ouvrirRevue() {
  fermerNavigation();
  await enregistrerMaintenant();
  const lundi = lundiDe(new Date());
  lundi.setDate(lundi.getDate() - 7);
  const titre = titreRevue(lundi);
  const existante = revueDeCetteSemaine(false);
  if (existante) return ouvrirNoteParId(existante.id);
  try {
    await chargerContenus();
    const contenu = texteRevue(lundi);
    if (!contenu) return afficherAlerte(`Aucune note ajoutée ni reprise la semaine du ${formatJourMois.format(lundi)}.`, 'info');
    const note = await creerRevue(titre, contenu);
    await ouvrirNoteParId(note.id);
  } catch (e) {
    afficherAlerte('Impossible de préparer la revue : ' + e.message);
  }
}

function questionsDesNotes() {
  const parId = new Map(notes.map((n) => [n.id, n]));
  const questions = [];
  for (const [id, texte] of Object.entries(contenus || {})) {
    const n = parId.get(id);
    if (!n || n.url || CARNETS_SANS_QUESTIONS.has((n.carnet || '').toLocaleLowerCase('fr'))) continue;
    if (RE_TITRE_SENSIBLE.test(normaliser(n.titre || '')) || RE_CONTENU_SENSIBLE.test(normaliser(texte))) continue;
    const propre = texte.replace(/```[\s\S]*?```/g, ' ').replace(/`[^`]*`/g, ' ');
    for (const ligne of propre.split('\n')) {
      if (/^\s*\|/.test(ligne)) continue; // tableau
      for (const brute of ligne.match(/[^.!?…]*\?/g) || []) {
        const q = brute.replace(/^[\s>*\-+#\d.)[\]x]+/, '').replace(/[*_`]/g, '').replace(/\s+\?$/, ' ?').trim();
        if (q.length < 22 || q.length > 130 || !/^\p{Lu}/u.test(q)) continue;
        if (/https?:|www\.|\[\[|\||@|\d{3,}/.test(q)) continue;
        // Une parenthèse ou des guillemets ouverts sans être fermés : un morceau de phrase.
        const compte = (motif) => (q.match(motif) || []).length;
        if (compte(/\(/g) !== compte(/\)/g) || compte(/"/g) % 2 || compte(/[“«]/g) !== compte(/[”»]/g)) continue;
        questions.push({ texte: q, id, cle: normaliser(q) });
      }
    }
  }
  // Une question recopiée dans plusieurs notes est un modèle ou un exercice, pas une pensée à soi.
  const notesParQuestion = new Map();
  for (const x of questions) {
    if (!notesParQuestion.has(x.cle)) notesParQuestion.set(x.cle, new Set());
    notesParQuestion.get(x.cle).add(x.id);
  }
  const vues = new Set();
  return questions
    .filter((x) => notesParQuestion.get(x.cle).size === 1 && !vues.has(x.cle) && vues.add(x.cle))
    .sort((a, b) => (a.id + a.texte).localeCompare(b.id + b.texte));
}

/** Une question par jour (un jour sur trois, la page reste « Écrire… »). */
function afficherInvite() {
  if (contenus && notes.length) {
    const questions = questionsDesNotes();
    let h = 0;
    for (const c of dateDuJour()) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    invite = questions.length && h % 3 !== 0 ? questions[h % questions.length] : null;
  }
  const titre = invite && notes.find((n) => n.id === invite.id)?.titre;
  if (invite && titre === undefined) invite = null; // note supprimée depuis
  el.accueilInvite.textContent = invite ? invite.texte : '';
  el.accueilEcrire.placeholder = invite ? '' : 'ou écrire…';
  el.accueilSource.textContent = invite ? '— ' + (titre || 'Sans titre') : '';
  if (invite) el.accueilSource.title = 'Ouvrir la note d\u2019où vient cette question';
  majInvite();
}

function majInvite() {
  const vide = !el.accueilEcrire.value;
  el.accueilInvite.hidden = !invite || !vide;
  el.accueilSource.hidden = !invite || !vide;
  el.accueilEcrire.style.minHeight = invite && vide ? el.accueilInvite.offsetHeight + 'px' : '';
}

function remplirRecentes() {
  const recentes = [...notes].sort((a, b) => (b.modifie || '').localeCompare(a.modifie || '')).slice(0, 6);
  el.accueilRecentes.replaceChildren(...recentes.map((n) => {
    const li = creer('li');
    const bouton = creer('button', null, n.titre || 'Sans titre');
    bouton.type = 'button';
    bouton.dataset.ouvrir = n.id;
    li.append(bouton);
    return li;
  }));
}

async function allerAccueil() {
  await enregistrerMaintenant();
  if (!el.vueGraphe.hidden) fermerGraphe();
  fermerNote();
  fermerNavigation();
  if (!petitEcran.matches) el.accueilEcrire.focus();
}

// La première ligne écrite devient le titre de la nouvelle note ; Entrée passe au texte.
let creationAccueil = null;
let accueilVersTexte = false;

async function creerDepuisAccueil() {
  const [premiere, ...reste] = el.accueilEcrire.value.split('\n');
  const note = await creerNote({
    titre: premiere.replace(/\s+/g, ' ').trim().slice(0, 200),
    contenu: reste.join('\n').trim(),
    neutre: true,
    sansFocus: true,
  });
  creationAccueil = null;
  if (!note) return;
  // Ce qui a été tapé pendant la création : la première ligne rejoint le titre, la suite le texte.
  const [ligne1, ...suite] = el.accueilEcrire.value.split('\n');
  const actuel = ligne1.replace(/\s+/g, ' ').trim().slice(0, 200);
  const texte = suite.join('\n').trim();
  el.accueilEcrire.value = '';
  if (actuel && actuel !== el.titre.value) {
    el.titre.value = actuel;
    programmerSauvegarde();
  }
  if (texte && texte !== reste.join('\n').trim()) Editeur.remplacerContenu(texte);
  ajusterTitre();
  if (accueilVersTexte || texte) Editeur.focus();
  else {
    el.titre.focus();
    el.titre.setSelectionRange(el.titre.value.length, el.titre.value.length);
  }
  accueilVersTexte = false;
}

function lancerCreationAccueil() {
  if (!creationAccueil && el.accueilEcrire.value.trim()) creationAccueil = creerDepuisAccueil();
}

el.accueilEcrire.addEventListener('input', (e) => {
  majInvite();
  ajusterTitre();
  if (!e.isComposing) lancerCreationAccueil();
});
el.accueilEcrire.addEventListener('compositionend', lancerCreationAccueil);
el.accueilEcrire.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' || e.isComposing) return;
  e.preventDefault();
  if (!el.accueilEcrire.value.trim()) return;
  accueilVersTexte = true;
  // Si la note est encore en train d'être créée, la suite de la frappe va à la ligne (elle ira dans le texte).
  if (creationAccueil) el.accueilEcrire.setRangeText('\n', el.accueilEcrire.value.length, el.accueilEcrire.value.length, 'end');
  lancerCreationAccueil();
});
el.btnJourAccueil.addEventListener('click', noteDuJour);
el.btnRecentes.addEventListener('click', () => {
  const ouvrir = el.accueilRecentes.hidden;
  if (ouvrir) remplirRecentes();
  el.accueilRecentes.hidden = !ouvrir;
  el.btnRecentes.setAttribute('aria-expanded', String(ouvrir));
});
el.accueilRecentes.addEventListener('click', (e) => {
  const bouton = e.target.closest('[data-ouvrir]');
  if (bouton) ouvrirNoteParId(bouton.dataset.ouvrir);
});
el.alerte.addEventListener('click', () => { el.alerte.hidden = true; });
window.addEventListener('resize', ajusterTitre);

// Navigation : vues, carnets, tags, menu d'un carnet
el.navigation.addEventListener('click', (e) => {
  const menu = e.target.closest('[data-menu-type]');
  if (menu) {
    e.stopPropagation();
    ouvrirMenu(menu, menu.dataset.menuType, menu.dataset.menuNom);
    return;
  }
  const bascule = e.target.closest('[data-bascule-pile]');
  if (bascule) {
    basculerPile(bascule.dataset.basculePile);
    return;
  }
  const basculeTag = e.target.closest('[data-bascule-tag]');
  if (basculeTag) {
    const cle = basculeTag.dataset.basculeTag;
    if (tagsReplies.has(cle)) tagsReplies.delete(cle); else tagsReplies.add(cle);
    localStorage.setItem(CLE_TAGS_REPLIES, JSON.stringify([...tagsReplies]));
    afficherNavigation();
    return;
  }
  const outil = e.target.closest('[data-outil]')?.dataset.outil;
  if (outil === 'jour') return noteDuJour();
  if (outil === 'graphe') return ouvrirGraphe();
  const bouton = e.target.closest('.nav-element[data-vue]');
  if (bouton) choisirVue(bouton.dataset.vue, bouton.dataset.valeur ?? null);
});
el.btnNouveauCarnet.addEventListener('click', (e) => {
  e.stopPropagation();
  ouvrirMenu(el.btnNouveauCarnet, 'ajout', null);
});
el.menu.addEventListener('click', (e) => {
  const action = e.target.closest('[data-action]')?.dataset.action;
  const nom = cibleMenu;
  fermerMenu();
  switch (action) {
    case 'renommer-carnet': renommerCarnet(nom); break;
    case 'ranger-carnet': deplacerCarnetVersPile(nom); break;
    case 'supprimer-carnet': supprimerCarnet(nom); break;
    case 'renommer-pile': renommerPile(nom); break;
    case 'supprimer-pile': supprimerPile(nom); break;
    case 'nouveau-carnet': nouveauCarnet(); break;
    case 'nouvelle-pile': nouvellePile(); break;
    case 'depuis-modele': choisirModele(); break;
    case 'note-du-jour': noteDuJour(); break;
    default: break;
  }
});
document.addEventListener('click', (e) => {
  if (!el.menu.hidden && !el.menu.contains(e.target)) fermerMenu();
});
el.choixPile.addEventListener('change', () => {
  el.choixNouvelleLigne.hidden = el.choixPile.value !== NOUVELLE_PILE;
  if (!el.choixNouvelleLigne.hidden) el.choixNouvelle.focus();
});

// Glisser une note sur un carnet pour l'y ranger
el.listeNotes.addEventListener('dragstart', (e) => {
  const li = e.target.closest('.note-item');
  if (!li) return;
  e.dataTransfer.setData(TYPE_NOTE, li.dataset.id);
  e.dataTransfer.effectAllowed = 'move';
});
const TYPE_NOTE = 'application/x-mes-notes-id';
const TYPE_CARNET = 'application/x-mes-notes-carnet';
const sectionCarnets = el.listeCarnets.closest('.nav-section');

el.listeCarnets.addEventListener('dragstart', (e) => {
  const bouton = e.target.closest('.nav-element[data-carnet]');
  if (!bouton || !bouton.dataset.carnet) return;
  e.dataTransfer.setData(TYPE_CARNET, bouton.dataset.carnet);
  e.dataTransfer.effectAllowed = 'move';
});

/** Où lâcher ce qu'on fait glisser : un carnet (pour une note), une pile ou l'en-tête « Carnets » (pour un carnet). */
function cibleDepot(e) {
  const types = e.dataTransfer.types;
  if (types.includes(TYPE_NOTE)) return e.target.closest('.nav-element[data-carnet]');
  if (types.includes(TYPE_CARNET)) {
    const pile = e.target.closest('.nav-pile');
    if (pile) return pile.querySelector('.nav-element-pile');
    return e.target.closest('.nav-section-entete');
  }
  return null;
}

function effacerCibles() {
  for (const b of sectionCarnets.querySelectorAll('.cible-depot')) b.classList.remove('cible-depot');
}

sectionCarnets.addEventListener('dragover', (e) => {
  const cible = cibleDepot(e);
  if (!cible) return;
  e.preventDefault();
  for (const b of sectionCarnets.querySelectorAll('.cible-depot')) if (b !== cible) b.classList.remove('cible-depot');
  cible.classList.add('cible-depot');
});
sectionCarnets.addEventListener('dragleave', (e) => {
  if (!sectionCarnets.contains(e.relatedTarget)) effacerCibles();
});
sectionCarnets.addEventListener('drop', (e) => {
  const cible = cibleDepot(e);
  effacerCibles();
  if (!cible) return;
  e.preventDefault();
  const id = e.dataTransfer.getData(TYPE_NOTE);
  if (id) {
    const note = notes.find((n) => n.id === id);
    if (note && (note.carnet || '') !== cible.dataset.carnet) changerCarnet(id, cible.dataset.carnet);
    return;
  }
  const carnet = e.dataTransfer.getData(TYPE_CARNET);
  if (!carnet) return;
  const pile = cible.dataset.pile || '';
  if ((pileDuCarnet(carnet)?.nom || '') !== pile) rangerCarnet(carnet, pile);
});

// Liste : ouvrir une note à la souris ou au clavier
el.listeNotes.addEventListener('click', (e) => {
  const li = e.target.closest('.note-item');
  if (li) ouvrirNote(li.dataset.id);
});
el.listeNotes.addEventListener('keydown', (e) => {
  const li = e.target.closest('.note-item');
  if (!li) return;
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    ouvrirNote(li.dataset.id);
  } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    const autre = e.key === 'ArrowDown' ? li.nextElementSibling : li.previousElementSibling;
    if (autre) {
      autre.focus();
      ouvrirNote(autre.dataset.id);
    }
  }
});

// Tri et filtres
el.tri.value = localStorage.getItem(CLE_TRI) || 'modifie';
el.tri.addEventListener('change', () => {
  if (el.tri.value !== 'pertinence') localStorage.setItem(CLE_TRI, el.tri.value);
  afficherListe();
});
el.filtreTag.addEventListener('change', () => {
  filtreTag = el.filtreTag.value;
  afficherListe();
});
el.filtresActifs.addEventListener('click', (e) => {
  const pastille = e.target.closest('[data-retirer]');
  if (!pastille) return;
  if (pastille.dataset.retirer === 'recherche') effacerRecherche();
  else {
    filtreTag = '';
    el.filtreTag.value = '';
    afficherListe();
  }
});

// Recherche
el.recherche.addEventListener('input', programmerRecherche);
el.recherche.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && el.recherche.value) {
    e.preventDefault();
    effacerRecherche();
  }
  if (e.key === 'Enter') {
    clearTimeout(minuteurRecherche);
    lancerRecherche();
  }
});
el.titresSeulement.addEventListener('change', lancerRecherche);

// Champs de la note
el.titre.addEventListener('input', () => {
  if (/\n/.test(el.titre.value)) el.titre.value = el.titre.value.replace(/\s*\n\s*/g, ' ');
  ajusterTitre();
  programmerSauvegarde();
  noterFrappe();
});

/* --- L'interface qui se retire : quand on écrit sans s'arrêter, il ne reste que la page --- */

let debutEcriture = 0;
let derniereFrappe = 0;
let minuteurRetrait = null;
const pointeurFin = matchMedia('(pointer: fine)');

function noterFrappe() {
  if (petitEcran.matches || !pointeurFin.matches) return;
  const maintenant = Date.now();
  if (maintenant - derniereFrappe > 1500) debutEcriture = maintenant;
  derniereFrappe = maintenant;
  if (maintenant - debutEcriture > 4000) el.app.classList.add('ecriture');
  clearTimeout(minuteurRetrait);
  minuteurRetrait = setTimeout(sortirEcriture, 2500);
}

function sortirEcriture() {
  clearTimeout(minuteurRetrait);
  el.app.classList.remove('ecriture');
}

document.addEventListener('mousemove', (e) => {
  if (el.app.classList.contains('ecriture') && Math.abs(e.movementX) + Math.abs(e.movementY) > 4) sortirEcriture();
}, { passive: true });

// « Vous étiez ici » : la position est gardée pendant qu'on lit ou qu'on écrit.
document.addEventListener('selectionchange', () => {
  if (noteActive && el.zone.contains(document.getSelection().anchorNode)) programmerPosition();
});
el.page.addEventListener('scroll', () => { if (noteActive) programmerPosition(); }, { passive: true });
window.addEventListener('pagehide', memoriserPosition);

el.fil.addEventListener('click', (e) => {
  const etape = e.target.closest('[data-fil]');
  if (!etape) return;
  origineOuverture = 'fil';
  ouvrirNoteParId(etape.dataset.fil);
});

el.accueilSource.addEventListener('click', () => {
  if (invite) ouvrirNoteParId(invite.id);
});
let titreAvantEdition = null;
el.titre.addEventListener('focus', () => { titreAvantEdition = noteActive?.titre ?? null; });
el.titre.addEventListener('change', async () => {
  const note = noteActive;
  const ancien = titreAvantEdition;
  if (!note || note.dansCorbeille || !ancien || ancien === 'Sans titre') return;
  await enregistrerMaintenant();
  await fileSauvegarde;
  titreAvantEdition = note.titre;
  if (Liens.cle(note.titre) !== Liens.cle(ancien)) await proposerMajLiens(note, ancien);
});
el.titre.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    Editeur.focus();
  }
});
el.tags.addEventListener('input', programmerSauvegarde);
el.tags.addEventListener('change', () => enregistrerMaintenant());
el.carnet.addEventListener('change', () => {
  if (noteActive && !noteActive.dansCorbeille) changerCarnet(noteActive.id, el.carnet.value);
});
el.btnEpingle.addEventListener('click', basculerEpingle);
el.btnSupprimer.addEventListener('click', supprimerNoteActive);
el.btnRestaurer.addEventListener('click', restaurerNoteActive);
el.btnSource.addEventListener('click', basculerSource);
// Entrée dans la fenêtre de saisie : valider (le premier bouton du formulaire est « Annuler »).
el.saisieValeur.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.isComposing) {
    e.preventDefault();
    el.dialogueSaisie.close('valider');
  }
});

function basculerSource() {
  if (!noteActive || noteActive.dansCorbeille) return;
  const source = Editeur.basculerSource();
  el.btnSource.setAttribute('aria-pressed', String(source));
  el.btnSource.querySelector('.libelle').textContent = source ? 'Revenir à la note mise en forme' : 'Voir le Markdown';
}

// Raccourcis clavier
document.addEventListener('keydown', (e) => {
  const cmd = e.metaKey || e.ctrlKey;
  if (e.key === 'Escape') {
    sortirEcriture();
    // Échap range ce qui est ouvert, du plus proche au plus lointain.
    if (!el.menu.hidden) return fermerMenu();
    if (e.defaultPrevented || document.querySelector('dialog[open]')) return;
    if (!el.panneauInfo.hidden) {
      basculerInfo(false);
      el.btnInfo.focus();
    } else if (!el.vueGraphe.hidden) {
      if (!Graphe.deselectionner()) fermerGraphe();
    } else if (Atelier.fermerTaches()) return;
    else if (voletsOuverts()) fermerVolets();
    return;
  }
  if (!cmd) return;
  const touche = e.key.toLowerCase();
  if (touche === 's') {
    e.preventDefault();
    enregistrerMaintenant();
  } else if (touche === 'e' && noteActive) {
    e.preventDefault();
    basculerSource();
  } else if (touche === 'f' && e.shiftKey) {
    e.preventDefault();
    basculerVolet('liste', true);
    el.recherche.focus();
  } else if ((touche === 'k' || touche === 'o') && !e.shiftKey && !e.altKey) {
    if (e.defaultPrevented) return; // Cmd + K sur du texte sélectionné : un lien (editeur.js)
    e.preventDefault();
    ouvrirRapide();
  } else if (touche === 'j' && e.shiftKey) {
    e.preventDefault();
    noteDuJour();
  } else if (e.key === '\\' || e.code === 'Backslash') {
    // Cmd + \ (en AZERTY, \ se tape avec Maj + Option : les modificateurs sont acceptés).
    e.preventDefault();
    if (voletsOuverts()) fermerVolets();
    else {
      volets.carnets = true;
      volets.liste = !petitEcran.matches;
      majVolets();
    }
  } else if ((e.code === 'Digit1' || e.code === 'Digit2') && !e.altKey) {
    // Par la position de la touche : en AZERTY, la touche 1 donne « & » sans Maj.
    e.preventDefault();
    basculerVolet(e.code === 'Digit1' ? 'carnets' : 'liste');
  }
});

// Changements faits hors de l'app (par Claude ou un éditeur de texte)
window.addEventListener('focus', async () => {
  if (modifications()) return;
  try {
    await fileSauvegarde;
    const avant = noteActive;
    await chargerTout();
    if (noteActive !== avant) {
      // Une note a été ouverte ou créée pendant le rechargement : la liste reçue peut ne pas la connaître encore.
      if (noteActive && !noteActive.dansCorbeille && !notes.some((n) => n.id === noteActive.id)) remplacerResume(noteActive);
      afficherNavigation();
      afficherListe();
      return;
    }
    if (recherche.texte) await lancerRecherche();
    if (noteActive && !noteActive.dansCorbeille && !Editeur.estSale()) {
      const resume = notes.find((n) => n.id === noteActive.id);
      if (!resume) fermerNote();
      else if (resume.modifie !== noteActive.modifie) {
        const id = noteActive.id;
        noteActive = null;
        await ouvrirNote(id);
      }
    }
    afficherNavigation();
    afficherListe();
    if (!noteActive) afficherAccueil();
    if (contenus) chargerContenus().catch(() => {});
  } catch { /* serveur arrêté : on garde l'affichage */ }
});

window.addEventListener('beforeunload', (e) => {
  enregistrerMaintenant({ keepalive: true });
  // En ligne, les derniers changements partent quelques secondes après la frappe.
  if (EN_LIGNE && DepotGithub.enAttente()) e.preventDefault();
});

// Téléphone : quitter l'app (écran d'accueil, autre app) envoie tout de suite.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'hidden') return;
  enregistrerMaintenant({ keepalive: true });
  if (EN_LIGNE) fileSauvegarde.then(() => DepotGithub.envoyer()).catch(() => {});
});

/* ---------- Démarrage ---------- */

/* ---------- Version en ligne : connexion et état de l'envoi ---------- */

const ETATS_SYNCHRO = {
  chargement: (d) => `Chargement des notes… ${d || ''}`,
  attente: () => 'Modifications à envoyer…',
  envoi: () => 'Envoi sur GitHub…',
  envoye: () => 'Tout est enregistré sur GitHub ✓',
  'hors-ligne': () => 'Hors ligne : vos changements sont gardés et partiront au retour du réseau.',
  erreur: (d) => `Envoi impossible : ${d || 'erreur'}. Nouvel essai dans 30 s.`,
};

function demanderJeton(message) {
  return new Promise((resoudre) => {
    el.connexionErreur.hidden = !message;
    el.connexionErreur.textContent = message || '';
    el.connexionJeton.value = '';
    el.dialogueConnexion.addEventListener('cancel', (e) => e.preventDefault());
    el.formConnexion.onsubmit = async (e) => {
      e.preventDefault();
      const jeton = el.connexionJeton.value.trim();
      if (!jeton) return;
      el.connexionBouton.disabled = true;
      el.connexionErreur.hidden = true;
      try {
        await DepotGithub.verifierJeton(jeton);
        await DepotGithub.enregistrerJeton(jeton);
        el.dialogueConnexion.close();
        resoudre(jeton);
      } catch (erreur) {
        el.connexionErreur.textContent = erreur.message;
        el.connexionErreur.hidden = false;
      } finally {
        el.connexionBouton.disabled = false;
      }
    };
    el.dialogueConnexion.showModal();
  });
}

/*
 * Les pièces jointes sont dans le dépôt privé : une image « notes/_pieces-jointes/… »
 * ne peut pas être chargée directement. On la lit avec la clé d'accès et on
 * l'affiche depuis la mémoire ; l'adresse d'origine reste dans data-source, et
 * c'est elle qui est enregistrée (markdown.js).
 */
const PIECE_JOINTE = /(?:^|\/)notes\/_pieces-jointes\/([^/?#]+)$/;
const AFFICHABLES = /\.(png|jpe?g|gif|webp|heic|pdf|txt|mp3|m4a|mp4|wav)$/i;

async function afficherImage(img) {
  const origine = img.getAttribute('src') || '';
  const trouve = origine.match(PIECE_JOINTE);
  if (!trouve || img.dataset.source) return;
  img.dataset.source = origine;
  img.removeAttribute('src');
  try {
    img.src = URL.createObjectURL(await DepotGithub.lirePieceJointe(decodeURIComponent(trouve[1])));
  } catch {
    img.alt = `${img.alt || 'Image'} (indisponible)`;
  }
}

function afficherPiecesJointesEnLigne() {
  const parcourir = (racine) => {
    if (racine.nodeType !== 1) return;
    if (racine.tagName === 'IMG') afficherImage(racine);
    racine.querySelectorAll?.('img[src*="_pieces-jointes/"]').forEach(afficherImage);
  };
  new MutationObserver((changements) => {
    for (const changement of changements) {
      if (changement.type === 'attributes') parcourir(changement.target);
      else changement.addedNodes.forEach(parcourir);
    }
  }).observe(el.zone, { childList: true, subtree: true, attributes: true, attributeFilter: ['src'] });

  // Un lien vers une pièce jointe : on l'ouvre (ou on la télécharge) depuis le dépôt.
  document.addEventListener('click', async (e) => {
    const lien = e.target.closest?.('a[href]');
    const trouve = lien?.getAttribute('href').match(PIECE_JOINTE);
    if (!trouve) return;
    e.preventDefault();
    e.stopPropagation();
    const nom = decodeURIComponent(trouve[1]);
    try {
      const fichier = await DepotGithub.lirePieceJointe(nom);
      // Un SVG ou une page HTML ouverts ici pourraient exécuter un script : on les télécharge.
      const sur = AFFICHABLES.test(nom) ? fichier : new Blob([fichier], { type: 'application/octet-stream' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(sur);
      if (AFFICHABLES.test(nom)) a.target = '_blank'; else a.download = lien.textContent.trim() || nom;
      a.rel = 'noopener';
      a.click();
    } catch (erreur) {
      afficherAlerte(`Pièce jointe indisponible : ${erreur.message}`);
    }
  }, true);
}

async function demarrerEnLigne() {
  el.piedEnLigne.hidden = false;
  let finEnvoi = null;
  DepotGithub.surEtat((etat, detail) => {
    el.etatSynchro.textContent = (ETATS_SYNCHRO[etat] || (() => ''))(detail);
    el.etatSynchro.dataset.etat = etat;
    if (etat === 'envoi' && !finEnvoi) finEnvoi = penser('envoyer');
    if (etat !== 'envoi' && finEnvoi) { finEnvoi(); finEnvoi = null; }
    if (etat === 'envoye') secherEncre();
  });
  el.btnDeconnecter.addEventListener('click', async () => {
    const ok = await confirmer({ titre: 'Déconnecter cet appareil ?', texte: 'La clé d\'accès sera oubliée sur cet appareil. Vos notes restent sur GitHub.', bouton: 'Déconnecter' });
    if (!ok) return;
    if (DepotGithub.enAttente()) await DepotGithub.envoyer().catch(() => {});
    await DepotGithub.oublierJeton();
    location.reload();
  });
  afficherPiecesJointesEnLigne();
  let jeton = await DepotGithub.lireJeton();
  if (!jeton) jeton = await demanderJeton();
  el.etatSynchro.textContent = 'Chargement des notes…';
  for (;;) {
    try {
      await DepotGithub.demarrer(jeton);
      break;
    } catch (e) {
      if (e.code === 401 || e.code === 403 || e.code === 404) {
        await DepotGithub.oublierJeton();
        jeton = await demanderJeton(e.message);
      } else {
        throw e;
      }
    }
  }
  if (!DepotGithub.enAttente()) el.etatSynchro.textContent = ETATS_SYNCHRO.envoye();
}

/* ---------- Démarrage ---------- */

majVolets();
appliquerTheme();
afficherAccueil();
if (!petitEcran.matches) el.accueilEcrire.focus();

(async function demarrer() {
  try {
    if (EN_LIGNE) await demarrerEnLigne();
    const reprises = EN_LIGNE ? 0 : await migrerStockageLocal();
    await chargerTout();
    afficherNavigation();
    afficherListe();
    afficherAccueil();
    Atelier.initialiser();
    await Atelier.traiterLancement();
    setTimeout(() => verifierRevue().catch(() => {}), 3000);
    if (reprises) afficherAlerte(`${reprises} note${reprises > 1 ? 's' : ''} de l'ancienne version ${reprises > 1 ? 'ont' : 'a'} été transférée${reprises > 1 ? 's' : ''} dans vos fichiers.`, 'info');
  } catch (e) {
    if (EN_LIGNE) return afficherAlerte(`Impossible d'ouvrir vos notes : ${e.message}`);
    afficherAlerte('Le serveur de Mes Notes ne tourne pas. Double-cliquez sur « Mes Notes.command » dans le dossier du projet, puis rechargez la page.');
  }
})();
