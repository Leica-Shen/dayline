# Train exterior rebuild and reference study

**Version:** v1.4.0  
**Scope:** CR400AF exterior shell, cab form, livery, roof, running gear, materials, free-camera inspection.

![Reference photograph and in-game free-camera view](images/train-reference-comparison.jpg)

## Why this comparison exists

The goal of this pass was not to tweak colours. It was to put the train next to an actual service photograph and force the model to answer for its silhouette. The comparison is intentionally kept unflattering: it shows where the procedural model has moved closer and where it is still clearly an approximation.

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
3. Drag to orbit; wheel to zoom. The captures here use distances of 20–25 m at the lead, and 128 m for the full-train side.
4. HUD and camera toasts were hidden for the study. The game itself is unchanged by that capture step.

![Four free-camera angles](images/train-free-study.jpg)

## What changed in the geometry

- New parametric shell with a longer, lower nose section and a **rounded multi-ring tip**, rather than a flat cap.
- A **conformal dark canopy** cut from the front shell instead of a flat oval visor.
- **Continuous livery ribbons** for the red waist band and gold pinstripe; these follow the narrowing nose without gaps between boxes.
- Revised **silver-white clearcoat**, darker roof/skirting, reduced roof equipment height and new dark grilles.
- Corrected axle/wheel coordinate frames; independently spinning wheel/brake-disc assemblies; wheel positions now sit on the rail.
- New **free-camera lead focus** (`F`) for inspecting the cab and running gear.
- v1.4 adds a free-camera shell guard and double-sided body materials so close orbits cannot pass through a carriage and read as a flat card.
- Lower, softer headlamp geometry and removed the large additive glow that used to blow out the nose.

## Reference vs. in-game: where it still differs

| Feature | Actual CR400AF reference | v1.3 model | Status |
| --- | --- | --- | --- |
| Nose length / wedge | long, low, almost blade-like; roof falls gently into the point | shorter, rounder and more bulbous; black canopy reads as a hood | **Not yet matched** |
| Cab side glazing | large black side window flows into the waist band, framed in silver | black canopy reaches the side, but a properly resolved side window is still missing | **Major gap** |
| Windscreen | one broad dark windshield, integrated with a silver A-pillar | conformal dark canopy; frame is implicit and the lower transition is busy | Partial |
| Livery | silver-white body, deep red waist band, fine gold pinstripe, red nose swoosh | continuous red/gold ribbons are present; nose slash and band height still approximate | Good direction |
| Window band | narrow, high, silver-edged; individual windows read within it | wide continuous black band; mullions and doors are more graphic than the reference | Partial |
| Roof | very flush equipment, subtle fairings, compact pantograph | blocky AC boxes reduced but still visible; roof silhouette is simplified | Partial |
| Skirt / bogies | deep silver skirt, small wheel cut-outs, detailed bogie frames | clean continuous skirt; wheels and disc brakes visible; bogie detail limited | Partial |
| Wheels / axles | complex axleboxes, dampers and brake calipers | correct wheel placement and spin; simplified suspension | Improved |
| Surface finish | satin silver-white with subtle panel variation | generated paint/roughness maps and clearcoat; body still reads bright white at low sun | Partial |

## Honest verdict

The v1.3 model is a **real geometry rebuild**, not a livery swap: the front is generated from a new shell, the canopy is cut from that shell, the waist band is a continuous ribbon, the axles are correctly placed and the free camera can now inspect the result at close range.

It is **not yet a convincing replica** of the reference. The largest remaining gaps are the cab side window, the nose wedge proportion and the roof/bogie detail. The next exterior pass should replace the current cab canopy with an explicit lofted windshield and side-window frame, then rebuild the bogie frames and roof fairings from the same reference. That work is deliberately left for the next iteration rather than hidden behind more paint.

## Reproduce

```bash
npm run dev
# start a journey, press 6 for FREE, then F for the lead-car focus
```

The free camera orbits the lead car; the full train is available by pressing `F` again. This is a game feature, not a documentation-only camera hack.
