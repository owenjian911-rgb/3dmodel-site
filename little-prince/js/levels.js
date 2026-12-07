// Story chapters. Dialogue lines are short paraphrases inspired by the novel.
import * as THREE from 'three';
import * as MD from './models.js';
import { Walker } from './walker.js';

const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const sph = MD.sph;
const P = '小王子';
function rng(seed) { return () => (seed = (seed * 16807) % 2147483647) / 2147483647; }

// ---------------------------------------------------------------- shared: birds arrive, prince departs
async function depart(G, label = '抓住候鳥，出發旅行！') {
  const p = G.player;
  G.setQuests([{ id: 'go', text: '一群候鳥飛來了——抓住牠們出發吧' }]);
  G.audio.sfx('chime'); G.toast('一群野生的候鳥飛過來了……', 3);
  const center = new THREE.Object3D();
  const right = V3().crossVectors(p.up, p.fwd).normalize();
  MD.placeOn(G.planet, center, p.up.clone().applyAxisAngle(right, 1.4 / G.planet.radius), 1.5); G.group.add(center);
  const flock = [];
  for (let i = 0; i < 9; i++) { const b = MD.makeBird(i % 3 ? 0xf4f0e8 : 0xd8d0e8); b.root.position.copy(center.position).multiplyScalar(2.2); G.group.add(b.root); flock.push(b); }
  const lineGeo = new THREE.BufferGeometry(), lp = new Float32Array(9 * 6);
  lineGeo.setAttribute('position', new THREE.BufferAttribute(lp, 3));
  const lines = new THREE.LineSegments(lineGeo, new THREE.LineBasicMaterial({ color: 0xf4ecd8, transparent: true, opacity: 0.75 })); lines.frustumCulled = false; lines.visible = false; G.group.add(lines);
  let mode = 'circle', go = false;
  const prev = flock.map(b => b.root.position.clone());
  G.onUpdate((dt, t) => {
    const pw = G.princePos(), up = p.up, r = V3().crossVectors(up, p.fwd).normalize();
    const hand = G.prince.hand.getWorldPosition(V3());
    flock.forEach((b, i) => {
      b.update(dt, 12);
      let target;
      if (mode === 'circle') { const a = t * 1.1 + i * 0.7; target = center.localToWorld(V3(Math.cos(a) * 1.1, Math.sin(t * 2 + i) * 0.2 + (i % 3) * 0.25, Math.sin(a) * 1.1)); }
      else target = pw.clone().addScaledVector(up, 1.7 + (i % 3) * 0.35).addScaledVector(r, (i - 4) * 0.2).addScaledVector(p.fwd, Math.sin(t * 2 + i) * 0.2);
      b.root.position.lerp(target, 1 - Math.exp(-3 * dt));
      const vel = b.root.position.clone().sub(prev[i]); prev[i].copy(b.root.position);
      if (vel.lengthSq() > 1e-7) { b.root.up.copy(up); b.root.lookAt(b.root.position.clone().add(vel)); }
      lp.set([hand.x, hand.y, hand.z, b.root.position.x, b.root.position.y, b.root.position.z], i * 6);
    });
    lineGeo.attributes.position.needsUpdate = true;
  });
  const mk = G.mark(center, 0.7);
  const it = G.addInteract({ target: center, radius: 3, label, action: async () => { go = true; } });
  G.hint = center;
  await G.waitFor(() => go);
  mk.remove(); it.remove(); G.hint = null; G.setQuests([]);
  mode = 'lift'; p.locked = true; p.holding = true; G.audio.sfx('whoosh');
  await G.wait(1.4); lines.visible = true;
  const pw0 = G.princePos(), up0 = p.up.clone(), side = V3().crossVectors(up0, p.fwd).normalize();
  let lift = 0;
  G.onUpdate(dt => {
    lift += dt * (0.4 + lift * 0.8); p.lift = lift; p.wind = Math.min(1, lift);
    const pw = G.princePos();
    G.cam.override = { pos: pw0.clone().addScaledVector(up0, 1.2).addScaledVector(side, 4.5).addScaledVector(p.fwd, 1.5), look: pw.clone().addScaledVector(up0, 1.2), up: up0, speed: 3 };
  });
  await G.wait(3.2);
  await G.fade(1, '#000', 1100);
  p.lift = 0; p.holding = false; p.wind = 0;
}

// ---------------------------------------------------------------- sky helpers
function scatter(G, n, seed, avoid, make, minAng = 0.25) {
  const r = rng(seed), out = [];
  for (let k = 0; k < n * 40 + 60 && out.length < n; k++) {
    const d = V3(r() * 2 - 1, r() * 2 - 1, r() * 2 - 1); if (d.lengthSq() > 1 || d.lengthSq() < 0.01) continue; d.normalize();
    if (avoid.some(a => d.angleTo(a.d || a) < (a.a || minAng))) continue;
    out.push(d); make(d, r);
  }
  return out;
}
function grass(G, n, seed, color = 0x7fae5a) {
  scatter(G, n, seed, G.obstacles.map(o => ({ d: o.dir, a: o.ang + 0.05 })), (d, r) => {
    const g = new THREE.Group();
    for (let i = 0; i < 3; i++) { const b = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.18 + r() * 0.1, 4), MD.toon(color)); b.position.set((r() - 0.5) * 0.1, 0.08, (r() - 0.5) * 0.1); b.rotation.z = (r() - 0.5) * 0.6; g.add(b); }
    G.place(g, d, -0.02, r() * 6);
  }, 0.1);
}

