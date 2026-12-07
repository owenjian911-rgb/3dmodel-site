// Animated-feature-film style procedural models: soft physically based materials,
// rounded chunky shapes, big expressive blinking eyes. All original, built from
// primitives and inspired by the story's themes (tiny planets, a rose, a fox...).
import * as THREE from 'three';

// ---------- materials ----------
const KINDS = {
  default: { roughness: 0.62 },
  skin:  { roughness: 0.48, sheen: 0.8, sheenRoughness: 0.45, sheenColor: 0xff9a8a },
  cloth: { roughness: 0.8, sheen: 0.35, sheenRoughness: 0.5, sheenColor: 0xfff4e0 },
  hair:  { roughness: 0.5, clearcoat: 0.12, clearcoatRoughness: 0.5, sheen: 0.4, sheenColor: 0xfff0b0 },
  gloss: { roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.08 },
  metal: { roughness: 0.28, metalness: 0.95 },
  wood:  { roughness: 0.7 },
  stone: { roughness: 0.92 },
  plant: { roughness: 0.55, sheen: 0.4, sheenColor: 0xd8ffb0 },
  fur:   { roughness: 0.8, sheen: 0.5, sheenRoughness: 0.35, sheenColor: 0xffe0c0 },
};
const matCache = new Map();
export function mat(color, kind = 'default', extra) {
  const key = color + kind;
  if (!extra && matCache.has(key)) return matCache.get(key);
  const p = { ...KINDS[kind] }; if (p.sheenColor !== undefined) p.sheenColor = new THREE.Color(p.sheenColor);
  const m = new THREE.MeshPhysicalMaterial({ color, ...p, ...extra });
  if (!extra) matCache.set(key, m);
  return m;
}
// kept for compatibility with level code
export const toon = (color, extra) => mat(color, 'default', extra);
export const INK = 0x2a1e18;

export function M(geom, color, opt = {}) {
  const mesh = new THREE.Mesh(geom, opt.mat || mat(color, opt.k || 'default'));
  mesh.castShadow = opt.shadow !== false; mesh.receiveShadow = true;
  return mesh;
}
const S = (r, w = 28, h = 20) => new THREE.SphereGeometry(r, w, h);
const C = (rt, rb, h, s = 28) => new THREE.CylinderGeometry(rt, rb, h, s);
const CAP = (r, len, s = 16) => new THREE.CapsuleGeometry(r, len, 8, s);
const at = (obj, x, y, z) => { obj.position.set(x, y, z); return obj; };
const sc = (obj, x, y, z) => { obj.scale.set(x, y, z); return obj; };

// ---------- glow / puff textures ----------
let _glow;
export function glowTexture() {
  if (_glow) return _glow;
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,255,240,1)'); gr.addColorStop(0.25, 'rgba(255,236,170,.6)');
  gr.addColorStop(0.6, 'rgba(255,210,120,.12)'); gr.addColorStop(1, 'rgba(255,200,100,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  _glow = new THREE.CanvasTexture(c); _glow.colorSpace = THREE.SRGBColorSpace;
  return _glow;
}
export function glowSprite(color = 0xfff1b0, size = 1, opacity = 1) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color, transparent: true, opacity: opacity * 0.7, depthWrite: false, blending: THREE.AdditiveBlending }));
  s.scale.setScalar(size); return s;
}
let _puff;
export function puffTexture() {
  if (_puff) return _puff;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,.95)'); gr.addColorStop(0.55, 'rgba(255,255,255,.5)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  _puff = new THREE.CanvasTexture(c); return _puff;
}

// ---------- noise ----------
function hash(x, y, z) { const h = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return h - Math.floor(h); }
const sm = t => t * t * (3 - 2 * t);
export function noise3(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const xf = sm(x - xi), yf = sm(y - yi), zf = sm(z - zi);
  const L = (a, b, t) => a + (b - a) * t;
  const n = (a, b, c) => hash(xi + a, yi + b, zi + c);
  return L(L(L(n(0, 0, 0), n(1, 0, 0), xf), L(n(0, 1, 0), n(1, 1, 0), xf), yf),
           L(L(n(0, 0, 1), n(1, 0, 1), xf), L(n(0, 1, 1), n(1, 1, 1), xf), yf), zf);
}
export function fbm(x, y, z) {
  return noise3(x, y, z) * 0.55 + noise3(x * 2.1, y * 2.1, z * 2.1) * 0.3 + noise3(x * 4.3, y * 4.3, z * 4.3) * 0.15;
}

// smooth normals for non-indexed geometry (average face normals of coincident vertices)
function smoothNormals(geo) {
  const p = geo.attributes.position, n = new Float32Array(p.count * 3), acc = new Map(), keys = [];
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), fn = new THREE.Vector3();
  const key = i => Math.round(p.getX(i) * 1e4) + '_' + Math.round(p.getY(i) * 1e4) + '_' + Math.round(p.getZ(i) * 1e4);
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2);
    fn.subVectors(c, b).cross(a.clone().sub(b));
    for (let k = 0; k < 3; k++) { const kk = key(i + k); keys[i + k] = kk; const v = acc.get(kk); if (v) v.add(fn); else acc.set(kk, fn.clone()); }
  }
  for (let i = 0; i < p.count; i++) { const v = acc.get(keys[i]).clone().normalize(); n[i * 3] = v.x; n[i * 3 + 1] = v.y; n[i * 3 + 2] = v.z; }
  geo.setAttribute('normal', new THREE.BufferAttribute(n, 3));
}

// ---------- planet ----------
export function makePlanet({ radius, amp = 0.05, freq = 1.4, colors, detail = 24, seed = 0, stripes = 0, atmo = 0xbfe0ff }) {
  const cA = new THREE.Color(colors[0]), cB = new THREE.Color(colors[1]), cC = new THREE.Color(colors[2] || colors[1]);
  const heightAt = d => radius * (1 + amp * (fbm(d.x * freq + seed, d.y * freq + seed, d.z * freq + seed) - 0.5) * 2);
  const geo = new THREE.IcosahedronGeometry(1, detail);
  const pos = geo.attributes.position, col = new Float32Array(pos.count * 3), v = new THREE.Vector3(), c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).normalize();
    const h = heightAt(v);
    const n = fbm(v.x * 3 + 9 + seed, v.y * 3, v.z * 3);
    c.copy(cA).lerp(cB, THREE.MathUtils.smoothstep(n, 0.3, 0.7));
    const n2 = noise3(v.x * 6 + seed, v.y * 6, v.z * 6);
    if (n2 > 0.68) c.lerp(cC, Math.min(1, (n2 - 0.68) * 3));
    c.multiplyScalar(0.92 + 0.16 * (h / radius - 1) / (amp || 1) * 0.5 + 0.04);
    if (stripes) c.multiplyScalar(0.95 + 0.05 * Math.sin((h / radius - 1) * stripes));
    col.set([c.r, c.g, c.b], i * 3);
    v.multiplyScalar(h); pos.setXYZ(i, v.x, v.y, v.z);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  smoothNormals(geo);
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88 }));
  mesh.receiveShadow = true;
  // soft atmospheric rim (fresnel glow)
  const atm = new THREE.Mesh(new THREE.SphereGeometry(radius * (1 + amp) * 1.03, 64, 40), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uColor: { value: new THREE.Color(atmo) } },
    vertexShader: `varying vec3 vN; varying vec3 vV; void main(){ vec4 mv = modelViewMatrix*vec4(position,1.); vN = normalize(normalMatrix*normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }`,
    fragmentShader: `uniform vec3 uColor; varying vec3 vN; varying vec3 vV; void main(){ float f = pow(1. - max(dot(vN, vV), 0.), 5.); gl_FragColor = vec4(uColor * f * .2, f); }`
  }));
  atm.renderOrder = 2; // (rim glow disabled: reads as a glass bubble)
  return { mesh, radius, heightAt };
}

const _q = new THREE.Quaternion(), _up = new THREE.Vector3(0, 1, 0);
export function placeOn(planet, obj, dir, offset = 0, yaw = 0) {
  dir = dir.clone().normalize();
  obj.position.copy(dir).multiplyScalar(planet.heightAt(dir) + offset);
  obj.quaternion.setFromUnitVectors(_up, dir);
  obj.quaternion.multiply(_q.setFromAxisAngle(_up, yaw));
  return obj;
}
export function sph(lat, lon) {
  const la = THREE.MathUtils.degToRad(lat), lo = THREE.MathUtils.degToRad(lon);
  return new THREE.Vector3(Math.cos(la) * Math.sin(lo), Math.sin(la), Math.cos(la) * Math.cos(lo));
}

// ---------- star ----------
export function starGeo(r1 = 0.3, r2 = 0.14, depth = 0.08) {
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? r2 : r1, a = i / 10 * Math.PI * 2 + Math.PI / 2;
    i ? s.lineTo(Math.cos(a) * r, Math.sin(a) * r) : s.moveTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelSize: r1 * 0.16, bevelThickness: r1 * 0.2, bevelSegments: 4, curveSegments: 4 });
  g.center(); g.computeVertexNormals(); return g;
}
const starMat = new THREE.MeshPhysicalMaterial({ color: 0xffd65a, emissive: 0xffb820, emissiveIntensity: 1.6, roughness: 0.25, clearcoat: 1 });
export function makeStar(size = 1) {
  const g = new THREE.Group();
  const m = new THREE.Mesh(starGeo(0.3 * size, 0.14 * size), starMat);
  g.add(m); g.add(glowSprite(0xffd890, 1.4 * size, 0.6));
  g.userData.spin = m; return g;
}

