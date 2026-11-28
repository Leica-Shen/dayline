import {
  routeCenterX,
  routeY,
  pathYaw,
  stationsInRange,
  bridgesInRange,
  riverCenterZ,
  nextStation,
  regionAt,
  stationAt
} from '../world/path.js';
import { TERRAIN_CONFIG, terrainHeight } from '../world/terrain.js';
import { clamp, lerp, smoothstep } from '../core/math.js';

const INK = '#1b2822';
const PAPER = '#eee9db';
const TRACK = '#f4efe3';
const WATER_MINI = '#7e9b9f';
const WATER_DEEP = '#64868c';

function heightColor(h, x, z) {
  const base = 36;
  const t = clamp((h - 10) / 150);
  if (h > 143) return '#c9c4b6';
  if (h > 95) return t > 0.72 ? '#8a8678' : '#707a6b';
  if (t > 0.55) return '#7e865f';
  if (t > 0.34) return '#8f996d';
  return '#a7ad84';
}

export class Minimap {
  constructor(miniCanvas, bigCanvas, overlay) {
    this.mini = miniCanvas;
    this.big = bigCanvas;
    this.overlay = overlay;
    this.ctx = miniCanvas.getContext('2d');
    this.bigCtx = bigCanvas.getContext('2d');
    this.lastDraw = 0;
    this.lastBigDraw = 0;
    this.expanded = false;
  }

  resizeMini() {
    const rect = this.mini.parentElement.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(160, Math.round(rect.width));
    const h = Math.max(110, Math.round(rect.height));
    if (this.mini.width !== Math.round(w * dpr) || this.mini.height !== Math.round(h * dpr)) {
      this.mini.width = Math.round(w * dpr);
      this.mini.height = Math.round(h * dpr);
      this.mini.style.width = `${w}px`;
      this.mini.style.height = `${h}px`;
      this.dpr = dpr;
      this.width = w;
      this.height = h;
    }
  }

  resizeBig() {
    if (!this.overlay) return;
    const rect = this.big.parentElement.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.big.width = Math.round(rect.width * dpr);
    this.big.height = Math.round(rect.height * dpr);
    this.big.style.width = `${rect.width}px`;
    this.big.style.height = `${rect.height}px`;
    this.bigDpr = dpr;
    this.bigWidth = rect.width;
    this.bigHeight = rect.height;
  }

  open() {
    if (!this.overlay) return;
    this.expanded = true;
    this.overlay.classList.add('is-open');
    this.overlay.setAttribute('aria-hidden', 'false');
    requestAnimationFrame(() => {
      this.resizeBig();
      this.drawBig(this.game, true);
    });
  }

  close() {
    this.expanded = false;
    this.overlay?.classList.remove('is-open');
    this.overlay?.setAttribute('aria-hidden', 'true');
  }

  toggle() {
    if (this.expanded) this.close();
    else this.open();
  }

  worldToMap(wx, wz, cx, cz, yaw, scale, centerX, bottomY) {
    const dx = wx - cx;
    const dz = wz - cz;
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    const rx = Math.cos(yaw);
    const rz = -Math.sin(yaw);
    const forward = dx * fx + dz * fz;
    const right = dx * rx + dz * rz;
    return [centerX - right * scale, bottomY - forward * scale];
  }

