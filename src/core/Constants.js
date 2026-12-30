// @ts-check

export const Z_UP = true;
export const UP_VECTOR = Z_UP ? [0, 0, 1] : [0, 1, 0];

export const ShaderID = Object.freeze({
  LIT: "Shaders/lit",
  UNLIT: "Shaders/unlit",
  DEFERRED_LIGHT: "Shaders/deferred_light",
  DEBUG: "Shaders/debug",
  PICK_ID: "Shaders/pick_id",
  LINE_INSTANCED: "Shaders/line_instanced",
  TEXT_INSTANCED: "Shaders/text_instanced",
  UI_ROUNDED: "Shaders/ui_rounded"
});

export const ShaderFlag = Object.freeze({
  INSTANCED: "INSTANCED",
  DEFERRED_PASS: "DEFERRED_PASS",
  ALBEDO_MAP: "USE_ALBEDO_MAP",
  NORMAL_MAP: "USE_NORMAL_MAP",
  HEIGHT_MAP: "USE_HEIGHT_MAP"
});

export const Uniform = Object.freeze({
  // Base Material
  COLOR: "u_color",
  AMBIENT: "u_ambient",
  SHININESS: "u_shininess",

  // Texture Maps & Scale
  ALBEDO_MAP: "u_albedoMap",
  NORMAL_MAP: "u_normalMap",
  NORMAL_SCALE: "u_normalScale",
  HEIGHT_MAP: "u_heightMap",
  HEIGHT_SCALE: "u_heightScale",
  HEIGHT_SHADOW_STRENGTH: "u_heightShadowStrength",

  // Post-Processing / Procedural
  TEX: "u_tex",
  STRENGTH: "u_strength",
  TEXEL_SIZE: "u_texelSize"
});

export const CameraOrigin = Object.freeze({
  CENTER: "center",
  BOTTOM_LEFT: "bottom-left"
});

export const GlobalParam = Object.freeze({
  TIME: "time"
});

export const PassID = Object.freeze({
  BACKGROUND: 0,
  OPAQUE: 10,
  CUTOUT: 20,
  TRANSPARENT: 30,
  HUD: 40
});

export const AttribLoc = Object.freeze({
  POSITION: 0,
  NORMAL: 1,
  TANGENT: 2,
  UV: 3,
  COLOR: 4,
  INSTANCE_MODEL: 5, // 5..8
  INSTANCE_COLOR: 9,
  INSTANCE_UV: 10,
  CUSTOM_INSTANCE: 12 // 12..15
});

export const DrawMode = Object.freeze({
  POINTS:         0x0000,
  LINES:          0x0001,
  LINE_LOOP:      0x0002,
  LINE_STRIP:     0x0003,
  TRIANGLES:      0x0004,
  TRIANGLE_STRIP: 0x0005,
  TRIANGLE_FAN:   0x0006
});

export const BufferUsage = Object.freeze({
  STREAM_DRAW:  0x88E0,
  STATIC_DRAW:  0x88E4,
  DYNAMIC_DRAW: 0x88E8
});



