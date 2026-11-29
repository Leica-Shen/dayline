import * as THREE from 'three';
import { MeshBuilder } from '../core/meshBuilder.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { getTrainBodyMaps, makeDecalTexture } from './trainTextures.js';
import { lanePosition, pathYaw, pathCurvature, routeY } from '../world/path.js';
import { clamp, lerp, smoothstep, damp } from '../core/math.js';

const CAR_LENGTH = 23.4;
const CAR_PITCH = 24.2;
const CAR_WIDTH = 3.26;
const HALF_WIDTH = CAR_WIDTH / 2;
const CENTER_Y = 2.18;
const HALF_HEIGHT = 1.64;

function superellipse(angle, power = 3.1) {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return [
    Math.sign(c) * Math.pow(Math.abs(c), 2 / power),
    Math.sign(s) * Math.pow(Math.abs(s), 2 / power)
  ];
}

const SHAPE_INFO = {
  fuxing: { nose: 0.46, tipWidth: 0.30, tipHeight: 0.52, brow: 0.22 },
  shinkansen: { nose: 0.54, tipWidth: 0.10, tipHeight: 0.40, brow: 0.24 },
  ice: { nose: 0.35, tipWidth: 0.23, tipHeight: 0.52, brow: 0.27 },
  azuma: { nose: 0.39, tipWidth: 0.18, tipHeight: 0.45, brow: 0.26 }
};

function shellProfile(shape, isLead, isTail, z) {
  const info = SHAPE_INFO[shape] || SHAPE_INFO.fuxing;
  const half = CAR_LENGTH / 2;
  const noseLength = CAR_LENGTH * info.nose;
  const frontT = clamp((z - (half - noseLength)) / noseLength);
  const backT = clamp(((-half + noseLength) - z) / noseLength);
  let squeeze = 0;
  let noseT = 0;
  if (isLead) {
    noseT = smoothstep(0.035, 1, frontT);
    squeeze = Math.pow(noseT, 1.04);
  }
  if (isTail) {
    const t = smoothstep(0.035, 1, backT);
    if (t > squeeze) squeeze = Math.pow(t, 1.03);
    if (t > noseT) noseT = t;
  }
  // Only the extreme car ends receive the tumblehome fillet; the running
  // shell keeps a full, flat flank for the window band and doors.
  const endFillet = Math.min(
    smoothstep(0, 0.52, z + half),
    smoothstep(0, 0.52, half - z)
  );
  const fillet = lerp(0.90, 1, endFillet);
  const widthScale = (1 - squeeze * (1 - info.tipWidth)) * fillet;
  const heightScale = 1 - squeeze * (1 - info.tipHeight) * 0.45;
  const roofDrop = squeeze * (1 - info.brow) * 0.84;
  const centerY = CENTER_Y - squeeze * 0.31;
  const bottomLift = squeeze * 0.48;
  return { widthScale, heightScale, roofDrop, centerY, noseT, squeeze, bottomLift, u: (z + half) / CAR_LENGTH };
}

function shellPoint(profile, angle) {
  const [sx, sy] = superellipse(angle, angle > Math.PI ? 3.45 : 2.85);
  const x = HALF_WIDTH * sx * profile.widthScale;
  let y = profile.centerY + HALF_HEIGHT * sy * profile.heightScale;
  if (sy > 0) {
    y -= profile.roofDrop;
  } else {
    // The nose underside sweeps up toward the coupler instead of keeping the
    // full carbody depth all the way to the tip.
    y += profile.bottomLift * (0.35 + 0.65 * Math.pow(Math.abs(sx), 0.55));
  }
  return { x, y };
}

function makeCarShell(shape, isLead, isTail) {
  const longitudinal = 56;
  const radial = 32;
  const positions = [];
  const uvs = [];
  const bodyIndices = [];
  const glassIndices = [];
  const isGlass = (z, y, front = false) => {
    if (!isLead || z <= 2.78) return false;
    if (front && z > 7.8) return y > 1.72;
    return y > 2.26;
  };
  const pushIndices = (z, y, a, b, c, front = false) => {
    const target = isGlass(z, y, front) ? glassIndices : bodyIndices;
    target.push(a, b, c);
  };
  const profileAt = (z) => shellProfile(shape, isLead, isTail, z);
  for (let i = 0; i <= longitudinal; i++) {
    const z = -CAR_LENGTH / 2 + (i / longitudinal) * CAR_LENGTH;
    const profile = profileAt(z);
    for (let j = 0; j < radial; j++) {
      const angle = (j / radial) * Math.PI * 2;
      const p = shellPoint(profile, angle);
      positions.push(p.x, p.y, z);
      uvs.push(j / radial, i / longitudinal);
    }
  }
  for (let i = 0; i < longitudinal; i++) {
    for (let j = 0; j < radial; j++) {
      const jn = (j + 1) % radial;
      const a = i * radial + j;
      const b = i * radial + jn;
      const c = (i + 1) * radial + j;
      const d = (i + 1) * radial + jn;
      const z = -CAR_LENGTH / 2 + ((i + 0.5) / longitudinal) * CAR_LENGTH;
      const y = (positions[a * 3 + 1] + positions[b * 3 + 1] + positions[c * 3 + 1] + positions[d * 3 + 1]) / 4;
      const ax = positions[a * 3], ay = positions[a * 3 + 1], az = positions[a * 3 + 2];
      const bx = positions[b * 3], by = positions[b * 3 + 1], bz = positions[b * 3 + 2];
      const cx = positions[c * 3], cy = positions[c * 3 + 1], cz = positions[c * 3 + 2];
      const abx = bx - ax, aby = by - ay, abz = bz - az;
      const acx = cx - ax, acy = cy - ay, acz = cz - az;
      const nz = abx * acy - aby * acx;
      const frontFacing = Math.abs(nz) > 0.36 * Math.hypot(abx, aby, abz) * Math.hypot(acx, acy, acz);
      pushIndices(z, y, a, c, b, frontFacing);
      pushIndices(z, y, b, c, d, frontFacing);
    }
  }
  // A short set of shrinking tip rings rounds the front instead of leaving a
  // flat vertical disk. This is what gives the nose its low, polished point.
  const lastRingStart = longitudinal * radial;
  const pFront = profileAt(CAR_LENGTH / 2);
  const frontCenterY = pFront.centerY + 0.02;
  let prevStart = lastRingStart;
  const tipStages = [
    { dz: 0.035, scale: 0.88, lift: 0.006 },
    { dz: 0.085, scale: 0.68, lift: 0.018 },
    { dz: 0.145, scale: 0.45, lift: 0.034 },
    { dz: 0.205, scale: 0.22, lift: 0.052 }
  ];
  for (const stage of tipStages) {
    const newStart = positions.length / 3;
    for (let j = 0; j < radial; j++) {
      const baseIndex = lastRingStart + j;
      const bx = positions[baseIndex * 3];
      const by = positions[baseIndex * 3 + 1];
      positions.push(bx * stage.scale, frontCenterY + (by - frontCenterY) * stage.scale + stage.lift, CAR_LENGTH / 2 + stage.dz);
      uvs.push(j / radial, 1.0);
    }
    for (let j = 0; j < radial; j++) {
      const jn = (j + 1) % radial;
      const a = prevStart + j;
      const b = prevStart + jn;
      const c = newStart + j;
      const d = newStart + jn;
      const z = CAR_LENGTH / 2 + stage.dz;
      const y = (positions[a * 3 + 1] + positions[b * 3 + 1] + positions[c * 3 + 1] + positions[d * 3 + 1]) / 4;
      pushIndices(z, y, a, c, b, true);
      pushIndices(z, y, b, c, d, true);
    }
    prevStart = newStart;
  }
  const frontCenter = positions.length / 3;
  positions.push(0, frontCenterY + 0.055, CAR_LENGTH / 2 + 0.24);
  uvs.push(0.5, 1.0);
  for (let j = 0; j < radial; j++) {
    const jn = (j + 1) % radial;
    const frontA = prevStart + j;
    const frontB = prevStart + jn;
    const y = (positions[frontCenter * 3 + 1] + positions[frontA * 3 + 1] + positions[frontB * 3 + 1]) / 3;
    pushIndices(CAR_LENGTH / 2 + 0.24, y, frontCenter, frontA, frontB, true);
  }
  const backCenter = positions.length / 3;
  const pBack = profileAt(-CAR_LENGTH / 2);
  positions.push(0, pBack.centerY + 0.02, -CAR_LENGTH / 2);
  uvs.push(0.5, 0.0);
  for (let j = 0; j < radial; j++) {
    const jn = (j + 1) % radial;
    bodyIndices.push(backCenter, jn, j);
  }
  const makeGeometry = (index) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    g.setIndex(index);
    g.computeVertexNormals();
    g.computeBoundingSphere();
    return g;
  };
  return {
    body: makeGeometry(bodyIndices),
    glass: glassIndices.length ? makeGeometry(glassIndices) : null
  };
}