  drawTerrain(ctx, game, view, w, h, scale, cx, cz, yaw, centerX, bottomY) {
    const step = view === 'big' ? 8 : 5;
    const cell = 7;
    for (let sy = 0; sy < h; sy += cell) {
      for (let sx = 0; sx < w; sx += cell) {
        const right = (centerX - (sx + cell / 2)) / scale;
        const forward = (bottomY - (sy + cell / 2)) / scale;
        const dx = -right * Math.cos(yaw) + forward * Math.sin(yaw);
        const dz = right * Math.sin(yaw) + forward * Math.cos(yaw);
        const wx = cx + dx;
        const wz = cz + dz;
        const hh = terrainHeight(wx, wz, { flatten: false });
        ctx.fillStyle = heightColor(hh, wx, wz);
        ctx.fillRect(sx, sy, cell + 1, cell + 1);
      }
    }
    // Faint topographic contour fuzz, derived from a coarse height sample.
    ctx.save();
    ctx.globalAlpha = view === 'big' ? 0.22 : 0.16;
    ctx.strokeStyle = '#3d4d40';
    ctx.lineWidth = 0.6;
    const contour = 10;
    const cstep = view === 'big' ? 16 : 11;
    for (let sy = 0; sy < h; sy += cstep) {
      for (let sx = 0; sx < w; sx += cstep) {
        const right = (centerX - sx) / scale;
        const forward = (bottomY - sy) / scale;
        const dx = -right * Math.cos(yaw) + forward * Math.sin(yaw);
        const dz = right * Math.sin(yaw) + forward * Math.cos(yaw);
        const hh = terrainHeight(cx + dx, cz + dz, { flatten: false });
        const band = Math.floor(hh / contour);
        const rightB = (centerX - (sx + cstep)) / scale;
        const dxB = -rightB * Math.cos(yaw) + forward * Math.sin(yaw);
        const hB = terrainHeight(cx + dxB, cz + dz, { flatten: false });
        if (Math.floor(hB / contour) !== band) {
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.lineTo(sx + cstep, sy);
          ctx.stroke();
        }
        const forwardD = (bottomY - (sy + cstep)) / scale;
        const dzD = right * Math.sin(yaw) + forwardD * Math.cos(yaw);
        const hD = terrainHeight(cx + dx, cz + dzD, { flatten: false });
        if (Math.floor(hD / contour) !== band) {
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.lineTo(sx, sy + cstep);
          ctx.stroke();
        }
      }
    }
    ctx.restore();
  }

  drawWater(ctx, game, cx, cz, yaw, scale, centerX, bottomY, w, h) {
    const bridges = bridgesInRange(cz - 4000, cz + 4200, 3000);
    for (const b of bridges) {
      if (!['river', 'lake', 'fjord'].includes(b.waterKind)) continue;
      ctx.beginPath();
      if (b.waterKind === 'river') {
        const xStart = cx - 2600;
        const xEnd = cx + 2600;
        const samples = 28;
        ctx.beginPath();
        for (let i = 0; i <= samples; i++) {
          const t = i / samples;
          const wx = lerp(xStart, xEnd, t);
          const wz = riverCenterZ(b, wx) + b.waterWidth / 2;
          const [mx, my] = this.worldToMap(wx, wz, cx, cz, yaw, scale, centerX, bottomY);
          if (i === 0) ctx.moveTo(mx, my);
          else ctx.lineTo(mx, my);
        }
        for (let i = samples; i >= 0; i--) {
          const t = i / samples;
          const wx = lerp(xStart, xEnd, t);
          const wz = riverCenterZ(b, wx) - b.waterWidth / 2;
          const [mx, my] = this.worldToMap(wx, wz, cx, cz, yaw, scale, centerX, bottomY);
          ctx.lineTo(mx, my);
        }
        ctx.closePath();
      } else {
        const points = 36;
        for (let i = 0; i <= points; i++) {
          const a = (i / points) * Math.PI * 2;
          const wx = b.centerX + b.lakeOffsetX + Math.cos(a) * b.lakeRx * 0.9;
          const wz = b.centerZ + Math.sin(a) * b.lakeRz * 0.9;
          const [mx, my] = this.worldToMap(wx, wz, cx, cz, yaw, scale, centerX, bottomY);
          if (i === 0) ctx.moveTo(mx, my);
          else ctx.lineTo(mx, my);
        }
        ctx.closePath();
      }
      ctx.fillStyle = b.waterKind === 'fjord' ? WATER_DEEP : WATER_MINI;
      ctx.globalAlpha = 0.88;
      ctx.fill();
      ctx.globalAlpha = 1;
    }
  }

