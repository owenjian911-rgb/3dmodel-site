// Storybook-style procedural models. All built from primitives — original art
// inspired by the themes of the story (tiny planets, a rose, a fox, baobabs...).
import * as THREE from 'three';

// ---------- materials ----------
const gradData = new Uint8Array([110, 110, 110, 255, 185, 185, 185, 255, 255, 255, 255, 255]);
export const gradMap = new THREE.DataTexture(gradData, 3, 1, THREE.RGBAFormat);
gradMap.minFilter = gradMap.magFilter = THREE.NearestFilter; gradMap.needsUpdate = true;

const matCache = new Map();
export function toon(color, extra) {
  if (!extra) {
    if (!matCache.has(color)) matCache.set(color, new THREE.MeshToonMaterial({ color, gradientMap: gradMap }));
    return matCache.get(color);
  }
  return new THREE.MeshToonMaterial({ color, gradientMap: gradMap, ...extra });
}
export const INK = 0x3b2b22;
const outlineMat = new THREE.MeshBasicMaterial({ color: INK, side: THREE.BackSide });

export function M(geom, color, opt = {}) {
  const mesh = new THREE.Mesh(geom, opt.mat || toon(color));
  mesh.castShadow = opt.shadow !== false; mesh.receiveShadow = true;
  const ol = opt.outline === undefined ? 0.07 : opt.outline;
  if (ol) {
    const o = new THREE.Mesh(geom, outlineMat);
    o.scale.setScalar(1 + ol); o.castShadow = false; o.userData.outline = true;
    mesh.add(o);
  }
  return mesh;
}
const S = (r, w = 14, h = 10) => new THREE.SphereGeometry(r, w, h);
const C = (rt, rb, h, s = 12) => new THREE.CylinderGeometry(rt, rb, h, s);
const at = (obj, x, y, z) => { obj.position.set(x, y, z); return obj; };

// ---------- glow sprite texture ----------
let _glow;
export function glowTexture() {
  if (_glow) return _glow;
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,255,240,1)'); gr.addColorStop(0.25, 'rgba(255,236,170,.7)');
  gr.addColorStop(0.6, 'rgba(255,210,120,.18)'); gr.addColorStop(1, 'rgba(255,200,100,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  _glow = new THREE.CanvasTexture(c); _glow.colorSpace = THREE.SRGBColorSpace;
  return _glow;
}
export function glowSprite(color = 0xfff1b0, size = 1, opacity = 1) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending }));
  s.scale.setScalar(size); return s;
}
let _puff;
export function puffTexture() {
  if (_puff) return _puff;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,.9)'); gr.addColorStop(0.6, 'rgba(255,255,255,.4)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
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

// ---------- planet ----------
export function makePlanet({ radius, amp = 0.05, freq = 1.4, colors, detail = 24, seed = 0, stripes = 0 }) {
  const cA = new THREE.Color(colors[0]), cB = new THREE.Color(colors[1]), cC = new THREE.Color(colors[2] || colors[1]);
  const heightAt = d => radius * (1 + amp * (fbm(d.x * freq + seed, d.y * freq + seed, d.z * freq + seed) - 0.5) * 2);
  const geo = new THREE.IcosahedronGeometry(1, detail);
  const pos = geo.attributes.position, col = new Float32Array(pos.count * 3), v = new THREE.Vector3(), c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).normalize();
    const h = heightAt(v);
    const n = fbm(v.x * 3 + 9 + seed, v.y * 3, v.z * 3);
    c.copy(cA).lerp(cB, THREE.MathUtils.smoothstep(n, 0.35, 0.65));
    const n2 = noise3(v.x * 6 + seed, v.y * 6, v.z * 6);
    if (n2 > 0.72) c.lerp(cC, (n2 - 0.72) * 2.5);
    if (stripes) c.multiplyScalar(0.94 + 0.06 * Math.sin((h / radius - 1) * stripes));
    col.set([c.r, c.g, c.b], i * 3);
    v.multiplyScalar(h); pos.setXYZ(i, v.x, v.y, v.z);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: gradMap }));
  mesh.receiveShadow = true;
  const ol = new THREE.Mesh(new THREE.SphereGeometry(radius * (1 + amp * 0.6), 48, 32), outlineMat);
  ol.scale.setScalar(1.012); mesh.add(ol);
  return { mesh, radius, heightAt };
}

// place obj on planet surface along dir, facing yaw (radians around local up)
const _q = new THREE.Quaternion(), _up = new THREE.Vector3(0, 1, 0);
export function placeOn(planet, obj, dir, offset = 0, yaw = 0) {
  dir = dir.clone().normalize();
  obj.position.copy(dir).multiplyScalar(planet.heightAt(dir) + offset);
  obj.quaternion.setFromUnitVectors(_up, dir);
  obj.quaternion.multiply(_q.setFromAxisAngle(_up, yaw));
  return obj;
}
export function sph(lat, lon) { // degrees -> unit vector
  const la = THREE.MathUtils.degToRad(lat), lo = THREE.MathUtils.degToRad(lon);
  return new THREE.Vector3(Math.cos(la) * Math.sin(lo), Math.sin(la), Math.cos(la) * Math.cos(lo));
}

