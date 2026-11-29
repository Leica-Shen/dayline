import * as THREE from 'three';
import {
  WORLD_SEED
} from '../core/config.js';
import {
  clamp,
  lerp,
  smoothstep,
  smootherstep,
  fbm2,
  ridged2,
  noise2,
  hash1,
  hash2,
  mulberry32
} from '../core/math.js';
import {
  routeCenterX,
  routeY,
  routeCenterDx,
  stationContaining,
  nearestStationIndex,
  stationAt,
  bridgeAt,
  riverCenterZ,
  regionAt,
  nearbyBridgeCandidates
} from './path.js';

export const TERRAIN_CONFIG = {
  chunkSize: 220,
  segments: 28,
  xRadius: 5,
  zBehind: 3,
  zAhead: 12
};

const BRIDGE_INDEX_OFFSET = 2;
const color = new THREE.Color();
const tmpA = new THREE.Color();
const tmpB = new THREE.Color();

const PALETTE = {
  meadow: new THREE.Color('#65794d'),
  meadowDry: new THREE.Color('#9a8c62'),
  meadowFresh: new THREE.Color('#526c45'),
  forest: new THREE.Color('#3f5741'),
  forestDark: new THREE.Color('#2e4537'),
  autumn: new THREE.Color('#8a6342'),
  autumnRed: new THREE.Color('#824a36'),
  wetland: new THREE.Color('#657255'),
  alpine: new THREE.Color('#666b5e'),
  alpineMoss: new THREE.Color('#5c6c50'),
  rock: new THREE.Color('#5d6058'),
  rockLight: new THREE.Color('#77776a'),
  rockDark: new THREE.Color('#41443f'),
  snow: new THREE.Color('#d8d6cc'),
  sand: new THREE.Color('#a99672'),
  mud: new THREE.Color('#7e735b'),
  gravel: new THREE.Color('#7f7a6d'),
  far: new THREE.Color('#71837c')
};

function getBridgeRange(z) {
  const start = Math.floor((z - 700) / 1150) - BRIDGE_INDEX_OFFSET;
  const end = start + BRIDGE_INDEX_OFFSET * 2;
  return [start, end];
}

export function bridgeInSpanAt(z, margin = 5) {
  const [start, end] = getBridgeRange(z);
  for (let i = start; i <= end; i++) {
    const b = bridgeAt(i);
    if (b && z > b.startZ - margin && z < b.endZ + margin) return b;
  }
  return null;
}

function forEachBridgeNear(z, callback) {
  const [start, end] = getBridgeRange(z);
  for (let i = start; i <= end; i++) {
    const b = bridgeAt(i);
    if (b) callback(b);
  }
}

function baseLandHeight(x, z) {
  const cx = routeCenterX(z);
  const railY = routeY(z);
  const lat = x - cx;
  const alat = Math.abs(lat);
  const broad = fbm2(x * 0.00036 + 31.7, z * 0.00029 - 11.3, 3, WORLD_SEED + 11);
  const medium = fbm2(x * 0.0017 - 9.1, z * 0.00137 + 4.4, 3, WORLD_SEED + 29);
  const detail = fbm2(x * 0.0083 + 2.8, z * 0.0067 - 7.6, 2, WORLD_SEED + 53);
  const ridgeNoise = ridged2(x * 0.00047 + 7.3, z * 0.00034 + 19.1, 4, WORLD_SEED + 81);
  const bigWave = Math.sin(z * 0.00062 + x * 0.00032);

  // Gentle shoulders around the line keep the railway legible, while
  // ridged noise builds the wide cinematic valleys beyond.
  const shoulder = smoothstep(48, 360, alat) * (8 + 18 * (medium * 0.5 + 0.5));
  const middle = smoothstep(220, 1200, alat) * (16 + 48 * (0.5 + 0.5 * medium));
  const mountainMask = smoothstep(300, 1950, alat);
  const mountain = mountainMask * (64 + 215 * ridgeNoise) * (0.7 + 0.3 * broad + 0.08 * bigWave);
  const farRoll = smoothstep(900, 5000, alat) * 48 * (0.5 + 0.5 * fbm2(x * 0.00021 - 4.1, z * 0.00018 + 8.6, 2, WORLD_SEED + 113));

  let h = railY + 2.6 + broad * 1.8 + detail * 0.65 + shoulder + middle + mountain + farRoll;
  h += smoothstep(120, 900, alat) * fbm2(x * 0.0031, z * 0.0023, 2, WORLD_SEED + 131) * 2.2;
  return h;
}

