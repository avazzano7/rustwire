import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { metalTextures, fabricBump } from '../render/textures.js';

const cache = {};
function metalMat(key, seed, tint, rust, metalness = 0.85) {
  if (!cache[key]) {
    const t = metalTextures(seed, tint, rust);
    cache[key] = new THREE.MeshStandardMaterial({
      map: t.map, roughnessMap: t.rough, bumpMap: t.bump, bumpScale: 0.6,
      metalness, roughness: 1, envMapIntensity: 2.2,
    });
  }
  return cache[key];
}
let fabric = null;
function clothMat(color) {
  fabric ||= fabricBump();
  return new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0, bumpMap: fabric, bumpScale: 0.8, envMapIntensity: 1.6 });
}

// Collapse each joint's static child meshes into one mesh per material (fewer draw calls).
function mergeJoint(group) {
  const buckets = new Map();
  for (const child of [...group.children]) {
    if (!child.isMesh) continue;
    child.updateMatrix();
    const flat = child.geometry.index ? child.geometry.toNonIndexed() : child.geometry.clone();
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', flat.attributes.position);
    g.setAttribute('normal', flat.attributes.normal);
    g.setAttribute('uv', flat.attributes.uv);
    g.applyMatrix4(child.matrix);
    if (!buckets.has(child.material)) buckets.set(child.material, []);
    buckets.get(child.material).push(g);
    group.remove(child);
    child.geometry.dispose();
  }
  for (const [material, geos] of buckets) {
    const merged = new THREE.Mesh(mergeGeometries(geos), material);
    merged.castShadow = true;
    group.add(merged);
  }
}

