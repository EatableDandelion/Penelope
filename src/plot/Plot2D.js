import { Color } from "../core/Color.js"
import { TextAlignment } from "../render/TextBatch.js"

export class Curve
{
  constructor(name, color = Color.WHITE, maxPoints = 1024, xvar = "x", yvar = "y")
  {
    this.xvar = xvar;
    this.yvar = yvar;
    this.name = name;
    this.maxPoints = maxPoints;
    this.nbPoints = 0;
    this.x = new Float32Array(maxPoints);
    this.y = new Float32Array(maxPoints);
    this.head = 0;
    this.color = color;
    this.thickness = 2;
    this.visible = true;
    this.type = "line"; // "line", "point"
    this.dirty = true;
  }

  addPoint(x, y)
  {
    let idx = this.head + this.nbPoints;

    if(this.nbPoints < this.maxPoints)
      this.nbPoints++;
    else
      this.head = (this.head + 1) % this.maxPoints;

    if(idx >= this.maxPoints)
    {
      idx -= this.maxPoints;
    }

    this.x[idx] = x;
    this.y[idx] = y;
    this.dirty = true;
  }

  updatePoint(x, y, eps = -1)
  {
    if(this.nbPoints === 0) return;

    let closest = this.head;
    let d = Math.abs(this.x[closest] - x);
    for(let i = 1; i<this.nbPoints; i++)
    {
      const idx = (i + this.head) % this.maxPoints;
      const d0 = Math.abs(this.x[idx] - x);
      if(d0 < d)
      {
        closest = idx;
        d = d0;
      }
    }
    if(eps < 0 || d < eps)
    {
      this.x[closest] = x;
      this.y[closest] = y;
    }
    this.dirty = true;
  }

  getBounds(out4)
  {
    let xmin = Infinity;
    let xmax = -Infinity;
    let ymin = Infinity;
    let ymax = -Infinity;

    for(let i = 0; i<this.nbPoints; i++)
    {
      const idx = (i + this.head) % this.maxPoints;
      xmin = Math.min(xmin, this.x[idx]); 
      xmax = Math.max(xmax, this.x[idx]); 
      ymin = Math.min(ymin, this.y[idx]); 
      ymax = Math.max(ymax, this.y[idx]); 
    }

    out4[0] = xmin;
    out4[1] = xmax;
    out4[2] = ymin;
    out4[3] = ymax;

    return out4;
  }

  clear()
  {
    this.nbPoints = 0;
    this.head = 0;
    this.dirty = true;
  }
}

export class Plot2D
{
  constructor(gfx, options = {})
  {
    this.gfx = gfx;
    this.lineBatch = gfx.createLineBatch();
    this.textBatch = gfx.createTextBatch();
    this.curves = []; 

    //Metrics on the data itself
    this.xmin = 0;
    this.xmax = 1;
    this.ymin = 0;
    this.ymax = 1;
    this.bounds = new Float32Array(4);
    this.xTicksMax = options.xTicksMax ?? 11;
    this.yTicksMax = options.yTicksMax ?? 11;
    this.rangeX = this.xmax - this.xmin;
    this.rangeY = this.ymax - this.ymin;
    this.dx = this.rangeX / this.xTicksMax;
    this.dy = this.rangeY / this.yTicksMax;
   
    //Position and size of the plotting box
    this.xScreenMin = options.x ?? 20;
    this.yScreenMin = options.y ?? 20;
    this.width = options.width ?? 150;
    this.height = options.height ?? 100;
    this.xScreenMax = this.xScreenMin + this.width;
    this.yScreenMax = this.yScreenMin + this.height;
    this.dxScreen = this.width / this.xTicksMax;
    this.dyScreen = this.height / this.yTicksMax;
    this.tickOffset = 10; // offset, in pixels from the axis to the ticks

    this.legend = options.legend ?? true;
    this.axesColor = options.axesColor ?? Color.BLUE;
    this.axesThickness = options.axesThickness ?? 2.0;
    this.tickFontSize = options.tickFontSize ?? 12;
    this.legendFontSize = options.legendFontSize ?? 12;
    this.axesFontSize = options.axesFontSize ?? 12;
    this.titleFontSize = options.titleFontSize ?? 16;

    this.autoscaleX = options.autoscaleX ?? true;
    this.autoscaleY = options.autoscaleY ?? true;
    this.title = options.title ?? "";
    this.xTitle = options.xTitle ?? "";
    this.yTitle = options.yTitle ?? "";

    this.xWindow = options.xWindow ?? 0; //size of the sliding window in x
  }

  addCurve(name, color = Color.WHITE, maxPoints = 1024, xvar = "", yvar = "")
  {
    let curve = new Curve(name, color, maxPoints, xvar, yvar);
    this.curves.push(curve);
    return curve;
  }