function applyBridgeAndWater(x, z, h) {
  let underBridge = null;
  let shoreLevel = null;
  let shoreKind = null;
  let shoreStrength = 0;

  const [startIdx, endIdx] = getBridgeRange(z);
  for (let i = startIdx; i <= endIdx; i++) {
    const b = bridgeAt(i);
    if (!b) continue;

    const lateral = Math.abs(x - b.centerX);
    if (lateral > 1500) continue;

    let along = 0;
    if (z >= b.startZ && z <= b.endZ) {
      along = 1;
      underBridge = b;
    } else {
      const outside = z < b.startZ ? b.startZ - z : z - b.endZ;
      along = 1 - smoothstep(0, 240, outside);
    }
    if (along <= 0.001) continue;

    // The landscape opens into a broad valley beneath every bridge.
    const latFade = 1 - smoothstep(350, 1400, lateral);
    const depth = (b.clearance + 20) * along * latFade;
    h -= depth;

    if (b.waterKind === 'river') {
      const center = riverCenterZ(b, x);
      const dist = Math.abs(z - center);
      const half = b.waterWidth * 0.5;
      const bank = half + 48;
      if (dist < bank) {
        const t = smoothstep(half * 0.74, bank, dist);
        const bottom = b.waterY - 5.2 - noise2(x * 0.08, z * 0.08, 77) * 1.1;
        h = Math.min(h, lerp(bottom, h, t));
        if (dist < half + 3) {
          shoreLevel = b.waterY;
          shoreKind = 'river';
          shoreStrength = 1 - smoothstep(half * 0.7, half + 18, dist);
        }
      }
    } else if (b.waterKind === 'lake' || b.waterKind === 'fjord') {
      const dx = x - (b.centerX + b.lakeOffsetX);
      const dz = z - b.centerZ;
      const r = Math.hypot(dx / b.lakeRx, dz / b.lakeRz);
      const edge = b.waterKind === 'fjord' ? 1.14 : 1.19;
      if (r < edge + 0.16) {
        const shoreStart = b.waterKind === 'fjord' ? 0.88 : 0.78;
        const t = smoothstep(shoreStart, edge, r);
        const bottom = b.waterY - (b.waterKind === 'fjord' ? 9 : 5) - noise2(x * 0.04, z * 0.04, 91) * 1.8;
        h = Math.min(h, lerp(bottom, h, t));
        if (r < edge) {
          shoreLevel = b.waterY;
          shoreKind = b.waterKind;
          shoreStrength = 1 - smoothstep(0.65, edge, r);
        }
      }
    } else if (b.waterKind === 'valley') {
      // A dry gorge with a thin braided stream at the bottom.
      const dist = Math.abs(z - b.centerZ);
      if (dist < b.halfLength + 40) {
        h -= (1 - smoothstep(b.halfLength, b.halfLength + 40, dist)) * 4;
      }
    }
  }

  return { h, underBridge, shoreLevel, shoreKind, shoreStrength };
}

/**
 * The one true ground query. The chain of operations is important:
 * natural landform -> deep valley at a bridge -> carved river/lake bed ->
 * flattened railway corridor. Everything else samples this.
 */