// ---------- star shape ----------
export function starGeo(r1 = 0.3, r2 = 0.13, depth = 0.06) {
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? r2 : r1, a = i / 10 * Math.PI * 2 + Math.PI / 2;
    i ? s.lineTo(Math.cos(a) * r, Math.sin(a) * r) : s.moveTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelSize: r1 * 0.12, bevelThickness: r1 * 0.12, bevelSegments: 1 });
  g.center(); return g;
}
export function makeStar(size = 1) {
  const g = new THREE.Group();
  const m = new THREE.Mesh(starGeo(0.3 * size, 0.13 * size), new THREE.MeshBasicMaterial({ color: 0xffe27a }));
  const o = new THREE.Mesh(m.geometry, outlineMat); o.scale.setScalar(1.12); m.add(o);
  g.add(m); g.add(glowSprite(0xffe9a0, 1.6 * size, 0.9));
  g.userData.spin = m; return g;
}

// ---------- the little prince ----------
export function makePrince() {
  const root = new THREE.Group();
  const body = new THREE.Group(); root.add(body);
  const GREEN = 0x5b9a6a, DGREEN = 0x467d55, SKIN = 0xf6dcc0, GOLD = 0xf2c84b;
  const legGeo = C(0.05, 0.045, 0.3, 8); legGeo.translate(0, -0.15, 0);
  const legs = [-1, 1].map(s => {
    const leg = at(M(legGeo, DGREEN), s * 0.075, 0.34, 0);
    const boot = at(M(S(0.065, 10, 8), 0x6b4a32), 0, -0.3, 0.025); boot.scale.set(0.9, 0.6, 1.3); leg.add(boot);
    body.add(leg); return leg;
  });
  const coat = at(M(C(0.11, 0.25, 0.48, 16), GREEN), 0, 0.53, 0); body.add(coat);
  // coat tails
  const tail = at(M(C(0.02, 0.17, 0.28, 10, 1), GREEN, { outline: 0.05 }), 0, 0.38, -0.1); tail.rotation.x = 0.35; tail.scale.z = 0.5; body.add(tail);
  const belt = at(M(new THREE.TorusGeometry(0.19, 0.022, 6, 18), 0x8a5a2b, { outline: 0.03 }), 0, 0.47, 0); belt.rotation.x = Math.PI / 2; body.add(belt);
  // buttons
  for (let i = 0; i < 3; i++) body.add(at(M(S(0.017, 6, 4), GOLD, { outline: 0 }), 0, 0.68 - i * 0.07, 0.16 + i * 0.022));
  // epaulette stars
  [-1, 1].forEach(s => { const st = at(new THREE.Mesh(starGeo(0.05, 0.022, 0.015), toon(GOLD)), s * 0.12, 0.77, 0); st.rotation.x = -Math.PI / 2; body.add(st); });
  // arms
  const armGeo = C(0.04, 0.05, 0.28, 8); armGeo.translate(0, -0.14, 0);
  const arms = [-1, 1].map(s => {
    const a = at(M(armGeo, GREEN), s * 0.15, 0.75, 0); a.rotation.z = s * 0.18;
    a.add(at(M(S(0.045, 8, 6), SKIN), 0, -0.3, 0)); body.add(a); return a;
  });
  const hand = new THREE.Object3D(); hand.position.set(0, -0.32, 0.02); arms[1].add(hand);
  // collar / scarf ring
  const collar = at(M(new THREE.TorusGeometry(0.1, 0.045, 8, 16), GOLD, { outline: 0.04 }), 0, 0.79, 0); collar.rotation.x = Math.PI / 2; body.add(collar);
  // head
  const head = at(new THREE.Group(), 0, 0.98, 0); body.add(head);
  head.add(M(S(0.2, 18, 14), SKIN));
  const hair = at(M(S(0.21, 16, 12), GOLD), 0, 0.04, -0.02); hair.scale.set(1, 0.85, 1); head.add(hair);
  for (let i = 0; i < 14; i++) {
    const a = i / 14 * Math.PI * 2, tilt = 0.6 + (i % 3) * 0.25;
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.2, 6), toon(GOLD));
    const dir = new THREE.Vector3(Math.sin(a) * Math.sin(tilt), Math.cos(tilt), Math.cos(a) * Math.sin(tilt) - 0.25).normalize();
    spike.position.copy(dir).multiplyScalar(0.19); spike.position.y += 0.04;
    spike.quaternion.setFromUnitVectors(_up, dir); spike.castShadow = true; head.add(spike);
  }
  [-1, 1].forEach(s => {
    head.add(at(new THREE.Mesh(S(0.022, 8, 6), toon(INK)), s * 0.07, -0.01, 0.18));
    const ch = at(new THREE.Mesh(S(0.03, 8, 6), toon(0xf2a0a0)), s * 0.11, -0.06, 0.15); ch.scale.z = 0.4; head.add(ch);
  });
  head.add(at(new THREE.Mesh(S(0.02, 6, 4), toon(0xf0c0a0)), 0, -0.04, 0.2));
  // fluttering scarf ribbon
  const N = 12, sGeo = new THREE.BufferGeometry(), sPos = new Float32Array((N + 1) * 2 * 3), idx = [];
  for (let i = 0; i < N; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  sGeo.setIndex(idx); sGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3));
  const scarf = new THREE.Mesh(sGeo, toon(GOLD, { side: THREE.DoubleSide })); scarf.castShadow = true; scarf.frustumCulled = false;
  body.add(scarf);

  let phase = 0, time = 0;
  function update(dt, speed01, extra = {}) {
    time += dt; phase += dt * (4 + 8 * speed01);
    const sw = Math.sin(phase) * 0.7 * speed01;
    legs[0].rotation.x = sw; legs[1].rotation.x = -sw;
    if (!extra.holding) { arms[0].rotation.x = -sw * 0.8; arms[1].rotation.x = sw * 0.8; }
    else { arms[1].rotation.x = -2.6; arms[0].rotation.x = -sw * 0.8; }
    if (extra.reach) { arms[1].rotation.x = -1.2; arms[0].rotation.x = -1.2; }
    body.position.y = Math.abs(Math.sin(phase)) * 0.04 * speed01 + Math.sin(time * 2) * 0.006;
    head.rotation.z = Math.sin(time * 1.3) * 0.04;
    // scarf
    const len = 0.35 + 0.45 * speed01 + (extra.wind || 0);
    for (let i = 0; i <= N; i++) {
      const t = i / N, wav = Math.sin(time * (7 + 6 * speed01) - i * 0.8) * 0.06 * t * (0.4 + speed01 + (extra.wind || 0));
      const x = 0.06 + wav * 0.6, y = 0.8 - t * (0.32 * (1 - Math.min(1, speed01 + (extra.wind || 0))) + 0.05) + wav, z = -0.1 - t * len;
      const w = 0.055 * (1 - t * 0.3);
      sPos.set([x, y + w, z, x, y - w, z], i * 6);
    }
    sGeo.attributes.position.needsUpdate = true; sGeo.computeVertexNormals();
  }
  update(0, 0);
  return { root, update, hand, head };
}

