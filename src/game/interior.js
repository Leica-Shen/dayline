import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

/**
 * Hand-built cab and passenger-cabin stage for the non-chase camera modes.
 *
 * The exterior train is hidden while these groups are visible. Each stage is
 * placed on the real car transform every frame, so the cabin pitches and sways
 * with the rails instead of floating in front of a moving backdrop.
 */
export class InteriorStage {
  constructor(scene, train) {
    this.scene = scene;
    this.train = train;
    this.root = new THREE.Group();
    this.root.name = 'train-interior';
    this.root.visible = false;
    scene.add(this.root);
    this.time = 0;
    this.view = null;
    this.screenCanvas = document.createElement('canvas');
    this.screenCanvas.width = 512;
    this.screenCanvas.height = 256;
    this.screenCtx = this.screenCanvas.getContext('2d');
    this.screenTexture = new THREE.CanvasTexture(this.screenCanvas);
    this.screenTexture.colorSpace = THREE.SRGBColorSpace;
    this.lastDisplaySpeed = -999;
    this.makeMaterials(train);
    this.cab = this.buildCab();
    this.passenger = this.buildPassenger();
    this.cab.visible = false;
    this.passenger.visible = false;
    this.root.add(this.cab, this.passenger);
    this.drawScreen(0);
  }

  makeMaterials(train) {
    const accent = new THREE.Color(train.accent);
    const accentSoft = accent.clone().lerp(new THREE.Color('#c9c5b7'), 0.65);
    this.mats = {
      dash: new THREE.MeshStandardMaterial({ color: '#151a18', roughness: 0.68, metalness: 0.22 }),
      dashSoft: new THREE.MeshStandardMaterial({ color: '#262b27', roughness: 0.84, metalness: 0.06 }),
      panel: new THREE.MeshStandardMaterial({ color: '#4b4e48', roughness: 0.78, metalness: 0.08 }),
      panelDark: new THREE.MeshStandardMaterial({ color: '#222824', roughness: 0.82, metalness: 0.1 }),
      metal: new THREE.MeshStandardMaterial({ color: '#747b74', roughness: 0.34, metalness: 0.78, envMapIntensity: 1.3 }),
      floor: new THREE.MeshStandardMaterial({ color: '#33342f', roughness: 0.96, metalness: 0.02 }),
      seat: new THREE.MeshStandardMaterial({ color: '#394b52', roughness: 0.9, metalness: 0.02 }),
      seatAccent: new THREE.MeshStandardMaterial({ color: accentSoft, roughness: 0.8, metalness: 0.03 }),
      headrest: new THREE.MeshStandardMaterial({ color: '#e4dfd1', roughness: 0.9, metalness: 0.01 }),
      glass: new THREE.MeshPhysicalMaterial({
        color: '#a9c1c8',
        roughness: 0.035,
        metalness: 0.05,
        transparent: true,
        opacity: 0.11,
        side: THREE.DoubleSide,
        depthWrite: false,
        envMapIntensity: 2.0
      }),
      screen: new THREE.MeshBasicMaterial({ map: this.screenTexture, toneMapped: false, side: THREE.DoubleSide }),
      screenPanel: new THREE.MeshBasicMaterial({ color: '#101817', toneMapped: false }),
      lightStrip: new THREE.MeshStandardMaterial({
        color: '#f4ddb7', emissive: '#ffd09a', emissiveIntensity: 0.9, roughness: 0.4, side: THREE.DoubleSide
      }),
      warmLight: new THREE.MeshStandardMaterial({
        color: '#e9bd8b', emissive: '#d69a5d', emissiveIntensity: 0.55, roughness: 0.7
      })
    };
  }

  box(group, w, h, d, x, y, z, mat, rx = 0, ry = 0, rz = 0) {
    const geo = new THREE.BoxGeometry(w, h, d);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    mesh.rotation.set(rx, ry, rz);
    mesh.receiveShadow = false;
    mesh.castShadow = false;
    group.add(mesh);
    return mesh;
  }

  rounded(group, w, h, d, radius, x, y, z, mat) {
    const geo = new RoundedBoxGeometry(w, h, d, 3, radius);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    group.add(mesh);
    return mesh;
  }

  plane(group, w, h, x, y, z, mat, rx = 0, ry = 0, rz = 0) {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    mesh.position.set(x, y, z);
    mesh.rotation.set(rx, ry, rz);
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    group.add(mesh);
    return mesh;
  }