export function terrainHeight(x, z, options = {}) {
  const flatten = options.flatten !== false;
  let h = baseLandHeight(x, z);
  const effect = applyBridgeAndWater(x, z, h);
  h = effect.h;
  const underBridge = effect.underBridge;

  const cx = routeCenterX(z);
  const lat = x - cx;
  const alat = Math.abs(lat);
  const railY = routeY(z);

  if (flatten && !underBridge) {
    // A generous graded shoulder. Station aprons are wider still.
    const corridor = 1 - smoothstep(15, 56, alat);
    h = lerp(h, railY - 0.48, corridor * 0.985);

    const station = stationContaining(z, 80);
    if (station) {
      const stationBlend = (1 - smoothstep(35, 170, Math.abs(z - station.centerZ))) * (1 - smoothstep(50, 170, alat));
      h = lerp(h, railY - 0.56, stationBlend * 0.94);
    }
  }

  // A shallow drainage ditch at the foot of the embankment.
  if (!underBridge && flatten && alat > 8 && alat < 18) {
    h -= 0.28 * Math.sin(((alat - 8) / 10) * Math.PI);
  }

  return h;
}

export function waterSurfaceAt(x, z) {
  let best = null;
  forEachBridgeNear(z, (b) => {
    if (b.waterKind === 'river') {
      const center = riverCenterZ(b, x);
      const dist = Math.abs(z - center);
      if (dist < b.waterWidth * 0.5) {
        best = { level: b.waterY, kind: 'river', strength: 1 - dist / (b.waterWidth * 0.5), bridge: b };
      }
    } else if (b.waterKind === 'lake' || b.waterKind === 'fjord') {
      const dx = x - (b.centerX + b.lakeOffsetX);
      const dz = z - b.centerZ;
      const r = Math.hypot(dx / b.lakeRx, dz / b.lakeRz);
      if (r < 0.92) {
        best = { level: b.waterY, kind: b.waterKind, strength: 1 - r / 0.92, bridge: b, r };
      }
    }
  });
  return best;
}

export function waterAndShoreAt(x, z) {
  let result = null;
  forEachBridgeNear(z, (b) => {
    if (b.waterKind === 'river') {
      const center = riverCenterZ(b, x);
      const dist = Math.abs(z - center);
      const half = b.waterWidth * 0.5;
      if (dist < half + 28) {
        result = {
          level: b.waterY,
          kind: 'river',
          water: dist < half,
          strength: 1 - smoothstep(half * 0.7, half + 28, dist),
          bridge: b
        };
      }
    } else if (b.waterKind === 'lake' || b.waterKind === 'fjord') {
      const dx = x - (b.centerX + b.lakeOffsetX);
      const dz = z - b.centerZ;
      const r = Math.hypot(dx / b.lakeRx, dz / b.lakeRz);
      if (r < 1.24) {
        result = {
          level: b.waterY,
          kind: b.waterKind,
          water: r < 0.92,
          strength: 1 - smoothstep(0.78, 1.24, r),
          bridge: b,
          r
        };
      }
    }
  });
  return result;
}

export function biomeAtPosition(x, z) {
  return regionAt(z).biome;
}