// ---------- generic adult ----------
export function makePerson({ coat = 0x6a5acd, robe = false, skin = 0xf3d2b5, hair = 0x6b5040, scale = 1, hat, beard, bald } = {}) {
  const root = new THREE.Group(), body = new THREE.Group(); root.add(body); body.scale.setScalar(scale);
  if (robe) body.add(at(M(C(0.18, 0.45, 0.85, 18), coat), 0, 0.43, 0));
  else {
    [-1, 1].forEach(s => body.add(at(M(C(0.06, 0.06, 0.4, 8), 0x40404a), s * 0.09, 0.2, 0)));
    body.add(at(M(C(0.17, 0.24, 0.55, 14), coat), 0, 0.65, 0));
  }
  const armY = robe ? 0.75 : 0.85;
  const armGeo = C(0.045, 0.055, 0.36, 8); armGeo.translate(0, -0.18, 0);
  const arms = [-1, 1].map(s => {
    const a = at(M(armGeo, coat), s * 0.21, armY, 0); a.rotation.z = s * 0.25;
    a.add(at(M(S(0.05, 8, 6), skin), 0, -0.38, 0)); body.add(a); return a;
  });
  const head = at(new THREE.Group(), 0, armY + 0.25, 0); body.add(head);
  head.add(M(S(0.19, 16, 12), skin));
  head.add(at(M(S(0.04, 8, 6), skin), 0, -0.02, 0.19)); // nose
  [-1, 1].forEach(s => head.add(at(new THREE.Mesh(S(0.02, 6, 4), toon(INK)), s * 0.07, 0.03, 0.17)));
  if (bald) [-1, 1].forEach(s => { const h = at(M(S(0.08, 8, 6), hair), s * 0.16, 0.0, -0.04); h.scale.set(0.5, 0.9, 1.1); head.add(h); });
  else if (hair !== null) { const h = at(M(S(0.2, 14, 10), hair), 0, 0.05, -0.03); h.scale.set(1, 0.8, 1); head.add(h); }
  if (beard) { const b = at(M(new THREE.ConeGeometry(0.15, 0.45, 12), beard), 0, -0.3, 0.07); b.rotation.x = Math.PI + 0.15; head.add(b); }
  if (hat) hat(head);
  let t = Math.random() * 10;
  function update(dt, speed01 = 0) {
    t += dt; body.position.y = Math.sin(t * 2) * 0.008;
    head.rotation.y = Math.sin(t * 0.6) * 0.25; arms[0].rotation.x = Math.sin(t * 1.4) * 0.08;
  }
  return { root, body, head, arms, update };
}

