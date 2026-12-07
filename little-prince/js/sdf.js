// Sculpting with signed distance fields: characters are modelled the way a sculptor blocks
// out clay (smoothly blended ellipsoids, capsules and cones, with carved sockets and creases)
// and then meshed once at load time with naive surface nets. The result is a single seamless,
// smooth surface instead of intersecting primitives.
import * as THREE from 'three';

// ---------- primitives (p is a plain {x,y,z}) ----------
export const sphere = (p, c, r) => Math.hypot(p.x - c[0], p.y - c[1], p.z - c[2]) - r;
export function ellipsoid(p, c, r) {
  const x = (p.x - c[0]) / r[0], y = (p.y - c[1]) / r[1], z = (p.z - c[2]) / r[2];
  const k0 = Math.hypot(x, y, z), k1 = Math.hypot(x / r[0], y / r[1], z / r[2]);
  return k1 === 0 ? -Math.min(...r) : k0 * (k0 - 1) / k1;
}
// capsule between a and b, radius ra at a and rb at b (round cone)
export function capsule(p, a, b, ra, rb = ra) {
  const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2];
  const px = p.x - a[0], py = p.y - a[1], pz = p.z - a[2];
  const l2 = bx * bx + by * by + bz * bz;
  let h = (px * bx + py * by + pz * bz) / l2; h = Math.max(0, Math.min(1, h));
  return Math.hypot(px - bx * h, py - by * h, pz - bz * h) - (ra + (rb - ra) * h);
}
export const smooth01 = x => { const t = Math.max(0, Math.min(1, x)); return t * t * (3 - 2 * t); };
// polynomial smooth min / max
export function smin(a, b, k) { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; }
export function smax(a, b, k) { return -smin(-a, -b, k); }
// a chain of capsules along points [x,y,z,r], smoothly blended (for locks, tails, limbs)
export function chain(p, pts, k = 0.01) {
  let d = 1e9;
  for (let i = 0; i < pts.length - 1; i++) d = smin(d, capsule(p, pts[i], pts[i + 1], pts[i][3], pts[i + 1][3]), k);
  return d;
}
// a chain with a bounding sphere: far away it costs one distance
export function boundedChain(pts, k = 0.01) {
  let c = [0, 0, 0]; pts.forEach(q => { c[0] += q[0] / pts.length; c[1] += q[1] / pts.length; c[2] += q[2] / pts.length; });
  const R = Math.max(...pts.map(q => Math.hypot(q[0] - c[0], q[1] - c[1], q[2] - c[2]) + q[3]));
  return (p, cur, blend) => { const b = Math.hypot(p.x - c[0], p.y - c[1], p.z - c[2]) - R; return b > cur + blend ? b : chain(p, pts, k); };
}
// quadratic bezier sampled into chain points
export function bez(a, b, c, r0, r1, n = 6) {
  const out = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, u = 1 - t;
    out.push([u * u * a[0] + 2 * u * t * b[0] + t * t * c[0], u * u * a[1] + 2 * u * t * b[1] + t * t * c[1], u * u * a[2] + 2 * u * t * b[2] + t * t * c[2], r0 + (r1 - r0) * Math.pow(t, 1.3)]);
  }
  return out;
}

