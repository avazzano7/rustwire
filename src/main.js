import * as THREE from 'three';
import { createRenderer } from './render/renderer.js';
import { buildWorld, STREET } from './render/world.js';
import { createRain, createSteam } from './render/effects.js';
import { Player } from './entities/player.js';
import { Enemy } from './entities/enemy.js';
import { Input } from './game/input.js';
import { FX } from './game/fx.js';

const scene = new THREE.Scene();
const { camera, composer, renderer, setRatio, getRatio, maxRatio, setTime } = createRenderer(scene);
const world = buildWorld(scene);
const rain = createRain(scene);
const steam = createSteam(scene, world.ventPositions);
const fx = new FX(scene);
const input = new Input();
const player = new Player(scene);
player.position.set(0, 0, 18);
player.facing = Math.PI;

// ---- Over-the-shoulder camera ----
// yaw: direction the camera looks (0 = +z). The street runs along z, so we start looking down -z.
let camYaw = Math.PI;
let camPitch = 0.2;
const CAM = { dist: 4.6, height: 1.55, shoulder: 0.8, sens: 0.0024, turnRate: 2.4 };
const camFocus = new THREE.Vector3(player.position.x, CAM.height, player.position.z);
const shake = new THREE.Vector3();
// Soft top/rim fill so the hero and enemies stay readable in the dark.
const fill = new THREE.PointLight(0x9fb4e0, 10, 10, 1.5);
scene.add(fill);
const fwd = new THREE.Vector3();
const right = new THREE.Vector3();
const camDesired = new THREE.Vector3();

function updateCameraDirs() {
  fwd.set(Math.sin(camYaw), 0, Math.cos(camYaw));
  right.set(-fwd.z, 0, fwd.x);
}
updateCameraDirs();

function placeCamera(dt, snap = false) {
  const targetFocus = new THREE.Vector3(player.position.x, CAM.height, player.position.z).addScaledVector(right, CAM.shoulder);
  camFocus.lerp(targetFocus, snap ? 1 : 1 - Math.exp(-dt * 16));
  const cp = Math.cos(camPitch);
  camDesired.set(
    camFocus.x - fwd.x * CAM.dist * cp,
    camFocus.y + Math.sin(camPitch) * CAM.dist,
    camFocus.z - fwd.z * CAM.dist * cp
  );
  // Keep the camera inside the street canyon so it never clips into buildings.
  camDesired.x = THREE.MathUtils.clamp(camDesired.x, -STREET.halfWidth + 0.5, STREET.halfWidth - 0.5);
  camDesired.y = Math.max(camDesired.y, 0.5);
  camDesired.z = THREE.MathUtils.clamp(camDesired.z, -STREET.halfLength - 6, STREET.halfLength + 6);
  camera.position.copy(camDesired);
  camera.lookAt(camFocus.x + fwd.x * 6, camFocus.y - 0.35 + Math.sin(-camPitch) * 0, camFocus.z + fwd.z * 6);
}
placeCamera(0, true);

