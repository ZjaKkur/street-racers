import { CONTINENTS, TRACKS, getTrackById } from '../tracks/trackCatalog.js';
import { getCarById, computeCarStats } from '../cars/carCatalog.js';
import { formatSpeed, getCarConfig, getState, setSelectedTrack, updateRaceSetup } from '../state/gameState.js';
import { audioEngine } from '../audio/audioEngine.js';

function buildTrackSvgPath(points) {
  const xs = points.map((p) => p[0]);
  const zs = points.map((p) => p[2]);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minZ = Math.min(...zs);
  const maxZ = Math.max(...zs);
  const pad = 10;
  const w = 100 - pad * 2;
  const h = 68 - pad * 2;
  const scale = Math.min(w / Math.max(1, maxX - minX), h / Math.max(1, maxZ - minZ));
  const cx = (minX + maxX) / 2;
  const cz = (minZ + maxZ) / 2;

  const d = points
    .map((p, i) => {
      const sx = 50 + (p[0] - cx) * scale;
      const sy = 34 + (p[2] - cz) * scale;
      return `${i === 0 ? 'M' : 'L'}${sx.toFixed(1)},${sy.toFixed(1)}`;
    })
    .join(' ');
  return `${d} Z`;
}

export function formatTime(sec) {
  if (!sec || sec <= 0) return '--:--.--';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  const cs = Math.floor((sec % 1) * 100);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

export function createTrackUI({ onStartRace }) {
  const tabsEl = document.getElementById('track-continent-tabs');
  const gridEl = document.getElementById('tracks-grid');
  const setupEl = document.getElementById('race-setup-panel');

  let activeCont = 'all';

  function renderTabs() {
    tabsEl.innerHTML = CONTINENTS.map(
      (c) => `<button class="chip-opt ${activeCont === c.id ? 'active' : ''}" data-cont="${c.id}">${c.label}</button>`
    ).join('');
    tabsEl.querySelectorAll('.chip-opt').forEach((btn) => {
      btn.addEventListener('click', () => {
        audioEngine.playUIClick();
        activeCont = btn.dataset.cont;
        renderTabs();
        renderGrid();
      });
    });
  }

  function renderGrid() {
    const selId = getState().selectedTrackId;
    const bestLaps = getState().bestLaps;
    const filtered = activeCont === 'all' ? TRACKS : TRACKS.filter((t) => t.continent === activeCont);

    gridEl.innerHTML = filtered
      .map((tr) => {
        const stars = '★'.repeat(tr.difficulty) + '☆'.repeat(4 - tr.difficulty);
        const best = bestLaps[tr.id] ? formatTime(bestLaps[tr.id]) : 'Sin récord';
        return `
          <button class="track-card ${tr.id === selId ? 'active' : ''}" data-track-id="${tr.id}">
            <div class="track-card-media">
              <img src="${tr.image}" alt="${tr.country} — ${tr.name}" loading="lazy" />
              <span class="track-card-badge">${tr.flag} ${tr.country}</span>
              <svg class="track-card-svg" viewBox="0 0 100 68" aria-hidden="true">
                <path d="${buildTrackSvgPath(tr.points)}" fill="none" stroke="#ffffff" stroke-width="3.2" stroke-linejoin="round" opacity="0.92" />
              </svg>
            </div>
            <div class="track-card-body">
              <h3>${tr.name}</h3>
              <p class="track-card-desc">${tr.description}</p>
              <div class="track-card-meta">
                <span>${tr.lengthKm} · ${tr.timeOfDay}</span>
                <span>${stars}</span>
              </div>
              <div class="track-card-meta" style="border-top:none;padding-top:2px;margin-top:0">
                <span style="color:#8b9bb0">Mejor Vuelta</span>
                <strong style="color:#f59e0b">${best}</strong>
              </div>
            </div>
          </button>
        `;
      })
      .join('');

    gridEl.querySelectorAll('.track-card').forEach((card) => {
      card.addEventListener('click', () => {
        audioEngine.playUIClick();
        setSelectedTrack(card.dataset.trackId);
        renderGrid();
        renderSetup();
      });
    });
  }

  function renderSetup() {
    const state = getState();
    const tr = getTrackById(state.selectedTrackId);
    const car = getCarById(state.selectedCarId);
    const st = computeCarStats(car, getCarConfig(car.id));
    const setup = state.raceSetup;

    setupEl.innerHTML = `
      <div class="setup-track-preview">
        <img src="${tr.image}" alt="${tr.name}" />
        <div class="setup-track-preview-cap">
          <span class="drawer-kicker">${tr.flag} ${tr.country} · ${tr.continent.toUpperCase()}</span>
          <strong>${tr.name}</strong>
        </div>
      </div>

      <div class="specs-meta-grid" style="margin-bottom:0">
        <div class="specs-meta-item"><small>Vehículo</small><strong>${car.name}</strong></div>
        <div class="specs-meta-item"><small>Clase PI</small><strong>${st.piClass} ${st.pi} · ${formatSpeed(st.topSpeedKmh, state.settings.speedUnit)}</strong></div>
      </div>

      <div class="setup-group">
        <label>Vueltas</label>
        <div class="setup-btn-row">
          ${[2, 3, 5]
            .map((l) => `<button class="chip-opt ${setup.laps === l ? 'active' : ''}" data-laps="${l}">${l} Vueltas</button>`)
            .join('')}
        </div>
      </div>

      <div class="setup-group">
        <label>Dificultad Rivales IA</label>
        <div class="setup-btn-row">
          ${[
            ['rookie', 'Novato'],
            ['pro', 'Pro'],
            ['legend', 'Leyenda'],
          ]
            .map(([id, lbl]) => `<button class="chip-opt ${setup.difficulty === id ? 'active' : ''}" data-diff="${id}">${lbl}</button>`)
            .join('')}
        </div>
      </div>

      <div class="setup-group">
        <label>Modo de Juego</label>
        <div class="setup-btn-row two-col">
          <button class="chip-opt ${setup.mode === 'race' ? 'active' : ''}" data-mode="race">Carrera (6 Autos)</button>
          <button class="chip-opt ${setup.mode === 'timetrial' ? 'active' : ''}" data-mode="timetrial">Contrarreloj</button>
        </div>
      </div>

      <button id="btn-launch-race" class="btn btn-primary btn-lg btn-block">INICIAR CARRERA</button>
    `;

    setupEl.querySelectorAll('[data-laps]').forEach((b) => {
      b.addEventListener('click', () => {
        audioEngine.playUIClick();
        updateRaceSetup({ laps: Number(b.dataset.laps) });
        renderSetup();
      });
    });
    setupEl.querySelectorAll('[data-diff]').forEach((b) => {
      b.addEventListener('click', () => {
        audioEngine.playUIClick();
        updateRaceSetup({ difficulty: b.dataset.diff });
        renderSetup();
      });
    });
    setupEl.querySelectorAll('[data-mode]').forEach((b) => {
      b.addEventListener('click', () => {
        audioEngine.playUIClick();
        updateRaceSetup({ mode: b.dataset.mode });
        renderSetup();
      });
    });
    setupEl.querySelector('#btn-launch-race').addEventListener('click', () => {
      audioEngine.playUIClick();
      onStartRace();
    });
  }

  function refresh() {
    renderTabs();
    renderGrid();
    renderSetup();
  }

  return { refresh };
}
