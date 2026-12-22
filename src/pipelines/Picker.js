// @ts-check
import { UniformList, UniformType, PassID, TextureFormat } from "../../Penelope.js";

export class GPUPicker {
  constructor(gfx, idShader, width = 256, height = 256) {
    this.gfx = gfx;
    this.rt = gfx.createRenderTarget(width, height, TextureFormat.RGBA8, true, 1.0);

    // Register u_pickId as a per-draw model uniform on idShader
    idShader.ignoreUniform("u_pickId");
    idShader.uModelLocations.set("u_pickId", idShader.getUniformLocation("u_pickId"));

    this.material = gfx.createMaterial(idShader, PassID.OPAQUE);

    this._idBuf = new ArrayBuffer(4);
    this._idU32 = new Uint32Array(this._idBuf);
    this._idU8 = new Uint8Array(this._idBuf);

    this._pool = [];
    this._cursor = 0;
    this._zeroClear = new Float32Array([0, 0, 0, 0]);
  }

  resize(width, height) {
    this.rt.resize(width, height);
  }

  submit(mesh, modelMatrix, objectId) {
    let slot = this._pool[this._cursor];
    if (!slot) {
      const color = new Float32Array(4);
      const list = new UniformList();
      list.addUniform(UniformType.VEC4, "u_pickId", color);
      this._pool[this._cursor] = slot = { list, color };
    }
    this._cursor++;

    this._idU32[0] = objectId;
    slot.color[0] = this._idU8[0] / 255;
    slot.color[1] = this._idU8[1] / 255;
    slot.color[2] = this._idU8[2] / 255;
    slot.color[3] = objectId > 0 ? 1.0 : 0.0;
    slot.list.setUniform("u_pickId", slot.color);

    this.gfx.submit(mesh, this.material, modelMatrix, slot.list);
  }

  pick(camera, screenX, screenY, clientW, clientH) {
    if (this._cursor === 0 || clientW <= 0 || clientH <= 0) {
      this._cursor = 0;
      return 0;
    }

    const prevX = camera.screenX;
    const prevY = camera.screenY;
    const prevW = camera.width;
    const prevH = camera.height;
    const prevDpr = camera.pixelRatio;
    const prevClear = camera.clearColor;

    camera.clearColor = this._zeroClear;
    camera.setViewport(0, 0, this.rt.width, this.rt.height, 1.0);

    this.gfx.renderer.render(camera, { targetRenderTarget: this.rt});

    camera.clearColor = prevClear;
    camera.setViewport(prevX, prevY, prevW, prevH, prevDpr);
    this._cursor = 0;

    const px = Math.floor(Math.min(1, Math.max(0, screenX / clientW)) * (this.rt.width - 1));
    const py = Math.floor(Math.min(1, Math.max(0, 1 - screenY / clientH)) * (this.rt.height - 1));

    this.rt.readPixel(px, py, this._idU8);

    if (this._idU8[3] === 0) return 0;
    this._idU8[3] = 0;
    return this._idU32[0];
  }

  destroy() {
    this.rt.destroy();
    this.material.destroy();
    this._pool.length = 0;
  }
}