const MD_capeMat = new THREE.MeshToonMaterial({ color: 0x6a3f98, gradientMap: gradMap, side: THREE.DoubleSide });
export function makeKing() {
  const p = makePerson({ coat: 0x7b4fa8, robe: true, beard: 0xf4f0e8, hair: 0xe8e4dc, scale: 1.05, hat: head => {
    const crown = at(M(C(0.13, 0.12, 0.1, 12), 0xf2c84b), 0, 0.2, 0); head.add(crown);
    for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; const sp = at(M(new THREE.ConeGeometry(0.03, 0.09, 5), 0xf2c84b, { outline: 0.04 }), Math.sin(a) * 0.12, 0.08, Math.cos(a) * 0.12); crown.add(sp); }
  } });
  // ermine collar & hem
  const erm = at(M(new THREE.TorusGeometry(0.2, 0.07, 8, 18), 0xfbf8f0), 0, 0.83, 0); erm.rotation.x = Math.PI / 2; erm.scale.z = 0.7; p.body.add(erm);
  const hem = at(M(new THREE.TorusGeometry(0.44, 0.05, 8, 24), 0xfbf8f0), 0, 0.03, 0); hem.rotation.x = Math.PI / 2; p.body.add(hem);
  for (let i = 0; i < 14; i++) { const a = i / 14 * Math.PI * 2; p.body.add(at(new THREE.Mesh(S(0.015, 6, 4), toon(INK)), Math.sin(a) * 0.44, 0.07, Math.cos(a) * 0.44)); }
  // the vast royal train spread on the ground
  const cape = at(M(new THREE.ConeGeometry(0.5, 0.9, 16, 1, true, Math.PI * 0.6, Math.PI * 0.8), 0x7b4fa8, { outline: 0.03 }), 0, 0.42, -0.06); cape.material = MD_capeMat; p.body.add(cape);
  const scepter = at(M(C(0.015, 0.015, 0.6, 6), 0xf2c84b, { outline: 0.05 }), 0, -0.3, 0.05); p.arms[1].add(scepter);
  scepter.add(at(new THREE.Mesh(starGeo(0.06, 0.03, 0.02), toon(0xf2c84b)), 0, 0.32, 0));
  return p;
}
export function makeLamplighter() {
  return makePerson({ coat: 0x3f5f8a, hair: 0x4a3a30, hat: head => {
    head.add(at(M(C(0.17, 0.19, 0.12, 14), 0x2c3f5c), 0, 0.17, 0));
    const brim = at(M(C(0.22, 0.22, 0.02, 14), 0x2c3f5c, { outline: 0.04 }), 0.0, 0.11, 0.06); brim.scale.x = 0.9; head.add(brim);
    const mus = at(M(S(0.07, 8, 6), 0x4a3a30, { outline: 0.05 }), 0, -0.07, 0.17); mus.scale.set(1.6, 0.5, 0.6); head.add(mus);
  } });
}
export function makeBusinessman() {
  const p = makePerson({ coat: 0x3c3c48, bald: true, hair: 0x6b6b6b, skin: 0xf0cdb0 });
  const tie = at(M(new THREE.ConeGeometry(0.035, 0.22, 4), 0xc0392b, { outline: 0.05 }), 0, 0.8, 0.2); tie.rotation.x = Math.PI + 0.25; p.body.add(tie);
  [-1, 1].forEach(s => { const g = at(new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.008, 6, 14), toon(INK)), s * 0.07, 1.13, 0.18); p.body.add(g); });
  return p;
}
export function makePilot() {
  const p = makePerson({ coat: 0x8a5a3a, hair: 0x5a4030, hat: head => {
    const cap = at(M(new THREE.SphereGeometry(0.205, 14, 10, 0, Math.PI * 2, 0, Math.PI / 1.8), 0x6b4226), 0, 0.02, 0); head.add(cap);
    [-1, 1].forEach(s => { const g = at(M(C(0.045, 0.045, 0.03, 10), 0x9ad0e0, { outline: 0.1 }), s * 0.07, 0.12, 0.16); g.rotation.x = Math.PI / 2 - 0.4; head.add(g); });
  } });
  const sc = at(M(new THREE.TorusGeometry(0.15, 0.05, 8, 14), 0xf4f0e0), 0, 0.98, 0); sc.rotation.x = Math.PI / 2; p.body.add(sc);
  return p;
}

// ---------- the rose ----------
export function makeRose() {
  const root = new THREE.Group(), flower = new THREE.Group(); root.add(flower);
  const stem = at(M(C(0.018, 0.022, 0.5, 6), 0x3f7a40, { outline: 0.15 }), 0, 0.25, 0); flower.add(stem);
  [-1, 1].forEach((s, i) => { const l = at(M(S(0.06, 8, 6), 0x4f9a4a), s * 0.06, 0.18 + i * 0.1, 0); l.scale.set(1.4, 0.3, 0.7); l.rotation.z = -s * 0.5; flower.add(l); });
  for (let i = 0; i < 4; i++) { const th = at(new THREE.Mesh(new THREE.ConeGeometry(0.012, 0.05, 4), toon(0x2f5a30)), Math.sin(i * 1.7) * 0.022, 0.08 + i * 0.08, Math.cos(i * 1.7) * 0.022); th.rotation.z = (i % 2 ? 1 : -1) * 1.2; flower.add(th); }
  const bloom = at(new THREE.Group(), 0, 0.53, 0); flower.add(bloom);
  bloom.add(M(S(0.06, 10, 8), 0xb8323f));
  const pg = S(0.07, 10, 8);
  [[5, 0.05, 0.35, 0xd9485b], [6, 0.08, 0.8, 0xe0566a], [7, 0.1, 1.2, 0xc93c50]].forEach(([n, r, tilt, col], layer) => {
    for (let i = 0; i < n; i++) {
      const a = i / n * Math.PI * 2 + layer;
      const pt = new THREE.Mesh(pg, toon(col)); pt.castShadow = true;
      pt.scale.set(0.9, 1.25, 0.4); pt.position.set(Math.sin(a) * r * 0.6, 0.02 - layer * 0.015, Math.cos(a) * r * 0.6);
      pt.rotation.set(0, a, 0); pt.rotateX(tilt); bloom.add(pt);
    }
  });
  const glass = new THREE.MeshPhysicalMaterial({ color: 0xe6f4ff, transparent: true, opacity: 0.22, roughness: 0.05, metalness: 0, clearcoat: 1, depthWrite: false, side: THREE.DoubleSide });
  const dome = new THREE.Group();
  dome.add(at(new THREE.Mesh(new THREE.SphereGeometry(0.34, 24, 14, 0, Math.PI * 2, 0, Math.PI / 2), glass), 0, 0.42, 0));
  dome.add(at(new THREE.Mesh(C(0.34, 0.34, 0.42, 24, 1).clone(), glass), 0, 0.21, 0));
  dome.add(at(M(S(0.045, 10, 8), 0xdfe8ef), 0, 0.78, 0));
  const ring = at(M(new THREE.TorusGeometry(0.34, 0.025, 6, 24), 0xc9b48a, { outline: 0.03 }), 0, 0.01, 0); ring.rotation.x = Math.PI / 2; dome.add(ring);
  dome.visible = false; root.add(dome);
  let t = 0;
  function update(dt) { t += dt; flower.rotation.z = Math.sin(t * 1.1) * 0.06; flower.rotation.x = Math.sin(t * 0.8) * 0.04; bloom.scale.setScalar(1 + Math.sin(t * 2) * 0.03); }
  return { root, dome, update, bloom };
}

