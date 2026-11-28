import * as THREE from 'three';
import { MeshBuilder } from '../core/meshBuilder.js';
import { mulberry32, clamp, lerp, smoothstep, hash1 } from '../core/math.js';
import {
  pathPoint,
  pathYaw,
  routeDy,
  stationContaining,
  stationsInRange,
  stationAt
} from './path.js';

const STATION_LENGTH = 196;

function mat(color, options = {}) {
  return new THREE.MeshStandardMaterial({
    color: new THREE.Color(color),
    roughness: 0.78,
    metalness: 0.04,
    ...options
  });
}

function createMaterials() {
  const glass = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#8ba9ac'),
    roughness: 0.14,
    metalness: 0.1,
    transparent: true,
    opacity: 0.32,
    side: THREE.DoubleSide,
    depthWrite: false,
    envMapIntensity: 1.2
  });
  const glassDark = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#344b4b'),
    roughness: 0.16,
    metalness: 0.45,
    transparent: true,
    opacity: 0.62,
    side: THREE.DoubleSide,
    depthWrite: false
  });
  const roofGlass = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#c4d1cb'),
    roughness: 0.2,
    metalness: 0.06,
    transparent: true,
    opacity: 0.28,
    side: THREE.DoubleSide,
    depthWrite: false,
    envMapIntensity: 1.0
  });
  return {
    concrete: mat('#b0ada3', { roughness: 0.91 }),
    concreteDark: mat('#777b74', { roughness: 0.93 }),
    pale: mat('#e8e2d4', { roughness: 0.8 }),
    white: mat('#f1ede2', { roughness: 0.68 }),
    cream: mat('#ded5c2', { roughness: 0.84 }),
    steel: new THREE.MeshStandardMaterial({ color: '#5a635f', roughness: 0.48, metalness: 0.68 }),
    darkSteel: new THREE.MeshStandardMaterial({ color: '#2f3834', roughness: 0.42, metalness: 0.72 }),
    black: new THREE.MeshStandardMaterial({ color: '#242a27', roughness: 0.55, metalness: 0.3 }),
    brick: mat('#8a4b39', { roughness: 0.92 }),
    brickDark: mat('#6c392e', { roughness: 0.93 }),
    stone: mat('#b8a991', { roughness: 0.94 }),
    stoneDark: mat('#8e826f', { roughness: 0.95 }),
    timber: mat('#76563d', { roughness: 0.9 }),
    timberLight: mat('#a88761', { roughness: 0.88 }),
    roofDark: mat('#3f4841', { roughness: 0.63, metalness: 0.26 }),
    roofGreen: mat('#415a4b', { roughness: 0.6, metalness: 0.3 }),
    terracotta: mat('#a35e43', { roughness: 0.88 }),
    accent: mat('#bf5d3f', { roughness: 0.55 }),
    tactile: mat('#d6b65d', { roughness: 0.8 }),
    lamp: new THREE.MeshStandardMaterial({ color: '#fff2cc', emissive: '#ffd58a', emissiveIntensity: 1.7, roughness: 0.3 }),
    glass,
    glassDark,
    roofGlass,
    planter: mat('#58664f', { roughness: 0.9 }),
    leaf: mat('#4f6a4c', { roughness: 0.95, flatShading: true }),
    leafLight: mat('#6d835a', { roughness: 0.95, flatShading: true }),
    display: new THREE.MeshBasicMaterial({ color: '#1f3b35' })
  };
}

function makeSignMaterial(station) {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#f2eee1';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#1e2a24';
  ctx.fillRect(0, 0, 18, 256);
  ctx.fillStyle = '#bf5d3f';
  ctx.fillRect(18, 0, 10, 256);
  ctx.strokeStyle = 'rgba(30, 42, 36, .2)';
  ctx.lineWidth = 2;
  ctx.strokeRect(38, 16, 966, 222);
  ctx.fillStyle = '#1a261f';
  ctx.font = '600 116px "Songti SC", "Times New Roman", serif';
  ctx.textBaseline = 'middle';
  ctx.fillText(station.name.zh, 74, 108);
  ctx.font = '400 36px "Helvetica Neue", sans-serif';
  ctx.letterSpacing = '7px';
  ctx.fillStyle = '#4d5a51';
  ctx.fillText(station.name.en, 78, 196);
  ctx.font = '400 28px "Helvetica Neue", sans-serif';
  ctx.textAlign = 'right';
  ctx.fillStyle = '#8d7961';
  ctx.fillText(`${station.code}  /  DAYLINE`, 960, 198);
  ctx.textAlign = 'left';
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  const material = new THREE.MeshStandardMaterial({
    map: tex,
    roughness: 0.8,
    metalness: 0,
    side: THREE.DoubleSide
  });
  material.userData.stationSign = true;
  return material;
}

