import * as THREE from 'three';
import { STREET } from '../render/world.js';

const MAX_SPEED = 7.2;
const ACCEL = 60;
const FRICTION = 14;

const DASH_TIME = 0.17;
const DASH_SPEED = 25;
const DASH_COOLDOWN = 0.65;
const PUNCH_WINDUP = 0.07;
const PUNCH_ACTIVE = 0.11;
const PUNCH_RECOVER = 0.16;
const PUNCH_RANGE = 2.7;
const PUNCH_ARC = Math.cos((70 * Math.PI) / 180);
const PUNCH_DAMAGE = 12;

// Placeholder hero: steel body, brass plates, glowing core and steam pack.
export class Player {
  constructor(scene) {
    this.group = new THREE.Group();
    this.velocity = new THREE.Vector3();
    this.facing = 0;
    this.walkT = 0;

    this.maxHp = 100;
    this.hp = 100;
    this.invuln = 0;
    this.state = 'idle'; // idle | dash | punch
    this.stateT = 0;
    this.dashCd = 0;
    this.dashDir = new THREE.Vector3(0, 0, 1);
    this.punchDir = new THREE.Vector3(0, 0, 1);
    this.punchHit = false;
    this.comboIdx = 0;
    this.lastPunchAt = -10;

    const steel = new THREE.MeshStandardMaterial({ color: 0x3a3f48, roughness: 0.4, metalness: 0.95 });
    const brass = new THREE.MeshStandardMaterial({ color: 0xb5833a, roughness: 0.3, metalness: 1 });
    const glowCyan = new THREE.MeshBasicMaterial({ color: 0x35e0ff, toneMapped: false });
    const glowOrange = new THREE.MeshBasicMaterial({ color: 0xff8a3d, toneMapped: false });

    this.body = new THREE.Group();
    this.group.add(this.body);

    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.42, 0.7, 6, 14), steel);
    torso.position.y = 1.05;
    this.body.add(torso);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.3, 18, 14), steel);
    head.position.y = 1.9;
    this.body.add(head);
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.1, 0.2), glowCyan);
    visor.position.set(0, 1.92, 0.22);
    this.body.add(visor);

    for (const s of [-1, 1]) {
      const plate = new THREE.Mesh(new THREE.SphereGeometry(0.28, 14, 10, 0, Math.PI), brass);
      plate.position.set(s * 0.52, 1.5, 0);
      plate.rotation.y = s > 0 ? Math.PI / 2 : -Math.PI / 2;
      this.body.add(plate);
      const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.13, 0.55, 4, 10), steel);
      arm.position.set(s * 0.6, 1.05, 0.1);
      this.body.add(arm);
    }
    // Steam-piston fist on the right arm.
    const fist = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.34, 0.38), brass);
    fist.position.set(0.6, 0.6, 0.2);
    this.body.add(fist);
    this.fist = fist;
    this.fistRest = fist.position.clone();

    const core = new THREE.Mesh(new THREE.SphereGeometry(0.14, 14, 12), glowCyan);
    core.position.set(0, 1.2, 0.4);
    this.body.add(core);

    const pack = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.9, 14), brass);
    pack.position.set(0, 1.25, -0.5);
    this.body.add(pack);
    const vent = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), glowOrange);
    vent.position.set(0, 1.75, -0.5);
    this.body.add(vent);

    for (const s of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.16, 0.5, 4, 10), steel);
      leg.position.set(s * 0.22, 0.4, 0);
      this.body.add(leg);
      leg.userData.side = s;
      (this.legs ||= []).push(leg);
    }

    this.body.traverse((o) => {
      if (o.isMesh) o.castShadow = true;
    });

    this.light = new THREE.PointLight(0x35e0ff, 14, 9, 1.8);
    this.light.position.set(0, 1.4, 0.8);
    this.group.add(this.light);

    scene.add(this.group);
  }

  get position() {
    return this.group.position;
  }

  // cmd: { axis, dash, punch, aim } -- aim is a world-space ground point or null.
  update(dt, cmd, fx, enemies, now) {
    this.dashCd = Math.max(0, this.dashCd - dt);
    this.invuln = Math.max(0, this.invuln - dt);
    this.stateT -= dt;

    const axis = cmd.axis;
    const wish = new THREE.Vector3(axis.x, 0, -axis.y);

    // ---- Start actions ----
    if (this.state === 'idle') {
      if (cmd.dash && this.dashCd <= 0) {
        this.state = 'dash';
        this.stateT = DASH_TIME;
        this.dashCd = DASH_COOLDOWN;
        this.invuln = Math.max(this.invuln, DASH_TIME + 0.06);
        if (wish.lengthSq() > 0) this.dashDir.copy(wish).normalize();
        else this.dashDir.set(Math.sin(this.facing), 0, Math.cos(this.facing));
        fx.burst(new THREE.Vector3(this.position.x, 0.5, this.position.z), 0x35e0ff, 14, 5, 1.5);
        fx.ring(this.position, 0x35e0ff, 1.8, 0.22);
      } else if (cmd.punch) {
        this.startPunch(cmd.aim, now);
      }
    } else if (this.state === 'dash' && cmd.punch && this.stateT < DASH_TIME * 0.6) {
      // Dash-cancel into a punch for snappy combos.
      this.startPunch(cmd.aim, now);
    }

    // ---- State motion ----
    if (this.state === 'dash') {
      this.velocity.copy(this.dashDir).multiplyScalar(DASH_SPEED);
      fx.burst(new THREE.Vector3(this.position.x, 0.8, this.position.z), 0x35e0ff, 3, 1.5, 0.5);
      if (this.stateT <= 0) {
        this.state = 'idle';
        this.velocity.multiplyScalar(0.3);
      }
    } else if (this.state === 'punch') {
      const elapsed = this.punchTotal - this.stateT;
      // Lunge forward during windup/active.
      if (elapsed < PUNCH_WINDUP + PUNCH_ACTIVE) {
        this.velocity.copy(this.punchDir).multiplyScalar(9);
      } else {
        this.velocity.multiplyScalar(Math.exp(-dt * 18));
      }
      if (!this.punchHit && elapsed >= PUNCH_WINDUP) {
        this.punchHit = true;
        this.resolvePunch(fx, enemies);
      }
      // Fist thrust animation.
      const k = THREE.MathUtils.clamp((elapsed - PUNCH_WINDUP * 0.3) / (PUNCH_ACTIVE + 0.04), 0, 1);
      const thrust = Math.sin(k * Math.PI);
      this.fist.position.set(this.fistRest.x * (1 - thrust * 0.7), this.fistRest.y + thrust * 0.55, this.fistRest.z + thrust * 1.5);
      this.fist.scale.setScalar(1 + thrust * 0.5);
      if (this.stateT <= 0) {
        this.state = 'idle';
        this.fist.position.copy(this.fistRest);
        this.fist.scale.setScalar(1);
      }
    } else {
      if (wish.lengthSq() > 0) {
        this.velocity.addScaledVector(wish, ACCEL * dt);
      } else {
        const drop = Math.min(this.velocity.length(), FRICTION * dt);
        if (drop > 0) this.velocity.addScaledVector(this.velocity.clone().normalize(), -drop);
      }
      if (this.velocity.length() > MAX_SPEED) this.velocity.setLength(MAX_SPEED);
    }

    const p = this.group.position;
    p.addScaledVector(this.velocity, dt);
    p.x = THREE.MathUtils.clamp(p.x, -STREET.halfWidth + 0.8, STREET.halfWidth - 0.8);
    p.z = THREE.MathUtils.clamp(p.z, -STREET.halfLength + 2, STREET.halfLength - 2);

    const speed = this.velocity.length();
    if (this.state === 'punch') {
      this.facing = Math.atan2(this.punchDir.x, this.punchDir.z);
    } else if (this.state === 'dash') {
      this.facing = Math.atan2(this.dashDir.x, this.dashDir.z);
    } else if (speed > 0.5) {
      const target = Math.atan2(this.velocity.x, this.velocity.z);
      let diff = target - this.facing;
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      this.facing += diff * Math.min(1, dt * 14);
    }
    this.group.rotation.y = this.facing;

    // Walk bob and leg swing scale with speed.
    this.walkT += dt * speed * 1.6;
    const s = Math.min(1, speed / MAX_SPEED);
    this.body.position.y = Math.abs(Math.sin(this.walkT)) * 0.08 * s;
    for (const leg of this.legs) {
      leg.rotation.x = Math.sin(this.walkT + (leg.userData.side > 0 ? 0 : Math.PI)) * 0.7 * s;
    }
    this.body.rotation.x = this.state === 'dash' ? 0.5 : this.state === 'punch' ? 0.25 : 0.12 * s;

    // Blink while invulnerable after a hit (not during a dash, which has its own look).
    const blink = this.invuln > 0 && this.state !== 'dash' && Math.floor(this.invuln * 24) % 2 === 0;
    this.body.visible = !blink;
  }

  startPunch(aim, now) {
    this.state = 'punch';
    this.punchTotal = PUNCH_WINDUP + PUNCH_ACTIVE + PUNCH_RECOVER;
    this.stateT = this.punchTotal;
    this.punchHit = false;
    this.comboIdx = now - this.lastPunchAt < 0.6 ? (this.comboIdx + 1) % 3 : 0;
    this.lastPunchAt = now;
    let d;
    if (aim) {
      d = new THREE.Vector3(aim.x - this.position.x, 0, aim.z - this.position.z);
    } else {
      d = new THREE.Vector3(Math.sin(this.facing), 0, Math.cos(this.facing));
    }
    if (d.lengthSq() < 0.01) d.set(Math.sin(this.facing), 0, Math.cos(this.facing));
    this.punchDir.copy(d.normalize());
    // Cancel any dash momentum.
    this.velocity.set(0, 0, 0);
  }

  resolvePunch(fx, enemies) {
    const finisher = this.comboIdx === 2;
    const origin = this.position;
    let hitAny = false;
    let killed = false;
    for (const e of enemies) {
      if (!e.alive) continue;
      const to = new THREE.Vector3().subVectors(e.position, origin);
      to.y = 0;
      const d = to.length();
      if (d > PUNCH_RANGE + e.radius) continue;
      if (d > 0.3 && to.clone().divideScalar(d).dot(this.punchDir) < PUNCH_ARC) continue;
      hitAny = true;
      const dmg = PUNCH_DAMAGE * (finisher ? 1.5 : 1);
      const power = finisher ? 16 : 9;
      const at = new THREE.Vector3(e.position.x, 0.9, e.position.z);
      fx.burst(at, 0xffb347, finisher ? 34 : 22, 9, 3.5);
      fx.spray(at, this.punchDir, 0xffe2a0, 14, 12);
      fx.ring(e.position, 0xffa040, finisher ? 4.4 : 3, 0.28);
      if (e.hit(dmg, this.punchDir, power, fx)) killed = true;
    }
    // Swing visuals even on a whiff.
    const tip = new THREE.Vector3(origin.x + this.punchDir.x * 1.6, 0.9, origin.z + this.punchDir.z * 1.6);
    fx.spray(tip, this.punchDir, 0xffffff, 8, 7);
    fx.ring(new THREE.Vector3(tip.x, 0, tip.z), 0xffffff, hitAny ? 2.2 : 1.6, 0.18);
    if (hitAny) {
      fx.freeze(killed ? 0.1 : finisher ? 0.08 : 0.055);
      fx.addTrauma(killed ? 0.6 : finisher ? 0.5 : 0.32);
    } else {
      fx.addTrauma(0.06);
    }
    this.hitSomething = hitAny;
  }

  takeDamage(amount, dir, fx) {
    if (this.invuln > 0) return false;
    this.hp = Math.max(0, this.hp - amount);
    this.invuln = 0.9;
    this.velocity.set(dir.x * 10, 0, dir.z * 10);
    if (this.state === 'punch') {
      this.state = 'idle';
      this.fist.position.copy(this.fistRest);
      this.fist.scale.setScalar(1);
    }
    fx.freeze(0.07);
    fx.addTrauma(0.55);
    fx.burst(new THREE.Vector3(this.position.x, 1, this.position.z), 0xff3a3a, 24, 8, 3);
    fx.ring(this.position, 0xff3a3a, 3, 0.3);
    return true;
  }

  reset(x, z) {
    this.hp = this.maxHp;
    this.invuln = 1.5;
    this.state = 'idle';
    this.velocity.set(0, 0, 0);
    this.group.position.set(x, 0, z);
    this.fist.position.copy(this.fistRest);
    this.fist.scale.setScalar(1);
  }
}