// ---------- volcano ----------
export function makeVolcano(active = true, size = 1) {
  const root = new THREE.Group();
  const pts = [[0.7, 0], [0.62, 0.12], [0.45, 0.35], [0.3, 0.55], [0.24, 0.6], [0.2, 0.55], [0.14, 0.45]].map(([x, y]) => new THREE.Vector2(x * size, y * size));
  root.add(M(new THREE.LatheGeometry(pts, 18), active ? 0x8b6a55 : 0x7a7068, { outline: 0.03 }));
  const glowMat = new THREE.MeshBasicMaterial({ color: active ? 0xff8a3d : 0x3a2f2a });
  const crater = at(new THREE.Mesh(new THREE.CircleGeometry(0.15 * size, 14), glowMat), 0, 0.47 * size, 0); crater.rotation.x = -Math.PI / 2; root.add(crater);
  const puffs = [], pm = new THREE.SpriteMaterial({ map: puffTexture(), color: 0xd8d0c8, transparent: true, depthWrite: false });
  for (let i = 0; i < 9; i++) { const s = new THREE.Sprite(pm.clone()); s.userData.t = i / 9; root.add(s); puffs.push(s); }
  const v = { root, active, dirty: active, size, crater, clean() { v.dirty = false; glowMat.color.set(0xff6a2d); v.cleanT = 0; },
    update(dt) {
      if (v.cleanT !== undefined) { v.cleanT += dt; if (v.cleanT > 1.5) glowMat.color.set(v.active ? 0xffb066 : 0x3a2f2a); }
      puffs.forEach(p => {
        p.userData.t = (p.userData.t + dt * 0.25) % 1; const t = p.userData.t;
        const show = v.active || v.dirty;
        p.visible = show;
        p.position.set(Math.sin(t * 9 + p.id) * 0.08 * size, (0.5 + t * 1.3) * size, Math.cos(t * 7) * 0.05 * size);
        p.scale.setScalar((0.15 + t * 0.45) * size * (v.dirty ? 1.3 : 0.6));
        p.material.opacity = (1 - t) * (v.dirty ? 0.75 : 0.35);
        p.material.color.set(v.dirty ? 0x8a8078 : 0xe8e0d8);
      });
    } };
  return v;
}

// ---------- baobab sprout ----------
export function makeSprout() {
  const root = new THREE.Group(), g = new THREE.Group(); root.add(g);
  g.add(at(M(C(0.025, 0.04, 0.25, 6), 0x6b8f3a, { outline: 0.12 }), 0, 0.12, 0));
  for (let i = 0; i < 3; i++) {
    const l = new THREE.Mesh(S(0.07, 8, 6), toon(0x7fb24a)); l.castShadow = true;
    l.scale.set(1.3, 0.25, 0.6); const a = i / 3 * Math.PI * 2;
    l.position.set(Math.sin(a) * 0.08, 0.25, Math.cos(a) * 0.08); l.rotation.y = a + Math.PI / 2; l.rotation.z = 0.4; g.add(l);
  }
  return { root, g };
}
export function makeBaobab(scale = 1) {
  const root = new THREE.Group();
  const trunk = at(M(C(0.25, 0.45, 1.4, 12), 0x9a7a5a), 0, 0.7, 0); root.add(trunk);
  for (let i = 0; i < 5; i++) {
    const a = i / 5 * Math.PI * 2, br = at(M(C(0.06, 0.12, 0.8, 8), 0x9a7a5a, { outline: 0.05 }), Math.sin(a) * 0.3, 1.6, Math.cos(a) * 0.3);
    br.rotation.set(Math.cos(a) * 0.7, 0, -Math.sin(a) * 0.7); root.add(br);
    const leaf = at(M(S(0.4, 10, 8), 0x5f8f3e), Math.sin(a) * 0.7, 2.0, Math.cos(a) * 0.7); leaf.scale.y = 0.6; root.add(leaf);
  }
  root.scale.setScalar(scale); return root;
}

// ---------- birds ----------
export function makeBird(color = 0xf4f0e8) {
  const root = new THREE.Group();
  const b = M(S(0.08, 10, 8), color, { outline: 0.1 }); b.scale.set(0.8, 0.7, 1.5); root.add(b);
  const head = at(M(S(0.05, 8, 6), color, { outline: 0.1 }), 0, 0.04, 0.12); root.add(head);
  const beak = at(new THREE.Mesh(new THREE.ConeGeometry(0.015, 0.05, 4), toon(0xe8a030)), 0, 0, 0.05); beak.rotation.x = Math.PI / 2; head.add(beak);
  const wg = new THREE.BufferGeometry();
  wg.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.07, 0, 0, -0.07, 0.3, 0, -0.03], 3)); wg.computeVertexNormals();
  const wm = toon(color, { side: THREE.DoubleSide });
  const wings = [-1, 1].map(s => { const w = new THREE.Mesh(wg, wm); w.scale.x = s; root.add(w); return w; });
  let t = Math.random() * 10;
  function update(dt, rate = 10) { t += dt * rate; const a = Math.sin(t) * 0.8; wings[0].rotation.z = -a; wings[1].rotation.z = a; }
  return { root, update };
}

