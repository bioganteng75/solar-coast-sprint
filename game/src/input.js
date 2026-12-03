// input.js — keyboard + mouse state. Arrow keys / WASD drive, Space brakes,
// R restarts, M mutes, P pauses, Enter starts from the title screen.
// Mouse clicks are exposed as named button hits for the menus.
export function createInput() {
  const keys = new Set();
  const pressed = new Set(); // edge-triggered keys, consumed each frame
  let click = null; // {x, y} in CSS pixels, consumed each frame

  const KEYMAP = {
    ArrowUp: 'up', KeyW: 'up',
    ArrowDown: 'down', KeyS: 'down',
    ArrowLeft: 'left', KeyA: 'left',
    ArrowRight: 'right', KeyD: 'right',
    Space: 'brake',
  };

  function onKeyDown(e) {
    if (KEYMAP[e.code]) {
      e.preventDefault();
      if (!e.repeat) pressed.add(e.code);
      keys.add(e.code);
    } else if (['KeyR', 'KeyM', 'KeyP', 'Enter'].includes(e.code)) {
      if (!e.repeat) pressed.add(e.code);
    }
  }
  function onKeyUp(e) {
    keys.delete(e.code);
  }
  function onMouseDown(e) {
    click = { x: e.clientX, y: e.clientY };
  }
  function onTouchStart(e) {
    const t = e.touches[0];
    if (t) click = { x: t.clientX, y: t.clientY };
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('mousedown', onMouseDown);
  window.addEventListener('touchstart', onTouchStart, { passive: true });

  function held(name) {
    for (const code of keys) if (KEYMAP[code] === name) return true;
    return false;
  }

  return {
    // Driving input for this frame: throttle 0..1, brake 0..1, steer -1..1.
    drive() {
      const throttle = held('up') ? 1 : 0;
      const brake = held('down') || held('brake') ? 1 : 0;
      const steer = (held('left') ? -1 : 0) + (held('right') ? 1 : 0);
      return { throttle, brake, steer };
    },
    wasPressed(code) {
      return pressed.has(code);
    },
    takeClick() {
      const c = click;
      click = null;
      return c;
    },
    endFrame() {
      pressed.clear();
    },
  };
}

// Touch steering zones: left/right halves of the screen steer, holding the
// top half accelerates. Kept tiny — keyboard is the primary control.
export function touchDriveZones() {
  return { left: 0.35, right: 0.65 };
}
