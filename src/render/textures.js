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
  return [c, c.getContext('2d', { willReadFrequently: true })];
}

// Tileable fractal value noise, values 0..1.
function noiseField(size, seed, octaves = 5, baseFreq = 4, persistence = 0.5) {
  const r = rng(seed);
  const out = new Float32Array(size * size);
  let amp = 1;
  let total = 0;
  for (let o = 0; o < octaves; o++) {
    const f = baseFreq * 2 ** o;
    const lat = new Float32Array(f * f);
    for (let i = 0; i < lat.length; i++) lat[i] = r();
    for (let y = 0; y < size; y++) {
      const fy = (y / size) * f;
      const y0 = Math.floor(fy);
      const ty = fy - y0;
      const sy = ty * ty * (3 - 2 * ty);
      const ya = (y0 % f) * f;
      const yb = ((y0 + 1) % f) * f;
      for (let x = 0; x < size; x++) {
        const fx = (x / size) * f;
        const x0 = Math.floor(fx);
        const tx = fx - x0;
        const sx = tx * tx * (3 - 2 * tx);
        const xa = x0 % f;
        const xb = (x0 + 1) % f;
        const top = lat[ya + xa] * (1 - sx) + lat[ya + xb] * sx;
        const bot = lat[yb + xa] * (1 - sx) + lat[yb + xb] * sx;
        out[y * size + x] += (top * (1 - sy) + bot * sy) * amp;
      }
    }
    total += amp;
    amp *= persistence;
  }
  for (let i = 0; i < out.length; i++) out[i] /= total;
  return out;
}

