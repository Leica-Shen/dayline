import * as THREE from 'three';
import { SWITCH_FIRST_Z, SWITCH_INTERVAL } from '../core/config.js';
import { clamp, lerp, smoothstep } from '../core/math.js';
import {
  lanePosition,
  pathRight,
  pathYaw,
  pathPoint,
  routeCenterX,
  routeY,
  switchAt
} from './path.js';
import { bridgeInSpanAt } from './terrain.js';
import { MeshBuilder } from '../core/meshBuilder.js';

const CHUNK = 220;
const BEHIND = 2;
const AHEAD = 17;
const STEP = 2.2;
const LANE_OFFSETS = [-4.55, 0, 4.55];
const GAUGE_HALF = 0.7175;

function makeGravelTexture() {
  const s = 512;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = s;
  const ctx = canvas.getContext('2d');
  let seed = 987654321;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  ctx.fillStyle = '#34322d';
  ctx.fillRect(0, 0, s, s);
  // Large, overlapping ballast stones. Drawing them explicitly, with a
  // shadow and a lit crown, survives minification much better than per-pixel
  // white noise and reads as real aggregate under the rails.
  for (let i = 0; i < 7200; i++) {
    const x = rand() * s;
    const y = rand() * s;
    const r = 0.8 + Math.pow(rand(), 2.1) * 5.4;
    const hue = 28 + rand() * 18;
    const sat = 4 + rand() * 8;
    const light = 23 + rand() * 38;
    ctx.fillStyle = `hsla(${hue}, ${sat}%, ${light * 0.55}%, 0.95)`;
    ctx.beginPath();
    ctx.ellipse(x + r * 0.22, y + r * 0.34, r * 0.92, r * 0.62, rand() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = `hsla(${hue}, ${sat}%, ${light + 12}%, 0.96)`;
    ctx.beginPath();
    ctx.ellipse(x, y, r * 0.76, r * 0.48, rand() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
    if (rand() > 0.82) {
      ctx.fillStyle = 'rgba(238,231,211,.24)';
      ctx.beginPath();
      ctx.ellipse(x - r * 0.18, y - r * 0.22, r * 0.36, r * 0.16, rand() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // Dark crevices between the stones.
  ctx.globalAlpha = 0.22;
  ctx.strokeStyle = '#14130f';
  ctx.lineWidth = 1;
  for (let i = 0; i < 360; i++) {
    const x = rand() * s, y = rand() * s;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 9 + rand() * 24, y + (rand() - 0.5) * 13);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function makeMaterials() {
  const gravel = makeGravelTexture();
  gravel.repeat.set(1, 1);
  const ballast = new THREE.MeshStandardMaterial({
    color: '#a8a49a',
    map: gravel,
    bumpMap: gravel,
    bumpScale: 0.42,
    roughness: 0.98,
    metalness: 0,
    // The long trapezoid strips are built from a four-vertex cross-section;
    // double-siding keeps the crown visible regardless of the path winding.
    side: THREE.DoubleSide
  });
  const rail = new THREE.MeshStandardMaterial({
    color: '#b9b8b1',
    roughness: 0.26,
    metalness: 0.92,
    envMapIntensity: 1.15
  });
  const darkSteel = new THREE.MeshStandardMaterial({
    color: '#363d3a',
    roughness: 0.68,
    metalness: 0.62
  });
  const sleeper = new THREE.MeshStandardMaterial({
    color: '#5f5b51',
    roughness: 0.93,
    metalness: 0.02
  });
  const concrete = new THREE.MeshStandardMaterial({
    color: '#9b998f',
    roughness: 0.9,
    metalness: 0.02
  });
  const sign = new THREE.MeshStandardMaterial({
    color: '#e7e2d3',
    roughness: 0.8
  });
  return { ballast, rail, darkSteel, sleeper, concrete, sign };
}

function offsetPoint(z, offset, lift = 0) {
  const right = pathRight(z);
  const dx = routeCenterX(z);
  const p = pathPoint(z);
  return {
    x: p.x + right.x * offset,
    y: p.y + lift,
    z: p.z + right.z * offset
  };
}

function buildRailGeometry(laneOffset, startZ, endZ, step = STEP, customOffsetFn = null, topOnly = false) {
  const positions = [];
  const indices = [];
  const samples = Math.max(2, Math.ceil((endZ - startZ) / step));
  const ringSize = 8;
  for (let i = 0; i <= samples; i++) {
    const t = i / samples;
    const z = lerp(startZ, endZ, t);
    const baseOffset = customOffsetFn ? customOffsetFn(z) : laneOffset;
    const right = pathRight(z);
    const p = pathPoint(z);
    const offsets = [
      baseOffset - GAUGE_HALF - 0.045,
      baseOffset - GAUGE_HALF + 0.045,
      baseOffset + GAUGE_HALF - 0.045,
      baseOffset + GAUGE_HALF + 0.045
    ];
    // Four tops followed by four soles, so a cross-section reads as two
    // little rails rather than a slab.
    for (const off of offsets) {
      positions.push(p.x + right.x * off, p.y, p.z + right.z * off);
    }
    for (const off of offsets) {
      positions.push(p.x + right.x * off, p.y - 0.17, p.z + right.z * off);
    }
  }
  for (let i = 0; i < samples; i++) {
    const a = i * ringSize;
    const b = (i + 1) * ringSize;
    // top faces (left rail and right rail)
    indices.push(a, b, a + 1, a + 1, b, b + 1);
    indices.push(a + 2, b + 2, a + 3, a + 3, b + 2, b + 3);
    if (!topOnly) {
      // exposed sides of each rail
      indices.push(a, a + 4, b, b, a + 4, b + 4);
      indices.push(a + 1, b + 1, a + 5, a + 5, b + 1, b + 5);
      indices.push(a + 2, b + 2, a + 6, a + 6, b + 2, b + 6);
      indices.push(a + 3, a + 7, b + 3, b + 3, a + 7, b + 7);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

function buildBallastGeometry(startZ, endZ, step = STEP) {
  const positions = [];
  const uvs = [];
  const indices = [];
  const samples = Math.max(2, Math.ceil((endZ - startZ) / step));
  const shouldSkip = (z) => !!bridgeInSpanAt(z, 2);
  // A broad, properly ballasted three-track formation. The old 8.35 m
  // crown left the outer rails sitting on grass; this also gives the railway
  // the visual weight of real high-speed infrastructure.
  const widthTop = 12.0;
  const widthBase = 14.2;
  let runStart = null;
  let length = 0;

  const addTrapezoid = (z0, z1) => {
    const steps = Math.max(1, Math.ceil((z1 - z0) / step));
    for (let i = 0; i <= steps; i++) {
      const z = lerp(z0, z1, i / steps);
      const right = pathRight(z);
      const p = pathPoint(z);
      const env = [
        { off: -widthBase, y: -0.86, u: 0 },
        { off: -widthTop, y: -0.25, u: 0.14 },
        { off: widthTop, y: -0.25, u: 0.86 },
        { off: widthBase, y: -0.86, u: 1 }
      ];
      for (const e of env) {
        positions.push(p.x + right.x * e.off, p.y + e.y, p.z + right.z * e.off);
        uvs.push(e.u * 8.0, (z - startZ) / 2.0);
      }
    }
    const base = positions.length / 3 - (steps + 1) * 4;
    for (let i = 0; i < steps; i++) {
      for (let k = 0; k < 3; k++) {
        const a = base + i * 4 + k;
        const b = a + 4;
        indices.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
    length += z1 - z0;
  };

  let i = 0;
  while (i < samples) {
    const z0 = lerp(startZ, endZ, i / samples);
    let j = i + 1;
    while (j <= samples && shouldSkip(lerp(startZ, endZ, j / samples)) === shouldSkip(z0)) j++;
    const z1 = lerp(startZ, endZ, Math.min(samples, j) / samples);
    if (!shouldSkip(z0)) addTrapezoid(z0, z1);
    i = j;
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

function buildSleepers(startZ, endZ) {
  const mats = [];
  const spacing = 1.1;
  const start = Math.ceil(startZ / spacing) * spacing;
  for (let z = start; z < endZ; z += spacing) {
    for (let l = 0; l < 3; l++) {
      const offset = LANE_OFFSETS[l];
      const right = pathRight(z);
      const p = pathPoint(z);
      const yaw = pathYaw(z);
      mats.push({
        x: p.x + right.x * offset,
        y: p.y - 0.23,
        z: p.z + right.z * offset,
        yaw
      });
    }
  }
  return mats;
}

function buildCatenary(startZ, endZ, materials) {
  const builder = new MeshBuilder({ metal: materials.darkSteel, concrete: materials.concrete });
  const start = Math.ceil(startZ / 46) * 46;
  const points = [];
  for (let z = start; z < endZ; z += 46) {
    const p = pathPoint(z);
    const right = pathRight(z);
    const yaw = pathYaw(z);
    const y = p.y;
    for (const side of [-1, 1]) {
      const off = 10.4 * side;
      builder.box(0.18, 8.8, 0.18, p.x + right.x * off, y + 4.1, p.z + right.z * off, 0, yaw, 0, 'metal');
    }
    // Portal beam across all tracks at 8.2 m above rail.
    builder.box(21.0, 0.16, 0.2, p.x, y + 8.2, p.z, 0, yaw, 0, 'metal');
    // Short droppers at each track.
    for (const lane of LANE_OFFSETS) {
      builder.box(0.06, 1.25, 0.06, p.x + right.x * lane, y + 7.55, p.z + right.z * lane, 0, yaw, 0, 'metal');
      builder.box(0.07, 0.08, 2.4, p.x + right.x * lane, y + 6.92, p.z + right.z * lane, 0, 0, 0, 'metal');
    }
    // Tiny base blocks.
    for (const side of [-1, 1]) {
      builder.box(0.62, 0.4, 0.62, p.x + right.x * side * 10.4, y + 0.0, p.z + right.z * side * 10.4, 0, yaw, 0, 'concrete');
    }
  }
  // Contact + messenger wires per lane. Use segments so the messenger can sag.
  const wirePositions = [];
  const wireSegments = [];
  const span = 46;
  const wireStart = Math.floor((startZ - 4) / span) * span;
  for (let z = wireStart; z < endZ; z += 3) {
    if (z < startZ - 4) continue;
    const t = ((z - wireStart) % span) / span;
    const sag = Math.sin(t * Math.PI) * 0.26;
    for (const lane of LANE_OFFSETS) {
      const left = offsetPoint(z, lane, 5.36);
      const left2 = offsetPoint(z, lane, 6.45 - sag);
      wirePositions.push(left.x, left.y, left.z, left.x, left.y, left.z);
      wirePositions.push(left2.x, left2.y, left2.z, left2.x, left2.y, left2.z);
    }
  }
  // Build line segments directly from the streamed points, connecting every
  // consecutive 3 m sample for each lane and wire.
  const positions = [];
  const sampleList = [];
  for (let z = wireStart; z < endZ; z += 3) sampleList.push(z);
  for (let i = 0; i < sampleList.length - 1; i++) {
    const z0 = Math.max(startZ - 4, sampleList[i]);
    const z1 = sampleList[i + 1];
    if (z1 <= startZ) continue;
    const t0 = ((sampleList[i] - wireStart) % span) / span;
    const t1 = ((sampleList[i + 1] - wireStart) % span) / span;
    const sag0 = Math.sin(t0 * Math.PI) * 0.26;
    const sag1 = Math.sin(t1 * Math.PI) * 0.26;
    for (const lane of LANE_OFFSETS) {
      const a = offsetPoint(z0, lane, 5.36);
      const b = offsetPoint(z1, lane, 5.36);
      const c = offsetPoint(z0, lane, 6.45 - sag0);
      const d = offsetPoint(z1, lane, 6.45 - sag1);
      positions.push(a.x, a.y, a.z, b.x, b.y, b.z);
      positions.push(c.x, c.y, c.z, d.x, d.y, d.z);
      // Droppers at the start of each span.
      if (i > 0 && Math.abs(t0) < 0.01) {
        positions.push(a.x, a.y, a.z, c.x, c.y, c.z);
      }
    }
  }
  const group = builder.build({ name: 'catenary', castShadow: true, receiveShadow: false });
  const wireGeo = new THREE.BufferGeometry();
  wireGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  const wires = new THREE.LineSegments(wireGeo, new THREE.LineBasicMaterial({ color: '#333b36', transparent: true, opacity: 0.66 }));
  wires.name = 'overhead-wire';
  group.add(wires);
  return group;
}

export class TrackManager {
  constructor(scene) {
    this.scene = scene;
    this.materials = makeMaterials();
    globalThis.__daylineMaterials = { ...(globalThis.__daylineMaterials || {}), ...this.materials };
    this.chunks = new Map();
    this.sleeperGeometry = new THREE.BoxGeometry(2.6, 0.14, 0.24);
    this.sleeperGeometry.userData.shared = true;
    this.centerIndex = null;
  }

  buildChunk(index) {
    const startZ = index * CHUNK;
    const endZ = startZ + CHUNK;
    const group = new THREE.Group();
    group.name = `track-${index}`;
    const ballastGeo = buildBallastGeometry(startZ, endZ);
    if (ballastGeo.attributes.position.count) {
      const ballastMesh = new THREE.Mesh(ballastGeo, this.materials.ballast);
      ballastMesh.receiveShadow = true;
      ballastMesh.castShadow = false;
      group.add(ballastMesh);
    } else {
      ballastGeo.dispose();
    }

    const railGeos = [];
    for (const lane of LANE_OFFSETS) railGeos.push(buildRailGeometry(lane, startZ, endZ, STEP, null, false));
    // Crossovers.
    const firstSwitch = Math.ceil((startZ - SWITCH_FIRST_Z) / SWITCH_INTERVAL);
    for (let k = 0; k < 3; k++) {
      const sw = switchAt(firstSwitch + k);
      if (sw.centerZ > startZ && sw.centerZ < endZ) {
        for (const pair of [[-4.55, 0], [0, 4.55]]) {
          const ts = sw.centerZ - 36;
          const te = sw.centerZ + 36;
          const fn = (z) => {
            const t = clamp((z - ts) / (te - ts));
            const e = t * t * (3 - 2 * t);
            return lerp(pair[0], pair[1], e);
          };
          railGeos.push(buildRailGeometry(0, ts, te, 1.8, fn, false));
        }
      }
    }
    const railMerged = mergeRailGeometries(railGeos);
    if (railMerged) {
      const rails = new THREE.Mesh(railMerged, this.materials.rail);
      rails.castShadow = true;
      rails.receiveShadow = true;
      rails.name = 'rails';
      group.add(rails);
    }
    railGeos.forEach((g) => g.dispose());

    const sleeperMatrices = buildSleepers(startZ, endZ);
    const sleepers = new THREE.InstancedMesh(this.sleeperGeometry, this.materials.sleeper, sleeperMatrices.length);
    const obj = new THREE.Object3D();
    sleeperMatrices.forEach((m, i) => {
      obj.position.set(m.x, m.y, m.z);
      obj.rotation.set(0, m.yaw, 0);
      obj.updateMatrix();
      sleepers.setMatrixAt(i, obj.matrix);
    });
    if (sleeperMatrices.length) {
      sleepers.instanceMatrix.needsUpdate = true;
      sleepers.castShadow = false;
      sleepers.receiveShadow = true;
      group.add(sleepers);
    }

    const catenary = buildCatenary(startZ, endZ, this.materials);
    group.add(catenary);

    // Small kilometre posts and utility cabinets add scale. These are only
    // modelled near the corridor; at speed they become rhythmic white marks.
    const postBuilder = new MeshBuilder({ post: this.materials.sign, plaque: this.materials.concrete, default: this.materials.sign });
    const startPost = Math.ceil(startZ / 500) * 500;
    for (let z = startPost; z < endZ; z += 500) {
      const p = pathPoint(z);
      const right = pathRight(z);
      const yaw = pathYaw(z);
      const off = 11.6;
      postBuilder.box(0.22, 1.2, 0.22, p.x + right.x * off, p.y + 0.35, p.z + right.z * off, 0, yaw, 0, 'post');
      postBuilder.box(0.46, 0.72, 0.09, p.x + right.x * off, p.y + 1.1, p.z + right.z * off, 0, yaw, 0, 'plaque');
    }
    const postGroup = postBuilder.build({ name: 'line-markers', castShadow: false, receiveShadow: true });
    group.add(postGroup);

    this.scene.add(group);
    const item = { index, group, startZ, endZ };
    this.chunks.set(index, item);
    return item;
  }

  update(player, dt) {
    const center = Math.floor(player.z / CHUNK);
    if (center === this.centerIndex) return;
    this.centerIndex = center;
    const needed = new Set();
    for (let i = center - BEHIND; i <= center + AHEAD; i++) needed.add(i);
    for (const [index, item] of this.chunks) {
      if (!needed.has(index)) {
        this.scene.remove(item.group);
        item.group.traverse((o) => {
          if (o.geometry && !o.geometry.userData?.shared) o.geometry.dispose();
          if (o.material && o.material.isLineBasicMaterial) o.material.dispose();
        });
        this.chunks.delete(index);
      }
    }
    let added = 0;
    for (const index of needed) {
      if (this.chunks.has(index)) continue;
      this.buildChunk(index);
      added++;
      if (added > 6) break;
    }
  }

  preload(player) {
    const center = Math.floor(player.z / CHUNK);
    this.centerIndex = center;
    for (let i = center - BEHIND; i <= center + AHEAD; i++) this.buildChunk(i);
  }
}

function mergeRailGeometries(geos) {
  if (!geos.length) return null;
  const positions = [];
  const indices = [];
  let offset = 0;
  for (const g of geos) {
    const pos = g.attributes.position.array;
    const idx = g.index.array;
    positions.push(...pos);
    for (let i = 0; i < idx.length; i++) indices.push(idx[i] + offset);
    offset += pos.length / 3;
    g.dispose();
  }
  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  merged.setIndex(indices);
  merged.computeVertexNormals();
  return merged;
}