  buildCab() {
    const g = new THREE.Group();
    g.name = 'cab-interior';
    // Floor and roof. Local origin is the car centre at rail height.
    this.box(g, 2.65, 0.09, 6.6, 0, 1.10, 8.0, this.mats.floor);
    this.box(g, 2.58, 0.10, 6.5, 0, 3.70, 8.0, this.mats.dashSoft);
    // Side walls with a generous side-window opening.
    for (const side of [-1, 1]) {
      this.box(g, 0.10, 0.72, 6.0, side * 1.46, 1.48, 8.0, this.mats.panel);
      this.box(g, 0.10, 0.26, 6.0, side * 1.46, 3.52, 8.0, this.mats.panel);
      for (const z of [5.4, 8.2, 10.7]) {
        this.box(g, 0.12, 1.45, 0.16, side * 1.46, 2.60, z, this.mats.panelDark);
      }
      const sideGlass = this.plane(g, 2.6, 1.06, side * 1.452, 2.66, 8.1, this.mats.glass, 0, side * Math.PI / 2, 0);
      sideGlass.renderOrder = 3;
    }
    // A softly lit ceiling.
    this.box(g, 1.6, 0.035, 4.0, 0, 3.63, 8.7, this.mats.lightStrip);
    this.box(g, 2.2, 0.04, 0.08, 0, 3.64, 6.6, this.mats.warmLight);
    // Dashboard, cowl, instrument screen and driver desks.
    this.box(g, 2.46, 0.22, 0.52, 0, 2.06, 10.7, this.mats.dash);
    const dash = this.box(g, 2.34, 0.34, 1.25, 0, 2.16, 10.15, this.mats.dash, -0.08);
    this.box(g, 2.30, 0.06, 0.60, 0, 2.40, 10.28, this.mats.dashSoft, -0.12);
    this.plane(g, 1.10, 0.52, 0, 2.50, 10.72, this.mats.screen, -0.42, Math.PI, 0);
    for (const side of [-1, 1]) {
      this.box(g, 0.34, 0.06, 0.88, side * 0.76, 2.30, 9.65, this.mats.dashSoft, -0.12);
      this.box(g, 0.22, 0.13, 0.36, side * 0.76, 2.22, 9.30, this.mats.metal, -0.2);
      this.box(g, 0.08, 0.26, 0.06, side * 0.55, 2.35, 9.35, this.mats.metal, -0.3);
      this.box(g, 0.045, 0.20, 0.04, side * 0.55, 2.40, 9.32, this.mats.lightStrip, -0.3);
    }
    // Upper cowl and sun visor.
    this.box(g, 2.4, 0.28, 0.36, 0, 3.42, 10.82, this.mats.dashSoft);
    this.box(g, 2.18, 0.08, 0.44, 0, 3.30, 10.30, this.mats.dash, -0.1);
    // A-pillars and windshield surround.
    for (const side of [-1, 1]) {
      this.box(g, 0.12, 1.34, 0.18, side * 1.16, 2.86, 11.03, this.mats.dashSoft);
      this.box(g, 0.12, 0.4, 0.30, side * 1.10, 1.90, 10.92, this.mats.dashSoft);
    }
    this.box(g, 2.3, 0.12, 0.18, 0, 3.48, 11.02, this.mats.dashSoft);
    this.box(g, 2.30, 0.20, 0.25, 0, 2.18, 11.0, this.mats.dashSoft);
    const windshield = this.plane(g, 2.16, 1.18, 0, 2.87, 11.06, this.mats.glass, -0.12, 0, 0);
    windshield.renderOrder = 3;
    // Driver seat behind the viewpoint, plus a second crew seat.
    for (const x of [-0.68, 0.68]) {
      this.rounded(g, 0.58, 0.20, 0.62, 0.08, x, 1.63, 6.12, this.mats.seat);
      this.rounded(g, 0.64, 0.88, 0.20, 0.09, x, 2.02, 5.64, this.mats.seat);
      this.rounded(g, 0.40, 0.20, 0.16, 0.06, x, 2.56, 5.66, this.mats.headrest);
    }
    // Small centre console and a folded desk.
    this.box(g, 0.22, 0.20, 0.82, 0, 1.34, 7.8, this.mats.dash);
    this.box(g, 0.45, 0.055, 0.62, 0, 1.62, 8.8, this.mats.dashSoft);
    this.box(g, 2.1, 0.04, 0.06, 0, 3.66, 5.9, this.mats.lightStrip);
    const light = new THREE.PointLight(0xffd0a0, 2.0, 6.5, 1.9);
    light.position.set(0, 3.18, 8.2);
    g.add(light);
    g.userData.light = light;
    return g;
  }

