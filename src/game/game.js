import * as THREE from 'three';
import {
  TRAINS,
  TIME_PRESETS,
  LANES,
  INVITE_CODE,
  WORLD_SEED,
  TRAIN_START_Z,
  MENU_TRAIN_Z,
  GAME_VERSION
} from '../core/config.js';
import {
  clamp,
  damp,
  easeInOutCubic,
  smoothstep
} from '../core/math.js';
import {
  lanePosition,
  pathCurvature,
  pathYaw,
  nextStationAhead,
  previousStationAt,
  nextSwitchAhead,
  regionAt,
  stationAt,
  bridgeContaining,
  routeCenterX,
  routeY
} from '../world/path.js';
import { terrainHeight } from '../world/terrain.js';
import { Environment } from '../world/environment.js';
import { ScatterManager } from '../world/vegetation.js';
import { TerrainManager } from '../world/terrain.js';
import { TrackManager } from '../world/track.js';
import { StationManager } from '../world/station.js';
import { BridgeManager } from '../world/bridge.js';
import { TrainModel } from './trainModel.js';
import { TrainPhysics } from './physics.js';
import { ChaseCamera } from './camera.js';
import { AudioManager } from './audio.js';
import { InteriorStage } from './interior.js';
import { BranchManager, branchAt, branchOffset, branchEnd, branchLaneIndex, nextBranchAhead } from '../world/branch.js';
import { PostPipeline } from './post.js';
import { Minimap } from '../ui/minimap.js';
import {
  stationLetter,
  bridgeRadio,
  regionRadio,
  STATION_LETTERS
} from '../core/narrative.js';

const FIXED_STEP = 1 / 90;
const MAX_PHYSICS_STEPS = 14;
const MAX_FRAME_DT = 0.05;

const DEPARTURE_LETTER = {
  id: 'departure',
  tag: '起点',
  title: '出发之前',
  excerpt: '把世界留在窗外。',
  station: '白川',
  stationEn: 'SHIRAKAWA',
  body: [
    '欢迎上车。',
    '这列火车没有终点，也不要求你尽快抵达。你可以一直向前，也可以在某座看不见名字的桥上，慢下来。',
    '窗外的地形会在列车经过时生成，又在后视镜里消失。司机的位置属于你：速度、惯性、以及在哪一条轨道上继续，都由你决定。',
    '如果愿意，先让列车自己滑行一会儿。风景不会跑掉。'
  ],
  sign: 'DAYLINE 01 · 白川站',
  signMeta: '窗外 / 晴'
};

const GREETING_RADIO = {
  tag: '出发',
  title: '白川站 · 已经出发',
  text: '车门关闭。按住 W 或 ↑ 加速，松开后列车会带着惯性继续向前。',
  meta: 'DAYLINE 01 · 无终点',
  duration: 10000
};

const GREETING_RADIO_TOUCH = {
  ...GREETING_RADIO,
  text: '车门关闭。按住右下方的加速键缓缓起步，松开后列车会带着惯性继续向前。'
};

function nextFrame() {
  return new Promise((resolve) => requestAnimationFrame(resolve));
}

function formatDistance(m) {
  if (m >= 1000) return `${(m / 1000).toFixed(1)} km`;
  return `${Math.max(0, Math.round(m))} m`;
}

