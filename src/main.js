import * as THREE from 'three';
import { createRenderer } from './render/renderer.js';
import { buildWorld, STREET } from './render/world.js';
import { createRain, createSteam } from './render/effects.js';
import { Player } from './entities/player.js';
import { Enemy } from './entities/enemy.js';
import { Input } from './game/input.js';
import { FX } from './game/fx.js';

const scene = new THREE.Scene();
const { camera, composer } = createRenderer(scene);
const world = buildWorld(scene);
const rain = createRain(scene);
const steam = createSteam(scene, world.ventPositions);
const fx = new FX(scene);
const input = new Input();
const player = new Player(scene);
player.position.set(0, 0, 18);

// Camera follows from an angled, slightly-behind position (Hades-style).
const CAM_OFFSET = new THREE.Vector3(0, 13, 11);
const camTarget = new THREE.Vector3();
const shake = new THREE.Vector3();
camera.position.copy(player.position).add(CAM_OFFSET);

// ---- Mouse aim: ray from camera to the ground plane ----
const raycaster = new THREE.Raycaster();
const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const aimPoint = new THREE.Vector3();
function mouseAim() {
  raycaster.setFromCamera(new THREE.Vector2(input.mouse.x, input.mouse.y), camera);
  return raycaster.ray.intersectPlane(groundPlane, aimPoint) ? aimPoint : null;
}

// ---- HUD ----
const hpBar = document.getElementById('hpbar');
const waveEl = document.getElementById('wave');
const killsEl = document.getElementById('kills');
const banner = document.getElementById('banner');
let bannerTimer = 0;
function showBanner(text, secs = 1.6) {
  banner.textContent = text;
  banner.style.opacity = 1;
  bannerTimer = secs;
}

// ---- Waves (simple for now: a new wave spawns when the street is clear) ----
const enemies = [];
let wave = 0;
let scrap = 0;
let nextWaveIn = 1.2;

function spawnWave() {
  wave++;
  const count = Math.min(2 + wave, 8);
  for (let i = 0; i < count; i++) {
    for (let tries = 0; tries < 12; tries++) {
      const a = Math.random() * Math.PI * 2;
      const r = 10 + Math.random() * 6;
      const x = THREE.MathUtils.clamp(player.position.x + Math.cos(a) * r, -STREET.halfWidth + 1.2, STREET.halfWidth - 1.2);
      const z = THREE.MathUtils.clamp(player.position.z + Math.sin(a) * r, -STREET.halfLength + 3, STREET.halfLength - 3);
      if (Math.hypot(x - player.position.x, z - player.position.z) > 7) {
        const e = new Enemy(scene, new THREE.Vector3(x, 0, z));
        enemies.push(e);
        fx.burst(new THREE.Vector3(x, 0.4, z), 0xff8a3d, 14, 4, 4);
        fx.ring(e.position, 0xff8a3d, 2, 0.4);
        break;
      }
    }
  }
  waveEl.textContent = `Wave ${wave}`;
  showBanner(`WAVE ${wave}`);
}

const timer = new THREE.Timer();
let t = 0;

function tick(realDt) {
  // Hit-stop: freeze game time for a few frames on impact.
  let dt = realDt;
  if (fx.hitstop > 0) {
    fx.hitstop -= realDt;
    dt = 0;
  }

  const cmd = {
    axis: input.axis(),
    dash: input.pressed('Space', 'ShiftLeft', 'ShiftRight', 'Mouse2'),
    punch: input.pressed('KeyJ', 'KeyK', 'Mouse0'),
    aim: input.pressed('Mouse0') ? mouseAim() : null,
  };
  input.endFrame();

  if (dt > 0) {
    t += dt;
    player.update(dt, cmd, fx, enemies, t);
    for (const e of enemies) if (e.alive) e.update(dt, player, fx, enemies);

    // Remove dead, count scrap.
    for (let i = enemies.length - 1; i >= 0; i--) {
      if (!enemies[i].alive) {
        enemies.splice(i, 1);
        scrap += 5;
        killsEl.textContent = `Scrap ${scrap}`;
      }
    }
    if (enemies.length === 0) {
      nextWaveIn -= dt;
      if (nextWaveIn <= 0) {
        spawnWave();
        nextWaveIn = 2.2;
      }
    }

    // Placeholder death: reboot with full health (real death/run flow comes later).
    if (player.hp <= 0) {
      showBanner('SYSTEM REBOOT', 2);
      for (const e of enemies) { e.alive = false; scene.remove(e.group); }
      enemies.length = 0;
      wave = 0;
      scrap = 0;
      killsEl.textContent = 'Scrap 0';
      nextWaveIn = 2;
      player.reset(0, 18);
    }

    world.update(dt, t);
    rain.update(dt, player.position);
    steam.update(dt);
  }
  fx.update(dt, realDt);

  hpBar.style.width = `${(player.hp / player.maxHp) * 100}%`;
  if (bannerTimer > 0) {
    bannerTimer -= realDt;
    if (bannerTimer <= 0) banner.style.opacity = 0;
  }

  camTarget.copy(player.position).add(CAM_OFFSET);
  camera.position.lerp(camTarget, 1 - Math.exp(-realDt * 6));
  camera.lookAt(camera.position.x - CAM_OFFSET.x, 0.8, camera.position.z - CAM_OFFSET.z);
  camera.position.add(fx.shakeOffset(shake));
}

function frame() {
  timer.update();
  tick(Math.min(timer.getDelta(), 0.05));
  composer.render();
  requestAnimationFrame(frame);
}

// Exposed for automated checks (headless tests).
window.__rustwire = {
  scene, camera, player, enemies, fx, input,
  spawnEnemy: (x, z) => { const e = new Enemy(scene, new THREE.Vector3(x, 0, z)); enemies.push(e); return e; },
  stepFrame: (dt = 1 / 60) => { tick(dt); composer.render(); },
  simFrame: (dt = 1 / 60) => tick(dt),
  state: () => ({ wave, scrap, hp: player.hp, enemies: enemies.length }),
};

frame();
