import * as THREE from 'three';
import { STREET } from '../render/world.js';
import { buildHumanoid, poseHumanoid } from './humanoid.js';

const rnd = (a, b) => a + Math.random() * (b - a);

// Stoker: a hunched, rust-eaten maintenance automaton with a hydraulic claw.
// Chases, telegraphs (arm raises, optic flares), then lunges.
export class Enemy {
  constructor(scene, pos) {
    this.scene = scene;
    this.alive = true;
    this.hp = this.maxHp = 36;
    this.vel = new THREE.Vector3();
    this.state = 'chase';
    this.timer = 0;
    this.cooldown = rnd(0.6, 1.4);
    this.flash = 0;
    this.lungeDir = new THREE.Vector3();
    this.lungeHit = false;
    this.radius = 0.6;
    this.phase = rnd(0, 6);
    this.time = rnd(0, 10);
    this.windAmt = 0;
    this.lungeAmt = 0;
    this.staggerAmt = 0;

    this.rig = buildHumanoid({
      seed: 70 + Math.floor(Math.random() * 3), scale: 0.97, hunch: 0.42, armLen: 1.35,
      armorTint: 0x7a6a5e, armorRust: 0.5, clothColor: 0x3a2f28, accent: 0xff3a1a,
      clawArm: true, coat: false,
    });
    this.eyeMat = this.rig.glowMat;
    this.group = new THREE.Group();
    this.group.add(this.rig.root);
    this.group.position.copy(pos);
    scene.add(this.group);
  }

  get position() {
    return this.group.position;
  }

  hit(damage, dir, power, fx) {
    this.hp -= damage;
    this.flash = 0.12;
    this.vel.set(dir.x * power, 0, dir.z * power);
    this.state = 'stagger';
    this.timer = 0.34;
    if (this.hp <= 0) {
      this.die(fx);
      return true;
    }
    return false;
  }

  die(fx) {
    this.alive = false;
    fx.shatter(new THREE.Vector3(this.position.x, 0.6, this.position.z), 18);
    fx.burst(new THREE.Vector3(this.position.x, 1.1, this.position.z), 0xff8a3d, 26, 8, 4);
    fx.ring(this.position, 0xff8a3d, 3, 0.32);
    this.scene.remove(this.group);
    for (const m of this.rig.flashMats) m.dispose();
    this.eyeMat.dispose();
  }

  update(dt, player, fx, others) {
    const p = this.position;
    this.time += dt;
    const toPlayer = new THREE.Vector3().subVectors(player.position, p);
    toPlayer.y = 0;
    const dist = toPlayer.length();
    if (dist > 0.001) toPlayer.divideScalar(dist);

    this.flash = Math.max(0, this.flash - dt);
    this.cooldown -= dt;
    this.timer -= dt;
    let wind = 0;
    let lunge = 0;
    let stagger = 0;

    switch (this.state) {
      case 'chase':
        this.vel.lerp(toPlayer.clone().multiplyScalar(3.3), 1 - Math.exp(-dt * 8));
        if (dist < 3.4 && this.cooldown <= 0) {
          this.state = 'windup';
          this.timer = 0.6;
          this.lungeDir.copy(toPlayer);
        }
        break;
      case 'windup': {
        // Telegraph: plant, raise the claw, optic flares white-hot.
        this.vel.multiplyScalar(Math.exp(-dt * 12));
        this.lungeDir.lerp(toPlayer, 0.08).normalize();
        const k = 1 - this.timer / 0.6;
        wind = Math.min(1, k * 1.6);
        this.eyeMat.color.setRGB(1, 0.2 + k * 0.8, 0.1 + k * 0.9);
        if (this.timer <= 0) {
          this.state = 'lunge';
          this.timer = 0.28;
          this.lungeHit = false;
        }
        break;
      }
      case 'lunge':
        lunge = 1;
        this.vel.copy(this.lungeDir).multiplyScalar(13);
        if (!this.lungeHit && dist < this.radius + 0.6) {
          this.lungeHit = true;
          player.takeDamage(10, this.lungeDir, fx);
        }
        if (this.timer <= 0) {
          this.state = 'recover';
          this.timer = 0.65;
          this.eyeMat.color.setHex(0xff3a1a);
        }
        break;
      case 'recover':
        this.vel.multiplyScalar(Math.exp(-dt * 9));
        lunge = Math.max(0, this.timer / 0.65) * 0.4;
        if (this.timer <= 0) {
          this.state = 'chase';
          this.cooldown = rnd(0.9, 1.8);
        }
        break;
      case 'stagger':
        this.vel.multiplyScalar(Math.exp(-dt * 6));
        this.eyeMat.color.setHex(0xff3a1a);
        stagger = 1;
        if (this.timer <= 0) {
          this.state = 'chase';
          this.cooldown = rnd(0.4, 0.9);
        }
        break;
    }

    // Soft separation so enemies don't stack.
    for (const o of others) {
      if (o === this || !o.alive) continue;
      const dx = p.x - o.position.x;
      const dz = p.z - o.position.z;
      const d = Math.hypot(dx, dz);
      if (d > 0 && d < 1.3) {
        const push = (1.3 - d) * 6 * dt;
        p.x += (dx / d) * push;
        p.z += (dz / d) * push;
      }
    }

    p.addScaledVector(this.vel, dt);
    p.x = THREE.MathUtils.clamp(p.x, -STREET.halfWidth + 0.8, STREET.halfWidth - 0.8);
    p.z = THREE.MathUtils.clamp(p.z, -STREET.halfLength + 2, STREET.halfLength - 2);

    const face = this.state === 'windup' || this.state === 'lunge' ? this.lungeDir : toPlayer;
    if (face.lengthSq() > 0.001) {
      const target = Math.atan2(face.x, face.z);
      let diff = target - this.group.rotation.y;
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      this.group.rotation.y += diff * Math.min(1, dt * 10);
    }

    // Animation
    const speed = this.vel.length();
    this.phase += dt * speed * 1.7;
    this.windAmt += (wind - this.windAmt) * Math.min(1, dt * 14);
    this.lungeAmt += (lunge - this.lungeAmt) * Math.min(1, dt * 16);
    this.staggerAmt += (stagger - this.staggerAmt) * Math.min(1, dt * 16);
    poseHumanoid(this.rig, {
      phase: this.phase, speed: Math.min(1, speed / 6), time: this.time,
      windup: this.windAmt, lunge: this.lungeAmt, stagger: this.staggerAmt,
    }, dt);

    // Hit flash: whole body glows hot.
    const f = this.flash > 0 ? 1 : 0;
    for (const m of this.rig.flashMats) m.emissive.setRGB(f, f * 0.8, f * 0.6);
  }
}
