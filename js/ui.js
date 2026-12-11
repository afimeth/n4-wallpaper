export function createUI(state, presets) {
  const hud = document.getElementById('hud');
  hud.innerHTML = '';
  
  const title = document.createElement('h2');
  title.textContent = 'Tessera';
  const subtitle = document.createElement('small');
  subtitle.textContent = 'film controls';
  title.appendChild(subtitle);
  hud.appendChild(title);
  
  const rows = [];
  const chips = [];
  let activePreset = null;
  let presetTween = null;
  let idleTimeout = null;
  let dragging = new Set();
  
  const params = [
    { name: 'Exposure', key: 'exposure', min: 0.3, max: 2.2, step: 0.01 },
    { name: 'Gamma', key: 'gamma', min: 0.7, max: 1.6, step: 0.01 },
    { name: 'Grain', key: 'grain', min: 0, max: 0.2, step: 0.001 },
    { name: 'Focus', key: 'focus', min: 3, max: 40, step: 0.1 },
    { name: 'Aperture', key: 'aperture', min: 0, max: 0.006, step: 0.00001 },
    { name: 'Bloom', key: 'bloom', min: 0, max: 2, step: 0.01 },
    { name: 'Aberration', key: 'ca', min: 0, max: 0.008, step: 0.0001 },
    { name: 'Letterbox', key: 'letterbox', min: 0, max: 1, step: 0.01 },
  ];
  
  const lastWritten = {};
  
  params.forEach(param => {
    const row = document.createElement('div');
    row.className = 'row';
    
    const label = document.createElement('label');
    label.htmlFor = 'ctl-' + param.key;
    label.textContent = param.name;
    row.appendChild(label);
    
    const input = document.createElement('input');
    input.type = 'range';
    input.min = param.min;
    input.max = param.max;
    input.step = param.step;
    input.id = 'ctl-' + param.key;
    input.value = state[param.key];
    
    const output = document.createElement('output');
    output.textContent = param.key === 'aperture' || param.key === 'ca' ? 
      state[param.key].toFixed(4) : 
      state[param.key].toFixed(2);
    
    input.addEventListener('pointerdown', () => {
      dragging.add(input);
    });
    
    input.addEventListener('pointerup', () => {
      dragging.delete(input);
    });
    
    input.addEventListener('input', (e) => {
      const value = parseFloat(e.target.value);
      state[param.key] = value;
      
      const formatted = param.key === 'aperture' || param.key === 'ca' ? 
        value.toFixed(4) : 
        value.toFixed(2);
      output.textContent = formatted;
      
      if (param.name === 'Focus') {
        window.dispatchEvent(new Event('tessera:focus-manual'));
      }
    });
    
    row.appendChild(input);
    row.appendChild(output);
    hud.appendChild(row);
    rows.push({ input, output, key: param.key });
    lastWritten[param.key] = state[param.key];
  });
  
  const chipsContainer = document.createElement('div');
  chipsContainer.className = 'chips';
  
  Object.keys(presets).forEach(presetName => {
    const button = document.createElement('button');
    button.className = 'chip';
    button.textContent = presetName;
    button.type = 'button';
    
    button.addEventListener('click', () => {
      // Blur focus from any active input
      if (document.activeElement && dragging.has(document.activeElement)) {
        document.activeElement.blur();
      }
      
      presetTween = {
        from: {},
        to: {},
        startTime: performance.now(),
        duration: 800
      };
      
      Object.keys(presets[presetName]).forEach(key => {
        presetTween.from[key] = state[key];
        presetTween.to[key] = presets[presetName][key];
      });
      
      activePreset = presetName;
      
      // Update aria-pressed
      chips.forEach(chip => {
        chip.setAttribute('aria-pressed', chip === button);
      });
      button.setAttribute('aria-pressed', true);
    });
    
    chipsContainer.appendChild(button);
    chips.push(button);
  });
  
  hud.appendChild(chipsContainer);
  
  // Reset event listener
  window.addEventListener('tessera:reset', () => {
    // Blur focus from any active input
    if (document.activeElement && dragging.has(document.activeElement)) {
      document.activeElement.blur();
    }
    
    presetTween = {
      from: {},
      to: {},
      startTime: performance.now(),
      duration: 800
    };
    
    Object.keys(presets.Noir).forEach(key => {
      presetTween.from[key] = state[key];
      presetTween.to[key] = presets.Noir[key];
    });
    
    activePreset = 'Noir';
    
    // Update aria-pressed
    chips.forEach(chip => {
      chip.setAttribute('aria-pressed', chip.textContent === 'Noir');
    });
  });
  
  // Idle timeout
  const resetIdleTimeout = () => {
    clearTimeout(idleTimeout);
    hud.classList.remove('idle');
    idleTimeout = setTimeout(() => {
      hud.classList.add('idle');
    }, 3500);
  };
  
  window.addEventListener('pointermove', resetIdleTimeout);
  window.addEventListener('pointerdown', resetIdleTimeout);
  
  resetIdleTimeout();
  
  return {
    update(dt, t) {
      // Update sliders from state
      rows.forEach(row => {
        const value = state[row.key];
        if (Math.abs(value - lastWritten[row.key]) > 1e-6 && 
            !dragging.has(row.input) && 
            document.activeElement !== row.input) {
          row.input.value = value;
          lastWritten[row.key] = value;
          
          const formatted = row.key === 'aperture' || row.key === 'ca' ? 
            value.toFixed(4) : 
            value.toFixed(2);
          row.output.textContent = formatted;
        }
      });
      
      // Update preset chips
      chips.forEach(chip => {
        chip.classList.toggle('on', chip.textContent === activePreset);
        chip.setAttribute('aria-pressed', chip.textContent === activePreset);
      });
      
      // Handle preset tweening
      if (presetTween) {
        const elapsed = performance.now() - presetTween.startTime;
        const progress = Math.min(elapsed / presetTween.duration, 1);
        const t = progress * progress * (3 - 2 * progress); // smoothstep
        
        Object.keys(presetTween.to).forEach(key => {
          state[key] = presetTween.from[key] + (presetTween.to[key] - presetTween.from[key]) * t;
        });
        
        if (progress >= 1) {
          presetTween = null;
        }
      }
    }
  };
}
