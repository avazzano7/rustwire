import * as THREE from 'three';
import { createRenderer } from './render/renderer.js';
import { buildWorld } from './render/world.js';
import { createRain, createSteam } from './render/effects.js';
import { Player } from './entities/player.js';
import { Input } from './game/input.js';

const scene = new THREE.Scene();
const { camera, composer } = createRenderer(scene);
const world = buildWorld(scene);
const rain = createRain(scene);
const steam = createSteam(scene, world.ventPositions);
const input = new Input();
const player = new Player(scene);
player.position.set(0, 0, 18);

// Camera follows from an angled, slightly-behind position (Hades-style).
const CAM_OFFSET = new THREE.Vector3(0, 13, 11);
const camTarget = new THREE.Vector3();
camera.position.copy(player.position).add(CAM_OFFSET);

const timer = new THREE.Timer();
let t = 0;

function frame() {
  timer.update();
  const dt = Math.min(timer.getDelta(), 0.05);
  t += dt;

  player.update(dt, input.axis());
  world.update(dt, t);
  rain.update(dt, player.position);
  steam.update(dt);

  camTarget.copy(player.position).add(CAM_OFFSET);
  camera.position.lerp(camTarget, 1 - Math.exp(-dt * 6));
  camera.lookAt(camera.position.x - CAM_OFFSET.x, 0.8, camera.position.z - CAM_OFFSET.z);

  composer.render();
  requestAnimationFrame(frame);
}

// Exposed for automated checks (headless screenshots).
window.__rustwire = { scene, camera, player, step: (dt = 1 / 60) => { player.update(dt, input.axis()); world.update(dt, t += dt); composer.render(); } };

frame();
