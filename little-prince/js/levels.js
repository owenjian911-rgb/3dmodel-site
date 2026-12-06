// Story chapters. Dialogue lines are short paraphrases inspired by the novel.
import * as THREE from 'three';
import * as MD from './models.js';

const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const sph = MD.sph;
const P = '小王子';
function rng(seed) { return () => (seed = (seed * 16807) % 2147483647) / 2147483647; }

// ---------------------------------------------------------------- NPC walking on a sphere
class Walker {
  constructor(G, obj, dir) {
    this.G = G; this.obj = obj; this.up = dir.clone().normalize();
    this.fwd = V3(0, 1, 0).cross(this.up); if (this.fwd.lengthSq() < 1e-4) this.fwd.set(1, 0, 0); this.fwd.normalize();
    this.speed = 0; this.pose();
  }
  pos() { return this.obj.position.clone(); }
  face(target, rate, dt) {
    const v = target.clone().sub(this.pos()); v.addScaledVector(this.up, -v.dot(this.up));
    if (v.lengthSq() < 1e-6) return; v.normalize(); this.fwd.lerp(v, Math.min(1, rate * dt)).normalize(); this.pose();
  }
  move(dt, dir, speed) {
    const R = this.G.planet.radius;
    if (dir) { const v = dir.clone(); v.addScaledVector(this.up, -v.dot(this.up)); if (v.lengthSq() > 1e-6) { v.normalize(); if (this.fwd.dot(v) < -0.95) v.add(V3().crossVectors(this.up, this.fwd).multiplyScalar(0.3)).normalize(); this.fwd.lerp(v, 1 - Math.exp(-8 * dt)).normalize(); } }
    this.speed = speed;
    if (speed > 0) { const ax = V3().crossVectors(this.up, this.fwd).normalize(), a = speed * dt / R; this.up.applyAxisAngle(ax, a); this.fwd.applyAxisAngle(ax, a); }
    for (const o of this.G.obstacles) { const d = this.up.angleTo(o.dir), min = o.ang + 0.2 / R; if (d < min && d > 1e-5) this.up.applyAxisAngle(V3().crossVectors(o.dir, this.up).normalize(), min - d); }
    this.up.normalize(); this.fwd.addScaledVector(this.up, -this.fwd.dot(this.up)).normalize();
    this.pose();
  }
  moveToward(target, dt, speed, stop = 0.5) {
    const p = this.pos(), d = p.distanceTo(target);
    if (d < stop) { this.speed = 0; this.face(target, 6, dt); return true; }
    this.move(dt, target.clone().sub(p), speed); return false;
  }
  pose() {
    this.obj.position.copy(this.up).multiplyScalar(this.G.planet.heightAt(this.up));
    this.obj.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(V3().crossVectors(this.up, this.fwd), this.up, this.fwd));
  }
}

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

