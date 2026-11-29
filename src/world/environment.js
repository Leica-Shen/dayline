import * as THREE from 'three';
import { TIME_PRESETS } from '../core/config.js';
import { clamp, lerp, smoothstep, deg, easeInOutCubic, hashString, mulberry32 } from '../core/math.js';
import { bridgesInRange } from './path.js';

const SKY_VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
}
`;

const SKY_FRAG = /* glsl */ `
precision highp float;
varying vec3 vDir;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uSkyTop;
uniform vec3 uSkyHorizon;
uniform vec3 uSkyLow;
uniform vec3 uCloudColor;
uniform float uCloudCover;
uniform sampler2D uCloudMap;
uniform float uTime;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 5; i++) {
    v += a * vnoise(p);
    p = p * 2.03 + vec2(17.2, 9.8);
    a *= 0.5;
  }
  return v;
}
float cloudField(vec2 p) {
  float warp = fbm(p * 1.25 + vec2(3.4, 8.1) + uTime * 0.0018);
  float broad = fbm(p + vec2(warp * 0.75, warp * 0.34) + vec2(11.0));
  float fine = fbm(p * 2.7 - vec2(warp * 0.9, warp * 0.55) + vec2(4.0));
  return broad * 0.72 + fine * 0.38;
}

void main() {
  vec3 dir = normalize(vDir);
  float y = dir.y;
  float flatLen = length(dir.xz);
  vec3 flatDir = flatLen > 0.0001 ? vec3(dir.x, 0.0, dir.z) / flatLen : vec3(0.0, 0.0, 1.0);
  vec3 flatSun = normalize(vec3(uSunDir.x, 0.0, uSunDir.z) + vec3(0.0001));
  float sunAzimuth = max(dot(flatDir, flatSun), 0.0);

  // Stratified atmosphere. A warm Mie halo lives near the horizon while the
  // zenith falls toward a colder, deeper blue.
  float t = clamp(y, 0.0, 1.0);
  vec3 sky = mix(uSkyHorizon, uSkyTop, pow(t, 0.30));
  sky = mix(uSkyLow, sky, smoothstep(-0.06, 0.10, y));
  float horizon = exp(-max(y, 0.0) * 7.0);
  float sunSide = pow(sunAzimuth, 4.0) * horizon;
  sky = mix(sky, uSunColor * 0.82 + uSkyHorizon * 0.25, sunSide * 0.42);
  sky *= mix(1.0, 0.83, smoothstep(0.62, 1.0, t));

  float mu = max(dot(dir, uSunDir), 0.0);
  float innerHalo = pow(mu, 160.0);
  float mediumHalo = pow(mu, 34.0);
  float broadHalo = pow(mu, 8.0);
  sky += uSunColor * (innerHalo * 0.7 + mediumHalo * 0.08 + broadHalo * 0.035);
  float limb = smoothstep(0.99982, 0.99996, mu);
  sky += uSunColor * limb * 4.2;

  // Authored equirectangular cloud map. The texture contains a cumulus
  // density, a thicker underbelly mask and a separate cirrus veil. Keeping
  // the shapes in a texture gives them the soft, broken silhouettes that a
  // real cloud bank has; the shader supplies time-of-day colour and sun light.
  vec2 cloudUv = vec2(
    atan(dir.z, dir.x) * 0.15915494 + 0.5,
    asin(clamp(dir.y, -1.0, 1.0)) * 0.31830989 + 0.5
  );
  cloudUv.x = fract(cloudUv.x + uTime * 0.00022);
  cloudUv.y = 1.0 - cloudUv.y;
  vec4 cloudTex = texture2D(uCloudMap, cloudUv);
  float cumulus = cloudTex.r;
  float thickness = cloudTex.g;
  float cirrus = cloudTex.b;
  float cloudFade = smoothstep(0.004, 0.045, dir.y);
  float sunFace = max(dot(flatDir, flatSun), 0.0);
  float edge = smoothstep(0.04, 0.34, thickness) * (1.0 - smoothstep(0.38, 0.82, thickness));
  vec3 cloudShadow = mix(uSkyTop * 0.62, uCloudColor * 0.40, 0.38);
  vec3 cloudLight = mix(uCloudColor * 0.82, uSunColor * 1.06, 0.20 + 0.55 * sunFace);
  vec3 cumulusCol = mix(cloudShadow, cloudLight, 0.24 + 0.66 * (1.0 - thickness) + 0.12 * edge);
  cumulusCol += uSunColor * edge * 0.11;
  sky = mix(sky, cumulusCol, cumulus * uCloudCover * cloudFade * 0.95);

  vec3 cirrusCol = mix(uSkyTop * 0.8, uSunColor * 0.8 + uCloudColor * 0.25, 0.35 + 0.45 * sunFace);
  sky = mix(sky, cirrusCol, cirrus * cloudFade * 0.20);

  // The atmosphere thickens into the haze colour at the very horizon.
  float mist = (1.0 - smoothstep(-0.02, 0.10, y)) * 0.2;
  sky = mix(sky, uSkyHorizon, mist);

  float dither = (hash21(gl_FragCoord.xy * 0.73 + uTime) - 0.5) * 0.008;
  sky += dither;

  gl_FragColor = vec4(sky, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

function sunDirectionFromPreset(preset) {
  const elevation = deg(preset.sunElevation);
  const azimuth = deg(preset.sunAzimuth);
  return new THREE.Vector3(
    Math.cos(elevation) * Math.sin(azimuth),
    Math.sin(elevation),
    Math.cos(elevation) * Math.cos(azimuth)
  ).normalize();
}

function makeWaterNormalTexture() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const image = ctx.createImageData(size, size);
  const height = (x, y) =>
    Math.sin(x * 0.12 + Math.sin(y * 0.07) * 2.0) * 0.5 +
    Math.sin(y * 0.16 + x * 0.04) * 0.3 +
    Math.sin((x + y) * 0.31) * 0.12;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const dx = height(x + 1, y) - height(x - 1, y);
      const dy = height(x, y + 1) - height(x, y - 1);
      const nx = -dx * 0.8;
      const ny = -dy * 0.8;
      const nz = 1;
      const len = Math.hypot(nx, ny, nz);
      image.data[i] = Math.round(((nx / len) * 0.5 + 0.5) * 255);
      image.data[i + 1] = Math.round(((ny / len) * 0.5 + 0.5) * 255);
      image.data[i + 2] = Math.round(((nz / len) * 0.5 + 0.5) * 255);
      image.data[i + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

const WATER_VERT = /* glsl */ `
uniform float uTime;
uniform mat4 uReflectMatrix;
varying vec3 vWorld;
varying vec2 vUv;
varying vec4 vReflectCoord;
float surfaceWave(vec2 p, float t) {
  return sin(p.x * 0.19 + t * 0.8) * 0.5
       + sin(p.y * 0.27 - t * 0.62) * 0.3
       + sin((p.x + p.y) * 0.11 + t * 0.43) * 0.19
       + sin((p.x - p.y) * 0.34 - t * 1.1) * 0.08;
}
void main() {
  vUv = uv;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  wp.y += surfaceWave(wp.xz, uTime) * 0.032;
  vWorld = wp.xyz;
  vReflectCoord = uReflectMatrix * vec4(wp.xyz, 1.0);
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const WATER_FRAG = /* glsl */ `
precision highp float;
uniform float uTime;
uniform vec3 uCam;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uSkyTop;
uniform vec3 uSkyHorizon;
uniform vec3 uWaterColor;
uniform vec3 uDeepColor;
uniform vec3 uFogColor;
uniform float uFogDensity;
uniform sampler2D uReflection;
uniform float uReflectStrength;
varying vec3 vWorld;
varying vec2 vUv;
varying vec4 vReflectCoord;

float waveHeight(vec2 p, float t) {
  return sin(p.x * 0.19 + t * 0.8) * 0.5
       + sin(p.y * 0.27 - t * 0.62) * 0.3
       + sin((p.x + p.y) * 0.11 + t * 0.43) * 0.19
       + sin((p.x - p.y) * 0.34 - t * 1.1) * 0.08;
}

vec3 waveNormal(vec2 p, float t) {
  float e = 0.38;
  float h0 = waveHeight(p, t);
  float hx = waveHeight(p + vec2(e, 0.0), t);
  float hz = waveHeight(p + vec2(0.0, e), t);
  vec3 fine = vec3(
    sin(p.y * 1.9 + t * 1.3) * 0.02,
    0.0,
    cos(p.x * 2.3 - t * 1.1) * 0.02
  );
  return normalize(vec3((h0 - hx) * 0.09, 1.0, (h0 - hz) * 0.09) + fine);
}

void main() {
  vec3 viewDir = normalize(uCam - vWorld);
  vec3 n = waveNormal(vWorld.xz * 0.9, uTime);
  float fresnel = pow(1.0 - clamp(dot(n, viewDir), 0.0, 1.0), 2.1);
  vec3 skyReflection = mix(uWaterColor * 1.35, uSkyTop, 0.38);
  skyReflection = mix(skyReflection, uSkyHorizon, 0.2);

  float facing = clamp(dot(n, viewDir), 0.0, 1.0);
  vec3 base = mix(uDeepColor, uWaterColor, 0.42 + facing * 0.38);
  vec3 col = mix(base, skyReflection, 0.1 + fresnel * 0.76);
  col = mix(col, uWaterColor * 1.15, 0.16);

  if (uReflectStrength > 0.001 && vReflectCoord.w > 0.0) {
    vec2 ruv = vReflectCoord.xy / vReflectCoord.w;
    ruv += n.xz * 0.004;
    vec4 reflectedScene = texture2D(uReflection, clamp(ruv, 0.001, 0.999));
    float reflectMix = uReflectStrength * (0.16 + fresnel * 0.52) * reflectedScene.a;
    col = mix(col, reflectedScene.rgb, clamp(reflectMix, 0.0, 0.48));
  }

  vec3 halfDir = normalize(uSunDir + viewDir);
  float spec = pow(max(dot(n, halfDir), 0.0), 420.0);
  float wideSpec = pow(max(dot(n, halfDir), 0.0), 26.0);
  col += uSunColor * spec * 2.4;
  col += uSunColor * wideSpec * 0.075;

  // Slight shoreline-lightening via a moving micro-ripple band.
  float micro = sin(vWorld.x * 0.6 + uTime * 0.35) * sin(vWorld.z * 0.53 - uTime * 0.27);
  col += uSkyHorizon * max(micro, 0.0) * 0.016;

  float dist = length(uCam - vWorld);
  float fogFactor = 1.0 - exp(-pow(max(dist * uFogDensity, 0.0), 2.0));
  col = mix(col, uFogColor, clamp(fogFactor, 0.0, 0.8));

  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

function makeCloudTexture(seed) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const rnd = mulberry32(seed);
  ctx.clearRect(0, 0, 512, 256);
  for (let i = 0; i < 36; i++) {
    const cx = 90 + rnd() * 332;
    const cy = 104 + rnd() * 78;
    const r = 26 + rnd() * 72;
    const grad = ctx.createRadialGradient(cx, cy - r * 0.18, 0, cx, cy, r);
    grad.addColorStop(0, 'rgba(255,250,242,0.64)');
    grad.addColorStop(0.36, 'rgba(255,246,236,0.38)');
    grad.addColorStop(1, 'rgba(255,244,232,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(cx, cy, r * 1.55, r * 0.68, (rnd() - 0.5) * 0.2, 0, Math.PI * 2);
    ctx.fill();
  }
  // A soft, almost imperceptible warm underside.
  const shade = ctx.createLinearGradient(0, 70, 0, 210);
  shade.addColorStop(0, 'rgba(255,235,210,0)');
  shade.addColorStop(0.6, 'rgba(121,103,95,0)');
  shade.addColorStop(1, 'rgba(94,83,80,0.09)');
  ctx.fillStyle = shade;
  ctx.fillRect(40, 60, 432, 170);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeSunGlowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
  g.addColorStop(0, 'rgba(255,246,222,1)');
  g.addColorStop(0.08, 'rgba(255,225,177,0.8)');
  g.addColorStop(0.25, 'rgba(255,188,126,0.28)');
  g.addColorStop(0.56, 'rgba(255,164,103,0.08)');
  g.addColorStop(1, 'rgba(255,150,91,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

class CloudLayer {
  constructor(scene) {
    this.group = new THREE.Group();
    this.group.name = 'cloud-layer';
    this.group.position.y = 0;
    scene.add(this.group);
    this.cloudTextures = [makeCloudTexture(7121), makeCloudTexture(8413), makeCloudTexture(9217)];
    this.materials = [];
    const rnd = mulberry32(4481);
    // Clouds sit in a view-aligned sky layer. They are far enough away that
    // their motion feels like weather rather than geometry, and a slow yaw
    // drift keeps them from looking painted onto the lens.
    const placement = [
      [-850, 230, 2300, 1300, 300],
      [900, 200, 2100, 1000, 250],
      [-300, 360, 3000, 1800, 420],
      [1800, 300, 2600, 1500, 330],
      [-2300, 420, 3400, 2000, 470],
      [700, 480, 4200, 2300, 540],
      [-1100, 520, 4700, 2500, 600],
      [2800, 260, 2500, 1200, 280],
      [-3300, 340, 3100, 1700, 390],
      [220, 310, 2800, 1450, 330]
    ];


    for (let i = 0; i < placement.length; i++) {
      const [x, y, z, sx, sy] = placement[i];
      const mat = new THREE.SpriteMaterial({
        map: this.cloudTextures[i % this.cloudTextures.length],
        transparent: true,
        depthWrite: false,
        depthTest: true,
        opacity: 0.6 + rnd() * 0.2,
        color: new THREE.Color('#eec29b'),
        fog: false,
        toneMapped: true
      });
      mat.rotation = (rnd() - 0.5) * 0.16;
      const sprite = new THREE.Sprite(mat);
      sprite.position.set(x, y, z);
      sprite.scale.set(sx, sy, 1);
      sprite.renderOrder = -40;
      this.group.add(sprite);
      this.materials.push(mat);
    }

    this.sunGlowMaterial = new THREE.SpriteMaterial({
      map: makeSunGlowTexture(),
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: true,
      opacity: 0.5,
      color: new THREE.Color('#ffd3a0'),
      fog: false
    });
    this.sunGlow = new THREE.Sprite(this.sunGlowMaterial);
    this.sunGlow.scale.set(620, 620, 1);
    this.sunGlow.visible = false;
    this.sunGlow.renderOrder = -45;
    scene.add(this.sunGlow);
    this.time = 0;
  }

  update(dt, camera, sunDir, presetState) {
    this.time += dt;
    const dir = camera.getWorldDirection(new THREE.Vector3());
    const viewYaw = Math.atan2(dir.x, dir.z);
    this.group.position.set(camera.position.x, 0, camera.position.z);
    this.group.rotation.y = viewYaw + Math.sin(this.time * 0.007) * 0.035;
    const cloudColor = presetState?.cloudColor || new THREE.Color('#eec29b');
    const sunColor = presetState?.sunColor || new THREE.Color('#ffb978');
    for (let i = 0; i < this.materials.length; i++) {
      const mat = this.materials[i];
      const dark = i % 3 === 0;
      const shade = dark ? 0.58 : i % 3 === 1 ? 0.82 : 1.04;
      mat.color.copy(cloudColor).multiplyScalar(shade).lerp(sunColor, dark ? 0.06 : 0.18);
      mat.opacity = (dark ? 0.5 : 0.66) + 0.12 * Math.sin(this.time * 0.012 + i * 1.7);
    }
    this.sunGlow.position.copy(camera.position).addScaledVector(sunDir, 6800);
    this.sunGlowMaterial.color.copy(sunColor);
    this.sunGlowMaterial.opacity = 0.14 + 0.04 * Math.sin(this.time * 0.1);
  }
}

function makeEnvironmentTexture(preset) {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  const skyTop = new THREE.Color(preset.skyTop);
  const skyHorizon = new THREE.Color(preset.skyHorizon);
  const sunColor = new THREE.Color(preset.sunColor);
  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0, `#${skyTop.getHexString()}`);
  grad.addColorStop(0.48, `#${skyHorizon.getHexString()}`);
  grad.addColorStop(0.62, `#${preset.fogColor.replace('#', '')}`);
  grad.addColorStop(1, '#34443e');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1024, 512);

  const az = deg(preset.sunAzimuth);
  const elevation = deg(preset.sunElevation);
  const u = (az / (Math.PI * 2) + 0.5) % 1;
  const v = 0.5 - elevation / Math.PI;
  const sx = u * 1024;
  const sy = v * 512;
  const glow = ctx.createRadialGradient(sx, sy, 2, sx, sy, 180);
  glow.addColorStop(0, `rgba(255, 246, 220, 1)`);
  glow.addColorStop(0.05, `rgba(255, 231, 190, .92)`);
  glow.addColorStop(0.26, `rgba(255, 195, 132, .38)`);
  glow.addColorStop(1, 'rgba(255, 168, 99, 0)');
  ctx.globalCompositeOperation = 'screen';
  ctx.fillStyle = glow;
  ctx.fillRect(sx - 200, sy - 200, 400, 400);
  ctx.globalCompositeOperation = 'source-over';

  const tex = new THREE.CanvasTexture(canvas);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function drawWaterGeometry(waterY) {
  return { waterY };
}

export class Environment {
  constructor(scene, renderer) {
    this.scene = scene;
    this.renderer = renderer;
    this.preset = TIME_PRESETS.dusk;
    this.transition = null;
    this.time = 0;
    this.sunDir = sunDirectionFromPreset(this.preset);

    this.skyUniforms = {
      uSunDir: { value: this.sunDir.clone() },
      uSunColor: { value: new THREE.Color(this.preset.sunColor) },
      uSkyTop: { value: new THREE.Color(this.preset.skyTop) },
      uSkyHorizon: { value: new THREE.Color(this.preset.skyHorizon) },
      uSkyLow: { value: new THREE.Color(this.preset.skyLow) },
      uCloudColor: { value: new THREE.Color(this.preset.cloudColor) },
      uCloudCover: { value: this.preset.cloudCover },
      uCloudMap: { value: null },
      uTime: { value: 0 }
    };

    const cloudData = new Uint8Array([0, 0, 0, 255]);
    const placeholder = new THREE.DataTexture(cloudData, 1, 1, THREE.RGBAFormat);
    placeholder.needsUpdate = true;
    this.skyUniforms.uCloudMap.value = placeholder;
    const cloudTexture = new THREE.TextureLoader().load('/textures/clouds.png', (tex) => {
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.ClampToEdgeWrapping;
      tex.colorSpace = THREE.NoColorSpace;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
      tex.needsUpdate = true;
      this.skyUniforms.uCloudMap.value = tex;
      if (this.skyMaterial) this.skyMaterial.needsUpdate = true;
    });

    this.skyMaterial = new THREE.ShaderMaterial({
      uniforms: this.skyUniforms,
      vertexShader: SKY_VERT,
      fragmentShader: SKY_FRAG,
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: true,
      fog: false
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(9500, 64, 32), this.skyMaterial);
    this.sky.name = 'sky-dome';
    this.sky.frustumCulled = false;
    this.sky.renderOrder = -100;
    scene.add(this.sky);

    this.sunLight = new THREE.DirectionalLight(new THREE.Color(this.preset.sunColor), this.preset.sunIntensity);
    this.sunLight.name = 'sun';
    this.sunLight.castShadow = true;
    const compact = window.matchMedia?.('(pointer: coarse)').matches || window.innerWidth < 760;
    this.sunLight.shadow.mapSize.set(compact ? 2048 : 4096, compact ? 2048 : 4096);
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 1350;
    this.sunLight.shadow.camera.left = -300;
    this.sunLight.shadow.camera.right = 300;
    this.sunLight.shadow.camera.top = 300;
    this.sunLight.shadow.camera.bottom = -300;
    this.sunLight.shadow.bias = -0.0003;
    this.sunLight.shadow.normalBias = 0.075;
    this.sunLight.target.position.set(0, 0, 0);
    scene.add(this.sunLight);
    scene.add(this.sunLight.target);

    this.hemi = new THREE.HemisphereLight(this.preset.skyLight, this.preset.groundLight, this.preset.hemiIntensity);
    this.hemi.name = 'sky-bounce';
    scene.add(this.hemi);

    this.ambient = new THREE.AmbientLight(new THREE.Color(this.preset.skyLight), 0.04);
    this.scene.add(this.ambient);

    this.scene.fog = new THREE.FogExp2(new THREE.Color(this.preset.fogColor), this.preset.fogDensity);
    this.scene.background = null;

    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.pmrem.compileEquirectangularShader();
    this.envMap = null;
    this.refreshEnvironmentMap(this.preset);
    this.scene.environment = this.envMap;
    this.waterColor = new THREE.Color(this.preset.waterColor);
    this.water = new WaterManager(scene, this);
    this.clouds = new CloudLayer(scene);
    // The old billboard cloud layer reads as painted cutouts against the new
    // cinematic sky; keep it available for reference but out of the render.
    this.clouds.group.visible = false;
    this.events = new EventTarget();
  }

  refreshEnvironmentMap(preset) {
    const old = this.envMap;
    const equirect = makeEnvironmentTexture(preset);
    const target = this.pmrem.fromEquirectangular(equirect);
    this.envMap = target.texture;
    equirect.dispose();
    this.scene.environment = this.envMap;
    if (old) old.dispose();
  }

  setPreset(id, immediate = false) {
    const preset = TIME_PRESETS[id] || TIME_PRESETS.dusk;
    if (immediate) {
      this.preset = preset;
      this.transition = null;
      this.applyFullPreset(preset);
      this.refreshEnvironmentMap(preset);
      this.water.applyPreset(preset);
      this.events.dispatchEvent(new CustomEvent('preset', { detail: preset }));
      return;
    }
    const from = this.captureState();
    const to = this.capturePresetState(preset);
    this.transition = { from, to, t: 0, duration: 1.6, preset };
    this.events.dispatchEvent(new CustomEvent('preset', { detail: preset }));
  }

  captureState() {
    return {
      sunDir: this.sunDir.clone(),
      sunColor: this.sunLight.color.clone(),
      sunIntensity: this.sunLight.intensity,
      skyTop: this.skyUniforms.uSkyTop.value.clone(),
      skyHorizon: this.skyUniforms.uSkyHorizon.value.clone(),
      skyLow: this.skyUniforms.uSkyLow.value.clone(),
      cloudColor: this.skyUniforms.uCloudColor.value.clone(),
      cloudCover: this.skyUniforms.uCloudCover.value,
      hemiSky: this.hemi.color.clone(),
      hemiGround: this.hemi.groundColor.clone(),
      hemiIntensity: this.hemi.intensity,
      ambientIntensity: this.ambient.intensity,
      fogColor: this.scene.fog.color.clone(),
      fogDensity: this.scene.fog.density,
      exposure: this.renderer.toneMappingExposure,
      waterColor: this.waterColor.clone()
    };
  }

  capturePresetState(preset) {
    const waterColor = new THREE.Color(preset.waterColor);
    return {
      sunDir: sunDirectionFromPreset(preset).clone(),
      sunColor: new THREE.Color(preset.sunColor),
      sunIntensity: preset.sunIntensity,
      skyTop: new THREE.Color(preset.skyTop),
      skyHorizon: new THREE.Color(preset.skyHorizon),
      skyLow: new THREE.Color(preset.skyLow),
      cloudColor: new THREE.Color(preset.cloudColor),
      cloudCover: preset.cloudCover,
      hemiSky: new THREE.Color(preset.skyLight),
      hemiGround: new THREE.Color(preset.groundLight),
      hemiIntensity: preset.hemiIntensity,
      ambientIntensity: preset.id === 'noon' ? 0.06 : 0.04,
      fogColor: new THREE.Color(preset.fogColor),
      fogDensity: preset.fogDensity,
      exposure: preset.exposure,
      waterColor
    };
  }

  applyState(state) {
    this.sunDir.copy(state.sunDir).normalize();
    this.skyUniforms.uSunDir.value.copy(this.sunDir);
    this.skyUniforms.uSunColor.value.copy(state.sunColor);
    this.skyUniforms.uSkyTop.value.copy(state.skyTop);
    this.skyUniforms.uSkyHorizon.value.copy(state.skyHorizon);
    this.skyUniforms.uSkyLow.value.copy(state.skyLow);
    this.skyUniforms.uCloudColor.value.copy(state.cloudColor);
    this.skyUniforms.uCloudCover.value = state.cloudCover;
    this.sunLight.color.copy(state.sunColor);
    this.sunLight.intensity = state.sunIntensity;
    this.hemi.color.copy(state.hemiSky);
    this.hemi.groundColor.copy(state.hemiGround);
    this.hemi.intensity = state.hemiIntensity;
    this.ambient.color.copy(state.hemiSky);
    if (state.ambientIntensity !== undefined) this.ambient.intensity = state.ambientIntensity;
    this.scene.fog.color.copy(state.fogColor);
    this.scene.fog.density = state.fogDensity;
    this.renderer.toneMappingExposure = state.exposure;
    this.waterColor.copy(state.waterColor);
    this.water.setColor(state.waterColor);
  }

  applyFullPreset(preset) {
    this.sunDir.copy(sunDirectionFromPreset(preset));
    this.applyState(this.capturePresetState(preset));
    this.preset = preset;
  }

  update(dt, camera, focus) {
    this.time += dt;
    this.skyUniforms.uTime.value = this.time;
    this.sky.position.copy(camera.position);
    if (this.transition) {
      const tr = this.transition;
      tr.t += dt;
      const raw = clamp(tr.t / tr.duration);
      const t = easeInOutCubic(raw);
      const a = tr.from;
      const b = tr.to;
      const lerpColor = (x, y, out) => out.copy(x).lerp(y, t);
      const tmpColor = new THREE.Color();
      const state = {
        sunDir: a.sunDir.clone().lerp(b.sunDir, t).normalize(),
        sunColor: lerpColor(a.sunColor, b.sunColor, new THREE.Color()),
        sunIntensity: lerp(a.sunIntensity, b.sunIntensity, t),
        skyTop: lerpColor(a.skyTop, b.skyTop, new THREE.Color()),
        skyHorizon: lerpColor(a.skyHorizon, b.skyHorizon, new THREE.Color()),
        skyLow: lerpColor(a.skyLow, b.skyLow, new THREE.Color()),
        cloudColor: lerpColor(a.cloudColor, b.cloudColor, new THREE.Color()),
        cloudCover: lerp(a.cloudCover, b.cloudCover, t),
        hemiSky: lerpColor(a.hemiSky, b.hemiSky, new THREE.Color()),
        hemiGround: lerpColor(a.hemiGround, b.hemiGround, new THREE.Color()),
        hemiIntensity: lerp(a.hemiIntensity, b.hemiIntensity, t),
        ambientIntensity: lerp(a.ambientIntensity ?? 0.055, b.ambientIntensity ?? 0.055, t),
        fogColor: lerpColor(a.fogColor, b.fogColor, new THREE.Color()),
        fogDensity: lerp(a.fogDensity, b.fogDensity, t),
        exposure: lerp(a.exposure, b.exposure, t),
        waterColor: lerpColor(a.waterColor, b.waterColor, new THREE.Color())
      };
      this.applyState(state);
      if (raw >= 1) {
        this.preset = tr.preset;
        this.transition = null;
        this.refreshEnvironmentMap(this.preset);
        this.water.applyPreset(this.preset);
      }
    }

    const sunPos = this.sunDir.clone().multiplyScalar(620);
    this.sunLight.position.copy(focus).add(sunPos);
    this.sunLight.target.position.copy(focus);
    this.sunLight.target.position.y += 4;
    this.sunLight.target.updateMatrixWorld();
    this.sunLight.shadow.camera.updateProjectionMatrix();
    this.water.update(this.time, focus, camera);
    if (this.clouds.group.visible) {
      this.clouds.update(dt, camera, this.sunDir, {
        cloudColor: this.skyUniforms.uCloudColor.value,
        sunColor: this.skyUniforms.uSunColor.value
      });
    }
  }
}

/* ------------------------------------------------------------------
   Water
------------------------------------------------------------------- */

export class WaterManager {
  constructor(scene, environment) {
    this.scene = scene;
    this.environment = environment;
    this.surfaces = new Map();
    this.normalTexture = makeWaterNormalTexture();
    this.whiteTexture = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
    this.whiteTexture.needsUpdate = true;
    this.reflectionTarget = new THREE.WebGLRenderTarget(896, 560, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      type: THREE.UnsignedByteType,
      depthBuffer: true,
      stencilBuffer: false
    });
    this.reflectionTarget.texture.colorSpace = THREE.NoColorSpace;
    this.reflectionCamera = new THREE.PerspectiveCamera();
    this.reflectionMatrix = new THREE.Matrix4();
    this.reflectionTexMatrix = new THREE.Matrix4();
    this.reflectionFrame = 0;
    this.reflectedSurface = null;
    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uCam: { value: new THREE.Vector3() },
        uSunDir: { value: environment.sunDir.clone() },
        uSunColor: { value: environment.skyUniforms.uSunColor.value.clone() },
        uSkyTop: { value: environment.skyUniforms.uSkyTop.value.clone() },
        uSkyHorizon: { value: environment.skyUniforms.uSkyHorizon.value.clone() },
        uWaterColor: { value: new THREE.Color(environment.preset.waterColor) },
        uDeepColor: { value: new THREE.Color('#16343e') },
        uFogColor: { value: environment.scene.fog.color.clone() },
        uFogDensity: { value: environment.scene.fog.density },
        uReflection: { value: this.whiteTexture },
        uReflectMatrix: { value: this.reflectionMatrix },
        uReflectStrength: { value: 0 }
      },
      vertexShader: WATER_VERT,
      fragmentShader: WATER_FRAG,
      depthWrite: true,
      transparent: false,
      side: THREE.DoubleSide
    });
    // The nearest active lake gets real planar reflection; others keep the
    // cheaper sky-only water material.
    this.reflectionMaterial = new THREE.ShaderMaterial({
      uniforms: {
        ...this.material.uniforms,
        uReflection: { value: this.reflectionTarget.texture },
        uReflectMatrix: { value: new THREE.Matrix4() },
        uReflectStrength: { value: 0.55 }
      },
      vertexShader: WATER_VERT,
      fragmentShader: WATER_FRAG,
      depthWrite: true,
      transparent: false,
      side: THREE.DoubleSide
    });
    this.lastCenter = -9999;
  }

  setColor(color) {
    this.material.uniforms.uWaterColor.value.copy(color);
  }

  applyPreset(preset) {
    this.material.uniforms.uWaterColor.value.set(preset.waterColor);
    const deep = new THREE.Color(preset.waterColor).multiplyScalar(0.42).lerp(new THREE.Color('#0d2a35'), 0.45);
    this.material.uniforms.uDeepColor.value.copy(deep);
  }

  buildRiverGeometry(bridge) {
    const positions = [];
    const uvs = [];
    const indices = [];
    const lines = 100;
    const widthSegments = 6;
    const startX = bridge.centerX - 880;
    const endX = bridge.centerX + 880;
    for (let i = 0; i < lines; i++) {
      const t = i / (lines - 1);
      const x = lerp(startX, endX, t);
      const centerZ = (z, x) => bridge.centerZ + (x - bridge.centerX) * bridge.angle + Math.sin((x - bridge.centerX) * 0.0042 + bridge.index * 0.7) * 18 + Math.sin((x - bridge.centerX) * 0.011 + 1.3) * 6;
      const zCenter = centerZ(0, x);
      const width = bridge.waterWidth * (0.86 + Math.sin(t * Math.PI) * 0.14);
      for (let k = 0; k < widthSegments; k++) {
        const f = k / (widthSegments - 1);
        const z = zCenter + (f - 0.5) * width;
        positions.push(x, bridge.waterY + 0.035, z);
        uvs.push(t * 18, f);
      }
    }
    for (let i = 0; i < lines - 1; i++) {
      for (let k = 0; k < widthSegments - 1; k++) {
        const a = i * widthSegments + k;
        const b = a + widthSegments;
        indices.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    g.setIndex(indices);
    g.computeVertexNormals();
    return g;
  }

  buildLakeGeometry(bridge) {
    const segments = 96;
    const rings = 12;
    const positions = [];
    const uvs = [];
    const indices = [];
    const isFjord = bridge.waterKind === 'fjord';
    const radiusScale = 0.98;
    for (let j = 0; j <= rings; j++) {
      const rr = (j / rings) * radiusScale;
      for (let i = 0; i < segments; i++) {
        const a = (i / segments) * Math.PI * 2;
        const wobble = 1 + Math.sin(a * 5 + bridge.index) * 0.028 + Math.sin(a * 9 - bridge.index * 0.7) * 0.015;
        const r = rr * wobble;
        const x = bridge.centerX + bridge.lakeOffsetX + Math.cos(a) * bridge.lakeRx * r;
        const z = bridge.centerZ + Math.sin(a) * bridge.lakeRz * r;
        positions.push(x, bridge.waterY + 0.035, z);
        uvs.push((x - bridge.centerX) / 90, (z - bridge.centerZ) / 90);
      }
    }
    for (let j = 0; j < rings; j++) {
      for (let i = 0; i < segments; i++) {
        const ni = (i + 1) % segments;
        const a = j * segments + i;
        const b = j * segments + ni;
        const c = (j + 1) * segments + i;
        const d = (j + 1) * segments + ni;
        indices.push(a, c, b, b, c, d);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    g.setIndex(indices);
    g.computeVertexNormals();
    return g;
  }

  addBridge(bridge) {
    if (!['river', 'lake', 'fjord'].includes(bridge.waterKind)) return;
    const geo = bridge.waterKind === 'river' ? this.buildRiverGeometry(bridge) : this.buildLakeGeometry(bridge);
    const mesh = new THREE.Mesh(geo, this.material);
    mesh.name = `water-${bridge.index}`;
    mesh.receiveShadow = true;
    mesh.renderOrder = 1;
    this.scene.add(mesh);
    this.surfaces.set(bridge.index, { mesh, bridge });
    if (bridge.waterKind !== 'river' && Math.abs(bridge.index) % 2 === 0) {
      this.addBoat(bridge, mesh);
    }
  }

  addBoat(bridge, mesh) {
    const group = new THREE.Group();
    const hullMat = new THREE.MeshStandardMaterial({ color: '#5b4737', roughness: 0.85 });
    const sailMat = new THREE.MeshStandardMaterial({ color: '#e6dfce', roughness: 0.95, side: THREE.DoubleSide });
    const hull = new THREE.Mesh(new THREE.CapsuleGeometry(0.45, 2.7, 3, 6), hullMat);
    hull.rotation.z = Math.PI / 2;
    hull.scale.set(0.6, 1, 0.5);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 3.5, 5), hullMat);
    mast.position.y = 2.0;
    const sail = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 2.3), sailMat);
    sail.position.set(0.2, 2.2, 0);
    sail.rotation.y = 0.12;
    group.add(hull, mast, sail);
    const rnd = hashString(`${bridge.index}-boat`);
    const angle = (rnd % 1000) / 1000 * Math.PI * 2;
    group.position.set(
      bridge.centerX + bridge.lakeOffsetX + Math.cos(angle) * bridge.lakeRx * 0.56,
      bridge.waterY + 0.25,
      bridge.centerZ + Math.sin(angle) * bridge.lakeRz * 0.56
    );
    group.rotation.y = angle + 1.2;
    this.scene.add(group);
    this.surfaces.get(bridge.index).boat = group;
  }

  nearestSurface(camera) {
    if (!camera) return null;
    let best = null;
    let bestD = Infinity;
    for (const surface of this.surfaces.values()) {
      const b = surface.bridge;
      const dx = camera.position.x - (b.centerX + (b.lakeOffsetX || 0));
      const dz = camera.position.z - b.centerZ;
      const d = Math.hypot(dx, dz);
      if (d < bestD) { bestD = d; best = surface; }
    }
    // The reflected view is only meaningful when a surface is actually in
    // front of the camera and above water.
    if (!best || bestD > 2800 || camera.position.y < best.bridge.waterY + 1.0) return null;
    return best;
  }

  renderReflection(camera, surface) {
    const renderer = this.environment.renderer;
    if (!renderer || !surface) return;
    this.reflectionFrame++;
    if (this.reflectionFrame % 3 !== 0) return;
    const bridge = surface.bridge;
    const waterY = bridge.waterY + 0.026;
    const aspect = Math.max(0.35, camera.aspect || 1.6);
    const targetWidth = Math.max(240, Math.min(1024, Math.round(560 * aspect)));
    if (this.reflectionTarget.width !== targetWidth) this.reflectionTarget.setSize(targetWidth, 560);
    const mirror = this.reflectionCamera;
    mirror.aspect = aspect;
    mirror.near = camera.near;
    mirror.far = camera.far;
    const p = camera.position;
    const dir = camera.getWorldDirection(new THREE.Vector3());
    mirror.position.set(p.x, 2 * waterY - p.y, p.z);
    mirror.up.set(0, -1, 0);
    mirror.lookAt(new THREE.Vector3(
      p.x + dir.x * 80,
      2 * waterY - (p.y + dir.y * 80),
      p.z + dir.z * 80
    ));
    mirror.updateProjectionMatrix();
    mirror.updateMatrixWorld(true);
    this.reflectionTexMatrix.set(
      0.5, 0, 0, 0.5,
      0, 0.5, 0, 0.5,
      0, 0, 0.5, 0.5,
      0, 0, 0, 1
    ).multiply(mirror.projectionMatrix).multiply(mirror.matrixWorldInverse);
    this.reflectionMaterial.uniforms.uReflectMatrix.value.copy(this.reflectionTexMatrix);
    this.reflectionMaterial.uniforms.uReflectStrength.value = 0.55;

    const vis = [];
    for (const s of this.surfaces.values()) {
      vis.push([s.mesh, s.mesh.visible]);
      s.mesh.visible = false;
    }
    const prevTarget = renderer.getRenderTarget();
    const prevClip = renderer.clippingPlanes;
    const prevAutoClear = renderer.autoClear;
    const prevShadowAuto = renderer.shadowMap.autoUpdate;
    const prevClearColor = renderer.getClearColor(new THREE.Color());
    const prevClearAlpha = renderer.getClearAlpha();
    const sky = this.environment.sky;
    const skyVisible = sky?.visible ?? false;
    if (sky) sky.visible = false;
    // Keep the mirror camera's under-water half from being blocked by the
    // lake bed; only above-water geometry should appear in the reflection.
    renderer.clippingPlanes = [new THREE.Plane(new THREE.Vector3(0, 1, 0), -waterY)];
    renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(this.reflectionTarget);
    renderer.autoClear = true;
    renderer.setClearColor(0x000000, 0);
    renderer.clear();
    renderer.render(this.scene, mirror);
    renderer.setRenderTarget(prevTarget);
    renderer.autoClear = prevAutoClear;
    renderer.shadowMap.autoUpdate = prevShadowAuto;
    renderer.clippingPlanes = prevClip;
    renderer.setClearColor(prevClearColor, prevClearAlpha);
    if (sky) sky.visible = skyVisible;
    for (const [mesh, visible] of vis) mesh.visible = visible;
  }

  updateReflection(camera) {
    const nearest = this.nearestSurface(camera);
    this.reflectedSurface = nearest;
    for (const surface of this.surfaces.values()) {
      surface.mesh.material = this.material;
    }
    if (!nearest) return;
    nearest.mesh.material = this.reflectionMaterial;
    this.renderReflection(camera, nearest);
  }

  update(time, focus, camera) {
    const uniforms = this.material.uniforms;
    uniforms.uTime.value = time;
    if (camera) uniforms.uCam.value.copy(camera.position);
    uniforms.uSunDir.value.copy(this.environment.sunDir);
    uniforms.uSunColor.value.copy(this.environment.skyUniforms.uSunColor.value);
    uniforms.uSkyTop.value.copy(this.environment.skyUniforms.uSkyTop.value);
    uniforms.uSkyHorizon.value.copy(this.environment.skyUniforms.uSkyHorizon.value);
    uniforms.uWaterColor.value.copy(this.environment.waterColor);
    uniforms.uDeepColor.value.copy(this.environment.waterColor).multiplyScalar(0.34).lerp(new THREE.Color('#0d2a35'), 0.52);
    uniforms.uFogColor.value.copy(this.environment.scene.fog.color);
    uniforms.uFogDensity.value = this.environment.scene.fog.density;
    this.updateReflection(camera);
    const z = focus.z;
    if (Math.abs(z - this.lastCenter) > 40) {
      this.lastCenter = z;
      const active = new Set();
      for (const bridge of bridgesInRange(z - 900, z + 4200, 60)) {
        if (!['river', 'lake', 'fjord'].includes(bridge.waterKind)) continue;
        active.add(bridge.index);
        if (!this.surfaces.has(bridge.index)) this.addBridge(bridge);
      }
      for (const [index, surface] of this.surfaces) {
        if (!active.has(index) || Math.abs(surface.bridge.centerZ - z) > 5200) {
          this.scene.remove(surface.mesh);
          surface.mesh.geometry.dispose();
          if (surface.boat) {
            this.scene.remove(surface.boat);
            surface.boat.traverse((o) => {
              if (o.geometry) o.geometry.dispose();
              if (o.material) o.material.dispose();
            });
          }
          this.surfaces.delete(index);
        }
      }
    }
    for (const s of this.surfaces.values()) {
      if (s.boat) {
        s.boat.position.y = s.bridge.waterY + 0.25 + Math.sin(time * 0.7 + s.bridge.index) * 0.08;
        s.boat.rotation.z = Math.sin(time * 0.5 + s.bridge.index) * 0.02;
      }
    }
  }
}
