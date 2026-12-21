
// GLDebug.js
const GL_ERRORS = {
  0x0500: 'INVALID_ENUM',
  0x0501: 'INVALID_VALUE',
  0x0502: 'INVALID_OPERATION',
  0x0505: 'OUT_OF_MEMORY',
  0x0506: 'INVALID_FRAMEBUFFER_OPERATION',
  0x9242: 'CONTEXT_LOST_WEBGL'
};

export function wrapGLDebug(gl) {
  return new Proxy(gl, {
    get(target, prop) {
      const val = target[prop];
      if (typeof val !== 'function') return val;
      return function (...args) {
        const res = val.apply(target, args);
        const err = target.getError();
        if (err !== target.NO_ERROR) {
          console.error(`[WebGL Error] ${GL_ERRORS[err] || err} in gl.${String(prop)}()`, args);
          debugger; // Optional: pauses DevTools right at the offending line
        }
        return res;
      };
    }
  });
}

export function assertFinite(arr, label = "Float32Array") {
  const raw = arr.values ?? arr;
  for (let i = 0; i < raw.length; i++) {
    if (!Number.isFinite(raw[i])) {
      console.error(`[NaN/Inf] in ${label} at index ${i}`, raw);
      debugger;
      return false;
    }
  }
  return true;
}
