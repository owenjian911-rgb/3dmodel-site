// Realistic human characters: natural child / adult proportions, layered heads with real-looking
// eyes (textured iris, wet sclera, blinking lids), skin with subsurface-like sheen, and soft
// shell-fur hair. All original designs.
import * as THREE from 'three';
import { mat, starGeo } from './models.js';
import { furMesh, mix, rgb, vnoise, taperTube } from './fur.js';
import { sphere, ellipsoid, capsule, smin, smax, chain, bez, boundedChain, sdfGeometry, paintGeometry } from './sdf.js';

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

// ---------- feature-animation eyes ----------
// big, expressive and glossy: a large textured iris, bright catchlights, a lid with a thick
// lash line and a few outward flicks. Exported so the animals can share them.
const catchMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
export function heroEye(r, iris, lidMat, { lashes = 3, lashColor = 0x1e140e, tall = 1.12 } = {}) {
  const g = new THREE.Group(), inner = new THREE.Group(); inner.scale.set(1, tall, 1); g.add(inner);
  inner.add(M(S(r, 28, 20), scleraMat, false));
  const ig = new THREE.SphereGeometry(r * 1.003, 28, 14, 0, Math.PI * 2, 0, 0.82); ig.rotateX(Math.PI / 2);
  const uv = ig.attributes.uv, pos = ig.attributes.position;
  for (let i = 0; i < uv.count; i++) { const x = pos.getX(i) / r, y = pos.getY(i) / r; uv.setXY(i, 0.5 + x * 0.68, 0.5 + y * 0.68); }
  inner.add(new THREE.Mesh(ig, new THREE.MeshPhysicalMaterial({ map: irisTexture(iris), roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.01 })));
  // two catchlights: they make the eyes read as alive from any distance
  inner.add(at(M(S(r * 0.17, 12, 8), catchMat, false), r * 0.3, r * 0.34, r * 0.9));
  inner.add(at(M(S(r * 0.08, 10, 6), catchMat, false), -r * 0.28, -r * 0.3, r * 0.93));
  const lashMat = new THREE.MeshStandardMaterial({ color: lashColor, roughness: 0.6 });
  const lidPivot = new THREE.Group(); inner.add(lidPivot);
  lidPivot.add(M(new THREE.SphereGeometry(r * 1.1, 24, 10, 0, Math.PI * 2, 0, Math.PI * 0.5), lidMat, false));
  const lash = M(new THREE.TorusGeometry(r * 1.1, r * 0.11, 6, 24, Math.PI), lashMat, false); lash.rotation.set(Math.PI / 2, 0, Math.PI); lidPivot.add(lash);
  for (let i = 0; i < lashes; i++) {
    const l = M(new THREE.ConeGeometry(r * 0.09, r * 0.5, 5), lashMat, false), a = 0.55 + i * 0.32;
    l.position.set(Math.cos(a) * r * 1.12, r * 0.02, Math.sin(a) * r * 1.0); l.rotation.set(0.2, 0, -1.1 - i * 0.15); l.scale.x = l.position.x < 0 ? 1 : 1;
    lidPivot.add(l);
  }
  inner.add(M(new THREE.SphereGeometry(r * 1.07, 24, 8, 0, Math.PI * 2, Math.PI * 0.72, Math.PI * 0.28), lidMat, false));
  let rest = -0.35;
  return { g, lidPivot, setRest: v => { rest = v; }, blink: k => { lidPivot.rotation.x = rest + k * (1.3 + rest * -0.2); } };
}

// sculpted hair lock: a tapering, swooping tube from the scalp
function lock(R, dir, swoop, len, r0, matl) {
  const d = dir.clone().normalize(), p0 = d.clone().multiplyScalar(R * 0.92);
  // the lock lifts a little off the scalp, then lies along it in the swoop direction
  const p1 = p0.clone().addScaledVector(d, len * 0.16).addScaledVector(swoop, len * 0.42);
  const p2 = p0.clone().addScaledVector(d, len * 0.1).addScaledVector(swoop, len * 0.85);
  const p3 = p0.clone().addScaledVector(d, len * -0.02).addScaledVector(swoop, len * 1.12);
  const g = taperTube([[p0.x, p0.y, p0.z, r0], [p1.x, p1.y, p1.z, r0 * 0.85], [p2.x, p2.y, p2.z, r0 * 0.5], [p3.x, p3.y, p3.z, r0 * 0.08]], 18, 10);
  return M(g, matl);
}