  drawTrack(ctx, game, cx, cz, yaw, scale, centerX, bottomY, w, h, big = false) {
    const zMin = cz - 700;
    const zMax = cz + (big ? 5600 : 2000);
    const samples = big ? 120 : 64;
    const pts = [];
    for (let i = 0; i <= samples; i++) {
      const z = lerp(zMin, zMax, i / samples);
      const wx = routeCenterX(z);
      const [mx, my] = this.worldToMap(wx, z, cx, cz, yaw, scale, centerX, bottomY);
      pts.push([mx, my]);
    }
    ctx.save();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(244, 239, 226, .92)';
    ctx.lineWidth = big ? 7 : 4.2;
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
    ctx.stroke();
    ctx.strokeStyle = '#29382f';
    ctx.lineWidth = big ? 2.4 : 1.5;
    ctx.globalAlpha = 0.88;
    ctx.stroke();
    ctx.globalAlpha = 1;

    // Stations & bridges.
    const stations = stationsInRange(cz - 700, cz + (big ? 5600 : 2100), 260);
    const bridges = bridgesInRange(cz - 700, cz + (big ? 5600 : 2100), 220);
    for (const b of bridges) {
      const [mx, my] = this.worldToMap(b.centerX, b.centerZ, cx, cz, yaw, scale, centerX, bottomY);
      ctx.save();
      ctx.translate(mx, my);
      ctx.rotate(-yaw);
      ctx.strokeStyle = b.waterKind === 'fjord' ? '#587b82' : '#8b846e';
      ctx.lineWidth = 1.4;
      ctx.strokeRect(-3.5, -2, 7, 4);
      ctx.restore();
    }
    for (const s of stations) {
      const [mx, my] = this.worldToMap(routeCenterX(s.centerZ), s.centerZ, cx, cz, yaw, scale, centerX, bottomY);
      if (my < -20 || my > h + 20) continue;
      ctx.beginPath();
      ctx.arc(mx, my, big ? 4.2 : 2.8, 0, Math.PI * 2);
      ctx.fillStyle = '#f4efe3';
      ctx.fill();
      ctx.strokeStyle = '#26362d';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      if (big || s.index === (game.nextStationCache?.index ?? -999) || s.index === (game.previousStationCache?.index ?? -999)) {
        ctx.save();
        ctx.fillStyle = INK;
        ctx.font = `${big ? 12 : 9}px "PingFang SC", sans-serif`;
        ctx.textAlign = 'left';
        const label = `${s.name.zh}${big ? '  ' + s.name.en : ''}`;
        ctx.fillText(label, mx + 7, my + 3);
        ctx.restore();
      }
    }
    ctx.restore();
  }

  drawPlayer(ctx, game, cx, cz, yaw, scale, centerX, bottomY, w, h) {
    const px = game.playerX;
    const pz = game.physics.z;
    const [mx, my] = this.worldToMap(px, pz, cx, cz, yaw, scale, centerX, bottomY);
    ctx.save();
    ctx.translate(mx, my);
    ctx.rotate(0);
    ctx.beginPath();
    ctx.moveTo(0, -10);
    ctx.lineTo(7, 7);
    ctx.lineTo(0, 3.5);
    ctx.lineTo(-7, 7);
    ctx.closePath();
    ctx.fillStyle = '#bf5d3f';
    ctx.shadowColor = 'rgba(30,35,26,.4)';
    ctx.shadowBlur = 8;
    ctx.fill();
    ctx.strokeStyle = '#f4efe3';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.restore();

    const northAngle = -yaw;
    const compX = w - 23;
    const compY = 22;
    ctx.save();
    ctx.translate(compX, compY);
    ctx.rotate(northAngle);
    ctx.fillStyle = 'rgba(245,240,229,.85)';
    ctx.font = '10px "New York", serif';
    ctx.textAlign = 'center';
    ctx.fillText('N', 0, -9);
    ctx.beginPath();
    ctx.moveTo(0, -6);
    ctx.lineTo(3, 3);
    ctx.lineTo(0, 1);
    ctx.lineTo(-3, 3);
    ctx.closePath();
    ctx.fillStyle = '#1b2822';
    ctx.fill();
    ctx.restore();
  }

