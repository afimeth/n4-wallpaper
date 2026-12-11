import * as THREE from 'three';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

export function createFilmPass(state) {
  const pass = new ShaderPass(FilmShader);
  const resolution = new THREE.Vector2();
  
  function update(dt, t) {
    pass.uniforms.uTime.value = t;
    pass.uniforms.uGrain.value = state.grain;
    pass.uniforms.uGamma.value = state.gamma;
    pass.uniforms.uCA.value = state.ca;
    pass.uniforms.uVignette.value = state.vignette;
    pass.uniforms.uLetterbox.value = state.letterbox;
    pass.uniforms.uEnergy.value = state.energy;
    pass.uniforms.uWeave.value = state.reducedMotion ? 0 : 1;
    resolution.set(window.innerWidth * window.devicePixelRatio, window.innerHeight * window.devicePixelRatio);
    pass.uniforms.uResolution.value.copy(resolution);
  }
  
  return { pass, update };
}

const FilmShader = {
  name: 'FilmShader',
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0.0 },
    uGrain: { value: 0.06 },
    uGamma: { value: 1.0 },
    uCA: { value: 0.0025 },
    uVignette: { value: 0.42 },
    uLetterbox: { value: 0.0 },
    uResolution: { value: new THREE.Vector2() },
    uEnergy: { value: 0.0 },
    uWeave: { value: 1.0 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uGrain;
    uniform float uGamma;
    uniform float uCA;
    uniform float uVignette;
    uniform float uLetterbox;
    uniform vec2 uResolution;
    uniform float uEnergy;
    uniform float uWeave;
    varying vec2 vUv;
    
    float hash(vec2 st) {
      return fract(sin(dot(st.xy, vec2(12.9898, 78.233))) * 43758.5453);
    }
    
    void main() {
      vec2 uv = vUv;
      
      // Gate weave
      if (uWeave > 0.5) {
        uv += vec2(sin(uTime * 13.1), cos(uTime * 11.7)) * 0.00035 * uWeave;
      }
      
      // Radial chromatic aberration
      vec2 dir = uv - 0.5;
      vec3 color = texture2D(tDiffuse, uv).rgb;
      vec3 r = texture2D(tDiffuse, uv + dir * uCA).rgb;
      vec3 b = texture2D(tDiffuse, uv - dir * uCA).rgb;
      color.r = r.r;
      color.b = b.b;
      
      // Split-tone grade
      float l = dot(color, vec3(0.2126, 0.7152, 0.0722));
      vec3 shadows = vec3(0.92, 1.0, 1.08);
      vec3 highlights = vec3(1.06, 1.0, 0.94);
      float t = smoothstep(0.05, 0.8, l / (1.0 + l));
      color *= mix(shadows, highlights, t);
      
      // Toe lift
      color = color * 0.97 + 0.008;
      
      // Gamma
      color = pow(max(color, 0.0), vec3(1.0 / uGamma));
      
      // Vignette
      float vignette = 1.0 - smoothstep(0.0, 1.0, length(uv - 0.5) * 1.414);
      color *= vignette * uVignette + (1.0 - uVignette);
      
      // Film grain
      if (uGrain > 0.0) {
        float n = fract(sin(dot(gl_FragCoord.xy + vec2(fract(uTime*7.13)*917.0, fract(uTime*3.71)*613.0), vec2(12.9898,78.233))) * 43758.5453) - 0.5;
        float lt = clamp(l / (1.0 + l), 0.0, 1.0);
        float w = 4.0 * lt * (1.0 - lt);
        color += n * uGrain * (0.35 + w) * max(l, 0.05) * 2.0;
      }
      
      // Letterbox
      if (uLetterbox > 0.0) {
        float bar = uLetterbox * 0.12;
        float m = smoothstep(bar, bar + 0.002, uv.y) * smoothstep(bar, bar + 0.002, 1.0 - uv.y);
        color *= m;
      }
      
      gl_FragColor = vec4(color, 1.0);
    }
  `
};
