import * as THREE from 'three';
import { MeshBuilder } from '../core/meshBuilder.js';
import { lanePosition, pathYaw, pathCurvature, routeY } from '../world/path.js';
import { clamp, lerp, smoothstep, damp } from '../core/math.js';

const CAR_LENGTH = 23.4;
const CAR_PITCH = 24.2;
const CAR_WIDTH = 3.26;
const HALF_WIDTH = CAR_WIDTH / 2;
const CENTER_Y = 2.18;
const HALF_HEIGHT = 1.64;

const SHAPE_INFO = {
  fuxing: { nose: 0.34, tipWidth: 0.25, tipHeight: 0.55, brow: 0.34 },
  shinkansen: { nose: 0.46, tipWidth: 0.19, tipHeight: 0.5, brow: 0.27 },
  ice: { nose: 0.27, tipWidth: 0.36, tipHeight: 0.62, brow: 0.24 },
  azuma: { nose: 0.3, tipWidth: 0.29, tipHeight: 0.56, brow: 0.31 }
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
  const longitudinal = 34;
  const radial = 20;
  const positions = [];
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
  const backCenter = positions.length / 3;
  const pBack = profileAt(-CAR_LENGTH / 2);
  positions.push(0, pBack.centerY, -CAR_LENGTH / 2);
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
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

function makeMaterials(train) {
  const body = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(train.body),
    roughness: 0.32,
    metalness: 0.22,
    clearcoat: 0.75,
    clearcoatRoughness: 0.2,
    envMapIntensity: 1.1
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
    roughness: 0.12,
    metalness: 0.52,
    clearcoat: 1,
    clearcoatRoughness: 0.1,
    emissive: new THREE.Color('#071216'),
    emissiveIntensity: 0.15,
    envMapIntensity: 1.5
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
  return { body, accent, pinstripe, glass, roof, metal, wheel, light, tail };
}

function buildCar(train, materials, isLead, isTail, hasPantograph) {
  const shape = SHAPE_INFO[train.shape] || SHAPE_INFO.fuxing;
  const builder = new MeshBuilder(materials);
  const shell = makeCarShell(train.shape, isLead, isTail);
  builder.add(shell, null, 'body');
  shell.dispose();

  // Underframe and equipment.
  builder.box(2.66, 0.34, CAR_LENGTH - 2.2, 0, 0.74, 0, 0, 0, 0, 'metal');
  builder.box(1.2, 0.65, 2.0, 0, 0.82, 3.2, 0, 0, 0, 'metal');
  builder.box(0.92, 0.55, 1.3, 0, 0.78, -7.8, 0, 0, 0, 'metal');

  // Bogies and wheels.
  for (const bogieZ of [-7.3, 7.3]) {
    builder.box(2.16, 0.42, 2.9, 0, 0.73, bogieZ, 0, 0, 0, 'metal');
    for (const axle of [-1.0, 1.0]) {
      for (const side of [-1, 1]) {
        const wheel = new THREE.CylinderGeometry(0.46, 0.46, 0.14, 16);
        wheel.rotateZ(Math.PI / 2);
        builder.add(wheel, new THREE.Matrix4().makeTranslation(side * 1.36, 0.47, bogieZ + axle));
        wheel.dispose();
      }
    }
  }

  // Long window strips / individual windows, inset a touch from the shell.
  const windowCount = isLead ? 6 : 7;
  for (let side = -1; side <= 1; side += 2) {
    for (let w = 0; w < windowCount; w++) {
      const z = -CAR_LENGTH / 2 + 4.1 + w * 2.45;
      const leadClearance = isLead ? 3.9 : 2.3;
      if (z > CAR_LENGTH / 2 - leadClearance) continue;
      builder.box(0.045, 0.55, 1.34, side * (HALF_WIDTH + 0.014), 2.62, z, 0, 0, 0, 'glass');
    }
    // Doors, only on the middle cars.
    if (!isLead && !isTail) {
      for (const doorZ of [-7.4, 7.4]) {
        builder.box(0.035, 1.82, 0.96, side * (HALF_WIDTH + 0.02), 1.72, doorZ, 0, 0, 0, 'metal');
        builder.box(0.04, 1.78, 0.62, side * (HALF_WIDTH + 0.022), 1.72, doorZ, 0, 0, 0, 'body');
      }
    }
    // Livery stripe, segmented to follow the nose taper.
    const stripeSegments = 28;
    for (let s = 0; s < stripeSegments; s++) {
      const z = -CAR_LENGTH / 2 + 0.4 + (s / stripeSegments) * (CAR_LENGTH - 0.8);
      const frontT = clamp((z - (CAR_LENGTH / 2 - CAR_LENGTH * shape.nose)) / (CAR_LENGTH * shape.nose));
      const backT = clamp(((-CAR_LENGTH / 2 + CAR_LENGTH * shape.nose) - z) / (CAR_LENGTH * shape.nose));
      let squeeze = 0;
      if (isLead) squeeze = Math.pow(smoothstep(0.04, 1, frontT), 1.15);
      if (isTail) squeeze = Math.max(squeeze, Math.pow(smoothstep(0.04, 1, backT), 1.1));
      const widthScale = 1 - squeeze * (1 - shape.tipWidth);
      const x = side * (HALF_WIDTH * widthScale + 0.008);
      // At the pointed nose the stripe dives downward like a brush stroke.
      const drop = squeeze * (isLead && frontT > 0.25 || isTail && backT > 0.25 ? 0.3 : 0);
      const segLength = (CAR_LENGTH - 0.8) / stripeSegments + 0.03;
      builder.box(0.018, 0.22, segLength, x, 1.97 - drop, z, 0, 0, 0, 'accent');
      builder.box(0.016, 0.045, segLength, x - side * 0.005, 1.79 - drop * 0.65, z, 0, 0, 0, 'pinstripe');
    }
  }

  // Blue/white roof furniture and aerials.
  builder.box(2.5, 0.28, 8.8, 0, 3.82, -1.3, 0, 0, 0, 'roof');
  for (const acz of [-7.2, 3.8, 8.4]) {
    builder.box(1.7, 0.22, 1.2, 0, 3.95, acz, 0, 0, 0, 'roof');
  }
  builder.cylinder(0.055, 0.055, 0.8, 5, 0.8, 4.1, 1.0, 0, 0, 0, 'metal');

  // Cab details.
  if (isLead) {
    // Windscreen band, set into the nose. The slant reads well from the
    // side and catches the sky.
    const glass = new THREE.BoxGeometry(1.72, 0.68, 0.08);
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(0, 2.78, CAR_LENGTH / 2 - 1.1),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.42, 0, 0)),
      new THREE.Vector3(1, 1, 1)
    );
    builder.add(glass, m, 'glass');
    glass.dispose();
    for (const side of [-1, 1]) {
      builder.box(0.45, 0.16, 0.05, side * 1.02, 1.35, CAR_LENGTH / 2 - 0.8, 0, 0, 0, 'light');
      builder.box(0.22, 0.08, 0.04, side * 1.16, 1.18, CAR_LENGTH / 2 - 0.67, 0, 0, 0, 'tail');
    }
    builder.box(0.9, 0.25, 0.06, 0, 1.76, CAR_LENGTH / 2 - 0.5, 0, 0, 0, 'glass');
  }
  if (isTail) {
    for (const side of [-1, 1]) {
      builder.box(0.55, 0.18, 0.05, side * 1.04, 1.42, -CAR_LENGTH / 2 + 0.55, 0, 0, 0, 'tail');
    }
    const glass = new THREE.BoxGeometry(1.55, 0.58, 0.08);
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(0, 2.76, -CAR_LENGTH / 2 + 0.9),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0.38, Math.PI, 0)),
      new THREE.Vector3(1, 1, 1)
    );
    builder.add(glass, m, 'glass');
    glass.dispose();
  }

  // Pantograph: a light, skeletal single-arm unit on one roof.
  if (hasPantograph) {
    const baseY = 4.02;
    builder.box(1.8, 0.12, 0.8, 0, baseY, -3.0, 0, 0, 0, 'metal');
    builder.cylinderBetween(
      new THREE.Vector3(-0.7, baseY + 0.1, -3.0),
      new THREE.Vector3(0.45, baseY + 1.2, -2.2),
      0.035,
      5,
      'metal'
    );
    builder.cylinderBetween(
      new THREE.Vector3(0.45, baseY + 1.2, -2.2),
      new THREE.Vector3(-0.25, baseY + 2.05, -1.15),
      0.032,
      5,
      'metal'
    );
    builder.box(2.2, 0.09, 0.12, 0, baseY + 2.12, -1.0, 0, 0, 0, 'metal');
  }

  const group = builder.build({ name: 'train-car', castShadow: true, receiveShadow: true });
  group.userData.hasPantograph = hasPantograph;
  group.userData.isLead = isLead;
  group.userData.isTail = isTail;
  return group;
}

export class TrainModel {
  constructor(config, scene) {
    this.scene = scene;
    this.config = config;
    this.root = new THREE.Group();
    this.root.name = `train-${config.id}`;
    this.group = this.root;
    this.materials = makeMaterials(config);
    this.carCount = 5;
    this.cars = [];
    for (let i = 0; i < this.carCount; i++) {
      const isLead = i === 0;
      const isTail = i === this.carCount - 1;
      const car = buildCar(config, this.materials, isLead, isTail, i === 1 || i === 3);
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
      const yaw = pathYaw(carZ);
      const grade = (routeY(carZ + 0.9) - routeY(carZ - 0.9)) / 1.8;
      const localLean = this.lean * (i === 0 ? 1 : 0.8);
      const euler = new THREE.Euler(-Math.atan(grade) + Math.sin(this.time * 0.7 + i) * 0.0005 * speedFactor, yaw, localLean, 'YXZ');
      p.set(pos.x, pos.y, pos.z);
      this.cars[i].position.copy(p);
      this.cars[i].quaternion.setFromEuler(euler);
      this.cars[i].userData.railZ = carZ;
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