// ---------------------------------------------------------------- ARPG helpers
const F = '狐狸', BB = '比比';
// fight a sequence of waves; each wave is { kinds: [[kind, n], ...], at?: () => dir, opts? }
async function battle(G, id, text, waves) {
  const C = G.combat; C.enabled = true;
  const total = waves.reduce((a, w) => a + w.kinds.reduce((b, k) => b + k[1], 0), 0);
  let killed = 0;
  G.addQuest({ id, text, total });
  const hintU = G.onUpdate(() => { const e = C.nearestEnemy(G.princePos()); G.hint = e && e.model.root.position.distanceTo(G.princePos()) > 4 ? e.model.root : null; });
  for (const w of waves) {
    if (w.toast) G.toast(w.toast, 3);
    const list = [];
    for (const [kind, n] of w.kinds) list.push(...C.wave(kind, n, w.at ? w.at() : null, { dist: w.dist || 3.2, ...(w.opts || {}), onDeath: () => { killed++; G.quest(id, { n: killed }); } }));
    await G.waitFor(() => list.every(e => !e.alive));
    await G.wait(0.9);
    await C.offerUpgrade();
  }
  G.updaters.splice(G.updaters.indexOf(hintU), 1); G.hint = null;
}
// a boss entrance with a short camera move, then wait until it falls
async function bossFight(G, kind, dir, line) {
  const C = G.combat; C.enabled = false;
  const b = C.spawn(kind, dir); G.audio.sfx('whoosh');
  const up = dir.clone().normalize(), bp = b.model.root.position;
  const side = V3().crossVectors(up, G.princePos().sub(bp)).normalize();
  G.cam.override = { pos: bp.clone().addScaledVector(up, 3.2).add(G.princePos().sub(bp).setLength(5.5)).addScaledVector(side, 1.5), look: bp.clone().addScaledVector(up, 1.2), up, speed: 2.5 };
  G.toast(`⚠ ${b.def.name} ⚠`, 2.6);
  await G.wait(2.2);
  if (line) for (const l of (Array.isArray(line[0]) ? line : [line])) await G.say(...l);
  G.cam.override = null; C.enabled = true;
  G.addQuest({ id: 'boss', text: `擊敗 ${b.def.name}` });
  await G.waitFor(() => !b.alive);
  G.quest('boss', { done: true });
  // the shadow's minions melt away with their master
  C.enemies.forEach(e => { if (e.alive) C.damage(e, 9999, e.model.root.position, 0, 'skill'); });
  await G.wait(1.4);
  await C.offerUpgrade();
  return b;
}
// a glowing star shard to pick up
async function shard(G, dir) {
  const C = G.combat; C.enabled = false;
  const st = MD.makeStar(1.3); G.place(st, dir, 0.9);
  const glow = MD.glowSprite(0xfff1b0, 3, 0.9); st.add(glow);
  G.onUpdate((dt, t) => { st.userData.spin.rotation.y += dt * 2; glow.material.opacity = 0.5 + 0.2 * Math.sin(t * 3); });
  G.addQuest({ id: 'shard', text: '拾起星之碎片' });
  const mk = G.mark(st, 1.2); G.hint = st;
  let got = false;
  const it = G.addInteract({ target: st, radius: 1.4, label: '拾起星之碎片', action: async () => { got = true; } });
  await G.waitFor(() => got);
  it.remove(); mk.remove(); G.hint = null; st.removeFromParent();
  G.shards = (G.shards || 0) + 1; G.addStar(5);
  G.audio.sfx('laugh'); G.burst(G.princePos().addScaledVector(G.player.up, 1), 0xffe27a, 40, 2.5);
  G.quest('shard', { done: true, text: `拾起星之碎片（${G.shards}/5）` });
  G.toast(`✦ 星之碎片 ${G.shards} / 5 ✦\n天上又有一片星空恢復了光芒`, 3.4);
  G.starLaugh.value = 0.3; await G.wait(2); G.starLaugh.value = 0;
}
// walk up to someone and talk
async function talkTo(G, target, label, radius = 1.5, h = 1.8) {
  const mk = G.mark(target, h); G.hint = target; let go = false;
  const it = G.addInteract({ target, radius, label, action: async () => { go = true; } });
  await G.waitFor(() => go); it.remove(); mk.remove(); G.hint = null;
}

