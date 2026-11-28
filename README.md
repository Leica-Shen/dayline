# DAYLINE · 昼行

> 一列永不抵达的火车，穿过漫长的白昼。  
> A quiet railway through the long light.

[![DAYLINE home screen](docs/images/home.jpg)](docs/images/home.jpg)

**DAYLINE（昼行）** is a small, third-person railway journey that runs in the browser. It is built with Three.js and procedural geometry: no imported 3D models, no external textures, and no runtime network assets. The route is infinite, the light is always late afternoon, and the only thing you have to do is decide how fast to go and which line to take.

- **Genre**: endless, contemplative train driving / toy
- **Stack**: Three.js `0.187`, Vite `7`, vanilla ES modules, procedural Web Audio
- **View**: third-person chase, cinematic vista and close camera
- **Route**: analytic, deterministic, infinite; three parallel lines with scheduled crossovers
- **World**: 10 station architectures, 15 bridge types, 10 biomes, forests, meadows, lakes, rivers, fjords and a far mountain ring
- **Gift code**: `1232026` — unlocks unbounded speed
- **Recommended**: a recent desktop Chrome or Safari with WebGL 2

![A train running through the long light](docs/images/journey.jpg)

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
npm test         # deterministic longitudinal physics smoke test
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
| `C` | Change camera: chase / vista / close |
| `M` | Open the line map |
| `L` | Open the travel journal |
| `H` | Sound the horn |
| `G` | Open the gift-code dialog |
| `Esc` | Pause / close the top panel |
| `Enter` | Begin the journey from the title screen |

On a phone or tablet the same actions are available as touch controls. Lane changes are always **scheduled**, never instantaneous: the switch sign at the bottom right tells you which line is next.

## The gift code

The title screen and the pause menu both have a **礼品码 / Code** drawer.

```text
1232026
```

Entering it once unlocks **unlimited speed**: the governor and design-speed limiter are removed, the HUD changes to `UNBOUNDED ∞`, and the setting persists in `localStorage` under `dayline.unbounded`. It is intentionally part of the game, not a secret.

> With the standard trains, speed is deliberately governed at 300–360 km/h. Unbounded mode is a toy: the longitudinal model keeps producing force and drag, so the train will continue to accelerate until resistance balances it. It is not a claim about real rolling stock.

## What is in the box

### A railway, not a road

The centreline is defined analytically as a function of distance `z`: a sum of low-frequency curves, with terrain, water and stations derived from the same deterministic seed (`WORLD_SEED = 1867`). There is no finite map to run out of. The three running lines (`A / B / C`) are fixed offsets from that centreline, and crossovers appear every 420 m. Requesting a line stores the request until the next interlocking, then animates the train across with a short, speed-dependent transition.

The world around the line is streamed in chunks. A far ring of folded, haze-tinted terrain stays beyond the playable chunks, and additional ridge lines rise with distance so the horizon does not end abruptly.

### Landscape

- **Terrain**: domain-warped value noise and ridged noise, carved around lakes, rivers and fjord inlets, with a flattened rail corridor and embankments.
- **Fields**: patchwork colours, hedgerows and farm tracks woven into the meadow biome.
- **Vegetation**: instanced conifers, broadleaf trees, birches, grass, flowers and rocks; density and species mix follow biome, slope and moisture.
- **Water**: lake, river and fjord surfaces with a small custom shader for depth tint, fresnel and sun glitter.
- **Sky**: a custom gradient and procedural cloud layer, sun glow, PMREM environment lighting, aerial perspective and time-of-day transitions.
- **Light**: a low, warm sun, soft shadow map, ACES tone mapping, local fog and cool shadow fill. The three presets are **晨光 / 正午 / 暮色**.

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

Four stylised, procedurally modelled high-speed trains can be selected on the title screen:

- **复兴号 CR400AF** — China / white body, red-and-gold waistline
- **希望号 N700S** — Japan / long aerodynamic nose, blue stripe
- **城际快车 ICE 3** — Germany / white body, red band
- **东岸风 Class 800** — United Kingdom / white body, dark blue doors and yellow front

They differ in mass, power, drag area, design speed and nose profile. Changing the train also changes the physics, not only the livery. The train geometry (body shells, nose, windows, doors, bogies, pantograph) is built from primitives and custom vertices at runtime.

### Sound

All audio is synthesised with the Web Audio API: a low wind bed, rail rumble that follows speed, motor whine, an ambient pad, horn, station chime, switch clunk and UI clicks. There are no audio files. Audio starts after the first user gesture and can be muted; the preference is persisted.

## Physics model

The driving model is a simplified longitudinal simulation, not a multibody train simulator. It includes:

