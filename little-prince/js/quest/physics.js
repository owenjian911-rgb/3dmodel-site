// A small, predictable platformer physics: the player is a vertical capsule (feet point,
// radius, height); the level is a set of boxes and cylinders that may move, rotate, crumble
// or blink in and out. Colliders store pos = the centre of their TOP face.
import * as THREE from 'three';

export class World {
  constructor() { this.cols = []; this.time = 0; }
  add(c) {
    const col = Object.assign({ shape: 'box', yaw: 0, hx: 1, hz: 1, r: 1, h: 0.5, solid: true, kind: 'solid', name: null }, c);
    col.pos = c.pos.clone(); col.home = c.pos.clone(); col.prev = c.pos.clone(); col.prevYaw = col.yaw; col.homeYaw = col.yaw;
    this.cols.push(col); return col;
  }
  byName(n) { return this.cols.find(c => c.name === n); }
  step(dt) {
    this.time += dt;
    for (const c of this.cols) {
      c.prev.copy(c.pos); c.prevYaw = c.yaw;
      if (c.motion) c.motion(c, this.time, dt);
      if (c.mesh) { c.mesh.position.copy(c.pos); c.mesh.rotation.y = c.yaw; }
    }
  }
}

// world -> collider-local horizontal coordinates
function local(c, x, z) {
  const dx = x - c.pos.x, dz = z - c.pos.z, co = Math.cos(c.yaw), si = Math.sin(c.yaw);
  return [dx * co - dz * si, dx * si + dz * co];
}
function toWorldDir(c, lx, lz) {
  const co = Math.cos(c.yaw), si = Math.sin(c.yaw);
  return [lx * co + lz * si, -lx * si + lz * co];
}
export function footprint(c, x, z, m = 0) {
  const [lx, lz] = local(c, x, z);
  return c.shape === 'box' ? Math.abs(lx) <= c.hx + m && Math.abs(lz) <= c.hz + m : lx * lx + lz * lz <= (c.r + m) * (c.r + m);
}

// carry a body standing on a moving / turning collider
export function carry(c, p) {
  const dyaw = c.yaw - c.prevYaw;
  p.x += c.pos.x - c.prev.x; p.y += c.pos.y - c.prev.y; p.z += c.pos.z - c.prev.z;
  if (dyaw) {
    const dx = p.x - c.pos.x, dz = p.z - c.pos.z, co = Math.cos(dyaw), si = Math.sin(dyaw);
    p.x = c.pos.x + dx * co + dz * si; p.z = c.pos.z - dx * si + dz * co;
  }
  return dyaw;
}

// resolve the capsule against every solid collider. Returns the collider stood on (or null).
export function resolve(world, p, v, prevY, R, H, wasGround) {
  let ground = null, bestTop = -1e9;
  for (const c of world.cols) {
    if (!c.solid) continue;
    const top = c.pos.y, bot = top - c.h, prevTop = c.prev.y;
    const [lx, lz] = local(c, p.x, p.z);
    const inFoot = c.shape === 'box' ? Math.abs(lx) <= c.hx + R * 0.35 && Math.abs(lz) <= c.hz + R * 0.35 : lx * lx + lz * lz <= (c.r + R * 0.35) ** 2;
    // landing on top (also when the top rises into us), or stepping up a low ledge
    const inStep = c.shape === 'box' ? Math.abs(lx) <= c.hx + R * 1.02 && Math.abs(lz) <= c.hz + R * 1.02 : lx * lx + lz * lz <= (c.r + R * 1.02) ** 2;
    if (v.y <= 0.01 && p.y <= top + 0.02 && ((inFoot && prevY >= prevTop - 0.08) || (inStep && top - p.y < 0.32 && p.y > bot - 0.01 && wasGround))) {
      if (top > bestTop) { bestTop = top; ground = c; }
      continue;
    }
    // head bump from below
    if (inFoot && v.y > 0 && prevY + H <= bot + 0.05 && p.y + H > bot) { p.y = bot - H; v.y = 0; continue; }
    // side walls
    if (p.y < top - 0.02 && p.y + H > bot) {
      if (c.shape === 'box') {
        const qx = Math.max(-c.hx, Math.min(c.hx, lx)), qz = Math.max(-c.hz, Math.min(c.hz, lz));
        let dx = lx - qx, dz = lz - qz, d = Math.hypot(dx, dz);
        if (d >= R) continue;
        let px, pz;
        if (d > 1e-6) { px = dx / d * (R - d); pz = dz / d * (R - d); }
        else { // centre inside the box: leave by the nearest face
          const ex = c.hx - Math.abs(lx), ez = c.hz - Math.abs(lz);
          if (ex < ez) { px = Math.sign(lx || 1) * (ex + R); pz = 0; } else { px = 0; pz = Math.sign(lz || 1) * (ez + R); }
        }
        const [wx, wz] = toWorldDir(c, px, pz); p.x += wx; p.z += wz;
        const n = Math.hypot(wx, wz) || 1, vn = (v.x * wx + v.z * wz) / n;
        if (vn < 0) { v.x -= wx / n * vn; v.z -= wz / n * vn; }
      } else {
        const d = Math.hypot(lx, lz);
        if (d >= c.r + R) continue;
        const k = d > 1e-6 ? 1 / d : 0, [wx, wz] = toWorldDir(c, lx * k || 1, lz * k);
        p.x += wx * (c.r + R - d); p.z += wz * (c.r + R - d);
        const vn = v.x * wx + v.z * wz; if (vn < 0) { v.x -= wx * vn; v.z -= wz * vn; }
      }
    }
  }
  // stick to stairs going down
  if (!ground && wasGround && v.y <= 0) {
    for (const c of world.cols) {
      if (!c.solid || !footprint(c, p.x, p.z, R * 0.2)) continue;
      if (c.pos.y <= p.y && c.pos.y > p.y - 0.28 && c.pos.y > bestTop) { bestTop = c.pos.y; ground = c; }
    }
  }
  if (ground) { p.y = ground.pos.y; if (v.y < 0) v.y = 0; }
  return ground;
}

// highest solid top under a point (for shadows, companions and the autopilot's edge probe)
export function groundBelow(world, x, z, y, m = 0) {
  let best = null;
  for (const c of world.cols) if (c.solid && c.pos.y <= y + 0.05 && footprint(c, x, z, m) && (!best || c.pos.y > best.pos.y)) best = c;
  return best;
}

export const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
