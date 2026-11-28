import {
  START_Z,
  TRACK_GAUGE,
  LANES,
  STATION_FIRST_Z,
  STATION_INTERVAL,
  BRIDGE_FIRST_Z,
  BRIDGE_INTERVAL,
  SWITCH_FIRST_Z,
  SWITCH_INTERVAL,
  STATION_NAMES,
  STATION_TYPES,
  BRIDGE_TYPES,
  REGIONS,
  WORLD_SEED
} from '../core/config.js';
import { hash1, clamp, lerp } from '../core/math.js';

const TAU = Math.PI * 2;

/* ------------------------------------------------------------------
   The line is an analytic, unbounded curve. It is the backbone of the
   entire world: terrain drains toward it, stations are pinned to it and
   the train integrates its speed along it.
------------------------------------------------------------------- */

export function routeCenterX(z) {
  return (
    58 * Math.sin(z * 0.00063 + 0.5) +
    24 * Math.sin(z * 0.00162 + 2.25) +
    7.5 * Math.sin(z * 0.0043 + 0.95) +
    3.1 * Math.sin(z * 0.0117 + 2.8)
  );
}

export function routeCenterDx(z) {
  return (
    58 * 0.00063 * Math.cos(z * 0.00063 + 0.5) +
    24 * 0.00162 * Math.cos(z * 0.00162 + 2.25) +
    7.5 * 0.0043 * Math.cos(z * 0.0043 + 0.95) +
    3.1 * 0.0117 * Math.cos(z * 0.0117 + 2.8)
  );
}

export function routeCenterDdx(z) {
  return (
    -58 * 0.00063 * 0.00063 * Math.sin(z * 0.00063 + 0.5) -
    24 * 0.00162 * 0.00162 * Math.sin(z * 0.00162 + 2.25) -
    7.5 * 0.0043 * 0.0043 * Math.sin(z * 0.0043 + 0.95) -
    3.1 * 0.0117 * 0.0117 * Math.sin(z * 0.0117 + 2.8)
  );
}

// Rail top elevation.
export function routeY(z) {
  return (
    37 +
    6.8 * Math.sin(z * 0.00081 + 1.4) +
    3.1 * Math.sin(z * 0.00225 + 3.6) +
    1.1 * Math.sin(z * 0.0068 + 0.25)
  );
}

export function routeDy(z) {
  return (
    6.8 * 0.00081 * Math.cos(z * 0.00081 + 1.4) +
    3.1 * 0.00225 * Math.cos(z * 0.00225 + 3.6) +
    1.1 * 0.0068 * Math.cos(z * 0.0068 + 0.25)
  );
}

export function pathPoint(z, out = { x: 0, y: 0, z: 0 }) {
  out.x = routeCenterX(z);
  out.y = routeY(z);
  out.z = z;
  return out;
}

export function pathTangent(z, out = { x: 0, y: 0, z: 0 }) {
  const dx = routeCenterDx(z);
  const dy = routeDy(z);
  const inv = 1 / Math.hypot(dx, dy, 1);
  out.x = dx * inv;
  out.y = dy * inv;
  out.z = inv;
  return out;
}

export function pathRight(z, out = { x: 0, y: 0, z: 0 }) {
  const dx = routeCenterDx(z);
  const inv = 1 / Math.hypot(dx, 1);
  // Looking along +z, screen-right is -x. Return the driver's right so
  // lane labels, the chase camera and the map all agree with the view.
  out.x = -inv;
  out.y = 0;
  out.z = dx * inv;
  return out;
}

export function pathYaw(z) {
  return Math.atan2(routeCenterDx(z), 1);
}

export function pathCurvature(z) {
  const dx = routeCenterDx(z);
  const ddx = routeCenterDdx(z);
  return Math.abs(ddx) / Math.pow(1 + dx * dx, 1.5);
}

export function pathGrade(z) {
  return routeDy(z) / Math.sqrt(1 + routeCenterDx(z) ** 2);
}

export function lanePosition(z, offset = 0, lift = 0) {
  return {
    x: routeCenterX(z) + offset / Math.sqrt(1 + routeCenterDx(z) ** 2),
    y: routeY(z) + lift,
    z: z - (offset * routeCenterDx(z)) / Math.sqrt(1 + routeCenterDx(z) ** 2)
  };
}

export function laneWorldOffset(z, offset) {
  const right = pathRight(z);
  return { x: right.x * offset, z: right.z * offset };
}