// ================================================================= Chapter 1: B612
const B612 = {
  chapter: '第一章 · 小行星 B612', mood: 'home',
  preview: { radius: 4.5, colors: [0xf2b878, 0xdc8a4c, 0x9ab868] },
  build(G) {
    const s = this.s = {};
    const pl = G.setPlanet({ radius: 4.5, colors: [0xf2b878, 0xdc8a4c, 0x9ab868], amp: 0.05, detail: 28, speed: 2.2 });
    G.sunDir.set(0.2, 0.9, 0.4).normalize(); G.sunAxis.set(0.3, 0.1, 1).normalize(); G.sunSpeed = Math.PI * 2 / 160;
    s.volcanoes = [[sph(25, 95), true], [sph(-5, 125), true], [sph(40, 150), false]].map(([d, act], i) => {
      const v = MD.makeVolcano(act, act ? 1.15 : 0.95); G.place(v.root, d, -0.05, i); G.obstacle(d, 0.65); G.onUpdate(dt => v.update(dt)); v.dir = d; return v;
    });
    s.rose = MD.makeRose(); G.place(s.rose.root, sph(15, -30), -0.02, 0.5); G.obstacle(sph(15, -30), 0.25); G.onUpdate(dt => s.rose.update(dt));
    s.chair = MD.makeChair(); s.chairDir = sph(-30, -70); G.place(s.chair, s.chairDir, -0.02, 1.2);
    s.can = MD.makeWateringCan(); G.place(s.can, sph(40, -60), -0.02, 0.3);
    const avoid = [...s.volcanoes.map(v => ({ d: v.dir, a: 0.3 })), { d: sph(15, -30), a: 0.15 }];
    scatter(G, 7, 7, avoid, (d, r) => G.place(MD.makeRock(0.6 + r(), 0xa88f72), d, -0.03));
    grass(G, 40, 3);
    const bb = MD.makeBaobab(0.5); // a warning: one baobab already grown far away... on a little rock in the sky
    const isle = MD.makePlanet({ radius: 0.9, colors: [0xa89070, 0x8a7a5a], detail: 6 }); isle.mesh.position.set(-9, 6, -12); bb.position.y = 0.85; isle.mesh.add(bb); G.group.add(isle.mesh);
    G.onUpdate(dt => { isle.mesh.rotation.y += dt * 0.1; });
    G.setPlayer(sph(5, 10), sph(10, -40));
  },
  async run(G) {
    const s = this.s, p = G.player;
    await G.say(P, '早安，我的星球！', '每天早上梳洗好自己之後，也要仔細地幫星球梳洗。');
    G.setQuests([
      { id: 'baobab', text: '拔掉猴麵包樹的幼苗', total: 6 },
      { id: 'volcano', text: '清理火山', total: 3 },
      { id: 'water', text: '拿灑水壺幫玫瑰澆水' },
      { id: 'dome', text: '為玫瑰罩上玻璃罩' },
    ]);
    G.toast('猴麵包樹的芽要趁小拔掉，否則它會把整顆星球撐裂！', 4);

    // --- baobab sprouts: keep appearing, grow over time
    let pulled = 0; const sprouts = [];
    const spawnSprout = () => {
      const avoid = [...G.obstacles.map(o => ({ d: o.dir, a: o.ang + 0.3 })), { d: s.chairDir, a: 0.3 }, { d: s.can.getWorldPosition(V3()), a: 0.25 }, ...sprouts.map(x => ({ d: x.dir, a: 0.3 })), { d: p.up, a: 0.25 }];
      const d = scatter(G, 1, Math.floor(Math.random() * 1e6) + 1, avoid, () => { })[0]; if (!d) return;
      const sp = MD.makeSprout(); sp.dir = d; sp.size = 0.5; sp.tugs = 0; G.place(sp.root, d, -0.03, Math.random() * 6);
      sp.root.scale.setScalar(0.01); sprouts.push(sp);
      sp.mark = G.mark(sp.root, 0.8);
      sp.it = G.addInteract({ target: sp.root, radius: 0.9, label: () => sp.size > 1.3 ? '用力拔起大幼苗！' : '拔起猴麵包樹幼苗', action: async () => {
        sp.tugs++; p.reach = 1; G.audio.sfx('swish');
        if (sp.size > 1.3 && sp.tugs < 3) { G.toast(`它長太大了，再用力一點！(${sp.tugs}/3)`, 1.2); sp.root.rotation.z = 0.2 * (sp.tugs % 2 ? 1 : -1); await G.wait(0.25); p.reach = 0; return; }
        sp.it.remove(); sp.mark.remove(); sprouts.splice(sprouts.indexOf(sp), 1);
        G.audio.sfx('pop'); G.burst(sp.root.getWorldPosition(V3()), 0x9fd36a, 12, 1.2);
        let t = 0; const u = G.onUpdate(dt => { t += dt; sp.root.position.addScaledVector(sp.dir, dt * 4); sp.root.rotation.y += dt * 12; if (t > 0.6) { sp.root.visible = false; G.updaters.splice(G.updaters.indexOf(u), 1); } });
        pulled++; G.quest('baobab', { n: pulled }); await G.wait(0.25); p.reach = 0;
        if (pulled === 1) G.say(P, '要每天記得拔。它們的芽跟玫瑰的芽很像，一分辨出來就要馬上拔掉。');
      } });
    };
    for (let i = 0; i < 3; i++) spawnSprout();
    let spawnT = 0;
    G.onUpdate(dt => {
      sprouts.forEach(sp => { sp.size = Math.min(1.9, sp.size + dt / 30); const k = sp.root.scale.x; sp.root.scale.setScalar(k + (sp.size - k) * Math.min(1, dt * 3)); });
      spawnT += dt;
      if (pulled + sprouts.length < 6 && spawnT > 6) { spawnT = 0; spawnSprout(); }
    });

    // --- volcanoes
    let cleaned = 0;
    s.volcanoes.forEach(v => {
      const tgt = new THREE.Object3D(); v.root.add(tgt); tgt.position.y = 0.3;
      const mk = G.mark(v.root, 1.5);
      const it = G.addInteract({ target: tgt, radius: 1.4, label: v.active ? '清理活火山' : '也清理一下死火山', action: async () => {
        it.remove(); mk.remove(); p.locked = true; G.facePlayer(v.root, 0);
        for (let i = 0; i < 3; i++) { p.reach = 1; G.audio.sfx('swish'); await G.wait(0.3); p.reach = 0; await G.wait(0.15); }
        v.clean(); G.burst(tgt.getWorldPosition(V3()).addScaledVector(v.dir, 0.4), 0xe0d0c0, 10, 1); p.locked = false;
        cleaned++; G.quest('volcano', { n: cleaned });
        if (!v.active) G.say(P, '「誰知道會發生什麼事呢？」死火山也得清理。', '火山清理得好，就會溫和地、規律地燃燒，不會爆發。');
        else if (cleaned === 1) G.toast('清理乾淨的活火山很適合用來熱早餐！', 2.6);
      } });
    });

    // --- watering can & rose
    const canMark = G.mark(s.can, 0.6);
    const canIt = G.addInteract({ target: s.can, radius: 0.8, label: '拿起灑水壺', action: async () => {
      canIt.remove(); canMark.remove(); G.audio.sfx('chime');
      s.can.position.set(0, -0.05, 0.08); s.can.quaternion.identity(); s.can.rotation.y = Math.PI / 2; G.prince.hand.add(s.can);
      roseMark = G.mark(s.rose.root, 1.1);
    } });
    let roseMark = null, roseStage = 0;
    G.addInteract({ target: s.rose.root, radius: 1.1, enabled: () => roseStage < 3 && !G.busy(),
      label: () => roseStage === 0 ? (s.can.parent === G.prince.hand ? '幫玫瑰澆水' : '和玫瑰說話') : roseStage === 1 ? '罩上玻璃罩' : '和玫瑰說話',
      action: async () => {
        G.facePlayer(s.rose.root, 0);
        if (roseStage === 0) {
          if (s.can.parent !== G.prince.hand) { await G.say('玫瑰', '你沒看見我口渴了嗎？去把灑水壺拿來呀。'); return; }
          p.reach = 1; for (let i = 0; i < 6; i++) { G.burst(s.rose.bloom.getWorldPosition(V3()), 0x8fd0ff, 4, 0.6); await G.wait(0.18); } p.reach = 0;
          s.can.removeFromParent(); roseMark?.remove(); G.quest('water', { done: true }); roseStage = 1;
          await G.say('玫瑰', '啊……我才剛醒來呢。真抱歉，我的花瓣還亂糟糟的……');
          const c = await G.choose(P, '', ['你真美！', '你好像有點驕傲。']);
          if (c === 0) await G.say('玫瑰', '是吧？而且我是和太陽同時誕生的。');
          else await G.say('玫瑰', '哼。我有四根刺呢，連老虎都不怕。');
          await G.say('玫瑰', '晚上請把我放在玻璃罩下。你這裡好冷……風又大。');
          roseMark = G.mark(s.rose.root, 1.1);
        } else if (roseStage === 1) {
          s.rose.dome.visible = true; s.rose.dome.scale.setScalar(0.01); G.audio.sfx('chime');
          let t = 0; G.onUpdate(dt => { if (t < 1) { t = Math.min(1, t + dt * 2); s.rose.dome.scale.setScalar(t); } });
          roseMark?.remove(); G.quest('dome', { done: true }); roseStage = 2;
          await G.say('玫瑰', '……謝謝你。');
        } else {
          await G.say('玫瑰', '我得忍受兩三隻毛毛蟲，才能認識蝴蝶。聽說蝴蝶非常美。');
        }
      } });

    // --- sunset chair (optional)
    let sunsets = 0, sitting = false, prevDay = p.up.dot(G.sunDir);
    G.onUpdate(() => { const d = p.up.dot(G.sunDir); if (prevDay > 0 && d <= 0) { sunsets++; if (sitting) G.toast(`第 ${sunsets} 次日落`, 1.8); } prevDay = d; });
    G.addInteract({ target: s.chair, radius: 1, label: '坐在椅子上看日落', action: async () => {
      sitting = true; p.locked = true; G.player.up.copy(s.chairDir).normalize();
      await G.say(P, '你知道嗎……一個人難過的時候，就會喜歡看日落。');
      const sp = G.sunSpeed; G.sunSpeed = sp * 30; const dist = G.cam.dist; G.cam.dist = 8;
      const target = sunsets + 3; await Promise.race([G.waitFor(() => sunsets >= target), G.wait(25)]);
      G.sunSpeed = sp; G.cam.dist = dist; sitting = false; p.locked = false;
      G.toast('在這麼小的星球上，只要把椅子挪幾步，就能再看一次日落。', 3.5);
    } });

    await G.waitFor(() => ['baobab', 'volcano', 'water', 'dome'].every(G.questDone));
    await G.wait(0.8);
    G.addQuest({ id: 'bye', text: '向玫瑰道別' });
    roseStage = 3; const mk = G.mark(s.rose.root, 1.1); G.hint = s.rose.root;
    let bye = false;
    const it = G.addInteract({ target: s.rose.root, radius: 1.1, label: '向玫瑰道別', action: async () => { bye = true; } });
    await G.waitFor(() => bye); it.remove(); mk.remove(); G.hint = null;
    await G.say(P, '再見了。');
    await G.say('玫瑰', '……', '我以前真傻。請你原諒我。試著快樂起來吧。', '我當然愛你。你一直不知道，那是我的錯。', '把玻璃罩拿開吧，我不需要它了。', '別再磨蹭了。既然決定要走，那就走吧。');
    G.quest('bye', { done: true });
    await G.narrate(['「我那時太年輕了，還不懂得怎麼去愛她。」'], 2.2);
    await depart(G);
  }
};