function makeLargeSignMaterial(station) {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 320;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = 'rgba(241, 237, 226, .96)';
  ctx.fillRect(0, 0, 1024, 320);
  ctx.fillStyle = '#1b2821';
  ctx.font = '500 176px "Songti SC", "Times New Roman", serif';
  ctx.textBaseline = 'middle';
  ctx.fillText(station.name.zh, 52, 140);
  ctx.font = '400 34px "Helvetica Neue", sans-serif';
  ctx.fillStyle = '#59665d';
  ctx.fillText(`DAYLINE  ·  ${station.code}`, 56, 256);
  ctx.textAlign = 'right';
  ctx.font = '400 28px "Helvetica Neue", sans-serif';
  ctx.fillStyle = '#9b8469';
  ctx.fillText(station.name.en, 964, 260);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  const material = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.75, side: THREE.DoubleSide });
  material.userData.stationSign = true;
  return material;
}

function arcRoofGeometry(width, length, springY, rise, segments = 30) {
  const positions = [];
  const uvs = [];
  const indices = [];
  for (let j = 0; j <= 1; j++) {
    const z = (j - 0.5) * length;
    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      const angle = Math.PI * t;
      const x = Math.cos(angle) * (width / 2);
      const y = springY + Math.sin(angle) * rise;
      positions.push(x, y, z);
      uvs.push(t * 2, j * length / 8);
    }
  }
  for (let i = 0; i < segments; i++) {
    const a = i;
    const b = i + 1;
    const c = segments + 1 + i;
    const d = c + 1;
    indices.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

function addArchRoofRibs(builder, width, length, springY, rise, count, material = 'steel') {
  const segments = 22;
  for (let k = 0; k < count; k++) {
    const z = -length / 2 + (k / (count - 1)) * length;
    const points = [];
    for (let i = 0; i <= segments; i++) {
      const angle = (i / segments) * Math.PI;
      points.push(new THREE.Vector3(Math.cos(angle) * (width / 2), springY + Math.sin(angle) * rise, z));
    }
    builder.tube(points, 0.12, 5, material);
  }
}

function addPlatformDeck(builder, side) {
  const xInner = 8.25 * side;
  const xOuter = 14.45 * side;
  const width = 6.2;
  const xMid = (xInner + xOuter) / 2;
  builder.box(width, 1.75, STATION_LENGTH, xMid, 0.28, 0, 0, 0, 0, 'concrete');
  builder.box(width + 0.12, 0.12, STATION_LENGTH, xMid, 1.18, 0, 0, 0, 0, 'pale');
  builder.box(0.42, 0.035, STATION_LENGTH, 9.0 * side, 1.25, 0, 0, 0, 0, 'tactile');
  builder.box(0.16, 0.025, STATION_LENGTH, 8.36 * side, 1.25, 0, 0, 0, 0, 'white');
  // low edge coping
  builder.box(0.22, 0.24, STATION_LENGTH, 8.29 * side, 1.08, 0, 0, 0, 0, 'concreteDark');
  // rail along the outer edge, in short bays
  for (let z = -STATION_LENGTH / 2 + 4; z <= STATION_LENGTH / 2 - 4; z += 6) {
    builder.box(0.05, 1.0, 0.05, 14.25 * side, 1.7, z, 0, 0, 0, 'darkSteel');
  }
  builder.box(0.06, 0.07, STATION_LENGTH - 8, 14.25 * side, 2.15, 0, 0, 0, 0, 'darkSteel');
}

function addBenches(builder, side, rnd) {
  for (let z = -76; z <= 76; z += 26) {
    if (rnd() < 0.24) continue;
    const x = 12.1 * side;
    builder.box(0.5, 0.1, 3.0, x, 1.68, z, 0, 0, 0, 'timberLight');
    builder.box(0.5, 0.7, 0.09, x, 1.95, z - 1.28, 0, 0, 0, 'darkSteel');
    builder.box(0.5, 0.7, 0.09, x, 1.95, z + 1.28, 0, 0, 0, 'darkSteel');
    builder.box(0.08, 0.45, 0.08, x, 1.4, z - 1.1, 0, 0, 0, 'darkSteel');
    builder.box(0.08, 0.45, 0.08, x, 1.4, z + 1.1, 0, 0, 0, 'darkSteel');
  }
}

function addPeople(builder, side, rnd) {
  const clothes = ['accent', 'darkSteel', 'cream', 'roofGreen', 'stone'];
  for (let i = 0; i < 14; i++) {
    const z = -82 + rnd() * 164;
    const x = (9.6 + rnd() * 4.0) * side;
    if (rnd() < 0.22) continue;
    const c = clothes[Math.floor(rnd() * clothes.length)];
    const scale = 0.82 + rnd() * 0.2;
    const y = 1.25;
    builder.box(0.34 * scale, 0.9 * scale, 0.34 * scale, x, y + 0.45 * scale, z, 0, rnd() * 0.5, 0, c);
    builder.cylinder(0.13 * scale, 0.16 * scale, 0.62 * scale, 5, x, y + 1.15 * scale, z, 0, rnd(), 0, c);
    const head = new THREE.SphereGeometry(0.15 * scale, 7, 5);
    builder.add(head, new THREE.Matrix4().makeTranslation(x, y + 1.56 * scale, z), 'timberLight');
    head.dispose();
    builder.box(0.09, 0.7, 0.12, x - 0.12, y + 0.3, z + 0.05, 0, 0, 0, 'darkSteel');
    builder.box(0.09, 0.7, 0.12, x + 0.12, y + 0.3, z + 0.05, 0, 0, 0, 'darkSteel');
  }
}

function addLampsAndClock(builder, side) {
  for (let z = -84; z <= 84; z += 28) {
    builder.cylinder(0.045, 0.06, 3.7, 6, 12.8 * side, 3.05, z, 0, 0, 0, 'darkSteel');
    const shade = new THREE.SphereGeometry(0.2, 8, 5);
    builder.add(shade, new THREE.Matrix4().makeTranslation(12.8 * side, 4.91, z), 'lamp');
    shade.dispose();
  }
  // A station clock, always at ten past ten.
  const cx = 9.35 * (side === 1 ? 1 : -1);
  builder.cylinder(0.08, 0.08, 3.0, 6, cx, 2.7, -7.5, 0, 0, 0, 'darkSteel');
  const faceGeo = new THREE.CylinderGeometry(0.62, 0.62, 0.12, 24);
  faceGeo.rotateX(Math.PI / 2);
  builder.add(faceGeo, new THREE.Matrix4().makeTranslation(cx, 4.25, -7.5), 'pale');
  faceGeo.dispose();
  builder.box(0.035, 0.48, 0.04, cx, 4.49, -7.5, 0, 0, -0.5, 'black');
  builder.box(0.035, 0.33, 0.04, cx, 4.33, -7.5, 0, 0, 2.25, 'black');
}

function addStationSign(builder, signMaterial, side) {
  const poleX = 10.9 * side;
  for (const z of [-17, -19.2]) {
    builder.box(0.08, 2.7, 0.08, poleX, 2.6, z, 0, 0, 0, 'darkSteel');
  }
  builder.box(4.1, 1.15, 0.08, poleX, 3.95, -18.1, 0, 0, 0, 'darkSteel');
  builder.box(4.0, 1.02, 0.04, poleX + (side === 1 ? -0.04 : 0.04), 3.95, -18.1, 0, Math.PI / 2, 0, 'sign');
}

function addGenericCanopy(builder, style) {
  for (const side of [-1, 1]) {
    const roofDepth = 5.5;
    const roofX = 11.1 * side;
    if (style === 'pine') {
      for (let z = -82; z <= 82; z += 18) {
        builder.box(0.22, 3.0, 0.22, 12.9 * side, 2.85, z, 0, 0, 0, 'timber');
        builder.box(2.7, 0.22, 3.9, 11.5 * side, 4.9, z, 0.23 * side, 0, 0, 'timber');
      }
    } else if (style === 'stone') {
      for (let z = -82; z <= 82; z += 20) {
        builder.box(0.3, 2.8, 0.3, 12.9 * side, 2.75, z, 0, 0, 0, 'stone');
      }
      builder.box(5.6, 0.22, STATION_LENGTH, roofX, 4.65, 0, 0.12 * side, 0, 0, 'terracotta');
    } else if (style === 'coast') {
      for (let z = -82; z <= 82; z += 24) {
        builder.box(0.16, 2.9, 0.16, 13.2 * side, 2.75, z, 0, 0, 0, 'steel');
      }
      builder.box(6.0, 0.14, STATION_LENGTH, roofX, 4.28, 0, 0, 0, 0, 'white');
      builder.box(0.08, 1.45, STATION_LENGTH, 14.3 * side, 2.7, 0, 0, 0, 0, 'glass');
    } else if (style !== 'glass' && style !== 'shed' && style !== 'garden' && style !== 'wing' && style !== 'prism') {
      for (let z = -82; z <= 82; z += 22) {
        builder.cylinder(0.06, 0.08, 3.0, 6, 13.1 * side, 2.75, z, 0, 0, 0, 'steel');
        builder.box(0.34, 0.12, 1.2, 13.1 * side, 4.3, z, 0, 0, 0, 'darkSteel');
      }
      builder.box(6.0, 0.2, STATION_LENGTH, roofX, 4.55, 0, 0, 0, 0, style === 'brick' ? 'roofDark' : 'white');
      builder.box(6.2, 0.1, STATION_LENGTH, roofX, 4.68, 0, 0, 0, 0, style === 'brick' ? 'roofDark' : 'pale');
      builder.box(0.08, 1.5, STATION_LENGTH, 14.35 * side, 2.85, 0, 0, 0, 0, 'glass');
    }
  }
}

function addWingHall(builder) {
  // A broad, aerofoil roof, floating over the platforms.
  const roof = arcRoofGeometry(42, 102, 9.2, 4.9, 32);
  builder.add(roof, null, 'white');
  roof.dispose();
  for (const z of [-43, 0, 43]) {
    for (const side of [-1, 1]) {
      builder.box(0.28, 8.8, 0.28, 13.8 * side, 5.0, z, 0, 0, 0.19 * side, 'steel');
      builder.box(0.18, 0.18, 1.4, 13.8 * side, 9.2, z, 0, 0, 0.4 * side, 'steel');
    }
  }
  builder.box(2.0, 0.35, 102, 0, 14.2, 0, 0, 0, 0, 'white');
  // Glass concourse on the right.
  builder.box(15.0, 8.2, 34, 25.5, 4.1, -26, 0, 0, 0, 'glass');
  builder.box(16.0, 0.55, 36, 25.5, 8.7, -26, 0, 0, 0, 'white');
  builder.box(0.42, 8.2, 0.5, 18.0, 4.1, -43.5, 0, 0, 0, 'steel');
  builder.box(0.42, 8.2, 0.5, 18.0, 4.1, -8.5, 0, 0, 0, 'steel');
}

function addBrickHall(builder) {
  const x = 25;
  builder.box(22, 10.5, 58, x, 5.25, -12, 0, 0, 0, 'brick');
  builder.box(23, 0.6, 60, x, 10.7, -12, 0, 0, 0, 'stone');
  builder.box(2.2, 4.8, 58.5, 15.2, 3.2, -12, 0, 0, 0, 'stone');
  // White stone bands.
  for (const y of [3.4, 6.3, 9.2]) builder.box(22.3, 0.22, 58.5, x, y, -12, 0, 0, 0, 'stone');
  // Domes.
  for (const z of [-34, 10]) {
    builder.cylinder(4.0, 4.2, 7.4, 12, x, 14.4, z, 0, 0, 0, 'brick');
    const dome = new THREE.SphereGeometry(4.1, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2);
    builder.add(dome, new THREE.Matrix4().makeTranslation(x, 18.0, z), 'roofGreen');
    dome.dispose();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      builder.box(0.1, 2.4, 0.1, x + Math.cos(a) * 3.95, 15.3, z + Math.sin(a) * 3.95, 0, 0, 0, 'stone');
    }
  }
  // Arched entrance with a recessed clock.
  for (const z of [-12, 24]) {
    builder.box(0.5, 6.2, 5.2, 14.0, 3.1, z, 0, 0, 0, 'stoneDark');
    builder.box(0.18, 3.8, 3.6, 13.7, 2.4, z, 0, 0, 0, 'glassDark');
    builder.cylinder(2.2, 2.2, 0.16, 18, 13.7, 5.4, z, 0, 0, Math.PI / 2, 'stone');
  }
  const clockFace = new THREE.CylinderGeometry(1.3, 1.3, 0.15, 24);
  clockFace.rotateZ(Math.PI / 2);
  builder.add(clockFace, new THREE.Matrix4().makeTranslation(13.6, 8.0, 40), 'pale');
  clockFace.dispose();
  builder.box(0.12, 0.85, 0.05, 13.45, 8.25, 40, 0, 0, 0.55, 'black');
  builder.box(0.12, 0.7, 0.05, 13.45, 8.0, 40, 0, 0, 2.2, 'black');
  builder.box(46, 0.08, 58, x, 0.08, -12, 0, 0, 0, 'concrete');
}

