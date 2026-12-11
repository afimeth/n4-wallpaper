import * as THREE from 'three';

// Simple seeded RNG
function mulberry32(a) {
  return function() {
    a |= 0; a = a + 1640531513 | 0;
    let t = Math.imul(a ^ a >>> 16, 2246822507);
    t = t + Math.imul(t ^ t >>> 13, 3266489911) | 0;
    return (t ^ t >>> 16) >>> 0;
  };
}

const rng = mulberry32(7);

export function createParticles(state, camera) {
  const count = 7000;
  const positions = new Float32Array(count * 3);
  const aSeeds = new Float32Array(count);
  const aSizes = new Float32Array(count);

  for (let i = 0; i < count; i++) {
    const i3 = i * 3;
    positions[i3] = (rng() / 0x100000000 - 0.5) * 80;
    positions[i3 + 1] = (rng() / 0x100000000) * 13.9 + 0.1;
    positions[i3 + 2] = -60 + (rng() / 0x100000000) * 78;
    
    aSeeds[i] = rng() / 0x100000000;
    aSizes[i] = 0.5 + (rng() / 0x100000000) * 0.5;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aSeed', new THREE.BufferAttribute(aSeeds, 1));
  geometry.setAttribute('aSize', new THREE.BufferAttribute(aSizes, 1));

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uEnergy: { value: 0 },
      uPixelRatio: { value: 0 },
      uPointer: { value: new THREE.Vector3() },
      uPush: { value: 0 }
    },
    vertexShader: `
      uniform float uTime;
      uniform float uEnergy;
      uniform float uPixelRatio;
      uniform vec3 uPointer;
      uniform float uPush;
      
      attribute float aSeed;
      attribute float aSize;
      
      varying float vDepth;
      varying float vSeed;
      
      void main() {
        vec3 pos = position;
        
        // Drift with curl noise
        vec3 noisePos = pos * 0.15 + vec3(uTime * 0.05) + aSeed * 6.2831;
        vec3 curl = vec3(
          sin(noisePos.y * 0.7) * cos(noisePos.z * 0.5),
          sin(noisePos.z * 0.3) * cos(noisePos.x * 0.9),
          sin(noisePos.x * 0.5) * cos(noisePos.y * 0.8)
        );
        pos += curl * 0.5;
        
        // Slow overall flow
        pos.x += sin(uTime * 0.03 + aSeed * 10.0) * 0.6;
        
        // Push away from pointer
        vec3 dv = pos - uPointer;
        float d = length(dv);
        pos += normalize(dv + 1e-4) * uPush * 1.8 * (1.0 - smoothstep(0.0, 4.0, d));
        
        vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
        vDepth = -mvPosition.z;
        vSeed = aSeed;
        
        gl_Position = projectionMatrix * mvPosition;
        gl_PointSize = aSize * 90.0 / -mvPosition.z * uPixelRatio;
        gl_PointSize = clamp(gl_PointSize, 1.0, 48.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uEnergy;
      
      varying float vDepth;
      varying float vSeed;
      
      void main() {
        vec2 uv = gl_PointCoord - vec2(0.5);
        float dist = length(uv);
        
        // Soft disc
        float alpha = 1.0 - smoothstep(0.0, 0.5, dist);
        
        // Depth-based fading
        alpha *= smoothstep(0.5, 3.0, vDepth) * (1.0 - smoothstep(30.0, 75.0, vDepth));
        
        // Color mix
        vec3 color = mix(vec3(0.55, 0.75, 1.0), vec3(1.0, 0.75, 0.45), step(0.93, vSeed));
        color *= 0.6 * (0.6 + uEnergy * 1.6);
        
        // Twinkle
        float twinkle = sin(uTime * 3.0 + vSeed * 50.0) * 0.5 + 0.5;
        alpha *= 0.55 + 0.45 * twinkle;
        
        gl_FragColor = vec4(color, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });

  const points = new THREE.Points(geometry, material);

  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -2.2);
  const raycaster = new THREE.Raycaster();
  const tempVector = new THREE.Vector3();
  const tempVector2 = new THREE.Vector3();

  function update(dt, t) {
    material.uniforms.uTime.value = t;
    material.uniforms.uEnergy.value = state.energy;
    material.uniforms.uPixelRatio.value = Math.min(window.devicePixelRatio, 1.75);
    
    // Compute pointer position
    const pointer = state.pointer;
    raycaster.setFromCamera(new THREE.Vector2(pointer.nx, pointer.ny), camera);
    const point = raycaster.ray.intersectPlane(plane, tempVector);
    if (point) {
      material.uniforms.uPointer.value.copy(point);
    }
    material.uniforms.uPush.value = state.energy;
  }

  return { points, update };
}