export function laneIndexForOffset(offset) {
  let best = 0;
  let bestD = Infinity;
  LANES.forEach((lane, i) => {
    const d = Math.abs(lane.offset - offset);
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  });
  return best;
}

/* ------------------------------------------------------------------
   Stations
------------------------------------------------------------------- */

export function stationJitter(index) {
  if (index === 0) return 0;
  return (hash1(index * 17 + 3, WORLD_SEED) * 74 - 37);
}

export function stationCenterZ(index) {
  return STATION_FIRST_Z + index * STATION_INTERVAL + stationJitter(index);
}

const stationCache = new Map();

export function stationAt(index) {
  const safe = Number.isFinite(index) ? Math.trunc(index) : 0;
  if (stationCache.has(safe)) return stationCache.get(safe);
  const type = STATION_TYPES[((safe % STATION_TYPES.length) + STATION_TYPES.length) % STATION_TYPES.length];
  const name = STATION_NAMES[((safe % STATION_NAMES.length) + STATION_NAMES.length) % STATION_NAMES.length];
  const centerZ = stationCenterZ(safe);
  const station = {
    kind: 'station',
    index: safe,
    centerZ,
    length: 250,
    halfLength: 125,
    name,
    type,
    code: `DL ${String(((safe % 89) + 89) % 89 + 1).padStart(2, '0')}`,
    region: regionAt(centerZ),
    arrival: hash1(safe + 91, WORLD_SEED) * 0.18 + 0.08
  };
  if (stationCache.size > 700) stationCache.clear();
  stationCache.set(safe, station);
  return station;
}

export function nearestStationIndex(z) {
  return Math.round((z - STATION_FIRST_Z) / STATION_INTERVAL);
}

export function nextStation(z, includeCurrent = true) {
  let idx = Math.round((z - STATION_FIRST_Z) / STATION_INTERVAL);
  let station = stationAt(idx);
  while (station.centerZ < z - (includeCurrent ? station.halfLength : 0)) {
    idx += 1;
    station = stationAt(idx);
  }
  return station;
}

export function previousStation(z) {
  let idx = Math.round((z - STATION_FIRST_Z) / STATION_INTERVAL);
  let station = stationAt(idx);
  while (station.centerZ + station.halfLength > z) {
    idx -= 1;
    station = stationAt(idx);
  }
  return station;
}

export function nextStationAhead(z, minimumDistance = 18) {
  let idx = Math.round((z - STATION_FIRST_Z) / STATION_INTERVAL);
  let station = stationAt(idx);
  while (station.centerZ <= z + minimumDistance) {
    idx += 1;
    station = stationAt(idx);
  }
  return station;
}

export function previousStationAt(z) {
  let idx = Math.round((z - STATION_FIRST_Z) / STATION_INTERVAL);
  let station = stationAt(idx);
  while (station.centerZ > z - 10) {
    idx -= 1;
    station = stationAt(idx);
  }
  return station;
}

export function nextSwitchAhead(z, minimumDistance = 15) {
  let idx = Math.floor((z - SWITCH_FIRST_Z) / SWITCH_INTERVAL) - 1;
  for (let k = 0; k < 6; k++) {
    const sw = switchAt(idx + k);
    if (sw.centerZ > z + minimumDistance) return sw;
  }
  return switchAt(idx + 6);
}

export function stationsInRange(zMin, zMax, buffer = 180) {
  const starts = Math.floor((zMin - STATION_FIRST_Z) / STATION_INTERVAL) - 1;
  const ends = Math.ceil((zMax - STATION_FIRST_Z) / STATION_INTERVAL) + 1;
  const out = [];
  for (let i = starts; i <= ends; i++) {
    const s = stationAt(i);
    if (s.centerZ + s.halfLength + buffer > zMin && s.centerZ - s.halfLength - buffer < zMax) out.push(s);
  }
  return out;
}

export function stationContaining(z, extra = 0) {
  const base = nearestStationIndex(z);
  for (let i = base - 1; i <= base + 1; i++) {
    const station = stationAt(i);
    if (Math.abs(z - station.centerZ) < station.halfLength + extra) return station;
  }
  return null;
}

/* ------------------------------------------------------------------
   Bridges & watersheds
------------------------------------------------------------------- */

export const WATER_KINDS = ['lake', 'river', 'river', 'valley', 'fjord', 'lake', 'river', 'lake', 'valley', 'river', 'fjord', 'river'];
const BRIDGE_LENGTHS = [300, 272, 246, 318, 286, 334, 326, 348, 306, 290, 336, 300, 322, 288, 310];