// ================================================================= Chapter 1: B612
const B612 = {
  chapter: '第一章 · 小行星 B612', mood: 'home',
  preview: { radius: 5, colors: [0x9a8462, 0x6a7040, 0x557a30] },
  build(G) {
    const s = this.s = {};
    G.setPlanet({ radius: 5, colors: [0x9a8462, 0x6a7040, 0x557a30], amp: 0.04, detail: 30, speed: 2.5 });
    G.sunDir.set(0.2, 0.9, 0.4).normalize(); G.sunAxis.set(0.3, 0.1, 1).normalize(); G.sunSpeed = Math.PI * 2 / 240;
    s.volcanoes = [[sph(25, 95), true], [sph(-5, 125), true], [sph(40, 150), false]].map(([d, act], i) => {
      const v = MD.makeVolcano(act, act ? 1.15 : 0.95); G.place(v.root, d, -0.05, i); G.obstacle(d, 0.65); G.onUpdate(dt => v.update(dt)); v.dir = d; return v;
    });
    s.roseDir = sph(15, -30);
    s.rose = MD.makeRose(); G.place(s.rose.root, s.roseDir, -0.02, 0.5); G.obstacle(s.roseDir, 0.25); G.onUpdate(dt => s.rose.update(dt));
    s.chair = MD.makeChair(); G.place(s.chair, sph(-30, -70), -0.02, 1.2);
    const avoid = [...s.volcanoes.map(v => ({ d: v.dir, a: 0.3 })), { d: s.roseDir, a: 0.15 }];
    scatter(G, 7, 7, avoid, (d, r) => G.place(MD.makeRock(0.6 + r(), 0xa88f72), d, -0.03));
    grass(G, 46, 3, 0x86c058);
    // far away, a little rock already overrun by a baobab: a warning
    const bb = MD.makeBaobab(0.5);
    const isle = MD.makePlanet({ radius: 0.9, colors: [0xa89070, 0x8a7a5a], detail: 6 }); isle.mesh.position.set(-9, 6, -12); bb.position.y = 0.85; isle.mesh.add(bb); G.group.add(isle.mesh);
    G.onUpdate(dt => { isle.mesh.rotation.y += dt * 0.1; });
    G.setPlayer(sph(0, 5), sph(15, -30));
  },
  async run(G) {
    const s = this.s, C = G.combat;
    await G.say(P, '早安，我的星球！早安，狐狸！早安，比比！');
    await G.say(BB, '汪！（比比搖著蓬蓬的尾巴，在小王子腳邊轉圈圈）');
    await G.say(F, '早安。……小王子，你看天上。那道灰色的影子又經過了。');
    await G.say(P, '星星一顆一顆變灰了……就好像被大家忘記了一樣。');
    await G.say(F, '被遺忘的東西，會變成怪物。它們已經爬到我們的星球上來了。', '拿起你的星之劍吧。別怕，我會一直在你身邊。');
    await G.say(BB, '汪汪！（比比挺起毛茸茸的胸膛，擋在小王子前面）');
    await G.say(P, '哈哈，比比說她要當我們的守護犬！');
    C.showSword = true; C.enabled = true;
    G.setQuests([]);
    G.toast('按 J 或滑鼠左鍵揮劍，連按可以三段連擊', 4);
    await battle(G, 'tut', '擊退爬上星球的毛毛蟲', [{ kinds: [['caterpillar', 3]], dist: 2.6 }]);
    G.toast('按空白鍵或 Shift 衝刺，可以閃過攻擊；比比在身邊時，你受到的傷害會減少', 4);
    await G.say(F, '做得好！可是……牠們在往玫瑰那邊爬！');
    await G.say('玫瑰', '救命呀！我只有四根刺，對付不了這麼多毛毛蟲！');
    // protect the rose
    let roseHp = 100;
    G.addQuest({ id: 'rose', text: '保護玫瑰（健康 100%）' });
    const roseTarget = s.rose.root;
    const attackRose = e => { roseHp = Math.max(0, roseHp - 8); G.quest('rose', { text: `保護玫瑰（健康 ${roseHp}%）` }); G.burst(s.rose.bloom.getWorldPosition(V3()), 0xff7a8a, 5, 0.6); G.audio.sfx('bad'); if (roseHp % 24 === 0) G.toast('玫瑰被咬了！快去幫她！', 1.6); if (roseHp <= 0) { roseHp = 50; G.toast('狐狸用尾巴把毛毛蟲掃開了！', 2); } };
    const guardRose = list => list.forEach(e => { e.target = roseTarget; e.onReachTarget = attackRose; });
    const origSpawn = C.spawn;
    C.spawn = (k, d, o = {}) => { const e = origSpawn(k, d, o); if (k === 'caterpillar') guardRose([e]); return e; };
    G.toast('Q：星爆　F：狐火連擊　R：比比的守護盾', 4.5);
    await battle(G, 'wave', '趕走所有的害蟲', [
      { kinds: [['caterpillar', 4]], at: () => s.roseDir, dist: 3.2 },
      { kinds: [['caterpillar', 3], ['baobabling', 2]], at: () => s.roseDir, dist: 3.4, toast: '猴麵包樹苗也冒出來了！' },
    ]);
    C.spawn = origSpawn;
    G.quest('rose', { done: true, text: `保護玫瑰（健康 ${roseHp}%）` });
    await G.say('玫瑰', '……謝謝你。你和你的狐狸都很勇敢。', '可是你們聽……地底下有什麼東西在動。');
    G.audio.setMood('space');
    const b = await bossFight(G, 'titan', s.volcanoes[2].dir.clone().applyAxisAngle(V3(0, 1, 0), -0.4), [F, '是一棵被遺忘的猴麵包樹！它長得太大了，會把星球撐裂的！', '小心地上發紅的圓圈，那是它要砸下來的地方！']);
    G.audio.setMood('home');
    await shard(G, b.w.up.clone());
    await G.say(F, '星之碎片……灰影從每一顆星球偷走了一片星光。', '如果把五片都找回來，也許就能趕走「遺忘之影」。');
    G.addQuest({ id: 'bye', text: '向玫瑰道別' });
    await talkTo(G, s.rose.root, '向玫瑰道別', 1.2, 1.1);
    await G.say('玫瑰', '你要走了嗎？', '……去吧。把星星找回來。我會在這裡等你。', '別再磨蹭了，既然決定要走，那就走吧。');
    G.quest('bye', { done: true });
    C.enabled = false;
    await depart(G);
  }
};