// ---------- expressive eyes ----------
const scleraMat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.15, clearcoat: 1, clearcoatRoughness: 0.05 });
const pupilMat = new THREE.MeshPhysicalMaterial({ color: 0x0b0806, roughness: 0.1, clearcoat: 1 });
const hiMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
function addEyes(head, { r = 0.06, x = 0.08, y = 0, z = 0.2, iris = 0x6b4a2a, tall = 1.2, brow = null, browY = 0.09, spread = 0.05, lash = false, browTilt = 0.18, glow = null } = {}) {
  const eyes = [];
  const irisMat = glow ? new THREE.MeshBasicMaterial({ color: glow }) : mat(iris, 'gloss');
  [-1, 1].forEach(s => {
    const g = new THREE.Group(); g.position.set(s * x, y, z); g.rotation.y = s * spread;
    const lid = new THREE.Group(); g.add(lid);
    lid.add(sc(new THREE.Mesh(S(r, 28, 20), scleraMat), 1, tall, 0.72));
    lid.add(at(sc(new THREE.Mesh(S(r * 0.7, 24, 16), irisMat), 1, tall * 0.98, 0.42), 0, -r * 0.04, r * 0.48));
    lid.add(at(sc(new THREE.Mesh(S(r * 0.4, 16, 12), pupilMat), 1, tall, 0.4), 0, -r * 0.04, r * 0.66));
    lid.add(at(new THREE.Mesh(S(r * 0.13, 10, 8), hiMat), r * 0.22, r * 0.28, r * 0.8));
    lid.add(at(new THREE.Mesh(S(r * 0.06, 8, 6), hiMat), -r * 0.2, -r * 0.25, r * 0.78));
    if (lash) for (let k = 0; k < 3; k++) {
      // little upswept lashes on the outer upper rim
      const l = new THREE.Mesh(CAP(r * 0.07, r * 0.32, 6), pupilMat);
      const a = 0.35 + k * 0.32;
      l.position.set(s * Math.sin(a) * r * 0.98, Math.cos(a) * r * tall * 0.98, r * 0.18);
      l.rotation.z = -s * (a + 0.25); l.rotation.x = -0.35; lid.add(l);
    }
    head.add(g); eyes.push(lid);
    if (brow !== null) {
      const b = at(M(CAP(r * 0.16, r * 1.0, 8), brow, { k: 'hair', shadow: false }), s * x, y + browY + r * tall * 0.6, z + r * 0.1);
      b.rotation.z = Math.PI / 2 + s * browTilt; head.add(b); eyes.push(null); g.userData.brow = b;
    }
  });
  let t = 0, next = 1 + Math.random() * 3;
  return {
    update(dt) {
      t += dt; let k = 0;
      if (t > next) { const p = (t - next) / 0.16; if (p >= 1) next = t + 2 + Math.random() * 4; else k = Math.sin(Math.PI * p); }
      eyes.forEach(e => { if (e) e.scale.y = 1 - 0.92 * k; });
    }
  };
}
function addSmile(head, { r = 0.06, y = -0.1, z = 0.19, color = 0x8a3a30, open = false } = {}) {
  // open smile: a dark half-disc mouth with a little tongue, set into the face
  const m = new THREE.Group(); m.position.set(0, y, z); head.add(m);
  const mouth = new THREE.Mesh(new THREE.SphereGeometry(r, 24, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), mat(0x5a1a1a, 'gloss'));
  mouth.scale.set(1, 0.75, 0.35); m.add(mouth);
  const tongue = at(sc(new THREE.Mesh(S(r * 0.55, 16, 10), mat(0xf07a80, 'gloss')), 1, 0.5, 0.4), 0, -r * 0.5, r * 0.08); m.add(tongue);
  m.rotation.x = -0.25;
  return m;
}

// ---------- the little prince ----------
export function makePrince() {
  const root = new THREE.Group();
  const body = new THREE.Group(); root.add(body);
  const GREEN = 0x3f9a6a, DGREEN = 0x2f7a55, SKIN = 0xffd8bf, GOLD = 0xffc93c, HAIR = 0xffcf4a;
  const legGeo = CAP(0.055, 0.14); legGeo.translate(0, -0.11, 0);
  const legs = [-1, 1].map(s => {
    const leg = at(M(legGeo, DGREEN, { k: 'cloth' }), s * 0.075, 0.3, 0);
    const boot = at(M(S(0.075), 0x7a4a2a, { k: 'gloss' }), 0, -0.24, 0.03); sc(boot, 0.95, 0.65, 1.35); leg.add(boot);
    body.add(leg); return leg;
  });
  // flared coat (lathe)
  const coatPts = [[0.0, 0.0], [0.24, 0.0], [0.26, 0.03], [0.22, 0.14], [0.17, 0.3], [0.14, 0.42], [0.1, 0.47], [0, 0.48]].map(([x, y]) => new THREE.Vector2(x, y));
  const coat = at(M(new THREE.LatheGeometry(coatPts, 36), GREEN, { k: 'cloth' }), 0, 0.3, 0); body.add(coat);
  const belt = at(M(new THREE.TorusGeometry(0.19, 0.022, 10, 36), 0x7a4a2a, { k: 'gloss' }), 0, 0.42, 0); belt.rotation.x = Math.PI / 2; belt.scale.set(1.02, 1.02, 1); body.add(belt);
  body.add(at(M(new THREE.BoxGeometry(0.05, 0.04, 0.02), GOLD, { k: 'metal' }), 0, 0.42, 0.195));
  for (let i = 0; i < 3; i++) body.add(at(M(S(0.016, 10, 8), GOLD, { k: 'metal' }), 0, 0.62 - i * 0.065, 0.135 + i * 0.022));
  [-1, 1].forEach(s => { const st = at(new THREE.Mesh(starGeo(0.045, 0.022, 0.015), mat(GOLD, 'metal')), s * 0.11, 0.74, 0); st.rotation.x = -Math.PI / 2; body.add(st); });
  // arms
  const armGeo = CAP(0.045, 0.16); armGeo.translate(0, -0.1, 0);
  const arms = [-1, 1].map(s => {
    const a = at(M(armGeo, GREEN, { k: 'cloth' }), s * 0.14, 0.72, 0); a.rotation.z = s * 0.22;
    a.add(at(M(S(0.048), SKIN, { k: 'skin' }), 0, -0.24, 0)); body.add(a); return a;
  });
  const hand = new THREE.Object3D(); hand.position.set(0, -0.26, 0.02); arms[1].add(hand);
  // the star sword: a slim silver-blue blade, gold guard and a star pommel
  const sword = new THREE.Group(); sword.position.set(0, -0.26, 0.02); arms[1].add(sword);
  const bladeMat = new THREE.MeshPhysicalMaterial({ color: 0xdfefff, metalness: 0.9, roughness: 0.15, emissive: 0x6ab8ff, emissiveIntensity: 0.35, clearcoat: 1 });
  const bladeGeo = new THREE.CylinderGeometry(0.004, 0.022, 0.44, 4, 1); bladeGeo.rotateX(Math.PI / 2); bladeGeo.scale(1, 0.4, 1); bladeGeo.translate(0, 0, 0.29);
  const blade = new THREE.Mesh(bladeGeo, bladeMat); blade.castShadow = true; sword.add(blade);
  sword.add(at(M(new THREE.BoxGeometry(0.13, 0.025, 0.025), GOLD, { k: 'metal' }), 0, 0, 0.07));
  const grip = at(M(C(0.014, 0.014, 0.09, 10), 0x5a3a8a, { k: 'cloth' }), 0, 0, 0.02); grip.rotation.x = Math.PI / 2; sword.add(grip);
  const pom = at(new THREE.Mesh(starGeo(0.035, 0.017, 0.012), mat(GOLD, 'metal')), 0, 0, -0.04); sword.add(pom);
  const tip = at(new THREE.Object3D(), 0, 0, 0.5), base = at(new THREE.Object3D(), 0, 0, 0.14); sword.add(tip); sword.add(base);
  // big round head
  const head = at(new THREE.Group(), 0, 1.04, 0); body.add(head);
  head.add(sc(M(S(0.27, 40, 30), SKIN, { k: 'skin' }), 1, 0.97, 0.95));
  [-1, 1].forEach(s => head.add(at(sc(M(S(0.06), SKIN, { k: 'skin' }), 0.5, 0.9, 0.7), s * 0.265, -0.02, 0)));
  // hair: chunky golden tufts
  const hairMat = mat(HAIR, 'hair');
  const cap = at(sc(new THREE.Mesh(S(0.275, 36, 26), hairMat), 1.02, 0.86, 1.0), 0, 0.06, -0.025); cap.castShadow = true; head.add(cap);
  // soft, swoopy teardrop locks (rounded tips) sweeping up and back
  const tuftGeo = new THREE.SphereGeometry(0.075, 20, 14); tuftGeo.scale(1, 1.7, 0.8); tuftGeo.translate(0, 0.08, 0);
  for (let i = 0; i < 14; i++) {
    const a = i / 14 * Math.PI * 2 + (i % 2) * 0.2, tilt = 0.5 + (i % 3) * 0.3;
    const t = new THREE.Mesh(tuftGeo, hairMat); t.castShadow = true;
    const dir = new THREE.Vector3(Math.sin(a) * Math.sin(tilt) * 1.1, Math.cos(tilt) + 0.1, Math.cos(a) * Math.sin(tilt) - 0.55).normalize();
    t.position.copy(dir).multiplyScalar(0.2); t.position.y += 0.07; t.position.z -= 0.03;
    t.quaternion.setFromUnitVectors(_up, dir); t.rotateY(i * 0.7); t.scale.setScalar(0.85 + (i % 4) * 0.1); head.add(t);
  }
  // fringe swooping across the forehead
  for (let i = 0; i < 3; i++) { const f = at(new THREE.Mesh(tuftGeo, hairMat), -0.11 + i * 0.1, 0.17, 0.15); f.rotation.x = 1.45; f.rotation.z = -0.35 + i * 0.25; f.scale.set(0.9, 0.75, 0.7); head.add(f); }
  const eyes = addEyes(head, { r: 0.074, x: 0.098, y: 0.0, z: 0.2, iris: 0x2f8ad8, tall: 1.28, brow: 0xe0a830, browY: 0.07, lash: true });
  [-1, 1].forEach(s => head.add(at(sc(new THREE.Mesh(S(0.05, 16, 12), mat(0xff9a9a, 'skin', { transparent: true, opacity: 0.55 })), 1, 0.6, 0.3), s * 0.15, -0.09, 0.2)));
  head.add(at(sc(M(S(0.03, 16, 12), SKIN, { k: 'skin' }), 1, 0.85, 1), 0, -0.05, 0.26));
  addSmile(head, { r: 0.05, y: -0.115, z: 0.238 });
  // collar
  const collar = at(M(new THREE.TorusGeometry(0.1, 0.05, 12, 24), GOLD, { k: 'cloth' }), 0, 0.77, 0); collar.rotation.x = Math.PI / 2; body.add(collar);
  // fluttering scarf ribbon
  const N = 14, sGeo = new THREE.BufferGeometry(), sPos = new Float32Array((N + 1) * 2 * 3), idx = [];
  for (let i = 0; i < N; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  sGeo.setIndex(idx); sGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3));
  const scarf = new THREE.Mesh(sGeo, mat(GOLD, 'cloth', { side: THREE.DoubleSide })); scarf.castShadow = true; scarf.frustumCulled = false;
  body.add(scarf);

  let phase = 0, time = 0;
  const ease = t => 1 - Math.pow(1 - t, 3);
  function update(dt, speed01, extra = {}) {
    time += dt; phase += dt * (4 + 8 * speed01);
    eyes.update(dt);
    const sw = Math.sin(phase) * 0.75 * speed01;
    legs[0].rotation.x = sw; legs[1].rotation.x = -sw;
    arms[1].rotation.z = 0.22; body.rotation.y = 0;
    sword.visible = !extra.holding && !extra.noSword;
    sword.rotation.x = 0.9;
    if (!extra.holding) { arms[0].rotation.x = -sw * 0.8; arms[1].rotation.x = sw * 0.6 - 0.25; }
    else { arms[1].rotation.x = -2.6; arms[0].rotation.x = -sw * 0.8; }
    if (extra.reach) { arms[1].rotation.x = -1.2; arms[0].rotation.x = -1.2; }
    if (extra.swing != null) {
      // three-hit combo: sweep right->left, left->right, then an overhead chop
      const k = ease(Math.min(1, extra.swing)), c = extra.combo || 0;
      sword.rotation.x = Math.PI / 2;
      if (c === 2) { arms[1].rotation.x = -3.0 + k * 2.6; arms[1].rotation.z = 0.1; body.rotation.y = 0; arms[0].rotation.x = -0.6; }
      else { const d = c === 0 ? 1 : -1; arms[1].rotation.x = -1.45; arms[1].rotation.z = 0.25 + d * (1.1 - 2.2 * k) * 0.6; body.rotation.y = d * (0.9 - 1.8 * k); arms[0].rotation.x = 0.5; }
    }
    if (extra.cast) { arms[0].rotation.x = arms[1].rotation.x = -2.9; arms[0].rotation.z = -0.5; sword.rotation.x = Math.PI / 2; } else arms[0].rotation.z = -0.22;
    if (extra.dash) { body.rotation.x = 0.45; arms[0].rotation.x = 1.0; arms[1].rotation.x = 0.9; }
    // squash & stretch bounce
    const b = Math.abs(Math.sin(phase));
    body.position.y = b * 0.05 * speed01 + Math.sin(time * 2) * 0.006;
    body.scale.set(1 + (1 - b) * 0.03 * speed01, 1 - (1 - b) * 0.04 * speed01 + Math.sin(time * 2) * 0.006, 1);
    if (!extra.dash) body.rotation.x = speed01 * 0.12 + (extra.hurt ? -0.25 : 0);
    head.rotation.z = Math.sin(time * 1.3) * 0.05; head.rotation.x = -speed01 * 0.1;
    const len = 0.4 + 0.5 * speed01 + (extra.wind || 0);
    for (let i = 0; i <= N; i++) {
      const t = i / N, w2 = Math.min(1, speed01 + (extra.wind || 0));
      const wav = Math.sin(time * (7 + 6 * speed01) - i * 0.8) * 0.06 * t * (0.4 + w2);
      const x = 0.07 + wav * 0.6, y = 0.78 - t * (0.32 * (1 - w2) + 0.05) + wav, z = -0.1 - t * len;
      const w = 0.06 * (1 - t * 0.3);
      sPos.set([x, y + w, z, x, y - w, z], i * 6);
    }
    sGeo.attributes.position.needsUpdate = true; sGeo.computeVertexNormals();
  }
  update(0, 0);
  return { root, update, hand, head, sword, tip, base, bladeMat };
}

