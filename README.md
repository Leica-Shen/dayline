# DAYLINE · 昼行

`v1.5.0` · six cameras · shell-cut cab glazing · procedural cloud sky

> 一列永不抵达的火车，穿过漫长的白昼。  
> A quiet railway through the long light.

[![DAYLINE home screen](docs/images/home.jpg)](docs/images/home.jpg)

**DAYLINE（昼行）** is a small railway journey that runs in the browser. It is built with Three.js and procedural geometry: no imported 3D models. The runtime has no third-party art assets beyond the bundled OFL display font; every runtime texture is authored in code or generated locally, and nothing is fetched at runtime. The documentation includes one attributed CC BY-SA reference photograph for the train study. The route is infinite, the light is always late afternoon, and the only thing you have to do is decide how fast to go, where to look and which line to take.

**v1.5.0** rebuilds the CR400AF cab glazing as part of the actual shell, lengthens and lowers the nose, removes the white specular “hole”, and adds a procedural FBM cloud deck. It keeps the invitation max-speed start, free-camera shell guard, nearest-water planar reflection, the v1.2 drivable passing loops and the v1.1 interiors/HDR/audio stack.

- **Genre**: endless, contemplative train driving / toy
- **Stack**: Three.js `0.187`, Vite `7`, vanilla ES modules, procedural Web Audio
- **View**: chase, cab, passenger window, lineside, cinema and free orbit
- **Route**: analytic, deterministic, infinite; three parallel running lines, scheduled crossovers, and three **drivable** passing loops / sidings
- **World**: 10 station architectures, 15 bridge types, 10 biomes, forests, meadows, lakes, rivers, fjords, branch loops and a far mountain ring
- **Rendering**: HDR composer with bloom, SMAA, filmic output and a custom grade; PMREM environment lighting; 4096 shadow map on desktop; procedural cloud deck; nearest-water planar reflection
- **Stock**: four six-car high-speed sets with a v1.5 CR400AF shell whose cab glazing is cut from the body surface; spinning axles, bogies, pantographs, cab screens, interior lighting and generated livery/nameplate textures; free-camera collision keeps the shell from turning into a one-sided plane
- **Invitation code**: `2026456` — every journey starts at the train's design maximum (the old `1232026` code is retired)
- **Recommended**: a recent desktop Chrome or Safari with WebGL 2

![A train running through the long light](docs/images/journey.jpg)

## What is new in 1.5

- **Cab glazing as shell geometry** — the lead shell is split into body and dark-glass triangles. The upper nose windscreen and curved cab side glazing are the actual body surface, not a floating visor. This removes the white hole, the flat-card read and the z-fighting.
- **The white oval was a specular highlight** — the old near-mirror canopy reflected the low sun into a white oval that looked like an opening. The glass now uses rough dark glazing, and the nose is longer/lower with a continuous cab window band and a silver sill/top trim.
- **Procedural cloud deck** — the old authored cloud map was effectively invisible at horizon-facing angles. The sky now builds a projected FBM cumulus deck plus high cirrus, with sun-facing light and shadow; the cloud texture seam is gone.
- **Water/reflection retained** — the terrain-fitted lake edge, vertex waves and nearest-water planar reflection remain, now verified under the new cloud sky.
- **Library research** — checked the local Library archive; found a BSD-3 water-reflection reference (theory only) and no additional train model/photograph. Details: [docs/LIBRARY_RESEARCH.md](docs/LIBRARY_RESEARCH.md).
- **New real-photograph comparison** — the CR400AF study has been regenerated after the glazing/nose change. It still records the remaining nose, A-pillar, roof and bogie gaps honestly.
- **Still intermediate** — the body/glass split boundary is mildly polygonal, the nose is still rounder than the reference, and water reflection covers only the nearest surface. These limits are documented rather than hidden.

### Train exterior study

![CR400AF reference and in-game comparison](docs/images/train-reference-comparison.jpg)

The train is still a procedural approximation, but the v1.5 study puts it beside an actual CR400AF-1008 photograph and records what matches and what does not. See [docs/TRAIN_STUDY.md](docs/TRAIN_STUDY.md) for the four-angle free-camera sheet, method, reference licence and a point-by-point table. The reference is documentation-only: it is never loaded by the game.

### Cloud and water study

![Procedural dusk cloud deck](docs/images/sky-study.jpg)

![Bridge reflection under the new cloud deck](docs/images/water-study.jpg)

