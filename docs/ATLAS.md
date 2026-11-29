# Visual atlas

These are in-engine renders of DAYLINE's procedural content, captured from controlled camera positions. They are not concept art or imported assets. All images are covered by the repository's MIT license.

The camera, interior, branch and train studies below were captured for **v1.5.0**. The station and bridge atlases were captured before the v1.1 material pass; their geometry is still the geometry built by the current station and bridge managers.

All images in this atlas are engine renders or diagrams made by the project and are MIT-licensed, **except** `train-reference-comparison.jpg`, which is a derivative of a CC BY-SA 4.0 photograph and carries that licence. Attribution is in [`references/README.md`](references/README.md).

## Camera director and interiors

| Chase | Cab |
| --- | --- |
| ![The chase camera](images/journey.jpg) | ![The modelled cab](images/cab.jpg) |

| Passenger window | Cinema |
| --- | --- |
| ![The passenger window](images/passenger.jpg) | ![The cinematic camera](images/cinema.jpg) |

The six cameras share the same route state. The cab and passenger stages are separate interior scenes, aligned to the selected car and hidden when an exterior view is active. The cinema view applies letterbox bars and suppresses the mission HUD, leaving only the camera dock and top-level escape controls.

## Passing loops and sidings

![The train running through a passing loop](images/branch.jpg)

Three loop tracks are laid in clear gaps between the bridge and station sequence: 白川会让所 (right-hand loop, around 1.3 km), 雾杉侧线 (left-hand siding, around 7.9 km) and 瑠璃湖会让 (right-hand loop, around 10.3 km). Each has an independent ballast prism, rails, sleepers, contact wire, signals, a generated 160 km/h board, a switch stand and a small timber halt.

The branch is drivable. The **C** line routes through the right-hand loops and the **A** line through the left-hand siding; **B** stays on the mainline. At the preceding crossover the player selects the running line, the HUD shows the branch distance, and the game locks lane changes on the loop until the last car clears. The governor is clamped to **160 km/h** while a branch is active; the train's cars all sample the branch offset, and the exterior/interior cameras follow the resulting tangent.

## Branch running

![The chase camera following the train through the loop](images/branch-drive.jpg)

The chase camera tracks the branch offset and is limited to the branch's forward extent so it does not look past the far turnout while the train is still curving. The HUD shows `LIMIT 160 · SIDE`, the branch code and the name of the loop.

## Train exterior rebuild and reference study

![CR400AF reference and in-game comparison](images/train-reference-comparison.jpg)

The v1.5 pass rebuilds the cab glazing as body/glass triangles of the actual shell, lengthens and lowers the nose, and removes the white specular oval. It also keeps **free-camera lead focus** (`F`), so the train can be inspected from the nose, side, low three-quarter and chin without changing the game camera code.

![Four free-camera angles of the train](images/train-free-study.jpg)

This is deliberately a comparison, not a victory sheet. The in-game car now has a continuous curved side window and a shell-cut windscreen, but still differs from the reference in nose wedge, A-pillar/frame, roof equipment and bogie detail. The full method, licence and point-by-point table are in [TRAIN_STUDY.md](TRAIN_STUDY.md); the Library audit is in [LIBRARY_RESEARCH.md](LIBRARY_RESEARCH.md).

## Clouds and water (v1.5)

![Procedural cloud deck](images/sky-study.jpg)

The cloud deck is now built from projected FBM cumulus and cirrus fields instead of the invisible authored map. It has sun-facing highlights, shadowed bases, and no equirectangular seam.

## Water and camera corrections (v1.5)

![Lake with planar reflection](images/water-study.jpg)

The lake edge now sits at the carved terrain rim instead of leaving a dry ring, the surface carries real vertex wave relief, and the nearest water body receives a planar reflection. The reflection is intentionally a single-buffer approximation: it is not a full SSR/refraction pipeline, and only the nearest surface is reflected. The new cloud deck is visible above it. The free camera also has a shell-collision guard, so orbiting into a train no longer exposes the inside of a one-sided card.

## Ten station architectures

![Ten station types rendered in the engine](images/atlas-stations.jpg)

