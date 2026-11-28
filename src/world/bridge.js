import * as THREE from 'three';
import { MeshBuilder } from '../core/meshBuilder.js';
import { clamp, lerp, smoothstep, hash1, mulberry32 } from '../core/math.js';
import {
  lanePosition,
  pathPoint,
  pathRight,
  pathYaw,
  routeY,
  bridgesInRange
} from './path.js';
import { terrainHeight } from './terrain.js';

const HALF_DECK = 10.65;
const DECK_TOP = -0.31;

function mat(color, options = {}) {
  return new THREE.MeshStandardMaterial({
    color: new THREE.Color(color),
    roughness: 0.76,
    metalness: 0.12,
    ...options
  });
}

function makeStoneTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#cfc5b2';
  ctx.fillRect(0, 0, 512, 256);
  let seed = 8429;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const rows = 8;
  const rowH = 256 / rows;
  for (let r = 0; r < rows; r++) {
    const offset = (r % 2) * 34;
    for (let x = -64; x < 512; x += 76) {
      const w = 68 + rnd() * 12;
      const shade = 0.82 + rnd() * 0.25;
      ctx.fillStyle = `rgb(${Math.round(214 * shade)}, ${Math.round(202 * shade)}, ${Math.round(178 * shade)})`;
      ctx.fillRect(x + offset + 1.5, r * rowH + 1.5, w - 3, rowH - 3);
      ctx.fillStyle = 'rgba(255,247,227,.08)';
      ctx.fillRect(x + offset + 2, r * rowH + 2, w - 4, 2);
      ctx.fillStyle = 'rgba(52,46,37,.13)';
      ctx.fillRect(x + offset + 2, r * rowH + rowH - 3.5, w - 4, 2);
    }
  }
  // Weathering streaks.
  for (let i = 0; i < 60; i++) {
    ctx.fillStyle = `rgba(58,52,42,${0.015 + rnd() * 0.035})`;
    const x = rnd() * 512;
    const y = rnd() * 100;
    ctx.fillRect(x, y, 1 + rnd() * 2, 30 + rnd() * 150);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function makeConcreteTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(256, 256);
  let seed = 3371;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  for (let y = 0; y < 256; y++) {
    for (let x = 0; x < 256; x++) {
      const i = (y * 256 + x) * 4;
      const v = 170 + (rnd() - 0.5) * 12 + Math.sin(x * 0.04 + y * 0.02) * 4;
      img.data[i] = v; img.data[i+1] = v - 2; img.data[i+2] = v - 7; img.data[i+3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function makeMaterials() {
  return {
    concrete: mat('#b4afa3', { roughness: 0.92, map: makeConcreteTexture() }),
    concreteLight: mat('#d5d0c3', { roughness: 0.87, map: makeConcreteTexture() }),
    concreteDark: mat('#7d7c74', { roughness: 0.94 }),
    stone: mat('#cfc4b0', { roughness: 0.94 }),
    stoneLight: mat('#ded4c1', { roughness: 0.92 }),
    stoneWarm: mat('#bdae96', { roughness: 0.95 }),
    stoneDark: mat('#a49680', { roughness: 0.96 }),
    steelRed: mat('#98513e', { metalness: 0.52, roughness: 0.52 }),
    steelBlue: mat('#50676c', { metalness: 0.55, roughness: 0.46 }),
    steelGreen: mat('#3f594e', { metalness: 0.48, roughness: 0.51 }),
    steelWhite: mat('#d9d7cd', { metalness: 0.35, roughness: 0.46 }),
    steelYellow: mat('#b6914e', { metalness: 0.5, roughness: 0.48 }),
    darkSteel: mat('#343b37', { metalness: 0.7, roughness: 0.4 }),
    cable: mat('#414541', { metalness: 0.62, roughness: 0.43 }),
    timber: mat('#70523b', { roughness: 0.93 }),
    timberDark: mat('#4e3a2e', { roughness: 0.94 }),
    timberLight: mat('#927153', { roughness: 0.9 }),
    roof: mat('#4c5750', { metalness: 0.24, roughness: 0.7 }),
    asphalt: mat('#4e524c', { roughness: 0.96 }),
    rail: mat('#8f8c80', { metalness: 0.65, roughness: 0.38 }),
    navLight: new THREE.MeshStandardMaterial({ color: '#fff3d1', emissive: '#ffcf80', emissiveIntensity: 1.6 }),
    redLight: new THREE.MeshStandardMaterial({ color: '#77251f', emissive: '#c44938', emissiveIntensity: 1.8 })
  };
}

function worldPoint(bridge, z, lateral = 0, lift = 0) {
  const p = lanePosition(z, lateral, lift);
  return new THREE.Vector3(p.x, p.y, p.z);
}

function deckGeometry(bridge) {
  const samples = Math.max(18, Math.ceil(bridge.length / 4.2));
  const positions = [];
  const colors = [];
  const indices = [];
  const c = new THREE.Color();
  const top = DECK_TOP;
  const bottom = DECK_TOP - 0.72;
  for (let i = 0; i <= samples; i++) {
    const z = lerp(bridge.startZ, bridge.endZ, i / samples);
    for (const side of [-1, 1]) {
      for (const dy of [top, bottom]) {
        const p = worldPoint(bridge, z, side * HALF_DECK, dy);
        positions.push(p.x, p.y, p.z);
        c.set(dy === top ? '#b8b3a7' : '#7d7b74');
        colors.push(c.r, c.g, c.b);
      }
    }
  }
  // each station has 4 verts: left top, left bottom, right top, right bottom
  for (let i = 0; i < samples; i++) {
    const a = i * 4;
    const b = (i + 1) * 4;
    indices.push(a, a + 2, b, b, a + 2, b + 2); // top
    indices.push(a + 1, b + 1, a + 3, a + 3, b + 1, b + 3); // underside
    indices.push(a, b, a + 1, a + 1, b, b + 1); // left fascia
    indices.push(a + 2, a + 3, b + 2, b + 2, a + 3, b + 3); // right fascia
  }
  // End caps.
  const last = samples * 4;
  indices.push(0, 1, 2, 2, 1, 3, last, last + 2, last + 1, last + 2, last + 3, last + 1);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

class BridgeBuilder {
  constructor(bridge, materials) {
    this.b = bridge;
    this.materials = materials;
    this.builder = new MeshBuilder(materials);
    this.midY = routeY(bridge.centerZ);
    this.rnd = mulberry32((bridge.index * 38743 + 8329) ^ 0x45d9f3b);
    this.deck();
  }

  qAt(z) {
    return new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), pathYaw(z));
  }

  frameBox(z, lateral, dy, w, h, d, material, rotZ = 0, rotX = 0, extraY = 0) {
    const p = lanePosition(z, lateral, dy);
    const geo = new THREE.BoxGeometry(w, h, d);
    const yaw = pathYaw(z) + extraY;
    const quat = new THREE.Quaternion().setFromEuler(new THREE.Euler(rotX, yaw, rotZ, 'YXZ'));
    const matrix = new THREE.Matrix4().compose(new THREE.Vector3(p.x, p.y, p.z), quat, new THREE.Vector3(1, 1, 1));
    this.builder.add(geo, matrix, material);
    geo.dispose();
  }

  boxAtWorld(pos, w, h, d, material, rotY = 0, rotZ = 0) {
    const geo = new THREE.BoxGeometry(w, h, d);
    const quat = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rotY, rotZ, 'YXZ'));
    const matrix = new THREE.Matrix4().compose(pos, quat, new THREE.Vector3(1, 1, 1));
    this.builder.add(geo, matrix, material);
    geo.dispose();
  }

  beam(a, b, width, height, material) {
    this.builder.beamBetween(a, b, width, height, material);
  }

  cable(a, b, radius = 0.11, material = 'cable') {
    this.builder.cylinderBetween(a, b, radius, 5, material);
  }

  deck() {
    const geo = deckGeometry(this.b);
    this.builder.add(geo, null, 'concrete');
    geo.dispose();

    // Curbs and safety rail posts ripple along the curve.
    const edgeL = [];
    const edgeR = [];
    for (let i = 0; i <= 18; i++) {
      const z = lerp(this.b.startZ + 2, this.b.endZ - 2, i / 18);
      edgeL.push(worldPoint(this.b, z, -HALF_DECK + 0.25, 0.32));
      edgeR.push(worldPoint(this.b, z, HALF_DECK - 0.25, 0.32));
    }
    for (let i = 0; i < edgeL.length - 1; i++) {
      this.cable(edgeL[i], edgeL[i + 1], 0.07, 'darkSteel');
      this.cable(edgeR[i], edgeR[i + 1], 0.07, 'darkSteel');
      for (const side of [-1, 1]) {
        const z = lerp(this.b.startZ + 2, this.b.endZ - 2, i / 18);
        this.frameBox(z, side * (HALF_DECK - 0.3), 0.5, 0.08, 0.72, 0.08, 'darkSteel');
      }
    }
    // A subtle centre service walkway.
    for (let i = 0; i < edgeL.length - 1; i++) {
      const a = worldPoint(this.b, lerp(this.b.startZ, this.b.endZ, i / 18), 0, -0.28);
      const b = worldPoint(this.b, lerp(this.b.startZ, this.b.endZ, (i + 1) / 18), 0, -0.28);
      this.cable(a, b, 0.025, 'darkSteel');
    }

    // Abutments.
    for (const z of [this.b.startZ + 5, this.b.endZ - 5]) {
      this.frameBox(z, 0, -2.6, 23.5, 5.0, 8.0, 'concreteDark');
    }
  }

  groundAt(z, lateral) {
    const p = worldPoint(this.b, z, lateral, 0);
    return terrainHeight(p.x, p.z);
  }

  addPiers(zList, options = {}) {
    const width = options.width ?? 2.6;
    const depth = options.depth ?? 3.2;
    const lateral = options.lateral ?? 9.0;
    const material = options.material ?? 'concrete';
    for (const z of zList) {
      const topY = routeY(z) - 1.1;
      for (const side of [-1, 1]) {
        const ground = this.groundAt(z, side * lateral);
        if (ground > topY - 2) continue;
        const height = topY - ground + 1.8;
        this.frameBox(z, side * lateral, (ground + topY) / 2 - routeY(z) + 0.2, width, height, depth, material);
        this.frameBox(z, side * lateral, (ground + topY) / 2 - routeY(z) + 0.2, width + 0.8, 0.7, depth + 0.8, 'concreteDark');
        this.frameBox(z, side * lateral, -0.9, width + 0.6, 0.6, depth + 0.6, 'concreteDark');
      }
    }
  }

  addPortalTowers(zPositions, height, material = 'concreteLight') {
    for (const z of zPositions) {
      const topY = routeY(z);
      for (const side of [-1, 1]) {
        this.frameBox(z, side * 12.3, height / 2 - 1, 1.6, height, 2.2, material);
        this.frameBox(z, side * 12.3, height - 0.9, 2.0, 1.0, 2.6, 'concreteDark');
      }
      this.frameBox(z, 0, height - 3.4, 26.5, 1.1, 1.5, material);
      this.frameBox(z, 0, height - 7.6, 24.8, 0.65, 1.1, material);
    }
  }

  addArchBelow(spanCount = 3, riseFactor = 0.72, archLateral = 7.8, material = 'stone') {
    const span = this.b.length / spanCount;
    const wallMaterial = material === 'stone' ? 'stone' : 'concreteLight';
    const darkWallMaterial = material === 'stone' ? 'stoneDark' : 'concreteDark';
    const boundaryPiers = [];
    for (let s = 0; s < spanCount; s++) {
      const z0 = this.b.startZ + s * span + 6;
      const z1 = this.b.startZ + (s + 1) * span - 6;
      const g0 = this.groundAt(z0, 0);
      const g1 = this.groundAt(z1, 0);
      const topY = routeY((z0 + z1) / 2) - 1.5;
      const springY = Math.max(g0, g1) + span * 0.06;
      const rise = Math.max(3.0, (topY - springY) * riseFactor);
      boundaryPiers.push(z0 + 2);

      for (const side of [-1, 1]) {
        const points = [];
        const segments = 18;
        for (let i = 0; i <= segments; i++) {
          const t = i / segments;
          const z = lerp(z0, z1, t);
          const y = springY + Math.sin(Math.PI * t) * rise;
          points.push(worldPoint(this.b, z, side * archLateral, y - routeY(z)));
        }
        // The spandrel wall is built as a run of short blocks that follow
        // the deck. Their lower edge traces the arch intrados, leaving a
        // real opening instead of a decorative rib floating in mid-air.
        for (let i = 0; i < segments; i++) {
          const t0 = i / segments;
          const t1 = (i + 1) / segments;
          const zA = lerp(z0, z1, (t0 + t1) * 0.5);
          const archY = springY + Math.sin(Math.PI * (t0 + t1) * 0.5) * rise;
          const deckBottom = routeY(zA) - 2.15;
          const h = Math.max(0.25, deckBottom - archY);
          let blockMat = wallMaterial;
          if (material === 'stone') {
            if (i % 7 === 0) blockMat = 'stoneWarm';
            else if (i % 5 === 0) blockMat = 'stoneLight';
            else if (i % 11 === 0) blockMat = 'stoneDark';
          } else if (i % 5 === 0) blockMat = darkWallMaterial;
          this.frameBox(zA, side * archLateral, (archY + deckBottom) / 2 - routeY(zA), 1.45, h, span / segments + 0.16, blockMat);
        }
        // A light stone ring outlines the opening.
        for (let i = 0; i < points.length - 1; i++) {
          this.beam(points[i], points[i + 1], 0.5, 0.72, material === 'stone' ? 'stoneDark' : 'concreteDark');
        }
        // Springing blocks.
        const p0 = points[0];
        const pn = points[points.length - 1];
        this.boxAtWorld(new THREE.Vector3(p0.x, p0.y + 0.8, p0.z), 2.1, 1.6, 2.4, material === 'stone' ? 'stoneDark' : 'concrete');
        this.boxAtWorld(new THREE.Vector3(pn.x, pn.y + 0.8, pn.z), 2.1, 1.6, 2.4, material === 'stone' ? 'stoneDark' : 'concrete');
      }
    }
    // Add a closing pier at the far end, then every span boundary.
    boundaryPiers.push(this.b.endZ - 14);
    for (const z of boundaryPiers) {
      this.addPiers([z], { lateral: archLateral + 0.6, material, width: 3.0, depth: 3.7 });
      this.frameBox(z, 0, -3.4, 3.4, 1.2, 4.2, material === 'stone' ? 'stoneDark' : 'concreteDark');
    }
    // A deck-level string course.
    this.frameBox(this.b.centerZ, 0, -1.15, HALF_DECK * 2 - 1.0, 0.55, this.b.length - 4, material === 'stone' ? 'stone' : 'concreteLight');
  }

  addArchAbove(height = 19, lateral = 8.8, material = 'steelWhite', hangerMaterial = 'cable', hangerSpacing = 8) {
    const segments = 28;
    for (const side of [-1, 1]) {
      const points = [];
      for (let i = 0; i <= segments; i++) {
        const t = i / segments;
        const z = lerp(this.b.startZ + 8, this.b.endZ - 8, t);
        const archY = 1.8 + Math.sin(Math.PI * t) * height;
        points.push(worldPoint(this.b, z, side * lateral, archY));
      }
      for (let i = 0; i < points.length - 1; i++) this.beam(points[i], points[i + 1], 0.98, 1.35, material);
      // Hangers.
      for (let i = 5; i < segments - 4; i += 9) {
        const t = i / segments;
        const z = lerp(this.b.startZ + 8, this.b.endZ - 8, t);
        const top = worldPoint(this.b, z, side * lateral, 1.8 + Math.sin(Math.PI * t) * height);
        const deck = worldPoint(this.b, z, side * lateral, 0.45);
        this.cable(top, deck, 0.065, hangerMaterial);
      }
    }
    // Cross-bracing between the two ribs.
    for (let i = 3; i < segments - 2; i += 4) {
      const t = i / segments;
      const z = lerp(this.b.startZ + 8, this.b.endZ - 8, t);
      const y = 1.8 + Math.sin(Math.PI * t) * height;
      const a = worldPoint(this.b, z, -lateral, y);
      const b = worldPoint(this.b, z, lateral, y);
      this.cable(a, b, 0.08, material);
      if (i % 8 === 3) {
        const a2 = worldPoint(this.b, z, -lateral, y * 0.54);
        const b2 = worldPoint(this.b, z, lateral, y * 0.54);
        this.cable(a2, b2, 0.06, material);
      }
    }
    // Springing blocks.
    for (const z of [this.b.startZ + 8, this.b.endZ - 8]) {
      for (const side of [-1, 1]) this.frameBox(z, side * lateral, 0.7, 2.6, 2.2, 3.4, 'concreteDark');
    }
  }

  addTowers(zPositions, height, material = 'concreteLight') {
    for (const z of zPositions) {
      const topY = routeY(z);
      for (const side of [-1, 1]) {
        this.frameBox(z, side * 11.4, height * 0.58, 2.1, height, 2.8, material);
        this.frameBox(z, side * 11.4, height - 0.8, 2.5, 1.2, 3.2, 'concreteDark');
      }
      for (const y of [height * 0.62, height - 4]) {
        this.frameBox(z, 0, y, 23.5, 0.8, 1.2, material);
      }
      // Navigation light.
      this.builder.add(
        new THREE.SphereGeometry(0.22, 8, 6),
        new THREE.Matrix4().makeTranslation(
          lanePosition(z, 11.4, height + 0.8).x,
          routeY(z) + height + 0.8,
          lanePosition(z, 11.4, height + 0.8).z
        ),
        'redLight'
      );
    }
  }

  addStoneMasonryPiers(zList) {
    for (const z of zList) {
      const topY = routeY(z) - 1.2;
      for (const side of [-1, 1]) {
        const ground = this.groundAt(z, side * 8.3);
        if (ground > topY - 2) continue;
        const height = topY - ground + 2;
        this.frameBox(z, side * 9.2, (ground + topY) / 2 - routeY(z), 3.2, height, 4.3, 'stone');
        this.frameBox(z, side * 9.2, (ground + topY) / 2 - routeY(z), 3.9, 0.55, 5.0, 'stoneDark');
      }
    }
  }

  build(type) {
    const b = this.b;
    switch (type) {
      case 'plate': {
        const zs = [b.startZ + b.length * 0.28, b.startZ + b.length * 0.62];
        this.addPiers(zs, { material: 'concrete', width: 2.8, depth: 3.6 });
        for (let i = 0; i < 46; i++) {
          const z = lerp(b.startZ + 2, b.endZ - 2, i / 45);
          for (const side of [-1, 1]) {
            this.frameBox(z, side * (HALF_DECK - 0.18), -1.6, 0.28, 2.1, 2.0, 'steelRed');
          }
        }
        for (let i = 0; i < 16; i++) {
          const z = lerp(b.startZ + 9, b.endZ - 9, i / 15);
          for (const side of [-1, 1]) {
            this.frameBox(z, side * (HALF_DECK - 0.3), -1.2, 0.55, 2.0, 1.2, 'steelRed');
          }
        }
        break;
      }
      case 'warren': {
        this.addPiers([b.startZ + b.length * 0.3, b.startZ + b.length * 0.7], { material: 'concrete' });
        const panels = 28;
        const pz = [];
        for (let i = 0; i <= panels; i++) pz.push(lerp(b.startZ + 7, b.endZ - 7, i / panels));
        for (const side of [-1, 1]) {
          for (let i = 0; i < panels; i++) {
            const z0 = pz[i];
            const z1 = pz[i + 1];
            const yLow = 0.5;
            const yHigh = 7.8;
            const a = worldPoint(b, z0, side * 9.8, yLow);
            const c = worldPoint(b, z1, side * 9.8, yHigh);
            const d = worldPoint(b, z0, side * 9.8, yHigh);
            const f = worldPoint(b, z1, side * 9.8, yLow);
            this.cable(a, c, 0.16, 'steelBlue');
            this.cable(d, f, 0.16, 'steelBlue');
            this.cable(d, c, 0.1, 'steelBlue');
          }
          for (let i = 0; i <= panels; i += 2) {
            const p = worldPoint(b, pz[i], side * 9.8, 0.5);
            const q = worldPoint(b, pz[i], side * 9.8, 7.8);
            this.cable(p, q, 0.18, 'steelBlue');
          }
          for (let i = 0; i <= panels; i++) {
            this.frameBox(pz[i], side * 9.8, 4.1, 0.55, 7.8, 0.55, 'steelBlue');
          }
        }
        for (let i = 0; i <= panels; i += 2) {
          this.frameBox(pz[i], 0, 8.3, HALF_DECK * 1.85, 0.4, 0.45, 'steelBlue');
        }
        break;
      }
      case 'pratt': {
        this.addPiers([b.startZ + b.length * 0.5], { material: 'stoneDark' });
        const panels = 26;
        const pz = [];
        for (let i = 0; i <= panels; i++) pz.push(lerp(b.startZ + 8, b.endZ - 8, i / panels));
        for (const side of [-1, 1]) {
          for (let i = 0; i <= panels; i += 2) {
            this.cable(worldPoint(b, pz[i], side * 9.5, 0.5), worldPoint(b, pz[i], side * 9.5, 8.4), 0.15, 'steelGreen');
          }
          for (let i = 0; i <= panels; i++) {
            this.frameBox(pz[i], side * 9.5, 4.45, 0.35, 8.0, 0.44, 'steelGreen');
          }
          for (let i = 0; i < panels; i++) {
            const a = worldPoint(b, pz[i], side * 9.5, 8.4);
            const c = worldPoint(b, pz[i + 1], side * 9.5, 0.5);
            this.cable(a, c, 0.075, 'steelGreen');
            if (i % 2 === 0) this.cable(worldPoint(b, pz[i], side * 9.5, 0.5), worldPoint(b, pz[i + 1], side * 9.5, 8.4), 0.075, 'steelGreen');
          }
        }
        for (let i = 0; i <= panels; i += 4) {
          this.frameBox(pz[i], 0, 8.65, HALF_DECK * 1.8, 0.34, 0.38, 'steelGreen');
        }
        for (const z of [b.startZ + 8, b.endZ - 8]) {
          this.frameBox(z, 0, 5.0, HALF_DECK * 1.8, 0.65, 0.7, 'steelGreen');
        }
        break;
      }
      case 'stone': {
        this.addArchBelow(5, 0.8, 8.6, 'stone');
        for (const side of [-1, 1]) {
          this.frameBox((b.startZ + b.endZ) / 2, side * (HALF_DECK - 0.3), 0.65, 0.55, 1.4, b.length - 6, 'stone');
        }
        for (let i = 0; i < 30; i++) {
          const z = lerp(b.startZ + 5, b.endZ - 5, i / 29);
          for (const side of [-1, 1]) this.frameBox(z, side * (HALF_DECK - 0.4), 1.15, 0.22, 0.5, 1.8, 'stoneDark');
        }
        break;
      }
      case 'concrete': {
        const spanZ0 = b.startZ + b.length * 0.12;
        const spanZ1 = b.endZ - b.length * 0.12;
        const centerZ = (spanZ0 + spanZ1) / 2;
        const ground = this.groundAt(centerZ, 0);
        const apexY = routeY(centerZ) - 1.4;
        const springY = Math.max(ground + 2, apexY - 28);
        for (const side of [-1, 1]) {
          const points = [];
          const segments = 26;
          for (let i = 0; i <= segments; i++) {
            const t = i / segments;
            const z = lerp(spanZ0, spanZ1, t);
            const y = springY + Math.sin(Math.PI * t) * (apexY - springY);
            points.push(worldPoint(b, z, side * 8.6, y - routeY(z)));
          }
          for (let i = 0; i < points.length - 1; i++) this.beam(points[i], points[i + 1], 1.4, 2.1, 'concreteLight');
          for (let i = 0; i < points.length; i += 4) {
            const z = lerp(spanZ0, spanZ1, i / segments);
            const top = worldPoint(b, z, side * 8.6, -1.0);
            if (top.y - points[i].y > 1.2) this.beam(points[i], top, 0.65, 0.9, 'concreteLight');
          }
        }
        for (let i = 0; i < 9; i++) {
          const z = lerp(spanZ0, spanZ1, i / 8);
          this.frameBox(z, 0, -2.2, HALF_DECK * 1.7, 0.5, 0.65, 'concreteDark');
        }
        this.addPiers([b.startZ + b.length * 0.18, b.endZ - b.length * 0.18], { material: 'concreteDark', width: 3.8, depth: 5.0 });
        break;
      }
      case 'tied': {
        this.addPiers([b.startZ + b.length * 0.3, b.startZ + b.length * 0.7], { material: 'concrete', width: 2.8 });
        this.addArchAbove(17, 8.8, 'steelWhite', 'cable', 8);
        for (const side of [-1, 1]) {
          for (let i = 0; i < 5; i++) {
            const z = lerp(b.startZ + 20, b.endZ - 20, i / 4);
            this.frameBox(z, side * 8.8, 0.9, 1.1, 1.4, 2.1, 'steelRed');
          }
        }
        break;
      }
      case 'cable': {
        const pylonTop = 33;
        for (const side of [-1, 1]) {
          const z = b.centerZ;
          const p0 = worldPoint(b, z - 3.0, side * 13.0, -1);
          const p1 = worldPoint(b, z, side * 10.8, pylonTop);
          const p2 = worldPoint(b, z + 3.0, side * 13.0, -1);
          this.cable(p0, p1, 0.64, 'concreteLight');
          this.cable(p2, p1, 0.64, 'concreteLight');
          for (let i = 1; i <= 6; i++) {
            const t = i / 7;
            for (const dir of [-1, 1]) {
              const deckP = worldPoint(b, z + dir * (10 + i * 17), side * 8.6, 0.8);
              this.cable(p1, deckP, 0.11, 'cable');
            }
          }
        }
        this.frameBox(b.centerZ, 0, pylonTop, 24, 0.8, 1.2, 'steelWhite');
        this.addPiers([b.startZ + b.length * 0.12, b.endZ - b.length * 0.12, b.centerZ], { material: 'concrete', width: 3.2, depth: 4.2 });
        for (const z of [b.startZ + 12, b.endZ - 12]) {
          this.frameBox(z, 0, 2.4, 23.0, 2.4, 3.0, 'concrete');
        }
        break;
      }
      case 'suspension': {
        const towerZ = [b.startZ + b.length * 0.27, b.endZ - b.length * 0.27];
        const h = 28;
        this.addTowers(towerZ, h, 'concreteLight');
        for (const side of [-1, 1]) {
          const anchors = [worldPoint(b, b.startZ + 9, side * 9.2, 0.7), worldPoint(b, b.endZ - 9, side * 9.2, 0.7)];
          const cablePts = [
            anchors[0],
            worldPoint(b, towerZ[0], side * 11.4, h - 1.2),
            worldPoint(b, b.centerZ, side * 11.4, 9.2),
            worldPoint(b, towerZ[1], side * 11.4, h - 1.2),
            anchors[1]
          ];
          for (let i = 0; i < cablePts.length - 1; i++) {
            const p0 = cablePts[i];
            const p1 = cablePts[i + 1];
            const midpoint = p0.clone().add(p1).multiplyScalar(0.5);
            midpoint.y -= i === 2 ? 1.2 : 0.4;
            this.cable(p0, midpoint, 0.16, 'cable');
            this.cable(midpoint, p1, 0.16, 'cable');
          }
          for (let i = 0; i < 19; i++) {
            const t = i / 18;
            const z = lerp(b.startZ + 13, b.endZ - 13, t);
            const midT = Math.abs(z - b.centerZ) / (b.centerZ - b.startZ);
            const cableY = 8.8 + Math.pow(midT, 1.6) * 10.0;
            const top = worldPoint(b, z, side * 11.4, Math.min(cableY, h - 2));
            const bottom = worldPoint(b, z, side * 9.0, 0.5);
            this.cable(top, bottom, 0.045, 'cable');
          }
        }
        this.addPiers(towerZ, { material: 'stoneDark', width: 4.0, depth: 5.5 });
        break;
      }
      case 'extradosed': {
        const towerZ = [b.startZ + b.length * 0.28, b.endZ - b.length * 0.28];
        this.addPiers(towerZ, { material: 'concrete', width: 3.1, depth: 4.6 });
        for (const z of towerZ) {
          for (const side of [-1, 1]) {
            this.frameBox(z, side * 10.8, 5.6, 1.2, 12.0, 1.8, 'concreteLight');
            for (let i = 1; i <= 5; i++) {
              const dz = (i - 3) * 14;
              const top = worldPoint(b, z, side * 10.8, 11.3);
              const deck = worldPoint(b, z + dz, side * 8.1, 0.9);
              this.cable(top, deck, 0.07, 'cable');
            }
          }
          this.frameBox(z, 0, 11.9, 22.6, 0.5, 1.0, 'steelWhite');
        }
        break;
      }
      case 'viaduct': {
        this.addArchBelow(5, 0.8, 8.5, 'concreteLight');
        this.addStoneMasonryPiers([
          b.startZ + b.length * 0.18,
          b.startZ + b.length * 0.36,
          b.startZ + b.length * 0.54,
          b.startZ + b.length * 0.72
        ]);
        // Tall, slightly tapered columns at the crown lines.
        for (const side of [-1, 1]) {
          for (let i = 0; i < 7; i++) {
            const z = lerp(b.startZ + 10, b.endZ - 10, i / 6);
            const ground = this.groundAt(z, side * 8.3);
            const top = routeY(z) - 1.7;
            if (top - ground < 2) continue;
            const height = top - ground;
            this.frameBox(z, side * 8.3, (ground + top) / 2 - routeY(z), 1.0 + height * 0.025, height, 1.6, 'stone');
          }
        }
        break;
      }
      case 'tallpier': {
        const zs = [0.22, 0.44, 0.62, 0.82].map((t) => lerp(b.startZ, b.endZ, t));
        for (const z of zs) {
          for (const side of [-1, 1]) {
            const ground = this.groundAt(z, side * 7.4);
            const top = routeY(z) - 1.3;
            if (top - ground < 2) continue;
            const height = top - ground;
            const midY = (ground + top) / 2 - routeY(z);
            this.frameBox(z, side * 8.7, midY, 2.5, height, 2.8, 'concreteLight');
            this.frameBox(z, side * 8.1, midY, 1.1, height, 3.5, 'concrete');
            this.frameBox(z, side * 8.7, midY + height * 0.5, 4.8, 1.2, 4.4, 'concreteLight');
            this.frameBox(z, side * 8.7, -0.7, 4.2, 0.8, 5.2, 'concreteDark');
          }
        }
        // A graceful haunched deck underside.
        for (let i = 0; i < 24; i++) {
          const z = lerp(b.startZ + 6, b.endZ - 6, i / 23);
          this.frameBox(z, 0, -1.15, 21.0, 0.8, 3.8, 'concreteLight');
        }
        break;
      }
      case 'cantilever': {
        const towerZ = [b.startZ + b.length * 0.24, b.endZ - b.length * 0.24];
        this.addStoneMasonryPiers(towerZ);
        for (const z of towerZ) {
          for (const side of [-1, 1]) {
            const deckY = 0.4;
            const topY = 23;
            const leftZ = z - 17;
            const rightZ = z + 17;
            const bottom = worldPoint(b, z, side * 10.0, -0.2);
            const top = worldPoint(b, z, side * 10.0, topY);
            const left = worldPoint(b, leftZ, side * 10.0, 1.2);
            const right = worldPoint(b, rightZ, side * 10.0, 1.2);
            this.cable(bottom, top, 0.55, 'steelRed');
            this.cable(left, top, 0.34, 'steelRed');
            this.cable(right, top, 0.34, 'steelRed');
            this.cable(left, bottom, 0.28, 'steelRed');
            this.cable(right, bottom, 0.28, 'steelRed');
            for (let k = 1; k < 4; k++) {
              const t = k / 4;
              this.cable(worldPoint(b, leftZ, side * 10, 1.2 + (topY - 1.2) * t), top, 0.08, 'steelRed');
              this.cable(worldPoint(b, rightZ, side * 10, 1.2 + (topY - 1.2) * t), top, 0.08, 'steelRed');
            }
          }
          for (let k = 1; k < 5; k++) {
            const t = k / 5;
            this.frameBox(z, 0, t * 23, 20.0, 0.28, 0.3, 'steelRed');
          }
          this.frameBox(z, 0, 23, 20.0, 0.5, 0.5, 'steelRed');
        }
        for (let i = 0; i < 18; i++) {
          const z = lerp(b.startZ + 10, b.endZ - 10, i / 17);
          this.frameBox(z, 0, 12.5, 21.5, 0.22, 2.8, 'steelRed');
        }
        break;
      }
      case 'through': {
        this.addPiers([b.startZ + b.length * 0.22, b.endZ - b.length * 0.22], { material: 'concreteDark', width: 3.4, depth: 4.0 });
        this.addArchAbove(21, 9.2, 'steelYellow', 'cable', 7);
        for (const side of [-1, 1]) {
          for (let i = 0; i < 8; i++) {
            const z = lerp(b.startZ + 16, b.endZ - 16, i / 7);
            this.frameBox(z, side * 9.2, 0.8, 1.2, 1.5, 1.8, 'steelYellow');
          }
        }
        break;
      }
      case 'basket': {
        this.addPiers([b.startZ + b.length * 0.18, b.endZ - b.length * 0.18], { material: 'concreteLight', width: 3.2, depth: 4.2 });
        const segments = 24;
        const archPtsL = [];
        const archPtsR = [];
        for (let i = 0; i <= segments; i++) {
          const t = i / segments;
          const z = lerp(b.startZ + 8, b.endZ - 8, t);
          const y = 1.2 + Math.sin(Math.PI * t) * 20;
          const lateralSpread = 10.8 - Math.sin(Math.PI * t) * 5.0;
          archPtsL.push(worldPoint(b, z, -lateralSpread, y));
          archPtsR.push(worldPoint(b, z, lateralSpread, y));
        }
        for (let i = 0; i < segments; i++) {
          this.cable(archPtsL[i], archPtsL[i + 1], 0.32, 'steelWhite');
          this.cable(archPtsR[i], archPtsR[i + 1], 0.32, 'steelWhite');
          this.cable(archPtsL[i], archPtsR[i], 0.07, 'steelWhite');
        }
        for (let i = 4; i < segments - 3; i += 3) {
          const z = lerp(b.startZ + 8, b.endZ - 8, i / segments);
          const y = routeY(z) + 1.2 + Math.sin(Math.PI * (i / segments)) * 20;
          const spread = 10.8 - Math.sin(Math.PI * (i / segments)) * 5.0;
          const deck = worldPoint(b, z, 0, 0.5);
          this.cable(worldPoint(b, z, spread, y), deck, 0.055, 'cable');
        }
        break;
      }
      case 'timber': {
        this.addArchBelow(2, 0.5, 7.0, 'stoneDark');
        this.addStoneMasonryPiers([b.centerZ]);
        // Side walls and a pitched timber roof, carried on a light truss.
        for (const side of [-1, 1]) {
          for (let i = 0; i < 24; i++) {
            const z0 = lerp(b.startZ + 4, b.endZ - 4, i / 23);
            const z1 = lerp(b.startZ + 4, b.endZ - 4, (i + 1) / 23);
            const y = 2.8;
            this.frameBox(z0, side * 9.7, y, 0.38, 5.7, 1.2, 'timberDark');
            this.cable(worldPoint(b, z0, side * 9.7, 0.6), worldPoint(b, z1, side * 9.7, 5.2), 0.12, 'timberDark');
            this.cable(worldPoint(b, z1, side * 9.7, 0.6), worldPoint(b, z0, side * 9.7, 5.2), 0.12, 'timberDark');
          }
          for (let i = 0; i < 10; i++) {
            const z = lerp(b.startZ + 9, b.endZ - 9, i / 9);
            const y = 10.9;
            this.frameBox(z, side * 4.7, y, 9.8, 0.26, 1.35, 'timber', side * 0.34);
          }
          this.frameBox((b.startZ + b.endZ) / 2, side * 9.2, 5.6, 0.4, 0.4, b.length - 12, 'timberDark');
        }
        for (let i = 0; i < 14; i++) {
          const z = lerp(b.startZ + 10, b.endZ - 10, i / 13);
          this.frameBox(z, 0, 12.2, 17.0, 0.45, 0.7, 'timberDark');
        }
        break;
      }
      default:
        break;
    }
    return this.builder;
  }
}

export class BridgeManager {
  constructor(scene) {
    this.scene = scene;
    this.materials = makeMaterials();
    this.groups = new Map();
    this.lastCenter = -99999;
  }

  add(bridge) {
    if (this.groups.has(bridge.index)) return;
    const builder = new BridgeBuilder(bridge, this.materials).build(bridge.type.id);
    const group = builder.build({ name: `bridge-${bridge.index}-${bridge.type.id}`, castShadow: true, receiveShadow: true });
    // The builder emits world-space geometry so the deck follows the curve
    // exactly; there is no straight-chord approximation to fight with.
    group.position.set(0, 0, 0);
    group.userData.bridge = bridge;
    group.traverse((o) => {
      if (o.geometry) o.geometry.computeBoundingSphere();
    });
    this.scene.add(group);
    this.groups.set(bridge.index, group);
  }

  remove(index) {
    const group = this.groups.get(index);
    if (!group) return;
    this.scene.remove(group);
    group.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
    });
    this.groups.delete(index);
  }

  preload(player) {
    const bridges = bridgesInRange(player.z - 350, player.z + 3000, 100);
    for (const b of bridges) this.add(b);
    this.lastCenter = player.z;
  }

  update(player, dt) {
    if (Math.abs(player.z - this.lastCenter) < 120) return;
    this.lastCenter = player.z;
    const active = new Set();
    for (const b of bridgesInRange(player.z - 1000, player.z + 4600, 120)) {
      active.add(b.index);
      this.add(b);
    }
    for (const index of [...this.groups.keys()]) {
      const group = this.groups.get(index);
      if (!active.has(index) || Math.abs(group.userData.bridge.centerZ - player.z) > 6500) this.remove(index);
    }
  }
}