function colorForTerrain(x, z, h, slope, waterInfo, out) {
  const region = regionAt(z);
  const biome = region.biome;
  const n = fbm2(x * 0.012 + 2.2, z * 0.010 - 4.1, 2, WORLD_SEED + 211);
  const patch = fbm2(x * 0.0027 - 4.6, z * 0.0022 + 9.7, 3, WORLD_SEED + 223);
  const dry = fbm2(x * 0.004 + 21, z * 0.003 + 12, 2, WORLD_SEED + 227);

  switch (biome) {
    case 'forest':
      out.copy(PALETTE.forest).lerp(PALETTE.forestDark, smoothstep(-0.4, 0.7, patch) * 0.55);
      break;
    case 'autumn':
      out.copy(PALETTE.forest).lerp(PALETTE.autumn, smoothstep(-0.25, 0.75, patch) * 0.62);
      if (dry > 0.48) out.lerp(PALETTE.autumnRed, (dry - 0.48) * 0.9);
      break;
    case 'wetland':
      out.copy(PALETTE.wetland).lerp(PALETTE.meadow, smoothstep(-0.3, 0.5, n) * 0.25);
      break;
    case 'alpine':
      out.copy(PALETTE.alpine).lerp(PALETTE.alpineMoss, smoothstep(-0.2, 0.6, patch) * 0.35);
      break;
    case 'gorge':
    case 'valley':
      out.copy(PALETTE.meadow).lerp(PALETTE.forest, smoothstep(-0.3, 0.6, patch) * 0.55);
      break;
    case 'lake':
    case 'fjord':
      out.copy(PALETTE.meadowFresh).lerp(PALETTE.forest, smoothstep(-0.4, 0.7, patch) * 0.45);
      break;
    default:
      out.copy(PALETTE.meadow).lerp(PALETTE.meadowFresh, smoothstep(-0.5, 0.6, n) * 0.52);
      out.lerp(PALETTE.meadowDry, smoothstep(0.18, 0.8, dry) * 0.46);
  }

  // Fields. Long, quiet agricultural quilts fill the valley floor and give
  // the eye a sense of scale. Only low-slope, low-land meadow accepts them.
  const slopeOK = 1 - smoothstep(0.22, 0.4, slope);
  const fieldMask = smoothstep(0.08, 0.7, fbm2(x * 0.0011 + 41, z * 0.0009 - 17, 2, WORLD_SEED + 331));
  if (slopeOK > 0.01 && fieldMask > 0.01 && (biome === 'meadow' || biome === 'autumn' || biome === 'wetland')) {
    const angle = 0.36;
    const u = x * Math.cos(angle) + z * Math.sin(angle);
    const v = -x * Math.sin(angle) + z * Math.cos(angle);
    const fw = 118;
    const fh = 82;
    const cu = Math.floor(u / fw);
    const cv = Math.floor(v / fh);
    const fu = u - cu * fw;
    const fv = v - cv * fh;
    const hsh = hash2(cu, cv, WORLD_SEED + 701);
    const fieldColors = [
      new THREE.Color('#8d9560'),
      new THREE.Color('#6d8553'),
      new THREE.Color('#5b764b'),
      new THREE.Color('#8d7a53'),
      new THREE.Color('#9a9565')
    ];
    const crop = fieldColors[Math.floor(hsh * fieldColors.length) % fieldColors.length];
    // Crop rows run in the local u direction.
    const rows = Math.sin(fv * 0.72 + hsh * 8) * 0.035;
    crop.multiplyScalar(0.92 + rows + (hsh - 0.5) * 0.08);
    const border = Math.min(fu, fw - fu, fv, fh - fv);
    const hedge = 1 - smoothstep(1.2, 6.5, border);
    const blend = fieldMask * slopeOK * 0.7;
    out.lerp(crop, blend);
    out.lerp(PALETTE.forest, hedge * 0.24);
  }

  // Fine tonal drift.
  const light = 0.91 + n * 0.07 + patch * 0.035;
  out.multiplyScalar(light);

  // Slope and altitude reveal stone.
  const rockBySlope = smoothstep(0.26, 0.62, slope);
  const rockByHeight = smoothstep(145, 235, h - 18);
  const rock = clamp(Math.max(rockBySlope, rockByHeight * 0.8), 0, 1);
  if (rock > 0.02) {
    tmpA.copy(PALETTE.rock).lerp(PALETTE.rockLight, smoothstep(0.35, 0.9, slope) * 0.6);
    tmpA.lerp(PALETTE.rockDark, smoothstep(0.4, 0.85, patch) * 0.4);
    out.lerp(tmpA, rock * 0.92);
  }

  // Distant snowfields. The line stays below this elevation, so the snow
  // becomes a quiet horizon marker rather than a playable surface.
  const snowLine = biome === 'alpine' ? 365 : 470;
  const snow = smoothstep(snowLine, snowLine + 42, h + patch * 8) * (1 - smoothstep(0.64, 0.98, slope));
  if (snow > 0.01) out.lerp(PALETTE.snow, snow * 0.48);

  // Shoreline: wet stone, sand, and reed-coloured margins.
  if (waterInfo && waterInfo.strength > 0.02) {
    const nearWater = waterInfo.water ? 1 : smoothstep(0.06, 0.85, waterInfo.strength);
    tmpB.copy(waterInfo.kind === 'fjord' ? PALETTE.rockDark : PALETTE.sand).lerp(PALETTE.mud, 0.35 + n * 0.1);
    out.lerp(tmpB, clamp(nearWater, 0, 0.86));
  }

  // Rail corridor verge: dry, stony, a little worn.
  const cx = routeCenterX(z);
  const lat = Math.abs(x - cx);
  const verge = 1 - smoothstep(25, 58, lat);
  if (verge > 0.01) out.lerp(PALETTE.gravel, verge * 0.22);

  // Very far land should melt toward the atmospheric colour. Fog handles
  // most of it, but a little baked haze keeps silhouettes soft.
  out.r = clamp(out.r, 0, 1);
  out.g = clamp(out.g, 0, 1);
  out.b = clamp(out.b, 0, 1);
  return out;
}