// ---------- fox ----------
export function makeFox() {
  const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  const OR = 0xe07b39, WH = 0xfbf3e6, DK = 0x4a2e22;
  const torso = at(M(S(0.2, 14, 10), OR), 0, 0.3, 0); torso.scale.set(0.75, 0.75, 1.35); body.add(torso);
  const chest = at(M(S(0.12, 10, 8), WH, { outline: 0.04 }), 0, 0.3, 0.17); chest.scale.set(0.9, 1.1, 0.8); body.add(chest);
  const legs = [[-1, 1], [1, 1], [-1, -1], [1, -1]].map(([sx, sz]) => {
    const g = C(0.03, 0.025, 0.24, 6); g.translate(0, -0.12, 0);
    const l = at(M(g, DK, { outline: 0.1 }), sx * 0.08, 0.24, sz * 0.15); body.add(l); return l;
  });
  const head = at(new THREE.Group(), 0, 0.48, 0.26); body.add(head);
  const hd = M(S(0.13, 12, 10), OR); hd.scale.set(1.05, 0.95, 1); head.add(hd);
  const snout = at(M(new THREE.ConeGeometry(0.07, 0.17, 10), WH, { outline: 0.05 }), 0, -0.03, 0.15); snout.rotation.x = Math.PI / 2; head.add(snout);
  head.add(at(new THREE.Mesh(S(0.022, 6, 4), toon(INK)), 0, -0.03, 0.24));
  [-1, 1].forEach(s => {
    const ear = at(M(new THREE.ConeGeometry(0.06, 0.2, 4), OR, { outline: 0.06 }), s * 0.08, 0.15, -0.01); ear.rotation.z = -s * 0.25; head.add(ear);
    ear.add(at(new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.06, 4), toon(DK)), 0, 0.08, 0));
    head.add(at(new THREE.Mesh(S(0.018, 6, 4), toon(INK)), s * 0.055, 0.02, 0.115));
  });
  const tail = at(new THREE.Group(), 0, 0.33, -0.25); body.add(tail);
  const tm = at(M(S(0.1, 10, 8), OR), 0, 0.04, -0.2); tm.scale.set(0.9, 0.9, 2.4); tail.add(tm);
  tail.add(at(M(S(0.07, 8, 6), WH, { outline: 0.05 }), 0, 0.06, -0.43));
  tail.rotation.x = 0.4;
  let t = 0, phase = 0;
  function update(dt, speed01 = 0, sitting = false) {
    t += dt; phase += dt * (3 + 12 * speed01);
    const sw = Math.sin(phase) * 0.6 * speed01;
    legs[0].rotation.x = sw; legs[3].rotation.x = sw; legs[1].rotation.x = -sw; legs[2].rotation.x = -sw;
    tail.rotation.y = Math.sin(t * (sitting ? 2 : 5)) * 0.4;
    body.rotation.x = THREE.MathUtils.lerp(body.rotation.x, sitting ? -0.35 : 0, dt * 4);
    head.rotation.x = sitting ? 0.3 : 0; head.rotation.y = Math.sin(t * 0.7) * 0.3;
    body.position.y = Math.abs(Math.sin(phase)) * 0.04 * speed01;
  }
  return { root, update, head };
}

export function makeRat() {
  const root = new THREE.Group();
  const b = at(M(S(0.08, 10, 8), 0x9a9aa2, { outline: 0.08 }), 0, 0.07, 0); b.scale.set(0.8, 0.7, 1.5); root.add(b);
  [-1, 1].forEach(s => root.add(at(M(S(0.03, 6, 4), 0xd8a8b0, { outline: 0.08 }), s * 0.04, 0.14, 0.08)));
  const tail = at(M(C(0.006, 0.012, 0.25, 4), 0xd8a8b0, { outline: 0 }), 0, 0.06, -0.22); tail.rotation.x = 1.3; root.add(tail);
  return { root };
}

export function makeSnake() {
  const root = new THREE.Group();
  const pts = [];
  for (let i = 0; i <= 60; i++) { const t = i / 60, a = t * Math.PI * 5, r = 0.22 - t * 0.12; pts.push(new THREE.Vector3(Math.cos(a) * r, 0.04 + t * 0.12 + (t > 0.85 ? (t - 0.85) * 3 : 0), Math.sin(a) * r)); }
  const geo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 120, 0.035, 8);
  root.add(M(geo, 0xe8c547, { outline: 0.0 }));
  const head = at(M(S(0.05, 10, 8), 0xe8c547, { outline: 0.1 }), pts[60].x, pts[60].y + 0.02, pts[60].z); head.scale.set(1, 0.7, 1.4); root.add(head);
  return { root, head };
}

