import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { state, PRESETS } from './state.js';
import { createTesseract } from './tesseract.js';
import { createFloor } from './floor.js';
import { createShards } from './shards.js';
import { createParticles } from './particles.js';
import { createFilmPass } from './film.js';
import { createInteraction } from './interaction.js';
import { createUI } from './ui.js';

const canvas = document.getElementById('scene');
state.reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
const DPR = Math.min(devicePixelRatio || 1, 1.75);
renderer.setPixelRatio(DPR);
renderer.setSize(innerWidth, innerHeight, false);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = state.exposure;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
const FOG = new THREE.Color(0x0a0e14);
scene.fog = new THREE.FogExp2(FOG, 0.028);
scene.background = FOG.clone();

const camera = new THREE.PerspectiveCamera(38, innerWidth / innerHeight, 0.1, 400);
const camBase = new THREE.Vector3(0, 2.7, 12.5);
const lookAt = new THREE.Vector3(0, 2.1, 0);
camera.position.copy(camBase);

// ---------- textures (with procedural fallbacks so the page never blanks) ----------
const loader = new THREE.TextureLoader();
const load = (url) => new Promise((res) => loader.load(url, res, undefined, () => res(null)));
function fallbackTex(v) {
  const d = new Uint8Array([v, v, v, 255]);
  const t = new THREE.DataTexture(d, 1, 1); t.needsUpdate = true; return t;
}
function fallbackNormal() {
  const d = new Uint8Array([128, 128, 255, 255]);
  const t = new THREE.DataTexture(d, 1, 1); t.needsUpdate = true; return t;
}

const [envTex, albedo, normal, rough] = await Promise.all([
  load('assets/env.jpg'), load('assets/floor_albedo.jpg'), load('assets/floor_normal.png'), load('assets/floor_rough.jpg'),
]);

const pmrem = new THREE.PMREMGenerator(renderer);
let envMap = null;
if (envTex) {
  envTex.mapping = THREE.EquirectangularReflectionMapping;
  envTex.colorSpace = THREE.SRGBColorSpace;
  envMap = pmrem.fromEquirectangular(envTex).texture;
  scene.environment = envMap;
  scene.environmentIntensity = 0.55;
  scene.background = envTex;
  scene.backgroundIntensity = 0.12;
  scene.backgroundBlurriness = 0.05;
}

// ---------- lights ----------
scene.add(new THREE.HemisphereLight(0x8fb4ff, 0x05070b, 0.12));
const key = new THREE.SpotLight(0xcfe3ff, 520, 60, 0.42, 0.65, 1.6);
key.position.set(5, 17, 7);
key.target.position.set(0, 1.5, 0);
key.castShadow = true;
key.shadow.mapSize.set(2048, 2048);
key.shadow.bias = -0.0002;
key.shadow.normalBias = 0.02;
key.shadow.radius = 6;
key.shadow.camera.near = 4; key.shadow.camera.far = 50;
scene.add(key, key.target);
const rimCool = new THREE.SpotLight(0x5ff3ff, 260, 22, 0.32, 0.9, 1.4);
rimCool.position.set(-10, 9, -16); rimCool.target.position.set(0, 2, 0);
const rimWarm = new THREE.SpotLight(0xffb070, 110, 19, 0.3, 0.9, 1.4);
rimWarm.position.set(14, 3.5, -10); rimWarm.target.position.set(0, 2, 0);
scene.add(rimCool, rimCool.target, rimWarm, rimWarm.target);

// volumetric shaft under the key light (fake, additive, depth-faded)
const shaftMat = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  uniforms: { uTime: { value: 0 }, uEnergy: { value: 0 } },
  vertexShader: `varying vec3 vN; varying vec3 vV; varying float vH;
    void main(){ vec4 mv = modelViewMatrix*vec4(position,1.); vN = normalize(normalMatrix*normal); vV = normalize(-mv.xyz);
    vH = uv.y; gl_Position = projectionMatrix*mv; }`,
  fragmentShader: `varying vec3 vN; varying vec3 vV; varying float vH; uniform float uTime; uniform float uEnergy;
    void main(){ float f = pow(abs(dot(vN, vV)), 2.2); float n = 0.85 + 0.15*sin(vH*40. + uTime*0.7);
    float a = f * smoothstep(0.0, 0.35, vH) * (1.0 - smoothstep(0.75, 1.0, vH)) * n * (0.018 + uEnergy*0.035);
    gl_FragColor = vec4(vec3(0.75, 0.88, 1.0) * a, a); }`,
});
const shaftLen = key.position.length();
const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 4.6, shaftLen, 48, 1, true), shaftMat);
shaft.position.copy(key.position).multiplyScalar(0.5);
shaft.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), key.position.clone().normalize());
scene.add(shaft);

