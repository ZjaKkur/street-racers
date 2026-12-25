import { CARS, getCarById } from '../cars/carCatalog.js';

const SAVE_KEY = 'street_racers_v1_save';

function defaultCarConfig(carDef) {
  return {
    ...carDef.defaults,
    upgrades: {
      engine: 1,
      transmission: 1,
      turbo: 1,
      nitro: 1,
      brakes: 1,
      handling: 1,
    },
  };
}

export const GRAPHICS_PRESETS = {
  ultra_low: {
    id: 'ultra_low',
    label: 'Ultra Bajo',
    tag: 'T420 Máx. FPS',
    desc: 'Resolución interna 50%, 30 FPS, shaders rápidos y sin blur/partículas.',
    values: {
      graphicsPreset: 'ultra_low',
      renderScale: 0.5,
      fpsCap: 30,
      shaderQuality: 'fast',
      sceneryDensity: 'low',
      drawDistance: 450,
      particles: 'off',
      antialias: false,
      uiBlur: false,
      speedLines: false,
      cameraShake: false,
      showFps: true,
    },
  },
  performance: {
    id: 'performance',
    label: 'Modo Rendimiento',
    tag: 'ThinkPad T420',
    desc: 'Ajustado para Intel HD 3000: 65%, shaders Lambert, 45 FPS y baja densidad.',
    values: {
      graphicsPreset: 'performance',
      renderScale: 0.65,
      fpsCap: 45,
      shaderQuality: 'fast',
      sceneryDensity: 'low',
      drawDistance: 650,
      particles: 'low',
      antialias: false,
      uiBlur: false,
      speedLines: false,
      cameraShake: true,
      showFps: true,
    },
  },
  balanced: {
    id: 'balanced',
    label: 'Equilibrado',
    tag: 'Estándar',
    desc: 'Buena calidad PBR a escala 85%, antialiasing y 60 FPS fluidos.',
    values: {
      graphicsPreset: 'balanced',
      renderScale: 0.85,
      fpsCap: 60,
      shaderQuality: 'pbr',
      sceneryDensity: 'medium',
      drawDistance: 1400,
      particles: 'low',
      antialias: true,
      uiBlur: true,
      speedLines: true,
      cameraShake: true,
      showFps: false,
    },
  },
  high: {
    id: 'high',
    label: 'Calidad Alta',
    tag: 'GPU Dedicada',
    desc: 'Escala 100%, iluminación PBR completa, escenario denso y lluvia/humo al máximo.',
    values: {
      graphicsPreset: 'high',
      renderScale: 1.0,
      fpsCap: 60,
      shaderQuality: 'pbr',
      sceneryDensity: 'high',
      drawDistance: 2200,
      particles: 'high',
      antialias: true,
      uiBlur: true,
      speedLines: true,
      cameraShake: true,
      showFps: false,
    },
  },
};

export const DEFAULT_SETTINGS = {
  // Audio
  masterVol: 0.75,
  sfxVol: 0.85,
  musicVol: 0.45,
  radioStation: 0,
  muted: false,
  // Pantalla
  windowPreset: '1280x720',
  uiScale: 1.0,
  fov: 64,
  speedUnit: 'kmh', // kmh | mph
  showFps: false,
  showMinimap: true,
  // Gráficos y Rendimiento
  graphicsPreset: 'balanced',
  renderScale: 0.85,
  fpsCap: 60, // 0 = unlimited, 30, 45, 60
  shaderQuality: 'pbr', // fast | pbr
  sceneryDensity: 'medium', // low | medium | high
  drawDistance: 1400,
  particles: 'low', // off | low | high
  antialias: true,
  uiBlur: true,
  speedLines: true,
  cameraShake: true,
  // Juego y Controles
  defaultCamera: 0, // 0..3
  steerSensitivity: 1.0, // 0.6..1.4
  touchMode: 'auto', // auto | always | off
};

function createInitialState() {
  return {
    credits: 100000,
    selectedCarId: 'camaro_zl1',
    selectedTrackId: 'usa_miami',
    raceSetup: {
      laps: 3,
      difficulty: 'pro', // rookie | pro | legend
      mode: 'race', // race | timetrial
    },
    wins: 0,
    racesPlayed: 0,
    bestLaps: {}, // trackId -> seconds
    settings: { ...DEFAULT_SETTINGS },
    cars: {},
  };
}

let hadSavedStateOnBoot = false;
let state = loadState();
const listeners = new Set();
const isArchRuntime = typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('arch') === '1';

function mergeLoadedState(base, parsed) {
  if (!parsed || typeof parsed !== 'object') return base;
  return {
    ...base,
    ...parsed,
    raceSetup: { ...base.raceSetup, ...(parsed.raceSetup || {}) },
    settings: { ...base.settings, ...(parsed.settings || {}) },
    bestLaps: parsed.bestLaps && typeof parsed.bestLaps === 'object' ? parsed.bestLaps : {},
    cars: parsed.cars && typeof parsed.cars === 'object' ? parsed.cars : {},
  };
}

function loadState() {
  const base = createInitialState();
  try {
    if (typeof window !== 'undefined' && window.__ARCH_INITIAL_SAVE__ && typeof window.__ARCH_INITIAL_SAVE__ === 'object') {
      hadSavedStateOnBoot = true;
      const hydrated = mergeLoadedState(base, window.__ARCH_INITIAL_SAVE__);
      try {
        localStorage.setItem(SAVE_KEY, JSON.stringify(hydrated));
      } catch {}
      return hydrated;
    }
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return base;
    const parsed = JSON.parse(raw);
    hadSavedStateOnBoot = true;
    return mergeLoadedState(base, parsed);
  } catch {
    return base;
  }
}

