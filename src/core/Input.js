

export const MouseButton = Object.freeze({
  LEFT: 0,
  MIDDLE: 1,
  RIGHT: 2,
  BACK: 3,
  FORWARD: 4,
});

// Physical key codes (layout-independent: AZERTY ZQSD == QWERTY WASD)
export const KeyCode = Object.freeze({
  UNKNOWN: 0,
  // Letters
  KeyA: 1, KeyB: 2, KeyC: 3, KeyD: 4, KeyE: 5, KeyF: 6, KeyG: 7,
  KeyH: 8, KeyI: 9, KeyJ: 10, KeyK: 11, KeyL: 12, KeyM: 13, KeyN: 14,
  KeyO: 15, KeyP: 16, KeyQ: 17, KeyR: 18, KeyS: 19, KeyT: 20, KeyU: 21,
  KeyV: 22, KeyW: 23, KeyX: 24, KeyY: 25, KeyZ: 26,
  // Digits (top row)
  Digit0: 27, Digit1: 28, Digit2: 29, Digit3: 30, Digit4: 31,
  Digit5: 32, Digit6: 33, Digit7: 34, Digit8: 35, Digit9: 36,
  // Numpad
  Numpad0: 37, Numpad1: 38, Numpad2: 39, Numpad3: 40, Numpad4: 41,
  Numpad5: 42, Numpad6: 43, Numpad7: 44, Numpad8: 45, Numpad9: 46,
  NumpadAdd: 47, NumpadSubtract: 48, NumpadMultiply: 49, NumpadDivide: 50,
  NumpadDecimal: 51, NumpadEnter: 52,
  // Navigation & Editing
  ArrowUp: 53, ArrowDown: 54, ArrowLeft: 55, ArrowRight: 56,
  Home: 57, End: 58, PageUp: 59, PageDown: 60,
  Insert: 61, Delete: 62, Backspace: 63, Tab: 64, Enter: 65, Escape: 66, Space: 67,
  // Modifiers
  ShiftLeft: 68, ShiftRight: 69,
  ControlLeft: 70, ControlRight: 71,
  AltLeft: 72, AltRight: 73,
  MetaLeft: 74, MetaRight: 75,
  // Function keys
  F1: 76, F2: 77, F3: 78, F4: 79, F5: 80, F6: 81,
  F7: 82, F8: 83, F9: 84, F10: 85, F11: 86, F12: 87,
  // Punctuation
  Minus: 88, Equal: 89, BracketLeft: 90, BracketRight: 91,
  Backslash: 92, Semicolon: 93, Quote: 94, Backquote: 95,
  Comma: 96, Period: 97, Slash: 98,
  MAX_KEYS: 128,
});


const CODE_TO_ID = new Map();
for(const [name, id] of Object.entries(KeyCode))
{
  if(name !== 'UNKNOWN' && name !== 'MAX_KEYS')
  {
    CODE_TO_ID.set(name, id);
  }
}

const MCODE_TO_ID = new Map();
for(const [name, id] of Object.entries(MouseButton))
{
  MCODE_TO_ID.set(name, id);
}

export class Input
{
  constructor(pointerTarget, keyTarget = window)
  {
    this.keyTarget = keyTarget;
    this.pointerTarget = pointerTarget;

    this.kDown = new Uint8Array(KeyCode.MAX_KEYS);
    this.kPressed = new Uint8Array(KeyCode.MAX_KEYS);
    this.kReleased = new Uint8Array(KeyCode.MAX_KEYS);
    
    this.mDown = new Uint8Array(8);
    this.mPressed = new Uint8Array(8);
    this.mReleased = new Uint8Array(8);

    this.mX = 0;
    this.mY = 0;
    this.mdX = 0;
    this.mdY = 0;
    this.mClickX = 0;
    this.mClickY = 0;
    this.wheelX = 0;
    this.wheelY = 0;
    this.hasMousePos = false;

    this._onKeyDown = this.onKeyDown.bind(this);
    this._onKeyUp = this.onKeyUp.bind(this);
    this._onBlur = this.reset.bind(this);

    this._onMouseMove = this.onMouseMove.bind(this);
    this._onMouseDown = this.onMouseDown.bind(this);
    this._onMouseUp = this.onMouseUp.bind(this);
    this._onContextMenu = this.onContextMenu.bind(this);
    this._onWheel = this.onWheel.bind(this);

    keyTarget.addEventListener('keydown', this._onKeyDown);
    keyTarget.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('blur', this._onBlur);
    this.pointerTarget.addEventListener('mousemove', this._onMouseMove);
    this.pointerTarget.addEventListener('mousedown', this._onMouseDown);
    window.addEventListener('mouseup', this._onMouseUp);
    this.pointerTarget.addEventListener('wheel', this._onWheel,{passive:false});
    this.pointerTarget.addEventListener('contextmenu', this._onContextMenu);
  }

