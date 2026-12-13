import * as THREE from 'three';
import { softDot, rng } from './textures.js';

// Falling rain streaks that stay centered around a target position.
export function createRain(scene, count = 1200) {
  const rand = rng(99);
  const area = { x: 34, z: 34, h: 30 };
  const pos = new Float32Array(count * 6);
  const drops = [];
  for (let i = 0; i < count; i++) {
    drops.push({
      x: (rand() - 0.5) * area.x,
      y: rand() * area.h,
      z: (rand() - 0.5) * area.z,
      v: 26 + rand() * 14,
    });
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.LineBasicMaterial({ color: 0x9fb8ff, transparent: true, opacity: 0.32, depthWrite: false });
  const lines = new THREE.LineSegments(geo, mat);
  lines.frustumCulled = false;
  scene.add(lines);

  const slant = 0.18;
  function update(dt, center) {
    for (let i = 0; i < count; i++) {
      const d = drops[i];
      d.y -= d.v * dt;
      d.x -= d.v * dt * slant;
      if (d.y < 0) {
        d.y = area.h;
        d.x = (rand() - 0.5) * area.x;
        d.z = (rand() - 0.5) * area.z;
      }
      const x = center.x + d.x;
      const z = center.z + d.z;
      const o = i * 6;
      pos[o] = x; pos[o + 1] = d.y; pos[o + 2] = z;
      pos[o + 3] = x + slant * 0.9; pos[o + 4] = d.y + 0.9; pos[o + 5] = z;
    }
    geo.attributes.position.needsUpdate = true;
  }
  return { update };
}

// Rising steam puffs at fixed vent positions.
export function createSteam(scene, vents, perVent = 10) {
  const tex = softDot();
  const rand = rng(5);
  const puffs = [];
  for (const v of vents) {
    for (let i = 0; i < perVent; i++) {
      const mat = new THREE.SpriteMaterial({
        map: tex, color: 0x9fb0c8, transparent: true, opacity: 0, depthWrite: false,
      });
      const s = new THREE.Sprite(mat);
      scene.add(s);
      puffs.push({ s, vent: v, origin: v, age: rand() * 3, life: 2.4 + rand() * 1.4, drift: (rand() - 0.5) * 0.8, size: 1.1 + rand() * 0.9 });
    }
  }
  function update(dt, center) {
    for (const p of puffs) {
      // Skip vents far from the player (invisible anyway, behind fog).
      const far = Math.abs(p.vent.z - center.z) > 26;
      p.s.visible = !far;
      if (far) continue;
      p.age += dt;
      if (p.age > p.life) p.age -= p.life;
      const k = p.age / p.life;
      p.s.position.set(
        p.origin.x + p.drift * k * 2.2,
        p.origin.y + k * 5.5,
        p.origin.z + p.drift * 0.6 * k
      );
      const sc = p.size * (0.6 + k * 2.4);
      p.s.scale.set(sc, sc, 1);
      p.s.material.opacity = Math.sin(k * Math.PI) * 0.1;
    }
  }
  return { update };
}