  buildPassenger() {
    const g = new THREE.Group();
    g.name = 'passenger-interior';
    // The third car, a calm window-side slice of the saloon.
    this.box(g, 3.02, 0.10, 10.8, 0, 1.03, 0, this.mats.floor);
    this.box(g, 3.02, 0.10, 10.8, 0, 3.72, 0, this.mats.dashSoft);
    for (const side of [-1, 1]) {
      this.box(g, 0.09, 0.66, 10.8, side * 1.53, 1.40, 0, this.mats.panel);
      this.box(g, 0.09, 0.36, 10.8, side * 1.53, 3.52, 0, this.mats.panel);
      for (const z of [-5.2, -2.4, 0.4, 3.2, 5.2]) {
        this.box(g, 0.10, 1.65, 0.14, side * 1.53, 2.46, z, this.mats.panelDark);
      }
      const glass = this.plane(g, 10.0, 1.18, side * 1.535, 2.68, 0, this.mats.glass, 0, side * Math.PI / 2, 0);
      glass.renderOrder = 3;
    }
    // A light window surround gives the view a legible frame from the aisle.
    for (const z of [-5.15, 5.15]) {
      this.box(g, 0.06, 1.7, 0.10, -1.50, 2.52, z, this.mats.metal);
    }
    this.box(g, 0.06, 0.09, 10.3, -1.50, 3.36, 0, this.mats.metal);
    this.box(g, 0.06, 0.09, 10.3, -1.50, 1.74, 0, this.mats.metal);
    // Overhead luggage rack and warm cove light.
    for (const side of [-1, 1]) {
      this.box(g, 0.34, 0.05, 9.3, side * 1.12, 3.10, 0, this.mats.metal);
      this.box(g, 0.06, 0.28, 9.3, side * 1.28, 3.25, 0, this.mats.panelDark);
    }
    this.box(g, 1.38, 0.035, 7.6, 0, 3.66, 0, this.mats.lightStrip);
    // Two rows of seats, with a tray and armrests near the camera.
    for (const rowZ of [-2.0, 2.1]) {
      for (const side of [-1, 1]) {
        const x = side * 0.72;
        this.rounded(g, 0.58, 0.20, 0.62, 0.07, x, 1.48, rowZ, this.mats.seat);
        this.rounded(g, 0.62, 0.88, 0.18, 0.08, x, 1.88, rowZ - 0.30, this.mats.seat);
        this.rounded(g, 0.36, 0.20, 0.14, 0.06, x, 2.41, rowZ - 0.30, this.mats.seat);
        // Linen antimacassar on the visible face of the seat.
        this.rounded(g, 0.30, 0.11, 0.025, 0.02, x, 2.44, rowZ - 0.385, this.mats.headrest);
        // Seat-back information screen and a folded tray on the visible face.
        this.box(g, 0.40, 0.26, 0.018, x, 2.05, rowZ - 0.395, this.mats.screenPanel);
        this.box(g, 0.34, 0.012, 0.01, x, 2.15, rowZ - 0.405, this.mats.warmLight);
        this.box(g, 0.42, 0.035, 0.34, x, 1.72, rowZ - 0.48, this.mats.dashSoft);
        this.box(g, 0.42, 0.05, 0.48, x, 1.75, rowZ + 0.25, this.mats.dashSoft); // folded tray
        this.box(g, 0.08, 0.07, 0.50, x + side * 0.29, 1.65, rowZ + 0.10, this.mats.metal);
      }
    }
    // A shallow table at the window and a seat-back screen.
    this.box(g, 0.06, 0.5, 0.5, -1.10, 1.65, 0.25, this.mats.metal, 0, 0, 0.08);
    this.plane(g, 0.46, 0.28, -1.37, 2.45, -2.7, this.mats.screen, 0, Math.PI / 2, 0);
    this.box(g, 0.48, 0.035, 0.58, -1.06, 1.80, 0.15, this.mats.dashSoft);
    // Window-side reading lights and little green indicator LEDs.
    for (const z of [-2.4, 1.6]) {
      this.box(g, 0.12, 0.04, 0.04, -1.48, 3.02, z, this.mats.lightStrip);
      this.box(g, 0.03, 0.025, 0.025, -1.48, 2.88, z + 0.08, this.mats.warmLight);
    }
    const light = new THREE.PointLight(0xffd0a0, 1.8, 6.5, 1.9);
    light.position.set(0, 3.15, 1.2);
    g.add(light);
    g.userData.light = light;
    return g;
  }

