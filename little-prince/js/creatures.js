// Furry animals built with shell fur (the fox, in an animated-feature style). 比比 uses real footage: see realdog.js.
import * as THREE from 'three';
import { furMesh, rgb, mix, smooth, vnoise, taperTube } from './fur.js';
import { heroEye } from './humans.js';
import * as SD from './sdf.js';

const at = (o, x, y, z) => { o.position.set(x, y, z); return o; };
const sphere = (r, sx = 1, sy = 1, sz = 1, w = 40, h = 30) => { const g = new THREE.SphereGeometry(r, w, h); g.scale(sx, sy, sz); return g; };
const glossy = (color, rough = 0.06) => new THREE.MeshPhysicalMaterial({ color, roughness: rough, clearcoat: 1, clearcoatRoughness: 0.03 });

// a wet, glossy animal eye with a dark lid rim; returns { g, blink(k) }
export function animalEye(r, iris = 0x2a160c, pupil = 0x050302, slit = false) {
  const g = new THREE.Group();
  const ball = new THREE.Mesh(new THREE.SphereGeometry(r, 24, 18), glossy(iris, 0.04)); g.add(ball);
  const p = new THREE.Mesh(new THREE.SphereGeometry(r * (slit ? 0.62 : 0.6), 20, 14), glossy(pupil, 0.02));
  p.position.z = r * 0.48; p.scale.set(slit ? 0.35 : 1, 1, 0.5); g.add(p);
  const lid = new THREE.Mesh(new THREE.TorusGeometry(r * 0.98, r * 0.16, 8, 28), new THREE.MeshStandardMaterial({ color: 0x140c08, roughness: 0.6 }));
  lid.position.z = r * 0.25; g.add(lid);
  return { g, blink: k => { g.scale.y = (g.userData.sy ?? 1) * (1 - 0.9 * k); } };
}
function blinker() {
  let t = 0, next = 1 + Math.random() * 3;
  return dt => { t += dt; if (t > next) { const p = (t - next) / 0.14; if (p >= 1) { next = t + 2 + Math.random() * 4; return 0; } return Math.sin(Math.PI * p); } return 0; };
}
const nose = (r, color = 0x0d0907) => {
  const m = new THREE.Mesh(sphere(r, 1.25, 0.85, 0.9, 20, 14), new THREE.MeshPhysicalMaterial({ color, roughness: 0.35, clearcoat: 0.7, clearcoatRoughness: 0.25 }));
  return m;
};