// ================================================================= Chapter 2: the King
const KING = {
  chapter: '第二章 · 國王的星球', mood: 'king',
  preview: { radius: 4, colors: [0x8c867c, 0x6a645a, 0x8e9070], seed: 2 },
  build(G) {
    const s = this.s = {};
    G.setPlanet({ radius: 4, colors: [0x8c867c, 0x6a645a, 0x8e9070], amp: 0.04, detail: 26, seed: 2, speed: 2.4 });
    G.sunDir.copy(sph(5, 40)).normalize(); G.sunSpeed = 0;
    s.throne = MD.makeThrone(); G.place(s.throne, sph(25, 0), -0.03, Math.PI); G.obstacle(sph(25, 0), 0.6);
    s.king = MD.makeKing(); s.throne.add(s.king.root); s.king.root.position.set(0, 0.18, 0.05); s.king.root.scale.setScalar(1.1);
    G.onUpdate(dt => s.king.update(dt));
    s.flags = [sph(-30, 120), sph(5, -120), sph(-60, 30)].map((d, i) => { const f = MD.makeFlag(0xe8e0d0); G.place(f.root, d, -0.03, i); f.dir = d; return f; });
    grass(G, 30, 5, 0xa890d0);
    scatter(G, 6, 9, [{ d: sph(25, 0), a: 0.5 }], (d, r) => G.place(MD.makeRock(0.7 + r(), 0x9a90b0), d, -0.03));
    G.setPlayer(sph(-10, 0), sph(25, 0));
  },
  async run(G) {
    const s = this.s, C = G.combat, K = '國王';
    C.showSword = true;
    G.setQuests([{ id: 'meet', text: '拜見國王' }]);
    await talkTo(G, s.throne, '拜見國王', 1.8);
    await G.say(K, '啊！來了一個臣民！還帶著一隻狐狸！');
    await G.say(P, '（對國王來說，所有人都是臣民吧。）');
    await G.say(K, '我統治一切。我的星球、別的行星，還有那些星星。', '……可是最近，星星都不聽我的命令了。它們一顆一顆變成灰色。');
    await G.say(K, '更糟的是，那隻老鼠！我每天判牠死刑、每天赦免牠，牠卻被灰影迷住，變成了「鼠王」，還帶來了一整支軍隊！');
    await G.say(K, '我命令你——呃——我「請求」你，保衛我的王國。');
    const c = await G.choose(P, '', ['遵命，陛下！', '我不是為了命令，是為了星星。']);
    await G.say(K, c === 0 ? '很好！你非常服從命令。' : '嗯……這個回答很合情合理。我准了。');
    G.quest('meet', { done: true });
    await battle(G, 'rats', '擊退老鼠衛兵', [
      { kinds: [['rat', 5]], dist: 3 },
      { kinds: [['rat', 6]], at: () => s.flags[0].dir, toast: '牠們從旗子那邊衝過來了！' },
      { kinds: [['rat', 7]], at: () => s.flags[1].dir },
    ]);
    await G.say(K, '漂亮！我任命你為王國的將軍！', '……咦？地面在震動——');
    const b = await bossFight(G, 'ratking', s.flags[2].dir, ['鼠王', '吱吱！這顆星球、這些星星，現在都是我的了！', '我判你們——死刑！而且不准赦免！']);
    await shard(G, b.w.up.clone());
    G.addQuest({ id: 'report', text: '回報國王' });
    await talkTo(G, s.throne, '回報國王', 1.8);
    G.quest('report', { done: true });
    await G.say(K, '鼠王呢？……變回一隻小老鼠，跑掉了？', '很好。那就赦免牠吧。畢竟牠是唯一的一隻。');
    await G.say(K, '審判自己比審判別人難得多。', '如果你能好好審判自己，你就是一位真正的智者。');
    await G.say(P, '我要走了，陛下。');
    await G.say(K, '……嗯！我命令你離開！我任命你為我的大使！');
    await G.narrate(['「大人們真奇怪。」小王子在旅途中對狐狸說。'], 2);
    C.enabled = false;
    await depart(G);
  }
};

