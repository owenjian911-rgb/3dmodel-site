// Realistic human characters: natural child / adult proportions, layered heads with real-looking
// eyes (textured iris, wet sclera, blinking lids), skin with subsurface-like sheen, and soft
// shell-fur hair. All original designs.
import * as THREE from 'three';
import { mat, starGeo } from './models.js';
import { furMesh, mix, rgb, vnoise } from './fur.js';

const at = (o, x, y, z) => { o.position.set(x, y, z); return o; };
const sc = (o, x, y, z) => { o.scale.set(x, y, z); return o; };
const S = (r, w = 32, h = 24) => new THREE.SphereGeometry(r, w, h);
const CAP = (r, len, s = 16) => new THREE.CapsuleGeometry(r, len, 8, s);
function M(geom, material, shadow = true) { const m = new THREE.Mesh(geom, material); m.castShadow = shadow; m.receiveShadow = true; return m; }

// ---------- eyes ----------
const irisTexCache = new Map();
function irisTexture(color) {
  if (irisTexCache.has(color)) return irisTexCache.get(color);
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'), base = new THREE.Color(color);
  const css = (k, a = 1) => `rgba(${Math.min(255, base.r * 255 * k) | 0},${Math.min(255, base.g * 255 * k) | 0},${Math.min(255, base.b * 255 * k) | 0},${a})`;
  g.fillStyle = '#f2ede6'; g.fillRect(0, 0, 128, 128);
  const gr = g.createRadialGradient(64, 64, 8, 64, 64, 62);
  gr.addColorStop(0, css(0.55)); gr.addColorStop(0.35, css(1.15)); gr.addColorStop(0.8, css(0.9)); gr.addColorStop(0.93, css(0.35)); gr.addColorStop(1, css(0.2, 0));
  g.fillStyle = gr; g.beginPath(); g.arc(64, 64, 62, 0, Math.PI * 2); g.fill();
  // radial fibres
  for (let i = 0; i < 160; i++) {
    const a = Math.random() * Math.PI * 2, r0 = 16 + Math.random() * 8, r1 = 40 + Math.random() * 18;
    g.strokeStyle = Math.random() < 0.5 ? css(1.5, 0.25) : css(0.5, 0.25); g.lineWidth = 0.8 + Math.random();
    g.beginPath(); g.moveTo(64 + Math.cos(a) * r0, 64 + Math.sin(a) * r0); g.lineTo(64 + Math.cos(a + 0.05) * r1, 64 + Math.sin(a + 0.05) * r1); g.stroke();
  }
  g.fillStyle = '#060404'; g.beginPath(); g.arc(64, 64, 17, 0, Math.PI * 2); g.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; irisTexCache.set(color, t); return t;
}
const scleraMat = new THREE.MeshPhysicalMaterial({ color: 0xf1ebe4, roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.02 });
function humanEye(r, iris, skin) {
  const g = new THREE.Group();
  g.add(M(S(r, 24, 18), scleraMat, false));
  // iris + pupil printed on a slightly domed disc under a glossy cornea
  const ig = new THREE.SphereGeometry(r * 1.002, 24, 12, 0, Math.PI * 2, 0, 0.62); ig.rotateX(Math.PI / 2);
  const irisM = new THREE.Mesh(ig, new THREE.MeshPhysicalMaterial({ map: irisTexture(iris), roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.02 }));
  // remap UVs of the cap to a disc
  const uv = ig.attributes.uv, pos = ig.attributes.position;
  for (let i = 0; i < uv.count; i++) { const x = pos.getX(i) / r, y = pos.getY(i) / r; uv.setXY(i, 0.5 + x * 0.86, 0.5 + y * 0.86); }
  g.add(irisM);
  // upper lid: a skin cap that rotates down to blink, and a fixed lower lid
  const lidMat = mat(skin, 'skin');
  const lid = M(new THREE.SphereGeometry(r * 1.12, 20, 10, 0, Math.PI * 2, 0, Math.PI * 0.5), lidMat, false);
  const lidPivot = new THREE.Group(); lidPivot.add(lid); lidPivot.rotation.x = -0.2; g.add(lidPivot);
  const low = M(new THREE.SphereGeometry(r * 1.1, 20, 8, 0, Math.PI * 2, Math.PI * 0.68, Math.PI * 0.32), lidMat, false); g.add(low);
  // lash line
  const lash = M(new THREE.TorusGeometry(r * 1.1, r * 0.09, 6, 20, Math.PI), new THREE.MeshStandardMaterial({ color: 0x2a1c14, roughness: 0.7 }), false);
  lash.rotation.x = Math.PI / 2; lidPivot.add(lash); lash.rotation.z = Math.PI; lash.position.y = 0;
  return { g, blink: k => { lidPivot.rotation.x = -0.2 + k * 0.95; } };
}

