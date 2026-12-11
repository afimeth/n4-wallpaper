import * as THREE from 'three';

const _v4a = new THREE.Vector4();
const _v4b = new THREE.Vector4();
const _v3a = new THREE.Vector3();
const _v3b = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _m = new THREE.Matrix4();
const _m2 = new THREE.Matrix4();
const _v3pos = new THREE.Vector3();
const _v3scale = new THREE.Vector3();
const _v3dir = new THREE.Vector3();
const _v3tmp = new THREE.Vector3();
const _identityQ = new THREE.Quaternion();

export function createTesseract(state, envMap) {
  const group = new THREE.Group();
  group.position.y = 2.2;
  
  // 4D hypercube vertices (±1)^4
  const vertices4D = [];
  for (let i = 0; i < 16; i++) {
    const x = (i & 1) ? 1 : -1;
    const y = (i & 2) ? 1 : -1;
    const z = (i & 4) ? 1 : -1;
    const w = (i & 8) ? 1 : -1;
    vertices4D.push(new THREE.Vector4(x, y, z, w));
  }
  
  // 32 edges (pairs differing in exactly one coordinate)
  const edges = [];
  for (let i = 0; i < 16; i++) {
    for (let j = i + 1; j < 16; j++) {
      let diff = 0;
      if (vertices4D[i].x !== vertices4D[j].x) diff++;
      if (vertices4D[i].y !== vertices4D[j].y) diff++;
      if (vertices4D[i].z !== vertices4D[j].z) diff++;
      if (vertices4D[i].w !== vertices4D[j].w) diff++;
      if (diff === 1) {
        edges.push([i, j]);
      }
    }
  }
  
  // Edge cylinders
  const edgeGeometry = new THREE.CylinderGeometry(1, 1, 1, 8, 1, true);
  const edgeMaterial = new THREE.MeshStandardMaterial({
    color: 0x0b1118,
    emissive: 0x5ff3ff,
    emissiveIntensity: 2.2,
    metalness: 0.2,
    roughness: 0.35,
    toneMapped: true
  });
  const edgeMesh = new THREE.InstancedMesh(edgeGeometry, edgeMaterial, edges.length);
  edgeMesh.castShadow = true;
  group.add(edgeMesh);
  
  // Vertex spheres
  const vertexGeometry = new THREE.SphereGeometry(1, 16, 12);
  const vertexMaterial = new THREE.MeshStandardMaterial({
    color: 0x0b1118,
    emissive: 0xffb070,
    emissiveIntensity: 3,
    metalness: 0.2,
    roughness: 0.35,
    toneMapped: true
  });
  const vertexMesh = new THREE.InstancedMesh(vertexGeometry, vertexMaterial, vertices4D.length);
  vertexMesh.castShadow = true;
  group.add(vertexMesh);
  
  // Core glass cube
  const coreGeometry = new THREE.BoxGeometry(0.42, 0.42, 0.42);
  const coreMaterial = new THREE.MeshPhysicalMaterial({
    transmission: 1,
    thickness: 1.2,
    roughness: 0.08,
    ior: 1.45,
    iridescence: 0.6,
    envMap: envMap,
    envMapIntensity: 1.2,
    color: 0xbfe9ff,
    attenuationColor: 0x5ff3ff,
    attenuationDistance: 2.5
  });
  const coreMesh = new THREE.Mesh(coreGeometry, coreMaterial);
  coreMesh.castShadow = true;
  group.add(coreMesh);
  
  // Core light
  const coreLight = new THREE.PointLight(0x5ff3ff, 6, 9, 2);
  coreLight.castShadow = false;
  coreMesh.add(coreLight);
  
  // Preallocated arrays
  const kValues = new Float32Array(16);
  const projectedVertices = [];
  for (let i = 0; i < 16; i++) {
    projectedVertices.push(new THREE.Vector3());
  }
  
  function update(dt, t) {
    // Update group position with bobbing
    group.position.y = 2.2 + 0.12 * Math.sin(t * 0.6);
    
    // Update rotation
    const rot4 = state.rot4;
    
    // Precompute cos/sin values
    const cosXW = Math.cos(rot4.xw);
    const sinXW = Math.sin(rot4.xw);
    const cosYW = Math.cos(rot4.yw);
    const sinYW = Math.sin(rot4.yw);
    const cosZW = Math.cos(rot4.zw);
    const sinZW = Math.sin(rot4.zw);
    const cosXY = Math.cos(rot4.xy);
    const sinXY = Math.sin(rot4.xy);
    
    // Rotate 4D vertices
    for (let i = 0; i < vertices4D.length; i++) {
      const v = vertices4D[i];
      _v4a.copy(v);
      
      // XW rotation
      const temp = _v4a.x;
      _v4a.x = _v4a.x * cosXW - _v4a.w * sinXW;
      _v4a.w = temp * sinXW + _v4a.w * cosXW;
      
      // YW rotation
      const temp2 = _v4a.y;
      _v4a.y = _v4a.y * cosYW - _v4a.w * sinYW;
      _v4a.w = temp2 * sinYW + _v4a.w * cosYW;
      
      // ZW rotation
      const temp3 = _v4a.z;
      _v4a.z = _v4a.z * cosZW - _v4a.w * sinZW;
      _v4a.w = temp3 * sinZW + _v4a.w * cosZW;
      
      // XY rotation
      const temp4 = _v4a.x;
      _v4a.x = _v4a.x * cosXY - _v4a.y * sinXY;
      _v4a.y = temp4 * sinXY + _v4a.y * cosXY;
      
      // Perspective project 4D to 3D
      const k = 4.0 / (4.0 - _v4a.w);
      kValues[i] = k;
      const scale = 0.85;
      projectedVertices[i].set(
        _v4a.x * k * scale,
        _v4a.y * k * scale,
        _v4a.z * k * scale
      );
    }
    
    // Update edges
    for (let i = 0; i < edges.length; i++) {
      const [a, b] = edges[i];
      const pa = projectedVertices[a];
      const pb = projectedVertices[b];
      
      // Calculate midpoint
      _v3pos.set(
        (pa.x + pb.x) * 0.5,
        (pa.y + pb.y) * 0.5,
        (pa.z + pb.z) * 0.5
      );
      
      // Calculate direction
      _v3dir.copy(pb).sub(pa);
      const length = _v3dir.length();
      _v3dir.divideScalar(length);
      
      // Calculate scale
      const r = 0.011 * 0.5 * (kValues[a] + kValues[b]);
      _v3scale.set(r, length, r);
      
      // Calculate rotation
      _q.setFromUnitVectors(_v3tmp.set(0, 1, 0), _v3dir);
      
      // Apply to matrix
      _m.compose(_v3pos, _q, _v3scale);
      edgeMesh.setMatrixAt(i, _m);
    }
    
    // Update vertices
    for (let i = 0; i < vertices4D.length; i++) {
      const k = kValues[i];
      const r = 0.03 * k;
      
      _v3pos.copy(projectedVertices[i]);
      _v3scale.set(r, r, r);
      
      _m.compose(_v3pos, _identityQ, _v3scale);
      vertexMesh.setMatrixAt(i, _m);
    }
    
    // Update materials
    const emissiveIntensity = 1.1 + 4 * state.energy;
    edgeMaterial.emissiveIntensity = emissiveIntensity;
    
    const vertexEmissiveIntensity = 1.6 + 4 * state.energy;
    vertexMaterial.emissiveIntensity = vertexEmissiveIntensity;
    
    // Update core
    coreMesh.rotation.y += dt * 0.2;
    coreMesh.rotation.x += dt * 0.1;
    coreLight.intensity = 3 + 18 * state.energy;
    
    // Mark matrices as updated
    edgeMesh.instanceMatrix.needsUpdate = true;
    vertexMesh.instanceMatrix.needsUpdate = true;
  }
  
  return {
    object3D: group,
    update
  };
}