// ---------- caricatured adults ----------
export function makePerson({ coat = 0x6a5acd, robe = false, skin = 0xf6cdb0, hair = 0x6b5040, scale = 1, hat, beard, bald, belly = 1, tall = 1, nose = 0.05, iris = 0x5a3a20, browColor } = {}) {
  const root = new THREE.Group(), body = new THREE.Group(); root.add(body); body.scale.setScalar(scale);
  const H = tall;
  if (robe) {
    const pts = [[0, 0], [0.46, 0], [0.48, 0.05], [0.4, 0.4], [0.3, 0.72], [0.2, 0.86], [0, 0.88]].map(([x, y]) => new THREE.Vector2(x * belly, y * H));
    body.add(M(new THREE.LatheGeometry(pts, 40), coat, { k: 'cloth' }));
  } else {
    [-1, 1].forEach(s => { const l = at(M(CAP(0.06, 0.28 * H), 0x3a3a48, { k: 'cloth' }), s * 0.1, 0.2 * H, 0); body.add(l); l.add(at(sc(M(S(0.075), 0x2a2018, { k: 'gloss' }), 1, 0.6, 1.4), 0, -0.18 * H, 0.03)); });
    body.add(at(sc(M(S(0.27, 36, 28), coat, { k: 'cloth' }), belly, 1.25 * H, belly * 0.9), 0, 0.65 * H, 0));
  }
  const armY = robe ? 0.74 * H : 0.9 * H;
  const armGeo = CAP(0.05, 0.24); armGeo.translate(0, -0.15, 0);
  const arms = [-1, 1].map(s => {
    const a = at(M(armGeo, coat, { k: 'cloth' }), s * 0.24 * belly, armY, 0); a.rotation.z = s * 0.3;
    a.add(at(M(S(0.055), skin, { k: 'skin' }), 0, -0.34, 0)); body.add(a); return a;
  });
  const head = at(new THREE.Group(), 0, armY + 0.3, 0); body.add(head);
  head.add(sc(M(S(0.24, 36, 28), skin, { k: 'skin' }), 1, 1.02, 0.95));
  head.add(at(sc(M(S(nose, 20, 14), skin, { k: 'skin' }), 1, 0.9, 1.1), 0, -0.04, 0.24));
  [-1, 1].forEach(s => head.add(at(sc(M(S(0.05), skin, { k: 'skin' }), 0.5, 0.9, 0.7), s * 0.235, -0.02, 0)));
  const eyes = addEyes(head, { r: 0.05, x: 0.085, y: 0.04, z: 0.19, iris, tall: 1.1, brow: browColor ?? (hair === null ? 0x6b5040 : hair), browY: 0.06 });
  if (bald) [-1, 1].forEach(s => head.add(at(sc(M(S(0.09), hair, { k: 'hair' }), 0.5, 0.9, 1.1), s * 0.2, 0.0, -0.05)));
  else if (hair !== null) head.add(at(sc(M(S(0.25, 32, 24), hair, { k: 'hair' }), 1.02, 0.85, 1), 0, 0.06, -0.035));
  if (beard) { const b = at(M(new THREE.ConeGeometry(0.18, 0.5, 28), beard, { k: 'hair' }), 0, -0.32, 0.08); b.rotation.x = Math.PI + 0.2; head.add(b); }
  else addSmile(head, { r: 0.045, y: -0.12, z: 0.215 });
  if (hat) hat(head);
  let t = Math.random() * 10;
  function update(dt) {
    t += dt; eyes.update(dt);
    body.position.y = Math.sin(t * 2) * 0.01; body.scale.y = 1 + Math.sin(t * 2) * 0.008;
    head.rotation.y = Math.sin(t * 0.6) * 0.25; head.rotation.z = Math.sin(t * 0.9) * 0.04;
    arms[0].rotation.x = Math.sin(t * 1.4) * 0.1;
  }
  return { root, body, head, arms, update };
}

export function makeKing() {
  const GOLD = 0xf2bf3a;
  const p = makePerson({ coat: 0x7b3fb8, robe: true, belly: 1.15, beard: 0xfdfaf2, hair: 0xf2efe8, browColor: 0xf2efe8, nose: 0.065, scale: 1.05, hat: head => {
    const crown = at(M(C(0.14, 0.13, 0.11, 32), GOLD, { k: 'metal' }), 0, 0.23, 0); head.add(crown);
    for (let i = 0; i < 6; i++) {
      const a = i / 6 * Math.PI * 2;
      const sp = at(M(new THREE.ConeGeometry(0.035, 0.1, 12), GOLD, { k: 'metal' }), Math.sin(a) * 0.13, 0.09, Math.cos(a) * 0.13); crown.add(sp);
      sp.add(at(new THREE.Mesh(S(0.02, 10, 8), mat(i % 2 ? 0xe03050 : 0x3070e0, 'gloss')), 0, 0.06, 0));
    }
  } });
  const erm = at(M(new THREE.TorusGeometry(0.24, 0.085, 16, 32), 0xfffdf6, { k: 'fur' }), 0, 0.78, 0); erm.rotation.x = Math.PI / 2; erm.scale.z = 0.7; p.body.add(erm);
  const hem = at(M(new THREE.TorusGeometry(0.52, 0.06, 14, 40), 0xfffdf6, { k: 'fur' }), 0, 0.04, 0); hem.rotation.x = Math.PI / 2; p.body.add(hem);
  for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2; p.body.add(at(sc(new THREE.Mesh(S(0.016, 8, 6), mat(0x1a1410)), 1, 1.6, 1), Math.sin(a) * 0.54, 0.08, Math.cos(a) * 0.54)); }
  const scepter = at(M(C(0.016, 0.016, 0.6, 12), GOLD, { k: 'metal' }), 0, -0.3, 0.05); p.arms[1].add(scepter);
  scepter.add(at(new THREE.Mesh(starGeo(0.06, 0.03, 0.02), starMat), 0, 0.33, 0));
  return p;
}
export function makeLamplighter() {
  return makePerson({ coat: 0x3a6aa8, hair: 0x4a3a30, tall: 1.15, belly: 0.8, nose: 0.06, hat: head => {
    head.add(at(M(C(0.2, 0.22, 0.13, 32), 0x24406a, { k: 'cloth' }), 0, 0.2, 0));
    const brim = at(M(C(0.25, 0.25, 0.025, 32), 0x24406a, { k: 'cloth' }), 0, 0.14, 0.07); head.add(brim);
    const mus = at(sc(M(S(0.07), 0x4a3a30, { k: 'hair' }), 1.8, 0.5, 0.7), 0, -0.1, 0.22); head.add(mus);
  } });
}
export function makeBusinessman() {
  const p = makePerson({ coat: 0x34343f, bald: true, hair: 0x7a7a7a, skin: 0xf2c8a8, belly: 1.35, nose: 0.06, browColor: 0x5a5a5a });
  const tie = at(M(new THREE.ConeGeometry(0.04, 0.25, 12), 0xd03a2c, { k: 'gloss' }), 0, 0.85, 0.32); tie.rotation.x = Math.PI + 0.35; p.body.add(tie);
  [-1, 1].forEach(s => { const g = at(new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.007, 8, 24), mat(0x222222, 'metal')), s * 0.085, 1.25, 0.21); p.body.add(g); });
  return p;
}
export function makePilot() {
  const p = makePerson({ coat: 0x8a5232, hair: 0x5a4030, nose: 0.055, iris: 0x4a6a8a, hat: head => {
    head.add(at(M(new THREE.SphereGeometry(0.255, 32, 24, 0, Math.PI * 2, 0, Math.PI / 1.85), 0x6b3e22, { k: 'gloss' }), 0, 0.03, -0.01));
    [-1, 1].forEach(s => { const g = at(M(new THREE.TorusGeometry(0.05, 0.015, 10, 20), 0xb08a40, { k: 'metal' }), s * 0.08, 0.17, 0.18); g.rotation.x = -0.5; head.add(g);
      head.add(at(new THREE.Mesh(S(0.045, 16, 12), mat(0x9ad8f0, 'gloss', { transparent: true, opacity: 0.6 })), s * 0.08, 0.17, 0.18)); });
  } });
  const scf = at(M(new THREE.TorusGeometry(0.17, 0.06, 12, 24), 0xfaf6ea, { k: 'cloth' }), 0, 1.15, 0); scf.rotation.x = Math.PI / 2; p.body.add(scf);
  return p;
}