// ---------- head ----------
// size 1 = an adult head (~0.23 tall); returns { head (group), update(dt), legacy (scaled group for hats) }
export function realHead({ skin = 0xe2b293, iris = 0x4a7aa8, hairColor = 0x5a4030, hair = 'short', size = 1, brow = null, lips = 0xb87064, nose = 1, fur = true } = {}) {
  const head = new THREE.Group(), H = new THREE.Group(); H.scale.setScalar(size); head.add(H);
  const sk = mat(skin, 'skin');
  H.add(at(sc(M(S(0.1, 40, 30), sk), 0.86, 1, 0.98), 0, 0.022, -0.012));     // cranium
  H.add(at(sc(M(S(0.075, 36, 26), sk), 0.86, 0.95, 0.9), 0, -0.032, 0.026));  // face mass
  H.add(at(sc(M(S(0.028, 20, 14), sk), 1, 0.8, 0.85), 0, -0.08, 0.045));    // chin
  [-1, 1].forEach(s => H.add(at(sc(M(S(0.026, 20, 14), sk), 1, 0.8, 0.7), s * 0.04, -0.03, 0.05)));  // cheeks
  H.add(at(sc(M(S(0.014 * nose, 18, 12), sk), 0.8, 1.6, 1), 0, -0.012, 0.094)); // nose bridge
  H.add(at(sc(M(S(0.013 * nose, 18, 12), sk), 1.25, 0.9, 1), 0, -0.032, 0.1)); // nose tip
  [-1, 1].forEach(s => H.add(at(sc(M(S(0.024, 18, 12), sk), 0.4, 1, 0.75), s * 0.087, -0.01, 0.0)));  // ears
  const lip = mat(lips, 'skin');
  H.add(at(sc(M(S(0.013, 16, 10), lip, false), 1.7, 0.42, 0.7), 0, -0.053, 0.083));
  H.add(at(sc(M(S(0.013, 16, 10), lip, false), 1.5, 0.5, 0.7), 0, -0.062, 0.08));
  const eyes = [-1, 1].map(s => { const e = humanEye(0.0118, iris, skin); at(e.g, s * 0.031, 0.01, 0.077); H.add(e.g); return e; });
  const bc = brow ?? hairColor;
  [-1, 1].forEach(s => { const b = at(M(CAP(0.0026, 0.03, 6), mat(bc, "hair"), false), s * 0.033, 0.027, 0.09); b.rotation.z = Math.PI / 2 + s * 0.12; b.rotation.y = s * 0.25; H.add(b); });
  H.add(at(M(new THREE.CylinderGeometry(0.038, 0.045, 0.09, 20), sk), 0, -0.12, -0.012)); // neck
  if (hair && fur) {
    const hc = rgb(hairColor), lighter = hc.clone().offsetHSL(0, 0, 0.12), darker = hc.clone().offsetHSL(0, 0, -0.12);
    const capLen = hair === 'tousled' ? 1.9 : hair === 'bald' ? 1.25 : 1.75;
    const cg = new THREE.SphereGeometry(0.103, 48, 32, 0, Math.PI * 2, 0, capLen); cg.rotateX(-0.62);
    const hm = furMesh(cg, p => [mix(hc, vnoise(p.x * 60, p.y * 60, p.z * 60) > 0.5 ? lighter : darker, vnoise(p.x * 30, p.y * 30, p.z * 30)), 0.55 + 0.9 * vnoise(p.x * 40 + 3, p.y * 40, p.z * 40) + (p.z < -0.02 ? 0.3 : 0)],
      { len: hair === 'tousled' ? 0.034 : 0.02, density: 700, comb: hair === 'tousled' ? [0.25, 0.15, -0.7] : [0, -0.3, -0.6], droop: hair === 'tousled' ? 0.55 : 0.5, shells: 22, rough: 0.55 });
    if (hair === 'bald') { hm.scale.set(1, 0.7, 1); at(hm, 0, -0.015, -0.012); }
    else at(hm, 0, 0.02, -0.012);
    H.add(hm);
  }
  const legacy = new THREE.Group(); legacy.scale.setScalar(0.42); legacy.position.y = 0.01; H.add(legacy);
  let t = 0, next = 1 + Math.random() * 3;
  function update(dt) {
    t += dt; let k = 0;
    if (t > next) { const p = (t - next) / 0.14; if (p >= 1) next = t + 2.5 + Math.random() * 4; else k = Math.sin(Math.PI * p); }
    eyes.forEach(e => e.blink(k));
  }
  return { head, H, update, legacy };
}

