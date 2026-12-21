'use strict';

/*
 * Mes Notes en ligne : les notes sont lues et écrites directement dans le dépôt
 * privé GitHub (ADN2035/mes-notes-donnees), depuis le navigateur.
 *
 * Ce module reprend ce que fait serveur.py (Index) et stockage.py, et répond
 * aux mêmes routes /api/… : app.js n'a pas à savoir s'il parle au serveur du
 * Mac ou à GitHub.
 *
 * - Lecture : l'arbre complet du dépôt en un appel, puis le contenu de chaque
 *   fichier, mis en cache dans le navigateur (IndexedDB) d'après son empreinte
 *   (« sha ») : on ne retélécharge que ce qui a changé.
 * - Écriture : les changements sont appliqués tout de suite en mémoire, gardés
 *   dans le navigateur (pour survivre à une fermeture), puis envoyés en un seul
 *   « commit » quelques secondes plus tard.
 * - Si une note a aussi changé ailleurs entre-temps, notre version est gardée
 *   et l'autre est copiée dans .conflits/<date>/ : rien n'est perdu.
 */

const DepotGithub = (() => {
  const CONFIG = {
    api: 'https://api.github.com',
    proprietaire: 'ADN2035',
    depot: 'mes-notes-donnees',
    branche: 'main',
  };
  // Pour les tests seulement, sur le Mac : un faux GitHub local.
  if (['localhost', '127.0.0.1'].includes(location.hostname)) {
    const api = new URLSearchParams(location.search).get('api');
    if (api && api.startsWith('/')) CONFIG.api = location.origin + api;
  }

  const DOSSIER_CORBEILLE = '.corbeille';
  const DOSSIER_PIECES_JOINTES = '_pieces-jointes';
  const DOSSIERS_SPECIAUX = new Set([DOSSIER_CORBEILLE, DOSSIER_PIECES_JOINTES]);
  const FICHIER_PILES = '_piles.json';
  const FICHIER_CARNET_VIDE = '.gitkeep';
  const CLES_PRINCIPALES = ['id', 'titre', 'carnet', 'tags', 'cree', 'modifie'];
  const LONGUEUR_EXTRAIT = 160;
  const STADES = ['graine', 'pousse', 'projet']; // l'idée qui mûrit (clé « stade » de l'en-tête)
  const MAX_RESULTATS = 1000;
  const DELAI_ENVOI = 3000;
  const TAILLE_MAX_PIECE_JOINTE = 50 * 1024 * 1024;

  /* ---------- Stockage local du navigateur (IndexedDB) ---------- */

  let base = null;
  function ouvrirBase() {
    if (base) return base;
    base = new Promise((resoudre, rejeter) => {
      const requete = indexedDB.open('mes-notes', 1);
      requete.onupgradeneeded = () => {
        const db = requete.result;
        db.createObjectStore('reglages');
        db.createObjectStore('blobs');
      };
      requete.onsuccess = () => resoudre(requete.result);
      requete.onerror = () => rejeter(requete.error);
    });
    return base;
  }

  async function idb(magasin, mode, action) {
    const db = await ouvrirBase();
    return new Promise((resoudre, rejeter) => {
      const transaction = db.transaction(magasin, mode);
      const requete = action(transaction.objectStore(magasin));
      transaction.oncomplete = () => resoudre(requete?.result);
      transaction.onerror = () => rejeter(transaction.error);
    });
  }
  const lireReglage = (cle) => idb('reglages', 'readonly', (m) => m.get(cle));
  const ecrireReglage = (cle, valeur) => idb('reglages', 'readwrite', (m) => m.put(valeur, cle));
  const effacerReglage = (cle) => idb('reglages', 'readwrite', (m) => m.delete(cle));

  async function lireBlobsEnCache(shas) {
    const db = await ouvrirBase();
    return new Promise((resoudre, rejeter) => {
      const resultat = new Map();
      const transaction = db.transaction('blobs', 'readonly');
      const magasin = transaction.objectStore('blobs');
      for (const sha of shas) {
        const requete = magasin.get(sha);
        requete.onsuccess = () => { if (requete.result !== undefined) resultat.set(sha, requete.result); };
      }
      transaction.oncomplete = () => resoudre(resultat);
      transaction.onerror = () => rejeter(transaction.error);
    });
  }
  const ecrireBlobEnCache = (sha, texte) => idb('blobs', 'readwrite', (m) => m.put(texte, sha));

  /* ---------- Échanges avec GitHub ---------- */

  let jeton = null;

  class ErreurApi extends Error {
    constructor(code, message) { super(message); this.code = code; }
  }

  async function github(methode, chemin, corps, accepter) {
    let reponse;
    try {
      reponse = await fetch(`${CONFIG.api}/repos/${CONFIG.proprietaire}/${CONFIG.depot}${chemin}`, {
        method: methode,
        cache: 'no-store',
        headers: {
          Authorization: `Bearer ${jeton}`,
          Accept: accepter || 'application/vnd.github+json',
          ...(corps ? { 'Content-Type': 'application/json' } : {}),
        },
        body: corps ? JSON.stringify(corps) : undefined,
      });
    } catch {
      throw new ErreurApi(0, 'Pas de connexion à GitHub.');
    }
    if (reponse.status === 401) throw new ErreurApi(401, 'Clé d\'accès GitHub refusée ou expirée.');
    if (reponse.status === 403 || reponse.status === 404) {
      throw new ErreurApi(reponse.status, 'Cette clé d\'accès ne donne pas accès au dépôt des notes.');
    }
    if (!reponse.ok) {
      const donnees = await reponse.json().catch(() => null);
      throw new ErreurApi(reponse.status, donnees?.message || `Erreur GitHub ${reponse.status}`);
    }
    if (accepter === 'application/vnd.github.raw') return reponse.blob();
    return reponse.json();
  }

  function base64VersTexte(base64) {
    const binaire = atob(base64.replace(/\n/g, ''));
    const octets = Uint8Array.from(binaire, (c) => c.charCodeAt(0));
    return new TextDecoder().decode(octets);
  }

  function octetsVersBase64(octets) {
    let binaire = '';
    for (let i = 0; i < octets.length; i += 0x8000) {
      binaire += String.fromCharCode.apply(null, octets.subarray(i, i + 0x8000));
    }
    return btoa(binaire);
  }

  /* ---------- Format des notes (portage de stockage.py) ---------- */

  const maintenantIso = () => new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');

  function genererId() {
    return Array.from(crypto.getRandomValues(new Uint8Array(4)), (o) => o.toString(16).padStart(2, '0')).join('');
  }

  const normaliser = (texte) => (texte || '').normalize('NFD').replace(/\p{Mn}/gu, '').toLowerCase();
  const pli = (texte) => (texte || '').normalize('NFC').toLowerCase();

  function slugifier(texte, longueurMax = 60) {
    let slug = normaliser(texte).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    slug = slug.slice(0, longueurMax).replace(/-+$/, '');
    return slug || 'sans-titre';
  }

  function nettoyerCarnet(nom) {
    nom = (nom || '').normalize('NFC').replace(/\p{C}/gu, '');
    nom = nom.replace(/[/\\]/g, '-').trim().replace(/^\.+/, '').trim();
    if (DOSSIERS_SPECIAUX.has(nom)) nom = nom.replace(/^_+/, '') || 'carnet';
    return Array.from(nom).slice(0, 80).join('');
  }

  const uneLigne = (valeur) => String(valeur ?? '').replace(/\s+/g, ' ').trim().normalize('NFC');

  function nettoyerTags(tags) {
    if (typeof tags === 'string') tags = tags.split(',');
    const vus = [];
    for (let tag of Array.isArray(tags) ? tags : []) {
      tag = uneLigne(tag).replace(/,/g, ' ');
      if (tag && !vus.includes(tag)) vus.push(tag);
    }
    return vus;
  }

  function analyser(texte) {
    texte = texte.replace(/\r\n/g, '\n');
    const meta = {};
    if (texte.startsWith('---\n')) {
      let fin = texte.indexOf('\n---\n', 4);
      if (fin === -1 && texte.endsWith('\n---')) fin = texte.length - 4;
      if (fin !== -1) {
        for (const ligne of texte.slice(4, fin).split('\n')) {
          const deuxPoints = ligne.indexOf(':');
          if (deuxPoints !== -1) meta[ligne.slice(0, deuxPoints).trim()] = ligne.slice(deuxPoints + 1).trim();
        }
        texte = texte.slice(fin + 5);
        if (texte.startsWith('\n')) texte = texte.slice(1);
      }
    }
    meta.tags = nettoyerTags(meta.tags || '');
    return [meta, texte];
  }

  function serialiser(meta, contenu) {
    const lignes = ['---'];
    const cles = [...CLES_PRINCIPALES, ...Object.keys(meta).filter((c) => !CLES_PRINCIPALES.includes(c))];
    for (const cle of cles) {
      let valeur = meta[cle];
      if (cle === 'tags') valeur = nettoyerTags(valeur).join(', ');
      if (valeur === undefined || valeur === null || (valeur === '' && cle !== 'titre' && cle !== 'carnet')) continue;
      lignes.push(`${cle}: ${uneLigne(valeur)}`);
    }
    lignes.push('---');
    contenu = (contenu || '').replace(/\r\n/g, '\n');
    return lignes.join('\n') + '\n\n' + contenu.replace(/\n+$/, '') + '\n';
  }

  /** L'empreinte que git donne à un fichier texte (sha1 de « blob <taille>\0<contenu> »). */
  async function shaGit(texte) {
    const contenu = new TextEncoder().encode(texte);
    const entete = new TextEncoder().encode(`blob ${contenu.length}\0`);
    const tout = new Uint8Array(entete.length + contenu.length);
    tout.set(entete);
    tout.set(contenu, entete.length);
    const empreinte = await crypto.subtle.digest('SHA-1', tout);
    return Array.from(new Uint8Array(empreinte), (o) => o.toString(16).padStart(2, '0')).join('');
  }

  async function sha1Court(texte) {
    const empreinte = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(texte));
    return Array.from(new Uint8Array(empreinte), (o) => o.toString(16).padStart(2, '0')).join('').slice(0, 7);
  }

  /** Lit un fichier et complète ce qui manque (fichier créé à la main). */
  async function lireNote(relatif, texte) {
    const [meta, contenu] = analyser(texte);
    const morceaux = relatif.split('/');
    if (!meta.id) meta.id = 'f' + await sha1Court(relatif);
    if (!meta.titre) {
      const titre = (contenu.split('\n').find((l) => l.startsWith('# ')) || '').slice(2).trim();
      meta.titre = titre || ('titre' in meta ? 'Sans titre' : morceaux[morceaux.length - 1].replace(/\.md$/, ''));
    }
    if (!('carnet' in meta)) meta.carnet = morceaux.length > 1 ? morceaux[0] : '';
    if (!meta.modifie) meta.modifie = maintenantIso();
    if (!meta.cree) meta.cree = meta.modifie;
    return [meta, contenu];
  }

  function cheminPour(meta) {
    const carnet = nettoyerCarnet(meta.carnet || '');
    const nom = `${slugifier(meta.titre || '')}-${meta.id}.md`;
    return carnet ? `${carnet}/${nom}` : nom;
  }

  /** Une note (hors corbeille, pièces jointes et dossiers cachés). */
  function estNote(chemin) {
    if (!chemin.endsWith('.md')) return false;
    const morceaux = chemin.split('/');
    if (morceaux[morceaux.length - 1].startsWith('.')) return false;
    return morceaux.slice(0, -1).every((d) => !d.startsWith('.') && !DOSSIERS_SPECIAUX.has(d));
  }

  function estDansCorbeille(chemin) {
    const nom = chemin.split('/').pop();
    return chemin.startsWith(DOSSIER_CORBEILLE + '/') && chemin.endsWith('.md') && !nom.startsWith('.');
  }

  function nettoyerPiles(piles) {
    const resultat = [];
    const nomsVus = new Set();
    const carnetsVus = new Set();
    for (const pile of Array.isArray(piles) ? piles : []) {
      if (!pile || typeof pile !== 'object') continue;
      const nom = Array.from(uneLigne(String(pile.nom ?? '').normalize('NFC'))).slice(0, 80).join('');
      if (!nom || nomsVus.has(pli(nom))) continue;
      nomsVus.add(pli(nom));
      const carnets = [];
      for (let carnet of Array.isArray(pile.carnets) ? pile.carnets : []) {
        carnet = nettoyerCarnet(String(carnet));
        if (carnet && !carnetsVus.has(pli(carnet))) {
          carnetsVus.add(pli(carnet));
          carnets.push(carnet);
        }
      }
      resultat.push({ nom, carnets });
    }
    return resultat;
  }

  function texteSimple(ligne) {
    ligne = ligne.replace(/!?\[\[([^\[\]|\n]+?)(?:\|([^\[\]\n]*))?\]\]/g, (m, c, t) => (t || '').trim() || c);
    ligne = ligne.replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1');
    ligne = ligne.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1');
    ligne = ligne.replace(/<((?:https?:\/\/|mailto:)[^>\s]+)>/g, '$1');
    ligne = ligne.replace(/^\s*(#{1,6}\s+|>\s?|[-*+]\s+(\[[ xX]\]\s+)?|\d+[.)]\s+)/, '');
    ligne = ligne.replace(/\*\*|~~|`|<br\s*\/?>/g, ' ');
    ligne = ligne.replace(/\\([\\`*_[\]()#+\-.!|~<>])/g, '$1');
    if (/^[\s|:\-*_]*$/.test(ligne)) return '';
    ligne = ligne.trim().replace(/^\|+|\|+$/g, '').split(' | ').join(' · ');
    return ligne.replace(/\s+/g, ' ').trim();
  }

  /* ---------- L'état du dépôt en mémoire ---------- */

  let tete = null;            // sha du dernier commit connu
  let fichiers = new Map();   // chemin -> sha du blob (tous les fichiers du dépôt)
  const textes = new Map();   // sha -> texte (fichiers texte lus)
  let notes = new Map();      // id -> { meta, contenu, chemin, titreNorm, texteNorm }
  let corbeilleListe = new Map(); // id dans la corbeille -> { meta, contenu, chemin }
  let piles = [];
  // Changements pas encore envoyés : chemin -> texte (ou { base64 }), ou null (supprimé).
  let enAttente = new Map();
  let baseEnAttente = new Map(); // chemin -> sha avant notre changement (pour les conflits)
  let minuteurEnvoi = null;
  let envoiEnCours = null;
  let derniereVerification = 0;
  const auditeurs = new Set();

  function signaler(etat, detail) {
    for (const auditeur of auditeurs) auditeur(etat, detail);
  }

  /** Le texte d'un fichier tel qu'il est maintenant (y compris nos changements pas encore envoyés). */
  function texteDe(chemin) {
    if (enAttente.has(chemin)) {
      const valeur = enAttente.get(chemin);
      return typeof valeur === 'string' ? valeur : null;
    }
    const sha = fichiers.get(chemin);
    return sha ? textes.get(sha) ?? null : null;
  }

  function existe(chemin) {
    if (enAttente.has(chemin)) return enAttente.get(chemin) !== null;
    return fichiers.has(chemin);
  }

  function cheminsActuels() {
    const chemins = new Set(fichiers.keys());
    for (const [chemin, valeur] of enAttente) {
      if (valeur === null) chemins.delete(chemin); else chemins.add(chemin);
    }
    return chemins;
  }

  function changer(chemin, valeur) {
    if (!baseEnAttente.has(chemin)) baseEnAttente.set(chemin, fichiers.get(chemin) || null);
    enAttente.set(chemin, valeur);
  }

  function indexer(meta, contenu, chemin) {
    const texte = [meta.titre, meta.tags.join(' '), meta.carnet || '', contenu].join(' ');
    notes.set(meta.id, {
      meta, contenu, chemin,
      titreNorm: normaliser(meta.titre),
      texteNorm: normaliser(texte),
    });
  }

  /** Reconstruit les notes, la corbeille et les piles à partir des fichiers. */
  async function reconstruire() {
    const nouvelles = new Map();
    const corbeille = new Map();
    const chemins = [...cheminsActuels()].sort();
    for (const chemin of chemins) {
      if (!estNote(chemin) && !estDansCorbeille(chemin)) continue;
      const texte = texteDe(chemin);
      if (texte === null) continue;
      if (estNote(chemin)) {
        const [meta, contenu] = await lireNote(chemin, texte);
        const existante = nouvelles.get(meta.id);
        if (existante) {
          console.warn(`Identifiant en double ignoré : ${chemin} (déjà utilisé par ${existante.chemin})`);
          continue;
        }
        nouvelles.set(meta.id, { meta, contenu, chemin });
      } else {
        const relatif = chemin.slice(DOSSIER_CORBEILLE.length + 1);
        const [meta, contenu] = await lireNote(relatif, texte);
        if (!meta.supprime) meta.supprime = meta.modifie;
        let id = meta.id;
        let numero = 1;
        while (corbeille.has(id)) id = `${meta.id}~${numero++}`;
        corbeille.set(id, { meta, contenu, chemin });
      }
    }
    notes = new Map();
    for (const { meta, contenu, chemin } of nouvelles.values()) indexer(meta, contenu, chemin);
    corbeilleListe = corbeille;
    try {
      const donnees = JSON.parse(texteDe(FICHIER_PILES) || '{}');
      piles = nettoyerPiles(donnees?.piles);
    } catch {
      piles = [];
    }
  }

  /* ---------- Chargement depuis GitHub ---------- */

  async function lireArbre(shaCommit) {
    const commit = await github('GET', `/git/commits/${shaCommit}`);
    const arbre = await github('GET', `/git/trees/${commit.tree.sha}?recursive=1`);
    if (arbre.truncated) throw new ErreurApi(500, 'Dépôt trop grand pour être lu en une fois.');
    const resultat = new Map();
    for (const entree of arbre.tree) {
      if (entree.type === 'blob') resultat.set(entree.path.normalize('NFC'), entree.sha);
    }
    return resultat;
  }

  /** Télécharge le contenu des fichiers texte qui ne sont pas déjà en cache. */
  async function chargerTextes(liste) {
    const utiles = [...liste].filter(([chemin]) => chemin.endsWith('.md') || chemin === FICHIER_PILES);
    const manquants = utiles.map(([, sha]) => sha).filter((sha) => !textes.has(sha));
    const enCache = await lireBlobsEnCache(manquants);
    for (const [sha, texte] of enCache) textes.set(sha, texte);
    const aTelecharger = [...new Set(manquants.filter((sha) => !textes.has(sha)))];
    let fait = 0;
    const travailleur = async () => {
      while (aTelecharger.length) {
        const sha = aTelecharger.pop();
        const blob = await github('GET', `/git/blobs/${sha}`);
        const texte = base64VersTexte(blob.content);
        textes.set(sha, texte);
        ecrireBlobEnCache(sha, texte).catch(() => {});
        fait++;
        if (fait % 20 === 0) signaler('chargement', `${fait} / ${fait + aTelecharger.length}`);
      }
    };
    await Promise.all(Array.from({ length: 8 }, travailleur));
  }

  let verificationEnCours = null;
  function verifierDistant(force = false) {
    if (verificationEnCours) return verificationEnCours;
    if (!force && Date.now() - derniereVerification < 10000) return Promise.resolve(false);
    verificationEnCours = verifier().finally(() => { verificationEnCours = null; });
    return verificationEnCours;
  }

  async function verifier() {
    derniereVerification = Date.now();
    const ref = await github('GET', `/git/ref/heads/${CONFIG.branche}`);
    if (ref.object.sha === tete) return false;
    const liste = await lireArbre(ref.object.sha);
    await chargerTextes(liste);
    fichiers = liste;
    tete = ref.object.sha;
    await ecrireReglage('arbre', { tete, fichiers: [...fichiers] });
    await reconstruire();
    return true;
  }

  async function demarrer(jetonDonne) {
    jeton = jetonDonne;
    const attente = await lireReglage('en-attente');
    if (attente) {
      enAttente = new Map(attente.changements);
      baseEnAttente = new Map(attente.bases);
    }
    try {
      await verifierDistant(true);
    } catch (e) {
      // Hors ligne : on repart de la dernière copie connue.
      const arbre = await lireReglage('arbre');
      if (e.code !== 0 || !arbre) throw e;
      tete = arbre.tete;
      fichiers = new Map(arbre.fichiers);
      await chargerTextes(fichiers).catch(() => {});
      await reconstruire();
      signaler('hors-ligne');
    }
    if (enAttente.size) planifierEnvoi(0);
  }

  /* ---------- Envoi des changements (un commit) ---------- */

  async function memoriserAttente() {
    await ecrireReglage('en-attente', { changements: [...enAttente], bases: [...baseEnAttente] });
  }

  function planifierEnvoi(delai = DELAI_ENVOI) {
    memoriserAttente().catch(() => {});
    signaler('attente');
    clearTimeout(minuteurEnvoi);
    minuteurEnvoi = setTimeout(() => { envoyer().catch(() => {}); }, delai);
  }

  function horodatage() {
    return new Date().toISOString().slice(0, 19).replace('T', '_').replace(/:/g, '');
  }

  async function envoyer() {
    if (envoiEnCours) return envoiEnCours;
    if (!enAttente.size) return;
    clearTimeout(minuteurEnvoi);
    envoiEnCours = (async () => {
      const changements = new Map(enAttente);
      const bases = new Map(baseEnAttente);
      signaler('envoi');
      try {
        for (let essai = 0; essai < 4; essai++) {
          const ref = await github('GET', `/git/ref/heads/${CONFIG.branche}`);
          const teteDistante = ref.object.sha;
          let distants = fichiers;
          if (teteDistante !== tete) distants = await lireArbre(teteDistante);
          const commitDistant = await github('GET', `/git/commits/${teteDistante}`);

          // Fichiers changés ailleurs depuis notre point de départ : on garde
          // notre version et on met l'autre de côté.
          const entrees = [];
          const stamp = horodatage();
          for (const [chemin, valeur] of changements) {
            const baseSha = bases.get(chemin) || null;
            const distantSha = distants.get(chemin) || null;
            if (distantSha && distantSha !== baseSha) {
              entrees.push({ path: `.conflits/${stamp}/${chemin}`, mode: '100644', type: 'blob', sha: distantSha });
            }
            if (valeur === null) {
              if (distantSha) entrees.push({ path: chemin, mode: '100644', type: 'blob', sha: null });
            } else if (typeof valeur === 'string') {
              entrees.push({ path: chemin, mode: '100644', type: 'blob', content: valeur });
            } else {
              const blob = await github('POST', '/git/blobs', { content: valeur.base64, encoding: 'base64' });
              entrees.push({ path: chemin, mode: '100644', type: 'blob', sha: blob.sha });
            }
          }
          if (!entrees.length) break;
          const arbre = await github('POST', '/git/trees', { base_tree: commitDistant.tree.sha, tree: entrees });
          const commit = await github('POST', '/git/commits', {
            message: 'Modifié en ligne',
            tree: arbre.sha,
            parents: [teteDistante],
          });
          try {
            await github('PATCH', `/git/refs/heads/${CONFIG.branche}`, { sha: commit.sha, force: false });
          } catch (e) {
            if (e.code === 422 || e.code === 409) continue; // la branche a bougé : on recommence
            throw e;
          }
          break;
        }
        // Les changements envoyés ne sont plus en attente (sauf s'ils ont été remodifiés depuis).
        for (const [chemin, valeur] of changements) {
          const sha = typeof valeur === 'string' ? await shaGit(valeur) : null;
          if (typeof valeur === 'string') {
            textes.set(sha, valeur);
            ecrireBlobEnCache(sha, valeur).catch(() => {});
          }
          if (enAttente.get(chemin) === valeur) {
            enAttente.delete(chemin);
            baseEnAttente.delete(chemin);
          } else if (typeof valeur === 'string' || valeur === null) {
            baseEnAttente.set(chemin, sha);
          }
        }
        await memoriserAttente();
        await verifierDistant(true);
        signaler(enAttente.size ? 'attente' : 'envoye');
      } catch (e) {
        signaler(e.code === 0 ? 'hors-ligne' : 'erreur', e.message);
        clearTimeout(minuteurEnvoi);
        minuteurEnvoi = setTimeout(() => { envoyer().catch(() => {}); }, 30000);
        throw e;
      } finally {
        envoiEnCours = null;
      }
      if (enAttente.size) planifierEnvoi();
    })();
    return envoiEnCours;
  }

  /* ---------- Lecture (portage de Index) ---------- */

  function resumeMeta(meta, contenu, extrait) {
    if (extrait === undefined) {
      const premiere = contenu.split('\n').map(texteSimple).find((l) => /[\p{L}\p{N}_]/u.test(l)) || '';
      extrait = Array.from(premiere).slice(0, LONGUEUR_EXTRAIT).join('');
    }
    return {
      id: meta.id,
      titre: meta.titre,
      carnet: meta.carnet || '',
      tags: meta.tags,
      cree: meta.cree,
      modifie: meta.modifie,
      epingle: meta.epingle === 'oui',
      stade: STADES.includes(meta.stade) ? meta.stade : '',
      url: meta.url || '',
      source: meta.source || '',
      extrait,
    };
  }

  function complete(id) {
    const note = notes.get(id);
    if (!note) return null;
    return { ...resumeMeta(note.meta, note.contenu), contenu: note.contenu };
  }

  function liste() {
    return [...notes.values()]
      .sort((a, b) => (b.meta.modifie || '').localeCompare(a.meta.modifie || ''))
      .map((n) => resumeMeta(n.meta, n.contenu));
  }

  function extrait(note, termes) {
    const contenu = note.contenu;
    const contenuNorm = normaliser(contenu);
    const memeLongueur = contenuNorm.length === contenu.length;
    const positions = termes.map((t) => contenuNorm.indexOf(t)).filter((p) => p >= 0);
    const position = positions.length ? Math.min(...positions) : -1;
    const debut = position < 0 || !memeLongueur ? 0 : Math.max(0, position - Math.floor(LONGUEUR_EXTRAIT / 3));
    const morceau = contenu.slice(debut, debut + LONGUEUR_EXTRAIT).split('\n');
    return (debut > 0 ? '…' : '') + morceau.map(texteSimple).filter(Boolean).join(' ');
  }

  function compter(texte, terme) {
    let n = 0;
    for (let i = texte.indexOf(terme); i !== -1; i = texte.indexOf(terme, i + terme.length)) n++;
    return n;
  }

  function rechercher(requete, titresSeulement) {
    const termes = normaliser(requete).split(/\s+/).filter(Boolean);
    if (!termes.length) return [];
    const champ = titresSeulement ? 'titreNorm' : 'texteNorm';
    const resultats = [];
    for (const note of notes.values()) {
      if (!termes.every((t) => note[champ].includes(t))) continue;
      const score = termes.reduce((s, t) => s + 10 * compter(note.titreNorm, t) + compter(note.texteNorm, t), 0);
      resultats.push({ score, modifie: note.meta.modifie || '', note });
    }
    resultats.sort((a, b) => b.score - a.score || b.modifie.localeCompare(a.modifie));
    return resultats.slice(0, MAX_RESULTATS).map((r) => resumeMeta(r.note.meta, r.note.contenu, extrait(r.note, termes)));
  }

  /* ---------- Écriture des notes ---------- */

  function enregistrer(meta, contenu, ancienChemin) {
    const chemin = cheminPour(meta);
    const texte = serialiser(meta, contenu);
    changer(chemin, texte);
    if (ancienChemin && ancienChemin !== chemin) changer(ancienChemin, null);
    const [metaLue, contenuLu] = analyser(texte);
    Object.assign(metaLue, { id: meta.id });
    for (const [id, note] of notes) if (note.chemin === ancienChemin && id !== meta.id) notes.delete(id);
    indexer(metaLue, contenuLu, chemin);
    planifierEnvoi();
    return complete(meta.id);
  }

  function nouvelId() {
    let id = genererId();
    while (notes.has(id)) id = genererId();
    return id;
  }

  function creer(donnees) {
    const maintenant = maintenantIso();
    const meta = {
      id: nouvelId(),
      titre: uneLigne(donnees.titre || ''),
      carnet: nettoyerCarnet(donnees.carnet || ''),
      tags: nettoyerTags(donnees.tags || []),
      cree: donnees.cree || maintenant,
      modifie: donnees.modifie || maintenant,
    };
    if (STADES.includes(donnees.stade)) meta.stade = donnees.stade;
    return enregistrer(meta, donnees.contenu || '');
  }

  function modifier(id, donnees) {
    const note = notes.get(id);
    if (!note) return null;
    const meta = { ...note.meta };
    if ('titre' in donnees) meta.titre = uneLigne(donnees.titre);
    if ('carnet' in donnees) meta.carnet = nettoyerCarnet(donnees.carnet);
    if ('tags' in donnees) meta.tags = nettoyerTags(donnees.tags);
    if ('epingle' in donnees) {
      if (donnees.epingle) meta.epingle = 'oui'; else delete meta.epingle;
    }
    if ('stade' in donnees) {
      if (STADES.includes(donnees.stade)) meta.stade = donnees.stade; else delete meta.stade;
    }
    const contenu = 'contenu' in donnees ? donnees.contenu : note.contenu;
    if (['titre', 'contenu', 'tags'].some((k) => k in donnees)) meta.modifie = maintenantIso();
    return enregistrer(meta, contenu, note.chemin);
  }

  function supprimer(id) {
    const note = notes.get(id);
    if (!note) return false;
    let destination = `${DOSSIER_CORBEILLE}/${note.chemin}`;
    const souche = note.chemin.split('/').pop().replace(/\.md$/, '');
    for (let numero = 1; existe(destination); numero++) {
      destination = destination.replace(/[^/]+$/, `${souche}-${numero}.md`);
    }
    const meta = { ...note.meta, supprime: maintenantIso() };
    changer(destination, serialiser(meta, note.contenu));
    changer(note.chemin, null);
    notes.delete(id);
    let idCorbeille = meta.id;
    for (let numero = 1; corbeilleListe.has(idCorbeille); numero++) idCorbeille = `${meta.id}~${numero}`;
    corbeilleListe.set(idCorbeille, { meta, contenu: note.contenu, chemin: destination });
    planifierEnvoi();
    return true;
  }

  /* ---------- Carnets et piles ---------- */

  /** Les dossiers de premier niveau qui sont des carnets. */
  function dossiersCarnets() {
    const dossiers = new Map();
    for (const chemin of cheminsActuels()) {
      const morceaux = chemin.split('/');
      if (morceaux.length < 2) continue;
      const dossier = morceaux[0];
      if (dossier.startsWith('.') || DOSSIERS_SPECIAUX.has(dossier)) continue;
      dossiers.set(nettoyerCarnet(dossier), dossier);
    }
    return dossiers;
  }

  function dossierCarnet(nom) {
    for (const [propre, dossier] of dossiersCarnets()) if (pli(propre) === pli(nom)) return dossier;
    return null;
  }

  function carnets() {
    const compte = new Map();
    for (const note of notes.values()) {
      const nom = note.meta.carnet || '';
      if (nom) compte.set(nom, (compte.get(nom) || 0) + 1);
    }
    for (const nom of dossiersCarnets().keys()) if (!compte.has(nom)) compte.set(nom, 0);
    const sans = [...notes.values()].filter((n) => !n.meta.carnet).length;
    const listeCarnets = [...compte].map(([nom, nombre]) => ({ nom, nombre }));
    listeCarnets.sort((a, b) => (normaliser(a.nom) < normaliser(b.nom) ? -1 : normaliser(a.nom) > normaliser(b.nom) ? 1 : 0));
    return { carnets: listeCarnets, sansCarnet: sans, piles };
  }

  function ecrirePiles(nouvelles) {
    piles = nettoyerPiles(nouvelles);
    changer(FICHIER_PILES, JSON.stringify({ piles }, null, 2) + '\n');
    planifierEnvoi();
    return piles;
  }

  function changerCarnetDansPiles(ancien, nouveau) {
    let change = false;
    const copie = piles.map((pile) => {
      const carnetsPile = [];
      for (const c of pile.carnets) {
        if (pli(c) === pli(ancien)) {
          change = true;
          if (nouveau && !carnetsPile.some((x) => pli(x) === pli(nouveau))) carnetsPile.push(nouveau);
        } else {
          carnetsPile.push(c);
        }
      }
      return { nom: pile.nom, carnets: carnetsPile };
    });
    if (change) ecrirePiles(copie);
  }

  function creerCarnet(nom, pile) {
    nom = nettoyerCarnet(nom);
    if (!nom) throw new ErreurApi(400, 'Nom de carnet vide.');
    if (dossierCarnet(nom) || [...notes.values()].some((n) => pli(n.meta.carnet) === pli(nom))) {
      throw new ErreurApi(409, `Le carnet « ${nom} » existe déjà.`);
    }
    changer(`${nom}/${FICHIER_CARNET_VIDE}`, '');
    if (pile) {
      const copie = piles.map((p) => ({ nom: p.nom, carnets: [...p.carnets] }));
      const cible = copie.find((p) => pli(p.nom) === pli(String(pile)));
      if (cible) {
        cible.carnets.push(nom);
        ecrirePiles(copie);
      }
    }
    planifierEnvoi();
    return { nom, nombre: 0 };
  }

  /** Retire un dossier de carnet devenu vide (il ne reste que des fichiers cachés). */
  function retirerDossierVide(dossier) {
    const restes = [...cheminsActuels()].filter((c) => c.startsWith(dossier + '/'));
    if (restes.every((c) => c.split('/').pop().startsWith('.'))) for (const c of restes) changer(c, null);
  }

  function renommerCarnet(ancien, nouveau) {
    ancien = nettoyerCarnet(ancien);
    nouveau = nettoyerCarnet(nouveau);
    if (!nouveau) throw new ErreurApi(400, 'Nom de carnet vide.');
    if (!ancien) throw new ErreurApi(400, 'Carnet inconnu.');
    const aDeplacer = [...notes.values()].filter((n) => n.meta.carnet === ancien);
    const dossier = dossierCarnet(ancien);
    if (!aDeplacer.length && !dossier) throw new ErreurApi(404, `Carnet inconnu : « ${ancien} ».`);
    for (const note of aDeplacer) {
      // La date de modification des notes ne change pas.
      enregistrer({ ...note.meta, carnet: nouveau }, note.contenu, note.chemin);
    }
    if (dossier) {
      // Les autres fichiers du dossier (cachés) suivent.
      for (const chemin of [...cheminsActuels()]) {
        if (!chemin.startsWith(dossier + '/') || estNote(chemin)) continue;
        const texte = texteDe(chemin);
        const destination = nouveau + chemin.slice(dossier.length);
        if (destination === chemin || texte === null) continue; // fichier binaire inattendu : on le laisse
        changer(destination, texte);
        changer(chemin, null);
      }
    }
    if (!existe(`${nouveau}/${FICHIER_CARNET_VIDE}`) && !aDeplacer.length) changer(`${nouveau}/${FICHIER_CARNET_VIDE}`, '');
    changerCarnetDansPiles(ancien, nouveau);
    planifierEnvoi();
    return { nom: nouveau, nombre: aDeplacer.length };
  }

  function supprimerCarnet(nom) {
    nom = nettoyerCarnet(nom);
    const ids = [...notes].filter(([, n]) => n.meta.carnet === nom).map(([id]) => id);
    const dossier = dossierCarnet(nom);
    if (!ids.length && !dossier) throw new ErreurApi(404, `Carnet inconnu : « ${nom} ».`);
    for (const id of ids) supprimer(id);
    if (dossier) retirerDossierVide(dossier);
    changerCarnetDansPiles(nom, null);
    planifierEnvoi();
    return { ok: true, notes: ids.length };
  }

  /* ---------- Corbeille ---------- */

  function listeCorbeille() {
    return [...corbeilleListe]
      .map(([id, { meta, contenu }]) => ({ ...resumeMeta(meta, contenu), id, supprime: meta.supprime }))
      .sort((a, b) => (b.supprime || '').localeCompare(a.supprime || ''));
  }

  function noteCorbeille(id) {
    const trouve = corbeilleListe.get(id);
    if (!trouve) return null;
    return { ...resumeMeta(trouve.meta, trouve.contenu), id, supprime: trouve.meta.supprime, contenu: trouve.contenu };
  }

  function restaurer(id) {
    const trouve = corbeilleListe.get(id);
    if (!trouve) return null;
    const meta = { ...trouve.meta };
    delete meta.supprime;
    if (notes.has(meta.id)) meta.id = nouvelId();
    const note = enregistrer(meta, trouve.contenu);
    changer(trouve.chemin, null);
    corbeilleListe.delete(id);
    planifierEnvoi();
    return note;
  }

  /* ---------- Pièces jointes ---------- */

  const EXTENSIONS = {
    'image/png': '.png', 'image/jpeg': '.jpg', 'image/gif': '.gif', 'image/webp': '.webp',
    'image/svg+xml': '.svg', 'image/heic': '.heic', 'application/pdf': '.pdf', 'text/plain': '.txt',
    'audio/mpeg': '.mp3', 'audio/mp4': '.m4a', 'video/mp4': '.mp4',
  };

  async function ajouterPieceJointe(fichier) {
    if (!fichier.size) throw new ErreurApi(400, 'Fichier vide.');
    if (fichier.size > TAILLE_MAX_PIECE_JOINTE) throw new ErreurApi(413, 'Fichier trop gros (50 Mo au maximum).');
    const octets = new Uint8Array(await fichier.arrayBuffer());
    const empreinte = await crypto.subtle.digest('SHA-256', octets);
    const nomEmpreinte = Array.from(new Uint8Array(empreinte).slice(0, 16), (o) => o.toString(16).padStart(2, '0')).join('');
    const nom = (fichier.name || '').split('/').pop().trim();
    let extension = (nom.match(/\.[a-z0-9]{1,5}$/i) || [''])[0].toLowerCase();
    if (!extension) extension = EXTENSIONS[fichier.type] || '';
    const chemin = `${DOSSIER_PIECES_JOINTES}/${nomEmpreinte}${extension}`;
    if (!existe(chemin)) {
      changer(chemin, { base64: octetsVersBase64(octets) });
      await envoyer(); // tout de suite : l'image doit pouvoir s'afficher
    }
    return { chemin, nom: nom || `${nomEmpreinte}${extension}`, image: (fichier.type || '').startsWith('image/') };
  }

  const TYPES = {
    png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp',
    svg: 'image/svg+xml', heic: 'image/heic', pdf: 'application/pdf', txt: 'text/plain;charset=utf-8',
    mp3: 'audio/mpeg', m4a: 'audio/mp4', mp4: 'video/mp4', wav: 'audio/wav',
  };
  const piecesLues = new Map();

  /** Une pièce jointe (Blob), depuis le cache du navigateur ou le dépôt. */
  function lirePieceJointe(nom) {
    if (!piecesLues.has(nom)) {
      piecesLues.set(nom, (async () => {
        const cle = 'pj:' + nom;
        const enCache = (await lireBlobsEnCache([cle])).get(cle);
        if (enCache) return enCache;
        const chemin = `${DOSSIER_PIECES_JOINTES}/${nom}`;
        let brut;
        if (enAttente.get(chemin)?.base64) {
          brut = new Blob([Uint8Array.from(atob(enAttente.get(chemin).base64), (c) => c.charCodeAt(0))]);
        } else {
          brut = await github('GET', `/contents/${chemin.split('/').map(encodeURIComponent).join('/')}?ref=${CONFIG.branche}`, null, 'application/vnd.github.raw');
        }
        const extension = (nom.split('.').pop() || '').toLowerCase();
        const fichier = new Blob([brut], { type: TYPES[extension] || 'application/octet-stream' });
        idb('blobs', 'readwrite', (m) => m.put(fichier, cle)).catch(() => {});
        return fichier;
      })().catch((e) => { piecesLues.delete(nom); throw e; }));
    }
    return piecesLues.get(nom);
  }

  /* ---------- Versions précédentes d'une note (historique des commits) ---------- */

  // Comme serveur.py : sans `version`, la liste des versions différentes de l'actuelle (30 au plus) ;
  // avec, cette version complète. En ligne, seul le chemin actuel est suivi (pas les renommages).
  async function versions(id, version) {
    const note = notes.get(id);
    if (!note) return null;
    const chemin = note.chemin.split('/').map(encodeURIComponent).join('/');
    let commits;
    try {
      commits = await github('GET', `/commits?path=${encodeURIComponent(note.chemin)}&sha=${CONFIG.branche}&per_page=40`);
    } catch {
      return version ? null : []; // hors ligne, ou dépôt sans historique
    }
    if (!Array.isArray(commits)) return version ? null : [];
    const lire = async (sha) => {
      const brut = await github('GET', `/contents/${chemin}?ref=${sha}`, null, 'application/vnd.github.raw');
      const [meta, contenu] = analyser(await brut.text());
      return { meta, contenu };
    };
    if (version) {
      if (!/^[0-9a-f]{40}$/.test(version)) return null;
      const commit = commits.find((c) => c.sha === version);
      if (!commit) return null;
      const { meta, contenu } = await lire(version);
      return { version, date: commit.commit?.author?.date || '', titre: meta.titre || '', contenu };
    }
    const resultat = [];
    let precedente = `${note.meta.titre}\u0000${note.contenu.trim()}`;
    for (const c of commits.slice(0, 30)) {
      let lu;
      try { lu = await lire(c.sha); } catch { continue; }
      const cle = `${lu.meta.titre || ''}\u0000${lu.contenu.trim()}`;
      if (cle === precedente) continue;
      precedente = cle;
      const premiere = lu.contenu.split('\n').map(texteSimple).find((l) => /[\p{L}\p{N}_]/u.test(l)) || '';
      resultat.push({ version: c.sha, date: c.commit?.author?.date || '', titre: lu.meta.titre || '',
        extrait: Array.from(premiere).slice(0, LONGUEUR_EXTRAIT).join(''), taille: lu.contenu.length });
    }
    return resultat;
  }

  /* ---------- Routes /api/… (mêmes réponses que serveur.py) ---------- */

  async function api(methode, chemin, corps) {
    const url = new URL(chemin, location.origin);
    const morceaux = url.pathname.replace(/^\/+|\/+$/g, '').split('/').map(decodeURIComponent);
    const [, route, cible, action] = morceaux;
    if (methode === 'GET' && cible === undefined) {
      // Voir les changements faits ailleurs (Mac, autre appareil).
      try { await verifierDistant(); } catch { /* hors ligne : on garde ce qu'on a */ }
    }
    corps = corps || {};

    if (route === 'recherche' && methode === 'GET') {
      return rechercher(url.searchParams.get('q') || '', url.searchParams.get('titres') === '1');
    }
    if (route === 'contenus' && methode === 'GET' && cible === undefined) {
      return Object.fromEntries([...notes.values()].map((n) => [n.meta.id, n.contenu]));
    }
    if (route === 'notes' && action === 'versions' && methode === 'GET' && cible) {
      const resultat = await versions(cible, url.searchParams.get('v'));
      return resultat ?? erreur(404, 'Version introuvable.');
    }
    if (route === 'notes' && action === undefined) {
      if (methode === 'GET' && cible === undefined) return liste();
      if (methode === 'GET') return complete(cible) || erreur(404, 'Note introuvable.');
      if (methode === 'POST' && cible === undefined) return creer(corps);
      if (methode === 'PUT' && cible) return modifier(cible, corps) || erreur(404, 'Note introuvable.');
      if (methode === 'DELETE' && cible) return supprimer(cible) ? { ok: true } : erreur(404, 'Note introuvable.');
    }
    if (route === 'carnets' && action === undefined) {
      if (methode === 'GET' && cible === undefined) return carnets();
      if (methode === 'POST' && cible === undefined) return creerCarnet(corps.nom || '', corps.pile);
      if (methode === 'PUT' && cible) return renommerCarnet(cible, corps.nom || '');
      if (methode === 'DELETE' && cible) return supprimerCarnet(cible);
    }
    if (route === 'piles' && methode === 'PUT' && cible === undefined) {
      if (!Array.isArray(corps.piles)) erreur(400, 'Liste de piles attendue.');
      return { piles: ecrirePiles(corps.piles) };
    }
    if (route === 'corbeille') {
      if (methode === 'GET' && cible === undefined) return listeCorbeille();
      if (methode === 'GET' && cible && action === undefined) return noteCorbeille(cible) || erreur(404, 'Note introuvable dans la corbeille.');
      if (methode === 'POST' && cible && action === 'restaurer') return restaurer(cible) || erreur(404, 'Note introuvable dans la corbeille.');
    }
    return erreur(404, 'Route inconnue.');
  }

  function erreur(code, message) {
    throw new ErreurApi(code, message);
  }

  /* ---------- Clé d'accès ---------- */

  async function verifierJeton(candidat) {
    const ancien = jeton;
    jeton = candidat;
    try {
      await github('GET', `/git/ref/heads/${CONFIG.branche}`);
      return true;
    } finally {
      jeton = ancien;
    }
  }

  return {
    CONFIG,
    api,
    televerser: ajouterPieceJointe,
    lirePieceJointe,
    demarrer,
    envoyer,
    enAttente: () => enAttente.size,
    lireJeton: () => lireReglage('jeton'),
    enregistrerJeton: (valeur) => ecrireReglage('jeton', valeur),
    oublierJeton: async () => {
      await effacerReglage('jeton');
      await effacerReglage('arbre');
    },
    verifierJeton,
    surEtat: (auditeur) => auditeurs.add(auditeur),
    // Pour les tests
    _interne: { analyser, serialiser, normaliser, slugifier, nettoyerCarnet, texteSimple, cheminPour },
  };
})();
