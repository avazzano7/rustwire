import * as THREE from 'three';
import { STREET } from '../render/world.js';
import { buildHumanoid, poseHumanoid } from './humanoid.js';

const MAX_SPEED = 6.4;
const ACCEL = 55;
const FRICTION = 13;

const DASH_TIME = 0.18;
const DASH_SPEED = 23;
const DASH_COOLDOWN = 0.65;
const PUNCH_WINDUP = 0.1;
const PUNCH_ACTIVE = 0.11;
const PUNCH_RECOVER = 0.15;
const PUNCH_RANGE = 2.5;
const PUNCH_ARC = Math.cos((65 * Math.PI) / 180);
const PUNCH_DAMAGE = 12;

// The player: a steam-gauntlet enforcer built from an articulated humanoid.
export class Player {
  constructor(scene) {
    this.group = new THREE.Group();
    this.velocity = new THREE.Vector3();
    this.facing = Math.PI;
    this.phase = 0;
    this.time = 0;
    this.dashAmt = 0;

    this.maxHp = 100;
    this.hp = 100;
    this.invuln = 0;
    this.hurtT = 0;
    this.state = 'idle'; // idle | dash | punch
    this.stateT = 0;
    this.dashCd = 0;
    this.dashDir = new THREE.Vector3(0, 0, -1);
    this.punchDir = new THREE.Vector3(0, 0, -1);
    this.punchHit = false;
    this.punchTotal = PUNCH_WINDUP + PUNCH_ACTIVE + PUNCH_RECOVER;
    this.punchSide = 'R';
    this.comboIdx = 0;
    this.lastPunchAt = -10;

    this.rig = buildHumanoid({
      seed: 50, armorTint: 0x8a929e, armorRust: 0.12, clothColor: 0x2a303a, accent: 0x35e0ff,
    });
    this.group.add(this.rig.root);
    scene.add(this.group);
  }

  get position() {
    return this.group.position;
  }

