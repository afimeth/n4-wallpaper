# TESSERA — interactive three.js wallpaper (architecture owned by the lead agent)

Concept: night, a wet dark stone stage dissolving into fog. A 4D hypercube (tesseract)
hovers above it, rotating through the 4th dimension; its glass edges glow. Obsidian
monolith shards hang in depth layers from near to far (z 4..70); dust drifts through
light shafts. The viewer touches the scene: the 4D rotation follows the drag, a tap
sends a ripple across the floor and a pulse of light, and exposure breathes with it.
Film look: grain, halation-ish bloom, vignette, slight chromatic aberration, gate weave.

Palette (linear-ish HDR): base near-black blue #05070b, fog #0a0e14, key light
cool white #cfe3ff, accent cyan #5ff3ff, secondary warm amber #ffb070 (sparingly).
Dark, low-key. Nothing saturated except emissive edges.

## Runtime
- three@0.170.0 as ES modules via importmap:
  "three": "https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js",
  "three/addons/": "https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/"
- Every module: `import * as THREE from 'three'`. No other libraries. No TypeScript.
- Files live in js/. Assets in assets/: env.jpg (2:1 equirect), floor_albedo.jpg,
  floor_normal.png, floor_rough.jpg (seamless, tileable).

## Shared state (js/state.js, written by the lead agent — read only for you, do not redefine)
```js
export const state = {
  time: 0, dt: 0,
  pointer: { x: 0, y: 0, nx: 0, ny: 0, down: false, vx: 0, vy: 0 }, // x,y in px; nx,ny in -1..1 (y up); vx,vy smoothed velocity in ndc/s
  rot4: { xw: 0, yw: 0, zw: 0, xy: 0 },     // current 4D angles (radians), interaction adds impulses
  rot4v: { xw: 0.11, yw: 0.07, zw: 0.05, xy: 0.02 }, // angular velocities
  energy: 0,          // 0..1, spikes on tap, decays; drives glow, exposure breathing
  exposure: 0.95, gamma: 1.0, grain: 0.06, focus: 9.0, aperture: 0.0016, bloom: 0.75,
  ca: 0.0025, vignette: 0.42, letterbox: 0.0, slowmo: 1.0,
  ripples: [],        // [{x, z, t0, strength}] world floor coordinates, max 8, newest last
  reducedMotion: false,
};
```

## Module contracts (each default-free named exports, exactly as given)

### js/tesseract.js — `export function createTesseract(state, envMap)` → `{ object3D, update(dt, t) }`
- 16 vertices of the 4D hypercube (±1)^4, 32 edges (pairs differing in exactly one coord).
- Each frame: rotate every 4D vertex by state.rot4 angles in planes XW, YW, ZW, XY (in that order),
  then perspective-project 4D→3D: k = 2.4 / (2.4 - w); p3 = (x,y,z) * k. Scale group by 1.25.
- Edges: one InstancedMesh of CylinderGeometry(1,1,1,8,1,true), 32 instances; per frame set each
  instance matrix to span vertex A→B (position = midpoint, quaternion from (0,1,0) to dir,
  scale = (r, length, r) with r = 0.018 * average k of the two vertices). Material:
  MeshStandardMaterial({ color: 0x0b1118, emissive: 0x5ff3ff, emissiveIntensity: E, metalness:0.2, roughness:0.35 })
  with E = 2.2 + 6 * state.energy. Use toneMapped true.
- Vertices: InstancedMesh of SphereGeometry(1, 16, 12), 16 instances, radius 0.045*k, same material family
  but emissive amber 0xffb070 intensity 3 + 5*energy.
- Core: a slowly rotating inner glass cube (BoxGeometry 0.9) with MeshPhysicalMaterial({ transmission:1,
  thickness:1.2, roughness:0.08, ior:1.45, iridescence:0.6, envMap, envMapIntensity:1.2, color:0xbfe9ff,
  attenuationColor:0x5ff3ff, attenuationDistance:2.5 }) plus a PointLight(0x5ff3ff, 6 + 30*energy, 9, 2)
  at the center (castShadow false).
- All meshes castShadow = true (edges, vertices). The group sits at y=2.2 and bobs: y = 2.2 + 0.12*sin(t*0.6).
- update must integrate state.rot4 += state.rot4v * dt * state.slowmo — NO: integration is done by main.js.
  tesseract.update only reads state.rot4 and rebuilds geometry transforms. Set instanceMatrix.needsUpdate.
