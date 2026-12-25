import {
  PAINT_SWATCHES,
  PAINT_FINISHES,
  LIVERIES,
  SPOILERS,
  SPLITTERS,
  HOODS,
  SKIRTS,
  RIM_STYLES,
  RIM_COLORS,
  CALIPER_COLORS,
  UNDERGLOW_COLORS,
  WINDOW_TINTS,
  EXHAUST_STYLES,
  NITRO_COLORS,
  UPGRADE_PARTS,
  computeCarStats,
  getCarById,
} from '../cars/carCatalog.js';
import { formatSpeed, getCarConfig, getState, updateCarVisual, upgradeCarPart } from '../state/gameState.js';
import { audioEngine } from '../audio/audioEngine.js';

export function createCustomizeUI({ garageScene, onBackGarage, onGoTracks }) {
  const titleEl = document.getElementById('custom-car-title');
  const piBadgeEl = document.getElementById('custom-pi-badge');
  const liveStatsEl = document.getElementById('customize-live-stats');
  const bodyEl = document.getElementById('customize-drawer-body');
  const tabVisualBtn = document.getElementById('tab-visual');
  const tabPerfBtn = document.getElementById('tab-performance');

  let activeTab = 'visual';
  let hoverUpgrade = null;

  document.getElementById('btn-custom-back-garage').addEventListener('click', () => {
    audioEngine.playUIClick();
    onBackGarage();
  });
  document.getElementById('btn-custom-to-tracks').addEventListener('click', () => {
    audioEngine.playUIClick();
    onGoTracks();
  });
  document.getElementById('btn-custom-rev').addEventListener('click', () => {
    const car = getCarById(getState().selectedCarId);
    garageScene.triggerRev();
    audioEngine.playGarageRev(car.audioProfile);
  });

  document.querySelectorAll('#customize-camera-bar .cam-btn[data-cam]').forEach((btn) => {
    btn.addEventListener('click', () => {
      audioEngine.playUIClick();
      document.querySelectorAll('#customize-camera-bar .cam-btn[data-cam]').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      garageScene.setCameraPreset(btn.dataset.cam);
    });
  });

  tabVisualBtn.addEventListener('click', () => {
    audioEngine.playUIClick();
    activeTab = 'visual';
    tabVisualBtn.classList.add('active');
    tabPerfBtn.classList.remove('active');
    hoverUpgrade = null;
    renderDrawer();
    renderStats();
  });

  tabPerfBtn.addEventListener('click', () => {
    audioEngine.playUIClick();
    activeTab = 'performance';
    tabPerfBtn.classList.add('active');
    tabVisualBtn.classList.remove('active');
    renderDrawer();
    renderStats();
  });

  function setCam(camName) {
    garageScene.setCameraPreset(camName);
    document.querySelectorAll('#customize-camera-bar .cam-btn[data-cam]').forEach((b) => {
      b.classList.toggle('active', b.dataset.cam === camName);
    });
  }

  function applyVisual(patch, camHint = null) {
    const state = getState();
    const carId = state.selectedCarId;
    const car = getCarById(carId);
    const cfg = updateCarVisual(carId, patch);
    garageScene.showCar(car, cfg, state.settings.shaderQuality === 'fast');
    if (camHint) setCam(camHint);
    renderDrawer();
    renderStats();
  }

  function renderStats() {
    const state = getState();
    const car = getCarById(state.selectedCarId);
    const cfg = getCarConfig(car.id);
    const cur = computeCarStats(car, cfg);
    const prev = hoverUpgrade ? computeCarStats(car, cfg, hoverUpgrade) : cur;
    const cls = prev.piClass.toLowerCase();
    const unit = state.settings.speedUnit;

    titleEl.textContent = car.name;
    piBadgeEl.innerHTML = `<span class="pi-letter cls-${cls}">${prev.piClass}</span><span class="pi-num">${prev.pi}</span>`;

    const rows = [
      ['Velocidad', cur.speedScore, prev.speedScore, formatSpeed(prev.topSpeedKmh, unit)],
      ['Aceleración', cur.accelScore, prev.accelScore, `${prev.accel0to100}s`],
      ['Manejo', cur.handlingScore, prev.handlingScore, `${prev.handlingScore}`],
      ['Frenado', cur.brakingScore, prev.brakingScore, `${prev.brakingScore}`],
      ['Nitro', cur.nitroScore, prev.nitroScore, `${prev.nitroScore}`],
    ];

    liveStatsEl.innerHTML = `
      <div class="custom-group-title"><span>TELEMETRÍA EN VIVO</span><span>${cur.piClass} ${cur.pi}</span></div>
      <div class="stat-bars" style="margin-bottom:0">
        ${rows
          .map(([label, baseVal, nxtVal, txt]) => {
            const delta = nxtVal - baseVal;
            const deltaHtml = delta > 0 ? `<span class="stat-delta">+${delta}</span>` : '';
            return `
              <div class="stat-row">
                <div class="stat-row-head">
                  <span>${label}</span>
                  <span class="stat-row-val">${txt}${deltaHtml}</span>
                </div>
                <div class="stat-bar-bg">
                  ${delta > 0 ? `<div class="stat-bar-preview" style="width:${nxtVal}%"></div>` : ''}
                  <div class="stat-bar-fill" style="width:${baseVal}%"></div>
                </div>
              </div>
            `;
          })
          .join('')}
      </div>
    `;
  }

  function renderVisualTab(cfg) {
    const chipGroup = (title, items, activeVal, key, camHint) => `
      <div>
        <div class="custom-group-title"><span>${title}</span></div>
        <div class="chip-options">
          ${items
            .map(
              (it) =>
                `<button class="chip-opt ${activeVal === it.id ? 'active' : ''}" data-key="${key}" data-val="${it.id}" data-cam="${camHint || ''}">${it.label || it.name}</button>`
            )
            .join('')}
        </div>
      </div>
    `;

    const swatchRow = (title, items, activeHex, key, customPicker = false, camHint = '') => `
      <div>
        <div class="custom-group-title">
          <span>${title}</span>
          ${
            customPicker
              ? `<label class="color-picker-wrap">Libre <input type="color" data-picker="${key}" value="${activeHex || '#e63946'}" /></label>`
              : ''
          }
        </div>
        <div class="swatch-grid">
          ${items
            .map(
              (sw) =>
                `<button class="swatch-btn ${activeHex === sw.hex ? 'active' : ''}" style="background:${sw.hex}" title="${sw.name}" data-sw-key="${key}" data-sw-val="${sw.hex}" data-cam="${camHint}"></button>`
            )
            .join('')}
        </div>
      </div>
    `;

    bodyEl.innerHTML = [
      swatchRow('Pintura Principal', PAINT_SWATCHES, cfg.color, 'color', true, 'overview'),
      chipGroup('Acabado de Pintura', PAINT_FINISHES, cfg.finish, 'finish', 'overview'),
      chipGroup('Diseño / Franjas', LIVERIES, cfg.livery, 'livery', 'overview'),
      swatchRow('Color de Franjas / Acento', PAINT_SWATCHES.slice(0, 14), cfg.stripeColor, 'stripeColor', true, 'overview'),
      chipGroup('Alerón Trasero', SPOILERS, cfg.spoiler, 'spoiler', 'rear'),
      chipGroup('Splitter Delantero', SPLITTERS, cfg.splitter, 'splitter', 'front'),
      chipGroup('Cofre / Toma de Aire', HOODS, cfg.hood, 'hood', 'hood'),
      chipGroup('Faldones / Widebody', SKIRTS, cfg.skirt, 'skirt', 'side'),
      chipGroup('Estilo de Rines', RIM_STYLES, cfg.rimStyle, 'rimStyle', 'wheels'),
      swatchRow('Color de Rines', RIM_COLORS, cfg.rimColor, 'rimColor', false, 'wheels'),
      swatchRow('Color de Pinzas (Calipers)', CALIPER_COLORS, cfg.caliperColor, 'caliperColor', false, 'wheels'),
      chipGroup('Escape', EXHAUST_STYLES, cfg.exhaust, 'exhaust', 'rear'),
      chipGroup('Color de Llama Nitro', NITRO_COLORS, cfg.nitroColor, 'nitroColor', 'rear'),
      chipGroup('Luz Neón Inferior (Underglow)', UNDERGLOW_COLORS, cfg.underglow, 'underglow', 'side'),
      chipGroup('Polarizado de Vidrios', WINDOW_TINTS, cfg.tint, 'tint', 'overview'),
    ].join('');

    bodyEl.querySelectorAll('.chip-opt').forEach((btn) => {
      btn.addEventListener('click', () => {
        audioEngine.playUIClick();
        applyVisual({ [btn.dataset.key]: btn.dataset.val }, btn.dataset.cam || null);
      });
    });

    bodyEl.querySelectorAll('.swatch-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        audioEngine.playUIClick();
        applyVisual({ [btn.dataset.swKey]: btn.dataset.swVal }, btn.dataset.cam || null);
      });
    });

    bodyEl.querySelectorAll('input[data-picker]').forEach((inp) => {
      inp.addEventListener('input', () => {
        const key = inp.dataset.picker;
        const state = getState();
        const carId = state.selectedCarId;
        const car = getCarById(carId);
        const updated = updateCarVisual(carId, { [key]: inp.value });
        garageScene.showCar(car, updated, state.settings.shaderQuality === 'fast');
      });
    });
  }

  function renderPerfTab(cfg) {
    const credits = getState().credits;
    bodyEl.innerHTML = UPGRADE_PARTS.map((part) => {
      const lvl = cfg.upgrades[part.key] || 1;
      const isMax = lvl >= 5;
      const cost = isMax ? 0 : part.costs[lvl];
      const canBuy = !isMax && credits >= cost;
      const pips = [1, 2, 3, 4, 5]
        .map((n) => `<span class="level-pip ${n <= lvl ? 'filled' : ''}"></span>`)
        .join('');
      return `
        <div class="part-upgrade-card" data-part="${part.key}" data-next="${Math.min(5, lvl + 1)}">
          <div class="part-upgrade-head">
            <span class="part-upgrade-name">${part.name}</span>
            <span class="part-tier-label">NV. ${lvl}/5 · ${part.tiers[lvl - 1]}</span>
          </div>
          <div class="part-level-pips">${pips}</div>
          <div class="part-upgrade-foot">
            <span class="part-desc">${part.desc}</span>
            <button class="btn-buy-part" data-buy="${part.key}" data-cost="${cost}" ${!canBuy ? 'disabled' : ''}>
              ${isMax ? 'MÁXIMO' : `MEJORAR $${cost.toLocaleString()}`}
            </button>
          </div>
        </div>
      `;
    }).join('');

    bodyEl.querySelectorAll('.part-upgrade-card').forEach((card) => {
      card.addEventListener('mouseenter', () => {
        const key = card.dataset.part;
        const nxt = Number(card.dataset.next);
        if ((cfg.upgrades[key] || 1) < 5) {
          hoverUpgrade = { [key]: nxt };
          renderStats();
        }
      });
      card.addEventListener('mouseleave', () => {
        hoverUpgrade = null;
        renderStats();
      });
    });

    bodyEl.querySelectorAll('.btn-buy-part').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.buy;
        const cost = Number(btn.dataset.cost);
        const res = upgradeCarPart(getState().selectedCarId, key, cost);
        if (res.ok) {
          audioEngine.playUpgradeChime();
          garageScene.triggerRev();
          hoverUpgrade = null;
          renderDrawer();
          renderStats();
        }
      });
    });
  }

  function renderDrawer() {
    const cfg = getCarConfig(getState().selectedCarId);
    if (activeTab === 'visual') renderVisualTab(cfg);
    else renderPerfTab(cfg);
  }

  function refresh() {
    hoverUpgrade = null;
    renderDrawer();
    renderStats();
  }

  return { refresh };
}
