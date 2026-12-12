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
 * Mes Notes : interface à la manière d'Evernote.
 * Colonne 1 : navigation (toutes les notes, raccourcis, carnets, tags, corbeille).
 * Colonne 2 : liste des notes de la vue choisie, triée et filtrée.
 * Colonne 3 : la note, modifiable directement (editeur.js).
 * Les notes sont des fichiers Markdown, lus et écrits par serveur.py.
 */

const ANCIENNE_CLE_STOCKAGE = 'mes-notes';
const CLE_TRI = 'mes-notes-tri';
const DELAI_SAUVEGARDE = 600;
const DELAI_RECHERCHE = 250;

/* ---------- Références DOM ---------- */
const el = {
  app: document.querySelector('.app'),
  voile: document.getElementById('voile'),
  btnMenu: document.getElementById('btn-menu'),
  btnFermerNavigation: document.getElementById('btn-fermer-navigation'),
  btnNouvelle: document.getElementById('btn-nouvelle'),
  btnNouvelleAccueil: document.getElementById('btn-nouvelle-accueil'),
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
  btnRetour: document.getElementById('btn-retour'),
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
  outilBloc: document.getElementById('outil-bloc'),
  btnDicter: document.getElementById('btn-dicter'),
  dictee: document.getElementById('dictee'),
  dicteeTexte: document.getElementById('dictee-texte'),
  dicteeArreter: document.getElementById('dictee-arreter'),
  fichier: document.getElementById('fichier'),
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
  btnOuvrirRapide: document.getElementById('btn-ouvrir-rapide'),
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
const sectionsLiensOuvertes = new Set(JSON.parse(localStorage.getItem(CLE_LIENS_OUVERTS) || '["retroliens","apparentees"]'));
const CARNET_JOURNAL = 'Journal';
const PILE_JOURNAL = 'À ouvrir maintenant';
const CARNET_MODELES = 'Modèles';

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
  const [listeNotes, carnets, notesCorbeille] = await Promise.all([
    api('GET', '/api/notes'),
    api('GET', '/api/carnets'),
    api('GET', '/api/corbeille'),
  ]);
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
    icone: '📓', nom, nombre,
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
      icone: '▤', nom: pile.nom, nombre: carnets.reduce((t, c) => t + c.nombre, 0),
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
      icone: '○', nom: 'Sans carnet', nombre: sansCarnet,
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
  el.app.dataset.ecran = 'liste';
}

function ouvrirNavigation() {
  el.app.classList.add('navigation-ouverte');
  el.voile.hidden = false;
}

function fermerNavigation() {
  el.app.classList.remove('navigation-ouverte');
  el.voile.hidden = true;
}

/* ---------- Liste des notes (colonne 2) ---------- */

function titreDeVue() {
  switch (vue.type) {
    case 'raccourcis': return 'Raccourcis';
    case 'carnet': return vue.valeur || 'Sans carnet';
    case 'pile': return vue.valeur;
    case 'tag': return '# ' + vue.valeur;
    case 'corbeille': return 'Corbeille';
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
    titre.append(etoile);
  }
  const texteTitre = creer('span', 'texte-titre');
  texteSurligne(texteTitre, note.titre || 'Sans titre', recherche.termes);
  titre.append(texteTitre);

  const extrait = creer('p', 'note-item-extrait');
  if (note.extrait) texteSurligne(extrait, note.extrait, recherche.titres ? [] : recherche.termes);
  else extrait.textContent = 'Note vide';

  const meta = creer('div', 'note-item-meta');
  const date = vue.type === 'corbeille' ? 'Supprimée ' + dateCourte(note.supprime)
    : dateCourte(el.tri.value.startsWith('cree') ? note.cree : note.modifie);
  meta.append(creer('span', null, date));
  if (note.carnet && !(vue.type === 'carnet')) meta.append(creer('span', 'etiquette etiquette-carnet', note.carnet));
  for (const tag of (note.tags || []).slice(0, 3)) meta.append(creer('span', 'etiquette', '#' + tag));

  li.append(titre, extrait, meta);
  return li;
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
  el.accueil.hidden = true;
  el.note.hidden = false;
  const corbeilleOuverte = !!n.dansCorbeille;
  el.bandeauCorbeille.hidden = !corbeilleOuverte;
  el.titre.value = n.titre === 'Sans titre' ? '' : n.titre;
  el.titre.readOnly = corbeilleOuverte;
  el.tags.value = (n.tags || []).join(', ');
  el.tags.readOnly = corbeilleOuverte;
  el.carnet.value = n.carnet || '';
  el.carnet.disabled = corbeilleOuverte;
  el.btnEpingle.hidden = corbeilleOuverte;
  el.btnSupprimer.hidden = corbeilleOuverte;
  el.btnSource.hidden = corbeilleOuverte;
  majEpingle();
  el.btnSource.setAttribute('aria-pressed', 'false');
  afficherInfos();
  Editeur.charger(n.contenu, {
    lecture: corbeilleOuverte,
    termes: recherche.titres ? [] : recherche.termes,
  });
  el.statut.textContent = '';
  el.btnGrapheLocal.hidden = corbeilleOuverte;
  afficherPanneauLiens();
  if (!corbeilleOuverte) chargerContenus().catch(() => {});
}

