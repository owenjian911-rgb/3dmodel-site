// 小王子 · 星橋大冒險: a 3D stage-clear platform adventure with the same prince, fox and 比比.
import * as THREE from 'three';
import * as MD from '../models.js';
import { Audio } from '../audio.js';
import { EffectComposer } from '../../lib/addons/postprocessing/EffectComposer.js';
import { RenderPass } from '../../lib/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from '../../lib/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from '../../lib/addons/postprocessing/OutputPass.js';
import { World, resolve, carry, groundBelow, footprint, V3 } from './physics.js';
import { STAGES } from './stages.js';

const $ = id => document.getElementById(id);
const TAU = Math.PI * 2;
const clamp = THREE.MathUtils.clamp, lerp = THREE.MathUtils.lerp;

// ------------------------------------------------------------------ tuning
const RUN = 4.2, ACC_G = 34, ACC_A = 13, GRAV = 22, JUMP = 7.6, JUMP2 = 6.8, BOUNCE = 11, DASH = 8.5, DASH_T = 0.17;
const R = 0.22, HGT = 1.15, FIX = 1 / 120;
const PHASE_P = 5, PHASE_ON = 3;      // set 0 solid for [0,3), set 1 for [2.5,5.5) (mod 5): half a second of overlap

// ------------------------------------------------------------------ save
const SAVE_KEY = 'lp-quest-v1';
const save = (() => { try { return JSON.parse(localStorage.getItem(SAVE_KEY)) || {}; } catch { return {}; } })();
save.unlocked ??= 1; save.best ??= {};
const persist = () => { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch { } };

// ------------------------------------------------------------------ renderer
const canvas = $('game');
let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' }); }
catch (e) { $('loading').innerHTML = '這個瀏覽器無法啟用 3D（WebGL）。<br>請改用最新版的 Chrome、Edge 或 Safari。'; throw e; }
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.9;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 0.05, 900);
camera.layers.enable(1);
const pmrem = new THREE.PMREMGenerator(renderer);
const rt = new THREE.WebGLRenderTarget(innerWidth, innerHeight, { type: THREE.HalfFloatType, samples: 4 });
const composer = new EffectComposer(renderer, rt);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth / 2, innerHeight / 2), 0.3, 0.5, 1.4);
composer.addPass(bloom);
composer.addPass(new OutputPass());
addEventListener('resize', () => { renderer.setSize(innerWidth, innerHeight); composer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); });