// ================================================================= Chapter 2: the King
const KING = {
  chapter: '第二章 · 國王的星球', mood: 'king',
  preview: { radius: 3.2, colors: [0xb48ae4, 0x8a62c8, 0xeacbff], seed: 2 },
  build(G) {
    const s = this.s = {};
    G.setPlanet({ radius: 3.2, colors: [0xb48ae4, 0x8a62c8, 0xeacbff], amp: 0.04, detail: 24, seed: 2, speed: 2 });
    G.sunDir.copy(sph(5, 40)).normalize(); G.sunSpeed = 0;
    s.throne = MD.makeThrone(); G.place(s.throne, sph(25, 0), -0.03, Math.PI); G.obstacle(sph(25, 0), 0.6);
    s.king = MD.makeKing(); s.throne.add(s.king.root); s.king.root.position.set(0, 0.18, 0.05); s.king.root.scale.setScalar(1.1);
    G.onUpdate(dt => s.king.update(dt));
    s.flags = [sph(-30, 120), sph(5, -120), sph(-70, 30)].map((d, i) => { const f = MD.makeFlag(0xe8e0d0); G.place(f.root, d, -0.03, i); f.dir = d; return f; });
    s.rat = MD.makeRat(); G.group.add(s.rat.root); s.ratW = new Walker(G, s.rat.root, sph(-20, -160));
    s.rat.root.visible = false;
    grass(G, 25, 5, 0x9a8ac0);
    scatter(G, 6, 9, [{ d: sph(25, 0), a: 0.5 }], (d, r) => G.place(MD.makeRock(0.7 + r(), 0x9a90b0), d, -0.03));
    G.setPlayer(sph(-10, 0), sph(25, 0));
  },
  async run(G) {
    const s = this.s, p = G.player, K = '國王';
    G.setQuests([{ id: 'meet', text: '拜見國王' }]);
    let mk = G.mark(s.king.root, 1.8); G.hint = s.king.root;
    let talk = false; let it = G.addInteract({ target: s.throne, radius: 1.8, label: '拜見國王', action: async () => { talk = true; } });
    await G.waitFor(() => talk); it.remove(); mk.remove(); G.hint = null;
    await G.say(K, '啊！來了一個臣民！');
    await G.say(P, '（他從沒見過我，怎麼認得出我呢？）', '（對國王來說，所有人都是臣民吧。）');
    await G.say(K, '走近一點，好讓我看清楚你。');
    await G.narrate(['小王子走了好久的路，忍不住打了個哈欠。'], 1.2);
    await G.say(K, '在國王面前打哈欠是不合禮儀的！我禁止你打哈欠。');
    await G.say(P, '我忍不住……我走了好長的路，一直沒睡覺。');
    await G.say(K, '那麼……我命令你打哈欠！好多年沒看人打哈欠了，這可新鮮。');
    const c = await G.choose(P, '', ['（打一個大大的哈欠）', '（努力忍住不打哈欠）']);
    if (c === 0) await G.say(K, '很好！你非常服從命令。');
    else await G.say(K, '嗯……那我命令你有時打哈欠，有時……嗯嗯……不打。');
    await G.say(K, '我統治一切。我的星球、別的行星，還有那些星星。', '我的權威必須合情合理。我若命令將軍變成海鳥，他做不到，那是我的錯。');
    await G.say(K, '現在，我命令你去巡視我的王國！去碰一碰那三面旗子。');
    G.quest('meet', { done: true });
    G.addQuest({ id: 'flags', text: '巡視王國（碰觸旗子）', total: 3 });
    let n = 0; const marks = s.flags.map(f => G.mark(f.root, 1.3));
    s.flags.forEach((f, i) => { f.got = false; });
    G.onUpdate(() => {
      s.flags.forEach((f, i) => {
        if (!f.got && G.distTo(f.root) < 0.8) {
          f.got = true; f.mat.color.set(0xf2c84b); marks[i].remove(); G.audio.sfx('chime'); G.burst(f.root.getWorldPosition(V3()).addScaledVector(f.dir, 0.8), 0xf2c84b, 10);
          n++; G.quest('flags', { n }); if (n === 1) G.toast('這個王國……真的好小。', 2);
        }
      });
    });
    await G.waitFor(() => n >= 3);
    G.addQuest({ id: 'report', text: '回報國王' });
    mk = G.mark(s.king.root, 1.8); G.hint = s.king.root; talk = false;
    it = G.addInteract({ target: s.throne, radius: 1.8, label: '回報國王', action: async () => { talk = true; } });
    await G.waitFor(() => talk); it.remove(); mk.remove(); G.hint = null; G.quest('report', { done: true });
    await G.say(K, '這麼快？……很好，很好。', '我的星球上有一隻老鼠，夜裡我常聽見牠的聲音。去把牠帶來，我要審判牠！');
    G.addQuest({ id: 'rat', text: '抓住到處亂跑的老鼠' });
    s.rat.root.visible = true; let caught = false, ratMark = G.mark(s.rat.root, 0.6); G.hint = s.rat.root;
    G.onUpdate(dt => {
      if (caught) return;
      const d = G.distTo(s.rat.root), away = s.rat.root.position.clone().sub(G.princePos());
      if (d < 2.2) s.ratW.move(dt, away.add(s.ratW.fwd.clone().multiplyScalar(0.6)), 1.75);
      else { s.ratW.move(dt, s.ratW.fwd.clone().applyAxisAngle(s.ratW.up, Math.sin(G.time) * 0.8), 0.6); }
    });
    it = G.addInteract({ target: s.rat.root, radius: 0.75, label: '抓住老鼠', action: async () => {
      caught = true; it.remove(); ratMark.remove(); G.audio.sfx('pop');
      s.rat.root.removeFromParent(); s.rat.root.position.set(0, -0.08, 0.05); s.rat.root.quaternion.identity(); G.prince.hand.add(s.rat.root);
      G.quest('rat', { done: true });
    } });
    await G.waitFor(() => caught);
    G.addQuest({ id: 'judge', text: '把老鼠帶去給國王審判' });
    mk = G.mark(s.king.root, 1.8); G.hint = s.king.root; talk = false;
    it = G.addInteract({ target: s.throne, radius: 1.8, label: '把老鼠交給國王', action: async () => { talk = true; } });
    await G.waitFor(() => talk); it.remove(); mk.remove(); G.hint = null;
    await G.say(K, '你可以判牠死刑。牠的性命就取決於你的判決。');
    const j = await G.choose(P, '', ['我不喜歡判死刑。', '請赦免牠吧。']);
    await G.say(K, j === 0 ? '那就每次判完都赦免牠。要節省著用，因為牠是唯一的一隻。' : '准了！每次都赦免牠。畢竟牠是唯一的一隻。');
    s.rat.root.removeFromParent(); G.audio.sfx('chime'); G.quest('judge', { done: true });
    await G.say(K, '審判自己比審判別人難得多。', '如果你能好好審判自己，你就是一位真正的智者。');
    await G.say(P, '我在哪裡都能審判自己，不必住在這裡。我要走了。');
    const c2 = await G.choose(P, '', ['陛下，請命令我在一分鐘內離開吧！', '（不說話，準備出發）']);
    if (c2 === 0) await G.say(K, '……嗯！我命令你離開！');
    await G.say(K, '我任命你為我的大使！');
    await G.narrate(['「大人們真奇怪。」小王子在旅途中對自己說。'], 2);
    await depart(G);
  }
};