- Reuse temp objects (no allocations per frame).

### js/floor.js — `export function createFloor(state, textures)` → `{ mesh, update(dt, t) }`
- textures = { albedo, normal, rough } THREE.Texture (already loaded, wrapS/T Repeat set by you, repeat 18x18,
  anisotropy 8, albedo colorSpace SRGBColorSpace).
- PlaneGeometry(220, 220, 1, 1) rotated -PI/2, y=0, receiveShadow true.
- MeshPhysicalMaterial({ map: albedo, normalMap: normal, roughnessMap: rough, roughness: 0.55, metalness: 0.0,
  clearcoat: 0.85, clearcoatRoughness: 0.12, color: 0x4a5560, envMapIntensity: 0.9 }) — wet stone.
- Ripples via material.onBeforeCompile: uniforms uTime (float), uRipples (vec4[8]: x, z, t0, strength;
  strength 0 = unused). In the fragment shader, compute world-space xz (pass vWorldPos from vertex shader),
  for each ripple: d = distance(xz, r.xy); age = uTime - r.z; ring = exp(-pow((d - age*6.0)*1.4, 2.0)) *
  exp(-age*0.9) * r.w; accumulate a radial gradient and perturb the normal (`normal = normalize(normal + vec3(g.x,0,g.y)*... )`
  injected AFTER `#include <normal_fragment_maps>`) and add a faint cyan emissive term (0.0,0.9,1.0)*ring*0.35
  to totalEmissiveRadiance (inject after `#include <emissivemap_fragment>`).
- update: copy state.ripples (newest 8) into the uniform array; uTime = state.time.

### js/shards.js — `export function createShards(state, envMap)` → `{ object3D, update(dt, t) }`
- 46 obsidian monoliths, one InstancedMesh of BoxGeometry(1,1,1) — instance scale (w 0.25..1.1, h 1.8..7.5,
  d 0.08..0.25) so they read as thin slabs. Deterministic seeded random (mulberry32(1337)).
- Placement: ring/annulus around the origin, radius 6..38, plus a few far ones at radius 45..70; avoid the
  camera corridor (|x| < 3 && z > 0). Base y = h/2 * 0.2 - 0.3 for "standing" ones (60%), or floating
  y = 1.5..9 for the rest, with tilt (rotation x/z ±0.35).
- Floating ones drift: y += sin(t*speed + phase)*0.25, slow yaw. Store base transforms, recompute matrices per frame.
- Material: MeshPhysicalMaterial({ color: 0x07090c, roughness: 0.18, metalness: 0.0, clearcoat: 1,
  clearcoatRoughness: 0.05, envMap, envMapIntensity: 1.4, sheen: 0.3, sheenColor: 0x5ff3ff }).
- castShadow and receiveShadow true.
- Additionally, thin emissive "seams": a second InstancedMesh (same instance count) of BoxGeometry(1,1,1) scaled to
  (w*1.01, 0.012, d*1.05) placed at 30% height of each slab, emissive cyan intensity 1.5 + 4*state.energy,
  flicker per instance (seeded) very subtly.

### js/particles.js — `export function createParticles(state, camera)` → `{ points, update(dt, t) }`
- 7000 dust motes in a box x ±40, y 0.1..14, z -60..18. BufferGeometry with position, aSeed (float), aSize (float).
- ShaderMaterial (transparent, depthWrite false, blending AdditiveBlending):
  vertex: drift with curl-like noise from sin/cos of (pos*0.15 + t*0.05 + seed), gl_PointSize = aSize * 90.0 /
  -mvPosition.z * uPixelRatio, clamp 1..48; pass vDepth = -mvPosition.z and vSeed.
  fragment: soft disc (smoothstep), alpha *= smoothstep(0.5, 3.0, vDepth) * (1 - smoothstep(30.0, 75.0, vDepth));
  color mix(vec3(0.55,0.75,1.0), vec3(1.0,0.75,0.45), step(0.93, vSeed)) * 0.6 * (0.6 + uEnergy*1.6);
  slight twinkle by sin(t*3 + seed*50).
- Uniforms: uTime, uEnergy, uPixelRatio, uPointer (vec3 world point on plane z=0 near camera ray) and uPush (float):
  motes within radius 4 of uPointer are pushed away (in vertex shader), strength uPush (set to energy).