/* ------------------------------------------------------------------
   Detail textures
------------------------------------------------------------------- */

function makeGroundTextures() {
  const size = 256;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = colorCanvas.height = size;
  const bCanvas = document.createElement('canvas');
  bCanvas.width = bCanvas.height = size;
  const cctx = colorCanvas.getContext('2d');
  const bctx = bCanvas.getContext('2d');
  const cimg = cctx.createImageData(size, size);
  const bimg = bctx.createImageData(size, size);
  const rnd = mulberry32(WORLD_SEED + 991);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const n1 = fbm2(x * 0.045, y * 0.045, 3, 401) * 0.5 + 0.5;
      const n2 = fbm2(x * 0.23, y * 0.23, 2, 431) * 0.5 + 0.5;
      const grain = (rnd() - 0.5) * 0.08;
      const blade = Math.max(0, Math.sin(x * 1.8 + n1 * 8.0) - 0.86) * 0.28;
      const v = clamp(0.68 + n1 * 0.15 + n2 * 0.08 + grain + blade, 0.53, 0.94);
      cimg.data[i] = Math.round(v * 252);
      cimg.data[i + 1] = Math.round(v * 255);
      cimg.data[i + 2] = Math.round(v * 238);
      cimg.data[i + 3] = 255;
      const bv = clamp(0.48 + n2 * 0.24 + n1 * 0.17 + grain * 2.4, 0.25, 0.85);
      bimg.data[i] = Math.round(bv * 255);
      bimg.data[i + 1] = Math.round(bv * 255);
      bimg.data[i + 2] = Math.round(bv * 255);
      bimg.data[i + 3] = 255;
    }
  }
  cctx.putImageData(cimg, 0, 0);
  bctx.putImageData(bimg, 0, 0);
  const map = new THREE.CanvasTexture(colorCanvas);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const bump = new THREE.CanvasTexture(bCanvas);
  bump.wrapS = bump.wrapT = THREE.RepeatWrapping;
  bump.anisotropy = 4;
  return { map, bump };
}

let groundAssets = null;

export function getTerrainMaterial() {
  if (!groundAssets) groundAssets = makeGroundTextures();
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: groundAssets.map,
    bumpMap: groundAssets.bump,
    bumpScale: 0.5,
    roughness: 0.96,
    metalness: 0.0
  });
  mat.envMapIntensity = 0.3;
  return mat;
}

export function getFarTerrainMaterial(fogColor = '#c8d1c9') {
  return new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 1,
    metalness: 0,
    flatShading: false,
    fog: true
  });
}