  setView(mode) {
    this.view = mode;
    const isCab = mode === 'cab';
    const isPax = mode === 'passenger';
    this.cab.visible = isCab;
    this.passenger.visible = isPax;
    this.root.visible = isCab || isPax;
    this.cab.userData.light.visible = isCab;
    this.passenger.userData.light.visible = isPax;
  }

  update(dt, train, physics) {
    this.time += dt;
    if (!this.root.visible) return;
    const carIndex = this.view === 'cab' ? 0 : Math.min(2, train.carCount - 1);
    const car = train.cars[carIndex];
    if (!car) return;
    this.root.position.copy(car.position);
    this.root.quaternion.copy(car.quaternion);
    this.displaySpeed = physics.speedKmh;
    if (Math.abs(this.displaySpeed - this.lastDisplaySpeed) > 0.35) {
      this.drawScreen(this.displaySpeed);
      this.lastDisplaySpeed = this.displaySpeed;
    }
  }

  getPose(mode, camera) {
    if (!this.root.visible) return false;
    const cab = mode === 'cab';
    const eye = cab ? new THREE.Vector3(0.0, 2.76, 6.95) : new THREE.Vector3(0.42, 2.54, -0.15);
    // A barely perceptible body vibration gives the cab life without making
    // the horizon wobble.
    const speed = Math.min((this.displaySpeed || 0) / 320, 1);
    const shake = 0.0018 + speed * 0.005;
    eye.y += Math.sin(this.time * 8.2) * shake;
    eye.x += Math.sin(this.time * 6.1 + 1.4) * shake * 0.55;
    const look = cab ? new THREE.Vector3(0.0, 2.62, 13.0) : new THREE.Vector3(-4.2, 2.30, 1.80);
    this.root.updateMatrixWorld(true);
    const eyeWorld = this.root.localToWorld(eye.clone());
    const lookWorld = this.root.localToWorld(look.clone());
    camera.position.copy(eyeWorld);
    camera.up.set(0, 1, 0).applyQuaternion(this.root.quaternion);
    camera.fov = cab ? 67 : 62;
    camera.updateProjectionMatrix();
    camera.lookAt(lookWorld);
    camera.updateMatrixWorld(true);
    return true;
  }

  drawScreen(speedKmh) {
    const ctx = this.screenCtx;
    const w = 512;
    const h = 256;
    ctx.clearRect(0, 0, w, h);
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#0a1b1b');
    bg.addColorStop(1, '#071112');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(190,222,203,.38)';
    ctx.lineWidth = 2;
    ctx.strokeRect(10, 10, w - 20, h - 20);
    ctx.fillStyle = 'rgba(190,222,203,.7)';
    ctx.font = '18px "Helvetica Neue", Arial, sans-serif';
    ctx.letterSpacing = '3px';
    ctx.fillText('DAYLINE  /  MAIN LINE', 30, 48);
    ctx.fillStyle = '#e7efe4';
    ctx.font = '500 92px "Helvetica Neue", Arial, sans-serif';
    ctx.fillText(String(Math.round(speedKmh)).padStart(3, '0'), 28, 160);
    ctx.fillStyle = 'rgba(206,228,210,.75)';
    ctx.font = '20px "Helvetica Neue", Arial, sans-serif';
    ctx.fillText('km/h', 338, 156);
    ctx.fillStyle = 'rgba(206,228,210,.5)';
    ctx.font = '16px "Helvetica Neue", Arial, sans-serif';
    ctx.fillText('CAB  /  SYSTEM READY', 30, 210);
    const pct = Math.min(1, speedKmh / 350);
    ctx.fillStyle = 'rgba(206,228,210,.16)';
    ctx.fillRect(30, 226, 452, 5);
    ctx.fillStyle = '#d7a66a';
    ctx.fillRect(30, 226, 452 * pct, 5);
    this.screenTexture.needsUpdate = true;
  }

  dispose() {
    this.scene.remove(this.root);
    this.root.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
    });
    Object.values(this.mats).forEach((m) => m.dispose());
    this.screenTexture.dispose();
  }
}