  onKeyDown(e)
  {
    if(e.repeat) return;
    const id = this.getKeyCode(e.code);
    if(id <= 0) return;
    if(this.kDown[id] === 0)
    {
      this.kPressed[id] = 1;
      this.kDown[id] = 1;
    }
  }

  onKeyUp(e)
  {
    const id = this.getKeyCode(e.code);
    if(id <= 0) return;
    if(this.kDown[id] === 1)
    {
      this.kReleased[id] = 1;
      this.kDown[id] = 0;
    }
  }

  onMouseMove(e)
  {
    let x = e.clientX;
    let y = e.clientY;
    if(this.pointerTarget instanceof HTMLElement)
    {
      const rect = this.pointerTarget.getBoundingClientRect();
      x -= rect.left;
      y -= rect.top;
    }
    if(this.hasMousePos)
    {
      this.mdX += x - this.mX;
      this.mdY += y - this.mY;
    }
    this.mX = x;
    this.mY = y;
    this.hasMousePos = true;
  }

  onMouseDown(e)
  {
    if(e.repeat) return;
    const id = this.getMouseCode(e.button);
    if(id  < 0 || id > 7) return;
    if(this.mDown[id] === 0)
    {
      this.mDown[id] = 1;
      this.mPressed[id] = 1;
      this.mClickX = this.mX;
      this.mClickY = this.mY;
    }
  }

  onMouseUp(e)
  {
    const id = this.getMouseCode(e.button);
    if(id < 0 || id > 7) return;
    if(this.mDown[id] === 1)
    {
      this.mDown[id] = 0;
      this.mReleased[id] = 1;
    }
  }

  onWheel(e)
  {
    e.preventDefault();
    this.wheelX += e.deltaX;
    this.wheelY += e.deltaY;
  }

  onContextMenu(e)
  {
    e.preventDefault();
  }

  getKeyCode(key)
  {
    return typeof key === 'number' ? key : (CODE_TO_ID.get(key) ?? 0);
  }

  getMouseCode(key)
  {
    return typeof key === 'number' ? key : (MCODE_TO_ID.get(key) ?? -1);
  }

  isKeyDown(key)
  {
    const id = this.getKeyCode(key);
    return id > 0 && this.kDown[id] === 1;
  }

  wasKeyPressed(key)
  {
    const id = this.getKeyCode(key);
    return id > 0 && this.kPressed[id] === 1;
  }

  wasKeyReleased(key)
  {
    const id = this.getKeyCode(key);
    return id > 0 && this.kReleased[id] === 1;
  }

  isMouseDown(key)
  {
    const id = this.getMouseCode(key);
    return id >= 0 && id < 8 && this.mDown[id] === 1;
  }

  wasMousePressed(key)
  {
    const id = this.getMouseCode(key);
    return id >= 0 && id < 8 && this.mPressed[id] === 1;
  }

  wasMouseReleased(key)
  {
    const id = this.getMouseCode(key);
    return id >= 0 && id < 8 && this.mReleased[id] === 1;
  }

  wasMouseMoved()
  {
    return this.mdX !== 0 || this.mdY !== 0;
  }

  wasWheelMoved()
  {
    return this.wheelX !== 0 || this.wheelY !== 0;
  }

  getMouseX()
  {
    return this.mX;
  }

  getMouseY()
  {
    const h = this.pointerTarget.clientHeight || this.pointerTarget.height || 0;
    return h - this.mY;
  }

  endFrame()
  {
    this.kPressed.fill(0);
    this.kReleased.fill(0);
    this.mPressed.fill(0);
    this.mReleased.fill(0);
    this.mdX = 0;
    this.mdY = 0;
    this.wheelX = 0;
    this.wheelY = 0;
  }

  reset()
  {
    this.endFrame();
    this.kDown.fill(0);
    this.mDown.fill(0);
  }

  destroy()
  {
    this.keyTarget.removeEventListener('keydown', this._onKeyDown);
    this.keyTarget.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('blur', this._onBlur);
    this.pointerTarget.removeEventListener('mousedown', this._onMouseDown);
    window.removeEventListener('mouseup', this._onMouseUp);
    this.pointerTarget.removeEventListener('contextmenu', this._onContextMenu);
    this.pointerTarget.removeEventListener('mousemove', this._onMouseMove);
    this.pointerTarget.removeEventListener('wheel', this._onWheel);
  }

}