/* ------------------------------------------------------------------
   Geometry
------------------------------------------------------------------- */

function buildChunkObject(ix, iz, material, scatterBuilder) {
  const size = TERRAIN_CONFIG.chunkSize;
  const seg = TERRAIN_CONFIG.segments;
  const originX = ix * size;
  const originZ = iz * size;
  const step = size / seg;
  const n = seg + 1;
  const vertexCount = n * n;
  const positions = new Float32Array(vertexCount * 3);
  const colors = new Float32Array(vertexCount * 3);
  const uvs = new Float32Array(vertexCount * 2);
  const indices = new Uint32Array(seg * seg * 6);
  const heights = new Float32Array(vertexCount);
  const waterInfoGrid = new Array(vertexCount);
  const cx = originX + size / 2;
  const cz = originZ + size / 2;
  const region = regionAt(cz);

  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const idx = j * n + i;
      const localX = i * step;
      const localZ = j * step;
      const wx = originX + localX;
      const wz = originZ + localZ;
      const h = terrainHeight(wx, wz);
      heights[idx] = h;
      positions[idx * 3] = localX;
      positions[idx * 3 + 1] = h;
      positions[idx * 3 + 2] = localZ;
      uvs[idx * 2] = wx / 11.5;
      uvs[idx * 2 + 1] = wz / 11.5;
      waterInfoGrid[idx] = waterAndShoreAt(wx, wz);
    }
  }

  let ptr = 0;
  for (let j = 0; j < seg; j++) {
    for (let i = 0; i < seg; i++) {
      const a = j * n + i;
      const b = a + 1;
      const c = a + n;
      const d = c + 1;
      indices[ptr++] = a;
      indices[ptr++] = c;
      indices[ptr++] = b;
      indices[ptr++] = b;
      indices[ptr++] = c;
      indices[ptr++] = d;
    }
  }

  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const idx = j * n + i;
      const wx = originX + i * step;
      const wz = originZ + j * step;
      const h = heights[idx];
      const hL = heights[j * n + Math.max(0, i - 1)];
      const hR = heights[j * n + Math.min(n - 1, i + 1)];
      const hD = heights[Math.max(0, j - 1) * n + i];
      const hU = heights[Math.min(n - 1, j + 1) * n + i];
      const slope = Math.min(1.3, Math.hypot((hR - hL) / (2 * step), (hU - hD) / (2 * step)));
      colorForTerrain(wx, wz, h, slope, waterInfoGrid[idx], color);
      colors[idx * 3] = color.r;
      colors[idx * 3 + 1] = color.g;
      colors[idx * 3 + 2] = color.b;
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = `terrain-${ix}-${iz}`;
  mesh.receiveShadow = true;
  mesh.castShadow = false;
  mesh.matrixAutoUpdate = false;
  mesh.position.set(originX, 0, originZ);
  mesh.updateMatrix();
  mesh.userData.chunk = { ix, iz, size, originX, originZ, cx, cz, region, heights };
  return {
    mesh,
    chunk: {
      ix,
      iz,
      centerX: cx,
      centerZ: cz,
      region,
      mesh,
      scatter: null,
      originX,
      originZ,
      step,
      segments: seg,
      heights
    }
  };
}

/* ------------------------------------------------------------------
   Terrain manager
------------------------------------------------------------------- */

export class TerrainManager {
  constructor(scene, options = {}) {
    this.scene = scene;
    this.material = getTerrainMaterial();
    this.farMaterial = getFarTerrainMaterial();
    this.chunks = new Map();
    this.queue = [];
    this.farMesh = null;
    this.farCenter = new THREE.Vector2(999999, 999999);
    this.scatterManager = options.scatterManager || null;
    this.lastCenterKey = '';
    this.visibleProps = options.props || null;
    this.farSeed = 0;
  }

  key(ix, iz) {
    return `${ix},${iz}`;
  }

