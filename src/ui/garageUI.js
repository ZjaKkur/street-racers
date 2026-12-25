import { CARS, DIVISIONS, computeCarStats, getCarById } from '../cars/carCatalog.js';
import { formatSpeed, getCarConfig, getState, setSelectedCar } from '../state/gameState.js';
import { audioEngine } from '../audio/audioEngine.js';

export function createGarageUI({ garageScene, onOpenCustomize, onOpenTracks }) {
  const tabsEl = document.getElementById('garage-division-tabs');
  const carouselEl = document.getElementById('garage-carousel');
  const specsEl = document.getElementById('garage-specs-panel');

  let activeDiv = 'all';

  function renderTabs() {
    tabsEl.innerHTML = DIVISIONS.map(
      (d) =>
        `<button class="div-filter-btn ${activeDiv === d.id ? 'active' : ''}" data-div="${d.id}">${d.label}</button>`
    ).join('');

    tabsEl.querySelectorAll('.div-filter-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        audioEngine.playUIClick();
        activeDiv = btn.dataset.div;
        renderTabs();
        renderCarousel();
      });
    });
  }

  function renderCarousel() {
    const state = getState();
    const selectedId = state.selectedCarId;
    const unit = state.settings.speedUnit;
    const filtered = activeDiv === 'all' ? CARS : CARS.filter((c) => c.division === activeDiv);

    carouselEl.innerHTML = filtered
      .map((car) => {
        const cfg = getCarConfig(car.id);
        const st = computeCarStats(car, cfg);
        return `
          <button class="car-card ${car.id === selectedId ? 'active' : ''}" data-car-id="${car.id}">
            <div class="car-card-top">
              <span class="car-card-country">${car.country} · ${car.year}</span>
              <span class="car-card-swatch" style="background:${cfg.color}"></span>
            </div>
            <div class="car-card-name">${car.name}</div>
            <div class="car-card-sub">
              <span>${car.drivetrain} · ${formatSpeed(st.topSpeedKmh, unit)}</span>
              <span class="car-card-pi">${st.piClass} ${st.pi}</span>
            </div>
          </button>
        `;
      })
      .join('');

    carouselEl.querySelectorAll('.car-card').forEach((card) => {
      card.addEventListener('click', () => {
        const id = card.dataset.carId;
        selectCar(id, true);
      });
    });
  }

  function renderSpecs() {
    const state = getState();
    const car = getCarById(state.selectedCarId);
    const cfg = getCarConfig(car.id);
    const st = computeCarStats(car, cfg);
    const cls = st.piClass.toLowerCase();
    const unit = state.settings.speedUnit;
    const accelLabel = unit === 'mph' ? `0-60: ${st.accel0to100}s` : `0-100: ${st.accel0to100}s`;

    const rows = [
      ['Velocidad Máx.', st.speedScore, formatSpeed(st.topSpeedKmh, unit)],
      ['Aceleración', st.accelScore, accelLabel],
      ['Manejo / Agarre', st.handlingScore, `${st.handlingScore}`],
      ['Frenado', st.brakingScore, `${st.brakingScore}`],
      ['Nitro (NOS)', st.nitroScore, `${st.nitroScore}`],
    ];

    specsEl.innerHTML = `
      <div class="specs-header">
        <div>
          <span class="specs-kicker">${car.country} · ${car.division.toUpperCase()}</span>
          <h2 class="specs-title">${car.name}</h2>
        </div>
        <div class="pi-badge">
          <span class="pi-letter cls-${cls}">${st.piClass}</span>
          <span class="pi-num">${st.pi}</span>
        </div>
      </div>
      <p class="specs-inspiration">${car.inspiration}</p>
      <div class="specs-meta-grid">
        <div class="specs-meta-item"><small>Motor</small><strong>${car.engineType}</strong></div>
        <div class="specs-meta-item"><small>Tracción</small><strong>${car.drivetrain} · ${car.year}</strong></div>
      </div>
      <div class="stat-bars">
        ${rows
          .map(
            ([label, score, valText]) => `
          <div class="stat-row">
            <div class="stat-row-head">
              <span>${label}</span>
              <span class="stat-row-val">${valText}</span>
            </div>
            <div class="stat-bar-bg">
              <div class="stat-bar-fill" style="width:${score}%"></div>
            </div>
          </div>
        `
          )
          .join('')}
      </div>
      <div class="specs-actions">
        <button id="btn-garage-customize" class="btn btn-primary btn-block">PERSONALIZAR / MEJORAR</button>
        <div class="specs-actions-row">
          <button id="btn-garage-rev" class="btn btn-secondary">⚡ ACELERAR</button>
          <button id="btn-garage-tracks" class="btn btn-amber">CORRER →</button>
        </div>
      </div>
    `;

    specsEl.querySelector('#btn-garage-customize').addEventListener('click', () => {
      audioEngine.playUIClick();
      onOpenCustomize();
    });
    specsEl.querySelector('#btn-garage-tracks').addEventListener('click', () => {
      audioEngine.playUIClick();
      onOpenTracks();
    });
    specsEl.querySelector('#btn-garage-rev').addEventListener('click', () => {
      garageScene.triggerRev();
      audioEngine.playGarageRev(car.audioProfile);
    });
  }

  function selectCar(carId, playRev = false) {
    setSelectedCar(carId);
    const state = getState();
    const car = getCarById(carId);
    const cfg = getCarConfig(car.id);
    garageScene.showCar(car, cfg, state.settings.shaderQuality === 'fast');
    if (playRev) {
      garageScene.triggerRev();
      audioEngine.playGarageRev(car.audioProfile);
    }
    renderCarousel();
    renderSpecs();
  }

  function setDivisionFilter(divId) {
    activeDiv = divId || 'all';
    renderTabs();
    renderCarousel();
    const first = activeDiv === 'all' ? CARS[0] : CARS.find((c) => c.division === activeDiv);
    if (first && getState().selectedCarId !== first.id) {
      selectCar(first.id, false);
    } else {
      renderSpecs();
    }
  }

  function refresh() {
    renderTabs();
    renderCarousel();
    renderSpecs();
    const state = getState();
    const car = getCarById(state.selectedCarId);
    garageScene.showCar(car, getCarConfig(car.id), state.settings.shaderQuality === 'fast');
  }

  return { refresh, setDivisionFilter, selectCar };
}