- update: uniforms from state; compute uPointer by unprojecting state.pointer.nx/ny with `camera` to a ray and
  intersecting the plane y = 2.2 (reuse a THREE.Plane and Raycaster).

### js/film.js — `export function createFilmPass(state)` → `{ pass, update(dt, t) }`
- `import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js'`.
- Shader uniforms: tDiffuse, uTime, uGrain, uGamma, uCA, uVignette, uLetterbox, uResolution (vec2), uEnergy, uWeave.
- Order in fragment: gate weave (uv += vec2(sin(t*13.1), cos(t*11.7))*0.00035*uWeave) → radial chromatic aberration
  (sample R at uv + dir*uCA, B at uv - dir*uCA, dir = (uv-0.5)) → split-tone grade (shadows toward
  vec3(0.92,1.0,1.08), highlights toward vec3(1.06,1.0,0.94), by luminance) → subtle toe lift (c = c*0.97 + 0.008) →
  gamma (pow(max(c,0), vec3(1.0/uGamma))) → vignette (smoothstep based, strength uVignette) → film grain
  (hash noise per pixel per frame, luminance-weighted: stronger in midtones, amount uGrain) → letterbox bars
  (uLetterbox 0..1 maps to 0..12% of height each side, black).
- The pass operates in the linear HDR buffer before OutputPass — keep ops safe for values > 1.
- update: uniforms from state; uWeave = state.reducedMotion ? 0 : 1.

### js/interaction.js — `export function createInteraction(state, { canvas, camera, floorY, onTap })` → `{ update(dt, t) }`
- Pointer Events only (works for mouse, touch, pen). canvas.style.touchAction = 'none'. Track up to 2 pointers.
- state.pointer.x/y px, nx/ny ndc; vx/vy smoothed (exp, tau 0.12s) velocity.
- Drag (one pointer down + moving): add impulses to state.rot4v: xw += vx*0.9, yw += -vy*0.9 (clamp each to ±2.5);
  rot4v decays back toward the base (0.11, 0.07, 0.05, 0.02) with rate 0.8/s when not dragging.
- Tap (down→up < 250 ms and < 8 px moved): raycast from camera through the point to plane y=floorY;
  if hit, push {x, z, t0: state.time, strength: 1} to state.ripples (keep last 8) and call onTap(hitPoint).
  Also state.energy = min(1, state.energy + 0.65).
- Pinch (two pointers): distance change → state.focus (clamp 3..40). Wheel: focus += deltaY*0.01 (clamp).
- Long press (> 600 ms without moving): state.slowmo eases to 0.15 while held, back to 1 on release.
- Double-tap / double-click: toggle document.body.classList 'hud-hidden'.
- Keyboard: H toggles HUD, Space = tap at screen center, R resets params (dispatch window event 'tessera:reset').
- update(dt): energy decay state.energy *= exp(-dt*1.4); smoothing velocity; slowmo easing.
- Camera parallax is NOT done here (main.js does it from state.pointer).

### js/ui.js — `export function createUI(state, presets)` → `{ update(dt, t) }`
- Builds DOM into a <div id="hud"> (exists in index.html). Glass panel (styles exist in index.html: classes
  .hud, .row, .chip, input[type=range]). Rows: Exposure (0.3..2.2), Gamma (0.7..1.6), Grain (0..0.2),
  Focus (3..40), Aperture (0..0.006), Bloom (0..2), Aberration (0..0.008), Letterbox (0..1).
  Each a <label> with name, <input type=range step="any"> bound two-way to state (update slider when state
  changes from interaction, e.g. focus from wheel). Show numeric value with 2 decimals in a <output>.
- Preset chips from `presets` (object name → partial state). Clicking applies with a 0.8 s ease (lerp per frame
  in update). Listen to window 'tessera:reset' → apply presets.Noir.
- Auto-hide: after 3.5 s with no pointer activity over the page add class 'idle' to #hud; remove on any pointermove.
- Use textContent only, no innerHTML with dynamic values.

## Integration (main.js by the lead agent)
Renderer (ACESFilmic, PCFSoftShadowMap, physicallyCorrectLights default), FogExp2, PMREM env from env.jpg,
key SpotLight with shadows + rim lights, EffectComposer: RenderPass → BokehPass → UnrealBloomPass → film → OutputPass.
main integrates rot4 += rot4v*dt*slowmo, exposure breathing, camera parallax, then calls each update(dt,t).
