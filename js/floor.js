import * as THREE from 'three';

export function createFloor(state, textures) {
  const geometry = new THREE.PlaneGeometry(220, 220, 1, 1);
  geometry.rotateX(-Math.PI / 2);
  
  // Set texture properties
  textures.albedo.wrapS = THREE.RepeatWrapping;
  textures.albedo.wrapT = THREE.RepeatWrapping;
  textures.albedo.repeat.set(18, 18);
  textures.albedo.anisotropy = 8;
  textures.albedo.colorSpace = THREE.SRGBColorSpace;
  
  textures.normal.wrapS = THREE.RepeatWrapping;
  textures.normal.wrapT = THREE.RepeatWrapping;
  textures.normal.repeat.set(18, 18);
  textures.normal.anisotropy = 8;
  
  textures.rough.wrapS = THREE.RepeatWrapping;
  textures.rough.wrapT = THREE.RepeatWrapping;
  textures.rough.repeat.set(18, 18);
  textures.rough.anisotropy = 8;
  
  const material = new THREE.MeshPhysicalMaterial({
    map: textures.albedo,
    normalMap: textures.normal,
    roughnessMap: textures.rough,
    roughness: 0.55,
    metalness: 0.0,
    clearcoat: 0.85,
    clearcoatRoughness: 0.12,
    color: 0x4a5560,
    envMapIntensity: 0.9
  });
  
  const uniforms = {
    uTime: { value: 0 },
    uRipples: { value: Array.from({ length: 8 }, () => new THREE.Vector4()) }
  };
  
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = 'varying vec3 vWorldPos;\n' + 
      shader.vertexShader.replace('#include <worldpos_vertex>', 
        '#include <worldpos_vertex>\n vWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = 'varying vec3 vWorldPos;\nuniform float uTime;\nuniform vec4 uRipples[8];\n' + 
      shader.fragmentShader.replace('#include <normal_fragment_maps>', 
        '#include <normal_fragment_maps>\n vec2 rG = vec2(0.0); float rRing = 0.0; for (int i = 0; i < 8; i++) { vec4 r = uRipples[i]; if (r.w <= 0.0) continue; vec2 dv = vWorldPos.xz - r.xy; float d = length(dv) + 1e-4; float age = max(uTime - r.z, 0.0); float x = (d - age*6.0)*1.4; float ring = exp(-x*x) * exp(-age*0.9) * r.w; rRing += ring; rG += (dv/d) * (-2.0*x*1.4) * ring; } normal = normalize(normal + mat3(viewMatrix) * vec3(rG.x, 0.0, rG.y) * 0.12);').replace('#include <emissivemap_fragment>', 
        '#include <emissivemap_fragment>\n totalEmissiveRadiance += vec3(0.0, 0.9, 1.0) * rRing * 0.35;');
  };
  
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.y = 0;
  mesh.receiveShadow = true;
  
  return {
    mesh,
    update(dt, t) {
      uniforms.uTime.value = state.time;
      
      // Copy ripples into uniform array
      for (let i = 0; i < 8; i++) {
        if (i < state.ripples.length) {
          const r = state.ripples[i];
          uniforms.uRipples.value[i].set(r.x, r.z, r.t0, r.strength);
        } else {
          uniforms.uRipples.value[i].set(0, 0, 0, 0);
        }
      }
    }
  };
}
