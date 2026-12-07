// Action-RPG layer: player stats & moves, enemies, bosses, projectiles, pickups and the fox companion.
import * as THREE from 'three';
import * as MD from './models.js';
import { Walker } from './walker.js';

const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const $ = id => document.getElementById(id);
const clamp = THREE.MathUtils.clamp;

// enemy roster -------------------------------------------------------------
const DEFS = {
  caterpillar: { name: '毛毛蟲', hp: 24, dmg: 6, speed: 0.95, reach: 0.65, xp: 4, r: 0.32 },
  baobabling: { name: '猴麵包樹苗', hp: 32, dmg: 8, speed: 1.25, reach: 0.7, xp: 5, r: 0.35 },
  rat: { name: '老鼠衛兵', hp: 22, dmg: 6, speed: 2.0, reach: 0.65, xp: 4, r: 0.32 },
  wisp: { name: '夜之幽光', hp: 22, dmg: 6, speed: 1.4, reach: 0.65, xp: 5, r: 0.35, hover: 0.45, ranged: { cd: 2.8, dmg: 6, speed: 4.2, range: 5.5 } },
  coin: { name: '金幣魔像', hp: 48, dmg: 10, speed: 0.95, reach: 0.75, xp: 6, r: 0.4 },
  bat: { name: '數字蝙蝠', hp: 18, dmg: 5, speed: 2.1, reach: 0.65, xp: 4, r: 0.3, hover: 0.7, ranged: { cd: 2.4, dmg: 5, speed: 5, range: 5 } },
  wraith: { name: '沙之怨靈', hp: 36, dmg: 9, speed: 1.8, reach: 0.75, xp: 6, r: 0.4, hover: 0.1 },
  crawler: { name: '仙人掌爬蟲', hp: 42, dmg: 9, speed: 1.1, reach: 0.75, xp: 6, r: 0.4, ranged: { cd: 3.4, dmg: 7, speed: 5, range: 6, spread: 3 } },
  titan: { name: '猴麵包樹巨人', boss: true, hp: 420, dmg: 14, speed: 0.85, reach: 1.5, xp: 40, r: 0.95, moves: ['slam', 'volley', 'summon'], summon: 'baobabling', volleyN: 8 },
  ratking: { name: '鼠王', boss: true, hp: 460, dmg: 13, speed: 1.6, reach: 1.2, xp: 45, r: 0.8, moves: ['charge', 'summon', 'charge', 'volley'], summon: 'rat', volleyN: 10 },
  shade: { name: '暗夜之影', boss: true, hp: 480, dmg: 13, speed: 1.2, reach: 1.3, xp: 50, r: 0.85, hover: 0.35, moves: ['volley', 'slam', 'summon', 'douse'], summon: 'wisp', volleyN: 12 },
  ledger: { name: '帳簿巨像', boss: true, hp: 560, dmg: 15, speed: 0.9, reach: 1.4, xp: 55, r: 0.95, moves: ['slam', 'volley', 'summon', 'volley'], summon: 'coin', volleyN: 14 },
  serpent: { name: '遺忘之影', boss: true, hp: 780, dmg: 16, speed: 1.7, reach: 1.4, xp: 80, r: 0.85, hover: 0.15, moves: ['charge', 'volley', 'slam', 'summon'], summon: 'wraith', volleyN: 16 },
};

