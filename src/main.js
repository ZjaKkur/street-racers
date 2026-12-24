import * as THREE from 'three';
import { getCarById, computeCarStats } from './cars/carCatalog.js';
import { getTrackById } from './tracks/trackCatalog.js';
import {
  getState,
  getCarConfig,
  subscribeState,
  setSelectedCar,
  setSelectedTrack,
  addCredits,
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
import { HudUI } from './ui/hudUI.js';

// ============ SHARED WEBGL RENDERER ============
const container = document.getElementById('webgl-container');
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: false });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
renderer.outputColorSpace = THREE.SRGBColorSpace;
container.appendChild(renderer.domElement);

// ============ SCENES & UI ============
const garageScene = new GarageScene(renderer.domElement);
const hudUI = new HudUI();

let activeScreen = 'title';
let paused = false;

// Video Recorder (in-game WebM capture)
let mediaRecorder = null;
let recordedChunks = [];
let recordedUrl = null;
const recBtn = document.getElementById('btn-hud-rec');
const recLabel = document.getElementById('hud-rec-label');
const dlVideoBtn = document.getElementById('btn-download-video');

function stopRecorder() {
  if (mediaRecorder && mediaRecorder.state !== 'inactive') {
    mediaRecorder.stop();
  }
  recBtn.classList.remove('recording');
  recLabel.textContent = 'REC';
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

    const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
      ? 'video/webm;codecs=vp9,opus'
      : 'video/webm';
    mediaRecorder = new MediaRecorder(combined, { mimeType: mime });
    mediaRecorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) recordedChunks.push(e.data);
    };
    mediaRecorder.onstop = () => {
      if (recordedChunks.length > 0) {
        const blob = new Blob(recordedChunks, { type: 'video/webm' });
        recordedUrl = URL.createObjectURL(blob);
        dlVideoBtn.classList.remove('hidden');
      }
    };
    mediaRecorder.start(200);
    recBtn.classList.add('recording');
    recLabel.textContent = 'STOP';
    hudUI.showToast('GRABANDO VIDEO...');
  } catch {
    hudUI.showToast('No se pudo iniciar grabación');
  }
}

