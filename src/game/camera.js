import * as THREE from 'three';
import { clamp, damp, lerp, smoothstep, easeInOutCubic } from '../core/math.js';
import { lanePosition, pathPoint, pathRight, pathYaw, routeY, nextBridge } from '../world/path.js';
import { terrainHeight } from '../world/terrain.js';

const MODES = [
  { id: 'chase', name: '追车', en: 'CHASE' },
  { id: 'cab', name: '驾驶室', en: 'CAB' },
  { id: 'passenger', name: '车窗', en: 'WINDOW' },
  { id: 'lineside', name: '线旁', en: 'LINESIDE' },
  { id: 'cinema', name: '电影', en: 'CINEMA' },
  { id: 'free', name: '自由', en: 'FREE' }
];

export class ChaseCamera {
  constructor(camera, train) {
    this.camera = camera;
    this.train = train;
    this.interior = null;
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
    this.cinemaTime = 0;
    this.lineside = null;
    this.linesideSide = 1;
    this.freeYaw = -0.85;
    this.freePitch = 0.24;
    this.freeDistance = 46;
    this.freeFocus = 'train';
    this.freeTarget = new THREE.Vector3();
    this.freeDesired = new THREE.Vector3();
    this.freeLook = new THREE.Vector3();
    this.modeCut = false;
    this.branchFocusZ = null;
  }

  get mode() {
    return this.modes[this.modeIndex];
  }

  getModes() {
    return this.modes;
  }

  setMode(id) {
    const index = this.modes.findIndex((m) => m.id === id);
    if (index < 0 || index === this.modeIndex) return this.mode;
    this.modeIndex = index;
    this.cinemaTime = 0;
    this.lineside = null;
    this.modeCut = true;
    this.transitionFrom = this.camera.position.clone();
    this.transitionT = 1;
    return this.mode;
  }

  cycle() {
    this.modeIndex = (this.modeIndex + 1) % this.modes.length;
    this.cinemaTime = 0;
    this.lineside = null;
    this.modeCut = true;
    this.transitionFrom = this.camera.position.clone();
    this.transitionT = 1;
    return this.mode;
  }

  rotateFree(dx, dy) {
    this.freeYaw += dx * 0.006;
    this.freePitch = clamp(this.freePitch + dy * 0.004, -0.12, 1.06);
  }

  zoomFree(delta) {
    this.freeDistance = clamp(this.freeDistance + delta * 0.06, 9, 190);
  }

  cycleFreeFocus() {
    this.freeFocus = this.freeFocus === 'lead' ? 'train' : 'lead';
    if (this.freeFocus === 'lead') {
      this.freeDistance = clamp(this.freeDistance, 12, 42);
      this.freePitch = 0.10;
    } else {
      this.freeDistance = Math.max(this.freeDistance, 40);
      this.freePitch = 0.22;
    }
    return this.freeFocus;
  }

