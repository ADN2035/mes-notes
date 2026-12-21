'use strict';

/*
 * Liens entre notes, à la manière d'Obsidian, calculés dans le navigateur
 * (rien n'est envoyé ailleurs) :
 *  - liens [[Titre]] / [[Titre|texte]] / ![[Titre]] : sortants, rétroliens, liens vers des notes absentes ;
 *  - mentions non liées : une autre note cite le titre sans lien ;
 *  - notes apparentées : mots rares en commun (TF-IDF, similarité cosinus) ;
 *  - données du graphe.
 *
 * Liens.construire(resumes, contenus) prépare tout ; les autres fonctions lisent ce résultat.
 * resumes : la liste de /api/notes ; contenus : { id: texte } de /api/contenus.
 */
const Liens = (() => {
  const RE_LIEN = /(!?)\[\[([^\[\]|\n]+?)(?:\|([^\[\]\n]*))?\]\]/g;
  const CARNET_MODELES = 'modèles';
  const MAX_APPARENTEES = 5;
  const SEUIL_APPARENTEES = 0.12;
  const TITRES_IGNORES = new Set(['sans titre', 'note sans titre', 'untitled', 'untitled note']);

  // Mots trop courants pour dire quelque chose du sujet d'une note.
  const MOTS_VIDES = new Set(`
    alors au aucun aussi autre autres avant avec avoir bon car ce cela ces cet cette ceux chaque ci comme comment dans
    de des du dedans dehors depuis devrait doit donc dos debut elle elles en encore est et etaient etait etant etc ete
    etre eu fait faire fais faut fois font hors ici il ils je juste la le les leur leurs lui ma mais me meme mes moi
    moins mon mot ne ni nos notre nous on ont ou par parce pas peu peut plupart plus pour pourquoi quand que quel quelle
    quelles quels qui quoi sa sans se ses seulement si sien son sont sous soit sur ta tandis tellement tels tes ton tous
    tout toute toutes tres trop tu un une unes uns vos votre vous vu ca ici la-bas lors leur avoir ayant aux celle celles
    celui chez dont elle-meme entre jusqu jusque lorsque malgre memes nul parmi pendant puis quoique selon sera seront
    serait sauf toi vers voici voila y a ai as avons avez aura auront aurait sont suis es sommes etes etait
    fait faire faites peut peuvent pouvoir veux veut vouloir dois doivent bien tres beaucoup chose choses
    the and for with that this from are was you your not but have has can will what when how
    https http www com org html note notes jpg png pdf pieces jointes
  `.split(/\s+/).filter(Boolean));

  let etat = {
    notes: new Map(),        // id -> { id, titre, carnet, tags, modifie, contenu }
    parTitre: new Map(),     // clé du titre -> id (la note la plus récente)
    sortants: new Map(),     // id -> [{ cible, id|null, integre }]
    entrants: new Map(),     // id -> Set des ids qui pointent vers elle
    apparentees: new Map(),  // id -> [{ id, score }]
    vocabulaire: null,       // { df, total, maxDf, index } pour comparer un texte quelconque aux notes
  };

  /* ---------- Outils ---------- */

  function normaliser(texte) {
    return (texte || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  }

  /** Clé d'un titre : majuscules et forme des accents ignorées ; « Titre#Section » → « titre ». */
  function cle(titre) {
    return (titre || '').split('#')[0].normalize('NFC').trim().toLowerCase();
  }

  /** Le texte sans blocs de code ni code en ligne (on n'y cherche ni liens ni mentions). */
  function sansCode(texte) {
    return texte.replace(/```[\s\S]*?(```|$)/g, (m) => ' '.repeat(m.length))
      .replace(/`[^`\n]*`/g, (m) => ' '.repeat(m.length));
  }

  /** Les liens [[ ]] d'un texte : [{ cible, alias, integre, debut, fin }]. */
  function extraire(texte) {
    const propre = sansCode(texte || '');
    const liens = [];
    for (const m of propre.matchAll(RE_LIEN)) {
      liens.push({ cible: m[2].trim(), alias: m[3], integre: m[1] === '!', debut: m.index, fin: m.index + m[0].length });
    }
    return liens;
  }

  function echapperRegex(texte) {
    return texte.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  /**
   * Position de la première mention du titre dans le texte, hors liens [[ ]] et code :
   * mot entier, majuscules ignorées. -1 si aucune.
   */
  function trouverMention(texte, titre) {
    if (!titre || !texte) return -1;
    const propre = sansCode(texte).replace(RE_LIEN, (m) => ' '.repeat(m.length));
    const re = new RegExp(`(?<![\\p{L}\\p{N}_])${echapperRegex(titre.normalize('NFC'))}(?![\\p{L}\\p{N}_])`, 'iu');
    const m = propre.normalize('NFC').match(re);
    // NFC peut changer la longueur : on ne renvoie une position que si elle reste juste.
    if (!m) return -1;
    return propre.normalize('NFC') === propre ? m.index : -1;
  }

  /** La ligne autour d'une position, sans syntaxe Markdown, pour montrer le contexte. */
  function contexte(texte, position, longueur = 160) {
    const debut = texte.lastIndexOf('\n', position - 1) + 1;
    let fin = texte.indexOf('\n', position);
    if (fin < 0) fin = texte.length;
    let ligne = texte.slice(debut, fin)
      .replace(/!?\[\[([^\[\]|\n]+?)(?:\|([^\[\]\n]*))?\]\]/g, (m, c, a) => (a && a.trim()) || c)
      .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
      .replace(/^\s*(#{1,6}\s+|>\s?|[-*+]\s+(\[[ xX]\]\s+)?|\d+[.)]\s+)/, '')
      .replace(/\*\*|~~|`/g, '')
      .replace(/\s+/g, ' ').trim();
    if (ligne.length > longueur) {
      const centre = Math.max(0, position - debut - longueur / 3);
      ligne = (centre > 0 ? '…' : '') + ligne.slice(centre, centre + longueur) + '…';
    }
    return ligne;
  }

  function estModele(note) {
    return cle(note.carnet) === CARNET_MODELES;
  }

  /* ---------- Construction ---------- */

  function mots(texte) {
    const propre = normaliser(texte)
      .replace(/https?:\/\/\S+/g, ' ')
      .replace(/_pieces-jointes\/\S+/g, ' ');
    return propre.match(/[a-z][a-z0-9]{2,}/g) || [];
  }

  function construire(resumes, contenus) {
    const notes = new Map();
    for (const r of resumes) {
      notes.set(r.id, { id: r.id, titre: r.titre || 'Sans titre', carnet: r.carnet || '', tags: r.tags || [], modifie: r.modifie || '', contenu: contenus[r.id] ?? '' });
    }

    // Titres → note (la plus récente en cas de doublon)
    const parTitre = new Map();
    const parDate = [...notes.values()].sort((a, b) => a.modifie.localeCompare(b.modifie));
    for (const n of parDate) parTitre.set(cle(n.titre), n.id);

    // Liens sortants et rétroliens
    const sortants = new Map();
    const entrants = new Map();
    for (const n of notes.values()) {
      const liens = extraire(n.contenu).map((l) => ({ ...l, id: parTitre.get(cle(l.cible)) || null }));
      sortants.set(n.id, liens);
      for (const l of liens) {
        if (!l.id || l.id === n.id) continue;
        if (!entrants.has(l.id)) entrants.set(l.id, new Set());
        entrants.get(l.id).add(n.id);
      }
    }

    const vocabulaire = {};
    etat = { notes, parTitre, sortants, entrants, apparentees: calculerApparentees(notes, vocabulaire), vocabulaire };
    return etat;
  }

  /** TF-IDF + cosinus, avec un index inversé pour ne comparer que les notes qui partagent des mots. */
  function calculerApparentees(notes, vocabulaire = {}) {
    const vecteurs = new Map();
    const df = new Map();
    const candidates = [...notes.values()].filter((n) => !estModele(n));
    for (const n of candidates) {
      const tf = new Map();
      const ajouter = (m, poids) => {
        if (MOTS_VIDES.has(m) || /^\d+$/.test(m)) return;
        tf.set(m, (tf.get(m) || 0) + poids);
      };
      for (const m of mots(n.titre)) ajouter(m, 3);
      for (const t of n.tags) for (const m of mots(t)) ajouter(m, 3);
      for (const m of mots(n.contenu)) ajouter(m, 1);
      if (tf.size < 3) continue; // trop peu de texte pour juger
      vecteurs.set(n.id, tf);
      for (const m of tf.keys()) df.set(m, (df.get(m) || 0) + 1);
    }

    const total = vecteurs.size;
    const maxDf = Math.max(3, total * 0.25); // un mot présent partout ne distingue rien
    const index = new Map(); // mot -> [[id, poids]]
    const ponderes = new Map();
    for (const [id, tf] of vecteurs) {
      const v = new Map();
      let norme = 0;
      for (const [m, f] of tf) {
        const d = df.get(m);
        if (d < 2 || d > maxDf) continue; // mot unique (aucun lien possible) ou trop courant
        const poids = (1 + Math.log(f)) * Math.log(total / d);
        v.set(m, poids);
        norme += poids * poids;
      }
      norme = Math.sqrt(norme);
      if (!norme) continue;
      for (const [m, p] of v) {
        const w = p / norme;
        v.set(m, w);
        if (!index.has(m)) index.set(m, []);
        index.get(m).push([id, w]);
      }
      ponderes.set(id, v);
    }

    Object.assign(vocabulaire, { df, total, maxDf, index });
    const resultat = new Map();
    for (const [id, v] of ponderes) {
      const scores = new Map();
      for (const [m, w] of v) {
        for (const [autre, w2] of index.get(m)) {
          if (autre !== id) scores.set(autre, (scores.get(autre) || 0) + w * w2);
        }
      }
      resultat.set(id, [...scores]
        .filter(([, s]) => s >= SEUIL_APPARENTEES)
        .sort((a, b) => b[1] - a[1])
        .slice(0, MAX_APPARENTEES)
        .map(([autre, score]) => ({ id: autre, score: Math.round(score * 100) / 100 })));
    }
    return resultat;
  }

  /* ---------- Lecture ---------- */

  /**
   * Les notes dont le vocabulaire rappelle ce texte (le paragraphe qu'on écrit) :
   * [{ id, titre, score }], au moins deux mots rares en commun. Pour la marge qui murmure.
   * options : exclure (Set d'ids), max, seuil.
   */
  function proches(texte, { exclure = new Set(), max = 2, seuil = 0.16 } = {}) {
    const voc = etat.vocabulaire;
    if (!voc?.index || !texte) return [];
    const tf = new Map();
    for (const m of mots(texte)) {
      if (MOTS_VIDES.has(m) || /^\d+$/.test(m)) continue;
      tf.set(m, (tf.get(m) || 0) + 1);
    }
    const requete = new Map();
    let norme = 0;
    for (const [m, f] of tf) {
      const d = voc.df.get(m);
      if (!d || d < 2 || d > voc.maxDf || !voc.index.has(m)) continue;
      const poids = (1 + Math.log(f)) * Math.log(voc.total / d);
      requete.set(m, poids);
      norme += poids * poids;
    }
    if (requete.size < 2) return [];
    norme = Math.sqrt(norme);
    const scores = new Map();
    const communs = new Map();
    for (const [m, p] of requete) {
      for (const [id, w] of voc.index.get(m)) {
        if (exclure.has(id)) continue;
        scores.set(id, (scores.get(id) || 0) + (p / norme) * w);
        communs.set(id, (communs.get(id) || 0) + 1);
      }
    }
    return [...scores]
      .filter(([id, score]) => score >= seuil && communs.get(id) >= 2 && etat.notes.has(id))
      .sort((a, b) => b[1] - a[1])
      .slice(0, max)
      .map(([id, score]) => ({ id, titre: etat.notes.get(id).titre, score: Math.round(score * 100) / 100 }));
  }

  /** Les mots qui comptent dans un texte (sans accents, sans mots vides ni nombres), chacun une fois. */
  function motsUtiles(texte) {
    return [...new Set(mots(texte || '').filter((m) => !MOTS_VIDES.has(m) && !/^\d+$/.test(m)))];
  }

  /** Les notes vers lesquelles celle-ci mène, par ses liens [[ ]] : [{ id, titre }]. */
  function suites(id) {
    const vues = new Set();
    const resultat = [];
    for (const l of etat.sortants.get(id) || []) {
      if (!l.id || l.id === id || vues.has(l.id)) continue;
      vues.add(l.id);
      resultat.push({ id: l.id, titre: etat.notes.get(l.id).titre });
    }
    return resultat;
  }

  /** Les notes liées à celle-ci, dans un sens ou dans l'autre. */
  function relies(id) {
    return new Set([...(etat.entrants.get(id) || []), ...(etat.sortants.get(id) || []).map((l) => l.id).filter(Boolean)]);
  }

  /** L'id de la note qui porte ce titre, ou null. */
  function resoudre(cible) {
    return etat.parTitre.get(cle(cible)) || null;
  }

  /** Les notes qui pointent vers celle-ci : [{ id, titre, contexte }]. */
  function retroliens(id) {
    const ids = etat.entrants.get(id) || new Set();
    return [...ids].map((source) => {
      const n = etat.notes.get(source);
      const lien = etat.sortants.get(source).find((l) => l.id === id);
      return { id: source, titre: n.titre, contexte: contexte(n.contenu, lien.debut) };
    }).sort((a, b) => a.titre.localeCompare(b.titre, 'fr'));
  }

  /** Les notes qui citent le titre de celle-ci sans lien : [{ id, titre, contexte }]. */
  function mentionsNonLiees(id) {
    const n = etat.notes.get(id);
    if (!n) return [];
    const titre = n.titre.trim();
    if (titre.length < 4 || TITRES_IGNORES.has(cle(titre)) || /^\d+$/.test(titre)) return [];
    const liees = etat.entrants.get(id) || new Set();
    const resultat = [];
    for (const autre of etat.notes.values()) {
      if (autre.id === id || liees.has(autre.id)) continue;
      const position = trouverMention(autre.contenu, titre);
      if (position >= 0) resultat.push({ id: autre.id, titre: autre.titre, contexte: contexte(autre.contenu, position) });
    }
    return resultat.sort((a, b) => a.titre.localeCompare(b.titre, 'fr'));
  }

  /** Les notes proches par le vocabulaire, sans celles déjà reliées dans un sens ou dans l'autre. */
  function apparentees(id) {
    const relies = new Set([...(etat.entrants.get(id) || []), ...(etat.sortants.get(id) || []).map((l) => l.id)]);
    return (etat.apparentees.get(id) || [])
      .filter((a) => !relies.has(a.id) && etat.notes.has(a.id))
      .map((a) => ({ ...a, titre: etat.notes.get(a.id).titre }));
  }

  /**
   * Données du graphe : { noeuds: [{ id, titre, carnet, tags, liens }], aretes: [{ a, b, type }] }.
   * options : apparentees (bool), modeles (bool), centre (id) et profondeur pour le graphe local.
   */
  function graphe(options = {}) {
    const aretes = new Map(); // "a|b" -> type (un lien l'emporte sur une suggestion)
    const sens = new Map();   // "a|b" -> id de la note qui écrit le [[ ]], ou 'deux'
    const ajouter = (a, b, type) => {
      if (!a || !b || a === b) return;
      const k = a < b ? `${a}|${b}` : `${b}|${a}`;
      if (aretes.get(k) !== 'lien') aretes.set(k, type);
      if (type === 'lien') sens.set(k, sens.has(k) && sens.get(k) !== a ? 'deux' : a);
    };
    for (const [id, liens] of etat.sortants) for (const l of liens) ajouter(id, l.id, 'lien');
    if (options.apparentees) {
      for (const [id, liste] of etat.apparentees) for (const a of liste) ajouter(id, a.id, 'apparentee');
    }

    let ids = new Set([...etat.notes.values()].filter((n) => options.modeles || !estModele(n)).map((n) => n.id));
    let liste = [...aretes].map(([k, type]) => { const [a, b] = k.split('|'); return { a, b, type, de: sens.get(k) || null }; })
      .filter((e) => ids.has(e.a) && ids.has(e.b));

    if (options.centre && ids.has(options.centre)) {
      const voisins = new Map();
      for (const e of liste) {
        if (!voisins.has(e.a)) voisins.set(e.a, []);
        if (!voisins.has(e.b)) voisins.set(e.b, []);
        voisins.get(e.a).push(e.b);
        voisins.get(e.b).push(e.a);
      }
      const garde = new Set([options.centre]);
      let front = [options.centre];
      for (let p = 0; p < (options.profondeur || 2); p++) {
        const suivant = [];
        for (const id of front) for (const v of voisins.get(id) || []) if (!garde.has(v)) { garde.add(v); suivant.push(v); }
        front = suivant;
      }
      ids = garde;
      liste = liste.filter((e) => ids.has(e.a) && ids.has(e.b));
    }

    const degre = new Map();
    for (const e of liste) {
      degre.set(e.a, (degre.get(e.a) || 0) + 1);
      degre.set(e.b, (degre.get(e.b) || 0) + 1);
    }
    const noeuds = [...ids].map((id) => {
      const n = etat.notes.get(id);
      return { id, titre: n.titre, carnet: n.carnet, tags: n.tags, liens: degre.get(id) || 0 };
    });
    return { noeuds, aretes: liste };
  }

  /** Les titres de toutes les notes (pour l'autocomplétion), les plus récentes d'abord. */
  function titres() {
    return [...etat.notes.values()].sort((a, b) => b.modifie.localeCompare(a.modifie)).map((n) => ({ id: n.id, titre: n.titre, carnet: n.carnet }));
  }

  function contenu(id) {
    return etat.notes.get(id)?.contenu;
  }

  /** Remplace [[ancien]] / [[ancien|…]] / ![[ancien]] par le nouveau titre. Renvoie le texte (inchangé si aucun lien). */
  function renommerLiens(texte, ancien, nouveau) {
    const k = cle(ancien);
    const code = sansCode(texte);
    let sortie = '';
    let dernier = 0;
    for (const m of code.matchAll(RE_LIEN)) {
      if (cle(m[2]) !== k) continue;
      const section = m[2].includes('#') ? m[2].slice(m[2].indexOf('#')) : '';
      sortie += texte.slice(dernier, m.index) + `${m[1]}[[${nouveau}${section}${m[3] !== undefined ? '|' + m[3] : ''}]]`;
      dernier = m.index + m[0].length;
    }
    return dernier ? sortie + texte.slice(dernier) : texte;
  }

  return {
    construire, resoudre, retroliens, mentionsNonLiees, apparentees, graphe, titres, contenu, proches, motsUtiles, suites, relies, estModele,
    extraire, trouverMention, renommerLiens, cle, normaliser,
    get etat() { return etat; },
  };
})();
