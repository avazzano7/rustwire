import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

// A small hand-built "sky + neon" scene used only to generate reflections
// for wet ground and metal. It never appears on screen.
function buildEnvironment(renderer) {
  const env = new THREE.Scene();
  const [c, g] = [document.createElement('canvas'), null];
  c.width = 8; c.height = 256;
  const ctx = c.getContext('2d');
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#1b2a4a');
  grad.addColorStop(0.5, '#2e2a46');
  grad.addColorStop(0.62, '#4a3a48');
  grad.addColorStop(1, '#07080b');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 8, 256);
  void g;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  env.add(new THREE.Mesh(new THREE.SphereGeometry(50, 24, 16), new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide })));

  const glow = (r, gg, b) => new THREE.MeshBasicMaterial({ color: new THREE.Color(r, gg, b) });
  const panels = [
    { c: glow(5.5, 0.9, 2.2), p: [-30, 8, -4], s: [1, 10, 22] },   // pink wall sign
    { c: glow(0.8, 4.2, 5.5), p: [30, 10, 8], s: [1, 8, 18] },     // cyan wall sign
    { c: glow(6, 3.2, 0.9), p: [-30, 14, 20], s: [1, 6, 10] },     // amber
    { c: glow(4.5, 3.4, 1.8), p: [0, 22, -34], s: [30, 1.2, 1] },  // far lamp row
    { c: glow(3.5, 3.0, 2.2), p: [14, 6, 28], s: [3, 3, 3] },
    { c: glow(1.4, 1.6, 2.4), p: [0, 40, 0], s: [26, 1, 26] },     // faint sky-glow
    { c: glow(3.2, 2.2, 1.4), p: [0, 4, -42], s: [44, 3, 1] },     // far end of the street, low glow
    { c: glow(2.2, 2.4, 3.4), p: [0, 5, 42], s: [44, 3, 1] },
    { c: glow(2.6, 0.7, 1.6), p: [-24, 3, -30], s: [1, 3, 20] },
    { c: glow(0.7, 1.9, 2.8), p: [24, 3, -26], s: [1, 3, 20] },
  ];
  for (const pnl of panels) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(...pnl.s), pnl.c);
    m.position.set(...pnl.p);
    env.add(m);
  }
  const pmrem = new THREE.PMREMGenerator(renderer);
  const rt = pmrem.fromScene(env, 0.03);
  pmrem.dispose();
  return rt.texture;
}

// Filmic grade, light chromatic aberration, vignette and grain.
const GradeShader = {
  uniforms: { tDiffuse: { value: null }, time: { value: 0 } },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float time; varying vec2 vUv;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main(){
      vec2 uv = vUv; vec2 d = uv - 0.5; float r2 = dot(d, d);
      vec2 off = d * r2 * 0.014;
      vec3 col;
      col.r = texture2D(tDiffuse, uv + off).r;
      col.g = texture2D(tDiffuse, uv).g;
      col.b = texture2D(tDiffuse, uv - off).b;
      float l = dot(col, vec3(0.299, 0.587, 0.114));
      vec3 shadowTint = vec3(0.90, 0.98, 1.10);
      vec3 highTint = vec3(1.07, 1.00, 0.92);
      col = mix(col * shadowTint, col * highTint, smoothstep(0.18, 0.75, l));
      col = (col - 0.5) * 1.1 + 0.5;
      col *= 1.0 - smoothstep(0.2, 0.9, r2 * 1.7) * 0.6;
      float gr = hash(uv * vec2(1920.0, 1080.0) + fract(time) * 100.0) - 0.5;
      col += gr * 0.05 * (1.0 - l * 0.6);
      gl_FragColor = vec4(max(col, 0.0), 1.0);
    }`,
};

// Sets up the WebGL renderer, camera, reflections and the post-processing chain.
export function createRenderer(scene) {
  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
  const maxRatio = Math.min(window.devicePixelRatio, 1.5);
  renderer.setPixelRatio(maxRatio);
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  document.body.appendChild(renderer.domElement);

  scene.environment = buildEnvironment(renderer);
  scene.environmentIntensity = 0.7;

  const camera = new THREE.PerspectiveCamera(52, window.innerWidth / window.innerHeight, 0.1, 160);

  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(
    new THREE.Vector2(window.innerWidth, window.innerHeight),
    0.3, // strength
    0.6, // radius
    0.92 // threshold
  );
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  const grade = new ShaderPass(GradeShader);
  composer.addPass(grade);

  function resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    renderer.setSize(w, h);
    composer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', resize);

  // Adaptive resolution: if frames run slow, render fewer pixels.
  let ratio = maxRatio;
  function setRatio(r) {
    ratio = Math.max(0.5, Math.min(maxRatio, r));
    renderer.setPixelRatio(ratio);
    composer.setPixelRatio(ratio);
    resize();
  }
  composer.setPixelRatio(ratio);

  return {
    renderer, camera, composer, bloom, setRatio, getRatio: () => ratio, maxRatio,
    setTime: (t) => { grade.uniforms.time.value = t; },
  };
}
