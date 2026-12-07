import * as THREE from 'three';
import { Audio } from './audio.js';
import * as MD from './models.js';
import { LEVELS, playEnding } from './levels.js';
import { createCombat } from './combat.js';
import { EffectComposer } from '../lib/addons/postprocessing/EffectComposer.js';
import { RenderPass } from '../lib/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from '../lib/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from '../lib/addons/postprocessing/OutputPass.js';
import { RoomEnvironment } from '../lib/addons/environments/RoomEnvironment.js';

const $ = id => document.getElementById(id);
const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const UP = new THREE.Vector3(0, 1, 0);

// save slot: storage can be blocked inside sandboxed frames, so never let it throw
const store = (() => {
  let mem = null;
  const ls = () => { try { return window.localStorage; } catch { return null; } };
  return {
    get() { try { return JSON.parse(ls()?.getItem('lp-progress') || mem || 'null'); } catch { return null; } },
    set(v) { mem = v; try { ls()?.setItem('lp-progress', v); } catch { } },
    clear() { mem = null; try { ls()?.removeItem('lp-progress'); } catch { } },
  };
})();

// ---------------------------------------------------------------- renderer
const canvas = $('game');
let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas, antialias: devicePixelRatio < 2, powerPreference: 'high-performance' }); }
catch (e) {
  $('loading').innerHTML = '這個瀏覽器無法啟用 3D（WebGL）。<br>請改用最新版的 Chrome、Edge 或 Safari，或在新分頁開啟。';
  throw e;
}
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 0.95;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 0.05, 900);
// image-based lighting: soft studio fill + reflections
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.4;
// cinematic post: bloom + filmic tone mapping
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth / 2, innerHeight / 2), 0.45, 0.5, 1.1);
composer.addPass(bloom);
composer.addPass(new OutputPass());
addEventListener('resize', () => { renderer.setSize(innerWidth, innerHeight); composer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); });

