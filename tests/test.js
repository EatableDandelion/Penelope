
import {
  Penelope, PnlpConfig, Color, AssetManager, Custom_Shader_Text,
  CameraOrigin, TextureFormat, ShaderID, TextAlignment, UITheme
} from "penelope";
import { Vec3, dot, cross } from "penelope/core/Math/Vec.js";


const resultsEl = document.getElementById("results");
const summaryEl = document.getElementById("summary");

function assert(cond, msg) {
  if (!cond) throw new Error(msg || "Assertion failed");
}

// 1. Unit & WebGL2 Core Tests
const unitTests = [
  {
    name: "Unit: Z-up Vector Math & Cross Product",
    fn() {
      const x = new Vec3(1, 0, 0);
      const y = new Vec3(0, 1, 0);
      const z = cross(x, y);
      assert(Math.abs(z.z - 1) < 1e-6 && dot(x, y) === 0, "Expected X cross Y = +Z");
    }
  },
  {
    name: "Unit: Zero-GC Color Hex & Uint32 Packing",
    fn() {
      const out = new Float32Array(4);
      Color.fromHex("#38bdf8", out);
      const u32 = Color.toUint32(out[0], out[1], out[2], out[3]);
      assert(u32 !== 0 && Math.abs(out[0] - 0x38 / 255) < 1e-4, "Color conversion mismatch");
    }
  },
  {
    name: "Unit: AssetManager Canonical #define Deduplication",
    fn() {
      const a = AssetManager.normalizeDefines(["NORMAL_MAP", "#define ALBEDO_MAP", "NORMAL_MAP"]);
      const b = AssetManager.normalizeDefines("#define ALBEDO_MAP\n#define NORMAL_MAP");
      assert(a === b && a === "#define ALBEDO_MAP\n#define NORMAL_MAP", `Got: ${a}`);
    }
  },
  {
    name: "Unit: WebGL2 GLDebug Context & Camera2D Projection",
    fn() {
      const canvas = document.createElement("canvas");
      canvas.width = 200; canvas.height = 100;
      const cfg = new PnlpConfig();
      cfg.debug = true;
      const gfx = new Penelope(canvas, cfg);
      const cam2d = gfx.createCamera2D({ zoom: 50, origin: CameraOrigin.CENTER });
      const pt = new Float32Array(2);
      cam2d.screenToWorld2D(100, 50, pt);
      assert(Math.abs(pt[0]) < 1e-5 && Math.abs(pt[1]) < 1e-5, "Center pixel should map to (0,0)");
      gfx.destroy();
    }
  },

  {
    name: "Render: Pixel Readback, Scissor Isolation & Disposal",
    fn() {
      const canvas = document.createElement("canvas");
      canvas.width = 64; canvas.height = 32;
      const cfg = new PnlpConfig();
      cfg.debug = true;

      const gfx = new Penelope(canvas, cfg);
      const rt = gfx.createRenderTarget({
        width: 64,
        height: 32,
        format: [TextureFormat.RGBA8],
        depth: false
      });


      const leftCam = gfx.createCamera2D({ origin: CameraOrigin.BOTTOM_LEFT, clearColor: [1, 0, 0, 1] });
      const rightCam = gfx.createCamera2D({ origin: CameraOrigin.BOTTOM_LEFT, clearColor: [0, 0, 1, 1] });
      leftCam.setViewport(0, 0, 32, 32, 1);
      rightCam.setViewport(32, 0, 32, 32, 1);

      // Render left (red) then right (blue) into the same offscreen target
      gfx.renderer.render(leftCam, {targetRenderTarget: rt});
      gfx.renderer.render(rightCam, {targetRenderTarget: rt});

      const leftPx = rt.readPixel(16, 16);
      const rightPx = rt.readPixel(48, 16);
      assert(leftPx[0] === 255 && leftPx[2] === 0, `Left viewport overwritten: ${leftPx}`);
      assert(rightPx[0] === 0 && rightPx[2] === 255, `Right viewport failed: ${rightPx}`);

      gfx.destroy();
      assert(gfx.managedResources.size === 0, "Managed GPU resources leaked on destroy()");
    }
  },
   
     {
    name: "Render: TextBatch Atlas, Multi-Line Layout & Pixel Readback",
    async fn() {
      const canvas = document.createElement("canvas");
      canvas.width = 128; canvas.height = 64;
      const cfg = new PnlpConfig();
      cfg.debug = true;

      const gfx = new Penelope(canvas, cfg);
      const assets = new AssetManager(gfx);
      await assets.loadShader(ShaderID.TEXT_INSTANCED);
      gfx.useAssets(assets);

      const rt = gfx.createRenderTarget({
        width: 128,
        height: 64,
        format: [TextureFormat.RGBA8],
        depth: false
      });

      const cam2d = gfx.createCamera2D({ origin: CameraOrigin.BOTTOM_LEFT, clearColor: [0, 0, 0, 1] });
      cam2d.setViewport(0, 0, 128, 64, 1);

      const textBatch = gfx.createTextBatch({ maxChars: 64 });

      // 1. Verify multi-line batching skips '\n' and queues 4 glyphs
      textBatch.draw("HI\nOK", 16, 36, 20.0, TextAlignment.LEFT, Color.WHITE);
      assert(textBatch.count === 4, `Expected 4 queued glyphs, got ${textBatch.count}`);

      // 2. Verify flush submits and resets count
      textBatch.flush();
      assert(textBatch.count === 0, `Expected count 0 after flush, got ${textBatch.count}`);

      // 3. Render into offscreen RenderTarget and verify lit glyph pixels exist
      gfx.renderer.render(cam2d, { targetRenderTarget: rt });

      let litPixels = 0;
      for (let y = 10; y < 58; y += 2) {
        for (let x = 14; x < 64; x += 2) {
          const px = rt.readPixel(x, y);
          if (px[0] > 20 || px[1] > 20 || px[2] > 20) litPixels++;
        }
      }
      assert(litPixels > 0, "Expected rendered text glyphs to produce lit pixels in RenderTarget");

      gfx.destroy();
      assert(gfx.managedResources.size === 0, "Managed GPU resources leaked on destroy()");
    }
  },
  
    {
    name: "Render: Plot2D Curves, Ticks, Labels & Pixel Readback",
    async fn() {
      const canvas = document.createElement("canvas");
      canvas.width = 256; canvas.height = 160;
      const cfg = new PnlpConfig();
      cfg.debug = true;

      const gfx = new Penelope(canvas, cfg);
      const assets = new AssetManager(gfx);
      await assets.loadShader(ShaderID.LINE_INSTANCED);
      await assets.loadShader(ShaderID.TEXT_INSTANCED);
      gfx.useAssets(assets);

      const rt = gfx.createRenderTarget({
        width: 256,
        height: 160,
        format: [TextureFormat.RGBA8],
        depth: false
      });

      const cam2d = gfx.createCamera2D({ origin: CameraOrigin.BOTTOM_LEFT, clearColor: [0, 0, 0, 1] });
      cam2d.setViewport(0, 0, 256, 160, 1);

      const plot = gfx.createPlot2D();
      plot.xScreenMin = 40;
      plot.yScreenMin = 30;
      plot.width = 180;
      plot.height = 100;
      plot.xScreenMax = plot.xScreenMin + plot.width;
      plot.yScreenMax = plot.yScreenMin + plot.height;
      plot.title = "Test Plot";

      const curve = plot.addCurve("Wave", Color.RED);
      curve.thickness = 4.0;

      for (let i = 0; i <= 20; i++) {
        const t = i * 0.1;
        curve.addPoint(t, Math.sin(t * Math.PI));
      }

      plot.render();
      for (let i = 0; i < gfx.batches.length; i++) gfx.batches[i].flush();
      gfx.renderer.render(cam2d, { targetRenderTarget: rt });

      // Verify both blue axes/ticks and red curve pixels rendered into RenderTarget
      let redPixels = 0;
      let bluePixels = 0;
      for (let y = 10; y < 150; y++) {
        for (let x = 20; x < 230; x++) {
          const px = rt.readPixel(x, y);
          if (px[0] > 180 && px[2] < 50) redPixels++;
          if (px[2] > 180 && px[0] < 50) bluePixels++;
        }
      }


      assert(bluePixels > 0, "Expected Plot2D blue axes/ticks to render");
      assert(redPixels > 0, `axisPx=[${rt.readPixel(40, 30)}], curvePx=[${rt.readPixel(40, 80)}]`);


      gfx.destroy();
      assert(gfx.managedResources.size === 0, "Managed GPU resources leaked on destroy()");
    }
  },
  
  
    {
    name: "Render: PenelopeUI Widgets, Custom Shader & Pixel Readback",
    async fn() {
      const canvas = document.createElement("canvas");
      canvas.width = 256; canvas.height = 192;
      const cfg = new PnlpConfig();
      cfg.debug = true;

      const gfx = new Penelope(canvas, cfg);
      const input = gfx.createInput(canvas);
      const assets = new AssetManager(gfx);

      const customPulse = new Custom_Shader_Text(`
        vec4 shadeWidget(float d, vec2 uv, vec2 localPos, vec2 halfSize, vec4 fill, vec4 border, vec4 params)
        {
          float alpha = 1.0 - smoothstep(-0.75, 0.75, d);
          return vec4(fill.rgb, fill.a * alpha);
        }
      `);

      await assets.loadAll({
        shaders: [
          ShaderID.UI_ROUNDED,
          { path: ShaderID.UI_ROUNDED, customText: customPulse },
          ShaderID.TEXT_INSTANCED
        ]
      });
      gfx.useAssets(assets);

      const rt = gfx.createRenderTarget({
        width: 256,
        height: 192,
        format: [TextureFormat.RGBA8],
        depth: false
      });

      const cam2d = gfx.createCamera2D({ origin: CameraOrigin.BOTTOM_LEFT, clearColor: [0, 0, 0, 1] });
      cam2d.setViewport(0, 0, 256, 192, 1);

      const ui = gfx.createUI(null, 128, UITheme.SLATE);
      ui.setTheme(UITheme.AMBER);

            // Simulate pointer press & release over the button at (64, 150)
      canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 256, height: 192 });
      Object.defineProperty(canvas, "clientWidth", { value: 256 });
      Object.defineProperty(canvas, "clientHeight", { value: 192 });

      canvas.dispatchEvent(new MouseEvent("mousemove", { clientX: 64, clientY: 192 - 150, button: 0 }));
      canvas.dispatchEvent(new MouseEvent("mousedown", { clientX: 64, clientY: 192 - 150, button: 0 }));

      ui.begin();
      const clickedDown = gfx.addButton(64, 150, 80, 28, 6, "Btn");
      assert(!clickedDown, "Button should not trigger click before mouse release");
      ui.flush();

      // Release mouse -> button triggers clicked = true
      input.endFrame();
      window.dispatchEvent(new MouseEvent("mouseup", { clientX: 64, clientY: 192 - 150, button: 0 }));



      ui.begin();
      const clickedUp = gfx.addButton(64, 150, 80, 28, 6, "Btn");
      assert(clickedUp, "Button should trigger click on mouse release over widget");

      // Exercise remaining widgets (slider + step, progress bar, toggle, knob, weathervane, 2D pad, sparkline, foldable menu)
      const sVal = gfx.addSlider(180, 150, 100, 12, 0, 10, 5, 1.0, 6, false, "Step");
      assert(sVal === 5, `Expected snapped slider value 5, got ${sVal}`);

      gfx.addProgressBar(180, 120, 100, 12, 0, 10, 7.5, 6, "Prog");
      const tog = gfx.addToggle(50, 110, 44, 20, true, "Tog");
      assert(tog === true, "Expected toggle state to remain true");

      const knobVal = gfx.addKnob(50, 60, 18, 0, 1, 0.4, false, "Knob", true);
      assert(Math.abs(knobVal - 0.4) < 1e-5, `Expected knob value 0.4, got ${knobVal}`);

      gfx.addWeathervane(115, 60, 18, 0, 1, 0.25, "Vane", 4);

      const pad = new Float32Array([0.25, -0.5]);
      gfx.add2DPad(195, 60, 60, 60, -1, 1, pad, 4, "Pad", false);
      assert(Math.abs(pad[0] - 0.25) < 1e-4 && Math.abs(pad[1] + 0.5) < 1e-4, `Pad mutated unexpectedly: ${pad}`);

      const spark = new Float32Array([0.1, 0.5, 0.9, 0.3]);
      gfx.addSparkline(64, 20, 90, 22, spark, 4, 4, "", false);

      const open = gfx.addFoldableMenu(195, 20, 80, 20, 0, true, 4, "Menu");
      assert(open === true, "Expected foldable menu to remain open");

      // Flush UI + TextBatch into offscreen RenderTarget and verify lit pixels exist
      ui.flush();
      for (let i = 0; i < gfx.batches.length; i++) gfx.batches[i].flush();
      gfx.renderer.render(cam2d, { targetRenderTarget: rt });

      const btnPx = rt.readPixel(64, 150);
      assert(btnPx[0] > 10 || btnPx[1] > 10 || btnPx[2] > 10, `Expected lit widget pixel at button center, got [${btnPx}]`);

      // Also verify Custom_Shader_Text variant compiles & binds cleanly
      const customShader = assets.getShader(ShaderID.UI_ROUNDED, "", customPulse);
      assert(customShader && customShader.program !== null, "Expected custom UI shader to compile");

      gfx.destroy();
      assert(gfx.managedResources.size === 0, "Managed GPU resources leaked on destroy()");
    }
  }



   
];