  setRect(x, y, width, height)
  {
    this.xScreenMin = x;
    this.yScreenMin = y;
    this.width = width;
    this.height = height;
    this.xScreenMax = x + width;
    this.yScreenMax = y + height;

    return this;
  }

  setXRange(xmin, xmax)
  {
    this.xmin = xmin;
    this.xmax = xmax;
    this.autoscaleX = false;
    this.rangeX = this.xmax - this.xmin;
    this.dx = this.niceSteps(this.rangeX, this.xTicksMax);
  }

  setYRange(ymin, ymax)
  {
    this.ymin = ymin;
    this.ymax = ymax;
    this.autoscaleY = false;
    this.rangeY = this.ymax - this.ymin;
    this.dy = this.niceSteps(this.rangeY, this.yTicksMax);
  }

  clear()
  {
    for(let i = 0; i<this.curves.length; i++)
      this.curves[i].clear();
  }

  autoscale()
  {
    if(!this.autoscaleX && !this.autoscaleY) return;

    let xmin = this.xmin;
    let xmax = this.xmax;
    let ymin = this.ymin;
    let ymax = this.ymax;

    let first = true;
    for(let c = 0; c<this.curves.length; c++)
    {
      const curve = this.curves[c];

      if(!curve.visible) continue;
      if(curve.nbPoints === 0) continue;

      curve.getBounds(this.bounds);

      if(first)
      {
        xmin = this.bounds[0];
        xmax = this.bounds[1];
        ymin = this.bounds[2];
        ymax = this.bounds[3];
        first = false;
      }
      else
      {
        xmin = Math.min(xmin, this.bounds[0]);
        xmax = Math.max(xmax, this.bounds[1]);
        ymin = Math.min(ymin, this.bounds[2]);
        ymax = Math.max(ymax, this.bounds[3]);
      }
    }

    if(xmin === xmax)
    {
      xmin -= 0.5;
      xmax += 0.5;
    }

    if(ymin === ymax)
    {
      ymin -= 0.5;
      ymax += 0.5;
    }

    if(this.xWindow > 0 && (xmax - xmin) > this.xWindow)
    {
      xmin = xmax - this.xWindow;
    }

    if(this.autoscaleX)
    {
      this.xmin = xmin;
      this.xmax = xmax;
      this.rangeX = this.xmax - this.xmin;
      this.dx = this.niceSteps(this.rangeX, this.xTicksMax);
    }

    if(this.autoscaleY)
    {
      this.ymin = ymin;
      this.ymax = ymax;
      this.rangeY = this.ymax - this.ymin;
      this.dy = this.niceSteps(this.rangeY, this.yTicksMax);
    }
  }

  //Returns round tick intervals
  niceSteps(range, maxTicks)
  {
    if(range <= 0 || !Number.isFinite(range)) return 1.0;
    const roughStep = range / Math.max(maxTicks - 1, 1);
    const mag = Math.pow(10, Math.floor(Math.log10(roughStep)));
    const norm = roughStep / mag;

    let niceNorm;

    if(norm <= 1.5)      niceNorm = 1.0;
    else if(norm <= 3.0) niceNorm = 2.0;
    else if(norm <= 7.0) niceNorm = 5.0;
    else                 niceNorm = 10.0;

    return niceNorm * mag;
  }

  render()
  {
    let rescale = false;
    for(let c = 0; c<this.curves.length; c++)
    {
      if(this.curves[c].dirty)
      {
        rescale = true;
        this.curves[c].dirty = false;
      }
    }

    if(rescale) this.autoscale();

    this.renderCurves();
    this.renderAxes();
    this.renderTicks();
    this.renderLegend();
    this.renderTitles();
  }

  renderCurves()
  {
    for(let c = 0; c<this.curves.length; c++)
    {
      const curve = this.curves[c];

      if(!curve.visible) continue;
      if(curve.nbPoints === 0) continue;
      if(curve.nbPoints < 2 && curve.type == "line") continue;

      let x0 = this.getScreenX(curve.x[curve.head]);
      let y0 = this.getScreenY(curve.y[curve.head]);

      for(let i = 1; i<curve.nbPoints; i++)
      {
        const idx = (curve.head + i) % curve.maxPoints;

        const x1 = this.getScreenX(curve.x[idx]);
        const y1 = this.getScreenY(curve.y[idx]);

        if(x0 < this.xScreenMin)
        {
          if(x1 < this.xScreenMin)
          {
            x0 = x1;
            y0 = y1;           
            continue;
          }
          else
          {
            y0 = y0 + (this.xScreenMin - x0) * (y1 - y0) / (x1 - x0);
            x0 = this.xScreenMin;
          }
        }

        if(x1 > this.xScreenMax)
        {
          if(x0 > this.xScreenMax)
          {
            x0 = x1;
            y0 = y1;           
            continue;
          }
          else
          {
            y1 = y0 + (this.xScreenMax - x0) * (y1 - y0) / (x1 - x0);
            x1 = this.xScreenMax;
          }
        }

        this.lineBatch.draw(x0, y0, x1, y1, curve.thickness, curve.color);

        x0 = x1;
        y0 = y1;
      }
    }
  }

