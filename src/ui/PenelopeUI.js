
import { Geometry2D } from "../render/Geometry2D.js";
import { Mat44 } from "../core/Math/Mat.js";
import { MouseButton, Input } from '../core/Input.js'
import { TextAlignment } from '../render/TextBatch.js'
import { AttribLoc } from "../render/Mesh.js";
import { PassID } from "../render/Material.js";
import { Color } from "../core/Color.js";
//
//
//TODO: one class ui for sliders, buttons, radio button, sparkline. minimal, with its own shader. ui widgets are rounded rectangles. add ripple effects and color effects later

export const UITheme = Object.freeze({
  SLATE: 0,
  AMBER: 1,
  LIGHT: 2,
  EMERALD: 3,
  CRIMSON: 4,
  BLUEPRINT: 5
});

const THEMES = [
  { // 0: SLATE
    text:   new Float32Array([0.92, 0.95, 0.98, 1.00]),
    fill:   new Float32Array([0.11, 0.14, 0.20, 0.92]),
    hover:  new Float32Array([0.15, 0.21, 0.30, 0.96]),
    active: new Float32Array([0.14, 0.42, 0.78, 1.00]),
    border: new Float32Array([0.26, 0.33, 0.45, 0.95]),
    accent: new Float32Array([0.28, 0.78, 1.00, 1.00])
  },
  { // 1: AMBER
    text:   new Float32Array([0.96, 0.94, 0.90, 1.00]),
    fill:   new Float32Array([0.13, 0.13, 0.15, 0.94]),
    hover:  new Float32Array([0.20, 0.19, 0.18, 0.98]),
    active: new Float32Array([0.85, 0.48, 0.12, 1.00]),
    border: new Float32Array([0.32, 0.30, 0.28, 0.95]),
    accent: new Float32Array([1.00, 0.68, 0.22, 1.00])
  },
  { // 2: LIGHT
    text:   new Float32Array([0.05, 0.08, 0.14, 1.00]),
    fill:   new Float32Array([0.96, 0.97, 0.99, 0.96]),
    hover:  new Float32Array([0.85, 0.91, 0.98, 0.98]),
    active: new Float32Array([0.68, 0.80, 0.96, 1.00]),
    border: new Float32Array([0.48, 0.56, 0.68, 1.00]),
    accent: new Float32Array([0.10, 0.42, 0.88, 1.00])
  },
  { // 3: EMERALD
    text:   new Float32Array([0.90, 0.97, 0.94, 1.00]),
    fill:   new Float32Array([0.08, 0.14, 0.13, 0.94]),
    hover:  new Float32Array([0.11, 0.21, 0.19, 0.97]),
    active: new Float32Array([0.10, 0.46, 0.36, 1.00]),
    border: new Float32Array([0.20, 0.36, 0.32, 0.95]),
    accent: new Float32Array([0.20, 0.88, 0.66, 1.00])
  },
  { // 4: CRIMSON
    text:   new Float32Array([0.96, 0.95, 0.96, 1.00]),
    fill:   new Float32Array([0.11, 0.10, 0.12, 0.94]),
    hover:  new Float32Array([0.19, 0.14, 0.16, 0.97]),
    active: new Float32Array([0.68, 0.16, 0.24, 1.00]),
    border: new Float32Array([0.32, 0.24, 0.27, 0.95]),
    accent: new Float32Array([0.98, 0.32, 0.42, 1.00])
  },
  { // 5: BLUEPRINT
    text:   new Float32Array([0.88, 0.96, 1.00, 1.00]),
    fill:   new Float32Array([0.06, 0.13, 0.24, 0.94]),
    hover:  new Float32Array([0.09, 0.21, 0.38, 0.97]),
    active: new Float32Array([0.14, 0.45, 0.78, 1.00]),
    border: new Float32Array([0.22, 0.42, 0.68, 0.95]),
    accent: new Float32Array([0.38, 0.85, 1.00, 1.00])
  }
];