// ================================================================= Chapter 3: the Lamplighter
const LAMP = {
  chapter: '第三章 · 點燈人的星球', mood: 'lamp',
  preview: { radius: 2.4, colors: [0x5ccab8, 0x2fa098, 0xaaf2da], seed: 4 },
  build(G) {
    const s = this.s = {};
    G.setPlanet({ radius: 2.4, colors: [0x5ccab8, 0x2fa098, 0xaaf2da], amp: 0.04, detail: 22, seed: 4, speed: 1.8, camDist: 5 });
    s.lampDir = sph(20, 0);
    G.sunDir.copy(sph(20, 0)).applyAxisAngle(V3(0, 1, 0), -0.4); G.sunAxis.set(0, 1, 0.15).normalize(); G.sunSpeed = 0;
    s.lamp = MD.makeLampPost(); G.place(s.lamp.root, s.lampDir, -0.03); G.obstacle(s.lampDir, 0.25);
    s.man = MD.makeLamplighter(); G.place(s.man.root, sph(20, 14), -0.02, -1.6);
    G.onUpdate(dt => s.man.update(dt));
    grass(G, 18, 11, 0x6aa890);
    G.setPlayer(sph(-15, 10), s.lampDir);
  },
  async run(G) {
    const s = this.s, p = G.player, L = '點燈人';
    const DAY = 2 * Math.PI / 10;
    // initially the planet spins and he toggles automatically
    G.sunSpeed = DAY; let auto = true;
    const lampDay = () => s.lamp.root.position.clone().normalize().dot(G.sunDir);
    G.onUpdate(() => { if (!auto) return; const d = lampDay(); if (d < -0.05 && !s.lamp.on) { s.lamp.set(true); } if (d > 0.05 && s.lamp.on) { s.lamp.set(false); } });
    G.setQuests([{ id: 'talk', text: '和點燈人說話' }]);
    let mk = G.mark(s.man.root, 1.6), talk = false; G.hint = s.man.root;
    let it = G.addInteract({ target: s.man.root, radius: 1.3, label: '和點燈人說話', action: async () => { talk = true; } });
    await G.waitFor(() => talk); it.remove(); mk.remove(); G.hint = null;
    G.facePlayer(s.man.root);
    await G.say(P, '早安。你為什麼剛剛把路燈熄了？');
    await G.say(L, '這是命令。早安。', '……晚安。', '早安。');
    await G.say(L, '以前星球轉得很慢，我早上熄燈，晚上點燈，其餘時間可以休息、睡覺。', '可是星球一年比一年轉得快，命令卻沒有改！', '現在它一分鐘轉一圈，我連一秒鐘的休息都沒有。');
    await G.say(P, '我來幫你吧！');
    await G.say(L, '真的嗎？天黑的時候點亮路燈，天亮的時候熄滅它。拜託你了。');
    G.quest('talk', { done: true });
    G.addQuest({ id: 'lamp', text: '天黑點燈、天亮熄燈', total: 6 });
    auto = false; let n = 0, last = 0;
    mk = G.mark(s.lamp.root, 2.3);
    // the lamplighter takes a nap
    s.man.root.rotateY(Math.PI * 0.6); let zz = 0;
    G.onUpdate(dt => { zz += dt; if (zz > 3 && n < 6) { zz = 0; G.burst(s.man.head.getWorldPosition(V3()).addScaledVector(s.man.root.position.clone().normalize(), 0.3), 0xbfe0ff, 2, 0.4); } });
    it = G.addInteract({ target: s.lamp.root, radius: 1.3,
      label: () => s.lamp.on ? '熄滅路燈' : '點亮路燈',
      action: async () => {
        if (G.time - last < 0.4) return; last = G.time;
        const d = lampDay(), night = d < -0.05, day = d > 0.05;
        if ((!s.lamp.on && night) || (s.lamp.on && day)) {
          s.lamp.set(!s.lamp.on); G.audio.sfx('chime'); n++; G.quest('lamp', { n });
          G.burst(s.lamp.root.getWorldPosition(V3()).addScaledVector(s.lampDir, 1.7), 0xffd27a, 8, 0.8);
        } else { G.audio.sfx('bad'); G.toast(s.lamp.on ? '現在還是晚上呢，等天亮再熄燈。' : '天還亮著呢，等天黑再點燈。', 1.6); }
      } });
    await G.waitFor(() => n >= 6);
    it.remove(); mk.remove(); G.sunSpeed = DAY * 0.4; auto = true;
    s.man.root.rotateY(-Math.PI * 0.6);
    await G.say(L, '呼——謝謝你！我好久好久沒有打盹了。', '我這輩子最喜歡的事情，就是睡覺。');
    await G.say(P, '（他是我唯一可以當朋友的人，因為他關心的是自己以外的事情。）', '（可是他的星球實在太小了，容不下兩個人……）');
    await G.say(P, '在這顆星球上，一天可以看一千四百四十次日落呢！');
    await depart(G);
  }
};