// =====================================================================================
// the fox: an animated-feature hero sidekick. Big expressive eyes with lids and brows, a
// slim elegant body, huge ears, cheek ruffs, a sly smile and an enormous brush of a tail.
// Short, soft shell fur keeps the sculpted shapes readable.
// =====================================================================================
export function makeFox() {
  const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  const OR = rgb(0xe8702a), OR2 = rgb(0xd25a1c), OR3 = rgb(0xf49448), CR = rgb(0xfff4e6), CR2 = rgb(0xf6e2c8), DK = rgb(0x2a1a14);
  const orange = p => mix(OR, vnoise(p.x * 26, p.y * 26, p.z * 26) > 0.5 ? OR3 : OR2, vnoise(p.x * 12 + 5, p.y * 12, p.z * 12) * 0.6);
  const cream = p => mix(CR, CR2, vnoise(p.x * 30, p.y * 30, p.z * 30));

  // torso, chest and neck sculpted as one seamless form, then furred
  const FG = foxGeos();
  body.add(furMesh(FG.body, (p, n) => {
    const chest = SD.smooth01((p.z - 0.04) / 0.08) * SD.smooth01((0.47 - p.y) / 0.1) * SD.smooth01((n.z + 0.2) / 0.6);
    return [mix(mix(orange(p), cream(p), SD.smooth01((-n.y - 0.3) / 0.4)), cream(p), chest), 0.9 + chest * 0.3];
  }, { len: 0.019, density: 520, comb: [0, 0.1, -1.4], droop: 0.3, shells: 18 }));
  // slender legs, dark socks, little paws
  const legs = [[-1, 1], [1, 1], [-1, -1], [1, -1]].map(([sx, sz]) => {
    const l = at(new THREE.Group(), sx * 0.042, 0.29, sz * 0.11 - 0.03);
    const lg = new THREE.CapsuleGeometry(0.018, 0.21, 6, 12); lg.translate(0, -0.13, 0);
    l.add(furMesh(lg, p => [mix(DK, orange(p), smooth(-0.11, -0.05, p.y)), 0.7], { len: 0.012, density: 480, comb: [0, -0.4, 0], droop: 0, shells: 10 }));
    const pg = sphere(0.022, 1, 0.6, 1.35); pg.translate(0, -0.265, 0.01);
    l.add(furMesh(pg, () => [DK, 0.5], { len: 0.008, density: 600, comb: [0, 0, 0], droop: 0, shells: 6 }));
    body.add(l); return l;
  });

  // head: big and round for appeal
  const head = at(new THREE.Group(), 0, 0.5, 0.2); body.add(head);
  head.add(furMesh(FG.head, (p, n) => {
    const muzzle = SD.smooth01((p.z - 0.07) / 0.03) * SD.smooth01((0.0 - p.y) / 0.02) + SD.smooth01((-n.y - 0.2) / 0.4) * SD.smooth01((p.z + 0.01) / 0.04);
    const cheek = SD.smooth01((Math.abs(p.x) - 0.06) / 0.03) * SD.smooth01((-p.y - 0.02) / 0.03);
    const earIn = p.y > 0.075 && n.z > 0.6 ? SD.smooth01((0.15 - p.y) / 0.02) : 0;
    const tip = SD.smooth01((p.y - 0.14) / 0.015);
    let c = mix(orange(p), cream(p), Math.min(1, muzzle + cheek + earIn * 0.8));
    c = mix(c, DK, tip);
    const l = 0.5 + cheek * 0.9 + SD.smooth01((p.y - 0.06) / 0.04) * 0.1 - SD.smooth01((p.z - 0.1) / 0.03) * 0.25;
    return [c, l];
  }, { len: 0.016, density: 560, comb: [0, 0.15, -1], droop: 0.15, shells: 14 }));
  const nose = new THREE.Mesh(sphere(0.0115, 1.3, 0.85, 1, 20, 14), new THREE.MeshPhysicalMaterial({ color: 0x120c0a, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.1 }));
  at(nose, 0, -0.012, 0.142); head.add(nose);
  // big expressive eyes with fur-coloured lids, and mobile brows
  const lidMat = new THREE.MeshStandardMaterial({ color: 0xc8581c, roughness: 0.95 });
  const eyes = [-1, 1].map(s => { const e = heroEye(0.025, 0x86b03a, lidMat, { lashes: 2, tall: 1.18 }); e.setRest(-0.5); at(e.g, s * FE.x, FE.y, FE.z); e.g.rotation.y = s * 0.32; head.add(e.g); return e; });
  const browMat = new THREE.MeshStandardMaterial({ color: 0x6a2610, roughness: 0.9 });
  const brows = [-1, 1].map(s => { const b = new THREE.Mesh(new THREE.CapsuleGeometry(0.0034, 0.028, 4, 8), browMat); b.rotation.set(0, s * 0.4, Math.PI / 2 + s * 0.25); at(b, s * FE.x, FE.y + 0.03, FE.z + 0.012); head.add(b); return b; });
  // the brush: enormous, bushy, curving up, cream tip
  const tail = at(new THREE.Group(), 0, 0.34, -0.17); body.add(tail);
  tail.add(furMesh(FG.tail, p => [mix(orange(p), cream(p), smooth(-0.32, -0.37, p.z)), 1], { len: 0.06, density: 300, comb: [0, 0.2, -1], droop: 0.4, shells: 22 }));
  const fire = new THREE.Object3D(); fire.position.set(0, 0.14, -0.43); tail.add(fire);
  const glowMat = new THREE.SpriteMaterial({ map: glowTex(), color: 0xffa050, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
  const glow = new THREE.Sprite(glowMat); glow.scale.setScalar(0.3); fire.add(glow);

  let t = 0, phase = 0, g = 0, mood = 0, blinkT = 1.5;
  function update(dt, speed01 = 0, sitting = false, extra = {}) {
    t += dt; phase += dt * (3 + 12 * speed01);
    blinkT -= dt; let k = 0; if (blinkT < 0.14) { k = Math.sin(Math.PI * Math.max(0, blinkT) / 0.14); if (blinkT < 0) blinkT = 2 + Math.random() * 4; }
    eyes.forEach(e => e.blink(k));
    // brows: eager while pouncing or casting, relaxed and a little sly otherwise
    mood = THREE.MathUtils.lerp(mood, extra.pounce || extra.cast ? 1 : 0, Math.min(1, dt * 8));
    brows.forEach((b, i) => { const s = i ? 1 : -1; b.rotation.z = Math.PI / 2 + s * (0.25 - mood * 0.45) + (i ? Math.sin(t * 0.7) * 0.08 : 0); b.position.y = FE.y + 0.03 + (1 - mood) * 0.004; });
    const sw = Math.sin(phase) * 0.6 * speed01;
    legs[0].rotation.x = sw; legs[3].rotation.x = sw; legs[1].rotation.x = -sw; legs[2].rotation.x = -sw;
    tail.rotation.y = Math.sin(t * (sitting ? 1.6 : 3.5)) * 0.3; tail.rotation.x = sitting ? 0.35 : 0.1 + speed01 * 0.2;
    let bx = sitting ? -0.45 : 0;
    if (extra.pounce) { bx = -0.5 + extra.pounce * 0.9; legs.forEach((l, i) => l.rotation.x = i < 2 ? -1.1 : 0.9); }
    if (sitting) { legs[0].rotation.x = legs[1].rotation.x = 0.45; legs[2].rotation.x = legs[3].rotation.x = -0.75; }
    body.rotation.x = THREE.MathUtils.lerp(body.rotation.x, bx, Math.min(1, dt * 10));
    head.rotation.x = sitting ? 0.4 : 0.05; head.rotation.y = Math.sin(t * 0.7) * 0.3; head.rotation.z = Math.sin(t * 0.5) * 0.12 + (sitting ? 0.1 : 0);
    body.position.y = Math.abs(Math.sin(phase)) * 0.03 * speed01 + (extra.hop || 0) - (sitting ? 0.055 : 0);
    g = THREE.MathUtils.lerp(g, extra.cast ? 1 : 0, Math.min(1, dt * 8));
    glow.scale.setScalar(0.25 + g * 0.6); glowMat.opacity = g * 0.85;
  }
  return { root, update, head, tailTip: fire };
}

// ---------- the fox's sculpted forms (distance fields, meshed once) ----------
const FE = { x: 0.04, y: 0.018, z: 0.052, r: 0.025 };
let foxCache = null;
function foxGeos() {
  if (foxCache) return foxCache;
  const { sphere: sp, ellipsoid: el, capsule: cap, smin, smax, chain, bez, sdfGeometry } = SD;
  // flattened round cone (for ears): squash the z axis around the cone's axis
  const flatCone = (p, a, b, ra, rb, f) => { const q = { x: p.x, y: p.y, z: a[2] + (p.z - a[2]) * f }; return cap(q, a, b, ra, rb) / f; };
  const head = p => {
    let d = el(p, [0, 0.008, 0], [0.078, 0.07, 0.072]);                                   // skull
    d = smin(d, cap(p, [0, -0.008, 0.04], [0, -0.014, 0.13], 0.036, 0.012), 0.035);        // tapering muzzle
    d = smin(d, el(p, [0, -0.036, 0.075], [0.03, 0.016, 0.04]), 0.025);                   // jaw under the muzzle
    for (const s of [-1, 1]) {
      d = smin(d, chain(p, bez([s * 0.045, -0.02, 0.03], [s * 0.095, -0.04, 0.0], [s * 0.118, -0.07, -0.035], 0.032, 0.004, 6), 0.01), 0.025); // cheek tufts
      // big ears, flattened, with a carved inner bowl
      let ear = flatCone(p, [s * 0.042, 0.055, -0.012], [s * 0.088, 0.165, -0.03], 0.036, 0.005, 2.2);
      ear = smax(ear, -flatCone(p, [s * 0.044, 0.07, 0.004], [s * 0.086, 0.158, -0.016], 0.024, 0.002, 2.6), 0.008);
      d = smin(d, ear, 0.02);
      d = smax(d, -el(p, [s * FE.x, FE.y, FE.z + 0.004], [FE.r * 1.1, FE.r * 1.25, FE.r * 1.05]), 0.01);   // eye sockets
    }
    d = smax(d, -chain(p, bez([-0.016, -0.03, 0.115], [0.0, -0.036, 0.122], [0.024, -0.026, 0.11], 0.0028, 0.0028, 8), 0.002), 0.004); // a sly smirk
    return d;
  };
  const headG = sdfGeometry(head, [-0.14, -0.11, -0.09], [0.14, 0.19, 0.16], 0.0032);
  const bodyF = p => {
    let d = el(p, [0, 0.31, -0.03], [0.066, 0.074, 0.145]);                               // slim torso
    d = smin(d, el(p, [0, 0.37, 0.085], [0.058, 0.072, 0.058]), 0.05);                    // chest
    d = smin(d, cap(p, [0, 0.38, 0.11], [0, 0.48, 0.19], 0.05, 0.045), 0.04);              // neck
    for (const s of [-1, 1]) {
      d = smin(d, sp(p, [s * 0.034, 0.3, -0.11], 0.05), 0.04);                           // haunches
      d = smin(d, sp(p, [s * 0.034, 0.32, 0.08], 0.042), 0.04);                          // shoulders
    }
    return smin(d, chain(p, bez([0, 0.4, 0.13], [0, 0.34, 0.17], [0, 0.31, 0.15], 0.04, 0.012, 5), 0.01), 0.03); // ruff on the chest
  };
  const bodyG = sdfGeometry(bodyF, [-0.1, 0.2, -0.2], [0.1, 0.53, 0.25], 0.0042);
  const tailPts = [[0, 0, 0, 0.018], [0, -0.02, -0.12, 0.05], [0, 0.02, -0.25, 0.06], [0, 0.08, -0.35, 0.045], [0, 0.135, -0.41, 0.008]];
  const tailG = sdfGeometry(p => chain(p, tailPts, 0.05), [-0.08, -0.08, -0.48], [0.08, 0.17, 0.03], 0.0045);
  foxCache = { head: headG, body: bodyG, tail: tailG };
  return foxCache;
}

let _glow;
function glowTex() {
  if (_glow) return _glow;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d'), gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,240,210,1)'); gr.addColorStop(0.3, 'rgba(255,190,120,.45)'); gr.addColorStop(1, 'rgba(255,160,80,0)');
  x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
  _glow = new THREE.CanvasTexture(c); _glow.colorSpace = THREE.SRGBColorSpace; return _glow;
}