export class PenelopeUI
{
  constructor(gfx, input, uiShader, maxBoxes = 256, theme = UITheme.SLATE)
  {
    this.hotID = -1;    //id of the hovered element 
    this.activeID = -1; //id of the clicked/changed element
    this.mouseX = 0;
    this.mouseY = 0;
    this.mouseDx = 0;
    this.mouseDy = 0;
    this.isDown = false;
    this.wasDown = false;
    this.wasPressed = false;
    this.input = input;
    this.textBatch = gfx.createTextBatch();
    this.gfx = gfx;
    this.id = 0;
    this.quadMesh = Geometry2D.createQuad(gfx, 1.0, 1.0);
    this.material = gfx.createMaterial(uiShader);
    this.material.passID = PassID.HUD;
    this.identity = Mat44.identity();
    this.count = 0;
    this.maxBoxes = maxBoxes;
    this.warnSize = false;
    this.attributes = new Float32Array(this.maxBoxes * 16);// (x, y, dx, dy)
    // fill color (r, g, b, a)
    // border color (r, g, b, a)
    // (radius, time to click (later, for ripples), unused, unused)

    this.fontSize = 16;

    this.setTheme(theme);

    this.sparkColor = new Float32Array(4);
  }

  setTheme(theme = UITheme.SLATE)
  {
    const t = THEMES[theme] ?? THEMES[UITheme.SLATE];
    this.textColor   = t.text;
    this.fillTheme   = t.fill;
    this.hoverTheme  = t.hover;
    this.activeTheme = t.active;
    this.borderTheme = t.border;
    this.accentTheme = t.accent;
  }

  begin()
  {
    this.mouseX = this.input.getMouseX();
    this.mouseY = this.input.getMouseY();

    this.mouseDx = this.input.mdX;
    this.mouseDy = this.input.mdY;

    //reset variables
    this.wasDown = this.isDown;
    this.isDown = this.input.isMouseDown(MouseButton.LEFT);
    this.wasPressed = this.input.wasMousePressed(MouseButton.LEFT);

    if(!this.isDown && !this.wasDown) this.activeID = -1;
    this.hotID = -1;
    this.id = 0;
    this.count = 0;
  }

  flush()
  {
    if(this.count === 0) return;
    this.quadMesh.uploadInstanceMatrices(this.attributes, this.count);
    this.gfx.submit(this.quadMesh, this.material, this.identity);
    this.count = 0;
  }

  interact(id, x, y, w, h)
  {
    const w2 = w * 0.5;
    const h2 = h * 0.5;
    if(this.mouseX > x + w2 || this.mouseX < x - w2) return;
    if(this.mouseY > y + h2 || this.mouseY < y - h2) return;

    if(this.wasPressed) this.activeID = id;
    this.hotID = id;
  }

  addButton(x, y, w, h, r = 1, title = "")
  {

    const id = this.id++;
    const wasActive = (id === this.activeID);

    this.interact(id, x, y, w, h)

    const active = (id === this.activeID); 
    const hot = (id === this.hotID);

    const fillColor = active ? this.activeTheme : 
      hot    ? this.hoverTheme  : this.fillTheme;

    const borderColor = hot ? this.accentTheme : this.borderTheme;

    const glow = active ? 1.0 : (hot ? 0.6 : 0.0);

    const success = this.submitBox(x, y, w, h, fillColor, borderColor, r, glow); 

    const clicked = wasActive && !this.isDown && hot;

    if(!success) return clicked;

    if(title !== "")
    {
      let textSize = (active || hot) ? this.fontSize + 2 :this.fontSize;
      this.submitText(title, x, y, TextAlignment.CENTER, this.textColor, textSize, 0.75*w);
    }

    return clicked;
  }