function majEpingle() {
  const epingle = !!noteActive?.epingle;
  el.btnEpingle.textContent = epingle ? '★' : '☆';
  el.btnEpingle.setAttribute('aria-pressed', String(epingle));
  const libelle = epingle ? 'Retirer des raccourcis' : 'Ajouter aux raccourcis';
  el.btnEpingle.title = libelle;
  el.btnEpingle.setAttribute('aria-label', libelle);
}

async function ouvrirNote(id) {
  if (noteActive && noteActive.id === id) {
    el.app.dataset.ecran = 'note';
    return;
  }
  await enregistrerMaintenant();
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
  afficherNote();
  marquerActive();
  el.app.dataset.ecran = 'note';
}

function marquerActive() {
  for (const li of el.listeNotes.children) {
    const active = !!noteActive && li.dataset.id === noteActive.id;
    li.classList.toggle('active', active);
    if (active) li.setAttribute('aria-current', 'true'); else li.removeAttribute('aria-current');
  }
}

function fermerNote() {
  Editeur.arreterDictee();
  noteActive = null;
  el.panneauLiens.hidden = true;
  el.note.hidden = true;
  el.accueil.hidden = false;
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
  el.statut.textContent = 'Modifications en cours…';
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
  Editeur.marquerPropre();
  el.statut.textContent = 'Enregistrement…';
  fileSauvegarde = fileSauvegarde.then(async () => {
    try {
      const resultat = await api('PUT', '/api/notes/' + encodeURIComponent(note.id), changements, options);
      Object.assign(note, resultat);
      remplacerResume(resultat);
      if (noteActive === note) {
        el.statut.textContent = 'Enregistré à ' + formatHeure.format(new Date());
        if (el.titre.value.trim() === '' && resultat.titre) el.titre.placeholder = resultat.titre;
        afficherInfos();
      }
      afficherNavigation();
      afficherListe();
    } catch (e) {
      if (noteActive === note) el.statut.textContent = 'Non enregistré : ' + e.message;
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
  if (vue.type === 'carnet') donnees.carnet = vue.valeur || '';
  if (vue.type === 'pile') donnees.carnet = piles.find((p) => p.nom === vue.valeur)?.carnets[0] || '';
  if (vue.type === 'tag') donnees.tags = [vue.valeur];
  if (filtreTag) donnees.tags = [...new Set([...donnees.tags, filtreTag])];
  if (imposees.titre !== undefined) donnees.titre = imposees.titre;
  if (imposees.contenu !== undefined) donnees.contenu = imposees.contenu;
  if (imposees.carnet !== undefined) donnees.carnet = imposees.carnet;
  if (imposees.tags) donnees.tags = [...new Set([...donnees.tags, ...imposees.tags])];
  if (vue.type === 'corbeille') vue = { type: 'toutes', valeur: null };
  try {
    const note = await api('POST', '/api/notes', donnees);
    if (vue.type === 'raccourcis') {
      Object.assign(note, await api('PUT', '/api/notes/' + encodeURIComponent(note.id), { epingle: true }));
    }
    remplacerResume(note);
    noteActive = note;
    if (recherche.texte) effacerRecherche(false);
    afficherNavigation();
    afficherListe();
    afficherNote();
    el.app.dataset.ecran = 'note';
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

async function supprimerNoteActive() {
  if (!noteActive) return;
  const titre = el.titre.value.trim() || 'Sans titre';
  const ok = await confirmer({
    titre: 'Mettre cette note à la corbeille ?',
    texte: `« ${titre} » ira dans la corbeille. Vous pourrez la restaurer à tout moment.`,
    bouton: 'Mettre à la corbeille',
  });
  if (!ok) return;
  await enregistrerMaintenant();
  const id = noteActive.id;
  const suivante = voisine(id);
  try {
    await api('DELETE', '/api/notes/' + encodeURIComponent(id));
    retirerResume(id);
    corbeille = await api('GET', '/api/corbeille');
    noteActive = null;
    afficherNavigation();
    afficherListe();
    if (suivante) await ouvrirNote(suivante);
    else fermerNote();
    afficherAlerte(`« ${titre} » est dans la corbeille.`, 'info');
  } catch (e) {
    afficherAlerte('Impossible de supprimer la note : ' + e.message);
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
  const suivante = voisine(id);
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
    try {
      const resultats = await api('GET', `/api/recherche?q=${encodeURIComponent(texte)}${titres ? '&titres=1' : ''}`);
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
    try {
      contenus = await api('GET', '/api/contenus');
      contenusCharges = Date.now();
      reconstruireLiens(true);
      return contenus;
    } finally {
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
  if (note) return ouvrirNoteParId(note.id);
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

function sectionLiens(cle, titre, elements, action, vide) {
  const details = creer('details', 'liens-section');
  details.dataset.section = cle;
  details.open = sectionsLiensOuvertes.has(cle);
  const resume = creer('summary', null, `${titre} (${elements.length})`);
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
    sectionLiens('retroliens', 'Rétroliens', Liens.retroliens(n.id), null, 'Aucune note ne pointe vers celle-ci. Tapez [[ dans une autre note pour en créer.'),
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
  Editeur.remplacerContenu(lignes.join('\n').replace(/^\n+/, ''));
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
  if (ouvrir) return ouvrirNoteParId(ouvrir.dataset.ouvrir);
  const relier = e.target.closest('[data-relier]');
  if (!relier) return;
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

/* --- Ouverture rapide (Cmd + O) et choix d'un modèle --- */

let ouverture = { mode: 'ouvrir', elements: [], choix: 0 };

function ouvrirRapide(mode = 'ouvrir') {
  if (el.dialogueOuvrir.open) return;
  ouverture = { mode, elements: [], choix: 0 };
  el.ouvrirTitre.textContent = mode === 'modele' ? 'Nouvelle note depuis un modèle' : 'Ouvrir une note';
  el.ouvrirRecherche.placeholder = mode === 'modele' ? 'Nom du modèle…' : 'Titre de la note…';
  el.ouvrirRecherche.value = '';
  majOuverture();
  el.dialogueOuvrir.showModal();
  el.ouvrirRecherche.focus();
}

function majOuverture() {
  const brut = el.ouvrirRecherche.value.trim();
  const termes = normaliser(brut).split(/\s+/).filter(Boolean);
  const debut = normaliser(brut);
  const source = ouverture.mode === 'modele' ? modeles() : notes;
  const elements = source
    .filter((n) => termes.every((t) => normaliser(n.titre).includes(t)))
    .sort((a, b) => (normaliser(b.titre).startsWith(debut) - normaliser(a.titre).startsWith(debut))
      || (b.modifie || '').localeCompare(a.modifie || ''))
    .slice(0, 30)
    .map((n) => ({ id: n.id, titre: n.titre, carnet: n.carnet }));
  if (ouverture.mode === 'ouvrir' && brut && !source.some((n) => normaliser(n.titre).trim() === debut)) {
    elements.push({ nouvelle: true, titre: brut });
  }
  ouverture.elements = elements;
  ouverture.choix = 0;
  dessinerOuverture();
}

function dessinerOuverture() {
  const { elements, choix } = ouverture;
  if (!elements.length) {
    el.ouvrirListe.replaceChildren(creer('li', 'ouvrir-vide', ouverture.mode === 'modele' ? 'Aucun modèle ne correspond.' : 'Tapez un titre.'));
    return;
  }
  el.ouvrirListe.replaceChildren(...elements.map((e, i) => {
    const li = creer('li', 'ouvrir-element' + (i === choix ? ' choisi' : ''));
    li.setAttribute('role', 'option');
    li.setAttribute('aria-selected', String(i === choix));
    li.dataset.index = i;
    if (e.nouvelle) li.append(creer('span', 'ouvrir-nouvelle', `+ Créer la note « ${e.titre} »`));
    else {
      const titre = creer('span', 'ouvrir-element-titre');
      texteSurligne(titre, e.titre || 'Sans titre', normaliser(el.ouvrirRecherche.value).split(/\s+/).filter(Boolean));
      li.append(titre);
      if (e.carnet) li.append(creer('small', null, e.carnet));
    }
    return li;
  }));
  el.ouvrirListe.querySelector('.choisi')?.scrollIntoView({ block: 'nearest' });
}

async function validerOuverture(index) {
  const choix = ouverture.elements[index];
  if (!choix) return;
  el.dialogueOuvrir.close();
  fermerNavigation();
  if (ouverture.mode === 'modele') return creerDepuisModele(choix.id);
  if (choix.nouvelle) return creerNote({ titre: choix.titre });
  return ouvrirNoteParId(choix.id);
}

el.ouvrirRecherche.addEventListener('input', majOuverture);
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
  fermerNavigation();
  await enregistrerMaintenant();
  grapheCentre = centre;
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
  Graphe.afficher(el.grapheCanvas, { noeuds, aretes }, {
    couleur: couleurNoeud,
    centre: grapheCentre,
    surClic: async (id) => {
      fermerGraphe();
      await ouvrirNoteParId(id);
    },
  });
}

function fermerGraphe() {
  Graphe.arreter();
  el.vueGraphe.hidden = true;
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
el.vueGraphe.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') fermerGraphe();
});
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
  if (!el.vueGraphe.hidden) dessinerGraphe();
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
    zone: el.zone, source: el.source, barre: el.barreOutils, outilBloc: el.outilBloc, champFichier: el.fichier,
    btnDicter: el.btnDicter, dictee: el.dictee, dicteeTexte: el.dicteeTexte, dicteeArreter: el.dicteeArreter,
  },
  {
    surChangement: programmerSauvegarde,
    prefixe: () => (el.carnet.value ? '../' : ''),
    televerser,
    alerte: afficherAlerte,
    demanderLien: () => saisir({ titre: 'Insérer un lien', libelle: 'Adresse du lien', valeur: 'https://', bouton: 'Insérer' }),
    titres: titresPourLien,
    ouvrirLien,
    integrer: contenuIntegre,
  },
);

el.btnNouvelle.addEventListener('click', () => creerNote());
el.btnNouvelleAccueil.addEventListener('click', () => creerNote());
el.btnNouvelleOptions.addEventListener('click', (e) => {
  e.stopPropagation();
  ouvrirMenu(el.btnNouvelleOptions, 'nouvelle', null);
});
el.btnOuvrirRapide.addEventListener('click', () => ouvrirRapide());
el.btnGrapheLocal.addEventListener('click', () => noteActive && ouvrirGraphe(noteActive.id));
el.btnMenu.addEventListener('click', ouvrirNavigation);
el.btnFermerNavigation.addEventListener('click', fermerNavigation);
el.voile.addEventListener('click', fermerNavigation);
el.btnRetour.addEventListener('click', async () => {
  await enregistrerMaintenant();
  el.app.dataset.ecran = 'liste';
});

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
  if (e.key === 'Escape') effacerRecherche();
  if (e.key === 'Enter') {
    clearTimeout(minuteurRecherche);
    lancerRecherche();
  }
});
el.titresSeulement.addEventListener('change', lancerRecherche);

// Champs de la note
el.titre.addEventListener('input', programmerSauvegarde);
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
  const libelle = source ? 'Revenir à la note mise en forme' : 'Voir le Markdown';
  el.btnSource.title = libelle;
  el.btnSource.setAttribute('aria-label', libelle);
}

// Raccourcis clavier
document.addEventListener('keydown', (e) => {
  const cmd = e.metaKey || e.ctrlKey;
  if (e.key === 'Escape' && !el.menu.hidden) fermerMenu();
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
    el.recherche.focus();
  } else if (touche === 'o' && !e.shiftKey) {
    e.preventDefault();
    ouvrirRapide();
  } else if (touche === 'j' && e.shiftKey) {
    e.preventDefault();
    noteDuJour();
  }
});

// Changements faits hors de l'app (par Claude ou un éditeur de texte)
window.addEventListener('focus', async () => {
  if (modifications()) return;
  try {
    await fileSauvegarde;
    await chargerTout();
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
  DepotGithub.surEtat((etat, detail) => {
    el.etatSynchro.textContent = (ETATS_SYNCHRO[etat] || (() => ''))(detail);
    el.etatSynchro.dataset.etat = etat;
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

(async function demarrer() {
  try {
    if (EN_LIGNE) await demarrerEnLigne();
    const reprises = EN_LIGNE ? 0 : await migrerStockageLocal();
    await chargerTout();
    afficherNavigation();
    afficherListe();
    if (reprises) afficherAlerte(`${reprises} note${reprises > 1 ? 's' : ''} de l'ancienne version ${reprises > 1 ? 'ont' : 'a'} été transférée${reprises > 1 ? 's' : ''} dans vos fichiers.`, 'info');
  } catch (e) {
    if (EN_LIGNE) return afficherAlerte(`Impossible d'ouvrir vos notes : ${e.message}`);
    afficherAlerte('Le serveur de Mes Notes ne tourne pas. Double-cliquez sur « Mes Notes.command » dans le dossier du projet, puis rechargez la page.');
  }
})();
