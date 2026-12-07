// 比比 — the real dog, the same way 毛球星球 does it: frames cut out of the owner's own
// video footage (assets/dog*.webp + assets/dog.json), shown as a camera-facing card.
// Which footage plays depends on the angle between where 比比 faces and the camera, like a
// turntable with five real viewpoints (front / three-quarter front / side / three-quarter
// back / back, mirrored for the other side). Viewpoint changes cross-fade between two
// layers, and the legs of the card bend with a little walk cycle.
//
// Adapted for tiny spherical planets: everything is worked out in the dog's own local frame
// (local +Y is "up" wherever she stands, local +Z is where she is heading).
import * as THREE from 'three';

const DOG_H = 0.4;   // height of the dog card in model units (the root is scaled on top)
const K = DOG_H / 0.95;
const FADE = 0.16;
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const smooth = x => x * x * (3 - 2 * x);

let shadowT;
function shadowTex() {
  if (shadowT) return shadowT;
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'), grd = g.createRadialGradient(64, 64, 4, 64, 64, 62);
  grd.addColorStop(0, 'rgba(30,22,16,0.6)'); grd.addColorStop(0.6, 'rgba(30,22,16,0.25)'); grd.addColorStop(1, 'rgba(30,22,16,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
  return (shadowT = new THREE.CanvasTexture(c));
}

const U = { uWalk: { value: 0 }, uAmp: { value: new THREE.Vector2() }, uMode: { value: 0 }, uDepth: { value: 0.5 }, uLight: { value: new THREE.Color(1, 1, 1) } };
const LEG_FRAC = 0.24, SWING = 0.4;
const GAIT = `
vec2 gait(float ph) {
  float c = fract(ph / 6.2831853);
  if (c < ${SWING}) { float u = c / ${SWING}; return vec2(-1.0 + 2.0 * u * u * (3.0 - 2.0 * u), sin(3.14159265 * u)); }
  return vec2(1.0 - 2.0 * (c - ${SWING}) / ${(1 - SWING).toFixed(2)}, 0.0);
}
`;
function gaitLift(ph) { const c = ((ph / (Math.PI * 2)) % 1 + 1) % 1; return c < SWING ? Math.sin(Math.PI * c / SWING) : 0; }

class Layer {
  constructor(parent, textures) {
    const geo = new THREE.PlaneGeometry(1, 1, 10, 30); geo.translate(0, 0.5, 0);
    this.uFoot = { value: new THREE.Vector3(0.5, 0, 0.2) };
    this.mats = textures.map(t => {
      const map = t.clone(); map.needsUpdate = true;
      const m = new THREE.MeshBasicMaterial({ map, transparent: true, alphaTest: 0.02, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
      m.onBeforeCompile = sh => {
        Object.assign(sh.uniforms, U, { uFoot: this.uFoot });
        sh.vertexShader = 'uniform float uWalk; uniform vec2 uAmp; uniform float uMode; uniform vec3 uFoot;\nvarying float vLeg; varying float vSole; varying float vDown;\n' + GAIT +
          sh.vertexShader.replace('#include <begin_vertex>', `
            vec3 transformed = vec3(position);
            float h = (position.y - uFoot.y) / uFoot.z;
            float k = clamp(1.0 - h, 0.0, 1.0);
            float kLow = smoothstep(0.15, 1.0, k);
            k = k * k * (3.0 - 2.0 * k);
            float side = position.x + 0.5 - uFoot.x;
            float ph = uWalk + (side < 0.0 ? 0.0 : 3.14159265);
            float sw = smoothstep(0.0, 0.07, abs(side));
            vec2 g = gait(ph);
            if (uMode < 0.5) {
              transformed.y += g.y * mix(k, kLow, 0.5) * uAmp.y * 1.15 * mix(0.35, 1.0, sw);
              transformed.x -= sign(side) * g.y * kLow * uAmp.y * 0.18 * sw;
              transformed.y = max(transformed.y, position.y);
            } else {
              transformed.x += g.x * mix(k, kLow, 0.4) * uAmp.x * sw;
              transformed.y += g.y * kLow * uAmp.y * 1.2 * sw;
            }
            vLeg = k;
            vSole = 1.0 - smoothstep(0.0, 0.22, h);
            vDown = 1.0 - g.y * step(0.001, uAmp.y);`);
        sh.fragmentShader = 'uniform vec3 uLight; varying float vLeg; varying float vSole; varying float vDown;\n' + sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
            diffuseColor.a = mix(diffuseColor.a, smoothstep(0.18, 0.62, diffuseColor.a), vLeg * 0.85);
            diffuseColor.rgb *= 1.0 - vSole * vDown * 0.16;
            diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.06 + 0.015, vLeg * (1.0 - vSole) * 0.5);
            // footage is display-referred: bring it into the scene's light (dimmer at night, warm at dusk)
            diffuseColor.rgb = pow(diffuseColor.rgb, vec3(2.2)) * uLight;`);
        // one depth for the whole dog so she is never sliced by props she stands next to
        sh.fragmentShader = 'uniform float uDepth;\n' + sh.fragmentShader.replace('#include <dithering_fragment>', '#include <dithering_fragment>\n  gl_FragDepth = uDepth;');
      };
      return m;
    });
    this.mesh = new THREE.Mesh(geo, this.mats[0]); this.mesh.layers.set(1);
    parent.add(this.mesh);
    this.clip = null; this.fi = 0; this.dir = 1; this.mirror = false;
  }
  set(f, mirror, px) {
    const [ai, x, y, w, h, fx, fy] = f;
    const mat = this.mats[ai];
    if (this.mesh.material !== mat) this.mesh.material = mat;
    const img = mat.map.image;
    mat.map.repeat.set(w / img.width, h / img.height);
    mat.map.offset.set(x / img.width, 1 - (y + h) / img.height);
    const m = mirror ? -1 : 1;
    this.mesh.scale.set(w * px * m, h * px, 1);
    this.mesh.position.set((w / 2 - fx) * px * m, -(h - fy) * px, 0);
    this.uFoot.value.set(fx / w, 1 - fy / h, (LEG_FRAC * DOG_H) / (h * px));
  }
  set opacity(v) { for (const m of this.mats) m.opacity = v; this.mesh.visible = v > 0.003; }
}

let lastCam = null;
const _p = new THREE.Vector3(), _c = new THREE.Vector3();

export function makeRealDog(base = './assets/') {
  const root = new THREE.Group();
  const bill = new THREE.Group(); root.add(bill);
  const flip = new THREE.Group(); bill.add(flip);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: shadowTex(), transparent: true, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2; shadow.scale.set(0.95 * K, 0.7 * K, 1); shadow.position.y = 0.006; shadow.renderOrder = 1; shadow.layers.set(1); root.add(shadow);
  const paws = [[-0.1, 0.17, 0], [0.1, -0.17, 0], [0.1, 0.17, 1], [-0.1, -0.17, 1]].map(([x, z, pair]) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: shadowTex(), transparent: true, depthWrite: false, opacity: 0 }));
    m.rotation.x = -Math.PI / 2; m.scale.set(0.13 * K, 0.17 * K, 1); m.position.set(x * K, 0.007, z * K); m.renderOrder = 1; m.userData = { pair }; m.layers.set(1); root.add(m); return m;
  });
  const head = new THREE.Object3D(); head.position.set(0, DOG_H * 0.8, 0.02); bill.add(head);

  const S = { clips: null, layers: null, cur: null, old: null, px: 1, walk: 0, walkK: 0, mode: 0, face: 0, view: 'front', fade: 1, action: null, t: 0, still: 0, idleSwap: 6, hopPrev: 0, barkPrev: 0 };

  (async () => {
    try {
      const man = await (await fetch(base + 'dog.json')).json();
      const loader = new THREE.TextureLoader();
      const texs = await Promise.all(man.atlases.map(f => new Promise((ok, bad) => loader.load(base + f, t => {
        t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.minFilter = THREE.LinearMipmapLinearFilter; ok(t);
      }, undefined, bad))));
      const c = man.clips;
      for (const k of ['f34', 'side', 'b34', 'back', 'tilt', 'spin']) if (!c[k] || !c[k].length) c[k] = c.idle;
      S.px = DOG_H / man.dogPx;
      S.layers = [new Layer(flip, texs), new Layer(flip, texs)];
      for (const L of S.layers) L.mesh.onBeforeRender = (r, sc, cam) => {
        lastCam = cam;
        root.getWorldPosition(_p); _c.set(0, DOG_H * 0.45, 0); root.localToWorld(_c);
        _c.addScaledVector(_p.subVectors(cam.position, _c).normalize(), 0.15 * root.scale.x).project(cam);
        U.uDepth.value = THREE.MathUtils.clamp(_c.z * 0.5 + 0.5, 0, 1);
        U.uWalk.value = S.walk; U.uAmp.value.set(0.11 * K * S.walkK, 0.07 * K * S.walkK); U.uMode.value = S.mode;
      };
      S.cur = S.layers[0]; S.old = S.layers[1]; S.old.opacity = 0;
      S.cur.clip = 'idle'; S.cur.set(c.idle[0], false, S.px);
      S.clips = c;
    } catch (e) { console.warn('比比 footage failed to load', e); }
  })();

  function play(name, dur) {
    const durs = { spin: 0.62, happy: 1.4, tilt: 2.4, wiggle: 0.8 };
    S.action = { name, t: 0, dur: dur || durs[name] || 1 };
    if (name === 'spin' || name === 'tilt') S.face = 0;
  }
  function show(clip, mirror, keepPhase) {
    const L = S.cur;
    if (L.clip === clip && L.mirror === mirror) return;
    const sameView = L.clip === clip;
    const phase = keepPhase && L.clip ? L.fi / Math.max(1, S.clips[L.clip].length - 1) : 0;
    S.old = L; S.cur = S.layers[0] === L ? S.layers[1] : S.layers[0];
    S.cur.clip = clip; S.cur.mirror = mirror;
    S.cur.fi = sameView ? L.fi : phase * (S.clips[clip].length - 1); S.cur.dir = 1;
    S.fade = 0;
  }

  // same signature as the other companions: (dt, speed01, sitting, { bark, hop, pounce })
  function update(dt, speed01 = 0, sitting = false, extra = {}) {
    if (!S.clips) return;
    S.t += dt; const t = S.t;
    // face the camera around her own up axis, tilt back partly toward it
    let camYaw = 0;
    if (lastCam) {
      _c.copy(lastCam.position); root.worldToLocal(_c);
      camYaw = Math.atan2(_c.x, _c.z);
      const pitch = Math.atan2(_c.y - DOG_H * 0.4, Math.hypot(_c.x, _c.z));
      bill.rotation.set(0, 0, 0); bill.rotateY(camYaw); bill.rotateX(-pitch * 0.55);
    }
    const speed = speed01 * 1.3;
    const moving = speed01 > 0.12;
    if (moving) S.still = 0; else S.still += dt;
    // a fresh bark: a happy little bounce; a pounce: a quick spin-free lunge
    if ((extra.bark || 0) > 0.5 && S.barkPrev <= 0.5 && !S.action) play(Math.random() < 0.5 ? 'happy' : 'wiggle');
    S.barkPrev = extra.bark || 0;
    let target = S.face;
    if (moving) target = wrap(camYaw); // heading is local +Z
    else if (S.still > 0.5 || (S.action && S.action.name !== 'spin')) target = 0;
    S.face = wrap(S.face + wrap(target - S.face) * (1 - Math.exp(-(moving ? 11 : 6) * dt)));
    const af = Math.abs(S.face), left = S.face > 0;

    let clip, mirror = false, fps = 15, pingpong = true, bob = 0, roll = 0, extraY = 0, lean = 0, walkAmp = 0, mode = 0;
    const deg = af * 180 / Math.PI;
    let view = deg < 24 ? 'front' : deg < 62 ? 'f34' : deg < 112 ? 'side' : deg < 152 ? 'b34' : 'back';
    const bounds = { front: [0, 24], f34: [24, 62], side: [62, 112], b34: [112, 152], back: [152, 181] };
    const [lo, hi] = bounds[S.view];
    if (view !== S.view && deg > lo - 5 && deg < hi + 5) view = S.view;
    S.view = view;
    const a = S.action;
    if (a && a.name === 'spin') { clip = 'spin'; fps = S.clips.spin.length / a.dur; pingpong = false; }
    else if (a && a.name === 'tilt' && view === 'front') { clip = 'tilt'; fps = 12; }
    else if (view === 'front') {
      clip = 'idle';
      if (moving) { fps = 8; walkAmp = Math.min(speed, 1.4); bob = Math.abs(Math.cos(S.walk)) * 0.035 * K * walkAmp; roll = Math.sin(S.walk) * 0.03 * walkAmp; }
    } else {
      clip = view; mirror = !left;
      if (view === 'back') mirror = !left && af < 2.9;
      fps = moving ? 3 : 1.5;
      if (moving) { walkAmp = Math.min(speed, 1.4); bob = Math.abs(Math.cos(S.walk)) * 0.03 * K * walkAmp; }
      mode = view === 'back' ? 0 : 1;
    }
    const air = extra.hop || 0;
    if (air > 0.02) { fps = 0; walkAmp = 0; }
    S.walkK = damp(S.walkK, walkAmp, 10, dt);
    if (walkAmp > 0) S.walk += dt * (9 + 7 * Math.min(speed, 1.6));
    S.mode = mode;
    if (a) {
      a.t += dt; const p = Math.min(a.t / a.dur, 1);
      if (a.name === 'happy') { extraY = Math.abs(Math.sin(p * Math.PI * 4)) * 0.16 * K * (1 - p * 0.3); roll += Math.sin(p * Math.PI * 4) * 0.05; }
      if (a.name === 'wiggle') roll += Math.sin(p * Math.PI * 6) * 0.08;
      if (a.t >= a.dur) S.action = null;
    }
    if (extra.pounce) lean = 0.3;
    if (clip === 'spin' && S.cur.clip !== 'spin') { show('spin', false); S.cur.fi = 0; S.fade = 0.6; }
    else show(clip, mirror, clip !== 'idle' && clip !== 'tilt');
    const L = S.cur, frames = S.clips[L.clip], n = frames.length;
    L.fi += dt * fps * L.dir;
    if (pingpong) { if (L.fi >= n - 1) { L.fi = n - 1; L.dir = -1; } if (L.fi <= 0) { L.fi = 0; L.dir = 1; } }
    else L.fi = ((L.fi % n) + n) % n;
    L.set(frames[Math.min(n - 1, Math.max(0, Math.round(L.fi)))], L.mirror, S.px);
    S.fade = Math.min(1, S.fade + dt / FADE);
    const f = smooth(S.fade);
    L.opacity = Math.min(1, f * 1.7); S.old.opacity = Math.min(1, (1 - f) * 1.7);
    L.mesh.renderOrder = 3; S.old.mesh.renderOrder = 2;
    // now and then a head tilt while she waits
    if (L.clip === 'idle' && !moving && !S.action && S.still > 1) { S.idleSwap -= dt; if (S.idleSwap < 0) { S.idleSwap = 6 + Math.random() * 6; play(Math.random() < 0.25 ? 'spin' : 'tilt'); } }
    flip.scale.set(1, 1 + Math.sin(t * 2.6) * 0.004, 1);
    flip.position.y = bob + extraY + air;
    flip.rotation.z = roll;
    flip.rotation.x = damp(flip.rotation.x, lean, 10, dt);
    const ks = 1 / (1 + air * 4);
    shadow.scale.set(0.95 * K * ks, 0.7 * K * ks, 1); shadow.material.opacity = ks;
    const amp = Math.min(1, S.walkK);
    for (const m of paws) {
      const lift = amp > 0.02 ? gaitLift(S.walk + m.userData.pair * Math.PI) * amp : 0;
      m.material.opacity = (0.55 - lift * 0.45) * ks * ks;
    }
  }
  return { root, update, head, play, setLight: (c) => U.uLight.value.copy(c) };
}
