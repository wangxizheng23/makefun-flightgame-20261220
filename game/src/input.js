// Keyboard and mouse input for Aurora Freight: Polar Night. Held keys drive the stick,
// throttle and air-brake every frame; single presses (confirm, pause, restart, mute, drop)
// are consumed as edges so one tap fires once. Mouse drag steers pitch and bank, and a
// click without dragging reports its logical 1280x720 position for buttons.

import { VIEW } from './config.js';

const KEY_GROUPS = {
  left: ['ArrowLeft', 'a', 'A'],
  right: ['ArrowRight', 'd', 'D'],
  pitchUp: ['ArrowUp', 'w', 'W'],
  pitchDown: ['ArrowDown', 's', 'S'],
  thrUp: ['Shift', '+', '=', 'Add'],
  thrDown: ['Control', '-', '_', 'Subtract'],
  brake: [' ', 'Spacebar'],
  drop: ['b', 'B'],
  pause: ['p', 'P', 'Escape'],
  mute: ['m', 'M'],
  restart: ['r', 'R'],
  confirm: ['Enter', ' ', 'Spacebar'],
};

export function createInput(canvas) {
  const held = new Set();
  const edges = new Set();
  const drag = { active: false, moved: false, startX: 0, startY: 0, x: 0, y: 0 };
  let pendingClick = null;

  function logical(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return { x: clientX, y: clientY };
    return {
      x: ((clientX - rect.left) / rect.width) * VIEW.width,
      y: ((clientY - rect.top) / rect.height) * VIEW.height,
    };
  }

  function groupsOf(key) {
    const out = [];
    for (const g of Object.keys(KEY_GROUPS)) {
      if (KEY_GROUPS[g].includes(key)) out.push(g);
    }
    return out;
  }

  function onKeyDown(e) {
    const groups = groupsOf(e.key);
    if (e.key === 'Shift') held.add('Shift');
    if (e.key === 'Control') held.add('Control');
    if (groups.length > 0) {
      if (e.key.startsWith('Arrow') || e.key === ' ' || e.key === 'Spacebar') e.preventDefault();
      if (!e.repeat && !held.has(e.key)) {
        for (const g of groups) edges.add(g);
      }
      held.add(e.key);
    }
    // plus / minus on the main keyboard
    if (e.key === '+' || e.key === '=') held.add('+');
    if (e.key === '-' || e.key === '_') held.add('-');
  }

  function onKeyUp(e) {
    held.delete(e.key);
    if (e.key === 'Shift') held.delete('Shift');
    if (e.key === 'Control') held.delete('Control');
  }

  function onPointerDown(e) {
    const p = logical(e.clientX, e.clientY);
    drag.active = true;
    drag.moved = false;
    drag.startX = p.x;
    drag.startY = p.y;
    drag.x = p.x;
    drag.y = p.y;
    if (canvas.setPointerCapture) {
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        // ignore capture failures
      }
    }
  }

  function onPointerMove(e) {
    if (!drag.active) return;
    const p = logical(e.clientX, e.clientY);
    drag.x = p.x;
    drag.y = p.y;
    if (Math.hypot(p.x - drag.startX, p.y - drag.startY) > 9) drag.moved = true;
  }

  function onPointerUp(e) {
    if (!drag.active) return;
    const p = logical(e.clientX, e.clientY);
    const moved = drag.moved || Math.hypot(p.x - drag.startX, p.y - drag.startY) > 9;
    drag.active = false;
    if (!moved) {
      pendingClick = { x: p.x, y: p.y };
      edges.add('confirm');
    }
    drag.moved = false;
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', () => {
    held.clear();
    drag.active = false;
  });
  canvas.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('pointercancel', () => {
    drag.active = false;
  });
  canvas.style.touchAction = 'none';

  const isHeld = (group) => KEY_GROUPS[group].some((k) => held.has(k));

  return {
    /** Continuous flight controls for this frame. */
    controls() {
      let bank = (isHeld('right') ? 1 : 0) - (isHeld('left') ? 1 : 0);
      let pitch = (isHeld('pitchUp') ? 1 : 0) - (isHeld('pitchDown') ? 1 : 0);
      if (drag.active && drag.moved) {
        if (bank === 0) bank = Math.max(-1, Math.min(1, (drag.x - drag.startX) / 130));
        if (pitch === 0) pitch = Math.max(-1, Math.min(1, -(drag.y - drag.startY) / 100));
      }
      return {
        bank,
        pitch,
        throttle: (isHeld('thrUp') ? 1 : 0) - (isHeld('thrDown') ? 1 : 0),
        brake: isHeld('brake'),
      };
    },
    /** True once per press; consumes the edge. */
    pressed(action) {
      if (!edges.has(action)) return false;
      edges.delete(action);
      return true;
    },
    /** Logical click position once per click; consumes it. */
    takeClick() {
      const c = pendingClick;
      pendingClick = null;
      return c;
    },
    clearEdges() {
      edges.clear();
    },
    /** For tests and debugging: whether the stick is currently deflected by mouse drag. */
    dragState() {
      return { active: drag.active, moved: drag.moved, dx: drag.x - drag.startX, dy: drag.y - drag.startY };
    },
  };
}