function clockWithMinutes(base, minutes) {
  const [h, m] = base.split(':').map(Number);
  const total = h * 60 + m + minutes;
  const hh = String(Math.floor(total / 60) % 24).padStart(2, '0');
  const mm = String(total % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

export class Game {
  constructor(ui, options = {}) {
    this.ui = ui;
    this.options = options;
    this.state = 'boot';
    this.started = false;
    this.ended = false;
    this.reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    this.inviteUnlocked = localStorage.getItem('dayline.invite') === '1';
    localStorage.removeItem('dayline.unbounded');
    this.selectedTrainId = ui.selectedTrainId || 'cr400af';
    this.selectedTimeId = ui.selectedTimeId || 'dusk';
    this.cameraMode = 'chase';
    this.interior = null;
    this.freeDrag = null;
    this.currentTrain = TRAINS.find((t) => t.id === this.selectedTrainId) || TRAINS[0];

    this.keys = { forward: false, back: false, emergency: false };
    this.laneIndex = 1;
    this.plannedLane = null;
    this.pendingSwitch = null;
    this.laneAnim = null;
    this.laneVisualOffset = LANES[1].offset;
    this.maxSpeedKmh = 0;
    this.journal = [];
    this.journalOrder = 0;
    this.unread = 0;
    this.journalSelectedId = null;
    this.seenBridges = new Set();
    this.seenBranches = new Set();
    this.seenBranchApproaches = new Set();
    this.activeBranch = null;
    this.branchNoticeId = null;
    this.lastRegionIndex = null;
    this.lastHudUpdate = 0;
    this.lastWorldUpdate = 0;
    this.elapsed = 0;
    this.nextStationCache = null;
    this.previousStationCache = null;
    this.distanceSinceLastCall = 0;
    this.menuPointer = 0;
    this.menuCameraTime = 0;
    this.handTrip = false;
    this.autoPauseOnBlur = false;
    this._boundLoop = this.loop.bind(this);

    this.ui.callbacks = {
      onStart: () => this.startJourney(),
      onTimeChange: (id) => this.setTimePreset(id),
      onTrainSelect: (id) => this.previewTrain(id),
      onTrainApplied: (id) => this.previewTrain(id),
      onPause: () => this.openPause(),
      onResume: () => this.resumeFromPause(),
      onToggleSound: () => this.toggleSound(),
      onCameraCycle: () => this.cycleCamera(),
      onCameraSelect: (id) => this.setCameraMode(id),
      onLaneSelect: (index) => this.requestLane(index),
      onMapOpen: () => this.openMap(),
      onLayerClose: (id) => this.onLayerClose(id),
      onMapResize: () => this.resizeMap(),
      onOpenLetters: () => this.openLetters(),
      onLettersClosed: () => {},
      onSelectJournal: (id) => this.selectJournal(id),
      onGiftSubmit: (code) => this.handleGift(code),
      onRestart: () => this.restart(),
      onTouchStateChange: () => {}
    };
  }

  /** Boot is split into visible stages so the loader can breathe. */
  async init(progress = () => {}) {
    this.progress = progress;
    progress(3, '正在唤醒日光');
    this.setupRenderer();
    this.setupScene();
    await nextFrame();
    progress(8, '铺开第一片天空');
    this.environment = new Environment(this.scene, this.renderer);
    this.environment.setPreset(this.selectedTimeId, true);
    await nextFrame();
    progress(15, '轻轻抬高山谷');
    this.scatter = new ScatterManager(this.scene);
    this.terrain = new TerrainManager(this.scene, { scatterManager: this.scatter });
    await nextFrame();
    progress(24, '放置第一段钢轨');
    this.track = new TrackManager(this.scene);
    this.branches = new BranchManager(this.scene);
    this.bridges = new BridgeManager(this.scene);
    this.stations = new StationManager(this.scene);
    this.audio = new AudioManager();
    this.audio.setMuted(this.audio.muted);
    await nextFrame();
    progress(34, '正在等待第一班车');
    this.createTrainAndPhysics();
    this.bindInput();
    this.minimap = new Minimap(document.getElementById('minimap-canvas'), document.getElementById('big-map-canvas'), document.getElementById('map-overlay'));
    this.ui.updateSelectedTrainDetails(this.currentTrain);
    this.ui.setSoundMuted(this.audio.muted);
    await this.preloadWorld(progress);
    progress(94, '校准车窗上的光');
    this.enterMenuScene();
    this.setupMenu();
    await nextFrame();
    const broken = [];
    this.scene.traverse((o) => {
      if ((o.isMesh || o.isLine || o.isPoints) && (!o.geometry || !o.material)) broken.push({ name: o.name, type: o.type, geometry: !!o.geometry, material: !!o.material });
    });
    if (broken.length) console.error('[DAYLINE] broken scene objects', broken);
    if (this.post) this.post.render(0);
    else this.renderer.render(this.scene, this.camera);
    progress(100, '准备好了');
    this.state = 'menu';
    this.started = false;
    document.body.dataset.state = 'menu';
    this.ui.hideLoader();
    this.lastHud = 0;
    this.lastFrame = performance.now();
    this.lastFrameTime = performance.now();
    requestAnimationFrame(this._boundLoop);
    window.__DAYLINE__ = this;
    window.__DAYLINE_READY__ = true;
  }

  setupRenderer() {
    this.canvas = document.getElementById('world-canvas');
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
      stencil: false
    });
    const compact = window.matchMedia?.('(pointer: coarse)').matches || window.innerWidth < 760;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, compact ? 1.25 : 1.5));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    // ACES gives the scene a photographic shoulder and keeps the warm sun
    // from clipping the white train body into a flat silhouette.
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = TIME_PRESETS[this.selectedTimeId]?.exposure ?? 1;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = true;
    this.renderer.info.autoReset = true;
    window.addEventListener('resize', () => this.onResize());
  }

  setupScene() {
    this.scene = new THREE.Scene();
    this.scene.name = 'dayline';
    this.camera = new THREE.PerspectiveCamera(54, window.innerWidth / window.innerHeight, 0.4, 14000);
    this.camera.position.set(0, 34, -100);
    this.scene.add(this.camera);
    this.post = new PostPipeline(this.renderer, this.scene, this.camera);
  }

  createTrainAndPhysics() {
    const config = this.currentTrain;
    this.physics = new TrainPhysics(config);
    this.physics.setUnlimited(false);
    this.physics.setRouteLimit(Infinity);
    this.activeBranch = null;
    this.train = new TrainModel(config, this.scene);
    this.cameraRig = new ChaseCamera(this.camera, this.train);
    if (this.interior) this.interior.dispose();
    this.interior = new InteriorStage(this.scene, this.train);
    this.interior.setView(null);
    this.cameraRig.interior = this.interior;
    this.cameraRig.branchFocusZ = null;
    this.laneIndex = 1;
    this.laneVisualOffset = LANES[1].offset;
    this.setTrainStationary();
    this.maxSpeedKmh = 0;
    this.journal = [];
    this.journalOrder = 0;
    this.unread = 0;
    this.seenBridges.clear();
    this.seenBranches.clear();
    this.seenBranchApproaches.clear();
    this.lastRegionIndex = null;
    this.addJournal(DEPARTURE_LETTER, false);
    this.nextStationCache = this.getNextStation(true);
    this.previousStationCache = previousStationAt(this.physics.z);
    this.lastRegionIndex = regionAt(this.physics.z).index;
  }

  setTrainStationary() {
    const p = lanePosition(this.physics.z, this.laneVisualOffset, 0);
    this.playerX = p.x;
    this.playerY = p.y;
    this.playerZ = this.physics.z;
    if (this.train) this.train.updateMenu(1 / 60, this.physics.z, this.laneVisualOffset);
  }

  setupMenu() {
    this.state = 'menu';
    this.refreshCamera();
    this.updateMenuCamera(0.016, true);
    this.physics.throttle = 0;
    this.physics.brake = 0;
    this.playerX = lanePosition(this.physics.z, this.laneVisualOffset, 0).x;
    this.minimap.game = this;
    this.menuCameraTime = 0;
    this.updateHud(true);
  }

  enterMenuScene() {
    this.physics.z = MENU_TRAIN_Z;
    this.physics.speed = 0;
    this.physics.odo = 0;
    this.physics.throttle = 0;
    this.physics.brake = 0;
    this.laneIndex = 1;
    this.laneVisualOffset = LANES[1].offset;
    this.train.updateMenu(1 / 60, this.physics.z, this.laneVisualOffset);
    this.playerX = lanePosition(this.physics.z, this.laneVisualOffset, 0).x;
    this.playerZ = this.physics.z;
  }

  updateMenuCamera(dt, snap = false) {
    if (!this.cameraRig) return;
    this.menuCameraTime += dt;
    const t = this.menuCameraTime;
    const drift = Math.sin(t * 0.045) * 3.2;
    const bob = Math.sin(t * 0.085 + 1.2) * 0.5;
    const orbit = this.menuPointer * 2.0;
    const camZ = 948 + drift + Math.sin(t * 0.037) * 2.0;
    const camLat = -118 + orbit + Math.sin(t * 0.048) * 1.2;
    const camH = 25 + bob;
    const lookZ = 678 - drift * 0.45;
    const lookLat = Math.sin(t * 0.031) * 1.0;
    const camP = lanePosition(camZ, camLat, camH);
    const lookP = lanePosition(lookZ, lookLat, 1.3);
    const ground = terrainHeight(camP.x, camP.z);
    const y = Math.max(camP.y, ground + 3.2);
    if (snap) {
      this.camera.position.set(camP.x, y, camP.z);
      this.cameraRig.lookAt.set(lookP.x, lookP.y, lookP.z);
      this.camera.lookAt(this.cameraRig.lookAt);
      this.camera.fov = 42;
      this.camera.updateProjectionMatrix();
      this.cameraRig.initialized = true;
    } else {
      this.camera.position.x = damp(this.camera.position.x, camP.x, 2.1, dt);
      this.camera.position.y = damp(this.camera.position.y, y, 2.4, dt);
      this.camera.position.z = damp(this.camera.position.z, camP.z, 2.1, dt);
      const look = new THREE.Vector3(lookP.x, lookP.y, lookP.z);
      this.cameraRig.lookAt.lerp(look, 1 - Math.exp(-1.8 * dt));
      this.camera.lookAt(this.cameraRig.lookAt);
      this.camera.fov = damp(this.camera.fov, 42 + Math.sin(t * 0.045) * 0.45, 1.5, dt);
      this.camera.updateProjectionMatrix();
    }
    this.cameraRig.initialized = true;
  }

  refreshCamera() {
    if (!this.cameraRig) return;
    this.cameraRig.train = this.train;
  }

  async preloadWorld(progress) {
    const player = { x: lanePosition(this.physics.z, 0).x, z: this.physics.z, y: routeY(this.physics.z) };
    progress(38, '正在生成无边的土地');
    const desired = this.terrain.computeDesired(player);
    const sorted = [...desired.values()].sort((a, b) => a.dist - b.dist);
    let lastYield = performance.now();
    for (let i = 0; i < sorted.length; i++) {
      const item = sorted[i];
      this.terrain.addChunk(item.ix, item.iz);
      if (i % 13 === 0) {
        const ratio = i / sorted.length;
        progress(38 + ratio * 16, '正在生成无边的土地');
        if (performance.now() - lastYield > 30) {
          await nextFrame();
          lastYield = performance.now();
        }
      }
    }
    this.terrain.ensureFarMesh(player, true);
    this.scatter.rebuild(player);
    progress(56, '正在安放树林与草地');
    await nextFrame();
    this.track.preload(player);
    progress(68, '正在装配 15 种桥梁');
    await nextFrame();
    this.bridges.preload(player);
    progress(78, '正在点亮 10 座车站');
    await nextFrame();
    this.stations.preload(player);
    this.scatter.rebuild(player);
    progress(88, '正在调整日光与风');
    this.minimap.game = this;
    this.updatePlayer();
    await nextFrame();
  }

  setTimePreset(id) {
    if (!TIME_PRESETS[id]) return;
    this.selectedTimeId = id;
    localStorage.setItem('dayline.time', id);
    this.environment.setPreset(id, false);
    this.ui.setActiveTime(id);
  }

  previewTrain(id) {
    if (this.state === 'playing') {
      this.ui.showToast('旅程进行中，暂时无法更换列车。');
      return;
    }
    if (id === this.currentTrain.id && this.train) return;
    const config = TRAINS.find((t) => t.id === id);
    if (!config) return;
    this.currentTrain = config;
    this.selectedTrainId = id;
    localStorage.setItem('dayline.train', id);
    const previousZ = this.physics.z;
    this.physics = new TrainPhysics(config);
    this.physics.z = previousZ;
    this.physics.setUnlimited(false);
    if (this.train) {
      this.train.dispose();
      this.train = null;
    }
    if (this.interior) {
      this.interior.dispose();
      this.interior = null;
    }
    this.train = new TrainModel(config, this.scene);
    this.train.updateMenu(1 / 60, this.physics.z, this.laneVisualOffset);
    this.train.setVisible(true);
    if (this.cameraRig) {
      this.cameraRig.train = this.train;
      this.cameraRig.initialized = false;
    }
    this.interior = new InteriorStage(this.scene, this.train);
    this.interior.setView(null);
    if (this.cameraRig) this.cameraRig.interior = this.interior;
    this.ui.updateSelectedTrainDetails(config);
    if (this.cameraRig) {
      this.updateMenuCamera(0.016, true);
    }
    this.ui.showToast(`已换成 ${config.nameZh} · ${config.serial}`);
  }

  startJourney() {
    if (this.state !== 'menu') return;
    this.state = 'playing';
    this.started = true;
    document.body.dataset.state = 'playing';
    this.ui.beginJourney(this.currentTrain, this.previousStationCache?.name?.zh || '白川', this.nextStationCache?.name?.zh || '青岚');
    this.audio.start().then(() => { this.audio.setMuted(this.audio.muted); this.audio.setCameraMode(this.cameraMode); }).catch(() => {});
    this.cameraRig.modeIndex = 0;
    this.cameraRig.modeCut = false;
    this.cameraRig.startChaseTransition();
    this.applyCameraMode('chase', true);
    // The menu is staged on the lake viaduct; the actual departure is just
    // beyond the white station platform. The curtain hides the hand-off.
    this.physics.z = TRAIN_START_Z;
    this.physics.speed = 0;
    this.physics.odo = 0;
    this.physics.throttle = 0;
    this.physics.brake = 0;
    this.physics.currentCurve = 0;
    this.physics.currentGrade = 0;
    this.clearInputs();
    this.laneIndex = 1;
    this.laneVisualOffset = LANES[1].offset;
    this.plannedLane = null;
    this.laneAnim = null;
    this.physics.setUnlimited(false);
    if (this.inviteUnlocked) {
      this.physics.speed = this.currentTrain.maxSpeed / 3.6;
      this.physics.throttle = 1;
      this.physics.brake = 0;
    }
    this.nextStationCache = this.getNextStation(true);
    this.previousStationCache = previousStationAt(this.physics.z);
    this.lastRegionIndex = regionAt(this.physics.z).index;
    this.seenBridges.clear();
    this.updatePlayer();
    this.train.updateMenu(1 / 60, this.physics.z, this.laneVisualOffset);
    this.updateHud(true);
    this.ui.setJournal(this.journal, this.unread);
    const touchDevice = window.matchMedia?.('(pointer: coarse)').matches;
    this.ui.showRadio({ ...(touchDevice ? GREETING_RADIO_TOUCH : GREETING_RADIO), tag: '出发', meta: this.currentTrain.serial });
    setTimeout(() => {
      if (this.state === 'playing' && !this.ui.isOverlayOpen()) {
        this.ui.showToast('按住 W 加速 · 松开后列车会带着惯性滑行');
      }
    }, 4400);
    if (this.inviteUnlocked) {
      setTimeout(() => {
        if (this.state === 'playing') this.ui.showToast('邀请码 · 本段旅程从最高速开始');
      }, 1800);
    }
    setTimeout(() => {
      if (this.state === 'playing' && this.journal.length < 3) this.ui.showToast('前方 2.4 km · 青岚站');
    }, 10500);
    this.lastHudUpdate = 0;
    this.startTime = performance.now();
  }

  bindInput() {
    this.onKeyDown = (e) => this.handleKeyDown(e);
    this.onKeyUp = (e) => this.handleKeyUp(e);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', () => {
      this.clearInputs();
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.state === 'playing' && !this.ui.isOverlayOpen()) {
        this.openPause();
      }
    });
    window.addEventListener('pointermove', (e) => {
      if (this.state === 'menu') {
        this.menuPointer = (e.clientX / window.innerWidth - 0.5) * 2;
      }
    });
    this.canvas?.addEventListener('dblclick', () => {
      if (this.state === 'playing') this.cycleCamera();
    });
    this.canvas?.addEventListener('pointerdown', (e) => {
      if (this.state !== 'playing' || this.ui.isOverlayOpen() || this.cameraRig?.mode.id !== 'free') return;
      this.freeDrag = { x: e.clientX, y: e.clientY, id: e.pointerId };
      this.canvas.setPointerCapture?.(e.pointerId);
      e.preventDefault();
    });
    this.canvas?.addEventListener('pointermove', (e) => {
      if (!this.freeDrag) return;
      const dx = e.clientX - this.freeDrag.x;
      const dy = e.clientY - this.freeDrag.y;
      this.freeDrag.x = e.clientX;
      this.freeDrag.y = e.clientY;
      this.cameraRig?.rotateFree(dx, dy);
    });
    const endDrag = (e) => {
      if (!this.freeDrag) return;
      try { this.canvas.releasePointerCapture?.(e.pointerId); } catch (_) {}
      this.freeDrag = null;
    };
    this.canvas?.addEventListener('pointerup', endDrag);
    this.canvas?.addEventListener('pointercancel', endDrag);
    this.canvas?.addEventListener('wheel', (e) => {
      if (this.state !== 'playing' || this.ui.isOverlayOpen() || this.cameraRig?.mode.id !== 'free') return;
      e.preventDefault();
      this.cameraRig.zoomFree(e.deltaY);
    }, { passive: false });
  }

  handleKeyDown(e) {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const tag = document.activeElement?.tagName;
    const typing = tag === 'INPUT' || tag === 'TEXTAREA' || document.activeElement?.isContentEditable;
    if (this.ui.isOverlayOpen()) {
      if (e.code === 'Escape') {
        e.preventDefault();
        this.ui.closeTopLayer();
        if (!this.ui.isOverlayOpen() && this.state === 'playing') this.audioRefocus();
      }
      return;
    }
    if (typing) return;
    if (this.state === 'menu') {
      if (e.code === 'Enter') {
        e.preventDefault();
        this.startJourney();
      }
      return;
    }
    if (this.state !== 'playing') return;
    if (e.repeat) return;
    const codes = ['KeyW', 'ArrowUp', 'KeyS', 'ArrowDown', 'KeyA', 'ArrowLeft', 'KeyD', 'ArrowRight', 'Space', 'KeyC', 'KeyF', 'KeyM', 'KeyL', 'KeyH', 'Escape', 'KeyG', 'Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6'];
    if (!codes.includes(e.code)) return;
    e.preventDefault();
    switch (e.code) {
      case 'KeyW':
      case 'ArrowUp':
        this.keys.forward = true;
        break;
      case 'KeyS':
      case 'ArrowDown':
        this.keys.back = true;
        break;
      case 'Space':
        this.keys.emergency = true;
        break;
      case 'KeyA':
      case 'ArrowLeft':
        this.requestLane(this.laneIndex - 1);
        break;
      case 'KeyD':
      case 'ArrowRight':
        this.requestLane(this.laneIndex + 1);
        break;
      case 'KeyC':
        this.cycleCamera();
        break;
      case 'KeyF':
        if (this.cameraMode === 'free') {
          const focus = this.cameraRig.cycleFreeFocus();
          this.ui.showToast(focus === 'lead' ? '自由视角 · 车头焦点' : '自由视角 · 全列焦点');
        }
        break;
      case 'Digit1': this.setCameraMode('chase'); break;
      case 'Digit2': this.setCameraMode('cab'); break;
      case 'Digit3': this.setCameraMode('passenger'); break;
      case 'Digit4': this.setCameraMode('lineside'); break;
      case 'Digit5': this.setCameraMode('cinema'); break;
      case 'Digit6': this.setCameraMode('free'); break;
      case 'KeyM':
        this.openMap();
        break;
      case 'KeyL':
        this.openLetters();
        break;
      case 'KeyH':
        this.audio.horn();
        break;
      case 'KeyG':
        this.ui.openGift();
        break;
      case 'Escape':
        this.openPause();
        break;
    }
  }

  handleKeyUp(e) {
    switch (e.code) {
      case 'KeyW':
      case 'ArrowUp':
        this.keys.forward = false;
        break;
      case 'KeyS':
      case 'ArrowDown':
        this.keys.back = false;
        break;
      case 'Space':
        this.keys.emergency = false;
        break;
    }
  }

  clearInputs() {
    this.keys.forward = false;
    this.keys.back = false;
    this.keys.emergency = false;
    this.ui.touchThrottle = false;
    this.ui.touchBrake = false;
    document.querySelectorAll('.touch-pedals .is-down').forEach((el) => el.classList.remove('is-down'));
  }

  audioRefocus() {
    // The browser may suspend AudioContext after a tab switch. Resuming is a
    // no-op otherwise.
    if (this.audio?.ctx?.state === 'suspended') this.audio.ctx.resume().catch(() => {});
  }

  toggleSound() {
    if (!this.audio.started) {
      this.audio.start().then(() => {
        this.audio.setMuted(true);
        this.ui.setSoundMuted(true);
      }).catch(() => {});
      return;
    }
    const muted = this.audio.toggleMuted();
    this.ui.setSoundMuted(muted);
    if (!muted) this.audio.uiClick();
  }

  cycleCamera() {
    if (!this.cameraRig) return;
    const mode = this.cameraRig.cycle();
    this.applyCameraMode(mode.id, false);
  }

  setCameraMode(id) {
    if (!this.cameraRig || this.state !== 'playing') return;
    const mode = this.cameraRig.setMode(id);
    this.applyCameraMode(mode.id, false);
  }

  applyCameraMode(id, silent = false) {
    if (!this.cameraRig) return;
    this.cameraMode = id;
    const isInterior = id === 'cab' || id === 'passenger';
    this.train?.setVisible(!isInterior);
    this.interior?.setView(isInterior ? id : null);
    this.ui.setCameraMode(id, this.cameraRig.getModes());
    this.audio?.setCameraMode?.(id);
    if (!silent) {
      this.ui.flashCameraCut();
    }
  }

  getTrainLaneOffsetAt(z) {
    if (this.activeBranch) return branchOffset(this.activeBranch, z);
    return this.laneVisualOffset;
  }

  updateBranchRoute() {
    if (!this.train) return;
    const front = this.physics.z;
    const length = this.train.length;
    if (this.activeBranch) {
      // Keep the branch offset until the camera and the last car are clear of
      // the trailing turnout.
      if (front - length - 50 > branchEnd(this.activeBranch)) {
        const finished = this.activeBranch;
        this.activeBranch = null;
        this.physics.setRouteLimit(Infinity);
        if (this.cameraRig) this.cameraRig.branchFocusZ = null;
        this.ui.showToast(`已回到 ${LANES[this.laneIndex].id} 线 · ${finished.code}`);
        this.updateHud(true);
      }
      return;
    }
    const branch = branchAt(front);
    if (!branch) return;
    const lane = branchLaneIndex(branch);
    const aligned = this.laneIndex === lane
      && !this.laneAnim
      && Math.abs(this.laneVisualOffset - LANES[lane].offset) < 0.34;
    if (!aligned) return;
    this.activeBranch = branch;
    this.physics.setRouteLimit(160);
    if (this.cameraRig) this.cameraRig.branchFocusZ = branchEnd(branch) - 8;
    this.plannedLane = null;
    this.pendingSwitch = null;
    this.audio.switchClunk();
    this.ui.showToast(`进入 ${branch.name} · ${LANES[lane].id} 线会让 · 侧线限速 160`);
    this.updateHud(true);
  }

  requestLane(index) {
    if (this.state !== 'playing' || this.ui.isOverlayOpen()) return;
    if (this.activeBranch) {
      this.ui.showToast(`侧线区间内保持当前线路 · ${this.activeBranch.name}`);
      return;
    }
    if (this.laneAnim) {
      this.ui.showToast('列车正在换轨，请稍候。');
      return;
    }
    if (index < 0 || index >= LANES.length) {
      this.ui.showToast('这里已经是轨道的尽头。');
      return;
    }
    if (index === this.laneIndex && this.plannedLane === null) {
      this.ui.showToast(`当前已在 ${LANES[index].id} 线`);
      return;
    }
    if (index === this.laneIndex && this.plannedLane !== null) {
      this.plannedLane = null;
      this.pendingSwitch = null;
      this.ui.showToast('已取消换轨');
      this.updateHud(true);
      return;
    }
    if (index === this.plannedLane) {
      this.ui.showToast(`已预约 ${LANES[index].id} 线，等待渡线`);
      return;
    }
    const sw = nextSwitchAhead(this.physics.z, 10);
    this.plannedLane = index;
    this.pendingSwitch = sw;
    this.audio.uiClick();
    this.ui.showToast(`已预约 · 渡线后进入 ${LANES[index].id} 线`);
    this.updateHud(true);
  }

  startLaneAnimation() {
    if (this.laneAnim || this.plannedLane === null) return;
    const from = this.laneIndex;
    const to = this.plannedLane;
    const duration = clamp(90 / Math.max(8, this.physics.speed), 0.75, 2.6);
    this.laneAnim = {
      from,
      to,
      fromOffset: this.laneVisualOffset,
      toOffset: LANES[to].offset,
      elapsed: 0,
      duration
    };
    this.audio.switchClunk();
    this.pendingSwitch = null;
  }

  updateLane(dt) {
    if (this.laneAnim) {
      this.laneAnim.elapsed += dt;
      const t = clamp(this.laneAnim.elapsed / this.laneAnim.duration);
      const e = easeInOutCubic(t);
      this.laneVisualOffset = this.laneAnim.fromOffset + (this.laneAnim.toOffset - this.laneAnim.fromOffset) * e;
      if (t >= 1) {
        this.laneIndex = this.laneAnim.to;
        this.plannedLane = null;
        this.laneAnim = null;
        this.ui.showToast(`已进入 ${LANES[this.laneIndex].id} 线`);
        this.updateHud(true);
      }
      return;
    }
    if (this.plannedLane !== null && this.pendingSwitch) {
      if (this.physics.z >= this.pendingSwitch.centerZ - 30) {
        this.startLaneAnimation();
      }
    }
  }

  getInput() {
    const touch = this.ui.getTouchInput?.() || { forward: false, back: false };
    return {
      forward: this.keys.forward || touch.forward,
      back: this.keys.back || touch.back,
      emergency: this.keys.emergency
    };
  }

  openPause() {
    if (this.state !== 'playing') return;
    this.clearInputs();
    this.updateMaxSpeed();
    const letters = this.journal.filter((j) => j.type === 'letter').length;
    this.ui.openPause({
      distance: `${(this.physics.odo / 1000).toFixed(1)} km`,
      maxSpeed: `${Math.round(this.maxSpeedKmh)} km/h`,
      letters: String(letters),
      clock: this.getClockString()
    });
    this.audio.uiClick();
  }

  resumeFromPause() {
    this.audioRefocus();
    this.clearInputs();
    this.ui.scheduleHintFade();
  }

  openMap() {
    this.ui.openLayer('map-overlay');
    this.minimap.open();
    this.minimap.game = this;
    requestAnimationFrame(() => {
      this.minimap.resizeBig();
      this.minimap.drawBig(this, true);
    });
  }

  resizeMap() {
    if (!this.minimap?.expanded) return;
    this.minimap.resizeBig();
    this.minimap.drawBig(this, true);
  }

  openLetters() {
    if (this.state !== 'playing') return;
    this.clearInputs();
    this.ui.renderJournal(this.journal, this.journalSelectedId);
    this.ui.openLayer('letters-panel');
    if (this.unread > 0) {
      this.journal.forEach((j) => { j.unread = false; });
      this.unread = 0;
      this.ui.setJournal(this.journal, 0);
      this.ui.renderJournal(this.journal, this.journalSelectedId || this.journal[this.journal.length - 1]?.id);
    }
  }

  selectJournal(id) {
    const entry = this.journal.find((j) => j.id === id);
    if (!entry) return;
    if (entry.unread) {
      entry.unread = false;
      this.unread = this.journal.filter((j) => j.unread).length;
      this.ui.setJournal(this.journal, this.unread);
    }
    this.journalSelectedId = id;
    this.ui.updateJournalSelection(id);
  }

  onLayerClose(id) {
    if (id === 'map-overlay') this.minimap?.close();
    if (id === 'letters-panel') this.audioRefocus();
    if (id === 'pause-overlay') this.ui.scheduleHintFade();
  }

  handleGift(code) {
    if (code !== INVITE_CODE) {
      this.ui.giftError('这不是有效的邀请码。');
      return;
    }
    this.inviteUnlocked = true;
    localStorage.setItem('dayline.invite', '1');
    localStorage.removeItem('dayline.unbounded');
    this.physics.setUnlimited(false);
    this.ui.giftSuccessView();
    this.ui.playUnlockFlash();
    this.audio.chime('gift');
    if (this.state === 'playing') {
      this.physics.speed = Math.max(this.physics.speed, this.currentTrain.maxSpeed / 3.6);
      this.physics.throttle = 1;
      this.physics.brake = 0;
      this.updateHud(true);
    }
    this.ui.showToast('邀请已接受 · 每次出发即为最高速');
  }

  addJournal(entry, notify = true) {
    if (this.journal.some((j) => j.id === entry.id)) return;
    const order = ++this.journalOrder;
    const isLetter = entry.type === 'letter' || entry.body;
    const item = {
      ...entry,
      order,
      type: isLetter ? 'letter' : 'radio',
      unread: isLetter ? entry.unread !== false : false,
      timeLabel: this.getClockString()
    };
    this.journal.push(item);
    if (item.unread) this.unread += 1;
    if (notify || isLetter) this.ui.setJournal(this.journal, this.unread);
    return item;
  }

  addLetter(station) {
    const letter = stationLetter(station);
    letter.tag = '来信';
    letter.meta = `${station.type.name} · ${station.code}`;
    letter.station = station.name.zh;
    letter.stationEn = station.name.en;
    letter.type = 'letter';
    this.addJournal(letter, true);
    this.ui.showRadio({
      tag: '到站',
      title: `${station.name.zh}站 · ${station.name.en}`,
      text: letter.excerpt,
      meta: `${station.code} · ${station.type.name}`,
      duration: 9000
    });
  }

  getNextStation(force = false) {
    const next = nextStationAhead(this.physics.z, force ? 12 : 8);
    return next;
  }

  getCurrentRegion() {
    return regionAt(this.physics.z + 120);
  }

  getClockString() {
    const base = TIME_PRESETS[this.selectedTimeId]?.clock || '17:24';
    return base;
  }

  checkJourneyEvents(prevZ) {
    const z = this.physics.z;
    if (!this.nextStationCache) this.nextStationCache = this.getNextStation(true);
    // Stations: trigger once when the train reaches the platform centre.
    while (this.nextStationCache && z >= this.nextStationCache.centerZ - 6) {
      const station = this.nextStationCache;
      this.previousStationCache = station;
      this.nextStationCache = nextStationAhead(station.centerZ + 30, 8);
      this.addLetter(station);
      this.ui.setJournal(this.journal, this.unread);
      this.maxSpeedKmh = Math.max(this.maxSpeedKmh, this.physics.speedKmh);
    }

    // Bridges: a single radio dispatch as the deck begins.
    const bridge = bridgeContaining(z, 2);
    if (bridge && !this.seenBridges.has(bridge.index)) {
      this.seenBridges.add(bridge.index);
      const radio = bridgeRadio(bridge);
      this.addJournal({ ...radio }, true);
      this.ui.showRadio({ ...radio, duration: 9000 });
    }

    // Warn before a loop: lane choice happens at the crossover, not on the
    // turnout itself. A/C go through the loop; B remains on the mainline.
    const approach = nextBranchAhead(z, 1500);
    if (approach && !this.seenBranchApproaches.has(approach.branch.id)) {
      this.seenBranchApproaches.add(approach.branch.id);
      const b = approach.branch;
      const laneId = LANES[branchLaneIndex(b)].id;
      this.ui.showToast(`前方会让线 · ${laneId} 线进入 ${b.name} / B 线正线`);
    }

    // Passing loops and branch sidings.
    const branch = branchAt(z);
    if (branch && !this.seenBranches.has(branch.id)) {
      this.seenBranches.add(branch.id);
      const routed = this.activeBranch?.id === branch.id;
      const radio = {
        tag: '侧线',
        title: `${branch.name} · ${branch.en}`,
        text: routed
          ? `列车驶入${branch.side > 0 ? '右' : '左'}侧会让线。钢轨在道岔处轻轻分开，站台、信号机和接触网从窗外掠过，随后再并回正线。`
          : `${branch.side > 0 ? '右' : '左'}侧展开一组会让线，道岔在钢轨上轻轻分开。列车保持正线通过，侧线的站台和信号机在后视镜里慢慢退远。`,
        meta: `BRANCH ${branch.code} · ${branch.en}`,
        duration: 8500
      };
      this.addJournal({ ...radio }, true);
      this.ui.showRadio(radio);
    }

    // Landscape regions.
    const region = regionAt(z + 120);
    if (region.index !== this.lastRegionIndex) {
      this.lastRegionIndex = region.index;
      const radio = regionRadio(region);
      this.addJournal(radio, true);
      this.ui.showRadio({ ...radio, duration: 7500 });
    }
  }

  updateMaxSpeed() {
    this.maxSpeedKmh = Math.max(this.maxSpeedKmh, this.physics.speedKmh);
  }

  updatePlayer() {
    const z = this.physics.z;
    const p = lanePosition(z, this.getTrainLaneOffsetAt(z), 0);
    this.playerX = p.x;
    this.playerY = p.y;
    this.playerZ = z;
    this.focus = this.focus || new THREE.Vector3();
    this.focus.set(p.x, p.y + 3.2, p.z + 12);
  }

  getFocusForEnvironment() {
    const z = this.physics.z - 40;
    const p = lanePosition(z, this.getTrainLaneOffsetAt(z), 3);
    return new THREE.Vector3(p.x, p.y, p.z);
  }

  updateHud(force = false) {
    if (this.state !== 'playing') return;
    const now = performance.now();
    if (!force && now - this.lastHudUpdate < 90) return;
    this.lastHudUpdate = now;
    const speedKmh = this.physics.speedKmh;
    this.maxSpeedKmh = Math.max(this.maxSpeedKmh, speedKmh);
    const next = this.nextStationCache || this.getNextStation(true);
    const prev = this.previousStationCache || previousStationAt(this.physics.z);
    const total = Math.max(1, next.centerZ - prev.centerZ);
    const progress = clamp((this.physics.z - prev.centerZ) / total, 0, 1) * 100;
    const sw = this.pendingSwitch || nextSwitchAhead(this.physics.z, 10);
    const swDistance = sw.centerZ - this.physics.z;
    let switchDistanceText = `下一渡线 ${formatDistance(Math.max(0, swDistance))}`;
    let switchHint = 'A / D 预约换轨';
    if (this.activeBranch) {
      switchDistanceText = `会让线运行中 · ${this.activeBranch.code}`;
      switchHint = `${this.activeBranch.name} · 保持当前线路`;
    } else if (this.laneAnim) {
      switchDistanceText = '正在换轨';
      switchHint = '列车横向滑移中';
    } else if (this.plannedLane !== null) {
      switchDistanceText = `已预约 · ${formatDistance(Math.max(0, swDistance))}`;
      switchHint = `将在渡线进入 ${LANES[this.plannedLane].id} 线`;
    } else {
      const nextBranch = nextBranchAhead(this.physics.z, 950);
      if (nextBranch) {
        const b = nextBranch.branch;
        const lane = branchLaneIndex(b);
        const laneId = LANES[lane].id;
        const ready = this.laneIndex === lane && Math.abs(this.laneVisualOffset - LANES[lane].offset) < 0.34;
        switchDistanceText = `会让线 ${formatDistance(nextBranch.distance)} · ${laneId} 线`;
        switchHint = ready ? `本车将经 ${b.name}` : `正线通过 · 需在渡线前换至 ${laneId} 线`;
      }
    }
    const status = this.physics.brake > 0.05 ? '制动' : this.physics.throttle > 0.05 ? (this.physics.atLimit ? '保持限速' : '牵引') : this.physics.speed > 0.6 ? '惰行' : '静止';
    const forceMeta = `牵引 ${Math.round(this.physics.tractionForce / 1000)} kN · 阻力 ${Math.round((this.physics.dragForce + this.physics.rollingForce) / 1000)} kN`;
    const region = regionAt(this.physics.z + 120);
    const speedText = String(Math.round(speedKmh)).padStart(3, '0');
    const limitText = this.activeBranch
      ? 'LIMIT 160 · SIDE'
      : `LIMIT ${this.currentTrain.maxSpeed}`;
    const lanePending = this.laneAnim ? this.laneAnim.to : this.plannedLane !== null ? this.plannedLane : this.laneIndex;
    this.ui.updateHud({
      speedText,
      limitText,
      unlimited: false,
      atLimit: this.physics.atLimit,
      throttlePct: this.physics.throttle * 100,
      brakePct: this.physics.brake * 100,
      status,
      forceMeta,
      regionName: region.name,
      regionEn: region.en,
      clock: this.getClockString(),
      trainSerial: this.currentTrain.serial,
      nextName: next.name.zh,
      nextEn: next.name.en,
      nextCode: next.code,
      nextDistance: Math.max(0, next.centerZ - this.physics.z),
      progressPct: progress,
      prevName: prev.name.zh,
      laneCurrent: this.laneIndex,
      lanePending,
      switchDistanceText,
      switchHint,
      mapScale: '1.8 km',
      essentialCache: {}
    });
    this.ui.setJournal(this.journal, this.unread);
    this.updateMaxSpeed();
  }

  restart() {
    // A full reset rebuilds the streamed world from the starting platform.
    // Reloading is deliberate: it returns the title screen with all settings
    // and the player's current train intact.
    document.body.classList.add('is-restarting');
    setTimeout(() => window.location.reload(), 320);
  }

  updateMenu(dt) {
    this.physics.throttle = damp(this.physics.throttle, 0, 4, dt);
    this.physics.brake = damp(this.physics.brake, 0, 4, dt);
    this.train.updateMenu(dt, this.physics.z, this.laneVisualOffset);
    this.updateMenuCamera(dt);
    const focus = this.getFocusForEnvironment();
    this.environment.update(dt, this.camera, focus);
    this.minimap.update(this);
  }

  updatePlaying(dt) {
    const overlay = this.ui.isOverlayOpen();
    const input = overlay ? { forward: false, back: false, emergency: false } : this.getInput();
    if (!overlay) {
      let remaining = dt;
      let steps = 0;
      while (remaining > 0.0001 && steps < MAX_PHYSICS_STEPS) {
        const h = Math.min(FIXED_STEP, remaining);
        this.physics.update(h, input);
        remaining -= h;
        steps++;
      }
      this.updateLane(dt);
      this.updateBranchRoute();
      this.checkJourneyEvents();
      this.updatePlayer();
    } else {
      this.updatePlayer();
    }

    const laneOffsetFn = (z) => this.getTrainLaneOffsetAt(z);
    this.train.update(dt, this.physics, laneOffsetFn, this.physics.currentCurve * this.physics.speed * this.physics.speed);
    this.interior?.update(dt, this.train, this.physics);
    this.cameraRig.update(dt, this.physics, laneOffsetFn, clamp(this.physics.speed / 90, 0, 1));
    const focus = this.getFocusForEnvironment();
    this.environment.update(dt, this.camera, focus);
    const player = { x: this.playerX, z: this.physics.z, y: this.playerY };
    this.track.update(player, dt);
    this.bridges.update(player, dt);
    this.stations.update(player, dt);
    this.terrain.update(player, dt);
    this.scatter.update(this.elapsed, player);
    this.minimap.update(this);
    this.updateHud();
    this.updateMaxSpeed();
    if (!overlay) {
      this.audio.update(this.physics.speedKmh, this.physics.throttle, this.physics.brake);
    }
  }

  loop(now) {
    requestAnimationFrame(this._boundLoop);
    if (document.hidden) {
      this.lastFrameTime = now;
      return;
    }
    const rawDt = (now - (this.lastFrameTime || now)) / 1000;
    this.lastFrameTime = now;
    const dt = Math.min(rawDt, MAX_FRAME_DT);
    this.elapsed += dt;
    const overlayOpen = this.state === 'playing' && this.ui.isOverlayOpen();
    if (overlayOpen) {
      this.pausedRenderAccum = (this.pausedRenderAccum || 0) + dt;
      if (this.pausedRenderAccum < 1 / 30) return;
      this.pausedRenderAccum = 0;
    }
    if (this.state === 'menu') {
      this.updateMenu(dt);
    } else if (this.state === 'playing') {
      this.updatePlaying(dt);
    }
    if (this.post) this.post.render(dt);
    else this.renderer.render(this.scene, this.camera);
  }

  onResize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const compact = window.matchMedia?.('(pointer: coarse)').matches || window.innerWidth < 760;
    this.renderer?.setPixelRatio(Math.min(window.devicePixelRatio || 1, compact ? 1.25 : 1.5));
    this.renderer?.setSize(w, h);
    if (this.post) this.post.setSize(w, h, this.renderer.getPixelRatio());
    if (this.camera) {
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
    }
    if (this.minimap) {
      this.minimap.resizeMini();
      if (this.minimap.expanded) this.resizeMap();
    }
  }
}
