// Keyboard + mouse state.
// - down(): is a key currently held
// - pressed(): was it pressed since the last frame (edge trigger)
// - axis(): movement vector
export class Input {
  constructor() {
    this.keys = new Set();
    this.edge = new Set();
    this.look = { x: 0, y: 0 }; // accumulated mouse movement since last read
    this.locked = false;
    window.addEventListener('keydown', (e) => {
      if (!e.repeat) this.edge.add(e.code);
      this.keys.add(e.code);
      if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());
    window.addEventListener('mousemove', (e) => {
      if (document.pointerLockElement) {
        this.look.x += e.movementX;
        this.look.y += e.movementY;
      }
    });
    document.addEventListener('pointerlockchange', () => {
      this.locked = !!document.pointerLockElement;
      const hint = document.getElementById('lockhint');
      if (hint) hint.style.display = this.locked ? 'none' : 'block';
    });
    window.addEventListener('pointerdown', (e) => {
      if (!document.pointerLockElement) {
        // First click captures the mouse for looking around.
        const canvas = document.querySelector('canvas');
        if (canvas && canvas.requestPointerLock) canvas.requestPointerLock();
        return;
      }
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

  // Mouse movement since the last call.
  takeLook() {
    const l = { x: this.look.x, y: this.look.y };
    this.look.x = 0;
    this.look.y = 0;
    return l;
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