/**
 * A conformal cab canopy cut directly from the front shell. The old model used
 * a flat dark oval pasted onto a white nose; this patch follows the actual
 * aerodynamic surface, so the windscreen, roof and A-pillar read as one piece
 * from every exterior camera. A second line mesh traces the boundary as a
 * brushed-silver surround.
 */
function makeNoseCanopy(shape) {
  const info = SHAPE_INFO[shape] || SHAPE_INFO.fuxing;
  const longitudinal = 56;
  const radial = 32;
  const half = CAR_LENGTH / 2;
  const noseLen = CAR_LENGTH * info.nose;
  const tipStart = half - noseLen;
  const grid = [];
  for (let i = 0; i <= longitudinal; i++) {
    const z = -half + (i / longitudinal) * CAR_LENGTH;
    const profile = shellProfile(shape, true, false, z);
    grid[i] = [];
    for (let j = 0; j < radial; j++) {
      const angle = (j / radial) * Math.PI * 2;
      const p = shellPoint(profile, angle);
      grid[i][j] = new THREE.Vector3(p.x, p.y, z);
    }
  }
  const selected = [];
  const isSelected = (i, j) => {
    const jn = (j + 1) % radial;
    const a = grid[i][j], b = grid[i][jn], c = grid[i + 1][j], d = grid[i + 1][jn];
    const z = (a.z + b.z + c.z + d.z) / 4;
    const y = (a.y + b.y + c.y + d.y) / 4;
    const x = (a.x + b.x + c.x + d.x) / 4;
    const ab = new THREE.Vector3().subVectors(b, a);
    const ac = new THREE.Vector3().subVectors(c, a);
    const n = new THREE.Vector3().crossVectors(ac, ab).normalize();
    // A continuous upper-nose glazing patch. Selecting by normal alone left
    // a white ring/hole at the very front; this region is closed.
    if (z < 7.35) return false;
    if (y < 2.02) return false;
    return true;
  };
  for (let i = 0; i < longitudinal; i++) {
    for (let j = 0; j < radial; j++) {
      if (isSelected(i, j)) selected.push([i, j]);
    }
  }
  if (!selected.length) return null;
  const positions = [];
  const indices = [];
  const edgeCount = new Map();
  const edgePoints = new Map();
  const addEdge = (a, b, pa, pb) => {
    const key = a < b ? `${a}:${b}` : `${b}:${a}`;
    edgeCount.set(key, (edgeCount.get(key) || 0) + 1);
    edgePoints.set(key, [pa, pb]);
  };
  const vid = (i, j) => i * radial + j;
  for (const [i, j] of selected) {
    const jn = (j + 1) % radial;
    const ia = vid(i, j), ib = vid(i, jn), ic = vid(i + 1, j), id = vid(i + 1, jn);
    const p = [grid[i][j], grid[i][jn], grid[i + 1][j], grid[i + 1][jn]];
    const base = positions.length / 3;
    const fa = p[0], fb = p[1], fc = p[2], fd = p[3];
    for (const q of p) {
      const dir = new THREE.Vector3(q.x, q.y - CENTER_Y, q.z).normalize();
      positions.push(q.x + dir.x * 0.075, q.y + dir.y * 0.075, q.z + dir.z * 0.075);
    }
    indices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
    addEdge(ia, ib, p[0], p[1]);
    addEdge(ib, id, p[1], p[3]);
    addEdge(id, ic, p[3], p[2]);
    addEdge(ic, ia, p[2], p[0]);
  }
  // Extend the visor over the rounded tip rings. The shell nose continues
  // beyond z=half; a flat cap at z=half would sit behind the white tip and
  // leave exactly the blank oval this rebuild removes.
  const L = longitudinal;
  const tipCenterProfile = shellProfile(shape, true, false, half);
  const tipCenterY = tipCenterProfile.centerY + 0.02;
  const tipStages = [
    { dz: 0.035, scale: 0.88, lift: 0.006 },
    { dz: 0.085, scale: 0.68, lift: 0.018 },
    { dz: 0.145, scale: 0.45, lift: 0.034 },
    { dz: 0.205, scale: 0.22, lift: 0.052 }
  ];
  let prevTipRing = grid[L].map((p) => p.clone());
  for (const stage of tipStages) {
    const ring = grid[L].map((p) => new THREE.Vector3(
      p.x * stage.scale,
      tipCenterY + (p.y - tipCenterY) * stage.scale + stage.lift,
      half + stage.dz
    ));
    for (let j = 0; j < radial; j++) {
      const jn = (j + 1) % radial;
      const a = prevTipRing[j], b = prevTipRing[jn], c = ring[j], d = ring[jn];
      const avgY = (a.y + b.y + c.y + d.y) / 4;
      if (avgY < -2) continue;
      const base = positions.length / 3;
      for (const q of [a, c, b, d]) {
        const dir = new THREE.Vector3(q.x, q.y - CENTER_Y, q.z - half + 0.22).normalize();
        positions.push(q.x + dir.x * 0.05, q.y + dir.y * 0.05, q.z + dir.z * 0.06);
      }
      indices.push(base, base + 1, base + 2, base + 2, base + 1, base + 3);
    }
    prevTipRing = ring;
  }
  const tipPoint = new THREE.Vector3(0, tipCenterY + 0.055, half + 0.24);
  for (let j = 0; j < radial; j++) {
    const jn = (j + 1) % radial;
    const a = prevTipRing[j], b = prevTipRing[jn];
    const avgY = (a.y + b.y + tipPoint.y) / 3;
    if (avgY < 0.2) continue;
    const base = positions.length / 3;
    for (const q of [tipPoint, a, b]) {
      const dir = new THREE.Vector3(q.x, q.y - CENTER_Y, q.z - half + 0.22).normalize();
      positions.push(q.x + dir.x * 0.055, q.y + dir.y * 0.055, q.z + dir.z * 0.065);
    }
    indices.push(base, base + 1, base + 2);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const linePositions = [];
  for (const [key, count] of edgeCount) {
    if (count !== 1) continue;
    const [a, b] = edgePoints.get(key);
    // Push the silver frame a touch off the shell, along its outward normal.
    for (const q of [a, b]) {
      const dir = new THREE.Vector3(q.x, q.y - CENTER_Y, q.z).normalize();
      linePositions.push(q.x + dir.x * 0.04, q.y + dir.y * 0.04, q.z + dir.z * 0.04);
    }
  }
  const lineGeo = new THREE.BufferGeometry();
  lineGeo.setAttribute('position', new THREE.Float32BufferAttribute(linePositions, 3));
  return { glass: geo, frame: lineGeo };
}

/**
 * A closed upper-front glazing cap. The previous visor was a band cut from
 * the shell and left the white tip cap exposed as a bright oval in the
 * middle of the black nose. This duplicates the actual rounded tip surface
 * and offsets it forward, so the windshield is one continuous dark surface.
 */
function makeFrontCapGlass(shape) {
  const half = CAR_LENGTH / 2;
  const profile = shellProfile(shape, true, false, half);
  const centerY = profile.centerY + 0.02;
  const base = [];
  for (let j = 0; j < 32; j++) {
    const a = (j / 32) * Math.PI * 2;
    const p = shellPoint(profile, a);
    base.push(new THREE.Vector3(p.x, p.y, half));
  }
  const stages = [
    { dz: 0.035, scale: 0.88, lift: 0.006 },
    { dz: 0.085, scale: 0.68, lift: 0.018 },
    { dz: 0.145, scale: 0.45, lift: 0.034 },
    { dz: 0.205, scale: 0.22, lift: 0.052 }
  ];
  const pushPoint = (q, arr) => {
    const dir = new THREE.Vector3(q.x, q.y - CENTER_Y, q.z).normalize();
    arr.push(q.x + dir.x * 0.025, q.y + dir.y * 0.025, q.z + 0.115);
  };
  const positions = [];
  const indices = [];
  let prev = base;
  for (const stage of stages) {
    const ring = base.map((p) => new THREE.Vector3(p.x * stage.scale, centerY + (p.y - centerY) * stage.scale + stage.lift, half + stage.dz));
    for (let j = 0; j < 32; j++) {
      const jn = (j + 1) % 32;
      const a = prev[j], b = prev[jn], c = ring[j], d = ring[jn];
      const avgY = (a.y + b.y + c.y + d.y) / 4;
      if (avgY < 1.92) continue;
      const baseIndex = positions.length / 3;
      pushPoint(a, positions); pushPoint(c, positions); pushPoint(b, positions); pushPoint(d, positions);
      indices.push(baseIndex, baseIndex + 1, baseIndex + 2, baseIndex + 2, baseIndex + 1, baseIndex + 3);
    }
    prev = ring;
  }
  const tip = new THREE.Vector3(0, centerY + 0.055, half + 0.24);
  for (let j = 0; j < 32; j++) {
    const jn = (j + 1) % 32;
    const a = prev[j], b = prev[jn];
    if ((a.y + b.y + tip.y) / 3 < 1.95) continue;
    const baseIndex = positions.length / 3;
    pushPoint(tip, positions); pushPoint(a, positions); pushPoint(b, positions);
    indices.push(baseIndex, baseIndex + 1, baseIndex + 2);
  }
  if (!indices.length) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * The final front visor: a shallow, trapezoidal windscreen that covers the
 * rounded white tip cap. It is deliberately small and dished back at the
 * edges so it reads as part of the nose rather than a round porthole.
 */
function makeFrontVisor(shape) {
  const half = CAR_LENGTH / 2;
  const cols = 10;
  const rows = 3;
  const make = (scale = 1, zOffset = 0) => {
    const positions = [];
    const indices = [];
    for (let j = 0; j <= rows; j++) {
      const v = j / rows;
      const y = lerp(2.20, 2.98, v);
      const halfWidth = lerp(0.74, 0.54, v) * scale;
      for (let i = 0; i <= cols; i++) {
        const u = i / cols;
        const x = (u * 2 - 1) * halfWidth;
        const edge = Math.abs(u * 2 - 1);
        const z = half + 0.245 + zOffset + (1 - edge * edge) * 0.030 + (1 - v) * 0.012;
        positions.push(x, y, z);
      }
    }
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        const a = j * (cols + 1) + i;
        const b = a + 1;
        const c = a + cols + 1;
        const d = c + 1;
        indices.push(a, c, b, b, c, d);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    g.setIndex(indices);
    g.computeVertexNormals();
    return g;
  };
  return { glass: make(1.0, 0.020), frame: make(1.10, 0.004) };
}

/**
 * A small, slightly dished front windscreen at the very tip. The rounded
 * shell cap was still visible as a bright oval even with the upper patch;
 * this covers the cap itself, while a chrome ring keeps the glazing readable
 * as a framed window rather than a black sticker.
 */
function makeFrontWindscreen(shape) {
  const half = CAR_LENGTH / 2;
  const seg = 48;
  const centerY = 2.52;
  const rx = 0.92;
  const ry = 0.60;
  const zBase = half + 0.252;
  const positions = [];
  const indices = [];
  const ring = (scale, zLift) => {
    const out = [];
    for (let i = 0; i < seg; i++) {
      const a = (i / seg) * Math.PI * 2;
      out.push(new THREE.Vector3(Math.cos(a) * rx * scale, centerY + Math.sin(a) * ry * scale, zBase + zLift));
    }
    return out;
  };
  const buildRing = (inner, outer, zLift) => {
    const a = ring(inner, zLift);
    const b = ring(outer, zLift);
    for (let i = 0; i < seg; i++) {
      const j = (i + 1) % seg;
      const base = positions.length / 3;
      positions.push(a[i].x, a[i].y, a[i].z, b[i].x, b[i].y, b[i].z, a[j].x, a[j].y, a[j].z, b[j].x, b[j].y, b[j].z);
      indices.push(base, base + 1, base + 2, base + 2, base + 1, base + 3);
    }
  };
  // Chrome surround first, glass on top.
  buildRing(0.98, 1.10, 0.006);
  const frameGeo = new THREE.BufferGeometry();
  frameGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  frameGeo.setIndex(indices);
  frameGeo.computeVertexNormals();

  const gp = [];
  const gi = [];
  const center = new THREE.Vector3(0, centerY, zBase + 0.025);
  gp.push(center.x, center.y, center.z);
  for (let i = 0; i < seg; i++) {
    const a = (i / seg) * Math.PI * 2;
    gp.push(Math.cos(a) * rx, centerY + Math.sin(a) * ry, zBase + 0.014);
  }
  for (let i = 0; i < seg; i++) {
    const j = (i + 1) % seg;
    gi.push(0, 1 + i, 1 + j);
  }
  const glassGeo = new THREE.BufferGeometry();
  glassGeo.setAttribute('position', new THREE.Float32BufferAttribute(gp, 3));
  glassGeo.setIndex(gi);
  glassGeo.computeVertexNormals();
  return { glass: glassGeo, frame: frameGeo };
}

/**
 * Curved cab side glazing built parametrically on the actual shell. The
 * earlier version selected arbitrary shell faces by their normal; at the
 * narrowing nose those faces ended up inside the body and were invisible.
 * Here every column asks the shell for its outermost side point at a given
 * height, so the glass follows the tumblehome and remains exposed.
 */
function makeCabSideGlass(shape) {
  const half = CAR_LENGTH / 2;
  const z0 = 2.72;
  const z1 = 11.25;
  const columns = 28;
  const rows = 7;
  const pointAt = (z, targetY, side) => {
    const profile = shellProfile(shape, true, false, z);
    const center = profile.centerY;
    let lo = 0;
    let hi = Math.PI / 2;
    if (targetY < center) { lo = -Math.PI / 2; hi = 0; }
    for (let k = 0; k < 16; k++) {
      const mid = (lo + hi) * 0.5;
      const p = shellPoint(profile, mid);
      if (p.y < targetY) lo = mid; else hi = mid;
    }
    const p = shellPoint(profile, (lo + hi) * 0.5);
    return new THREE.Vector3(side * Math.abs(p.x), p.y, z);
  };
  const build = (zStart, zEnd, yBottom, yTop, endInset, offset) => {
    const positions = [];
    const indices = [];
    const grid = [];
    for (let i = 0; i <= columns; i++) {
      const t = i / columns;
      const z = zStart + (zEnd - zStart) * t;
      const rake = smoothstep(0.55, 1.0, t);
      const bottom = yBottom + rake * 0.045;
      const top = yTop - rake * 0.10;
      grid[i] = [];
      for (let j = 0; j <= rows; j++) {
        const r = j / rows;
        // Rounded front/rear ends of the window.
        const endRound = Math.min(1, t / 0.06, (1 - t) / 0.06);
        const yy = bottom + (top - bottom) * r + (1 - Math.min(1, endRound)) * (0.5 - r) * 0.10;
        for (const side of [-1, 1]) {
          const p = pointAt(z, yy, side);
          const radial = new THREE.Vector3(p.x, p.y - CENTER_Y, p.z).normalize();
          grid[i][j * 2 + (side > 0 ? 1 : 0)] = new THREE.Vector3(
            p.x + radial.x * offset,
            p.y + radial.y * offset,
            p.z + radial.z * offset
          );
        }
      }
    }
    for (let i = 0; i < columns; i++) {
      for (let j = 0; j < rows; j++) {
        for (const s of [0, 1]) {
          const a = grid[i][j * 2 + s];
          const b = grid[i][(j + 1) * 2 + s];
          const c = grid[i + 1][j * 2 + s];
          const d = grid[i + 1][(j + 1) * 2 + s];
          if (!a || !b || !c || !d) continue;
          const base = positions.length / 3;
          for (const q of [a, c, b, d]) positions.push(q.x, q.y, q.z);
          if (s === 0) indices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
          else indices.push(base, base + 1, base + 2, base + 2, base + 1, base + 3);
        }
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  };
  return {
    glass: build(z0 + 0.08, z1 - 0.08, 2.35, 2.95, 0, 0.075),
    frame: build(z0, z1, 2.27, 3.04, 0, 0.040)
  };
}

function makeMaterials(train) {
  const bodyMaps = getTrainBodyMaps();
  const body = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(train.body),
    map: bodyMaps.map,
    roughnessMap: bodyMaps.roughnessMap,
    roughness: 0.40,
    metalness: 0.28,
    clearcoat: 0.96,
    clearcoatRoughness: 0.14,
    envMapIntensity: 1.45,
    side: THREE.DoubleSide
  });
  const accent = new THREE.MeshStandardMaterial({
    color: new THREE.Color(train.accent),
    roughness: 0.32,
    metalness: 0.2,
    envMapIntensity: 0.8
  });
  const pinstripe = new THREE.MeshStandardMaterial({
    color: new THREE.Color(train.accentSecondary),
    roughness: 0.35,
    metalness: 0.42
  });
  const glass = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(train.window),
    roughness: 0.24,
    metalness: 0.30,
    clearcoat: 0.78,
    clearcoatRoughness: 0.2,
    emissive: new THREE.Color('#071216'),
    emissiveIntensity: 0.12,
    envMapIntensity: 0.55
  });
  const roof = new THREE.MeshStandardMaterial({
    color: new THREE.Color(train.roof),
    roughness: 0.78,
    metalness: 0.16
  });
  const metal = new THREE.MeshStandardMaterial({
    color: '#333936',
    roughness: 0.47,
    metalness: 0.7
  });
  const wheel = new THREE.MeshStandardMaterial({
    color: '#242723',
    roughness: 0.49,
    metalness: 0.8
  });
  const light = new THREE.MeshStandardMaterial({
    color: '#fff3d2',
    emissive: '#ffe4ad',
    emissiveIntensity: 1.5,
    roughness: 0.3
  });
  const tail = new THREE.MeshStandardMaterial({
    color: '#7b1f1b',
    emissive: '#b33227',
    emissiveIntensity: 1.7,
    roughness: 0.4
  });
  const gasket = new THREE.MeshStandardMaterial({
    color: '#101412',
    roughness: 0.68,
    metalness: 0.12
  });
  const rim = new THREE.MeshStandardMaterial({
    color: '#9b9b91',
    roughness: 0.34,
    metalness: 0.85,
    envMapIntensity: 1.1
  });
  const bellows = new THREE.MeshStandardMaterial({
    color: '#171b19',
    roughness: 0.92,
    metalness: 0.04
  });
  const decal = new THREE.MeshStandardMaterial({
    map: makeDecalTexture(train),
    transparent: true,
    alphaTest: 0.12,
    roughness: 0.42,
    metalness: 0.05,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    depthWrite: false
  });
  const sheenRight = makeSheenMaterial(false);
  const sheenLeft = makeSheenMaterial(true);
  const canopy = new THREE.MeshPhysicalMaterial({
    color: '#0a1418',
    // Keep the cab glazing dark. A near-mirror canopy turned the low sun into
    // a white oval that read as a hole in the nose from the front camera.
    roughness: 0.36,
    metalness: 0.16,
    clearcoat: 0.42,
    clearcoatRoughness: 0.28,
    envMapIntensity: 0.55,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2
  });
  return { body, accent, pinstripe, glass, roof, metal, wheel, light, tail, decal, bodyMaps, gasket, rim, bellows, sheenRight, sheenLeft, canopy };
}

