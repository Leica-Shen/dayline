# Third-party notices

The shipped game contains no third-party 3D models, textures, photographs or audio files. The trains, stations, bridges, terrain, vegetation, water and sound are generated procedurally at runtime.

The documentation contains one third-party reference photograph for the train comparison. It is not loaded by the game and is not included in the build.

## Runtime dependencies

### Three.js
- Version: `0.187.0`
- License: MIT
- Source: <https://github.com/mrdoob/three.js>
- Copyright © 2010–2026 three.js authors

### Instrument Serif
- Files: `public/fonts/instrument-serif-normal.woff2`, `public/fonts/instrument-serif-italic.woff2`
- License: SIL Open Font License 1.1
- License text: [`public/fonts/OFL-InstrumentSerif.txt`](public/fonts/OFL-InstrumentSerif.txt)
- Copyright © 2022 The Instrument Serif Project Authors

The Chinese display type uses the operating system's Songti SC / Noto Serif CJK fonts and is not redistributed with this project.

## Development dependencies

- **Vite** — MIT — <https://github.com/vitejs/vite>
- **playwright-core** — Apache-2.0 — used for local visual checks only; not part of the shipped app.

## Research images

## Documentation reference image

- File: `docs/references/CR400AF-1008_at_ZAF.jpg`
- Subject: CR400AF-1008 at Zhengzhou East, 25 March 2023
- Author: **Windmemories**
- Source: <https://commons.wikimedia.org/wiki/File:20230325_CR400AF-1008_at_ZAF.jpg>
- Licence: **CC BY-SA 4.0** — <https://creativecommons.org/licenses/by-sa/4.0/>
- Change: cropped/resized. The comparison sheet `docs/images/train-reference-comparison.jpg` is a derivative and is offered under CC BY-SA 4.0.

The game does not read this file. All other documentation screenshots/atlases are renders of this project's own procedural content and are MIT-licensed. Research notes and source links are in [docs/RESEARCH.md](docs/RESEARCH.md).
