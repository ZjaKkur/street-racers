import * as THREE from 'three';
import { getCarById, computeCarStats } from './cars/carCatalog.js';
import { getTrackById } from './tracks/trackCatalog.js';
import {
  getState,
  getCarConfig,
  hasSavedState,
  formatSpeed,
  subscribeState,
  setSelectedCar,
  setSelectedTrack,
  applyGraphicsPreset,
  updateSettings,
  recordRaceResult,
  resetSave,
} from './state/gameState.js';
import { audioEngine, RADIO_STATIONS } from './audio/audioEngine.js';
import { GarageScene } from './engine/garageScene.js';
import { RaceEngine } from './engine/raceEngine.js';
import { createGarageUI } from './ui/garageUI.js';
import { createCustomizeUI } from './ui/customizeUI.js';
import { createTrackUI, formatTime } from './ui/trackUI.js';
import { createSettingsUI } from './ui/settingsUI.js';
import { HudUI } from './ui/hudUI.js';

// ============ SHARED WEBGL RENDERER ============
const container = document.getElementById('webgl-container');
let renderer = null;
const fpsCounterEl = document.getElementById('fps-counter');

// Video Recorder (in-game WebM/MP4 capture)
let mediaRecorder = null;
let recordedChunks = [];
let recordedUrl = null;
let recordedExt = 'webm';
const recBtn = document.getElementById('btn-hud-rec');
const recLabel = document.getElementById('hud-rec-label');
const dlVideoBtn = document.getElementById('btn-download-video');

function stopRecorder() {
  if (mediaRecorder && mediaRecorder.state !== 'inactive') {
    try {
      mediaRecorder.stop();
    } catch {}
  }
  recBtn.classList.remove('recording');
  recLabel.textContent = 'REC';
}

function createOrReplaceRenderer(antialias = true) {
  stopRecorder();
  if (renderer) {
    renderer.dispose();
    if (renderer.domElement && renderer.domElement.parentNode) {
      renderer.domElement.parentNode.removeChild(renderer.domElement);
    }
  }
  const s = getState().settings;
  renderer = new THREE.WebGLRenderer({
    antialias: !!antialias,
    powerPreference: 'high-performance',
    preserveDrawingBuffer: false,
  });
  const baseDpr = Math.min(window.devicePixelRatio || 1, 2);
  const scale = Math.max(0.4, Math.min(1.0, Number(s.renderScale) || 0.85));
  renderer.setPixelRatio(Math.max(0.5, baseDpr * scale));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.toneMapping = s.shaderQuality === 'fast' ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  container.appendChild(renderer.domElement);
}

createOrReplaceRenderer(getState().settings.antialias !== false);

// ============ SCENES & UI ============
const garageScene = new GarageScene(renderer.domElement);
const hudUI = new HudUI();

let activeScreen = 'title';
let paused = false;
let launchTimerA = null;
let launchTimerB = null;
let launchSeq = 0;

function cancelPendingLaunch() {
  launchSeq += 1;
  if (launchTimerA) {
    clearTimeout(launchTimerA);
    launchTimerA = null;
  }
  if (launchTimerB) {
    clearTimeout(launchTimerB);
    launchTimerB = null;
  }
}

function pickRecorderMime() {
  const candidates = [
    { mime: 'video/webm;codecs=vp8,opus', ext: 'webm' },
    { mime: 'video/webm;codecs=vp9,opus', ext: 'webm' },
    { mime: 'video/webm', ext: 'webm' },
    { mime: 'video/mp4', ext: 'mp4' },
  ];
  if (typeof MediaRecorder.isTypeSupported === 'function') {
    for (const c of candidates) {
      if (MediaRecorder.isTypeSupported(c.mime)) return c;
    }
  }
  return { mime: '', ext: 'webm' };
}

