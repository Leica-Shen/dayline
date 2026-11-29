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

const SHAPE_INFO = {
  fuxing: { nose: 0.36, tipWidth: 0.22, tipHeight: 0.52, brow: 0.34 },
  shinkansen: { nose: 0.50, tipWidth: 0.16, tipHeight: 0.44, brow: 0.30 },
  ice: { nose: 0.30, tipWidth: 0.32, tipHeight: 0.58, brow: 0.26 },
  azuma: { nose: 0.33, tipWidth: 0.25, tipHeight: 0.52, brow: 0.31 }
};

function superellipse(angle, power = 3.1) {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return [
    Math.sign(c) * Math.pow(Math.abs(c), 2 / power),
    Math.sign(s) * Math.pow(Math.abs(s), 2 / power)
  ];
}

function makeCarShell(shape, isLead, isTail) {
  const info = SHAPE_INFO[shape] || SHAPE_INFO.fuxing;
  const longitudinal = 52;
  const radial = 28;
  const positions = [];
  const uvs = [];
  const indices = [];
  const profileAt = (z) => {
    const u = (z + CAR_LENGTH / 2) / CAR_LENGTH;
    const frontT = clamp((z - (CAR_LENGTH / 2 - CAR_LENGTH * info.nose)) / (CAR_LENGTH * info.nose));
    const backT = clamp((( -CAR_LENGTH / 2 + CAR_LENGTH * info.nose) - z) / (CAR_LENGTH * info.nose));
    let squeeze = 0;
    let noseT = 0;
    if (isLead) {
      noseT = smoothstep(0.04, 1, frontT);
      squeeze = Math.pow(noseT, 1.15);
    }
    if (isTail) {
      const t = smoothstep(0.04, 1, backT);
      if (t > squeeze) squeeze = Math.pow(t, 1.1);
      if (t > noseT) noseT = t;
    }
    // Gentle tumbling-home at the rear of an intermediate car.
    const endFillet = Math.min(
      smoothstep(0, 0.6, z + CAR_LENGTH / 2),
      smoothstep(0, 0.6, CAR_LENGTH / 2 - z)
    );
    const fillet = lerp(0.86, 1, endFillet);
    const widthScale = (1 - squeeze * (1 - info.tipWidth)) * fillet;
    const heightScale = 1 - squeeze * (1 - info.tipHeight) * 0.42;
    const roofDrop = squeeze * (1 - info.brow) * 0.82;
    const centerY = CENTER_Y - squeeze * 0.12;
    return { widthScale, heightScale, roofDrop, centerY, noseT, u };
  };

  for (let i = 0; i <= longitudinal; i++) {
    const z = -CAR_LENGTH / 2 + (i / longitudinal) * CAR_LENGTH;
    const profile = profileAt(z);
    for (let j = 0; j < radial; j++) {
      const angle = (j / radial) * Math.PI * 2;
      const [sx, sy] = superellipse(angle, angle > Math.PI ? 3.4 : 2.9);
      const x = HALF_WIDTH * sx * profile.widthScale;
      let y = CENTER_Y + HALF_HEIGHT * sy * profile.heightScale;
      if (sy > 0) y -= profile.roofDrop;
      // The very bottom stays flat-ish and tucked above the bogies.
      if (sy < -0.7) y += 0.12;
      positions.push(x, y, z);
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
      indices.push(a, c, b, b, c, d);
    }
  }
  // End caps.
  const frontCenter = positions.length / 3;
  const pFront = profileAt(CAR_LENGTH / 2);
  positions.push(0, pFront.centerY, CAR_LENGTH / 2);
  uvs.push(0.5, 1.0);
  const backCenter = positions.length / 3;
  const pBack = profileAt(-CAR_LENGTH / 2);
  positions.push(0, pBack.centerY, -CAR_LENGTH / 2);
  uvs.push(0.5, 0.0);
  for (let j = 0; j < radial; j++) {
    const jn = (j + 1) % radial;
    const frontA = longitudinal * radial + j;
    const frontB = longitudinal * radial + jn;
    indices.push(frontCenter, frontA, frontB);
    const backA = j;
    const backB = jn;
    indices.push(backCenter, backB, backA);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

function makeMaterials(train) {
  const bodyMaps = getTrainBodyMaps();
  const body = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(train.body),
    map: bodyMaps.map,
    roughnessMap: bodyMaps.roughnessMap,
    roughness: 0.48,
    metalness: 0.18,
    clearcoat: 0.92,
    clearcoatRoughness: 0.16,
    envMapIntensity: 1.3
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
    roughness: 0.62,
    metalness: 0.3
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
    emissiveIntensity: 2.2,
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
  return { body, accent, pinstripe, glass, roof, metal, wheel, light, tail, decal, bodyMaps, gasket, rim, bellows, sheenRight, sheenLeft };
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

function buildCar(train, materials, isLead, isTail, hasPantograph, index = 0) {
  const shape = SHAPE_INFO[train.shape] || SHAPE_INFO.fuxing;
  const builder = new MeshBuilder(materials);
  const shell = makeCarShell(train.shape, isLead, isTail);
  builder.add(shell, null, 'body');
  shell.dispose();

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
    builder.box(0.055, 0.78, CAR_LENGTH - 2.0, side * (HALF_WIDTH - 0.10), 1.07, 0, 0, 0, 0, 'body');
    builder.box(0.035, 0.045, CAR_LENGTH - 2.2, side * (HALF_WIDTH - 0.045), 1.49, 0, 0, 0, 0, 'gasket');
  }

  // Continuous dark glazing band, the way modern high-speed stock actually
  // reads from the side. It is split around the doors, then divided by fine
  // mullions and framed with a brushed metal sill.
  for (let side = -1; side <= 1; side += 2) {
    const segments = [];
    if (!isLead && !isTail) {
      segments.push([-10.85, -8.00], [-6.80, 6.80], [8.00, 10.85]);
    } else if (isLead) {
      segments.push([-10.85, 7.95]);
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
    // Livery stripe, segmented to follow the nose taper.
    const stripeSegments = 32;
    for (let s = 0; s < stripeSegments; s++) {
      const z = -CAR_LENGTH / 2 + 0.4 + (s / stripeSegments) * (CAR_LENGTH - 0.8);
      const frontT = clamp((z - (CAR_LENGTH / 2 - CAR_LENGTH * shape.nose)) / (CAR_LENGTH * shape.nose));
      const backT = clamp(((-CAR_LENGTH / 2 + CAR_LENGTH * shape.nose) - z) / (CAR_LENGTH * shape.nose));
      let squeeze = 0;
      if (isLead) squeeze = Math.pow(smoothstep(0.04, 1, frontT), 1.15);
      if (isTail) squeeze = Math.max(squeeze, Math.pow(smoothstep(0.04, 1, backT), 1.1));
      const widthScale = 1 - squeeze * (1 - shape.tipWidth);
      const x = side * (HALF_WIDTH * widthScale + 0.009);
      const drop = squeeze * ((isLead && frontT > 0.25) || (isTail && backT > 0.25) ? 0.3 : 0);
      const segLength = (CAR_LENGTH - 0.8) / stripeSegments + 0.025;
      builder.box(0.014, 0.19, segLength, x, 1.97 - drop, z, 0, 0, 0, 'accent');
      builder.box(0.013, 0.038, segLength, x - side * 0.004, 1.80 - drop * 0.65, z, 0, 0, 0, 'pinstripe');
    }
    // Two narrow trim lines below the window band.
    builder.box(0.012, 0.018, CAR_LENGTH - 2.5, side * (HALF_WIDTH + 0.006), 2.24, 0, 0, 0, 0, 'metal');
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
    builder.box(1.62, 0.22, 1.35, 0, 4.02, acz, 0, 0, 0, 'roof');
    for (let r = 0; r < 4; r++) {
      builder.box(1.56, 0.018, 0.06, 0, 4.14, acz - 0.48 + r * 0.28, 0, 0, 0, 'metal');
    }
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
    const glass = new RoundedBoxGeometry(1.84, 0.74, 0.10, 3, 0.10);
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(0, 2.78, CAR_LENGTH / 2 - 1.08),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.42, 0, 0)),
      new THREE.Vector3(1, 1, 1)
    );
    builder.add(glass, m, 'glass');
    glass.dispose();
    builder.box(1.88, 0.12, 0.26, 0, 3.18, CAR_LENGTH / 2 - 1.18, -0.42, 0, 0, 'gasket');
    builder.box(1.98, 0.055, 0.17, 0, 3.28, CAR_LENGTH / 2 - 1.40, -0.5, 0, 0, 'metal');
    builder.box(1.98, 0.08, 0.16, 0, 3.18, CAR_LENGTH / 2 - 1.05, -0.42, 0, 0, 'gasket');
    builder.box(1.98, 0.06, 0.14, 0, 2.36, CAR_LENGTH / 2 - 0.87, -0.42, 0, 0, 'gasket');
    for (const side of [-1, 1]) {
      builder.box(0.07, 0.75, 0.16, side * 0.93, 2.78, CAR_LENGTH / 2 - 1.05, -0.42, 0, 0, 'gasket');
      builder.box(0.52, 0.22, 0.10, side * 0.78, 1.60, CAR_LENGTH / 2 - 0.30, -0.18, 0, 0, 'metal');
      builder.box(0.36, 0.14, 0.05, side * 0.78, 1.60, CAR_LENGTH / 2 - 0.22, 0, 0, 0, 'light');
      builder.box(0.65, 0.07, 0.04, side * 1.02, 1.40, CAR_LENGTH / 2 - 0.22, 0, 0, 0, 'pinstripe');
      // Wipers.
      builder.beamBetween(
        new THREE.Vector3(side * 0.20, 2.44, CAR_LENGTH / 2 - 1.14),
        new THREE.Vector3(side * 0.73, 2.78, CAR_LENGTH / 2 - 1.10),
        0.022, 0.022, 'metal'
      );
    }
    // Dark cab mask wraps over the very tip of the nose so the white shell
    // does not read as a blank oval head-on.
    const fascia = new RoundedBoxGeometry(0.84, 1.02, 0.08, 3, 0.09);
    const fm = new THREE.Matrix4().compose(
      new THREE.Vector3(0, 2.45, CAR_LENGTH / 2 + 0.045),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.10, 0, 0)),
      new THREE.Vector3(1, 1, 1)
    );
    builder.add(fascia, fm, 'gasket');
    fascia.dispose();
    builder.box(0.50, 0.32, 0.06, 0, 1.12, CAR_LENGTH / 2 + 0.055, -0.10, 0, 0, 'metal');
    builder.box(0.58, 0.08, 0.06, 0, 2.02, CAR_LENGTH / 2 + 0.045, -0.14, 0, 0, 'gasket');
    builder.box(0.025, 0.62, 0.035, 0, 2.74, CAR_LENGTH / 2 + 0.06, 0, 0, 0, 'metal');
    // Destination strip and a small service hatch.
    builder.box(1.15, 0.14, 0.045, 0, 2.25, CAR_LENGTH / 2 - 0.62, 0, 0, 0, 'light');
    builder.box(0.80, 0.25, 0.035, 0, 1.12, CAR_LENGTH / 2 - 0.22, 0, 0, 0, 'metal');
    builder.box(0.92, 0.20, 0.022, 0, 3.03, CAR_LENGTH / 2 - 0.95, 0, 0, 0, 'metal');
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
  for (const side of [-1, 1]) {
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
        opacity: 0.42
      }));
      glow.position.set(side * 0.78, 1.60, CAR_LENGTH / 2 - 0.16);
      glow.scale.set(0.34, 0.34, 1);
      carGroup.add(glow);

      const light = new THREE.SpotLight(0xffe1b8, 520, 190, 0.21, 0.7, 1.7);
      light.position.set(side * 0.78, 1.60, CAR_LENGTH / 2 - 0.35);
      light.target.position.set(side * 0.95, 0.0, CAR_LENGTH / 2 + 42);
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