// ================================================================= Chapter 3: the Lamplighter
const LAMP = {
  chapter: '第三章 · 點燈人的星球', mood: 'lamp',
  preview: { radius: 3.6, colors: [0x4c4c48, 0x383734, 0x4a6634], seed: 4 },
  build(G) {
    const s = this.s = {};
    G.setPlanet({ radius: 3.6, colors: [0x4c4c48, 0x383734, 0x4a6634], amp: 0.04, detail: 24, seed: 4, speed: 2.3 });
    s.lampDir = sph(20, 0);
    G.sunDir.copy(sph(20, 0)).applyAxisAngle(V3(0, 1, 0), -0.4); G.sunAxis.set(0, 1, 0.15).normalize(); G.sunSpeed = 0;
    s.lamp = MD.makeLampPost(); G.place(s.lamp.root, s.lampDir, -0.03); G.obstacle(s.lampDir, 0.25);
    s.man = MD.makeLamplighter(); G.place(s.man.root, sph(20, 12), -0.02, -1.6);
    G.onUpdate(dt => s.man.update(dt));
    grass(G, 26, 11, 0x6ac0a0);
    G.setPlayer(sph(-10, 8), s.lampDir);
  },
  async run(G) {
    const s = this.s, C = G.combat, L = '點燈人';
    C.showSword = true;
    G.setQuests([{ id: 'talk', text: '和點燈人說話' }]);
    await talkTo(G, s.man.root, '和點燈人說話', 1.3, 1.6);
    G.facePlayer(s.man.root);
    await G.say(L, '早安。……晚安。……早安。');
    await G.say(L, '這是命令。星球一分鐘轉一圈，我一刻也不能休息。', '可是灰影來了以後，太陽就再也沒有升起過。');
    await G.say(L, '黑暗裡住著「夜之幽光」。它們最怕路燈的光。', '燈亮著的時候，站在燈下就會很安全、很溫暖。可是它們一直想把燈吹熄……');
    await G.say(P, '那我來守護這盞燈！');
    G.quest('talk', { done: true });
    // eternal night
    let k = 0; G.onUpdate(dt => { if (k < 1) { k = Math.min(1, k + dt / 2); G.dayOverride = THREE.MathUtils.lerp(0.4, -0.6, k); } });
    s.lamp.set(true);
    // safe light: heals the prince, wisps that reach it blow it out
    const lampPos = () => s.lamp.root.getWorldPosition(V3()).addScaledVector(s.lampDir, 0.3);
    const ringM = new THREE.Mesh(new THREE.RingGeometry(1.5, 1.65, 48), new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false }));
    G.place(ringM, s.lampDir, 0.05); ringM.rotateX(-Math.PI / 2);
    G.onUpdate((dt, t) => {
      ringM.visible = s.lamp.on; ringM.material.opacity = 0.35 + 0.15 * Math.sin(t * 3);
      if (s.lamp.on && G.distTo(lampPos()) < 1.6 && C.enabled && C.hp < C.maxHp) C.hp = Math.min(C.maxHp, C.hp + dt * 7);
      // wisps shy away from the lit lamp
      if (s.lamp.on) C.enemies.forEach(e => { if (e.alive && e.kind === 'wisp' && !e.target) { const d = e.model.root.position.distanceTo(lampPos()); if (d < 1.5) e.w.slide(dt, e.model.root.position.clone().sub(lampPos()), 3); } });
    });
    const douse = () => { if (!s.lamp.on) return; s.lamp.set(false); G.audio.sfx('bad'); G.toast('路燈被吹熄了！按 E 重新點亮它！', 2.4); };
    G.addInteract({ target: s.lamp.root, radius: 1.5, enabled: () => !s.lamp.on, label: '點亮路燈', action: async () => {
      s.lamp.set(true); G.audio.sfx('chime'); G.burst(lampPos().addScaledVector(s.lampDir, 1.4), 0xffd27a, 14, 1.2);
      C.enemies.forEach(e => { if (e.alive && e.model.root.position.distanceTo(lampPos()) < 3) C.damage(e, 12, lampPos(), 4, 'skill'); });
    } });
    let lampMark = null;
    G.onUpdate(() => { if (!s.lamp.on && !lampMark) lampMark = G.mark(s.lamp.root, 2.3); if (s.lamp.on && lampMark) { lampMark.remove(); lampMark = null; } });
    // some wisps go for the lamp
    const origSpawn = C.spawn; let n = 0;
    C.spawn = (kd, d, o = {}) => { const e = origSpawn(kd, d, o); if (kd === 'wisp' && n++ % 3 === 0) { e.target = s.lamp.root; e.onReachTarget = () => { if (s.lamp.on) douse(); e.target = null; }; } return e; };
    G.toast('站在路燈的光圈裡可以恢復生命', 3.5);
    await battle(G, 'wisps', '驅散夜之幽光', [
      { kinds: [['wisp', 4]], at: () => s.lampDir, dist: 2.6 },
      { kinds: [['wisp', 6]], at: () => s.lampDir, dist: 3 },
    ]);
    await G.say(L, '燈還亮著……謝謝你。可是，最大的那一個要來了。', '它會把燈熄掉，讓自己躲在黑暗裡——燈熄了，它就刀槍不入！');
    const boss = await (async () => {
      const p = bossFight(G, 'shade', s.lampDir.clone().negate().add(sph(0, 90)).normalize(), [F, '燈一熄，它就會長出護盾。記得去把燈點亮！']);
      await G.waitFor(() => C.boss);
      const b = C.boss; b.onDouse = () => douse();
      const u = G.onUpdate(() => { b.shield = !s.lamp.on; });
      const r = await p; G.updaters.splice(G.updaters.indexOf(u), 1); return r;
    })();
    C.spawn = origSpawn;
    s.lamp.set(true);
    await shard(G, boss.w.up.clone());
    let k2 = 0; G.onUpdate(dt => { if (k2 < 1) { k2 = Math.min(1, k2 + dt / 3); G.dayOverride = THREE.MathUtils.lerp(-0.6, 0.35, k2); } });
    G.addQuest({ id: 'bye', text: '和點燈人道別' });
    await talkTo(G, s.man.root, '和點燈人道別', 1.3, 1.6);
    G.quest('bye', { done: true });
    await G.say(L, '太陽……又升起來了！早安！', '呼——我終於可以打個盹了。我這輩子最喜歡的事情，就是睡覺。');
    await G.say(P, '（他是我唯一可以當朋友的人，因為他關心的是自己以外的事情。）');
    C.enabled = false;
    await depart(G);
  }
};

// ================================================================= Chapter 4: the Businessman
const BIZ = {
  chapter: '第四章 · 商人的星球', mood: 'biz',
  preview: { radius: 4.2, colors: [0xa6a49e, 0x84827c, 0xc2c0b8], seed: 6 },
  build(G) {
    const s = this.s = {};
    G.setPlanet({ radius: 4.2, colors: [0xa6a49e, 0x84827c, 0xc2c0b8], amp: 0.05, detail: 26, seed: 6, speed: 2.5 });
    G.sunDir.copy(sph(30, 20)); G.sunAxis.set(0.2, 1, 0).normalize(); G.sunSpeed = Math.PI * 2 / 120;
    s.desk = MD.makeDesk(); G.place(s.desk, sph(20, 0), -0.03, Math.PI); G.obstacle(sph(20, 0), 0.6);
    s.man = MD.makeBusinessman(); G.place(s.man.root, sph(26, 0), -0.03, Math.PI);
    G.onUpdate(dt => s.man.update(dt));
    scatter(G, 8, 13, [{ d: sph(24, 0), a: 0.5 }], (d, r) => G.place(MD.makeRock(0.6 + r(), 0x8a90a0), d, -0.03));
    // heaps of gold coins
    scatter(G, 10, 17, [{ d: sph(24, 0), a: 0.4 }], (d, r) => { const g = new THREE.Group(); for (let i = 0; i < 5; i++) { const c = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.02, 16), MD.mat(0xffc93c, 'metal')); c.position.set((r() - 0.5) * 0.2, i * 0.02, (r() - 0.5) * 0.2); g.add(c); } G.place(g, d, -0.01); });
    G.setPlayer(sph(-10, 0), sph(20, 0));
  },
  async run(G) {
    const s = this.s, C = G.combat, B = '商人';
    C.showSword = true;
    G.setQuests([{ id: 'talk', text: '和忙碌的商人說話' }]);
    await talkTo(G, s.desk, '和商人說話', 1.5);
    await G.say(B, '三加二等於五。五加七等於十二……五億零一百六十二萬兩千七百三十一。');
    await G.say(P, '五億什麼？');
    await G.say(B, '星星！我擁有它們，因為我是第一個想到要擁有它們的人。', '可是……我算得太認真了，數字從帳本裡爬出來，變成了怪物！');
    await G.say(B, '它們搶走了我的星星！快幫我把它們打回帳本裡！');
    G.quest('talk', { done: true });
    await battle(G, 'gold', '擊退金幣魔像與數字蝙蝠', [
      { kinds: [['coin', 3], ['bat', 2]], dist: 3 },
      { kinds: [['bat', 5]], toast: '數字蝙蝠會射出光彈——揮劍可以把光彈打掉！' },
      { kinds: [['coin', 4], ['bat', 3]] },
    ]);
    await G.say(B, '哎呀……帳本自己動起來了！', '它說我欠它一顆星星的利息！');
    const b = await bossFight(G, 'ledger', sph(-35, 160), ['帳簿巨像', '五億零一百六十二萬兩千七百三十一……再加上你！']);
    await shard(G, b.w.up.clone());
    G.addQuest({ id: 'back', text: '回到商人身邊' });
    await talkTo(G, s.desk, '和商人說話', 1.5);
    G.quest('back', { done: true });
    const c = await G.choose(P, '怪物掉下來的星星，該怎麼辦呢？', ['把星星交給商人', '把星星放回天空']);
    if (c === 0) await G.say(B, '很好！我把數字寫在小紙條上，鎖進抽屜裡。這就夠了。');
    else {
      for (let i = 0; i < 7; i++) { const st = MD.makeStar(0.7); st.position.copy(G.princePos()).addScaledVector(G.player.up, 1); G.group.add(st); const v = G.player.up.clone().multiplyScalar(3).add(V3().randomDirection()); G.onUpdate(dt => { st.position.addScaledVector(v, dt); st.userData.spin.rotation.y += dt * 4; }); }
      G.audio.sfx('laugh');
      await G.say(B, '喂！那是我的星星！……呃，我得重算了。');
    }
    await G.say(P, '我擁有一朵花，我每天幫她澆水。我擁有三座火山，每個星期都清理它們。', '我擁有它們，對它們是有用的。可是你對星星一點用處也沒有。');
    await G.say(B, '……');
    C.enabled = false;
    await depart(G);
  }
};

