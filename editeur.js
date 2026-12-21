'use strict';

/*
 * Éditeur visuel « comme Evernote » : on écrit directement dans la note mise
 * en forme. Le contenu reste stocké en Markdown : Markdown.rendre() pour
 * afficher, Markdown.depuisDom() pour enregistrer.
 *
 * Une note n'est réécrite que si on la modifie vraiment (estSale()).
 * Le collage de HTML passe par Markdown (HTML → Markdown → éléments sûrs) :
 * aucun script ni attribut d'une page web n'entre dans l'éditeur.
 */
const Editeur = (() => {
  let zone, source, barre, outilBloc, champFichier;
  let blocs, blocsPlus, blocsMenu;     // « + » dans la marge d'une ligne vide
  let btnDicter, bandeauDictee, texteDictee;
  let options = {};
  let sale = false;
  let modeSource = false;
  let lectureSeule = false;

  const BLOCS_STYLE = ['H1', 'H2', 'H3', 'BLOCKQUOTE', 'PRE', 'P'];

  function initialiser(elements, opts) {
    ({ zone, source, barre, outilBloc = null, champFichier, blocs = null } = elements);
    ({ btnDicter, dictee: bandeauDictee, dicteeTexte: texteDictee } = elements);
    blocsPlus = blocs?.querySelector('.blocs-plus') || null;
    blocsMenu = blocs?.querySelector('.blocs-menu') || null;
    options = opts;
    elements.dicteeArreter?.addEventListener('click', arreterDictee);
    initialiserEncre();
    document.execCommand('defaultParagraphSeparator', false, 'p');

    zone.addEventListener('input', (e) => {
      deposerEncre(e);
      aplatirParagraphes();
      normaliserTaches();
      changer();
      suivreCompletion();
      positionnerOutils();
    });
    zone.addEventListener('blur', () => {
      setTimeout(fermerCompletion, 150);
      setTimeout(positionnerOutils, 0);
    });
    zone.addEventListener('change', (e) => {
      if (e.target.matches('input[type="checkbox"]')) {
        e.target.closest('li')?.classList.toggle('faite', e.target.checked);
        changer();
      }
    });
    zone.addEventListener('keydown', touche);
    zone.addEventListener('click', clicLien);
    zone.addEventListener('paste', coller);
    zone.addEventListener('dragover', (e) => {
      if (!lectureSeule && e.dataTransfer?.types.includes('Files')) e.preventDefault();
    });
    zone.addEventListener('drop', deposer);
    source.addEventListener('input', changer);

    // Garder la sélection (et le curseur) quand on clique sur un bouton des barres.
    for (const barreOutils of [barre, blocs].filter(Boolean)) {
      barreOutils.addEventListener('mousedown', (e) => {
        if (e.target.closest('button')) e.preventDefault();
      });
      barreOutils.addEventListener('click', clicOutil);
    }
    outilBloc?.addEventListener('change', () => {
      zone.focus();
      document.execCommand('formatBlock', false, '<' + outilBloc.value + '>');
      normaliserTaches();
      changer();
    });
    // La barre suit le texte sélectionné quand la page défile ou change de taille.
    document.addEventListener('scroll', positionnerOutils, true);
    window.addEventListener('resize', positionnerOutils);
    champFichier.addEventListener('change', async () => {
      for (const fichier of champFichier.files) await insererFichier(fichier);
      champFichier.value = '';
    });
    document.addEventListener('selectionchange', suivreSelection);
  }

  function changer() {
    sale = true;
    options.surChangement?.();
  }

  /* ---------- Contenu ---------- */

  function charger(markdown, { termes = [], lecture = false } = {}) {
    arreterDictee({ abandonner: true });
    lectureSeule = lecture;
    modeSource = false;
    fermerCompletion();
    effacerEncre();
    zone.replaceChildren(Markdown.rendre(markdown || '', { casesActives: !lecture, integrer: options.integrer }));
    if (!lecture && !zone.firstChild) zone.append(paragrapheVide());
    zone.contentEditable = lecture ? 'false' : 'true';
    zone.hidden = false;
    source.hidden = true;
    barre.hidden = lecture;
    cacherOutils();
    sale = false;
    zone.scrollTop = 0;
    if (termes.length) {
      const premier = surligner(termes);
      premier?.scrollIntoView({ block: 'center' });
    }
  }

  function contenu() {
    if (modeSource) return source.value;
    return Markdown.depuisDom(zone, { prefixe: options.prefixe?.() || '' });
  }

  /** Remplace tout le contenu (ex. « Relier » une note apparentée) ; compte comme une modification. */
  function remplacerContenu(markdown) {
    if (lectureSeule) return;
    if (modeSource) source.value = markdown;
    else {
      effacerEncre();
      zone.replaceChildren(Markdown.rendre(markdown, { casesActives: true, integrer: options.integrer }));
    }
    changer();
  }

  function estSale() { return sale; }
  function marquerPropre() { sale = false; }
  function enModeSource() { return modeSource; }

  function basculerSource() {
    arreterDictee({ abandonner: true });
    if (!modeSource) {
      source.value = contenu();
      zone.hidden = true;
      source.hidden = false;
      barre.classList.add('desactivee');
      modeSource = true;
      cacherOutils();
      source.focus();
    } else {
      zone.replaceChildren(Markdown.rendre(source.value, { casesActives: !lectureSeule, integrer: options.integrer }));
      source.hidden = true;
      zone.hidden = false;
      barre.classList.remove('desactivee');
      modeSource = false;
    }
    return modeSource;
  }

  function focus() {
    (modeSource ? source : zone).focus();
  }

  /* ---------- Barre d'outils ---------- */

  function clicOutil(e) {
    if (e.target.closest('.blocs-plus')) {
      basculerMenuBlocs();
      return;
    }
    const bouton = e.target.closest('button[data-commande], button[data-bloc]');
    if (!bouton) return;
    if (bouton.dataset.bloc) basculerBloc(bouton.dataset.bloc);
    else commande(bouton.dataset.commande);
    fermerMenuBlocs();
    positionnerOutils();
  }

  /** Titre, citation, bloc de code… ; le même bouton une seconde fois rend un paragraphe. */
  function basculerBloc(balise) {
    if (lectureSeule || modeSource) return;
    zone.focus();
    const bloc = blocCourant();
    const actuel = bloc ? bloc.tagName.toLowerCase() : 'p';
    document.execCommand('formatBlock', false, '<' + (actuel === balise ? 'p' : balise) + '>');
    aplatirParagraphes();
    normaliserTaches();
    changer();
  }

  /* --- Barre flottante (texte sélectionné) et « + » (ligne vide) --- */

  function cacherOutils() {
    barre?.classList.remove('visible');
    if (blocs) blocs.hidden = true;
    fermerMenuBlocs();
  }

  function fermerMenuBlocs() {
    if (!blocsMenu) return;
    blocsMenu.hidden = true;
    blocsPlus?.setAttribute('aria-expanded', 'false');
  }

  function basculerMenuBlocs() {
    if (!blocsMenu) return;
    const ouvrir = blocsMenu.hidden;
    blocsMenu.hidden = !ouvrir;
    blocsPlus.setAttribute('aria-expanded', String(ouvrir));
  }

  /** Le bloc de premier niveau de la zone qui contient le curseur. */
  /* ---------- Encre fraîche et crayon ----------
   * Le texte tapé depuis le dernier enregistrement est d'un violet plus vif (encre fraîche) ;
   * il « sèche » quand il est à l'abri. Le texte provisoire de la dictée est au crayon.
   * Tout passe par l'API de surlignage du navigateur (CSS Custom Highlight) : rien dans le DOM,
   * donc rien dans le Markdown. Sans cette API, il ne se passe rien. */

  const SURLIGNAGES = typeof CSS !== 'undefined' && !!CSS.highlights && typeof Highlight === 'function';
  const ETAPES_SECHAGE = ['encre-sechage-1', 'encre-sechage-2'];
  const encre = {};          // nom → Highlight
  let plagesFraiches = [];   // Range vivantes du texte tapé depuis le dernier lot
  let crayon = null;

  function initialiserEncre() {
    if (!SURLIGNAGES) return;
    for (const nom of ['encre-fraiche', ...ETAPES_SECHAGE]) {
      encre[nom] = new Highlight();
      CSS.highlights.set(nom, encre[nom]);
    }
  }

  function encrePossible() { return SURLIGNAGES; }

  function deposerEncre(e) {
    if (!SURLIGNAGES || !e.data || e.inputType === 'insertCompositionText' || !/^insert/.test(e.inputType)) return;
    const selection = document.getSelection();
    if (!selection.rangeCount) return;
    const curseur = selection.getRangeAt(0);
    const noeud = curseur.endContainer;
    if (noeud.nodeType !== Node.TEXT_NODE || !zone.contains(noeud)) return;
    const fin = curseur.endOffset;
    const debut = fin - e.data.length;
    if (debut < 0) return;
    // Une frappe qui prolonge la précédente agrandit la même plage.
    const derniere = plagesFraiches[plagesFraiches.length - 1];
    if (derniere && derniere.endContainer === noeud && derniere.endOffset === debut) {
      derniere.setEnd(noeud, fin);
      encre['encre-fraiche'].delete(derniere);
      encre['encre-fraiche'].add(derniere);
      return;
    }
    const plage = document.createRange();
    plage.setStart(noeud, debut);
    plage.setEnd(noeud, fin);
    plagesFraiches.push(plage);
    encre['encre-fraiche'].add(plage);
  }

  /** Les plages tapées depuis le dernier appel : le lot qui part à l'enregistrement. */
  function lotEncre() {
    const lot = plagesFraiches;
    plagesFraiches = [];
    return lot;
  }

  /** L'encre de ce lot sèche, en deux temps. */
  function secherEncre(lot) {
    if (!SURLIGNAGES || !lot?.length) return;
    const vite = matchMedia('(prefers-reduced-motion: reduce)').matches;
    for (const p of lot) encre['encre-fraiche'].delete(p);
    if (vite) return;
    for (const p of lot) encre[ETAPES_SECHAGE[0]].add(p);
    setTimeout(() => {
      for (const p of lot) { encre[ETAPES_SECHAGE[0]].delete(p); encre[ETAPES_SECHAGE[1]].add(p); }
      setTimeout(() => { for (const p of lot) encre[ETAPES_SECHAGE[1]].delete(p); }, 220);
    }, 220);
  }

  function effacerEncre() {
    plagesFraiches = [];
    if (SURLIGNAGES) for (const h of Object.values(encre)) h.clear();
    afficherCrayon('');
  }

  /** Rectangle du curseur à l'écran (celui de sa ligne si la plage n'en a pas). */
  function rectangleCurseur(plage) {
    const rects = plage.getClientRects();
    if (rects.length) return rects[rects.length - 1];
    // Curseur entre deux éléments (fin d'un paragraphe) : juste après ce qui le précède.
    const { startContainer: conteneur, startOffset: decalage } = plage;
    if (conteneur.nodeType === Node.ELEMENT_NODE && decalage > 0) {
      const avant = conteneur.childNodes[decalage - 1];
      const autour = document.createRange();
      autour.selectNodeContents(avant);
      const morceaux = avant.nodeName === 'BR' ? [] : autour.getClientRects();
      if (morceaux.length) {
        const d = morceaux[morceaux.length - 1];
        return { left: d.right, right: d.right, top: d.top, bottom: d.bottom, width: 0, height: d.height };
      }
    }
    let bloc = plage.startContainer;
    if (bloc.nodeType !== Node.ELEMENT_NODE) bloc = bloc.parentElement;
    if (bloc === zone) bloc = zone.childNodes[plage.startOffset] || zone.lastElementChild || zone;
    return (bloc.nodeType === Node.ELEMENT_NODE ? bloc : zone).getBoundingClientRect();
  }

  /** Texte provisoire de la dictée, au crayon, à l'endroit où il va s'écrire. */
  function afficherCrayon(texte) {
    if (!texte || !zone) {
      if (crayon) crayon.hidden = true;
      return;
    }
    if (!crayon) {
      crayon = document.createElement('div');
      crayon.className = 'crayon';
      crayon.setAttribute('aria-hidden', 'true');
      zone.parentElement.append(crayon);
    }
    const plage = plageDictee && zone.contains(plageDictee.startContainer) ? plageDictee : null;
    if (!plage) { crayon.hidden = true; return; }
    const r = rectangleCurseur(plage);
    const cadre = zone.parentElement.getBoundingClientRect();
    const z = zone.getBoundingClientRect();
    crayon.style.left = (z.left - cadre.left) + 'px';
    crayon.style.width = z.width + 'px';
    crayon.style.top = (r.top - cadre.top) + 'px';
    crayon.style.textIndent = Math.max(0, r.left - z.left) + 'px';
    const avant = texteAvantCurseur();
    // Les mots sont posés sur le fond de la page : lisibles même au-dessus d'une ligne qui suit.
    const mots = document.createElement('span');
    mots.textContent = (avant && !/\s$/.test(avant) ? ' ' : '') + texte;
    crayon.replaceChildren(mots);
    crayon.hidden = false;
  }

  /* ---------- Position du curseur (pour « Vous étiez ici ») ---------- */

  /** Nombre de caractères avant le curseur, ou null s'il n'est pas dans la note. */
  function positionCurseur() {
    const selection = document.getSelection();
    if (!selection.rangeCount || modeSource) return null;
    const curseur = selection.getRangeAt(0);
    if (!zone.contains(curseur.startContainer)) return null;
    const avant = document.createRange();
    avant.selectNodeContents(zone);
    avant.setEnd(curseur.startContainer, curseur.startOffset);
    return avant.toString().length;
  }

  /** Une plage vide au caractère numéro `position`, et son rectangle à l'écran. */
  function plageA(position) {
    const parcours = document.createTreeWalker(zone, NodeFilter.SHOW_TEXT);
    let reste = position;
    let noeud;
    while ((noeud = parcours.nextNode())) {
      if (reste <= noeud.length) break;
      reste -= noeud.length;
    }
    if (!noeud) return null;
    const plage = document.createRange();
    plage.setStart(noeud, reste);
    plage.collapse(true);
    return { plage, rect: rectangleCurseur(plage) };
  }

  /** Le texte du paragraphe où l'on écrit, et du précédent (pour la marge qui murmure). */
  function texteCourant() {
    const selection = document.getSelection();
    if (!selection.rangeCount || modeSource || !zone.contains(selection.anchorNode)) return '';
    const ligne = ligneCourante(selection);
    if (!ligne) return '';
    const precedent = ligne.previousElementSibling;
    return ((precedent ? precedent.textContent + '\n' : '') + ligne.textContent).slice(-800);
  }

  function ligneCourante(selection) {
    let noeud = selection.anchorNode;
    if (!noeud || !zone.contains(noeud) || noeud === zone) {
      return noeud === zone ? zone.childNodes[selection.anchorOffset] || zone.lastChild : null;
    }
    while (noeud.parentNode && noeud.parentNode !== zone) noeud = noeud.parentNode;
    return noeud;
  }

  function positionnerOutils() {
    if (!zone || lectureSeule || modeSource || zone.hidden) return cacherOutils();
    const selection = document.getSelection();
    const dansLesOutils = barre.contains(document.activeElement) || blocs?.contains(document.activeElement);
    const active = document.activeElement === zone || dansLesOutils;
    if (!active || !selection.rangeCount || !zone.contains(selection.anchorNode)) return cacherOutils();

    // Du texte sélectionné : la barre de mise en forme, juste au-dessus.
    if (!selection.isCollapsed && zone.contains(selection.focusNode)) {
      if (blocs) blocs.hidden = true;
      const rect = selection.getRangeAt(0).getBoundingClientRect();
      if (!rect.width && !rect.height) return cacherOutils();
      barre.classList.add('visible');
      const largeur = barre.offsetWidth;
      const hauteur = barre.offsetHeight;
      const x = Math.max(8, Math.min(rect.left + rect.width / 2 - largeur / 2, window.innerWidth - largeur - 8));
      // Sur un écran tactile, le menu du système s'affiche au-dessus : la barre va dessous.
      const tactile = matchMedia('(pointer: coarse)').matches;
      let y = tactile ? rect.bottom + 12 : rect.top - hauteur - 10;
      if (y < 8) y = rect.bottom + 10;
      barre.style.left = x + 'px';
      barre.style.top = Math.min(y, window.innerHeight - hauteur - 8) + 'px';
      return;
    }
    barre.classList.remove('visible');

    // Le curseur sur une ligne vide : un petit « + » dans la marge.
    if (!blocs) return;
    const ligne = ligneCourante(selection);
    const vide = ligne && ligne.nodeType === Node.ELEMENT_NODE && ['P', 'DIV'].includes(ligne.tagName)
      && !ligne.textContent.trim() && !ligne.querySelector('img, input, table');
    if (!vide) {
      blocs.hidden = true;
      fermerMenuBlocs();
      return;
    }
    const rect = ligne.getBoundingClientRect();
    const zoneRect = zone.getBoundingClientRect();
    blocs.hidden = false;
    const hauteur = blocsPlus.offsetHeight || 26;
    blocs.style.left = Math.max(4, zoneRect.left - hauteur - 14) + 'px';
    blocs.style.top = (rect.top + (rect.height - hauteur) / 2) + 'px';
  }

  function commande(nom) {
    if (lectureSeule || modeSource) return;
    zone.focus();
    switch (nom) {
      case 'taches': basculerListe('taches'); break;
      case 'insertUnorderedList': basculerListe('ul'); break;
      case 'insertOrderedList': basculerListe('ol'); break;
      case 'lien': insererLien(); return;
      case 'tableau': insererTableau(); break;
      case 'code': insererCode(); break;
      case 'piece-jointe': champFichier.click(); return;
      case 'dicter': basculerDictee(); return;
      default: document.execCommand(nom, false, null);
    }
    aplatirParagraphes();
    normaliserTaches();
    changer();
  }

  function blocCourant() {
    const selection = document.getSelection();
    if (!selection.rangeCount) return null;
    let noeud = selection.anchorNode;
    if (!zone.contains(noeud)) return null;
    while (noeud && noeud !== zone) {
      if (noeud.nodeType === Node.ELEMENT_NODE && BLOCS_STYLE.includes(noeud.tagName)) return noeud;
      noeud = noeud.parentNode;
    }
    return null;
  }

  function suivreSelection() {
    if (dicteeActive) memoriserCurseur();
    positionnerOutils();
    if (lectureSeule || modeSource || document.activeElement !== zone) return;
    const bloc = blocCourant();
    const nom = bloc ? bloc.tagName.toLowerCase() : 'p';
    if (outilBloc) outilBloc.value = nom;
    for (const bouton of barre.querySelectorAll('button[data-bloc]')) {
      bouton.setAttribute('aria-pressed', String(bouton.dataset.bloc === nom));
    }
  }

  function listeCourante() {
    const selection = document.getSelection();
    let noeud = selection.rangeCount ? selection.anchorNode : null;
    while (noeud && noeud !== zone) {
      if (noeud.nodeType === Node.ELEMENT_NODE && (noeud.tagName === 'UL' || noeud.tagName === 'OL')) return noeud;
      noeud = noeud.parentNode;
    }
    return null;
  }

  /**
   * Listes à puces, numérotées ou de cases, construites à la main :
   * les commandes du navigateur imbriquent parfois la liste dans un paragraphe
   * ou la fusionnent avec la liste voisine.
   */
  function basculerListe(type) { // 'ul', 'ol' ou 'taches'
    const liste = listeCourante();
    if (liste) {
      const memeType = type === 'taches' ? liste.classList.contains('taches')
        : (liste.tagName.toLowerCase() === type && !liste.classList.contains('taches'));
      if (memeType) return listeEnParagraphes(liste);
      const nouvelle = document.createElement(type === 'ol' ? 'ol' : 'ul');
      if (type === 'taches') nouvelle.className = 'taches';
      nouvelle.append(...liste.childNodes);
      if (type !== 'taches') {
        nouvelle.querySelectorAll(':scope > li > input[type="checkbox"]').forEach((b) => b.remove());
        nouvelle.querySelectorAll(':scope > li').forEach((li) => li.classList.remove('tache', 'faite'));
      }
      liste.replaceWith(nouvelle);
      normaliserTaches();
      return;
    }
    // Hors d'une liste : chaque paragraphe sélectionné devient un élément.
    const blocs = blocsSelectionnes();
    const nouvelle = document.createElement(type === 'ol' ? 'ol' : 'ul');
    if (type === 'taches') nouvelle.className = 'taches';
    let dernier = null;
    if (!blocs.length) {
      dernier = document.createElement('li');
      dernier.append(document.createElement('br'));
      nouvelle.append(dernier);
      zone.append(nouvelle);
    } else {
      blocs[0].before(nouvelle);
      for (const bloc of blocs) {
        dernier = document.createElement('li');
        if (bloc.nodeType === Node.ELEMENT_NODE && /^(P|DIV|H[1-6]|BLOCKQUOTE|PRE)$/.test(bloc.nodeName)) {
          dernier.append(...bloc.childNodes);
          bloc.remove();
        } else {
          dernier.append(bloc);
        }
        if (!dernier.firstChild) dernier.append(document.createElement('br'));
        nouvelle.append(dernier);
      }
    }
    normaliserTaches();
    placerCurseurFin(dernier);
  }

  function listeEnParagraphes(liste) {
    const paragraphes = [];
    for (const li of Array.from(liste.children)) {
      if (li.tagName !== 'LI') { paragraphes.push(li); continue; }
      li.querySelectorAll(':scope > input[type="checkbox"]').forEach((b) => b.remove());
      const p = document.createElement('p');
      const sousListes = [];
      for (const enfant of Array.from(li.childNodes)) {
        if (enfant.nodeType === Node.ELEMENT_NODE && (enfant.tagName === 'UL' || enfant.tagName === 'OL')) sousListes.push(enfant);
        else p.append(enfant);
      }
      if (!p.firstChild) p.append(document.createElement('br'));
      paragraphes.push(p, ...sousListes);
    }
    liste.replaceWith(...paragraphes);
    const premier = paragraphes.find((e) => e.tagName === 'P');
    if (premier) placerCurseurFin(premier);
  }

  /** Les enfants directs de la zone touchés par la sélection. */
  function blocsSelectionnes() {
    const selection = document.getSelection();
    if (!selection.rangeCount) return [];
    const plage = selection.getRangeAt(0);
    const premier = racineDe(plage.startContainer);
    const dernier = racineDe(plage.endContainer);
    if (!premier) return [];
    const blocs = [premier];
    for (let n = premier; n && n !== dernier; ) {
      n = n.nextSibling;
      if (n) blocs.push(n);
    }
    // Des morceaux de texte côte à côte (hors paragraphe) forment une seule ligne.
    return blocs.filter((b) => !(b.nodeType === Node.TEXT_NODE && !b.nodeValue.trim()));
  }

  function racineDe(noeud) {
    if (!noeud || !zone.contains(noeud) || noeud === zone) return null;
    while (noeud.parentNode !== zone) noeud = noeud.parentNode;
    return noeud;
  }

  /** Un paragraphe ne doit pas contenir de bloc (liste, tableau…) : on le défait. */
  function aplatirParagraphes() {
    for (const p of Array.from(zone.querySelectorAll('p'))) {
      if (!p.querySelector(':scope > ul, :scope > ol, :scope > p, :scope > div, :scope > table, :scope > h1, :scope > h2, :scope > h3, :scope > blockquote, :scope > pre')) continue;
      const morceaux = [];
      let courant = null;
      for (const enfant of Array.from(p.childNodes)) {
        if (enfant.nodeType === Node.ELEMENT_NODE && /^(UL|OL|P|DIV|TABLE|H[1-6]|BLOCKQUOTE|PRE)$/.test(enfant.tagName)) {
          courant = null;
          morceaux.push(enfant);
        } else {
          if (!courant) { courant = document.createElement('p'); morceaux.push(courant); }
          courant.append(enfant);
        }
      }
      p.replaceWith(...morceaux.filter((m) => m.tagName !== 'P' || m.textContent.trim() || m.querySelector('img, br')));
    }
  }

  /** L'élément, enfant direct de la zone, qui contient le curseur. */

  function paragrapheVide() {
    const p = document.createElement('p');
    p.append(document.createElement('br'));
    return p;
  }

  function placerCurseurFin(element) {
    const plage = document.createRange();
    plage.selectNodeContents(element);
    plage.collapse(false);
    const selection = document.getSelection();
    selection.removeAllRanges();
    selection.addRange(plage);
  }

  /** Entrée sur une case vide : on sort de la liste, comme dans une liste à puces. */
  function sortirDeTaches(li) {
    const liste = li.parentNode;
    if (liste.parentNode !== zone) { // liste imbriquée : on remonte d'un niveau
      document.execCommand('outdent', false, null);
      return;
    }
    const suite = [];
    for (let n = li.nextSibling; n; n = n.nextSibling) suite.push(n);
    const p = paragrapheVide();
    liste.after(p);
    if (suite.length) {
      const reste = document.createElement('ul');
      reste.className = 'taches';
      reste.append(...suite);
      p.after(reste);
    }
    li.remove();
    if (!liste.querySelector('li')) liste.remove();
    placerCurseurFin(p);
  }

  /** Chaque élément d'une liste de cases a sa case (Entrée en crée de nouveaux). */
  function normaliserTaches() {
    for (const liste of zone.querySelectorAll('ul.taches')) {
      for (const li of liste.children) {
        if (li.tagName !== 'LI') continue;
        let boite = Array.from(li.children).find((e) => e.tagName === 'INPUT');
        if (!boite) {
          boite = document.createElement('input');
          boite.type = 'checkbox';
          boite.contentEditable = 'false';
          boite.setAttribute('aria-label', 'Marquer comme fait');
          li.prepend(boite);
        }
        li.classList.add('tache');
        li.classList.toggle('faite', boite.checked);
      }
    }
  }

  function insererHtml(element) {
    document.execCommand('insertHTML', false, element.outerHTML);
  }

  function texteSelectionne() {
    const selection = document.getSelection();
    return selection.rangeCount ? selection.toString() : '';
  }

  function insererCode() {
    const code = document.createElement('code');
    code.textContent = texteSelectionne() || 'code';
    insererHtml(code);
  }

  function insererTableau() {
    const conteneur = document.createElement('div');
    conteneur.className = 'tableau';
    const table = document.createElement('table');
    const entete = table.createTHead().insertRow();
    for (const titre of ['Colonne 1', 'Colonne 2', 'Colonne 3']) {
      const th = document.createElement('th');
      th.textContent = titre;
      entete.append(th);
    }
    const corps = table.createTBody();
    for (let i = 0; i < 2; i++) {
      const tr = corps.insertRow();
      for (let j = 0; j < 3; j++) tr.insertCell().append(document.createElement('br'));
    }
    conteneur.append(table);
    conteneur.id = 'tableau-insere';
    insererHtml(conteneur);
    const insere = zone.querySelector('#tableau-insere');
    if (insere) {
      insere.removeAttribute('id');
      const cellule = insere.querySelector('tbody td');
      if (cellule) placerCurseurFin(cellule);
    }
  }

  async function insererLien() {
    const selection = document.getSelection();
    const plage = selection.rangeCount ? selection.getRangeAt(0).cloneRange() : null;
    const texte = selection.toString();
    let url = await options.demanderLien?.();
    zone.focus();
    if (plage) {
      selection.removeAllRanges();
      selection.addRange(plage);
    }
    if (!url) return;
    url = url.trim();
    if (!/^(https?:\/\/|mailto:)/i.test(url)) url = 'https://' + url;
    if (texte) {
      document.execCommand('createLink', false, url);
    } else {
      const a = document.createElement('a');
      a.href = url;
      a.textContent = url;
      insererHtml(a);
    }
    changer();
  }

  /* ---------- Fichiers : bouton, collage, glisser-déposer ---------- */

  async function insererFichier(fichier) {
    if (lectureSeule) return;
    let piece;
    try {
      piece = await options.televerser(fichier);
    } catch (e) {
      options.alerte?.(`« ${fichier.name} » n'a pas pu être joint : ${e.message}`);
      return;
    }
    zone.focus();
    const selection = document.getSelection();
    if (!selection.rangeCount || !zone.contains(selection.getRangeAt(0).startContainer)) placerCurseurALaFin();
    let element;
    if (piece.image) {
      element = document.createElement('img');
      element.src = 'notes/' + piece.chemin;
      element.alt = piece.nom;
    } else {
      element = document.createElement('a');
      element.href = 'notes/' + piece.chemin;
      element.textContent = piece.nom;
    }
    // Chaque pièce jointe sur sa propre ligne, et le curseur sur la ligne suivante.
    if (texteAvantCurseur().trim()) document.execCommand('insertParagraph');
    insererHtml(element);
    document.execCommand('insertParagraph');
    changer();
  }

  async function coller(e) {
    if (lectureSeule || modeSource) return;
    const donnees = e.clipboardData;
    const fichiers = Array.from(donnees.files || []);
    if (fichiers.length) {
      e.preventDefault();
      for (const fichier of fichiers) await insererFichier(fichier);
      return;
    }
    const html = donnees.getData('text/html');
    e.preventDefault();
    if (html) {
      // Le HTML collé est relu sans être exécuté (DOMParser), traduit en Markdown,
      // puis reconstruit avec nos propres éléments.
      const document_colle = new DOMParser().parseFromString(html, 'text/html');
      // Images sans adresse web complète (fichiers locaux, chemins relatifs) : illisibles ici.
      for (const img of document_colle.querySelectorAll('img')) {
        if (!/^https?:\/\//i.test(img.getAttribute('src') || '')) img.remove();
      }
      const markdown = Markdown.depuisDom(document_colle.body, { prefixe: options.prefixe?.() || '' });
      const conteneur = document.createElement('div');
      conteneur.append(Markdown.rendre(markdown, { casesActives: true }));
      document.execCommand('insertHTML', false, conteneur.innerHTML);
    } else {
      document.execCommand('insertText', false, donnees.getData('text/plain'));
    }
    normaliserTaches();
    changer();
  }

  async function deposer(e) {
    const fichiers = Array.from(e.dataTransfer?.files || []);
    if (!fichiers.length || lectureSeule) return;
    e.preventDefault();
    const plage = document.caretRangeFromPoint?.(e.clientX, e.clientY);
    if (plage) {
      const selection = document.getSelection();
      selection.removeAllRanges();
      selection.addRange(plage);
    }
    for (const fichier of fichiers) await insererFichier(fichier);
  }

  /* ---------- Clavier et liens ---------- */

  function touche(e) {
    if (toucheCompletion(e)) return;
    const cmd = e.metaKey || e.ctrlKey;
    if (e.key === 'Escape' && dicteeActive) {
      e.preventDefault();
      arreterDictee();
      return;
    }
    if (cmd && e.key.toLowerCase() === 'k' && !document.getSelection().isCollapsed) {
      // Cmd + K sur du texte sélectionné : un lien. Sinon, la palette (app.js).
      e.preventDefault();
      insererLien();
    } else if (e.key === 'Enter' && !e.shiftKey && !cmd) {
      const selection = document.getSelection();
      const li = selection.rangeCount && selection.isCollapsed
        ? (selection.anchorNode.nodeType === Node.ELEMENT_NODE ? selection.anchorNode : selection.anchorNode.parentElement)?.closest('li')
        : null;
      if (li && zone.contains(li) && li.parentNode.classList.contains('taches')
          && !li.textContent.trim() && !li.querySelector('img, ul, ol')) {
        e.preventDefault();
        sortirDeTaches(li);
        changer();
      }
    } else if (e.key === 'Tab' && listeCourante()) {
      e.preventDefault();
      document.execCommand(e.shiftKey ? 'outdent' : 'indent', false, null);
      normaliserTaches();
      changer();
    }
  }

  function clicLien(e) {
    const lien = e.target.closest('a[href]');
    if (!lien) return;
    // Lien vers une autre note : un simple clic l'ouvre (comme dans Obsidian).
    if (lien.dataset.cible !== undefined) {
      e.preventDefault();
      options.ouvrirLien?.(lien.dataset.cible);
      return;
    }
    // Dans une note modifiable, un clic place le curseur ; Cmd + clic ouvre le lien.
    if (lectureSeule || e.metaKey || e.ctrlKey) {
      e.preventDefault();
      window.open(lien.href, '_blank', 'noopener');
    }
  }

  /* ---------- Liens entre notes : autocomplétion de [[ ---------- */

  let completion = null; // { boite, elements, choix, requete }

  /** Après une frappe : « [[début du titre » juste avant le curseur ouvre la liste des titres. */
  function suivreCompletion() {
    if (lectureSeule || modeSource || !options.titres) return fermerCompletion();
    const m = texteAvantCurseur().match(/\[\[([^\[\]|\n]{0,80})$/);
    if (!m) return fermerCompletion();
    const requete = m[1];
    const elements = options.titres(requete);
    const sansAccents = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
    if (requete.trim() && !elements.some((t) => sansAccents(t.titre) === sansAccents(requete))) {
      elements.push({ titre: requete.trim(), nouvelle: true });
    }
    if (!elements.length) return fermerCompletion();
    if (!completion) {
      const boite = document.createElement('div');
      boite.className = 'completion';
      boite.setAttribute('role', 'listbox');
      boite.setAttribute('aria-label', 'Notes à relier');
      boite.addEventListener('mousedown', (e) => e.preventDefault()); // garder le curseur dans la note
      boite.addEventListener('click', (e) => {
        const option = e.target.closest('[data-index]');
        if (option) choisirCompletion(Number(option.dataset.index));
      });
      document.body.append(boite);
      completion = { boite };
    }
    Object.assign(completion, { elements, requete, choix: 0 });
    afficherCompletion();
  }

  function afficherCompletion() {
    const { boite, elements, choix } = completion;
    boite.replaceChildren(...elements.map((t, i) => {
      const option = document.createElement('div');
      option.className = 'completion-option' + (i === choix ? ' choisie' : '');
      option.setAttribute('role', 'option');
      option.setAttribute('aria-selected', String(i === choix));
      option.dataset.index = i;
      const titre = document.createElement('span');
      titre.textContent = t.nouvelle ? `Lien vers « ${t.titre} » (nouvelle note)` : t.titre;
      option.append(titre);
      if (t.carnet) {
        const carnet = document.createElement('small');
        carnet.textContent = t.carnet;
        option.append(carnet);
      }
      return option;
    }));
    const selection = document.getSelection();
    if (!selection.rangeCount) return;
    let rect = selection.getRangeAt(0).getBoundingClientRect();
    if (!rect.height) rect = (selection.anchorNode.nodeType === Node.ELEMENT_NODE ? selection.anchorNode : selection.anchorNode.parentElement).getBoundingClientRect();
    boite.style.left = Math.max(8, Math.min(rect.left, window.innerWidth - boite.offsetWidth - 8)) + 'px';
    const bas = rect.bottom + 4;
    boite.style.top = (bas + boite.offsetHeight > window.innerHeight ? Math.max(8, rect.top - boite.offsetHeight - 4) : bas) + 'px';
    boite.querySelector('.choisie')?.scrollIntoView({ block: 'nearest' });
  }

  function fermerCompletion() {
    completion?.boite.remove();
    completion = null;
  }

  /** Touches pendant que la liste est ouverte. Renvoie true si la touche a été prise. */
  function toucheCompletion(e) {
    if (!completion) return false;
    const n = completion.elements.length;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      completion.choix = (completion.choix + (e.key === 'ArrowDown' ? 1 : n - 1)) % n;
      afficherCompletion();
    } else if (e.key === 'Enter' || e.key === 'Tab') {
      choisirCompletion(completion.choix);
    } else if (e.key === 'Escape') {
      fermerCompletion();
    } else {
      return false;
    }
    e.preventDefault();
    return true;
  }

  /** Remplace « [[début » par un lien vers la note choisie. */
  function choisirCompletion(index) {
    const choix = completion?.elements[index];
    const longueur = completion ? completion.requete.length + 2 : 0;
    fermerCompletion();
    if (!choix) return;
    const selection = document.getSelection();
    if (!selection.rangeCount) return;
    const curseur = selection.getRangeAt(0);
    const noeud = curseur.startContainer;
    if (noeud.nodeType !== Node.TEXT_NODE || curseur.startOffset < longueur) return;
    const plage = document.createRange();
    plage.setStart(noeud, curseur.startOffset - longueur);
    plage.setEnd(noeud, curseur.startOffset);
    selection.removeAllRanges();
    selection.addRange(plage);
    const lien = document.createElement('a');
    lien.className = 'wikilien';
    lien.href = '#';
    lien.dataset.cible = choix.titre;
    lien.textContent = choix.titre;
    // Le lien suivi d'une espace, pour que la suite du texte ne s'écrive pas dans le lien.
    document.execCommand('insertHTML', false, lien.outerHTML + '\u00a0');
    changer();
  }

  /** Remplit les notes intégrées ![[ ]] restées en attente (contenus chargés après l'affichage). */
  function remplirIntegrees() {
    for (const bloc of zone.querySelectorAll('.note-integree')) Markdown.remplirIntegree(bloc, options.integrer);
  }

  /* ---------- Surlignage des mots recherchés ---------- */

  /**
   * Texte sans accents ni majuscules, avec pour chaque caractère obtenu sa
   * position dans le texte d'origine (les accents peuvent y être écrits à part).
   */
  function carteNormalisee(texte) {
    let normalise = '';
    const positions = [];
    for (let i = 0; i < texte.length; i++) {
      const n = texte[i].normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
      for (const c of n) {
        normalise += c;
        positions.push(i);
      }
    }
    return { normalise, positions };
  }

  /** Entoure les mots trouvés de <mark> (sans effet sur le Markdown enregistré). */
  function surligner(termes) {
    const mots = termes.map((t) => carteNormalisee(t).normalise).filter(Boolean);
    if (!mots.length) return null;
    const textes = [];
    const parcours = document.createTreeWalker(zone, NodeFilter.SHOW_TEXT);
    while (parcours.nextNode()) textes.push(parcours.currentNode);
    let premier = null;
    for (const noeud of textes) {
      const { normalise, positions } = carteNormalisee(noeud.nodeValue);
      const zones = [];
      for (const mot of mots) {
        let i = normalise.indexOf(mot);
        while (i !== -1) {
          const debutOrigine = positions[i];
          let finOrigine = positions[i + mot.length - 1] + 1;
          // garder les accents écrits à part qui suivent la dernière lettre
          while (finOrigine < noeud.nodeValue.length && /[̀-ͯ]/.test(noeud.nodeValue[finOrigine])) finOrigine++;
          zones.push([debutOrigine, finOrigine]);
          i = normalise.indexOf(mot, i + mot.length);
        }
      }
      zones.sort((a, b) => b[0] - a[0]); // de la fin vers le début
      let fin = Infinity;
      let premierDuNoeud = null;
      for (const [debut, arret] of zones) {
        if (arret > fin) continue; // chevauchement
        const morceau = noeud.splitText(debut);
        morceau.splitText(arret - debut);
        const mark = document.createElement('mark');
        mark.className = 'surlignage';
        morceau.replaceWith(mark);
        mark.append(morceau);
        premierDuNoeud = mark;
        fin = debut;
      }
      if (!premier && premierDuNoeud) premier = premierDuNoeud;
    }
    return premier;
  }

  /* ---------- Dictée ----------
   * La voix est transcrite par le navigateur (API Web Speech). Seul Safari est
   * accepté : Chrome, Edge et les autres envoient l'audio aux serveurs de Google,
   * ce qu'on refuse pour des notes personnelles. Safari passe par la
   * reconnaissance vocale d'Apple (celle de la dictée de macOS).
   * Le texte provisoire s'affiche dans le bandeau ; seul le texte définitif
   * entre dans la note, à l'endroit du curseur, comme une frappe au clavier.
   */
  let reconnaissance = null;
  let dicteeActive = false;
  let plageDictee = null;
  let resultatsInseres = 0;

  function constructeurReconnaissance() {
    return window.SpeechRecognition || window.webkitSpeechRecognition || null;
  }

  /** 'ok' : la dictée de Safari (Apple) ; 'whisper' : la dictée intégrée ; sinon 'refusee' ou 'absente'. */
  function etatDictee() {
    const autreNavigateur = /Chrome|Chromium|CriOS|Edg|OPR|Firefox|FxiOS|Electron|Android/.test(navigator.userAgent);
    if (constructeurReconnaissance() && !autreNavigateur) return 'ok';
    if (whisperPossible()) return 'whisper';
    return constructeurReconnaissance() ? 'refusee' : 'absente';
  }

  function basculerDictee() {
    if (dicteeActive) arreterDictee();
    else demarrerDictee();
  }

  function demarrerDictee() {
    if (lectureSeule || modeSource) return;
    const etat = etatDictee();
    if (etat === 'whisper') { demarrerWhisper(); return; }
    if (etat !== 'ok') {
      options.alerte?.(etat === 'refusee'
        ? "La dictée ne marche que dans Safari : ce navigateur enverrait votre voix aux serveurs de Google. Ouvrez http://localhost:8765 dans Safari."
        : "Ce navigateur ne sait pas transcrire la voix. Ouvrez http://localhost:8765 dans Safari.");
      return;
    }
    zone.focus();
    memoriserCurseur();
    if (!plageDictee) placerCurseurALaFin();
    const Reconnaissance = constructeurReconnaissance();
    reconnaissance = new Reconnaissance();
    reconnaissance.lang = 'fr-FR';
    reconnaissance.continuous = true;
    reconnaissance.interimResults = true;
    reconnaissance.onresult = recevoirDictee;
    reconnaissance.onerror = erreurDictee;
    reconnaissance.onend = finDictee;
    dicteeActive = true;
    garderEcranAllume(true);
    resultatsInseres = 0;
    texteDictee.textContent = 'Je vous écoute…';
    bandeauDictee.hidden = false;
    afficherCrayon('j\u2019écoute…');
    btnDicter.setAttribute('aria-pressed', 'true');
    btnDicter.title = 'Arrêter la dictée (Échap)';
    try {
      reconnaissance.start();
    } catch (e) {
      arreterDictee();
      options.alerte?.('Impossible de lancer la dictée : ' + e.message);
    }
  }

  function arreterDictee({ abandonner = false } = {}) {
    if (voix || vidange) arreterWhisper(abandonner);
    if (!dicteeActive && !reconnaissance) return;
    dicteeActive = false;
    garderEcranAllume(false);
    const r = reconnaissance;
    reconnaissance = null;
    if (r) {
      r.onend = null;
      try { r.stop(); } catch { /* déjà arrêtée */ }
    }
    // Avec Whisper, les dernières phrases peuvent encore être en train de s'écrire.
    if (vidange) majCrayon();
    else {
      if (bandeauDictee) bandeauDictee.hidden = true;
      afficherCrayon('');
    }
    btnDicter?.setAttribute('aria-pressed', 'false');
    if (btnDicter) btnDicter.title = "Dicter : parlez, le texte s'écrit dans la note";
  }

  function recevoirDictee(e) {
    let provisoire = '';
    // On compte nous-mêmes les résultats déjà insérés : Safari renvoie parfois
    // toute la liste depuis le début, ce qui doublerait le texte.
    for (let i = 0; i < e.results.length; i++) {
      const resultat = e.results[i];
      if (resultat.isFinal) {
        if (i >= resultatsInseres) {
          insererDicte(resultat[0].transcript);
          resultatsInseres = i + 1;
        }
      } else if (i >= resultatsInseres) {
        provisoire += resultat[0].transcript;
      }
    }
    texteDictee.textContent = provisoire.trim() || 'Je vous écoute…';
    afficherCrayon(provisoire.trim() || 'j\u2019écoute…');
  }

  function erreurDictee(e) {
    if (e.error === 'no-speech' || e.error === 'aborted') return; // silence : on continue
    const messages = {
      'not-allowed': "Safari n'a pas accès au micro. Autorisez-le pour ce site (Safari › Réglages pour localhost › Micro), puis recommencez.",
      'service-not-allowed': 'La reconnaissance vocale est désactivée. Activez la dictée dans Réglages Système › Clavier › Dictée, puis recommencez.',
      'audio-capture': 'Aucun micro trouvé.',
      network: "La reconnaissance vocale d'Apple ne répond pas. Vérifiez la connexion internet.",
      'language-not-supported': "Le français n'est pas disponible pour la dictée sur ce Mac.",
    };
    arreterDictee();
    options.alerte?.(messages[e.error] || 'La dictée s\'est arrêtée (' + e.error + ').');
  }

  function finDictee() {
    // Safari coupe l'écoute après un long silence : on relance tant que la dictée est active.
    if (!dicteeActive || !reconnaissance) return;
    resultatsInseres = 0;
    try {
      reconnaissance.start();
    } catch {
      arreterDictee();
    }
  }

  function memoriserCurseur() {
    const selection = document.getSelection();
    if (selection.rangeCount && zone.contains(selection.getRangeAt(0).startContainer)) {
      plageDictee = selection.getRangeAt(0).cloneRange();
    }
  }

  function placerCurseurALaFin() {
    if (!zone.lastChild || !/^(P|H[1-6]|BLOCKQUOTE)$/.test(zone.lastElementChild?.tagName || '')
        || zone.lastElementChild.textContent.trim()) {
      zone.append(paragrapheVide());
    }
    const plage = document.createRange();
    plage.selectNodeContents(zone.lastElementChild);
    plage.collapse(false);
    const selection = document.getSelection();
    selection.removeAllRanges();
    selection.addRange(plage);
    plageDictee = plage.cloneRange();
  }

  // Mots dits à voix haute qui deviennent de la ponctuation ou un saut de ligne.
  const COMMANDES_VOCALES = /\s*(?:^|\s)(à la ligne|nouvelle ligne|nouveau paragraphe)(?=\s|$)\s*/i;
  const PONCTUATION_DITE = [
    [/\s+virgule(?=\s|$)/gi, ','],
    [/\s+point d['’]interrogation(?=\s|$)/gi, ' ?'],
    [/\s+point d['’]exclamation(?=\s|$)/gi, ' !'],
    [/\s+points de suspension(?=\s|$)/gi, '…'],
    [/\s+point(?: final)?\s*$/i, '.'],
  ];

  function insererDicte(transcription) {
    if (!dicteeActive && !vidange) return;
    transcription = options.corrigerDictee?.(transcription) ?? transcription;
    zone.focus();
    const selection = document.getSelection();
    if (plageDictee && zone.contains(plageDictee.startContainer)) {
      selection.removeAllRanges();
      selection.addRange(plageDictee);
    } else {
      placerCurseurALaFin();
    }
    const morceaux = (' ' + transcription.trim()).split(COMMANDES_VOCALES);
    // split avec un groupe capturant : [texte, commande, texte, commande, …]
    morceaux.forEach((morceau, i) => {
      if (i % 2 === 1) {
        document.execCommand('insertParagraph');
        return;
      }
      let texte = morceau;
      for (const [motif, signe] of PONCTUATION_DITE) texte = texte.replace(motif, signe);
      texte = texte.trim();
      if (!texte) return;
      const avant = texteAvantCurseur();
      if (avant === '' || /[.!?…]\s*$/.test(avant)) texte = texte[0].toLocaleUpperCase('fr-FR') + texte.slice(1);
      if (avant !== '' && !/\s$/.test(avant) && !/^[,.…]/.test(texte)) texte = ' ' + texte;
      document.execCommand('insertText', false, texte);
    });
    memoriserCurseur();
    // Mode marche : une petite vibration à chaque phrase écrite, pour dicter sans regarder l'écran.
    if (matchMedia('(pointer: coarse)').matches) navigator.vibrate?.(14);
    options.surDictee?.();
  }

  /* Mode marche : l'écran reste allumé tant que la dictée écoute. */
  let verrouEcran = null;
  async function garderEcranAllume(oui) {
    if (!oui) {
      const v = verrouEcran;
      verrouEcran = null;
      v?.release?.().catch(() => {});
      return;
    }
    if (verrouEcran || !navigator.wakeLock || document.visibilityState !== 'visible') return;
    try {
      verrouEcran = await navigator.wakeLock.request('screen');
      verrouEcran.addEventListener('release', () => { verrouEcran = null; });
    } catch { /* refusé (batterie faible…) : tant pis */ }
  }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && dicteeActive) garderEcranAllume(true);
  });

  /** Texte du paragraphe courant avant le curseur. */
  function texteAvantCurseur() {
    const selection = document.getSelection();
    if (!selection.rangeCount) return '';
    const curseur = selection.getRangeAt(0);
    let bloc = curseur.startContainer;
    while (bloc && bloc !== zone && !(bloc.nodeType === Node.ELEMENT_NODE && /^(P|LI|H[1-6]|BLOCKQUOTE|TD|TH|PRE|DIV)$/.test(bloc.tagName))) {
      bloc = bloc.parentNode;
    }
    if (!bloc) return '';
    const plage = document.createRange();
    plage.setStart(bloc, 0);
    plage.setEnd(curseur.startContainer, curseur.startOffset);
    return plage.toString();
  }

  /* ---------- Dictée intégrée : Whisper, sur l'appareil ----------
   * Hors de Safari, la voix est enregistrée dans la page puis transcrite par
   * Whisper dans un worker (voix.js), sans jamais quitter l'appareil. Le texte
   * arrive phrase par phrase : on découpe à chaque pause de la voix.
   */
  const CLE_MODELE_VOIX = 'mes-notes-voix';
  const CLE_MODELES_ACCEPTES = 'mes-notes-voix-acceptes';
  const TAILLES_MODELES = { rapide: '77 Mo', precis: '249 Mo' };
  const TAUX = 16000;
  let voix = null;          // l'enregistrement en cours
  let travailleur = null;   // le worker de Whisper
  let modelePret = null;    // le modèle déjà chargé dans le worker
  let enAttente = 0;        // phrases envoyées, pas encore revenues
  let vidange = false;      // arrêt demandé : on attend les dernières phrases
  let generationVoix = 0;   // change quand on abandonne : les réponses en retard sont ignorées
  let numeroPhrase = 0;
  let progressionModele = null;

  function whisperPossible() {
    return typeof Worker === 'function' && typeof WebAssembly === 'object'
      && !!navigator.mediaDevices?.getUserMedia && !!(window.AudioContext || window.webkitAudioContext);
  }

  function modeleVoix() { return localStorage.getItem(CLE_MODELE_VOIX) === 'precis' ? 'precis' : 'rapide'; }

  function choisirModeleVoix(modele) {
    localStorage.setItem(CLE_MODELE_VOIX, modele === 'precis' ? 'precis' : 'rapide');
  }

  function modeleAccepte(modele) {
    return (localStorage.getItem(CLE_MODELES_ACCEPTES) || '').split(',').includes(modele);
  }

  function accepterModele(modele) {
    const liste = new Set((localStorage.getItem(CLE_MODELES_ACCEPTES) || '').split(',').filter(Boolean));
    liste.add(modele);
    localStorage.setItem(CLE_MODELES_ACCEPTES, [...liste].join(','));
  }

  function etatCrayon() {
    if (progressionModele !== null) return `je prépare la dictée… ${Math.round(progressionModele * 100)} %`;
    if (voix?.enParole) return 'j\u2019écoute…';
    if (enAttente) return 'j\u2019écris…';
    return voix ? 'j\u2019écoute…' : '';
  }

  function majCrayon() {
    const t = etatCrayon();
    afficherCrayon(t);
    if (texteDictee) texteDictee.textContent = t || 'Dictée terminée.';
  }

  function obtenirTravailleur() {
    if (travailleur) return travailleur;
    travailleur = new Worker(new URL('voix.js', document.baseURI), { type: 'module' });
    travailleur.onmessage = recevoirVoix;
    travailleur.onerror = (e) => {
      e.preventDefault?.();
      echecVoix('La dictée intégrée n\u2019a pas pu démarrer dans ce navigateur.');
    };
    return travailleur;
  }

  function recevoirVoix(e) {
    const m = e.data || {};
    if (m.type === 'progression') {
      progressionModele = m.fraction;
      majCrayon();
    } else if (m.type === 'pret') {
      modelePret = m.modele;
      progressionModele = null;
      majCrayon();
    } else if (m.type === 'texte') {
      progressionModele = null;
      if (m.generation !== generationVoix) return;
      enAttente = Math.max(0, enAttente - 1);
      if (m.texte) insererDicte(m.texte);
      if (!enAttente && vidange) finirVidange();
      else majCrayon();
    } else if (m.type === 'erreur') {
      echecVoix(/fetch|network|Failed to fetch|NetworkError/i.test(m.message)
        ? 'Le modèle de dictée n\u2019a pas pu être téléchargé. Vérifiez la connexion, puis réessayez.'
        : 'La dictée s\u2019est arrêtée : ' + m.message);
    }
  }

  function echecVoix(message) {
    generationVoix++;
    enAttente = 0;
    progressionModele = null;
    arreterWhisper(true);
    arreterDictee();
    options.alerte?.(message);
  }

  async function demarrerWhisper() {
    if (voix || vidange) arreterWhisper(true);
    const modele = modeleVoix();
    if (!modeleAccepte(modele)) {
      const ok = await options.accordModele?.(TAILLES_MODELES[modele]);
      if (!ok) return;
      accepterModele(modele);
    }
    zone.focus();
    memoriserCurseur();
    if (!plageDictee) placerCurseurALaFin();
    dicteeActive = true;
    garderEcranAllume(true);
    bandeauDictee.hidden = false;
    btnDicter.setAttribute('aria-pressed', 'true');
    btnDicter.title = 'Arrêter la dictée (Échap)';
    const generation = ++generationVoix;
    if (modelePret !== modele) obtenirTravailleur().postMessage({ type: 'charger', modele });
    let flux;
    try {
      flux = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    } catch (erreur) {
      arreterDictee();
      options.alerte?.(erreur?.name === 'NotAllowedError'
        ? 'Le navigateur n\u2019a pas accès au micro. Autorisez-le pour cette page, puis recommencez.'
        : 'Aucun micro trouvé.');
      return;
    }
    if (generation !== generationVoix || !dicteeActive) { flux.getTracks().forEach((t) => t.stop()); return; }
    const Contexte = window.AudioContext || window.webkitAudioContext;
    let contexte;
    try { contexte = new Contexte({ sampleRate: TAUX }); } catch { contexte = new Contexte(); }
    const source = contexte.createMediaStreamSource(flux);
    const processeur = contexte.createScriptProcessor(2048, 1, 1);
    voix = {
      flux, contexte, source, processeur, modele, generation,
      morceaux: [], avant: [], enParole: false, parole: 0, silence: 0, longueur: 0, bruit: 0.004,
    };
    processeur.onaudioprocess = (ev) => ecouter(ev.inputBuffer.getChannelData(0), contexte.sampleRate);
    source.connect(processeur);
    processeur.connect(contexte.destination);
    if (contexte.state === 'suspended') {
      contexte.resume().catch(() => {});
      setTimeout(() => {
        if (voix?.contexte === contexte && contexte.state === 'suspended') options.demanderGeste?.(() => contexte.resume());
      }, 400);
    }
    majCrayon();
  }

  /** Découpe la voix en phrases : une phrase se termine après 0,7 s de silence (ou 25 s de parole). */
  function ecouter(entree, taux) {
    const v = voix;
    if (!v) return;
    const bloc = taux === TAUX ? Float32Array.from(entree) : reechantillonner(entree, taux);
    const duree = bloc.length / TAUX;
    let somme = 0;
    for (let i = 0; i < bloc.length; i++) somme += bloc[i] * bloc[i];
    const niveau = Math.sqrt(somme / bloc.length);
    const parle = niveau > Math.max(0.012, v.bruit * 3);
    if (!v.enParole && !parle) v.bruit = v.bruit * 0.95 + niveau * 0.05;
    if (parle) {
      if (!v.enParole) {
        v.enParole = true;
        v.morceaux.push(...v.avant);
        v.longueur += v.avant.reduce((n, b) => n + b.length, 0) / TAUX;
        v.avant = [];
        majCrayon();
      }
      v.parole += duree;
      v.silence = 0;
    } else if (v.enParole) {
      v.silence += duree;
    }
    if (v.enParole) {
      v.morceaux.push(bloc);
      v.longueur += duree;
      if (v.silence >= 0.7 || v.longueur >= 25) envoyerPhrase();
    } else {
      v.avant.push(bloc);
      if (v.avant.length > 3) v.avant.shift();
    }
  }

  function reechantillonner(entree, taux) {
    const longueur = Math.round(entree.length * TAUX / taux);
    const sortie = new Float32Array(longueur);
    const pas = taux / TAUX;
    for (let i = 0; i < longueur; i++) {
      const x = i * pas;
      const a = Math.floor(x);
      const b = Math.min(a + 1, entree.length - 1);
      sortie[i] = entree[a] + (entree[b] - entree[a]) * (x - a);
    }
    return sortie;
  }

  function envoyerPhrase() {
    const v = voix;
    if (!v) return;
    const assez = v.parole >= 0.35;
    const audio = assez ? concatener(v.morceaux) : null;
    v.morceaux = [];
    v.enParole = false;
    v.parole = 0;
    v.silence = 0;
    v.longueur = 0;
    if (audio) {
      enAttente++;
      obtenirTravailleur().postMessage({
        type: 'transcrire', id: ++numeroPhrase, generation: v.generation, audio, modele: v.modele, langue: 'french',
      }, [audio.buffer]);
    }
    majCrayon();
  }

  function concatener(morceaux) {
    const total = morceaux.reduce((n, b) => n + b.length, 0);
    const audio = new Float32Array(total);
    let position = 0;
    for (const b of morceaux) { audio.set(b, position); position += b.length; }
    return audio;
  }

  /** Arrête le micro ; les phrases déjà dites s'écrivent encore, sauf si on abandonne. */
  function arreterWhisper(abandonner) {
    const v = voix;
    if (v) {
      if (!abandonner && v.enParole) envoyerPhrase();
      v.processeur.onaudioprocess = null;
      try { v.source.disconnect(); v.processeur.disconnect(); } catch { /* déjà débranché */ }
      v.flux.getTracks().forEach((t) => t.stop());
      v.contexte.close().catch(() => {});
      voix = null;
    }
    if (abandonner) {
      generationVoix++;
      enAttente = 0;
      vidange = false;
    } else {
      vidange = enAttente > 0;
    }
    if (vidange) {
      majCrayon();
    } else {
      afficherCrayon('');
    }
  }

  function finirVidange() {
    vidange = false;
    afficherCrayon('');
    if (bandeauDictee) bandeauDictee.hidden = true;
  }

  function joindre() { if (!lectureSeule && !modeSource) champFichier.click(); }
  async function joindreFichiers(fichiers) { for (const f of fichiers) await insererFichier(f); }

  function dicter() { commande('dicter'); }
  function dicteePossible() { const e = etatDictee(); return e === 'ok' || e === 'whisper'; }
  function dicteeIntegree() { return etatDictee() === 'whisper'; }

  return {
    initialiser, charger, contenu, estSale, marquerPropre, basculerSource, enModeSource, focus,
    arreterDictee, remplirIntegrees, remplacerContenu, dicter, dicteePossible, joindre, joindreFichiers, dicteeIntegree, modeleVoix, choisirModeleVoix,
    lotEncre, secherEncre, encrePossible, positionCurseur, plageA, texteCourant,
  };
})();