function toggleRecorder() {
  if (mediaRecorder && mediaRecorder.state === 'recording') {
    stopRecorder();
    hudUI.showToast('GRABACIÓN DETENIDA');
    return;
  }
  if (!window.MediaRecorder) {
    hudUI.showToast('MediaRecorder no soportado');
    return;
  }
  try {
    if (recordedUrl) {
      URL.revokeObjectURL(recordedUrl);
      recordedUrl = null;
    }
    recordedChunks = [];
    const canvasStream = renderer.domElement.captureStream(30);
    const audioStream = audioEngine.getMediaStream();
    const tracks = [...canvasStream.getVideoTracks()];
    if (audioStream) tracks.push(...audioStream.getAudioTracks());
    const combined = new MediaStream(tracks);

    const chosen = pickRecorderMime();
    recordedExt = chosen.ext;
    mediaRecorder = chosen.mime
      ? new MediaRecorder(combined, { mimeType: chosen.mime })
      : new MediaRecorder(combined);
    mediaRecorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) recordedChunks.push(e.data);
    };
    mediaRecorder.onstop = () => {
      if (recordedChunks.length > 0) {
        const blobType = chosen.mime || 'video/webm';
        const blob = new Blob(recordedChunks, { type: blobType });
        recordedUrl = URL.createObjectURL(blob);
        dlVideoBtn.textContent = `⬇ DESCARGAR VIDEO (.${recordedExt.toUpperCase()})`;
        dlVideoBtn.classList.remove('hidden');
      }
    };
    mediaRecorder.start(250);
    recBtn.classList.add('recording');
    recLabel.textContent = 'STOP';
    hudUI.showToast('GRABANDO VIDEO...');
  } catch {
    hudUI.showToast('No se pudo iniciar grabación');
  }
}

const raceEngine = new RaceEngine({
  onCountdown: (stage) => hudUI.setCountdown(stage),
  onToast: (txt, dur) => hudUI.showToast(txt, dur),
  onCameraChange: (name) => hudUI.setCameraName(name),
  onNextRadio: () => cycleRadio(),
  onTogglePause: () => togglePause(),
  onFinish: (summary) => showResultsModal(summary),
  onHudTick: (data) => hudUI.update(data),
});

const garageUI = createGarageUI({
  garageScene,
  onOpenCustomize: () => navigateTo('customize'),
  onOpenTracks: () => navigateTo('tracks'),
});

const customizeUI = createCustomizeUI({
  garageScene,
  onBackGarage: () => navigateTo('garage'),
  onGoTracks: () => navigateTo('tracks'),
});

const trackUI = createTrackUI({
  onStartRace: () => launchRace(),
});

// ============ NAVIGATION & TOP BAR ============
const topBar = document.getElementById('top-bar');
const screens = {
  title: document.getElementById('screen-title'),
  garage: document.getElementById('screen-garage'),
  customize: document.getElementById('screen-customize'),
  tracks: document.getElementById('screen-tracks'),
  loading: document.getElementById('screen-loading'),
  race: document.getElementById('screen-race'),
};

function syncTopBar() {
  const st = getState();
  const car = getCarById(st.selectedCarId);
  const cfg = getCarConfig(car.id);
  const stats = computeCarStats(car, cfg);

  document.getElementById('hud-credits').textContent = st.credits.toLocaleString();
  document.getElementById('active-car-name').textContent = car.name;
  document.getElementById('active-car-swatch').style.background = cfg.color;
  document.getElementById('active-car-pi').textContent = `${stats.piClass} ${stats.pi}`;
  document.getElementById('mute-icon-label').textContent = st.settings.muted ? 'SFX OFF' : 'SFX ON';
  hudUI.setRadioName(RADIO_STATIONS[st.settings.radioStation]?.name || 'Off');
}

subscribeState(() => syncTopBar());

function updateGaragePanelOffset(screenName = activeScreen) {
  if (screenName === 'garage') {
    garageScene.setPanelOffset(window.innerWidth > 820 ? 1.1 : 0);
  } else if (screenName === 'customize') {
    garageScene.setPanelOffset(window.innerWidth > 820 ? 1.35 : 0);
  } else {
    garageScene.setPanelOffset(0);
  }
}

