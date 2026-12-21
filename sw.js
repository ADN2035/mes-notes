/*
 * sw.js — le service worker de la version en ligne (jamais utilisé sur le Mac, en localhost).
 *
 *  - Hors ligne : les fichiers de l'app sont gardés ; l'app s'ouvre même sans réseau (les notes,
 *    elles, sont déjà gardées par depot-github.js dans IndexedDB). Toujours le réseau d'abord,
 *    pour que les mises à jour arrivent ; le cache seulement s'il ne répond pas.
 *  - Partager vers l'app : Android envoie ici (POST ./?partage) le texte, le lien et les fichiers
 *    partagés depuis une autre app ; on les range dans un cache, puis on ouvre l'app sur ?partage=<id>,
 *    qui en fait une note (atelier.js).
 * Même fichier dans Mes Notes et dans Carnet. Rien n'est envoyé ailleurs.
 */
// Mes Notes et Carnet partagent la même adresse (adn2035.github.io) : chacun a son cache, nommé d'après son dossier.
const PORTEE = new URL(self.registration.scope).pathname;
const PREFIXE = `carnet-app:${PORTEE}:`;
const VERSION = PREFIXE + '2026-12-21b';
const CACHE_PARTAGE = 'carnet-partage';
const COQUILLE = [
  './', 'index.html', 'style.css', 'app.js', 'editeur.js', 'markdown.js', 'liens.js', 'graphe.js',
  'depot-github.js', 'atelier.js', 'langue.js', 'voix.js', 'icone.png', 'icone-192.png', 'manifest.webmanifest',
];
const LOURDS = /\/vendor\//; // Whisper : gros fichiers qui ne changent qu'avec une nouvelle version

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const cache = await caches.open(VERSION);
    // Un fichier absent (langue.js n'existe que dans Carnet) ne doit pas bloquer l'installation.
    await Promise.allSettled(COQUILLE.map((f) => cache.add(new Request(f, { cache: 'reload' }))));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const nom of await caches.keys()) {
      // Les anciennes versions de cette app (et l'ancien nom commun « carnet-app-<date> ») ; jamais le cache de l'autre app.
      if ((nom.startsWith(PREFIXE) && nom !== VERSION) || /^carnet-app-\d/.test(nom)) await caches.delete(nom);
    }
    await self.clients.claim();
  })());
});

async function recevoirPartage(requete) {
  const formulaire = await requete.formData();
  const cache = await caches.open(CACHE_PARTAGE);
  const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const base = new URL(`__partage/${id}/`, self.registration.scope);
  const donnees = {
    titre: String(formulaire.get('titre') || ''),
    texte: String(formulaire.get('texte') || ''),
    lien: String(formulaire.get('lien') || ''),
    fichiers: [],
  };
  let numero = 0;
  for (const fichier of formulaire.getAll('fichiers')) {
    if (!(fichier instanceof File) || !fichier.size) continue;
    const cle = new URL(String(numero++), base).href;
    await cache.put(cle, new Response(fichier, {
      headers: { 'Content-Type': fichier.type || 'application/octet-stream', 'X-Nom': encodeURIComponent(fichier.name) },
    }));
    donnees.fichiers.push(cle);
  }
  await cache.put(new URL('meta', base).href, new Response(JSON.stringify(donnees), { headers: { 'Content-Type': 'application/json' } }));
  return Response.redirect(new URL(`./?partage=${id}`, self.registration.scope).href, 303);
}

async function reseauPuisCache(requete) {
  const cache = await caches.open(VERSION);
  try {
    const reponse = await fetch(requete);
    if (reponse.ok && reponse.type === 'basic') cache.put(requete, reponse.clone()).catch(() => {});
    return reponse;
  } catch (erreur) {
    const gardee = await cache.match(requete, { ignoreSearch: requete.mode === 'navigate' })
      || (requete.mode === 'navigate' ? await cache.match('./') || await cache.match('index.html') : null);
    if (gardee) return gardee;
    throw erreur;
  }
}

async function cachePuisReseau(requete) {
  const cache = await caches.open(VERSION);
  const gardee = await cache.match(requete);
  if (gardee) return gardee;
  const reponse = await fetch(requete);
  if (reponse.ok) cache.put(requete, reponse.clone()).catch(() => {});
  return reponse;
}

self.addEventListener('fetch', (e) => {
  const requete = e.request;
  const url = new URL(requete.url);
  if (url.origin !== self.location.origin) return; // GitHub, Hugging Face : jamais touchés ici
  if (requete.method === 'POST' && url.searchParams.has('partage')) {
    e.respondWith(recevoirPartage(requete));
    return;
  }
  if (requete.method !== 'GET') return;
  e.respondWith(LOURDS.test(url.pathname) ? cachePuisReseau(requete) : reseauPuisCache(requete));
});