// Aim assist: snap punches to a nearby enemy roughly where you're looking.
const aimTmp = new THREE.Vector3();
function aimDirection() {
  let best = null;
  let bestScore = -1;
  for (const e of enemies) {
    if (!e.alive) continue;
    aimTmp.subVectors(e.position, player.position);
    aimTmp.y = 0;
    const d = aimTmp.length();
    if (d > 4.2 || d < 0.01) continue;
    aimTmp.divideScalar(d);
    const dot = aimTmp.dot(fwd);
    if (dot < 0.45) continue;
    const score = dot - d * 0.05;
    if (score > bestScore) { bestScore = score; best = aimTmp.clone(); }
  }
  return best || fwd.clone();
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

const enemies = [];

// ---- Waves (simple for now: a new wave spawns when the street is clear) ----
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

  // Camera look: mouse (when captured) and Q/E.
  const look = input.takeLook();
  camYaw -= look.x * CAM.sens;
  camPitch = THREE.MathUtils.clamp(camPitch + look.y * CAM.sens, -0.15, 0.85);
  if (input.down('KeyQ')) camYaw += CAM.turnRate * realDt;
  if (input.down('KeyE')) camYaw -= CAM.turnRate * realDt;
  updateCameraDirs();

  const axis = input.axis();
  const wish = new THREE.Vector3()
    .addScaledVector(fwd, axis.y)
    .addScaledVector(right, axis.x);
  const punchPressed = input.pressed('KeyJ', 'KeyK', 'Mouse0');
  const cmd = {
    wish,
    dash: input.pressed('Space', 'ShiftLeft', 'ShiftRight', 'Mouse2'),
    punch: punchPressed,
    aimDir: punchPressed ? aimDirection() : null,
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
      camYaw = Math.PI;
    }

    world.update(dt, t, player.position);
    rain.update(dt, player.position);
    steam.update(dt, player.position);
  }
  fx.update(dt, realDt);

  hpBar.style.width = `${(player.hp / player.maxHp) * 100}%`;
  if (bannerTimer > 0) {
    bannerTimer -= realDt;
    if (bannerTimer <= 0) banner.style.opacity = 0;
  }

  fill.position.set(player.position.x + right.x * 0.8 - fwd.x * 1.2, 3.4, player.position.z + right.z * 0.8 - fwd.z * 1.2);
  placeCamera(realDt);
  camera.position.add(fx.shakeOffset(shake));
  setTime(performance.now() / 1000);
}

// ---- Frame pacing: cap at 60fps (high-refresh monitors would otherwise run 120-240fps) ----
const FRAME_MS = 1000 / 60;
let lastRender = 0;
let fpsFrames = 0;
let fpsAcc = 0;
let fps = 60;
let slowSecs = 0;
let fastSecs = 0;
let showFps = false;
const fpsEl = document.createElement('div');
fpsEl.style.cssText = 'position:fixed;right:16px;bottom:14px;color:#35e0ff;font:12px ui-monospace,Consolas,monospace;pointer-events:none;display:none';
document.body.appendChild(fpsEl);
window.addEventListener('keydown', (e) => {
  if (e.code === 'KeyF' && !e.repeat) {
    showFps = !showFps;
    fpsEl.style.display = showFps ? 'block' : 'none';
  }
});

function frame(ts) {
  requestAnimationFrame(frame);
  if (ts - lastRender < FRAME_MS - 1.5) return;
  const elapsed = ts - lastRender;
  lastRender = ts;

  timer.update(ts);
  tick(Math.min(timer.getDelta(), 0.05));
  composer.render();

  // Measure FPS once per second and adapt render resolution.
  fpsFrames++;
  fpsAcc += elapsed;
  if (fpsAcc >= 1000) {
    fps = (fpsFrames * 1000) / fpsAcc;
    fpsFrames = 0;
    fpsAcc = 0;
    if (fps < 50) { slowSecs++; fastSecs = 0; } else if (fps > 57) { fastSecs++; slowSecs = 0; } else { slowSecs = 0; fastSecs = 0; }
    if (slowSecs >= 2 && getRatio() > 0.5) { setRatio(getRatio() - 0.25); slowSecs = 0; }
    if (fastSecs >= 8 && getRatio() < maxRatio) { setRatio(getRatio() + 0.25); fastSecs = 0; }
    if (showFps) fpsEl.textContent = `${fps.toFixed(0)} fps  |  res x${getRatio().toFixed(2)}`;
  }
}

// Exposed for automated checks (headless tests).
window.__rustwire = {
  scene, camera, player, enemies, fx, input, renderer,
  spawnEnemy: (x, z) => { const e = new Enemy(scene, new THREE.Vector3(x, 0, z)); enemies.push(e); return e; },
  stepFrame: (dt = 1 / 60) => { tick(dt); composer.render(); },
  simFrame: (dt = 1 / 60) => tick(dt),
  state: () => ({ wave, scrap, hp: player.hp, enemies: enemies.length }),
};

requestAnimationFrame(frame);