// ---------- the rose ----------
export function makeRose() {
  const root = new THREE.Group(), flower = new THREE.Group(); root.add(flower);
  flower.add(at(M(C(0.018, 0.024, 0.5, 12), 0x3a8a40, { k: 'plant' }), 0, 0.25, 0));
  [-1, 1].forEach((s, i) => { const l = at(sc(M(S(0.07), 0x4fae4a, { k: 'plant' }), 1.4, 0.25, 0.7), s * 0.07, 0.18 + i * 0.1, 0); l.rotation.z = -s * 0.5; flower.add(l); });
  for (let i = 0; i < 4; i++) { const th = at(M(new THREE.ConeGeometry(0.012, 0.05, 10), 0x2f6a30, { k: 'plant' }), Math.sin(i * 1.7) * 0.024, 0.08 + i * 0.08, Math.cos(i * 1.7) * 0.024); th.rotation.z = (i % 2 ? 1 : -1) * 1.2; flower.add(th); }
  const bloom = at(new THREE.Group(), 0, 0.54, 0); flower.add(bloom);
  bloom.add(sc(M(S(0.065), 0xc0203a, { k: 'gloss' }), 1, 1.1, 1));
  const pg = S(0.075, 20, 14);
  [[5, 0.05, 0.35, 0xe8324e], [6, 0.085, 0.8, 0xf04862], [7, 0.11, 1.2, 0xd82a48]].forEach(([n, r, tilt, col], layer) => {
    const pm = mat(col, 'skin', { sheenColor: new THREE.Color(0xffb0c0) });
    for (let i = 0; i < n; i++) {
      const a = i / n * Math.PI * 2 + layer;
      const pt = new THREE.Mesh(pg, pm); pt.castShadow = true;
      pt.scale.set(0.9, 1.25, 0.38); pt.position.set(Math.sin(a) * r * 0.6, 0.02 - layer * 0.015, Math.cos(a) * r * 0.6);
      pt.rotation.set(0, a, 0); pt.rotateX(tilt); bloom.add(pt);
    }
  });
  const glass = new THREE.MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: 0.18, roughness: 0.02, clearcoat: 1, depthWrite: false, side: THREE.DoubleSide, envMapIntensity: 2.5 });
  const dome = new THREE.Group();
  dome.add(at(new THREE.Mesh(new THREE.SphereGeometry(0.34, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2), glass), 0, 0.42, 0));
  dome.add(at(new THREE.Mesh(C(0.34, 0.34, 0.42, 40).clone(), glass), 0, 0.21, 0));
  dome.add(at(M(S(0.045), 0xe8eef2, { k: 'gloss' }), 0, 0.78, 0));
  const ring = at(M(new THREE.TorusGeometry(0.34, 0.025, 10, 40), 0xd9b25a, { k: 'metal' }), 0, 0.01, 0); ring.rotation.x = Math.PI / 2; dome.add(ring);
  dome.visible = false; root.add(dome);
  // two tiny eyes on the bloom: she is a character too
  const face = at(new THREE.Group(), 0, 0.0, 0.1); bloom.add(face);
  const eyes = addEyes(face, { r: 0.018, x: 0.025, z: 0.0, iris: 0x2a1a10, tall: 1.3, spread: 0.2 });
  let t = 0;
  function update(dt) { t += dt; eyes.update(dt); flower.rotation.z = Math.sin(t * 1.1) * 0.06; flower.rotation.x = Math.sin(t * 0.8) * 0.04; bloom.scale.setScalar(1 + Math.sin(t * 2) * 0.03); }
  return { root, dome, update, bloom };
}

// ---------- volcano ----------
export function makeVolcano(active = true, size = 1) {
  const root = new THREE.Group();
  const pts = [[0.72, 0], [0.66, 0.08], [0.5, 0.3], [0.34, 0.52], [0.26, 0.6], [0.21, 0.6], [0.17, 0.52], [0.12, 0.44]].map(([x, y]) => new THREE.Vector2(x * size, y * size));
  root.add(M(new THREE.LatheGeometry(pts, 40), active ? 0x9a6a50 : 0x8a7e76, { k: 'stone' }));
  const glowMat = new THREE.MeshStandardMaterial({ color: active ? 0xff7a2a : 0x3a2f2a, emissive: active ? 0xff5a10 : 0x000000, emissiveIntensity: active ? 2.2 : 0 });
  const crater = at(new THREE.Mesh(new THREE.CircleGeometry(0.15 * size, 24), glowMat), 0, 0.46 * size, 0); crater.rotation.x = -Math.PI / 2; root.add(crater);
  const glow = at(glowSprite(0xff8a40, 0.9 * size, active ? 0.8 : 0), 0, 0.55 * size, 0); root.add(glow);
  const puffs = [], pm = new THREE.SpriteMaterial({ map: puffTexture(), color: 0xd8d0c8, transparent: true, depthWrite: false });
  for (let i = 0; i < 10; i++) { const s = new THREE.Sprite(pm.clone()); s.userData.t = i / 10; root.add(s); puffs.push(s); }
  const v = { root, active, dirty: active, size, crater, clean() { v.dirty = false; v.cleanT = 0; },
    update(dt) {
      if (v.cleanT !== undefined) { v.cleanT += dt; }
      glow.material.opacity = v.active ? 0.5 + Math.sin(performance.now() / 300) * 0.1 : 0;
      puffs.forEach((p, k) => {
        p.userData.t = (p.userData.t + dt * 0.25) % 1; const t = p.userData.t;
        p.visible = v.active || v.dirty;
        p.position.set(Math.sin(t * 9 + k) * 0.08 * size, (0.5 + t * 1.3) * size, Math.cos(t * 7 + k) * 0.05 * size);
        p.scale.setScalar((0.15 + t * 0.5) * size * (v.dirty ? 1.3 : 0.6));
        p.material.opacity = (1 - t) * (v.dirty ? 0.8 : 0.35);
        p.material.color.set(v.dirty ? 0x8a8078 : 0xf0e8e0);
      });
    } };
  return v;
}

// ---------- baobab ----------
export function makeSprout() {
  const root = new THREE.Group(), g = new THREE.Group(); root.add(g);
  g.add(at(M(C(0.025, 0.045, 0.25, 12), 0x6b9a3a, { k: 'plant' }), 0, 0.12, 0));
  for (let i = 0; i < 3; i++) {
    const l = M(S(0.075), 0x8ac84a, { k: 'plant' }); sc(l, 1.3, 0.28, 0.65); const a = i / 3 * Math.PI * 2;
    l.position.set(Math.sin(a) * 0.08, 0.26, Math.cos(a) * 0.08); l.rotation.y = a + Math.PI / 2; l.rotation.z = 0.4; g.add(l);
  }
  return { root, g };
}
export function makeBaobab(scale = 1) {
  const root = new THREE.Group();
  const pts = [[0.5, 0], [0.42, 0.2], [0.3, 0.8], [0.28, 1.3], [0.34, 1.5], [0, 1.52]].map(([x, y]) => new THREE.Vector2(x, y));
  root.add(M(new THREE.LatheGeometry(pts, 24), 0xa8846a, { k: 'wood' }));
  for (let i = 0; i < 5; i++) {
    const a = i / 5 * Math.PI * 2, br = at(M(CAP(0.07, 0.6, 10), 0xa8846a, { k: 'wood' }), Math.sin(a) * 0.3, 1.7, Math.cos(a) * 0.3);
    br.rotation.set(Math.cos(a) * 0.7, 0, -Math.sin(a) * 0.7); root.add(br);
    root.add(sc(at(M(S(0.42), 0x5f9a3e, { k: 'plant' }), Math.sin(a) * 0.7, 2.05, Math.cos(a) * 0.7), 1, 0.65, 1));
  }
  root.scale.setScalar(scale); return root;
}