The cloud deck is procedural, not a sky photograph. The water is still a nearest-surface planar reflection, not full SSR/refraction; both limits are intentional for this pass and visible in the images.

## Run it locally

```bash
git clone https://github.com/Leica-Shen/dayline.git
cd dayline
npm install
npm run dev
```

Open <http://127.0.0.1:5190>.

```bash
npm run build    # production build in dist/
npm run preview  # preview the production build
npm test         # longitudinal physics, branch routing and invitation config tests
```

The repository is also intended to run without a backend. Progress is kept in `localStorage`; nothing is sent anywhere.

## Controls

| Input | Action |
| --- | --- |
| `W` / `↑` | Apply traction |
| `S` / `↓` | Service brake |
| `Space` | Emergency brake |
| `A` / `←` | Request the left line at the next crossover |
| `D` / `→` | Request the right line at the next crossover |
| `C` | Cycle camera: chase → cab → passenger → lineside → cinema → free |
| `1`–`6` | Jump directly to a camera |
| drag / wheel | Orbit / zoom in the free camera |
| `F` | In FREE camera: toggle lead-car / whole-train focus |
| `M` | Open the line map |
| `L` | Open the travel journal |
| `H` | Sound the horn |
| `G` | Open the invitation-code dialog |
| `Esc` | Pause / close the top panel |
| `Enter` | Begin the journey from the title screen |

On a phone or tablet the same actions are available as touch controls. Lane changes are always **scheduled**, never instantaneous: the switch sign at the bottom right tells you which line is next. At a passing loop, the **A/C** line is the branch and **B** remains the mainline; the HUD warns you before the throat and locks the lane selector while the train is in the loop.

## The invitation code

The title screen and the pause menu both have an **邀请码 / Invite** drawer.

```text
2026456
```

Redeeming it once stores `dayline.invite=1`. Every new journey then starts at the selected train's design maximum (350 km/h for the CR400AF, 320 km/h for the other sets). The normal governor remains in force: this is a fast start, not an unbounded-speed mode.

The previous code `1232026`, the old `dayline.unbounded` state and the `UNBOUNDED ∞` HUD mode have been removed. Entering the old code now returns an error.

## What is in the box

### A railway, not a road

The centreline is defined analytically as a function of distance `z`: a sum of low-frequency curves, with terrain, water and stations derived from the same deterministic seed (`WORLD_SEED = 1867`). There is no finite map to run out of. The three running lines (`A / B / C`) are fixed offsets from that centreline, and crossovers appear every 420 m. Requesting a line stores the request until the next interlocking, then animates the train across with a short, speed-dependent transition.

The world around the line is streamed in chunks. A far ring of folded, haze-tinted terrain stays beyond the playable chunks, and additional ridge lines rise with distance so the horizon does not end abruptly.

### Landscape

- **Terrain**: domain-warped value noise and ridged noise, carved around lakes, rivers and fjord inlets, with a flattened rail corridor and embankments.
- **Fields**: patchwork colours, hedgerows and farm tracks woven into the meadow biome.
- **Vegetation**: instanced conifers, broadleaf trees, birches, grass, flowers and rocks; density and species mix follow biome, slope and moisture.
- **Water**: lake, river and fjord surfaces with a small custom shader for depth tint, fresnel and sun glitter.
- **Sky**: a custom dusk gradient with an authored cloud texture, a restrained sun glow, PMREM environment lighting, aerial perspective and time-of-day transitions.
- **Light**: a low, warm sun, soft shadow map, ACES tone mapping, local fog and cool shadow fill. The three presets are **晨光 / 正午 / 暮色**.

### Camera director

![The cab view](docs/images/cab.jpg)

The game has six views, all built from the same deterministic route and train state:

| # | View | Character |
| --- | --- | --- |
| 1 | 追车 / CHASE | the original third-person framing, with speed-dependent pull-back and a softened hand-held drift |
| 2 | 驾驶室 / CAB | eye-level in the leading car, looking through the windscreen; the exterior shell is swapped for a furnished cab with a live speed display |
| 3 | 车窗 / WINDOW | seated in the second car, looking diagonally across the window frame and the passing landscape |
| 4 | 线旁 / LINESIDE | a fixed trackside camera that cuts to a new anchor ahead of the train, preferring the next bridge if one is close |
| 5 | 电影 / CINEMA | a long, low side-on composition with HUD letterboxing and no game clutter |
| 6 | 自由 / FREE | a damped orbit camera; drag to look, use the wheel to change distance |