// ================================================================= Chapter 5: Earth
const EARTH = {
  chapter: '第五章 · 地球的沙漠', mood: 'earth',
  preview: { radius: 9, colors: [0xd2aa78, 0xb88a58, 0xe2c494], seed: 8 },
  build(G) {
    const s = this.s = {};
    const R = 14;
    G.setPlanet({ radius: R, colors: [0xd2aa78, 0xb88a58, 0xe2c494], amp: 0.025, freq: 2.4, detail: 56, seed: 8, speed: 3.6, camDist: 6.5, stripes: 60 });
    G.dayOverride = 0.5;
    s.spots = { start: sph(0, 0), plane: sph(9, 14), snake: sph(-5, -9), garden: sph(24, 95), well: sph(-28, -55), arena: sph(14, 50) };
    const pl = MD.makePlane(); s.plane = pl; G.place(pl.root, s.spots.plane, -0.05, 2.2); G.obstacle(s.spots.plane, 1.1);
    s.pilot = MD.makePilot(); G.place(s.pilot.root, sph(7.5, 10.5), -0.02, -2.4); G.onUpdate(dt => s.pilot.update(dt));
    s.snake = MD.makeSnake(); G.place(s.snake.root, s.spots.snake, -0.02, 1);
    s.well = MD.makeWell(); G.place(s.well.root, s.spots.well, -0.05); G.obstacle(s.spots.well, 0.6);
    // rose garden: instanced
    const N = 160, gc = s.spots.garden, r = rng(21);
    const bloom = new THREE.InstancedMesh(new THREE.SphereGeometry(0.09, 8, 6), MD.toon(0xe8405b), N);
    const stem = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.015, 0.02, 0.45, 5), MD.toon(0x3f8a40), N);
    const leaf = new THREE.InstancedMesh(new THREE.SphereGeometry(0.06, 6, 4), MD.toon(0x4faa4a), N);
    const o = new THREE.Object3D(), tmpC = new THREE.Color();
    for (let i = 0; i < N; i++) {
      const a = r() * Math.PI * 2, rad = Math.sqrt(r()) * 2.6, d = gc.clone().applyAxisAngle(V3(0, 1, 0), Math.cos(a) * rad / R).applyAxisAngle(V3(1, 0, 0), Math.sin(a) * rad / R);
      MD.placeOn(G.planet, o, d, -0.02, r() * 6); const sc = 0.8 + r() * 0.5;
      o.scale.setScalar(sc); o.translateY(0.22 * sc); o.updateMatrix(); stem.setMatrixAt(i, o.matrix);
      o.translateY(0.25 * sc); o.scale.set(sc, sc * 1.1, sc); o.updateMatrix(); bloom.setMatrixAt(i, o.matrix);
      bloom.setColorAt(i, tmpC.setHex([0xe8405b, 0xf0566a, 0xd83c50, 0xff6a8a][i % 4]));
      o.translateY(-0.3 * sc); o.translateX(0.05); o.scale.set(sc * 1.4, sc * 0.3, sc * 0.7); o.updateMatrix(); leaf.setMatrixAt(i, o.matrix);
    }
    [bloom, stem, leaf].forEach(m => { m.castShadow = true; G.group.add(m); });
    const avoid = Object.values(s.spots).map(d => ({ d, a: 0.18 })).concat([{ d: gc, a: 0.26 }, { d: s.spots.arena, a: 0.3 }]);
    scatter(G, 22, 31, avoid, (d, rr) => { G.place(MD.makeCactus(), d, -0.03, rr() * 6); G.obstacle(d, 0.18); });
    scatter(G, 30, 37, avoid, (d, rr) => G.place(MD.makeRock(0.8 + rr() * 1.5, 0xc8a07a), d, -0.04));
    // keep the sun above the player's local horizon
    const tangentRef = V3(0.4, 0.3, 1).normalize();
    G.onUpdate(() => { const up = G.player.up; const t = tangentRef.clone().addScaledVector(up, -tangentRef.dot(up)).normalize(); G.sunDir.copy(up).multiplyScalar(0.62).addScaledVector(t, 0.78).normalize(); });
    G.setPlayer(s.spots.start, s.spots.plane);
  },
  async run(G) {
    const s = this.s, C = G.combat;
    C.showSword = true;
    await G.narrate(['小王子和狐狸又經過了好幾顆星球。', '地理學家說：「去拜訪地球吧。灰影就是從那裡開始的。」', '於是，第七顆星球，就是地球。'], 2);
    await G.say(F, '好大的沙漠……我好像在哪裡聞過這種風的味道。');
    G.setQuests([{ id: 'pilot', text: '拜訪墜落沙漠的飛行員' }]);
    // snake (optional)
    let snakeTalked = false;
    G.addInteract({ target: s.snake.root, radius: 1.1, enabled: () => !C.alive(), label: '和蛇說話', action: async () => {
      if (!snakeTalked) {
        snakeTalked = true;
        await G.say(P, '晚安。這是什麼星球？'); await G.say('蛇', '這是地球，這裡是非洲。');
        await G.say(P, '在沙漠裡好孤單啊……'); await G.say('蛇', '在人群裡，一樣孤單。', '那道灰影？它是所有被遺忘的東西聚成的。它就睡在那口井的旁邊。');
      } else await G.say('蛇', '……我能解開一切謎題。');
    } });
    await talkTo(G, s.pilot.root, '和飛行員說話', 1.5);
    G.facePlayer(s.pilot.root);
    await G.say(P, '請你……幫我畫一隻綿羊！'); await G.say('飛行員', '什麼？……好吧。');
    await G.say('飛行員', '（不耐煩地隨手畫了一個箱子）', '這是箱子。你要的綿羊就在裡面。');
    await G.say(P, '這正是我想要的！……看！牠睡著了。');
    const box = MD.makeBox(); G.place(box, sph(6.5, 12), -0.02, 0.4); G.audio.sfx('done');
    await G.say('飛行員', '我的飛機引擎壞了，水只夠喝八天……', '而且沙漠裡到處是沙子做成的怪物。拜託你，幫我把它們趕走好嗎？');
    G.quest('pilot', { done: true });
    await battle(G, 'sand', '保護飛行員的營地', [
      { kinds: [['wraith', 4]], dist: 3.5 },
      { kinds: [['crawler', 3], ['wraith', 2]], dist: 3.8, toast: '仙人掌爬蟲會噴出尖刺，用衝刺閃開！' },
      { kinds: [['wraith', 4], ['crawler', 3]], dist: 4 },
    ]);
    await G.say('飛行員', '謝謝你，小傢伙。你去走走吧，往東邊有一座玫瑰花園。');
    // garden visit
    G.addQuest({ id: 'garden', text: '拜訪玫瑰花園' });
    const gardenAnchor = new THREE.Object3D(); G.place(gardenAnchor, s.spots.garden, 0.5);
    const gm = G.mark(gardenAnchor, 1.5); G.hint = gardenAnchor;
    await G.waitFor(() => G.distTo(gardenAnchor) < 3.4 && !G.busy());
    gm.remove(); G.hint = null; G.player.locked = true;
    await G.say(P, '你們好。'); await G.say('玫瑰們', '你好。我們是玫瑰。');
    await G.narrate(['他的玫瑰曾說，她是全宇宙獨一無二的花。', '可是這裡，光是一座花園，就有五千朵一模一樣的花。'], 1.6);
    await G.say(P, '我以為我很富有，擁有一朵獨一無二的花。其實，那只是一朵普通的玫瑰……');
    await G.say(F, '不。去想一想你為她做過的事吧。', '你為她澆水、罩上玻璃罩、為她和毛毛蟲戰鬥……是你為她花費的時間，讓她變得那麼重要。');
    G.player.locked = false; G.quest('garden', { done: true });
    // night falls; the shadow rises by the well
    G.audio.setMood('night');
    await G.narrate(['夜晚降臨，星星開始發亮——除了灰色的那幾顆。', '「沙漠之所以美，是因為在某個地方，藏著一口井……」'], 1.8);
    let t = 0; G.onUpdate(dt => { if (t < 1) { t = Math.min(1, t + dt / 3); G.dayOverride = THREE.MathUtils.lerp(0.5, -0.6, t); } });
    G.addQuest({ id: 'well', text: '在星空下尋找沙漠中的井' });
    const wellGlow = MD.glowSprite(0x9ad0ff, 2.2, 0.8); wellGlow.position.copy(s.well.root.position).addScaledVector(s.spots.well, 0.8); G.group.add(wellGlow);
    const wm = G.mark(s.well.root, 1.8); G.hint = s.well.root;
    await G.waitFor(() => G.distTo(s.well.root) < 5 && !G.busy());
    wm.remove(); G.hint = null; G.quest('well', { done: true });
    const bossDir = s.spots.well.clone().applyAxisAngle(V3(0, 1, 0), 0.25).normalize();
    const b = await bossFight(G, 'serpent', bossDir, [['遺忘之影', '……小王子。所有人最後都會忘記。', '大人會忘記自己曾經是孩子，你也會忘記你的玫瑰……'], [F, '他不會忘記的！因為我們馴服了彼此——我們要對彼此負責！'], [BB, '汪汪汪！！（比比全身的毛都蓬了起來）']]);
    G.audio.setMood('night');
    await shard(G, b.w.up.clone());
    G.starLaugh.value = 0.6;
    await G.narrate(['五片星之碎片同時亮了起來。', '灰色的星星，一顆接著一顆，重新開始發光。'], 1.6);
    G.starLaugh.value = 0;
    // the fox's secret
    await G.say(F, '小王子，我送你一個秘密。很簡單：');
    await G.say(F, '只有用心才能看得清楚。\n真正重要的東西，用眼睛是看不見的。');
    await G.say(P, '真正重要的東西，用眼睛是看不見的……');
    await G.say(F, '你要永遠對你馴服的東西負責。你要對你的玫瑰負責……', '而我，會一直在麥田裡等你。只要看到金黃色的麥子，我就會想起你的頭髮。');
    G.burst(C.fox.m.head.getWorldPosition(V3()), 0xffe27a, 24, 1.4); G.audio.sfx('laugh');
    G.addQuest({ id: 'water', text: '用轆轤打水' });
    const mk = G.mark(s.well.root, 1.8); G.hint = s.well.root;
    let drank = false;
    const p = G.player;
    G.addInteract({ target: s.well.root, radius: 1.6, enabled: () => !drank, label: '用轆轤打水', action: async () => {
      drank = true; mk.remove(); G.hint = null; p.locked = true;
      for (let i = 0; i < 5; i++) { s.well.bucket.position.y = 0.6 + i * 0.12; p.reach = i % 2; G.audio.sfx('click'); await G.wait(0.35); }
      p.reach = 0; G.burst(s.well.bucket.getWorldPosition(V3()), 0x8fd0ff, 16, 1);
      G.audio.sfx('done'); G.quest('water', { done: true });
      await G.narrate(['這水不只是一般的水。', '它來自星空下的跋涉、轆轤的歌聲、手臂的力氣……', '它就像一份禮物，對心靈很好。'], 1.4);
      await G.say(P, '其實大家要找的，在一朵玫瑰、或是一點點水裡就能找到。', '可是眼睛是看不見的。必須用心去找。');
      p.locked = false;
    } });
    await G.waitFor(() => drank && !p.locked);
    C.enabled = false;
    this.s.done = true;
  }
};