function addGlassHall(builder) {
  const roof = arcRoofGeometry(42, 112, 8.2, 13.2, 30);
  builder.add(roof, null, 'roofGlass');
  roof.dispose();
  addArchRoofRibs(builder, 42, 112, 8.2, 13.2, 11, 'steel');
  for (const side of [-1, 1]) {
    builder.box(0.4, 8.2, 112, 18.8 * side, 4.1, 0, 0, 0, 0, 'steel');
    for (let z = -52; z <= 52; z += 13) {
      builder.box(0.24, 8.0, 0.24, 18.8 * side, 4.0, z, 0, 0, 0, 'steel');
    }
  }
  // Cross-shaped glass entrance, inspired by Berlin Hauptbahnhof.
  builder.box(26, 13.5, 26, 27, 6.75, 20, 0, 0, 0, 'roofGlass');
  builder.box(27, 0.6, 27, 27, 13.7, 20, 0, 0, 0, 'steel');
  for (const x of [15, 27, 39]) {
    for (const z of [8, 20, 32]) {
      builder.box(0.22, 13.4, 0.22, x, 6.7, z, 0, 0, 0, 'steel');
    }
  }
  builder.box(4.2, 3.4, 0.3, 27, 8.1, 7.0, 0, 0, 0, 'display');
}