function makeGlowTexture(color = '#fff4d4') {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,250,1)');
  g.addColorStop(0.12, 'rgba(255,246,219,.92)');
  g.addColorStop(0.38, 'rgba(255,220,160,.3)');
  g.addColorStop(1, 'rgba(255,200,120,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

let lightGlowMap = null;
let windowSheenTexture = null;

function makeWindowSheenTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 96;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createLinearGradient(0, 0, 0, 96);
  grad.addColorStop(0, 'rgba(180,203,212,.55)');
  grad.addColorStop(0.42, 'rgba(137,164,170,.16)');
  grad.addColorStop(1, 'rgba(53,61,58,.02)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 96);
  // Diagonal faint cabin reflections and window mullion glints.
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 7; i++) {
    const x = -100 + i * 104;
    const g = ctx.createLinearGradient(x, 96, x + 120, 0);
    g.addColorStop(0, 'rgba(235,217,184,0)');
    g.addColorStop(0.5, `rgba(235,217,184,${0.03 + i * 0.008})`);
    g.addColorStop(1, 'rgba(235,217,184,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x, 8, 120, 80);
  }
  ctx.globalCompositeOperation = 'source-over';
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  return tex;
}

function makeSheenMaterial(flip) {
  if (!windowSheenTexture) windowSheenTexture = makeWindowSheenTexture();
  const tex = windowSheenTexture.clone();
  tex.needsUpdate = true;
  tex.wrapS = THREE.RepeatWrapping;
  tex.repeat.x = 2.2;
  if (flip) tex.offset.x = 0.37;
  return new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    opacity: 0.26,
    depthWrite: false,
    blending: THREE.NormalBlending,
    side: THREE.DoubleSide
  });
}