// ------------------------------------------------------------------ sky (same look as the ARPG's)
const skyMat = new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false,
  uniforms: { uSun: { value: V3(1, 0.4, 0) }, uDay: { value: 0.5 } },
  vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); gl_Position.z = gl_Position.w; }`,
  fragmentShader: `varying vec3 vDir; uniform vec3 uSun; uniform float uDay;
    float h3(vec3 p){ p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
    float vn(vec3 x){ vec3 i = floor(x), f = fract(x); f = f*f*(3.-2.*f);
      return mix(mix(mix(h3(i), h3(i+vec3(1,0,0)), f.x), mix(h3(i+vec3(0,1,0)), h3(i+vec3(1,1,0)), f.x), f.y),
                 mix(mix(h3(i+vec3(0,0,1)), h3(i+vec3(1,0,1)), f.x), mix(h3(i+vec3(0,1,1)), h3(i+vec3(1,1,1)), f.x), f.y), f.z); }
    void main(){
      vec3 d = normalize(vDir); float h = d.y, mu = dot(d, uSun), hp = max(h, 0.), sunH = uDay;
      float dayT = smoothstep(-.12, .3, sunH), duskT = exp(-pow((sunH - .03) / .14, 2.));
      vec3 day = mix(vec3(.32, .54, .9), vec3(.03, .13, .48), pow(hp, .5));
      day = mix(day, vec3(.5, .6, .78), smoothstep(0., -.4, h));
      float az = pow(max(mu, 0.) * .5 + .5, 4.);
      vec3 dusk = mix(vec3(1., .42, .16) * (.3 + 1.1 * az), vec3(.4, .28, .42), smoothstep(0., .3, hp));
      dusk = mix(dusk, vec3(.08, .09, .24), smoothstep(.25, .9, hp));
      vec3 night = mix(vec3(.02, .028, .06), vec3(.004, .006, .018), pow(hp, .5));
      night = mix(night, vec3(.03, .03, .07), smoothstep(0., -.5, h));
      vec3 col = mix(night, day, dayT); col = mix(col, dusk, duskT * .85);
      float m = max(mu, 0.); vec3 sunCol = mix(vec3(1., .45, .14), vec3(1., .94, .84), smoothstep(-.05, .45, sunH));
      col += sunCol * (pow(m, 7.) * .22 + pow(m, 60.) * .7) * (dayT * .8 + duskT);
      col += sunCol * 30. * smoothstep(.99945, .9997, mu) * step(-.05, h) * dayT;
      vec3 axis = normalize(vec3(.35, .82, .45)); float b = 1. - abs(dot(d, axis));
      float mw = pow(b, 7.) * (vn(d * 7.) * .55 + vn(d * 19.) * .3 + vn(d * 45.) * .15);
      col += vec3(.08, .075, .1) * mw * (1. - dayT);
      gl_FragColor = vec4(col, 1.);
      #include <colorspace_fragment>
    }`
});
scene.add(new THREE.Mesh(new THREE.SphereGeometry(500, 32, 16), skyMat));
const envScene = new THREE.Scene(); envScene.add(new THREE.Mesh(new THREE.SphereGeometry(40, 32, 16), skyMat));
let envRT = null;
function bakeEnv() { const r = pmrem.fromScene(envScene, 0, 0.1, 100); scene.environment = r.texture; envRT?.dispose(); envRT = r; }
const stars = (() => {
  const N = 1500, pos = new Float32Array(N * 3), size = new Float32Array(N);
  for (let i = 0; i < N; i++) { const v = V3().randomDirection(); v.y = Math.abs(v.y) * 0.9 + 0.05; v.normalize().multiplyScalar(420); pos.set([v.x, v.y, v.z], i * 3); size[i] = Math.pow(Math.random(), 4) * 4 + 0.8; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('size', new THREE.BufferAttribute(size, 1));
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uOp: { value: 0 }, uT: { value: 0 } },
    vertexShader: `attribute float size; uniform float uT; varying float vA; void main(){ vec4 mv = modelViewMatrix * vec4(position,1.); gl_Position = projectionMatrix * mv; gl_Position.z = gl_Position.w*.9999; vA = .75 + .25*sin(uT*2. + position.x); gl_PointSize = size * (300. / -mv.z); }`,
    fragmentShader: `uniform float uOp; varying float vA; void main(){ float d = length(gl_PointCoord-.5); float a = pow(max(0., 1. - d*2.), 3.) * uOp * vA; gl_FragColor = vec4(vec3(1., .96, .9) * a * 1.6, a); }` });
  const p = new THREE.Points(g, m); p.frustumCulled = false; scene.add(p); return p;
})();

// ------------------------------------------------------------------ lights
const hemi = new THREE.HemisphereLight(0xdfe8ff, 0x6a5a48, 0.45); scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff0d8, 3); sun.castShadow = true;
sun.shadow.mapSize.setScalar(2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14, near: 1, far: 80 });
scene.add(sun); scene.add(sun.target);
const foxLight = new THREE.PointLight(0xffa860, 0, 7, 1.6); scene.add(foxLight);
const sunDir = V3();

// ------------------------------------------------------------------ characters
const audio = new Audio();
const prince = MD.makePrince(); scene.add(prince.root);
const fox = MD.makeFox(); fox.root.scale.setScalar(1.15); scene.add(fox.root);
const bibi = MD.makePom('./assets/'); bibi.root.scale.setScalar(1.25); scene.add(bibi.root);
const blob = new THREE.Mesh(new THREE.CircleGeometry(0.3, 24), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35, depthWrite: false }));
blob.rotation.x = -Math.PI / 2; blob.renderOrder = 2; scene.add(blob);

// ------------------------------------------------------------------ shared assets
const glowTex = MD.glowTexture();
const glow = (color, size, op = 1) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color, transparent: true, opacity: op, depthWrite: false, blending: THREE.AdditiveBlending })); s.scale.setScalar(size); return s; };
const petalGeo = (() => { const g = new THREE.SphereGeometry(0.16, 20, 12); g.scale(1, 0.32, 1.35); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const z = p.getZ(i); p.setY(i, p.getY(i) + z * z * 1.6); } g.computeVertexNormals(); return g; })();
const petalMat = new THREE.MeshPhysicalMaterial({ color: 0xff5c84, emissive: 0xd8204a, emissiveIntensity: 0.55, roughness: 0.35, sheen: 1, sheenColor: new THREE.Color(0xffc0d0), clearcoat: 0.6 });
const bladeGeo = (() => { const g = new THREE.ConeGeometry(0.018, 0.2, 3, 1); g.translate(0, 0.1, 0); return g; })();

// ------------------------------------------------------------------ state
const world = new World();
let level = null;              // THREE.Group of the current stage
const S = {
  mode: 'title', stage: 0, def: null, t: 0, time: 0, paused: false,
  stars: [], petals: [], hearts: [], enemies: [], bars: [], cacti: [], winds: [], checks: [], goal: null, route: [], decos: [], phases: [],
  starCount: 0, starTotal: 0, petalGot: [false, false, false], life: 5, maxLife: 5, spawn: V3(), spawnYaw: 0, killY: -6, cleared: false,
};
const P = { p: V3(), v: V3(), prevY: 0, ground: null, wasGround: false, yaw: 0, coyote: 0, buffer: 0, jumps: 0, dash: 0, dashCd: 0, dashDir: V3(), inv: 0, idle: 0, hurtT: 0, holdJump: false, landT: 0 };
const trail = [];

// ------------------------------------------------------------------ stage building
function themeMats(th) {
  return {
    top: MD.mat(th.top, S.def.sand ? 'stone' : 'plant', { roughness: S.def.sand ? 0.95 : 0.7 }),
    rock: MD.mat(th.rock, 'stone'),
    grass: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, emissive: th.grass, emissiveIntensity: 0.18 }),
  };
}
function jitter(geo, amt, seed = 0) {
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); const n = MD.noise3(x * 1.7 + seed, y * 1.7, z * 1.7) - 0.5; const k = 1 + n * amt; p.setXYZ(i, x * k, y, z * k); }
  geo.computeVertexNormals(); return geo;
}
const kindMat = k => ({
  wood: MD.mat(0x9a6a40, 'wood'), stone: MD.mat(0xc2b296, 'stone'), marble: MD.mat(0xefe8f2, 'gloss'), gold: MD.mat(0xe6b54a, 'metal'),
  desk: MD.mat(0x7a4a2a, 'gloss'), carpet: MD.mat(0xefe8f2, 'gloss'), sand: MD.mat(0xe2bc88, 'stone'),
}[k] || MD.mat(0xc2b296, 'stone'));
function shadowed(o) { o.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } }); return o; }

function makeIsle(r, kind, M) {
  const g = new THREE.Group();
  if (kind === 'tower' || kind === 'disc') {
    const gold = MD.mat(kind === 'tower' ? 0xe6b54a : 0xefe8f2, kind === 'tower' ? 'metal' : 'gloss');
    const n = kind === 'tower' ? Math.round(10 + r * 3) : 1;
    for (let i = 0; i < n; i++) {
      const h = kind === 'tower' ? 0.2 : 0.3, c = new THREE.Mesh(new THREE.CylinderGeometry(r * (1 - i * 0.004), r * (1 - i * 0.004), h * 0.92, 48), gold);
      c.position.set(i ? Math.sin(i * 2.3) * 0.05 : 0, -h / 2 - i * h, i ? Math.cos(i * 1.7) * 0.05 : 0); g.add(c);
    }
    if (kind === 'disc') {
      const rim = new THREE.Mesh(new THREE.TorusGeometry(r, 0.05, 10, 64), MD.mat(0xe6b54a, 'metal')); rim.rotation.x = Math.PI / 2; rim.position.y = -0.02; g.add(rim);
      const star = new THREE.Mesh(MD.starGeo(r * 0.35, r * 0.16, 0.02), MD.mat(0xe6b54a, 'metal')); star.rotation.x = -Math.PI / 2; star.position.y = 0.012; g.add(star);
      const under = new THREE.Mesh(new THREE.ConeGeometry(r * 0.9, r * 1.2, 48), MD.mat(0x9a8ab0, 'stone')); under.rotation.x = Math.PI; under.position.y = -0.3 - r * 0.6; g.add(under);
    }
    return shadowed(g);
  }
  const rock = kind === 'rock' ? MD.mat(0xc89a68, 'stone') : M.rock;
  const top = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 0.97, 0.3, Math.max(24, Math.round(r * 18)), 1), kind === 'rock' ? rock : M.top); top.position.y = -0.15; g.add(top);
  const k = 0.7 + r * 0.45, pts = [[r * 0.97, 0], [r * 0.92, -0.2], [r * 0.75, -0.5 * k], [r * 0.45, -1.0 * k], [r * 0.18, -1.45 * k], [0.02, -1.7 * k]].map(([x, y]) => new THREE.Vector2(x, y));
  const under = new THREE.Mesh(jitter(new THREE.LatheGeometry(pts, Math.max(18, Math.round(r * 14))), 0.35, r * 7), rock); under.position.y = -0.3; g.add(under);
  if (kind !== 'rock') {
    const n = Math.min(500, Math.round(r * r * 45)), inst = new THREE.InstancedMesh(bladeGeo, M.grass, n), o = new THREE.Object3D(), c = new THREE.Color();
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, d = Math.sqrt(Math.random()) * (r - 0.06);
      o.position.set(Math.cos(a) * d, 0, Math.sin(a) * d); o.rotation.set((Math.random() - 0.5) * 0.6, Math.random() * TAU, (Math.random() - 0.5) * 0.6);
      o.scale.set(1.3, 0.4 + Math.random() * 0.6, 1.3); o.updateMatrix(); inst.setMatrixAt(i, o.matrix);
      inst.setColorAt(i, c.setHex(S.def.theme.grass).multiplyScalar(1.0 + Math.random() * 0.5));
    }
    inst.receiveShadow = true; g.add(inst);
  }
  return shadowed(g);
}

function buildStage(i) {
  if (level) { scene.remove(level); level.traverse(o => { o.geometry?.dispose?.(); }); }
  level = new THREE.Group(); scene.add(level);
  world.cols.length = 0; world.time = 0;
  const def = S.def = STAGES[i]; S.stage = i;
  Object.assign(S, { stars: [], petals: [], hearts: [], enemies: [], bars: [], cacti: [], winds: [], checks: [], goal: null, route: [], decos: [], phases: [], starCount: 0, petalGot: [false, false, false], cleared: false, t: 0, time: 0 });
  const M = themeMats(def.theme);
  let minY = 0, petalIdx = 0;
  const addCol = (c, mesh) => { const col = world.add(c); if (mesh) { col.mesh = mesh; mesh.position.copy(col.pos); mesh.rotation.y = col.yaw; level.add(mesh); } minY = Math.min(minY, col.pos.y); return col; };
  const mover = (col, move) => { if (!move) return; col.motion = (c, t) => { const o = move(t); c.pos.set(c.home.x + (o.x || 0), c.home.y + (o.y || 0), c.home.z + (o.z || 0)); if (o.yaw != null) c.yaw = c.homeYaw + o.yaw; }; };
  const B = {
    start(x, y, z, yaw) { S.spawn.set(x, y, z); S.spawnYaw = yaw; },
    isle(x, y, z, r, o = {}) {
      const col = addCol({ shape: 'cyl', pos: V3(x, y, z), r, h: 0.3, kind: o.kind || 'isle' }, makeIsle(r, o.kind, M));
      if (o.spin) col.motion = (c, t) => { c.yaw = c.homeYaw + t * o.spin; };
      return col;
    },
    cyl(x, y, z, r, o = {}) {
      const h = o.h || 0.4, g = new THREE.Group();
      const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 32), kindMat(o.kind === 'tower' ? 'gold' : o.kind)); m.position.y = -h / 2; g.add(m);
      return addCol({ shape: 'cyl', pos: V3(x, y, z), r, h }, shadowed(g));
    },
    box(x, y, z, w, d, o = {}) {
      const h = o.h || 0.5, g = new THREE.Group(), k = o.kind || 'stone';
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), kindMat(k)); m.position.y = -h / 2; g.add(m);
      if (k === 'carpet') {
        const cp = new THREE.Mesh(new THREE.BoxGeometry(w * 0.7, 0.03, d * 0.92), MD.mat(0xb8283a, 'cloth')); cp.position.y = 0.0; g.add(cp);
        const tr = new THREE.Mesh(new THREE.BoxGeometry(w * 0.74, 0.025, d * 0.94), MD.mat(0xe6b54a, 'metal')); tr.position.y = -0.003; g.add(tr);
      }
      if (k === 'wood') for (let j = 0; j < Math.floor(d / 0.3); j++) { const pl = new THREE.Mesh(new THREE.BoxGeometry(w * 1.04, 0.02, 0.02), MD.mat(0x5a3a22, 'wood')); pl.position.set(0, 0.002, -d / 2 + 0.3 * (j + 0.5)); g.add(pl); }
      if (k === 'marble' || k === 'gold') { const tr = new THREE.Mesh(new THREE.BoxGeometry(w + 0.04, 0.06, d + 0.04), MD.mat(0xe6b54a, 'metal')); tr.position.y = -0.04; g.add(tr); }
      const col = addCol({ shape: 'box', pos: V3(x, y, z), hx: w / 2, hz: d / 2, h, yaw: o.yaw || 0, name: o.name || null }, shadowed(g));
      mover(col, o.move); return col;
    },
    coin(x, y, z) {
      const g = new THREE.Group(), gm = MD.mat(0xf0c050, 'metal', { emissive: 0x402800, emissiveIntensity: 0.3 });
      for (let j = 0; j < 3; j++) { const c = new THREE.Mesh(new THREE.CylinderGeometry(0.9 - j * 0.03, 0.9 - j * 0.03, 0.08, 40), gm); c.position.set(Math.sin(j * 2) * 0.04, -0.04 - j * 0.085, Math.cos(j * 3) * 0.04); g.add(c); }
      const sym = new THREE.Mesh(MD.starGeo(0.3, 0.14, 0.01), MD.mat(0xffe08a, 'metal')); sym.rotation.x = -Math.PI / 2; sym.position.y = 0.006; g.add(sym);
      const col = addCol({ shape: 'cyl', pos: V3(x, y, z), r: 0.9, h: 0.26, kind: 'crumble' }, shadowed(g));
      col.crumble = { t: -1, down: 0 };
      return col;
    },
    bounce(x, y, z) {
      const g = new THREE.Group();
      const pad = new THREE.Mesh(new THREE.SphereGeometry(0.45, 28, 12, 0, TAU, 0, Math.PI / 2), MD.mat(0xff7aa8, 'gloss', { emissive: 0x802040, emissiveIntensity: 0.35 })); pad.scale.y = 0.4; pad.position.y = -0.18; g.add(pad);
      for (let j = 0; j < 6; j++) { const d = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), MD.mat(0xfff0f6, 'gloss')); const a = j / 6 * TAU; d.position.set(Math.cos(a) * 0.25, -0.05, Math.sin(a) * 0.25); g.add(d); }
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 0.2, 12), MD.mat(0x4fae4a, 'plant')); stem.position.y = -0.28; g.add(stem);
      const col = addCol({ shape: 'cyl', pos: V3(x, y + 0.18, z), r: 0.45, h: 0.36, kind: 'bounce' }, shadowed(g)); col.padMesh = pad;
      return col;
    },
    phase(x, y, z, w, d, set) {
      const mat = new THREE.MeshPhysicalMaterial({ color: set ? 0x7ab8ff : 0xffcf5a, emissive: set ? 0x2a70ff : 0xff9a10, emissiveIntensity: 0.9, roughness: 0.25, clearcoat: 1, transparent: true });
      const g = new THREE.Group(), m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.25, d), mat); m.position.y = -0.125; g.add(m);
      const e = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(w, 0.25, d)), new THREE.LineBasicMaterial({ color: set ? 0xbfe0ff : 0xfff0b0, transparent: true })); e.position.y = -0.125; g.add(e);
      const col = addCol({ shape: 'box', pos: V3(x, y, z), hx: w / 2, hz: d / 2, h: 0.25, kind: 'phase' }, g);
      col.set = set; col.pmat = mat; col.edge = e.material; m.castShadow = true; S.phases.push(col); return col;
    },
    bar(x, y, z, len, speed) {
      const g = new THREE.Group(); g.position.set(x, y, z);
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 0.55, 16), MD.mat(0x5a4a6a, 'metal')); post.position.y = 0.27; g.add(post);
      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, len, 14), MD.mat(0xd84a4a, 'gloss', { emissive: 0x601010, emissiveIntensity: 0.4 })); arm.rotation.z = Math.PI / 2; arm.position.set(len / 2, 0.4, 0);
      const piv = new THREE.Group(); piv.add(arm); g.add(piv);
      const knob = new THREE.Mesh(new THREE.SphereGeometry(0.13, 14, 10), MD.mat(0xffd04a, 'metal')); knob.position.set(len, 0.4, 0); piv.add(knob);
      level.add(shadowed(g)); S.bars.push({ x, y, z, len, speed, piv, a: 0 });
    },
    cactus(x, y, z, s = 1) {
      const c = MD.makeCactus(); c.scale.setScalar(s * 1.2); c.position.set(x, y, z); level.add(shadowed(c));
      addCol({ shape: 'cyl', pos: V3(x, y + 1.1 * s, z), r: 0.28 * s, h: 1.1 * s });
      S.cacti.push({ x, y, z, r: 0.42 * s, h: 1.3 * s });
    },
    wind(x0, x1, z0, z1, speed, period) {
      const n = 60, g = new THREE.BufferGeometry(), pos = new Float32Array(n * 6);
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      const lines = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xffe8c0, transparent: true, opacity: 0 })); lines.frustumCulled = false; level.add(lines);
      const ps = Array.from({ length: n }, () => [Math.random(), Math.random(), Math.random()]);
      S.winds.push({ x0, x1, z0, z1, speed, period, lines, ps, pos, y: 0, dir: 1, on: false });
    },
    enemy(kind, a, b, speed) {
      const m = MD.makeEnemy(kind); m.root.scale.setScalar(kind === 'coin' || kind === 'wisp' ? 1.1 : 1.25); level.add(shadowed(m.root));
      S.enemies.push({ kind, m, a: V3(...a), b: V3(...b), speed, t: Math.random(), dir: 1, alive: true, p: V3(...a), squash: 0, hover: kind === 'wisp' ? 0.35 : 0 });
    },
    star(x, y, z) { const s = MD.makeStar(0.55); s.position.set(x, y, z); level.add(s); S.stars.push({ o: s, p: V3(x, y, z), got: false }); },
    petal(x, y, z) {
      const g = new THREE.Group(), m = new THREE.Mesh(petalGeo, petalMat); m.castShadow = true; g.add(m);
      const m2 = m.clone(); m2.rotation.y = 2.1; m2.scale.setScalar(0.8); m2.position.y = 0.03; g.add(m2);
      g.add(glow(0xff8aa8, 1.1, 0.75)); g.position.set(x, y, z); level.add(g); S.petals.push({ o: g, p: V3(x, y, z), got: false, i: petalIdx++ });
    },
    heart(x, y, z) { const h = MD.makeHeart(0.9); h.position.set(x, y + 0.55, z); level.add(h); S.hearts.push({ o: h, p: V3(x, y + 0.55, z), got: false }); },
    check(x, y, z) {
      const lp = MD.makeLampPost(); lp.root.scale.setScalar(0.8); lp.root.position.set(x + 0.9, y, z + 0.6); level.add(shadowed(lp.root));
      S.checks.push({ p: V3(x, y, z), lit: false, lp });
    },
    goal(x, y, z) {
      const g = new THREE.Group(); g.position.set(x, y, z);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.85, 0.06, 12, 64), new THREE.MeshBasicMaterial({ color: 0xfff0b0, toneMapped: false })); ring.rotation.x = Math.PI / 2; ring.position.y = 0.05; g.add(ring);
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.8, 6, 32, 1, true), new THREE.MeshBasicMaterial({ color: 0xffe6a0, transparent: true, opacity: 0.12, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
      beam.position.y = 3; g.add(beam);
      const birds = Array.from({ length: 6 }, (_, j) => { const b = MD.makeBird(j % 2 ? 0xf6f2ea : 0xdfe8f6); b.root.scale.setScalar(2.2); g.add(b.root); return b; });
      level.add(g); S.goal = { p: V3(x, y, z), g, ring, birds };
    },
    deco(name, x, y, z, yaw = 0) {
      const make = { rose: MD.makeRose, volcano: () => MD.makeVolcano(true, 0.8), throne: MD.makeThrone, king: MD.makeKing, lamplighter: MD.makeLamplighter, lamp: MD.makeLampPost, desk: MD.makeDesk, businessman: MD.makeBusinessman, plane: MD.makePlane, well: MD.makeWell }[name];
      const o = make(), root = o.root || o; root.position.set(x, y, z); root.rotation.y = yaw; level.add(shadowed(root)); S.decos.push(o);
      if (name === 'lamp') o.set(true);
      return o;
    },
    distant(...items) {
      for (const [k, x, y, z, r, color] of items) {
        const m = new THREE.Mesh(new THREE.SphereGeometry(r, 48, 32), k === 'moon' ? new THREE.MeshBasicMaterial({ color }) : MD.mat(color, 'stone', { roughness: 1 }));
        m.position.set(x, y, z); level.add(m);
        if (k === 'moon') { const gl = glow(0xfff6d8, r * 5, 0.5); gl.position.copy(m.position); level.add(gl); }
      }
    },
    route(pts) { S.route = pts.map(([x, y, z, o]) => ({ p: V3(x, y, z), ...(o || {}) })); },
  };
  def.build(B);
  S.killY = minY - 6;
  S.starTotal = S.stars.length;
  applySky(def);
  resetPlayer(S.spawn, S.spawnYaw, true);
  audio.setMood(def.mood);
}

function applySky(def) {
  const d = def.sky.day;
  skyMat.uniforms.uDay.value = d;
  sunDir.set(0.55, Math.max(0.25, Math.sin(Math.max(d, 0.08) * 1.4) + 0.15), -0.45).normalize();
  if (def.night) sunDir.set(-0.4, 0.75, -0.5).normalize();
  skyMat.uniforms.uSun.value.copy(def.night ? V3(-0.4, -0.3, -0.5).normalize() : sunDir);
  const dayT = clamp((d + 0.12) / 0.42, 0, 1), dusk = Math.exp(-Math.pow((d - 0.03) / 0.14, 2));
  sun.color.set(0xfff0d8).lerp(new THREE.Color(0xffa060), dusk * 0.7);
  sun.intensity = def.night ? 0.9 : 1.6 + 1.6 * dayT;
  if (def.night) sun.color.set(0x9ab0ff);
  hemi.intensity = def.night ? 0.35 : 0.45; hemi.color.set(def.night ? 0x6a80c0 : 0xdfe8ff);
  stars.material.uniforms.uOp.value = def.night ? 1 : dusk * 0.5 + (1 - dayT) * 0.8;
  foxLight.intensity = def.night ? 6 : 0;
  bakeEnv(); scene.environmentIntensity = def.night ? 0.55 : 1.0;
  renderer.toneMappingExposure = def.night ? 1.05 : 0.9;
  bibi.setLight?.(def.night ? new THREE.Color(0.9, 0.95, 1.25) : new THREE.Color(1.7, 1.66, 1.6));
}

function resetPlayer(pos, yaw, full) {
  P.p.copy(pos); P.v.set(0, 0, 0); P.prevY = pos.y; P.ground = null; P.wasGround = false; P.yaw = yaw; P.jumps = 0; P.dash = 0; P.coyote = 0; P.buffer = 0;
  cam.yaw = yaw; cam.snap = true; trail.length = 0;
  if (full) { S.life = S.maxLife; P.inv = 0; }
}

// ------------------------------------------------------------------ input
const keys = {};
const input = { x: 0, z: 0, jump: false, jumpEdge: false, dash: false };
addEventListener('keydown', e => {
  if (e.repeat) return; keys[e.code] = true;
  if (e.code === 'Space' || e.code === 'KeyK' || e.code === 'KeyJ') { input.jumpEdge = true; e.preventDefault(); }
  if (e.code === 'ShiftLeft' || e.code === 'ShiftRight' || e.code === 'KeyL') input.dash = true;
  if ((e.code === 'Escape' || e.code === 'KeyP') && S.mode === 'play') togglePause();
  audio.start();
});
addEventListener('keyup', e => { keys[e.code] = false; });
const cam = { yaw: 0, pitch: 0.36, dist: 7, lastDrag: -10, snap: true, pos: V3(), look: V3() };
let drag = null;
canvas.addEventListener('pointerdown', e => { if (e.pointerType === 'touch') return; drag = { x: e.clientX, y: e.clientY }; audio.start(); });
addEventListener('pointermove', e => { if (!drag) return; cam.yaw -= (e.clientX - drag.x) * 0.006; cam.pitch = clamp(cam.pitch + (e.clientY - drag.y) * 0.004, 0.08, 1.1); drag.x = e.clientX; drag.y = e.clientY; cam.lastDrag = S.t; });
addEventListener('pointerup', () => { drag = null; });
canvas.addEventListener('wheel', e => { cam.dist = clamp(cam.dist + e.deltaY * 0.004, 4, 11); }, { passive: true });
// touch: left stick, right side drag = camera, buttons
const isTouch = matchMedia('(pointer: coarse)').matches;
const stick = { id: null, ox: 0, oy: 0, x: 0, y: 0 }, look = { id: null, x: 0 };
const stickEl = $('stick'), knob = stickEl.querySelector('i');
stickEl.addEventListener('touchstart', e => { e.preventDefault(); const t = e.changedTouches[0], r = stickEl.getBoundingClientRect(); stick.id = t.identifier; stick.ox = r.left + r.width / 2; stick.oy = r.top + r.height / 2; audio.start(); }, { passive: false });
addEventListener('touchmove', e => {
  for (const t of e.changedTouches) {
    if (t.identifier === stick.id) { let dx = t.clientX - stick.ox, dy = t.clientY - stick.oy; const l = Math.hypot(dx, dy), m = 50; if (l > m) { dx *= m / l; dy *= m / l; } stick.x = dx / m; stick.y = dy / m; knob.style.transform = `translate(${dx}px,${dy}px)`; }
    if (t.identifier === look.id) { cam.yaw -= (t.clientX - look.x) * 0.008; look.x = t.clientX; cam.lastDrag = S.t; }
  }
}, { passive: false });
addEventListener('touchend', e => { for (const t of e.changedTouches) { if (t.identifier === stick.id) { stick.id = null; stick.x = stick.y = 0; knob.style.transform = ''; } if (t.identifier === look.id) look.id = null; } });
canvas.addEventListener('touchstart', e => { const t = e.changedTouches[0]; if (t.clientX > innerWidth * 0.4) { look.id = t.identifier; look.x = t.clientX; } }, { passive: true });
const tbtn = (id, down, up) => { const el = $(id); el.addEventListener('touchstart', e => { e.preventDefault(); down(); audio.start(); }, { passive: false }); el.addEventListener('touchend', e => { e.preventDefault(); up?.(); }, { passive: false }); };
let touchJump = false;
tbtn('tJump', () => { input.jumpEdge = true; touchJump = true; }, () => { touchJump = false; });
tbtn('tDash', () => { input.dash = true; });

function readInput() {
  let x = 0, z = 0;
  if (keys.KeyW || keys.ArrowUp) z += 1; if (keys.KeyS || keys.ArrowDown) z -= 1;
  if (keys.KeyA || keys.ArrowLeft) x -= 1; if (keys.KeyD || keys.ArrowRight) x += 1;
  if (stick.id !== null) { x += stick.x; z -= stick.y; }
  const l = Math.hypot(x, z); if (l > 1) { x /= l; z /= l; }
  input.x = x; input.z = z; input.jump = !!(keys.Space || keys.KeyK || keys.KeyJ || touchJump);
}

// ------------------------------------------------------------------ autopilot (automated playtest)
const auto = { on: false, i: 0, log: [], stuck: 0, lastProgress: 0, best: 0, jumpHold: 0 };
const hd = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
function phaseSolid(set, t) { const m = ((t % PHASE_P) + PHASE_P) % PHASE_P; return set === 0 ? m < PHASE_ON : (m >= PHASE_P / 2 || m < PHASE_ON - PHASE_P / 2); }
function phaseAge(set, t) { const m = ((t % PHASE_P) + PHASE_P) % PHASE_P; return set === 0 ? m : (m - PHASE_P / 2 + PHASE_P) % PHASE_P; }
function waitOK(w) {
  if (w.phase != null) return phaseSolid(w.phase, world.time) && phaseAge(w.phase, world.time) < 0.35;
  if (w.wait) { const c = world.byName(w.wait.name); for (const k of ['x', 'y', 'z']) if (w.wait[k] != null && Math.abs(c.pos[k] - w.wait[k]) > w.wait.tol) return false; }
  return true;
}
function autopilot() {
  const R0 = S.route; if (!R0.length || S.mode !== 'play') return;
  input.jumpEdge = false; input.dash = false;
  let w = R0[auto.i];
  const reached = w && (w.bounce ? P.bounced && hd(P.p, w.p) < 0.8 : w.on ? P.ground && P.ground.name === w.on : P.ground && hd(P.p, w.p) < (w.r || 0.5) && Math.abs(P.p.y - w.p.y) < 0.45);
  if (reached) {
    if (auto.i > auto.best) { auto.best = auto.i; auto.lastProgress = S.time; }
    if (!waitOK(w) || auto.i === R0.length - 1) {
      // hold position (or stand still on a moving platform)
      const dx = w.p.x - P.p.x, dz = w.p.z - P.p.z, d = Math.hypot(dx, dz);
      const k = w.on || d < 0.15 ? 0 : clamp(d / 0.6, 0, 0.6); toInput(dx, dz, k); return;
    }
    auto.i++; w = R0[auto.i];
  }
  if (!w) return;
  const dx = w.p.x - P.p.x, dz = w.p.z - P.p.z, d = Math.hypot(dx, dz);
  const target = w.on ? world.byName(w.on).pos : w.p;
  const tx = target.x - P.p.x, tz = target.z - P.p.z, td = Math.hypot(tx, tz);
  toInput(tx, tz, clamp(td / 0.9, 0.2, 1));
  const nx = tx / (td || 1), nz = tz / (td || 1);
  if (P.ground) {
    const ahead = groundBelow(world, P.p.x + nx * 0.42, P.p.z + nz * 0.42, P.p.y + 0.3, 0);
    const edge = !ahead || ahead.pos.y < P.p.y - 0.35;
    let wall = false;
    for (const c of world.cols) if (c.solid && c.pos.y > P.p.y + 0.3 && c.pos.y - c.h < P.p.y + HGT && footprint(c, P.p.x + nx * 0.5, P.p.z + nz * 0.5, R)) wall = true;
    const barNear = S.bars.some(b => { const a = b.a; const ex = b.x + Math.cos(a) * b.len, ez = b.z - Math.sin(a) * b.len; return segDist(P.p.x, P.p.z, b.x, b.z, ex, ez) < 0.75 && Math.abs(P.p.y - b.y) < 0.4; });
    if ((edge && td > 0.4) || wall || barNear) { input.jumpEdge = true; auto.jumpHold = 0.5; }
  } else {
    // predict where the current arc lands at the target's height; double-jump only if it falls short
    const tc = w.on ? world.byName(w.on) : groundBelow(world, w.p.x, w.p.z, w.p.y + 0.1);
    const ty = tc ? tc.pos.y : target.y, hs = Math.hypot(P.v.x, P.v.z);
    const disc = P.v.y * P.v.y + 2 * GRAV * (P.p.y - ty);
    let short = true;
    if (disc >= 0 && tc) {
      const tl = (P.v.y + Math.sqrt(disc)) / GRAV, reach = Math.min(Math.max(hs, RUN * 0.9) * tl, td);
      short = !footprint(tc, P.p.x + nx * reach, P.p.z + nz * reach, -0.15);
    }
    const below = groundBelow(world, P.p.x, P.p.z, P.p.y, 0);
    if (P.jumps === 1 && P.v.y < 1.5 && short && hd(P.p, target) > 0.4) { input.jumpEdge = true; auto.jumpHold = 0.5; }
    else if (P.jumps >= 2 && P.v.y < -0.5 && short && P.dashCd <= 0 && !P.dashUsed && (!below || below !== tc) && hd(P.p, target) > 1.0) input.dash = true;
  }
  auto.jumpHold -= FIX * 4;
  input.jump = auto.jumpHold > 0;
}
function toInput(wx, wz, k) {
  const l = Math.hypot(wx, wz) || 1; wx /= l; wz /= l;
  const fx = Math.sin(cam.yaw), fz = Math.cos(cam.yaw), rx = -Math.cos(cam.yaw), rz = Math.sin(cam.yaw);
  input.z = (wx * fx + wz * fz) * k; input.x = (wx * rx + wz * rz) * k;
}
function segDist(px, pz, ax, az, bx, bz) { const vx = bx - ax, vz = bz - az, t = clamp(((px - ax) * vx + (pz - az) * vz) / (vx * vx + vz * vz), 0, 1); return Math.hypot(px - ax - vx * t, pz - az - vz * t); }

// ------------------------------------------------------------------ simulation step
let jumpWas = false;
function step(dt) {
  S.time += dt; world.step(dt);
  // phase platforms
  for (const c of S.phases) c.solid = phaseSolid(c.set, world.time);
  // crumbling coins
  for (const c of world.cols) if (c.crumble) {
    const k = c.crumble;
    if (k.t >= 0) { k.t += dt; if (k.t > 0.55 && c.solid) { c.solid = false; k.down = 0; } }
    if (!c.solid) { k.down += dt; c.mesh.position.y = c.pos.y - k.down * k.down * 6; c.mesh.visible = k.down < 1.4; if (k.down > 3.2) { c.solid = true; k.t = -1; c.mesh.visible = true; c.mesh.position.y = c.pos.y; c.mesh.scale.setScalar(0.01); } }
    else if (k.t >= 0) { c.mesh.position.x = c.pos.x + Math.sin(S.time * 60) * 0.03 * k.t; }
    if (c.solid && c.mesh.scale.x < 1) c.mesh.scale.setScalar(Math.min(1, c.mesh.scale.x + dt * 3));
  }
  // carry on moving platforms
  if (P.ground && P.ground.solid) P.yaw += carry(P.ground, P.p);
  P.prevY = P.p.y;
  // horizontal control relative to the camera
  const fx = Math.sin(cam.yaw), fz = Math.cos(cam.yaw), rx = -Math.cos(cam.yaw), rz = Math.sin(cam.yaw);
  let wx = fx * input.z + rx * input.x, wz = fz * input.z + rz * input.x; const il = Math.hypot(wx, wz);
  const acc = P.ground ? ACC_G : ACC_A;
  if (P.dash > 0) { P.dash -= dt; P.v.x = P.dashDir.x * DASH; P.v.z = P.dashDir.z * DASH; P.v.y = Math.max(P.v.y, 0); }
  else {
    const tx = wx * RUN, tz = wz * RUN, dvx = tx - P.v.x, dvz = tz - P.v.z, dl = Math.hypot(dvx, dvz), mx = acc * dt;
    if (dl > mx) { P.v.x += dvx / dl * mx; P.v.z += dvz / dl * mx; } else { P.v.x = tx; P.v.z = tz; }
  }
  // wind
  for (const w of S.winds) if (w.on && P.p.x > w.x0 && P.p.x < w.x1 && P.p.z > w.z0 && P.p.z < w.z1) P.p.x += w.dir * w.speed * dt;
  // jumping: buffer, coyote time, variable height, fox-fire double jump
  if (input.jumpEdge) { P.buffer = 0.13; input.jumpEdge = false; }
  P.buffer -= dt; P.coyote = P.ground ? 0.1 : P.coyote - dt;
  if (P.buffer > 0) {
    if (P.coyote > 0 && P.jumps === 0) { P.v.y = JUMP; P.jumps = 1; P.buffer = 0; P.coyote = 0; P.ground = null; audio.sfx('blip'); }
    else if (P.jumps === 1 || (P.jumps === 0 && !P.ground)) { P.v.y = JUMP2; P.jumps = 2; P.buffer = 0; foxFire(); audio.sfx('swish'); }
  }
  if (!input.jump && P.v.y > 2.5 && P.jumps > 0 && !P.bounced) P.v.y = 2.5;
  if (input.dash && P.dash <= 0 && P.dashCd <= 0 && !P.dashUsed) {
    const l = Math.hypot(P.v.x, P.v.z); P.dashDir.set(l > 0.5 ? P.v.x / l : Math.sin(P.yaw), 0, l > 0.5 ? P.v.z / l : Math.cos(P.yaw));
    P.dash = DASH_T; P.dashCd = 0.55; if (!P.ground) P.dashUsed = true; audio.sfx('swish'); puff(P.p, 0xbfe0ff);
  }
  input.dash = false; P.dashCd -= dt;
  if (P.dash <= 0) P.v.y = Math.max(P.v.y - GRAV * dt, -20);
  P.p.addScaledVector(P.v, dt);
  // collisions
  const g = resolve(world, P.p, P.v, P.prevY, R, HGT, P.wasGround);
  if (g && !P.wasGround) onLand(g);
  P.ground = g; P.wasGround = !!g;
  if (g) { P.jumps = 0; P.dashUsed = false; P.bounced = false; if (g.crumble && g.crumble.t < 0) g.crumble.t = 0; }
  if (g && g.kind === 'bounce') { P.v.y = BOUNCE; P.jumps = 1; P.ground = null; P.wasGround = false; P.bounced = true; g.squash = 1; audio.sfx('pop'); }
  // enemies
  for (const e of S.enemies) {
    if (!e.alive) { e.squash += dt; continue; }
    e.t += dt * e.speed / Math.max(0.5, e.a.distanceTo(e.b));
    const k = (Math.sin(e.t * Math.PI) + 1) / 2; e.p.lerpVectors(e.a, e.b, k); e.dir = Math.cos(e.t * Math.PI) >= 0 ? 1 : -1;
    const dx = P.p.x - e.p.x, dz = P.p.z - e.p.z, dh = Math.hypot(dx, dz), ey = e.p.y + e.hover;
    if (dh < 0.55 && P.p.y < ey + 0.75 && P.p.y + HGT > ey) {
      if (P.v.y < 0 && P.p.y > ey + 0.25) { e.alive = false; e.squash = 0; P.v.y = 8; P.jumps = 1; P.bounced = true; audio.sfx('pop'); toast('踩扁了！'); puff(e.p, 0xffffff); burstStars(e.p); }
      else hurt(e.p);
    }
  }
  // spinning bars
  for (const b of S.bars) {
    b.a += b.speed * dt; const ex = b.x + Math.cos(b.a) * b.len, ez = b.z - Math.sin(b.a) * b.len;
    if (P.p.y < b.y + 0.52 && P.p.y + HGT > b.y + 0.3 && segDist(P.p.x, P.p.z, b.x, b.z, ex, ez) < R + 0.1) hurt(V3(b.x, b.y, b.z));
  }
  for (const c of S.cacti) if (Math.hypot(P.p.x - c.x, P.p.z - c.z) < c.r + R && P.p.y < c.y + c.h) hurt(V3(c.x, c.y, c.z));
  // pickups
  const cx = P.p.x, cy = P.p.y + 0.55, cz = P.p.z;
  const near = (p, r) => Math.hypot(p.x - cx, p.y - cy, p.z - cz) < r;
  for (const s of S.stars) if (!s.got && near(s.p, 0.65)) { s.got = true; S.starCount++; audio.sfx('star'); s.o.visible = false; sparkle(s.p, 0xffd860); }
  for (const s of S.petals) if (!s.got && near(s.p, 0.75)) { s.got = true; S.petalGot[s.i] = true; audio.sfx('chime'); s.o.visible = false; sparkle(s.p, 0xff7aa0); toast(`玫瑰花瓣 ${S.petalGot.filter(Boolean).length}/3`); }
  for (const s of S.hearts) if (!s.got && near(s.p, 0.7) && S.life < S.maxLife) { s.got = true; S.life++; audio.sfx('chime'); s.o.visible = false; sparkle(s.p, 0xff5a7a); }
  // checkpoints
  for (const c of S.checks) if (!c.lit && P.ground && hd(P.p, c.p) < 1.6 && Math.abs(P.p.y - c.p.y) < 0.6) {
    c.lit = true; S.spawn.copy(c.p); S.spawnYaw = P.yaw; audio.sfx('chime'); toast('點亮了路燈：存檔點'); c.lp.set(true);
  }
  // goal
  if (S.goal && !S.cleared && hd(P.p, S.goal.p) < 0.95 && Math.abs(P.p.y - S.goal.p.y) < 1.2) clearStage();
  // falling off the world
  if (P.p.y < S.killY) {
    S.life--; audio.sfx('bad'); Q.events.push(['fall', auto.i, P.p.x.toFixed(2), P.p.z.toFixed(2), S.time.toFixed(1)]);
    if (S.life <= 0) return fail();
    toast('小狐狸把你接回來了！'); resetPlayer(S.spawn, S.spawnYaw, false); P.inv = 1.2;
  }
  P.inv -= dt;
  // breadcrumb trail for the companions
  trail.push({ x: P.p.x, y: P.p.y, z: P.p.z, yaw: P.yaw, t: S.time, g: !!P.ground });
  while (trail.length && trail[0].t < S.time - 2) trail.shift();
}
function onLand(g) { P.landT = 0.15; if (P.v.y < -9) puff(P.p, 0xe8dcc8); }
function hurt(from) {
  if (P.inv > 0 || S.cleared) return;
  S.life--; P.inv = 1.4; P.hurtT = 0.4; audio.sfx('bad'); Q.events.push(['hurt', auto.i, P.p.x.toFixed(2), P.p.z.toFixed(2), S.time.toFixed(1)]);
  const dx = P.p.x - from.x, dz = P.p.z - from.z, l = Math.hypot(dx, dz) || 1; P.v.x = dx / l * 2.6; P.v.z = dz / l * 2.6; P.v.y = 5; P.ground = null; P.wasGround = false; P.jumps = 1;
  if (S.life <= 0) fail();
}

// ------------------------------------------------------------------ effects
const fx = [];
function sparkle(p, color) { for (let i = 0; i < 8; i++) { const s = glow(color, 0.35, 1); s.position.copy(p); scene.add(s); fx.push({ o: s, v: V3().randomDirection().multiplyScalar(2 + Math.random() * 2), t: 0, life: 0.6 }); } }
function burstStars(p) { for (let i = 0; i < 5; i++) { const s = glow(0xffe08a, 0.5, 1); s.position.copy(p).y += 0.3; scene.add(s); fx.push({ o: s, v: V3(Math.cos(i * 1.26) * 2, 3, Math.sin(i * 1.26) * 2), t: 0, life: 0.7, g: 8 }); } }
function puff(p, color) { for (let i = 0; i < 6; i++) { const s = glow(color, 0.5, 0.5); s.blending = THREE.NormalBlending; s.position.copy(p).y += 0.1; scene.add(s); fx.push({ o: s, v: V3(Math.cos(i * 1.05) * 1.5, 0.4, Math.sin(i * 1.05) * 1.5), t: 0, life: 0.5, grow: 2 }); } }
function foxFire() {
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.35, 0.05, 8, 32), new THREE.MeshBasicMaterial({ color: 0xffa040, transparent: true, toneMapped: false }));
  ring.rotation.x = Math.PI / 2; ring.position.copy(P.p); scene.add(ring); fx.push({ o: ring, v: V3(0, -1, 0), t: 0, life: 0.45, ring: true });
  const s = glow(0xffa050, 1.2, 1); s.position.copy(P.p); scene.add(s); fx.push({ o: s, v: V3(0, -1.5, 0), t: 0, life: 0.4 });
  fox.fire = 0.5;
}
function updateFx(dt) {
  for (let i = fx.length - 1; i >= 0; i--) {
    const f = fx[i]; f.t += dt; const k = f.t / f.life;
    f.o.position.addScaledVector(f.v, dt); if (f.g) f.v.y -= f.g * dt;
    if (f.ring) { f.o.scale.setScalar(1 + k * 2); f.o.material.opacity = 1 - k; }
    else { f.o.material.opacity = (1 - k) * (f.grow ? 0.5 : 1); if (f.grow) f.o.scale.setScalar(0.5 + k * f.grow); }
    if (k >= 1) { scene.remove(f.o); f.o.material.dispose(); fx.splice(i, 1); }
  }
}

// ------------------------------------------------------------------ per-frame visuals
function sampleTrail(lag) {
  if (!trail.length) return null;
  const t = S.time - lag; let i = trail.length - 1;
  while (i > 0 && trail[i].t > t) i--;
  return trail[i];
}
const tmpV = V3();
function companion(m, lag, side, prev, dt, isDog) {
  const s = sampleTrail(lag); let x, y, z, yaw;
  if (!s || s.t > S.time - lag + 0.05) { x = S.spawn.x + side; y = S.spawn.y; z = S.spawn.z - 0.8; yaw = S.spawnYaw; }
  else { x = s.x + Math.cos(s.yaw) * side; y = s.y; z = s.z - Math.sin(s.yaw) * side; yaw = s.yaw; if (s.g) { const gb = groundBelow(world, x, z, y + 0.3); if (!gb || gb.pos.y < y - 0.3) { x = s.x; z = s.z; } } }
  const r = m.root; tmpV.set(x, y, z);
  const sp = prev.distanceTo(tmpV) / Math.max(dt, 1e-3); prev.copy(tmpV);
  r.position.lerp(tmpV, prev.init ? Math.min(1, dt * 14) : 1); prev.init = true;
  let dy = yaw - r.rotation.y; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); r.rotation.y += dy * Math.min(1, dt * 10);
  const speed01 = clamp(sp / RUN, 0, 1), sitting = P.idle > 2;
  if (isDog) m.update(dt, speed01, sitting, { bark: 0, hop: 0, pounce: false });
  else m.update(dt, speed01, sitting, { cast: (m.fire || 0) > 0, hop: 0 });
}
const foxPrev = V3(), dogPrev = V3();
function visuals(dt) {
  // prince
  const r = prince.root; r.position.copy(P.p);
  const hs = Math.hypot(P.v.x, P.v.z);
  if (hs > 0.3 && P.dash <= 0) { const ty = Math.atan2(P.v.x, P.v.z); let d = ty - P.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); P.yaw += d * Math.min(1, dt * 12); }
  r.rotation.y = P.yaw;
  P.idle = hs < 0.2 && P.ground ? P.idle + dt : 0;
  prince.update(dt, P.ground ? clamp(hs / RUN, 0, 1) : 0.15, { noSword: true, reach: !P.ground && P.v.y > 0 ? 1 : 0, dash: P.dash > 0, hurt: P.hurtT > 0 });
  P.hurtT -= dt; P.landT -= dt;
  r.scale.set(1 + Math.max(0, P.landT) * 0.8, 1 - Math.max(0, P.landT) * 1.0, 1 + Math.max(0, P.landT) * 0.8);
  r.visible = P.inv <= 0 || Math.floor(S.t * 16) % 2 === 0;
  // blob shadow
  const gb = groundBelow(world, P.p.x, P.p.z, P.p.y + 0.05);
  if (gb) { blob.visible = true; blob.position.set(P.p.x, gb.pos.y + 0.015, P.p.z); const h = P.p.y - gb.pos.y; blob.scale.setScalar(clamp(1 - h * 0.12, 0.4, 1)); blob.material.opacity = clamp(0.4 - h * 0.05, 0.1, 0.4); }
  else blob.visible = false;
  // companions follow the prince's own path
  fox.fire = Math.max(0, (fox.fire || 0) - dt);
  companion(fox, 0.42, 0.42, foxPrev, dt, false);
  companion(bibi, 0.8, -0.42, dogPrev, dt, true);
  foxLight.position.copy(fox.root.position).y += 0.6;
  // world dressing
  for (const s of S.stars) if (!s.got) { s.o.userData.spin.rotation.y += dt * 2.5; s.o.position.y = s.p.y + Math.sin(S.t * 2 + s.p.x) * 0.06; }
  for (const s of S.petals) if (!s.got) { s.o.rotation.y += dt * 1.6; s.o.position.y = s.p.y + Math.sin(S.t * 1.7 + s.p.z) * 0.1; }
  for (const s of S.hearts) if (!s.got) s.o.userData.spin.rotation.y += dt * 2;
  for (const e of S.enemies) {
    const o = e.m.root;
    if (!e.alive) { o.scale.y = Math.max(0.05, o.scale.y - dt * 6); if (e.squash > 0.6) o.visible = false; continue; }
    o.position.set(e.p.x, e.p.y + e.hover + (e.hover ? Math.sin(S.t * 3) * 0.1 : 0), e.p.z);
    const dx = (e.b.x - e.a.x) * e.dir, dz = (e.b.z - e.a.z) * e.dir; o.rotation.y = Math.atan2(dx, dz);
    e.m.update(dt, S.t, e.speed > 0 ? 0.6 : 0, 0);
  }
  for (const b of S.bars) b.piv.rotation.y = b.a;
  for (const c of S.phases) {
    const age = phaseAge(c.set, world.time), left = PHASE_ON - age;
    const warn = c.solid && left < 0.7 ? (Math.floor(S.t * 10) % 2 ? 0.45 : 1) : 1;
    c.pmat.opacity = c.solid ? warn : 0.14; c.pmat.emissiveIntensity = c.solid ? 0.9 : 0.25; c.edge.opacity = c.solid ? 1 : 0.5;
    c.mesh.children[0].castShadow = c.solid;
  }
  for (const c of world.cols) if (c.kind === 'bounce') { c.squash = Math.max(0, (c.squash || 0) - dt * 4); c.padMesh.scale.y = 0.4 * (1 - c.squash * 0.5); c.padMesh.scale.x = c.padMesh.scale.z = 1 + c.squash * 0.25; }
  for (const w of S.winds) {
    const cyc = S.time % w.period; w.on = cyc < w.period * 0.45; w.dir = Math.floor(S.time / w.period) % 2 ? -1 : 1;
    const warn = cyc > w.period * 0.85; const mat = w.lines.material; mat.opacity = lerp(mat.opacity, w.on ? 0.7 : warn ? 0.25 : 0, Math.min(1, dt * 6));
    w.ps.forEach((q, i) => { q[0] = (q[0] + dt * (w.on ? 1.2 : 0.3) * w.dir + 1) % 1; const x = w.x0 + (w.x1 - w.x0) * q[0], y = 0.6 + q[1] * 1.8 + (S.def.id === 'desert' ? 0.4 : 0), z = w.z0 + (w.z1 - w.z0) * q[2]; w.pos.set([x, y, z, x - 0.5 * w.dir, y, z], i * 6); });
    w.lines.geometry.attributes.position.needsUpdate = true;
  }
  if (S.goal) {
    const G = S.goal; G.ring.rotation.z += dt; G.ring.scale.setScalar(1 + Math.sin(S.t * 3) * 0.06);
    G.birds.forEach((b, j) => { const a = S.t * 0.9 + j / G.birds.length * TAU; b.root.position.set(Math.cos(a) * 1.3, 1.6 + Math.sin(S.t * 2 + j) * 0.25, Math.sin(a) * 1.3); b.root.rotation.y = -a; b.update(dt, 12); });
  }
  for (const d of S.decos) d.update?.(dt, 0);
  stars.material.uniforms.uT.value = S.t;
}

// ------------------------------------------------------------------ camera
function updateCamera(dt) {
  const target = V3(P.p.x, P.p.y + 1.1, P.p.z);
  const hs = Math.hypot(P.v.x, P.v.z);
  if (S.mode === 'play' && S.t - cam.lastDrag > 1.6 && hs > 1) {
    const ty = Math.atan2(P.v.x, P.v.z); let d = ty - cam.yaw; d = Math.atan2(Math.sin(d), Math.cos(d));
    if (Math.abs(d) < 2.2) cam.yaw += d * Math.min(1, dt * 0.9 * hs / RUN);
  }
  if (S.mode === 'title') { cam.yaw += dt * 0.12; }
  const cp = Math.cos(cam.pitch), want = V3(target.x - Math.sin(cam.yaw) * cp * cam.dist, target.y + Math.sin(cam.pitch) * cam.dist, target.z - Math.cos(cam.yaw) * cp * cam.dist);
  if (cam.snap) { cam.pos.copy(want); cam.look.copy(target); cam.snap = false; }
  cam.pos.lerp(want, Math.min(1, dt * 6)); cam.look.lerp(target, Math.min(1, dt * 9));
  camera.position.copy(cam.pos); camera.lookAt(cam.look);
  sun.position.copy(P.p).addScaledVector(sunDir, 30); sun.target.position.copy(P.p);
}

// ------------------------------------------------------------------ HUD & screens
let toastT = 0;
function toast(msg) { const el = $('toast'); el.textContent = msg; el.classList.add('show'); toastT = 1.6; }
let sayT = 0;
function say(name, text, t = 4.5) { const el = $('say'); el.innerHTML = `<b>${name}</b>${text}`; el.classList.add('show'); sayT = t; }
function renderHud() {
  $('hearts').innerHTML = Array.from({ length: S.maxLife }, (_, i) => `<span class="${i < S.life ? '' : 'off'}">♥</span>`).join('');
  $('stars').innerHTML = `★ <b>${S.starCount}</b>/${S.starTotal}`;
  [...$('petals').children].forEach((s, i) => s.classList.toggle('on', S.petalGot[i]));
  const t = Math.floor(S.time); $('timer').textContent = `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
}
const show = (id, on = true) => $(id).classList.toggle('hidden', !on);
const overlays = ['title', 'intro', 'pause', 'clear', 'fail', 'ending'];
function only(id) { overlays.forEach(o => show(o, o === id)); }
function fmt(t) { t = Math.floor(t); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; }

