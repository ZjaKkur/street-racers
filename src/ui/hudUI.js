import { formatTime } from './trackUI.js';

export class HudUI {
  constructor() {
    this.posEl = document.getElementById('hud-position');
    this.posTotalEl = document.getElementById('hud-pos-total');
    this.lapEl = document.getElementById('hud-lap');
    this.timerEl = document.getElementById('hud-timer');
    this.bestEl = document.getElementById('hud-best-lap');
    this.countdownWrap = document.getElementById('hud-countdown');
    this.countdownText = document.getElementById('countdown-text');
    this.toastEl = document.getElementById('hud-toast');
    this.wrongWayEl = document.getElementById('hud-wrong-way');
    this.driftBadge = document.getElementById('hud-drift-badge');
    this.driftPtsEl = document.getElementById('hud-drift-pts');
    this.speedlinesEl = document.getElementById('nitro-speedlines');
    this.trackShortEl = document.getElementById('hud-track-short');
    this.camNameEl = document.getElementById('hud-cam-name');
    this.radioNameEl = document.getElementById('hud-radio-name');

    this.clusterCanvas = document.getElementById('race-cluster');
    this.clusterCtx = this.clusterCanvas.getContext('2d');
    this.minimapCanvas = document.getElementById('race-minimap');
    this.minimapCtx = this.minimapCanvas.getContext('2d');

    this.minimapBox = this.minimapCanvas.closest('.hud-top-right');
    this.toastTimeout = null;
    this._cache = {};
  }

  _setText(key, el, val) {
    if (this._cache[key] !== val) {
      this._cache[key] = val;
      el.textContent = val;
    }
  }

  _setToggle(key, el, cls, flag) {
    const b = !!flag;
    if (this._cache[key] !== b) {
      this._cache[key] = b;
      el.classList.toggle(cls, b);
    }
  }

  setTrackShortName(name) {
    this.trackShortEl.textContent = name;
  }

  setCameraName(name) {
    this.camNameEl.textContent = name;
  }

  setRadioName(name) {
    this.radioNameEl.textContent = name;
  }

  showToast(text, durationMs = 2000) {
    this.toastEl.textContent = text;
    this.toastEl.classList.remove('hidden');
    if (this.toastTimeout) clearTimeout(this.toastTimeout);
    this.toastTimeout = setTimeout(() => {
      this.toastEl.classList.add('hidden');
    }, durationMs);
  }

  setCountdown(stage) {
    if (stage < 0) {
      this.countdownWrap.classList.add('hidden');
      return;
    }
    this.countdownWrap.classList.remove('hidden');
    this.countdownText.textContent = stage === 0 ? '¡YA!' : String(stage);
    this.countdownText.style.color = stage === 0 ? '#22c55e' : '#f5f7fa';
    this.countdownWrap.querySelectorAll('.light-dot').forEach((dot) => {
      const lv = Number(dot.dataset.light);
      if (stage === 0) dot.classList.toggle('on', lv === 0);
      else dot.classList.toggle('on', lv >= stage && lv > 0);
    });
  }

  update(data) {
    this._setText('pos', this.posEl, String(data.pos));
    this._setText('posTotal', this.posTotalEl, `/ ${data.totalCars}`);
    this._setText('lap', this.lapEl, `${data.lap} / ${data.totalLaps}`);
    this._setText('timer', this.timerEl, data.raceTime > 0 ? formatTime(data.raceTime) : '00:00.00');
    this._setText('best', this.bestEl, data.bestLap ? `MEJOR ${formatTime(data.bestLap)}` : 'MEJOR --:--.--');

    this._setToggle('wrongWay', this.wrongWayEl, 'hidden', !data.wrongWay);
    this._setToggle('speedlines', this.speedlinesEl, 'active', !!data.nitroActive && data.speedLines !== false);

    if (this.minimapBox) {
      this._setToggle('minimapHidden', this.minimapBox, 'hidden', data.showMinimap === false);
    }

    const showDrift = data.driftSession > 15;
    this._setToggle('driftHidden', this.driftBadge, 'hidden', !showDrift);
    if (showDrift) {
      this._setText('driftPts', this.driftPtsEl, `+${data.driftSession}`);
    }

    this._drawCluster(data);
    if (data.showMinimap !== false) {
      this._drawMinimap(data.track, data.cars);
    }
  }