// ---------- mesher: naive surface nets ----------
// f(p) -> distance; bounds [min, max]; cell size h. Returns an indexed BufferGeometry with
// gradient normals.
export function sdfGeometry(f, min, max, h = 0.004) {
  const nx = Math.ceil((max[0] - min[0]) / h) + 1, ny = Math.ceil((max[1] - min[1]) / h) + 1, nz = Math.ceil((max[2] - min[2]) / h) + 1;
  const V = new Float32Array(nx * ny * nz), p = { x: 0, y: 0, z: 0 };
  // narrow band: sample a coarse grid first and only evaluate the fine grid near the surface
  const S = 4, cx = Math.ceil((nx - 1) / S) + 1, cy = Math.ceil((ny - 1) / S) + 1, cz = Math.ceil((nz - 1) / S) + 1;
  const Cg = new Float32Array(cx * cy * cz);
  for (let k = 0; k < cz; k++) for (let j = 0; j < cy; j++) for (let i = 0; i < cx; i++) {
    p.x = min[0] + i * S * h; p.y = min[1] + j * S * h; p.z = min[2] + k * S * h;
    Cg[i + cx * (j + cy * k)] = f(p);
  }
  const band = S * h * 1.8;
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const c = Cg[Math.round(i / S) + cx * (Math.round(j / S) + cy * Math.round(k / S))];
    if (Math.abs(c) > band) { V[i + nx * (j + ny * k)] = c; continue; }
    p.x = min[0] + i * h; p.y = min[1] + j * h; p.z = min[2] + k * h;
    V[i + nx * (j + ny * k)] = f(p);
  }
  const id = (i, j, k) => i + nx * (j + ny * k);
  const cellVert = new Int32Array((nx - 1) * (ny - 1) * (nz - 1)).fill(-1);
  const cid = (i, j, k) => i + (nx - 1) * (j + (ny - 1) * k);
  const pos = [];
  const E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  const C = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]];
  const g = new Float32Array(8);
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let mask = 0;
    for (let c = 0; c < 8; c++) { g[c] = V[id(i + C[c][0], j + C[c][1], k + C[c][2])]; if (g[c] < 0) mask |= 1 << c; }
    if (mask === 0 || mask === 255) continue;
    let sx = 0, sy = 0, sz = 0, n = 0;
    for (const [a, b] of E) {
      if ((g[a] < 0) === (g[b] < 0)) continue;
      const t = g[a] / (g[a] - g[b]);
      sx += C[a][0] + (C[b][0] - C[a][0]) * t; sy += C[a][1] + (C[b][1] - C[a][1]) * t; sz += C[a][2] + (C[b][2] - C[a][2]) * t; n++;
    }
    cellVert[cid(i, j, k)] = pos.length / 3;
    pos.push(min[0] + (i + sx / n) * h, min[1] + (j + sy / n) * h, min[2] + (k + sz / n) * h);
  }
  const idx = [];
  const quad = (a, b, c, d, flip) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; if (flip) idx.push(a, c, b, a, d, c); else idx.push(a, b, c, a, c, d); };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const v0 = V[id(i, j, k)] < 0;
    if (i < nx - 1 && v0 !== (V[id(i + 1, j, k)] < 0)) quad(cellVert[cid(i, j - 1, k - 1)], cellVert[cid(i, j, k - 1)], cellVert[cid(i, j, k)], cellVert[cid(i, j - 1, k)], !v0);
    if (j < ny - 1 && v0 !== (V[id(i, j + 1, k)] < 0)) quad(cellVert[cid(i - 1, j, k - 1)], cellVert[cid(i - 1, j, k)], cellVert[cid(i, j, k)], cellVert[cid(i, j, k - 1)], !v0);
    if (k < nz - 1 && v0 !== (V[id(i, j, k + 1)] < 0)) quad(cellVert[cid(i - 1, j - 1, k)], cellVert[cid(i, j - 1, k)], cellVert[cid(i, j, k)], cellVert[cid(i - 1, j, k)], !v0);
  }
  // relax vertices once onto the zero set along the gradient, and take normals from it
  const nrm = new Float32Array(pos.length), e = h * 0.5;
  const cxm = (min[0] + max[0]) / 2, cym = (min[1] + max[1]) / 2, czm = (min[2] + max[2]) / 2;
  for (let v = 0; v < pos.length; v += 3) {
    for (let it = 0; it < 2; it++) {
      p.x = pos[v]; p.y = pos[v + 1]; p.z = pos[v + 2];
      const d = f(p);
      p.x += e; const dx1 = f(p); p.x -= e;
      p.y += e; const dy1 = f(p); p.y -= e;
      p.z += e; const dz1 = f(p); p.z -= e;
      let gx = dx1 - d, gy = dy1 - d, gz = dz1 - d; const gl = Math.hypot(gx, gy, gz);
      if (!(gl > 1e-12)) { gx = pos[v] - cxm; gy = pos[v + 1] - cym; gz = pos[v + 2] - czm; const l2 = Math.hypot(gx, gy, gz) || 1; gx /= l2; gy /= l2; gz /= l2; } else { gx /= gl; gy /= gl; gz /= gl; }
      if (it === 0 && Math.abs(d) < h * 2) { pos[v] -= gx * d; pos[v + 1] -= gy * d; pos[v + 2] -= gz * d; }
      else { nrm[v] = gx; nrm[v + 1] = gy; nrm[v + 2] = gz; }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  geo.setIndex(idx);
  // planar-ish UVs so detail normal maps still tile
  const uv = new Float32Array(pos.length / 3 * 2);
  for (let v = 0, w = 0; v < pos.length; v += 3, w += 2) { uv[w] = Math.atan2(pos[v], pos[v + 2]) / Math.PI * 2; uv[w + 1] = pos[v + 1] * 8; }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geo;
}

// paint per-vertex colours from a function of position and normal
export function paintGeometry(geo, fn) {
  const p = geo.attributes.position, n = geo.attributes.normal, col = new Float32Array(p.count * 3);
  const P = new THREE.Vector3(), N = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { P.fromBufferAttribute(p, i); N.fromBufferAttribute(n, i); const c = fn(P, N); col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return geo;
}
