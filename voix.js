/**
 * Dictée intégrée : Whisper, exécuté dans un « worker » (en arrière-plan de la page).
 * La voix ne quitte jamais l'appareil : seul le modèle est téléchargé, une fois,
 * depuis Hugging Face, puis gardé dans le navigateur (Cache Storage).
 * La bibliothèque (Transformers.js) et son moteur (ONNX Runtime) sont dans vendor/.
 *
 * Messages reçus :
 *   { type: 'charger', modele }                   → { type: 'progression', fraction } … { type: 'pret', appareil }
 *   { type: 'transcrire', id, audio, langue }     → { type: 'texte', id, texte, duree }
 * En cas d'erreur : { type: 'erreur', id?, message }
 */
import { pipeline, env } from './vendor/transformers.js';

const MODELES = {
  rapide: 'onnx-community/whisper-base',
  precis: 'onnx-community/whisper-small',
};

env.allowLocalModels = false;
env.useBrowserCache = true;
env.backends.onnx.wasm.wasmPaths = new URL('./vendor/', import.meta.url).href;
// Plusieurs fils demanderaient des en-têtes que GitHub Pages ne sait pas envoyer.
env.backends.onnx.wasm.numThreads = 1;

let transcripteur = null;
let modeleCharge = null;
let chargement = null;

async function charger(modele) {
  if (transcripteur && modeleCharge === modele) return transcripteur;
  if (chargement && chargement.modele === modele) return chargement.promesse;
  const fichiers = new Map();
  const progression = (p) => {
    if (p.status !== 'progress' || !p.total) return;
    fichiers.set(p.file, [p.loaded, p.total]);
    let charge = 0;
    let total = 0;
    for (const [l, t] of fichiers.values()) { charge += l; total += t; }
    postMessage({ type: 'progression', fraction: total ? charge / total : 0 });
  };
  const promesse = (async () => {
    const options = { dtype: { encoder_model: 'q8', decoder_model_merged: 'q8' }, device: 'wasm', progress_callback: progression };
    const t = await pipeline('automatic-speech-recognition', MODELES[modele] || MODELES.rapide, options);
    transcripteur = t;
    modeleCharge = modele;
    return t;
  })();
  chargement = { modele, promesse };
  try {
    return await promesse;
  } finally {
    chargement = null;
  }
}

// Phrases que Whisper « entend » parfois dans le silence ou le bruit.
const HALLUCINATIONS = /^(?:sous-titr|merci d'avoir regard|merci de votre attention|abonnez-vous|thanks? for watching|subtitles? by|amara\.org|\[.*\]|\(.*\)|♪+|\.+)$/i;

function nettoyer(texte) {
  const t = (texte || '').replace(/\s+/g, ' ').trim();
  if (!t || HALLUCINATIONS.test(t) || /amara\.org/i.test(t)) return '';
  return t;
}

// Une phrase après l'autre, dans l'ordre où elles ont été dites.
let file = Promise.resolve();
onmessage = (e) => { file = file.then(() => traiter(e.data || {})); };

async function traiter(m) {
  try {
    if (m.type === 'charger') {
      await charger(m.modele);
      postMessage({ type: 'pret', modele: m.modele });
    } else if (m.type === 'transcrire') {
      const t = await charger(m.modele);
      const debut = performance.now();
      const resultat = await t(m.audio, { language: m.langue || 'french', task: 'transcribe', chunk_length_s: 30 });
      postMessage({ type: 'texte', id: m.id, generation: m.generation, texte: nettoyer(resultat?.text), duree: Math.round(performance.now() - debut) });
    }
  } catch (erreur) {
    postMessage({ type: 'erreur', id: m.id, message: String(erreur?.message || erreur) });
  }
}
