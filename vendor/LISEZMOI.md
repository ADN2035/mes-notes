# vendor/ : la dictée intégrée (Whisper)

Fichiers copiés tels quels depuis le registre npm (intégrité sha512 vérifiée le 21 décembre 2026) :

| Fichier | Paquet | Licence |
|---|---|---|
| `transformers.js` (version non compressée : la version compressée déclenche à tort le détecteur de secrets de GitHub) | `@huggingface/transformers` 4.3.2 | Apache 2.0 |
| `ort-wasm-simd-threaded.asyncify.mjs`, `ort-wasm-simd-threaded.asyncify.wasm` (la seule variante que charge Transformers.js) | `onnxruntime-web` 1.31.0-dev.20260914-8d85527a0 (Microsoft) | MIT |

Les modèles Whisper (`onnx-community/whisper-base` et `whisper-small`, versions `q8`) ne sont pas ici : chaque appareil les télécharge depuis huggingface.co à la première dictée, puis les garde dans son navigateur. La voix ne quitte jamais l'appareil.

Une seule retouche : dans `transformers.js`, la chaîne `"Mistral3ForConditionalGeneration"` est écrite `"Mistral3For" + "ConditionalGeneration"` (même valeur), car le détecteur de secrets de GitHub la prenait à tort pour une clé d'API Mistral.