function navigateTo(screenName) {
  audioEngine.ensureContext();
  if (screenName !== 'loading' && screenName !== 'race') {
    cancelPendingLaunch();
  }
  if (activeScreen === 'race' && screenName !== 'race') {
    stopRecorder();
    raceEngine.dispose();
    paused = false;
    document.getElementById('modal-pause').classList.add('hidden');
    document.getElementById('modal-results').classList.add('hidden');
    document.getElementById('nitro-speedlines').classList.remove('active');
  }

  activeScreen = screenName;
  Object.entries(screens).forEach(([name, el]) => {
    el.classList.toggle('active', name === screenName);
  });

  topBar.classList.toggle('race-hidden', screenName === 'race' || screenName === 'loading');
  document.body.classList.toggle('in-race', screenName === 'race');
  document.body.dataset.screen = screenName;
  document.querySelectorAll('.nav-tab').forEach((t) => {
    t.classList.toggle('active', t.dataset.nav === screenName);
  });

  updateGaragePanelOffset(screenName);
  if (screenName === 'garage') {
    garageScene.setCameraPreset('overview');
    garageUI.refresh();
  } else if (screenName === 'customize') {
    garageScene.setCameraPreset('overview');
    customizeUI.refresh();
  } else if (screenName === 'tracks') {
    trackUI.refresh();
  }
  syncTopBar();
}

function launchRace() {
  cancelPendingLaunch();
  const seq = launchSeq;
  audioEngine.ensureContext();
  const st = getState();
  const car = getCarById(st.selectedCarId);
  const cfg = getCarConfig(car.id);
  const stats = computeCarStats(car, cfg);
  const tr = getTrackById(st.selectedTrackId);

  paused = false;
  document.getElementById('modal-pause').classList.add('hidden');
  document.getElementById('modal-results').classList.add('hidden');

  // Show loading interstitial
  document.getElementById('loading-track-img').src = tr.image;
  document.getElementById('loading-country').textContent = `${tr.flag} ${tr.country.toUpperCase()}`;
  document.getElementById('loading-track-name').textContent = tr.name;
  document.getElementById('loading-car-name').textContent = `${car.name} · ${stats.piClass} ${stats.pi}`;
  const fill = document.getElementById('loading-bar-fill');
  fill.style.width = '18%';
  navigateTo('loading');

  dlVideoBtn.classList.add('hidden');

  launchTimerA = setTimeout(() => {
    if (seq !== launchSeq) return;
    fill.style.width = '68%';
    raceEngine.setupRace({
      carDef: car,
      carConfig: cfg,
      trackDef: tr,
      laps: st.raceSetup.laps,
      difficulty: st.raceSetup.difficulty,
      mode: st.raceSetup.mode,
      settings: st.settings,
    });
    hudUI.setTrackShortName(tr.shortName);
    hudUI.setCameraName(raceEngine.getCameraModeName());
    hudUI.setCountdown(3);
    fill.style.width = '100%';
    launchTimerB = setTimeout(() => {
      if (seq !== launchSeq) return;
      navigateTo('race');
    }, 180);
  }, 160);
}

function togglePause() {
  if (activeScreen !== 'race' || raceEngine.finished) return;
  paused = !paused;
  raceEngine.setPaused(paused);
  document.getElementById('modal-pause').classList.toggle('hidden', !paused);
}

function cycleRadio() {
  const st = audioEngine.nextStation();
  updateSettings({ radioStation: st.id });
  hudUI.setRadioName(st.name);
  hudUI.showToast(`♪ ${st.name}`, 1400);
  syncSettingsUI();
}