  _drawCluster({ speedKmh, rpm, gear, gearLabel, nitroRatio, nitroActive, speedUnit = 'kmh' }) {
    const ctx = this.clusterCtx;
    const w = this.clusterCanvas.width;
    const h = this.clusterCanvas.height;
    ctx.clearRect(0, 0, w, h);

    const cx = 188;
    const cy = 108;
    const r = 82;
    const startAng = Math.PI * 0.78;
    const endAng = Math.PI * 2.18;
    const span = endAng - startAng;
    const rpmNorm = Math.max(0, Math.min(1, rpm / 9000));

    // Backdrop plate
    ctx.save();
    ctx.fillStyle = 'rgba(11, 14, 20, 0.78)';
    ctx.beginPath();
    ctx.arc(cx, cy, r + 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Base RPM track arc
    ctx.beginPath();
    ctx.arc(cx, cy, r, startAng, endAng);
    ctx.strokeStyle = 'rgba(255,255,255,0.13)';
    ctx.lineWidth = 11;
    ctx.lineCap = 'butt';
    ctx.stroke();

    // Active RPM arc
    const rpmColor = rpmNorm > 0.84 ? '#ef4444' : rpmNorm > 0.65 ? '#f59e0b' : '#f8fafc';
    ctx.beginPath();
    ctx.arc(cx, cy, r, startAng, startAng + span * rpmNorm);
    ctx.strokeStyle = rpmColor;
    ctx.lineWidth = 11;
    ctx.stroke();

    // Redline sector tick
    ctx.beginPath();
    ctx.arc(cx, cy, r + 7, startAng + span * 0.84, endAng);
    ctx.strokeStyle = '#e63946';
    ctx.lineWidth = 3;
    ctx.stroke();

    // Ticks
    for (let i = 0; i <= 9; i++) {
      const a = startAng + (i / 9) * span;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * (r - 12), cy + Math.sin(a) * (r - 12));
      ctx.lineTo(cx + Math.cos(a) * (r - 4), cy + Math.sin(a) * (r - 4));
      ctx.strokeStyle = i >= 8 ? '#e63946' : 'rgba(255,255,255,0.65)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // Digital Speed (KM/H or MPH)
    const displaySpd = speedUnit === 'mph' ? Math.round(speedKmh * 0.621371) : speedKmh;
    const unitText = speedUnit === 'mph' ? 'MPH' : 'KM/H';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#f5f7fa';
    ctx.font = 'italic 800 46px "Barlow Condensed", sans-serif';
    ctx.fillText(String(displaySpd), cx, cy + 12);

    ctx.fillStyle = '#94a3b8';
    ctx.font = '700 11px "JetBrains Mono", monospace';
    ctx.fillText(unitText, cx, cy + 30);

    // Gear badge (N on grid, R in reverse, M1..M6 forward)
    const gTxt = gearLabel || `M${gear}`;
    ctx.fillStyle = gTxt === 'R' ? '#f59e0b' : gTxt === 'N' ? '#475569' : '#e63946';
    ctx.fillRect(cx - 20, cy + 44, 40, 26);
    ctx.fillStyle = gTxt === 'R' ? '#0b0d11' : '#ffffff';
    ctx.font = 'italic 800 18px "Barlow Condensed", sans-serif';
    ctx.fillText(gTxt, cx, cy + 63);

    // Vertical Nitro bar on left of tachometer
    const bx = 54;
    const by = 28;
    const bw = 20;
    const bh = 148;
    ctx.fillStyle = 'rgba(11, 14, 20, 0.8)';
    ctx.fillRect(bx - 4, by - 4, bw + 8, bh + 28);
    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.strokeRect(bx - 4, by - 4, bw + 8, bh + 28);

    ctx.fillStyle = 'rgba(255,255,255,0.1)';
    ctx.fillRect(bx, by, bw, bh);

    const fillH = bh * Math.max(0, Math.min(1, nitroRatio));
    const grad = ctx.createLinearGradient(0, by + bh, 0, by);
    grad.addColorStop(0, nitroActive ? '#ffffff' : '#0284c7');
    grad.addColorStop(1, nitroActive ? '#00f0ff' : '#00d4ff');
    ctx.fillStyle = grad;
    ctx.fillRect(bx, by + bh - fillH, bw, fillH);

    ctx.fillStyle = nitroActive ? '#00f0ff' : '#cbd5e1';
    ctx.font = '700 10px "JetBrains Mono", monospace';
    ctx.fillText('NOS', bx + bw / 2, by + bh + 16);
    ctx.restore();
  }

  _drawMinimap(track, cars) {
    if (!track) return;
    const ctx = this.minimapCtx;
    const w = this.minimapCanvas.width;
    const h = this.minimapCanvas.height;
    ctx.clearRect(0, 0, w, h);

    const pts = track.samples;
    let minX;
    let maxX;
    let minZ;
    let maxZ;
    if (track.bounds) {
      ({ minX, maxX, minZ, maxZ } = track.bounds);
    } else {
      minX = Infinity;
      maxX = -Infinity;
      minZ = Infinity;
      maxZ = -Infinity;
      for (let i = 0; i < pts.length; i += 6) {
        const p = pts[i].pos;
        if (p.x < minX) minX = p.x;
        if (p.x > maxX) maxX = p.x;
        if (p.z < minZ) minZ = p.z;
        if (p.z > maxZ) maxZ = p.z;
      }
    }
    const pad = 16;
    const scale = Math.min((w - pad * 2) / Math.max(1, maxX - minX), (h - pad * 2) / Math.max(1, maxZ - minZ));
    const cx = (minX + maxX) / 2;
    const cz = (minZ + maxZ) / 2;
    const tx = (x) => w / 2 + (x - cx) * scale;
    const ty = (z) => h / 2 + (z - cz) * scale;

    const step = Math.max(2, Math.floor(pts.length / 95));
    ctx.beginPath();
    for (let i = 0; i < pts.length; i += step) {
      const p = pts[i].pos;
      if (i === 0) ctx.moveTo(tx(p.x), ty(p.z));
      else ctx.lineTo(tx(p.x), ty(p.z));
    }
    ctx.closePath();
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 6;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.72)';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Start line marker
    const s0 = pts[0].pos;
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(tx(s0.x) - 3, ty(s0.z) - 3, 6, 6);

    // Draw AI dots first, then player triangle on top
    for (const c of cars) {
      if (c.isPlayer) continue;
      ctx.fillStyle = '#94a3b8';
      ctx.beginPath();
      ctx.arc(tx(c.pos.x), ty(c.pos.z), 3.6, 0, Math.PI * 2);
      ctx.fill();
    }
    const player = cars.find((c) => c.isPlayer);
    if (player) {
      ctx.save();
      ctx.translate(tx(player.pos.x), ty(player.pos.z));
      ctx.rotate(-player.yaw + Math.PI);
      ctx.fillStyle = '#e63946';
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(0, -6.5);
      ctx.lineTo(4.5, 5);
      ctx.lineTo(-4.5, 5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }
}