function overlapsStation(centerZ, halfLength) {
  const station = stationAt(nearestStationIndex(centerZ));
  return Math.abs(centerZ - station.centerZ) < halfLength + station.halfLength + 110;
}

export function bridgeSlotCenterZ(i) {
  return BRIDGE_FIRST_Z + i * BRIDGE_INTERVAL + (hash1(i * 29 + 5, WORLD_SEED) * 54 - 27);
}

const bridgeCache = new Map();

export function bridgeAt(index) {
  const i = Math.trunc(index);
  if (bridgeCache.has(i)) return bridgeCache.get(i);
  const centerZ = bridgeSlotCenterZ(i);
  const length = BRIDGE_LENGTHS[((i % BRIDGE_LENGTHS.length) + BRIDGE_LENGTHS.length) % BRIDGE_LENGTHS.length] + (hash1(i * 31, WORLD_SEED) * 32 - 16);
  const halfLength = length / 2;
  if (overlapsStation(centerZ, halfLength)) {
    if (bridgeCache.size > 700) bridgeCache.clear();
    bridgeCache.set(i, null);
    return null;
  }
  const kind = WATER_KINDS[((i % WATER_KINDS.length) + WATER_KINDS.length) % WATER_KINDS.length];
  const type = BRIDGE_TYPES[((i % BRIDGE_TYPES.length) + BRIDGE_TYPES.length) % BRIDGE_TYPES.length];
  const waterY = routeY(centerZ) - (kind === 'fjord' ? 28 + hash1(i + 7, WORLD_SEED) * 10 : kind === 'valley' ? 24 + hash1(i + 13, WORLD_SEED) * 12 : kind === 'lake' ? 16 + hash1(i + 17, WORLD_SEED) * 8 : 13 + hash1(i + 23, WORLD_SEED) * 8);
  const centerX = routeCenterX(centerZ);
  const angle = (hash1(i + 71, WORLD_SEED) * 2 - 1) * 0.34;
  const surfaceWidth = kind === 'river' ? 68 + hash1(i + 31, WORLD_SEED) * 52 : kind === 'fjord' ? 150 + hash1(i + 41, WORLD_SEED) * 75 : kind === 'lake' ? 110 + hash1(i + 51, WORLD_SEED) * 80 : 60;
  const lakeRx = kind === 'lake' ? 470 + hash1(i + 63, WORLD_SEED) * 330 : kind === 'fjord' ? 660 + hash1(i + 67, WORLD_SEED) * 280 : 0;
  const lakeRz = kind === 'lake' ? 125 + hash1(i + 73, WORLD_SEED) * 60 : kind === 'fjord' ? 130 + hash1(i + 79, WORLD_SEED) * 52 : 0;
  const offset = kind === 'lake' ? (hash1(i + 83, WORLD_SEED) * 2 - 1) * 150 : kind === 'fjord' ? (hash1(i + 89, WORLD_SEED) * 2 - 1) * 80 : 0;
  const bridge = {
    kind: 'bridge',
    index: i,
    centerZ,
    centerX,
    startZ: centerZ - halfLength,
    endZ: centerZ + halfLength,
    length,
    halfLength,
    type,
    waterKind: kind,
    waterY,
    waterWidth: surfaceWidth,
    lakeRx,
    lakeRz,
    lakeOffsetX: offset,
    angle,
    clearance: routeY(centerZ) - waterY,
    region: regionAt(centerZ),
    name: type.name,
    clearanceHeight: routeY(centerZ) - waterY
  };
  if (bridgeCache.size > 700) bridgeCache.clear();
  bridgeCache.set(i, bridge);
  return bridge;
}

export function bridgesInRange(zMin, zMax, buffer = 80) {
  const start = Math.floor((zMin - BRIDGE_FIRST_Z) / BRIDGE_INTERVAL) - 2;
  const end = Math.ceil((zMax - BRIDGE_FIRST_Z) / BRIDGE_INTERVAL) + 2;
  const out = [];
  for (let i = start; i <= end; i++) {
    const b = bridgeAt(i);
    if (!b) continue;
    if (b.endZ + buffer > zMin && b.startZ - buffer < zMax) out.push(b);
  }
  return out;
}

