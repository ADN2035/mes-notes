/*
 * atelier.js — les détails qui rendent le carnet évident.
 *
 *  - Capturer : partager vers l'app depuis le téléphone, dicter depuis l'icône, ouvrir hors ligne.
 *  - Une dictée qui vous connaît : les mots mal entendus sont corrigés d'après vos propres notes,
 *    et une note vocale prend un vrai titre, tiré de sa première phrase.
 *  - Retrouver et faire mûrir : « À faire » (toutes les cases non cochées), versions précédentes,
 *    découper une note qui parle de plusieurs choses, écouter une note, stades graine → pousse → projet.
 *  - Penser avec l'IA : « Copier pour une IA » (la note et celles qui s'y rattachent).
 *  - Ce que le carnet remarque, dans la marge : « c'est la quatrième fois » (une idée à laquelle on
 *    revient, à des semaines d'écart) et « cette idée tient debout » (une graine prête à devenir un projet).
 *
 * Même fichier dans Mes Notes et dans Carnet : les textes passent par tx() (traduits par Langue dans Carnet).
 * Il est chargé avant app.js et n'utilise l'état et les fonctions d'app.js (notes, noteActive, api,
 * creerNote…) qu'à l'exécution, une fois tout chargé. Tout est calculé dans le navigateur.
 */