// Builds an articulated humanoid. Faces +z, feet at y=0, ~1.85m tall at scale 1.
// opts: { scale, hunch, armLen, armor, accent, clawArm, helmet, coat }
export function buildHumanoid(opts = {}) {
  const {
    scale = 1, hunch = 0, armLen = 1, armorTint = 0x4a4f58, armorRust = 0.2,
    clothColor = 0x15171b, accent = 0x35e0ff, clawArm = false, coat = true, seed = 50,
  } = opts;

  const armor = metalMat(`armor-${seed}`, seed, armorTint, armorRust).clone();
  const trim = metalMat(`trim-${seed}`, seed + 5, 0x8a6a38, 0.12, 0.9).clone();
  const cloth = clothMat(clothColor);
  const leather = clothMat(0x241a13);
  const glowMat = new THREE.MeshBasicMaterial({ color: accent, toneMapped: false });
  const ventMat = new THREE.MeshBasicMaterial({ color: 0xff7a22, toneMapped: false });
  const flashMats = [armor, trim, cloth, leather];
  const rb = (w, h, d, r = 0.02) => new RoundedBoxGeometry(w, h, d, 3, r);
  const mesh = (geo, mat, x = 0, y = 0, z = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    return m;
  };

  const root = new THREE.Group();
  const hips = new THREE.Group();
  const baseHipsY = 0.98;
  hips.position.y = baseHipsY;
  root.add(hips);
  hips.add(mesh(rb(0.38, 0.2, 0.25, 0.04), cloth, 0, 0, 0));
  hips.add(mesh(rb(0.4, 0.07, 0.27, 0.02), leather, 0, 0.08, 0));

  // Legs
  const legs = {};
  for (const side of [-1, 1]) {
    const thigh = new THREE.Group();
    thigh.position.set(side * 0.12, -0.06, 0);
    thigh.add(mesh(new THREE.CapsuleGeometry(0.085, 0.3, 4, 10), cloth, 0, -0.2, 0));
    thigh.add(mesh(rb(0.12, 0.18, 0.1, 0.03), armor, 0, -0.18, 0.07));
    const knee = new THREE.Group();
    knee.position.set(0, -0.43, 0);
    knee.add(mesh(new THREE.SphereGeometry(0.075, 10, 8), armor, 0, 0, 0.02));
    knee.add(mesh(new THREE.CapsuleGeometry(0.065, 0.3, 4, 10), cloth, 0, -0.2, 0));
    knee.add(mesh(rb(0.11, 0.26, 0.05, 0.02), armor, 0, -0.2, 0.065));
    knee.add(mesh(rb(0.14, 0.1, 0.3, 0.03), leather, 0, -0.43, 0.05));
    thigh.add(knee);
    hips.add(thigh);
    legs[side < 0 ? 'L' : 'R'] = { thigh, knee };
  }

  // Torso
  const spine = new THREE.Group();
  spine.position.y = 0.12;
  hips.add(spine);
  spine.add(mesh(rb(0.44, 0.52, 0.27, 0.06), cloth, 0, 0.3, 0));
  spine.add(mesh(rb(0.4, 0.3, 0.07, 0.04), armor, 0, 0.4, 0.15));
  spine.add(mesh(rb(0.3, 0.12, 0.06, 0.03), armor, 0, 0.2, 0.15));
  spine.add(mesh(new THREE.BoxGeometry(0.05, 0.05, 0.02), glowMat, 0, 0.42, 0.19));
  // Back-mounted boiler pack
  spine.add(mesh(rb(0.34, 0.4, 0.13, 0.03), armor, 0, 0.32, -0.2));
  for (const sx of [-0.1, 0.1]) {
    spine.add(mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.46, 10), trim, sx, 0.34, -0.3));
    spine.add(mesh(new THREE.SphereGeometry(0.035, 8, 6), ventMat, sx, 0.6, -0.3));
  }

  // Head
  const head = new THREE.Group();
  head.position.set(0, 0.64, 0.02);
  head.add(mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.1, 8), cloth, 0, 0.0, 0));
  const helm = mesh(new THREE.SphereGeometry(0.14, 16, 12), armor, 0, 0.14, 0);
  helm.scale.set(1, 1.08, 1.12);
  head.add(helm);
  head.add(mesh(rb(0.2, 0.05, 0.08, 0.02), glowMat, 0, 0.16, 0.125));
  head.add(mesh(new THREE.CylinderGeometry(0.045, 0.06, 0.1, 10), leather, 0, 0.06, 0.13));
  spine.add(head);

  // Arms
  const arms = {};
  for (const side of [-1, 1]) {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.29, 0.52, 0);
    shoulder.add(mesh(rb(0.17, 0.1, 0.2, 0.04), armor, side * 0.03, 0.05, 0));
    const ua = 0.22 * armLen;
    shoulder.add(mesh(new THREE.CapsuleGeometry(0.055, ua, 4, 8), cloth, 0, -ua * 0.8, 0));
    const elbow = new THREE.Group();
    elbow.position.set(0, -ua * 1.45, 0);
    elbow.add(mesh(new THREE.SphereGeometry(0.055, 8, 6), armor, 0, 0, 0));
    const fa = 0.22 * armLen;
    elbow.add(mesh(new THREE.CapsuleGeometry(0.048, fa, 4, 8), cloth, 0, -fa * 0.7, 0));
    const isPiston = side > 0;
    if (isPiston && !clawArm) {
      elbow.add(mesh(new THREE.CylinderGeometry(0.075, 0.085, 0.24, 12), trim, 0, -fa * 0.75, 0));
      elbow.add(mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.3, 6), armor, 0.075, -fa * 0.6, 0.03));
    } else if (!clawArm) {
      elbow.add(mesh(rb(0.09, 0.2, 0.09, 0.02), armor, 0, -fa * 0.7, 0));
    }
    let hand;
    if (clawArm && isPiston) {
      hand = new THREE.Group();
      hand.add(mesh(rb(0.18, 0.2, 0.18, 0.03), armor, 0, 0, 0));
      for (const cx of [-0.06, 0, 0.06]) {
        const claw = mesh(new THREE.ConeGeometry(0.025, 0.2, 6), trim, cx, -0.16, 0);
        hand.add(claw);
      }
    } else {
      hand = mesh(rb(0.09, 0.1, 0.11, 0.025), leather, 0, 0, 0);
    }
    hand.position.set(0, -fa * 1.3, 0);
    elbow.add(hand);
    shoulder.add(elbow);
    spine.add(shoulder);
    arms[side < 0 ? 'L' : 'R'] = { shoulder, elbow, hand };
  }

  // Long coat tails that sway
  const tails = [];
  if (coat) {
    for (const [z, w, len] of [[0.13, 0.34, 0.55], [-0.13, 0.4, 0.65]]) {
      const pivot = new THREE.Group();
      pivot.position.set(0, -0.08, z);
      pivot.add(mesh(new THREE.BoxGeometry(w, len, 0.025), cloth, 0, -len / 2, 0));
      hips.add(pivot);
      tails.push({ pivot, back: z < 0 });
    }
  }

  // Merge static parts per joint.
  const joints = [hips, spine, head];
  for (const l of Object.values(legs)) joints.push(l.thigh, l.knee);
  for (const a of Object.values(arms)) joints.push(a.shoulder, a.elbow);
  for (const t of tails) joints.push(t.pivot);
  for (const j of joints) mergeJoint(j);

  root.scale.setScalar(scale);
  spine.rotation.x = hunch;

  const rig = {
    root, hips, spine, head, legs, arms, tails, flashMats, glowMat, armor,
    baseHipsY, hunch, scale,
    cur: new Map(), // smoothed joint rotations
  };
  return rig;
}

