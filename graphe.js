'use strict';

/*
 * Vue graphe des notes, dessinée sur un <canvas>, sans bibliothèque.
 *
 * Placement par une simulation de forces écrite à la main : répulsion entre
 * notes, ressorts le long des liens, cohésion des notes d'un même carnet (qui
 * forment des « îles »), écart entre les îles, gravité vers le centre.
 *
 * Dessin : papier pointé discret, halo de chaque carnet (une seule teinte qui
 * s'efface), liens courbes très fins, notes en points avec une lueur, noms des
 * carnets au loin, titres des notes en zoomant. Une note sélectionnée éteint
 * le reste et montre ses liens en couleur, fléchés dans le sens du [[ ]].
 *
 * Graphe.afficher(canvas, { noeuds, aretes }, {
 *   couleur(noeud), opacite(noeud), groupe(noeud) -> clé, nomGroupe(clé),
 *   surSelection(noeud | null, { entrants, sortants, proches }), surClic(id), centre })
 *   zoneLibre() -> { haut, bas } (où écrire, en px du canvas)
 * Graphe.arreter(), Graphe.zoom(-1 | 0 | 1), Graphe.deselectionner() -> bool, Graphe.redessiner()
 */
const Graphe = (() => {
  let canvas = null;
  let ctx = null;
  let ratio = 1;
  let options = {};
  let noeuds = [];
  let aretes = [];
  let parId = new Map();
  let voisins = new Map();
  let groupes = new Map();     // clé -> { cle, nom, couleur, membres, cx, cy, taille }
  let vue = { x: 0, y: 0, echelle: 1 };
  let vueTouchee = false;      // l'utilisateur a déplacé ou zoomé : on n'ajuste plus tout seul
  let alpha = 1;               // énergie de la simulation : elle s'arrête sous ALPHA_MIN
  let image = null;            // requestAnimationFrame en cours
  let survol = null;
  let selection = null;
  const focus = { noeud: null, force: 0 }; // force animée de 0 à 1
  let apparition = 1;
  let debutApparition = 0;
  let camera = null;           // { de, vers, debut, duree }
  let couleurs = {};
  let sombre = false;
  let observateur = null;
  const pointeurs = new Map(); // pointerId -> { x, y }
  let geste = null;            // { type: 'noeud' | 'vue' | 'pincer', ... }
  const calme = window.matchMedia('(prefers-reduced-motion: reduce)');
  // Carnet est bilingue (Langue) ; Mes Notes est en français.
  const sansTitre = () => (typeof Langue !== 'undefined' ? Langue.t('Sans titre') : 'Sans titre');

  const ALPHA_MIN = 0.02;
  const AMORTI = 0.8;
  const VITESSE_MAX = 25;
  const ETAPES_AVANT_DESSIN = 220; // calculées d'un coup avant le premier dessin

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
    selection = null;
    focus.noeud = null;
    focus.force = 0;
    camera = null;
    canvas.addEventListener('pointerdown', appui);
    canvas.addEventListener('pointermove', bouger);
    canvas.addEventListener('pointerup', relacher);
    canvas.addEventListener('pointercancel', relacher);
    canvas.addEventListener('pointerleave', quitter);
    canvas.addEventListener('wheel', molette, { passive: false });
    observateur = new ResizeObserver(() => { dimensionner(); dessiner(); });
    observateur.observe(canvas);
    dimensionner();
    // L'essentiel du placement est fait avant d'afficher, pour ne pas voir l'explosion de départ.
    for (let i = 0; i < ETAPES_AVANT_DESSIN && alpha >= ALPHA_MIN; i++) etape();
    ordreApparition();
    apparition = calme.matches ? 1 : 0;
    debutApparition = performance.now();
    demander();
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
    selection = null;
  }

  /** Position de départ stable : la même note part toujours du même endroit. */
  function hachage(texte) {
    let h = 2166136261;
    for (let i = 0; i < texte.length; i++) h = Math.imul(h ^ texte.charCodeAt(i), 16777619);
    return (h >>> 0) / 4294967296;
  }

  function preparer({ noeuds: n, aretes: a }) {
    // Chaque carnet part de son propre coin : les îles se forment plus vite.
    const cles = [...new Set(n.map((d) => (options.groupe ? options.groupe(d) : '')))];
    const rayonDepart = 34 * Math.sqrt(n.length + 1);
    const depart = new Map(cles.map((cle) => {
      const angle = hachage('g' + cle) * Math.PI * 2;
      const r = (0.35 + 0.65 * Math.sqrt(hachage(cle + 'g'))) * rayonDepart;
      return [cle, { x: Math.cos(angle) * r, y: Math.sin(angle) * r }];
    }));
    groupes = new Map();
    noeuds = n.map((d) => {
      const cle = options.groupe ? options.groupe(d) : '';
      const base = depart.get(cle);
      const angle = hachage(d.id) * Math.PI * 2;
      const r = Math.sqrt(hachage(d.id + '·')) * 60;
      const centre = d.id === options.centre;
      const noeud = {
        ...d, x: centre ? 0 : base.x + Math.cos(angle) * r, y: centre ? 0 : base.y + Math.sin(angle) * r, vx: 0, vy: 0,
        rayon: 1.9 + Math.sqrt(d.liens) * 0.95, fixe: centre, ordre: 0,
      };
      if (!groupes.has(cle)) {
        groupes.set(cle, { cle, nom: options.nomGroupe ? options.nomGroupe(cle) : cle, couleur: '', membres: [], cx: 0, cy: 0, taille: 0 });
      }
      const g = groupes.get(cle);
      g.membres.push(noeud);
      noeud.groupe = g;
      return noeud;
    });
    for (const g of groupes.values()) {
      g.couleur = options.couleur ? options.couleur(g.membres[0]) : couleurs.accent;
      g.taille = 8.5 * Math.sqrt(g.membres.length) + 10;
    }
    parId = new Map(noeuds.map((d) => [d.id, d]));
    aretes = a.map((e) => ({ ...e, source: parId.get(e.a), cible: parId.get(e.b) })).filter((e) => e.source && e.cible);
    voisins = new Map(noeuds.map((d) => [d.id, new Set()]));
    for (const e of aretes) {
      voisins.get(e.a).add(e.b);
      voisins.get(e.b).add(e.a);
    }
  }

  /** Les notes apparaissent du centre vers le bord. */
  function ordreApparition() {
    const tries = [...noeuds].sort((p, q) => Math.hypot(p.x, p.y) - Math.hypot(q.x, q.y));
    tries.forEach((d, i) => { d.ordre = tries.length > 1 ? i / (tries.length - 1) : 0; });
  }

  function lireCouleurs() {
    const style = getComputedStyle(canvas);
    const lire = (nom, defaut) => style.getPropertyValue(nom).trim() || defaut;
    couleurs = {
      fond: lire('--fond', '#fcfcfb'),
      texte: lire('--texte', '#1d2330'),
      doux: lire('--texte-doux', '#6b7280'),
      bordure: lire('--bordure', '#e3e6eb'),
      accent: lire('--accent', '#5b3fd6'),
      serif: lire('--serif', 'Georgia, serif'),
    };
    const rgb = enRgb(couleurs.fond);
    sombre = rgb ? (rgb[0] * 0.299 + rgb[1] * 0.587 + rgb[2] * 0.114) < 110 : false;
  }

  /** « #rgb », « #rrggbb » ou « rgb(…) » -> [r, g, b] (null si inconnu). */
  function enRgb(couleur) {
    const c = (couleur || '').trim();
    let m = c.match(/^#([0-9a-f]{3})$/i);
    if (m) return m[1].split('').map((x) => parseInt(x + x, 16));
    m = c.match(/^#([0-9a-f]{6})$/i);
    if (m) return [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16));
    m = c.match(/^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/i);
    if (m) return [Number(m[1]), Number(m[2]), Number(m[3])];
    return null;
  }

  function teinte(couleur, a) {
    const rgb = enRgb(couleur) || [128, 128, 128];
    return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${Math.max(0, Math.min(1, a))})`;
  }

  function dimensionner() {
    if (!canvas) return;
    ratio = window.devicePixelRatio || 1;
    const { width, height } = canvas.getBoundingClientRect();
    canvas.width = Math.max(1, Math.round(width * ratio));
    canvas.height = Math.max(1, Math.round(height * ratio));
  }

  function relancer(energie = 1) {
    alpha = Math.max(alpha, energie);
    demander();
  }

  function demander() {
    if (!image && canvas) image = requestAnimationFrame(tic);
  }

  /* ---------- Boucle : simulation et animations ---------- */

  function tic(t) {
    image = null;
    let encore = false;
    if (alpha >= ALPHA_MIN) {
      for (let i = 0; i < 3 && alpha >= ALPHA_MIN; i++) etape();
      encore = true;
    }
    if (geste?.type === 'noeud') encore = true;
    if (camera) encore = avancerCamera(t) || encore;
    else if (!vueTouchee) ajuster();
    const vise = selection || survol;
    if (vise) focus.noeud = vise;
    const cible = vise ? 1 : 0;
    if (focus.force !== cible) {
      const pas = calme.matches ? 1 : 0.14;
      focus.force += Math.sign(cible - focus.force) * Math.min(pas, Math.abs(cible - focus.force));
      if (focus.force === 0) focus.noeud = null;
      encore = true;
    }
    if (apparition < 1) {
      apparition = Math.min(1, Math.max(0, (t - debutApparition) / 900));
      encore = true;
    }
    dessiner();
    if (encore) demander();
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
        if (d2 > 90000) continue; // au-delà de 300, négligeable
        const f = (380 * alpha) / Math.max(d2, 49); // plafonnée : deux notes proches ne s'envolent pas
        const d = Math.sqrt(d2);
        const fx = (dx / d) * f;
        const fy = (dy / d) * f;
        a.vx -= fx; a.vy -= fy;
        b.vx += fx; b.vy += fy;
      }
    }
    // Ressorts le long des liens (les suggestions tirent moins : les carnets restent lisibles).
    for (const e of aretes) {
      const a = e.source;
      const b = e.cible;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.sqrt(dx * dx + dy * dy) || 0.1;
      // Entre deux carnets, les ressorts sont longs et souples : les îles restent séparées.
      const meme = a.groupe === b.groupe;
      const longueur = e.type === 'lien' ? (meme ? 34 : 110) : (meme ? 50 : 140);
      const raideur = e.type === 'lien' ? (meme ? 0.05 : 0.012) : (meme ? 0.01 : 0.002);
      const f = (d - longueur) * raideur * alpha;
      const fx = (dx / d) * f;
      const fy = (dy / d) * f;
      a.vx += fx; a.vy += fy;
      b.vx -= fx; b.vy -= fy;
    }
    // Cohésion : chaque note est attirée par le centre de son carnet.
    const iles = [];
    for (const g of groupes.values()) {
      let x = 0;
      let y = 0;
      for (const m of g.membres) { x += m.x; y += m.y; }
      g.cx = x / g.membres.length;
      g.cy = y / g.membres.length;
      if (g.membres.length >= 2) iles.push(g);
    }
    for (const d of noeuds) {
      const g = d.groupe;
      if (g.membres.length < 2) continue;
      const k = (g.cle ? 0.05 : 0.015) * alpha;
      d.vx += (g.cx - d.x) * k;
      d.vy += (g.cy - d.y) * k;
    }
    // Deux îles qui se chevauchent s'écartent.
    for (let i = 0; i < iles.length; i++) {
      for (let j = i + 1; j < iles.length; j++) {
        const ga = iles[i];
        const gb = iles[j];
        const dx = gb.cx - ga.cx;
        const dy = gb.cy - ga.cy;
        const d = Math.hypot(dx, dy) || 0.1;
        const minimum = ga.taille + gb.taille + 34;
        if (d >= minimum) continue;
        const f = ((minimum - d) / d) * 0.09 * alpha;
        for (const m of ga.membres) { m.vx -= dx * f; m.vy -= dy * f; }
        for (const m of gb.membres) { m.vx += dx * f; m.vy += dy * f; }
      }
    }
    // Gravité vers le centre (les notes isolées restent en périphérie, sans s'enfuir).
    for (const d of noeuds) {
      d.vx -= d.x * 0.009 * alpha;
      d.vy -= d.y * 0.009 * alpha;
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
    alpha *= 0.982;
  }

  /** La vue qui cadre toutes les notes. */
  function cadre() {
    const { width, height } = canvas.getBoundingClientRect();
    if (!noeuds.length) return { x: width / 2, y: height / 2, echelle: 1 };
    let minX = Infinity; let maxX = -Infinity; let minY = Infinity; let maxY = -Infinity;
    for (const d of noeuds) {
      minX = Math.min(minX, d.x); maxX = Math.max(maxX, d.x);
      minY = Math.min(minY, d.y); maxY = Math.max(maxY, d.y);
    }
    const marge = Math.min(90, Math.max(30, width * 0.06));
    const echelle = Math.max(0.05, Math.min(2.5,
      (width - 2 * marge) / Math.max(1, maxX - minX), (height - 2 * marge - 40) / Math.max(1, maxY - minY)));
    return { x: width / 2 - ((minX + maxX) / 2) * echelle, y: height / 2 - ((minY + maxY) / 2) * echelle, echelle };
  }

  /** Cadre toutes les notes (tant que l'utilisateur n'a pas zoomé lui-même). */
  function ajuster() {
    if (noeuds.length) vue = cadre();
  }

  /** Déplace la vue en douceur. */
  function allerA(vers, puis) {
    if (calme.matches) {
      vue = vers;
      puis?.();
      demander();
      return;
    }
    camera = { de: { ...vue }, vers, debut: performance.now(), duree: 340, puis };
    demander();
  }

  function avancerCamera(t) {
    const k = Math.min(1, Math.max(0, (t - camera.debut) / camera.duree));
    const e = 1 - Math.pow(1 - k, 3);
    const { de, vers } = camera;
    // Le zoom se fait en échelle logarithmique : il paraît régulier.
    const echelle = Math.exp(Math.log(de.echelle) + (Math.log(vers.echelle) - Math.log(de.echelle)) * e);
    vue = { x: de.x + (vers.x - de.x) * e, y: de.y + (vers.y - de.y) * e, echelle };
    if (k < 1) return true;
    const puis = camera.puis;
    camera = null;
    puis?.();
    return false;
  }

  /* ---------- Dessin ---------- */

  /** Point de contrôle d'un lien courbe (toujours du même côté). */
  function controle(a, b) {
    return { x: (a.x + b.x) / 2 - (b.y - a.y) * 0.14, y: (a.y + b.y) / 2 + (b.x - a.x) * 0.14 };
  }

  /** Rayon dessiné : en zoomant, les points grossissent moins vite que la carte. */
  function rayonVu(d) {
    return d.rayon / Math.sqrt(Math.max(1, vue.echelle));
  }

  function lissage(k) {
    const x = Math.min(1, Math.max(0, k));
    return 1 - Math.pow(1 - x, 3);
  }

  function dessiner() {
    if (!canvas) return;
    const { width, height } = canvas.getBoundingClientRect();
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, width, height);
    papierPointe(width, height);

    const f = focus.noeud;
    const F = f ? focus.force : 0;
    const proches = f ? voisins.get(f.id) : null;
    const dansFocus = (d) => d === f || proches.has(d.id);
    const montree = (d) => lissage((apparition * 1.6) - d.ordre * 0.6);

    ctx.save();
    ctx.translate(vue.x, vue.y);
    ctx.scale(vue.echelle, vue.echelle);

    // Halos des carnets : une seule teinte, qui s'efface vers le bord.
    for (const g of groupes.values()) {
      if (g.membres.length < 3) continue;
      const r = rayonIle(g);
      g.rayon = r;
      const actif = f && (g === f.groupe || g.membres.some((m) => proches.has(m.id)));
      const force = (sombre ? 0.15 : 0.085) * (1 - F * (actif ? 0.2 : 0.75)) * lissage(apparition * 1.4);
      const halo = ctx.createRadialGradient(g.cx, g.cy, 0, g.cx, g.cy, r * 1.25);
      halo.addColorStop(0, teinte(g.couleur, force));
      halo.addColorStop(0.55, teinte(g.couleur, force * 0.55));
      halo.addColorStop(1, teinte(g.couleur, 0));
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(g.cx, g.cy, r * 1.25, 0, Math.PI * 2);
      ctx.fill();
    }

    // Liens au repos : très fins, regroupés en deux tracés.
    const fil = Math.max(0.35, 0.8 / vue.echelle);
    const apparaitLiens = lissage(apparition * 1.3 - 0.3);
    const repos = { lien: [], apparentee: [] };
    const actifs = [];
    for (const e of aretes) {
      if (f && F > 0 && (e.source === f || e.cible === f)) actifs.push(e);
      else repos[e.type === 'lien' ? 'lien' : 'apparentee'].push(e);
    }
    ctx.lineWidth = fil;
    for (const [type, liste] of Object.entries(repos)) {
      if (!liste.length) continue;
      const base = type === 'lien' ? (sombre ? 0.3 : 0.32) : (sombre ? 0.085 : 0.1);
      ctx.strokeStyle = teinte(couleurs.doux, base * (1 - F * 0.85) * apparaitLiens);
      ctx.beginPath();
      for (const e of liste) {
        const c = controle(e.source, e.cible);
        ctx.moveTo(e.source.x, e.source.y);
        ctx.quadraticCurveTo(c.x, c.y, e.cible.x, e.cible.y);
      }
      ctx.stroke();
    }

    // Liens de la note mise en lumière : en couleur, fléchés dans le sens du [[ ]].
    for (const e of actifs) {
      const autre = e.source === f ? e.cible : e.source;
      const lien = e.type === 'lien';
      ctx.strokeStyle = teinte(autre.groupe.couleur, (lien ? 0.95 : 0.6) * F);
      ctx.lineWidth = (lien ? 1.5 : 1) / vue.echelle;
      ctx.setLineDash(lien ? [] : [3 / vue.echelle, 4 / vue.echelle]);
      const c = controle(e.source, e.cible);
      ctx.beginPath();
      ctx.moveTo(e.source.x, e.source.y);
      ctx.quadraticCurveTo(c.x, c.y, e.cible.x, e.cible.y);
      ctx.stroke();
      ctx.setLineDash([]);
      if (!lien) continue;
      ctx.fillStyle = ctx.strokeStyle;
      if (e.de === e.a || e.de === 'deux') fleche(c, e.cible);
      if (e.de === e.b || e.de === 'deux') fleche(c, e.source);
    }

    // Notes : un point et sa lueur.
    for (const d of noeuds) {
      const m = montree(d);
      if (m <= 0) continue;
      const poids = (f ? 1 - F * (dansFocus(d) ? 0 : 0.85) : 1) * (options.opacite ? options.opacite(d) : 1);
      const couleur = d.groupe.couleur;
      const r = rayonVu(d) * (0.4 + 0.6 * m);
      ctx.fillStyle = teinte(couleur, (sombre ? 0.13 : 0.1) * poids * m);
      ctx.beginPath();
      ctx.arc(d.x, d.y, r * 2.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = teinte(couleur, poids * m);
      ctx.beginPath();
      ctx.arc(d.x, d.y, r, 0, Math.PI * 2);
      ctx.fill();
      const choisie = d === selection || d.id === options.centre;
      if (choisie || d === survol) {
        ctx.lineWidth = (choisie ? 1.4 : 1) / vue.echelle;
        ctx.strokeStyle = teinte(choisie ? couleur : couleurs.texte, choisie ? 0.95 : 0.6);
        ctx.beginPath();
        ctx.arc(d.x, d.y, r + 3.5 / vue.echelle, 0, Math.PI * 2);
        ctx.stroke();
      }
      if (d === selection) {
        ctx.fillStyle = teinte(couleur, 0.14);
        ctx.beginPath();
        ctx.arc(d.x, d.y, r + 12 / vue.echelle, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();

    titres(width, height, f, F, proches);
  }

  /** Rayon d'une île : 85 % de ses notes y tiennent, plus une marge. */
  function rayonIle(g) {
    const distances = g.membres.map((m) => Math.hypot(m.x - g.cx, m.y - g.cy)).sort((p, q) => p - q);
    return distances[Math.floor((distances.length - 1) * 0.85)] + 16;
  }

  function fleche(c, vers) {
    const angle = Math.atan2(vers.y - c.y, vers.x - c.x);
    const recul = rayonVu(vers) + 4 / vue.echelle;
    const x = vers.x - Math.cos(angle) * recul;
    const y = vers.y - Math.sin(angle) * recul;
    const t = 6 / vue.echelle;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x - Math.cos(angle - 0.42) * t, y - Math.sin(angle - 0.42) * t);
    ctx.lineTo(x - Math.cos(angle + 0.42) * t, y - Math.sin(angle + 0.42) * t);
    ctx.closePath();
    ctx.fill();
  }

  /** Papier pointé, qui suit la vue : un carnet de recherche, pas un écran vide. */
  function papierPointe(width, height) {
    let pas = 28 * vue.echelle;
    while (pas < 18) pas *= 2;
    while (pas > 44) pas /= 2;
    const x0 = ((vue.x % pas) + pas) % pas;
    const y0 = ((vue.y % pas) + pas) % pas;
    ctx.fillStyle = teinte(couleurs.doux, sombre ? 0.16 : 0.2);
    for (let x = x0; x < width; x += pas) {
      for (let y = y0; y < height; y += pas) ctx.fillRect(x - 0.5, y - 0.5, 1, 1);
    }
  }

  /** Les textes, à taille fixe à l'écran, sans se chevaucher. */
  function titres(width, height, f, F, proches) {
    const places = [];
    // Pas de texte sous les commandes posées sur le graphe (en-tête, légende).
    const zone = options.zoneLibre ? options.zoneLibre() : { haut: 0, bas: height };
    const libre = (x, y, l, h) => {
      if (x < 0 || x + l > width || y < zone.haut || y + h > zone.bas) return false;
      for (const p of places) if (x < p.x + p.l && x + l > p.x && y < p.y + p.h && y + h > p.y) return false;
      places.push({ x, y, l, h });
      return true;
    };
    const ecran = (d) => ({ x: d.x * vue.echelle + vue.x, y: d.y * vue.echelle + vue.y });
    const ecrire = (texte, x, y, police, couleur, a) => {
      if (a <= 0.01) return false;
      ctx.font = police;
      const l = ctx.measureText(texte).width;
      const h = parseFloat(police.match(/(\d+(?:\.\d+)?)px/)[1]) * 1.25;
      if (!libre(x - l / 2 - 3, y - 1, l + 6, h + 2)) return false;
      ctx.globalAlpha = a;
      ctx.lineJoin = 'round';
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = couleurs.fond;
      ctx.strokeText(texte, x, y);
      ctx.fillStyle = couleur;
      ctx.fillText(texte, x, y);
      ctx.globalAlpha = 1;
      return true;
    };
    const couper = (t, n) => (t.length > n ? t.slice(0, n - 1).trimEnd() + '…' : t);
    const sans = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    const montrer = lissage(apparition * 1.5 - 0.5);

    // 1. La note mise en lumière et ses voisines.
    if (f && F > 0) {
      const p = ecran(f);
      ecrire(couper(f.titre || sansTitre(), 60), p.x, p.y + rayonVu(f) * vue.echelle + 7, `600 12.5px ${sans}`, couleurs.texte, F);
      const autour = [...proches].map((id) => parId.get(id)).sort((p2, q) => q.liens - p2.liens);
      for (const d of autour) {
        const q = ecran(d);
        ecrire(couper(d.titre || sansTitre(), 40), q.x, q.y + rayonVu(d) * vue.echelle + 5, `11px ${sans}`, couleurs.texte, F * 0.9);
      }
    }
    // 2. Les noms des carnets, au loin.
    // Les noms des îles s'effacent quand on zoome (toujours là sur un petit graphe).
    const loin = noeuds.length <= 40 ? 1 : 1 - lissage((vue.echelle - 1.5) / 1.1);
    const iles = [...groupes.values()].filter((g) => g.membres.length >= 3 && g.rayon).sort((p2, q) => q.membres.length - p2.membres.length);
    for (const g of iles) {
      const actif = !f || g === f.groupe || g.membres.some((m) => proches.has(m.id));
      const x = g.cx * vue.echelle + vue.x;
      const y = (g.cy + g.rayon * 0.95) * vue.echelle + vue.y + 4;
      ecrire(couper(g.nom, 30), x, y, `italic 13px ${couleurs.serif}`, g.couleur, loin * montrer * (sombre ? 0.95 : 1) * (1 - F * (actif ? 0.3 : 0.8)));
    }
    // 3. Les titres des notes, en zoomant (ou quand il y en a peu).
    const pres = noeuds.length <= 40 ? 1 : lissage((vue.echelle - 1.3) / 0.8);
    if (pres > 0) {
      const tries = [...noeuds].sort((p2, q) => q.liens - p2.liens);
      for (const d of tries) {
        if (f && F > 0 && (d === f || proches.has(d.id))) continue;
        const p = ecran(d);
        if (p.x < -50 || p.x > width + 50 || p.y < -20 || p.y > height + 20) continue;
        ecrire(couper(d.titre || sansTitre(), 34), p.x, p.y + rayonVu(d) * vue.echelle + 4, `11px ${sans}`, couleurs.doux, pres * montrer * (1 - F * 0.85));
      }
    }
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
      const tolerance = rayonVu(d) + 8 / vue.echelle; // plus facile à toucher du doigt
      if (dist < tolerance && dist < distance) { meilleur = d; distance = dist; }
    }
    return meilleur;
  }

  /** Ce qui relie une note : ∵ ce qui mène à elle, ∴ ce vers quoi elle mène, notes apparentées. */
  function entourage(d) {
    let entrants = 0;
    let sortants = 0;
    let procheS = 0;
    for (const e of aretes) {
      if (e.source !== d && e.cible !== d) continue;
      if (e.type !== 'lien') { procheS++; continue; }
      const moi = d.id;
      if (e.de === 'deux') { entrants++; sortants++; } else if (e.de === moi) sortants++; else entrants++;
    }
    return { entrants, sortants, proches: procheS };
  }

  function selectionner(d) {
    if (selection === d) return;
    selection = d;
    options.surSelection?.(d, d ? entourage(d) : null);
    demander();
  }

  function deselectionner() {
    if (!selection) return false;
    selectionner(null);
    return true;
  }

  function appui(e) {
    canvas.setPointerCapture(e.pointerId);
    pointeurs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    camera = null;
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
      survol = null;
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
        demander();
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
      relancer(0.25);
    } else if (geste.type === 'vue' && geste.bouge) {
      vue.x = geste.origine.x + dx;
      vue.y = geste.origine.y + dy;
      vueTouchee = true;
      demander();
    }
  }

  function relacher(e) {
    pointeurs.delete(e.pointerId);
    if (!geste) return;
    if (geste.type === 'pincer') {
      if (pointeurs.size === 0) geste = null;
      return;
    }
    if (e.type === 'pointerup' && !geste.bouge) {
      // Un clic met la note en lumière ; un second clic l'ouvre. Un clic dans le vide éteint.
      if (geste.type === 'noeud') {
        if (selection === geste.noeud) options.surClic?.(geste.noeud.id);
        else selectionner(geste.noeud);
      } else {
        selectionner(null);
      }
    }
    if (geste.type === 'noeud') geste.noeud.fixe = geste.etaitFixe;
    geste = null;
    if (e.pointerType !== 'mouse') survol = null;
    demander();
  }

  function quitter() {
    if (geste || !survol) return;
    survol = null;
    demander();
  }

  function molette(e) {
    e.preventDefault();
    camera = null;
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
    demander();
  }

  /** Boutons + / − / tout voir, en douceur. */
  function zoom(sens) {
    if (!canvas) return;
    const { width, height } = canvas.getBoundingClientRect();
    if (sens === 0) {
      allerA(cadre(), () => { vueTouchee = false; });
      return;
    }
    vueTouchee = true;
    const f = sens > 0 ? 1.4 : 1 / 1.4;
    const echelle = Math.min(6, Math.max(0.05, vue.echelle * f));
    const reel = echelle / vue.echelle;
    allerA({ x: width / 2 - (width / 2 - vue.x) * reel, y: height / 2 - (height / 2 - vue.y) * reel, echelle });
  }

  return {
    afficher, arreter, zoom, deselectionner,
    redessiner: () => {
      if (!canvas) return;
      lireCouleurs();
      for (const g of groupes.values()) g.couleur = options.couleur ? options.couleur(g.membres[0]) : couleurs.accent;
      demander();
    },
  };
})();