// ---------- birds ----------
export function makeBird(color = 0xf6f2ea) {
  const root = new THREE.Group();
  root.add(sc(M(S(0.085), color, { k: 'fur' }), 0.85, 0.75, 1.4));
  const head = at(M(S(0.06), color, { k: 'fur' }), 0, 0.05, 0.11); root.add(head);
  const beak = at(new THREE.Mesh(new THREE.ConeGeometry(0.016, 0.05, 10), mat(0xf0a030, 'gloss')), 0, -0.005, 0.065); beak.rotation.x = Math.PI / 2; head.add(beak);
  [-1, 1].forEach(s => { const e = at(new THREE.Mesh(S(0.012, 10, 8), pupilMat), s * 0.035, 0.015, 0.045); head.add(e); e.add(at(new THREE.Mesh(S(0.004, 6, 4), hiMat), 0.004, 0.005, 0.009)); });
  const wg = new THREE.SphereGeometry(0.1, 16, 10); wg.scale(1.6, 0.18, 0.7); wg.translate(0.14, 0, 0);
  const wm = mat(color, 'fur');
  const wings = [-1, 1].map(s => { const w = new THREE.Mesh(wg, wm); w.scale.x = s; w.castShadow = true; root.add(w); return w; });
  let t = Math.random() * 10;
  function update(dt, rate = 10) { t += dt * rate; const a = Math.sin(t) * 0.8; wings[0].rotation.z = -a; wings[1].rotation.z = a; }
  return { root, update };
}

// ---------- fox ----------
export function makeFox() {
  const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  const OR = 0xff7a26, WH = 0xfff7ec, DK = 0x3a2418;
  body.add(sc(at(M(S(0.2), OR, { k: 'fur' }), 0, 0.3, 0), 0.8, 0.8, 1.25));
  body.add(sc(at(M(S(0.13), WH, { k: 'fur' }), 0, 0.33, 0.15), 0.95, 1.15, 0.8));
  // fluffy chest ruff
  for (let i = 0; i < 5; i++) body.add(sc(at(M(S(0.06), WH, { k: 'fur' }), (i - 2) * 0.045, 0.42 - Math.abs(i - 2) * 0.02, 0.21), 1, 1.2, 0.8));
  const legs = [[-1, 1], [1, 1], [-1, -1], [1, -1]].map(([sx, sz]) => {
    const g = CAP(0.035, 0.16, 10); g.translate(0, -0.12, 0);
    const l = at(M(g, DK, { k: 'fur' }), sx * 0.08, 0.25, sz * 0.15); body.add(l); return l;
  });
  const head = at(new THREE.Group(), 0, 0.56, 0.24); body.add(head);
  head.add(sc(M(S(0.17), OR, { k: 'fur' }), 1.12, 0.98, 1));
  // fluffy cheek tufts
  [-1, 1].forEach(s => { head.add(sc(at(M(S(0.085), WH, { k: 'fur' }), s * 0.1, -0.06, 0.07), 1.1, 0.8, 0.9)); const t = at(M(new THREE.ConeGeometry(0.05, 0.12, 12), WH, { k: 'fur' }), s * 0.18, -0.07, 0.02); t.rotation.z = s * 1.9; head.add(t); });
  const snout = at(M(new THREE.ConeGeometry(0.06, 0.13, 20), WH, { k: 'fur' }), 0, -0.05, 0.18); snout.rotation.x = Math.PI / 2; head.add(snout);
  head.add(at(M(S(0.028), 0x1a1210, { k: 'gloss' }), 0, -0.045, 0.248));
  addSmile(head, { r: 0.03, y: -0.095, z: 0.2 });
  [-1, 1].forEach(s => {
    const ear = at(M(new THREE.ConeGeometry(0.085, 0.27, 16), OR, { k: 'fur' }), s * 0.1, 0.19, -0.02); ear.rotation.z = -s * 0.32; sc(ear, 1, 1, 0.55); head.add(ear);
    ear.add(at(sc(M(new THREE.ConeGeometry(0.05, 0.16, 12), 0xffc8c0, { k: 'fur' }), 1, 1, 0.5), 0, -0.02, 0.03));
    ear.add(at(M(new THREE.ConeGeometry(0.04, 0.08, 12), DK, { k: 'fur' }), 0, 0.1, 0));
  });
  const eyes = addEyes(head, { r: 0.05, x: 0.072, y: 0.035, z: 0.125, iris: 0xe0a020, tall: 1.3, spread: 0.3, lash: true, brow: 0xd85a18, browY: 0.04 });
  // big plume of a tail, with a glowing fox-fire tip
  const tail = at(new THREE.Group(), 0, 0.36, -0.24); body.add(tail);
  [[0, 0.04, -0.12, 0.1, 1.5], [0, 0.08, -0.3, 0.14, 1.6], [0, 0.12, -0.48, 0.12, 1.3]].forEach(([x, y, z, r, l]) => tail.add(sc(at(M(S(r), OR, { k: 'fur' }), x, y, z), 0.95, 0.95, l)));
  tail.add(sc(at(M(S(0.1), WH, { k: 'fur' }), 0, 0.14, -0.62), 1, 1, 1.25));
  const fire = glowSprite(0xffa040, 0.45, 0.8); fire.position.set(0, 0.16, -0.7); tail.add(fire);
  tail.rotation.x = 0.5;
  let t = 0, phase = 0, glow = 0;
  function update(dt, speed01 = 0, sitting = false, extra = {}) {
    t += dt; phase += dt * (3 + 12 * speed01); eyes.update(dt);
    const sw = Math.sin(phase) * 0.6 * speed01;
    legs[0].rotation.x = sw; legs[3].rotation.x = sw; legs[1].rotation.x = -sw; legs[2].rotation.x = -sw;
    tail.rotation.y = Math.sin(t * (sitting ? 2 : 5)) * 0.45;
    let bx = sitting ? -0.35 : 0;
    if (extra.pounce) { bx = -0.5 + extra.pounce * 0.9; legs.forEach((l, i) => l.rotation.x = i < 2 ? -1.1 : 0.9); }
    body.rotation.x = THREE.MathUtils.lerp(body.rotation.x, bx, Math.min(1, dt * 10));
    head.rotation.x = sitting ? 0.3 : 0; head.rotation.y = Math.sin(t * 0.7) * 0.3; head.rotation.z = Math.sin(t * 0.5) * 0.12;
    body.position.y = Math.abs(Math.sin(phase)) * 0.04 * speed01 + (extra.hop || 0);
    glow = THREE.MathUtils.lerp(glow, extra.cast ? 1 : 0, Math.min(1, dt * 8));
    fire.scale.setScalar(0.45 + glow * 0.9 + Math.sin(t * 9) * 0.04); fire.material.opacity = 0.55 + glow * 0.4;
  }
  return { root, update, head, tailTip: fire };
}

export function makeRat() {
  const root = new THREE.Group();
  root.add(sc(at(M(S(0.085), 0xa8a8b2, { k: 'fur' }), 0, 0.075, 0), 0.8, 0.72, 1.4));
  [-1, 1].forEach(s => root.add(sc(at(M(S(0.04), 0xf0b8c0, { k: 'skin' }), s * 0.045, 0.15, 0.06), 1, 1, 0.4)));
  [-1, 1].forEach(s => root.add(at(new THREE.Mesh(S(0.013, 10, 8), pupilMat), s * 0.03, 0.1, 0.11)));
  root.add(at(M(S(0.015), 0xf08090, { k: 'gloss' }), 0, 0.075, 0.13));
  const tail = at(M(C(0.006, 0.012, 0.25, 8), 0xf0b8c0, { k: 'skin' }), 0, 0.06, -0.22); tail.rotation.x = 1.3; root.add(tail);
  return { root };
}

export function makeSnake() {
  const root = new THREE.Group();
  const pts = [];
  for (let i = 0; i <= 60; i++) { const t = i / 60, a = t * Math.PI * 5, r = 0.22 - t * 0.12; pts.push(new THREE.Vector3(Math.cos(a) * r, 0.04 + t * 0.12 + (t > 0.85 ? (t - 0.85) * 3 : 0), Math.sin(a) * r)); }
  root.add(M(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 160, 0.036, 12), 0xf0c840, { k: 'gloss' }));
  const head = at(sc(M(S(0.055), 0xf0c840, { k: 'gloss' }), 1, 0.75, 1.35), pts[60].x, pts[60].y + 0.02, pts[60].z); root.add(head);
  [-1, 1].forEach(s => head.add(at(new THREE.Mesh(S(0.014, 10, 8), pupilMat), s * 0.03, 0.025, 0.03)));
  return { root, head };
}