function showResultsModal(summary) {
  stopRecorder();
  const state = getState();
  const tr = getTrackById(state.selectedTrackId);
  const isTimeTrial = state.raceSetup.mode === 'timetrial';
  const posRewards = [18000, 11000, 7500, 4500, 3000, 2000];
  const basePrize = isTimeTrial ? 8000 : posRewards[summary.position - 1] || 2000;
  const driftBonus = Math.min(8000, Math.round(summary.driftTotal * 0.4));
  const diffMult = isTimeTrial
    ? 1.0
    : state.raceSetup.difficulty === 'legend'
      ? 1.5
      : state.raceSetup.difficulty === 'pro'
        ? 1.2
        : 1.0;
  const totalEarned = Math.round((basePrize + driftBonus) * diffMult);

  const { isNewRecord } = recordRaceResult({
    trackId: tr.id,
    position: summary.position,
    bestLapSec: summary.bestLap,
    creditsEarned: totalEarned,
    isTimeTrial,
  });

  document.getElementById('results-track-label').textContent = `${tr.flag} ${tr.country.toUpperCase()} · ${tr.name}`;
  if (isTimeTrial) {
    document.getElementById('results-title').textContent = isNewRecord
      ? '¡CONTRARRELOJ — NUEVO RÉCORD!'
      : '¡CONTRARRELOJ COMPLETADA!';
  } else {
    document.getElementById('results-title').textContent =
      summary.position === 1
        ? '¡1º LUGAR — VICTORIA!'
        : `${summary.position}º LUGAR — CARRERA TERMINADA`;
  }
  document.getElementById('results-credits-earned').textContent = `+$${totalEarned.toLocaleString()}`;

  document.getElementById('results-tbody').innerHTML = summary.standings
    .map(
      (r) => `
      <tr class="${r.isPlayer ? 'is-player' : ''}">
        <td>${isTimeTrial ? '⏱' : `${r.pos}º`}</td>
        <td>${r.isPlayer ? '★ TÚ — ' : ''}${r.name}</td>
        <td>${formatTime(r.time)}</td>
      </tr>
    `
    )
    .join('');

  const prizeLabel = isTimeTrial ? 'Premio Contrarreloj' : 'Premio de Posición';
  const recordBadge = isNewRecord ? ' <span style="color:#22c55e">★ RÉCORD</span>' : '';
  document.getElementById('results-summary-box').innerHTML = `
    <div class="bonus-row"><span>${prizeLabel}</span><strong>$${basePrize.toLocaleString()}</strong></div>
    <div class="bonus-row"><span>Bono de Drift (${summary.driftTotal.toLocaleString()} pts)</span><strong>$${driftBonus.toLocaleString()}</strong></div>
    ${isTimeTrial ? '' : `<div class="bonus-row"><span>Multiplicador IA</span><strong>x${diffMult.toFixed(1)}</strong></div>`}
    <div class="bonus-row" style="border-top:1px solid rgba(255,255,255,0.12);padding-top:8px;margin-top:4px">
      <span>Mejor Vuelta${recordBadge}</span><strong>${formatTime(summary.bestLap)}</strong>
    </div>
    <div class="bonus-row"><span>Velocidad Máxima</span><strong>${formatSpeed(summary.topSpeedKmh, state.settings.speedUnit)}</strong></div>
  `;

  if (recordedUrl) dlVideoBtn.classList.remove('hidden');
  document.getElementById('modal-results').classList.remove('hidden');
}

// ============ TRAILER & SETTINGS MODALS ============
const trailerModal = document.getElementById('modal-trailer');
const trailerVideo = document.getElementById('trailer-video');

function openTrailer() {
  audioEngine.setRadioPaused(true);
  trailerModal.classList.remove('hidden');
  trailerVideo.currentTime = 0;
  trailerVideo.play().catch(() => {});
}

function closeTrailer() {
  trailerVideo.pause();
  trailerModal.classList.add('hidden');
  audioEngine.setRadioPaused(false);
}

// Native Arch Linux GTK3 Window Bridge (with browser Fullscreen API fallback)
function sendArchWindowCommand(payload) {
  const handler = window.webkit?.messageHandlers?.archWindow;
  if (handler && typeof handler.postMessage === 'function') {
    handler.postMessage(payload);
    return;
  }
  if (payload.type === 'toggleFullscreen') {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  }
}

function markSceneMaterialsNeedsUpdate(scene) {
  scene.traverse((obj) => {
    if (!obj.material) return;
    if (Array.isArray(obj.material)) obj.material.forEach((m) => { m.needsUpdate = true; });
    else obj.material.needsUpdate = true;
  });
}

function applyRuntimeSettings({ recreateRenderer = false, rebuildCars = false } = {}) {
  const s = getState().settings;
  const nextTone = s.shaderQuality === 'fast' ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping;
  if (recreateRenderer) {
    createOrReplaceRenderer(s.antialias !== false);
  } else {
    const baseDpr = Math.min(window.devicePixelRatio || 1, 2);
    const scale = Math.max(0.4, Math.min(1.0, Number(s.renderScale) || 0.85));
    renderer.setPixelRatio(Math.max(0.5, baseDpr * scale));
    renderer.setSize(window.innerWidth, window.innerHeight);
    if (renderer.toneMapping !== nextTone) {
      renderer.toneMapping = nextTone;
      markSceneMaterialsNeedsUpdate(garageScene.scene);
      markSceneMaterialsNeedsUpdate(raceEngine.scene);
    }
  }

  document.body.classList.toggle('perf-no-blur', !s.uiBlur);
  document.body.classList.toggle('touch-always', s.touchMode === 'always');
  document.body.classList.toggle('touch-off', s.touchMode === 'off');
  document.documentElement.style.setProperty('--ui-scale', String(s.uiScale || 1));
  fpsCounterEl.classList.toggle('hidden', !s.showFps);

  if (rebuildCars) {
    const car = getCarById(getState().selectedCarId);
    garageScene.showCar(car, getCarConfig(car.id), s.shaderQuality === 'fast');
  }
  raceEngine.applySettings(s);

  // Refresh active menu panel if speed unit or graphics changed
  if (activeScreen === 'garage') garageUI.refresh();
  else if (activeScreen === 'customize') customizeUI.refresh();
  else if (activeScreen === 'tracks') trackUI.refresh();
}