// ---------------------------------------------------------------- sky
const skyMat = new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false,
  uniforms: { uUp: { value: V3().set(0, 1, 0) }, uSun: { value: V3().set(1, 0, 0) }, uDay: { value: 0 }, uSpace: { value: 0 } },
  vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); gl_Position.z = gl_Position.w; }`,
  fragmentShader: `
    varying vec3 vDir; uniform vec3 uUp, uSun; uniform float uDay, uSpace;
    float h21(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 45758.5); }
    void main(){
      vec3 d = normalize(vDir); float h = dot(d, uUp); float s = max(dot(d, uSun), 0.);
      vec3 night = mix(vec3(.18,.14,.42), vec3(.05,.06,.24), smoothstep(-.3,.9,h));
      vec3 day = mix(vec3(.68,.83,1.), vec3(.20,.46,.96), smoothstep(-.2,.7,h));
      vec3 dusk = mix(vec3(1.,.50,.42), vec3(.48,.28,.72), smoothstep(-.15,.65,h));
      float dayT = smoothstep(-.15,.45,uDay), duskT = 1. - smoothstep(0., .45, abs(uDay - .05));
      vec3 col = mix(night, day, dayT); col = mix(col, dusk, duskT * .85);
      col += vec3(1.,.75,.45) * pow(s, 12.) * (.12 + duskT * .3) * (1. - uSpace*.6);
      col += vec3(4.,3.4,2.6) * smoothstep(.9985, .9993, s);
      // soft nebula washes (watercolor-ish)
      float n = sin(d.x*3.1+d.y*1.7)*sin(d.z*2.3-d.y*2.9)*.5+.5;
      col += vec3(.35,.14,.45) * n * (1.-dayT) * .3;
      col = mix(col, mix(vec3(.06,.08,.22), vec3(.22,.14,.38), n), uSpace);
      col = pow(max(col, 0.), vec3(2.2)) * 0.8; // authored in sRGB -> linear HDR
      gl_FragColor = vec4(col, 1.);
      #include <colorspace_fragment>
    }`
});
const sky = new THREE.Mesh(new THREE.SphereGeometry(500, 32, 16), skyMat); sky.renderOrder = -2; sky.frustumCulled = false;
scene.add(sky);

const starField = (() => {
  const N = 1800, pos = new Float32Array(N * 3), size = new Float32Array(N), ph = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const v = V3().randomDirection().multiplyScalar(420); pos.set([v.x, v.y, v.z], i * 3);
    size[i] = Math.pow(Math.random(), 3) * 7 + 1.5; ph[i] = Math.random() * 6.28;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('size', new THREE.BufferAttribute(size, 1)); g.setAttribute('ph', new THREE.BufferAttribute(ph, 1));
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uOp: { value: 1 }, uLaugh: { value: 0 } },
    vertexShader: `attribute float size, ph; uniform float uTime, uLaugh; varying float vA;
      void main(){ vec4 mv = modelViewMatrix * vec4(position,1.); gl_Position = projectionMatrix * mv; gl_Position.z = gl_Position.w*.9999;
      float tw = .6 + .4*sin(uTime*(1.5+uLaugh*6.)+ph*7.);
      vA = tw; gl_PointSize = size * (1. + uLaugh*.8*tw) * (300. / -mv.z) * .9; }`,
    fragmentShader: `uniform float uOp; varying float vA;
      void main(){ vec2 c = gl_PointCoord-.5; float d = length(c);
      float star = max(0., 1. - d*2.); float cross = max(0., 1.-abs(c.x)*14.) * max(0., 1.-abs(c.y)*2.) + max(0., 1.-abs(c.y)*14.) * max(0., 1.-abs(c.x)*2.);
      float a = (pow(star, 2.5) + cross*.5) * vA * uOp; gl_FragColor = vec4(vec3(1., .95, .8) * a, a); }`
  });
  const p = new THREE.Points(g, m); p.frustumCulled = false; p.renderOrder = -1; scene.add(p); return p;
})();

// ---------------------------------------------------------------- lights
const hemi = new THREE.HemisphereLight(0xfff4e0, 0x4a4070, 0.6); scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff0d8, 3.2); sun.castShadow = true;
// cool rim light from behind the subject (relative to camera) for that animated-film edge glow
const rim = new THREE.DirectionalLight(0x9ac8ff, 1.6); scene.add(rim); scene.add(rim.target);
sun.shadow.mapSize.setScalar(innerWidth > 900 ? 2048 : 1024); sun.shadow.bias = -0.0008; sun.shadow.normalBias = 0.03;
scene.add(sun); scene.add(sun.target);

// ---------------------------------------------------------------- audio & state
const audio = new Audio();
const keys = {};
const G = {
  THREE, MD, scene, camera, audio,
  planet: null, group: null, mode: 'title',
  player: { up: V3().set(0, 1, 0), fwd: V3().set(0, 0, 1), speed: 0, maxSpeed: 2.4, locked: false, radius: 0.25, holding: false, wind: 0, reach: 0, lift: 0 },
  cam: { ref: V3().set(0, 0, 1), dist: 5.5, pitch: 0.55, override: null, lastDrag: -10 },
  sunDir: V3().set(1, 0.4, 0.3).normalize(), sunAxis: V3().set(0, 1, 0.2).normalize(), sunSpeed: 0, dayOverride: null,
  interacts: [], markers: [], waiters: [], updaters: [], obstacles: [],
  stars: 0, time: 0, hint: null, levelIndex: 0, timeScale: 1,
};
window.G = G; G.LEVELS = LEVELS;
const prince = MD.makePrince(); G.prince = prince;
const princeWorld = V3();
const C = createCombat(G);

// floating fairy dust around the hero: world-stable sparkles that wrap in a box
const dust = (() => {
  const N = 220, pos = new Float32Array(N * 3), ph = new Float32Array(N), col = new Float32Array(N * 3);
  const pal = [[1, .85, .45], [1, .6, .8], [.7, .85, 1]];
  for (let i = 0; i < N; i++) { pos.set([Math.random() * 12, Math.random() * 12, Math.random() * 12], i * 3); ph[i] = Math.random() * 6.28; col.set(pal[i % 3], i * 3); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('ph', new THREE.BufferAttribute(ph, 1)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uOrigin: { value: V3() }, uOp: { value: 0 } },
    vertexShader: `attribute float ph; attribute vec3 color; uniform float uTime; uniform vec3 uOrigin; varying float vA; varying vec3 vC;
      void main(){ vec3 p = position + vec3(sin(uTime*.3+ph)*.6, uTime*.25, cos(uTime*.27+ph)*.6);
        p = mod(p - uOrigin, 12.) - 6. + uOrigin;
        vec4 mv = viewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * mv;
        float d = length(p - uOrigin); vA = (.5 + .5*sin(uTime*3.+ph*5.)) * smoothstep(6., 3., d) * smoothstep(1.5, 3., -mv.z); vC = color;
        gl_PointSize = min(7., (2. + 3.*fract(ph)) * (12. / -mv.z)); }`,
    fragmentShader: `uniform float uOp; varying float vA; varying vec3 vC; void main(){ float d = length(gl_PointCoord-.5); float a = pow(max(0., 1.-d*2.), 2.) * vA * uOp; gl_FragColor = vec4(vC*a, a); }`
  });
  const p = new THREE.Points(g, m); p.frustumCulled = false; scene.add(p); return p;
})();

// ---------------------------------------------------------------- planet / level helpers
G.setPlanet = opts => {
  const pl = MD.makePlanet(opts); pl.mesh.castShadow = true; G.group.add(pl.mesh); G.planet = pl;
  G.player.maxSpeed = opts.speed || 2.2;
  G.cam.dist = opts.camDist || Math.min(4 + pl.radius * 0.5, 8);
  return pl;
};
G.place = (obj, dir, offset = 0, yaw = 0, parent = G.group) => { MD.placeOn(G.planet, obj, dir, offset, yaw); parent.add(obj); return obj; };
G.obstacle = (dir, worldRadius) => { const o = { dir: dir.clone().normalize(), ang: worldRadius / G.planet.radius }; G.obstacles.push(o); return o; };
G.onUpdate = fn => { G.updaters.push(fn); return fn; };
G.worldPos = (obj, out = V3()) => obj.getWorldPosition(out);
G.princePos = () => princeWorld.clone();
G.distTo = obj => princeWorld.distanceTo(obj.isVector3 ? obj : obj.getWorldPosition(V3()));
G.facePlayer = (obj, rate = 1) => {
  // rotate obj around its local up so that its +Z faces the prince
  const p = obj.worldToLocal(princeWorld.clone()); const a = Math.atan2(p.x, p.z);
  obj.rotateY(a * rate);
};
G.wait = s => new Promise(r => setTimeout(r, s * 1000));
G.waitFor = pred => new Promise(r => G.waiters.push({ pred, r }));
G.addInteract = it => { it.enabled ??= () => true; it.radius ??= 1.1; G.interacts.push(it); it.remove = () => { G.interacts = G.interacts.filter(x => x !== it); }; return it; };
G.mark = (obj, height = 1.2) => {
  const s = MD.makeStar(0.55); s.renderOrder = 5; scene.add(s);
  const m = { obj, height, s, remove() { scene.remove(s); G.markers = G.markers.filter(x => x !== m); } };
  G.markers.push(m); return m;
};
G.setPlayer = (dir, faceDir) => {
  G.player.up.copy(dir).normalize();
  const f = (faceDir || V3().set(0, 1, 0)).clone(); f.addScaledVector(G.player.up, -f.dot(G.player.up));
  if (f.lengthSq() < 1e-4) f.set(1, 0, 0).addScaledVector(G.player.up, -G.player.up.x);
  G.player.fwd.copy(f.normalize()); G.cam.ref.copy(G.player.fwd); G.player.speed = 0;
  snapCamera = true;
};
// particle burst
const bursts = [];
G.burst = (pos, color = 0xffe27a, n = 14, spread = 1.5) => {
  for (let i = 0; i < n; i++) {
    const s = MD.glowSprite(color, 0.35 + Math.random() * 0.3); s.position.copy(pos); scene.add(s);
    bursts.push({ s, v: V3().randomDirection().multiplyScalar(spread * (0.5 + Math.random())), life: 1 });
  }
};
function updateBursts(dt) {
  for (let i = bursts.length - 1; i >= 0; i--) {
    const b = bursts[i]; b.life -= dt * 1.2; b.s.position.addScaledVector(b.v, dt); b.v.multiplyScalar(0.96);
    b.s.material.opacity = Math.max(0, b.life); if (b.life <= 0) { scene.remove(b.s); bursts.splice(i, 1); }
  }
}
G.addStar = (n = 1) => { G.stars += n; $('starCount').textContent = G.stars; const el = $('stars'); el.animate([{ transform: 'scale(1.25)' }, { transform: 'scale(1)' }], { duration: 300 }); };

// ---------------------------------------------------------------- HUD
G.chapter = t => { $('chapter').textContent = t; };
let quests = [];
function renderQuests() {
  const el = $('quests');
  if (!quests.length) { el.innerHTML = ''; return; }
  el.innerHTML = '<h3>✦ 要做的事</h3>' + quests.map(q => `<div class="q ${q.done ? 'done' : ''}"><span class="box"></span><span>${q.text}${q.total ? ` (${Math.min(q.n || 0, q.total)}/${q.total})` : ''}</span></div>`).join('');
}
G.setQuests = list => { quests = list.map(q => ({ n: 0, done: false, ...q })); renderQuests(); };
G.quest = (id, patch) => {
  const q = quests.find(q => q.id === id); if (!q) return;
  const wasDone = q.done; Object.assign(q, patch);
  if (q.total && q.n >= q.total) q.done = true;
  if (q.done && !wasDone) audio.sfx('done');
  renderQuests(); return q;
};
G.addQuest = q => { quests.push({ n: 0, done: false, ...q }); renderQuests(); };
G.questDone = id => quests.find(q => q.id === id)?.done;
let toastTimer;
G.toast = (t, dur = 2.4) => { const el = $('toast'); el.textContent = t; el.style.opacity = 1; clearTimeout(toastTimer); toastTimer = setTimeout(() => el.style.opacity = 0, dur * 1000); };
G.fade = (to, color = '#000', ms = 1200) => new Promise(r => { const f = $('fade'); f.style.transition = `opacity ${ms}ms ease`; f.style.background = color; requestAnimationFrame(() => f.style.opacity = to); setTimeout(r, ms + 30); });

// ---------------------------------------------------------------- dialog
let dialog = null;
const dEl = $('dialog'), dName = dEl.querySelector('.name'), dText = dEl.querySelector('.text'), dOpts = dEl.querySelector('.opts'), dNext = dEl.querySelector('.next');
const dialogQueue = [];
function openDialog(name, text, opts) {
  // never stomp on a dialog that is already open: queue behind it
  if (dialog) return new Promise(r => dialogQueue.push(r)).then(() => openDialog(name, text, opts));
  return new Promise(resolve => {
    dEl.classList.remove('hidden'); dName.textContent = name; dName.style.display = name ? '' : 'none';
    dText.textContent = ''; dOpts.innerHTML = ''; dNext.style.display = 'none';
    dialog = { text, i: 0, done: false, opts, resolve, sel: 0, acc: 0 };
  });
}
function finishTyping() {
  const d = dialog; d.i = d.text.length; dText.textContent = d.text; d.done = true;
  if (d.opts) {
    d.opts.forEach((o, k) => {
      const b = document.createElement('button'); b.textContent = o; if (k === 0) b.classList.add('sel');
      b.onclick = e => { e.stopPropagation(); closeDialog(k); }; dOpts.appendChild(b);
    });
  } else dNext.style.display = '';
}
function closeDialog(v) { const d = dialog; dialog = null; dEl.classList.add('hidden'); audio.sfx('click'); d.resolve(v); const n = dialogQueue.shift(); if (n) n(); }
function advanceDialog() {
  if (!dialog) return false;
  if (!dialog.done) finishTyping(); else if (!dialog.opts) closeDialog();
  else closeDialog(dialog.sel);
  return true;
}
function updateDialog(dt) {
  if (!dialog || dialog.done) return;
  dialog.acc += dt * 32;
  while (dialog.acc >= 1 && dialog.i < dialog.text.length) { dialog.i++; dialog.acc--; if (dialog.i % 3 === 0) audio.sfx('blip'); }
  dText.textContent = dialog.text.slice(0, dialog.i);
  if (dialog.i >= dialog.text.length) finishTyping();
}
dEl.addEventListener('click', () => advanceDialog());
G.say = async (name, ...lines) => { for (const l of lines) await openDialog(name, l); };
G.choose = (name, text, opts) => openDialog(name, text, opts);
let narrSkip = false, narrating = false;
addEventListener('pointerdown', () => { if (narrating) narrSkip = true; });
addEventListener('keydown', e => { if (narrating && ['KeyE', 'Space', 'Enter', 'KeyJ'].includes(e.code)) narrSkip = true; });
G.narrate = async (lines, hold = 2.6) => {
  narrating = true;
  const p = $('narration').querySelector('p');
  for (const l of lines) {
    p.textContent = l; p.style.opacity = 1; narrSkip = false;
    const until = performance.now() + (hold + l.length * 0.045) * 1000;
    while (performance.now() < until && !narrSkip) await G.wait(0.05);
    p.style.opacity = 0; await G.wait(narrSkip ? 0.4 : 1.1);
  }
  narrating = false;
};
G.busy = () => !!dialog;

// ---------------------------------------------------------------- input
addEventListener('keydown', e => {
  keys[e.code] = true;
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  if (e.repeat) return;
  if (dialog && dialog.done && dialog.opts) {
    if (['ArrowUp', 'KeyW'].includes(e.code)) dialog.sel = (dialog.sel + dialog.opts.length - 1) % dialog.opts.length;
    if (['ArrowDown', 'KeyS'].includes(e.code)) dialog.sel = (dialog.sel + 1) % dialog.opts.length;
    [...dOpts.children].forEach((b, k) => b.classList.toggle('sel', k === dialog.sel));
    const num = parseInt(e.key); if (num >= 1 && num <= dialog.opts.length) { closeDialog(num - 1); return; }
  }
  if (['KeyE', 'Enter'].includes(e.code)) action();
  else if (e.code === 'Space') { if (!advanceDialog()) C.dash(); }
  else if (e.code === 'KeyJ') { if (!advanceDialog()) C.attack(); }
  else if (['KeyK', 'ShiftLeft', 'ShiftRight'].includes(e.code)) C.dash();
  else if (['KeyL', 'KeyQ'].includes(e.code)) C.skill();
  else if (e.code === 'KeyF') C.foxSkill();
});
addEventListener('keyup', e => { keys[e.code] = false; });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
function action() { if (advanceDialog()) return; tryInteract(); }

let drag = null;
canvas.addEventListener('pointerdown', e => {
  if (e.pointerType !== 'mouse') return;
  // left click attacks (or advances dialog); right / middle drag turns the camera. Left drag also turns it.
  drag = { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, btn: e.button, moved: false };
  if (e.button === 0) { if (!advanceDialog()) C.attack(); }
});
canvas.addEventListener('contextmenu', e => e.preventDefault());
addEventListener('pointermove', e => {
  if (!drag || e.pointerType !== 'mouse') return;
  if (!drag.moved && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < 6) return;
  drag.moved = true;
  rotateCam(e.clientX - drag.x, e.clientY - drag.y); drag.x = e.clientX; drag.y = e.clientY;
});
addEventListener('pointerup', e => { if (e.pointerType === 'mouse') drag = null; });
canvas.addEventListener('wheel', e => { G.cam.dist = THREE.MathUtils.clamp(G.cam.dist * (1 + Math.sign(e.deltaY) * 0.1), 2.2, 16); }, { passive: true });
function rotateCam(dx, dy) {
  G.cam.ref.applyAxisAngle(G.player.up, -dx * 0.006);
  G.cam.pitch = THREE.MathUtils.clamp(G.cam.pitch + dy * 0.004, 0.05, 1.35);
  G.cam.lastDrag = G.time;
}
// touch
const stick = { id: null, ox: 0, oy: 0, x: 0, y: 0 }, look = { id: null, x: 0, y: 0 };
const stickEl = $('stick'), knob = stickEl.querySelector('i');
addEventListener('touchstart', e => {
  document.body.classList.add('touch');
  for (const t of e.changedTouches) {
    if (t.target.closest('#dialog, button')) continue;
    if (t.clientX < innerWidth * 0.45 && stick.id === null) {
      Object.assign(stick, { id: t.identifier, ox: t.clientX, oy: t.clientY, x: 0, y: 0 });
      stickEl.style.display = 'block'; stickEl.style.left = (t.clientX - 60) + 'px'; stickEl.style.top = (t.clientY - 60) + 'px';
    } else if (look.id === null) Object.assign(look, { id: t.identifier, x: t.clientX, y: t.clientY, t0: performance.now(), sx: t.clientX, sy: t.clientY });
  }
}, { passive: true });
addEventListener('touchmove', e => {
  for (const t of e.changedTouches) {
    if (t.identifier === stick.id) {
      let dx = t.clientX - stick.ox, dy = t.clientY - stick.oy; const l = Math.hypot(dx, dy), m = 50;
      if (l > m) { dx *= m / l; dy *= m / l; }
      stick.x = dx / m; stick.y = dy / m; knob.style.transform = `translate(${dx}px,${dy}px)`;
    } else if (t.identifier === look.id) { rotateCam((t.clientX - look.x) * 1.4, (t.clientY - look.y) * 1.4); look.x = t.clientX; look.y = t.clientY; }
  }
}, { passive: true });
addEventListener('touchend', e => {
  for (const t of e.changedTouches) {
    if (t.identifier === stick.id) { stick.id = null; stick.x = stick.y = 0; stickEl.style.display = 'none'; knob.style.transform = ''; }
    if (t.identifier === look.id) {
      look.id = null;
      if (performance.now() - look.t0 < 250 && Math.hypot(t.clientX - look.sx, t.clientY - look.sy) < 12 && dialog) advanceDialog();
    }
  }
});
$('actbtn').addEventListener('click', e => { e.stopPropagation(); action(); });
const tb = (id, fn) => $(id).addEventListener('touchstart', e => { e.preventDefault(); e.stopPropagation(); fn(); }, { passive: false });
tb('tAtk', () => { if (!advanceDialog()) C.attack(); }); tb('tDash', () => C.dash()); tb('tSkill', () => C.skill()); tb('tFox', () => C.foxSkill());
$('muteBtn').addEventListener('click', () => { $('muteBtn').textContent = audio.toggleMute() ? '✕' : '♪'; });

function inputVec() {
  let x = 0, z = 0;
  if (keys.KeyW || keys.ArrowUp) z += 1; if (keys.KeyS || keys.ArrowDown) z -= 1;
  if (keys.KeyA || keys.ArrowLeft) x -= 1; if (keys.KeyD || keys.ArrowRight) x += 1;
  x += stick.x; z -= stick.y;
  const l = Math.hypot(x, z); if (l > 1) { x /= l; z /= l; }
  return { x, z };
}
G.input = inputVec;
// the input as a world-space tangent direction on the planet (or null)
G.inputDir = () => {
  const { x, z } = inputVec(); if (Math.hypot(x, z) < 0.1) return null;
  const up = G.player.up, ref = G.cam.ref.clone().addScaledVector(up, -G.cam.ref.dot(up)).normalize();
  return ref.multiplyScalar(z).addScaledVector(V3().crossVectors(ref, up), x).normalize();
};

// ---------------------------------------------------------------- player on sphere
const tmp = V3(), tmp2 = V3(), axis = V3(), mtx = new THREE.Matrix4();
function rotateAround(v, ax, ang) { return v.applyAxisAngle(ax, ang); }
function updatePlayer(dt) {
  const p = G.player, pl = G.planet; if (!pl) return;
  const up = p.up, camRef = G.cam.ref;
  camRef.addScaledVector(up, -camRef.dot(up)).normalize();
  const camRight = tmp2.crossVectors(camRef, up);
  let { x, z } = (p.locked || dialog || G.cam.override || C.downed) ? { x: 0, z: 0 } : inputVec();
  const desired = tmp.copy(camRef).multiplyScalar(z).addScaledVector(camRight, x);
  let mag = desired.length();
  const slow = (C.swingT >= 0 ? 0.3 : 1) * (C.castT > 0 ? 0.15 : 1);
  const target = mag > 0.05 ? p.maxSpeed * Math.min(1, mag) * slow : 0;
  if (C.dashT > 0) { C.dashT -= dt; p.speed = 9; mag = 0; }
  else p.speed = THREE.MathUtils.lerp(p.speed, target, 1 - Math.exp(-10 * dt));
  if (mag > 0.05 && C.swingT < 0) {
    desired.normalize();
    // turn smoothly; handle reversal by stepping through a perpendicular
    if (p.fwd.dot(desired) < -0.95) desired.add(tmp2.crossVectors(up, p.fwd).multiplyScalar(0.3)).normalize();
    p.fwd.lerp(desired, 1 - Math.exp(-12 * dt));
  }
  p.fwd.addScaledVector(up, -p.fwd.dot(up)).normalize();
  if (p.speed > 0.001) {
    const ang = p.speed * dt / pl.radius;
    axis.crossVectors(up, p.fwd).normalize();
    rotateAround(up, axis, ang); rotateAround(p.fwd, axis, ang); rotateAround(camRef, axis, ang);
  }
  // obstacles
  for (const o of G.obstacles) {
    const d = up.angleTo(o.dir), min = o.ang + p.radius / pl.radius;
    if (d < min && d > 1e-5) { axis.crossVectors(o.dir, up).normalize(); rotateAround(up, axis, min - d); }
  }
  up.normalize(); p.fwd.addScaledVector(up, -p.fwd.dot(up)).normalize();
  // camera auto-follow when walking
  if (p.speed > 0.3 && G.time - G.cam.lastDrag > 1.2 && p.fwd.dot(camRef) > -0.3) camRef.lerp(p.fwd, dt * 0.9 * (p.speed / p.maxSpeed)).normalize();
  // pose
  const r = prince.root;
  r.position.copy(up).multiplyScalar(pl.heightAt(up) - 0.02 + (p.lift || 0));
  mtx.makeBasis(axis.crossVectors(up, p.fwd), up, p.fwd); r.quaternion.setFromRotationMatrix(mtx);
  prince.update(dt, Math.min(1, p.speed / 2.2), { holding: p.holding, wind: p.wind, reach: p.reach, noSword: !C.enabled && !C.showSword, ...C.princePose() });
  r.getWorldPosition(princeWorld);
}

let snapCamera = true;
const camPos = V3(), camLook = V3(), camUp = V3().set(0, 1, 0);
function updateCamera(dt) {
  const p = G.player, c = G.cam;
  let pos, look, up;
  if (c.override) { ({ pos, look } = c.override); up = c.override.up || p.up; }
  else {
    const base = princeWorld;
    pos = V3().copy(base).addScaledVector(c.ref, -c.dist * Math.cos(c.pitch)).addScaledVector(p.up, c.dist * Math.sin(c.pitch) + 0.6);
    look = V3().copy(base).addScaledVector(p.up, 0.75);
    up = p.up;
    // keep above surface
    if (G.planet) { const h = G.planet.heightAt(tmp.copy(pos).normalize()) + 0.4; if (pos.length() < h) pos.setLength(h); }
  }
  const k = snapCamera ? 1 : 1 - Math.exp(-(c.override?.speed || 5) * dt);
  camPos.lerp(pos, k); camLook.lerp(look, k); camUp.lerp(up, k).normalize();
  snapCamera = false;
  camera.position.copy(camPos); camera.up.copy(camUp); camera.lookAt(camLook);
}

// ---------------------------------------------------------------- interact
const promptEl = $('prompt');
let current = null;
function updateInteract() {
  current = null;
  if (!dialog && !G.player.locked && G.mode === 'level' && !G.cam.override) {
    let best = Infinity;
    for (const it of G.interacts) {
      if (!it.enabled()) continue;
      const pos = it.pos ? it.pos() : it.target.getWorldPosition(tmp);
      const d = princeWorld.distanceTo(pos);
      if (d < it.radius && d < best) { best = d; current = it; }
    }
  }
  if (current) {
    const label = typeof current.label === 'function' ? current.label() : current.label;
    promptEl.innerHTML = `<kbd>${document.body.classList.contains('touch') ? '按鈕' : 'E'}</kbd>${label}`; promptEl.classList.remove('hidden');
  } else promptEl.classList.add('hidden');
}
async function tryInteract() {
  if (!current || G.interactBusy) return;
  const it = current; G.interactBusy = true;
  try { await it.action(); } finally { G.interactBusy = false; }
}

// ---------------------------------------------------------------- hint arrow
const arrowEl = $('arrow');
function updateHint() {
  let t = G.hint;
  if (t && !t.isVector3) t = t.getWorldPosition(V3());
  if (!t || G.mode !== 'level' || dialog || G.cam.override || princeWorld.distanceTo(t) < 3) { arrowEl.classList.add('hidden'); return; }
  // on-screen and close-ish? hide
  const sp = t.clone().project(camera);
  if (sp.z < 1 && Math.abs(sp.x) < 0.8 && Math.abs(sp.y) < 0.8 && princeWorld.distanceTo(t) < 9) { arrowEl.classList.add('hidden'); return; }
  arrowEl.classList.remove('hidden');
  const v = tmp.copy(t).sub(princeWorld); const up = G.player.up; v.addScaledVector(up, -v.dot(up));
  const right = tmp2.crossVectors(G.cam.ref, up);
  const ang = Math.atan2(v.dot(right), v.dot(G.cam.ref));
  arrowEl.style.transform = `rotate(${ang}rad)`;
}

// ---------------------------------------------------------------- markers
function updateMarkers(dt) {
  for (const m of G.markers) {
    const wp = m.obj.getWorldPosition(tmp), up = tmp2.copy(wp).normalize();
    if (wp.lengthSq() < 1e-6) up.set(0, 1, 0);
    m.s.position.copy(wp).addScaledVector(up, m.height + Math.sin(G.time * 3) * 0.08);
    m.s.userData.spin.rotation.z = Math.sin(G.time * 2.2) * 0.35; m.s.quaternion.copy(camera.quaternion);
  }
}

// ---------------------------------------------------------------- level flow
function clearLevel() {
  if (G.group) scene.remove(G.group);
  G.group = new THREE.Group(); scene.add(G.group);
  G.interacts = []; G.markers.forEach(m => scene.remove(m.s)); G.markers = []; G.updaters = []; G.obstacles = []; G.waiters = [];
  G.hint = null; G.planet = null; G.cam.override = null; G.dayOverride = null; G.sunSpeed = 0; G.timeScale = 1;
  G.player.holding = false; G.player.locked = false; G.player.wind = 0; G.player.reach = 0; G.player.lift = 0;
  skyMat.uniforms.uSpace.value = 0; starField.material.uniforms.uLaugh.value = 0;
  C.reset();
  G.setQuests([]);
}
G.clearLevel = clearLevel;

async function runLevel(i) {
  const L = LEVELS[i]; G.levelIndex = i;
  store.set(JSON.stringify({ level: i, stars: G.stars, shards: G.shards || 0, combat: C.save() }));
  clearLevel(); G.mode = 'level';
  G.group.add(prince.root);
  L.build(G);
  C.attachFox(true);
  G.chapter(L.chapter); audio.setMood(L.mood || 'home');
  $('hud').classList.remove('hidden');
  updatePlayer(0); snapCamera = true; updateCamera(0);
  await G.fade(0, '#000', 1400);
  await L.run(G);
}

// ---------------------------------------------------------------- travel between planets
G.travel = async (dest) => {
  G.mode = 'travel'; clearLevel(); audio.setMood('space'); audio.sfx('whoosh');
  G.chapter('✦ 在星星之間旅行 ✦');
  G.setQuests([{ id: 'stars', text: '沿途收集星星', n: 0, total: 0 }]);
  skyMat.uniforms.uSpace.value = 1; starField.material.uniforms.uOp.value = 1;
  const grp = G.group;
  const rig = new THREE.Group(); grp.add(rig); rig.add(prince.root);
  prince.root.position.set(0, -0.9, 0); prince.root.quaternion.identity(); prince.root.rotation.y = Math.PI;
  const birds = []; const lineGeo = new THREE.BufferGeometry(); const linePos = new Float32Array(10 * 6);
  lineGeo.setAttribute('position', new THREE.BufferAttribute(linePos, 3));
  const lines = new THREE.LineSegments(lineGeo, new THREE.LineBasicMaterial({ color: 0xf4ecd8, transparent: true, opacity: 0.7 }));
  lines.frustumCulled = false; grp.add(lines);
  for (let i = 0; i < 10; i++) { const b = MD.makeBird(i % 3 ? 0xf4f0e8 : 0xd8d0e8); b.root.rotation.y = Math.PI; rig.add(b.root); b.off = V3((Math.random() - 0.5) * 1.6, 0.9 + Math.random() * 0.8, (Math.random() - 0.5) * 1.2); b.ph = Math.random() * 6; birds.push(b); }
  // the fox rides along, hugging the prince
  const fx = C.fox.m; rig.add(fx.root); fx.root.visible = true; fx.root.position.set(0.3, -1.05, 0.15); fx.root.quaternion.identity(); fx.root.rotation.set(0.3, Math.PI - 0.4, 0); fx.root.scale.setScalar(0.85);
  hemi.intensity = 0.7; sun.intensity = 3;
  const lightDir = V3().set(0.5, 1, 0.6).normalize();
  const items = []; const SPEED = 26; const DUR = 24;
  let t = 0, spawnT = 0, px = 0, py = 0, vx = 0, vy = 0, got = 0;
  // passing decorations: tiny planets, a baobab-covered one, comet
  const decos = [];
  const addDeco = (obj, x, y, z, spin = 0.2) => { obj.position.set(x, y, z); grp.add(obj); decos.push({ obj, spin }); };
  const mk = (r, cols, seed) => MD.makePlanet({ radius: r, colors: cols, detail: 10, seed, amp: 0.08 }).mesh;
  const bp = mk(5, [0x9a8a6a, 0x7a6a4a, 0x6a8a4a], 3); for (let i = 0; i < 6; i++) { const tr = MD.makeBaobab(1.2); MD.placeOn({ heightAt: () => 5 }, tr, V3().randomDirection(), -0.2); bp.add(tr); }
  addDeco(bp, -16, 4, -260, 0.15);
  addDeco(mk(3, [0xc8a0d0, 0x9a7ab8], 7), 14, -6, -420, 0.3);
  addDeco(mk(2, [0x8ac0c0, 0x5a9a9a], 11), 9, 8, -150, 0.4);
  addDeco(mk(4, [0xe0b080, 0xc08a5a], 13), -12, -8, -560, 0.2);
  const destPl = MD.makePlanet({ radius: dest.radius || 4, colors: dest.colors, detail: 16, seed: dest.seed || 0, amp: 0.06 }).mesh;
  destPl.position.set(0, -2, -SPEED * DUR - 40); grp.add(destPl);
  const spawn = () => {
    const isStar = Math.random() < 0.72;
    const o = isStar ? MD.makeStar(1) : MD.makeRock(3 + Math.random() * 2, 0x8a7a8a);
    o.position.set((Math.random() - 0.5) * 12, (Math.random() - 0.5) * 7, -140);
    grp.add(o); items.push({ o, isStar, hit: false });
  };
  G.toast('用方向鍵 / WASD 引導鳥群，收集星星，避開隕石', 4);
  await G.fade(0, '#000', 900);
  while (t < DUR + 3.2) {
    const dt = await nextFrame();
    t += dt; spawnT -= dt;
    if (t < DUR - 2 && spawnT <= 0) { spawn(); spawnT = 0.28 + Math.random() * 0.25; }
    const { x, z } = inputVec();
    vx = THREE.MathUtils.lerp(vx, x * 9, 1 - Math.exp(-5 * dt)); vy = THREE.MathUtils.lerp(vy, z * 7, 1 - Math.exp(-5 * dt));
    px = THREE.MathUtils.clamp(px + vx * dt, -6, 6); py = THREE.MathUtils.clamp(py + vy * dt, -3.5, 3.5);
    rig.position.set(px, py + Math.sin(t * 1.6) * 0.15, 0); rig.rotation.z = -vx * 0.04; rig.rotation.x = vy * 0.03;
    prince.update(dt, 0, { holding: true, wind: 1 });
    fx.update(dt, 0.3, false, { hop: Math.sin(t * 3) * 0.03 });
    // birds & strings
    const hand = prince.hand.getWorldPosition(V3());
    birds.forEach((b, i) => {
      b.root.position.copy(b.off).add(V3(Math.sin(t * 2 + b.ph) * 0.15, Math.sin(t * 3 + b.ph) * 0.12, 0));
      b.update(dt, 14);
      const bw = b.root.getWorldPosition(V3());
      linePos.set([hand.x, hand.y, hand.z, bw.x, bw.y, bw.z], i * 6);
    });
    lineGeo.attributes.position.needsUpdate = true;
    for (let i = items.length - 1; i >= 0; i--) {
      const it = items[i]; it.o.position.z += SPEED * dt;
      if (it.isStar) { it.o.userData.spin.rotation.y += dt * 3; }
      else { it.o.rotation.x += dt; it.o.rotation.y += dt * 0.7; }
      const d = it.o.position.distanceTo(rig.position.clone().add(V3(0, 0.3, 0)));
      if (!it.hit && d < (it.isStar ? 1.2 : 1.1)) {
        it.hit = true;
        if (it.isStar) { got++; G.addStar(); audio.sfx('star'); G.burst(it.o.position.clone(), 0xffe27a, 10); grp.remove(it.o); items.splice(i, 1); G.quest('stars', { text: `沿途收集星星：${got}` }); continue; }
        else { audio.sfx('bad'); G.burst(it.o.position.clone(), 0xb0a0c0, 8); vx = -vx - Math.sign(px || 1) * 4; G.toast('哎呀！撞到隕石了', 1.2); }
      }
      if (it.o.position.z > 12) { grp.remove(it.o); items.splice(i, 1); }
    }
    decos.forEach(d => { d.obj.position.z += SPEED * 0.55 * dt; d.obj.rotation.y += d.spin * dt; });
    destPl.position.z += SPEED * dt; destPl.rotation.y += dt * 0.2;
    // camera
    G.cam.override = { pos: V3(px * 0.6, py * 0.6 + 1.2, 5.2), look: V3(px * 0.8, py * 0.8, -6), up: UP, speed: 4 };
    sun.position.copy(lightDir).multiplyScalar(20).add(rig.position); sun.target.position.copy(rig.position);
    if (t > DUR + 1.6 && !G._fading) { G._fading = true; G.fade(1, '#fff8e6', 1400); }
  }
  G._fading = false;
  G.mode = 'level';
};
let frameResolvers = [];
const nextFrame = () => new Promise(r => frameResolvers.push(r));

// ---------------------------------------------------------------- main loop
let last = performance.now();
const hudEl = $('hud');
const titleSpin = { a: 0 };
function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  G.time += dt;
  const sdt = dt * G.timeScale;
  if (G.sunSpeed) G.sunDir.applyAxisAngle(G.sunAxis, G.sunSpeed * sdt);

  if (G.mode === 'level' || G.mode === 'title') {
    if (G.mode === 'level') updatePlayer(dt);
    else if (G.planet) { // title: slowly spin
      if (!G.titleSpinOff) titleSpin.a += dt * 0.12;
      G.group.rotation.y = titleSpin.a;
      prince.update(dt, 0, { wind: 0.4, noSword: !C.showSword }); prince.root.getWorldPosition(princeWorld);
    }
    // lighting relative to player
    const up = G.mode === 'title' ? camera.up : G.player.up;
    const day = G.dayOverride ?? up.dot(G.sunDir);
    skyMat.uniforms.uUp.value.copy(up); skyMat.uniforms.uSun.value.copy(G.sunDir); skyMat.uniforms.uDay.value = day;
    const dayT = THREE.MathUtils.smoothstep(day, -0.25, 0.45);
    starField.material.uniforms.uOp.value = 1 - dayT * 0.85;
    sun.intensity = 0.5 + 3.0 * THREE.MathUtils.smoothstep(day, -0.35, 0.2);
    sun.color.setHex(0xff9a50).lerp(new THREE.Color(0xfff2dc), THREE.MathUtils.smoothstep(day, 0.0, 0.5));
    hemi.intensity = 0.75 + 0.15 * dayT;
    scene.environmentIntensity = 0.3 + 0.15 * dayT;
    hemi.color.setHex(0x8ea0ff).lerp(new THREE.Color(0xfff4e0), dayT);
    const sr = G.planet ? Math.min(G.planet.radius * 1.4, 8) : 6;
    const cam = sun.shadow.camera;
    if (cam.right !== sr) { cam.left = -sr; cam.right = sr; cam.top = sr; cam.bottom = -sr; cam.near = 0.5; cam.far = sr * 6; cam.updateProjectionMatrix(); }
    const center = G.planet && G.planet.radius > 6 ? princeWorld : V3();
    sun.position.copy(G.sunDir).multiplyScalar(sr * 3).add(center); sun.target.position.copy(center);
  }
  let cdt = dt; if (G.hitstop > 0) { G.hitstop -= dt; cdt = dt * 0.15; }
  for (const f of G.updaters) f(sdt, G.time);
  C.update(cdt);
  dust.material.uniforms.uTime.value = G.time; dust.material.uniforms.uOrigin.value.copy(princeWorld);
  dust.material.uniforms.uOp.value = THREE.MathUtils.lerp(dust.material.uniforms.uOp.value, G.mode === 'level' ? 1 : 0, dt * 2);
  hudEl.classList.toggle('combat', G.mode === 'level' && C.enabled);
  hudEl.classList.toggle('talking', !!dialog || G.cam.override !== null);
  updateCamera(dt);
  updateDialog(dt); updateInteract(); updateHint(); updateMarkers(dt); updateBursts(dt);
  for (let i = G.waiters.length - 1; i >= 0; i--) if (G.waiters[i].pred()) { const w = G.waiters[i]; G.waiters.splice(i, 1); w.r(); }
  const fr = frameResolvers; frameResolvers = []; fr.forEach(r => r(dt));
  sky.position.copy(camera.position); starField.position.copy(camera.position);
  starField.material.uniforms.uTime.value = G.time;
  G.starLaugh = starField.material.uniforms.uLaugh;
  // rim light sits opposite the camera, aimed at the prince
  rim.target.position.copy(camLook); rim.position.copy(camLook).multiplyScalar(2).sub(camera.position).addScaledVector(camera.up, 2);
  composer.render();
}

// ---------------------------------------------------------------- title & story
async function showTitle() {
  clearLevel(); G.mode = 'title';
  const pl = G.setPlanet({ radius: 2.2, colors: [0xf2b878, 0xdc8a4c, 0x9ab868], detail: 16 });
  const v = MD.makeVolcano(true, 0.7); MD.placeOn(pl, v.root, MD.sph(30, 120)); G.group.add(v.root); G.onUpdate(dt => v.update(dt));
  const rose = MD.makeRose(); rose.dome.visible = true; MD.placeOn(pl, rose.root, MD.sph(55, -40)); G.group.add(rose.root); G.onUpdate(dt => rose.update(dt));
  MD.placeOn(pl, prince.root, MD.sph(80, 20), -0.02, 0.4); G.group.add(prince.root);
  const fx = C.fox.m; fx.root.visible = true; MD.placeOn(pl, fx.root, MD.sph(72, 42), -0.02, -0.6); G.group.add(fx.root); G.onUpdate(dt => fx.update(dt, 0, true));
  G.sunDir.set(1, 0.2, 0.6).normalize();
  G.cam.override = { pos: V3(0, 1.6, 7.6), look: V3(0, 1.4, 0), up: UP };
  snapCamera = true;
  $('loading').classList.add('hidden'); $('title').classList.remove('hidden');
  const saved = store.get();
  if (saved && saved.level > 0 && saved.level < LEVELS.length) $('continueBtn').classList.remove('hidden');
  return new Promise(res => {
    $('startBtn').onclick = () => res({ level: 0, stars: 0 });
    $('continueBtn').onclick = () => res(saved);
  });
}

async function story() {
  const start = await showTitle();
  audio.start();
  $('title').classList.add('hidden');
  await G.fade(1, '#000', 1000);
  G.group.rotation.set(0, 0, 0);
  G.stars = start.stars || 0; $('starCount').textContent = G.stars;
  C.load(start.combat); G.shards = start.shards || 0;
  if (start.level === 0) {
    await G.narrate(['很久很久以前，有一個住在小行星上的小王子，和他最好的朋友——一隻小狐狸。', '有一天，一道「遺忘之影」掠過星空，把它碰到的星星和星球都染成了灰色。', '被遺忘的東西，會變成怪物。']);
  }
  for (let i = start.level; i < LEVELS.length; i++) {
    await runLevel(i);
    const next = LEVELS[i + 1];
    if (next) { await G.fade(1, '#000', 1000); await G.travel(next.preview); }
  }
  await playEnding(G);
  $('hud').classList.add('hidden');
  store.clear();
  $('endText').innerHTML = `等級 <b style="color:#f2c84b">${C.lvl}</b> · 擊退 <b style="color:#f2c84b">${C.kills}</b> 隻被遺忘的怪物 · 收集 <b style="color:#f2c84b">${G.stars}</b> 顆星星。<br>「當你在夜裡仰望星空，因為我住在其中一顆星星上，<br>因為我在其中一顆星星上笑著，所以對你來說，就好像所有的星星都在笑。」`;
  $('ending').classList.remove('hidden');
  $('againBtn').onclick = () => location.reload();
}

requestAnimationFrame(loop);
story();
