// Furry animals built with shell fur (the fox, in an animated-feature style). 比比 uses real footage: see realdog.js.
import * as THREE from 'three';
import { furMesh, rgb, mix, smooth, vnoise, taperTube } from './fur.js';
import { heroEye } from './humans.js';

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

  // torso: slim and elegant, cream underside
  const tg = sphere(0.08, 0.86, 0.95, 1.85); tg.translate(0, 0.31, -0.03);
  body.add(furMesh(tg, (p, n) => [mix(orange(p), cream(p), smooth(-0.3, -0.7, n.y)), 1], { len: 0.022, density: 340, comb: [0, 0.1, -1.4], droop: 0.3, shells: 18 }));
  // fluffy chest bib
  const bg = sphere(0.062, 1, 1.15, 0.9); bg.translate(0, 0.38, 0.1);
  body.add(furMesh(bg, (p, n) => [mix(orange(p), cream(p), smooth(0.25, 0.7, n.z) * smooth(0.5, 0.0, n.y)), 0.9], { len: 0.026, density: 320, comb: [0, -0.6, 0.3], droop: 0.5, shells: 18 }));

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
  const hg = sphere(0.082, 1.08, 0.96, 1);
  head.add(furMesh(hg, (p, n) => {
    const low = smooth(-0.25, -0.65, n.y) * smooth(0.1, 0.5, n.z);
    return [mix(orange(p), cream(p), low + smooth(0.6, 0.92, Math.abs(n.x)) * smooth(-0.15, -0.5, n.y) * 0.8), 0.75];
  }, { len: 0.014, density: 560, comb: [0, 0.2, -1], droop: 0.1, shells: 14 }));
  // muzzle: short, softly upturned, cream
  const mg = new THREE.ConeGeometry(0.04, 0.09, 24, 4); mg.rotateX(Math.PI / 2); mg.scale(1, 0.72, 1); mg.translate(0, -0.024, 0.098);
  head.add(furMesh(mg, (p, n) => [mix(cream(p), orange(p), smooth(0.2, 0.8, n.y) * 0.8), 0.5], { len: 0.007, density: 700, comb: [0, 0, -1], droop: 0, shells: 8 }));
  const nose = new THREE.Mesh(sphere(0.012, 1.3, 0.85, 1, 20, 14), new THREE.MeshPhysicalMaterial({ color: 0x120c0a, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.1 }));
  at(nose, 0, -0.016, 0.142); head.add(nose);
  const smirk = new THREE.Mesh(new THREE.TorusGeometry(0.012, 0.0022, 6, 16, 1.9), new THREE.MeshStandardMaterial({ color: 0x2a1410, roughness: 0.5 }));
  smirk.rotation.set(-0.5, 0.15, Math.PI + 0.62 + 0.18); at(smirk, 0.003, -0.037, 0.106); head.add(smirk);
  // cheek ruffs sweeping back
  [-1, 1].forEach(s => [0, 1].forEach(k => {
    const cg = new THREE.ConeGeometry(0.022 - k * 0.005, 0.05 - k * 0.01, 14); cg.translate(0, 0.022, 0);
    const c = furMesh(cg, p => [mix(cream(p), orange(p), 0.25), 0.6], { len: 0.01, density: 600, comb: [0, 0.5, 0], droop: 0.3, shells: 10 });
    at(c, s * (0.072 + k * 0.004), -0.045 - k * 0.018, -0.01 - k * 0.012); c.rotation.set(0.9, 0, -s * (2.2 + k * 0.25)); head.add(c);
  }));
  // big expressive eyes with fur-coloured lids, and mobile brows
  const lidMat = new THREE.MeshStandardMaterial({ color: 0xd8641f, roughness: 0.85 });
  const eyes = [-1, 1].map(s => { const e = heroEye(0.025, 0x86b03a, lidMat, { lashes: 2, tall: 1.18 }); e.setRest(-0.45); at(e.g, s * 0.041, 0.02, 0.061); e.g.rotation.y = s * 0.38; head.add(e.g); return e; });
  const browMat = new THREE.MeshStandardMaterial({ color: 0xa8401a, roughness: 0.8 });
  const brows = [-1, 1].map(s => { const b = new THREE.Mesh(new THREE.CapsuleGeometry(0.0055, 0.03, 4, 8), browMat); b.rotation.set(0, s * 0.4, Math.PI / 2 + s * 0.25); at(b, s * 0.041, 0.048, 0.068); head.add(b); return b; });
  // huge ears with dark tips and cream insides
  [-1, 1].forEach(s => {
    const eg = new THREE.ConeGeometry(0.046, 0.13, 18); eg.scale(1, 1, 0.5);
    const ear = furMesh(eg, (p, n) => [p.y > 0.042 ? DK : (n.z > 0.55 && p.y < 0.03 ? mix(cream(p), orange(p), 0.3) : orange(p)), 0.6], { len: 0.01, density: 620, comb: [0, 0.5, 0], droop: 0, shells: 10 });
    at(ear, s * 0.048, 0.088, -0.018); ear.rotation.set(-0.1, 0, -s * 0.32); head.add(ear);
  });

  // the brush: enormous, bushy, curving up, cream tip
  const tail = at(new THREE.Group(), 0, 0.34, -0.17); body.add(tail);
  const tgeo = taperTube([[0, 0, 0, 0.018], [0, -0.02, -0.12, 0.045], [0, 0.02, -0.26, 0.052], [0, 0.08, -0.36, 0.036], [0, 0.13, -0.41, 0.008]], 36, 12);
  tail.add(furMesh(tgeo, p => [mix(orange(p), cream(p), smooth(-0.32, -0.37, p.z)), 1], { len: 0.06, density: 300, comb: [0, 0.2, -1], droop: 0.4, shells: 22 }));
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
    brows.forEach((b, i) => { const s = i ? 1 : -1; b.rotation.z = Math.PI / 2 + s * (0.25 - mood * 0.45) + (i ? Math.sin(t * 0.7) * 0.08 : 0); b.position.y = 0.048 + (1 - mood) * 0.004; });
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

let _glow;
function glowTex() {
  if (_glow) return _glow;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d'), gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,240,210,1)'); gr.addColorStop(0.3, 'rgba(255,190,120,.45)'); gr.addColorStop(1, 'rgba(255,160,80,0)');
  x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
  _glow = new THREE.CanvasTexture(c); _glow.colorSpace = THREE.SRGBColorSpace; return _glow;
}
