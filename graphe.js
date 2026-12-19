'use strict';

/*
 * Vue graphe des notes, dessinée sur un <canvas>, sans bibliothèque.
 * Placement par une simulation de forces écrite à la main (répulsion entre
 * notes, ressorts le long des liens, gravité vers le centre), qui s'arrête
 * quand tout est stable. Glisser une note, déplacer la vue, zoomer (molette
 * ou deux doigts), survoler pour lire un titre, cliquer pour ouvrir.
 *
 * Graphe.afficher(canvas, { noeuds, aretes }, { couleur(noeud), opacite(noeud), surClic(id), centre })
 * Graphe.arreter()
 */
const Graphe = (() => {
  let canvas = null;
  let ctx = null;
  let options = {};
  let noeuds = [];
  let aretes = [];
  let parId = new Map();
  let voisins = new Map();
  let vue = { x: 0, y: 0, echelle: 1 };
  let vueTouchee = false;      // l'utilisateur a déplacé ou zoomé : on n'ajuste plus tout seul
  let alpha = 1;               // énergie de la simulation : elle s'arrête sous ALPHA_MIN
  let image = null;            // requestAnimationFrame en cours
  let survol = null;
  let seuilTitres = 1;         // nombre de liens à partir duquel un titre s'affiche sans zoomer
  let couleurs = {};
  let observateur = null;
  const pointeurs = new Map(); // pointerId -> { x, y }
  let geste = null;            // { type: 'noeud' | 'vue' | 'pincer', ... }

  const ALPHA_MIN = 0.02;
  const AMORTI = 0.82;
  const VITESSE_MAX = 25;
  const ETAPES_AVANT_DESSIN = 120; // calculées d'un coup avant le premier dessin

  /* ---------- Démarrage ---------- */

  function afficher(element, donnees, opts = {}) {
    arreter();
    canvas = element;
    ctx = canvas.getContext('2d');
    options = opts;
    lireCouleurs();
    preparer(donnees);
    vue = { x: 0, y: 0, echelle: 1 };
    vueTouchee = false;
    alpha = 1;
    canvas.addEventListener('pointerdown', appui);
    canvas.addEventListener('pointermove', bouger);
    canvas.addEventListener('pointerup', relacher);
    canvas.addEventListener('pointercancel', relacher);
    canvas.addEventListener('pointerleave', quitter);
    canvas.addEventListener('wheel', molette, { passive: false });
    observateur = new ResizeObserver(() => { dimensionner(); dessiner(); });
    observateur.observe(canvas);
    dimensionner();
    // Une bonne partie du placement est faite avant d'afficher, pour ne pas voir l'explosion de départ.
    for (let i = 0; i < ETAPES_AVANT_DESSIN && alpha >= ALPHA_MIN; i++) etape();
    relancer(alpha);
  }

  function arreter() {
    if (image) cancelAnimationFrame(image);
    image = null;
    observateur?.disconnect();
    observateur = null;
    if (canvas) {
      canvas.removeEventListener('pointerdown', appui);
      canvas.removeEventListener('pointermove', bouger);
      canvas.removeEventListener('pointerup', relacher);
      canvas.removeEventListener('pointercancel', relacher);
      canvas.removeEventListener('pointerleave', quitter);
      canvas.removeEventListener('wheel', molette);
    }
    pointeurs.clear();
    geste = null;
    survol = null;
  }

  /** Position de départ stable : la même note part toujours du même endroit. */
  function hachage(texte) {
    let h = 2166136261;
    for (let i = 0; i < texte.length; i++) h = Math.imul(h ^ texte.charCodeAt(i), 16777619);
    return (h >>> 0) / 4294967296;
  }

  function preparer({ noeuds: n, aretes: a }) {
    const rayonDepart = 30 * Math.sqrt(n.length + 1);
    noeuds = n.map((d) => {
      const angle = hachage(d.id) * Math.PI * 2;
      const r = Math.sqrt(hachage(d.id + '·')) * rayonDepart;
      const centre = d.id === options.centre;
      return {
        ...d, x: centre ? 0 : Math.cos(angle) * r, y: centre ? 0 : Math.sin(angle) * r, vx: 0, vy: 0,
        rayon: 3.5 + Math.sqrt(d.liens) * 2.2, fixe: centre,
      };
    });
    parId = new Map(noeuds.map((d) => [d.id, d]));
    aretes = a.map((e) => ({ ...e, source: parId.get(e.a), cible: parId.get(e.b) })).filter((e) => e.source && e.cible);
    // Sans zoomer, on n'écrit que les titres des ~15 notes les plus reliées.
    const degres = noeuds.map((d) => d.liens).sort((x, y) => y - x);
    seuilTitres = Math.max(1, degres[Math.min(14, degres.length - 1)] || 1);
    voisins = new Map(noeuds.map((d) => [d.id, new Set()]));
    for (const e of aretes) {
      voisins.get(e.a).add(e.b);
      voisins.get(e.b).add(e.a);
    }
  }

  function lireCouleurs() {
    const style = getComputedStyle(canvas);
    const lire = (nom, defaut) => style.getPropertyValue(nom).trim() || defaut;
    couleurs = {
      fond: lire('--surface', '#fff'),
      texte: lire('--texte', '#1d2330'),
      doux: lire('--texte-doux', '#6b7280'),
      bordure: lire('--bordure', '#e3e6eb'),
      accent: lire('--accent', '#4f46e5'),
    };
  }

  function dimensionner() {
    if (!canvas) return;
    const ratio = window.devicePixelRatio || 1;
    const { width, height } = canvas.getBoundingClientRect();
    canvas.width = Math.max(1, Math.round(width * ratio));
    canvas.height = Math.max(1, Math.round(height * ratio));
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  }

  function relancer(energie = 1) {
    alpha = Math.max(alpha, energie);
    if (!image) image = requestAnimationFrame(tic);
  }

  /* ---------- Simulation ---------- */

  function tic() {
    image = null;
    for (let i = 0; i < 3 && alpha >= ALPHA_MIN; i++) etape();
    if (!vueTouchee) ajuster();
    dessiner();
    if (alpha >= ALPHA_MIN || geste?.type === 'noeud') image = requestAnimationFrame(tic);
  }

  function etape() {
    const n = noeuds.length;
    // Répulsion entre toutes les notes (n² : quelques centaines de notes, c'est rapide).
    for (let i = 0; i < n; i++) {
      const a = noeuds[i];
      for (let j = i + 1; j < n; j++) {
        const b = noeuds[j];
        let dx = b.x - a.x;
        let dy = b.y - a.y;
        let d2 = dx * dx + dy * dy;
        if (d2 < 0.01) { dx = 0.1; dy = 0.1; d2 = 0.02; }
        if (d2 > 250000) continue; // au-delà de 500 px, négligeable
        const f = (900 * alpha) / Math.max(d2, 100); // plafonnée : deux notes proches ne s'envolent pas
        const d = Math.sqrt(d2);
        const fx = (dx / d) * f;
        const fy = (dy / d) * f;
        a.vx -= fx; a.vy -= fy;
        b.vx += fx; b.vy += fy;
      }
    }
    // Ressorts le long des liens (plus longs et plus souples pour les suggestions).
    for (const e of aretes) {
      const a = e.source;
      const b = e.cible;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.sqrt(dx * dx + dy * dy) || 0.1;
      const longueur = e.type === 'lien' ? 50 : 80;
      const raideur = e.type === 'lien' ? 0.08 : 0.03;
      const f = (d - longueur) * raideur * alpha;
      const fx = (dx / d) * f;
      const fy = (dy / d) * f;
      a.vx += fx; a.vy += fy;
      b.vx -= fx; b.vy -= fy;
    }
    // Gravité vers le centre (les notes isolées restent en périphérie, sans s'enfuir).
    for (const d of noeuds) {
      d.vx -= d.x * 0.012 * alpha;
      d.vy -= d.y * 0.012 * alpha;
      if (d.fixe) { d.vx = 0; d.vy = 0; continue; }
      d.vx *= AMORTI;
      d.vy *= AMORTI;
      const vitesse = Math.hypot(d.vx, d.vy);
      if (vitesse > VITESSE_MAX) {
        d.vx *= VITESSE_MAX / vitesse;
        d.vy *= VITESSE_MAX / vitesse;
      }
      d.x += d.vx;
      d.y += d.vy;
    }
    alpha *= 0.98;
  }

  /** Cadre toutes les notes dans la vue (tant que l'utilisateur n'a pas zoomé lui-même). */
  function ajuster() {
    if (!noeuds.length) return;
    const { width, height } = canvas.getBoundingClientRect();
    let minX = Infinity; let maxX = -Infinity; let minY = Infinity; let maxY = -Infinity;
    for (const d of noeuds) {
      minX = Math.min(minX, d.x); maxX = Math.max(maxX, d.x);
      minY = Math.min(minY, d.y); maxY = Math.max(maxY, d.y);
    }
    const marge = 40;
    const echelle = Math.min(2.5, (width - 2 * marge) / Math.max(1, maxX - minX), (height - 2 * marge) / Math.max(1, maxY - minY));
    vue.echelle = Math.max(0.05, echelle);
    vue.x = width / 2 - ((minX + maxX) / 2) * vue.echelle;
    vue.y = height / 2 - ((minY + maxY) / 2) * vue.echelle;
  }

  /* ---------- Dessin ---------- */

  function dessiner() {
    if (!canvas) return;
    const { width, height } = canvas.getBoundingClientRect();
    ctx.clearRect(0, 0, width, height);
    ctx.save();
    ctx.translate(vue.x, vue.y);
    ctx.scale(vue.echelle, vue.echelle);

    const proches = survol ? voisins.get(survol.id) : null;
    const eteint = (d) => survol && d !== survol && !proches.has(d.id);

    // Liens
    ctx.lineWidth = 1 / vue.echelle;
    for (const e of aretes) {
      const actif = survol && (e.source === survol || e.cible === survol);
      ctx.globalAlpha = survol ? (actif ? 0.9 : 0.08) : (e.type === 'lien' ? 0.55 : 0.3);
      ctx.strokeStyle = actif ? couleurs.accent : couleurs.doux;
      ctx.setLineDash(e.type === 'lien' ? [] : [4 / vue.echelle, 4 / vue.echelle]);
      ctx.beginPath();
      ctx.moveTo(e.source.x, e.source.y);
      ctx.lineTo(e.cible.x, e.cible.y);
      ctx.stroke();
    }
    ctx.setLineDash([]);

    // Notes
    for (const d of noeuds) {
      ctx.globalAlpha = (eteint(d) ? 0.2 : 1) * (options.opacite ? options.opacite(d) : 1);
      ctx.fillStyle = options.couleur ? options.couleur(d) : couleurs.accent;
      ctx.beginPath();
      ctx.arc(d.x, d.y, d.rayon, 0, Math.PI * 2);
      ctx.fill();
      if (d.id === options.centre || d === survol) {
        ctx.lineWidth = 2 / vue.echelle;
        ctx.strokeStyle = couleurs.texte;
        ctx.stroke();
      }
    }

    // Titres : notes très reliées, note survolée et ses voisines, ou tout quand on zoome.
    const taille = 11 / vue.echelle;
    ctx.font = `${taille}px -apple-system, "Segoe UI", Roboto, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    for (const d of noeuds) {
      const afficherTitre = d === survol || (proches && proches.has(d.id)) || d.id === options.centre
        || (!survol && (vue.echelle > 1.6 || d.liens >= seuilTitres || noeuds.length <= 40));
      if (!afficherTitre) continue;
      ctx.globalAlpha = eteint(d) ? 0.25 : 1;
      const titre = d.titre.length > 40 ? d.titre.slice(0, 39) + '…' : d.titre;
      ctx.lineWidth = 3 / vue.echelle;
      ctx.strokeStyle = couleurs.fond;
      ctx.strokeText(titre, d.x, d.y + d.rayon + 2 / vue.echelle);
      ctx.fillStyle = couleurs.texte;
      ctx.fillText(titre, d.x, d.y + d.rayon + 2 / vue.echelle);
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  /* ---------- Interactions ---------- */

  function versMonde(e) {
    const rect = canvas.getBoundingClientRect();
    return { x: (e.clientX - rect.left - vue.x) / vue.echelle, y: (e.clientY - rect.top - vue.y) / vue.echelle };
  }

  function noeudSous(e) {
    const p = versMonde(e);
    let meilleur = null;
    let distance = Infinity;
    for (const d of noeuds) {
      const dist = Math.hypot(d.x - p.x, d.y - p.y);
      const tolerance = d.rayon + 6 / vue.echelle; // plus facile à toucher du doigt
      if (dist < tolerance && dist < distance) { meilleur = d; distance = dist; }
    }
    return meilleur;
  }

  function appui(e) {
    canvas.setPointerCapture(e.pointerId);
    pointeurs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointeurs.size === 2) {
      const [a, b] = [...pointeurs.values()];
      geste = { type: 'pincer', distance: Math.hypot(a.x - b.x, a.y - b.y), echelle: vue.echelle, milieu: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } };
      vueTouchee = true;
      return;
    }
    const d = noeudSous(e);
    const depart = { x: e.clientX, y: e.clientY };
    if (d) {
      geste = { type: 'noeud', noeud: d, depart, bouge: false, etaitFixe: d.fixe };
      d.fixe = true;
      survol = d;
    } else {
      geste = { type: 'vue', depart, origine: { x: vue.x, y: vue.y }, bouge: false };
    }
  }

  function bouger(e) {
    if (pointeurs.has(e.pointerId)) pointeurs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (!geste) {
      const d = noeudSous(e);
      if (d !== survol) {
        survol = d;
        canvas.style.cursor = d ? 'pointer' : 'grab';
        canvas.title = d ? d.titre : '';
        dessiner();
      }
      return;
    }
    if (geste.type === 'pincer' && pointeurs.size === 2) {
      const [a, b] = [...pointeurs.values()];
      const rect = canvas.getBoundingClientRect();
      const distance = Math.hypot(a.x - b.x, a.y - b.y);
      zoomer(geste.echelle * (distance / geste.distance) / vue.echelle, geste.milieu.x - rect.left, geste.milieu.y - rect.top);
      return;
    }
    const dx = e.clientX - geste.depart.x;
    const dy = e.clientY - geste.depart.y;
    if (Math.hypot(dx, dy) > 4) geste.bouge = true;
    if (geste.type === 'noeud' && geste.bouge) {
      const p = versMonde(e);
      geste.noeud.x = p.x;
      geste.noeud.y = p.y;
      vueTouchee = true;
      relancer(0.3);
    } else if (geste.type === 'vue' && geste.bouge) {
      vue.x = geste.origine.x + dx;
      vue.y = geste.origine.y + dy;
      vueTouchee = true;
      dessiner();
    }
  }

  function relacher(e) {
    pointeurs.delete(e.pointerId);
    if (!geste) return;
    if (geste.type === 'pincer') {
      if (pointeurs.size === 0) geste = null;
      return;
    }
    if (geste.type === 'noeud') {
      geste.noeud.fixe = geste.etaitFixe;
      if (!geste.bouge && e.type === 'pointerup') options.surClic?.(geste.noeud.id);
    }
    geste = null;
    if (e.pointerType !== 'mouse') survol = null;
    dessiner();
  }

  function quitter() {
    if (geste || !survol) return;
    survol = null;
    dessiner();
  }

  function molette(e) {
    e.preventDefault();
    const rect = canvas.getBoundingClientRect();
    vueTouchee = true;
    zoomer(Math.exp(-e.deltaY * 0.0015), e.clientX - rect.left, e.clientY - rect.top);
  }

  /** Zoom de facteur f autour du point (x, y) de l'écran. */
  function zoomer(f, x, y) {
    const echelle = Math.min(6, Math.max(0.05, vue.echelle * f));
    const reel = echelle / vue.echelle;
    vue.x = x - (x - vue.x) * reel;
    vue.y = y - (y - vue.y) * reel;
    vue.echelle = echelle;
    dessiner();
  }

  /** Boutons + / − / cadrer. */
  function zoom(sens) {
    if (!canvas) return;
    const { width, height } = canvas.getBoundingClientRect();
    if (sens === 0) {
      vueTouchee = false;
      ajuster();
      dessiner();
      return;
    }
    vueTouchee = true;
    zoomer(sens > 0 ? 1.3 : 1 / 1.3, width / 2, height / 2);
  }

  return { afficher, arreter, zoom, redessiner: () => { if (canvas) { lireCouleurs(); dessiner(); } } };
})();