function addShedHall(builder) {
  const roof = arcRoofGeometry(36, 118, 7.4, 11.5, 26);
  builder.add(roof, null, 'roofGlass');
  roof.dispose();
  addArchRoofRibs(builder, 36, 118, 7.4, 11.5, 12, 'roofGreen');
  for (const side of [-1, 1]) {
    builder.box(0.5, 7.4, 118, 16.2 * side, 3.7, 0, 0, 0, 0, 'brickDark');
    for (let z = -57; z <= 57; z += 12) {
      builder.box(0.28, 7.2, 0.28, 16.2 * side, 3.6, z, 0, 0, 0, 'steel');
    }
  }
  // Gothic facade facing the line at the end of the shed.
  builder.box(26, 12.5, 1.2, 4, 7.0, 56, 0, 0, 0, 'brick');
  for (const x of [-4, 4, 12]) {
    builder.box(3.2, 7.8, 0.2, x, 4.8, 55.3, 0, 0, 0, 'stoneDark');
    const arch = new THREE.TorusGeometry(1.6, 0.24, 5, 14, Math.PI);
    builder.add(arch, new THREE.Matrix4().makeTranslation(x, 8.8, 55.2), 'stone');
    arch.dispose();
  }
  builder.box(28, 0.8, 1.5, 4, 13.3, 56, 0, 0, 0, 'stone');
  const clock = new THREE.CylinderGeometry(1.2, 1.2, 0.2, 24);
  clock.rotateX(Math.PI / 2);
  builder.add(clock, new THREE.Matrix4().makeTranslation(4, 11.2, 55.1), 'pale');
  clock.dispose();
}

