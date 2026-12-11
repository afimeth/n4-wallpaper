export const DEFAULTS = {
  exposure: 0.85, gamma: 1.0, grain: 0.06, focus: 12.3, aperture: 0.0014, bloom: 0.6,
  ca: 0.0025, vignette: 0.42, letterbox: 0.0,
};

export const state = {
  time: 0, dt: 0,
  pointer: { x: 0, y: 0, nx: 0, ny: 0, down: false, vx: 0, vy: 0 },
  rot4: { xw: 0, yw: 0, zw: 0, xy: 0 },
  rot4v: { xw: 0.11, yw: 0.07, zw: 0.05, xy: 0.02 },
  energy: 0,
  ...DEFAULTS,
  slowmo: 1.0,
  ripples: [],
  reducedMotion: false,
};

export const PRESETS = {
  Noir:   { ...DEFAULTS },
  Neon:   { exposure: 1.25, gamma: 0.92, grain: 0.04, bloom: 1.35, ca: 0.0045, vignette: 0.35, aperture: 0.0022, letterbox: 0 },
  Dawn:   { exposure: 1.6, gamma: 1.18, grain: 0.05, bloom: 0.55, ca: 0.0015, vignette: 0.28, aperture: 0.0010, letterbox: 0 },
  Cinema: { exposure: 0.85, gamma: 1.05, grain: 0.11, bloom: 0.9, ca: 0.003, vignette: 0.55, aperture: 0.0030, letterbox: 1 },
};