  // cmd: { wish: Vector3 (world-space move intent), dash, punch, aimDir: Vector3|null }
  update(dt, cmd, fx, enemies, now) {
    this.time += dt;
    this.dashCd = Math.max(0, this.dashCd - dt);
    this.invuln = Math.max(0, this.invuln - dt);
    this.hurtT = Math.max(0, this.hurtT - dt);
    this.stateT -= dt;

    const wish = cmd.wish;

    // ---- Start actions ----
    if (this.state === 'idle') {
      if (cmd.dash && this.dashCd <= 0) {
        this.state = 'dash';
        this.stateT = DASH_TIME;
        this.dashCd = DASH_COOLDOWN;
        this.invuln = Math.max(this.invuln, DASH_TIME + 0.06);
        if (wish.lengthSq() > 0.01) this.dashDir.copy(wish).normalize();
        else this.dashDir.set(Math.sin(this.facing), 0, Math.cos(this.facing));
        fx.burst(new THREE.Vector3(this.position.x, 0.4, this.position.z), 0x9fd8ff, 10, 4, 1.2);
        fx.ring(this.position, 0x9fd8ff, 1.4, 0.2);
      } else if (cmd.punch) {
        this.startPunch(cmd.aimDir, now);
      }
    } else if (this.state === 'dash' && cmd.punch && this.stateT < DASH_TIME * 0.6) {
      // Dash-cancel into a punch for snappy combos.
      this.startPunch(cmd.aimDir, now);
    }

    // ---- State motion ----
    if (this.state === 'dash') {
      this.velocity.copy(this.dashDir).multiplyScalar(DASH_SPEED);
      fx.burst(new THREE.Vector3(this.position.x, 0.9, this.position.z), 0x9fd8ff, 2, 1.2, 0.4);
      if (this.stateT <= 0) {
        this.state = 'idle';
        this.velocity.multiplyScalar(0.3);
      }
    } else if (this.state === 'punch') {
      const elapsed = this.punchTotal - this.stateT;
      // Lunge forward during windup/active.
      if (elapsed < PUNCH_WINDUP + PUNCH_ACTIVE) {
        this.velocity.copy(this.punchDir).multiplyScalar(7);
      } else {
        this.velocity.multiplyScalar(Math.exp(-dt * 18));
      }
      if (!this.punchHit && elapsed >= PUNCH_WINDUP) {
        this.punchHit = true;
        this.resolvePunch(fx, enemies);
      }
      if (this.stateT <= 0) this.state = 'idle';
    } else {
      if (wish.lengthSq() > 0.01) {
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
      this.facing += diff * Math.min(1, dt * 12);
    }
    this.group.rotation.y = this.facing;

    // ---- Animation ----
    this.phase += dt * speed * 1.55;
    this.dashAmt += ((this.state === 'dash' ? 1 : 0) - this.dashAmt) * Math.min(1, dt * 14);
    const punch = this.state === 'punch'
      ? { k: THREE.MathUtils.clamp((this.punchTotal - this.stateT) / this.punchTotal, 0, 1), side: this.punchSide, fin: this.comboIdx === 2 }
      : null;
    poseHumanoid(this.rig, {
      phase: this.phase,
      speed: Math.min(1, speed / MAX_SPEED),
      time: this.time,
      dash: this.dashAmt,
      punch,
      hurt: this.hurtT > 0 ? this.hurtT / 0.25 : 0,
    }, dt);

    // Hit flash and invulnerability blink.
    const flash = this.hurtT > 0.15 ? 0.7 : 0;
    for (const m of this.rig.flashMats) m.emissive.setRGB(flash, flash * 0.1, flash * 0.1);
    const blink = this.invuln > 0 && this.state !== 'dash' && Math.floor(this.invuln * 24) % 2 === 0;
    this.rig.root.visible = !blink;
  }

  startPunch(aimDir, now) {
    this.state = 'punch';
    this.stateT = this.punchTotal;
    this.punchHit = false;
    this.comboIdx = now - this.lastPunchAt < 0.65 ? (this.comboIdx + 1) % 3 : 0;
    this.lastPunchAt = now;
    this.punchSide = this.comboIdx === 1 ? 'L' : 'R';
    const d = aimDir ? aimDir.clone() : new THREE.Vector3(Math.sin(this.facing), 0, Math.cos(this.facing));
    d.y = 0;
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
      const power = finisher ? 15 : 8;
      const at = new THREE.Vector3(e.position.x, 1.15, e.position.z);
      fx.burst(at, 0xffb347, finisher ? 30 : 18, 8, 3);
      fx.spray(at, this.punchDir, 0xffe2a0, 12, 11);
      fx.ring(e.position, 0xffa040, finisher ? 3.4 : 2.4, 0.25);
      if (e.hit(dmg, this.punchDir, power, fx)) killed = true;
    }
    // Swing visuals even on a whiff.
    const tip = new THREE.Vector3(origin.x + this.punchDir.x * 1.5, 1.2, origin.z + this.punchDir.z * 1.5);
    fx.spray(tip, this.punchDir, 0xffffff, 6, 6);
    if (hitAny) {
      fx.freeze(killed ? 0.1 : finisher ? 0.08 : 0.055);
      fx.addTrauma(killed ? 0.55 : finisher ? 0.45 : 0.28);
    } else {
      fx.addTrauma(0.05);
    }
    this.hitSomething = hitAny;
  }

  takeDamage(amount, dir, fx) {
    if (this.invuln > 0) return false;
    this.hp = Math.max(0, this.hp - amount);
    this.invuln = 0.9;
    this.hurtT = 0.25;
    this.velocity.set(dir.x * 9, 0, dir.z * 9);
    if (this.state === 'punch') this.state = 'idle';
    fx.freeze(0.07);
    fx.addTrauma(0.5);
    fx.burst(new THREE.Vector3(this.position.x, 1.2, this.position.z), 0xff3a3a, 20, 7, 3);
    fx.ring(this.position, 0xff3a3a, 2.4, 0.28);
    return true;
  }

  reset(x, z) {
    this.hp = this.maxHp;
    this.invuln = 1.5;
    this.state = 'idle';
    this.velocity.set(0, 0, 0);
    this.group.position.set(x, 0, z);
  }
}