// ================================================================= Chapter 4: the Businessman
const BIZ = {
  chapter: '第四章 · 商人的星球', mood: 'biz',
  preview: { radius: 3.4, colors: [0x8aa2cc, 0x5c74a4, 0xcad6ee], seed: 6 },
  build(G) {
    const s = this.s = {};
    G.setPlanet({ radius: 3.4, colors: [0x8aa2cc, 0x5c74a4, 0xcad6ee], amp: 0.05, detail: 24, seed: 6, speed: 2.2 });
    G.sunDir.copy(sph(30, 20)); G.sunAxis.set(0.2, 1, 0).normalize(); G.sunSpeed = Math.PI * 2 / 90;
    s.desk = MD.makeDesk(); G.place(s.desk, sph(20, 0), -0.03, Math.PI); G.obstacle(sph(20, 0), 0.6);
    s.man = MD.makeBusinessman(); G.place(s.man.root, sph(28, 0), -0.03, Math.PI);
    G.onUpdate(dt => s.man.update(dt));
    scatter(G, 8, 13, [{ d: sph(24, 0), a: 0.5 }], (d, r) => G.place(MD.makeRock(0.6 + r(), 0x8a90a0), d, -0.03));
    G.setPlayer(sph(-10, 0), sph(20, 0));
  },
  async run(G) {
    const s = this.s, p = G.player, B = '商人';
    G.setQuests([{ id: 'talk', text: '和忙碌的商人說話' }]);
    let mk = G.mark(s.man.root, 1.8), talk = false; G.hint = s.man.root;
    let it = G.addInteract({ target: s.desk, radius: 1.5, label: '和商人說話', action: async () => { talk = true; } });
    await G.waitFor(() => talk); it.remove(); mk.remove(); G.hint = null;
    await G.say(B, '三加二等於五。五加七等於十二。十二加三等於十五……', '……總共是五億零一百六十二萬兩千七百三十一。');
    await G.say(P, '五億什麼？');
    await G.say(B, '那些小小的、金色的、讓懶人胡思亂想的東西。', '星星！我是個正經人，我沒有時間胡思亂想。');
    await G.say(P, '你要星星做什麼？');
    await G.say(B, '我擁有它們。因為我是第一個想到要擁有它們的人。', '對了——剛才又有幾顆星星掉到我的星球上。去幫我撿回來，我得記在帳上。');
    G.quest('talk', { done: true });
    G.addQuest({ id: 'fallen', text: '撿起掉落的星星', total: 7 });
    let got = 0; const fallen = [];
    const drop = () => {
      const d = V3().randomDirection(); if (d.angleTo(sph(24, 0)) < 0.4) return;
      const st = MD.makeStar(0.8); G.group.add(st);
      const h = G.planet.heightAt(d) + 0.4; const from = d.clone().multiplyScalar(h + 9).add(V3().randomDirection().multiplyScalar(3));
      fallen.push({ st, d, t: 0, from, to: d.clone().multiplyScalar(h), landed: false, life: 16 });
    };
    let dt0 = 0;
    G.onUpdate((dt, time) => {
      dt0 += dt; if (got < 7 && dt0 > 2 && fallen.length < 4) { dt0 = 0; drop(); }
      for (let i = fallen.length - 1; i >= 0; i--) {
        const f = fallen[i];
        if (!f.landed) { f.t += dt * 0.9; f.st.position.lerpVectors(f.from, f.to, Math.min(1, f.t)); if (f.t >= 1) { f.landed = true; G.audio.sfx('blip'); G.burst(f.to, 0xffe27a, 6, 0.8); } if (Math.random() < 0.6) G.burst(f.st.position, 0xffd890, 1, 0.1); }
        else { f.life -= dt; f.st.position.copy(f.to).addScaledVector(f.d, Math.sin(time * 3 + i) * 0.08); }
        f.st.userData.spin.rotation.y += dt * 3;
        if (f.landed && G.distTo(f.st) < 0.8) { G.group.remove(f.st); fallen.splice(i, 1); got++; G.addStar(); G.audio.sfx('star'); G.burst(f.to, 0xffe27a, 10); G.quest('fallen', { n: got }); }
        else if (f.life < 0) { G.burst(f.st.position, 0xffe27a, 6); G.group.remove(f.st); fallen.splice(i, 1); }
      }
      if (fallen.length) { let best = null, bd = 1e9; fallen.forEach(f => { if (f.landed) { const d = G.distTo(f.st); if (d < bd) { bd = d; best = f.st; } } }); G.hint = got < 7 ? best : G.hint; }
    });
    await G.waitFor(() => got >= 7);
    fallen.forEach(f => G.group.remove(f.st)); fallen.length = 0;
    G.addQuest({ id: 'back', text: '回到商人身邊' });
    mk = G.mark(s.man.root, 1.8); G.hint = s.man.root; talk = false;
    it = G.addInteract({ target: s.desk, radius: 1.5, label: '和商人說話', action: async () => { talk = true; } });
    await G.waitFor(() => talk); it.remove(); mk.remove(); G.hint = null; G.quest('back', { done: true });
    const c = await G.choose(P, '這些星星該怎麼辦呢？', ['把星星交給商人', '把星星放回天空']);
    if (c === 0) await G.say(B, '很好！我把數字寫在一張小紙條上，鎖進抽屜裡。這就夠了。');
    else {
      for (let i = 0; i < 7; i++) { const st = MD.makeStar(0.7); st.position.copy(G.princePos()).addScaledVector(p.up, 1); G.group.add(st); const v = p.up.clone().multiplyScalar(3).add(V3().randomDirection()); G.onUpdate(dt => { st.position.addScaledVector(v, dt); st.userData.spin.rotation.y += dt * 4; }); }
      G.audio.sfx('laugh');
      await G.say(B, '喂！那是我的星星！五億零一百六十二萬兩千七百……呃，我得重算了。');
    }
    await G.say(P, '我擁有一朵花，我每天幫她澆水。我擁有三座火山，每個星期都清理它們。', '我擁有它們，對它們是有用的。可是你對星星一點用處也沒有。');
    await G.say(B, '……');
    await G.narrate(['「大人們真的非常非常奇怪。」'], 1.6);
    await depart(G);
  }
};

