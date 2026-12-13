import * as THREE from 'three';
import { STREET } from '../render/world.js';

const rnd = (a, b) => a + Math.random() * (b - a);

// Cinderling: a squat steam-droid. Chases, telegraphs, then lunges.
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

    this.bodyMat = new THREE.MeshStandardMaterial({
      color: 0x4a2f22, roughness: 0.45, metalness: 0.9, emissive: 0x000000,
    });
    const brass = new THREE.MeshStandardMaterial({ color: 0xb5833a, roughness: 0.3, metalness: 1 });
    this.eyeMat = new THREE.MeshBasicMaterial({ color: 0xff3a1a, toneMapped: false });

    this.group = new THREE.Group();
    this.body = new THREE.Group();
    this.group.add(this.body);

    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.62, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.62), this.bodyMat);
    dome.position.y = 0.55;
    this.body.add(dome);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.7, 0.4, 18), brass);
    base.position.y = 0.3;
    this.body.add(base);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.2, 14, 10), this.eyeMat);
    eye.position.set(0, 0.85, 0.5);
    this.body.add(eye);
    this.eye = eye;
    for (const s of [-1, 1]) {
      const claw = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.5, 8), brass);
      claw.position.set(s * 0.5, 0.45, 0.5);
      claw.rotation.x = Math.PI / 2;
      this.body.add(claw);
    }
    const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.13, 0.4, 8), brass);
    stack.position.set(0, 1.2, -0.2);
    this.body.add(stack);

    this.body.traverse((o) => { if (o.isMesh) o.castShadow = true; });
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
    this.timer = 0.32;
    if (this.hp <= 0) {
      this.die(fx);
      return true;
    }
    return false;
  }

  die(fx) {
    this.alive = false;
    fx.shatter(this.position.clone(), 18);
    fx.burst(new THREE.Vector3(this.position.x, 0.9, this.position.z), 0xff8a3d, 30, 9, 4);
    fx.ring(this.position, 0xff8a3d, 3.4, 0.35);
    this.scene.remove(this.group);
    this.bodyMat.dispose();
    this.eyeMat.dispose();
  }

  update(dt, player, fx, others) {
    const p = this.position;
    const toPlayer = new THREE.Vector3().subVectors(player.position, p);
    toPlayer.y = 0;
    const dist = toPlayer.length();
    if (dist > 0.001) toPlayer.divideScalar(dist);

    this.flash = Math.max(0, this.flash - dt);
    this.cooldown -= dt;
    this.timer -= dt;
    let speed = 0;

    switch (this.state) {
      case 'chase':
        speed = 3.6;
        this.vel.lerp(toPlayer.clone().multiplyScalar(speed), 1 - Math.exp(-dt * 8));
        if (dist < 3.4 && this.cooldown <= 0) {
          this.state = 'windup';
          this.timer = 0.55;
          this.lungeDir.copy(toPlayer);
        }
        break;
      case 'windup': {
        // Telegraph: freeze, shake, eye goes white-hot.
        this.vel.multiplyScalar(Math.exp(-dt * 12));
        this.lungeDir.lerp(toPlayer, 0.08).normalize();
        const k = 1 - this.timer / 0.55;
        this.eyeMat.color.setRGB(1, 0.2 + k * 0.8, 0.1 + k * 0.9);
        this.body.position.x = Math.sin(k * 60) * 0.05 * k;
        this.eye.scale.setScalar(1 + k * 0.8);
        if (this.timer <= 0) {
          this.state = 'lunge';
          this.timer = 0.28;
          this.lungeHit = false;
          this.body.position.x = 0;
        }
        break;
      }
      case 'lunge':
        this.vel.copy(this.lungeDir).multiplyScalar(14);
        if (!this.lungeHit && dist < this.radius + 0.55) {
          this.lungeHit = true;
          player.takeDamage(10, this.lungeDir, fx);
        }
        if (this.timer <= 0) {
          this.state = 'recover';
          this.timer = 0.6;
          this.eye.scale.setScalar(1);
          this.eyeMat.color.setHex(0xff3a1a);
        }
        break;
      case 'recover':
        this.vel.multiplyScalar(Math.exp(-dt * 9));
        if (this.timer <= 0) {
          this.state = 'chase';
          this.cooldown = rnd(0.9, 1.8);
        }
        break;
      case 'stagger':
        this.vel.multiplyScalar(Math.exp(-dt * 6));
        this.eye.scale.setScalar(1);
        this.eyeMat.color.setHex(0xff3a1a);
        this.body.position.x = 0;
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

    if (this.state !== 'lunge' || this.vel.lengthSq() > 0.01) {
      const face = this.state === 'windup' || this.state === 'lunge' ? this.lungeDir : toPlayer;
      this.group.rotation.y = Math.atan2(face.x, face.z);
    }

    // Hit flash: whole body glows white.
    this.bodyMat.emissive.setRGB(this.flash > 0 ? 1 : 0, this.flash > 0 ? 0.9 : 0, this.flash > 0 ? 0.8 : 0);
    this.group.position.y = this.state === 'chase' ? Math.abs(Math.sin(performance.now() * 0.012)) * 0.06 : 0;
  }
}
