import * as THREE from 'three';

export function createInteraction(state, { canvas, camera, floorY, onTap }) {
  canvas.style.touchAction = 'none';
  
  const pointers = new Map();
  let lastTapTime = 0;
  let lastTapPos = { x: 0, y: 0 };
  let longPressTimer = null;
  let isLongPressed = false;
  let doubleTapTimeout = null;
  let lastPointerDownTime = 0;
  let lastPointerDownPos = { x: 0, y: 0 };
  
  const raycaster = new THREE.Raycaster();
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -floorY);
  const intersection = new THREE.Vector3();
  
  const velocity = new THREE.Vector2();
  const smoothedVelocity = new THREE.Vector2();
  
  function updatePointer(id, x, y, isDown) {
    const pointer = pointers.get(id) || { x, y, down: false, lastX: x, lastY: y, downTime: 0 };
    
    if (isDown && !pointer.down) {
      pointer.down = true;
      pointer.downTime = performance.now();
      pointer.lastX = x;
      pointer.lastY = y;
    } else if (!isDown && pointer.down) {
      pointer.down = false;
      const now = performance.now();
      const dx = x - pointer.lastX;
      const dy = y - pointer.lastY;
      const distance = Math.sqrt(dx * dx + dy * dy);
      
      if (now - pointer.downTime < 250 && distance < 8) {
        // Tap
        const nx = (x / canvas.clientWidth) * 2 - 1;
        const ny = -(y / canvas.clientHeight) * 2 + 1;
        state.pointer.x = x;
        state.pointer.y = y;
        state.pointer.nx = nx;
        state.pointer.ny = ny;
        
        raycaster.setFromCamera(new THREE.Vector2(nx, ny), camera);
        raycaster.ray.intersectPlane(plane, intersection);
        
        if (intersection.length() > 0) {
          state.ripples.push({
            x: intersection.x,
            z: intersection.z,
            t0: state.time,
            strength: 1
          });
          if (state.ripples.length > 8) state.ripples.shift();
          onTap && onTap(intersection);
          state.energy = Math.min(1, state.energy + 0.65);
        }
      }
    }
    
    pointer.x = x;
    pointer.y = y;
    
    if (pointer.down) {
      const dx = x - pointer.lastX;
      const dy = y - pointer.lastY;
      velocity.set(dx, dy);
      pointer.lastX = x;
      pointer.lastY = y;
    }
    
    pointers.set(id, pointer);
  }
  
  function handlePointerDown(event) {
    event.preventDefault();
    const rect = canvas.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    
    updatePointer(event.pointerId, x, y, true);
    canvas.setPointerCapture(event.pointerId);
    
    if (pointers.size === 1) {
      const pointer = pointers.values().next().value;
      lastPointerDownTime = performance.now();
      lastPointerDownPos = { x: pointer.x, y: pointer.y };
      
      longPressTimer = setTimeout(() => {
        isLongPressed = true;
        state.slowmo = 0.15;
      }, 600);
    }
  }
  
  function handlePointerMove(event) {
    event.preventDefault();
    const rect = canvas.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    
    updatePointer(event.pointerId, x, y, event.buttons !== 0);
    
    if (pointers.size === 1) {
      const pointer = pointers.values().next().value;
      const dx = pointer.x - lastPointerDownPos.x;
      const dy = pointer.y - lastPointerDownPos.y;
      const distance = Math.sqrt(dx * dx + dy * dy);
      
      if (distance > 8) {
        clearTimeout(longPressTimer);
        isLongPressed = false;
        state.slowmo = 1.0;
      }
    }
  }
  
  function handlePointerUp(event) {
    event.preventDefault();
    const rect = canvas.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    
    updatePointer(event.pointerId, x, y, false);
    
    if (pointers.size === 0) {
      clearTimeout(longPressTimer);
      isLongPressed = false;
      state.slowmo = 1.0;
    }
  }
  
  function handlePointerCancel(event) {
    event.preventDefault();
    const rect = canvas.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    
    updatePointer(event.pointerId, x, y, false);
    
    if (pointers.size === 0) {
      clearTimeout(longPressTimer);
      isLongPressed = false;
      state.slowmo = 1.0;
    }
  }
  
  function handleWheel(event) {
    event.preventDefault();
    state.focus = Math.max(3, Math.min(40, state.focus + event.deltaY * 0.01));
    window.dispatchEvent(new CustomEvent('tessera:focus-manual'));
  }
  
  function handleKeyDown(event) {
    switch (event.key) {
      case 'h':
      case 'H':
        document.body.classList.toggle('hud-hidden');
        break;
      case ' ':
        event.preventDefault();
        // Tap at screen center
        const nx = 0;
        const ny = 0;
        state.pointer.nx = nx;
        state.pointer.ny = ny;
        
        raycaster.setFromCamera(new THREE.Vector2(nx, ny), camera);
        raycaster.ray.intersectPlane(plane, intersection);
        
        if (intersection.length() > 0) {
          state.ripples.push({
            x: intersection.x,
            z: intersection.z,
            t0: state.time,
            strength: 1
          });
          if (state.ripples.length > 8) state.ripples.shift();
          onTap && onTap(intersection);
          state.energy = Math.min(1, state.energy + 0.65);
        }
        break;
      case 'r':
      case 'R':
        window.dispatchEvent(new CustomEvent('tessera:reset'));
        break;
    }
  }
  
  function handleDoubleClick(event) {
    event.preventDefault();
    document.body.classList.toggle('hud-hidden');
  }
  
  canvas.addEventListener('pointerdown', handlePointerDown);
  canvas.addEventListener('pointermove', handlePointerMove);
  canvas.addEventListener('pointerup', handlePointerUp);
  canvas.addEventListener('pointercancel', handlePointerCancel);
  canvas.addEventListener('wheel', handleWheel, { passive: false });
  window.addEventListener('keydown', handleKeyDown);
  canvas.addEventListener('dblclick', handleDoubleClick);
  
  return {
    update(dt, t) {
      // Energy decay
      state.energy *= Math.exp(-dt * 1.4);
      
      // Velocity smoothing
      smoothedVelocity.lerp(velocity, 1 - Math.exp(-dt * 10));
      state.pointer.vx = smoothedVelocity.x;
      state.pointer.vy = smoothedVelocity.y;
      
      // Pointer position update
      if (pointers.size > 0) {
        const pointer = pointers.values().next().value;
        state.pointer.x = pointer.x;
        state.pointer.y = pointer.y;
        state.pointer.nx = (pointer.x / canvas.clientWidth) * 2 - 1;
        state.pointer.ny = -(pointer.y / canvas.clientHeight) * 2 + 1;
      }
      
      // Drag rotation
      if (pointers.size === 1) {
        const pointer = pointers.values().next().value;
        if (pointer.down) {
          const dx = pointer.x - pointer.lastX;
          const dy = pointer.y - pointer.lastY;
          state.rot4v.xw += dx * 0.9 * dt * 6;
          state.rot4v.yw += -dy * 0.9 * dt * 6;
          state.rot4v.xw = Math.max(-2.5, Math.min(2.5, state.rot4v.xw));
          state.rot4v.yw = Math.max(-2.5, Math.min(2.5, state.rot4v.yw));
        }
      }
      
      // Rotation decay
      if (pointers.size === 0) {
        state.rot4v.xw += (0.11 - state.rot4v.xw) * (1 - Math.exp(-dt * 8));
        state.rot4v.yw += (0.07 - state.rot4v.yw) * (1 - Math.exp(-dt * 8));
        state.rot4v.zw += (0.05 - state.rot4v.zw) * (1 - Math.exp(-dt * 8));
        state.rot4v.xy += (0.02 - state.rot4v.xy) * (1 - Math.exp(-dt * 8));
      }
      
      // Slowmo easing
      if (isLongPressed) {
        state.slowmo = 0.15;
      } else {
        state.slowmo += (1 - state.slowmo) * (1 - Math.exp(-dt * 4));
      }
    }
  };
}