export function nearbyBridgeCandidates(z) {
  const start = Math.floor((z - BRIDGE_FIRST_Z) / BRIDGE_INTERVAL) - 2;
  const end = start + 5;
  const out = [];
  for (let i = start; i <= end; i++) {
    const b = bridgeAt(i);
    if (!b) continue;
    if (Math.abs(z - b.centerZ) < 760) out.push(b);
  }
  return out;
}

export function bridgeContaining(z, extra = 0) {
  for (const b of nearbyBridgeCandidates(z)) {
    if (z > b.startZ - extra && z < b.endZ + extra) return b;
  }
  return null;
}

export function nextBridge(z) {
  let idx = Math.floor((z - BRIDGE_FIRST_Z) / BRIDGE_INTERVAL) - 1;
  for (let k = 0; k < 8; k++) {
    const b = bridgeAt(idx + k);
    if (b && b.startZ > z + 4) return b;
  }
  return null;
}

// z of the centre of a river as it passes a given world x.
export function riverCenterZ(bridge, x) {
  const dx = x - bridge.centerX;
  return bridge.centerZ + dx * bridge.angle + Math.sin(dx * 0.0042 + bridge.index * 0.7) * 18 + Math.sin(dx * 0.011 + 1.3) * 6;
}

export function lakeLocal(x, z, bridge) {
  const dx = x - (bridge.centerX + bridge.lakeOffsetX);
  const dz = z - bridge.centerZ;
  const r = Math.hypot(dx / bridge.lakeRx, dz / bridge.lakeRz);
  return { dx, dz, r };
}

/* ------------------------------------------------------------------
   Crossovers. We draw a steel turnout at regular intervals and let the
   train slide to the selected road as it reaches the frog.
------------------------------------------------------------------- */

const switchCache = new Map();

export function switchAt(index) {
  const i = Math.trunc(index);
  if (switchCache.has(i)) return switchCache.get(i);
  const centerZ = SWITCH_FIRST_Z + i * SWITCH_INTERVAL + (hash1(i + 123, WORLD_SEED) * 18 - 9);
  const sw = {
    kind: 'switch',
    index: i,
    centerZ,
    startZ: centerZ - 36,
    endZ: centerZ + 36,
    serial: `SW-${String(((i % 900) + 900) % 900 + 100)}`
  };
  switchCache.set(i, sw);
  return sw;
}

export function nextSwitch(z, minimumDistance = 12) {
  let idx = Math.floor((z - SWITCH_FIRST_Z) / SWITCH_INTERVAL) - 1;
  for (let k = 0; k < 6; k++) {
    const s = switchAt(idx + k);
    if (s.centerZ > z + minimumDistance) return s;
  }
  return switchAt(idx + 6);
}

export function previousSwitch(z) {
  let idx = Math.floor((z - SWITCH_FIRST_Z) / SWITCH_INTERVAL);
  let s = switchAt(idx);
  while (s.centerZ >= z) {
    idx -= 1;
    s = switchAt(idx);
  }
  return s;
}

/* ------------------------------------------------------------------
   Regions
------------------------------------------------------------------- */

const regionCache = new Map();

export function regionAt(z) {
  const raw = Math.floor((z + 940) / 2620);
  if (regionCache.has(raw)) return regionCache.get(raw);
  const idx = ((raw % REGIONS.length) + REGIONS.length) % REGIONS.length;
  const region = { ...REGIONS[idx], index: raw };
  if (regionCache.size > 300) regionCache.clear();
  regionCache.set(raw, region);
  return region;
}

export function biomeAt(z, x = null) {
  const region = regionAt(z);
  return region.biome;
}

/* ------------------------------------------------------------------
   Track section helpers
------------------------------------------------------------------- */

export function sampleLine(z, xOffsets = [0], step = 3) {
  const points = [];
  for (let dz = -step; dz <= step; dz += step) {
    const zz = z + dz;
    points.push({ x: routeCenterX(zz), z: zz, offset: xOffsets[0] });
  }
  return points;
}

export function stationPlatformZone(z, extra = 0) {
  const s = stationContaining(z, extra);
  return !!s;
}

export function lineDistanceToCurve(z) {
  return Math.sqrt(1 + routeCenterDx(z) ** 2);
}

export const path = {
  routeCenterX,
  routeY,
  routeCenterDx,
  routeDy,
  pathPoint,
  pathTangent,
  pathRight,
  pathYaw,
  pathGrade,
  pathCurvature,
  lanePosition,
  laneWorldOffset
};
