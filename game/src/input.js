// Keyboard + mouse input. Arrows/WASD steer, Shift/Ctrl throttle, P pause,
// R restart, M mute, Enter/Space/click start. Mouse position steers too:
// moving the pointer left/right banks, up/down pitches (only while playing).

import { KEYS } from './config.js';

export class Input {
  constructor(canvas) {
    this.pressed = new Set();
    this.mouseX = 0.5;
    this.mouseY = 0.5;
    this.mouseActive = false;
    this.anyKey = false;
    this.onFirstGesture = null;
    this._gestureSeen = false;

    const markGesture = () => {
      if (!this._gestureSeen) {
        this._gestureSeen = true;
        if (this.onFirstGesture) this.onFirstGesture();
      }
    };

    window.addEventListener('keydown', (event) => {
      this.pressed.add(event.code);
      this.anyKey = true;
      markGesture();
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(event.code)) {
        event.preventDefault();
      }
    });
    window.addEventListener('keyup', (event) => {
      this.pressed.delete(event.code);
    });
    window.addEventListener('blur', () => {
      this.pressed.clear();
    });
    canvas.addEventListener('mousemove', (event) => {
      const rect = canvas.getBoundingClientRect();
      this.mouseX = (event.clientX - rect.left) / rect.width;
      this.mouseY = (event.clientY - rect.top) / rect.height;
      this.mouseActive = true;
    });
    canvas.addEventListener('mousedown', () => {
      markGesture();
      this.anyKey = true;
    });
  }

  down(list) {
    return list.some((code) => this.pressed.has(code));
  }

  /** Steering axes in [-1, 1]: x = bank right, y = pitch up. */
  axes() {
    let x = 0;
    let y = 0;
    if (this.down(KEYS.left)) x -= 1;
    if (this.down(KEYS.right)) x += 1;
    if (this.down(KEYS.up)) y += 1;
    if (this.down(KEYS.down)) y -= 1;
    if (x === 0 && y === 0 && this.mouseActive) {
      // Mouse steers relative to screen centre; dead zone in the middle.
      const dx = this.mouseX - 0.5;
      const dy = this.mouseY - 0.5;
      if (Math.abs(dx) > 0.08) x = Math.max(-1, Math.min(1, dx * 2.4));
      if (Math.abs(dy) > 0.08) y = Math.max(-1, Math.min(1, -dy * 2.4));
    }
    return { x, y };
  }

  throttleDelta() {
    let d = 0;
    if (this.down(KEYS.throttleUp)) d += 1;
    if (this.down(KEYS.throttleDown)) d -= 1;
    return d;
  }

  consume(codeList) {
    for (const code of codeList) {
      if (this.pressed.has(code)) {
        this.pressed.delete(code);
        return true;
      }
    }
    return false;
  }
}