// 2. Integration Smoke Tests (loads live pages & checks 600ms of WebGL rendering)
const pageTests = [
  { name: "Demo: examples/showcase.html (Mode 1 Express)", url: "../examples/showcase.html" },
  { name: "Demo: examples/showcase.html?mode=multilayer (Mode 7 Plot2D)", url: "../examples/showcase.html?mode=multilayer" },
  { name: "Demo: examples/solar_defense.html", url: "../examples/solar_defense.html" },
  { name: "Demo: examples/index.html", url: "../examples/index.html" },
  { name: "Demo: examples/indexSim.html", url: "../examples/indexSim.html" },
  { name: "Demo: tests/test.html (Naval CAD)", url: "../tests/test.html" },
  { name: "Template: template/2DApp/index.html", url: "../template/2DApp/index.html" },
  { name: "Template: template/3DApp/index.html", url: "../template/3DApp/index.html" },
  { name: "Template: template/PlotApp/index.html", url: "../template/PlotApp/index.html" },
  { name: "Demo: tests/ui_test.html (PenelopeUI Widgets)", url: "../tests/ui_test.html" },

];


function runPageSmokeTest(url, settleMs = 700) {
  return new Promise((resolve, reject) => {
    const iframe = document.createElement("iframe");
    const errors = [];

    const cleanup = () => iframe.remove();

    iframe.addEventListener("load", () => {
      const win = iframe.contentWindow;
      win.addEventListener("error", (e) => errors.push(e.message || String(e.error)));
      win.addEventListener("unhandledrejection", (e) => errors.push(String(e.reason)));

      const origErr = win.console.error.bind(win.console);
      win.console.error = (...args) => {
        errors.push(args.map(String).join(" "));
        origErr(...args);
      };

      setTimeout(() => {
        cleanup();
        if (errors.length > 0) reject(new Error(errors.join("\n")));
        else resolve();
      }, settleMs);
    });

    iframe.addEventListener("error", () => {
      cleanup();
      reject(new Error(`Failed to load ${url}`));
    });

    iframe.src = url;
    document.body.appendChild(iframe);
  });
}