  addSlider(x, y, w, h, minVal = 0, maxVal = 1, val = 0.5*(maxVal+minVal), step = (maxVal - minVal)*0.1, r = Math.min(w*0.5, h*0.5), infinite = false, title = "")
  {
    if(maxVal === minVal) return minVal;
    const id = this.id++;
    this.interact(id, x, y, w, Math.max(h, h * 1.4));

    const active = (id === this.activeID); 
    const hot = (id === this.hotID);
    const xmin = x - w * 0.5;
    const xmax = x + w * 0.5;
    const span = (maxVal - minVal) || 1;

    let knobX;
    if(active)
      knobX = Math.min(xmax, Math.max(xmin, this.mouseX));
    else if(infinite)
      knobX = x;
    else
      knobX = xmin + Math.min(1, Math.max(0, (val-minVal)/span)) * w;            
    const anchorX = infinite ? x : xmin;

    let outVal;
    if(infinite)
    {
      const delta = ((knobX - x) / (w * 0.5)) * (span * 0.5);
      if(step > 0)
      {
        const snappedDelta = Math.round(delta / step) * step;
        knobX = x + (snappedDelta / (span * 0.5)) * w * 0.5;
        outVal = val + snappedDelta;
      }
      else
      {
        outVal = val + delta;
      }
    }
    else
    {
      outVal = minVal + (knobX - xmin)*span/w;

      if(step > 0)
      {
        outVal = Math.min(maxVal, Math.max(minVal, minVal + Math.round((outVal - minVal) / step) * step));
        knobX = xmin + ((outVal - minVal) / span) * w;
      }
    }

    this.drawSliderTrack(x, y, w, h, anchorX, knobX, r, active, hot, true, title, outVal);

    return outVal;
  }

  addProgressBar(x, y, w, h, minVal = 0, maxVal = 1, val = 0.5*(maxVal+minVal), r = Math.min(w*0.5, h*0.5), title = "")
  {
    if(maxVal === minVal) return minVal;
    const id = this.id++;
    
    const xmin = x - w * 0.5;
    const span = (maxVal - minVal) || 1;
    const knobX = xmin + Math.min(1, Math.max(0, (val - minVal)/span))*w;
    this.drawSliderTrack(x, y, w, h, xmin, knobX, r, false, false, false, title, val);

    return val;
  }

  addKnob(x, y, r, minVal = 0, maxVal = 1, value = 0.5, infinite = false, title = "", verticalHandle = false)
  {
    if(maxVal === minVal) return minVal;
    const id = this.id++;
    const d = r * 2;
    this.interact(id, x, y, d, d);

    const active = (id === this.activeID); 
    const hot = (id === this.hotID);
    const fill = active ? this.activeTheme : (hot ? this.hoverTheme : this.fillTheme);
    const border = (active || hot) ? this.accentTheme : this.borderTheme;
    const glow = active ? 1.0 : (hot ? 0.6 : 0.0);
    const span = (maxVal - minVal) || 1;
    const deg2rad = Math.PI / 180;

    if(active)
    {
      if(verticalHandle)
      {
        value += this.mouseDy / 140 * span;
      }
      else
      {
        const tCur = (value - minVal) / span;
        const curAngle = infinite ? (Math.PI * 0.5 - tCur * Math.PI * 2) :
                                    (225 - tCur * 270) * deg2rad;
        const mouseAngle = Math.atan2(this.mouseY - y, this.mouseX - x);
        let dAngle = (curAngle - mouseAngle + Math.PI) % (Math.PI * 2);
        if(dAngle < 0) dAngle += Math.PI * 2;
        dAngle -= Math.PI;
        const sweep = infinite ? (Math.PI * 2) : (270*deg2rad);
        value += dAngle / sweep * span;
      }
    }

    if(!infinite) value = Math.min(maxVal, Math.max(minVal, value));

    const t = (value - minVal) / span;
    const angle = infinite ? (Math.PI * 0.5 - t*Math.PI * 2) :
                             (225 - t * 270) * deg2rad;


    this.drawDial(x, y, r, angle, fill, border, glow, active, hot, title, value);

    return value;
  }

