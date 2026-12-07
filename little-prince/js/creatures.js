// Realistic furry animals built with shell fur (the fox). 比比 uses real footage: see realdog.js.
import * as THREE from 'three';
import { furMesh, rgb, mix, smooth, vnoise, taperTube } from './fur.js';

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
// the fox: a slender red fox with black stockings, white bib and a white-tipped brush
// =====================================================================================
export function makeFox() {
  const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  const RED = rgb(0xc65a1e), RED2 = rgb(0xa8441a), RED3 = rgb(0xdd7d3a), WH = rgb(0xf4ede2), BK = rgb(0x1c1410);
  const red = (p) => mix(RED, vnoise(p.x * 22, p.y * 22, p.z * 22) > 0.5 ? RED3 : RED2, vnoise(p.x * 12 + 5, p.y * 12, p.z * 12) * 0.7);

  // torso: long, narrow; white underside toward the chest
  const tg = sphere(0.085, 0.9, 0.95, 2.4); tg.translate(0, 0.33, -0.02);
  body.add(furMesh(tg, (p, n) => [mix(red(p), WH, smooth(-0.35, -0.75, n.y) * smooth(-0.05, 0.12, p.z)), 0.85 + 0.25 * smooth(0, 0.1, p.z)],
    { len: 0.032, density: 260, comb: [0, 0.1, -1.6], droop: 0.4, shells: 20 }));
  // chest / neck
  const ng = sphere(0.07, 0.95, 1.15, 1); ng.rotateX(-0.6); ng.translate(0, 0.41, 0.15);
  body.add(furMesh(ng, (p, n) => [mix(red(p), WH, smooth(0.2, 0.6, n.z) * smooth(0.5, -0.2, n.y)), 1.1], { len: 0.04, density: 240, comb: [0, -0.4, -0.8], droop: 0.5, shells: 20 }));

  // slender legs with black stockings
  const legs = [[-1, 1], [1, 1], [-1, -1], [1, -1]].map(([sx, sz]) => {
    const l = at(new THREE.Group(), sx * 0.045, 0.3, sz * 0.13 - 0.02);
    const lg = new THREE.CapsuleGeometry(0.018, 0.24, 6, 12); lg.translate(0, -0.14, 0);
    l.add(furMesh(lg, p => [mix(BK, red(p), smooth(-0.06, 0.0, p.y)), 0.6], { len: 0.014, density: 420, comb: [0, -0.5, 0], droop: 0, shells: 12 }));
    body.add(l); return l;
  });

  // head: wedge skull, long pointed snout, big triangular ears
  const head = at(new THREE.Group(), 0, 0.5, 0.25); body.add(head);
  const hg = sphere(0.058, 1.12, 0.92, 1.05);
  head.add(furMesh(hg, (p, n) => [mix(red(p), WH, smooth(-0.1, -0.6, n.y) * smooth(0.0, 0.5, n.z) + smooth(0.3, 0.75, Math.abs(n.x)) * smooth(0.1, -0.4, n.y)), 0.7],
    { len: 0.022, density: 420, comb: [0, 0.1, -1], droop: 0.1, shells: 16 }));
  const sg = new THREE.ConeGeometry(0.034, 0.1, 22, 4); sg.rotateX(Math.PI / 2); sg.scale(1, 0.75, 1); sg.translate(0, -0.016, 0.085);
  head.add(furMesh(sg, (p, n) => [mix(red(p), WH, smooth(0.1, -0.5, n.y)), 0.45], { len: 0.01, density: 600, comb: [0, 0, -1], droop: 0, shells: 10 }));
  head.add(at(nose(0.0095), 0, -0.012, 0.134));
  const eyes = [-1, 1].map(s => { const e = animalEye(0.011, 0xb07818, 0x050302, true); at(e.g, s * 0.03, 0.014, 0.05); e.g.rotation.y = s * 0.4; head.add(e.g); return e; });
  [-1, 1].forEach(s => {
    const eg = new THREE.ConeGeometry(0.034, 0.085, 16); eg.scale(1, 1, 0.45);
    const ear = furMesh(eg, (p, n) => [n.z < -0.1 ? BK : (n.z > 0.3 ? WH : red(p)), 0.6], { len: 0.012, density: 600, comb: [0, 0.5, 0], droop: 0, shells: 10 });
    at(ear, s * 0.038, 0.06, -0.015); ear.rotation.z = -s * 0.28; head.add(ear);
  });

  // the brush: long, very bushy, white tip
  const tail = at(new THREE.Group(), 0, 0.36, -0.2); body.add(tail);
  const tgeo = taperTube([[0, 0, 0, 0.016], [0, -0.04, -0.12, 0.034], [0, -0.07, -0.26, 0.036], [0, -0.07, -0.38, 0.02], [0, -0.06, -0.43, 0.006]], 36, 12);
  tail.add(furMesh(tgeo, p => [mix(red(p), WH, smooth(-0.33, -0.39, p.z)), 1], { len: 0.06, density: 260, comb: [0, 0.1, -1], droop: 0.6, shells: 22 }));
  const fire = new THREE.Object3D(); fire.position.set(0, -0.06, -0.46); tail.add(fire);
  // a soft magical glow at the tail tip that flares when the fox casts
  const glowMat = new THREE.SpriteMaterial({ map: glowTex(), color: 0xffa050, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
  const glow = new THREE.Sprite(glowMat); glow.scale.setScalar(0.3); fire.add(glow);

  const blink = blinker();
  let t = 0, phase = 0, g = 0;
  function update(dt, speed01 = 0, sitting = false, extra = {}) {
    t += dt; phase += dt * (3 + 12 * speed01);
    const k = blink(dt); eyes.forEach(e => e.blink(k));
    const sw = Math.sin(phase) * 0.6 * speed01;
    legs[0].rotation.x = sw; legs[3].rotation.x = sw; legs[1].rotation.x = -sw; legs[2].rotation.x = -sw;
    tail.rotation.y = Math.sin(t * (sitting ? 1.5 : 3.5)) * 0.25; tail.rotation.x = sitting ? 0.25 : -0.1 + speed01 * 0.25;
    let bx = sitting ? -0.5 : 0;
    if (extra.pounce) { bx = -0.5 + extra.pounce * 0.9; legs.forEach((l, i) => l.rotation.x = i < 2 ? -1.1 : 0.9); }
    if (sitting) { legs[0].rotation.x = legs[1].rotation.x = 0.5; legs[2].rotation.x = legs[3].rotation.x = -0.75; }
    body.rotation.x = THREE.MathUtils.lerp(body.rotation.x, bx, Math.min(1, dt * 10));
    head.rotation.x = sitting ? 0.45 : 0.05; head.rotation.y = Math.sin(t * 0.7) * 0.3; head.rotation.z = Math.sin(t * 0.5) * 0.08;
    body.position.y = Math.abs(Math.sin(phase)) * 0.03 * speed01 + (extra.hop || 0) - (sitting ? 0.06 : 0);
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