async function runAll() {
  resultsEl.innerHTML = "";
  let passed = 0;
  const total = unitTests.length + pageTests.length;
  summaryEl.textContent = `Running 0 / ${total}...`;

  const addRow = (name) => {
    const wrap = document.createElement("div");
    const row = document.createElement("div");
    row.className = "row";
    row.innerHTML = `<span>${name}</span><span class="run">RUNNING</span>`;
    wrap.appendChild(row);
    resultsEl.appendChild(wrap);
    return { wrap, status: row.lastElementChild };
  };

  for (const t of unitTests) {
    const ui = addRow(t.name);
    try {
      await t.fn();
      ui.status.textContent = "PASS";
      ui.status.className = "pass";
      passed++;
    } catch (err) {
      ui.status.textContent = "FAIL";
      ui.status.className = "fail";
      const pre = document.createElement("pre");
      pre.textContent = `${err.message}\n${err.stack || ""}`;

      ui.wrap.appendChild(pre);
    }
  }

  for (const p of pageTests) {
    const ui = addRow(p.name);
    try {
      await runPageSmokeTest(p.url);
      ui.status.textContent = "PASS";
      ui.status.className = "pass";
      passed++;
    } catch (err) {
      ui.status.textContent = "FAIL";
      ui.status.className = "fail";
      const pre = document.createElement("pre");
      pre.textContent = err.message;
      ui.wrap.appendChild(pre);
    }
  }

  summaryEl.textContent = `${passed} / ${total} passed`;
  summaryEl.className = passed === total ? "pass" : "fail";
}

document.getElementById("btn-run").addEventListener("click", runAll);
runAll();


