import * as THREE from 'three';
import { clamp, damp, lerp, smoothstep, easeInOutCubic } from '../core/math.js';
import { lanePosition, pathPoint, pathRight, pathYaw, routeY } from '../world/path.js';
import { terrainHeight } from '../world/terrain.js';

const MODES = [
  { id: 'chase', name: '追光', en: 'CHASE' },
  { id: 'vista', name: '远望', en: 'VISTA' },
  { id: 'close', name: '贴近', en: 'CLOSE' }
];

export class ChaseCamera {
  constructor(camera, trainModel) {
    this.camera = camera;
    this.train = trainModel;
    this.modeIndex = 0;
    this.modes = MODES;
    this.current = new THREE.Vector3();
    this.desired = new THREE.Vector3();
    this.lookAt = new THREE.Vector3();
    this.lookTarget = new THREE.Vector3();
    this.initialized = false;
    this.time = 0;
    this.intro = 0;
    this.transitionFrom = null;
    this.transitionT = 1;
    this.baseFov = 55;
    this.menuCenter = new THREE.Vector3();
  }

  get mode() {
    return this.modes[this.modeIndex];
  }

  cycle() {
    this.modeIndex = (this.modeIndex + 1) % this.modes.length;
    this.transitionFrom = this.camera.position.clone();
    this.transitionT = 0;
    return this.mode;
  }

  updateMenu(dt, physics, orbit = 0) {
    this.time += dt;
    const z = physics.z - 44;
    const p = lanePosition(z, 0);
    this.menuCenter.set(p.x, p.y + 2.4, p.z);
    const yaw = pathYaw(z);
    const side = new THREE.Vector3(1, 0, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw + 0.2);
    const angle = -0.34 + Math.sin(this.time * 0.055) * 0.1 + orbit * 0.13;
    const distance = 47 + Math.sin(this.time * 0.038) * 2.2;
    const height = 13.8 + Math.sin(this.time * 0.052 + 1) * 1.2;
    const forward = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
    const desired = new THREE.Vector3(
      p.x - side.x * Math.cos(angle) * distance + forward.x * Math.sin(angle) * distance,
      p.y + height,
      p.z - side.z * Math.cos(angle) * distance + forward.z * Math.sin(angle) * distance
    );
    const target = new THREE.Vector3(p.x, p.y + 2.1, p.z + 12);
    if (!this.initialized) {
      this.camera.position.copy(desired);
      this.lookAt.copy(target);
      this.initialized = true;
    } else {
      this.camera.position.lerp(desired, 1 - Math.exp(-2.6 * dt));
      this.lookAt.lerp(target, 1 - Math.exp(-3.5 * dt));
    }
    this.camera.lookAt(this.lookAt);
    this.camera.fov = lerp(this.camera.fov, 47, 1 - Math.exp(-2 * dt));
    this.camera.updateProjectionMatrix();
  }

  startChaseTransition() {
    this.transitionFrom = this.camera.position.clone();
    this.transitionT = 0;
  }

  update(dt, physics, laneOffset, speedFactor) {
    this.time += dt;
    const mode = this.mode.id;
    const zHead = physics.z;
    const carCount = this.train.carCount || 5;
    const trainLength = carCount * (this.train.pitch || 24.2);
    const lastZ = zHead - trainLength;
    let cameraZ;
    let sideOffset;
    let height;
    let lookZ;
    let lookY;
    let lookSide;
    let baseFov;

    if (mode === 'vista') {
      cameraZ = zHead - trainLength * 0.7;
      sideOffset = -68;
      height = 24;
      lookZ = zHead - trainLength * 0.3;
      lookY = 1.8;
      lookSide = 0;
      baseFov = 41;
    } else if (mode === 'close') {
      cameraZ = lastZ - 13;
      sideOffset = 5.4;
      height = 4.4;
      lookZ = zHead + 25;
      lookY = 2.0;
      lookSide = 0;
      baseFov = 61;
    } else {
      cameraZ = lastZ - 21;
      sideOffset = -12.8;
      height = 9.3;
      lookZ = zHead - 2 + speedFactor * 62;
      lookY = 2.25;
      lookSide = 0;
      baseFov = 55;
    }

    const ahead = lanePosition(lookZ, lookSide);
    const extraBack = mode === 'chase' ? speedFactor * 14 : speedFactor * 4;
    const p = lanePosition(cameraZ - extraBack, sideOffset * (1 + speedFactor * 0.22), 0);
    const ground = terrainHeight(p.x, p.z);
    const targetY = Math.max(p.y + height + speedFactor * 2.5, ground + 3.4);
    const shakeAmp = Math.pow(speedFactor, 2) * 0.045;
    const shakeX = Math.sin(this.time * 9.4) * shakeAmp;
    const shakeY = Math.cos(this.time * 7.8 + 1.1) * shakeAmp * 0.7;

    this.desired.set(p.x + shakeX, targetY + shakeY, p.z);
    const aheadGround = terrainHeight(ahead.x, ahead.z);
    this.lookTarget.set(
      ahead.x,
      Math.max(ahead.y + lookY, aheadGround + 1.5),
      ahead.z
    );

    if (!this.initialized) {
      this.current.copy(this.desired);
      this.lookAt.copy(this.lookTarget);
      this.camera.position.copy(this.desired);
      this.initialized = true;
    }

    if (this.transitionT < 1) {
      this.transitionT = Math.min(1, this.transitionT + dt / 1.25);
      const t = easeInOutCubic(this.transitionT);
      this.camera.position.copy(this.transitionFrom).lerp(this.desired, t);
    } else {
      const smooth = 1 - Math.exp(-(mode === 'vista' ? 3.2 : 5.6) * dt);
      const verticalSmooth = 1 - Math.exp(-4.8 * dt);
      this.camera.position.x = lerp(this.camera.position.x, this.desired.x, smooth);
      this.camera.position.z = lerp(this.camera.position.z, this.desired.z, smooth);
      this.camera.position.y = lerp(this.camera.position.y, this.desired.y, verticalSmooth);
    }

    this.lookAt.lerp(this.lookTarget, 1 - Math.exp(-(mode === 'vista' ? 3.6 : 5.4) * dt));
    this.camera.lookAt(this.lookAt);
    const targetFov = baseFov + speedFactor * (mode === 'close' ? 15 : 10);
    this.camera.fov = damp(this.camera.fov, targetFov, 2.2, dt);
    this.camera.updateProjectionMatrix();
  }

  worldPointAt(z, offset = 0, lift = 0) {
    return lanePosition(z, offset, lift);
  }
}
