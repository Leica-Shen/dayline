import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { WORLD_SEED } from '../core/config.js';
import {
  clamp,
  hash1,
  hash2,
  lerp,
  mulberry32,
  smoothstep,
  fbm2
} from '../core/math.js';
import {
  routeCenterX,
  stationContaining,
  regionAt
} from './path.js';
import { waterAndShoreAt, terrainHeight, bridgeInSpanAt } from './terrain.js';

const TREE_TYPES = ['conifer', 'broadleaf', 'birch'];
const MAX_TREES = 10000;
const MAX_GRASS = 24000;
const MAX_ROCKS = 2200;
const MAX_FLOWERS = 4500;

function paintGeometry(geometry, hex) {
  const c = new THREE.Color(hex);
  let g = geometry.index ? geometry.toNonIndexed() : geometry;
  if (g !== geometry) geometry.dispose();
  if (!g.attributes.normal) g.computeVertexNormals();
  if (!g.attributes.uv) {
    const uv = new Float32Array(g.attributes.position.count * 2);
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  }
  const count = g.attributes.position.count;
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  g.clearGroups();
  return g;
}

function transformed(geo, scale, position, rotation = [0, 0, 0]) {
  const m = new THREE.Matrix4();
  m.compose(
    new THREE.Vector3(position[0], position[1], position[2]),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rotation[0], rotation[1], rotation[2])),
    new THREE.Vector3(scale[0], scale[1], scale[2])
  );
  geo.applyMatrix4(m);
  return geo;
}