export function createCombat(G) {
  const { scene, audio } = G;
  const C = {
    enabled: false, hp: 100, maxHp: 100, en: 60, maxEn: 100, xp: 0, lvl: 1, atk: 10, foxPow: 1,
    enemies: [], projectiles: [], pickups: [], rings: [], boss: null, kills: 0,
    bibiCd: 0, shieldT: 0, combo: 0, swingT: -1, comboWindow: 0, atkCd: 0, dashCd: 0, dashT: 0, iframes: 0, castT: 0, skillCd: 0, foxCd: 0, hurtT: 0, downed: false,
    DEFS,
  };
  G.combat = C;

  // ---------------------------------------------------------------- HUD
  const hpBar = $('hpFill'), enBar = $('enFill'), xpBar = $('xpFill'), lvlEl = $('lvl'), hpTxt = $('hpTxt');
  const bossEl = $('boss'), bossFill = $('bossFill'), bossName = $('bossName');
  const layer = $('fx');
  function hud() {
    hpBar.style.width = (C.hp / C.maxHp * 100) + '%'; enBar.style.width = (C.en / C.maxEn * 100) + '%';
    xpBar.style.width = (C.xp / need() * 100) + '%'; lvlEl.textContent = C.lvl; hpTxt.textContent = `${Math.ceil(C.hp)} / ${C.maxHp}`;
    $('hpPanel').classList.toggle('low', C.hp < C.maxHp * 0.3);
    cd('cdDash', C.dashCd / 0.7); cd('cdSkill', C.en < 35 ? 1 : C.skillCd / 1.2, C.en < 35); cd('cdFox', C.foxCd / 9); cd('cdBibi', C.bibiCd / 14);
    if (C.boss && C.boss.alive) { bossEl.classList.remove('hidden'); bossFill.style.width = (C.boss.hp / C.boss.maxHp * 100) + '%'; bossName.textContent = C.boss.def.name + (C.boss.shield ? ' · 護盾' : ''); bossEl.classList.toggle('shield', !!C.boss.shield); }
    else bossEl.classList.add('hidden');
  }
  function cd(id, f, dim) { const el = $(id); if (!el) return; el.style.setProperty('--cd', clamp(f, 0, 1)); el.classList.toggle('ready', f <= 0 && !dim); }
  const need = () => 20 + C.lvl * 18;
  const proj = new THREE.Vector3();
  function toScreen(p) { proj.copy(p).project(G.camera); return { x: (proj.x * 0.5 + 0.5) * innerWidth, y: (-proj.y * 0.5 + 0.5) * innerHeight, ok: proj.z < 1 }; }
  const floats = [];
  function popText(pos, txt, cls = '') {
    const el = document.createElement('div'); el.className = 'dmg ' + cls; el.textContent = txt; layer.appendChild(el);
    floats.push({ el, pos: pos.clone(), t: 0, dx: (Math.random() - 0.5) * 30 });
  }
  C.popText = popText;
  function updateFloats(dt) {
    for (let i = floats.length - 1; i >= 0; i--) {
      const f = floats[i]; f.t += dt; const s = toScreen(f.pos);
      f.el.style.transform = `translate(${s.x + f.dx * f.t}px, ${s.y - 30 - f.t * 60}px) translate(-50%,-50%) scale(${f.t < 0.12 ? 0.6 + f.t * 4 : 1})`;
      f.el.style.opacity = s.ok ? Math.max(0, 1 - Math.max(0, f.t - 0.5) * 2.5) : 0;
      if (f.t > 0.9) { f.el.remove(); floats.splice(i, 1); }
    }
  }
  function enemyBar(e) {
    if (e.def.boss) return;
    if (!e.bar) { e.bar = document.createElement('div'); e.bar.className = 'ebar'; e.bar.innerHTML = '<i></i>'; layer.appendChild(e.bar); }
    const s = toScreen(e.model.root.getWorldPosition(V3()).addScaledVector(e.w.up, 0.75 + (e.def.hover || 0)));
    e.bar.style.transform = `translate(${s.x}px,${s.y}px) translate(-50%,-50%)`;
    e.bar.style.opacity = s.ok && e.hp < e.maxHp ? 1 : 0;
    e.bar.firstChild.style.width = (e.hp / e.maxHp * 100) + '%';
  }

  // ---------------------------------------------------------------- fox companion
  const foxM = MD.makeFox(); foxM.root.scale.setScalar(1.15);
  const fox = { m: foxM, w: null, target: null, biteCd: 0, fireCd: 1.5, pounce: 0, healCd: 0, special: 0, specialShots: 0, hop: 0, enabled: false };
  C.fox = fox;
  C.attachFox = (enabled = true) => {
    G.group.add(foxM.root); foxM.root.scale.setScalar(1.15); fox.enabled = enabled; foxM.root.visible = enabled;
    const p = G.player, dir = p.up.clone().applyAxisAngle(V3().crossVectors(p.up, p.fwd).normalize(), -0.8 / G.planet.radius).applyAxisAngle(p.up, 0).add(V3().crossVectors(p.up, p.fwd).multiplyScalar(-0.6 / G.planet.radius)).normalize();
    fox.w = new Walker(G, foxM.root, dir, { radius: 0.2 });
    fox.w.face(G.princePos(), 10, 1);
    // 比比 takes the other side
    G.group.add(bibiM.root); bibiM.root.scale.setScalar(1.25); bibi.enabled = enabled; bibiM.root.visible = enabled;
    const side = V3().crossVectors(p.up, p.fwd).normalize();
    bibi.w = new Walker(G, bibiM.root, p.up.clone().add(side.multiplyScalar(0.7 / G.planet.radius)).normalize(), { radius: 0.2 });
    bibi.w.face(G.princePos(), 10, 1);
  };
  function nearestEnemy(from, maxD = Infinity, filter) {
    let best = null, bd = maxD;
    for (const e of C.enemies) { if (!e.alive || (filter && !filter(e))) continue; const d = e.model.root.position.distanceTo(from); if (d < bd) { bd = d; best = e; } }
    return best;
  }
  C.nearestEnemy = nearestEnemy;
  function updateFox(dt) {
    if (!fox.enabled || !fox.w) return;
    const fw = fox.w, fpos = foxM.root.position, pp = G.princePos(), p = G.player;
    fox.biteCd -= dt; fox.fireCd -= dt; fox.healCd -= dt;
    let speed01 = 0, cast = false;
    // heal the prince when he's hurt
    if (C.enabled && fox.healCd <= 0 && C.hp < C.maxHp * 0.35 && !C.downed) {
      fox.healCd = 22; heal(30 + C.lvl * 3, '狐狸的祝福'); G.burst(foxM.head.getWorldPosition(V3()), 0xff9aa8, 14, 1);
    }
    const tgt = C.enabled ? nearestEnemy(pp, 7) : null;
    if (fox.pounce > 0) {
      fox.pounce -= dt; const k = 1 - fox.pounce / 0.35;
      if (fox.target?.alive) fw.moveToward(fox.target.model.root.position, dt, 6, 0.3);
      fox.hop = Math.sin(Math.PI * k) * 0.35;
      if (fox.pounce <= 0 && fox.target?.alive && fpos.distanceTo(fox.target.model.root.position) < 0.9 + fox.target.def.r) {
        damage(fox.target, (6 + C.lvl) * C.foxPow, fpos, 2.5, 'fox'); audio.sfx('pop');
      }
      speed01 = 1;
    } else if (fox.special > 0) {
      // commanded "fox-fire flurry": spin & spray homing flames
      fox.special -= dt; cast = true; fw.speed = 0;
      fw.fwd.applyAxisAngle(fw.up, dt * 14); fw.pose();
      if (fox.specialShots > 0 && fox.special < fox.specialShots * 0.12) {
        fox.specialShots--; const t = nearestEnemy(fpos, 10) ;
        shoot({ from: foxM.tailTip.getWorldPosition(V3()), target: t, dmg: (7 + C.lvl) * C.foxPow, team: 'ally', color: 0xffa040, speed: 7, homing: 6, life: 2.5, dir: fw.fwd.clone().add(fw.up.clone().multiplyScalar(0.5)) });
      }
    } else if (tgt) {
      fox.target = tgt;
      const d = fpos.distanceTo(tgt.model.root.position);
      if (d > 0.8 + tgt.def.r) { fw.moveToward(tgt.model.root.position, dt, 3.6, 0.6 + tgt.def.r); speed01 = 1; }
      else { fw.speed = 0; fw.face(tgt.model.root.position, 8, dt); if (fox.biteCd <= 0) { fox.biteCd = 1.3; fox.pounce = 0.35; } }
      if (fox.fireCd <= 0 && d < 7) {
        fox.fireCd = 2.4; cast = true;
        shoot({ from: foxM.tailTip.getWorldPosition(V3()), target: tgt, dmg: (4 + C.lvl * 0.5) * C.foxPow, team: 'ally', color: 0xffa040, speed: 6, homing: 5, life: 2.5 });
      }
    } else {
      // follow at the prince's side
      const side = V3().crossVectors(p.up, p.fwd).normalize();
      const target = pp.clone().addScaledVector(side, -0.85).addScaledVector(p.fwd, -0.5);
      const d = fpos.distanceTo(target);
      if (d > 8) fw.teleport(target.clone().normalize());
      if (d > 0.45) { fw.moveToward(target, dt, Math.min(5, d * 2.4), 0.35); speed01 = Math.min(1, fw.speed / 2.5); }
      else { fw.speed = 0; fw.face(pp, 3, dt); }
    }
    if (fox.pounce <= 0) fox.hop *= Math.exp(-dt * 10);
    fw.bob = fox.hop; fw.pose();
    foxM.update(dt, speed01 || Math.min(1, fw.speed / 2.5), !C.enabled && fw.speed < 0.1, { pounce: fox.pounce > 0 ? 1 : 0, cast: cast || fox.special > 0 });
  }
  // ---------------------------------------------------------------- 比比 the guardian dog
  const bibiM = MD.makePom();
  const bibi = { m: bibiM, w: null, enabled: false, barkCd: 2, bark: 0, biteCd: 0, pounce: 0, hop: 0, catchCd: 0 };
  C.bibi = bibi;
  const shieldMesh = new THREE.Mesh(new THREE.SphereGeometry(0.75, 32, 20), new THREE.MeshBasicMaterial({ color: 0xffd36a, transparent: true, opacity: 0.22, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
  shieldMesh.visible = false; scene.add(shieldMesh);
  C.guarded = () => bibi.enabled && bibi.w && bibiM.root.position.distanceTo(G.princePos()) < 2.6;
  function updateBibi(dt) {
    if (!bibi.enabled || !bibi.w) return;
    const bw = bibi.w, bpos = bibiM.root.position, pp = G.princePos(), p = G.player;
    bibi.barkCd -= dt; bibi.biteCd -= dt; bibi.catchCd -= dt; bibi.bark = Math.max(0, bibi.bark - dt * 3);
    let speed01 = 0;
    // the guardian stays close: she only goes after enemies that come near the prince
    const threat = C.enabled ? nearestEnemy(pp, 2.4) : null;
    // bark: a shockwave that stuns and pushes back everything near the prince
    if (C.enabled && bibi.barkCd <= 0 && C.alive(e => e.model.root.position.distanceTo(pp) < 2.2) >= 2) {
      bibi.barkCd = 7; bibi.bark = 1; audio.sfx('bad');
      popText(bpos.clone().addScaledVector(bw.up, 0.8), '汪！', 'bark');
      ring2(bpos, 0xffd36a);
      for (const e of C.enemies) if (e.alive && e.model.root.position.distanceTo(bpos) < 2.6) { e.stun = e.def.boss ? 0.6 : 1.6; if (!e.def.boss) { e.kb.copy(e.model.root.position).sub(bpos); e.kbS = 5; } if (e.state === 'windup') { e.state = 'chase'; e.cd = 1; } }
    }
    // catch enemy bolts flying at the prince
    if (C.enabled && bibi.catchCd <= 0) for (let i = C.projectiles.length - 1; i >= 0; i--) {
      const pr = C.projectiles[i];
      if (pr.team === 'enemy' && pr.mesh.position.distanceTo(bpos) < 0.9) { bibi.catchCd = 1.2; bibi.hop = 0.3; G.burst(pr.mesh.position, 0xffd36a, 6, 0.6); popText(pr.mesh.position, '接住！', 'heal'); pr.mesh.removeFromParent(); C.projectiles.splice(i, 1); audio.sfx('pop'); break; }
    }
    if (bibi.pounce > 0) {
      bibi.pounce -= dt; speed01 = 1;
      if (bibi.target?.alive) bw.moveToward(bibi.target.model.root.position, dt, 5, 0.3);
      bibi.hop = Math.sin(Math.PI * (1 - bibi.pounce / 0.3)) * 0.25;
      if (bibi.pounce <= 0 && bibi.target?.alive && bpos.distanceTo(bibi.target.model.root.position) < 0.85 + bibi.target.def.r) damage(bibi.target, 5 + C.lvl, bpos, 3, 'bibi');
    } else if (threat) {
      bibi.target = threat;
      const d = bpos.distanceTo(threat.model.root.position);
      if (d > 0.75 + threat.def.r) { bw.moveToward(threat.model.root.position, dt, 3.8, 0.6 + threat.def.r); speed01 = 1; }
      else { bw.speed = 0; bw.face(threat.model.root.position, 8, dt); if (bibi.biteCd <= 0) { bibi.biteCd = 1.1; bibi.pounce = 0.3; } }
    } else {
      // heel on the prince's right, a little ahead: between him and danger
      const side = V3().crossVectors(p.up, p.fwd).normalize();
      const target = pp.clone().addScaledVector(side, 0.8).addScaledVector(p.fwd, 0.2);
      const d = bpos.distanceTo(target);
      if (d > 8) bw.teleport(target.clone().normalize());
      if (d > 0.45) { bw.moveToward(target, dt, Math.min(5.2, d * 2.6), 0.35); speed01 = Math.min(1, bw.speed / 2.5); }
      else { bw.speed = 0; bw.face(pp.clone().addScaledVector(p.fwd, 2), 3, dt); }
    }
    if (bibi.pounce <= 0) bibi.hop *= Math.exp(-dt * 8);
    bw.bob = bibi.hop; bw.pose();
    bibiM.update(dt, speed01 || Math.min(1, bw.speed / 2.5), !C.enabled && bw.speed < 0.1, { bark: bibi.bark, hop: 0, pounce: bibi.pounce > 0 });
  }
  function ring2(pos, color) {
    const up = pos.clone().normalize();
    const w = new THREE.Mesh(new THREE.RingGeometry(0.8, 1, 40), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
    w.position.copy(pos).addScaledVector(up, 0.15); w.quaternion.setFromUnitVectors(V3(0, 0, 1), up); G.group.add(w);
    let t = 0; const fn = G.onUpdate(dt => { t += dt; w.scale.setScalar(0.3 + t * 7); w.material.opacity = Math.max(0, 0.9 - t * 2.5); if (t > 0.4) { w.removeFromParent(); G.updaters.splice(G.updaters.indexOf(fn), 1); } });
  }
  C.bibiSkill = () => {
    if (!C.enabled || !bibi.enabled || C.bibiCd > 0 || G.busy()) return false;
    C.bibiCd = 14; C.shieldT = 3.5; bibi.bark = 1; audio.sfx('chime');
    popText(bibiM.root.position.clone().addScaledVector(bibi.w.up, 0.8), '汪汪！', 'bark');
    G.toast('比比的守護盾！', 1.4); G.burst(G.princePos().addScaledVector(G.player.up, 0.6), 0xffd36a, 20, 1.5);
    return true;
  };
  C.foxSkill = () => {
    if (!C.enabled || !fox.enabled || C.foxCd > 0 || G.busy()) return false;
    C.foxCd = 9; fox.special = 1.2; fox.specialShots = 8; audio.sfx('chime');
    G.toast('狐火連擊！', 1.2); return true;
  };

  // ---------------------------------------------------------------- spawning
  C.spawn = (kind, dir, opts = {}) => {
    const def = { ...DEFS[kind], ...(opts.def || {}) };
    const model = MD.makeEnemy(kind); G.group.add(model.root);
    const w = new Walker(G, model.root, dir, { hover: def.hover || 0, radius: def.r * 0.6, solid: !def.boss });
    const hpMul = 1 + (G.levelIndex || 0) * 0.12;
    const e = {
      kind, def, model, w, hp: def.hp * hpMul, maxHp: def.hp * hpMul, alive: true, state: 'chase', t: Math.random() * 6, st: 0, cd: 0.6 + Math.random(),
      rcd: def.ranged ? 1 + Math.random() * def.ranged.cd : 0, flash: 0, kb: V3(), kbS: 0, spawnT: 0.5, target: opts.target || null,
      onDeath: opts.onDeath, moveI: 0, shield: false, trail: [],
    };
    model.root.scale.setScalar(0.01);
    model.mats.forEach(m => { m._base = m.emissive.clone(); m._ei = m.emissiveIntensity; });
    if (model.segs) model.segs.forEach(s => G.group.add(s));
    w.face(G.princePos(), 10, 1);
    C.enemies.push(e);
    G.burst(model.root.position.clone().addScaledVector(w.up, 0.3), def.boss ? 0x9a6aff : 0xc8a8ff, def.boss ? 24 : 8, 1.2);
    if (def.boss) { C.boss = e; e.cd = 2.5; }
    return e;
  };
  // spawn n enemies on a ring around a point, away from the prince
  C.wave = (kind, n, center, opts = {}) => {
    const out = [], c = (center || G.player.up).clone().normalize();
    const R = G.planet.radius, ref = V3().crossVectors(c, Math.abs(c.y) < 0.9 ? V3(0, 1, 0) : V3(1, 0, 0)).normalize();
    for (let i = 0; i < n; i++) {
      const a = i / n * Math.PI * 2 + Math.random() * 0.5, dist = (opts.dist || 3) + Math.random() * 1.2;
      const d = c.clone().applyAxisAngle(ref.clone().applyAxisAngle(c, a), Math.min(dist / R, 1.2));
      if (d.angleTo(G.player.up) < 1.6 / R) d.applyAxisAngle(ref, 2 / R);
      out.push(C.spawn(kind, d, opts));
    }
    return out;
  };
  C.alive = (filter) => C.enemies.filter(e => e.alive && (!filter || filter(e))).length;
  C.clear = () => {
    C.enemies.forEach(e => { e.model.root.removeFromParent(); e.bar?.remove(); e.model.segs?.forEach(s => s.removeFromParent()); });
    C.projectiles.forEach(p => p.mesh.removeFromParent()); C.pickups.forEach(p => p.obj.removeFromParent()); C.rings.forEach(r => r.mesh.removeFromParent());
    C.enemies = []; C.projectiles = []; C.pickups = []; C.rings = []; C.boss = null;
    floats.forEach(f => f.el.remove()); floats.length = 0;
    trail.mesh.visible = false;
  };

  // ---------------------------------------------------------------- damage
  function damage(e, amount, fromPos, kb = 3, src = 'sword') {
    if (!e.alive || e.spawnT > 0.2) return;
    let a = amount * (0.9 + Math.random() * 0.2);
    if (e.shield) a *= 0.2;
    const crit = src === 'sword' && Math.random() < 0.12; if (crit) a *= 1.8;
    a = Math.max(1, Math.round(a));
    e.hp -= a; e.flash = 0.14;
    const dir = e.model.root.position.clone().sub(fromPos);
    if (!e.def.boss) { e.kb.copy(dir); e.kbS = kb; if (e.state === 'windup' && kb > 2) { e.state = 'chase'; e.cd = 0.8; } }
    else e.kbS = 0;
    popText(e.model.root.position.clone().addScaledVector(e.w.up, 0.6 + (e.def.hover || 0) + (e.def.boss ? 1.2 : 0)), (e.shield ? '🛡' : '') + a + (crit ? '!' : ''), src === 'fox' ? 'fox' : src === 'bibi' ? 'bark' : crit ? 'crit' : '');
    if (src === 'sword') C.en = Math.min(C.maxEn, C.en + 5);
    if (e.hp <= 0) kill(e);
  }
  C.damage = damage;
  function kill(e) {
    e.alive = false; e.dieT = 0; C.kills++;
    const pos = e.model.root.position.clone().addScaledVector(e.w.up, 0.3);
    G.burst(pos, e.def.boss ? 0xffe27a : 0xd8c8ff, e.def.boss ? 40 : 12, e.def.boss ? 3 : 1.4);
    audio.sfx(e.def.boss ? 'done' : 'pop');
    gainXp(e.def.xp);
    const r = Math.random();
    if (e.def.boss) { for (let i = 0; i < 6; i++) drop('star', pos); drop('heart', pos); }
    else if (r < 0.18) drop('heart', pos); else if (r < 0.6) drop('star', pos); else if (r < 0.8) drop('energy', pos);
    e.bar?.remove();
    if (C.boss === e) setTimeout(() => { if (C.boss === e) C.boss = null; }, 400);
    e.onDeath?.(e);
  }
  function gainXp(n) {
    C.xp += n;
    while (C.xp >= need()) {
      C.xp -= need(); C.lvl++; C.maxHp += 12; C.atk += 2; C.hp = C.maxHp; C.en = C.maxEn;
      G.toast(`等級提升！Lv.${C.lvl}`, 2); audio.sfx('done');
      G.burst(G.princePos().addScaledVector(G.player.up, 0.8), 0xffe27a, 26, 2);
      popText(G.princePos().addScaledVector(G.player.up, 1.6), 'LEVEL UP', 'lvl');
      C.pendingUpgrade = (C.pendingUpgrade || 0) + 1;
    }
  }
  C.gainXp = gainXp;
  function heal(n, label) {
    if (C.hp >= C.maxHp) return;
    C.hp = Math.min(C.maxHp, C.hp + n); audio.sfx('chime');
    popText(G.princePos().addScaledVector(G.player.up, 1.4), '+' + Math.round(n), 'heal');
    if (label) G.toast(label, 1.4);
  }
  C.heal = heal;
  function hurtPlayer(n, fromPos) {
    if (C.iframes > 0 || C.downed || !C.enabled) return;
    if (C.shieldT > 0) { C.iframes = 0.3; popText(G.princePos().addScaledVector(G.player.up, 1.3), '守護！', 'heal'); audio.sfx('click'); return; }
    n = Math.round(n * (0.9 + Math.random() * 0.2) * (C.guarded() ? 0.75 : 1));
    C.hp -= n; C.iframes = 0.7; C.hurtT = 0.25; audio.sfx('bad');
    popText(G.princePos().addScaledVector(G.player.up, 1.3), '-' + n, 'hurt');
    document.body.classList.remove('hit'); void document.body.offsetWidth; document.body.classList.add('hit');
    if (fromPos) { C.pkb = G.princePos().sub(fromPos); C.pkbS = 4; }
    if (C.hp <= 0) down();
  }
  C.hurtPlayer = hurtPlayer;
  async function down() {
    C.hp = 0; C.downed = true; G.player.locked = true;
    G.toast('小王子倒下了……', 1.6);
    await G.wait(1.4);
    // the fox wakes him up; nearby enemies are pushed back
    G.burst(G.princePos().addScaledVector(G.player.up, 0.5), 0xff9aa8, 30, 2);
    C.enemies.forEach(e => { if (e.alive && !e.def.boss && e.model.root.position.distanceTo(G.princePos()) < 4) { e.kb.copy(e.model.root.position).sub(G.princePos()); e.kbS = 7; } });
    C.hp = C.maxHp; C.en = C.maxEn; C.iframes = 2.5; C.downed = false; G.player.locked = false;
    G.toast('狐狸把你喚醒了！', 2.2); audio.sfx('chime');
  }

  // ---------------------------------------------------------------- pickups
  function drop(type, pos) {
    const obj = type === 'heart' ? MD.makeHeart(1) : type === 'energy' ? MD.glowSprite(0x7ad8ff, 0.6, 1) : MD.makeStar(0.5);
    obj.position.copy(pos); G.group.add(obj);
    C.pickups.push({ type, obj, v: V3().randomDirection().multiplyScalar(2).add(pos.clone().normalize().multiplyScalar(3)), t: 0 });
  }
  C.drop = drop;
  function updatePickups(dt) {
    const pp = G.princePos().addScaledVector(G.player.up, 0.4);
    for (let i = C.pickups.length - 1; i >= 0; i--) {
      const k = C.pickups[i], o = k.obj; k.t += dt;
      const up = o.position.clone().normalize(), h = G.planet.heightAt(up) + 0.3;
      const d = o.position.distanceTo(pp);
      if (k.t > 0.5 && d < 2.6) { k.v.lerp(pp.clone().sub(o.position).normalize().multiplyScalar(8), 1 - Math.exp(-8 * dt)); }
      else { k.v.addScaledVector(up, -9 * dt); k.v.multiplyScalar(Math.exp(-1.5 * dt)); }
      o.position.addScaledVector(k.v, dt);
      if (o.position.length() < h) { o.position.setLength(h); const vn = k.v.dot(up); if (vn < 0) k.v.addScaledVector(up, -vn * 1.5); }
      o.position.addScaledVector(up, Math.sin(G.time * 4 + i) * 0.003);
      if (o.userData.spin) o.userData.spin.rotation.y += dt * 3;
      if (k.t > 0.4 && d < 0.55) {
        o.removeFromParent(); C.pickups.splice(i, 1);
        if (k.type === 'heart') heal(18);
        else if (k.type === 'energy') { C.en = Math.min(C.maxEn, C.en + 25); audio.sfx('blip'); }
        else { G.addStar(1); audio.sfx('star'); }
      } else if (k.t > 25) { o.removeFromParent(); C.pickups.splice(i, 1); }
    }
  }

  // ---------------------------------------------------------------- projectiles
  function shoot({ from, dir, target, dmg, team = 'enemy', color = 0xb070ff, speed = 4, homing = 0, life = 3, size = 0.55 }) {
    const mesh = MD.glowSprite(color, size, 1); mesh.position.copy(from); G.group.add(mesh);
    const core = MD.glowSprite(0xffffff, size * 0.4, 1); mesh.add(core);
    let v = dir ? dir.clone() : target ? target.model?.root.position.clone().sub(from) ?? target.clone().sub(from) : V3(1, 0, 0);
    v.normalize().multiplyScalar(speed);
    C.projectiles.push({ mesh, v, target, dmg, team, homing, life, speed, h: Math.max(0.35, from.length() - G.planet.heightAt(from.clone().normalize())) });
    if (team === 'enemy') audio.sfx('swish');
  }
  C.shoot = shoot;
  function updateProjectiles(dt) {
    const pp = G.princePos().addScaledVector(G.player.up, 0.45);
    for (let i = C.projectiles.length - 1; i >= 0; i--) {
      const p = C.projectiles[i]; p.life -= dt;
      if (p.homing && p.target) {
        const tp = p.target.alive === false ? null : p.target.model ? p.target.model.root.position.clone().addScaledVector(p.target.w.up, 0.3 + (p.target.def.hover || 0)) : p.target;
        if (tp) p.v.lerp(tp.sub(p.mesh.position).normalize().multiplyScalar(p.speed), 1 - Math.exp(-p.homing * dt));
      }
      p.mesh.position.addScaledVector(p.v, dt);
      // hug the planet surface
      const up = p.mesh.position.clone().normalize(), want = G.planet.heightAt(up) + Math.min(p.h, 0.9);
      p.mesh.position.setLength(THREE.MathUtils.lerp(p.mesh.position.length(), want, 1 - Math.exp(-6 * dt)));
      p.v.addScaledVector(up, -p.v.dot(up)).setLength(p.speed);
      let hit = false;
      if (p.team === 'enemy') {
        if (p.mesh.position.distanceTo(pp) < 0.45) { hurtPlayer(p.dmg, p.mesh.position); hit = true; }
        else if (C.swingT >= 0 && C.swingT < 0.6 && p.mesh.position.distanceTo(pp) < 1.1) { hit = true; popText(p.mesh.position, '格擋', 'heal'); audio.sfx('click'); } // sword deflects bolts
      } else {
        for (const e of C.enemies) {
          if (!e.alive) continue;
          const ep = e.model.root.position.clone().addScaledVector(e.w.up, 0.3 + (e.def.hover || 0));
          if (p.mesh.position.distanceTo(ep) < e.def.r + 0.25) { damage(e, p.dmg, p.mesh.position, 1.5, 'fox'); hit = true; break; }
        }
      }
      if (hit || p.life <= 0) { G.burst(p.mesh.position, p.team === 'enemy' ? 0xc8a0ff : 0xffb060, 5, 0.8); p.mesh.removeFromParent(); C.projectiles.splice(i, 1); }
    }
  }

  // ---------------------------------------------------------------- telegraphed AoE rings
  function ring(dir, radius, delay, dmg, color = 0xff5a7a, onHit) {
    const mesh = new THREE.Mesh(new THREE.RingGeometry(0.85, 1, 48), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.7, side: THREE.DoubleSide, depthWrite: false }));
    const fill = new THREE.Mesh(new THREE.CircleGeometry(1, 48), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.25, side: THREE.DoubleSide, depthWrite: false }));
    mesh.add(fill); fill.position.z = -0.001;
    const up = dir.clone().normalize();
    mesh.position.copy(up).multiplyScalar(G.planet.heightAt(up) + 0.06); mesh.quaternion.setFromUnitVectors(V3(0, 0, 1), up);
    mesh.scale.setScalar(radius); G.group.add(mesh);
    C.rings.push({ mesh, fill, t: 0, delay, radius, dmg, up, onHit });
  }
  C.ring = ring;
  function updateRings(dt) {
    for (let i = C.rings.length - 1; i >= 0; i--) {
      const r = C.rings[i]; r.t += dt; const k = Math.min(1, r.t / r.delay);
      r.fill.scale.setScalar(k); r.mesh.material.opacity = 0.5 + 0.4 * Math.sin(r.t * 20);
      if (r.t >= r.delay) {
        const d = G.princePos().distanceTo(r.mesh.position);
        if (d < r.radius) hurtPlayer(r.dmg, r.mesh.position);
        G.burst(r.mesh.position.clone().addScaledVector(r.up, 0.2), 0xffa0b0, 16, r.radius * 1.2); audio.sfx('whoosh');
        r.mesh.removeFromParent(); C.rings.splice(i, 1);
      }
    }
  }

  // ---------------------------------------------------------------- enemy AI
  const tmp = V3();
  function updateEnemy(e, dt) {
    const pos = e.model.root.position, pp = G.princePos(), def = e.def;
    e.t += dt; e.cd -= dt; e.rcd -= dt;
    if (e.spawnT > 0) { e.spawnT -= dt; const k = 1 - Math.max(0, e.spawnT) / 0.5; e.model.root.scale.setScalar(Math.max(0.01, k)); }
    if (e.kbS > 0.05) { e.w.slide(dt, e.kb, e.kbS); e.kbS *= Math.exp(-8 * dt); }
    if (e.stun > 0) { e.stun -= dt; e.w.speed = 0; e.model.update(dt, e.t, 0, 0); e.model.body.rotation.z = Math.sin(e.t * 20) * 0.15 * Math.min(1, e.stun); if (e.bar || e.hp < e.maxHp) enemyBar(e); return; }
    e.model.body.rotation.z = 0;
    const dP = pos.distanceTo(pp);
    let speed01 = 0, wind = 0;
    // pick who to chase: an assigned target (e.g. the rose) unless the prince is close
    let goal = pp, goalD = dP;
    if (e.target && dP > 2.2) { goal = typeof e.target === 'function' ? e.target() : e.target.getWorldPosition(V3()); goalD = pos.distanceTo(goal); }
    if (def.boss) { bossAI(e, dt, dP); speed01 = e.w.speed / 2; wind = e.state === 'windup' ? Math.min(1, e.st / 0.8) : 0; }
    else if (e.state === 'chase') {
      const stop = def.ranged ? def.ranged.range * 0.6 : def.reach * 0.9;
      if (goalD > stop) { e.w.move(dt, goal.clone().sub(pos).add(V3().randomDirection().multiplyScalar(0.3)), def.speed); speed01 = 1; }
      else { e.w.speed = 0; e.w.face(goal, 6, dt); }
      if (goal === pp && dP < def.reach + 0.15 && e.cd <= 0) { e.state = 'windup'; e.st = 0; }
      if (goal !== pp && goalD < def.reach + 0.3 && e.cd <= 0) { e.cd = 1.4; e.onReachTarget?.(e); }
      if (def.ranged && e.rcd <= 0 && dP < def.ranged.range) {
        e.rcd = def.ranged.cd;
        const from = pos.clone().addScaledVector(e.w.up, 0.35 + (def.hover || 0) * 0.3);
        const base = pp.clone().addScaledVector(G.player.up, 0.4).sub(from);
        const n = def.ranged.spread || 1;
        for (let k = 0; k < n; k++) shoot({ from, dir: base.clone().applyAxisAngle(e.w.up, (k - (n - 1) / 2) * 0.3), dmg: def.ranged.dmg, speed: def.ranged.speed, color: e.kind === 'crawler' ? 0x9aff6a : 0xc080ff, life: 2.6 });
      }
    } else if (e.state === 'windup') {
      e.st += dt; e.w.speed = 0; e.w.face(pp, 8, dt); wind = Math.min(1, e.st / 0.45);
      if (e.st > 0.45) {
        e.state = 'chase'; e.cd = 1.1 + Math.random() * 0.6;
        e.w.move(dt, pp.clone().sub(pos), 0.01); e.w.slide(0.08, pp.clone().sub(pos), 6);
        if (pos.distanceTo(pp) < def.reach + 0.35) hurtPlayer(def.dmg, pos);
      }
    }
    // separation
    for (const o of C.enemies) if (o !== e && o.alive) {
      const d = pos.distanceTo(o.model.root.position), min = (def.r + o.def.r) * 0.8;
      if (d < min && d > 1e-4) e.w.slide(dt, tmp.copy(pos).sub(o.model.root.position), (min - d) * 6);
    }
    if (dP < def.r + 0.25 && dP > 1e-4) e.w.slide(dt, tmp.copy(pos).sub(pp), (def.r + 0.25 - dP) * 8);
    // look
    e.flash -= dt;
    const warn = e.state === 'windup';
    for (const m of e.model.mats) {
      if (e.flash > 0) { m.emissive.setRGB(1, 1, 1); m.emissiveIntensity = 0.9; }
      else if (warn) { const k = 0.3 + 0.3 * Math.sin(e.t * 30); m.emissive.setRGB(k, k * 0.25, k * 0.2); m.emissiveIntensity = 1; }
      else { m.emissive.copy(m._base); m.emissiveIntensity = m._ei; }
    }
    const sq = e.flash > 0 ? 1 + e.flash * 2 : 1;
    if (e.spawnT <= 0) e.model.body.scale.set(sq * (1 + wind * 0.08), (1 / sq) * (1 - wind * 0.1) + Math.sin(e.t * 5) * 0.02, sq);
    e.model.update(dt, e.t, speed01, wind);
    // serpent body trail
    if (e.model.segs) {
      e.trail.unshift(pos.clone()); if (e.trail.length > 200) e.trail.pop();
      let acc = 0, j = 0; const gap = 0.55;
      e.model.segs.forEach((s, i) => {
        const want = (i + 1) * gap;
        while (j < e.trail.length - 1 && acc < want) { acc += e.trail[j].distanceTo(e.trail[j + 1]); j++; }
        const p = e.trail[Math.min(j, e.trail.length - 1)];
        const u = p.clone().normalize(); s.position.copy(u).multiplyScalar(G.planet.heightAt(u) + 0.3 + Math.sin(e.t * 4 - i * 0.6) * 0.06);
      });
    }
    if (e.bar || e.hp < e.maxHp) enemyBar(e);
  }

  function bossAI(e, dt, dP) {
    const pos = e.model.root.position, pp = G.princePos(), def = e.def;
    if (e.state === 'chase') {
      if (dP > def.reach * 0.9) e.w.move(dt, pp.clone().sub(pos), def.speed * (e.hp < e.maxHp * 0.5 ? 1.25 : 1)); else { e.w.speed = 0; e.w.face(pp, 4, dt); }
      if (dP < def.reach + 0.3 && e.cd <= -0.5) { e.state = 'windup'; e.st = 0; e.move = 'swipe'; }
      else if (e.cd <= 0) {
        e.move = def.moves[e.moveI++ % def.moves.length];
        if (e.move === 'summon' && C.alive(x => !x.def.boss) >= 4) e.move = def.moves[e.moveI++ % def.moves.length];
        if (e.move === 'douse' && !e.onDouse) e.move = 'volley';
        e.state = 'windup'; e.st = 0;
        if (e.move === 'slam') { ring(pp.clone().normalize(), 1.9, 1.1, def.dmg + 4); }
        if (e.move === 'charge') { e.chargeDir = pp.clone().sub(pos); G.toast(`${def.name}準備衝撞！快閃開！`, 1.2); }
      }
    } else if (e.state === 'windup') {
      e.st += dt; e.w.speed = 0;
      if (e.move !== 'charge') e.w.face(pp, 5, dt); else e.chargeDir = pp.clone().sub(pos);
      const T = { swipe: 0.6, slam: 1.1, volley: 0.8, summon: 0.9, charge: 0.8, douse: 0.8 }[e.move];
      if (e.st >= T) {
        e.state = 'act'; e.st = 0;
        if (e.move === 'swipe') { ring(pos.clone().normalize(), def.reach + 0.4, 0.05, def.dmg); }
        if (e.move === 'volley') {
          const n = def.volleyN + (e.hp < e.maxHp * 0.5 ? 4 : 0), from = pos.clone().addScaledVector(e.w.up, 0.8 + (def.hover || 0));
          for (let k = 0; k < n; k++) shoot({ from, dir: e.w.fwd.clone().applyAxisAngle(e.w.up, k / n * Math.PI * 2 + e.t), dmg: def.dmg * 0.6, speed: 3.6, life: 3.2, color: 0xc070ff, size: 0.7 });
        }
        if (e.move === 'summon') { C.wave(def.summon, e.hp < e.maxHp * 0.5 ? 3 : 2, pos.clone().normalize(), { dist: 1.8 }); }
        if (e.move === 'douse') e.onDouse?.(e);
      }
    } else if (e.state === 'act') {
      e.st += dt;
      if (e.move === 'charge') {
        if (e.st < 0.9) {
          e.w.move(dt, e.chargeDir, 7.5);
          if (Math.random() < 0.5) G.burst(pos.clone().addScaledVector(e.w.up, 0.2), 0xc8b090, 1, 0.5);
          if (dP < def.r + 0.45) hurtPlayer(def.dmg, pos);
        } else { e.state = 'chase'; e.cd = 2.2; }
      } else if (e.st > 0.4) { e.state = 'chase'; e.cd = e.hp < e.maxHp * 0.5 ? 1.8 : 2.6; }
    }
  }

  // ---------------------------------------------------------------- player actions
  const trailN = 12, trailPos = new Float32Array(trailN * 2 * 3), trailA = new Float32Array(trailN * 2);
  const trail = (() => {
    const g = new THREE.BufferGeometry(); const idx = [];
    for (let i = 0; i < trailN - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    g.setIndex(idx); g.setAttribute('position', new THREE.BufferAttribute(trailPos, 3)); g.setAttribute('alpha', new THREE.BufferAttribute(trailA, 1));
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      uniforms: { uColor: { value: new THREE.Color(0xffd36a) } },
      vertexShader: 'attribute float alpha; varying float vA; void main(){ vA = alpha; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: 'uniform vec3 uColor; varying float vA; void main(){ gl_FragColor = vec4(uColor*vA*1.6, vA); }'
    });
    const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.visible = false; scene.add(mesh);
    return { mesh, hist: [] };
  })();
  function updateTrail(dt) {
    const active = C.swingT >= 0;
    const tip = G.prince.tip.getWorldPosition(V3()), base = G.prince.base.getWorldPosition(V3());
    if (active) trail.hist.unshift([tip, base]); else trail.hist.unshift(trail.hist[0] || [tip, base]);
    if (trail.hist.length > trailN) trail.hist.length = trailN;
    if (!active) { trail.fade = Math.max(0, (trail.fade || 0) - dt * 6); } else trail.fade = 1;
    trail.mesh.visible = trail.fade > 0;
    for (let i = 0; i < trailN; i++) {
      const [a, b] = trail.hist[Math.min(i, trail.hist.length - 1)];
      trailPos.set([a.x, a.y, a.z, b.x, b.y, b.z], i * 6);
      const al = (1 - i / trailN) * trail.fade * 0.9; trailA[i * 2] = al; trailA[i * 2 + 1] = al * 0.1;
    }
    trail.mesh.geometry.attributes.position.needsUpdate = true; trail.mesh.geometry.attributes.alpha.needsUpdate = true;
    trail.mesh.material.uniforms.uColor.value.setHex(C.combo === 0 && C.swingT >= 0 && C.lastCombo === 2 ? 0xffb0ff : 0xffd36a);
  }

  function aimAssist() {
    const p = G.player, e = nearestEnemy(G.princePos(), 2.8);
    if (!e) return;
    const v = e.model.root.position.clone().sub(G.princePos()); v.addScaledVector(p.up, -v.dot(p.up));
    if (v.lengthSq() > 1e-6) p.fwd.copy(v.normalize());
  }
  C.attack = () => {
    if (!C.enabled || C.downed || G.busy() || G.player.locked) return false;
    if (C.swingT >= 0 && C.swingT < 0.55) { C.queued = true; return true; }
    if (C.atkCd > 0) { C.queued = true; return true; }
    C.combo = C.comboWindow > 0 ? (C.combo + 1) % 3 : 0; C.lastCombo = C.combo;
    C.swingT = 0; C.hitDone = false; C.comboWindow = 0; C.queued = false;
    aimAssist(); audio.sfx('swish');
    G.player.speed *= 0.3;
    return true;
  };
  function swingHit() {
    const pp = G.princePos(), p = G.player, mult = [1, 1.15, 1.8][C.combo], range = C.combo === 2 ? 1.55 : 1.35;
    let any = false;
    for (const e of C.enemies) {
      if (!e.alive) continue;
      const v = e.model.root.position.clone().sub(pp);
      v.addScaledVector(p.up, -v.dot(p.up)); const d = v.length();
      const front = v.lengthSq() < 1e-6 ? 1 : v.normalize().dot(p.fwd);
      if (d < range + e.def.r && (front > (C.combo === 2 ? 0.2 : -0.2) || d < 0.6)) { damage(e, C.atk * mult, pp, C.combo === 2 ? 5 : 3); any = true; }
    }
    if (any) { audio.sfx('pop'); G.hitstop = 0.05; }
  }
  C.dash = () => {
    if (!C.enabled || C.downed || G.busy() || G.player.locked || C.dashCd > 0) return false;
    const p = G.player, inp = G.inputDir();
    if (inp) p.fwd.copy(inp);
    C.dashT = 0.2; C.dashCd = 0.7; C.iframes = Math.max(C.iframes, 0.35); C.swingT = -1;
    audio.sfx('whoosh'); G.burst(G.princePos().addScaledVector(p.up, 0.2), 0xfff0c0, 6, 0.8);
    return true;
  };
  C.skill = () => {
    if (!C.enabled || C.downed || G.busy() || G.player.locked || C.skillCd > 0) return false;
    if (C.en < 35) { G.toast('能量不足（攻擊敵人可以累積能量）', 1.4); audio.sfx('bad'); return false; }
    C.en -= 35; C.skillCd = 1.2; C.castT = 0.55; C.swingT = -1;
    const pp = G.princePos();
    audio.sfx('laugh'); G.hitstop = 0.08;
    // star burst: a ring of golden stars bursts out from the prince
    const up = G.player.up.clone(), side = V3().crossVectors(up, G.player.fwd).normalize();
    for (let i = 0; i < 16; i++) {
      const a = i / 16 * Math.PI * 2, dir = G.player.fwd.clone().multiplyScalar(Math.cos(a)).addScaledVector(side, Math.sin(a));
      const st = MD.makeStar(0.5); st.position.copy(pp).addScaledVector(up, 0.5); G.group.add(st);
      let t = 0; const fn = G.onUpdate(dt => { t += dt; st.position.addScaledVector(dir, dt * 7 * (1 - t)); st.userData.spin.rotation.z += dt * 10; st.scale.setScalar(Math.max(0.01, 1 - t * 1.6)); if (t > 0.6) { st.removeFromParent(); G.updaters.splice(G.updaters.indexOf(fn), 1); } });
    }
    const wave = new THREE.Mesh(new THREE.RingGeometry(0.8, 1, 48), new THREE.MeshBasicMaterial({ color: 0xffe27a, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
    wave.position.copy(pp).addScaledVector(up, 0.1); wave.quaternion.setFromUnitVectors(V3(0, 0, 1), up); G.group.add(wave);
    let wt = 0; const wf = G.onUpdate(dt => { wt += dt; wave.scale.setScalar(0.3 + wt * 9); wave.material.opacity = Math.max(0, 0.9 - wt * 2.2); if (wt > 0.45) { wave.removeFromParent(); G.updaters.splice(G.updaters.indexOf(wf), 1); } });
    G.burst(pp.clone().addScaledVector(up, 0.6), 0xffe27a, 30, 3.5);
    for (const e of C.enemies) if (e.alive && e.model.root.position.distanceTo(pp) < 3.3 + e.def.r) damage(e, C.atk * 2.6, pp, 7, 'skill');
    for (let i = C.projectiles.length - 1; i >= 0; i--) { const p = C.projectiles[i]; if (p.team === 'enemy' && p.mesh.position.distanceTo(pp) < 3.5) { p.mesh.removeFromParent(); C.projectiles.splice(i, 1); } }
    return true;
  };

  // upgrade choice after leveling (asked between fights, never mid-dialog)
  C.offerUpgrade = async () => {
    while (C.pendingUpgrade > 0) {
      C.pendingUpgrade--;
      const c = await G.choose('✦ 升級', `等級 ${C.lvl}！選一項祝福：`, ['⚔ 星之劍：攻擊力 +4', '❤ 玫瑰的心：最大生命 +20', '🦊 狐狸的羈絆：狐狸傷害 +35%']);
      if (c === 0) C.atk += 4; else if (c === 1) { C.maxHp += 20; C.hp = C.maxHp; } else C.foxPow += 0.35;
      audio.sfx('done');
    }
  };

  // ---------------------------------------------------------------- per-frame
  C.update = (dt) => {
    const paused = G.busy() || G.mode !== 'level';
    if (!paused) {
      C.atkCd -= dt; C.dashCd -= dt; C.skillCd -= dt; C.foxCd -= dt; C.bibiCd -= dt; C.shieldT -= dt; C.iframes -= dt; C.comboWindow -= dt; C.castT -= dt; C.hurtT -= dt;
      if (C.enabled && !C.downed) C.en = Math.min(C.maxEn, C.en + dt * 3);
      if (C.swingT >= 0) {
        C.swingT += dt / (C.combo === 2 ? 0.34 : 0.26);
        if (!C.hitDone && C.swingT > 0.45) { C.hitDone = true; swingHit(); }
        if (C.swingT >= 1) { C.swingT = -1; C.comboWindow = 0.45; C.atkCd = C.combo === 2 ? 0.3 : 0.04; }
      } else if (C.queued && C.atkCd <= 0) { C.queued = false; C.attack(); }
      if (C.pkbS > 0.05 && G.planet) { const p = G.player; const v = C.pkb.clone(); v.addScaledVector(p.up, -v.dot(p.up)); if (v.lengthSq() > 1e-6) { const ax = V3().crossVectors(p.up, v.normalize()).normalize(); p.up.applyAxisAngle(ax, C.pkbS * dt / G.planet.radius); } C.pkbS *= Math.exp(-10 * dt); }
      for (let i = C.enemies.length - 1; i >= 0; i--) {
        const e = C.enemies[i];
        if (e.alive) { if (C.enabled) updateEnemy(e, dt); else e.model.update(dt, e.t += dt, 0, 0); }
        else {
          e.dieT += dt; const k = Math.max(0.01, 1 - e.dieT * 3);
          e.model.root.scale.setScalar(k * (1 + e.dieT)); e.model.segs?.forEach((s, j) => s.scale.setScalar(Math.max(0.01, 1 - (e.dieT - j * 0.03) * 3)));
          if (e.dieT > 0.4) { e.model.root.removeFromParent(); e.model.segs?.forEach(s => s.removeFromParent()); C.enemies.splice(i, 1); }
        }
      }
      updateProjectiles(dt); updateRings(dt); updatePickups(dt); updateFox(dt); updateBibi(dt);
    } else if (G.mode === 'level') { updateFox(0); updateBibi(0); }
    shieldMesh.visible = C.shieldT > 0 && G.mode === 'level';
    if (shieldMesh.visible) { shieldMesh.position.copy(G.princePos()).addScaledVector(G.player.up, 0.55); shieldMesh.material.opacity = 0.16 + 0.08 * Math.sin(G.time * 8) + (C.shieldT < 1 ? 0.1 * Math.sin(G.time * 30) : 0); }
    updateTrail(dt); updateFloats(dt);
    // the prince's sword glows brighter with energy
    if (G.prince.bladeMat) G.prince.bladeMat.emissiveIntensity = 0.3 + (C.en / C.maxEn) * 0.9 + (C.swingT >= 0 ? 0.6 : 0);
    // flicker while invulnerable
    G.prince.root.visible = !(C.iframes > 0 && C.iframes < 2 && !paused && Math.sin(G.time * 40) > 0.3 && C.hurtT > -0.5) || C.dashT > 0;
    hud();
  };
  C.princePose = () => ({
    swing: C.swingT >= 0 ? C.swingT : null, combo: C.combo, cast: C.castT > 0, dash: C.dashT > 0, hurt: C.hurtT > 0,
  });
  C.reset = () => { C.clear(); C.enabled = false; C.swingT = -1; C.dashT = 0; C.castT = 0; C.downed = false; C.pkbS = 0; C.shieldT = 0; fox.enabled = false; bibi.enabled = false; };
  C.save = () => ({ hp: C.hp, maxHp: C.maxHp, xp: C.xp, lvl: C.lvl, atk: C.atk, foxPow: C.foxPow });
  C.load = s => { if (!s) return; Object.assign(C, s); C.hp = C.maxHp; };
  return C;
}