// ---------- props ----------
const W = 0xb8805a;
const RB = (w, h, d, r = 0.02) => { const g = new THREE.BoxGeometry(w, h, d, 2, 2, 2); return g; };
export function makeChair() {
  const g = new THREE.Group();
  g.add(at(M(RB(0.34, 0.045, 0.32), W, { k: 'wood' }), 0, 0.26, 0));
  g.add(at(M(RB(0.34, 0.34, 0.045), W, { k: 'wood' }), 0, 0.45, -0.15));
  [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([x, z]) => g.add(at(M(C(0.02, 0.02, 0.26, 10), W, { k: 'wood' }), x * 0.15, 0.13, z * 0.14)));
  return g;
}
export function makeWateringCan() {
  const g = new THREE.Group(), c = 0x6ab8d8;
  g.add(at(M(C(0.09, 0.1, 0.16, 24), c, { k: 'gloss' }), 0, 0.08, 0));
  const sp = at(M(C(0.012, 0.022, 0.2, 12), c, { k: 'gloss' }), 0, 0.12, 0.12); sp.rotation.x = 0.9; g.add(sp);
  const h = at(M(new THREE.TorusGeometry(0.06, 0.012, 10, 20, Math.PI), c, { k: 'gloss' }), 0, 0.16, -0.02); h.rotation.y = Math.PI / 2; g.add(h);
  return g;
}
export function makeFlag(color = 0xf2eee4) {
  const g = new THREE.Group();
  g.add(at(M(C(0.016, 0.016, 0.9, 12), 0x8a6a4a, { k: 'wood' }), 0, 0.45, 0));
  const cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.Float32BufferAttribute([0, 0.88, 0, 0, 0.62, 0, 0.36, 0.75, 0], 3)); cg.computeVertexNormals();
  const m = mat(color, 'cloth', { side: THREE.DoubleSide }), cloth = new THREE.Mesh(cg, m); cloth.castShadow = true; g.add(cloth);
  g.add(at(M(S(0.032), 0xf2bf3a, { k: 'metal' }), 0, 0.92, 0));
  return { root: g, cloth, mat: m };
}
export function makeThrone() {
  const g = new THREE.Group(), GOLD = 0xe2b040, RED = 0xc02840;
  g.add(at(M(RB(0.6, 0.35, 0.5), GOLD, { k: 'metal' }), 0, 0.17, 0));
  g.add(at(sc(M(S(0.25), RED, { k: 'cloth' }), 1, 0.25, 0.9), 0, 0.38, 0.02));
  g.add(at(M(RB(0.6, 0.9, 0.1), GOLD, { k: 'metal' }), 0, 0.6, -0.22));
  g.add(at(M(RB(0.46, 0.7, 0.04), RED, { k: 'cloth' }), 0, 0.62, -0.16));
  [-1, 1].forEach(s => g.add(at(M(S(0.065), GOLD, { k: 'metal' }), s * 0.27, 1.08, -0.22)));
  return g;
}
export function makeLampPost() {
  const g = new THREE.Group(), IRON = 0x34364a;
  g.add(at(M(C(0.08, 0.12, 0.12, 24), IRON, { k: 'metal' }), 0, 0.06, 0));
  g.add(at(M(C(0.025, 0.035, 1.6, 16), IRON, { k: 'metal' }), 0, 0.8, 0));
  const lampMat = new THREE.MeshStandardMaterial({ color: 0x6a6460, emissive: 0xffc060, emissiveIntensity: 0, roughness: 0.3 });
  const lamp = at(new THREE.Mesh(C(0.08, 0.12, 0.2, 8), lampMat), 0, 1.7, 0); g.add(lamp);
  g.add(at(M(new THREE.ConeGeometry(0.17, 0.13, 8), IRON, { k: 'metal' }), 0, 1.87, 0));
  const light = at(new THREE.PointLight(0xffc870, 0, 7, 1.5), 0, 1.7, 0); g.add(light);
  const halo = at(glowSprite(0xffc060, 1.8, 0), 0, 1.7, 0); g.add(halo);
  const lp = { root: g, on: false, set(on) { lp.on = on; lampMat.color.set(on ? 0xfff0c0 : 0x6a6460); lampMat.emissiveIntensity = on ? 3 : 0; light.intensity = on ? 4 : 0; halo.material.opacity = on ? 0.8 : 0; } };
  return lp;
}
export function makeDesk() {
  const g = new THREE.Group(), DW = 0x6b4228;
  g.add(at(M(RB(0.9, 0.05, 0.5), DW, { k: 'gloss' }), 0, 0.55, 0));
  [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([x, z]) => g.add(at(M(C(0.025, 0.025, 0.55, 10), DW, { k: 'wood' }), x * 0.4, 0.27, z * 0.2)));
  for (let i = 0; i < 4; i++) { const p = at(M(RB(0.22, 0.03, 0.28), 0xfaf4e4, { k: 'cloth' }), -0.25 + Math.sin(i) * 0.02, 0.6 + i * 0.035, 0.02); p.rotation.y = i * 0.15; g.add(p); }
  g.add(at(M(RB(0.28, 0.04, 0.2), 0x2c5a8b, { k: 'cloth' }), 0.18, 0.6, 0.04));
  return g;
}
export function makePlane() {
  const g = new THREE.Group(), CR = 0xf4ead2, RD = 0xd04838;
  const fus = at(M(C(0.22, 0.12, 1.6, 32), CR, { k: 'gloss' }), 0, 0.3, 0); fus.rotation.x = Math.PI / 2; g.add(fus);
  const nose = at(M(C(0.2, 0.23, 0.15, 32), RD, { k: 'gloss' }), 0, 0.3, 0.86); nose.rotation.x = Math.PI / 2; g.add(nose);
  const wing = at(M(RB(2.4, 0.05, 0.42), CR, { k: 'gloss' }), 0, 0.22, 0.25); wing.rotation.z = 0.12; g.add(wing);
  g.add(at(M(RB(2.0, 0.05, 0.38), RD, { k: 'gloss' }), 0, 0.72, 0.28));
  [-0.7, 0.7].forEach(x => { const s = at(M(C(0.015, 0.015, 0.5, 8), 0x6b4a32, { k: 'wood' }), x, 0.47, 0.28); s.rotation.z = x > 0 ? 0.1 : -0.1; g.add(s); });
  g.add(at(M(RB(0.7, 0.04, 0.25), CR, { k: 'gloss' }), 0, 0.35, -0.75));
  g.add(at(M(RB(0.04, 0.35, 0.28), RD, { k: 'gloss' }), 0, 0.5, -0.75));
  const prop = at(new THREE.Group(), 0, 0.3, 0.95); g.add(prop);
  [0, Math.PI / 2].forEach(r => { const b = M(RB(0.06, 0.7, 0.03), 0x6b4a32, { k: 'wood' }); b.rotation.z = r + 0.4; prop.add(b); });
  g.add(at(M(RB(0.25, 0.14, 0.15), RD, { k: 'gloss' }), 0.7, 0.07, 0.8));
  g.rotation.z = 0.15; g.rotation.x = -0.06;
  return { root: g, prop };
}
export function makeAppleTree() {
  const g = new THREE.Group();
  g.add(at(M(C(0.08, 0.14, 1.1, 16), 0x7a5232, { k: 'wood' }), 0, 0.55, 0));
  [[0, 1.4, 0, 0.6], [0.35, 1.2, 0.1, 0.42], [-0.35, 1.25, -0.05, 0.45], [0, 1.25, 0.35, 0.4]].forEach(([x, y, z, r]) => g.add(at(M(S(r), 0x62a84a, { k: 'plant' }), x, y, z)));
  for (let i = 0; i < 10; i++) { const a = i * 2.4, r = 0.58; g.add(at(M(S(0.055), 0xe03838, { k: 'gloss' }), Math.sin(a) * r, 1.15 + (i % 3) * 0.15, Math.cos(a) * r)); }
  return g;
}
export function makeWell() {
  const g = new THREE.Group(), ST = 0xd2c2a8;
  g.add(at(M(new THREE.CylinderGeometry(0.5, 0.55, 0.5, 32, 1, true), ST, { mat: mat(ST, 'stone', { side: THREE.DoubleSide }) }), 0, 0.25, 0));
  const rim = at(M(new THREE.TorusGeometry(0.5, 0.075, 14, 40), 0xbfae90, { k: 'stone' }), 0, 0.5, 0); rim.rotation.x = Math.PI / 2; g.add(rim);
  const water = at(new THREE.Mesh(new THREE.CircleGeometry(0.48, 32), mat(0x2a6aaa, 'gloss')), 0, 0.15, 0); water.rotation.x = -Math.PI / 2; g.add(water);
  [-1, 1].forEach(s => g.add(at(M(RB(0.07, 1.1, 0.07), 0x7a5232, { k: 'wood' }), s * 0.5, 0.75, 0)));
  const bar = at(M(C(0.03, 0.03, 1.1, 12), 0x7a5232, { k: 'wood' }), 0, 1.22, 0); bar.rotation.z = Math.PI / 2; g.add(bar);
  g.add(at(M(new THREE.TorusGeometry(0.09, 0.025, 10, 20), 0x9a9a9a, { k: 'metal' }), 0, 1.15, 0));
  g.add(at(M(C(0.005, 0.005, 0.55, 4), 0xd8c8a0), 0.09, 0.9, 0));
  const bucket = at(M(C(0.1, 0.08, 0.14, 20), 0x8a6a4a, { k: 'wood' }), 0.09, 0.6, 0); g.add(bucket);
  return { root: g, water, bucket };
}
export function makeCactus() {
  const g = new THREE.Group(), GR = 0x5a9a52;
  g.add(at(M(CAP(0.11, 0.6, 14), GR, { k: 'plant' }), 0, 0.4, 0));
  [-1, 1].forEach(s => { g.add(at(M(CAP(0.065, 0.2, 12), GR, { k: 'plant' }), s * 0.2, 0.6 + s * 0.05, 0)); const b = at(M(CAP(0.065, 0.1, 12), GR, { k: 'plant' }), s * 0.13, 0.45 + s * 0.05, 0); b.rotation.z = Math.PI / 2; g.add(b); });
  if (Math.random() < 0.5) g.add(at(M(S(0.05), 0xff7aa8, { k: 'skin' }), 0, 0.82, 0));
  return g;
}
export function makeRock(s = 1, color = 0x9a8a7a) {
  const geo = new THREE.IcosahedronGeometry(0.2 * s, 2);
  const p = geo.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); v.multiplyScalar(0.85 + noise3(v.x * 9, v.y * 9, v.z * 9) * 0.3); p.setXYZ(i, v.x, v.y, v.z); }
  smoothNormals(geo);
  const m = M(geo, color, { k: 'stone' }); m.scale.set(1, 0.6, 0.8); m.rotation.y = Math.random() * 6; return m;
}
export function makeBox() {
  const g = new THREE.Group();
  g.add(at(M(RB(0.3, 0.2, 0.22), 0xe0bc80, { k: 'cloth' }), 0, 0.1, 0));
  [-0.07, 0, 0.07].forEach(x => g.add(at(new THREE.Mesh(S(0.013, 8, 6), pupilMat), x, 0.13, 0.112)));
  return g;
}

// =================================================================== enemies & bosses
// Each enemy owns its materials so it can flash white when hit.
function kit() {
  const mats = [];
  const E = (geom, color, kind = 'default', extra = {}) => {
    const m = mat(color, kind, { ...extra }); mats.push(m);
    const mesh = new THREE.Mesh(geom, m); mesh.castShadow = true; mesh.receiveShadow = true; return mesh;
  };
  return { mats, E };
}
function glyphSprite(txt, color = '#ffe27a', size = 0.4) {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'); g.font = '900 48px "Noto Sans TC",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineWidth = 8; g.strokeStyle = 'rgba(60,30,0,.8)'; g.strokeText(txt, 32, 34); g.fillStyle = color; g.fillText(txt, 32, 34);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false })); s.scale.setScalar(size); return s;
}
const ANGRY = { browTilt: -0.5, brow: 0x2a1a10, browY: 0.02 };
const glowEye = (head, r, x, y, z, color) => [-1, 1].forEach(s => { const e = at(new THREE.Mesh(S(r, 14, 10), new THREE.MeshBasicMaterial({ color })), s * x, y, z); e.scale.set(1.2, 0.8, 0.6); head.add(e); });