const raceEngine = new RaceEngine({
  onCountdown: (stage) => hudUI.setCountdown(stage),
  onToast: (txt) => hudUI.showToast(txt),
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

function navigateTo(screenName) {
  audioEngine.ensureContext();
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
  document.querySelectorAll('.nav-tab').forEach((t) => {
    t.classList.toggle('active', t.dataset.nav === screenName);
  });

  if (screenName === 'garage') {
    garageScene.setPanelOffset(window.innerWidth > 820 ? 1.1 : 0);
    garageScene.setCameraPreset('overview');
    garageUI.refresh();
  } else if (screenName === 'customize') {
    garageScene.setPanelOffset(window.innerWidth > 820 ? 1.35 : 0);
    garageScene.setCameraPreset('overview');
    customizeUI.refresh();
  } else if (screenName === 'tracks') {
    trackUI.refresh();
  } else if (screenName === 'title') {
    garageScene.setPanelOffset(0);
  }
  syncTopBar();
}

function launchRace() {
  audioEngine.ensureContext();
  const st = getState();
  const car = getCarById(st.selectedCarId);
  const cfg = getCarConfig(car.id);
  const stats = computeCarStats(car, cfg);
  const tr = getTrackById(st.selectedTrackId);

  // Show loading interstitial
  document.getElementById('loading-track-img').src = tr.image;
  document.getElementById('loading-country').textContent = `${tr.flag} ${tr.country.toUpperCase()}`;
  document.getElementById('loading-track-name').textContent = tr.name;
  document.getElementById('loading-car-name').textContent = `${car.name} · ${stats.piClass} ${stats.pi}`;
  const fill = document.getElementById('loading-bar-fill');
  fill.style.width = '18%';
  navigateTo('loading');

  dlVideoBtn.classList.add('hidden');

  setTimeout(() => {
    fill.style.width = '68%';
    raceEngine.setupRace({
      carDef: car,
      carConfig: cfg,
      trackDef: tr,
      laps: st.raceSetup.laps,
      difficulty: st.raceSetup.difficulty,
      mode: st.raceSetup.mode,
    });
    hudUI.setTrackShortName(tr.shortName);
    hudUI.setCameraName(raceEngine.getCameraModeName());
    hudUI.setCountdown(3);
    fill.style.width = '100%';
    setTimeout(() => {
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
  const posRewards = [18000, 11000, 7500, 4500, 3000, 2000];
  const basePrize = posRewards[(summary.position - 1)] || 2000;
  const driftBonus = Math.min(8000, Math.round(summary.driftTotal * 0.4));
  const diffMult = state.raceSetup.difficulty === 'legend' ? 1.5 : state.raceSetup.difficulty === 'pro' ? 1.2 : 1.0;
  const totalEarned = Math.round((basePrize + driftBonus) * diffMult);

  recordRaceResult({
    trackId: tr.id,
    position: summary.position,
    bestLapSec: summary.bestLap,
    creditsEarned: totalEarned,
  });

  document.getElementById('results-track-label').textContent = `${tr.flag} ${tr.country.toUpperCase()} · ${tr.name}`;
  document.getElementById('results-title').textContent =
    summary.position === 1
      ? '¡1º LUGAR — VICTORIA!'
      : `${summary.position}º LUGAR — CARRERA TERMINADA`;
  document.getElementById('results-credits-earned').textContent = `+$${totalEarned.toLocaleString()}`;

  document.getElementById('results-tbody').innerHTML = summary.standings
    .map(
      (r) => `
      <tr class="${r.isPlayer ? 'is-player' : ''}">
        <td>${r.pos}º</td>
        <td>${r.isPlayer ? '★ TÚ — ' : ''}${r.name}</td>
        <td>${formatTime(r.time)}</td>
      </tr>
    `
    )
    .join('');

  document.getElementById('results-summary-box').innerHTML = `
    <div class="bonus-row"><span>Premio de Posición</span><strong>$${basePrize.toLocaleString()}</strong></div>
    <div class="bonus-row"><span>Bono de Drift (${summary.driftTotal.toLocaleString()} pts)</span><strong>$${driftBonus.toLocaleString()}</strong></div>
    <div class="bonus-row"><span>Multiplicador IA</span><strong>x${diffMult.toFixed(1)}</strong></div>
    <div class="bonus-row" style="border-top:1px solid rgba(255,255,255,0.12);padding-top:8px;margin-top:4px">
      <span>Mejor Vuelta</span><strong>${formatTime(summary.bestLap)}</strong>
    </div>
    <div class="bonus-row"><span>Velocidad Máxima</span><strong>${summary.topSpeedKmh} km/h</strong></div>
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

const settingsModal = document.getElementById('modal-settings');
function syncSettingsUI() {
  const s = getState().settings;
  document.getElementById('set-master-vol').value = s.masterVol;
  document.getElementById('val-master-vol').textContent = `${Math.round(s.masterVol * 100)}%`;
  document.getElementById('set-sfx-vol').value = s.sfxVol;
  document.getElementById('val-sfx-vol').textContent = `${Math.round(s.sfxVol * 100)}%`;
  document.getElementById('set-music-vol').value = s.musicVol;
  document.getElementById('val-music-vol').textContent = `${Math.round(s.musicVol * 100)}%`;
  document.querySelectorAll('#settings-radio-btns .chip-opt').forEach((b) => {
    b.classList.toggle('active', Number(b.dataset.station) === s.radioStation);
  });
}

function openSettings() {
  syncSettingsUI();
  settingsModal.classList.remove('hidden');
}

function closeSettings() {
  settingsModal.classList.add('hidden');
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
document.getElementById('btn-open-settings').addEventListener('click', () => openSettings());
document.getElementById('btn-settings-top').addEventListener('click', () => openSettings());
document.getElementById('btn-close-settings').addEventListener('click', () => closeSettings());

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
document.getElementById('btn-pause-settings').addEventListener('click', () => openSettings());
document.getElementById('btn-pause-tracks').addEventListener('click', () => navigateTo('tracks'));
document.getElementById('btn-pause-garage').addEventListener('click', () => navigateTo('garage'));

// Results modal buttons
dlVideoBtn.addEventListener('click', () => {
  if (!recordedUrl) return;
  const a = document.createElement('a');
  a.href = recordedUrl;
  a.download = `street-racers-${getState().selectedTrackId}.webm`;
  a.click();
});
document.getElementById('btn-results-rematch').addEventListener('click', () => {
  document.getElementById('modal-results').classList.add('hidden');
  launchRace();
});
document.getElementById('btn-results-customize').addEventListener('click', () => navigateTo('customize'));
document.getElementById('btn-results-tracks').addEventListener('click', () => navigateTo('tracks'));
document.getElementById('btn-results-garage').addEventListener('click', () => navigateTo('garage'));

// Settings controls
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

document.querySelectorAll('#settings-radio-btns .chip-opt').forEach((btn) => {
  btn.addEventListener('click', () => {
    const id = Number(btn.dataset.station);
    updateSettings({ radioStation: id });
    audioEngine.applySettings(getState().settings);
    hudUI.setRadioName(RADIO_STATIONS[id]?.name || 'Off');
    syncSettingsUI();
  });
});

document.getElementById('btn-add-credits').addEventListener('click', () => {
  audioEngine.playUpgradeChime();
  addCredits(100000);
  if (activeScreen === 'customize') customizeUI.refresh();
});

document.getElementById('btn-reset-save').addEventListener('click', () => {
  resetSave();
  audioEngine.applySettings(getState().settings);
  syncSettingsUI();
  syncTopBar();
  if (activeScreen === 'garage') garageUI.refresh();
  if (activeScreen === 'customize') customizeUI.refresh();
  if (activeScreen === 'tracks') trackUI.refresh();
});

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

// Resize listener
window.addEventListener('resize', () => {
  const w = window.innerWidth;
  const h = window.innerHeight;
  renderer.setSize(w, h);
  garageScene.resize(w, h);
  raceEngine.resize(w, h);
});

// Parse optional Arch Linux launcher CLI query parameters
const launchParams = new URLSearchParams(window.location.search);
if (launchParams.get('reset') === '1') {
  resetSave();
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

// F11 fullscreen toggle in standard browser mode (GTK wrapper handles F11 natively)
if (launchParams.get('arch') !== '1') {
  window.addEventListener('keydown', (e) => {
    if (e.code === 'F11') {
      e.preventDefault();
      if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen?.().catch(() => {});
      } else {
        document.exitFullscreen?.().catch(() => {});
      }
    }
  });
}

// Initialize audio settings & initial 3D showroom car
audioEngine.applySettings(getState().settings);
const initCar = getCarById(getState().selectedCarId);
garageScene.showCar(initCar, getCarConfig(initCar.id));
syncTopBar();
if (launchParams.get('quickrace') === '1') {
  launchRace();
}

// ============ MAIN ANIMATION LOOP ============
let lastTime = performance.now();
function animate(now) {
  requestAnimationFrame(animate);
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;

  if (activeScreen === 'race') {
    raceEngine.update(dt);
    renderer.render(raceEngine.scene, raceEngine.camera);
  } else if (activeScreen === 'garage' || activeScreen === 'customize') {
    garageScene.update(dt);
    renderer.render(garageScene.scene, garageScene.camera);
  }
}
requestAnimationFrame(animate);