// ---------- the little prince ----------
export function makePrince() {
  const root = new THREE.Group();
  const body = new THREE.Group(); root.add(body);
  const GREEN = 0x2e6248, DGREEN = 0x24402e, SKIN = 0xe8bb9c, GOLD = 0xd9a83a, HAIR = 0xe2bf6e;
  // legs: hip pivots, trousers, leather boots
  const legGeo = CAP(0.043, 0.46); legGeo.translate(0, -0.27, 0);
  const legs = [-1, 1].map(s => {
    const leg = at(M(legGeo, mat(DGREEN, 'cloth')), s * 0.065, 0.6, 0);
    const boot = at(M(CAP(0.045, 0.1), mat(0x4a2e1c, 'gloss')), 0, -0.47, 0.0); leg.add(boot);
    const toe = at(sc(M(S(0.05), mat(0x4a2e1c, 'gloss')), 0.9, 0.6, 1.5), 0, -0.53, 0.03); leg.add(toe);
    body.add(leg); return leg;
  });
  // long flared coat
  const coatPts = [[0.0, 0.0], [0.19, 0.0], [0.2, 0.02], [0.17, 0.16], [0.14, 0.34], [0.14, 0.46], [0.155, 0.56], [0.12, 0.6], [0.05, 0.63], [0, 0.63]].map(([x, y]) => new THREE.Vector2(x, y));
  const coatG = new THREE.LatheGeometry(coatPts, 40); coatG.scale(1, 1, 0.8);
  body.add(at(M(coatG, mat(GREEN, 'cloth')), 0, 0.42, 0));
  const belt = at(M(new THREE.TorusGeometry(0.143, 0.014, 10, 40), mat(0x4a2e1c, 'gloss')), 0, 0.8, 0); belt.rotation.x = Math.PI / 2; belt.scale.set(1, 0.8, 1); body.add(belt);
  body.add(at(M(new THREE.BoxGeometry(0.04, 0.03, 0.012), mat(GOLD, 'metal')), 0, 0.8, 0.118));
  for (let i = 0; i < 4; i++) body.add(at(M(S(0.008, 10, 8), mat(GOLD, 'metal')), 0, 0.98 - i * 0.05, 0.118 - i * 0.002));
  [-1, 1].forEach(s => { const st = at(new THREE.Mesh(starGeo(0.028, 0.013, 0.008), mat(GOLD, 'metal')), s * 0.12, 1.035, 0); st.rotation.x = -Math.PI / 2; body.add(st); });
  // arms: shoulder pivots
  const armGeo = CAP(0.034, 0.36); armGeo.translate(0, -0.2, 0);
  const arms = [-1, 1].map(s => {
    const a = at(M(armGeo, mat(GREEN, 'cloth')), s * 0.15, 1.02, 0); a.rotation.z = s * 0.12;
    a.add(at(sc(M(S(0.03), mat(SKIN, 'skin')), 0.85, 1.15, 0.7), 0, -0.42, 0)); body.add(a); return a;
  });
  const hand = new THREE.Object3D(); hand.position.set(0, -0.43, 0.01); arms[1].add(hand);
  // the star sword: a slim, faintly glowing steel blade, gilded guard and a star pommel
  const sword = new THREE.Group(); sword.position.set(0, -0.43, 0.01); arms[1].add(sword);
  const bladeMat = new THREE.MeshPhysicalMaterial({ color: 0xe6eef6, metalness: 1, roughness: 0.12, emissive: 0x4a90d8, emissiveIntensity: 0.25, clearcoat: 1 });
  const bladeGeo = new THREE.CylinderGeometry(0.003, 0.018, 0.5, 4, 1); bladeGeo.rotateX(Math.PI / 2); bladeGeo.scale(1, 0.35, 1); bladeGeo.translate(0, 0, 0.32);
  const blade = new THREE.Mesh(bladeGeo, bladeMat); blade.castShadow = true; sword.add(blade);
  sword.add(at(M(new THREE.BoxGeometry(0.11, 0.018, 0.02), mat(GOLD, 'metal')), 0, 0, 0.07));
  const grip = at(M(new THREE.CylinderGeometry(0.011, 0.011, 0.08, 10), mat(0x3a2440, 'cloth')), 0, 0, 0.025); grip.rotation.x = Math.PI / 2; sword.add(grip);
  sword.add(at(new THREE.Mesh(starGeo(0.026, 0.012, 0.01), mat(GOLD, 'metal')), 0, 0, -0.025));
  const tip = at(new THREE.Object3D(), 0, 0, 0.57), base = at(new THREE.Object3D(), 0, 0, 0.14); sword.add(tip); sword.add(base);
  // head: a child's proportions (slightly larger head, softer features), tousled golden hair
  const hd = realHead({ skin: SKIN, iris: 0x3d7fc0, hairColor: HAIR, hair: 'tousled', size: 1.28, brow: 0xb88a40, lips: 0xc8806e, nose: 0.7 });
  const head = hd.head; at(head, 0, 1.235, 0.005); body.add(head);
  // collar + fluttering scarf
  const collar = at(M(new THREE.TorusGeometry(0.05, 0.022, 10, 24), mat(GOLD, 'cloth')), 0, 1.06, 0); collar.rotation.x = Math.PI / 2; body.add(collar);
  const N = 14, sGeo = new THREE.BufferGeometry(), sPos = new Float32Array((N + 1) * 2 * 3), idx = [];
  for (let i = 0; i < N; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  const sUV = new Float32Array((N + 1) * 4); for (let i = 0; i <= N; i++) sUV.set([i / N, 0, i / N, 1], i * 4);
  sGeo.setIndex(idx); sGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3)); sGeo.setAttribute('uv', new THREE.BufferAttribute(sUV, 2));
  const scarf = new THREE.Mesh(sGeo, mat(GOLD, 'cloth', { side: THREE.DoubleSide })); scarf.castShadow = true; scarf.frustumCulled = false;
  body.add(scarf);

  let phase = 0, time = 0;
  const ease = t => 1 - Math.pow(1 - t, 3);
  function update(dt, speed01, extra = {}) {
    time += dt; phase += dt * (4 + 7 * speed01);
    hd.update(dt);
    const sw = Math.sin(phase) * 0.6 * speed01;
    legs[0].rotation.x = sw; legs[1].rotation.x = -sw;
    arms[1].rotation.z = 0.12; body.rotation.y = 0;
    sword.visible = !extra.holding && !extra.noSword;
    sword.rotation.x = 0.9;
    if (!extra.holding) { arms[0].rotation.x = -sw * 0.8; arms[1].rotation.x = sw * 0.6 - 0.25; }
    else { arms[1].rotation.x = -2.6; arms[0].rotation.x = -sw * 0.8; }
    if (extra.reach) { arms[1].rotation.x = -1.2; arms[0].rotation.x = -1.2; }
    if (extra.swing != null) {
      const k = ease(Math.min(1, extra.swing)), c = extra.combo || 0;
      sword.rotation.x = Math.PI / 2;
      if (c === 2) { arms[1].rotation.x = -3.0 + k * 2.6; arms[1].rotation.z = 0.1; body.rotation.y = 0; arms[0].rotation.x = -0.6; }
      else { const d = c === 0 ? 1 : -1; arms[1].rotation.x = -1.45; arms[1].rotation.z = 0.2 + d * (1.1 - 2.2 * k) * 0.6; body.rotation.y = d * (0.9 - 1.8 * k); arms[0].rotation.x = 0.5; }
    }
    if (extra.cast) { arms[0].rotation.x = arms[1].rotation.x = -2.9; arms[0].rotation.z = -0.4; sword.rotation.x = Math.PI / 2; } else arms[0].rotation.z = -0.12;
    if (extra.dash) { body.rotation.x = 0.4; arms[0].rotation.x = 1.0; arms[1].rotation.x = 0.9; }
    const b = Math.abs(Math.sin(phase));
    body.position.y = b * 0.025 * speed01 + Math.sin(time * 1.6) * 0.003;
    body.scale.set(1, 1 + Math.sin(time * 1.6) * 0.004, 1);
    if (!extra.dash) body.rotation.x = speed01 * 0.08 + (extra.hurt ? -0.2 : 0);
    head.rotation.z = Math.sin(time * 1.1) * 0.03; head.rotation.x = -speed01 * 0.05; head.rotation.y = Math.sin(time * 0.5) * 0.12;
    const len = 0.35 + 0.45 * speed01 + (extra.wind || 0);
    for (let i = 0; i <= N; i++) {
      const t = i / N, w2 = Math.min(1, speed01 + (extra.wind || 0));
      const wav = Math.sin(time * (7 + 6 * speed01) - i * 0.8) * 0.05 * t * (0.4 + w2);
      const x = 0.05 + wav * 0.6, y = 1.05 - t * (0.3 * (1 - w2) + 0.05) + wav, z = -0.07 - t * len;
      const w = 0.045 * (1 - t * 0.3);
      sPos.set([x, y + w, z, x, y - w, z], i * 6);
    }
    sGeo.attributes.position.needsUpdate = true; sGeo.computeVertexNormals();
  }
  update(0, 0);
  return { root, update, hand, head, sword, tip, base, bladeMat };
}