The view dock keeps the six setups one click away. Interior and cinematic views hide the mission HUD; the top camera, mute and pause controls remain available. The passenger view is deliberately a *window* view rather than a cockpit: a seat back, tray, reading light and window frame remain in the foreground.

| Passenger window | Cinema |
| --- | --- |
| ![Passenger window view](docs/images/passenger.jpg) | ![Cinema view](docs/images/cinema.jpg) |

### Passing loops and sidings

Three full loop tracks — 白川会让所, 雾杉侧线 and 瑠璃湖会让 — diverge from the running lines for roughly 650–800 m. Each has its own ballast formation, rails and sleepers, a small timber halt, a lamp, a nameboard, signals and a simplified catenary run. They are placed in terrain gaps selected against the bridge and station sequence, so they never float over a river or cut a platform.

The loops are **drivable branch infrastructure**. Route selection is by running line at the preceding crossover:

- **C line** → the right-hand loops (白川会让所, 瑠璃湖会让)
- **A line** → the left-hand siding (雾杉侧线)
- **B line** → stays on the mainline

The HUD shows a branch approach warning around 1 km out and then the live branch state. Entering a loop clamps the traction governor to **160 km/h**, locks lane changes until the trailing car clears the turnout, and makes the chase, cinema, cab and passenger cameras follow the curve. The train returns to the selected running line at the far turnout; the limit and lane controls release automatically.

| Passing loop | On the branch |
| --- | --- |
| ![A passing loop with its halt](docs/images/branch.jpg) | ![The train running through a passing loop](docs/images/branch-drive.jpg) |

### Stations

Ten station architectures are rendered procedurally and placed along the line. They range from a minimal coast halt and a red-brick gate to a glass cross, a Victorian shed, a white wave, a timber halt, a garden under glass, a stone arch and a prism hall. Each has its own platform furniture, canopy, signage and small crowd. The full visual atlas is in [docs/ATLAS.md](docs/ATLAS.md).

| # | Type | Reference mood |
| --- | --- | --- |
| 01 | 海岸极简 / COASTLINE | northern coastal halt |
| 02 | 飞翼大屋面 / THE WING | Beijing South, Shanghai Hongqiao |
| 03 | 红砖之门 / THE GATE | Tokyo Station Marunouchi |
| 04 | 玻璃十字 / GLASS CROSS | Berlin Hauptbahnhof |
| 05 | 维多利亚拱棚 / THE SHED | London St Pancras |
| 06 | 白色波浪 / THE WAVE | Liège-Guillemins |
| 07 | 山间木构 / TIMBER HALT | Alpine timber stations |
| 08 | 温室花园 / THE GARDEN | Madrid Atocha |
| 09 | 石拱驿 / STONE ARCH | southern European stone stations |
| 10 | 棱镜大殿 / THE PRISM | Kyoto Station, Suzhou Station |

### Bridges

Fifteen bridge builders cover plate girders, Warren and Pratt trusses, stone and concrete arches, tied arches, cable-stayed and suspension spans, extradosed and cantilever structures, arched viaducts, tall piers, basket-handle arches and a covered timber bridge. They appear in sequence across the infinite line; the first bridge on the title screen is the through-arch.

| # | Type | Reference mood |
| --- | --- | --- |
| 01 | 下承式钢拱桥 / THROUGH ARCH | Sydney Harbour Bridge |
| 02 | 石拱高架桥 / STONE ARCH | Pont du Gard, Göltzsch Viaduct |
| 03 | 钢板梁桥 / PLATE GIRDER | German railway standard girders |
| 04 | 华伦桁架桥 / WARREN TRUSS | Japanese Shinkansen steel trusses |
| 05 | 普拉特桁架桥 / PRATT TRUSS | British railway trusses |
| 06 | 混凝土拱桥 / CONCRETE ARCH | high-speed rail concrete arches |
| 07 | 系杆拱桥 / TIED ARCH | Nanjing Dashengguan Yangtze River Bridge |
| 08 | 斜拉桥 / CABLE STAYED | Millau Viaduct, Øresund Bridge |
| 09 | 悬索桥 / SUSPENSION | Akashi Kaikyō, Tsing Ma Bridge |
| 10 | 矮塔斜拉桥 / EXTRADOSED | Japanese extradosed rail bridges |
| 11 | 拱形高架桥 / ARCHED VIADUCT | Landwasser Viaduct |
| 12 | 高墩连续梁桥 / TALL PIERS | Glenfinnan Viaduct |
| 13 | 悬臂桁架桥 / CANTILEVER | Forth Bridge |
| 14 | 提篮拱桥 / BASKET ARCH | basket-handle railway arches |
| 15 | 木构廊桥 / TIMBER COVER | Kintai Bridge, covered bridges |