export const LEVELS = [B612, KING, LAMP, BIZ, EARTH];

// ================================================================= Ending
export async function playEnding(G) {
  const p = G.player;
  G.audio.setMood('night');
  await G.wait(0.6);
  await G.say(P, '今天晚上，我的星星會剛好出現在我去年降落的地方上空。');
  await G.say(P, '每個人都有自己的星星，可是那些星星不會說話。', '當你在夜裡仰望星空，因為我住在其中一顆星星上，因為我在其中一顆星星上笑著……', '對你來說，就好像所有的星星都在笑。');
  G.audio.sfx('laugh');
  let t = 0; G.onUpdate(dt => { t += dt; G.starLaugh.value = Math.min(1, t / 2); });
  await G.wait(3);
  await G.say(P, '我得回去了，回到我的玫瑰身邊。我要對她負責。');
  await G.say(F, '我跟你一起回去。我們要對彼此負責，記得嗎？');
  await G.say(BB, '汪！（比比跳進小王子懷裡）');
  // a golden star descends and lifts him home
  const star = MD.makeStar(1.6); const pw = G.princePos(); const up = p.up.clone();
  star.position.copy(pw).addScaledVector(up, 12); G.group.add(star);
  const side = V3().crossVectors(up, p.fwd).normalize();
  G.cam.override = { pos: pw.clone().addScaledVector(up, 1.6).addScaledVector(side, 5).addScaledVector(p.fwd, 2), look: pw.clone().addScaledVector(up, 2.2), up, speed: 2 };
  p.locked = true;
  let k = 0, lift = 0;
  G.onUpdate(dt => {
    k += dt; star.userData.spin.rotation.y += dt * 2;
    if (k < 3) star.position.lerp(G.princePos().addScaledVector(up, 1.8), dt * 1.2);
    else { lift += dt * (0.3 + lift * 0.6); p.lift = lift; p.wind = 1; star.position.copy(G.princePos()).addScaledVector(up, 1.6); if (Math.random() < 0.5) G.burst(star.position, 0xffe27a, 1, 0.6); }
  });
  G.audio.sfx('whoosh');
  await G.wait(7);
  await G.fade(1, '#fff8e6', 1600);
  p.lift = 0; p.wind = 0; p.locked = false;

  // back home on B612
  G.clearLevel(); G.mode = 'title'; G.group.add(G.prince.root);
  G.audio.setMood('home');
  const pl = G.setPlanet({ radius: 2.2, colors: [0x9a8462, 0x6a7040, 0x557a30], detail: 16 });
  const rose = MD.makeRose(); rose.dome.visible = false; MD.placeOn(pl, rose.root, sph(60, -25)); G.group.add(rose.root); G.onUpdate(dt => rose.update(dt));
  const box = MD.makeBox(); MD.placeOn(pl, box, sph(65, 45), 0, 0.6); G.group.add(box);
  [[30, 120], [10, 160]].forEach(([a, b]) => { const v = MD.makeVolcano(true, 0.6); MD.placeOn(pl, v.root, sph(a, b)); v.dirty = false; G.group.add(v.root); G.onUpdate(dt => v.update(dt)); });
  MD.placeOn(pl, G.prince.root, sph(80, 10), -0.02, -0.5);
  const fx = G.combat.fox.m; fx.root.visible = true; MD.placeOn(pl, fx.root, sph(72, 35), -0.02, -1.2); G.group.add(fx.root); G.onUpdate(dt => fx.update(dt, 0, true));
  const bb = G.combat.bibi.m; bb.root.visible = true; MD.placeOn(pl, bb.root, sph(76, -14), -0.02, 0.6); G.group.add(bb.root); G.onUpdate(dt => bb.update(dt, 0, true));
  G.sunDir.set(1, 0.1, 0.5).normalize();
  G.cam.override = { pos: V3(0, 2.2, 7.5), look: V3(0, 1.5, 0), up: V3(0, 1, 0), speed: 1.5 };
  G.starLaugh.value = 1;
  await G.fade(0, '#fff8e6', 2000);
  G.audio.sfx('laugh');
  await G.wait(4);
}
