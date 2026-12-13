// Keyboard + mouse state.
// - down(): is a key currently held
// - pressed(): was it pressed since the last frame (edge trigger)
// - axis(): movement vector
export class Input {
  constructor() {
    this.keys = new Set();
    this.edge = new Set();
    this.mouse = { x: 0, y: 0 }; // normalized device coords
    window.addEventListener('keydown', (e) => {
      if (!e.repeat) this.edge.add(e.code);
      this.keys.add(e.code);
      if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());
    window.addEventListener('pointermove', (e) => {
      this.mouse.x = (e.clientX / window.innerWidth) * 2 - 1;
      this.mouse.y = -(e.clientY / window.innerHeight) * 2 + 1;
    });
    window.addEventListener('pointerdown', (e) => {
      this.mouse.x = (e.clientX / window.innerWidth) * 2 - 1;
      this.mouse.y = -(e.clientY / window.innerHeight) * 2 + 1;
      if (e.button === 0) this.edge.add('Mouse0');
      if (e.button === 2) this.edge.add('Mouse2');
    });
    window.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  down(...codes) {
    return codes.some((c) => this.keys.has(c));
  }

  pressed(...codes) {
    return codes.some((c) => this.edge.has(c));
  }

  endFrame() {
    this.edge.clear();
  }

  // Returns {x, y} in -1..1 where +y is "up the screen" (away from camera).
  axis() {
    let x = 0;
    let y = 0;
    if (this.down('KeyD', 'ArrowRight')) x += 1;
    if (this.down('KeyA', 'ArrowLeft')) x -= 1;
    if (this.down('KeyW', 'ArrowUp')) y += 1;
    if (this.down('KeyS', 'ArrowDown')) y -= 1;
    const len = Math.hypot(x, y);
    if (len > 1) {
      x /= len;
      y /= len;
    }
    return { x, y };
  }
}