// ================================================================= Chapter 5: Earth
const EARTH = {
  chapter: '第五章 · 地球的沙漠', mood: 'earth',
  preview: { radius: 9, colors: [0xf8c272, 0xe29a50, 0xffe2aa], seed: 8 },
  build(G) {
    const s = this.s = {};
    const R = 14;
    G.setPlanet({ radius: R, colors: [0xf8c272, 0xe29a50, 0xffe2aa], amp: 0.025, freq: 2.4, detail: 56, seed: 8, speed: 3.4, camDist: 6, stripes: 60 });
    G.dayOverride = 0.55;
    s.spots = { start: sph(0, 0), plane: sph(9, 14), snake: sph(-5, -9), tree: sph(-14, 48), garden: sph(24, 95), well: sph(-28, -55) };
    const pl = MD.makePlane(); s.plane = pl; G.place(pl.root, s.spots.plane, -0.05, 2.2); G.obstacle(s.spots.plane, 1.1);
    s.pilot = MD.makePilot(); G.place(s.pilot.root, sph(7.5, 10.5), -0.02, -2.4); G.onUpdate(dt => s.pilot.update(dt));
    s.snake = MD.makeSnake(); G.place(s.snake.root, s.spots.snake, -0.02, 1);
    s.tree = MD.makeAppleTree(); G.place(s.tree, s.spots.tree, -0.05); G.obstacle(s.spots.tree, 0.3);
    s.fox = MD.makeFox(); G.group.add(s.fox.root); s.foxW = new Walker(G, s.fox.root, sph(-12.5, 49.5));
    s.well = MD.makeWell(); G.place(s.well.root, s.spots.well, -0.05); G.obstacle(s.spots.well, 0.6);
    // rose garden: instanced
    const N = 160, gc = s.spots.garden, r = rng(21);
    const bloom = new THREE.InstancedMesh(new THREE.SphereGeometry(0.09, 8, 6), MD.toon(0xd9485b), N);
    const stem = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.015, 0.02, 0.45, 5), MD.toon(0x3f7a40), N);
    const leaf = new THREE.InstancedMesh(new THREE.SphereGeometry(0.06, 6, 4), MD.toon(0x4f9a4a), N);
    const o = new THREE.Object3D(), tmpC = new THREE.Color();
    for (let i = 0; i < N; i++) {
      const a = r() * Math.PI * 2, rad = Math.sqrt(r()) * 2.6, d = gc.clone().applyAxisAngle(V3(0, 1, 0), Math.cos(a) * rad / R).applyAxisAngle(V3(1, 0, 0), Math.sin(a) * rad / R);
      MD.placeOn(G.planet, o, d, -0.02, r() * 6); const sc = 0.8 + r() * 0.5;
      o.scale.setScalar(sc); o.translateY(0.22 * sc); o.updateMatrix(); stem.setMatrixAt(i, o.matrix);
      o.translateY(0.25 * sc); o.scale.set(sc, sc * 1.1, sc); o.updateMatrix(); bloom.setMatrixAt(i, o.matrix);
      bloom.setColorAt(i, tmpC.setHex([0xd9485b, 0xe0566a, 0xc93c50, 0xe86a7a][i % 4]));
      o.translateY(-0.3 * sc); o.translateX(0.05); o.scale.set(sc * 1.4, sc * 0.3, sc * 0.7); o.updateMatrix(); leaf.setMatrixAt(i, o.matrix);
    }
    [bloom, stem, leaf].forEach(m => { m.castShadow = true; G.group.add(m); });
    const avoid = Object.values(s.spots).map(d => ({ d, a: 0.18 })).concat([{ d: gc, a: 0.26 }]);
    scatter(G, 22, 31, avoid, (d, rr) => { G.place(MD.makeCactus(), d, -0.03, rr() * 6); G.obstacle(d, 0.18); });
    scatter(G, 30, 37, avoid, (d, rr) => G.place(MD.makeRock(0.8 + rr() * 1.5, 0xc0a07a), d, -0.04));
    // keep the sun above the player's local horizon
    const tangentRef = V3(0.4, 0.3, 1).normalize();
    G.onUpdate(() => { const up = G.player.up; const t = tangentRef.clone().addScaledVector(up, -tangentRef.dot(up)).normalize(); G.sunDir.copy(up).multiplyScalar(0.62).addScaledVector(t, 0.78).normalize(); });
    G.setPlayer(s.spots.start, s.spots.plane);
  },
  async run(G) {
    const s = this.s, p = G.player, F = '狐狸';
    let foxMode = 'sit', foxState = { D: 6, stage: 0, trust: 0 };
    G.onUpdate(dt => s.fox.update(dt, Math.min(1, s.foxW.speed / 2), (foxMode === 'sit' || foxMode === 'tame') && s.foxW.speed < 0.1));
    await G.narrate(['小王子又經過了愛慕虛榮的人、酒鬼和地理學家的星球。', '地理學家說：「去拜訪地球吧，它的名聲很好。」', '於是，第七顆星球，就是地球。'], 2);
    G.setQuests([
      { id: 'pilot', text: '拜訪墜落沙漠的飛行員' },
      { id: 'fox', text: '和蘋果樹下的狐狸說話' },
      { id: 'garden', text: '拜訪玫瑰花園' },
    ]);
    // snake (optional)
    let snakeTalked = false;
    G.addInteract({ target: s.snake.root, radius: 1.1, label: '和蛇說話', action: async () => {
      if (!snakeTalked) {
        snakeTalked = true;
        await G.say(P, '晚安。這是什麼星球？'); await G.say('蛇', '這是地球，這裡是非洲。');
        await G.say(P, '在沙漠裡好孤單啊……'); await G.say('蛇', '在人群裡，一樣孤單。');
        await G.say(P, '你好奇怪，細得像一根手指頭。'); await G.say('蛇', '可是我比國王的手指還要有力量。', '有一天你若太想念你的星球，我可以幫你……我能解開一切謎題。');
      } else await G.say('蛇', '……我能解開一切謎題。');
    } });
    // pilot
    let mk1 = G.mark(s.pilot.root, 1.8); G.hint = s.pilot.root;
    G.addInteract({ target: s.pilot.root, radius: 1.5, enabled: () => !G.questDone('pilot'), label: '和飛行員說話', action: async () => {
      mk1.remove(); G.facePlayer(s.pilot.root);
      await G.say(P, '請你……幫我畫一隻綿羊！'); await G.say('飛行員', '什麼？');
      await G.say(P, '幫我畫一隻綿羊。');
      await G.say('飛行員', '（畫了一隻綿羊）'); await G.say(P, '不要，這隻病得很重。再畫一隻。');
      await G.say('飛行員', '（又畫了一隻）'); await G.say(P, '你看……這不是綿羊，是公羊。牠有角。');
      await G.say('飛行員', '（又畫了一隻）'); await G.say(P, '這隻太老了。我想要一隻可以活很久的綿羊。');
      await G.say('飛行員', '（不耐煩地隨手畫了一個箱子）', '這是箱子。你要的綿羊就在裡面。');
      await G.say(P, '這正是我想要的！你覺得這隻羊需要很多草嗎？', '……看！牠睡著了。');
      const box = MD.makeBox(); G.place(box, sph(6.5, 12), -0.02, 0.4); G.audio.sfx('done');
      await G.say('飛行員', '我的飛機引擎壞了，水只夠喝八天……', '你去走走吧。聽說蘋果樹下住著一隻狐狸。');
      G.quest('pilot', { done: true }); G.hint = s.tree; foxMark = foxMark || G.mark(s.fox.root, 1.2);
    } });
    // garden visit
    G.onUpdate(() => { if (!G.questDone('garden') && !G.busy() && !p.locked && G.distTo(s.spots.garden.clone().multiplyScalar(14)) < 3.2) gardenVisit(); });
    let inGarden = false;
    const gardenVisit = async () => {
      if (inGarden) return; inGarden = true; p.locked = true;
      await G.say(P, '你們好。'); await G.say('玫瑰們', '你好。');
      await G.say(P, '你們是誰？'); await G.say('玫瑰們', '我們是玫瑰。');
      await G.narrate(['他的玫瑰曾說，她是全宇宙獨一無二的花。', '可是這裡，光是一座花園，就有五千朵一模一樣的花。'], 1.6);
      await G.say(P, '我以為我很富有，擁有一朵獨一無二的花。其實，那只是一朵普通的玫瑰……');
      G.quest('garden', { done: true }); p.locked = false;
      if (foxMode === 'follow') G.toast('回去找狐狸吧。', 2.5);
    };
    // fox: first talk -> taming
    let foxMark = null;
    G.addInteract({ target: s.fox.root, radius: 1.6, enabled: () => foxMode === 'sit', label: '和狐狸說話', action: async () => {
      foxMark?.remove(); foxMark = null; G.facePlayer(s.fox.root);
      s.foxW.face(G.princePos(), 10, 1);
      await G.say(F, '早安。'); await G.say(P, '你是誰？你好漂亮。'); await G.say(F, '我是一隻狐狸。');
      await G.say(P, '來和我玩吧。我好難過……'); await G.say(F, '我不能和你玩。我還沒有被馴服。');
      await G.say(P, '「馴服」是什麼意思？');
      await G.say(F, '意思是「建立關係」。', '對我來說，你只是一個小男孩，跟成千上萬個小男孩一樣。我不需要你，你也不需要我。', '但是如果你馴服了我，我們就會彼此需要。你對我來說會是世界上唯一的。');
      await G.say(F, '要非常有耐心。一開始，你坐得離我遠一點，在草地上。', '我會用眼角偷偷看你，你什麼都不要說。語言是誤會的根源。', '每天，你都可以坐得靠近我一點點……');
      G.quest('fox', { done: true, text: '和狐狸說話' });
      G.addQuest({ id: 'tame', text: '馴服狐狸：在光圈裡靜靜待著（第 1 天）' });
      G.toast('走進金色光圈，然後停下來，靜靜地等待。', 4);
      foxMode = 'tame'; startTaming();
    } });
    foxMark = null;
    // taming ring
    const ring = new THREE.Mesh(new THREE.RingGeometry(1, 1.15, 48), new THREE.MeshBasicMaterial({ color: 0xffe08a, transparent: true, opacity: 0.6, side: THREE.DoubleSide, depthWrite: false }));
    ring.visible = false; G.group.add(ring);
    const Ds = [6, 4.2, 2.6]; let flee = 0, heartT = 0;
    const startTaming = () => {
      foxState = { D: Ds[0], stage: 0, trust: 0 };
      G.hint = s.fox.root;
    };
    G.onUpdate(dt => {
      if (foxMode !== 'tame') { ring.visible = false; return; }
      const D = foxState.D, inner = D - 0.5, outer = D + 1.4;
      ring.visible = true; ring.position.copy(s.fox.root.position).addScaledVector(s.foxW.up, 0.05);
      ring.quaternion.setFromUnitVectors(V3(0, 0, 1), s.foxW.up);
      const sc = (inner + outer) / 2 / 1.075; ring.scale.set(sc, sc, 1); ring.material.opacity = 0.35 + 0.25 * Math.sin(G.time * 3);
      const d = G.distTo(s.fox.root);
      if (flee > 0) { flee -= dt; s.foxW.move(dt, s.fox.root.position.clone().sub(G.princePos()), 3.2); return; }
      s.foxW.speed = 0; s.foxW.face(G.princePos(), 2, dt);
      if (d < inner && !G.busy()) {
        flee = 1.2; foxState.trust = Math.max(0, foxState.trust - 0.35); G.audio.sfx('bad');
        G.toast('狐狸被嚇跑了……太心急了，要有耐心。', 2.2);
      } else if (d <= outer && p.speed < 0.15 && !G.busy()) {
        foxState.trust += dt / 5.5; heartT += dt;
        if (heartT > 0.7) { heartT = 0; G.burst(s.fox.head.getWorldPosition(V3()).addScaledVector(s.foxW.up, 0.3), 0xff9aa8, 2, 0.4); }
        G.quest('tame', { text: `馴服狐狸：靜靜待著（第 ${foxState.stage + 1} 天 · ${Math.floor(Math.min(1, foxState.trust) * 100)}%）` });
        if (foxState.trust >= 1) nextDay();
      }
    });
    let changingDay = false;
    const nextDay = async () => {
      if (changingDay) return; changingDay = true; G.audio.sfx('chime');
      foxState.stage++; foxState.trust = 0;
      if (foxState.stage >= Ds.length) { foxMode = 'tamed'; changingDay = false; tamed(); return; }
      p.locked = true;
      await G.fade(0.85, '#1a1030', 700);
      G.toast(['第二天，同一個時間……', '第三天，同一個時間……'][foxState.stage - 1], 2.6);
      await G.wait(0.9); foxState.D = Ds[foxState.stage];
      await G.fade(0, '#1a1030', 700); p.locked = false; changingDay = false;
      if (foxState.stage === 1) await G.say(F, '最好在同一個時間來。如果你下午四點來，從三點起我就會開始感到幸福。');
      G.quest('tame', { text: `馴服狐狸：靠近一點，靜靜待著（第 ${foxState.stage + 1} 天）` });
    };
    const tamed = async () => {
      G.quest('tame', { done: true, text: '馴服狐狸' }); G.audio.sfx('done');
      G.burst(s.fox.head.getWorldPosition(V3()), 0xff9aa8, 20, 1.2);
      await G.say(F, '……你看到那邊的麥田了嗎？我不吃麵包，麥子對我一點用處也沒有。', '可是你有金色的頭髮。一旦你馴服了我，金黃的麥子就會讓我想起你。', '我會喜歡聽風吹過麥田的聲音……');
      await G.say(F, '去看看那些玫瑰吧。你會明白，你的玫瑰是世界上獨一無二的。然後回來跟我道別，我送你一個秘密。');
      foxMode = 'follow'; G.hint = G.questDone('garden') ? s.fox.root : null;
      if (!G.questDone('garden')) gardenHint = G.mark(gardenAnchor, 1.5);
      G.addQuest({ id: 'secret', text: '回到狐狸身邊聽秘密' });
    };
    const gardenAnchor = new THREE.Object3D(); G.place(gardenAnchor, s.spots.garden, 0.5);
    let gardenHint = null;
    // follow behaviour
    G.onUpdate(dt => {
      if (foxMode === 'follow' || foxMode === 'well') {
        const target = G.princePos().addScaledVector(V3().crossVectors(p.up, p.fwd), -0.9).addScaledVector(p.fwd, -0.6);
        const d = s.fox.root.position.distanceTo(target);
        if (d > 0.5) s.foxW.moveToward(target, dt, Math.min(4.2, d * 2.2), 0.4); else { s.foxW.speed = 0; s.foxW.face(G.princePos(), 3, dt); }
      }
      if (G.questDone('garden') && gardenHint) { gardenHint.remove(); gardenHint = null; }
    });
    // secret
    let secret = false, secretMark = null;
    G.onUpdate(() => {
      if (!secret && !secretMark && foxMode === 'follow' && G.questDone('garden')) { secretMark = G.mark(s.fox.root, 1.2); G.hint = s.fox.root; }
      if (secret && secretMark) { secretMark.remove(); secretMark = null; }
    });
    G.addInteract({ target: s.fox.root, radius: 1.5, enabled: () => foxMode === 'follow' && G.questDone('garden') && !secret, label: '聽狐狸說秘密', action: async () => {
      secret = true; G.facePlayer(s.fox.root);
      await G.say(P, '那些玫瑰一點也不像我的玫瑰。她們很美，但很空虛，沒有人會為她們而死。', '可是我的玫瑰，她一朵就比你們全部都重要。因為她是我澆水的，是我放在玻璃罩下的，是我為她拔掉毛毛蟲的……因為她是我的玫瑰。');
      await G.say(F, '再見了。這就是我的秘密，很簡單：');
      await G.say(F, '只有用心才能看得清楚。\n真正重要的東西，用眼睛是看不見的。');
      await G.say(P, '真正重要的東西，用眼睛是看不見的……');
      await G.say(F, '是你為你的玫瑰花費的時間，才使她變得那麼重要。', '你要永遠對你馴服的東西負責。你要對你的玫瑰負責……');
      await G.say(P, '我要對我的玫瑰負責……');
      G.quest('secret', { done: true }); foxMode = 'well';
      G.burst(s.fox.head.getWorldPosition(V3()), 0xffe27a, 24, 1.4); G.audio.sfx('laugh');
    } });
    await G.waitFor(() => secret && G.questDone('pilot'));
    // night falls; find the well
    await G.wait(0.8);
    G.audio.setMood('night');
    await G.narrate(['飛行員的水喝完了。他們在沙漠裡走了好幾個小時，夜晚降臨，星星開始發亮。', '「沙漠之所以美，是因為在某個地方，藏著一口井……」'], 1.8);
    let t = 0; G.onUpdate(dt => { if (t < 1) { t = Math.min(1, t + dt / 3); G.dayOverride = THREE.MathUtils.lerp(0.55, -0.65, t); } });
    G.addQuest({ id: 'well', text: '在星空下尋找沙漠中的井' });
    const wellGlow = MD.glowSprite(0x9ad0ff, 2.2, 0.8); wellGlow.position.copy(s.well.root.position).addScaledVector(s.spots.well, 0.8); G.group.add(wellGlow);
    const mk = G.mark(s.well.root, 1.8); G.hint = s.well.root;
    let drank = false;
    G.addInteract({ target: s.well.root, radius: 1.6, enabled: () => !drank, label: '用轆轤打水', action: async () => {
      drank = true; mk.remove(); G.hint = null; p.locked = true;
      for (let i = 0; i < 5; i++) { s.well.bucket.position.y = 0.6 + i * 0.12; p.reach = i % 2; G.audio.sfx('click'); await G.wait(0.35); }
      p.reach = 0; G.burst(s.well.bucket.getWorldPosition(V3()), 0x8fd0ff, 16, 1);
      G.audio.sfx('done'); G.quest('well', { done: true });
      await G.narrate(['這水不只是一般的水。', '它來自星空下的跋涉、轆轤的歌聲、手臂的力氣……', '它就像一份禮物，對心靈很好。'], 1.4);
      await G.say(P, '你那裡的人，在一座花園裡種了五千朵玫瑰，卻找不到他們要找的東西。', '其實他們要找的，在一朵玫瑰、或是一點點水裡就能找到。', '可是眼睛是看不見的。必須用心去找。');
      p.locked = false;
    } });
    await G.waitFor(() => drank && !p.locked);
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
  await G.say(P, '我得回去了，回到我的玫瑰身邊。我要對她負責。', '我的身體太重了，帶不走……但是不要難過。我會在那顆星星上笑著。');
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
  const pl = G.setPlanet({ radius: 2.2, colors: [0xf2b878, 0xdc8a4c, 0x9ab868], detail: 16 });
  const rose = MD.makeRose(); rose.dome.visible = false; MD.placeOn(pl, rose.root, sph(60, -25)); G.group.add(rose.root); G.onUpdate(dt => rose.update(dt));
  const box = MD.makeBox(); MD.placeOn(pl, box, sph(65, 45), 0, 0.6); G.group.add(box);
  [[30, 120], [10, 160]].forEach(([a, b]) => { const v = MD.makeVolcano(true, 0.6); MD.placeOn(pl, v.root, sph(a, b)); v.dirty = false; G.group.add(v.root); G.onUpdate(dt => v.update(dt)); });
  MD.placeOn(pl, G.prince.root, sph(80, 10), -0.02, -0.5);
  G.sunDir.set(1, 0.1, 0.5).normalize();
  G.cam.override = { pos: V3(0, 2.2, 7.5), look: V3(0, 1.5, 0), up: V3(0, 1, 0), speed: 1.5 };
  G.starLaugh.value = 1;
  await G.fade(0, '#fff8e6', 2000);
  G.audio.sfx('laugh');
  await G.wait(4);
}