// Drive the rig from a state description. dt smooths transitions.
// s: { phase, speed(0..1), time, lean, dash(0..1), punch:{k,side,fin}|null, windup(0..1), lunge(0..1), stagger(0..1), hurt(0..1) }
export function poseHumanoid(rig, s, dt) {
  const sp = s.speed;
  const sw = Math.sin(s.phase);
  const cs = Math.cos(s.phase);
  const dash = s.dash || 0;
  const windup = s.windup || 0;
  const lunge = s.lunge || 0;
  const stagger = s.stagger || 0;
  const hurt = s.hurt || 0;
  const breath = Math.sin(s.time * 1.8) * 0.012;

  const T = {}; // targets
  const set = (obj, key, x, y = 0, z = 0) => { T[key] = { obj, x, y, z }; };

  // Stance: combat guard.
  const guardSh = -0.38;
  const guardEl = -1.15;
  let spineX = rig.hunch + 0.06 + 0.1 * sp + (s.lean || 0) + 0.5 * dash + 0.55 * lunge - 0.5 * stagger - 0.35 * hurt;
  let spineY = sw * 0.1 * sp;
  let headX = -0.06 - rig.hunch * 0.6 + 0.2 * stagger;

  let shL = guardSh + sw * 0.28 * sp;
  let shR = guardSh - sw * 0.28 * sp;
  let elL = guardEl, elR = guardEl;
  let thL = -sw * 0.85 * sp;
  let thR = sw * 0.85 * sp;
  let knL = 0.1 + Math.max(0, cs) * sp;
  let knR = 0.1 + Math.max(0, -cs) * sp;

  // Dash: arms swept back, long stride.
  shL = THREE.MathUtils.lerp(shL, 0.9, dash);
  shR = THREE.MathUtils.lerp(shR, 0.9, dash);
  elL = THREE.MathUtils.lerp(elL, -0.3, dash);
  elR = THREE.MathUtils.lerp(elR, -0.3, dash);
  thL = THREE.MathUtils.lerp(thL, -0.95, dash);
  thR = THREE.MathUtils.lerp(thR, 0.55, dash);
  knL = THREE.MathUtils.lerp(knL, 0.3, dash);
  knR = THREE.MathUtils.lerp(knR, 1.0, dash);

  // Enemy telegraph + lunge.
  shR = THREE.MathUtils.lerp(shR, 1.3, windup);
  elR = THREE.MathUtils.lerp(elR, -0.5, windup);
  shL = THREE.MathUtils.lerp(shL, 0.3, windup);
  shL = THREE.MathUtils.lerp(shL, -1.4, lunge);
  shR = THREE.MathUtils.lerp(shR, -1.5, lunge);
  elL = THREE.MathUtils.lerp(elL, -0.2, lunge);
  elR = THREE.MathUtils.lerp(elR, -0.15, lunge);
  thL = THREE.MathUtils.lerp(thL, -0.8, lunge);
  thR = THREE.MathUtils.lerp(thR, 0.5, lunge);

  // Player punch.
  if (s.punch) {
    const { k, side, fin } = s.punch;
    const R = side === 'R';
    const sign = R ? 1 : -1;
    let sh; let el; let tw; let ln;
    if (k < 0.28) {
      const u = easeOut(k / 0.28);
      sh = THREE.MathUtils.lerp(guardSh, 0.55, u);
      el = THREE.MathUtils.lerp(guardEl, -1.6, u);
      tw = 0.45 * u;
      ln = 0;
    } else if (k < 0.62) {
      const u = easeOut((k - 0.28) / 0.34);
      sh = THREE.MathUtils.lerp(0.55, -1.5, u);
      el = THREE.MathUtils.lerp(-1.6, -0.12, u);
      tw = THREE.MathUtils.lerp(0.45, -0.55, u);
      ln = 0.22 * u;
    } else {
      const u = (k - 0.62) / 0.38;
      sh = THREE.MathUtils.lerp(-1.5, guardSh, u);
      el = THREE.MathUtils.lerp(-0.12, guardEl, u);
      tw = THREE.MathUtils.lerp(-0.55, 0, u);
      ln = 0.22 * (1 - u);
    }
    const fx = fin ? 1.35 : 1;
    spineX += ln * fx;
    spineY = tw * sign * fx;
    if (R) { shR = sh; elR = el; shL = guardSh + 0.15; } else { shL = sh; elL = el; shR = guardSh + 0.15; }
    // Planted stance during a punch.
    thL = -0.35; thR = 0.3; knL = 0.35; knR = 0.3;
    headX = -0.1;
  }

  set(rig.hips, 'hips', 0, 0, 0);
  set(rig.spine, 'spine', spineX + breath, spineY, 0);
  set(rig.head, 'head', headX, -spineY * 0.6, 0);
  set(rig.arms.L.shoulder, 'shL', shL, 0, 0.08);
  set(rig.arms.R.shoulder, 'shR', shR, 0, -0.08);
  set(rig.arms.L.elbow, 'elL', elL, 0, 0);
  set(rig.arms.R.elbow, 'elR', elR, 0, 0);
  set(rig.legs.L.thigh, 'thL', thL, 0, 0.03);
  set(rig.legs.R.thigh, 'thR', thR, 0, -0.03);
  set(rig.legs.L.knee, 'knL', knL, 0, 0);
  set(rig.legs.R.knee, 'knR', knR, 0, 0);
  for (let i = 0; i < rig.tails.length; i++) {
    const tl = rig.tails[i];
    const sway = (tl.back ? 0.25 : -0.2) * sp + (tl.back ? 0.5 : -0.1) * dash + Math.sin(s.time * 2 + i) * 0.03;
    set(tl.pivot, `tail${i}`, sway, 0, 0);
  }

  // Smooth every joint toward its target.
  const k = 1 - Math.exp(-dt * (s.punch ? 40 : 18));
  for (const key of Object.keys(T)) {
    const { obj, x, y, z } = T[key];
    let c = rig.cur.get(key);
    if (!c) { c = { x, y, z }; rig.cur.set(key, c); }
    c.x += (x - c.x) * k;
    c.y += (y - c.y) * k;
    c.z += (z - c.z) * k;
    obj.rotation.set(c.x, c.y, c.z);
  }

  // Hips bob and slight sink on landings.
  rig.hips.position.y = rig.baseHipsY - Math.abs(cs) * 0.045 * sp - 0.05 * dash - 0.06 * lunge;
}

function easeOut(t) {
  return 1 - (1 - t) * (1 - t);
}