  computeDesired(player) {
    const { chunkSize, xRadius, zBehind, zAhead } = TERRAIN_CONFIG;
    const centerIX = Math.floor(player.x / chunkSize);
    const centerIZ = Math.floor(player.z / chunkSize);
    const desired = new Map();
    for (let dz = -zBehind; dz <= zAhead; dz++) {
      for (let dx = -xRadius; dx <= xRadius; dx++) {
        const ix = centerIX + dx;
        const iz = centerIZ + dz;
        const wx = (ix + 0.5) * chunkSize;
        const wz = (iz + 0.5) * chunkSize;
        const dist = Math.hypot(wx - player.x, wz - player.z);
        desired.set(this.key(ix, iz), { ix, iz, dist });
      }
    }
    return desired;
  }

  preload(player) {
    const desired = this.computeDesired(player);
    const sorted = [...desired.values()].sort((a, b) => a.dist - b.dist);
    for (const item of sorted) {
      this.addChunk(item.ix, item.iz);
    }
    this.ensureFarMesh(player, true);
  }

  addChunk(ix, iz) {
    const key = this.key(ix, iz);
    if (this.chunks.has(key)) return;
    const { mesh, chunk } = buildChunkObject(ix, iz, this.material, null);
    this.scene.add(mesh);
    this.chunks.set(key, chunk);
    if (this.scatterManager) this.scatterManager.onChunkAdded(chunk);
  }

  removeChunk(key) {
    const chunk = this.chunks.get(key);
    if (!chunk) return;
    this.scene.remove(chunk.mesh);
    chunk.mesh.geometry.dispose();
    if (this.scatterManager) this.scatterManager.onChunkRemoved(chunk);
    this.chunks.delete(key);
  }

  ensureFarMesh(player, force = false) {
    const snap = 220;
    const cx = Math.round(player.x / snap) * snap;
    const cz = Math.round(player.z / snap) * snap;
    if (!force && this.farMesh && Math.hypot(cx - this.farCenter.x, cz - this.farCenter.y) < 440) return;
    if (this.farMesh) {
      this.scene.remove(this.farMesh);
      this.farMesh.geometry.dispose();
      this.farMesh = null;
    }
    this.farCenter.set(cx, cz);
    this.farMesh = this.buildFarRing(cx, cz);
    this.scene.add(this.farMesh);
  }