  addWeathervane(x, y, r, minVal = 0, maxVal = 1, value = 0.5, title = "", nLabels = 4)
  {
    const span = (maxVal - minVal) || 1;
    const t = (value - minVal) / span;
    const angle = (Math.PI * 0.5 - t*Math.PI * 2);

    this.drawDial(x, y, r, angle, this.fillTheme, this.borderTheme, 0.0, false, false, title, value);

    if(nLabels > 0)
    {
      const dv = (maxVal - minVal) / nLabels;
      const dtheta = 2 * Math.PI / nLabels;
      const rLabel = r + 20;
      let v = minVal;
      let theta = Math.PI * 0.5;

      for(let i = 0; i<nLabels; i++)
      {
        this.submitText(v.toFixed(2), x + rLabel * Math.cos(theta), y + rLabel * Math.sin(theta), TextAlignment.CENTER, this.textColor);
        v += dv;
        theta -= dtheta;
      }
    }
  }

  addToggle(x, y, w, h, position = false, title = "")
  {
    const id = this.id++;

    const wasActive = (id === this.activeID);
    this.interact(id, x, y, w, h);

    const active = (id === this.activeID); 
    const hot = (id === this.hotID);

    const clicked = wasActive && !this.isDown && hot;

    const borderColor = hot ? this.accentTheme : this.borderTheme;

    const glow = active ? 1.0 : (hot ? 0.6 : 0.0);

    
    let newPos = position;

    if(clicked) newPos = !position;

    const fillColor = newPos ? this.activeTheme : this.fillTheme;
   
    const r = h * 0.5;

    this.submitBox(x, y, w, h, fillColor, borderColor, r, glow); 

    const knobX = newPos ? x + w*0.5 - r : x - w*0.5 + r;

    //switch knob
    this.submitBox(knobX, y, h, h, this.accentTheme, this.textColor, r, glow); 

    if(title !== "")
    {
      let textSize = (active || hot) ? this.fontSize + 2 :this.fontSize;
      const text = newPos ? "[ON]" : "[OFF]";
      this.submitText(`${title} = ${text}`, x + w * 0.5 + 10, y, TextAlignment.LEFT, this.textColor, textSize);
    }    

    return newPos;
  }

  addFoldableMenu(x, y, w, headerH, bodyH, open = true, r = 6, title = "")
  {
    const label = `${open ? "v" : ">"} ${title}`;
    if(this.addButton(x, y, w, headerH, r, label)) open = !open;

    if(open && bodyH > 0)
    {
      const bodyY = y - headerH * 0.5 - bodyH * 0.5 - 4;
      this.submitBox(x, bodyY, w, bodyH, this.fillTheme, this.borderTheme, r, 0.0);
    }

    return open;
  }

