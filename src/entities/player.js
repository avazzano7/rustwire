import * as THREE from 'three';
import { STREET } from '../render/world.js';

const MAX_SPEED = 7.2;
const ACCEL = 60;
const FRICTION = 14;

// Placeholder hero: steel body, brass plates, glowing core and steam pack.
export class Player {
  constructor(scene) {
    this.group = new THREE.Group();
    this.velocity = new THREE.Vector3();
    this.facing = 0;
    this.walkT = 0;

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

  update(dt, axis) {
    // Screen-up is world -z because the camera sits on +z looking toward -z.
    const wish = new THREE.Vector3(axis.x, 0, -axis.y);
    if (wish.lengthSq() > 0) {
      this.velocity.addScaledVector(wish, ACCEL * dt);
    } else {
      const drop = Math.min(this.velocity.length(), FRICTION * dt);
      if (drop > 0) this.velocity.addScaledVector(this.velocity.clone().normalize(), -drop);
    }
    if (this.velocity.length() > MAX_SPEED) this.velocity.setLength(MAX_SPEED);

    const p = this.group.position;
    p.addScaledVector(this.velocity, dt);
    p.x = THREE.MathUtils.clamp(p.x, -STREET.halfWidth + 0.8, STREET.halfWidth - 0.8);
    p.z = THREE.MathUtils.clamp(p.z, -STREET.halfLength + 2, STREET.halfLength - 2);

    const speed = this.velocity.length();
    if (speed > 0.5) {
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
    this.body.rotation.x = 0.12 * s;
  }
}
