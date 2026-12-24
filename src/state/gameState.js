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
    settings: {
      masterVol: 0.75,
      sfxVol: 0.85,
      musicVol: 0.45,
      radioStation: 0,
      muted: false,
    },
    cars: {},
  };
}

let state = loadState();
const listeners = new Set();

function loadState() {
  const base = createInitialState();
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return base;
    const parsed = JSON.parse(raw);
    return {
      ...base,
      ...parsed,
      raceSetup: { ...base.raceSetup, ...(parsed.raceSetup || {}) },
      settings: { ...base.settings, ...(parsed.settings || {}) },
      bestLaps: parsed.bestLaps || {},
      cars: parsed.cars || {},
    };
  } catch {
    return base;
  }
}

function persist() {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
  for (const fn of listeners) fn(state);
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

export function recordRaceResult({ trackId, position, bestLapSec, creditsEarned }) {
  state.racesPlayed += 1;
  if (position === 1) state.wins += 1;
  state.credits += Math.round(creditsEarned);
  if (bestLapSec && bestLapSec > 0) {
    const prev = state.bestLaps[trackId];
    if (!prev || bestLapSec < prev) {
      state.bestLaps[trackId] = bestLapSec;
    }
  }
  persist();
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