let archSyncTimer = null;
function syncToArchBackend(serialized) {
  if (typeof window === 'undefined') return;
  const handler = window.webkit?.messageHandlers?.archWindow;
  if (handler && typeof handler.postMessage === 'function') {
    try {
      handler.postMessage({ type: 'saveState', raw: serialized });
      return;
    } catch {}
  }
  if (!isArchRuntime || typeof fetch !== 'function') return;
  if (archSyncTimer) clearTimeout(archSyncTimer);
  archSyncTimer = setTimeout(() => {
    fetch('./__arch_save', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Street-Racers-Save': '1' },
      body: serialized,
    }).catch(() => {});
  }, 120);
}

// Hydrate asynchronously from /__arch_save when running in --browser Arch mode without localStorage
if (isArchRuntime && !hadSavedStateOnBoot && typeof fetch === 'function') {
  fetch('./__arch_save', { headers: { 'X-Street-Racers-Save': '1' } })
    .then((res) => (res.status === 200 ? res.json() : null))
    .then((data) => {
      if (data && typeof data === 'object' && !hadSavedStateOnBoot) {
        hadSavedStateOnBoot = true;
        state = mergeLoadedState(createInitialState(), data);
        try {
          localStorage.setItem(SAVE_KEY, JSON.stringify(state));
        } catch {}
        for (const fn of listeners) fn(state);
      }
    })
    .catch(() => {});
}

function persist() {
  hadSavedStateOnBoot = true;
  let serialized = null;
  try {
    serialized = JSON.stringify(state);
    localStorage.setItem(SAVE_KEY, serialized);
  } catch {
    // Ignore storage quota errors
  }
  if (serialized) {
    syncToArchBackend(serialized);
  }
  for (const fn of listeners) fn(state);
}

export function hasSavedState() {
  return hadSavedStateOnBoot;
}

export function formatSpeed(kmh, unit = state.settings?.speedUnit || 'kmh') {
  const val = Number(kmh) || 0;
  if (unit === 'mph') {
    return `${Math.round(val * 0.621371)} mph`;
  }
  return `${Math.round(val)} km/h`;
}

export function subscribeState(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function getState() {
  return state;
}

export function getCarConfig(carId) {
  const carDef = getCarById(carId);
  if (!state.cars[carDef.id]) {
    state.cars[carDef.id] = defaultCarConfig(carDef);
  }
  // Ensure all keys exist if schema expanded
  const cfg = state.cars[carDef.id];
  cfg.upgrades = {
    engine: 1,
    transmission: 1,
    turbo: 1,
    nitro: 1,
    brakes: 1,
    handling: 1,
    ...(cfg.upgrades || {}),
  };
  return cfg;
}

export function setSelectedCar(carId) {
  const def = getCarById(carId);
  state.selectedCarId = def.id;
  getCarConfig(def.id);
  persist();
}

export function setSelectedTrack(trackId) {
  state.selectedTrackId = trackId;
  persist();
}

export function updateRaceSetup(patch) {
  state.raceSetup = { ...state.raceSetup, ...patch };
  persist();
}

export function updateCarVisual(carId, patch) {
  const cfg = getCarConfig(carId);
  Object.assign(cfg, patch);
  persist();
  return cfg;
}

export function upgradeCarPart(carId, partKey, cost) {
  const cfg = getCarConfig(carId);
  const current = cfg.upgrades[partKey] || 1;
  if (current >= 5) return { ok: false, reason: 'max' };
  if (state.credits < cost) return { ok: false, reason: 'funds' };
  state.credits -= cost;
  cfg.upgrades[partKey] = current + 1;
  persist();
  return { ok: true, level: cfg.upgrades[partKey] };
}

export function addCredits(amount) {
  state.credits = Math.max(0, state.credits + Math.round(amount));
  persist();
}

export function updateSettings(patch) {
  state.settings = { ...state.settings, ...patch };
  persist();
}

export function applyGraphicsPreset(presetId) {
  const preset = GRAPHICS_PRESETS[presetId];
  if (!preset) return state.settings;
  state.settings = { ...state.settings, ...preset.values };
  persist();
  return state.settings;
}

export function resetSettingsOnly() {
  state.settings = { ...DEFAULT_SETTINGS };
  persist();
  return state.settings;
}

export function recordRaceResult({ trackId, position, bestLapSec, creditsEarned, isTimeTrial = false }) {
  state.racesPlayed += 1;
  if (!isTimeTrial && position === 1) state.wins += 1;
  state.credits += Math.round(creditsEarned);
  let isNewRecord = false;
  if (bestLapSec && bestLapSec > 0) {
    const prev = state.bestLaps[trackId];
    if (!prev || bestLapSec < prev) {
      state.bestLaps[trackId] = bestLapSec;
      isNewRecord = true;
    }
  }
  persist();
  return { isNewRecord };
}

export function resetSave() {
  state = createInitialState();
  persist();
}

export function getRivalPool(excludeCarId, count = 5) {
  const pool = CARS.filter((c) => c.id !== excludeCarId);
  // Shuffle deterministically-enough with variety across divisions
  const byDiv = { muscle: [], jdm: [], italian: [], german: [] };
  for (const c of pool) byDiv[c.division].push(c);
  for (const k of Object.keys(byDiv)) {
    byDiv[k].sort(() => Math.random() - 0.5);
  }
  const chosen = [];
  const order = ['italian', 'jdm', 'german', 'muscle', 'jdm', 'italian'];
  for (let i = 0; i < order.length && chosen.length < count; i++) {
    const arr = byDiv[order[i]];
    if (arr.length > 0) chosen.push(arr.pop());
  }
  for (const c of pool) {
    if (chosen.length >= count) break;
    if (!chosen.includes(c)) chosen.push(c);
  }
  return chosen.slice(0, count);
}
