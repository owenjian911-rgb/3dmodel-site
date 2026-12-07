// Shell-texture fur: draws a mesh N times as one instanced draw call, each copy (shell)
// pushed a little further out along the normal. Strands are 3D cells hashed from the
// rest-pose position, and each shell keeps fewer of them, so strands thin out and taper
// toward the tips. Colours come from per-vertex colours, darkened at the roots to fake
// self-shadowing.
import * as THREE from 'three';

const furMats = new Map();
function furMaterial({ len, density, comb, droop, shells, rough }) {
  const key = [len, density, comb.x, comb.y, comb.z, droop, shells, rough].join('|');
  if (furMats.has(key)) return furMats.get(key);
  const m = new THREE.MeshPhysicalMaterial({
    vertexColors: true, roughness: rough, sheen: 0.45, sheenRoughness: 0.6, sheenColor: new THREE.Color(0.5, 0.42, 0.34),
  });
  m.onBeforeCompile = sh => {
    sh.uniforms.uLen = { value: len }; sh.uniforms.uDen = { value: density };
    sh.uniforms.uComb = { value: comb }; sh.uniforms.uDroop = { value: droop }; sh.uniforms.uShells = { value: shells };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        uniform float uLen, uDen, uDroop, uShells; uniform vec3 uComb; attribute float aLen; varying float vSh; varying vec3 vFP;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vSh = float(gl_InstanceID) / uShells;
        vFP = position * uDen;
        float L = uLen * aLen;
        transformed += normalize(objectNormal) * L * vSh;
        transformed += uComb * L * vSh * vSh;
        transformed.y -= uDroop * L * vSh * vSh;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying float vSh; varying vec3 vFP;
        float fh(vec3 p){ p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 cell = floor(vFP), f = fract(vFP) - .5;
        float h = fh(cell), h2 = fh(cell + 17.);
        // jitter the strand centre inside its cell, then taper the strand toward its tip
        f -= (vec3(h2, fh(cell + 5.), fh(cell + 9.)) - .5) * .45;
        if (vSh > 0.) {
          float keep = h * .55 + .45;
          if (vSh > keep || length(f) > .6 * pow(1. - vSh / keep, .7) + .04) discard;
        }
        diffuseColor.rgb *= mix(.32, 1.08, pow(vSh, .7)) * (.86 + .26 * h2);`);
  };
  m.customProgramCacheKey = () => 'fur' + key;
  furMats.set(key, m);
  return m;
}

// geometry: any BufferGeometry with normals. paint(p, n) -> THREE.Color picks the colour at a
// rest-pose point and normal. Returns a Group holding the fur and an invisible shadow caster.
export function furMesh(geometry, paint, { len = 0.03, density = 160, comb = [0, 0, 0], droop = 0.3, shells = 22, rough = 0.85 } = {}) {
  const g = geometry;
  const p = g.attributes.position, n = g.attributes.normal, col = new Float32Array(p.count * 3), fl = new Float32Array(p.count);
  const P = new THREE.Vector3(), N = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    P.fromBufferAttribute(p, i); N.fromBufferAttribute(n, i);
    let c = paint(P, N), l = 1; if (Array.isArray(c)) [c, l] = c;
    col.set([c.r, c.g, c.b], i * 3); fl[i] = l;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('aLen', new THREE.BufferAttribute(fl, 1));
  const m = furMaterial({ len, density, comb: new THREE.Vector3(...comb), droop, shells, rough });
  const mesh = new THREE.InstancedMesh(g, m, shells + 1);
  const I = new THREE.Matrix4();
  for (let i = 0; i <= shells; i++) mesh.setMatrixAt(i, I);
  mesh.receiveShadow = true; mesh.castShadow = false;
  // instanced bounds: grow by the fur length
  g.computeBoundingSphere(); mesh.boundingSphere = g.boundingSphere.clone(); mesh.boundingSphere.radius += len * 2;
  // layer 1: drawn and shadowed normally, but skipped by the ambient-occlusion depth pass
  mesh.layers.set(1);
  const grp = new THREE.Group(); grp.add(mesh);
  const caster = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }));
  caster.scale.setScalar(1 + len * 2); caster.castShadow = true; caster.receiveShadow = false; caster.layers.set(1); grp.add(caster);
  grp.userData.fur = mesh;
  return grp;
}

// ---------- helpers for painting ----------
const _c = new THREE.Color();
export const rgb = hex => new THREE.Color(hex);
export function mix(a, b, t) { return _c.copy(a).lerp(b, THREE.MathUtils.clamp(t, 0, 1)).clone(); }
export const smooth = (e0, e1, x) => { const t = THREE.MathUtils.clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); };
// a few octaves of cheap value noise for natural colour breakup
function h3(x, y, z) { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); }
export function vnoise(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), xf = x - xi, yf = y - yi, zf = z - zi;
  const s = t => t * t * (3 - 2 * t), u = s(xf), v = s(yf), w = s(zf), L = (a, b, t) => a + (b - a) * t;
  const n = (a, b, c) => h3(xi + a, yi + b, zi + c);
  return L(L(L(n(0, 0, 0), n(1, 0, 0), u), L(n(0, 1, 0), n(1, 1, 0), u), v), L(L(n(0, 0, 1), n(1, 0, 1), u), L(n(0, 1, 1), n(1, 1, 1), u), v), w);
}

// ---------- organic shapes ----------
// a smooth closed body from a lathe profile of [radius, y] pairs, with sideways squash
export function lathe(profile, segs = 32, sx = 1, sz = 1) {
  const g = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(Math.max(r, 0.0001), y)), segs);
  g.scale(sx, 1, sz); g.computeVertexNormals(); return g;
}
// a tube that tapers along a curve: pts are [x,y,z,r]
export function taperTube(pts, segs = 40, radial = 14) {
  const curve = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(p[0], p[1], p[2])));
  const rs = pts.map(p => p[3]);
  const g = new THREE.TubeGeometry(curve, segs, 1, radial, false);
  const pos = g.attributes.position, nrm = g.attributes.normal, P = new THREE.Vector3(), N = new THREE.Vector3();
  for (let i = 0; i <= segs; i++) {
    const t = i / segs, k = t * (rs.length - 1), a = Math.floor(k), b = Math.min(rs.length - 1, a + 1);
    const r = rs[a] + (rs[b] - rs[a]) * (k - a);
    const c = curve.getPointAt(t);
    for (let j = 0; j <= radial; j++) {
      const idx = i * (radial + 1) + j;
      N.fromBufferAttribute(nrm, idx); P.copy(c).addScaledVector(N, r); pos.setXYZ(idx, P.x, P.y, P.z);
    }
  }
  g.computeVertexNormals();
  // cap the ends with small spheres-worth of closure by pinching: simple approach, close with a tiny radius
  return g;
}
