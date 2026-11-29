# Library reference research

**Date:** 2026-11-29  
**Searched:** `/Users/Leica_Shen/Documents/deepseek-harness/Library`

The Library is a mixed reference archive: numbered image files, software notes, and a few vendored WebGL demos. I searched it for train/rail references, water-reflection code, sky/cloud imagery and reusable models before changing DAYLINE.

## Found

### Water reflection implementation

`00_数据库/HL0579SJ_threejs-water_Evan水面反射移植`

- A Three.js port of **Evan Wallace's webgl-water** by **Martin Renou**.
- Licence: **BSD-3-Clause** (`HL0579SJ-001_LICENSE`).
- Files include `index.js`, a cubemap, a water texture and a tiled normal/refraction asset.
- Reviewed for the mirror-camera, render-target and normal-perturbation approach. DAYLINE does **not** copy its code or assets: our water remains a procedural ShaderMaterial with a planar reflection target, clipping and alpha-composited scene objects. The reference was used as a theory/implementation cross-check only.

### Train references

The Library image folders contain aviation, architecture, motorsport and art references, but no CR400/CRH/railway exterior photograph, no train 3D model and no high-speed-rail texture set. The only train photograph used by the project remains the attributed Wikimedia Commons CR400AF-1008 image in `docs/references/`.

### Sky and water imagery

The image index has sky/space/landscape references (e.g. Milky Way, Mars sunset, airport night scenes), but nothing suitable for an Earth daytime cloud deck at the game's dusk palette. The cloud work therefore remains procedural; the new cloud shader uses projected FBM fields rather than an external sky photograph.

## Consequence

- No third-party model, texture, cubemap or train photograph from the Library was added to the repository.
- No new runtime asset was introduced.
- The existing licence boundary is unchanged: the runtime is procedural; the only third-party documentation image is the CC BY-SA CR400AF reference.
