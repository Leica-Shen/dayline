import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _s = new THREE.Vector3(1, 1, 1);
const _p = new THREE.Vector3();

export class MeshBuilder {
  constructor(materials = {}, options = {}) {
    this.materials = materials;
    this.buckets = new Map();
    this.options = options;
  }

  add(geometry, matrix, materialKey = 'default') {
    // Normalise everything to an un-indexed position/normal/uv geometry so
    // that boxes, custom ribbons and tubes can all live in one draw call.
    let g = geometry.index ? geometry.toNonIndexed() : geometry.clone();
    if (matrix) g.applyMatrix4(matrix);
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) {
      const uv = new Float32Array(g.attributes.position.count * 2);
      g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    }
    for (const name of Object.keys(g.attributes)) {
      if (!['position', 'normal', 'uv'].includes(name)) g.deleteAttribute(name);
    }
    g.morphAttributes = {};
    g.clearGroups();
    if (!this.buckets.has(materialKey)) this.buckets.set(materialKey, []);
    this.buckets.get(materialKey).push(g);
    return this;
  }

  box(w, h, d, x, y, z, rx = 0, ry = 0, rz = 0, materialKey = 'default') {
    const g = new THREE.BoxGeometry(w, h, d);
    _e.set(rx, ry, rz);
    _q.setFromEuler(_e);
    _m.compose(_p.set(x, y, z), _q, _s);
    return this.add(g, _m, materialKey);
  }

  cylinder(radiusTop, radiusBottom, height, radialSegments, x, y, z, rx = 0, ry = 0, rz = 0, materialKey = 'default') {
    const g = new THREE.CylinderGeometry(radiusTop, radiusBottom, height, radialSegments);
    _e.set(rx, ry, rz);
    _q.setFromEuler(_e);
    _m.compose(_p.set(x, y, z), _q, _s);
    return this.add(g, _m, materialKey);
  }

  cylinderBetween(a, b, radius, radialSegments = 6, materialKey = 'default') {
    const dir = new THREE.Vector3().subVectors(b, a);
    const length = dir.length();
    if (length < 1e-5) return this;
    const geo = new THREE.CylinderGeometry(radius, radius, length, radialSegments);
    const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
    const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    _m.compose(mid, quat, _s);
    return this.add(geo, _m, materialKey);
  }

  beamBetween(a, b, width, height, materialKey = 'default') {
    const dir = new THREE.Vector3().subVectors(b, a);
    const length = dir.length();
    if (length < 1e-5) return this;
    const geo = new THREE.BoxGeometry(width, height, length);
    const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
    const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir.clone().normalize());
    _m.compose(mid, quat, _s);
    return this.add(geo, _m, materialKey);
  }

  tube(points, radius, radialSegments = 6, materialKey = 'default') {
    if (!points || points.length < 2) return this;
    const curve = new THREE.CatmullRomCurve3(points);
    const geo = new THREE.TubeGeometry(curve, Math.max(8, points.length * 2), radius, radialSegments, false);
    return this.add(geo, null, materialKey);
  }

  build(options = {}) {
    const group = new THREE.Group();
    group.name = options.name || 'mesh-builder';
    for (const [matKey, geometries] of this.buckets) {
      if (!geometries.length) continue;
      const merged = mergeGeometries(geometries, false);
      geometries.forEach((g) => g.dispose());
      if (!merged) continue;
      merged.computeBoundingSphere();
      const material = this.materials[matKey] || this.materials.default;
      if (!material) continue;
      const mesh = new THREE.Mesh(merged, material);
      mesh.castShadow = options.castShadow ?? true;
      mesh.receiveShadow = options.receiveShadow ?? true;
      mesh.name = `${group.name}-${matKey}`;
      group.add(mesh);
    }
    return group;
  }
}