  //n = number points 
  addSparkline(x, y, w, h, data, n, r = Math.min(w*0.5,h*0.5), title = "", stats = true)
  {
    const id = this.id++;
    this.interact(id, x, y, w, h);

    const hot = (id === this.hotID);

    const glow = hot ? 0.6 : 0.0;
    const fillColor = hot ? this.hoverTheme  : this.fillTheme;
    const borderColor = hot ? this.accentTheme : this.borderTheme;

    this.submitBox(x, y, w, h, fillColor, borderColor, r, glow);

    const count = data ? Math.min(n, data.length) : 0;
   
    let min = count > 0 ? data[0] : 0;
    let max = count > 0 ? data[0] : 0;

    if(count > 0)
    {
      for(let i = 1; i<count; i++)
      {
        min = Math.min(min, data[i]);
        max = Math.max(max, data[i]);
      }

      const range = (max - min) || 1;
      const pad = 4;
      const innerW = Math.max(1, w - pad*2);
      const innerH = Math.max(1, h - pad*2);
      const xmin = x - innerW *0.5;
      const ymin = y - innerH *0.5;
      const dx = innerW / count;
      const barW = Math.max(1, dx*0.78);

      const cmin = this.borderTheme;
      const cmax = this.accentTheme;
      const color = this.sparkColor;

      for(let i = 0; i<count; i++)
      {
        const alpha = (data[i] - min) / range;
        const barH = Math.max(2, alpha * innerH);

        if(alpha === 0) continue;

        color[0] = alpha * cmax[0] + (1-alpha) * cmin[0]; 
        color[1] = alpha * cmax[1] + (1-alpha) * cmin[1]; 
        color[2] = alpha * cmax[2] + (1-alpha) * cmin[2]; 
        color[3] = alpha * cmax[3] + (1-alpha) * cmin[3]; 

        const x0 = xmin + dx * (i + 0.5);
        const y0 = ymin + barH * 0.5;
        this.submitBox(x0, y0, barW, barH, color, color, Math.min(2, barW*0.5), 0);
      }
    }

    const textSize = this.fontSize;
    if(title != "")
      this.submitText(title, x, y + h * 0.5 + textSize * 0.85, TextAlignment.CENTER, this.textColor, textSize);

    if(stats && count > 0)
    {
      const last = data[count - 1]
      const text = `value = ${last.toFixed(2)} min = ${min.toFixed(2)} max = ${max.toFixed(2)}`;
      this.submitText(text, x, y - h * 0.5 -textSize * 0.85, TextAlignment.CENTER, this.textColor, textSize - 2);
    }
  }

  add2DPad(x, y, w, h, minVal, maxVal, val, r = 5, title = "", infinite = false)
  {
    const id = this.id++;
    this.interact(id, x, y, w, h);

    const active = (id === this.activeID); 
    const hot = (id === this.hotID);
    const glow = hot ? 0.6 : 0.0;
    const fillColor = hot ? this.hoverTheme  : this.fillTheme;
    const borderColor = hot ? this.accentTheme : this.borderTheme;
    const xmin = x - w * 0.5;
    const xmax = x + w * 0.5;
    const ymin = y - h * 0.5;
    const ymax = y + h * 0.5;
    const span = (maxVal - minVal) || 1;

    let knobX;
    let knobY;
    if(active)
    {
      knobX = Math.min(xmax, Math.max(xmin, this.mouseX));
      knobY = Math.min(ymax, Math.max(ymin, this.mouseY));
    }
    else if(infinite)
    {
      knobX = x;
      knobY = y;
    }
    else
    {
      knobX = xmin + Math.min(1, Math.max(0, (val[0]-minVal)/span)) * w;
      knobY = ymin + Math.min(1, Math.max(0, (val[1]-minVal)/span)) * h;
    }

    if(infinite)
    {
      const deltaX = ((knobX - x) / (w * 0.5)) * (span * 0.5);
      const deltaY = ((knobY - y) / (h * 0.5)) * (span * 0.5);
      val[0] += deltaX;
      val[1] += deltaY;
    }
    else
    {
      val[0] = minVal + (knobX - xmin)*span/w;
      val[1] = minVal + (knobY - ymin)*span/h;
    }

    this.draw2DPad(x, y, w, h, knobX, knobY, r, active, hot, title, val);

    return val;

  }


  //helper function to draw slider-like widgets
  drawSliderTrack(x, y, w, h, anchorX, knobX, r, active, hot, showKnob, title, outVal, knobSize = h * 1.4)
  {
    const barFill = hot || active ? this.hoverTheme : this.fillTheme;
    const borderColor = hot || active ? this.accentTheme : this.borderTheme;
    const glow = active ? 1.0 : (hot ? 0.6 : 0.0);
    
    //slider bar
    this.submitBox(x, y, w, h, barFill, borderColor, r, 0.0); 

    const fillW = Math.abs(knobX - anchorX);
    if(fillW > 1)
      this.submitBox((anchorX + knobX)*0.5, y, fillW, h, this.activeTheme, borderColor, r, 0.0);
    
    //slider knob
    if(showKnob)
    {
      this.submitBox(knobX, y, knobSize, knobSize, this.accentTheme, this.textColor, knobSize * 0.5, glow); 
    }

    if(title !== "")
    {
      const textSize = (active || hot) ? this.fontSize + 2 :this.fontSize;
      const label = outVal !== null ? `${title} = ${outVal.toFixed(2)}` : title;
      this.submitText(label, x, y + h*1.35, TextAlignment.CENTER, this.textColor, textSize);
    }
  }