| # | Type | English | Structural gesture |
| --- | --- | --- | --- |
| 01 | 海岸极简 | COASTLINE | low horizontal roof, open horizon, thin columns |
| 02 | 飞翼大屋面 | THE WING | one deep, sweeping canopy and a glass wall |
| 03 | 红砖之门 | THE GATE | brick mass, twin domes, a city-facing gate |
| 04 | 玻璃十字 | GLASS CROSS | stacked glass volumes on a cross plan |
| 05 | 维多利亚拱棚 | THE SHED | long arched train shed with brick flanks |
| 06 | 白色波浪 | THE WAVE | thin white shell over an open platform |
| 07 | 山间木构 | TIMBER HALT | timber columns and a deep alpine roof |
| 08 | 温室花园 | THE GARDEN | glasshouse volume with planting |
| 09 | 石拱驿 | STONE ARCH | masonry arches and a heavy, old silhouette |
| 10 | 棱镜大殿 | THE PRISM | large prismatic hall with linear light slots |

## Fifteen bridge families

![Fifteen bridge types rendered in the engine](images/atlas-bridges.jpg)

The atlas was captured at the first water crossing by swapping the bridge type at the same site. This keeps the landscape constant so the structural silhouettes can be compared. In the game, the type is selected from the local geography and the deterministic route sequence.

| # | Type | English | Silhouette |
| --- | --- | --- | --- |
| 01 | 下承式钢拱桥 | THROUGH ARCH | paired golden ribs over a deck; the train runs inside the arch |
| 02 | 石拱高架桥 | STONE ARCH | repeated masonry arches and warm stone |
| 03 | 钢板梁桥 | PLATE GIRDER | deep, quiet steel edge on slender piers |
| 04 | 华伦桁架桥 | WARREN TRUSS | zig-zag diagonals in a light steel cage |
| 05 | 普拉特桁架桥 | PRATT TRUSS | verticals and diagonals; Victorian railway rhythm |
| 06 | 混凝土拱桥 | CONCRETE ARCH | one smooth, thin concrete span |
| 07 | 系杆拱桥 | TIED ARCH | white arch tied at deck level |
| 08 | 斜拉桥 | CABLE STAYED | single mast and a fan of cables |
| 09 | 悬索桥 | SUSPENSION | two towers, a main catenary and hangers |
| 10 | 矮塔斜拉桥 | EXTRADOSED | low pylons and short cable fans |
| 11 | 拱形高架桥 | ARCHED VIADUCT | a curved viaduct with repeated arches |
| 12 | 高墩连续梁桥 | TALL PIERS | very tall piers under a continuous beam |
| 13 | 悬臂桁架桥 | CANTILEVER | paired cantilever towers and red steel |
| 14 | 提篮拱桥 | BASKET ARCH | two inclined ribs leaning together |
| 15 | 木构廊桥 | TIMBER COVER | timber arches and a roofed gallery |

## Interface and atmosphere

| Title screen | Journey |
| --- | --- |
| ![Title screen](images/home.jpg) | ![Journey](images/journey.jpg) |

| Bridge | Map |
| --- | --- |
| ![Through-arch bridge](images/bridge.jpg) | ![Expanded line map](images/map.jpg) |

| Travel journal | Train selection |
| --- | --- |
| ![Travel journal](images/letters.jpg) | ![Train selection](images/trains.jpg) |

The interface uses a warm paper ground, ink green, a single signal orange and a restrained gold. Display type is Instrument Serif (OFL); body and Chinese text use system serif/sans stacks. The HUD is intentionally sparse: next station, physical state, line state and a map. Everything else is available in the journal or pause menu.

## Responsive views

| Portrait title screen | Landscape journey |
| --- | --- |
| ![Portrait title screen](images/mobile-home.jpg) | ![Landscape journey](images/mobile-landscape.jpg) |

The portrait layout moves the map under the top bar, keeps next-station information in a compact chip, and lifts the touch controls above the speed and line panels. The landscape layout compresses the title screen and the HUD so the rails remain the largest thing on screen.


## More detail

| Invitation code | Paused |
| --- | --- |
| ![Invitation code](images/gift.jpg) | ![Pause panel](images/pause.jpg) |

| Running at speed | Mobile journey |
| --- | --- |
| ![Running at speed](images/drive.jpg) | ![Mobile journey](images/mobile-game.jpg) |

All screenshots are from the actual game at 1440 × 900 or 390 × 844, captured in Chrome with a software-independent WebGL renderer. The interface is rendered by the same HTML/CSS layer the player sees, not composited in a design tool.