const settingsUI = createSettingsUI({
  onApplyRuntime: (opts) => applyRuntimeSettings(opts),
  onWindowCommand: (cmd) => sendArchWindowCommand(cmd),
  onCycleRadioSync: (name) => hudUI.setRadioName(name),
  onAddSandboxCredits: () => {
    if (activeScreen === 'customize') customizeUI.refresh();
  },
  onResetAllData: () => {
    applyRuntimeSettings({ recreateRenderer: true, rebuildCars: true });
    syncTopBar();
  },
});

function syncSettingsUI() {
  settingsUI.sync();
}

function openSettings(tab = 'graphics') {
  settingsUI.open(tab);
}

// Bind all button events
document.querySelectorAll('[data-nav]').forEach((el) => {
  el.addEventListener('click', () => {
    audioEngine.playUIClick();
    navigateTo(el.dataset.nav);
  });
});

document.getElementById('btn-enter-garage').addEventListener('click', () => navigateTo('garage'));
document.getElementById('btn-quick-race').addEventListener('click', () => launchRace());
document.getElementById('btn-open-tracks').addEventListener('click', () => navigateTo('tracks'));
document.getElementById('btn-watch-trailer').addEventListener('click', () => openTrailer());
document.getElementById('btn-close-trailer').addEventListener('click', () => closeTrailer());
document.getElementById('btn-open-settings').addEventListener('click', () => openSettings('graphics'));
document.getElementById('btn-settings-top').addEventListener('click', () => openSettings('graphics'));

// Close trailer / settings modals when clicking outside the dialog card
trailerModal.addEventListener('click', (e) => {
  if (e.target === trailerModal) closeTrailer();
});
document.getElementById('modal-settings').addEventListener('click', (e) => {
  if (e.target.id === 'modal-settings') settingsUI.close();
});

document.getElementById('btn-mute-top').addEventListener('click', () => {
  audioEngine.ensureContext();
  const next = !getState().settings.muted;
  updateSettings({ muted: next });
  audioEngine.applySettings(getState().settings);
});

document.querySelectorAll('.division-card-mini').forEach((btn) => {
  btn.addEventListener('click', () => {
    navigateTo('garage');
    garageUI.setDivisionFilter(btn.dataset.quickDiv);
  });
});

// HUD buttons
document.getElementById('btn-hud-pause').addEventListener('click', () => togglePause());
document.getElementById('btn-hud-cam').addEventListener('click', () => raceEngine.cycleCamera());
document.getElementById('btn-hud-rec').addEventListener('click', () => toggleRecorder());
document.getElementById('btn-hud-radio').addEventListener('click', () => cycleRadio());

// Pause modal buttons
document.getElementById('btn-pause-resume').addEventListener('click', () => togglePause());
document.getElementById('btn-pause-restart').addEventListener('click', () => {
  document.getElementById('modal-pause').classList.add('hidden');
  launchRace();
});
document.getElementById('btn-pause-settings').addEventListener('click', () => openSettings('graphics'));
document.getElementById('btn-pause-tracks').addEventListener('click', () => navigateTo('tracks'));
document.getElementById('btn-pause-garage').addEventListener('click', () => navigateTo('garage'));

// Results modal buttons
dlVideoBtn.addEventListener('click', () => {
  if (!recordedUrl) return;
  const a = document.createElement('a');
  a.href = recordedUrl;
  a.download = `street-racers-${getState().selectedTrackId}.${recordedExt}`;
  a.click();
});
document.getElementById('btn-results-rematch').addEventListener('click', () => {
  document.getElementById('modal-results').classList.add('hidden');
  launchRace();
});
document.getElementById('btn-results-customize').addEventListener('click', () => navigateTo('customize'));
document.getElementById('btn-results-tracks').addEventListener('click', () => navigateTo('tracks'));
document.getElementById('btn-results-garage').addEventListener('click', () => navigateTo('garage'));

