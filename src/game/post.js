import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

const GradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uContrast: { value: 1.12 },
    uSaturation: { value: 1.20 },
    uVignette: { value: 0.2 },
    uGrain: { value: 0.008 }
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    precision highp float;
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uContrast;
    uniform float uSaturation;
    uniform float uVignette;
    uniform float uGrain;
    varying vec2 vUv;
    float hash21(vec2 p) {
      p = fract(p * vec2(123.34, 456.21));
      p += dot(p, p + 45.32);
      return fract(p.x * p.y);
    }
    void main() {
      vec3 color = texture2D(tDiffuse, vUv).rgb;
      color = clamp((color - 0.5) * uContrast + 0.5, 0.0, 1.0);
      float luma = dot(color, vec3(0.2126, 0.7152, 0.0722));
      color = mix(vec3(luma), color, uSaturation);
      vec2 q = vUv - 0.5;
      float vig = 1.0 - dot(q, q) * uVignette;
      color *= vig;
      float grain = hash21(vUv * vec2(1633.0, 977.0) + uTime * 13.7) - 0.5;
      color += grain * uGrain;
      gl_FragColor = vec4(color, 1.0);
    }
  `
};

/**
 * A compact HDR render path for DAYLINE.
 *
 * The scene is drawn into a half-float target, bloom is computed while the
 * image is still linear HDR, SMAA resolves geometric edges in linear space,
 * and OutputPass performs the AgX display transform. Keeping tone mapping out
 * of the intermediate passes is what gives highlights and shadows room to
 * breathe instead of flattening them into an SDR screenshot.
 */
export class PostPipeline {
  constructor(renderer, scene, camera) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.composer = new EffectComposer(renderer);
    this.composer.setPixelRatio(renderer.getPixelRatio());

    this.renderPass = new RenderPass(scene, camera);
    this.composer.addPass(this.renderPass);

    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    this.bloom = new UnrealBloomPass(
      new THREE.Vector2(Math.max(1, size.x * 0.5), Math.max(1, size.y * 0.5)),
      0.12,
      0.6,
      0.94
    );
    this.composer.addPass(this.bloom);

    this.smaa = new SMAAPass();
    this.composer.addPass(this.smaa);

    this.output = new OutputPass();
    this.composer.addPass(this.output);

    this.grade = new ShaderPass(GradeShader);
    this.composer.addPass(this.grade);
    this.quality = 'high';
    this.time = 0;
  }

  setQuality(quality = 'high') {
    this.quality = quality;
    if (quality === 'low') {
      this.bloom.enabled = false;
      this.smaa.enabled = false;
    } else if (quality === 'medium') {
      this.bloom.enabled = true;
      this.bloom.strength = 0.22;
      this.smaa.enabled = true;
    } else {
      this.bloom.enabled = true;
      this.bloom.strength = 0.20;
      this.smaa.enabled = true;
    }
  }

  setSize(width, height, pixelRatio) {
    if (pixelRatio !== undefined) this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(width, height);
    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    this.bloom.setSize(Math.max(1, size.x * 0.5), Math.max(1, size.y * 0.5));
  }

  render(dt = 0) {
    this.time += dt;
    this.grade.uniforms.uTime.value = this.time;
    this.composer.render(dt);
  }

  dispose() {
    this.composer.dispose?.();
    this.bloom.dispose?.();
    this.smaa.dispose?.();
    this.output.dispose?.();
    this.grade.dispose?.();
  }
}