// Build a canvas texture from a per-pixel function returning [r,g,b] 0..255.
function paint(size, fn, { srgb = false, repeat = true } = {}) {
  const [c, g] = makeCanvas(size, size);
  const img = g.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      const [r, gg, b] = fn(i, x, y);
      img.data[i * 4] = r;
      img.data[i * 4 + 1] = gg;
      img.data[i * 4 + 2] = b;
      img.data[i * 4 + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  return { canvas: c, ctx: g, size, srgb, repeat };
}

function toTexture({ canvas, srgb, repeat }) {
  const t = new THREE.CanvasTexture(canvas);
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

const clamp255 = (v) => Math.max(0, Math.min(255, v));

// Wet asphalt: dark speckled surface, cracks, and glossy puddle patches (via roughness).
export function asphaltTextures() {
  const S = 512;
  const fine = noiseField(S, 11, 5, 16, 0.55);
  const mid = noiseField(S, 12, 4, 6, 0.5);
  const puddle = noiseField(S, 13, 3, 3, 0.5);
  const r = rng(21);
  const isPuddle = (i) => puddle[i] > 0.56;

  const map = paint(S, (i) => {
    const v = 24 + fine[i] * 26 + mid[i] * 14;
    if (isPuddle(i)) return [clamp255(62 + fine[i] * 20), clamp255(68 + fine[i] * 20), clamp255(80 + fine[i] * 20)];
    return [clamp255(v), clamp255(v + 1), clamp255(v + 4)];
  }, { srgb: true });
  // Water is treated as a strong reflector: metalness 1 inside puddles, 0 elsewhere.
  const metal = paint(S, (i) => {
    const v = puddle[i] > 0.56 ? 255 : puddle[i] > 0.5 ? ((puddle[i] - 0.5) / 0.06) * 255 : 0;
    return [clamp255(v), clamp255(v), clamp255(v)];
  });
  const rough = paint(S, (i) => {
    const wet = puddle[i];
    // Puddles are near-mirror; the rest is damp asphalt with some variation.
    let v;
    if (wet > 0.56) v = 18;
    else if (wet > 0.5) v = 18 + ((0.56 - wet) / 0.06) * 132;
    else v = 150 + fine[i] * 70;
    return [clamp255(v), clamp255(v), clamp255(v)];
  });
  const bump = paint(S, (i) => {
    const v = 110 + fine[i] * 70 + mid[i] * 20;
    return [clamp255(v), clamp255(v), clamp255(v)];
  });

  // Cracks and patches drawn on top of colour + bump.
  for (const layer of [map, bump]) {
    const g = layer.ctx;
    g.lineCap = 'round';
    for (let n = 0; n < 26; n++) {
      let x = r() * S;
      let y = r() * S;
      let a = r() * Math.PI * 2;
      g.beginPath();
      g.moveTo(x, y);
      const len = 6 + Math.floor(r() * 18);
      for (let k = 0; k < len; k++) {
        a += (r() - 0.5) * 0.9;
        x += Math.cos(a) * (5 + r() * 9);
        y += Math.sin(a) * (5 + r() * 9);
        g.lineTo(x, y);
      }
      g.strokeStyle = layer === map ? 'rgba(6,7,9,0.85)' : 'rgba(20,20,20,0.9)';
      g.lineWidth = 1 + r() * 1.6;
      g.stroke();
    }
  }
  return { map: toTexture(map), rough: toTexture(rough), bump: toTexture(bump), metal: toTexture(metal) };
}

// Worn metal: scratches, rust blooms. `tint` is a hex colour; rust 0..1.
export function metalTextures(seed, tint = 0x555a62, rust = 0.25) {
  const S = 256;
  const base = noiseField(S, seed, 5, 4, 0.55);
  const rustN = noiseField(S, seed + 1, 4, 5, 0.55);
  const c = new THREE.Color(tint);
  const r = rng(seed + 2);
  const map = paint(S, (i) => {
    const k = 0.55 + base[i] * 0.6;
    let R = c.r * 255 * k;
    let G = c.g * 255 * k;
    let B = c.b * 255 * k;
    const rm = Math.max(0, rustN[i] - (1 - rust) * 0.95) * 3.2;
    if (rm > 0) {
      R = R * (1 - rm * 0.8) + 86 * rm * 0.8;
      G = G * (1 - rm * 0.8) + 54 * rm * 0.8;
      B = B * (1 - rm * 0.8) + 38 * rm * 0.8;
    }
    return [clamp255(R), clamp255(G), clamp255(B)];
  }, { srgb: true });
  const rough = paint(S, (i) => {
    const rm = Math.max(0, rustN[i] - (1 - rust) * 0.95) * 3.2;
    const v = 90 + base[i] * 90 + rm * 90;
    return [clamp255(v), clamp255(v), clamp255(v)];
  });
  const bump = paint(S, (i) => {
    const v = 100 + base[i] * 90;
    return [clamp255(v), clamp255(v), clamp255(v)];
  });
  // Fine scratches.
  for (const layer of [map, rough]) {
    const g = layer.ctx;
    for (let n = 0; n < 90; n++) {
      const x = r() * S;
      const y = r() * S;
      const a = r() * Math.PI;
      const l = 6 + r() * 38;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
      g.strokeStyle = layer === map ? 'rgba(210,214,222,0.12)' : 'rgba(255,255,255,0.18)';
      g.lineWidth = 0.6;
      g.stroke();
    }
  }
  return { map: toTexture(map), rough: toTexture(rough), bump: toTexture(bump) };
}

// Poured concrete for curbs, ledges and barriers.
export function concreteTextures(seed = 40) {
  const S = 256;
  const n1 = noiseField(S, seed, 5, 5, 0.55);
  const n2 = noiseField(S, seed + 1, 4, 14, 0.5);
  const map = paint(S, (i) => {
    const v = 52 + n1[i] * 40 + n2[i] * 16;
    return [clamp255(v), clamp255(v + 1), clamp255(v + 3)];
  }, { srgb: true });
  const bump = paint(S, (i) => {
    const v = 100 + n2[i] * 120;
    return [clamp255(v), clamp255(v), clamp255(v)];
  });
  return { map: toTexture(map), bump: toTexture(bump) };
}

// Fabric weave-ish bump for clothing.
export function fabricBump() {
  const S = 128;
  const n = noiseField(S, 77, 4, 24, 0.6);
  const bump = paint(S, (i, x, y) => {
    const weave = ((x + y) % 4 < 2 ? 14 : 0) + ((x - y + 256) % 4 < 2 ? 10 : 0);
    const v = 110 + n[i] * 60 + weave;
    return [clamp255(v), clamp255(v), clamp255(v)];
  });
  return toTexture(bump);
}

// Building facade tile: 4 columns x 6 floors. Returns map/emissive/rough/bump.
export const FACADE_TILE = { w: 8.8, h: 19.2, cols: 4, rows: 6 };

export function facadeTextures(seed, wallBase = [44, 42, 41], lit = ['#ffcf8a', '#ffb866', '#fff0cf', '#8fd8ff']) {
  const W = 512;
  const H = 1024;
  const { cols, rows } = FACADE_TILE;
  const cw = W / cols;
  const ch = H / rows;
  const r = rng(seed);
  const [cm, gm] = makeCanvas(W, H);
  const [ce, ge] = makeCanvas(W, H);
  const [cr, gr] = makeCanvas(W, H);
  const [cb, gb] = makeCanvas(W, H);

  // Wall base
  gm.fillStyle = `rgb(${wallBase[0]},${wallBase[1]},${wallBase[2]})`;
  gm.fillRect(0, 0, W, H);
  ge.fillStyle = '#000'; ge.fillRect(0, 0, W, H);
  gr.fillStyle = '#e8e8e8'; gr.fillRect(0, 0, W, H);
  gb.fillStyle = '#808080'; gb.fillRect(0, 0, W, H);

  // Masonry courses
  for (let y = 0; y < H; y += 10) {
    gm.fillStyle = 'rgba(0,0,0,0.22)'; gm.fillRect(0, y, W, 1);
    gb.fillStyle = 'rgba(0,0,0,0.5)'; gb.fillRect(0, y, W, 1);
    const off = (y / 10) % 2 ? 0 : 14;
    for (let x = off; x < W; x += 28) {
      gm.fillStyle = 'rgba(0,0,0,0.16)'; gm.fillRect(x, y, 1, 10);
      gb.fillStyle = 'rgba(0,0,0,0.4)'; gb.fillRect(x, y, 1, 10);
    }
  }
  // Brick tone variation
  for (let n = 0; n < 5000; n++) {
    const x = r() * W;
    const y = r() * H;
    const a = r() * 0.12;
    gm.fillStyle = r() < 0.5 ? `rgba(0,0,0,${a})` : `rgba(255,235,210,${a * 0.6})`;
    gm.fillRect(x, y, 6 + r() * 20, 3 + r() * 6);
  }

  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const x = col * cw + cw * 0.16;
      const y = row * ch + ch * 0.2;
      const w = cw * 0.68;
      const h = ch * 0.56;
      // Sill + lintel
      gm.fillStyle = '#35332f'; gm.fillRect(x - 6, y + h, w + 12, 6);
      gb.fillStyle = '#e0e0e0'; gb.fillRect(x - 6, y + h, w + 12, 6);
      gm.fillStyle = '#2c2a27'; gm.fillRect(x - 6, y - 8, w + 12, 8);
      gb.fillStyle = '#d0d0d0'; gb.fillRect(x - 6, y - 8, w + 12, 8);
      // Frame
      gm.fillStyle = '#17181b'; gm.fillRect(x - 3, y - 3, w + 6, h + 6);
      gr.fillStyle = '#6e6e6e'; gr.fillRect(x - 3, y - 3, w + 6, h + 6);
      gb.fillStyle = '#b0b0b0'; gb.fillRect(x - 3, y - 3, w + 6, h + 6);
      // Glass
      const grad = gm.createLinearGradient(x, y, x, y + h);
      grad.addColorStop(0, '#0e141b');
      grad.addColorStop(1, '#06080b');
      gm.fillStyle = grad; gm.fillRect(x, y, w, h);
      gr.fillStyle = '#161616'; gr.fillRect(x, y, w, h);
      gb.fillStyle = '#707070'; gb.fillRect(x, y, w, h);
      // Lit interior (about a fifth of windows)
      if (r() < 0.2) {
        const colr = lit[Math.floor(r() * lit.length)];
        const grd = ge.createLinearGradient(x, y, x, y + h);
        grd.addColorStop(0, colr);
        grd.addColorStop(1, 'rgba(0,0,0,0.65)');
        ge.fillStyle = grd; ge.fillRect(x, y, w, h);
        // blinds
        if (r() < 0.6) {
          const bl = Math.floor(r() * h * 0.7);
          for (let by = 0; by < bl; by += 5) {
            ge.fillStyle = 'rgba(0,0,0,0.55)'; ge.fillRect(x, y + by, w, 2);
          }
        }
        gm.fillStyle = 'rgba(255,220,160,0.10)'; gm.fillRect(x, y, w, h);
      }
      // Mullions
      gm.fillStyle = '#17181b';
      gm.fillRect(x + w / 2 - 2, y, 4, h);
      gm.fillRect(x, y + h * 0.42, w, 4);
      gb.fillStyle = '#b0b0b0';
      gb.fillRect(x + w / 2 - 2, y, 4, h);
      gb.fillRect(x, y + h * 0.42, w, 4);
      // Grime streak below the sill
      const gg = gm.createLinearGradient(0, y + h + 6, 0, y + h + 90);
      gg.addColorStop(0, 'rgba(0,0,0,0.38)');
      gg.addColorStop(1, 'rgba(0,0,0,0)');
      gm.fillStyle = gg; gm.fillRect(x + w * 0.1, y + h + 6, w * 0.8, 84);
    }
    // Floor band
    gm.fillStyle = 'rgba(0,0,0,0.3)'; gm.fillRect(0, row * ch, W, 4);
    gb.fillStyle = '#c8c8c8'; gb.fillRect(0, row * ch, W, 4);
  }
  // Overall dirt: darker toward the bottom of the tile, plus noise speckle.
  const dirt = gm.createLinearGradient(0, H * 0.6, 0, H);
  dirt.addColorStop(0, 'rgba(0,0,0,0)');
  dirt.addColorStop(1, 'rgba(0,0,0,0.28)');
  gm.fillStyle = dirt; gm.fillRect(0, 0, W, H);

  const mk = (cv, srgb) => {
    const t = new THREE.CanvasTexture(cv);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  };
  return { map: mk(cm, true), emissive: mk(ce, true), rough: mk(cr, false), bump: mk(cb, false) };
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

// Neon tube text on a dark backing plate with an outline frame.
export function signTexture(text, color) {
  const [c, g] = makeCanvas(512, 160);
  g.fillStyle = '#07080b';
  g.fillRect(0, 0, 512, 160);
  g.strokeStyle = '#1b1d22';
  g.lineWidth = 6;
  g.strokeRect(5, 5, 502, 150);
  g.font = '700 84px "Arial Narrow", Arial, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.shadowColor = color;
  g.shadowBlur = 22;
  g.fillStyle = color;
  g.fillText(text, 256, 84);
  g.shadowBlur = 0;
  g.strokeStyle = '#fff';
  g.globalAlpha = 0.85;
  g.lineWidth = 2;
  g.strokeText(text, 256, 84);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Dashed road line texture (alpha).
export function roadLineTexture() {
  const [c, g] = makeCanvas(32, 256);
  g.clearRect(0, 0, 32, 256);
  g.fillStyle = 'rgba(190,160,70,0.85)';
  g.fillRect(8, 0, 16, 140);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Vertical fade (bright at the top, clear at the bottom) for light shafts.
export function shaftFadeTexture() {
  const [c, g] = makeCanvas(4, 128);
  const grad = g.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0, '#ffffff');
  grad.addColorStop(0.45, '#555555');
  grad.addColorStop(1, '#000000');
  g.fillStyle = grad;
  g.fillRect(0, 0, 4, 128);
  return new THREE.CanvasTexture(c);
}
