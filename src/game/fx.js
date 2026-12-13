import * as THREE from 'three';
import { softDot } from '../render/textures.js';

const rnd = (a, b) => a + Math.random() * (b - a);

// Pooled combat effects: sparks, metal shards, ground shockwaves,
// hit-stop (brief freeze) and camera trauma (screen shake).
export class FX {
  constructor(scene) {
    this.hitstop = 0;
    this.trauma = 0;

    // ---- Sparks (additive points) ----
    const N = (this.N = 800);
    this.sPos = new Float32Array(N * 3).fill(-999);
    this.sCol = new Float32Array(N * 3);
    this.sBase = new Float32Array(N * 3);
    this.sVel = new Float32Array(N * 3);
    this.sLife = new Float32Array(N);
    this.sMax = new Float32Array(N).fill(1);
    this.sCursor = 0;
    this.sAlive = 0;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.sPos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.sCol, 3));
    const mat = new THREE.PointsMaterial({
      size: 0.32, map: softDot(), vertexColors: true, transparent: true,
      blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
    });
    this.sparks = new THREE.Points(geo, mat);
    this.sparks.frustumCulled = false;
    scene.add(this.sparks);

    // ---- Shards (little physical metal bits) ----
    this.shards = [];
    const shardGeo = new THREE.BoxGeometry(0.22, 0.1, 0.17);
    const mats = [
      new THREE.MeshStandardMaterial({ color: 0x3a3f48, roughness: 0.4, metalness: 0.95 }),
      new THREE.MeshStandardMaterial({ color: 0xb5833a, roughness: 0.3, metalness: 1 }),
      new THREE.MeshStandardMaterial({ color: 0xff7a22, emissive: 0xff5a10, emissiveIntensity: 1.5, roughness: 0.5 }),
    ];
    for (let i = 0; i < 60; i++) {
      const m = new THREE.Mesh(shardGeo, mats[i % 3]);
      m.visible = false;
      m.castShadow = true;
      scene.add(m);
      this.shards.push({ m, v: new THREE.Vector3(), w: new THREE.Vector3(), life: 0 });
    }
    this.shardCursor = 0;

    // ---- Shockwave rings ----
    this.rings = [];
    const ringGeo = new THREE.RingGeometry(0.86, 1, 56);
    for (let i = 0; i < 8; i++) {
      const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({
        color: 0xffffff, transparent: true, opacity: 0, side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
      }));
      m.rotation.x = -Math.PI / 2;
      m.visible = false;
      scene.add(m);
      this.rings.push({ m, t: 0, dur: 0.3, size: 3 });
    }
    this.ringCursor = 0;
  }

  // ---- API ----
  addTrauma(a) {
    this.trauma = Math.min(1, this.trauma + a);
  }

  freeze(seconds) {
    this.hitstop = Math.max(this.hitstop, seconds);
  }

  burst(pos, color, count = 20, speed = 8, up = 3) {
    const c = new THREE.Color(color);
    for (let i = 0; i < count; i++) {
      const k = this.sCursor++ % this.N;
      const a = Math.random() * Math.PI * 2;
      const s = rnd(0.3, 1) * speed;
      this.sPos.set([pos.x, pos.y, pos.z], k * 3);
      this.sVel.set([Math.cos(a) * s, rnd(0, 1) * up + 1, Math.sin(a) * s], k * 3);
      this.sBase.set([c.r * 1.6, c.g * 1.6, c.b * 1.6], k * 3);
      this.sLife[k] = this.sMax[k] = rnd(0.25, 0.6);
    }
    this.sAlive = this.N;
  }

  // Directional spray (e.g. along a punch).
  spray(pos, dir, color, count = 14, speed = 10) {
    const c = new THREE.Color(color);
    for (let i = 0; i < count; i++) {
      const k = this.sCursor++ % this.N;
      const spread = 0.7;
      const vx = dir.x * speed * rnd(0.4, 1) + rnd(-spread, spread) * speed * 0.4;
      const vz = dir.z * speed * rnd(0.4, 1) + rnd(-spread, spread) * speed * 0.4;
      this.sPos.set([pos.x, pos.y, pos.z], k * 3);
      this.sVel.set([vx, rnd(1, 4), vz], k * 3);
      this.sBase.set([c.r * 1.6, c.g * 1.6, c.b * 1.6], k * 3);
      this.sLife[k] = this.sMax[k] = rnd(0.2, 0.5);
    }
    this.sAlive = this.N;
  }

  ring(pos, color, size = 3, dur = 0.3) {
    const r = this.rings[this.ringCursor++ % this.rings.length];
    r.t = 0; r.dur = dur; r.size = size;
    r.m.position.set(pos.x, 0.06, pos.z);
    r.m.material.color.set(color);
    r.m.visible = true;
  }

  shatter(pos, count = 16) {
    for (let i = 0; i < count; i++) {
      const s = this.shards[this.shardCursor++ % this.shards.length];
      s.m.visible = true;
      s.m.scale.setScalar(rnd(0.7, 1.6));
      s.m.position.set(pos.x + rnd(-0.3, 0.3), pos.y + rnd(0.2, 1), pos.z + rnd(-0.3, 0.3));
      const a = Math.random() * Math.PI * 2;
      const sp = rnd(2, 7);
      s.v.set(Math.cos(a) * sp, rnd(4, 9), Math.sin(a) * sp);
      s.w.set(rnd(-12, 12), rnd(-12, 12), rnd(-12, 12));
      s.life = rnd(1.0, 1.6);
    }
  }

  shakeOffset(out) {
    const m = this.trauma * this.trauma * 0.55;
    out.set(rnd(-1, 1) * m, rnd(-1, 1) * m * 0.6, rnd(-1, 1) * m);
    return out;
  }

  // dt: scaled game time (0 during hit-stop). realDt: wall time.
  update(dt, realDt) {
    this.trauma = Math.max(0, this.trauma - realDt * 1.7);
    if (dt <= 0) return;

    if (this.sAlive > 0) this.updateSparks(dt);
    this.updateRest(dt);
  }

  updateSparks(dt) {
    let alive = 0;
    for (let k = 0; k < this.N; k++) {
      const i = k * 3;
      if (this.sLife[k] <= 0) {
        this.sCol[i] = this.sCol[i + 1] = this.sCol[i + 2] = 0;
        continue;
      }
      alive++;
      this.sLife[k] -= dt;
      this.sVel[i + 1] -= 16 * dt;
      this.sPos[i] += this.sVel[i] * dt;
      this.sPos[i + 1] += this.sVel[i + 1] * dt;
      this.sPos[i + 2] += this.sVel[i + 2] * dt;
      if (this.sPos[i + 1] < 0.05) {
        this.sPos[i + 1] = 0.05;
        this.sVel[i + 1] *= -0.3;
      }
      const f = Math.max(0, this.sLife[k] / this.sMax[k]);
      this.sCol[i] = this.sBase[i] * f;
      this.sCol[i + 1] = this.sBase[i + 1] * f;
      this.sCol[i + 2] = this.sBase[i + 2] * f;
    }
    this.sAlive = alive;
    this.sparks.geometry.attributes.position.needsUpdate = true;
    this.sparks.geometry.attributes.color.needsUpdate = true;
  }

  updateRest(dt) {
    for (const s of this.shards) {
      if (!s.m.visible) continue;
      s.life -= dt;
      if (s.life <= 0) { s.m.visible = false; continue; }
      s.v.y -= 22 * dt;
      s.m.position.addScaledVector(s.v, dt);
      s.m.rotation.x += s.w.x * dt;
      s.m.rotation.y += s.w.y * dt;
      s.m.rotation.z += s.w.z * dt;
      if (s.m.position.y < 0.06) {
        s.m.position.y = 0.06;
        s.v.y *= -0.35;
        s.v.x *= 0.7;
        s.v.z *= 0.7;
        s.w.multiplyScalar(0.6);
      }
      if (s.life < 0.35) s.m.scale.multiplyScalar(1 - dt * 3);
    }

    for (const r of this.rings) {
      if (!r.m.visible) continue;
      r.t += dt;
      const k = r.t / r.dur;
      if (k >= 1) { r.m.visible = false; continue; }
      const e = 1 - (1 - k) * (1 - k);
      r.m.scale.setScalar(0.3 + e * r.size);
      r.m.material.opacity = (1 - k) * 0.9;
    }
  }
}
