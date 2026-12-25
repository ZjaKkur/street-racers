import {
  GRAPHICS_PRESETS,
  getState,
  updateSettings,
  applyGraphicsPreset,
  resetSettingsOnly,
  resetSave,
  addCredits,
} from '../state/gameState.js';
import { audioEngine, RADIO_STATIONS } from '../audio/audioEngine.js';

export function createSettingsUI({
  onApplyRuntime,
  onWindowCommand,
  onResetAllData,
  onAddSandboxCredits,
  onCycleRadioSync,
}) {
  const modal = document.getElementById('modal-settings');
  const closeBtn = document.getElementById('btn-close-settings');
  const tabBtns = modal.querySelectorAll('.settings-tab');
  const panels = modal.querySelectorAll('.settings-panel');

  function showTab(tabId) {
    tabBtns.forEach((b) => b.classList.toggle('active', b.dataset.stab === tabId));
    panels.forEach((p) => p.classList.toggle('active', p.id === `stab-${tabId}`));
  }

  tabBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      audioEngine.playUIClick();
      showTab(btn.dataset.stab);
    });
  });

  function setChipGroup(containerId, attr, value) {
    const el = document.getElementById(containerId);
    if (!el) return;
    el.querySelectorAll('.chip-opt').forEach((b) => {
      b.classList.toggle('active', String(b.dataset[attr]) === String(value));
    });
  }

  function sync() {
    const s = getState().settings;

    // Presets
    const presetsWrap = document.getElementById('settings-preset-grid');
    presetsWrap.innerHTML = Object.values(GRAPHICS_PRESETS)
      .map(
        (p) => `
        <button class="preset-card ${s.graphicsPreset === p.id ? 'active' : ''}" data-preset="${p.id}">
          <div class="preset-card-head">
            <strong>${p.label}</strong>
            <span class="preset-tag">${p.tag}</span>
          </div>
          <small>${p.desc}</small>
        </button>
      `
      )
      .join('');
    presetsWrap.querySelectorAll('.preset-card').forEach((card) => {
      card.addEventListener('click', () => {
        audioEngine.playUIClick();
        applyGraphicsPreset(card.dataset.preset);
        onApplyRuntime({ rebuildCars: true });
        sync();
      });
    });

    // Display tab
    setChipGroup('set-window-presets', 'win', s.windowPreset);
    setChipGroup('set-ui-scale', 'scale', s.uiScale);
    setChipGroup('set-speed-unit', 'unit', s.speedUnit);
    document.getElementById('set-fov').value = s.fov;
    document.getElementById('val-fov').textContent = `${s.fov}°`;
    document.getElementById('set-show-fps').checked = !!s.showFps;
    document.getElementById('set-show-minimap').checked = s.showMinimap !== false;

    // Graphics tab
    setChipGroup('set-render-scale', 'rscale', s.renderScale);
    setChipGroup('set-fps-cap', 'fps', s.fpsCap);
    setChipGroup('set-shader-quality', 'shader', s.shaderQuality);
    setChipGroup('set-scenery-density', 'density', s.sceneryDensity);
    setChipGroup('set-draw-distance', 'dist', s.drawDistance);
    setChipGroup('set-particles', 'particles', s.particles);
    document.getElementById('set-antialias').checked = s.antialias !== false;
    document.getElementById('set-ui-blur').checked = s.uiBlur !== false;
    document.getElementById('set-speedlines').checked = s.speedLines !== false;
    document.getElementById('set-cam-shake').checked = s.cameraShake !== false;

    // Audio tab
    document.getElementById('set-master-vol').value = s.masterVol;
    document.getElementById('val-master-vol').textContent = `${Math.round(s.masterVol * 100)}%`;
    document.getElementById('set-sfx-vol').value = s.sfxVol;
    document.getElementById('val-sfx-vol').textContent = `${Math.round(s.sfxVol * 100)}%`;
    document.getElementById('set-music-vol').value = s.musicVol;
    document.getElementById('val-music-vol').textContent = `${Math.round(s.musicVol * 100)}%`;
    document.getElementById('set-audio-mute').checked = !!s.muted;
    setChipGroup('settings-radio-btns', 'station', s.radioStation);

    // Gameplay tab
    setChipGroup('set-default-cam', 'defcam', s.defaultCamera);
    document.getElementById('set-steer-sens').value = s.steerSensitivity;
    document.getElementById('val-steer-sens').textContent = `${Math.round(s.steerSensitivity * 100)}%`;
    setChipGroup('set-touch-mode', 'touchmode', s.touchMode);
  }

  function bindChipGroup(containerId, attr, handler) {
    const el = document.getElementById(containerId);
    if (!el) return;
    el.querySelectorAll('.chip-opt').forEach((btn) => {
      btn.addEventListener('click', () => {
        audioEngine.playUIClick();
        handler(btn.dataset[attr]);
      });
    });
  }

  // Display bindings
  document.getElementById('btn-toggle-fullscreen').addEventListener('click', () => {
    audioEngine.playUIClick();
    onWindowCommand({ type: 'toggleFullscreen' });
  });

  bindChipGroup('set-window-presets', 'win', (val) => {
    updateSettings({ windowPreset: val });
    const [w, h] = val.split('x').map(Number);
    onWindowCommand({ type: 'setWindowSize', width: w, height: h });
    sync();
  });

  bindChipGroup('set-ui-scale', 'scale', (val) => {
    updateSettings({ uiScale: Number(val) });
    onApplyRuntime();
    sync();
  });

  bindChipGroup('set-speed-unit', 'unit', (val) => {
    updateSettings({ speedUnit: val });
    onApplyRuntime();
    sync();
  });

  document.getElementById('set-fov').addEventListener('input', (e) => {
    const fov = Number(e.target.value);
    updateSettings({ fov });
    document.getElementById('val-fov').textContent = `${fov}°`;
    onApplyRuntime();
  });

  document.getElementById('set-show-fps').addEventListener('change', (e) => {
    updateSettings({ showFps: e.target.checked });
    onApplyRuntime();
  });

  document.getElementById('set-show-minimap').addEventListener('change', (e) => {
    updateSettings({ showMinimap: e.target.checked });
    onApplyRuntime();
  });

  // Graphics bindings (changing any manual setting marks preset as 'custom')
  const markCustom = (patch, extra = {}) => {
    updateSettings({ graphicsPreset: 'custom', ...patch });
    onApplyRuntime(extra);
    sync();
  };

  bindChipGroup('set-render-scale', 'rscale', (v) => markCustom({ renderScale: Number(v) }));
  bindChipGroup('set-fps-cap', 'fps', (v) => markCustom({ fpsCap: Number(v) }));
  bindChipGroup('set-shader-quality', 'shader', (v) =>
    markCustom({ shaderQuality: v }, { rebuildCars: true })
  );
  bindChipGroup('set-scenery-density', 'density', (v) => markCustom({ sceneryDensity: v }));
  bindChipGroup('set-draw-distance', 'dist', (v) => markCustom({ drawDistance: Number(v) }));
  bindChipGroup('set-particles', 'particles', (v) => markCustom({ particles: v }));

  document.getElementById('set-antialias').addEventListener('change', (e) =>
    markCustom({ antialias: e.target.checked }, { recreateRenderer: true })
  );
  document.getElementById('set-ui-blur').addEventListener('change', (e) =>
    markCustom({ uiBlur: e.target.checked })
  );
  document.getElementById('set-speedlines').addEventListener('change', (e) =>
    markCustom({ speedLines: e.target.checked })
  );
  document.getElementById('set-cam-shake').addEventListener('change', (e) =>
    markCustom({ cameraShake: e.target.checked })
  );

  // Audio bindings
  ['master', 'sfx', 'music'].forEach((kind) => {
    const inp = document.getElementById(`set-${kind}-vol`);
    inp.addEventListener('input', () => {
      const val = Number(inp.value);
      const key = kind === 'master' ? 'masterVol' : kind === 'sfx' ? 'sfxVol' : 'musicVol';
      updateSettings({ [key]: val });
      audioEngine.applySettings(getState().settings);
      document.getElementById(`val-${kind}-vol`).textContent = `${Math.round(val * 100)}%`;
    });
  });

  document.getElementById('set-audio-mute').addEventListener('change', (e) => {
    updateSettings({ muted: e.target.checked });
    audioEngine.applySettings(getState().settings);
  });

  bindChipGroup('settings-radio-btns', 'station', (v) => {
    const id = Number(v);
    updateSettings({ radioStation: id });
    audioEngine.applySettings(getState().settings);
    onCycleRadioSync(RADIO_STATIONS[id]?.name || 'Off');
    sync();
  });

  // Gameplay bindings
  bindChipGroup('set-default-cam', 'defcam', (v) => {
    updateSettings({ defaultCamera: Number(v) });
    onApplyRuntime();
    sync();
  });

  document.getElementById('set-steer-sens').addEventListener('input', (e) => {
    const val = Number(e.target.value);
    updateSettings({ steerSensitivity: val });
    document.getElementById('val-steer-sens').textContent = `${Math.round(val * 100)}%`;
    onApplyRuntime();
  });

  bindChipGroup('set-touch-mode', 'touchmode', (v) => {
    updateSettings({ touchMode: v });
    onApplyRuntime();
    sync();
  });

  document.getElementById('btn-add-credits').addEventListener('click', () => {
    audioEngine.playUpgradeChime();
    addCredits(100000);
    onAddSandboxCredits();
  });

  document.getElementById('btn-reset-settings').addEventListener('click', () => {
    audioEngine.playUIClick();
    resetSettingsOnly();
    audioEngine.applySettings(getState().settings);
    onApplyRuntime({ recreateRenderer: true, rebuildCars: true });
    sync();
  });

  const resetSaveBtn = document.getElementById('btn-reset-save');
  let resetConfirmArmed = false;
  let resetConfirmTimer = null;

  function disarmResetSave() {
    resetConfirmArmed = false;
    if (resetConfirmTimer) {
      clearTimeout(resetConfirmTimer);
      resetConfirmTimer = null;
    }
    resetSaveBtn.textContent = 'Reiniciar Progreso';
  }

  resetSaveBtn.addEventListener('click', () => {
    audioEngine.playUIClick();
    if (!resetConfirmArmed) {
      resetConfirmArmed = true;
      resetSaveBtn.textContent = '¿Confirmar Reinicio?';
      resetConfirmTimer = setTimeout(disarmResetSave, 3500);
      return;
    }
    disarmResetSave();
    resetSave();
    audioEngine.applySettings(getState().settings);
    onResetAllData();
    sync();
  });

  function isOpen() {
    return !modal.classList.contains('hidden');
  }

  function open(defaultTab = 'graphics') {
    disarmResetSave();
    sync();
    showTab(defaultTab);
    modal.classList.remove('hidden');
  }

  function close() {
    disarmResetSave();
    modal.classList.add('hidden');
  }

  closeBtn.addEventListener('click', close);

  return { open, close, sync, showTab, isOpen };
}