// ---------- actors ----------
const tex = { albedo: albedo || fallbackTex(40), normal: normal || fallbackNormal(), rough: rough || fallbackTex(150) };
const floor = createFloor(state, tex); scene.add(floor.mesh);
const tess = createTesseract(state, envMap); scene.add(tess.object3D);
const shards = createShards(state, envMap); scene.add(shards.object3D);
const dust = createParticles(state, camera); scene.add(dust.points);

// ---------- post ----------
const rt = new THREE.WebGLRenderTarget(innerWidth * DPR, innerHeight * DPR, { type: THREE.HalfFloatType });
const composer = new EffectComposer(renderer, rt);
composer.setPixelRatio(DPR);
composer.addPass(new RenderPass(scene, camera));
const bokeh = new BokehPass(scene, camera, { focus: state.focus, aperture: state.aperture, maxblur: 0.012 });
composer.addPass(bokeh);
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth / 2, innerHeight / 2), state.bloom, 0.55, 0.9);
composer.addPass(bloom);
const film = createFilmPass(state);
composer.addPass(film.pass);
composer.addPass(new OutputPass());

// ---------- interaction / ui ----------
let focusTarget = null;
const interaction = createInteraction(state, {
  canvas, camera, floorY: 0,
  onTap: (p) => { focusTarget = camera.position.distanceTo(p); },
});
const ui = createUI(state, PRESETS);
window.addEventListener('tessera:focus-manual', () => { focusTarget = null; });

function resize() {
  const w = innerWidth, h = innerHeight;
  camera.aspect = w / h;
  camera.fov = w < h ? 52 : 38;            // portrait phones get a wider lens
  camera.updateProjectionMatrix();
  renderer.setSize(w, h, false);
  composer.setSize(w, h);
  bloom.resolution.set(w / 2, h / 2);
}
addEventListener('resize', resize); resize();

// ---------- loop ----------
const clock = new THREE.Clock();
const camTarget = new THREE.Vector3();
const lookTmp = new THREE.Vector3();
function frame() {
  const rawDt = Math.min(clock.getDelta(), 1 / 20);
  const dt = rawDt * state.slowmo * (state.reducedMotion ? 0.35 : 1);
  state.dt = dt; state.time += dt;
  const t = state.time;

  for (const k of ['xw', 'yw', 'zw', 'xy']) state.rot4[k] += state.rot4v[k] * dt;

  interaction.update(rawDt, t);

  // rack focus toward a tapped point, then hand back to the slider
  if (focusTarget !== null) {
    state.focus += (focusTarget - state.focus) * (1 - Math.exp(-rawDt * 3.2));
    if (Math.abs(focusTarget - state.focus) < 0.02) focusTarget = null;
  }

  // camera: pointer parallax + slow breathing dolly
  const px = state.pointer.nx, py = state.pointer.ny;
  camTarget.set(
    camBase.x + px * 1.8 + Math.sin(t * 0.07) * 0.6,
    camBase.y + py * 0.8 + Math.sin(t * 0.11) * 0.15,
    camBase.z - Math.sin(t * 0.05) * 0.9 - state.energy * 0.6,
  );
  camera.position.lerp(camTarget, 1 - Math.exp(-rawDt * 2.2));
  lookTmp.copy(lookAt).add({ x: px * 0.35, y: py * 0.2, z: 0 });
  camera.lookAt(lookTmp);

  // exposure breathes with energy; the user's slider is the base
  renderer.toneMappingExposure = state.exposure * (1 + state.energy * 0.45) * (1 + 0.035 * Math.sin(t * 0.37));
  key.intensity = 520 * (1 + state.energy * 0.5);
  bokeh.uniforms.focus.value = state.focus;
  bokeh.uniforms.aperture.value = state.aperture;
  bloom.strength = state.bloom * (1 + state.energy * 0.8);
  shaftMat.uniforms.uTime.value = t; shaftMat.uniforms.uEnergy.value = state.energy;

  tess.update(dt, t); floor.update(dt, t); shards.update(dt, t); dust.update(dt, t);
  film.update(rawDt, t); ui.update(rawDt, t);

  composer.render(rawDt);
  requestAnimationFrame(frame);
}
window.__tessera = { scene, camera, renderer, key, rimCool, rimWarm, shaft, tess, shards, dust, floor };
document.body.classList.add('ready');
requestAnimationFrame(frame);