- trapezoidal tractive-effort curve, limited by installed power;
- aerodynamic drag proportional to `v²` through a train-specific drag area;
- Davis-style rolling resistance;
- grade force from the analytic route gradient;
- curve resistance from route curvature;
- service and emergency braking with speed-dependent force;
- inertia from the train mass, with throttle and brake actuator lag;
- a design-speed governor unless the gift code is active.

The HUD exposes speed, target limit, throttle and brake percentages, and the current traction/drag force. The physics runs deterministically at a fixed-ish time step with a hard `MAX_FRAME_DT` clamp. Lateral derailment and coupler dynamics are intentionally out of scope.

## Interface

- A minimal title screen built around a live 3D scene: the selected train crossing a lake viaduct, with animated type, staged reveals, train selection, time-of-day picker and an inviting departure button.
- A heads-up display with the next station, live route progress, speed and forces, line selector and current crossover distance.
- A hand-drawn-feeling local map in the top-right corner and a full line map with stations, water, bridges and contour texture.
- Radio-style dispatches for bridges, regions and departures.
- A travel journal that collects station letters and line notes; unread letters leave a small mark.
- Pause, gift-code and about panels, plus a full mobile layout with touch controls.

The interface is deliberately quiet: warm paper, ink green, a signal orange accent, generous whitespace, and an editorial serif for display. The fonts are bundled locally (Instrument Serif, OFL). No icon fonts or CDNs are used.

## Project structure

```text
index.html                  shell, loading screen, title, HUD and panels
src/core/                   config, seeded noise, geometry accumulation, narrative
src/world/path.js           analytic infinite route, stations, bridges, switches
src/world/terrain.js        streamed terrain chunks, biomes, water carving, far ring
src/world/vegetation.js     instanced trees, grass, flowers and rocks
src/world/track.js          three running lines, ballast, catenary, crossovers
src/world/station.js        10 procedural station architectures
src/world/bridge.js         15 procedural bridge architectures
src/world/environment.js    sky, sun, fog, water shader, clouds, lighting presets
src/game/trainModel.js      four procedural train models
src/game/physics.js         longitudinal train dynamics
src/game/camera.js          chase / vista / close cameras
src/game/audio.js           procedural Web Audio soundscape
src/game/game.js            boot, world streaming, journey state, input, gifts
src/ui/ui.js                title, HUD, drawers, modals, journal, touch UI
src/ui/minimap.js           local and expanded maps
src/styles.css              the complete visual system and responsive layout
scripts/test-physics.mjs    deterministic physics smoke test
docs/                       research, atlases and screenshots
```

## Research and references

The visual research board, source links and design notes are in [docs/RESEARCH.md](docs/RESEARCH.md). The study was deliberately broad: 10+ station buildings, 15+ bridge types, four high-speed train families, and several alpine/coastal landscape references, all reviewed as image prompts before the models were built. No external reference image is redistributed in this repository.

A few works were particularly useful as product and technology references:

- [Slow Roads](https://slowroads.io/) and the [web.dev case study](https://web.dev/case-studies/slow-roads) — the calm, endless-driving mood and the value of a small, coherent world.
- [Ravine Branch](https://sumedh.info/projects/ravine-branch) — a lovely example of a browser-based train world with a strong art direction.
- [Three.js](https://threejs.org/) — renderer, instancing, PMREM and post-processing vocabulary.
- [dimartarmizi/threejs-procedural-terrain](https://github.com/dimartarmizi/threejs-procedural-terrain) and [zyfou/ProceduralTerrains](https://github.com/zyfou/ProceduralTerrains) — practical references for chunked procedural landscapes.

## Notes and limits

- The look is **stylised realism**, not a photoreal reconstruction. Silhouettes, proportions and material moods are inspired by real stations, bridges and trains; the meshes are original procedural approximations.
- Only longitudinal dynamics are simulated. The train does not derail, and switches are scheduled by interlocking rather than free steering.
- The world is deterministic within a session. The seed is fixed so that a given journey has a repeatable landscape; progress and unlocks are stored in `localStorage`.
- The title and in-game train names/liveries are used descriptively. All third-party marks remain with their owners. This project is not affiliated with any railway operator.

## Credits

Design and code: **Leica Shen**, 2026.

Built with [Three.js](https://threejs.org/) (MIT) and [Vite](https://vite.dev/) (MIT). Display type: **Instrument Serif** by Rodrigo Fuenzalida / Instrument, licensed under the SIL Open Font License; the license is included at [`public/fonts/OFL-InstrumentSerif.txt`](public/fonts/OFL-InstrumentSerif.txt). The title uses the system Songti SC / Noto Serif CJK stack for Chinese display.

See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for the full list.

## License

The source code and the screenshots/atlases rendered from it are released under the [MIT License](LICENSE). External reference images are **not** included and remain under their respective licenses; see [docs/RESEARCH.md](docs/RESEARCH.md).