### Trains

![CR400AF reference comparison](docs/images/train-reference-comparison.jpg)

Four procedurally modelled high-speed train sets can be selected on the title screen. Each set is now a six-car formation with separately spinning axle assemblies:

- **复兴号 CR400AF** — China / white body, red-and-gold waistline
- **希望号 N700S** — Japan / long aerodynamic nose, blue stripe
- **城际快车 ICE 3** — Germany / white body, red band
- **东岸风 Class 800** — United Kingdom / white body, dark blue doors and yellow front

They differ in mass, power, drag area, design speed and nose profile. Changing the train also changes the physics, not only the livery. The train geometry (body shells, nose, continuous window band, doors, bogies, wheels, disc brakes, roof equipment, pantograph, gangways and interior stage) is built from primitives and custom vertices at runtime. The v1.5 CR400AF shell is generated from a parametric nose profile with a rounded tip; the upper nose and cab side glazing are split out of the actual shell surface, so the dark windscreen and white body cannot separate or z-fight. The free-camera lead focus (`F`) is the intended way to inspect these details. The body uses generated paint, panel-seam and roughness maps; the nameplate is a generated texture.

Two views use a separately modelled interior: a dark cab with a glazed windscreen, console, live speed screen, wipers and task lights; and a passenger saloon with seats, tray tables, reading lights and a large side window. The camera is placed inside the car, and the exterior train is hidden only while that view is active.

### Sound

All audio is synthesised with the Web Audio API: a low wind bed, rail rumble and rail-joint clacks that follow distance travelled, traction-inverter whine, an ambient pad, horn, station chime, switch clunk and UI clicks. A small convolution reverb and a master compressor glue the layers together; the cab and passenger views apply a darker space filter and more reverb. There are no audio files. Audio starts after the first user gesture and can be muted; the preference is persisted.

## Physics model

The driving model is a simplified longitudinal simulation, not a multibody train simulator. It includes:

- trapezoidal tractive-effort curve, limited by installed power;
- aerodynamic drag proportional to `v²` through a train-specific drag area;
- Davis-style rolling resistance;
- grade force from the analytic route gradient;
- curve resistance from route curvature;
- service and emergency braking with speed-dependent force;
- inertia from the train mass, with throttle and brake actuator lag;
- a design-speed governor; the invitation code only sets the initial speed to that design maximum.

The HUD exposes speed, target limit, throttle and brake percentages, and the current traction/drag force. The physics runs deterministically at a fixed-ish time step with a hard `MAX_FRAME_DT` clamp. Lateral derailment and coupler dynamics are intentionally out of scope.

## Interface

- A minimal title screen built around a live 3D scene: the selected train crossing a lake viaduct, with animated type, staged reveals, train selection, time-of-day picker and an inviting departure button.
- A heads-up display with the next station, live route progress, speed and forces, line selector and current crossover distance.
- A hand-drawn-feeling local map in the top-right corner and a full line map with stations, water, bridges and contour texture.
- Radio-style dispatches for bridges, regions and departures.
- A travel journal that collects station letters and line notes; unread letters leave a small mark.
- A six-view camera dock with direct selection, a cut flash between setups, cinema letterboxing and immersive HUD hiding for interior and cinematic views.
- Pause, invitation-code and about panels, plus a full mobile layout with touch controls.

The interface is deliberately quiet: warm paper, ink green, a signal orange accent, generous whitespace, and an editorial serif for display. The fonts are bundled locally (Instrument Serif, OFL). No icon fonts or CDNs are used.

## Project structure

