import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { groundTexture, facadeTextures, signTexture, softDot, rng } from './textures.js';

export const STREET = { halfWidth: 7, halfLength: 34 };

const BRASS = 0xb5833a;
const NEON = ['#ff3d8b', '#35e0ff', '#ffb02e', '#8a5cff'];

function gearGeometry(radius, teeth, depth) {
  const shape = new THREE.Shape();
  const inner = radius * 0.82;
  const steps = teeth * 4;
  for (let i = 0; i < steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    const r = i % 4 === 1 || i % 4 === 2 ? radius : inner;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  const hole = new THREE.Path();
  hole.absarc(0, 0, radius * 0.22, 0, Math.PI * 2, true);
  shape.holes.push(hole);
  return new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false });
}

export function buildWorld(scene) {
  const rand = rng(1337);
  const gears = [];
  const ventPositions = [];

  // Static decoration is baked into a few merged meshes (far fewer draw calls).
  const baked = { brass: [], dark: [], lampGlow: [], ventGlow: [] };
  const bake = (kind, mesh) => {
    mesh.updateMatrix();
    baked[kind].push(mesh.geometry.clone().applyMatrix4(mesh.matrix));
  };

  // Lights: many "sources" exist, but only a few real lights are used,
  // moved to whichever sources are nearest the player each frame.
  const sources = [];
  const glowTex = softDot();
  const addSource = (x, y, z, color, intensity, glowSize) => {
    const c = new THREE.Color(color);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTex, color: c, transparent: true, opacity: 0.55,
      blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
    }));
    glow.position.set(x, y, z);
    glow.scale.setScalar(glowSize);
    scene.add(glow);
    sources.push({ pos: new THREE.Vector3(x, y, z), color: c, base: intensity, phase: rand() * 10 });
  };
  const POOL = 4;
  const pool = [];
  for (let i = 0; i < POOL; i++) {
    const l = new THREE.PointLight(0xffffff, 0, 18, 1.8);
    scene.add(l);
    pool.push({ light: l, src: null, fade: 0 });
  }

  scene.background = new THREE.Color(0x07080c);
  scene.fog = new THREE.FogExp2(0x0a0c14, 0.022);

  // ---- Lighting ----
  scene.add(new THREE.HemisphereLight(0x34406a, 0x120a08, 0.55));
  const moon = new THREE.DirectionalLight(0x6f86c8, 0.7);
  moon.position.set(-14, 26, 10);
  moon.castShadow = true;
  moon.shadow.mapSize.set(1024, 1024);
  Object.assign(moon.shadow.camera, { left: -13, right: 13, top: 13, bottom: -13, near: 1, far: 60 });
  moon.shadow.bias = -0.0004;
  scene.add(moon);
  scene.add(moon.target);

  // ---- Ground ----
  const gTex = groundTexture();
  gTex.repeat.set(6, 34);
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(STREET.halfWidth * 2 + 40, STREET.halfLength * 2 + 40),
    new THREE.MeshStandardMaterial({ map: gTex, roughness: 0.32, metalness: 0.75, color: 0x9a9a9a })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  // Neon puddles: thin glossy discs that pick up sign colors.
  for (let i = 0; i < 16; i++) {
    const col = new THREE.Color(NEON[i % NEON.length]);
    const puddle = new THREE.Mesh(
      new THREE.CircleGeometry(0.8 + rand() * 1.6, 28),
      new THREE.MeshStandardMaterial({
        color: 0x05060a, roughness: 0.04, metalness: 1, transparent: true, opacity: 0.55,
        emissive: col, emissiveIntensity: 0.025,
      })
    );
    puddle.rotation.x = -Math.PI / 2;
    puddle.position.set((rand() - 0.5) * (STREET.halfWidth * 1.6), 0.012, (rand() - 0.5) * STREET.halfLength * 1.8);
    scene.add(puddle);
  }

  // Raised curbs along both sides.
  const curbMat = new THREE.MeshStandardMaterial({ color: 0x2b2722, roughness: 0.6, metalness: 0.5 });
  for (const side of [-1, 1]) {
    const curb = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.3, STREET.halfLength * 2 + 20), curbMat);
    curb.position.set(side * (STREET.halfWidth + 0.3), 0.15, 0);
    curb.receiveShadow = true;
    scene.add(curb);
  }

  // ---- Buildings ----
  const palettes = [
    ['#ffb02e', '#ffcf70', '#ff8a3d'],
    ['#35e0ff', '#7af0ff', '#ffb02e'],
    ['#ff3d8b', '#ff8ab8', '#ffb02e'],
  ];
  const facades = palettes.map((p, i) => facadeTextures(100 + i, p));
  const pipeMat = new THREE.MeshStandardMaterial({ color: BRASS, roughness: 0.35, metalness: 1 });
  const darkMetal = new THREE.MeshStandardMaterial({ color: 0x2a2d33, roughness: 0.5, metalness: 0.9 });

  for (const side of [-1, 1]) {
    let z = -STREET.halfLength - 10;
    while (z < STREET.halfLength + 10) {
      const w = 6 + rand() * 4; // depth along z
      const h = 14 + rand() * 22;
      const d = 7 + rand() * 3; // depth into x
      const f = facades[Math.floor(rand() * facades.length)];
      const map = f.map.clone();
      const em = f.emissive.clone();
      map.repeat.set(w / 7, h / 14);
      em.repeat.copy(map.repeat);
      map.needsUpdate = em.needsUpdate = true;
      const mat = new THREE.MeshStandardMaterial({
        map, emissiveMap: em, emissive: 0xffffff, emissiveIntensity: 0.85,
        roughness: 0.7, metalness: 0.35,
      });
      const b = new THREE.Mesh(new THREE.BoxGeometry(d, h, w), mat);
      b.position.set(side * (STREET.halfWidth + 0.6 + d / 2), h / 2, z + w / 2);
      b.receiveShadow = false;
      scene.add(b);

      // Rooftop chimney stack.
      if (rand() < 0.7) {
        const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.7, 4 + rand() * 4, 12), darkMetal);
        stack.position.set(b.position.x, h + 2.5, b.position.z);
        bake('dark', stack);
      }

      // Vertical brass pipe run on the street-facing wall.
      const pipeX = side * (STREET.halfWidth + 0.75);
      for (let k = 0; k < 2; k++) {
        const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, h, 10), pipeMat);
        pipe.position.set(pipeX, h / 2, z + 1 + k * (w - 2));
        bake('brass', pipe);
        for (let j = 1; j < 5; j++) {
          const ring = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.05, 8, 16), pipeMat);
          ring.rotation.x = Math.PI / 2;
          ring.position.set(pipeX, (h / 5) * j, pipe.position.z);
          bake('brass', ring);
        }
      }

      // Big decorative gear mounted on the wall.
      if (rand() < 0.55) {
        const r = 1.6 + rand() * 1.6;
        const gear = new THREE.Mesh(gearGeometry(r, 12, 0.5), pipeMat);
        gear.rotation.y = side > 0 ? -Math.PI / 2 : Math.PI / 2;
        gear.position.set(side * (STREET.halfWidth + 0.7), 5 + rand() * 7, z + w / 2);
        scene.add(gear);
        gears.push({ mesh: gear, speed: (rand() < 0.5 ? -1 : 1) * (0.2 + rand() * 0.4), axis: 'z' });
      }
      z += w + 0.4;
    }
  }

  // ---- Neon signs (a handful carry real point lights) ----
  const signs = [
    { t: 'STEAM', c: NEON[0], side: -1, z: -14, y: 6.5 },
    { t: 'VOLT', c: NEON[1], side: 1, z: -4, y: 7.5 },
    { t: 'BRASS', c: NEON[2], side: -1, z: 6, y: 5.8 },
    { t: 'GRID', c: NEON[3], side: 1, z: 15, y: 7 },
    { t: 'COG', c: NEON[1], side: -1, z: 22, y: 6.8 },
    { t: 'RUST', c: NEON[0], side: 1, z: -22, y: 6.2 },
  ];
  for (const s of signs) {
    const tex = signTexture(s.t, s.c);
    const mat = new THREE.MeshStandardMaterial({
      map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.9, roughness: 0.5,
    });
    const panel = new THREE.Mesh(new THREE.BoxGeometry(0.25, 2.2, 5.2), mat);
    // Texture is on the +x/-x faces; rotate so text reads from the street.
    panel.position.set(s.side * (STREET.halfWidth - 0.1), s.y, s.z);
    panel.rotation.y = 0;
    scene.add(panel);
    // Boxes map the texture per-face; use a plane in front for clean text.
    const face = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 1.3), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
    face.position.set(s.side * (STREET.halfWidth - 0.26), s.y, s.z);
    face.rotation.y = -s.side * Math.PI / 2;
    scene.add(face);
    addSource(s.side * (STREET.halfWidth - 1.5), s.y - 0.5, s.z, s.c, 38, 7);
  }

  // ---- Gas lamps along the curb ----
  const lampGlow = new THREE.MeshBasicMaterial({ color: 0xffc27a, toneMapped: false });
  for (const side of [-1, 1]) {
    for (let z = -30; z <= 30; z += 12) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.16, 4.2, 10), darkMetal);
      post.position.set(side * (STREET.halfWidth - 0.4), 2.1, z + (side > 0 ? 3 : 0));
      bake('dark', post);
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.34, 16, 12), lampGlow);
      lamp.position.set(post.position.x, 4.4, post.position.z);
      bake('lampGlow', lamp);
    }
  }
  for (const [x, z] of [[-6, -26], [6, -8], [-6, 12], [6, 28]]) {
    addSource(x, 4.2, z, 0xffa860, 26, 5);
  }

  // ---- Steam vents in the road ----
  for (const [x, z] of [[-3.5, -10], [4, 2], [-4.5, 14], [3, -22], [0, 24]]) {
    const vent = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.65, 0.12, 20), darkMetal);
    vent.position.set(x, 0.06, z);
    bake('dark', vent);
    const grate = new THREE.Mesh(new THREE.CircleGeometry(0.42, 20), new THREE.MeshBasicMaterial({ color: 0xff7a22, toneMapped: false }));
    grate.rotation.x = -Math.PI / 2;
    grate.position.set(x, 0.13, z);
    bake('ventGlow', grate);
    ventPositions.push(new THREE.Vector3(x, 0.2, z));
  }

  // Overhead pipe arches crossing the street.
  for (const z of [-18, 0, 18]) {
    const arch = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, STREET.halfWidth * 2 + 1.5, 12), pipeMat);
    arch.rotation.z = Math.PI / 2;
    arch.position.set(0, 21, z); // high enough to stay above the camera
    bake('brass', arch);
  }

  // Build merged meshes from everything baked above.
  const bakedMats = {
    brass: pipeMat,
    dark: darkMetal,
    lampGlow,
    ventGlow: new THREE.MeshBasicMaterial({ color: 0xff7a22, toneMapped: false }),
  };
  for (const kind of Object.keys(baked)) {
    if (!baked[kind].length) continue;
    const merged = new THREE.Mesh(mergeGeometries(baked[kind]), bakedMats[kind]);
    merged.frustumCulled = false;
    scene.add(merged);
  }

  function update(dt, t, focus) {
    for (const g of gears) g.mesh.rotation.z += g.speed * dt;

    // The shadow box is small and follows the player.
    moon.target.position.set(focus.x, 0, focus.z);
    moon.position.set(focus.x - 14, 26, focus.z + 10);

    // Rank sources by distance to the player; the pool lights follow the closest.
    const ranked = sources
      .map((src) => ({ src, d: src.pos.distanceToSquared(focus) }))
      .sort((a, b) => a.d - b.d)
      .slice(0, POOL);
    const wanted = new Set(ranked.map((r) => r.src));
    for (const slot of pool) {
      if (slot.src && !wanted.has(slot.src)) slot.src = null;
    }
    for (const r of ranked) {
      if (pool.some((slot) => slot.src === r.src)) continue;
      const free = pool.find((slot) => !slot.src);
      if (free) { free.src = r.src; free.fade = 0; }
    }
    for (const slot of pool) {
      if (!slot.src) { slot.light.intensity = 0; continue; }
      slot.fade = Math.min(1, slot.fade + dt * 3);
      const src = slot.src;
      const n = 0.92 + 0.08 * Math.sin(t * 7 + src.phase) + 0.04 * Math.sin(t * 23 + src.phase * 3);
      slot.light.position.copy(src.pos);
      slot.light.color.copy(src.color);
      slot.light.intensity = src.base * n * slot.fade;
    }
  }

  return { update, ventPositions };
}
