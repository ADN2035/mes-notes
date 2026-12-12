'use strict';

/*
 * Rendu Markdown → éléments DOM, sans bibliothèque et sans innerHTML :
 * le texte des notes est toujours inséré comme du texte, jamais comme du HTML.
 *
 * Pris en charge : titres, paragraphes (chaque retour à la ligne est gardé),
 * listes à puces et numérotées imbriquées, cases à cocher, citations,
 * blocs de code, lignes de séparation, tableaux, gras, italique, barré,
 * code, liens, images, adresses web.
 *
 * Liens entre notes (comme Obsidian) : [[Titre]], [[Titre|texte affiché]], et
 * ![[Titre]] seul sur sa ligne pour intégrer une autre note (options.integrer).
 *
 * Markdown.rendre(texte, { casesActives, integrer }) renvoie un DocumentFragment.
 * Chaque case à cocher porte data-ligne : le numéro de sa ligne dans le texte.
 */
const Markdown = (() => {
  const RE_LISTE = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/;
  const RE_TITRE = /^(#{1,6})\s+(.*?)\s*#*\s*$/;
  const RE_REGLE = /^\s{0,3}([-*_])(\s*\1){2,}\s*$/;
  const RE_SEPARATEUR_TABLEAU = /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?\s*$/;
  const RE_CASE = /^\[([ xX])\]\s+/;
  const RE_CODE = /^\s*```/;
  const RE_CITATION = /^\s*>/;
  const RE_INTEGRE = /^\s*!\[\[([^\[\]|\n]+?)(?:\|([^\[\]\n]*))?\]\]\s*$/;

  const RE_EN_LIGNE = new RegExp([
    '`([^`]+)`',                                      // 1 : code
    '!\\[([^\\]]*)\\]\\(([^)\\s]+)\\)',               // 2, 3 : image
    '\\[((?:[^\\[\\]]|\\[[^\\]]*\\])+)\\]\\(([^)\\s]+)\\)', // 4, 5 : lien (le texte peut contenir une image ou [1])
    '<((?:https?:\\/\\/|mailto:)[^>\\s]+)>',          // 6 : lien entre chevrons
    '\\*\\*(.+?)\\*\\*',                              // 7 : gras
    '~~(.+?)~~',                                       // 8 : barré
    '\\*(?![\\s*])(.+?)\\*',                           // 9 : italique
    '<br\\s*\\/?>',                                    // retour à la ligne (tableaux)
    '(https?:\\/\\/[^\\s<>()]*[^\\s<>().,;:!?\'"])',   // 10 : adresse web seule
    '\\\\([\\\\`*_\\[\\]()#+\\-.!|~<>])',              // 11 : caractère échappé, affiché tel quel
    '(!?)\\[\\[([^\\[\\]|\\n]+?)(?:\\|([^\\[\\]\\n]*))?\\]\\]',   // 12, 13, 14 : lien vers une note
  ].join('|'), 'g');

  function creer(balise, classe) {
    const element = document.createElement(balise);
    if (classe) element.className = classe;
    return element;
  }

  /** Adresse autorisée, ou null. Les pièces jointes sont servies par le serveur. */
  function urlSure(url, image) {
    url = url.trim();
    const pieceJointe = url.match(/^(?:\.\.\/)*_pieces-jointes\/([^/?#]+)$/);
    if (pieceJointe) return 'notes/_pieces-jointes/' + pieceJointe[1];  // relatif : marche aussi en ligne
    if (/^https?:\/\//i.test(url)) return url;
    if (!image && /^mailto:/i.test(url)) return url;
    return null;
  }

  /* ---------- En ligne ---------- */

  function enLigne(texte, parent) {
    const re = new RegExp(RE_EN_LIGNE.source, 'g');
    let dernier = 0;
    let m;
    while ((m = re.exec(texte))) {
      if (m.index > dernier) parent.append(texte.slice(dernier, m.index));
      dernier = re.lastIndex;
      if (m[1] !== undefined) {
        const code = creer('code');
        code.textContent = m[1];
        parent.append(code);
      } else if (m[3] !== undefined) {
        const src = urlSure(m[3], true);
        if (src) {
          const img = creer('img');
          img.src = src;
          img.alt = m[2];
          img.loading = 'lazy';
          parent.append(img);
        } else {
          parent.append(m[0]);
        }
      } else if (m[5] !== undefined) {
        lien(m[5], m[4], parent, true);
      } else if (m[6] !== undefined) {
        lien(m[6], m[6], parent, false, 'chevrons');
      } else if (m[7] !== undefined) {
        parent.append(entourer('strong', m[7]));
      } else if (m[8] !== undefined) {
        parent.append(entourer('del', m[8]));
      } else if (m[9] !== undefined) {
        parent.append(entourer('em', m[9]));
      } else if (m[10] !== undefined) {
        lien(m[10], m[10], parent, false, 'nue');
      } else if (m[11] !== undefined) {
        parent.append(m[11]);
      } else if (m[13] !== undefined) {
        parent.append(lienNote(m[13], m[14], m[12] === '!'));
      } else {
        parent.append(creer('br'));
      }
    }
    if (dernier < texte.length) parent.append(texte.slice(dernier));
  }

  /** Lien vers une autre note : la cible est un titre, résolu par app.js au clic. */
  function lienNote(cible, alias, integre) {
    const a = creer('a', 'wikilien');
    a.href = '#';
    a.dataset.cible = cible.trim();
    if (alias !== undefined) a.dataset.alias = alias;
    if (integre) a.dataset.integre = '';
    a.textContent = alias !== undefined && alias.trim() ? alias : cible.trim();
    return a;
  }

  /** Bloc ![[Titre]] : le contenu de l'autre note, en lecture seule (un seul niveau). */
  function noteIntegree(cible, alias, options) {
    const bloc = creer('div', 'note-integree');
    bloc.contentEditable = 'false';
    bloc.dataset.integre = '';
    bloc.dataset.cible = cible.trim();
    if (alias !== undefined) bloc.dataset.alias = alias;
    const entete = creer('div', 'note-integree-titre');
    entete.append(lienNote(cible, alias, false));
    const corps = creer('div', 'note-integree-corps');
    bloc.append(entete, corps);
    remplirIntegree(bloc, options.integrer);
    return bloc;
  }

  /** (Re)remplit un bloc intégré ; integrer(titre) → texte, null (absente) ou undefined (pas encore chargé). */
  function remplirIntegree(bloc, integrer) {
    const corps = bloc.querySelector('.note-integree-corps');
    if (!corps) return;
    const texte = integrer ? integrer(bloc.dataset.cible) : undefined;
    bloc.classList.toggle('en-attente', texte === undefined);
    bloc.classList.toggle('absente', texte === null);
    if (typeof texte === 'string') {
      corps.replaceChildren(rendre(texte, { dansIntegree: true }));
    } else {
      corps.textContent = texte === null ? 'Cette note n\'existe pas.' : 'Chargement…';
    }
  }

  function entourer(balise, texte) {
    const element = creer(balise);
    enLigne(texte, element);
    return element;
  }

  function lien(url, texte, parent, texteRiche, forme) {
    const href = urlSure(url, false);
    if (!href) {
      parent.append(texte);
      return;
    }
    const a = creer('a');
    a.href = href;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    if (forme) a.dataset.forme = forme;
    if (texteRiche) enLigne(texte, a);
    else a.textContent = texte;
    parent.append(a);
  }

  /* ---------- Blocs ---------- */

  function estTableau(lignes, i) {
    return lignes[i].t.trim().startsWith('|') && i + 1 < lignes.length
      && RE_SEPARATEUR_TABLEAU.test(lignes[i + 1].t);
  }

  function debutBloc(lignes, i) {
    const t = lignes[i].t;
    return RE_CODE.test(t) || RE_TITRE.test(t) || RE_REGLE.test(t) || RE_CITATION.test(t)
      || RE_LISTE.test(t) || RE_INTEGRE.test(t) || estTableau(lignes, i);
  }

  /** lignes : [{ t: texte, n: numéro de ligne dans la note }] */
  function blocs(lignes, parent, options) {
    let i = 0;
    while (i < lignes.length) {
      const t = lignes[i].t;
      let m;
      if (!t.trim()) {
        i++;
      } else if (RE_CODE.test(t)) {
        const code = [];
        i++;
        while (i < lignes.length && !RE_CODE.test(lignes[i].t)) code.push(lignes[i++].t);
        i++;
        const pre = creer('pre');
        const element = creer('code');
        element.textContent = code.join('\n');
        pre.append(element);
        parent.append(pre);
      } else if ((m = t.match(RE_TITRE))) {
        const titre = creer('h' + m[1].length);
        enLigne(m[2], titre);
        parent.append(titre);
        i++;
      } else if (RE_REGLE.test(t)) {
        parent.append(creer('hr'));
        i++;
      } else if ((m = t.match(RE_INTEGRE)) && !options.dansIntegree) {
        parent.append(noteIntegree(m[1], m[2], options));
        i++;
      } else if (estTableau(lignes, i)) {
        i = tableau(lignes, i, parent);
      } else if (RE_CITATION.test(t)) {
        const sous = [];
        while (i < lignes.length && RE_CITATION.test(lignes[i].t)) {
          sous.push({ t: lignes[i].t.replace(/^\s*> ?/, ''), n: lignes[i].n });
          i++;
        }
        const citation = creer('blockquote');
        blocs(sous, citation, options);
        parent.append(citation);
      } else if (RE_LISTE.test(t)) {
        i = liste(lignes, i, parent, options);
      } else {
        // Paragraphe : les lignes qui se suivent, retours à la ligne gardés
        // (dans les notes Evernote, chaque ligne compte).
        const p = creer('p');
        let premiere = true;
        while (i < lignes.length && lignes[i].t.trim() && (premiere || !debutBloc(lignes, i))) {
          if (!premiere) p.append(creer('br'));
          enLigne(lignes[i].t.trim(), p);
          premiere = false;
          i++;
        }
        parent.append(p);
      }
    }
  }

  function liste(lignes, i, parent, options) {
    const pile = []; // niveaux ouverts : { retrait, liste, li }
    while (i < lignes.length) {
      const t = lignes[i].t;
      const m = t.match(RE_LISTE);
      if (!m) {
        if (!t.trim()) {
          // Une ligne vide entre deux éléments ne coupe pas la liste.
          if (i + 1 < lignes.length && RE_LISTE.test(lignes[i + 1].t)) {
            i++;
            continue;
          }
          break;
        }
        if (/^\s+/.test(t) && pile.length && pile[pile.length - 1].li) {
          // Ligne en retrait : suite du dernier élément.
          const texte = pile[pile.length - 1].li.querySelector(':scope > .texte');
          texte.append(creer('br'));
          enLigne(t.trim(), texte);
          i++;
          continue;
        }
        break;
      }

      const retrait = m[1].replace(/\t/g, '    ').length;
      const numerotee = /\d/.test(m[2]);
      const tache = !numerotee && RE_CASE.test(m[3]);
      while (pile.length && retrait < pile[pile.length - 1].retrait) pile.pop();
      let niveau = pile[pile.length - 1];
      let conteneur = niveau && niveau.li ? niveau.li : parent;
      if (niveau && retrait === niveau.retrait && (niveau.numerotee !== numerotee || niveau.tache !== tache)) {
        // Puces, numéros ou cases qui se suivent au même niveau : nouvelle liste.
        pile.pop();
        conteneur = niveau.conteneur;
        niveau = null;
      }
      if (!niveau || retrait > niveau.retrait) {
        const element = creer(numerotee ? 'ol' : 'ul');
        if (numerotee && parseInt(m[2], 10) !== 1) element.start = parseInt(m[2], 10);
        conteneur.append(element);
        niveau = { retrait, numerotee, tache, conteneur, liste: element, li: null };
        pile.push(niveau);
      }

      const li = creer('li');
      let contenu = m[3];
      const caseACocher = contenu.match(RE_CASE);
      if (caseACocher) {
        li.className = 'tache';
        niveau.liste.classList.add('taches');
        const boite = creer('input');
        boite.type = 'checkbox';
        boite.checked = caseACocher[1] !== ' ';
        boite.dataset.ligne = lignes[i].n;
        boite.disabled = !options.casesActives;
        boite.contentEditable = 'false';
        boite.setAttribute('aria-label', 'Marquer comme fait');
        li.append(boite);
        contenu = contenu.slice(caseACocher[0].length);
      }
      const texte = creer('span', 'texte');
      enLigne(contenu, texte);
      li.append(texte);
      if (caseACocher && caseACocher[1] !== ' ') li.classList.add('faite');
      niveau.liste.append(li);
      niveau.li = li;
      i++;
    }
    return i;
  }

  function cellules(ligne) {
    let t = ligne.trim();
    if (t.startsWith('|')) t = t.slice(1);
    if (t.endsWith('|') && !t.endsWith('\\|')) t = t.slice(0, -1);
    return t.split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, '|'));
  }

  function tableau(lignes, i, parent) {
    const table = creer('table');
    const entete = creer('thead');
    const corps = creer('tbody');
    const rangee = creer('tr');
    for (const texte of cellules(lignes[i].t)) {
      const th = creer('th');
      enLigne(texte, th);
      rangee.append(th);
    }
    entete.append(rangee);
    i += 2;
    while (i < lignes.length && lignes[i].t.trim().startsWith('|')) {
      const tr = creer('tr');
      for (const texte of cellules(lignes[i].t)) {
        const td = creer('td');
        enLigne(texte, td);
        tr.append(td);
      }
      corps.append(tr);
      i++;
    }
    table.append(entete, corps);
    const conteneur = creer('div', 'tableau');
    conteneur.append(table);
    parent.append(conteneur);
    return i;
  }

  function rendre(texte, options = {}) {
    const lignes = texte.replace(/\r\n?/g, '\n').split('\n').map((t, n) => ({ t, n }));
    const fragment = document.createDocumentFragment();
    blocs(lignes, fragment, options);
    return fragment;
  }

  /* ---------- Éléments DOM → Markdown (éditeur visuel) ---------- */

  const BLOCS = new Set(['P', 'DIV', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'UL', 'OL', 'BLOCKQUOTE',
    'PRE', 'HR', 'TABLE', 'SECTION', 'ARTICLE', 'HEADER', 'FOOTER', 'FIGURE']);

  /**
   * Échappe seulement ce qui serait pris pour de la syntaxe Markdown,
   * pour que le texte d'une note change le moins possible.
   */
  function echapper(texte) {
    let t = texte.replace(/ /g, ' ');
    t = t.replace(/\\(?=[\\`*_\[\]()#+\-.!|~<>])/g, '\\\\');   // \ devant un caractère spécial
    t = t.replace(/\*/g, '\\*');                                // * (rétabli plus bas s'il est seul)
    if ((t.match(/`/g) || []).length > 1) t = t.replace(/`/g, '\\`');
    t = t.replace(/~~/g, '\\~\\~');
    t = t.replace(/\[(?=[^\]]*\]\()/g, '\\[');                  // [texte](…) qui deviendrait un lien
    t = t.replace(/<(?=https?:\/\/|mailto:|br\s*\/?>)/gi, '\\<');
    return t;
  }

  /** Un * seul sur sa ligne ne peut rien mettre en forme : inutile de l'échapper. */
  function etoilesSeules(ligne) {
    const echappees = (ligne.match(/\\\*/g) || []).length;
    const autres = (ligne.replace(/\\\*/g, '').match(/\*/g) || []).length;
    if (echappees === 1 && autres === 0 && !/^\s*\\\*\s/.test(ligne)) return ligne.replace('\\*', '*');
    return ligne;
  }

  /** En début de ligne : #, >, -, +, 1., | et ``` seraient lus comme des blocs. */
  function echapperDebutLigne(ligne) {
    if (/^\s*(#{1,6}\s|>|[-+]\s|```|\||-{3,}\s*$|_{3,}\s*$)/.test(ligne)) return ligne.replace(/^(\s*)(.)/, '$1\\$2');
    // « * » en début de ligne est déjà échappé par echapper().
    return ligne.replace(/^(\s*\d+)([.)])(\s)/, '$1\\$2$3');
  }

  function cheminMarkdown(url, options) {
    const pieceJointe = (url || '').match(/^\/?notes\/_pieces-jointes\/([^/?#]+)$/);
    if (pieceJointe) return (options.prefixe || '') + '_pieces-jointes/' + pieceJointe[1];
    return (url || '').replace(/ /g, '%20').replace(/\)/g, '%29');
  }

  function enLigneMd(noeud, options) {
    let sortie = '';
    for (const enfant of Array.from(noeud.childNodes)) sortie += noeudEnLigneMd(enfant, options);
    return sortie;
  }

  function marquer(texte, marque) {
    if (!texte.trim()) return texte;
    const debut = texte.match(/^\s*/)[0];
    const fin = texte.match(/\s*$/)[0];
    return debut + marque + texte.trim() + marque + fin;
  }

  function noeudEnLigneMd(noeud, options) {
    if (noeud.nodeType === Node.TEXT_NODE) return echapper(noeud.nodeValue.replace(/[\t\r\n]+/g, ' '));
    if (noeud.nodeType !== Node.ELEMENT_NODE) return '';
    const b = noeud.tagName;
    if (b === 'BR') return '\n';
    if (b === 'INPUT' || b === 'SCRIPT' || b === 'STYLE') return '';
    if (b === 'IMG') {
      const alt = (noeud.getAttribute('alt') || '').replace(/[\[\]]/g, '');
      // data-source : adresse d'origine d'une pièce jointe affichée en ligne (voir app.js).
      return `![${alt}](${cheminMarkdown(noeud.dataset.source || noeud.getAttribute('src'), options)})`;
    }
    if (noeud.classList.contains('note-integree')) return '\n' + lienNoteMd(noeud) + '\n';
    if (b === 'A' && noeud.dataset.cible !== undefined) return lienNoteMd(noeud);
    if (b === 'A') {
      const href = noeud.getAttribute('href') || '';
      const texte = enLigneMd(noeud, options);
      if (!href) return texte;
      if (noeud.textContent === href && /^(https?:\/\/|mailto:)\S+$/.test(href) && !noeud.querySelector('img')) {
        return noeud.dataset.forme === 'nue' ? href : `<${href}>`; // garder la forme d'origine
      }
      return `[${texte.trim() || href}](${cheminMarkdown(href, options)})`;
    }
    if (b === 'CODE') return '`' + noeud.textContent.replace(/`/g, '') + '`';
    if (b === 'STRONG' || b === 'B') return marquer(enLigneMd(noeud, options), '**');
    if (b === 'EM' || b === 'I') return marquer(enLigneMd(noeud, options), '*');
    if (b === 'DEL' || b === 'S' || b === 'STRIKE') return marquer(enLigneMd(noeud, options), '~~');
    if (BLOCS.has(b) || b === 'LI') {
      // Un bloc au milieu d'un texte (cas d'un élément de liste) : nouvelle ligne.
      const interieur = depuisBlocs(noeud, options);
      return interieur ? '\n' + interieur + '\n' : '';
    }
    return enLigneMd(noeud, options); // span, font, mark, u…
  }

  /** [[cible]], [[cible|texte]] ou ![[…]] (lien ou bloc intégré). */
  function lienNoteMd(noeud) {
    const cible = noeud.dataset.cible.replace(/[\[\]|\n]/g, '');
    const integre = noeud.dataset.integre !== undefined ? '!' : '';
    let texte;
    if (noeud.classList.contains('note-integree')) texte = noeud.dataset.alias;
    else {
      texte = noeud.textContent.replace(/[\[\]|\n]/g, '');
      if (texte === cible) {
        // Forme d'origine gardée : [[A]] reste [[A]], [[A|]] reste [[A|]].
        if (noeud.dataset.alias === undefined) texte = undefined;
        else if (noeud.dataset.alias === '') texte = '';
      }
    }
    return integre + '[[' + cible + (texte !== undefined ? '|' + texte : '') + ']]';
  }

  /** Un paragraphe : chaque ligne nettoyée et protégée. */
  function paragraphe(texte) {
    return texte.split('\n').map((l) => etoilesSeules(echapperDebutLigne(l.replace(/^ +| +$/g, '')))).join('\n')
      .replace(/^\n+|\n+$/g, '');
  }

  function listeMd(element, profondeur, options) {
    const lignes = [];
    const retrait = '  '.repeat(profondeur);
    const numerotee = element.tagName === 'OL';
    let numero = numerotee ? Number(element.getAttribute('start') || 1) : 0;
    for (const li of Array.from(element.children)) {
      if (li.tagName === 'UL' || li.tagName === 'OL') { // liste imbriquée hors d'un <li>
        lignes.push(listeMd(li, profondeur + 1, options));
        continue;
      }
      if (li.tagName !== 'LI') continue;
      let puce = numerotee ? `${numero++}. ` : '- ';
      const boite = Array.from(li.children).find((e) => e.tagName === 'INPUT' && e.type === 'checkbox');
      if (boite || element.classList.contains('taches')) {
        puce = '- ' + (boite && boite.checked ? '[x] ' : '[ ] ');
      }
      let texte = '';
      const sousListes = [];
      for (const enfant of Array.from(li.childNodes)) {
        if (enfant.nodeType === Node.ELEMENT_NODE && (enfant.tagName === 'UL' || enfant.tagName === 'OL')) {
          sousListes.push(enfant);
        } else {
          texte += noeudEnLigneMd(enfant, options);
        }
      }
      const morceaux = texte.replace(/^\s+|\s+$/g, '').split(/\n+/).map((l) => l.trim());
      lignes.push(retrait + puce + (morceaux[0] || ''));
      for (const suite of morceaux.slice(1)) lignes.push(retrait + '  ' + suite);
      for (const sous of sousListes) lignes.push(listeMd(sous, profondeur + 1, options));
    }
    return lignes.filter((l) => l !== '').join('\n');
  }

  function tableauMd(table, options) {
    const rangees = Array.from(table.querySelectorAll('tr')).map((tr) =>
      Array.from(tr.children).filter((c) => c.tagName === 'TD' || c.tagName === 'TH').map((c) =>
        enLigneMd(c, options).trim().replace(/\n+/g, '<br>').replace(/\|/g, '\\|')));
    if (!rangees.length) return '';
    const largeur = Math.max(...rangees.map((r) => r.length));
    const pleines = rangees.map((r) => r.concat(Array(largeur - r.length).fill('')));
    const ligne = (r) => '| ' + r.join(' | ') + ' |';
    return [ligne(pleines[0]), '|' + ' --- |'.repeat(largeur), ...pleines.slice(1).map(ligne)].join('\n');
  }

  function blocMd(element, options) {
    const b = element.tagName;
    if (element.classList.contains('note-integree')) return lienNoteMd(element);
    if (/^H[1-6]$/.test(b)) {
      const texte = enLigneMd(element, options).replace(/\s*\n\s*/g, ' ').trim();
      return texte ? '#'.repeat(Number(b[1])) + ' ' + texte : '';
    }
    if (b === 'HR') return '---';
    if (b === 'UL' || b === 'OL') return listeMd(element, 0, options);
    if (b === 'TABLE') return tableauMd(element, options);
    if (b === 'PRE') return '```\n' + element.textContent.replace(/\n$/, '') + '\n```';
    if (b === 'BLOCKQUOTE') {
      const interieur = depuisBlocs(element, options);
      return interieur ? interieur.split('\n').map((l) => (l ? '> ' + l : '>')).join('\n') : '';
    }
    return depuisBlocs(element, options); // p, div, section…
  }

  /** Les enfants d'un conteneur : texte et éléments en ligne regroupés en paragraphes. */
  function depuisBlocs(conteneur, options) {
    const blocs = [];
    let enCours = '';
    const vider = () => {
      const p = paragraphe(enCours);
      if (p.trim()) blocs.push(p);
      enCours = '';
    };
    for (const enfant of Array.from(conteneur.childNodes)) {
      if (enfant.nodeType === Node.ELEMENT_NODE && BLOCS.has(enfant.tagName)) {
        vider();
        const md = blocMd(enfant, options);
        if (md.trim()) blocs.push(md);
      } else {
        enCours += noeudEnLigneMd(enfant, options);
      }
    }
    vider();
    return blocs.join('\n\n');
  }

  /**
   * Retransforme le contenu de l'éditeur visuel en Markdown.
   * options.prefixe : '../' pour une note rangée dans un carnet (chemin des pièces jointes).
   */
  function depuisDom(racine, options = {}) {
    // Sur une copie dont les morceaux de texte voisins sont réunis : l'échappement
    // doit voir « [texte](…) » en entier, même écrit en plusieurs morceaux.
    const copie = racine.cloneNode(true);
    copie.normalize();
    return depuisBlocs(copie, options).replace(/\n{3,}/g, '\n\n').trim();
  }

  return { rendre, depuisDom, remplirIntegree };
})();