function renderTitle() {
  $('stages').innerHTML = STAGES.map((s, i) => {
    const b = save.best[s.id], lock = i >= save.unlocked;
    return `<button class="st ${lock ? 'lock' : ''}" data-i="${i}"><div class="n">${lock ? '🔒' : i + 1}</div>${s.name.split('·')[1].trim()}<div class="p">${b ? '🌹'.repeat(b.petals) + '·'.repeat(3 - b.petals) : '&nbsp;'}</div></button>`;
  }).join('');
  $('stages').querySelectorAll('.st').forEach(el => el.onclick = () => { const i = +el.dataset.i; if (i < save.unlocked) { audio.start(); startStage(i); } });
}
function toTitle() {
  S.mode = 'title'; only('title'); show('hud', false); show('touch', false); renderTitle();
  buildStage(0); P.p.copy(S.spawn); cam.pitch = 0.3; cam.dist = 6;
  $('bStart').textContent = save.unlocked > 1 ? `繼續冒險（第 ${Math.min(save.unlocked, STAGES.length)} 關）` : '開始冒險';
}
function startStage(i) {
  fade(() => {
    buildStage(i); S.mode = 'intro'; only('intro'); show('hud', true); show('touch', false);
    $('iName').textContent = S.def.name; $('iSub').textContent = S.def.sub; $('iLine').innerHTML = `<b>${S.def.intro[0]}：</b>${S.def.intro[1]}`;
    cam.pitch = 0.36; cam.dist = 7; renderHud(); $('stage').textContent = S.def.name;
    if (auto.on) go();
  });
}
function go() { only(null); S.mode = 'play'; show('touch', isTouch); audio.start(); auto.i = 0; auto.best = 0; auto.lastProgress = 0; }
function togglePause() { if (S.mode === 'play') { S.mode = 'pause'; only('pause'); } else if (S.mode === 'pause') { S.mode = 'play'; only(null); } }
function clearStage() {
  S.cleared = true; audio.sfx('done'); toast('抵達了！');
  const def = S.def, petals = S.petalGot.filter(Boolean).length, b = save.best[def.id];
  const nb = { time: Math.min(b?.time ?? 1e9, S.time), petals: Math.max(b?.petals ?? 0, petals), stars: Math.max(b?.stars ?? 0, S.starCount) };
  save.best[def.id] = nb; save.unlocked = Math.max(save.unlocked, Math.min(STAGES.length, S.stage + 2)); if (S.stage === STAGES.length - 1) save.done = true; persist();
  S.mode = 'won'; Q.cleared.push(def.id);
  setTimeout(() => {
    if (def.final) return ending();
    only('clear'); show('touch', false);
    $('cName').textContent = def.name; $('cTime').textContent = `⏱ ${fmt(S.time)}`; $('cStars').textContent = `★ ${S.starCount}/${S.starTotal}`; $('cPetals').textContent = `🌹 ${petals}/3`;
    $('cBest').textContent = `最佳紀錄：${fmt(nb.time)} · 花瓣 ${nb.petals}/3 · 星星 ${nb.stars}`;
    if (auto.on) setTimeout(() => startStage(S.stage + 1), 300);
  }, 1300);
}
function fail() { S.mode = 'fail'; only('fail'); show('touch', false); Q.fails++; if (auto.on) setTimeout(() => startStage(S.stage), 300); }
function ending() {
  only('ending'); S.mode = 'end'; audio.sfx('laugh');
  const total = STAGES.reduce((n, s) => n + (save.best[s.id]?.petals || 0), 0);
  $('eText').innerHTML = `井水清涼，滿天的星星都在笑。<br>小狐狸輕聲說：「我的秘密很簡單：只有用心才能看得清楚，真正重要的東西，用眼睛是看不見的。」<br>比比搖著尾巴，靠在小王子腳邊。<br><br>你一共找回了 <b>${total}/15</b> 片玫瑰花瓣${total === 15 ? '，玫瑰一定會很開心！' : '。再回去找找看吧！'}`;
}
let fading = false;
function fade(fn) { if (fading) return; fading = true; const f = $('fade'); f.style.opacity = 1; setTimeout(() => { fn(); f.style.opacity = 0; fading = false; }, auto.on ? 30 : 450); }

