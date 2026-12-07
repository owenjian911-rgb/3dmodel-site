// A character that walks on the surface of a spherical planet.
import * as THREE from 'three';

const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const _m = new THREE.Matrix4(), _a = V3(), _b = V3();

export class Walker {
  constructor(G, obj, dir, { hover = 0, radius = 0.2, solid = true } = {}) {
    this.G = G; this.obj = obj; this.up = dir.clone().normalize(); this.hover = hover; this.radius = radius; this.solid = solid;
    this.fwd = V3(0, 1, 0).cross(this.up); if (this.fwd.lengthSq() < 1e-4) this.fwd.set(1, 0, 0); this.fwd.normalize();
    this.speed = 0; this.bob = 0; this.pose();
  }
  pos() { return this.obj.position.clone(); }
  face(target, rate, dt) {
    const v = target.clone().sub(this.obj.position); v.addScaledVector(this.up, -v.dot(this.up));
    if (v.lengthSq() < 1e-6) return; v.normalize(); this.fwd.lerp(v, Math.min(1, rate * dt)).normalize(); this.pose();
  }
  // walk along `dir` (world vector projected on the tangent plane), turning to face it
  move(dt, dir, speed) {
    if (dir) {
      const v = _a.copy(dir); v.addScaledVector(this.up, -v.dot(this.up));
      if (v.lengthSq() > 1e-6) {
        v.normalize();
        if (this.fwd.dot(v) < -0.95) v.add(_b.crossVectors(this.up, this.fwd).multiplyScalar(0.3)).normalize();
        this.fwd.lerp(v, 1 - Math.exp(-8 * dt)).normalize();
      }
    }
    this.speed = speed;
    if (speed > 0) this._roll(this.fwd, speed * dt, true);
    this._settle();
  }
  // slide along `dir` without turning (knockback, strafing)
  slide(dt, dir, speed) {
    const v = _a.copy(dir); v.addScaledVector(this.up, -v.dot(this.up));
    if (v.lengthSq() < 1e-8 || speed <= 0) return;
    v.normalize(); this._roll(v.clone(), speed * dt, false); this._settle();
  }
  _roll(dir, dist, withFwd) {
    const ax = V3().crossVectors(this.up, dir).normalize(), a = dist / this.G.planet.radius;
    this.up.applyAxisAngle(ax, a); this.fwd.applyAxisAngle(ax, a);
  }
  _settle() {
    const R = this.G.planet.radius;
    if (this.solid) for (const o of this.G.obstacles) {
      const d = this.up.angleTo(o.dir), min = o.ang + this.radius / R;
      if (d < min && d > 1e-5) this.up.applyAxisAngle(V3().crossVectors(o.dir, this.up).normalize(), min - d);
    }
    this.up.normalize(); this.fwd.addScaledVector(this.up, -this.fwd.dot(this.up)).normalize();
    this.pose();
  }
  moveToward(target, dt, speed, stop = 0.5) {
    const d = this.obj.position.distanceTo(target);
    if (d < stop) { this.speed = 0; this.face(target, 6, dt); return true; }
    this.move(dt, target.clone().sub(this.obj.position), speed); return false;
  }
  teleport(dir) { this.up.copy(dir).normalize(); this._settle(); }
  pose() {
    this.obj.position.copy(this.up).multiplyScalar(this.G.planet.heightAt(this.up) + this.hover + this.bob);
    this.obj.quaternion.setFromRotationMatrix(_m.makeBasis(_b.crossVectors(this.up, this.fwd), this.up, this.fwd));
  }
}
