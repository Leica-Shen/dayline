# Changelog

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