$('bStart').onclick = () => { audio.start(); startStage(Math.min(save.unlocked, STAGES.length) - 1); };
$('bGo').onclick = go;
$('bPause').onclick = togglePause; $('bResume').onclick = togglePause;
$('bMute').onclick = () => { $('bMute').textContent = audio.toggleMute() ? '✕' : '♪'; };
$('bRetry').onclick = $('bRetry2').onclick = $('bAgain').onclick = () => startStage(S.stage);
$('bMenu').onclick = $('bMenu2').onclick = $('bMenu3').onclick = () => fade(toTitle);
$('bNext').onclick = () => startStage(Math.min(S.stage + 1, STAGES.length - 1));
$('bEnd').onclick = () => fade(toTitle);

// ------------------------------------------------------------------ loop
let last = performance.now(), acc = 0;
function frame(now) {
  requestAnimationFrame(frame);
  let dt = Math.min(0.1, (now - last) / 1000); last = now;
  dt *= Q.timeScale;
  S.t += dt;
  if (S.mode === 'play' || S.mode === 'won') {
    readInput();
    acc += dt; let n = 0;
    while (acc >= FIX && n < 40) {
      if (S.mode === 'won') { input.x = input.z = 0; }
      step(FIX); acc -= FIX; n++; if (auto.on && S.mode === 'play') autopilot();
      if (S.mode !== 'play' && S.mode !== 'won') break;
    }
    if (n >= 40) acc = 0;
    renderHud();
  } else if (S.mode === 'title' || S.mode === 'intro') { world.step(dt); S.time += dt; for (const b of S.bars) b.a += b.speed * dt; for (const c of S.phases) c.solid = phaseSolid(c.set, world.time); }
  if (toastT > 0 && (toastT -= dt) <= 0) $('toast').classList.remove('show');
  if (sayT > 0 && (sayT -= dt) <= 0) $('say').classList.remove('show');
  visuals(Math.min(dt, 0.05)); updateFx(dt); updateCamera(Math.min(dt, 0.05));
  MD.grassTime.value = S.t;
  composer.render();
}

// ------------------------------------------------------------------ debug / test hooks
const Q = window.Q = {
  THREE, S, P, world, auto, cam, scene, prince, fox, bibi, save, STAGES, timeScale: 1, cleared: [], fails: 0, events: [],
  start: i => startStage(i), go, toTitle,
  autoplay(on = true) { auto.on = on; },
  teleport(x, y, z) { resetPlayer(V3(x, y, z), P.yaw, false); },
};

toTitle();
$('loading').classList.add('hidden');
requestAnimationFrame(frame);