const Atelier = (() => {
  const tx = (texte, ...valeurs) => (typeof Langue !== 'undefined'
    ? Langue.t(texte, ...valeurs)
    : texte.replace(/\{(\d+)\}/g, (_, i) => String(valeurs[i] ?? '')));
  const code = () => (typeof Langue !== 'undefined' ? Langue.code : 'fr');
  const locale = () => (typeof Langue !== 'undefined' ? Langue.locale : 'fr-FR');
  const $ = (id) => document.getElementById(id);
  const fabriquer = (balise, classe, texte) => {
    const e = document.createElement(balise);
    if (classe) e.className = classe;
    if (texte !== undefined) e.textContent = texte;
    return e;
  };
  const icone = (nom) => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', 'ic');
    svg.setAttribute('aria-hidden', 'true');
    const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
    use.setAttribute('href', '#' + nom);
    svg.append(use);
    return svg;
  };
  const cleCarnet = (n) => Liens.cle(n?.carnet || '');
  const estModeleN = (n) => cleCarnet(n) === Liens.cle(CARNET_MODELES);
  const resumeDe = (id) => notes.find((n) => n.id === id);
  const RE_TITRE_PROVISOIRE = /^(Note vocale|Voice note), /;

  /* =====================================================================
   * 1. Une dictée qui vous connaît
   * ===================================================================== */

  // Clé « phonétique » grossière, pour rapprocher un mot mal entendu de sa vraie forme :
  // « Kaneman » et « Kahneman » donnent tous les deux « kaneman ».
  function phonetique(mot) {
    return Liens.normaliser(mot).replace(/[^a-z]/g, '')
      .replace(/ph/g, 'f').replace(/h/g, '').replace(/y/g, 'i')
      .replace(/qu/g, 'k').replace(/c(?=[aou])/g, 'k').replace(/gu(?=[ei])/g, 'g')
      .replace(/(ai|ei|e)/g, 'e').replace(/(eau|au|o)/g, 'o')
      .replace(/(.)\1+/g, '$1');
  }

  function distance(a, b, plafond) {
    if (Math.abs(a.length - b.length) > plafond) return plafond + 1;
    let ligne = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let i = 1; i <= a.length; i++) {
      const suivante = [i];
      let mini = i;
      for (let j = 1; j <= b.length; j++) {
        suivante[j] = Math.min(ligne[j] + 1, suivante[j - 1] + 1, ligne[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        mini = Math.min(mini, suivante[j]);
      }
      if (mini > plafond) return plafond + 1;
      ligne = suivante;
    }
    return ligne[b.length];
  }

  let vocabulaire = null;
  let sourceVocabulaire = null;

  /** Vos mots à vous : les mots des titres et les noms écrits avec une majuscule au milieu d'une phrase. */
  function vocabulairePersonnel() {
    if (vocabulaire && sourceVocabulaire === contenus) return vocabulaire;
    const connus = new Set();
    const formes = new Map(); // clé phonétique → { forme, compte }
    const ajouter = (mot, poids) => {
      if (mot.length < 5) return;
      const cle = phonetique(mot);
      if (cle.length < 4) return;
      const e = formes.get(cle) || { forme: mot, compte: 0, variantes: new Map() };
      e.compte += poids;
      e.variantes.set(mot, (e.variantes.get(mot) || 0) + poids);
      // La forme la plus écrite gagne (« Kahneman » plutôt que « kahneman »).
      if (e.variantes.get(mot) > (e.variantes.get(e.forme) || 0)) e.forme = mot;
      formes.set(cle, e);
    };
    for (const n of notes) {
      for (const mot of (n.titre || '').match(/[\p{L}][\p{L}’'-]*/gu) || []) ajouter(mot, 3);
    }
    for (const texte of Object.values(contenus || {})) {
      for (const mot of Liens.normaliser(texte).match(/[a-z][a-z'-]*/g) || []) connus.add(mot);
      for (const m of texte.matchAll(/(^|[.!?…:\n]\s*|\s)(\p{Lu}[\p{L}’'-]{4,})/gu)) {
        if (/[.!?…:\n]/.test(m[1]) || m[1] === '') continue; // début de phrase : la majuscule ne dit rien
        ajouter(m[2], 1);
      }
    }
    for (const [cle, e] of formes) if (e.compte < 2) formes.delete(cle);
    vocabulaire = { connus, formes };
    sourceVocabulaire = contenus;
    return vocabulaire;
  }

  /** Remplace un mot inconnu de vos notes par le mot de votre vocabulaire qui s'en rapproche le plus. */
  function corrigerDictee(texte) {
    if (!contenus || !texte) return texte;
    const { connus, formes } = vocabulairePersonnel();
    return texte.replace(/[\p{L}][\p{L}’'-]{4,}/gu, (mot) => {
      if (connus.has(Liens.normaliser(mot))) return mot;
      const cle = phonetique(mot);
      const permis = cle.length >= 8 ? 2 : 1;
      let meilleur = null;
      let ecart = permis + 1;
      for (const [k, e] of formes) {
        if (k[0] !== cle[0]) continue;
        const d = distance(k, cle, permis);
        if (d < ecart || (d === ecart && meilleur && e.compte > meilleur.compte)) {
          ecart = d;
          meilleur = e;
        }
      }
      return meilleur && ecart <= permis ? meilleur.forme : mot;
    });
  }

  const AMORCES = /^(?:(?:alors|donc|bon|bah|ben|euh+|heu+|hum+|eh bien|bref|en fait|voil[aà]|ok(?:ay)?|ouais|oui|et|mais|so|well|um+|uh+|right|and|but|yeah)[\s,.…]+)+/i;

  /** Un titre court tiré de la première phrase d'un texte. */
  function titreDepuisTexte(texte) {
    const simple = (texte || '')
      .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
      .replace(/\[\[([^\]|#]+)[^\]]*\]\]/g, '$1')
      .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/^\s*(?:[-+*]|\d+[.)])\s+(?:\[[ xX]\]\s*)?/gm, '')
      .replace(/https?:\/\/\S+/g, ' ')
      .replace(/[*_`#>~|]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    let phrase = (simple.match(/^.*?[.!?…](?=\s|$)/) || [simple])[0];
    phrase = phrase.replace(AMORCES, '').replace(/[\s.!?…,;:]+$/, '').trim();
    if (!phrase) return '';
    let titre = '';
    for (const mot of phrase.split(' ')) {
      if ((titre + ' ' + mot).trim().length > 60 || titre.split(' ').length >= 9) break;
      titre = (titre + ' ' + mot).trim();
    }
    if (!titre) titre = phrase.slice(0, 60);
    if (titre.length < phrase.length) titre += '…';
    return titre[0].toLocaleUpperCase(locale()) + titre.slice(1);
  }

  const nommees = new Set();

  /** Une note vocale toute neuve prend un vrai titre dès que sa première phrase est dite. */
  function nommerNoteVocale() {
    const n = noteActive;
    if (!n || n.dansCorbeille || nommees.has(n.id)) return;
    if (!RE_TITRE_PROVISOIRE.test(el.titre.value.trim())) return;
    if (Date.now() - Date.parse(n.cree || 0) > 86400000) return; // une ancienne note, nommée ainsi exprès
    const texte = Editeur.contenu();
    const mots = texte.split(/\s+/).filter(Boolean).length;
    if (mots < 4 || (!/[.!?…]/.test(texte) && mots < 12)) return;
    const titre = titreDepuisTexte(texte);
    if (!titre) return;
    nommees.add(n.id);
    el.titre.value = titre;
    ajusterTitre();
    programmerSauvegarde();
  }

  /* =====================================================================
   * 2. Capturer : partage vers l'app, raccourcis de l'icône, hors ligne
   * ===================================================================== */

  const CACHE_PARTAGE = 'carnet-partage';

  function enregistrerServiceWorker() {
    // Seulement sur un vrai site : jamais en localhost (le serveur du Mac ne sert pas sw.js, et la démo de Carnet y tourne).
    if (!EN_LIGNE || ['localhost', '127.0.0.1'].includes(location.hostname) || !('serviceWorker' in navigator)) return;
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }

  function nettoyerAdresse(...cles) {
    const p = new URLSearchParams(location.search);
    for (const c of cles) p.delete(c);
    const reste = p.toString();
    history.replaceState(null, '', location.pathname + (reste ? '?' + reste : '') + location.hash);
  }

  /** Lancement par un raccourci de l'icône (?dicter, ?jour) ou par un partage (?partage). */
  async function traiterLancement() {
    const p = new URLSearchParams(location.search);
    if (p.has('dicter')) {
      nettoyerAdresse('dicter');
      return dicterNouvelleNote();
    }
    if (p.has('jour')) {
      nettoyerAdresse('jour');
      return noteDuJour();
    }
    if (p.has('partage')) {
      const id = p.get('partage');
      const direct = { titre: p.get('titre') || '', texte: p.get('texte') || '', lien: p.get('lien') || '' };
      nettoyerAdresse('partage', 'titre', 'texte', 'lien');
      return recevoirPartage(id, direct);
    }
    return null;
  }

  async function lirePartage(id) {
    if (!id || !/^[a-z0-9]+$/.test(id) || !('caches' in window)) return null;
    const cache = await caches.open(CACHE_PARTAGE);
    const base = new URL(`__partage/${id}/`, document.baseURI);
    const reponse = await cache.match(new URL('meta', base));
    if (!reponse) return null;
    const donnees = await reponse.json();
    const fichiers = [];
    for (const cle of donnees.fichiers || []) {
      const r = await cache.match(cle);
      if (!r) continue;
      const blob = await r.blob();
      fichiers.push(new File([blob], decodeURIComponent(r.headers.get('X-Nom') || 'fichier'), { type: blob.type }));
      await cache.delete(cle);
    }
    await cache.delete(new URL('meta', base));
    return { ...donnees, fichiers };
  }

  async function recevoirPartage(id, direct) {
    let donnees = null;
    try { donnees = await lirePartage(id); } catch { /* rien en attente */ }
    let { titre = '', texte = '', lien = '' } = donnees || direct;
    const fichiers = donnees?.fichiers || [];
    titre = titre.trim();
    texte = texte.trim();
    lien = lien.trim();
    // Android met souvent l'adresse dans le texte partagé.
    if (!lien) {
      const seul = texte.match(/^https?:\/\/\S+$/);
      if (seul) { lien = seul[0]; texte = ''; }
    }
    if (lien && texte.includes(lien)) lien = '';
    if (!titre && !texte && !lien && !fichiers.length) return null;
    const maintenant = new Date();
    const jour = new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'short' }).format(maintenant);
    const heure = code() === 'fr'
      ? `${maintenant.getHours()}h${String(maintenant.getMinutes()).padStart(2, '0')}`
      : new Intl.DateTimeFormat(locale(), { hour: 'numeric', minute: '2-digit' }).format(maintenant);
    const nomFichier = fichiers[0]?.name.replace(/\.[^.]+$/, '').trim() || '';
    const nomParlant = nomFichier && !/^(img|image|photo|pxl|dsc|screenshot|capture)?[\s_-]*[\d_\s-]+$/i.test(nomFichier);
    const titreNote = titre || titreDepuisTexte(texte) || (nomParlant ? nomFichier : '') || tx('Partagé, {0} à {1}', jour, heure);
    const contenu = [texte, lien].filter(Boolean).join('\n\n');
    const note = await creerNote({ titre: titreNote, contenu: contenu ? contenu + '\n' : '', neutre: true, sansFocus: true });
    if (!note) return null;
    if (fichiers.length) {
      Editeur.focus();
      await Editeur.joindreFichiers(fichiers);
    }
    return note;
  }

  /* =====================================================================
   * 3. À faire : toutes les cases non cochées, de toutes les notes
   * ===================================================================== */

  const RE_TACHE = /^(\s*(?:[-*+]|\d+[.)])\s+\[)( |x|X)(\]\s?)(.*)$/;
  let vueTaches = null;
  let listeTaches = null;
  let compteTaches = null;
  let noteARecharger = false;

  function tachesDe(texte) {
    const items = [];
    if (!texte || !texte.includes('[ ]')) return items;
    let dansCode = false;
    texte.split('\n').forEach((ligne, i) => {
      if (/^\s*(```|~~~)/.test(ligne)) { dansCode = !dansCode; return; }
      if (dansCode) return;
      const m = ligne.match(RE_TACHE);
      if (m && m[2] === ' ' && m[4].trim()) items.push({ ligne: i, texte: m[4].trim() });
    });
    return items;
  }

  function toutesLesTaches() {
    if (!contenus) return [];
    const groupes = [];
    for (const n of notes) {
      if (estModeleN(n)) continue;
      const items = tachesDe(contenus[n.id]);
      if (items.length) groupes.push({ note: n, items });
    }
    return groupes.sort((a, b) => (b.note.modifie || '').localeCompare(a.note.modifie || ''));
  }

  const texteDeTache = (t) => t
    .replace(/\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]+))?\]\]/g, (_, cible, alias) => alias || cible)
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/(\*\*|__|~~|`)/g, '')
    .replace(/(^|\s)[*_]([^*_]+)[*_]/g, '$1$2');

  function construireVueTaches() {
    if (vueTaches) return;
    vueTaches = fabriquer('section', 'vue-taches');
    vueTaches.id = 'vue-taches';
    vueTaches.hidden = true;
    vueTaches.setAttribute('aria-labelledby', 'taches-titre');
    const entete = fabriquer('header', 'taches-entete');
    const titre = fabriquer('h2', 'taches-titre', tx('À faire'));
    titre.id = 'taches-titre';
    compteTaches = fabriquer('p', 'taches-compte');
    const fermer = fabriquer('button', 'btn-icone');
    fermer.type = 'button';
    fermer.title = tx('Fermer (Échap)');
    fermer.setAttribute('aria-label', tx('Fermer la liste des choses à faire'));
    fermer.append(icone('i-fermer'));
    fermer.addEventListener('click', fermerTaches);
    entete.append(titre, compteTaches, fermer);
    listeTaches = fabriquer('div', 'taches-liste');
    vueTaches.append(entete, listeTaches);
    $('vue-graphe').after(vueTaches);
  }

  async function ouvrirTaches() {
    construireVueTaches();
    fermerVolets();
    basculerInfo(false);
    await enregistrerMaintenant();
    if (!el.vueGraphe.hidden) fermerGraphe();
    const fin = penser('rassembler');
    try { await chargerContenus(); } catch { /* hors ligne : on montre ce qu'on a */ } finally { fin(); }
    el.page.hidden = true;
    vueTaches.hidden = false;
    document.body.classList.add('taches-ouvertes');
    dessinerTaches();
    listeTaches.querySelector('input')?.focus({ preventScroll: true });
  }

  function fermerTaches() {
    if (!vueTaches || vueTaches.hidden) return false;
    vueTaches.hidden = true;
    el.page.hidden = false;
    document.body.classList.remove('taches-ouvertes');
    if (noteARecharger) {
      noteARecharger = false;
      if (noteActive) afficherNote();
    }
    return true;
  }

  function dessinerTaches() {
    const groupes = toutesLesTaches();
    const total = groupes.reduce((s, g) => s + g.items.length, 0);
    compteTaches.textContent = total
      ? tx(total > 1 ? '{0} choses à faire, dans {1} notes' : '{0} chose à faire, dans {1} note', total, groupes.length)
      : '';
    if (!groupes.length) {
      listeTaches.replaceChildren(fabriquer('p', 'taches-vide',
        tx('Rien à faire. Une case « [ ] » écrite dans n\'importe quelle note apparaîtra ici.')));
      return;
    }
    listeTaches.replaceChildren(...groupes.map(({ note, items }) => {
      const bloc = fabriquer('section', 'taches-note');
      const lien = fabriquer('button', 'taches-note-titre', note.titre || tx('Sans titre'));
      lien.type = 'button';
      lien.addEventListener('click', () => { fermerTaches(); ouvrirNoteParId(note.id); });
      const ul = fabriquer('ul', 'taches-items');
      for (const item of items) {
        const li = fabriquer('li', 'taches-item');
        const etiquette = fabriquer('label');
        const caseACocher = fabriquer('input');
        caseACocher.type = 'checkbox';
        caseACocher.addEventListener('change', () => cocher(note, item, li, caseACocher));
        etiquette.append(caseACocher, fabriquer('span', null, texteDeTache(item.texte)));
        li.append(etiquette);
        ul.append(li);
      }
      bloc.append(lien, ul);
      return bloc;
    }));
  }

  function appliquerContenu(id, resultat, contenu) {
    remplacerResume(resultat);
    if (contenus) contenus[id] = contenu;
    if (noteActive?.id === id) {
      Object.assign(noteActive, resultat, { contenu });
      // Pendant « À faire », la note est cachée : on la réaffichera en revenant.
      if (vueTaches && !vueTaches.hidden) noteARecharger = true;
      else afficherNote();
    }
    reconstruireLiens();
    afficherNavigation();
    afficherListe();
  }

  async function cocher(note, item, li, caseACocher) {
    caseACocher.disabled = true;
    try {
      await enregistrerMaintenant();
      const complete = await api('GET', '/api/notes/' + encodeURIComponent(note.id));
      const lignes = complete.contenu.split('\n');
      const correspond = (l) => { const m = l?.match(RE_TACHE); return m && m[2] === ' ' && m[4].trim() === item.texte; };
      let i = correspond(lignes[item.ligne]) ? item.ligne : lignes.findIndex(correspond);
      if (i < 0) {
        afficherAlerte(tx('Cette case a changé entre-temps : ouvrez la note pour la cocher.'));
        caseACocher.checked = false;
        caseACocher.disabled = false;
        return;
      }
      const avant = complete.contenu;
      lignes[i] = lignes[i].replace(RE_TACHE, '$1x$3$4');
      const apres = lignes.join('\n');
      const resultat = await api('PUT', '/api/notes/' + encodeURIComponent(note.id), { contenu: apres });
      li.classList.add('cochee');
      appliquerContenu(note.id, resultat, apres);
      setTimeout(() => { if (vueTaches && !vueTaches.hidden) dessinerTaches(); }, 600);
      const court = texteDeTache(item.texte);
      afficherAnnulation(tx('« {0} » est fait.', court.length > 40 ? court.slice(0, 40) + '…' : court), async () => {
        const r = await api('PUT', '/api/notes/' + encodeURIComponent(note.id), { contenu: avant });
        appliquerContenu(note.id, r, avant);
        if (vueTaches && !vueTaches.hidden) dessinerTaches();
      });
    } catch (e) {
      caseACocher.checked = false;
      caseACocher.disabled = false;
      afficherAlerte(tx('Impossible de cocher : {0}', e.message));
    }
  }

  let navTaches = null;
  function majNavigation() {
    if (!navTaches) {
      const jour = document.querySelector('.nav-element[data-outil="jour"]')?.closest('li');
      if (!jour) return;
      const li = fabriquer('li');
      navTaches = fabriquer('button', 'nav-element');
      navTaches.type = 'button';
      navTaches.title = tx('Toutes les cases non cochées de vos notes');
      navTaches.append(fabriquer('span', 'nav-nom', tx('À faire')), fabriquer('span', 'nav-compte'));
      navTaches.addEventListener('click', () => ouvrirTaches());
      li.append(navTaches);
      jour.after(li);
    }
    const total = contenus ? toutesLesTaches().reduce((s, g) => s + g.items.length, 0) : '';
    navTaches.querySelector('.nav-compte').textContent = total || '';
  }

  /* =====================================================================
   * 4. Remonter le temps : les versions précédentes d'une note
   * ===================================================================== */

  let dialogueVersions = null;

  function construireDialogueVersions() {
    if (dialogueVersions) return dialogueVersions;
    dialogueVersions = fabriquer('dialog', 'dialogue dialogue-versions');
    dialogueVersions.id = 'dialogue-versions';
    dialogueVersions.setAttribute('aria-labelledby', 'versions-titre');
    document.body.append(dialogueVersions);
    return dialogueVersions;
  }

  const dateVersion = (iso) => new Intl.DateTimeFormat(locale(), {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit',
  }).format(new Date(iso));

  function boutonsDialogue(...boutons) {
    const div = fabriquer('div', 'boutons');
    div.append(...boutons);
    return div;
  }

  function bouton(libelle, classe, faire) {
    const b = fabriquer('button', 'btn ' + classe, libelle);
    b.type = 'button';
    b.addEventListener('click', faire);
    return b;
  }

  async function ouvrirVersions() {
    const n = noteActive;
    if (!n || n.dansCorbeille) return;
    basculerInfo(false);
    await enregistrerMaintenant();
    const d = construireDialogueVersions();
    const fin = penser('rassembler');
    let liste;
    try {
      liste = await api('GET', `/api/notes/${encodeURIComponent(n.id)}/versions`);
    } catch (e) {
      afficherAlerte(tx('Impossible de lire les versions : {0}', e.message));
      return;
    } finally {
      fin();
    }
    const titre = fabriquer('h2', null, tx('Versions précédentes'));
    titre.id = 'versions-titre';
    const fermer = bouton(tx('Fermer'), 'btn-secondaire', () => d.close());
    if (!liste.length) {
      d.replaceChildren(titre, fabriquer('p', null, tx('Pas encore d\'autre version de cette note. Chaque version enregistrée apparaîtra ici.')), boutonsDialogue(fermer));
    } else {
      const ul = fabriquer('ul', 'versions-liste');
      for (const v of liste) {
        const li = fabriquer('li');
        const b = fabriquer('button', 'versions-item');
        b.type = 'button';
        b.append(fabriquer('span', 'versions-date', dateVersion(v.date)), fabriquer('span', 'versions-extrait', v.extrait || v.titre || ''));
        b.addEventListener('click', () => apercuVersion(n, v));
        li.append(b);
        ul.append(li);
      }
      d.replaceChildren(titre, fabriquer('p', 'versions-aide', tx('Choisissez une version pour la relire, puis la restaurer si vous voulez. La version actuelle reste dans l\'historique.')), ul, boutonsDialogue(fermer));
    }
    if (!d.open) d.showModal();
  }

  async function apercuVersion(n, v) {
    const d = dialogueVersions;
    const fin = penser('rassembler');
    let version;
    try {
      version = await api('GET', `/api/notes/${encodeURIComponent(n.id)}/versions?v=${encodeURIComponent(v.version)}`);
    } catch (e) {
      afficherAlerte(tx('Impossible de lire cette version : {0}', e.message));
      return;
    } finally {
      fin();
    }
    const titre = fabriquer('h2', null, tx('Version du {0}', dateVersion(v.date)));
    titre.id = 'versions-titre';
    const apercu = fabriquer('div', 'versions-apercu zone');
    if (version.titre) apercu.append(fabriquer('h1', 'versions-apercu-titre', version.titre));
    apercu.append(Markdown.rendre(version.contenu, {}));
    d.replaceChildren(titre, apercu, boutonsDialogue(
      bouton(tx('Retour'), 'btn-secondaire', () => ouvrirVersions()),
      bouton(tx('Restaurer cette version'), 'btn-primary', () => restaurerVersion(n, v, version)),
    ));
  }

  async function restaurerVersion(n, v, version) {
    dialogueVersions.close();
    if (noteActive?.id !== n.id) return;
    const avant = Editeur.contenu();
    const titreAvant = el.titre.value;
    Editeur.remplacerContenu(version.contenu);
    if (version.titre && version.titre !== el.titre.value.trim()) {
      el.titre.value = version.titre;
      ajusterTitre();
    }
    await enregistrerMaintenant();
    afficherAnnulation(tx('La version du {0} est revenue.', dateVersion(v.date)), async () => {
      if (noteActive?.id !== n.id) return;
      Editeur.remplacerContenu(avant);
      el.titre.value = titreAvant;
      ajusterTitre();
      await enregistrerMaintenant();
    });
  }

  /* =====================================================================
   * 5. Découper une note qui parle de plusieurs choses
   * ===================================================================== */

  const decoupagesProposes = new Set();

  /** Les morceaux d'un texte long dont les mots ne se recoupent presque pas (null s'il n'y a rien à couper). */
  function decouper(texte) {
    const voc = Liens.etat?.vocabulaire;
    if (!voc?.df || !texte) return null;
    const paragraphes = texte.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
    // Une note déjà structurée (titres, tableau, code, listes) a été rangée à la main : on n'y touche pas.
    if (paragraphes.some((p) => /^(#{1,6}\s|\||```|~~~|\s*[-*+]\s|\s*\d+[.)]\s)/m.test(p))) return null;
    const unites = [];
    paragraphes.forEach((p, numero) => {
      const phrases = p.length > 300 ? (p.match(/[^.!?…]+(?:[.!?…]+|$)/g) || [p]) : [p];
      for (const phrase of phrases) if (phrase.trim()) unites.push({ texte: phrase.trim(), paragraphe: numero });
    });
    const nombreMots = (u) => u.texte.split(/\s+/).length;
    if (unites.length < 4 || unites.reduce((s, u) => s + nombreMots(u), 0) < 90) return null;
    const idf = (m) => Math.log((voc.total + 1) / ((voc.df.get(m) || 0) + 1));
    const motsDe = unites.map((u) => Liens.motsUtiles(u.texte).filter((m) => (voc.df.get(m) || 0) <= voc.maxDf));
    const vecteur = (debut, fin) => {
      const v = new Map();
      for (let i = debut; i < fin; i++) for (const m of motsDe[i]) v.set(m, (v.get(m) || 0) + idf(m));
      return v;
    };
    const cosinus = (a, b) => {
      let produit = 0; let na = 0; let nb = 0;
      for (const [m, x] of a) { na += x * x; if (b.has(m)) produit += x * b.get(m); }
      for (const x of b.values()) nb += x * x;
      return na && nb ? produit / Math.sqrt(na * nb) : 1;
    };
    const mots = (debut, fin) => unites.slice(debut, fin).reduce((s, u) => s + nombreMots(u), 0);
    // Cherche la coupure la plus nette dans [debut, fin) ; recommence de chaque côté (3 morceaux au plus).
    const coupures = [];
    // Une seconde coupure doit être encore plus nette, entre des morceaux plus longs.
    const chercher = (debut, fin, profondeur) => {
      const minimum = profondeur ? 60 : 40;
      const seuil = profondeur ? 0.02 : 0.05;
      const candidates = [];
      for (let k = debut + 2; k <= fin - 2; k++) {
        if (mots(debut, k) < minimum || mots(k, fin) < minimum) continue;
        const gauche = vecteur(debut, k);
        const droite = vecteur(k, fin);
        if (gauche.size < 4 || droite.size < 4) continue;
        candidates.push({ k, s: cosinus(gauche, droite) });
      }
      if (!candidates.length) return;
      const plusBas = Math.min(...candidates.map((c) => c.s));
      if (plusBas >= seuil) return;
      // À peu près aussi nettes : un changement de paragraphe d'abord, sinon la plus proche du milieu.
      const milieu = mots(debut, fin) / 2;
      const proches = candidates.filter((c) => c.s <= plusBas + 0.01);
      const changement = proches.filter((c) => unites[c.k].paragraphe !== unites[c.k - 1].paragraphe);
      const meilleure = (changement.length ? changement : proches)
        .sort((x, y) => Math.abs(mots(debut, x.k) - milieu) - Math.abs(mots(debut, y.k) - milieu))[0];
      coupures.push(meilleure.k);
      if (profondeur < 1) {
        chercher(debut, meilleure.k, profondeur + 1);
        if (coupures.length < 2) chercher(meilleure.k, fin, profondeur + 1);
      }
    };
    chercher(0, unites.length, 0);
    if (!coupures.length) return null;
    coupures.sort((a, b) => a - b);
    const bornes = [0, ...coupures.slice(0, 2), unites.length];
    const morceaux = [];
    for (let i = 0; i < bornes.length - 1; i++) {
      const groupe = unites.slice(bornes[i], bornes[i + 1]);
      let texteMorceau = '';
      groupe.forEach((u, j) => {
        if (j > 0) texteMorceau += u.paragraphe === groupe[j - 1].paragraphe ? ' ' : '\n\n';
        texteMorceau += u.texte;
      });
      morceaux.push(texteMorceau.trim());
    }
    return morceaux.length > 1 ? morceaux : null;
  }

  /** Appelé quand « la suite de… » n'a rien trouvé : propose de séparer une note longue en plusieurs. */
  function proposerDecoupage(id) {
    if (decoupagesProposes.has(id) || noteActive?.id !== id || noteActive.dansCorbeille) return;
    const morceaux = decouper(Editeur.contenu());
    if (!morceaux) return;
    decoupagesProposes.add(id);
    afficherProposition(tx('Cette note semble parler de {0} sujets. Les séparer en {0} notes reliées ?', morceaux.length), [
      { libelle: tx('Séparer'), faire: () => separer(id, morceaux) },
      { libelle: tx('Garder ensemble'), faire: () => {} },
    ], 15000);
  }

  async function separer(id, morceaux) {
    if (noteActive?.id !== id) return;
    await enregistrerMaintenant();
    const source = noteActive;
    const titreAvant = el.titre.value;
    const avant = Editeur.contenu();
    const crees = [];
    try {
      for (const morceau of morceaux.slice(1)) {
        const note = await api('POST', '/api/notes', {
          titre: titreDepuisTexte(morceau) || tx('Sans titre'),
          contenu: morceau + '\n',
          carnet: source.carnet || '',
          tags: source.tags || [],
          stade: source.stade || '',
        });
        remplacerResume(note);
        crees.push(note);
      }
    } catch (e) {
      afficherAlerte(tx('Impossible de séparer la note : {0}', e.message));
      return;
    }
    if (noteActive?.id !== id) return;
    const liens = crees.map((n) => `[[${n.titre}]]`).join(', ');
    Editeur.remplacerContenu(`${morceaux[0]}\n\n${tx('Voir aussi :')} ${liens}\n`);
    if (RE_TITRE_PROVISOIRE.test(titreAvant.trim())) {
      const t = titreDepuisTexte(morceaux[0]);
      if (t) { el.titre.value = t; ajusterTitre(); nommees.add(id); }
    }
    await enregistrerMaintenant();
    chargerContenus(true).catch(() => {});
    afficherNavigation();
    afficherListe();
    afficherAnnulation(tx('Séparée en {0} notes reliées.', morceaux.length), async () => {
      for (const n of crees) {
        try { await api('DELETE', '/api/notes/' + encodeURIComponent(n.id)); } catch { /* déjà partie */ }
        retirerResume(n.id);
      }
      corbeille = await api('GET', '/api/corbeille');
      if (noteActive?.id === id) {
        Editeur.remplacerContenu(avant);
        el.titre.value = titreAvant;
        ajusterTitre();
        await enregistrerMaintenant();
      }
      afficherNavigation();
      afficherListe();
    });
  }

  /* =====================================================================
   * 6. Écouter une note (voix de l'appareil seulement : le texte ne part nulle part)
   * ===================================================================== */

  let lecture = null;

  function voixLocales() {
    const langue = code();
    return speechSynthesis.getVoices().filter((v) => v.localService && v.lang?.toLowerCase().startsWith(langue));
  }

  async function attendreVoix() {
    if (speechSynthesis.getVoices().length) return;
    await new Promise((resoudre) => {
      speechSynthesis.addEventListener('voiceschanged', resoudre, { once: true });
      setTimeout(resoudre, 1500);
    });
  }

  async function ecouter() {
    if (lecture) return arreterLecture();
    const n = noteActive;
    if (!n) return;
    if (!('speechSynthesis' in window)) return afficherAlerte(tx('Ce navigateur ne sait pas lire à voix haute.'));
    await attendreVoix();
    const voix = voixLocales();
    const choisie = voix.find((v) => v.default) || voix[0];
    if (!choisie) {
      return afficherAlerte(tx('Aucune voix de cette langue n\'est installée sur l\'appareil. (Les voix en ligne sont écartées : le texte ne quitte pas l\'appareil.)'));
    }
    const texte = [el.titre.value.trim(), el.zone.innerText].filter(Boolean).join('.\n').replace(/\n{2,}/g, '\n');
    const morceaux = [];
    for (const phrase of texte.match(/[^.!?…\n]+[.!?…]*\n?|\n/g) || []) {
      const p = phrase.trim();
      if (!p) continue;
      if (morceaux.length && (morceaux.at(-1) + ' ' + p).length < 220) morceaux[morceaux.length - 1] += ' ' + p;
      else morceaux.push(p);
    }
    if (!morceaux.length) return null;
    speechSynthesis.cancel();
    const jeton = {};
    lecture = jeton;
    morceaux.forEach((m, i) => {
      const u = new SpeechSynthesisUtterance(m);
      u.voice = choisie;
      u.lang = choisie.lang;
      if (i === morceaux.length - 1) u.onend = () => { if (lecture === jeton) finLecture(); };
      speechSynthesis.speak(u);
    });
    afficherProposition(tx('Lecture de « {0} »…', el.titre.value.trim() || tx('Sans titre')),
      [{ libelle: tx('Arrêter'), faire: arreterLecture }], 6 * 3600 * 1000);
    return null;
  }

  function finLecture() {
    lecture = null;
    if (el.alerte.textContent.includes('…')) el.alerte.hidden = true;
  }

  function arreterLecture() {
    if (!lecture) return;
    lecture = null;
    speechSynthesis.cancel();
    el.alerte.hidden = true;
  }

  /* =====================================================================
   * 7. Copier pour une IA : la note et celles qui s'y rattachent, prêtes à coller
   * ===================================================================== */

  const dateCourte = (iso) => (iso ? new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(iso)) : '');

  function enTete(n) {
    const morceaux = [];
    if (n.carnet) morceaux.push(tx('Carnet : {0}', n.carnet));
    if (n.tags?.length) morceaux.push(tx('Tags : {0}', n.tags.join(', ')));
    if (n.cree) morceaux.push(tx('créée le {0}', dateCourte(n.cree)));
    if (n.modifie && n.modifie !== n.cree) morceaux.push(tx('modifiée le {0}', dateCourte(n.modifie)));
    return morceaux.join(' · ');
  }

  async function copierPourIA() {
    const n = noteActive;
    if (!n) return;
    basculerInfo(false);
    await enregistrerMaintenant();
    const fin = penser('rassembler');
    try { await chargerContenus(); } catch { /* sans les liens */ } finally { fin(); }
    const titre = el.titre.value.trim() || tx('Sans titre');
    const lignes = [
      tx('Voici une note de mon carnet personnel, suivie des notes qui s\'y rattachent. Sers-t\'en comme contexte : c\'est ma pensée, avec mes mots.'),
      '', `# ${titre}`,
    ];
    const tete = enTete(n);
    if (tete) lignes.push(`*${tete}*`);
    lignes.push('', Editeur.contenu().trim());
    const vues = new Set([n.id]);
    const liees = [];
    let nombre = 1;
    let taille = 0;
    const MAX = 40000;
    const ajouter = (id, relation) => {
      if (vues.has(id)) return;
      vues.add(id);
      const r = resumeDe(id);
      if (!r || notePrivee(r) || estModeleN(r)) return;
      let texte = (contenus?.[id] || '').trim();
      if (texte.length > 6000) texte = texte.slice(0, 6000) + '\n[…]';
      if (taille + texte.length > MAX) return;
      taille += texte.length;
      nombre++;
      const t = enTete(r);
      liees.push('', `## ${r.titre || tx('Sans titre')}`, `*${relation}${t ? ' · ' + t : ''}*`, '', texte);
    };
    if (contenus) {
      for (const s of Liens.suites(n.id)) ajouter(s.id, tx('citée par cette note'));
      for (const r of Liens.retroliens(n.id)) ajouter(r.id, tx('mène à cette note'));
      for (const a of Liens.apparentees(n.id)) ajouter(a.id, tx('parle des mêmes choses'));
    }
    if (liees.length) lignes.push('', '---', '', `# ${tx('Les notes qui s\'y rattachent')}`, ...liees);
    const texte = lignes.join('\n') + '\n';
    try {
      await navigator.clipboard.writeText(texte);
    } catch {
      const zoneCopie = fabriquer('textarea');
      zoneCopie.value = texte;
      zoneCopie.style.cssText = 'position:fixed;opacity:0;top:0;left:0';
      document.body.append(zoneCopie);
      zoneCopie.select();
      document.execCommand('copy');
      zoneCopie.remove();
    }
    afficherProposition(tx(nombre > 1
      ? 'Copié : {0} notes, {1} caractères. Collez-le dans Claude, Gemini ou ChatGPT.'
      : 'Copié : {0} note, {1} caractères. Collez-le dans Claude, Gemini ou ChatGPT.', nombre, texte.length.toLocaleString(locale())), [], 6000);
  }

  /* =====================================================================
   * 8. Stades : graine → pousse → projet
   * ===================================================================== */

  const STADES = ['graine', 'pousse', 'projet'];
  const NOMS_STADES = () => ({ '': tx('Pas de stade'), graine: tx('Graine'), pousse: tx('Pousse'), projet: tx('Projet') });
  let choixStade = null;

  function construirePanneauInfo() {
    const panneau = el.panneauInfo;
    if (!panneau || choixStade) return;
    const ligne = fabriquer('label', 'info-ligne');
    choixStade = fabriquer('select');
    choixStade.id = 'stade';
    choixStade.setAttribute('aria-label', tx('Stade de l\'idée'));
    for (const [valeur, nom] of Object.entries(NOMS_STADES())) {
      const option = fabriquer('option', null, nom);
      option.value = valeur;
      choixStade.append(option);
    }
    choixStade.addEventListener('change', () => changerStade(choixStade.value));
    ligne.append(fabriquer('span', null, tx('Stade')), choixStade);
    const tags = $('tags')?.closest('.info-ligne');
    (tags || panneau.firstElementChild).after(ligne);

    const actions = panneau.querySelector('.info-actions');
    const action = (nom, libelle, faire) => {
      const b = fabriquer('button', 'info-action');
      b.type = 'button';
      b.append(icone(nom), fabriquer('span', 'libelle', libelle));
      b.addEventListener('click', faire);
      return b;
    };
    const supprimer = $('btn-supprimer');
    const nouveaux = [
      action('i-copier', tx('Copier pour une IA'), () => copierPourIA()),
      action('i-ecouter', tx('Écouter cette note'), () => { basculerInfo(false); ecouter(); }),
      action('i-horloge', tx('Versions précédentes'), () => ouvrirVersions()),
    ];
    for (const b of nouveaux) b.dataset.atelier = '';
    if (supprimer) supprimer.before(...nouveaux);
    else actions.append(...nouveaux);
  }

  async function changerStade(stade) {
    const n = noteActive;
    if (!n || n.dansCorbeille) return;
    try {
      const resultat = await api('PUT', '/api/notes/' + encodeURIComponent(n.id), { stade });
      n.stade = resultat.stade;
      remplacerResume(resultat);
      afficherAccueilGraines();
      afficherListe();
    } catch (e) {
      afficherAlerte(tx('Impossible de changer le stade : {0}', e.message));
      choixStade.value = n.stade || '';
    }
  }

  let boutonGraines = null;
  let listeGraines = null;

  function afficherAccueilGraines() {
    const pied = document.querySelector('.accueil-pied');
    if (!pied) return;
    if (!boutonGraines) {
      boutonGraines = fabriquer('button', 'lien-discret');
      boutonGraines.type = 'button';
      boutonGraines.setAttribute('aria-expanded', 'false');
      boutonGraines.addEventListener('click', () => {
        const ouvert = listeGraines.hidden;
        listeGraines.hidden = !ouvert;
        boutonGraines.setAttribute('aria-expanded', String(ouvert));
        if (ouvert) remplirGraines();
      });
      pied.append(boutonGraines);
      listeGraines = fabriquer('ul', 'accueil-recentes accueil-graines');
      listeGraines.hidden = true;
      (document.getElementById('accueil-recentes') || pied).after(listeGraines);
    }
    const graines = notes.filter((n) => n.stade === 'graine');
    boutonGraines.hidden = !graines.length;
    boutonGraines.textContent = tx('À faire mûrir ({0})', graines.length);
    if (!listeGraines.hidden) remplirGraines();
  }

  function remplirGraines() {
    const graines = notes.filter((n) => n.stade === 'graine')
      .sort((a, b) => (b.cree || '').localeCompare(a.cree || '')).slice(0, 8);
    listeGraines.replaceChildren(...graines.map((n) => {
      const li = fabriquer('li');
      const b = fabriquer('button', 'accueil-recente', n.titre || tx('Sans titre'));
      b.type = 'button';
      b.addEventListener('click', () => ouvrirNoteParId(n.id));
      li.append(b);
      return li;
    }));
  }

  /* =====================================================================
   * 9. Ce que le carnet remarque (dans la marge, au-dessus du murmure)
   * ===================================================================== */

  const JOUR = 86400000;
  const ECART_MOMENTS = 21 * JOUR;   // deux notes à moins de 3 semaines : le même moment
  const SEUIL_RETOUR = 0.22;         // ressemblance minimale (TF-IDF, mesuré sur ~400 notes)
  const CLE_ECARTEES = 'carnet-tient-debout-ecartees';
  const ORDINAUX = {
    fr: ['', 'première', 'deuxième', 'troisième', 'quatrième', 'cinquième', 'sixième', 'septième', 'huitième', 'neuvième', 'dixième'],
    en: ['', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth'],
  };
  const ordinal = (n) => ORDINAUX[code()]?.[n] || (code() === 'en' ? `${n}th` : `${n}ᵉ`);
  const moisAnnee = (t) => new Intl.DateTimeFormat(locale(), { month: 'short', year: 'numeric' }).format(new Date(t));
  const dateLongue = (t) => new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(t));

  /** Notes qui ne comptent pas : modèles, notes privées, sommaires et revues (elles ressemblent à tout). */
  function horsRemarques(n) {
    return !n || Liens.estModele(n) || notePrivee(n) || cleCarnet(n) === Liens.cle('Sommaires') || (n.tags || []).includes('revue');
  }

  /** Les moments où l'on est revenu à l'idée de cette note : [{ debut, notes: [{ id, date }] }], dans l'ordre. */
  function retours(n, texte) {
    if (horsRemarques(n) || !Liens.etat.vocabulaire?.index) return null;
    const exclure = new Set([n.id]);
    for (const autre of notes) if (horsRemarques(autre)) exclure.add(autre.id);
    const proches = Liens.proches(`${n.titre || ''}\n${texte}`, { exclure, max: 12, seuil: SEUIL_RETOUR });
    const datees = proches.map((p) => ({ id: p.id, date: Date.parse(resumeDe(p.id)?.cree || '') })).filter((x) => x.date);
    const toutes = [...datees, { id: n.id, date: Date.parse(n.cree || '') || Date.now() }].sort((a, b) => a.date - b.date);
    const moments = [];
    for (const x of toutes) {
      const dernier = moments[moments.length - 1];
      if (dernier && x.date - dernier.fin < ECART_MOMENTS) {
        dernier.notes.push(x);
        dernier.fin = x.date;
      } else {
        moments.push({ debut: x.date, fin: x.date, notes: [x] });
      }
    }
    return moments.length >= 3 ? moments : null;
  }

  function ecartees() {
    try { return new Set(JSON.parse(localStorage.getItem(CLE_ECARTEES) || '[]')); } catch { return new Set(); }
  }

  /** Une graine ou une pousse qui a assez de substance pour devenir un projet : ses raisons, ou null. */
  function tientDebout(n, texte, moments) {
    if (!n || n.dansCorbeille || !['graine', 'pousse'].includes(n.stade) || ecartees().has(`${n.id}:${n.stade}`)) return null;
    if (horsRemarques(n)) return null;
    const mots = (texte.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) || []).length;
    if (mots < 180) return null;
    const relies = new Set([...Liens.retroliens(n.id), ...Liens.suites(n.id)].map((l) => l.id));
    relies.delete(n.id);
    const jours = Math.round(((Date.parse(n.modifie || '') || Date.now()) - (Date.parse(n.cree || '') || Date.now())) / JOUR);
    const raisons = [txn(mots, '{0} mot', '{0} mots')];
    let signes = 0;
    if (relies.size >= 2) { signes++; raisons.push(txn(relies.size, 'reliée à {0} note', 'reliée à {0} notes')); }
    if (jours >= 5) {
      signes++;
      raisons.push(jours >= 730 ? tx('reprise sur {0} ans', Math.round(jours / 365))
        : jours >= 60 ? tx('reprise sur {0} mois', Math.round(jours / 30.4))
          : jours >= 14 ? tx('reprise sur {0} semaines', Math.round(jours / 7))
            : tx('reprise sur {0} jours', jours));
    }
    if (moments) { signes++; raisons.push(tx('revenue {0} fois', moments.length)); }
    return signes >= 2 ? raisons : null;
  }

  function txn(n, un, plusieurs) {
    const singulier = code() === 'en' ? n === 1 : n <= 1;
    const modele = singulier ? un : plusieurs;
    return tx(modele, n.toLocaleString(locale()));
  }

  let dernieresRemarques = { cle: null, boite: null };

  /**
   * Les remarques à poser en haut de la marge de la note ouverte (un élément, vide s'il n'y a rien
   * à dire). Recalculées à chaque mise à jour de la marge, mais l'élément ne change (et ne réapparaît
   * en fondu) que si ce qu'il dit change.
   */
  function remarques() {
    const n = noteActive;
    if (!n || n.dansCorbeille || !Liens.etat.notes.has(n.id)) return fabriquer('div', 'remarques');
    const texte = Editeur.contenu();
    const moments = retours(n, texte);
    const raisons = tientDebout(n, texte, moments);
    const cle = JSON.stringify([n.id, n.stade, code(), raisons, moments && moments.map((m) => m.notes.map((x) => x.id))]);
    if (cle === dernieresRemarques.cle) {
      dernieresRemarques.boite.classList.remove('nouvelle');
      return dernieresRemarques.boite;
    }
    const boite = fabriquer('div', 'remarques nouvelle');
    if (raisons) boite.append(ligneTientDebout(n, raisons));
    if (moments) boite.append(ligneRetours(n, moments));
    dernieresRemarques = { cle, boite };
    return boite;
  }

  function ligneRetours(n, moments) {
    const ligne = fabriquer('p', 'remarque remarque-retours');
    const ici = moments.findIndex((m) => m.notes.some((x) => x.id === n.id));
    const derniere = ici === moments.length - 1;
    const phrase = derniere
      ? tx('∴ c\'est la {0} fois que vous revenez à cette idée', ordinal(moments.length))
      : tx('∴ vous êtes revenu à cette idée {0} fois', moments.length);
    ligne.append(fabriquer('span', 'remarque-phrase', phrase));
    const dates = fabriquer('span', 'remarque-dates');
    dates.textContent = (code() === 'en' ? ': ' : ' : ') + moments.slice(-5).map((m) => moisAnnee(m.debut)).join(', ');
    const voir = fabriquer('button', 'remarque-action', tx('les voir'));
    voir.type = 'button';
    voir.title = tx('Les notes où revient cette idée, dans l\'ordre');
    voir.addEventListener('click', () => ouvrirRetours(n, moments));
    ligne.append(dates, ' ', voir);
    return ligne;
  }

  function ligneTientDebout(n, raisons) {
    const ligne = fabriquer('p', 'remarque remarque-debout');
    ligne.append(fabriquer('span', 'remarque-phrase', tx('∴ cette idée tient debout')));
    ligne.append(fabriquer('span', 'remarque-raisons', raisons.join(' · ')));
    const actions = fabriquer('span', 'remarque-actions');
    const projet = fabriquer('button', 'remarque-action remarque-principale', tx('En faire un projet'));
    projet.type = 'button';
    projet.addEventListener('click', async () => {
      await changerStade('projet');
      majNote();
      afficherPanneauLiens();
      afficherAlerte(tx('« {0} » est maintenant un projet.', n.titre || tx('Sans titre')), 'info');
    });
    const plusTard = fabriquer('button', 'remarque-action', tx('pas encore'));
    plusTard.type = 'button';
    plusTard.title = tx('Ne plus le proposer pour cette note à ce stade');
    plusTard.addEventListener('click', () => {
      const liste = ecartees();
      liste.add(`${n.id}:${n.stade}`);
      try { localStorage.setItem(CLE_ECARTEES, JSON.stringify([...liste].slice(-500))); } catch { /* navigation privée */ }
      ligne.remove();
    });
    actions.append(projet, plusTard);
    ligne.append(actions);
    return ligne;
  }

  let dialogueRetours = null;

  /** Les notes où revient l'idée, de la plus ancienne à la plus récente. */
  function ouvrirRetours(n, moments) {
    if (!dialogueRetours) {
      dialogueRetours = fabriquer('dialog', 'dialogue dialogue-versions dialogue-retours');
      dialogueRetours.setAttribute('aria-labelledby', 'retours-titre');
      document.body.append(dialogueRetours);
    }
    const d = dialogueRetours;
    const titre = fabriquer('h2', null, tx('{0} fois la même idée', moments.length));
    titre.id = 'retours-titre';
    const ul = fabriquer('ul', 'versions-liste retours-liste');
    for (const m of moments) {
      for (const x of m.notes) {
        const resume = resumeDe(x.id);
        if (!resume) continue;
        const li = fabriquer('li');
        const b = fabriquer('button', 'versions-item');
        b.type = 'button';
        const tete = fabriquer('span', 'versions-date', dateLongue(x.date));
        if (x.id === n.id) tete.append(fabriquer('span', 'retours-ici', ' · ' + tx('cette note')));
        b.append(tete, fabriquer('span', 'retours-titre-note', resume.titre || tx('Sans titre')),
          fabriquer('span', 'versions-extrait', resume.extrait || ''));
        b.addEventListener('click', () => {
          d.close();
          if (x.id !== n.id) ouvrirNoteParId(x.id);
        });
        li.append(b);
        ul.append(li);
      }
    }
    const aide = fabriquer('p', 'versions-aide', tx('Des notes écrites à des semaines d\'écart, qui parlent de la même chose. Rien n\'est relié tout seul : ouvrez-les, et reliez-les si vous voulez.'));
    d.replaceChildren(titre, aide, ul, boutonsDialogue(bouton(tx('Fermer'), 'btn-secondaire', () => d.close())));
    if (!d.open) d.showModal();
  }

  /* =====================================================================
   * Branchements avec app.js
   * ===================================================================== */

  /** Les commandes de la palette ⌘K ajoutées par l'atelier. */
  function commandes(n) {
    return [
      { cle: 'atelier-taches', libelle: tx('À faire : toutes les cases non cochées'), icone: 'i-cases', mots: 'taches todo cases cocher a faire liste' },
      n && { cle: 'atelier-copier', libelle: tx('Copier pour une IA'), icone: 'i-copier', mots: 'claude gemini chatgpt contexte presse papiers ia llm' },
      n && { cle: 'atelier-ecouter', libelle: lecture ? tx('Arrêter la lecture') : tx('Écouter cette note'), icone: 'i-ecouter', mots: 'lire voix haute audio lecture' },
      n && { cle: 'atelier-versions', libelle: tx('Versions précédentes de cette note'), icone: 'i-horloge', mots: 'historique annuler revenir temps restaurer' },
      n && n.stade !== 'pousse' && { cle: 'atelier-stade-pousse', libelle: tx('Cette idée pousse'), icone: 'i-plume', mots: 'stade graine pousse murir' },
      n && n.stade !== 'projet' && { cle: 'atelier-stade-projet', libelle: tx('Cette idée devient un projet'), icone: 'i-plume', mots: 'stade projet murir' },
      { cle: 'atelier-vue-graine', libelle: tx('Graines à faire mûrir'), icone: 'i-plume', mots: 'stade graine idees nouvelles' },
      { cle: 'atelier-vue-pousse', libelle: tx('Idées qui poussent'), icone: 'i-plume', mots: 'stade pousse' },
      { cle: 'atelier-vue-projet', libelle: tx('Projets'), icone: 'i-plume', mots: 'stade projet' },
    ].filter(Boolean);
  }

  function executer(cle) {
    switch (cle) {
      case 'atelier-taches': return ouvrirTaches();
      case 'atelier-copier': return copierPourIA();
      case 'atelier-ecouter': return ecouter();
      case 'atelier-versions': return ouvrirVersions();
      case 'atelier-stade-pousse': return changerStade('pousse').then(majNote);
      case 'atelier-stade-projet': return changerStade('projet').then(majNote);
      default: {
        const stade = cle.match(/^atelier-vue-(graine|pousse|projet)$/)?.[1];
        if (stade) return choisirVue('stade', stade);
        return undefined;
      }
    }
  }

  function nomStade(stade) {
    return { graine: tx('Graines à faire mûrir'), pousse: tx('Idées qui poussent'), projet: tx('Projets') }[stade] || stade;
  }

  /** À chaque note affichée. */
  function majNote() {
    construirePanneauInfo();
    const n = noteActive;
    if (!choixStade || !n) return;
    choixStade.value = STADES.includes(n.stade) ? n.stade : '';
    choixStade.disabled = !!n.dansCorbeille;
    for (const b of el.panneauInfo.querySelectorAll('[data-atelier]')) b.hidden = !!n.dansCorbeille;
    fermerTaches();
  }

  /** En quittant une note. */
  function quitterNote() {
    arreterLecture();
  }

  function initialiser() {
    enregistrerServiceWorker();
    construirePanneauInfo();
    majNavigation();
  }

  return {
    initialiser, traiterLancement, corrigerDictee, nommerNoteVocale, titreDepuisTexte, decouper,
    proposerDecoupage, ouvrirTaches, fermerTaches, majNavigation, majNote, quitterNote,
    afficherAccueilGraines, commandes, executer, nomStade, copierPourIA, ecouter, arreterLecture,
    ouvrirVersions, tachesDe, phonetique, recevoirPartage, remarques, retours, tientDebout,
  };
})();