  renderAxes()
  {
    this.lineBatch.draw(this.xScreenMin, this.yScreenMin, 
                        this.xScreenMax, this.yScreenMin, 
                        this.axesThickness, this.axesColor);

    this.lineBatch.draw(this.xScreenMin, this.yScreenMin, 
                        this.xScreenMin, this.yScreenMax, 
                        this.axesThickness, this.axesColor);
  }

  renderTicks()
  {
 
    let x = Math.ceil(this.xmin / this.dx - 1e-9)*this.dx;
    const yLabel = this.yScreenMin - this.tickOffset - this.tickFontSize;
    let yTickLine = this.yScreenMin- this.tickOffset * 0.5;

    while(x <= this.xmax + this.dx * 1e-6)
    {
      const xS = this.getScreenX(x);

      this.textBatch.draw(this.formatTick(x, this.dx), xS, yLabel, 
                          this.tickFontSize, TextAlignment.CENTER, 
                          this.axesColor);

      this.lineBatch.draw(xS, yTickLine, xS, this.yScreenMin, 
                          this.axesThickness, this.axesColor);

      x += this.dx;
    }

    let y = Math.ceil(this.ymin / this.dy - 1e-9)*this.dy;
    const xLabel = this.xScreenMin - this.tickOffset;
    const xTickLine = this.xScreenMin - this.tickOffset * 0.5; 


    while(y <= this.ymax + this.dy * 1e-6)
    {
      const yS = this.getScreenY(y);
      this.textBatch.draw(this.formatTick(y, this.dy), xLabel, 
                          yS - this.tickFontSize * 0.5, this.tickFontSize, 
                          TextAlignment.RIGHT, this.axesColor);
      this.lineBatch.draw(xTickLine, yS, this.xScreenMin, yS, 
                          this.axesThickness, this.axesColor);
      y += this.dy;
    }
  }

  renderLegend()
  {
    if(!this.legend) return;
  
    const s = this.legendFontSize;

    let xS = this.xScreenMin + this.width*0.7;
    let yS = this.yScreenMax - s; 

    for(let i = 0; i<this.curves.length; i++)
    {
      const c = this.curves[i];
      if(c.type !== "line") continue; //points to be implemented later
      this.lineBatch.draw(xS - 15, yS + s*0.5, xS - 10, yS + s*0.5, c.thickness, c.color);
      this.textBatch.draw(c.name, xS, yS, this.legendFontSize);

      yS -= s * 1.3;
    }
  }

  renderTitles()
  {
    if(this.title !== "")
    {
      this.textBatch.draw(this.title, this.xScreenMin + this.width*0.5,
                          this.yScreenMax + 10, this.titleFontSize, 
                          TextAlignment.CENTER, this.axesColor);
    }

    const offset = this.tickFontSize + this.axesFontSize + 6;

    if(this.xTitle !== "")
    {
      this.textBatch.draw(this.xTitle, this.xScreenMin + this.width*0.5,
                          this.yScreenMin - offset, this.axesFontSize, 
                          TextAlignment.CENTER, this.axesColor);
    }

    if(this.yTitle !== "")
    {
      this.textBatch.draw(this.yTitle, this.xScreenMin - offset,
                          this.yScreenMin + this.height * 0.5, 
                          this.axesFontSize, 
                          TextAlignment.CENTER, this.axesColor, 90.0);
    }

  }

  formatTick(value, step)
  {
    const v = Math.abs(value) < step * 1e-6 ? 0.0 : value;
    const absV = Math.abs(v);

    if(absV > 0 && (absV >= 1e5 || absV < 1e-3))
      return v.toExponential(1);

    const decimals = Math.max(0, -Math.floor(Math.log10(step) + 1e-9));

    return v.toFixed(Math.min(decimals, 6));
  }

  //Get pixel x coordinate vs data x
  getScreenX(xData)
  {
    return this.xScreenMin + (xData - this.xmin) / this.rangeX * this.width;
  }

  //Get pixel y coordinate vs data y
  getScreenY(yData)
  {
    return this.yScreenMin + (yData - this.ymin) / this.rangeY * this.height;
  }

  //Helper function to probe x value from the screen position
  getX(xScreen)
  {
    return this.xmin + (xScreen - this.xScreenMin) / this.width * this.rangeX;
  }

  //Helper function to probe y value from the screen position
  getY(yScreen)
  {
    return this.ymin + (yScreen - this.yScreenMin) / this.height * this.rangeY;
  }

  destroy()
  {}
}
