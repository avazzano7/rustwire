import * as THREE from 'three';

// Small seeded RNG so the city looks the same every load.
export function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')];
}

// Dark riveted floor plates with faint seams.
export function groundTexture() {
  const [c, g] = makeCanvas(512, 512);
  const r = rng(7);
  g.fillStyle = '#15171c';
  g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 4000; i++) {
    const v = 20 + r() * 22;
    g.fillStyle = `rgb(${v},${v + 2},${v + 6})`;
    g.fillRect(r() * 512, r() * 512, 1 + r() * 3, 1 + r() * 3);
  }
  g.strokeStyle = '#05060a';
  g.lineWidth = 4;
  for (let i = 0; i <= 512; i += 128) {
    g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 512); g.stroke();
    g.beginPath(); g.moveTo(0, i); g.lineTo(512, i); g.stroke();
  }
  g.fillStyle = '#3a342c';
  for (let x = 0; x < 512; x += 128) {
    for (let y = 0; y < 512; y += 128) {
      for (const [dx, dy] of [[12, 12], [116, 12], [12, 116], [116, 116]]) {
        g.beginPath(); g.arc(x + dx, y + dy, 3, 0, Math.PI * 2); g.fill();
      }
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

// Facade with lit windows. Returns {map, emissive} canvases as textures.
export function facadeTextures(seed, palette) {
  const W = 256;
  const H = 512;
  const [c, g] = makeCanvas(W, H);
  const [e, eg] = makeCanvas(W, H);
  const r = rng(seed);
  g.fillStyle = '#1a1612';
  g.fillRect(0, 0, W, H);
  eg.fillStyle = '#000';
  eg.fillRect(0, 0, W, H);
  // brick/panel noise
  for (let i = 0; i < 2500; i++) {
    const v = 20 + r() * 26;
    g.fillStyle = `rgb(${v + 6},${v},${v - 4})`;
    g.fillRect(r() * W, r() * H, 2 + r() * 8, 1 + r() * 3);
  }
  const cols = 6;
  const rows = 14;
  const cw = W / cols;
  const ch = H / rows;
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const px = x * cw + 6;
      const py = y * ch + 6;
      g.fillStyle = '#0a0a0d';
      g.fillRect(px, py, cw - 12, ch - 12);
      if (r() < 0.38) {
        const col = palette[Math.floor(r() * palette.length)];
        eg.fillStyle = col;
        eg.fillRect(px + 1, py + 1, cw - 14, ch - 14);
      }
    }
  }
  const map = new THREE.CanvasTexture(c);
  const emissive = new THREE.CanvasTexture(e);
  for (const t of [map, emissive]) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.SRGBColorSpace;
  }
  return { map, emissive };
}

// Soft round sprite for steam, sparks and glows.
export function softDot() {
  const [c, g] = makeCanvas(64, 64);
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.35, 'rgba(255,255,255,0.45)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Neon sign face: glowing text on dark backing.
export function signTexture(text, color) {
  const [c, g] = makeCanvas(512, 128);
  g.fillStyle = '#05060a';
  g.fillRect(0, 0, 512, 128);
  g.font = '700 72px monospace';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.shadowColor = color;
  g.shadowBlur = 24;
  g.fillStyle = color;
  g.fillText(text, 256, 68);
  g.shadowBlur = 0;
  g.fillStyle = '#fff';
  g.globalAlpha = 0.75;
  g.fillText(text, 256, 68);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