// ---------- props ----------
export function makeChair() {
  const g = new THREE.Group(), W = 0xb07a4a;
  g.add(at(M(new THREE.BoxGeometry(0.34, 0.04, 0.32), W), 0, 0.26, 0));
  g.add(at(M(new THREE.BoxGeometry(0.34, 0.34, 0.04), W), 0, 0.45, -0.15));
  [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([x, z]) => g.add(at(M(new THREE.BoxGeometry(0.035, 0.26, 0.035), W, { outline: 0.1 }), x * 0.15, 0.13, z * 0.14)));
  return g;
}
export function makeWateringCan() {
  const g = new THREE.Group();
  g.add(at(M(C(0.09, 0.1, 0.16, 12), 0x8fb8c8), 0, 0.08, 0));
  const sp = at(M(C(0.012, 0.022, 0.2, 6), 0x8fb8c8, { outline: 0.1 }), 0, 0.12, 0.12); sp.rotation.x = 0.9; g.add(sp);
  const h = at(M(new THREE.TorusGeometry(0.06, 0.012, 6, 12, Math.PI), 0x8fb8c8, { outline: 0.1 }), 0, 0.16, -0.02); h.rotation.y = Math.PI / 2; g.add(h);
  return g;
}
export function makeFlag(color = 0xe8e0d0) {
  const g = new THREE.Group();
  g.add(at(M(C(0.015, 0.015, 0.9, 6), 0x8a6a4a, { outline: 0.1 }), 0, 0.45, 0));
  const cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.Float32BufferAttribute([0, 0.88, 0, 0, 0.62, 0, 0.36, 0.75, 0], 3)); cg.computeVertexNormals();
  const mat = toon(color, { side: THREE.DoubleSide }), cloth = new THREE.Mesh(cg, mat); cloth.castShadow = true; g.add(cloth);
  g.add(at(M(S(0.03, 8, 6), 0xf2c84b, { outline: 0.1 }), 0, 0.92, 0));
  return { root: g, cloth, mat };
}
export function makeThrone() {
  const g = new THREE.Group(), GOLD = 0xd9a93a, RED = 0xb03040;
  g.add(at(M(new THREE.BoxGeometry(0.6, 0.35, 0.5), GOLD), 0, 0.17, 0));
  g.add(at(M(new THREE.BoxGeometry(0.5, 0.08, 0.42), RED), 0, 0.39, 0.02));
  g.add(at(M(new THREE.BoxGeometry(0.6, 0.9, 0.1), GOLD), 0, 0.6, -0.22));
  g.add(at(M(new THREE.BoxGeometry(0.46, 0.7, 0.04), RED), 0, 0.62, -0.16));
  [-1, 1].forEach(s => g.add(at(M(S(0.06, 8, 6), GOLD), s * 0.27, 1.08, -0.22)));
  return g;
}
export function makeLampPost() {
  const g = new THREE.Group();
  g.add(at(M(C(0.08, 0.12, 0.12, 10), 0x3a3a44), 0, 0.06, 0));
  g.add(at(M(C(0.025, 0.035, 1.6, 8), 0x3a3a44, { outline: 0.1 }), 0, 0.8, 0));
  const lampMat = new THREE.MeshBasicMaterial({ color: 0x55504a });
  const lamp = at(new THREE.Mesh(C(0.08, 0.12, 0.2, 6), lampMat), 0, 1.7, 0); g.add(lamp);
  const lo = new THREE.Mesh(lamp.geometry, outlineMat); lo.scale.setScalar(1.1); lamp.add(lo);
  g.add(at(M(new THREE.ConeGeometry(0.16, 0.12, 6), 0x3a3a44, { outline: 0.06 }), 0, 1.86, 0));
  const light = at(new THREE.PointLight(0xffc870, 0, 6, 1.5), 0, 1.7, 0); g.add(light);
  const halo = at(glowSprite(0xffc060, 1.6, 0), 0, 1.7, 0); g.add(halo);
  const lp = { root: g, on: false, set(on) { lp.on = on; lampMat.color.set(on ? 0xffe39a : 0x55504a); light.intensity = on ? 3 : 0; halo.material.opacity = on ? 0.9 : 0; } };
  return lp;
}
export function makeDesk() {
  const g = new THREE.Group(), W = 0x6b4a32;
  g.add(at(M(new THREE.BoxGeometry(0.9, 0.05, 0.5), W), 0, 0.55, 0));
  [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([x, z]) => g.add(at(M(new THREE.BoxGeometry(0.05, 0.55, 0.05), W, { outline: 0.1 }), x * 0.4, 0.27, z * 0.2)));
  for (let i = 0; i < 4; i++) { const p = at(M(new THREE.BoxGeometry(0.22, 0.03, 0.28), 0xf4ecd8, { outline: 0.05 }), -0.25 + Math.sin(i) * 0.02, 0.6 + i * 0.035, 0.02); p.rotation.y = i * 0.15; g.add(p); }
  const book = at(M(new THREE.BoxGeometry(0.28, 0.04, 0.2), 0x2c4a6b, { outline: 0.05 }), 0.18, 0.6, 0.04); g.add(book);
  return g;
}
export function makePlane() {
  const g = new THREE.Group(), CR = 0xece2c8, RD = 0xb8463a;
  const fus = at(M(C(0.22, 0.12, 1.6, 14), CR), 0, 0.3, 0); fus.rotation.x = Math.PI / 2; g.add(fus);
  const nose = at(M(C(0.2, 0.23, 0.15, 14), RD), 0, 0.3, 0.86); nose.rotation.x = Math.PI / 2; g.add(nose);
  const wing = at(M(new THREE.BoxGeometry(2.4, 0.05, 0.42), CR), 0, 0.22, 0.25); wing.rotation.z = 0.12; g.add(wing);
  const wing2 = at(M(new THREE.BoxGeometry(2.0, 0.05, 0.38), RD), 0, 0.72, 0.28); g.add(wing2);
  [-0.7, 0.7].forEach(x => { const s = at(M(C(0.015, 0.015, 0.5, 4), 0x6b4a32, { outline: 0.1 }), x, 0.47, 0.28); s.rotation.z = x > 0 ? 0.1 : -0.1; g.add(s); });
  g.add(at(M(new THREE.BoxGeometry(0.7, 0.04, 0.25), CR), 0, 0.35, -0.75));
  g.add(at(M(new THREE.BoxGeometry(0.04, 0.35, 0.28), RD), 0, 0.5, -0.75));
  const prop = at(new THREE.Group(), 0, 0.3, 0.95); g.add(prop);
  [0, Math.PI / 2].forEach(r => { const b = M(new THREE.BoxGeometry(0.06, 0.7, 0.03), 0x6b4a32, { outline: 0.06 }); b.rotation.z = r + 0.4; prop.add(b); });
  // toolbox and drawings
  g.add(at(M(new THREE.BoxGeometry(0.25, 0.14, 0.15), RD), 0.7, 0.07, 0.8));
  g.rotation.z = 0.15; g.rotation.x = -0.06;
  return { root: g, prop };
}
export function makeAppleTree() {
  const g = new THREE.Group();
  g.add(at(M(C(0.08, 0.13, 1.1, 8), 0x7a5a3a), 0, 0.55, 0));
  [[0, 1.4, 0, 0.6], [0.35, 1.2, 0.1, 0.42], [-0.35, 1.25, -0.05, 0.45], [0, 1.25, 0.35, 0.4]].forEach(([x, y, z, r]) => g.add(at(M(S(r, 12, 10), 0x6aa04a), x, y, z)));
  for (let i = 0; i < 10; i++) { const a = i * 2.4, r = 0.55; g.add(at(M(S(0.05, 8, 6), 0xd23c3c, { outline: 0.1 }), Math.sin(a) * r, 1.15 + (i % 3) * 0.15, Math.cos(a) * r)); }
  return g;
}
export function makeWell() {
  const g = new THREE.Group(), ST = 0xc9b9a0;
  const ring = M(new THREE.CylinderGeometry(0.5, 0.55, 0.5, 18, 1, true), ST); ring.position.y = 0.25; ring.material = toon(ST, { side: THREE.DoubleSide }); g.add(ring);
  const rim = at(M(new THREE.TorusGeometry(0.5, 0.07, 8, 20), 0xb4a488), 0, 0.5, 0); rim.rotation.x = Math.PI / 2; g.add(rim);
  const water = at(new THREE.Mesh(new THREE.CircleGeometry(0.48, 20), new THREE.MeshBasicMaterial({ color: 0x3a6a9a })), 0, 0.15, 0); water.rotation.x = -Math.PI / 2; g.add(water);
  [-1, 1].forEach(s => g.add(at(M(new THREE.BoxGeometry(0.07, 1.1, 0.07), 0x7a5a3a, { outline: 0.08 }), s * 0.5, 0.75, 0)));
  const bar = at(M(C(0.03, 0.03, 1.1, 6), 0x7a5a3a, { outline: 0.08 }), 0, 1.22, 0); bar.rotation.z = Math.PI / 2; g.add(bar);
  const pul = at(M(new THREE.TorusGeometry(0.09, 0.025, 6, 12), 0x8a8a8a, { outline: 0.06 }), 0, 1.15, 0); g.add(pul);
  g.add(at(M(C(0.005, 0.005, 0.55, 3), 0xd8c8a0, { outline: 0 }), 0.09, 0.9, 0));
  const bucket = at(M(C(0.1, 0.08, 0.14, 10), 0x8a6a4a), 0.09, 0.6, 0); g.add(bucket);
  return { root: g, water, bucket };
}
export function makeCactus() {
  const g = new THREE.Group(), GR = 0x5e8f52;
  g.add(at(M(C(0.1, 0.12, 0.8, 10), GR), 0, 0.4, 0));
  g.add(at(M(S(0.1, 10, 6), GR), 0, 0.8, 0));
  [-1, 1].forEach(s => { const a = at(M(C(0.06, 0.06, 0.3, 8), GR), s * 0.18, 0.55 + s * 0.05, 0); g.add(a); const b = at(M(C(0.06, 0.06, 0.16, 8), GR), s * 0.12, 0.45 + s * 0.05, 0); b.rotation.z = Math.PI / 2; g.add(b); });
  return g;
}
export function makeRock(s = 1, color = 0x9a8a7a) {
  const geo = new THREE.DodecahedronGeometry(0.2 * s, 0); const m = M(geo, color, { outline: 0.05 }); m.scale.set(1, 0.6, 0.8); m.rotation.y = Math.random() * 6; return m;
}
export function makeBox() {
  const g = new THREE.Group();
  g.add(at(M(new THREE.BoxGeometry(0.3, 0.2, 0.22), 0xd8b880), 0, 0.1, 0));
  [-0.07, 0, 0.07].forEach(x => g.add(at(new THREE.Mesh(S(0.012, 6, 4), toon(INK)), x, 0.13, 0.112)));
  return g;
}