// Touch controls
document.querySelectorAll('[data-touch]').forEach((btn) => {
  const k = btn.dataset.touch;
  const setOn = (e) => { e.preventDefault(); raceEngine.setTouchInput(k, true); };
  const setOff = (e) => { e.preventDefault(); raceEngine.setTouchInput(k, false); };
  btn.addEventListener('pointerdown', setOn);
  btn.addEventListener('pointerup', setOff);
  btn.addEventListener('pointercancel', setOff);
  btn.addEventListener('pointerleave', setOff);
});

// Resize listener (handles Arch Linux tiling WMs like Hyprland/Sway/i3 smoothly)
window.addEventListener('resize', () => {
  const w = window.innerWidth;
  const h = window.innerHeight;
  renderer.setSize(w, h);
  garageScene.resize(w, h);
  raceEngine.resize(w, h);
  updateGaragePanelOffset();
});

// Parse optional Arch Linux launcher CLI query parameters
const launchParams = new URLSearchParams(window.location.search);
const hadBootSave = hasSavedState();
if (launchParams.get('reset') === '1') {
  resetSave();
}
if (launchParams.get('perf')) {
  applyGraphicsPreset(launchParams.get('perf'));
} else if (launchParams.get('perf_default') && !hadBootSave) {
  applyGraphicsPreset(launchParams.get('perf_default'));
}
if (launchParams.get('car')) {
  setSelectedCar(launchParams.get('car'));
}
if (launchParams.get('track')) {
  setSelectedTrack(launchParams.get('track'));
}
if (launchParams.get('mute') === '1') {
  updateSettings({ muted: true });
}

// Unified global keyboard shortcuts (Escape modal stack + browser F11 fallback)
window.addEventListener('keydown', (e) => {
  if (e.code === 'Escape' && !e.repeat) {
    if (settingsUI.isOpen()) {
      e.preventDefault();
      settingsUI.close();
      return;
    }
    if (!trailerModal.classList.contains('hidden')) {
      e.preventDefault();
      closeTrailer();
      return;
    }
    if (activeScreen === 'race' && !raceEngine.finished) {
      e.preventDefault();
      togglePause();
      return;
    }
  }
  if (e.code === 'F11' && launchParams.get('arch') !== '1') {
    e.preventDefault();
    sendArchWindowCommand({ type: 'toggleFullscreen' });
  }
});

// Initialize audio, graphics settings & initial 3D showroom car
audioEngine.applySettings(getState().settings);
applyRuntimeSettings({ recreateRenderer: getState().settings.antialias === false, rebuildCars: true });
syncTopBar();
if (launchParams.get('quickrace') === '1') {
  launchRace();
}

// ============ MAIN ANIMATION LOOP (WITH FPS CAP & LIVE FPS COUNTER) ============
let lastTime = performance.now();
let fpsAccMs = 0;
let fpsFrames = 0;

function animate(now) {
  requestAnimationFrame(animate);
  const s = getState().settings;
  const elapsedMs = now - lastTime;

  if (s.fpsCap > 0 && elapsedMs < 1000 / s.fpsCap - 1) {
    return;
  }

  const dt = Math.min(0.05, elapsedMs / 1000);
  lastTime = now;

  if (s.showFps) {
    fpsAccMs += elapsedMs;
    fpsFrames += 1;
    if (fpsAccMs >= 450) {
      const avgFps = Math.round((fpsFrames * 1000) / fpsAccMs);
      const avgMs = (fpsAccMs / fpsFrames).toFixed(1);
      fpsCounterEl.textContent = `${avgFps} FPS · ${avgMs} ms`;
      fpsAccMs = 0;
      fpsFrames = 0;
    }
  }

  if (activeScreen === 'race') {
    raceEngine.update(dt);
    renderer.render(raceEngine.scene, raceEngine.camera);
  } else if (activeScreen === 'garage' || activeScreen === 'customize') {
    garageScene.update(dt);
    renderer.render(garageScene.scene, garageScene.camera);
  }
}
requestAnimationFrame(animate);