// ---------- the prince's head, sculpted as one seamless distance field ----------
const EYE_R = 0.031, EYE_X = 0.047, EYE_Y = 0.0, EYE_Z = 0.083;
let princeGeoCache = null;
function princeHeadGeos() {
  if (princeGeoCache) return princeGeoCache;
  const mouth = bez([-0.034, -0.05, 0.098], [0.0, -0.088, 0.124], [0.037, -0.046, 0.097], 0.0042, 0.0042, 12);
  const mouthC = boundedChain(mouth, 0.002);
  const face = p => {
    let d = ellipsoid(p, [0, 0.03, -0.012], [0.117, 0.122, 0.12]);                 // cranium
    d = smin(d, ellipsoid(p, [0, -0.035, 0.028], [0.095, 0.082, 0.088]), 0.05);      // lower face
    for (const s of [-1, 1]) d = smin(d, sphere(p, [s * 0.052, -0.042, 0.06], 0.046), 0.035); // round cheeks
    d = smin(d, ellipsoid(p, [0, -0.092, 0.058], [0.034, 0.026, 0.028]), 0.04);     // little chin
    d = smin(d, capsule(p, [0, -0.002, 0.108], [0, -0.024, 0.12], 0.006, 0.012), 0.022); // nose bridge to tip
    d = smin(d, ellipsoid(p, [0, -0.025, 0.12], [0.013, 0.011, 0.011]), 0.012);   // button nose
    for (const s of [-1, 1]) {
      // ears with a carved bowl
      let ear = ellipsoid(p, [s * 0.114, -0.014, -0.004], [0.015, 0.031, 0.022]);
      ear = smax(ear, -ellipsoid(p, [s * 0.124, -0.012, 0.0], [0.007, 0.02, 0.012]), 0.006);
      d = smin(d, ear, 0.014);
      // eye sockets: the eyeballs sit into the face, the lids sculpt over them
      d = smax(d, -ellipsoid(p, [s * EYE_X, EYE_Y, EYE_Z + 0.004], [EYE_R * 1.08, EYE_R * 1.2, EYE_R * 1.05]), 0.012);
      // soft brow ridge
      d = smin(d, capsule(p, [s * 0.022, 0.04, 0.107], [s * 0.074, 0.036, 0.09], 0.006, 0.005), 0.02);
    }
    d = smax(d, -mouthC(p, -d, 0.006), 0.006);                                     // smile crease
    for (const s of [-1, 1]) d = smax(d, -sphere(p, [s * 0.036, -0.05, 0.1], 0.0035), 0.006); // dimples at the corners
    d = smin(d, capsule(p, [0, -0.07, -0.02], [0, -0.21, -0.02], 0.042, 0.044), 0.04); // neck
    return d;
  };
  const skin = sdfGeometry(face, [-0.15, -0.215, -0.15], [0.15, 0.165, 0.15], 0.0034);
  const mouthDist = P => { let m = 1; for (let i = 0; i < mouth.length - 1; i++) m = Math.min(m, capsule(P, mouth[i], mouth[i + 1], 0, 0)); return m; };
  const base = rgb(0xf4c9aa), blushC = rgb(0xf09a88), lip = rgb(0xb8524c), deep = rgb(0xd89a84);
  paintGeometry(skin, P => {
    let c = base.clone();
    for (const s of [-1, 1]) { const b = Math.hypot(P.x - s * 0.06, (P.y + 0.045) * 1.4, P.z - 0.085); c = mix(c, blushC, Math.max(0, 1 - b / 0.035) * 0.55); }
    c = mix(c, blushC, Math.max(0, 1 - Math.hypot(P.x, P.y + 0.026, P.z - 0.13) / 0.02) * 0.3);   // warm nose tip
    if (Math.abs(P.x) > 0.105) c = mix(c, deep, 0.35);                                           // warmer ears
    c = mix(c, lip, Math.max(0, 1 - mouthDist(P) / 0.0062));
    return c;
  });
  // hair: a sculpted cap and big, flowing lock masses with a signature swoop
  const L = [];
  const lk = (a, b, c, r0, r1) => L.push(bez(a, b, c, r0, r1, 7));
  // crown swirl: locks start inside the cap and sweep out and back from a whorl
  lk([0.0, 0.13, 0.0], [0.08, 0.15, -0.03], [0.125, 0.105, -0.085], 0.03, 0.004);
  lk([0.0, 0.13, -0.02], [-0.07, 0.148, -0.06], [-0.12, 0.095, -0.11], 0.03, 0.004);
  lk([0.0, 0.13, -0.03], [0.03, 0.14, -0.12], [0.045, 0.06, -0.16], 0.03, 0.004);
  lk([0.0, 0.13, -0.03], [-0.035, 0.132, -0.13], [-0.05, 0.05, -0.155], 0.03, 0.004);
  // the signature upswept tuft
  lk([0.0, 0.13, 0.03], [0.015, 0.2, 0.01], [0.065, 0.215, -0.045], 0.022, 0.002);
  // fringe: chunky locks falling across the forehead, sweeping to one side
  lk([-0.05, 0.12, 0.05], [-0.03, 0.115, 0.13], [0.04, 0.065, 0.124], 0.028, 0.003);
  lk([0.0, 0.12, 0.05], [0.04, 0.11, 0.13], [0.088, 0.05, 0.102], 0.027, 0.003);
  lk([0.04, 0.12, 0.03], [0.1, 0.1, 0.09], [0.118, 0.03, 0.058], 0.026, 0.003);
  lk([-0.07, 0.1, 0.04], [-0.105, 0.08, 0.1], [-0.08, 0.035, 0.112], 0.024, 0.003);
  // sides over the ears
  for (const s of [-1, 1]) {
    lk([s * 0.08, 0.09, 0.02], [s * 0.128, 0.05, 0.045], [s * 0.118, -0.015, 0.06], 0.024, 0.003);
    lk([s * 0.08, 0.08, -0.05], [s * 0.132, 0.03, -0.05], [s * 0.118, -0.04, -0.035], 0.026, 0.003);
    lk([s * 0.06, 0.07, -0.09], [s * 0.115, 0.02, -0.12], [s * 0.09, -0.06, -0.1], 0.026, 0.003);
    lk([s * 0.02, 0.07, -0.11], [s * 0.05, 0.01, -0.16], [s * 0.04, -0.07, -0.125], 0.026, 0.003);
  }
  const LC = L.map(pts => boundedChain(pts, 0.008));
  const hairF = p => {
    // the cap hugs the skull, with a hairline that sits high on the forehead and low at the nape
    let d = ellipsoid(p, [0, 0.035, -0.016], [0.126, 0.134, 0.13]);
    const line = p.y - (-0.03 + 0.62 * p.z + 0.25 * p.z * p.z * 10);
    d = smax(d, -line, 0.02);
    for (const c of LC) d = smin(d, c(p, d, 0.02), 0.02);
    if (d > 0.006) return d;
    const fp = Math.min(ellipsoid(p, [0, 0.03, -0.012], [0.117, 0.122, 0.12]), ellipsoid(p, [0, -0.035, 0.03], [0.1, 0.085, 0.092]));
    return smax(d, -(fp + 0.001), 0.004);   // never inside the face
  };
  const hair = sdfGeometry(hairF, [-0.165, -0.11, -0.185], [0.165, 0.24, 0.17], 0.0042);
  const h1 = rgb(0xf6cf68), h2 = rgb(0xc98a2e), h3 = rgb(0xfde7a0);
  paintGeometry(hair, (P, N) => {
    const r = Math.hypot(P.x, P.y - 0.035, P.z + 0.016);
    const out = Math.max(0, Math.min(1, (r - 0.125) / 0.05));        // lock tips lighter
    let c = mix(h2, h1, 0.35 + out * 0.65);
    c = mix(c, h3, Math.max(0, N.y) * 0.25 + out * 0.15);           // sun-kissed top
    return mix(c, h2, (1 - vnoise(P.x * 40, P.y * 40, P.z * 40)) * 0.12);
  });
  // eyebrows: a small sculpted arch
  const brow = sdfGeometry(p => chain(p, bez([0.024 - 0.047, 0.0, 0.112 - 0.002], [0.05 - 0.047, 0.008, 0.107], [0.074 - 0.047, -0.004, 0.094], 0.0055, 0.0028, 6), 0.002), [-0.04, -0.02, 0.08], [0.04, 0.025, 0.125], 0.0018);
  princeGeoCache = { skin, hair, brow };
  return princeGeoCache;
}