  offsetAt(laneOffset, z) {
    return typeof laneOffset === 'function' ? laneOffset(z) : laneOffset;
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
    if ((mode === 'cab' || mode === 'passenger') && this.interior) {
      if (this.interior.getPose(mode, this.camera)) {
        this.lookAt.copy(this.camera.getWorldDirection(new THREE.Vector3()).multiplyScalar(20).add(this.camera.position));
        this.modeCut = false;
        return;
      }
    }

    const zHead = physics.z;
    const carCount = this.train.carCount || 6;
    const trainLength = carCount * (this.train.pitch || 24.2);
    const headOffset = this.offsetAt(laneOffset, zHead);
    let targetFov = 55;
    let damping = 5.2;
    let vertical = 4.8;
    let snap = this.modeCut;
    this.camera.up.set(0, 1, 0);

    if (mode === 'chase') {
      const lastZ = zHead - trainLength;
      const cameraZ = lastZ - 21 + speedFactor * -3.5;
      const sideOffset = -12.8 * (1 + speedFactor * 0.10);
      let lookZ = zHead - 2 + speedFactor * 62;
      if (this.branchFocusZ) lookZ = Math.min(lookZ, this.branchFocusZ);
      const p = lanePosition(cameraZ, this.offsetAt(laneOffset, cameraZ) + sideOffset, 0);
      const ground = terrainHeight(p.x, p.z);
      const extraBack = speedFactor * 14;
      const targetY = Math.max(p.y + 9.3 + speedFactor * 2.5, ground + 3.4);
      const shakeAmp = Math.pow(speedFactor, 2) * 0.045;
      this.desired.set(
        p.x + Math.sin(this.time * 9.4) * shakeAmp,
        targetY + Math.cos(this.time * 7.8 + 1.1) * shakeAmp * 0.7,
        p.z - extraBack
      );
      const lookP = lanePosition(lookZ, this.offsetAt(laneOffset, lookZ), 0);
      const lookGround = terrainHeight(lookP.x, lookP.z);
      this.lookTarget.set(lookP.x, Math.max(lookP.y + 2.25, lookGround + 1.5), lookP.z);
      targetFov = 55 + speedFactor * 10;
    } else if (mode === 'cinema') {
      this.cinemaTime += dt;
      const t = this.cinemaTime;
      const midZ = zHead - trainLength * 0.48;
      const side = 50 + Math.sin(t * 0.045) * 5 + smoothstep(0, 7, t) * 6;
      const camZ = midZ + 14 + Math.sin(t * 0.031) * 12;
      const p = lanePosition(camZ, this.offsetAt(laneOffset, camZ) - side, 0);
      const ground = terrainHeight(p.x, p.z);
      const height = 10.5 + Math.sin(t * 0.055 + 1.0) * 1.8;
      this.desired.set(p.x, Math.max(p.y + height, ground + 5.2), p.z);
      const targetP = lanePosition(zHead - trainLength * 0.42, this.offsetAt(laneOffset, zHead - trainLength * 0.42), 0);
      this.lookTarget.set(targetP.x, targetP.y + 2.4, targetP.z);
      targetFov = 35 + Math.sin(t * 0.04) * 1.2;
      damping = 6.5;
      vertical = 6.0;
      snap = true;
    } else if (mode === 'lineside') {
      if (!this.lineside || zHead > this.lineside.anchorZ + 55) {
        const aheadBridge = nextBridge(zHead + 50);
        const useBridge = aheadBridge && aheadBridge.centerZ - zHead < 850 && aheadBridge.centerZ - zHead > 80;
        const anchorZ = useBridge ? aheadBridge.centerZ - 35 : zHead + 95;
        this.linesideSide *= -1;
        const lateral = this.linesideSide * (useBridge ? 44 : 30);
        this.lineside = { anchorZ, lateral, height: useBridge ? 14 : 7.5 + Math.sin(this.time * 0.1) * 1.2 };
        this.lineside.baseY = routeY(anchorZ);
      }
      const l = this.lineside;
      const p = lanePosition(l.anchorZ, this.offsetAt(laneOffset, l.anchorZ) + l.lateral, 0);
      const ground = terrainHeight(p.x, p.z);
      this.desired.set(p.x, Math.max(l.baseY + l.height, ground + 3.2), p.z);
      const targetP = lanePosition(zHead - trainLength * 0.20, headOffset, 0);
      this.lookTarget.set(targetP.x, targetP.y + 2.6, targetP.z);
      targetFov = 43;
      damping = 999;
      vertical = 999;
      snap = true;
    } else if (mode === 'free') {
      const midZ = zHead - trainLength * 0.48;
      const focusZ = this.freeFocus === 'lead' ? zHead - 3.0 : midZ;
      const targetP = lanePosition(focusZ, this.offsetAt(laneOffset, focusZ), 0);
      this.freeTarget.set(targetP.x, targetP.y + 2.2, targetP.z);
      const yaw = pathYaw(midZ) + this.freeYaw;
      const horizontal = Math.cos(this.freePitch) * this.freeDistance;
      this.freeDesired.set(
        this.freeTarget.x + Math.sin(yaw) * horizontal,
        this.freeTarget.y + Math.sin(this.freePitch) * this.freeDistance + 1.8,
        this.freeTarget.z + Math.cos(yaw) * horizontal
      );
      const ground = terrainHeight(this.freeDesired.x, this.freeDesired.z);
      this.freeDesired.y = Math.max(this.freeDesired.y, ground + 2.2);
      this.keepFreeCameraOutsideTrain(this.freeDesired);
      this.freeDesired.y = Math.max(this.freeDesired.y, terrainHeight(this.freeDesired.x, this.freeDesired.z) + 2.2);
      this.desired.copy(this.freeDesired);
      this.lookTarget.copy(this.freeTarget);
      targetFov = 55;
      damping = 11;
      vertical = 9;
      snap = this.modeCut;
    } else {
      // Unknown mode: use a safe chase framing.
      const p = lanePosition(zHead - trainLength - 20, headOffset - 12, 9);
      this.desired.set(p.x, p.y, p.z);
      this.lookTarget.set(p.x, p.y + 2, p.z + 30);
    }

    if (snap || !this.initialized) {
      this.camera.position.copy(this.desired);
      this.lookAt.copy(this.lookTarget);
      this.initialized = true;
      this.modeCut = false;
    } else {
      const smooth = 1 - Math.exp(-damping * dt);
      const vs = 1 - Math.exp(-vertical * dt);
      this.camera.position.x = lerp(this.camera.position.x, this.desired.x, smooth);
      this.camera.position.z = lerp(this.camera.position.z, this.desired.z, smooth);
      this.camera.position.y = lerp(this.camera.position.y, this.desired.y, vs);
      this.lookAt.lerp(this.lookTarget, 1 - Math.exp(-Math.min(8, damping) * dt));
    }
    this.camera.lookAt(this.lookAt);
    this.camera.fov = damp(this.camera.fov, targetFov, 2.8, dt);
    this.camera.updateProjectionMatrix();
  }

  keepFreeCameraOutsideTrain(point) {
    if (!this.train?.cars) return point;
    const q = new THREE.Quaternion();
    for (const car of this.train.cars) {
      q.copy(car.quaternion).invert();
      const local = point.clone().sub(car.position).applyQuaternion(q);
      if (Math.abs(local.x) < 2.15 && local.y > -0.4 && local.y < 5.8 && Math.abs(local.z) < 12.6) {
        const side = local.x >= 0 ? 1 : -1;
        local.x = side * 3.6;
        point.copy(local.applyQuaternion(car.quaternion).add(car.position));
      }
    }
    return point;
  }

  worldPointAt(z, offset = 0, lift = 0) {
    return lanePosition(z, offset, lift);
  }
}