  drawDial(x, y, r, angle, fill, border, glow, active, hot, title, value)
  {
    const d = r * 2;

    this.submitBox(x, y, d, d, fill, border, r, glow);

    const dotR = r * 0.6;
    let dotSize = Math.max(5, r*0.3);
    if(active || hot) dotSize += 2;

    this.submitBox(x + Math.cos(angle) * dotR, y + Math.sin(angle)*dotR, dotSize, dotSize, this.accentTheme, this.textColor, dotSize * 0.5, glow);

    if(title !== "")
    {
      const textSize = (active || hot) ? this.fontSize + 1 : this.fontSize;
      const label = value !== null ? `${title} = ${value.toFixed(2)}` : title;
      this.submitText(label, x, y - r - textSize*0.85, TextAlignment.CENTER, this.textColor, textSize);
    }
  }

  draw2DPad(x, y, w, h, knobX, knobY, r, active, hot, title, val)
  {
    const barFill = hot || active ? this.hoverTheme : this.fillTheme;
    const borderColor = hot || active ? this.accentTheme : this.borderTheme;
    const glow = active ? 1.0 : (hot ? 0.6 : 0.0);

    //background and crosshair
    this.submitBox(x, y, w, h, barFill, borderColor, r, 0.0); 
    this.submitBox(x, y, Math.max(1, w-12), 1.5, this.borderTheme, this.borderTheme, 0, 0.0); 
    this.submitBox(x, y, 1.5, Math.max(1, h-12), this.borderTheme, this.borderTheme, 0, 0.0); 

    //knob
    const knobSize = Math.max(10, Math.min(w, h)) * 0.15;
    this.submitBox(knobX, knobY, knobSize, knobSize, this.accentTheme, this.textColor, knobSize * 0.5, glow); 

    if(title !== "")
    {
      const textSize = (active || hot) ? this.fontSize + 2 :this.fontSize;
      const label = val !== null ? `${title} = ${val[0].toFixed(2)}, ${val[1].toFixed(2)}` : title;
      this.submitText(label, x, y + h * 0.5 + this.fontSize * 0.9, TextAlignment.CENTER, this.textColor, textSize);
    }
  }

  submitText(text, x, y, alignment, color = this.textColor, size = this.fontSize, width = 0)
  {
    this.textBatch.draw(text, x, y - size * 0.5, size, alignment, color, 0, width);
  }

  submitBox(x, y, w, h, fill, border, radius, glow = 0.0)
  {
    if(this.count >= this.maxBoxes)
    {
      if(!this.warnSize)
      {
        console.warn(`PenelopeUI.submitBox: ${this.maxBoxes} reached, extra widgets skipped. Consider increasing the max number of boxes`);
        this.warnSize = true;
      }
      return false;
    }

    let b = this.count * 16;
    this.attributes[b + 0] = x - w * 0.5;
    this.attributes[b + 1] = y - h * 0.5;
    this.attributes[b + 2] = w;
    this.attributes[b + 3] = h;

    this.attributes[b + 4] = fill[0];
    this.attributes[b + 5] = fill[1];
    this.attributes[b + 6] = fill[2];
    this.attributes[b + 7] = fill[3];

    this.attributes[b + 8] = border[0];
    this.attributes[b + 9] = border[1];
    this.attributes[b + 10] = border[2];
    this.attributes[b + 11] = border[3];

    this.attributes[b + 12] = radius;
    this.attributes[b + 13] = 0.0;
    this.attributes[b + 14] = glow;

    this.count++;

    return true;
  }

  destroy()
  {
    this.quadMesh.destroy();
    this.material.destroy();
  }
}




