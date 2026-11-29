import * as THREE from 'three';
import { clamp, smoothstep } from '../core/math.js';
import { lanePosition, pathRight, pathYaw } from './path.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * Scenic passing loops / branch sidings.
 *
 * These are full track structures — ballast, sleepers, rails, catenary, a halt
 * platform and signals — laid alongside selected clear stretches of the line.
 * They are deliberately separate from the mainline path: the cinematic and
 * free cameras can fly over a genuine multi-ended railway even though the
 * playable train continues on the A/B/C mainline.
 */
export const BRANCHES = [
  { id: 'shirakawa-loop', centerZ: 1300, half: 330, side: 1, name: '白川会让所', en: 'SHIRAKAWA LOOP', code: '12A' },
  { id: 'kirisugi-siding', centerZ: 7930, half: 390, side: -1, name: '雾杉侧线', en: 'KIRISUGI SIDING', code: '31B' },
  { id: 'ruri-loop', centerZ: 10300, half: 380, side: 1, name: '瑠璃湖会让', en: 'RURI LAKE LOOP', code: '42A' }
];

export function branchAt(z) {
  for (const b of BRANCHES) {
    if (z >= b.centerZ - b.half - 30 && z <= b.centerZ + b.half + 30) return b;
  }
  return null;
}

export function branchStart(b) { return b.centerZ - b.half; }
export function branchEnd(b) { return b.centerZ + b.half; }

/** Which of the three running lines peels off into this loop. */
export function branchLaneIndex(b) {
  return b.side > 0 ? 2 : 0;
}

export function nextBranchAhead(z, within = 1200) {
  let best = null;
  let bestDistance = Infinity;
  for (const b of BRANCHES) {
    const start = branchStart(b);
    const distance = start - z;
    if (distance > -20 && distance < within && distance < bestDistance) {
      best = b;
      bestDistance = distance;
    }
  }
  return best ? { branch: best, distance: Math.max(0, bestDistance) } : null;
}

export function branchOffset(b, z) {
  const start = branchStart(b);
  const end = branchEnd(b);
  const u = clamp((z - start) / Math.max(1, end - start));
  const departure = smoothstep(0.0, 0.20, u);
  const returnHome = 1 - smoothstep(0.80, 1.0, u);
  const amount = departure * returnHome;
  const base = b.side * 4.55;
  const peak = b.side * 30;
  return base + amount * (peak - base);
}