  buildFarRing(cx, cz) {
    const angles = 160;
    const radial = 72;
    const inner = 1050;
    const outer = 8600;
    const positions = new Float32Array(angles * radial * 3);
    const colors = new Float32Array(angles * radial * 3);
    const heights = new Float32Array(angles * radial);
    const radii = new Float32Array(radial);
    const indices = [];
    const ringRadius = (r) => inner * Math.pow(outer / inner, r / (radial - 1));
    for (let j = 0; j < radial; j++) radii[j] = ringRadius(j);
    for (let j = 0; j < radial; j++) {
      const radius = radii[j];
      for (let i = 0; i < angles; i++) {
        const angle = (i / angles) * Math.PI * 2;
        const x = cx + Math.cos(angle) * radius;
        const z = cz + Math.sin(angle) * radius;
        let h = terrainHeight(x, z, { flatten: false }) - 1.2;
        const rise = smoothstep(1100, 5200, radius);
        if (rise > 0.001) {
          const peaks = ridged2(x * 0.0004 + 8.3, z * 0.00032 - 4.7, 5, WORLD_SEED + 517);
          const finePeaks = ridged2(x * 0.00105 - 3.1, z * 0.00086 + 6.2, 4, WORLD_SEED + 541);
          h += rise * (55 + Math.pow(peaks, 1.35) * 330 + Math.pow(finePeaks, 1.6) * 95);
        }
        const idx = j * angles + i;
        heights[idx] = h;
        positions[idx * 3] = Math.cos(angle) * radius;
        positions[idx * 3 + 1] = h;
        positions[idx * 3 + 2] = Math.sin(angle) * radius;
      }
    }
    // Actual local slope makes the range read as folded, weather-beaten
    // country rather than a smooth painted dune.
    for (let j = 0; j < radial; j++) {
      const radius = radii[j];
      const arcStep = Math.max(8, (Math.PI * 2 * radius) / angles);
      const radialStep = j === 0 ? radii[1] - radii[0] : j === radial - 1 ? radius - radii[j - 1] : (radii[j + 1] - radii[j - 1]) * 0.5;
      for (let i = 0; i < angles; i++) {
        const idx = j * angles + i;
        const prev = (i + angles - 1) % angles;
        const next = (i + 1) % angles;
        const hL = heights[j * angles + prev];
        const hR = heights[j * angles + next];
        const hIn = heights[Math.max(0, j - 1) * angles + i];
        const hOut = heights[Math.min(radial - 1, j + 1) * angles + i];
        const slope = Math.min(1.35, Math.hypot((hR - hL) / (2 * arcStep), (hOut - hIn) / (2 * radialStep)));
        const angle = (i / angles) * Math.PI * 2;
        const x = cx + Math.cos(angle) * radius;
        const z = cz + Math.sin(angle) * radius;
        colorForTerrain(x, z, heights[idx], slope, null, color);
        const haze = smoothstep(900, 6200, radius) * 0.55;
        tmpA.copy(PALETTE.far);
        color.lerp(tmpA, haze);
        // A touch of cool shade on the shadow side of each fold.
        const shade = 0.86 + 0.14 * Math.max(0, Math.cos(angle - 0.5));
        color.multiplyScalar(shade);
        colors[idx * 3] = color.r;
        colors[idx * 3 + 1] = color.g;
        colors[idx * 3 + 2] = color.b;
      }
    }
    for (let j = 0; j < radial - 1; j++) {
      for (let i = 0; i < angles; i++) {
        const ni = (i + 1) % angles;
        const a = j * angles + i;
        const b = j * angles + ni;
        const c = (j + 1) * angles + i;
        const d = (j + 1) * angles + ni;
        indices.push(a, c, b, b, c, d);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    const mesh = new THREE.Mesh(geo, this.farMaterial);
    mesh.name = 'far-terrain';
    mesh.position.set(cx, 0, cz);
    mesh.receiveShadow = false;
    mesh.castShadow = false;
    mesh.frustumCulled = false;
    return mesh;
  }

  update(player, dt) {
    const desired = this.computeDesired(player);
    let changed = false;

    // Remove out-of-range chunks.
    for (const key of this.chunks.keys()) {
      if (!desired.has(key)) {
        this.removeChunk(key);
        changed = true;
      }
    }

    // Add missing chunks closest-first, a few per frame.
    const missing = [];
    for (const item of desired.values()) {
      if (!this.chunks.has(this.key(item.ix, item.iz))) missing.push(item);
    }
    missing.sort((a, b) => a.dist - b.dist);
    const budget = missing.length > 30 ? 6 : 3;
    for (let i = 0; i < Math.min(budget, missing.length); i++) {
      this.addChunk(missing[i].ix, missing[i].iz);
      changed = true;
    }

    this.ensureFarMesh(player);
    if (changed && this.scatterManager) this.scatterManager.rebuild(player);
    if (changed && this.visibleProps) this.visibleProps.updateChunks();
  }

  findChunkAt(x, z) {
    return this.chunks.get(this.key(Math.floor(x / TERRAIN_CONFIG.chunkSize), Math.floor(z / TERRAIN_CONFIG.chunkSize)));
  }

  dispose() {
    for (const key of [...this.chunks.keys()]) this.removeChunk(key);
    if (this.farMesh) {
      this.scene.remove(this.farMesh);
      this.farMesh.geometry.dispose();
      this.farMesh = null;
    }
  }
}