// ---------- the little prince: a storybook hero ----------
export function makePrince() {
  const root = new THREE.Group();
  const body = new THREE.Group(); root.add(body);
  const GREEN = 0x2d7a50, GREEN2 = 0x215c3c, SKIN = 0xf4c9aa, GOLD = 0xe6b54a, HAIR = 0xf2c55c, HAIR2 = 0xd9a23e, CREAM = 0xf2ead8, CAPE = 0x22407e;
  const gold = mat(GOLD, 'metal'), cloth = mat(GREEN, 'cloth'), cloth2 = mat(GREEN2, 'cloth');
  // legs: slim cream breeches and tall cuffed riding boots
  const legGeo = CAP(0.04, 0.34); legGeo.translate(0, -0.21, 0);
  const legs = [-1, 1].map(s => {
    const leg = at(M(legGeo, mat(CREAM, 'cloth')), s * 0.062, 0.56, 0);
    const boot = at(M(new THREE.CylinderGeometry(0.047, 0.042, 0.24, 20), mat(0x5a3420, 'gloss')), 0, -0.4, 0); leg.add(boot);
    const cuff = at(M(new THREE.CylinderGeometry(0.054, 0.05, 0.05, 20), mat(0x6a4028, 'gloss')), 0, -0.29, 0); leg.add(cuff);
    const toe = at(sc(M(S(0.05), mat(0x5a3420, 'gloss')), 0.95, 0.62, 1.55), 0, -0.52, 0.03); leg.add(toe);
    body.add(leg); return leg;
  });
  // tailored coat: fitted waist, broad chest, flared skirt with gold piping
  const coatPts = [[0, 0], [0.2, 0], [0.205, 0.015], [0.17, 0.14], [0.125, 0.3], [0.118, 0.37], [0.145, 0.46], [0.16, 0.51], [0.14, 0.555], [0.07, 0.58], [0, 0.58]].map(([x, y]) => new THREE.Vector2(x, y));
  const coatG = new THREE.LatheGeometry(coatPts, 44); coatG.scale(1, 1, 0.78);
  body.add(at(M(coatG, cloth), 0, 0.37, 0));
  const hem = at(M(new THREE.TorusGeometry(0.2, 0.008, 8, 48), gold), 0, 0.375, 0); hem.rotation.x = Math.PI / 2; hem.scale.set(1, 0.78, 1); body.add(hem);
  body.add(at(M(new THREE.BoxGeometry(0.012, 0.42, 0.006), gold), 0, 0.62, 0.1));          // front placket
  for (let i = 0; i < 5; i++) body.add(at(M(S(0.0085, 12, 8), gold), 0.022, 0.9 - i * 0.045, 0.108 - Math.max(0, 2 - i) * 0.006));
  const sash = at(M(new THREE.TorusGeometry(0.122, 0.016, 10, 44), mat(0xb8302e, 'cloth')), 0, 0.745, 0); sash.rotation.x = Math.PI / 2; sash.scale.set(1, 0.78, 1); body.add(sash);
  body.add(at(new THREE.Mesh(starGeo(0.026, 0.012, 0.008), gold), 0, 0.745, 0.1));
  // epaulettes with little fringes
  [-1, 1].forEach(s => {
    const e = at(sc(M(S(0.045, 20, 12), gold), 1, 0.35, 1), s * 0.15, 0.93, 0); body.add(e);
    for (let i = 0; i < 7; i++) { const a = (i / 6 - 0.5) * 2.2; const fr = at(M(new THREE.CylinderGeometry(0.004, 0.004, 0.03, 5), gold), s * 0.15 + s * Math.cos(a) * 0.04, 0.905, Math.sin(a) * 0.035); body.add(fr); }
  });
  // short royal cape over the shoulders
  const capeG = new THREE.CylinderGeometry(0.13, 0.26, 0.52, 28, 6, true, Math.PI * 0.62, Math.PI * 0.76);
  const capeM = mat(CAPE, 'cloth', { side: THREE.DoubleSide });
  const capePivot = at(new THREE.Group(), 0, 0.93, -0.01); body.add(capePivot);
  const cape = at(M(capeG, capeM), 0, -0.26, 0); cape.scale.z = 0.8; capePivot.add(cape);
  // arms: shoulder pivots, cuffed sleeves, white gloves
  const armGeo = CAP(0.035, 0.28); armGeo.translate(0, -0.16, 0);
  const arms = [-1, 1].map(s => {
    const a = at(M(armGeo, cloth), s * 0.165, 0.9, 0); a.rotation.z = s * 0.12;
    const cf = at(M(new THREE.CylinderGeometry(0.04, 0.042, 0.04, 16), cloth2), 0, -0.3, 0); a.add(cf);
    a.add(at(M(new THREE.TorusGeometry(0.041, 0.005, 6, 20), gold), 0, -0.285, 0));
    a.add(at(sc(M(S(0.032), mat(0xf4f0e6, 'cloth')), 0.9, 1.1, 0.75), 0, -0.35, 0)); body.add(a); return a;
  });
  arms.forEach(a => a.children.forEach(c => { if (c.geometry && c.geometry.type === 'TorusGeometry') c.rotation.x = Math.PI / 2; }));
  const hand = new THREE.Object3D(); hand.position.set(0, -0.36, 0.01); arms[1].add(hand);
  // the star sword
  const sword = new THREE.Group(); sword.position.set(0, -0.36, 0.01); arms[1].add(sword);
  const bladeMat = new THREE.MeshPhysicalMaterial({ color: 0xeaf2fa, metalness: 1, roughness: 0.1, emissive: 0x5aa0ff, emissiveIntensity: 0.3, clearcoat: 1 });
  const bladeGeo = new THREE.CylinderGeometry(0.003, 0.019, 0.5, 4, 1); bladeGeo.rotateX(Math.PI / 2); bladeGeo.scale(1, 0.35, 1); bladeGeo.translate(0, 0, 0.32);
  const blade = new THREE.Mesh(bladeGeo, bladeMat); blade.castShadow = true; sword.add(blade);
  sword.add(at(M(new THREE.BoxGeometry(0.12, 0.02, 0.022), gold), 0, 0, 0.07));
  const grip = at(M(new THREE.CylinderGeometry(0.011, 0.011, 0.08, 10), mat(0x3a2a5a, 'cloth')), 0, 0, 0.025); grip.rotation.x = Math.PI / 2; sword.add(grip);
  sword.add(at(new THREE.Mesh(starGeo(0.028, 0.013, 0.01), gold), 0, 0, -0.025));
  const tip = at(new THREE.Object3D(), 0, 0, 0.57), base = at(new THREE.Object3D(), 0, 0, 0.14); sword.add(tip); sword.add(base);

  // ---- head: big, appealing proportions; large expressive eyes; sculpted golden hair ----
  const head = at(new THREE.Group(), 0, 1.13, 0.01); body.add(head);
  const H = new THREE.Group(); head.add(H);
  const sk = mat(SKIN, 'skin', { roughness: 0.42, sheen: 0.5, sheenColor: new THREE.Color(0xff9a80), sheenRoughness: 0.45, vertexColors: true, color: 0xffffff });
  sk.normalScale.set(0.025, 0.025);
  const lidM = mat(SKIN, 'skin', { roughness: 0.45 }); lidM.normalScale.set(0.02, 0.02);
  const PG = princeHeadGeos();
  H.add(M(PG.skin, sk));
  const hairM = mat(0xffffff, 'hair', { vertexColors: true, roughness: 0.42, sheen: 0.7, sheenColor: new THREE.Color(0xfff0b0), sheenRoughness: 0.3 });
  hairM.normalScale.set(0.12, 0.12);
  H.add(M(PG.hair, hairM));
  const eyes = [-1, 1].map(s => { const e = heroEye(EYE_R, 0x3a8ad8, lidM, { tall: 1.1 }); at(e.g, s * EYE_X, EYE_Y, EYE_Z); e.g.rotation.y = s * 0.07; H.add(e.g); e.setRest(-0.62); return e; });
  const browMat = mat(0xb87a2a, 'hair', { side: THREE.DoubleSide });
  const brows = [-1, 1].map(s => { const b = M(PG.brow, browMat, false); b.scale.x = s; at(b, s * EYE_X, EYE_Y + 0.045, 0); H.add(b); return b; });
  // high collar and the fluttering golden scarf
  const collar = at(M(new THREE.CylinderGeometry(0.058, 0.07, 0.05, 20, 1, true), mat(CREAM, 'cloth', { side: THREE.DoubleSide })), 0, 0.975, 0); body.add(collar);
  const N = 14, sGeo = new THREE.BufferGeometry(), sPos = new Float32Array((N + 1) * 2 * 3), idx = [];
  for (let i = 0; i < N; i++) { const a2 = i * 2; idx.push(a2, a2 + 1, a2 + 2, a2 + 1, a2 + 3, a2 + 2); }
  const sUV = new Float32Array((N + 1) * 4); for (let i = 0; i <= N; i++) sUV.set([i / N, 0, i / N, 1], i * 4);
  sGeo.setIndex(idx); sGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3)); sGeo.setAttribute('uv', new THREE.BufferAttribute(sUV, 2));
  const scarf = new THREE.Mesh(sGeo, mat(0xf2c23c, 'cloth', { side: THREE.DoubleSide })); scarf.castShadow = true; scarf.frustumCulled = false;
  body.add(scarf);

  let phase = 0, time = 0, look = 0;
  const ease = t => 1 - Math.pow(1 - t, 3);
  function update(dt, speed01, extra = {}) {
    time += dt; phase += dt * (4 + 7 * speed01);
    let k = 0; if ((time % 4.3) < 0.15) k = Math.sin(Math.PI * (time % 4.3) / 0.15);
    eyes.forEach(e => e.blink(k));
    // expressive brows: determined in combat, soft otherwise
    const fierce = extra.swing != null || extra.cast || extra.dash ? 1 : 0, sad = extra.hurt ? 1 : 0;
    look = THREE.MathUtils.lerp(look, fierce - sad, Math.min(1, dt * 8));
    brows.forEach((b, i) => { const s = i ? 1 : -1; b.rotation.z = s * look * 0.22; b.position.y = EYE_Y + 0.045 - Math.abs(look) * 0.005 - sad * 0.002; });
    const sw = Math.sin(phase) * 0.6 * speed01;
    legs[0].rotation.x = sw; legs[1].rotation.x = -sw;
    arms[1].rotation.z = 0.12; body.rotation.y = 0;
    sword.visible = !extra.holding && !extra.noSword;
    sword.rotation.x = 0.9;
    if (!extra.holding) { arms[0].rotation.x = -sw * 0.8; arms[1].rotation.x = sw * 0.6 - 0.25; }
    else { arms[1].rotation.x = -2.6; arms[0].rotation.x = -sw * 0.8; }
    if (extra.reach) { arms[1].rotation.x = -1.2; arms[0].rotation.x = -1.2; }
    if (extra.swing != null) {
      const kk = ease(Math.min(1, extra.swing)), c = extra.combo || 0;
      sword.rotation.x = Math.PI / 2;
      if (c === 2) { arms[1].rotation.x = -3.0 + kk * 2.6; arms[1].rotation.z = 0.1; body.rotation.y = 0; arms[0].rotation.x = -0.6; }
      else { const d = c === 0 ? 1 : -1; arms[1].rotation.x = -1.45; arms[1].rotation.z = 0.2 + d * (1.1 - 2.2 * kk) * 0.6; body.rotation.y = d * (0.9 - 1.8 * kk); arms[0].rotation.x = 0.5; }
    }
    if (extra.cast) { arms[0].rotation.x = arms[1].rotation.x = -2.9; arms[0].rotation.z = -0.4; sword.rotation.x = Math.PI / 2; } else arms[0].rotation.z = -0.12;
    if (extra.dash) { body.rotation.x = 0.4; arms[0].rotation.x = 1.0; arms[1].rotation.x = 0.9; }
    const b = Math.abs(Math.sin(phase));
    body.position.y = b * 0.03 * speed01 + Math.sin(time * 1.8) * 0.004;
    body.scale.set(1 + (1 - b) * 0.012 * speed01, 1 - (1 - b) * 0.015 * speed01 + Math.sin(time * 1.8) * 0.005, 1);
    if (!extra.dash) body.rotation.x = speed01 * 0.1 + (extra.hurt ? -0.22 : 0);
    head.rotation.z = Math.sin(time * 1.1) * 0.04; head.rotation.x = -speed01 * 0.06; head.rotation.y = Math.sin(time * 0.5) * 0.14;
    const wind = Math.min(1, speed01 + (extra.wind || 0));
    capePivot.rotation.x = -0.05 - wind * 0.55 + Math.sin(time * (3 + 5 * wind)) * 0.04 * (0.3 + wind);
    cape.scale.y = 1 - wind * 0.12;
    const len = 0.35 + 0.45 * speed01 + (extra.wind || 0);
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      const wav = Math.sin(time * (7 + 6 * speed01) - i * 0.8) * 0.05 * t * (0.4 + wind);
      const x = 0.05 + wav * 0.6, y = 0.97 - t * (0.3 * (1 - wind) + 0.05) + wav, z = -0.07 - t * len;
      const w = 0.045 * (1 - t * 0.3);
      sPos.set([x, y + w, z, x, y - w, z], i * 6);
    }
    sGeo.attributes.position.needsUpdate = true; sGeo.computeVertexNormals();
  }
  update(0, 0);
  return { root, update, hand, head, sword, tip, base, bladeMat };
}
