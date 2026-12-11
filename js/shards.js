import * as THREE from 'three';

// Simple 32-bit hash function for deterministic random numbers
function mulberry32(a) {
  return function() {
    a |= 0; a = a + 0x6d2b79f5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

// Helper to create a random number generator with a seed
function createRandom(seed) {
  const rng = mulberry32(seed);
  return () => rng();
}

export function createShards(state, envMap) {
  const count = 46;
  const shards = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshPhysicalMaterial({
      color: 0x07090c,
      roughness: 0.18,
      metalness: 0.0,
      clearcoat: 1,
      clearcoatRoughness: 0.05,
      envMap: envMap,
      envMapIntensity: 1.4,
      sheen: 0.3,
      sheenColor: 0x5ff3ff,
    }),
    count
  );
  
  const seams = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshBasicMaterial({
      color: 0x5ff3ff,
      toneMapped: true,
    }),
    count
  );
  
  // Set shadow properties on the mesh, not the material
  shards.castShadow = true;
  shards.receiveShadow = true;
  seams.castShadow = false;
  seams.receiveShadow = false;
  
  const object3D = new THREE.Group();
  object3D.add(shards);
  object3D.add(seams);
  
  // Precompute instance transforms
  const transforms = new Array(count);
  const random = createRandom(1337);
  
  for (let i = 0; i < count; i++) {
    const angle = random() * Math.PI * 2;
    const radius = 6 + random() * 32;
    let x = Math.cos(angle) * radius;
    let z = Math.sin(angle) * radius;
    
    // Avoid camera corridor
    if (Math.abs(x) < 3 && z > 0) {
      // Reposition if in corridor
      const newRadius = 45 + random() * 25;
      const newAngle = random() * Math.PI * 2;
      x = Math.cos(newAngle) * newRadius;
      z = Math.sin(newAngle) * newRadius;
    }
    
    const isFloating = random() < 0.4;
    const height = 1.8 + random() * 5.7;
    const width = 0.25 + random() * 0.85;
    const depth = 0.08 + random() * 0.17;
    
    const y = isFloating ? 1.5 + random() * 7.5 : height / 2 * 0.2 - 0.3;
    
    const rotationX = (random() - 0.5) * 0.7;
    const rotationZ = (random() - 0.5) * 0.7;
    
    transforms[i] = {
      position: new THREE.Vector3(x, y, z),
      scale: new THREE.Vector3(width, height, depth),
      rotationX,
      rotationZ,
      isFloating,
      floatingOffset: random() * Math.PI * 2,
      floatingSpeed: 0.5 + random() * 0.5,
      seamOffset: random() * Math.PI * 2,
    };
  }
  
  // Precompute local seam matrices
  const localSeamMatrices = new Array(count);
  const tempMatrix2 = new THREE.Matrix4();
  const tempMatrix3 = new THREE.Matrix4();
  
  for (let i = 0; i < count; i++) {
    const t = transforms[i];
    const scale = t.scale;
    // Local seam matrix (position at 30% height, scaled to fit slab)
    const seamPosition = new THREE.Vector3(0, scale.y * 0.3, 0);
    const seamScale = new THREE.Vector3(
      scale.x * 1.01,
      0.012,
      scale.z * 1.05
    );
    
    tempMatrix2.compose(
      seamPosition,
      new THREE.Quaternion(),
      seamScale
    );
    localSeamMatrices[i] = tempMatrix2.clone();
  }
  
  // Set initial matrices
  const matrix = new THREE.Matrix4();
  const tempQuat = new THREE.Quaternion();
  const tempVec = new THREE.Vector3();
  const tempEuler = new THREE.Euler();
  
  for (let i = 0; i < count; i++) {
    const t = transforms[i];
    
    // Shard matrix
    tempQuat.setFromEuler(tempEuler.set(t.rotationX, 0, t.rotationZ));
    matrix.compose(
      t.position,
      tempQuat,
      t.scale
    );
    shards.setMatrixAt(i, matrix);
    
    // Seam matrix (slightly offset and scaled)
    tempMatrix3.multiplyMatrices(matrix, localSeamMatrices[i]);
    seams.setMatrixAt(i, tempMatrix3);
  }
  
  // Update function
  const tempMatrix = new THREE.Matrix4();
  const tempMatrix4 = new THREE.Matrix4();
  const tempVec2 = new THREE.Vector3();
  const tempEuler2 = new THREE.Euler();
  
  function update(dt, t) {
    // Update floating positions
    for (let i = 0; i < count; i++) {
      const tform = transforms[i];
      if (tform.isFloating) {
        const y = tform.position.y + Math.sin(t * tform.floatingSpeed + tform.floatingOffset) * 0.25;
        const yaw = t * 0.1 + tform.floatingOffset * 0.5;
        
        tempVec2.copy(tform.position).setY(y);
        tempEuler2.set(tform.rotationX, yaw, tform.rotationZ);
        tempQuat.setFromEuler(tempEuler2);
        
        matrix.compose(
          tempVec2,
          tempQuat,
          tform.scale
        );
        shards.setMatrixAt(i, matrix);
        
        // Update seam matrix
        tempMatrix4.multiplyMatrices(matrix, localSeamMatrices[i]);
        seams.setMatrixAt(i, tempMatrix4);
      }
    }
    
    // Update seam emissive intensities
    const baseIntensity = 1.5;
    const energyFactor = 4 * state.energy;
    const intensity = baseIntensity + energyFactor;
    
    // Set the color for all seams at once
    seams.material.color.setRGB(0.37 * intensity, 0.95 * intensity, 1.0 * intensity);
    
    // Update instance matrices
    shards.instanceMatrix.needsUpdate = true;
    seams.instanceMatrix.needsUpdate = true;
  }
  
  return {
    object3D,
    update
  };
}
