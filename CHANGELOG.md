# Changelog

## [1.5.0] — 2026-11-29

### Cab glazing and nose
- Rebuilt the lead car's upper nose and cab side glazing as **body/glass triangles of the actual shell**, replacing the separate overlay surfaces. This removes the white hole, floating black panels and camera-facing z-fighting.
- Replaced the mirror-like canopy material that reflected the low sun into a white oval; the glazing is now rough dark glass.
- Lengthened and lowered the CR400AF nose, extended the curved cab window band into the nose and added a thin silver sill/top trim.
- Removed the obsolete floating windscreen/porthole/visor overlays.

### Sky
- Replaced the ineffective authored cloud map with a projected procedural FBM cumulus deck and high cirrus; the deck is visible at normal horizon-facing views, has sun-facing highlights and shadowed bases, and no equirectangular seam.
- Removed the unused cloud texture fetch and shader uniform.

### Verification
- `npm test` passes physics, branch routing and invitation config checks.
- `npm run build` passes.
- Headless chase: 60.3 fps at 1440×900 with the new cloud shader.
- New four-angle frozen-camera/free-look study and real-photograph comparison generated at `docs/images/`.
- Remaining gaps documented: polygonal glazing split boundary, nose wedge, A-pillar/frame, roof equipment and bogie detail; water reflection is still nearest-surface only.

## [1.4.0] — 2026-11-29

### Invitation and controls
- Replaced the old `1232026` gift code with the invitation code `2026456`.
- Redeeming the invitation persists `dayline.invite=1` and starts every subsequent journey at the selected train's design maximum.
- Removed the old unbounded-speed state, `dayline.unbounded`, the `UNBOUNDED ∞` HUD mode and the old-code path.
- Renamed the UI from 礼品码 to 邀请码 throughout the title, pause and help surfaces.

### Water and camera defects
- Moved lake sheets onto the carved terrain rim instead of a fixed 0.9-radius ellipse, removing the exposed dry ring.
- Added real vertex wave relief and denser lake/river meshes so the surface is no longer a perfectly flat silhouette.
- Added a planar reflection render target for the nearest water surface, with a mirror camera and above-water clipping; distant water keeps the lighter sky-only material.
- Added a free-camera shell collision guard that pushes the camera out of carriages; body materials are now double-sided as a fallback.
- Added a config regression test for the invitation code.

### Verification
- `npm test` passes physics, branch routing and invitation config checks.
- `npm run build` passes.
- Headless UI test: old code rejected; `2026456` accepted; invitation persisted; a fresh journey starts at 350 km/h (CR400AF).
- Water reflection/performance smoke test runs at 60 fps in headless Chrome at the lake viaduct.

## [1.3.0] — 2026-11-29

### Train exterior rebuild
- Replaced the CR400AF shell with a parametric profile that continues into a rounded multi-ring nose tip.
- Added a conformal dark canopy derived from the front shell instead of a flat oval visor.
- Replaced segmented livery boxes with continuous red/gold side ribbons; added a nose slash, silver paint and darker roof/skirting.
- Reduced roof equipment height, added grilles and corrected the headlamp positions/glare.
- Corrected the axle and wheel coordinate frame; wheels and brake discs now sit on the rails and spin independently.
- Added roof antennae, cable ducts, pantograph detail, car-end gangways and skirt/gasket trim.
- **Known gap:** a convincing conformal cab side window and a reference-accurate nose wedge are still not done. This is recorded in `docs/TRAIN_STUDY.md`.

### Free camera and comparison
- `F` toggles free-camera focus between the whole train and the lead car.
- Captured four free-camera angles for the train study.
- Added an actual CR400AF reference photograph (CC BY-SA 4.0), a comparison sheet and a point-by-point analysis.
- Added `docs/TRAIN_STUDY.md` and `docs/references/README.md`.

### Verification
- `npm test` passes physics + branch routing assertions.
- `npm run build` passes.
- Headless page/camera smoke test passes; audio starts; no page errors.

## [1.2.0] — 2026-11-29

### Drivable branch lines
- The 白川会让所 and 瑠璃湖会让 right-hand loops are taken by **C**; 雾杉侧线 is taken by **A**. **B** remains the mainline.
- Every car samples the branch offset and derives its tangent from the offset path, so the set follows the turnout instead of sliding.
- Branch approach warning in the HUD; lane changes are locked while a branch is active.
- 160 km/h branch governor with a `LIMIT 160 · SIDE` HUD state; the limit releases after the trailing car exits.
- Chase, cinema, cab and passenger cameras follow the branch; the chase look-ahead is clamped to the far turnout.
- Generated 160 km/h boards, switch stands, point targets, turnout plates and halt nameboards.
- Physical rail/catenary/halt geometry merged by material to control draw calls.
- Branch routing smoke test added to `npm test`; branch-limit assertions exercise the physics governor.

### Fixes and polish
- Fixed the axle/brake-disc coordinate frame so all wheels sit on the rails.
- Added the dark nose mask and reduced windscreen glare.
- Corrected the camera-mode toast stacking and kept the cinema frame clean.

## [1.1.0] — 2026-11-29

A visual and camera pass focused on the things a passenger actually notices:
the view out of the window, the light on the train, the railway around it,
and the sound of the journey.

### Cameras and interiors
- Six-camera director: chase, cab, passenger window, lineside, cinema and free orbit.
- `C` cycles; `1`–`6` select directly; a HUD view dock mirrors the active camera.
- Cab interior with a glazed windscreen, console, live speed display, task lighting and crew seats.
- Passenger interior with seats, linen headrest covers, tray tables, reading lights and a framed window view.
- Exterior train shell is hidden while an interior camera is active; interior geometry is aligned to the selected car.
- Cinema letterboxing, HUD suppression, cut flash and a pointer-driven free camera.

### World and light
- HDR post stack: EffectComposer, UnrealBloom, SMAA, OutputPass and a custom filmic grade.
- Darker, lower dusk key light, stronger aerial perspective, refined far-range silhouettes.
- Authored aggregate ballast texture and finer track-bed UVs.
- Alpha-card broadleaf, birch and conifer foliage with painted canopies, denser grass and more tree cover.
- Three scenic passing loops with ballast, rails, sleepers, catenary, halt platforms, lamps, nameplates and signals.

### Trains
- Six-car formations for all four sets.
- Corrected wheel/axle coordinate frames; separately spinning wheels and brake discs.
- Revised nose mask, reduced windscreen glare, window sheen, panel seams and generated number plates.
- Higher-detail roof equipment, pantograph, gangways, doors and window mullions.

### Sound
- Convolution reverb and master compression.
- Rail-joint clacks scheduled by distance travelled.
- Traction-inverter harmonic layer and brake squeal.
- Cabin/exterior space filter and reverb send driven by the active camera.

### Performance and robustness
- Adaptive device pixel ratio and shadow-map resolution for mobile and small screens.
- Paused/overlay rendering throttled to 30 fps while keeping the frozen scene available.
- Branch geometry merged by material to cut draw calls.
- Desktop camera/audio/pause regression and a 390 × 844 touch-layout smoke test.

### Documentation
- README, visual atlas and release screenshots updated for the new cameras, interiors, loops and stock.
- Version bumped to `1.1.0`.