  drawGrid(ctx, w, h) {
    ctx.save();
    ctx.strokeStyle = 'rgba(240, 235, 222, .1)';
    ctx.lineWidth = 0.75;
    for (let x = 0; x < w; x += 38) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = 0; y < h; y += 38) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
    ctx.restore();
  }

  drawMini(game, force = false) {
    const now = performance.now();
    if (!force && now - this.lastDraw < 120) return;
    this.lastDraw = now;
    this.resizeMini();
    if (!this.width || !this.height) return;
    const ctx = this.ctx;
    const w = this.mini.width;
    const h = this.mini.height;
    const dpr = this.dpr || 1;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const cw = this.width;
    const ch = this.height;
    ctx.clearRect(0, 0, cw, ch);
    ctx.fillStyle = PAPER;
    ctx.fillRect(0, 0, cw, ch);

    const yaw = pathYaw(game.physics.z);
    const scale = Math.min(cw / 1950, ch / 2060) * 1.15;
    const centerX = cw / 2;
    const bottomY = ch * 0.82;
    const cx = game.playerX;
    const cz = game.physics.z;

    this.drawTerrain(ctx, game, 'mini', cw, ch, scale, cx, cz, yaw, centerX, bottomY);
    ctx.save();
    ctx.globalAlpha = 0.16;
    ctx.fillStyle = '#f2ecdc';
    ctx.fillRect(0, 0, cw, ch);
    ctx.restore();
    this.drawWater(ctx, game, cx, cz, yaw, scale, centerX, bottomY, cw, ch);
    this.drawTrack(ctx, game, cx, cz, yaw, scale, centerX, bottomY, cw, ch, false);
    this.drawPlayer(ctx, game, cx, cz, yaw, scale, centerX, bottomY, cw, ch);
    this.drawGrid(ctx, cw, ch);

    // Route direction and scale label are HTML; this canvas stays clean.
  }

  drawBig(game, force = false) {
    const title = document.getElementById('map-title');
    const currentRegion = (() => { try { return game.getCurrentRegion?.()?.name; } catch (_) { return null; } })();
    if (title) title.textContent = `${currentRegion || '白川原'} · 无垠线区`;
    const now = performance.now();
    if (!force && now - this.lastBigDraw < 180) return;
    this.lastBigDraw = now;
    this.resizeBig();
    if (!this.bigWidth) return;
    const ctx = this.bigCtx;
    const dpr = this.bigDpr;
    const w = this.bigWidth;
    const h = this.bigHeight;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = PAPER;
    ctx.fillRect(0, 0, w, h);
    const yaw = pathYaw(game.physics.z);
    const scale = Math.min(w / 5600, h / 6600) * 0.92;
    const centerX = w / 2;
    const bottomY = h * 0.82;
    const cx = game.playerX;
    const cz = game.physics.z;

    this.drawTerrain(ctx, game, 'big', w, h, scale, cx, cz, yaw, centerX, bottomY);
    ctx.save();
    ctx.globalAlpha = 0.14;
    ctx.fillStyle = '#f2ecdc';
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
    this.drawWater(ctx, game, cx, cz, yaw, scale, centerX, bottomY, w, h);
    this.drawTrack(ctx, game, cx, cz, yaw, scale, centerX, bottomY, w, h, true);
    this.drawPlayer(ctx, game, cx, cz, yaw, scale, centerX, bottomY, w, h);
    this.drawGrid(ctx, w, h);
    // Compass & scale.
    ctx.save();
    ctx.fillStyle = 'rgba(27,40,34,.68)';
    ctx.font = '11px "PingFang SC", sans-serif';
    ctx.fillText('1 km', 22, h - 20);
    ctx.strokeStyle = 'rgba(27,40,34,.4)';
    ctx.beginPath();
    ctx.moveTo(22, h - 30);
    ctx.lineTo(22 + 1000 * scale, h - 30);
    ctx.stroke();
    ctx.restore();
  }

  update(game) {
    this.game = game;
    this.drawMini(game);
    if (this.expanded) this.drawBig(game);
  }
}