function makeBoardTexture(title, subtitle, accent = '#e8dfcd') {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 144;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = 'rgba(13,21,18,.94)';
  ctx.fillRect(0, 0, 512, 144);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 3;
  ctx.strokeRect(8, 8, 496, 128);
  ctx.fillStyle = accent;
  ctx.fillRect(8, 8, 7, 128);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#f4efe2';
  ctx.font = '600 44px "Helvetica Neue", Arial, sans-serif';
  ctx.fillText(title, 34, 62);
  ctx.fillStyle = 'rgba(239,234,220,.6)';
  ctx.font = '500 18px "Helvetica Neue", Arial, sans-serif';
  ctx.fillText(subtitle, 35, 107);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function makeBoardSprite(title, subtitle, width = 3.4, height = 0.95, accent = '#d8b17b') {
  const material = new THREE.SpriteMaterial({
    map: makeBoardTexture(title, subtitle, accent),
    transparent: true,
    depthWrite: false
  });
  const sprite = new THREE.Sprite(material);
  sprite.scale.set(width, height, 1);
  return sprite;
}

function tubeAlong(points, radius, material) {
  const curve = new THREE.CatmullRomCurve3(points, false, 'catmullrom', 0.18);
  const geo = new THREE.TubeGeometry(curve, Math.max(24, points.length), radius, 5, false);
  const mesh = new THREE.Mesh(geo, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

export class BranchManager {
  constructor(scene) {
    this.scene = scene;
    this.groups = [];
    this.materials = globalThis.__daylineMaterials || {};
    this.ballastMat = this.materials.ballast || new THREE.MeshStandardMaterial({ color: '#9b978c', roughness: 1, side: THREE.DoubleSide });
    this.railMat = this.materials.rail || new THREE.MeshStandardMaterial({ color: '#b9b8b1', roughness: 0.26, metalness: 0.92 });
    this.sleeperMat = this.materials.sleeper || new THREE.MeshStandardMaterial({ color: '#5f5b51', roughness: 0.93 });
    this.concrete = this.materials.concrete || new THREE.MeshStandardMaterial({ color: '#9b998f', roughness: 0.9 });
    this.metal = this.materials.darkSteel || new THREE.MeshStandardMaterial({ color: '#363d3a', roughness: 0.68, metalness: 0.62 });
    this.wood = new THREE.MeshStandardMaterial({ color: '#6f5840', roughness: 0.88 });
    this.roof = new THREE.MeshStandardMaterial({ color: '#68716a', roughness: 0.7, metalness: 0.12 });
    this.lamp = new THREE.MeshStandardMaterial({ color: '#fff0cd', emissive: '#ffcf8f', emissiveIntensity: 1.4, roughness: 0.4 });
    this.sign = new THREE.MeshStandardMaterial({ color: '#eee7d7', roughness: 0.82 });
    this.signalRed = new THREE.MeshStandardMaterial({ color: '#c24130', emissive: '#8e2119', emissiveIntensity: 1.4, roughness: 0.4 });
    this.signalGreen = new THREE.MeshStandardMaterial({ color: '#86b893', emissive: '#2b6b4e', emissiveIntensity: 1.2, roughness: 0.4 });
    for (const b of BRANCHES) this.groups.push(this.build(b));
  }

  build(b) {
    const group = new THREE.Group();
    group.name = `branch-${b.id}`;
    const start = branchStart(b);
    const end = branchEnd(b);
    const step = 3.0;
    const samples = Math.ceil((end - start) / step);
    const centers = [];
    for (let i = 0; i <= samples; i++) {
      const z = start + (i / samples) * (end - start);
      const off = branchOffset(b, z);
      const p = lanePosition(z, off, 0.012);
      const tangentZ = lanePosition(Math.min(end, z + 1), branchOffset(b, Math.min(end, z + 1)), 0) .z;
      centers.push({ z, off, x: p.x, y: p.y, z2: p.z });
    }
    // Rails.
    for (const side of [-1, 1]) {
      const pts = centers.map((c) => {
        const r = pathRight(c.z);
        const off = c.off + side * 0.7175;
        const p = lanePosition(c.z, off, 0.022);
        return new THREE.Vector3(p.x, p.y, p.z);
      });
      group.add(tubeAlong(pts, 0.065, this.railMat));
    }
    // Ballast ribbon with a trapezoid crown.
    const positions = [];
    const uvs = [];
    const indices = [];
    const halfTop = 2.65;
    const halfBase = 3.5;
    for (let i = 0; i <= samples; i++) {
      const c = centers[i];
      const r = pathRight(c.z);
      for (const [off, y, u] of [[-halfBase, -0.82, 0], [-halfTop, -0.24, 0.18], [halfTop, -0.24, 0.82], [halfBase, -0.82, 1]]) {
        positions.push(c.x + r.x * off, c.y + y, c.z2 + r.z * off);
        uvs.push(u * 5.0, (c.z - start) / 2);
      }
    }
    for (let i = 0; i < samples; i++) {
      for (let k = 0; k < 3; k++) {
        const a = i * 4 + k;
        const bb = a + 4;
        indices.push(a, bb, a + 1, a + 1, bb, bb + 1);
      }
    }
    const ballastGeo = new THREE.BufferGeometry();
    ballastGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    ballastGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    ballastGeo.setIndex(indices);
    ballastGeo.computeVertexNormals();
    const ballast = new THREE.Mesh(ballastGeo, this.ballastMat);
    ballast.receiveShadow = true;
    group.add(ballast);
    // Sleepers.
    const spacing = 1.15;
    const count = Math.ceil((end - start) / spacing);
    const sleepers = new THREE.InstancedMesh(new THREE.BoxGeometry(2.58, 0.12, 0.25), this.sleeperMat, count);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < count; i++) {
      const z = start + i * spacing + 0.4;
      const p = lanePosition(z, branchOffset(b, z), 0.02);
      const ahead = lanePosition(Math.min(end, z + 1.2), branchOffset(b, Math.min(end, z + 1.2)), 0.02);
      dummy.position.set(p.x, p.y - 0.17, p.z);
      dummy.rotation.set(0, Math.atan2(ahead.x - p.x, ahead.z - p.z), 0);
      dummy.updateMatrix();
      sleepers.setMatrixAt(i, dummy.matrix);
    }
    sleepers.castShadow = true;
    sleepers.receiveShadow = true;
    group.add(sleepers);

    // Catenary: a simple pole and wire over the loop, on the outer side.
    const outer = b.side;
    for (let z = start + 45; z < end - 20; z += 58) {
      const c = lanePosition(z, branchOffset(b, z), 0);
      const r = pathRight(z);
      const x = c.x + r.x * outer * 3.7;
      const zz = c.z + r.z * outer * 3.7;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.10, 0.13, 6.2, 7), this.metal);
      pole.position.set(x, c.y + 3.1, zz);
      pole.castShadow = true;
      group.add(pole);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(3.7, 0.08, 0.10), this.metal);
      arm.position.set(x - r.x * outer * 1.85, c.y + 6.0, zz - r.z * outer * 1.85);
      arm.rotation.y = pathYaw(z);
      group.add(arm);
    }
    // A slender contact wire following the loop.
    const wirePoints = [];
    for (let z = start + 8; z <= end - 8; z += 8) {
      const p = lanePosition(z, branchOffset(b, z), 6.12);
      wirePoints.push(new THREE.Vector3(p.x, p.y, p.z));
    }
    if (wirePoints.length > 2) {
      const wireGeo = new THREE.BufferGeometry().setFromPoints(wirePoints);
      group.add(new THREE.Line(wireGeo, new THREE.LineBasicMaterial({ color: '#2f3733', transparent: true, opacity: 0.82 })));
    }

    // A little halt at the widest point, with a timber shelter, bench and lamp.
    const center = b.centerZ;
    const off = branchOffset(b, center);
    const p = lanePosition(center, off, 0);
    const yaw = pathYaw(center);
    const halt = new THREE.Group();
    halt.position.set(p.x + pathRight(center).x * b.side * 5.2, p.y + 0.02, p.z + pathRight(center).z * b.side * 5.2);
    halt.rotation.y = yaw;
    const platform = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.22, 25), this.concrete);
    platform.position.y = -0.08;
    platform.receiveShadow = true;
    halt.add(platform);
    const shelter = new THREE.Group();
    for (const [x, z] of [[-1.5, -4.4], [1.5, -4.4], [-1.5, 4.4], [1.5, 4.4]]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.7, 0.14), this.wood);
      post.position.set(x, 1.37, z);
      shelter.add(post);
    }
    const roof = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.16, 10.4), this.roof);
    roof.position.set(0, 2.72, 0);
    roof.rotation.x = 0.04;
    shelter.add(roof);
    const bench = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.1, 3.4), this.wood);
    bench.position.set(0.4, 0.72, 0.2);
    shelter.add(bench);
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.55, 3.4), this.wood);
    back.position.set(0.9, 1.0, 0.2);
    shelter.add(back);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), this.lamp);
    lamp.position.set(-0.8, 2.48, -1.5);
    shelter.add(lamp);
    const sign = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.52, 0.08), this.sign);
    sign.position.set(-1.55, 2.02, -0.2);
    halt.add(sign);
    const nameBoard = makeBoardSprite(b.name, `${b.en}  /  ${b.code}`, 3.5, 0.98, '#d8b17b');
    nameBoard.position.set(0, 2.55, 4.2);
    halt.add(nameBoard);
    halt.add(shelter);
    halt.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    group.add(halt);

    // Turnout machinery and a 160 km/h side-line board at each throat.
    for (const throatZ of [start + 18, end - 22]) {
      const c = lanePosition(throatZ, branchOffset(b, throatZ), 0);
      const r = pathRight(throatZ);
      const yaw = pathYaw(throatZ);
      const sideX = c.x + r.x * b.side * 3.9;
      const sideZ = c.z + r.z * b.side * 3.9;
      const machine = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.30, 1.0), this.metal);
      machine.position.set(sideX, c.y + 0.36, sideZ);
      machine.rotation.y = yaw;
      group.add(machine);
      const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, 0.78, 6), this.metal);
      stand.position.set(sideX, c.y + 0.88, sideZ);
      group.add(stand);
      const target = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.035, 12), this.signalGreen);
      target.rotation.x = Math.PI / 2;
      target.position.set(sideX, c.y + 1.16, sideZ);
      group.add(target);
      const board = makeBoardSprite('160', 'SIDE LINE  /  会让线', 1.55, 0.52, '#d8b17b');
      board.position.set(sideX - r.x * b.side * 1.1, c.y + 2.55, sideZ - r.z * b.side * 1.1);
      group.add(board);
    }
    // A dark turnout plate at the leaving and rejoining throats.
    for (const throatZ of [start + 4, end - 4]) {
      const c = lanePosition(throatZ, branchOffset(b, throatZ), 0);
      const plate = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.035, 2.7), this.metal);
      plate.position.set(c.x, c.y + 0.045, c.z);
      plate.rotation.y = pathYaw(throatZ);
      group.add(plate);
    }

    // End signals at both throats of the loop.
    for (const z of [start + 24, end - 24]) {
      const c = lanePosition(z, branchOffset(b, z), 0);
      const r = pathRight(z);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 3.3, 7), this.metal);
      pole.position.set(c.x + r.x * b.side * 3.0, c.y + 1.65, c.z + r.z * b.side * 3.0);
      pole.castShadow = true;
      group.add(pole);
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.9, 0.2), this.metal);
      head.position.set(c.x + r.x * b.side * 3.0, c.y + 3.25, c.z + r.z * b.side * 3.0);
      group.add(head);
      const lens = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), z < center ? this.signalGreen : this.signalRed);
      lens.position.copy(head.position);
      lens.position.y += 0.2;
      lens.position.z += -0.1;
      group.add(lens);
    }
    // The branch is static. Merge its many little poles, rails, platform
    // details and ballast strips by material, turning hundreds of draw calls
    // into a handful and easing the shadow pass.
    group.updateMatrixWorld(true);
    const buckets = new Map();
    const meshes = [];
    group.traverse((o) => {
      if (o.isMesh && !o.isInstancedMesh) meshes.push(o);
    });
    for (const mesh of meshes) {
      const key = mesh.material?.uuid;
      if (!key) continue;
      const geo = mesh.geometry.clone();
      geo.applyMatrix4(mesh.matrixWorld);
      if (!buckets.has(key)) buckets.set(key, { material: mesh.material, geos: [], cast: false, receive: false });
      const bucket = buckets.get(key);
      bucket.geos.push(geo);
      bucket.cast = bucket.cast || mesh.castShadow;
      bucket.receive = bucket.receive || mesh.receiveShadow;
    }
    for (const mesh of meshes) {
      mesh.parent?.remove(mesh);
      mesh.geometry.dispose?.();
    }
    for (const { material, geos, cast, receive } of buckets.values()) {
      const merged = mergeGeometries(geos, false);
      geos.forEach((g) => g.dispose());
      if (!merged) continue;
      const mesh = new THREE.Mesh(merged, material);
      mesh.castShadow = cast;
      mesh.receiveShadow = receive;
      group.add(mesh);
    }
    this.scene.add(group);
    return group;
  }
}