export function makeEnemy(kind) {
  const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  const { mats, E } = kit();
  let anim = () => { }; let eyes = null; const extra = {};
  switch (kind) {
    case 'caterpillar': {
      const segs = [];
      for (let i = 0; i < 5; i++) { const sg = at(E(S(0.12 - i * 0.008), i % 2 ? 0x8ad84a : 0x6cc040, 'plant'), 0, 0.12, -i * 0.16); body.add(sg); segs.push(sg); sg.add(at(E(S(0.03), 0xffe05a, 'gloss'), 0, 0.1, 0)); }
      const head = at(new THREE.Group(), 0, 0.2, 0.12); body.add(head);
      head.add(E(S(0.15), 0x9be05a, 'plant'));
      eyes = addEyes(head, { r: 0.05, x: 0.06, y: 0.03, z: 0.1, iris: 0x4a2a10, ...ANGRY });
      [-1, 1].forEach(s => { const a = at(E(C(0.008, 0.008, 0.18, 6), 0x3a5a20), s * 0.06, 0.18, 0); a.rotation.z = -s * 0.4; head.add(a); a.add(at(E(S(0.03), 0xff7aa0, 'gloss'), 0, 0.09, 0)); });
      anim = (t, sp) => segs.forEach((g, i) => { g.position.y = 0.12 + Math.max(0, Math.sin(t * 8 - i * 1.1)) * 0.05 * (0.4 + sp); });
      break;
    }
    case 'baobabling': case 'titan': {
      const big = kind === 'titan', k = big ? 3.2 : 1;
      body.scale.setScalar(k);
      const trunk = at(E(C(0.13, 0.19, 0.36, 18), 0xa0764e, 'wood'), 0, 0.26, 0); body.add(trunk);
      const head = at(new THREE.Group(), 0, 0.3, 0.16); body.add(head);
      if (big) glowEye(head, 0.04, 0.07, 0.04, 0.03, 0xd8ff6a); else eyes = addEyes(head, { r: 0.045, x: 0.06, y: 0.02, z: 0.02, iris: 0x2a5a10, ...ANGRY });
      head.add(at(sc(E(S(0.05), 0x5a2a1a, 'gloss'), 1, 0.5, 0.4), 0, -0.07, 0.03));
      const crown = new THREE.Group(); crown.position.y = 0.48; body.add(crown);
      for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; crown.add(at(sc(E(S(0.1), i % 2 ? 0x5cb848 : 0x7ad05a, 'plant'), 1, 0.7, 1), Math.cos(a) * 0.12, 0.02 + (i % 2) * 0.04, Math.sin(a) * 0.12)); }
      crown.add(at(E(S(0.12), 0x8ad866, 'plant'), 0, 0.09, 0));
      if (big) for (let i = 0; i < 4; i++) crown.add(at(E(S(0.04), 0xff7a9a, 'gloss'), Math.cos(i * 1.7) * 0.17, 0.08, Math.sin(i * 1.7) * 0.17));
      const arms = [-1, 1].map(s => { const a = at(E(CAP(0.035, 0.14, 8), 0x8a6040, 'wood'), s * 0.18, 0.3, 0); a.rotation.z = s * 1.0; body.add(a); a.add(at(E(S(0.05), 0x6cc050, 'plant'), 0, 0.1, 0)); return a; });
      const legs = [-1, 1].map(s => { const l = at(E(CAP(0.045, 0.06, 8), 0x8a6040, 'wood'), s * 0.08, 0.06, 0); body.add(l); return l; });
      anim = (t, sp, w) => { legs[0].position.y = 0.06 + Math.max(0, Math.sin(t * 9)) * 0.04 * sp; legs[1].position.y = 0.06 + Math.max(0, -Math.sin(t * 9)) * 0.04 * sp; arms.forEach((a, i) => a.rotation.z = (i ? 1 : -1) * (1.0 + w * 1.4 + Math.sin(t * 3 + i) * 0.1)); crown.rotation.y = Math.sin(t * 2) * 0.15; };
      break;
    }
    case 'rat': case 'ratking': {
      const big = kind === 'ratking'; body.scale.setScalar(big ? 3.4 : 1.7);
      body.add(sc(at(E(S(0.085), big ? 0x8a8494 : 0xa8a8b4, 'fur'), 0, 0.085, 0), 0.85, 0.8, 1.3));
      const head = at(new THREE.Group(), 0, 0.12, 0.09); body.add(head);
      head.add(sc(E(S(0.06), big ? 0x9a94a4 : 0xb8b8c4, 'fur'), 1, 0.95, 1.1));
      head.add(at(E(S(0.014), 0xf08090, 'gloss'), 0, -0.005, 0.068));
      [-1, 1].forEach(s => head.add(sc(at(E(S(0.035), 0xf0b8c0, 'skin'), s * 0.045, 0.05, -0.01), 1, 1, 0.35)));
      if (big) glowEye(head, 0.012, 0.025, 0.018, 0.05, 0xff4a4a); else eyes = addEyes(head, { r: 0.018, x: 0.025, y: 0.015, z: 0.045, iris: 0x8a1a1a, ...ANGRY, brow: null });
      const tail = at(E(C(0.004, 0.009, 0.22, 6), 0xf0b8c0, 'skin'), 0, 0.06, -0.18); tail.rotation.x = 1.2; body.add(tail);
      if (big) {
        const cr = at(new THREE.Group(), 0, 0.06, -0.005); head.add(cr);
        cr.add(E(C(0.04, 0.036, 0.03, 10, 1), 0xffc93c, 'metal'));
        for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2; const sp = at(E(new THREE.ConeGeometry(0.01, 0.03, 6), 0xffc93c, 'metal'), Math.cos(a) * 0.035, 0.028, Math.sin(a) * 0.035); cr.add(sp); cr.add(at(E(S(0.007), 0xe8324e, 'gloss'), Math.cos(a) * 0.04, 0.005, Math.sin(a) * 0.04)); }
        const cape = at(E(new THREE.ConeGeometry(0.1, 0.14, 16, 1, true), 0x7a2aa8, 'cloth', { side: THREE.DoubleSide }), 0, 0.09, -0.02); body.add(cape);
        const sceptre = at(E(C(0.004, 0.004, 0.18, 6), 0xffc93c, 'metal'), 0.07, 0.1, 0.06); body.add(sceptre); sceptre.add(at(E(S(0.016), 0xe8324e, 'gloss'), 0, 0.09, 0));
        extra.sceptre = sceptre;
      } else {
        const helm = at(E(new THREE.SphereGeometry(0.05, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), 0xc0c4d0, 'metal'), 0, 0.02, -0.005); head.add(helm);
        helm.add(at(E(new THREE.ConeGeometry(0.01, 0.04, 6), 0xe8324e, 'cloth'), 0, 0.06, 0));
        const spear = at(E(C(0.003, 0.003, 0.2, 5), 0x8a6040, 'wood'), 0.06, 0.1, 0.03); body.add(spear); spear.add(at(E(new THREE.ConeGeometry(0.008, 0.03, 6), 0xd0d4e0, 'metal'), 0, 0.11, 0));
      }
      anim = (t, sp) => { tail.rotation.z = Math.sin(t * 6) * 0.4; body.position.y = Math.abs(Math.sin(t * 14)) * 0.02 * sp; };
      break;
    }
    case 'wisp': case 'shade': {
      const big = kind === 'shade'; body.scale.setScalar(big ? 2.8 : 1);
      const col = big ? 0x2a1d4a : 0x8a6ae0;
      const blob = at(E(S(0.16), col, 'gloss', { emissive: big ? 0x2a0a5a : 0x6a3ad0, emissiveIntensity: big ? 0.6 : 1.2, transparent: true, opacity: 0.92 }), 0, 0.2, 0); body.add(blob);
      const tailG = new THREE.ConeGeometry(0.15, 0.32, 18, 1, true); tailG.rotateX(Math.PI); tailG.translate(0, -0.12, -0.02);
      const tl = at(E(tailG, col, 'gloss', { emissive: big ? 0x1a0a3a : 0x5a2ab0, emissiveIntensity: 1, transparent: true, opacity: 0.8, side: THREE.DoubleSide }), 0, 0.12, 0); body.add(tl);
      const head = at(new THREE.Group(), 0, 0.22, 0.12); body.add(head);
      glowEye(head, 0.032, 0.055, 0.02, 0.02, big ? 0xffd040 : 0xfff6c0);
      if (big) {
        const hood = at(E(new THREE.SphereGeometry(0.2, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.6), 0x1a1030, 'cloth', { side: THREE.DoubleSide }), 0, 0.22, -0.02); body.add(hood);
        [-1, 1].forEach(s => { const c = at(E(new THREE.ConeGeometry(0.03, 0.18, 8), 0x1a1030, 'cloth'), s * 0.2, 0.16, 0.05); c.rotation.z = s * 2.2; body.add(c); });
      }
      const g = glowSprite(big ? 0x8a5aff : 0xb89aff, big ? 0.8 : 0.9, 0.7); g.position.y = 0.2; body.add(g);
      anim = (t, sp, w) => { tl.rotation.z = Math.sin(t * 4) * 0.2; tl.scale.y = 1 + Math.sin(t * 6) * 0.1; blob.scale.setScalar(1 + w * 0.25); };
      break;
    }
    case 'coin': {
      const coins = [];
      for (let i = 0; i < 5; i++) { const c = at(E(C(0.16, 0.16, 0.07, 28), 0xffc93c, 'metal'), Math.sin(i * 2.1) * 0.02, 0.04 + i * 0.075, Math.cos(i * 2.1) * 0.02); body.add(c); coins.push(c); c.add(at(E(C(0.11, 0.11, 0.075, 24), 0xffb020, 'metal'), 0, 0, 0)); }
      const head = at(new THREE.Group(), 0, 0.3, 0.12); body.add(head);
      eyes = addEyes(head, { r: 0.045, x: 0.06, y: 0, z: 0.03, iris: 0x1a6a2a, ...ANGRY });
      const arms = [-1, 1].map(s => { const a = new THREE.Group(); a.position.set(s * 0.18, 0.24, 0); body.add(a); for (let i = 0; i < 3; i++) { const c = at(E(C(0.05, 0.05, 0.025, 16), 0xffd65a, 'metal'), 0, -i * 0.05, 0); c.rotation.z = Math.PI / 2; a.add(c); } return a; });
      anim = (t, sp, w) => { coins.forEach((c, i) => c.rotation.y = t * (i % 2 ? 1 : -1) * 0.8); arms.forEach((a, i) => a.rotation.x = Math.sin(t * 8 + i * 3) * 0.5 * sp - w * 2); };
      break;
    }
    case 'bat': {
      body.add(sc(at(E(S(0.09), 0x3a3a7a, 'fur'), 0, 0.1, 0), 1, 1, 0.9));
      const head = at(new THREE.Group(), 0, 0.13, 0.06); body.add(head);
      glowEye(head, 0.018, 0.03, 0.01, 0.025, 0xffe040);
      [-1, 1].forEach(s => { const e = at(E(new THREE.ConeGeometry(0.025, 0.07, 8), 0x3a3a7a, 'fur'), s * 0.04, 0.07, -0.02); head.add(e); });
      const wings = [-1, 1].map(s => { const w = new THREE.Group(); w.position.set(s * 0.06, 0.11, 0); body.add(w); const shape = new THREE.Shape(); shape.moveTo(0, 0); shape.lineTo(0.22, 0.08); shape.lineTo(0.18, -0.02); shape.lineTo(0.12, 0.0); shape.lineTo(0.08, -0.04); shape.lineTo(0, -0.03); const m = E(new THREE.ShapeGeometry(shape), 0x5a4aa8, 'cloth', { side: THREE.DoubleSide }); m.scale.x = s; m.rotation.x = Math.PI / 2; w.add(m); return w; });
      const digit = glyphSprite(String(Math.floor(Math.random() * 10)), '#ffe27a', 0.18); digit.position.set(0, 0.11, 0.1); body.add(digit);
      anim = t => wings.forEach((w, i) => w.rotation.z = (i ? -1 : 1) * Math.sin(t * 18) * 0.7);
      break;
    }
    case 'ledger': {
      body.scale.setScalar(2.6);
      const cols = [0x8a2a3a, 0x2a4a8a, 0x3a7a4a, 0x8a5a2a];
      const books = [];
      for (let i = 0; i < 4; i++) { const b = at(E(new THREE.BoxGeometry(0.34 - i * 0.03, 0.09, 0.26), cols[i], 'cloth'), 0, 0.05 + i * 0.095, 0); b.rotation.y = (i - 1.5) * 0.15; body.add(b); b.add(at(E(new THREE.BoxGeometry(0.31 - i * 0.03, 0.07, 0.02), 0xfff4dc), 0, 0, 0.125)); books.push(b); }
      const head = at(new THREE.Group(), 0, 0.33, 0.14); body.add(head);
      glowEye(head, 0.02, 0.05, 0, 0, 0xffd040);
      const arms = [-1, 1].map(s => { const a = at(E(C(0.035, 0.035, 0.22, 12), 0xfff0d0), s * 0.22, 0.22, 0); a.rotation.z = s * 0.6; body.add(a); return a; });
      const orbit = new THREE.Group(); orbit.position.y = 0.3; body.add(orbit);
      ['7', '$', '3', '%', '9'].forEach((d, i) => { const g = glyphSprite(d, '#ffe27a', 0.12); const a = i / 5 * Math.PI * 2; g.position.set(Math.cos(a) * 0.3, Math.sin(i) * 0.05, Math.sin(a) * 0.3); orbit.add(g); });
      anim = (t, sp, w) => { orbit.rotation.y = t * 1.5; books.forEach((b, i) => b.position.x = Math.sin(t * 2 + i) * 0.01); arms.forEach((a, i) => a.rotation.z = (i ? 1 : -1) * (0.6 + w * 1.6)); };
      break;
    }
    case 'wraith': {
      const cone = at(E(new THREE.ConeGeometry(0.18, 0.5, 20, 1, true), 0xe0b070, 'default', { transparent: true, opacity: 0.85, side: THREE.DoubleSide }), 0, 0.25, 0); cone.rotation.x = Math.PI; body.add(cone);
      const rings = [0, 1, 2].map(i => { const r = at(E(new THREE.TorusGeometry(0.12 + i * 0.03, 0.015, 6, 20), 0xf0c888), 0, 0.12 + i * 0.12, 0); r.rotation.x = Math.PI / 2; body.add(r); return r; });
      const head = at(new THREE.Group(), 0, 0.52, 0); body.add(head);
      head.add(E(S(0.13), 0xe8c080, 'default', { transparent: true, opacity: 0.9 }));
      glowEye(head, 0.026, 0.05, 0.01, 0.1, 0xff8a30);
      anim = (t, sp, w) => { rings.forEach((r, i) => { r.rotation.z = t * (3 + i); r.position.y = 0.12 + i * 0.12 + Math.sin(t * 4 + i) * 0.02; }); cone.rotation.y = t * 2; head.position.y = 0.52 + w * 0.08; };
      break;
    }
    case 'crawler': {
      const trunk = at(E(CAP(0.13, 0.2, 14), 0x4aa050, 'plant'), 0, 0.3, 0); body.add(trunk);
      for (let i = 0; i < 10; i++) { const a = i * 2.4, y = 0.18 + (i % 5) * 0.06; const sp = at(E(new THREE.ConeGeometry(0.01, 0.06, 4), 0xfff4c0), Math.cos(a) * 0.135, y, Math.sin(a) * 0.135); sp.rotation.z = -Math.cos(a) * 1.5; sp.rotation.x = Math.sin(a) * 1.5; body.add(sp); }
      const arms = [-1, 1].map(s => { const a = at(E(CAP(0.06, 0.1, 10), 0x52aa58, 'plant'), s * 0.18, 0.32, 0); a.rotation.z = s * 0.6; body.add(a); return a; });
      body.add(at(E(S(0.05), 0xff6a9a, 'gloss'), 0, 0.52, 0));
      const head = at(new THREE.Group(), 0, 0.36, 0.11); body.add(head);
      eyes = addEyes(head, { r: 0.04, x: 0.055, y: 0, z: 0.01, iris: 0x8a2a1a, ...ANGRY });
      const legs = [0, 1, 2, 3].map(i => { const l = at(E(CAP(0.025, 0.06, 6), 0x3a8040, 'plant'), (i % 2 ? 1 : -1) * 0.08, 0.05, (i < 2 ? 1 : -1) * 0.07); body.add(l); return l; });
      anim = (t, sp, w) => { legs.forEach((l, i) => l.rotation.x = Math.sin(t * 12 + i * 1.6) * 0.6 * sp); arms.forEach((a, i) => a.rotation.z = (i ? 1 : -1) * (0.6 + w * 1.2)); };
      break;
    }
    case 'serpent': {
      // head only; combat.js lays the body segments along the head's trail
      body.scale.setScalar(2.2);
      const head = at(new THREE.Group(), 0, 0.22, 0); body.add(head);
      head.add(sc(E(S(0.2), 0x2a1d4a, 'gloss', { emissive: 0x24104a, emissiveIntensity: 0.6 }), 1, 0.8, 1.3));
      glowEye(head, 0.035, 0.09, 0.07, 0.17, 0xff6aff);
      [-1, 1].forEach(s => { const h = at(E(new THREE.ConeGeometry(0.035, 0.18, 8), 0xc8b8ff, 'gloss'), s * 0.09, 0.15, -0.08); h.rotation.x = -0.7; h.rotation.z = -s * 0.3; head.add(h); });
      const jaw = at(sc(E(S(0.14), 0x3a2a5a, 'gloss'), 1, 0.4, 1.2), 0, -0.09, 0.04); head.add(jaw);
      const g = glowSprite(0xa060ff, 0.8, 0.6); g.position.set(0, 0.2, 0); body.add(g);
      const segs = [];
      for (let i = 0; i < 14; i++) {
        const r = 0.36 * (1 - i / 18);
        const m = new THREE.Mesh(S(r, 18, 12), mat(0x2a1d4a, 'gloss', { emissive: i % 2 ? 0x3a1a6a : 0x1a0a3a, emissiveIntensity: 0.7 })); m.castShadow = true; mats.push(m.material);
        if (i % 2 === 0) { const sp = at(new THREE.Mesh(new THREE.ConeGeometry(r * 0.35, r * 0.8, 6), mat(0xc8b8ff, 'gloss')), 0, r * 0.9, 0); m.add(sp); }
        segs.push(m);
      }
      extra.segs = segs;
      anim = (t, sp, w) => { jaw.position.y = -0.09 - w * 0.06 - Math.max(0, Math.sin(t * 2)) * 0.02; };
      break;
    }
  }
  return {
    root, body, mats, ...extra,
    update(dt, t, speed01 = 0, wind = 0) { eyes?.update(dt); anim(t, speed01, wind); }
  };
}

// a healing heart pickup
export function makeHeart(size = 1) {
  const g = new THREE.Group();
  const s = new THREE.Shape(); s.moveTo(0, -0.12); s.bezierCurveTo(-0.2, 0.02, -0.12, 0.16, 0, 0.07); s.bezierCurveTo(0.12, 0.16, 0.2, 0.02, 0, -0.12);
  const geo = new THREE.ExtrudeGeometry(s, { depth: 0.05, bevelEnabled: true, bevelSize: 0.025, bevelThickness: 0.025, bevelSegments: 3 }); geo.center();
  const m = new THREE.Mesh(geo, new THREE.MeshPhysicalMaterial({ color: 0xff4a6a, emissive: 0xff2a4a, emissiveIntensity: 0.6, roughness: 0.2, clearcoat: 1 }));
  m.scale.setScalar(size * 1.4); g.add(m); g.add(glowSprite(0xff8aa0, 0.8 * size, 0.6)); g.userData.spin = m; return g;
}