function addWaveHall(builder) {
  const length = 108;
  const width = 33;
  const segmentsX = 22;
  const segmentsZ = 18;
  const positions = [];
  const indices = [];
  for (let j = 0; j <= segmentsZ; j++) {
    const z = -length / 2 + (j / segmentsZ) * length;
    for (let i = 0; i <= segmentsX; i++) {
      const x = -width / 2 + (i / segmentsX) * width;
      const y = 8.5 + Math.sin(i * 0.75 + j * 0.18) * 0.6 + Math.cos(j * 0.35) * 0.35;
      positions.push(x, y, z);
    }
  }
  for (let j = 0; j < segmentsZ; j++) {
    for (let i = 0; i < segmentsX; i++) {
      const a = j * (segmentsX + 1) + i;
      const b = a + 1;
      const c = a + segmentsX + 1;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  builder.add(g, null, 'white');
  g.dispose();
  for (let z = -48; z <= 48; z += 16) {
    for (const side of [-1, 1]) {
      builder.box(0.26, 8.2, 0.26, 14.8 * side, 4.1, z, 0, 0, -0.1 * side, 'steel');
    }
  }
  builder.box(20, 5.6, 30, 25.4, 2.8, 26, 0, 0, 0, 'glass');
  builder.box(21, 0.3, 31, 25.4, 5.7, 26, 0, 0, 0, 'white');
}

function addPineHall(builder) {
  const x = 24;
  builder.box(30, 0.8, 44, x, 0.4, 6, 0, 0, 0, 'stone');
  builder.box(18, 5.4, 30, x, 3.4, 6, 0, 0, 0, 'cream');
  // Dark timber frame and a wide pitched roof.
  for (const z of [-6, 0, 6, 12, 18]) builder.box(0.34, 5.4, 0.34, x - 8.3, 3.4, z, 0, 0, 0, 'timber');
  for (const z of [-6, 18]) {
    builder.box(23, 0.5, 3.2, x, 6.6, z, 0, 0, 0.58, 'timber');
    builder.box(23, 0.5, 3.2, x, 6.6, z, 0, 0, -0.58, 'timber');
  }
  builder.box(23.5, 0.32, 30, x, 7.2, 6, 0, 0, 0, 'roofDark');
  for (const z of [-6, 18]) {
    builder.box(23, 0.26, 31, x, 7.6, z, 0, 0, 0.28, 'timber');
  }
  // Flower boxes and warm windows.
  for (const z of [-2, 8, 15]) {
    builder.box(0.28, 2.0, 3.1, x - 9.1, 3.4, z, 0, 0, 0, 'glassDark');
    builder.box(1.2, 0.3, 3.4, x - 9.7, 2.1, z, 0, 0, 0, 'timber');
    builder.box(0.9, 0.4, 2.8, x - 9.8, 2.4, z, 0, 0, 0, 'leaf');
  }
  builder.box(36, 0.08, 56, x, 0.1, 6, 0, 0, 0, 'concrete');
}

function addGardenHall(builder) {
  const roof = arcRoofGeometry(34, 96, 7.0, 10.2, 26);
  builder.add(roof, null, 'roofGlass');
  roof.dispose();
  addArchRoofRibs(builder, 34, 96, 7.0, 10.2, 10, 'roofGreen');
  for (const side of [-1, 1]) {
    builder.box(0.6, 7.0, 96, 15.8 * side, 3.5, 0, 0, 0, 0, 'roofGreen');
  }
  // A lush palm court between the platforms.
  for (let i = 0; i < 9; i++) {
    const z = -42 + i * 10.5;
    const side = i % 2 === 0 ? 1 : -1;
    const x = (17.5 + (i % 3) * 1.8) * side;
    builder.cylinder(0.24, 0.36, 4.2, 6, x, 2.1, z, 0, 0, 0, 'timber');
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2 + i;
      builder.box(0.16, 3.4, 0.85, x + Math.cos(a) * 1.1, 4.4, z + Math.sin(a) * 1.1, 0, a, 0.55, 'leaf');
    }
    builder.box(2.4, 0.5, 2.4, x, 1.5, z, 0, 0, 0, 'stone');
  }
}

function addCoastHall(builder) {
  // Almost nothing: a thin roof, a horizon, and the sea light.
  for (const side of [-1, 1]) {
    builder.box(5.2, 0.18, 98, 12.0 * side, 5.2, 0, 0, 0, 0, 'white');
    builder.box(0.12, 3.6, 98, 14.4 * side, 3.3, 0, 0, 0, 0, 'glass');
    for (let z = -47; z <= 47; z += 14) {
      builder.box(0.14, 4.4, 0.14, 14.4 * side, 2.9, z, 0, 0, 0, 'steel');
    }
  }
  builder.box(20, 4.0, 26, 27, 2.0, 30, 0, 0, 0, 'concrete');
  builder.box(21, 3.1, 27, 27, 5.0, 30, 0, 0, 0, 'glassDark');
  builder.box(22, 0.24, 28, 27, 6.7, 30, 0, 0, 0, 'white');
  builder.box(30, 0.06, 60, 27, 0.08, 20, 0, 0, 0, 'concrete');
}

function addStoneHall(builder) {
  const x = 20;
  builder.box(1.0, 5.4, 94, x - 8, 2.7, 2, 0, 0, 0, 'stoneDark');
  builder.box(1.0, 5.4, 94, x + 8, 2.7, 2, 0, 0, 0, 'stoneDark');
  for (let z = -45; z <= 49; z += 9.4) {
    builder.box(1.05, 5.5, 1.05, x - 8, 2.75, z, 0, 0, 0, 'stone');
    builder.box(1.05, 5.5, 1.05, x + 8, 2.75, z, 0, 0, 0, 'stone');
    for (let k = 1; k <= 6; k++) {
      const a = (k / 7) * Math.PI;
      builder.box(0.65, 0.4, 1.8, x - 8 + Math.cos(a) * 0.0, 4.7 + Math.sin(a) * 1.4, z + 0, 0, 0, a, 'stone');
    }
  }
  builder.box(17, 0.55, 98, x, 6.0, 2, 0, 0, 0, 'stone');
  builder.box(18, 0.3, 100, x, 6.4, 2, 0.13, 0, 0, 'terracotta');
  for (let z = -44; z <= 48; z += 9.4) {
    builder.box(2.0, 0.24, 0.8, x, 6.7, z, 0.13, 0, 0, 'terracotta');
  }
  // Clock tower.
  builder.box(4.4, 13.0, 4.4, x + 2, 6.5, 60, 0, 0, 0, 'stone');
  builder.box(5.2, 0.4, 5.2, x + 2, 13.1, 60, 0, 0, 0, 'stoneDark');
  builder.box(1.8, 1.8, 0.3, x + 2, 11.2, 57.7, 0, 0, 0, 'pale');
  builder.box(0.12, 0.7, 0.08, x + 2, 11.4, 57.5, 0, 0, 0.55, 'black');
  builder.box(0.12, 0.55, 0.08, x + 2, 11.1, 57.5, 0, 0, 2.3, 'black');
}

function addPrismHall(builder) {
  // Angular, high-tech prism hall with a large cantilever.
  builder.box(1.0, 12.5, 0.8, 14.5, 6.25, -48, 0, 0, -0.26, 'steel');
  builder.box(1.0, 12.5, 0.8, 14.5, 6.25, 48, 0, 0, -0.26, 'steel');
  const plane = new THREE.BufferGeometry();
  const ox = 8.5;
  const oz = 52;
  const y0 = 7.2;
  const y1 = 14.0;
  plane.setAttribute('position', new THREE.Float32BufferAttribute([
    ox, y0, -oz, ox, y0, oz, ox + 20, y1, oz,
    ox, y0, -oz, ox + 20, y1, oz, ox + 20, y1, -oz
  ], 3));
  plane.computeVertexNormals();
  builder.add(plane, null, 'roofGlass');
  plane.dispose();
  for (let z = -44; z <= 44; z += 14) {
    builder.box(0.18, 0.18, 22, ox + 10, 10.6, z, 0, 0, -0.32, 'steel');
  }
  builder.box(18, 16.0, 24, 27, 8.0, 33, 0, 0, 0, 'glassDark');
  builder.box(19, 0.5, 25, 27, 16.3, 33, 0, 0, 0, 'steel');
  // Diagonal escalator volume.
  builder.box(1.4, 2.2, 21, 20.2, 8.0, 35, 0.58, 0, 0, 'glass');
  for (const side of [-1, 1]) {
    builder.box(0.25, 0.25, 24, 20.2 + side * 1.1, 8.0, 35, 0.58, 0, 0, 'steel');
  }
}

function addTown(builder, rnd) {
  for (let i = 0; i < 7; i++) {
    const side = i % 2 === 0 ? 1 : -1;
    const x = (28 + rnd() * 30) * side;
    const z = -100 + rnd() * 200;
    const w = 6 + rnd() * 7;
    const d = 5 + rnd() * 6;
    const h = 3 + rnd() * 2.5;
    builder.box(w, h, d, x, h / 2 - 0.2, z, 0, rnd() * 0.4 - 0.2, 0, rnd() > 0.5 ? 'cream' : 'timberLight');
    builder.box(w + 1.0, 0.26, d + 1.0, x, h + 0.1, z, 0, 0, 0, 'roofDark');
    builder.box(w * 0.35, h * 0.5, 0.12, x, h * 0.45, z + d / 2 + 0.06, 0, 0, 0, 'glassDark');
    builder.box(w + 1.2, 1.2, 0.3, x, 0.3, z - d / 2 - 0.2, 0, 0, 0, 'stone');
  }
}

function buildStationGroup(station, materials) {
  const builder = new MeshBuilder(materials);
  const signMaterial = makeSignMaterial(station);
  const largeSignMaterial = makeLargeSignMaterial(station);
  const rnd = mulberry32((station.index * 73939 + 17) ^ 0x9e3779b9);
  const style = station.type.id;

  for (const side of [-1, 1]) {
    addPlatformDeck(builder, side);
    addBenches(builder, side, rnd);
    addPeople(builder, side, rnd);
    addGenericCanopy(builder, style);
    addLampsAndClock(builder, side);
  }

  if (style === 'wing') addWingHall(builder);
  else if (style === 'brick') addBrickHall(builder);
  else if (style === 'glass') addGlassHall(builder);
  else if (style === 'shed') addShedHall(builder);
  else if (style === 'wave') addWaveHall(builder);
  else if (style === 'pine') addPineHall(builder);
  else if (style === 'garden') addGardenHall(builder);
  else if (style === 'coast') addCoastHall(builder);
  else if (style === 'stone') addStoneHall(builder);
  else addPrismHall(builder);

  addTown(builder, rnd);

  // Hanging signs, one on each platform, facing the rails.
  const signGeo = new THREE.PlaneGeometry(3.9, 0.98);
  for (const side of [-1, 1]) {
    const sign = new THREE.Mesh(signGeo.clone(), signMaterial);
    sign.position.set(10.9 * side, 3.95, -18.1);
    sign.rotation.y = side > 0 ? -Math.PI / 2 : Math.PI / 2;
    sign.castShadow = true;
    // We will attach signs separately so they get the station group transform.
    builder.groupSigns = builder.groupSigns || [];
    builder.groupSigns.push(sign);
  }
  signGeo.dispose();

  // A large name wall at the concourse side.
  const largeSignGeo = new THREE.PlaneGeometry(12.5, 3.9);
  const largeSign = new THREE.Mesh(largeSignGeo, largeSignMaterial);
  if (style === 'brick') {
    largeSign.position.set(13.9, 7.0, 32);
    largeSign.rotation.y = -Math.PI / 2;
  } else if (style === 'pine') {
    largeSign.position.set(14.85, 4.2, 20);
    largeSign.rotation.y = -Math.PI / 2;
  } else if (style === 'prism') {
    largeSign.position.set(17.9, 8.0, 33);
    largeSign.rotation.y = -Math.PI / 2;
  } else if (style === 'stone') {
    largeSign.position.set(11.9, 4.4, 43);
    largeSign.rotation.y = -Math.PI / 2;
  } else if (style === 'coast') {
    largeSign.position.set(16.8, 5.3, 30);
    largeSign.rotation.y = -Math.PI / 2;
  } else if (style === 'shed') {
    largeSign.position.set(16.9, 6.4, 57.3);
  } else {
    largeSign.position.set(18.0, 9.2, -3);
    largeSign.rotation.y = -Math.PI / 2;
  }
  largeSign.castShadow = true;

  const group = builder.build({ name: `station-${station.index}`, castShadow: true, receiveShadow: true });
  for (const sign of builder.groupSigns || []) group.add(sign);
  group.add(largeSign);

  const point = pathPoint(station.centerZ);
  group.position.set(point.x, point.y, point.z);
  const grade = routeDy(station.centerZ);
  group.quaternion.setFromEuler(new THREE.Euler(-Math.atan(grade), pathYaw(station.centerZ), 0, 'YXZ'));

  group.userData.station = station;
  group.userData.uniqueMaterials = [signMaterial, largeSignMaterial];
  return group;
}

export class StationManager {
  constructor(scene) {
    this.scene = scene;
    this.materials = createMaterials();
    this.groups = new Map();
    this.activeIndices = new Set();
    this.lastCenterIndex = null;
  }

  add(station) {
    if (this.groups.has(station.index)) return;
    const group = buildStationGroup(station, this.materials);
    this.scene.add(group);
    this.groups.set(station.index, group);
    this.activeIndices.add(station.index);
  }

  remove(index) {
    const group = this.groups.get(index);
    if (!group) return;
    this.scene.remove(group);
    group.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material && o.material.userData?.stationSign) {
        o.material.map?.dispose();
        o.material.dispose();
      }
    });
    this.groups.delete(index);
    this.activeIndices.delete(index);
  }

  preload(player) {
    const stations = stationsInRange(player.z - 400, player.z + 2800, 240);
    for (const s of stations) this.add(s);
    this.lastCenterIndex = Math.floor(player.z / 2400);
  }

  update(player, dt) {
    const center = Math.floor(player.z / 2400);
    if (center === this.lastCenterIndex) return;
    this.lastCenterIndex = center;
    const needed = new Set();
    const stations = stationsInRange(player.z - 500, player.z + 5200, 260);
    for (const s of stations) {
      needed.add(s.index);
      this.add(s);
    }
    for (const index of [...this.groups.keys()]) {
      const group = this.groups.get(index);
      if (!needed.has(index) || Math.abs(group.userData.station.centerZ - player.z) > 6100) this.remove(index);
    }
  }

  getCurrentStation(z) {
    return stationContaining(z, 10);
  }
}
