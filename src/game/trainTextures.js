import * as THREE from 'three';

let bodyMaps = null;

function makeCanvas(w, h) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return { canvas, ctx: canvas.getContext('2d') };
}

/**
 * A small, neutral paint/panel atlas shared by all four trains. It adds the
 * thing primitive 3D bodies miss most: panel seams, subtle dirt gradients and
 * a broken clear-coat roughness that catches the sky at grazing angles.
 */
export function getTrainBodyMaps() {
  if (bodyMaps) return bodyMaps;
  const { canvas, ctx } = makeCanvas(512, 1024);
  ctx.fillStyle = '#f7f6f1';
  ctx.fillRect(0, 0, 512, 1024);
  let seed = 0x5eed1867;
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  // Fine paint grain.
  for (let i = 0; i < 14000; i++) {
    const a = 0.025 + rnd() * 0.035;
    const v = rnd() > 0.5 ? 255 : 232;
    ctx.fillStyle = `rgba(${v},${v},${v - 2},${a})`;
    ctx.fillRect(rnd() * 512, rnd() * 1024, 1 + rnd() * 2, 1 + rnd() * 4);
  }
  // Long panel seams at the car ends and above the skirt.
  ctx.lineWidth = 1;
  for (let x = 0; x < 512; x += 128) {
    const g = ctx.createLinearGradient(x - 3, 0, x + 3, 0);
    g.addColorStop(0, 'rgba(80,84,80,0)');
    g.addColorStop(0.5, 'rgba(80,84,80,0.20)');
    g.addColorStop(1, 'rgba(80,84,80,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - 3, 0, 6, 1024);
  }
  // Horizontal bands: roof seam, window rail and skirt.
  for (const [y, alpha] of [[48, 0.12], [228, 0.10], [744, 0.20]]) {
    const g = ctx.createLinearGradient(0, y - 2, 0, y + 2);
    g.addColorStop(0, 'rgba(70,76,72,0)');
    g.addColorStop(0.5, `rgba(70,76,72,${alpha})`);
    g.addColorStop(1, 'rgba(70,76,72,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, y - 2, 512, 4);
  }
  // Soot and brake dust near the bottom, kept subtle enough for a clean train.
  const dirt = ctx.createLinearGradient(0, 680, 0, 1024);
  dirt.addColorStop(0, 'rgba(70,68,57,0)');
  dirt.addColorStop(0.55, 'rgba(74,70,56,0.12)');
  dirt.addColorStop(1, 'rgba(48,45,35,0.38)');
  ctx.fillStyle = dirt;
  ctx.fillRect(0, 680, 512, 344);
  // A few drainage streaks, deterministic.
  for (let i = 0; i < 16; i++) {
    const x = 20 + rnd() * 470;
    const y = 500 + rnd() * 320;
    const h = 40 + rnd() * 190;
    const g = ctx.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, 'rgba(84,82,72,0.10)');
    g.addColorStop(0.5, 'rgba(84,82,72,0.035)');
    g.addColorStop(1, 'rgba(84,82,72,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x, y, 1 + rnd() * 3, h);
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 8;

  // Roughness: satin paint with slightly rougher areas around the skirt.
  const rough = makeCanvas(256, 512);
  const image = rough.ctx.createImageData(256, 512);
  for (let y = 0; y < 512; y++) {
    for (let x = 0; x < 256; x++) {
      const i = (y * 256 + x) * 4;
      const streak = Math.sin(x * 0.23 + Math.sin(y * 0.04) * 2.2) * 0.035;
      const dirt = Math.max(0, (y - 300) / 212) * 0.12;
      const v = Math.round(THREE.MathUtils.clamp(0.33 + streak + dirt + (rnd() - 0.5) * 0.06, 0.18, 0.65) * 255);
      image.data[i] = v;
      image.data[i + 1] = v;
      image.data[i + 2] = v;
      image.data[i + 3] = 255;
    }
  }
  rough.ctx.putImageData(image, 0, 0);
  const roughnessMap = new THREE.CanvasTexture(rough.canvas);
  roughnessMap.wrapS = roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.anisotropy = 4;

  bodyMaps = { map, roughnessMap };
  return bodyMaps;
}

export function makeDecalTexture(train) {
  const { canvas, ctx } = makeCanvas(512, 128);
  ctx.clearRect(0, 0, 512, 128);
  // A dark anodised number plate; real stock carries a crisp, high-contrast
  // identity mark here rather than transparent text lost on white paint.
  ctx.fillStyle = 'rgba(19,24,22,.94)';
  ctx.beginPath();
  ctx.roundRect(18, 18, 476, 92, 7);
  ctx.fill();
  ctx.strokeStyle = 'rgba(236,231,218,.22)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = train.accent;
  ctx.fillRect(18, 18, 7, 92);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#f3efe4';
  ctx.font = '600 44px "Helvetica Neue", Arial, sans-serif';
  ctx.fillText(train.serial, 48, 56);
  ctx.fillStyle = 'rgba(239,234,220,.62)';
  ctx.font = '500 16px "Helvetica Neue", Arial, sans-serif';
  ctx.fillText(`DAYLINE 01  ·  ${train.code}`, 49, 88);
  ctx.textAlign = 'right';
  ctx.fillStyle = train.accent;
  ctx.font = '600 15px "Helvetica Neue", Arial, sans-serif';
  ctx.fillText(train.countryEn || 'RAIL', 454, 55);
  ctx.fillStyle = 'rgba(239,234,220,.5)';
  ctx.font = '500 11px "Helvetica Neue", Arial, sans-serif';
  ctx.fillText('1867', 454, 82);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}