function buildAxleAssembly(materials) {
  const b = new MeshBuilder(materials);
  b.cylinder(0.07, 0.07, 2.46, 10, 0, 0, 0, 0, 0, Math.PI / 2, 'metal');
  for (const side of [-1, 1]) {
    b.cylinder(0.475, 0.475, 0.15, 22, side * 1.41, 0, 0, 0, 0, Math.PI / 2, 'wheel');
    b.cylinder(0.30, 0.30, 0.17, 18, side * 1.49, 0, 0, 0, 0, Math.PI / 2, 'rim');
    b.cylinder(0.10, 0.10, 0.19, 10, side * 1.55, 0, 0, 0, 0, Math.PI / 2, 'metal');
    b.cylinder(0.36, 0.36, 0.035, 18, side * 1.58, 0, 0, 0, 0, Math.PI / 2, 'metal');
  }
  // Brake discs just inside the wheels.
  for (const side of [-1, 1]) {
    b.cylinder(0.31, 0.31, 0.035, 18, side * 1.22, 0, 0, 0, 0, Math.PI / 2, 'rim');
  }
  return b.build({ name: 'axle', castShadow: true, receiveShadow: true });
}

function makeSideRibbon(shape, isLead, isTail, side, z0, z1, yBase, height, off, materialKey, isWindow = false, sweepScale = 1) {
  const samples = 52;
  const positions = [];
  const uvs = [];
  const indices = [];
  const info = SHAPE_INFO[shape] || SHAPE_INFO.fuxing;
  const half = CAR_LENGTH / 2;
  const noseLen = CAR_LENGTH * info.nose;
  for (let i = 0; i <= samples; i++) {
    const z = lerp(z0, z1, i / samples);
    const profile = shellProfile(shape, isLead, isTail, z);
    const noseT = clamp((z - (half - noseLen)) / noseLen);
    const sweep = isLead && !isWindow ? smoothstep(0.30, 1, noseT) * 0.28 * sweepScale : 0;
    const y = yBase + sweep - (isWindow ? profile.roofDrop * 0.55 : 0);
    const x = side * (HALF_WIDTH * profile.widthScale + off);
    positions.push(x, y - height * 0.5, z, x, y + height * 0.5, z);
    uvs.push(0, 0, 0, 1);
  }
  for (let i = 0; i < samples; i++) {
    const a = i * 2;
    const b = a + 2;
    if (side > 0) {
      indices.push(a, a + 1, b + 1, a, b + 1, b);
    } else {
      indices.push(a, b + 1, a + 1, a, b, b + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

function buildCar(train, materials, isLead, isTail, hasPantograph, index = 0) {
  const shape = SHAPE_INFO[train.shape] || SHAPE_INFO.fuxing;
  const builder = new MeshBuilder(materials);
  const shell = makeCarShell(train.shape, isLead, isTail);
  builder.add(shell.body, null, 'body');
  if (shell.glass) builder.add(shell.glass, null, 'canopy');

  // Underframe, equipment and skirt.
  builder.box(2.66, 0.34, CAR_LENGTH - 2.2, 0, 0.74, 0, 0, 0, 0, 'metal');
  builder.box(2.5, 0.18, CAR_LENGTH - 3.2, 0, 0.92, 0, 0, 0, 0, 'metal');
  for (const z of [-7.8, -3.6, 1.4, 6.1]) {
    builder.box(1.22, 0.54, 1.45, 0, 0.76, z, 0, 0, 0, 'metal');
    for (let r = 0; r < 4; r++) {
      builder.box(1.24, 0.025, 0.035, 0, 0.55, z - 0.5 + r * 0.34, 0, 0, 0, 'rim');
    }
  }

  // Bogies: side frames, springs, dampers and axle boxes. The wheels are
  // separate assemblies so they can spin with the train.
  const axles = [];
  for (const bogieZ of [-7.3, 7.3]) {
    builder.box(2.2, 0.30, 3.15, 0, 0.68, bogieZ, 0, 0, 0, 'metal');
    for (const side of [-1, 1]) {
      builder.box(0.22, 0.48, 3.35, side * 1.15, 0.66, bogieZ, 0, 0, 0, 'metal');
      for (const az of [-1, 1]) {
        builder.cylinder(0.12, 0.12, 0.42, 8, side * 1.0, 0.82, bogieZ + az * 1.1, Math.PI / 2, 0, 0, 'rim');
        builder.cylinder(0.055, 0.055, 0.7, 8, side * 1.22, 0.55, bogieZ + az * 0.78, 0.34, 0, 0, 'metal');
        builder.box(0.24, 0.38, 0.36, side * 1.26, 0.46, bogieZ + az * 1.1, 0, 0, 0, 'metal');
      }
    }
  }

  // Body-coloured lower skirt, hiding most of the black underframe at the
  // normal viewing angle while keeping the bogies visible.
  for (const side of [-1, 1]) {
    // A continuous silver skirt, as on the reference car; the bogies remain
    // visible below it instead of a row of crude cut-outs.
    builder.box(0.055, 0.78, CAR_LENGTH - 2.0, side * (HALF_WIDTH - 0.10), 1.07, 0, 0, 0, 0, 'body');
    builder.box(0.035, 0.045, CAR_LENGTH - 2.2, side * (HALF_WIDTH - 0.045), 1.49, 0, 0, 0, 0, 'gasket');
    for (const z of [-7.3, 7.3]) {
      builder.box(0.06, 0.26, 2.35, side * (HALF_WIDTH - 0.045), 0.76, z, 0, 0, 0, 'gasket');
      builder.box(0.05, 0.08, 2.5, side * (HALF_WIDTH - 0.03), 0.64, z, 0, 0, 0, 'metal');
    }
  }

  // Continuous dark glazing band, the way modern high-speed stock actually
  // reads from the side. It is split around the doors, then divided by fine
  // mullions and framed with a brushed metal sill.
  for (let side = -1; side <= 1; side += 2) {
    const segments = [];
    if (!isLead && !isTail) {
      segments.push([-10.85, -8.00], [-6.80, 6.80], [8.00, 10.85]);
    } else if (isLead) {
      segments.push([-10.85, 2.8]);
    } else {
      segments.push([-7.95, 10.85]);
    }
    for (const [z0, z1] of segments) {
      const length = z1 - z0;
      const mid = (z0 + z1) * 0.5;
      builder.box(0.030, 0.66, length + 0.06, side * (HALF_WIDTH + 0.010), 2.62, mid, 0, 0, 0, 'gasket');
      builder.box(0.036, 0.53, length, side * (HALF_WIDTH + 0.018), 2.62, mid, 0, 0, 0, 'glass');
      builder.box(0.032, 0.045, length + 0.08, side * (HALF_WIDTH + 0.030), 2.95, mid, 0, 0, 0, 'rim');
      builder.box(0.032, 0.035, length + 0.08, side * (HALF_WIDTH + 0.030), 2.29, mid, 0, 0, 0, 'rim');
      const mullions = Math.max(1, Math.round(length / 2.35));
      for (let m = 0; m < mullions; m++) {
        const mz = z0 + (length / mullions) * (m + 0.5);
        builder.box(0.028, 0.55, 0.045, side * (HALF_WIDTH + 0.034), 2.62, mz, 0, 0, 0, 'metal');
      }
    }
    // A slim door-adjacent window frame, on the middle cars.
    if (!isLead && !isTail) {
      for (const doorZ of [-7.4, 7.4]) {
        builder.box(0.034, 0.63, 1.12, side * (HALF_WIDTH + 0.028), 2.62, doorZ, 0, 0, 0, 'gasket');
      }
    }
    // Doors, only on the middle cars.
    if (!isLead && !isTail) {
      for (const doorZ of [-7.4, 7.4]) {
        builder.box(0.036, 1.90, 1.08, side * (HALF_WIDTH + 0.012), 1.72, doorZ, 0, 0, 0, 'gasket');
        builder.box(0.042, 1.81, 0.94, side * (HALF_WIDTH + 0.022), 1.72, doorZ, 0, 0, 0, 'body');
        builder.box(0.045, 0.58, 0.42, side * (HALF_WIDTH + 0.030), 2.45, doorZ - 0.02, 0, 0, 0, 'glass');
        builder.box(0.05, 0.07, 0.24, side * (HALF_WIDTH + 0.045), 1.67, doorZ + 0.29, 0, 0, 0, 'rim');
        builder.box(0.05, 0.18, 0.06, side * (HALF_WIDTH + 0.046), 1.50, doorZ - 0.35, 0, 0, 0, 'pinstripe');
      }
    }
    // Continuous livery ribbons rather than a row of little boxes: the red
    // band and gold pinstripe stay unbroken around the nose sweep.
    builder.add(makeSideRibbon(train.shape, isLead, isTail, side, -CAR_LENGTH / 2 + 0.45, CAR_LENGTH / 2 - 0.28, 2.10, 0.22, 0.038, 'accent'), null, 'accent');
    builder.add(makeSideRibbon(train.shape, isLead, isTail, side, -CAR_LENGTH / 2 + 0.45, CAR_LENGTH / 2 - 0.42, 1.94, 0.036, 0.041, 'pinstripe'), null, 'pinstripe');
    if (isLead) {
      // Silver surround where the flat passenger glazing hands over to the
      // curved cab window. This makes the side window read as a window, not a
      // long black decal ending in white.
      builder.add(makeSideRibbon(train.shape, isLead, isTail, side, 2.78, 10.28, 2.235, 0.024, 0.052, 'rim', false, 0), null, 'rim');
      builder.add(makeSideRibbon(train.shape, isLead, isTail, side, 2.78, 9.35, 2.985, 0.020, 0.046, 'rim', false, 0), null, 'rim');
    }
    // Two narrow trim lines below the window band.
    builder.box(0.012, 0.018, CAR_LENGTH - 2.5, side * (HALF_WIDTH + 0.006), 2.24, 0, 0, 0, 0, 'metal');
    // The cab side window continues the glazing into the nose instead of
    // stopping at an abrupt white break.
    // Painted body panel joints: barely visible up close, essential for
    // breaking up the long white flank at normal viewing distance.
    for (const seamZ of [-10.35, -4.85, 0, 4.85, 10.35]) {
      builder.box(0.010, 0.53, 0.012, side * (HALF_WIDTH + 0.004), 1.34, seamZ, 0, 0, 0, 'metal');
    }
    builder.box(0.008, 0.012, CAR_LENGTH - 2.2, side * (HALF_WIDTH + 0.004), 1.57, 0, 0, 0, 0, 'gasket');
    builder.box(0.030, 0.045, 0.44, side * (HALF_WIDTH + 0.010), 1.04, -5.9, 0, 0, 0, 'metal');
    builder.box(0.030, 0.045, 0.44, side * (HALF_WIDTH + 0.010), 1.04, 5.9, 0, 0, 0, 'metal');
  }

  // Roof: main fairing, AC units, vents, antenna and cable ducts.
  builder.box(2.52, 0.26, 9.4, 0, 3.88, -1.2, 0, 0, 0, 'roof');
  for (const acz of [-8.1, -2.8, 4.3, 8.0]) {
    builder.box(1.38, 0.14, 1.08, 0, 3.95, acz, 0, 0, 0, 'roof');
    for (let r = 0; r < 5; r++) {
      builder.box(1.30, 0.012, 0.055, 0, 4.03, acz - 0.38 + r * 0.19, 0, 0, 0, 'metal');
    }
    builder.box(0.32, 0.04, 0.55, 0.42, 4.03, acz + 0.20, 0, 0, 0, 'gasket');
  }
  builder.box(0.22, 0.11, 10.8, 0, 4.03, -0.4, 0, 0, 0, 'metal');
  builder.cylinder(0.055, 0.075, 0.9, 8, 0.72, 4.25, -6.0, 0, 0, 0, 'metal');
  builder.cylinder(0.035, 0.035, 1.25, 6, -0.85, 4.45, 2.4, 0, 0, 0, 'metal');
  builder.box(0.5, 0.16, 0.58, 0, 4.06, 6.75, 0, 0, 0, 'metal');
  builder.cylinder(0.028, 0.028, 0.72, 6, -1.15, 4.02, -8.7, 0, 0, 0.4, 'metal');
  for (const z of [-9.8, -6.0, 1.6, 9.4]) {
    builder.box(2.44, 0.045, 0.08, 0, 3.73, z, 0, 0, 0, 'metal');
  }

  // Cab nose details: glass surround, wipers, lamp pods and service hatch.
  if (isLead) {
    for (const side of [-1, 1]) {
      builder.box(0.07, 0.75, 0.16, side * 0.93, 2.78, CAR_LENGTH / 2 - 1.05, -0.42, 0, 0, 'gasket');
      builder.box(0.48, 0.20, 0.12, side * 0.64, 1.36, CAR_LENGTH / 2 - 0.46, -0.12, 0, 0, 'metal');
      builder.box(0.32, 0.11, 0.05, side * 0.64, 1.36, CAR_LENGTH / 2 - 0.39, 0, 0, 0, 'light');
      builder.box(0.55, 0.055, 0.04, side * 0.92, 1.23, CAR_LENGTH / 2 - 0.39, 0, 0, 0, 'pinstripe');
    }
    // Destination strip and a small service hatch.
    builder.box(1.15, 0.14, 0.045, 0, 2.25, CAR_LENGTH / 2 - 0.62, 0, 0, 0, 'light');
    builder.box(0.80, 0.25, 0.035, 0, 1.12, CAR_LENGTH / 2 - 0.22, 0, 0, 0, 'metal');
    builder.box(0.92, 0.20, 0.022, 0, 3.03, CAR_LENGTH / 2 - 0.95, 0, 0, 0, 'metal');
    // A red/gold livery slash across the lower nose and a dark coupler hatch.
    builder.box(0.94, 0.060, 0.08, 0, 1.80, CAR_LENGTH / 2 - 0.02, -0.04, 0, 0, 'accent');
    builder.box(0.84, 0.020, 0.07, 0, 1.71, CAR_LENGTH / 2 + 0.27, -0.04, 0, 0, 'pinstripe');
    builder.box(1.18, 0.10, 0.12, 0, 1.16, CAR_LENGTH / 2 - 0.06, 0, 0, 0, 'metal');
    builder.box(1.25, 0.16, 0.14, 0, 1.27, CAR_LENGTH / 2 - 0.08, 0, 0, 0, 'body');
    builder.box(0.54, 0.23, 0.07, 0, 0.92, CAR_LENGTH / 2 - 0.05, -0.02, 0, 0, 'gasket');
    builder.box(0.38, 0.035, 0.08, 0, 1.06, CAR_LENGTH / 2 - 0.01, 0, 0, 0, 'metal');
    // Cab roof horn.
    builder.cylinder(0.045, 0.06, 0.36, 8, 0.85, 4.28, CAR_LENGTH / 2 - 2.6, Math.PI / 2, 0, 0, 'metal');
  }
  if (isTail) {
    builder.box(0.55, 0.18, 0.05, -1.0, 1.50, -CAR_LENGTH / 2 + 0.40, 0, 0, 0, 'tail');
    builder.box(0.55, 0.18, 0.05, 1.0, 1.50, -CAR_LENGTH / 2 + 0.40, 0, 0, 0, 'tail');
    builder.box(1.65, 0.62, 0.07, 0, 2.78, -CAR_LENGTH / 2 + 0.74, 0.38, Math.PI, 0, 'glass');
  }

  // Inter-car rubber gangway, at the rear (-z) of every car except the tail.
  // Forward is +z; putting this at the nose produced the old black front wall.
  if (!isTail) {
    builder.box(2.20, 2.35, 0.62, 0, 2.0, -CAR_LENGTH / 2 - 0.30, 0, 0, 0, 'bellows');
    for (const side of [-1, 1]) {
      for (let r = 0; r < 5; r++) {
        builder.box(0.10, 2.28, 0.07, side * 1.08, 2.0, -CAR_LENGTH / 2 - 0.12 - r * 0.12, 0, 0, 0, 'metal');
      }
    }
  }

  // Pantograph: a more legible single-arm unit with insulators.
  if (hasPantograph) {
    const baseY = 4.04;
    builder.box(1.65, 0.10, 0.72, 0, baseY, -3.1, 0, 0, 0, 'metal');
    for (const x of [-0.62, 0.62]) {
      builder.cylinder(0.12, 0.14, 0.22, 8, x, baseY + 0.12, -3.1, 0, 0, 0, 'roof');
      builder.cylinder(0.08, 0.08, 0.20, 8, x, baseY + 0.30, -3.1, 0, 0, 0, 'metal');
    }
    builder.cylinderBetween(new THREE.Vector3(-0.65, baseY + 0.35, -3.1), new THREE.Vector3(0.38, baseY + 1.28, -2.12), 0.035, 6, 'metal');
    builder.cylinderBetween(new THREE.Vector3(0.38, baseY + 1.28, -2.12), new THREE.Vector3(-0.20, baseY + 2.13, -1.05), 0.030, 6, 'metal');
    builder.cylinderBetween(new THREE.Vector3(-0.65, baseY + 0.35, -3.1), new THREE.Vector3(-0.27, baseY + 1.91, -1.35), 0.025, 6, 'metal');
    builder.box(2.35, 0.075, 0.11, 0, baseY + 2.18, -1.0, 0, 0, 0, 'metal');
    builder.box(1.95, 0.03, 0.17, 0, baseY + 2.23, -1.0, 0, 0, 0, 'rim');
    builder.cylinderBetween(new THREE.Vector3(-0.95, baseY + 2.05, -1.0), new THREE.Vector3(-0.95, baseY + 2.32, -1.0), 0.02, 5, 'metal');
    builder.cylinderBetween(new THREE.Vector3(0.95, baseY + 2.05, -1.0), new THREE.Vector3(0.95, baseY + 2.32, -1.0), 0.02, 5, 'metal');
  }

  const carGroup = builder.build({ name: 'train-car', castShadow: true, receiveShadow: true });
  carGroup.userData.hasPantograph = hasPantograph;
  carGroup.userData.isLead = isLead;
  carGroup.userData.isTail = isTail;
  carGroup.userData.index = index;

  // Axles are separate so they can rotate independently of the body.
  const axleList = [];
  for (const bogieZ of [-7.3, 7.3]) {
    for (const axleZ of [-1.0, 1.0]) {
      const assembly = buildAxleAssembly(materials);
      assembly.position.set(0, 0.47, bogieZ + axleZ);
      carGroup.add(assembly);
      axleList.push(assembly);
    }
  }
  carGroup.userData.axles = axleList;

  // Side nameplate / line mark on the two middle cars.
  if (index === 1 || index === 3 || index === 4) {
    for (const side of [-1, 1]) {
      const geo = new THREE.PlaneGeometry(2.2, 0.38);
      geo.rotateY(side * Math.PI / 2);
      const plate = new THREE.Mesh(geo, materials.decal);
      plate.position.set(side * (HALF_WIDTH + 0.030), 1.36, -2.2);
      plate.renderOrder = 2;
      carGroup.add(plate);
    }
  }

  // A restrained glass sheen: a soft sky/mountain gradient laid just outside
  // the dark glazing. It catches the light without a hard mirror reflection.
  if (!windowSheenTexture) windowSheenTexture = makeWindowSheenTexture();
  for (const side of isLead ? [] : [-1, 1]) {
    const geo = new THREE.PlaneGeometry(18.6, 0.56);
    geo.rotateY(side * Math.PI / 2);
    const sheen = new THREE.Mesh(geo, side > 0 ? materials.sheenRight : materials.sheenLeft);
    sheen.position.set(side * (HALF_WIDTH + 0.028), 2.66, -0.15);
    sheen.renderOrder = 1;
    carGroup.add(sheen);
  }

  // Lamps and actual forward light cones.
  if (isLead) {
    if (!lightGlowMap) lightGlowMap = makeGlowTexture();
    const spots = [];
    for (const side of [-1, 1]) {
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({
        map: lightGlowMap,
        color: new THREE.Color('#ffe6bb'),
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        opacity: 0.12
      }));
      glow.position.set(side * 0.64, 1.36, CAR_LENGTH / 2 - 0.35);
      glow.scale.set(0.12, 0.12, 1);
      glow.visible = false;
      carGroup.add(glow);

      const light = new THREE.SpotLight(0xffe1b8, 520, 190, 0.21, 0.7, 1.7);
      light.position.set(side * 0.64, 1.36, CAR_LENGTH / 2 - 0.45);
      light.target.position.set(side * 0.80, 0.0, CAR_LENGTH / 2 + 42);
      light.castShadow = false;
      carGroup.add(light);
      carGroup.add(light.target);
      spots.push(light);
    }
    carGroup.userData.headlightSpots = spots;
  }
  return carGroup;
}

export class TrainModel {
  constructor(config, scene) {
    this.scene = scene;
    this.config = config;
    this.root = new THREE.Group();
    this.root.name = `train-${config.id}`;
    this.group = this.root;
    this.materials = makeMaterials(config);
    this.carCount = Math.max(5, Math.min(6, config.cars || 6));
    this.cars = [];
    for (let i = 0; i < this.carCount; i++) {
      const isLead = i === 0;
      const isTail = i === this.carCount - 1;
      const car = buildCar(config, this.materials, isLead, isTail, i === 1 || i === 4, i);
      car.position.z = -i * CAR_PITCH;
      car.userData.pitchIndex = i;
      this.cars.push(car);
      this.root.add(car);
    }
    this.scene.add(this.root);
    this.time = 0;
    this.laneDisplayOffset = 0;
    this.lean = 0;
    this.headlightIntensity = 1;
    this.lastPositions = [];
    this.tmp = new THREE.Vector3();
    this.setHeadlights(false);
  }

  get pitch() { return CAR_PITCH; }
  get length() { return this.carCount * CAR_PITCH + CAR_LENGTH * 0.5; }

  getLeadCar() {
    return this.cars[0];
  }

  setHeadlights(on) {
    for (const car of this.cars) {
      car.traverse((o) => {
        if (o.material === this.materials.light) {
          o.material.emissiveIntensity = on ? 2.6 : 1.6;
        }
      });
    }
  }

  worldTransformForZ(z, laneOffset, outPos, outQuat, speed = 0, lateralVel = 0) {
    const pos = lanePosition(z, laneOffset, 0.0);
    outPos.set(pos.x, pos.y, pos.z);
    const yaw = pathYaw(z);
    const grade = (routeY(z + 0.8) - routeY(z - 0.8)) / 1.6;
    const e = new THREE.Euler(-Math.atan(grade), yaw, this.lean, 'YXZ');
    outQuat.setFromEuler(e);
  }

  update(dt, physics, visualLaneOffset, curveAmount) {
    this.time += dt;
    const speedAbs = Math.abs(physics.speed);
    const speedFactor = clamp(speedAbs / 84, 0, 1);
    const suspension = speedFactor > 0.02 ? Math.sin(this.time * (1.4 + speedFactor * 2.2)) * 0.012 * speedFactor : 0;
    this.lean = damp(this.lean, clamp(-curveAmount * 0.12, -0.035, 0.035), 3.2, dt);
    this.laneDisplayOffset = visualLaneOffset;
    const q = new THREE.Quaternion();
    const p = new THREE.Vector3();
    for (let i = 0; i < this.cars.length; i++) {
      let carZ = physics.z - i * CAR_PITCH;
      const lane = typeof visualLaneOffset === 'function' ? visualLaneOffset(carZ) : visualLaneOffset;
      const pos = lanePosition(carZ, lane, suspension);
      carZ = pos.z; // keep physical coordinate through the lateral conversion
      // A lateral offset that varies with z is a branch/loop, so the car's
      // tangent must come from the offset path, not just the route centreline.
      let yaw = pathYaw(carZ);
      if (typeof visualLaneOffset === 'function') {
        const d = 0.65;
        const a = lanePosition(carZ - d, visualLaneOffset(carZ - d), 0);
        const b = lanePosition(carZ + d, visualLaneOffset(carZ + d), 0);
        yaw = Math.atan2(b.x - a.x, b.z - a.z);
      }
      const grade = (routeY(carZ + 0.9) - routeY(carZ - 0.9)) / 1.8;
      const localLean = this.lean * (i === 0 ? 1 : 0.8);
      const euler = new THREE.Euler(-Math.atan(grade) + Math.sin(this.time * 0.7 + i) * 0.0005 * speedFactor, yaw, localLean, 'YXZ');
      p.set(pos.x, pos.y, pos.z);
      this.cars[i].position.copy(p);
      this.cars[i].quaternion.setFromEuler(euler);
      this.cars[i].userData.railZ = carZ;
      const axles = this.cars[i].userData.axles;
      if (axles) {
        const spin = physics.speed * dt / 0.475;
        for (const axle of axles) axle.rotation.x -= spin;
      }
    }
  }

  updateMenu(dt, z, laneOffset = 0) {
    this.time += dt;
    const q = new THREE.Quaternion();
    for (let i = 0; i < this.cars.length; i++) {
      const carZ = z - i * CAR_PITCH;
      const pos = lanePosition(carZ, laneOffset, Math.sin(this.time * 0.6 + i * 0.5) * 0.006);
      const yaw = pathYaw(carZ);
      const grade = (routeY(carZ + 0.9) - routeY(carZ - 0.9)) / 1.8;
      this.cars[i].position.set(pos.x, pos.y, pos.z);
      this.cars[i].quaternion.setFromEuler(new THREE.Euler(-Math.atan(grade), yaw, 0, 'YXZ'));
    }
  }

  setVisible(v) {
    this.root.visible = v;
  }

  dispose() {
    this.scene.remove(this.root);
    this.root.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) {
        if (Array.isArray(o.material)) o.material.forEach((m) => m.dispose());
        else o.material.dispose();
      }
    });
  }
}
