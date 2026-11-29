# Train exterior rebuild and reference study

**Version:** v1.5.0  
**Scope:** CR400AF exterior shell, cab glazing, nose form, livery, roof, running gear, materials, free-camera inspection.

![Reference photograph and in-game free-camera view](images/train-reference-comparison.jpg)

## Why this comparison exists

The goal of this pass is not to tweak colours. It is to put the train next to an actual service photograph and force the model to answer for its silhouette. The comparison is intentionally kept unflattering: it shows where the procedural model has moved closer and where it is still clearly an approximation.

The reference is restricted to the documentation; it is never loaded by the game.

### Reference

- **CR400AF-1008 at Zhengzhou East, 25 March 2023.**
- Photograph: **Windmemories**.
- Source: [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:20230325_CR400AF-1008_at_ZAF.jpg).
- Licence: **CC BY-SA 4.0**; cropped/resized in `docs/references/`.
- The comparison sheet is a derivative of that photograph and is offered under **CC BY-SA 4.0**. All other screenshots remain MIT.

### In-game capture method

1. Start a journey and set the camera to **FREE** (`6` or the view dock).
2. Press **`F`** to switch the free-camera focus from the whole train to the **lead car**.
3. Drag to orbit; wheel to zoom. Side frames use the free orbit. The head-on/chin frame uses the same free camera placed ahead of the nose and looking back; it is a free-look position, not a separate cinematic camera.
4. HUD and camera toasts were hidden for the study. The game itself is unchanged by that capture step.

![Four free-camera angles](images/train-free-study.jpg)

## What changed in the geometry

- New parametric shell with a longer, lower nose section and a **rounded multi-ring tip**, rather than a flat cap.
- **The shell is now split into body and glass surfaces.** The upper nose and cab side glazing are the actual shell triangles, not a separate flat visor pasted on top. This removes the white hole, floating dark panels and z-fighting that a separate overlay produced.
- **A continuous curved cab side glazing band** continues the passenger window band into the narrowing nose. A thin silver sill/top trim marks the hand-off.
- **The white oval was a specular highlight, not a hole.** The old canopy was nearly a mirror (roughness 0.15, clearcoat 1.0); at low sun it reflected a white oval that read as an opening. v1.5 uses rough dark glass (roughness 0.36, lower clearcoat) so the windscreen stays dark.
- **Continuous livery ribbons** for the red waist band and gold pinstripe; they follow the narrowing nose without gaps between boxes.
- Revised **silver-white clearcoat**, darker roof/skirting, reduced roof equipment height and new dark grilles.
- Corrected axle/wheel coordinate frames; independently spinning wheel/brake-disc assemblies; wheel positions now sit on the rail.
- New **free-camera lead focus** (`F`) for inspecting the cab and running gear.
- v1.4/v1.5 add a free-camera shell guard and double-sided materials so close orbits cannot pass through a carriage and read as a flat card.
- Lower, softer headlamp geometry; removed the large additive glow that used to blow out the nose.

## Reference vs. in-game: where it still differs

| Feature | Actual CR400AF reference | v1.5 model | Status |
| --- | --- | --- | --- |
| Nose length / wedge | long, low, almost blade-like; roof falls gently into the point | longer and lower than v1.3, but still rounder and more bulbous; the split glazing boundary is mildly polygonal | **Partial** |
| Cab side glazing | large black side window flows into the waist band, framed in silver | now a continuous curved dark shell area with a thin silver sill/top trim; no separate A-pillar frame | **Improved, partial** |
| Windscreen | one broad dark windshield, integrated with a silver A-pillar | continuous upper-front glazing cut from the shell; lower white chin and a small jagged split boundary | **Improved, partial** |
| Livery | silver-white body, deep red waist band, fine gold pinstripe, red nose swoosh | continuous red/gold ribbons; nose slash and band height still approximate | Good direction |
| Window band | narrow, high, silver-edged; individual windows read within it | wide continuous black band; mullions and doors are more graphic than the reference | Partial |
| Roof | very flush equipment, subtle fairings, compact pantograph | blocky AC boxes reduced but still visible; roof silhouette is simplified | Partial |
| Skirt / bogies | deep silver skirt, small wheel cut-outs, detailed bogie frames | clean continuous skirt; wheels and disc brakes visible; bogie detail limited | Partial |
| Wheels / axles | complex axleboxes, dampers and brake calipers | correct wheel placement and spin; simplified suspension | Improved |
| Surface finish | satin silver-white with subtle panel variation | generated paint/roughness maps and clearcoat; body still reads bright white at low sun | Partial |

## Honest verdict

v1.5 is a **real shell/glazing change**, not a livery swap. The white-hole/flat-card failure is fixed at the geometry level: body and glass are complementary faces of the same shell, and the dark glass no longer mirror-reflects the low sun into a white oval. The side window is visible as a curved band, and the free camera can no longer enter a carriage and see a one-sided plane.

It is **not yet a convincing replica**. The largest remaining gaps are the nose wedge proportion, a proper silver A-pillar/window frame, the polygonal body/glass boundary, roof fairings and bogie detail. The next exterior pass should replace the face-threshold split with a controlled glazing boundary curve and rebuild the bogies/roof from the reference. That work is deliberately left for the next iteration rather than hidden behind more paint.

## Library reference

The Library review is documented in [LIBRARY_RESEARCH.md](LIBRARY_RESEARCH.md). It found a BSD-3 water-reflection implementation used only as a theory reference; it found no additional train model or photograph. No Library asset is included.

## Reproduce

```bash
npm run dev
# start a journey, press 6 for FREE, then F for the lead-car focus
```

The free camera orbits the lead car; the full train is available by pressing `F` again. This is a game feature, not a documentation-only camera hack.
