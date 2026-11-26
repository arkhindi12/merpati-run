// Keyboard and mouse: the pilot flies with the arrow keys and throttle keys, and
// clicks the title screen's mission cards. One frame's worth of actions is taken
// with takeActions(); held keys are read every step with the axis getters.
export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_MUTE = 4;
export const ACTION_GEAR = 8;
export const ACTION_RESTART = 16;

const KEY_ACTIONS = {
  Space: ACTION_CONFIRM,
  Enter: ACTION_CONFIRM,
  KeyP: ACTION_PAUSE,
  Escape: ACTION_PAUSE,
  KeyM: ACTION_MUTE,
  KeyG: ACTION_GEAR,
  KeyR: ACTION_RESTART,
};

export function createInput(canvas) {
  const held = new Set();
  let queued = 0;
  let click = null;

  function onKeyDown(event) {
    if (event.repeat) return;
    held.add(event.code);
    const action = KEY_ACTIONS[event.code];
    if (action) {
      queued |= action;
      event.preventDefault();
    }
    if (event.code.startsWith('Arrow')) event.preventDefault();
    // Mission shortcuts 1/2/3 are read as plain keys by the title screen.
    if (event.code === 'Digit1' || event.code === 'Digit2' || event.code === 'Digit3') {
      queued |= ACTION_CONFIRM;
    }
  }

  function onKeyUp(event) {
    held.delete(event.code);
  }

  function onPointerDown(event) {
    const rect = canvas.getBoundingClientRect();
    click = {
      x: ((event.clientX - rect.left) / rect.width) * 1280,
      y: ((event.clientY - rect.top) / rect.height) * 720,
    };
    queued |= ACTION_CONFIRM;
  }

  function onBlur() {
    held.clear();
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
  canvas.addEventListener('pointerdown', onPointerDown);

  return {
    /** -1 (nose down) .. 1 (nose up), from ArrowUp/ArrowDown. */
    pitchAxis() {
      const up = held.has('ArrowUp') ? 1 : 0;
      const down = held.has('ArrowDown') ? 1 : 0;
      return up - down;
    },
    /** -1 (bank left) .. 1 (bank right), from ArrowLeft/ArrowRight. */
    rollAxis() {
      const right = held.has('ArrowRight') ? 1 : 0;
      const left = held.has('ArrowLeft') ? 1 : 0;
      return right - left;
    },
    /** -1 (throttle down) .. 1 (throttle up), from S/W or Control/Shift. */
    throttleAxis() {
      const up = held.has('KeyW') || held.has('ShiftLeft') || held.has('ShiftRight') ? 1 : 0;
      const down = held.has('KeyS') || held.has('ControlLeft') || held.has('ControlRight') ? 1 : 0;
      return up - down;
    },
    /** Which mission number key (1-3) is held, or 0. */
    missionKey() {
      if (held.has('Digit1')) return 1;
      if (held.has('Digit2')) return 2;
      if (held.has('Digit3')) return 3;
      return 0;
    },
    /** Actions queued since the last call, then cleared. */
    takeActions() {
      const actions = queued;
      queued = 0;
      return actions;
    },
    /** The last pointer click in logical 1280x720 coordinates, then cleared. */
    takeClick() {
      const at = click;
      click = null;
      return at;
    },
  };
}