function makeTreeTexture(type) {
  const w = 256, h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, w, h);
  const rnd = mulberry32(type === 'conifer' ? 8811 : type === 'birch' ? 6822 : 4197);
  const cx = w * 0.50;
  const baseY = h - 8;
  const trunkTop = type === 'conifer' ? h * 0.18 : h * 0.38;
  const trunkW = type === 'conifer' ? 11 : type === 'birch' ? 6 : 12;
  const trunkColor = type === 'birch' ? '#d7d3c6' : type === 'conifer' ? '#493b2d' : '#56432f';
  ctx.strokeStyle = trunkColor;
  ctx.lineCap = 'round';
  ctx.lineWidth = trunkW;
  ctx.beginPath();
  ctx.moveTo(cx, baseY);
  ctx.quadraticCurveTo(cx + (rnd() - 0.5) * 16, h * 0.7, cx + (rnd() - 0.5) * 25, trunkTop);
  ctx.stroke();
  if (type === 'birch') {
    ctx.strokeStyle = 'rgba(60,57,52,.55)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 18; i++) {
      const y = baseY - rnd() * (baseY - trunkTop);
      const ww = 4 + rnd() * 9;
      ctx.beginPath();
      ctx.moveTo(cx - ww * 0.5, y);
      ctx.lineTo(cx + ww * 0.5, y + (rnd() - 0.5) * 3);
      ctx.stroke();
    }
  }
  // Branches.
  ctx.strokeStyle = trunkColor;
  ctx.lineCap = 'round';
  const branches = type === 'conifer' ? 18 : type === 'birch' ? 10 : 14;
  for (let i = 0; i < branches; i++) {
    const t = 0.2 + rnd() * 0.65;
    const y = baseY - (baseY - trunkTop) * t;
    const dir = rnd() > 0.5 ? 1 : -1;
    const len = (type === 'conifer' ? 45 + rnd() * 80 : 25 + rnd() * 70) * (1 - t * 0.2);
    ctx.lineWidth = type === 'conifer' ? 3 : 2;
    ctx.beginPath();
    ctx.moveTo(cx, y);
    ctx.quadraticCurveTo(cx + dir * len * 0.4, y - 10, cx + dir * len, y - 15 - rnd() * 28);
    ctx.stroke();
  }

  // Leaf clusters. Repeated translucent ellipses with lit tops and shaded
  // undersides read as a full canopy at gameplay distances while retaining
  // broken, organic edges for close shots.
  const palette = type === 'conifer'
    ? ['#2f4c3b', '#3a5a44', '#496b4e', '#587b56']
    : type === 'birch'
      ? ['#7e905c', '#899a64', '#9aaa6c', '#6f8558']
      : ['#3f5c43', '#4d6b4a', '#5d7b52', '#708c5b'];
  const centerY = type === 'conifer' ? h * 0.48 : h * 0.48;
  const spreadX = type === 'conifer' ? 82 : 104;
  const spreadY = type === 'conifer' ? 195 : 110;
  const clusters = type === 'conifer' ? 110 : 130;
  for (let i = 0; i < clusters; i++) {
    const a = Math.PI * 2 * rnd();
    const rr = Math.sqrt(rnd());
    let px = cx + Math.cos(a) * rr * spreadX;
    let py = centerY + Math.sin(a) * rr * spreadY;
    if (type === 'conifer') {
      const t = rnd();
      py = h * 0.18 + t * h * 0.58;
      const width = (1 - t) * 95 + 10;
      px = cx + (rnd() - 0.5) * width * 2;
    }
    const radius = type === 'conifer' ? 7 + rnd() * 24 : 9 + rnd() * 30;
    const color = palette[Math.floor(rnd() * palette.length)];
    ctx.fillStyle = color;
    ctx.globalAlpha = 0.55 + rnd() * 0.4;
    ctx.beginPath();
    ctx.ellipse(px, py, radius * (0.75 + rnd() * 0.6), radius * (0.55 + rnd() * 0.5), rnd() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
    // A small lit cap.
    if (rnd() > 0.42) {
      ctx.fillStyle = type === 'birch' ? 'rgba(190,198,140,.28)' : 'rgba(150,176,116,.22)';
      ctx.beginPath();
      ctx.ellipse(px - radius * 0.18, py - radius * 0.22, radius * 0.55, radius * 0.25, rnd() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // A few sky holes near the silhouette edge keep the card from reading as a
  // solid umbrella.
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 24; i++) {
    const px = rnd() * w;
    const py = h * 0.18 + rnd() * h * 0.55;
    ctx.beginPath();
    ctx.ellipse(px, py, 4 + rnd() * 16, 3 + rnd() * 13, rnd() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalCompositeOperation = 'source-over';
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function whiteColors(geo) {
  const count = geo.attributes.position.count;
  const colors = new Float32Array(count * 3).fill(1);
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}

function treeCardGeometry(width, height, planes = 3) {
  const parts = [];
  for (let i = 0; i < planes; i++) {
    const p = new THREE.PlaneGeometry(width, height);
    p.translate(0, height / 2, 0);
    p.rotateY((i / planes) * Math.PI);
    parts.push(p);
  }
  const geo = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  return whiteColors(geo);
}

function treeMaterial(texture) {
  const mat = new THREE.MeshStandardMaterial({
    map: texture,
    alphaTest: 0.33,
    transparent: false,
    side: THREE.DoubleSide,
    vertexColors: true,
    roughness: 0.96,
    metalness: 0,
    depthWrite: true
  });
  mat.envMapIntensity = 0.22;
  return mat;
}

function makeGrassTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 128, 128);
  const rnd = mulberry32(5521);
  ctx.lineCap = 'round';
  for (let i = 0; i < 42; i++) {
    const x = 16 + rnd() * 96;
    const h = 28 + rnd() * 85;
    const lean = (rnd() - 0.5) * 20;
    const g = 120 + rnd() * 70;
    ctx.strokeStyle = `rgba(${Math.round(g * 0.74)},${Math.round(g)},${Math.round(g * 0.58)},${0.45 + rnd() * 0.4})`;
    ctx.lineWidth = 0.8 + rnd() * 1.35;
    ctx.beginPath();
    ctx.moveTo(x, 128);
    ctx.quadraticCurveTo(x + lean * 0.3, 70, x + lean, 128 - h);
    ctx.stroke();
  }
  // A few pale seed heads.
  for (let i = 0; i < 8; i++) {
    const x = 20 + rnd() * 88;
    const y = 28 + rnd() * 50;
    ctx.fillStyle = 'rgba(214, 197, 155, .55)';
    ctx.beginPath();
    ctx.ellipse(x, y, 1.6 + rnd() * 2, 3.5 + rnd() * 3, rnd() * 0.9, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function makeFlowerTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 64, 64);
  const rnd = mulberry32(8102);
  for (let i = 0; i < 9; i++) {
    const x = 8 + rnd() * 48;
    const y = 10 + rnd() * 42;
    ctx.strokeStyle = 'rgba(97, 119, 66, .65)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, 64);
    ctx.quadraticCurveTo(x + (rnd() - 0.5) * 8, y + 12, x, y + 4);
    ctx.stroke();
    ctx.fillStyle = ['rgba(239,228,199,.92)', 'rgba(219,177,91,.9)', 'rgba(202,114,94,.75)'][i % 3];
    ctx.beginPath();
    ctx.arc(x, y, 2 + rnd() * 2, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function crossedPlaneGeometry(width, height) {
  const a = new THREE.PlaneGeometry(width, height, 1, 1);
  a.translate(0, height / 2, 0);
  const b = a.clone();
  b.rotateY(Math.PI / 2);
  return mergeGeometries([a, b], false);
}

function rockGeometry() {
  const g = new THREE.DodecahedronGeometry(1, 0);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const n = 0.84 + hash2(Math.round(x * 31), Math.round(z * 17 + y * 11), 5) * 0.28;
    pos.setXYZ(i, x * n, y * n * 0.7, z * n);
  }
  g.computeVertexNormals();
  return g;
}

function windGrassMaterial(texture) {
  const mat = new THREE.MeshStandardMaterial({
    map: texture,
    alphaTest: 0.34,
    transparent: false,
    side: THREE.DoubleSide,
    roughness: 1,
    metalness: 0,
    depthWrite: true
  });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = { value: 0 };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nuniform float uTime;`)
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>\nfloat windPhase = uTime * 1.35 + instanceMatrix[3].x * 0.37 + instanceMatrix[3].z * 0.19;\ntransformed.x += sin(windPhase + transformed.y * 2.1) * 0.065 * max(transformed.y, 0.0);\ntransformed.z += cos(windPhase * 0.7 + transformed.y * 1.6) * 0.035 * max(transformed.y, 0.0);`
      );
    mat.userData.shader = shader;
  };
  return mat;
}

function sampleHeightInChunk(chunk, x, z) {
  const localX = clamp((x - chunk.originX) / chunk.step, 0, chunk.segments);
  const localZ = clamp((z - chunk.originZ) / chunk.step, 0, chunk.segments);
  const i0 = Math.floor(localX);
  const j0 = Math.floor(localZ);
  const i1 = Math.min(chunk.segments, i0 + 1);
  const j1 = Math.min(chunk.segments, j0 + 1);
  const fx = localX - i0;
  const fz = localZ - j0;
  const n = chunk.segments + 1;
  const h00 = chunk.heights[j0 * n + i0];
  const h10 = chunk.heights[j0 * n + i1];
  const h01 = chunk.heights[j1 * n + i0];
  const h11 = chunk.heights[j1 * n + i1];
  return lerp(lerp(h00, h10, fx), lerp(h01, h11, fx), fz);
}

function slopeAt(chunk, x, z) {
  return Math.abs(sampleHeightInChunk(chunk, x + 3, z) - sampleHeightInChunk(chunk, x - 3, z)) / 6 +
    Math.abs(sampleHeightInChunk(chunk, x, z + 3) - sampleHeightInChunk(chunk, x, z - 3)) / 6;
}

function plantable(chunk, x, z, h, minLat = 19) {
  const lat = Math.abs(x - routeCenterX(z));
  if (lat < minLat) return false;
  if (bridgeInSpanAt(z, 6) && lat < 28) return false;
  const station = stationContaining(z, 70);
  if (station && lat < 175) return false;
  if (slopeAt(chunk, x, z) > 0.86) return false;
  const wet = waterAndShoreAt(x, z);
  if (wet && (wet.water || wet.strength > 0.72)) return false;
  return true;
}

function chooseTreeType(biome, r) {
  if (biome === 'forest') return r < 0.6 ? 'conifer' : r < 0.91 ? 'broadleaf' : 'birch';
  if (biome === 'alpine') return r < 0.84 ? 'conifer' : 'birch';
  if (biome === 'autumn') return r < 0.38 ? 'birch' : r < 0.82 ? 'broadleaf' : 'conifer';
  if (biome === 'wetland') return r < 0.52 ? 'birch' : r < 0.8 ? 'broadleaf' : 'conifer';
  if (biome === 'lake' || biome === 'fjord') return r < 0.55 ? 'birch' : r < 0.85 ? 'conifer' : 'broadleaf';
  return r < 0.52 ? 'broadleaf' : r < 0.86 ? 'birch' : 'conifer';
}

function densityForBiome(biome) {
  switch (biome) {
    case 'forest': return 1;
    case 'autumn': return 0.72;
    case 'alpine': return 0.38;
    case 'wetland': return 0.45;
    case 'lake':
    case 'fjord': return 0.38;
    case 'gorge':
    case 'valley': return 0.46;
    default: return 0.23;
  }
}

export class ScatterManager {
  constructor(scene) {
    this.scene = scene;
    this.dirty = true;
    this.lastBuild = new THREE.Vector3(1e9, 0, 1e9);
    this.time = 0;
    this.chunks = new Set();
    this.grassMaterial = windGrassMaterial(makeGrassTexture());
    this.flowerMaterial = windGrassMaterial(makeFlowerTexture());
    this.treeMeshes = {};
    this.treeGeometries = {
      conifer: treeCardGeometry(5.8, 11.2, 3),
      broadleaf: treeCardGeometry(7.6, 9.8, 3),
      birch: treeCardGeometry(5.3, 9.4, 3)
    };
    for (const type of TREE_TYPES) {
      const tMat = treeMaterial(makeTreeTexture(type));
      const mesh = new THREE.InstancedMesh(this.treeGeometries[type], tMat, MAX_TREES);
      mesh.count = 0;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      mesh.name = `trees-${type}`;
      mesh.setColorAt(0, new THREE.Color(1, 1, 1));
      this.treeMeshes[type] = mesh;
      this.scene.add(mesh);
    }
    this.grass = new THREE.InstancedMesh(crossedPlaneGeometry(0.8, 0.85), this.grassMaterial, MAX_GRASS);
    this.grass.count = 0;
    this.grass.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.grass.frustumCulled = false;
    this.grass.receiveShadow = true;
    this.grass.castShadow = false;
    this.grass.name = 'grass-tufts';
    this.grass.setColorAt(0, new THREE.Color(1, 1, 1));
    this.scene.add(this.grass);

    this.flowers = new THREE.InstancedMesh(crossedPlaneGeometry(0.65, 0.55), this.flowerMaterial, MAX_FLOWERS);
    this.flowers.count = 0;
    this.flowers.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.flowers.frustumCulled = false;
    this.flowers.receiveShadow = false;
    this.flowers.castShadow = false;
    this.flowers.name = 'wildflowers';
    this.flowers.setColorAt(0, new THREE.Color(1, 1, 1));
    this.scene.add(this.flowers);

    this.rockMaterial = new THREE.MeshStandardMaterial({ color: '#8b897e', roughness: 0.98, metalness: 0, flatShading: true });
    this.rocks = new THREE.InstancedMesh(rockGeometry(), this.rockMaterial, MAX_ROCKS);
    this.rocks.count = 0;
    this.rocks.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.rocks.castShadow = true;
    this.rocks.receiveShadow = true;
    this.rocks.frustumCulled = false;
    this.rocks.name = 'stones';
    this.rocks.setColorAt(0, new THREE.Color(1, 1, 1));
    this.scene.add(this.rocks);
  }

  onChunkAdded(chunk) {
    if (!chunk.scatter) chunk.scatter = this.generateSamples(chunk);
    this.chunks.add(chunk);
    this.dirty = true;
  }

  onChunkRemoved(chunk) {
    this.chunks.delete(chunk);
    this.dirty = true;
  }

  generateSamples(chunk) {
    const rnd = mulberry32((chunk.ix * 73856093) ^ (chunk.iz * 19349663) ^ WORLD_SEED);
    const biome = chunk.region.biome;
    const density = densityForBiome(biome);
    const trees = [];
    const grass = [];
    const flowers = [];
    const rocks = [];
    const size = 220;
    const originX = chunk.originX;
    const originZ = chunk.originZ;
    const treeCount = Math.floor(170 + density * 260);
    const grassCount = Math.floor(420 + density * 420);
    const flowerChance = biome === 'meadow' || biome === 'autumn' ? 55 : 12;
    const rockCount = 4 + Math.floor(density * 10);

    for (let i = 0; i < treeCount; i++) {
      const x = originX + 10 + rnd() * (size - 20);
      const z = originZ + 10 + rnd() * (size - 20);
      const h = sampleHeightInChunk(chunk, x, z);
      if (!plantable(chunk, x, z, h)) continue;
      const clump = smoothstep(-0.34, 0.5, fbm2(x * 0.0042 + 11, z * 0.0038 - 7, 2, WORLD_SEED + 313));
      const accept = clamp(density * (0.48 + clump * 0.68) + 0.03, 0.03, 0.94);
      if (rnd() > accept) continue;
      const type = chooseTreeType(biome, rnd());
      const scale = type === 'birch' ? 0.7 + rnd() * 0.38 : 0.68 + rnd() * 0.55;
      const tint = new THREE.Color().setHSL(0.23 + (rnd() - 0.5) * 0.04, 0.03 + rnd() * 0.06, 0.82 + rnd() * 0.13);
      trees.push({ type, x, y: h - 0.15, z, scale, rotation: rnd() * Math.PI * 2, tint });
    }

    for (let i = 0; i < grassCount; i++) {
      const x = originX + 4 + rnd() * (size - 8);
      const z = originZ + 4 + rnd() * (size - 8);
      const lat = Math.abs(x - routeCenterX(z));
      if (lat < 14) continue;
      const h = sampleHeightInChunk(chunk, x, z);
      const wet = waterAndShoreAt(x, z);
      if (wet && wet.water) continue;
      if (slopeAt(chunk, x, z) > 0.9) continue;
      const near = smoothstep(160, 10, lat);
      const s = 0.8 + rnd() * 1.25 + near * 0.35;
      const tint = new THREE.Color().setHSL(0.17 + rnd() * 0.08, 0.18 + rnd() * 0.16, 0.48 + rnd() * 0.16);
      grass.push({ x, y: h - 0.08, z, scale: s, rotation: rnd() * Math.PI, tint });
      if (i < flowerChance && lat > 18) {
        const fx = x + (rnd() - 0.5) * 4;
        const fz = z + (rnd() - 0.5) * 4;
        const fh = sampleHeightInChunk(chunk, fx, fz);
        if (!wet) flowers.push({ x: fx, y: fh, z: fz, scale: 0.65 + rnd() * 0.8, rotation: rnd() * Math.PI, tint: new THREE.Color('#f3e8c8') });
      }
    }

    for (let i = 0; i < rockCount; i++) {
      const x = originX + rnd() * size;
      const z = originZ + rnd() * size;
      const lat = Math.abs(x - routeCenterX(z));
      if (lat < 16) continue;
      const wet = waterAndShoreAt(x, z);
      if (wet && wet.water) continue;
      const h = sampleHeightInChunk(chunk, x, z);
      const slope = slopeAt(chunk, x, z);
      if (slope < 0.18 && rnd() < 0.7) continue;
      const scale = 0.5 + rnd() * 2.6;
      rocks.push({ x, y: h + scale * 0.18, z, scale, rotation: rnd() * Math.PI * 2, tint: new THREE.Color().setHSL(0.12, 0.04 + rnd() * 0.06, 0.42 + rnd() * 0.16) });
    }

    return { trees, grass, flowers, rocks, biome };
  }

  rebuild(player) {
    if (!this.dirty && this.lastBuild.distanceTo(new THREE.Vector3(player.x, 0, player.z)) < 45) return;
    this.dirty = false;
    this.lastBuild.set(player.x, 0, player.z);
    const sorted = [...this.chunks]
      .map((c) => ({ c, d: Math.hypot(c.centerX - player.x, c.centerZ - player.z) }))
      .filter((v) => v.d < 1420)
      .sort((a, b) => a.d - b.d);

    const counts = { conifer: 0, broadleaf: 0, birch: 0, grass: 0, flowers: 0, rocks: 0 };
    const dummy = new THREE.Object3D();
    for (const { c } of sorted) {
      if (!c.scatter) continue;
      for (const tree of c.scatter.trees) {
        if (counts[tree.type] >= MAX_TREES) break;
        const mesh = this.treeMeshes[tree.type];
        dummy.position.set(tree.x, tree.y, tree.z);
        dummy.rotation.set(0, tree.rotation, 0);
        dummy.scale.setScalar(tree.scale);
        dummy.updateMatrix();
        mesh.setMatrixAt(counts[tree.type], dummy.matrix);
        mesh.setColorAt(counts[tree.type], tree.tint);
        counts[tree.type]++;
      }
      for (const g of c.scatter.grass) {
        if (counts.grass >= MAX_GRASS) break;
        dummy.position.set(g.x, g.y, g.z);
        dummy.rotation.set(0, g.rotation, 0);
        dummy.scale.setScalar(g.scale);
        dummy.updateMatrix();
        this.grass.setMatrixAt(counts.grass, dummy.matrix);
        this.grass.setColorAt(counts.grass, g.tint);
        counts.grass++;
      }
      for (const f of c.scatter.flowers) {
        if (counts.flowers >= MAX_FLOWERS) break;
        dummy.position.set(f.x, f.y, f.z);
        dummy.rotation.set(0, f.rotation, 0);
        dummy.scale.setScalar(f.scale);
        dummy.updateMatrix();
        this.flowers.setMatrixAt(counts.flowers, dummy.matrix);
        this.flowers.setColorAt(counts.flowers, f.tint);
        counts.flowers++;
      }
      for (const r of c.scatter.rocks) {
        if (counts.rocks >= MAX_ROCKS) break;
        dummy.position.set(r.x, r.y, r.z);
        dummy.rotation.set((hash1(r.x) - 0.5) * 0.3, r.rotation, 0);
        dummy.scale.set(r.scale * 1.2, r.scale * 0.7, r.scale);
        dummy.updateMatrix();
        this.rocks.setMatrixAt(counts.rocks, dummy.matrix);
        this.rocks.setColorAt(counts.rocks, r.tint);
        counts.rocks++;
      }
    }

    for (const type of TREE_TYPES) {
      const mesh = this.treeMeshes[type];
      mesh.count = counts[type];
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    this.grass.count = counts.grass;
    this.grass.instanceMatrix.needsUpdate = true;
    if (this.grass.instanceColor) this.grass.instanceColor.needsUpdate = true;
    this.flowers.count = counts.flowers;
    this.flowers.instanceMatrix.needsUpdate = true;
    if (this.flowers.instanceColor) this.flowers.instanceColor.needsUpdate = true;
    this.rocks.count = counts.rocks;
    this.rocks.instanceMatrix.needsUpdate = true;
    if (this.rocks.instanceColor) this.rocks.instanceColor.needsUpdate = true;
  }

  update(time, player) {
    this.time = time;
    if (this.grassMaterial.userData.shader) this.grassMaterial.userData.shader.uniforms.uTime.value = time;
    if (this.flowerMaterial.userData.shader) this.flowerMaterial.userData.shader.uniforms.uTime.value = time;
    if (this.dirty || this.lastBuild.distanceTo(new THREE.Vector3(player.x, 0, player.z)) > 75) {
      this.rebuild(player);
    }
  }

  setQuality(level) {
    // Reserved for future LOD tuning; counts are already budgeted.
    if (level === 'low') {
      this.grass.count = Math.min(this.grass.count, 6000);
      this.flowers.count = Math.min(this.flowers.count, 1500);
    }
  }
}
