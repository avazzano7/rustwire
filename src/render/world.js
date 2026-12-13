import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  asphaltTextures, metalTextures, concreteTextures, facadeTextures, FACADE_TILE,
  signTexture, softDot, roadLineTexture, shaftFadeTexture, rng,
} from './textures.js';

export const STREET = { halfWidth: 7, halfLength: 34 };

const NEON = ['#ff3d7a', '#33d6ff', '#ffa83a', '#9a6bff'];

export function buildWorld(scene) {
  const rand = rng(1337);
  const ventPositions = [];

  scene.background = new THREE.Color(0x07090e);
  scene.fog = new THREE.FogExp2(0x0b1018, 0.03);

  // ---- Materials (shared, textured) ----
  const asphalt = asphaltTextures();
  asphalt.map.repeat.set(5, 7);
  asphalt.rough.repeat.copy(asphalt.map.repeat);
  asphalt.bump.repeat.copy(asphalt.map.repeat);
  asphalt.metal.repeat.copy(asphalt.map.repeat);
  const groundMat = new THREE.MeshStandardMaterial({
    map: asphalt.map, roughnessMap: asphalt.rough, roughness: 1, metalnessMap: asphalt.metal, metalness: 1,
    bumpMap: asphalt.bump, bumpScale: 1.4, envMapIntensity: 3.0,
  });

  const steel = metalTextures(31, 0x6a7078, 0.3);
  const steelMat = new THREE.MeshStandardMaterial({
    map: steel.map, roughnessMap: steel.rough, bumpMap: steel.bump, bumpScale: 0.8,
    metalness: 0.85, roughness: 1, envMapIntensity: 1.0,
  });
  const brass = metalTextures(32, 0x8a6a38, 0.15);
  const brassMat = new THREE.MeshStandardMaterial({
    map: brass.map, roughnessMap: brass.rough, bumpMap: brass.bump, bumpScale: 0.6,
    metalness: 0.9, roughness: 1, envMapIntensity: 1.0,
  });
  const concrete = concreteTextures(40);
  concrete.map.repeat.set(2, 2);
  concrete.bump.repeat.set(2, 2);
  const concreteMat = new THREE.MeshStandardMaterial({
    map: concrete.map, bumpMap: concrete.bump, bumpScale: 1.0, roughness: 0.92, metalness: 0,
  });
  const rustPaint = metalTextures(33, 0x3f4a45, 0.38);
  const paintMat = new THREE.MeshStandardMaterial({
    map: rustPaint.map, roughnessMap: rustPaint.rough, bumpMap: rustPaint.bump, bumpScale: 0.7,
    metalness: 0.5, roughness: 1,
  });
  const lampGlowMat = new THREE.MeshBasicMaterial({ color: 0xffc27a, toneMapped: false });
  const ventGlowMat = new THREE.MeshBasicMaterial({ color: 0xff7a22, toneMapped: false });
  const cableMat = new THREE.MeshStandardMaterial({ color: 0x0c0d0f, roughness: 0.6, metalness: 0.2 });
  const shaftMat = new THREE.MeshBasicMaterial({
    color: 0xffb870, alphaMap: shaftFadeTexture(), transparent: true, opacity: 0.075,
    blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
  });

  // Static decoration is baked into a few merged meshes (few draw calls).
  const baked = { steel: [], brass: [], concrete: [], paint: [], lampGlow: [], ventGlow: [], cable: [], shaft: [] };
  const mats = { steel: steelMat, brass: brassMat, concrete: concreteMat, paint: paintMat, lampGlow: lampGlowMat, ventGlow: ventGlowMat, cable: cableMat, shaft: shaftMat };
  const bake = (kind, mesh) => {
    mesh.updateMatrix();
    baked[kind].push(mesh.geometry.clone().applyMatrix4(mesh.matrix));
  };
  const box = (kind, w, h, d, x, y, z, ry = 0) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d));
    m.position.set(x, y, z);
    m.rotation.y = ry;
    bake(kind, m);
  };
  const cyl = (kind, rt, rb, h, x, y, z, seg = 12) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg));
    m.position.set(x, y, z);
    bake(kind, m);
  };

  // Lights: many "sources" exist, but only a few real lights are used,
  // moved to whichever sources are nearest the player each frame.
  const sources = [];
  const glowTex = softDot();
  const addSource = (x, y, z, color, intensity, glowSize, glowOpacity = 0.35) => {
    const c = new THREE.Color(color);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTex, color: c, transparent: true, opacity: glowOpacity,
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
    const l = new THREE.PointLight(0xffffff, 0, 20, 1.6);
    scene.add(l);
    pool.push({ light: l, src: null, fade: 0 });
  }

  // ---- Sky light ----
  scene.add(new THREE.HemisphereLight(0x33426a, 0x0e0e12, 0.7));
  const moon = new THREE.DirectionalLight(0x8aa0d0, 0.55);
  moon.position.set(-14, 26, 10);
  moon.castShadow = true;
  moon.shadow.mapSize.set(1024, 1024);
  Object.assign(moon.shadow.camera, { left: -13, right: 13, top: 13, bottom: -13, near: 1, far: 60 });
  moon.shadow.bias = -0.0005;
  moon.shadow.normalBias = 0.04;
  scene.add(moon);
  scene.add(moon.target);

  // ---- Ground ----
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(STREET.halfWidth * 2 + 40, STREET.halfLength * 2 + 40),
    groundMat
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  // Road markings
  const lineTex = roadLineTexture();
  lineTex.repeat.set(1, 16);
  const lineMat = new THREE.MeshBasicMaterial({
    map: lineTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, opacity: 0.55,
  });
  for (const x of [-0.25, 0.25]) {
    const line = new THREE.Mesh(new THREE.PlaneGeometry(0.28, STREET.halfLength * 2 + 10), lineMat);
    line.rotation.x = -Math.PI / 2;
    line.position.set(x, 0.01, 0);
    scene.add(line);
  }

  // Sidewalks and curbs
  for (const side of [-1, 1]) {
    box('concrete', 2.4, 0.16, STREET.halfLength * 2 + 20, side * (STREET.halfWidth - 0.2 + 0.4), 0.08, 0);
    box('concrete', 0.22, 0.24, STREET.halfLength * 2 + 20, side * (STREET.halfWidth - 1.5), 0.12, 0);
  }

  // ---- Buildings ----
  const palettes = [
    { wall: [46, 44, 42], lit: ['#ffcf8a', '#ffb866', '#fff0cf', '#8fd8ff'] },
    { wall: [38, 41, 46], lit: ['#ffd9a0', '#8fd8ff', '#ffe9c8', '#ff9fc0'] },
    { wall: [50, 42, 38], lit: ['#ffc070', '#ffd9a0', '#fff0cf', '#a8e4ff'] },
  ];
  const facades = palettes.map((p, i) => facadeTextures(100 + i, p.wall, p.lit));
  const tile = FACADE_TILE;

  for (const side of [-1, 1]) {
    let z = -STREET.halfLength - 10;
    while (z < STREET.halfLength + 10) {
      const w = 7 + rand() * 4; // along the street
      const rows = 5 + Math.floor(rand() * 7);
      const h = rows * 3.2;
      const d = 8 + rand() * 3;
      const f = facades[Math.floor(rand() * facades.length)];
      const repX = Math.max(1, Math.round(w / tile.w));
      const repY = h / tile.h;
      const maps = {};
      for (const k of ['map', 'emissive', 'rough', 'bump']) {
        maps[k] = f[k].clone();
        maps[k].repeat.set(repX, repY);
        maps[k].needsUpdate = true;
      }
      const mat = new THREE.MeshStandardMaterial({
        map: maps.map, emissiveMap: maps.emissive, emissive: 0xffffff, emissiveIntensity: 1.1,
        roughnessMap: maps.rough, roughness: 1, bumpMap: maps.bump, bumpScale: 1.6,
        metalness: 0.05, envMapIntensity: 0.9,
      });
      const b = new THREE.Mesh(new THREE.BoxGeometry(d, h, w), mat);
      const faceX = side * (STREET.halfWidth + 0.6);
      b.position.set(faceX + side * d / 2, h / 2, z + w / 2);
      scene.add(b);

      // Floor ledges and a cornice on the street face.
      const ledgeX = faceX - side * 0.08;
      for (let r = 1; r < rows; r += 2) box('concrete', 0.34, 0.16, w + 0.1, ledgeX, r * 3.2, z + w / 2);
      box('concrete', 0.7, 0.45, w + 0.2, faceX - side * 0.2, h, z + w / 2);
      // Roof parapet and gear
      box('concrete', d, 0.8, 0.3, b.position.x, h + 0.4, z + 0.15);
      box('concrete', d, 0.8, 0.3, b.position.x, h + 0.4, z + w - 0.15);
      if (rand() < 0.7) cyl('steel', 0.45, 0.55, 3.5 + rand() * 3, b.position.x + (rand() - 0.5) * 2, h + 2.2, z + w * rand());
      if (rand() < 0.5) box('steel', 2.6, 1.6, 2.2, b.position.x + (rand() - 0.5) * 3, h + 1.5, z + w / 2);

      // Street-level: ground-floor awning + vertical pipe run + wall AC units.
      if (rand() < 0.65) {
        box('paint', 1.4, 0.12, Math.min(w - 1, 4.5), faceX - side * 0.7, 3.4, z + w / 2);
      }
      const pipeX = faceX - side * 0.18;
      for (let k = 0; k < 2; k++) {
        const pz = z + 0.9 + k * (w - 1.8);
        cyl('brass', 0.15, 0.15, h, pipeX, h / 2, pz);
        for (let j = 1; j < 6; j++) {
          const ring = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.045, 8, 16));
          ring.rotation.x = Math.PI / 2;
          ring.position.set(pipeX, (h / 6) * j, pz);
          bake('brass', ring);
        }
      }
      for (let k = 0; k < 3; k++) {
        if (rand() < 0.5) box('steel', 0.7, 0.55, 0.9, faceX - side * 0.4, 4 + rand() * (h - 6), z + 1 + rand() * (w - 2));
      }
      z += w + 0.2;
    }
  }

  // ---- Street dressing ----
  // Dumpsters, crates, barrels, barriers, hydrants.
  const dumpster = (x, z, ry) => {
    box('paint', 2.3, 1.2, 1.2, x, 0.7, z, ry);
    box('steel', 2.4, 0.12, 1.3, x, 1.34, z, ry);
  };
  dumpster(-5.6, -12, 0.05);
  dumpster(5.7, 6, -0.04);
  dumpster(-5.7, 21, 0.08);
  for (const [x, z] of [[5.6, -20], [-5.4, 3], [5.3, 17], [-5.5, -26], [5.6, 27]]) {
    box('paint', 0.9, 0.9, 0.9, x, 0.6, z, rand());
    if (rand() < 0.6) box('paint', 0.8, 0.8, 0.8, x + 0.1, 1.45, z + 0.05, rand());
  }
  for (const [x, z] of [[-6.1, -4], [-6.0, -3.2], [6.1, -9], [6.0, 11], [-6.0, 9.5], [6.1, 23]]) {
    cyl('paint', 0.34, 0.34, 0.95, x, 0.62, z, 14);
  }
  for (const [x, z, ry] of [[-3.2, -29, 0.2], [3.4, -31, -0.25], [-2.6, 30, 0.1], [2.8, 31, -0.15]]) {
    box('concrete', 2.4, 0.8, 0.5, x, 0.4, z, ry);
  }
  for (const [x, z] of [[5.9, -7], [-5.9, 14]]) {
    cyl('paint', 0.16, 0.2, 0.75, x, 0.5, z, 10);
    cyl('paint', 0.19, 0.19, 0.12, x, 0.92, z, 10);
  }
  // Two derelict cars at the curb: body, cabin, wheels.
  const car = (x, z, ry) => {
    const g = new THREE.Group();
    const parts = [
      [paintMat, new THREE.BoxGeometry(1.8, 0.6, 4.2), 0, 0.62, 0],
      [paintMat, new THREE.BoxGeometry(1.6, 0.55, 2.2), 0, 1.15, -0.2],
    ];
    for (const [, geo, px, py, pz] of parts) {
      const m = new THREE.Mesh(geo);
      m.position.set(px, py, pz);
      g.add(m);
    }
    g.position.set(x, 0, z);
    g.rotation.y = ry;
    g.updateMatrixWorld(true);
    g.children.forEach((c) => {
      c.updateMatrix();
      baked.paint.push(c.geometry.clone().applyMatrix4(c.matrixWorld));
    });
    for (const [wx, wz] of [[-0.95, 1.3], [0.95, 1.3], [-0.95, -1.3], [0.95, -1.3]]) {
      const w = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.26, 16));
      w.rotation.z = Math.PI / 2;
      w.position.set(wx, 0.34, wz);
      const wg = new THREE.Group();
      wg.add(w);
      wg.position.set(x, 0, z);
      wg.rotation.y = ry;
      wg.updateMatrixWorld(true);
      baked.steel.push(w.geometry.clone().applyMatrix4(w.matrixWorld));
    }
  };
  car(-5.1, -17, 0.06);
  car(5.2, -1, -0.05);

  // Overhead cables sagging across the street.
  const cableY = [9.5, 11.5, 8.2, 12.5, 10.2, 9.0];
  const cableZ = [-26, -14, -3, 8, 19, 28];
  cableZ.forEach((cz, i) => {
    for (let k = 0; k < 2; k++) {
      const dz = (k - 0.5) * 0.6;
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-STREET.halfWidth - 0.7, cableY[i], cz + dz),
        new THREE.Vector3(-STREET.halfWidth / 2, cableY[i] - 0.9, cz + dz),
        new THREE.Vector3(0, cableY[i] - 1.3, cz + dz),
        new THREE.Vector3(STREET.halfWidth / 2, cableY[i] - 0.9, cz + dz),
        new THREE.Vector3(STREET.halfWidth + 0.7, cableY[i], cz + dz),
      ]);
      baked.cable.push(new THREE.TubeGeometry(curve, 24, 0.035, 5, false));
    }
  });

  // ---- Street lamps (sodium) with light shafts ----
  for (const side of [-1, 1]) {
    for (let z = -30; z <= 30; z += 12) {
      const lz = z + (side > 0 ? 6 : 0);
      const lx = side * (STREET.halfWidth - 1.2);
      cyl('steel', 0.09, 0.14, 6.2, lx, 3.1, lz, 10);
      box('steel', 1.3, 0.1, 0.1, lx - side * 0.6, 6.15, lz);
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.16, 0.3));
      head.position.set(lx - side * 1.2, 6.08, lz);
      bake('steel', head);
      const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.05, 0.22));
      bulb.position.set(lx - side * 1.2, 5.98, lz);
      bake('lampGlow', bulb);
      const cone = new THREE.Mesh(new THREE.ConeGeometry(2.4, 6, 20, 1, true));
      cone.position.set(lx - side * 1.2, 3.0, lz);
      bake('shaft', cone);
      addSource(lx - side * 1.2, 5.8, lz, 0xffa860, 42, 4.5, 0.3);
    }
  }

  // ---- Neon signs (muted, framed) ----
  const signs = [
    { t: 'NOODLE', c: NEON[0], side: -1, z: -14, y: 5.2 },
    { t: 'VOLT', c: NEON[1], side: 1, z: -4, y: 6.2 },
    { t: 'HOTEL', c: NEON[2], side: -1, z: 6, y: 5.6 },
    { t: 'CLINIC', c: NEON[3], side: 1, z: 15, y: 5.4 },
    { t: 'ARCADE', c: NEON[1], side: -1, z: 22, y: 6.0 },
    { t: 'BAR', c: NEON[0], side: 1, z: -22, y: 5.0 },
  ];
  for (const s of signs) {
    const tex = signTexture(s.t, s.c);
    const face = new THREE.Mesh(
      new THREE.PlaneGeometry(3.4, 1.06),
      new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, color: new THREE.Color(1.15, 1.15, 1.15) })
    );
    const x = s.side * (STREET.halfWidth - 0.28);
    face.position.set(x, s.y, s.z);
    face.rotation.y = -s.side * Math.PI / 2;
    scene.add(face);
    box('steel', 0.22, 1.2, 3.6, s.side * (STREET.halfWidth - 0.12), s.y, s.z);
    addSource(s.side * (STREET.halfWidth - 1.4), s.y - 0.3, s.z, s.c, 34, 5, 0.3);
  }

  // ---- Steam vents / manholes ----
  for (const [x, z] of [[-3.5, -10], [4, 2], [-4.5, 14], [3, -22], [0, 24]]) {
    cyl('steel', 0.62, 0.66, 0.06, x, 0.03, z, 24);
    const grate = new THREE.Mesh(new THREE.CircleGeometry(0.42, 20));
    grate.rotation.x = -Math.PI / 2;
    grate.position.set(x, 0.075, z);
    bake('ventGlow', grate);
    ventPositions.push(new THREE.Vector3(x, 0.2, z));
  }

  // Build merged meshes from everything baked above.
  for (const kind of Object.keys(baked)) {
    if (!baked[kind].length) continue;
    // Merging needs matching attributes and all-indexed or all-flat geometry.
    const geos = baked[kind].map((g) => {
      const flat = g.index ? g.toNonIndexed() : g;
      const clean = new THREE.BufferGeometry();
      clean.setAttribute('position', flat.attributes.position);
      clean.setAttribute('normal', flat.attributes.normal);
      clean.setAttribute('uv', flat.attributes.uv);
      return clean;
    });
    const merged = new THREE.Mesh(mergeGeometries(geos), mats[kind]);
    merged.frustumCulled = false;
    merged.receiveShadow = kind !== 'shaft' && kind !== 'lampGlow';
    if (kind === 'shaft') merged.renderOrder = 2;
    scene.add(merged);
  }

  function update(dt, t, focus) {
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
      const n = 0.94 + 0.06 * Math.sin(t * 7 + src.phase) + 0.03 * Math.sin(t * 23 + src.phase * 3);
      slot.light.position.copy(src.pos);
      slot.light.color.copy(src.color);
      slot.light.intensity = src.base * n * slot.fade;
    }
  }

  return { update, ventPositions };
}
