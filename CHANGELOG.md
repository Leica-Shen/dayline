# Changelog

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