```text
index.html                  shell, loading screen, title, HUD and panels
src/core/                   config, seeded noise, geometry accumulation, narrative
src/world/path.js           analytic infinite route, stations, bridges, switches
src/world/terrain.js        streamed terrain chunks, biomes, water carving, far ring
src/world/vegetation.js     instanced trees, grass, flowers and rocks
src/world/track.js          three running lines, ballast, catenary, crossovers
src/world/branch.js         passing loops, halt platforms, signals and catenary
src/world/station.js        10 procedural station architectures
src/world/bridge.js         15 procedural bridge architectures
src/world/environment.js    sky, sun, fog, water shader, clouds, lighting presets
src/game/trainModel.js      four six-car procedural train models; v1.5 CR400AF split shell/glazing
src/game/trainTextures.js   generated train paint, roughness and nameplate textures
src/game/interior.js        cab and passenger interior stages
src/game/post.js            HDR composer, bloom, SMAA and filmic grade
src/game/physics.js         longitudinal train dynamics
src/game/camera.js          six-camera director and transitions
src/game/audio.js           layered procedural Web Audio soundscape
src/game/game.js            boot, world streaming, journey state, input, invites
src/ui/ui.js                title, HUD, drawers, modals, journal, touch UI
src/ui/minimap.js           local and expanded maps
src/styles.css              the complete visual system and responsive layout
scripts/test-physics.mjs    deterministic physics smoke test
docs/                       research, atlases, train/sky/water studies and screenshots
```

## Changelog

See [CHANGELOG.md](CHANGELOG.md) for the v1.5.0 notes and the list of systems touched.

## Research and references

The visual research board, source links and design notes are in [docs/RESEARCH.md](docs/RESEARCH.md); the local Library audit is in [docs/LIBRARY_RESEARCH.md](docs/LIBRARY_RESEARCH.md). The study was deliberately broad: 10+ station buildings, 15+ bridge types, four high-speed train families, and several alpine/coastal landscape references, all reviewed as image prompts before the models were built. The runtime ships no external reference image. The documentation includes one CC BY-SA photograph for the v1.5 train comparison; attribution and licence are in [`docs/references/README.md`](docs/references/README.md).

A few works were particularly useful as product and technology references:

- [Slow Roads](https://slowroads.io/) and the [web.dev case study](https://web.dev/case-studies/slow-roads) — the calm, endless-driving mood and the value of a small, coherent world.
- [Ravine Branch](https://sumedh.info/projects/ravine-branch) — a lovely example of a browser-based train world with a strong art direction.
- [Three.js](https://threejs.org/) — renderer, instancing, PMREM and post-processing vocabulary.
- [dimartarmizi/threejs-procedural-terrain](https://github.com/dimartarmizi/threejs-procedural-terrain) and [zyfou/ProceduralTerrains](https://github.com/zyfou/ProceduralTerrains) — practical references for chunked procedural landscapes.

## Notes and limits

- The look is **stylised realism**, not a photoreal reconstruction. Silhouettes, proportions and material moods are inspired by real stations, bridges and trains; the meshes are original procedural approximations. The v1.5 train pass is documented against a real photograph; it is an intermediate rebuild, not a replica. The v1.2 loops and v1.1 HDR post stack, generated surface maps and denser foliage cards remain, but the result is still an authored game world rather than a survey-grade model.
- Only longitudinal dynamics are simulated. The train does not derail, and switches are scheduled by interlocking rather than free steering. The three passing loops are drivable through lane selection, but they are not a free-form track graph: branch choice is made by the A/B/C running line at the preceding crossover and the branch is automatically clamped to a 160 km/h governor.
- The world is deterministic within a session. The seed is fixed so that a given journey has a repeatable landscape; progress and unlocks are stored in `localStorage`.
- The title and in-game train names/liveries are used descriptively. All third-party marks remain with their owners. This project is not affiliated with any railway operator.

## Credits

Design and code: **Leica Shen**, 2026.

Built with [Three.js](https://threejs.org/) (MIT) and [Vite](https://vite.dev/) (MIT). Display type: **Instrument Serif** by Rodrigo Fuenzalida / Instrument, licensed under the SIL Open Font License; the license is included at [`public/fonts/OFL-InstrumentSerif.txt`](public/fonts/OFL-InstrumentSerif.txt). The title uses the system Songti SC / Noto Serif CJK stack for Chinese display.

See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for the full list.

## License

The source code and the screenshots/atlases rendered from it are released under the [MIT License](LICENSE), except where noted. One CC BY-SA 4.0 reference photograph and its comparison derivative are included in `docs/references/` and `docs/images/`; those files remain under CC BY-SA 4.0. Attribution and licence details are in [docs/references/README.md](docs/references/README.md).
