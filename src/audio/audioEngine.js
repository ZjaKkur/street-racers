// Web Audio API synthesizer: 4 engine timbres, drift/nitro/collision SFX,
// WAV victory fanfare loader, and 3-station procedural racing radio.

export const RADIO_STATIONS = [
  { id: 0, name: 'Tokyo Phonk', bpm: 132, bass: [55, 55, 65.41, 49], lead: [220, 261.63, 220, 329.63, 220, 261.63, 246.94, 196] },
  { id: 1, name: 'Miami Synth', bpm: 118, bass: [65.41, 65.41, 73.42, 55], lead: [261.63, 329.63, 392, 329.63, 293.66, 349.23, 440, 392] },
  { id: 2, name: 'Euro Techno', bpm: 140, bass: [49, 49, 55, 49], lead: [196, 196, 246.94, 196, 220, 220, 293.66, 246.94] },
  { id: 3, name: 'Apagado', bpm: 120, bass: [], lead: [] },
];

class AudioEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.sfxGain = null;
    this.musicGain = null;
    this.menuThemeGain = null;
    this.menuThemeSrc = null;
    this.mediaDest = null;

    this.settings = { masterVol: 0.75, sfxVol: 0.85, musicVol: 0.45, radioStation: 0, muted: false };
    this.engineNodes = null;
    this.engineProfile = 'v8_muscle';
    this.driftGain = null;
    this.nitroGain = null;
    this.noiseBuffer = null;
    this.victoryBuffer = null;
    this.introThemeBuffer = null;

    this.radioTimer = null;
    this.radioStep = 0;
    this.nextRadioNoteTime = 0;
    this.radioPaused = false;
    this.racePaused = false;
    this.raceAudioActive = false;
    this.lastCollisionAt = 0;
  }

  ensureContext() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
      this.masterGain = this.ctx.createGain();
      this.sfxGain = this.ctx.createGain();
      this.musicGain = this.ctx.createGain();
      this.menuThemeGain = this.ctx.createGain();
      this.menuThemeGain.gain.value = 0;
      this.mediaDest = this.ctx.createMediaStreamDestination();

      this.sfxGain.connect(this.masterGain);
      this.musicGain.connect(this.masterGain);
      this.menuThemeGain.connect(this.musicGain);
      this.masterGain.connect(this.ctx.destination);
      this.masterGain.connect(this.mediaDest);

      this.noiseBuffer = this._createNoiseBuffer();
      this.applySettings(this.settings);
      this._loadAudioAssets();
      this._startRadioLoop();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  getMediaStream() {
    if (!this.ctx) return null;
    return this.mediaDest ? this.mediaDest.stream : null;
  }

  _createNoiseBuffer() {
    const len = this.ctx.sampleRate * 2;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    return buf;
  }

  async _loadAudioAssets() {
    try {
      const res = await fetch('./assets/audio/victory_fanfare.wav');
      if (res.ok) {
        const arr = await res.arrayBuffer();
        this.victoryBuffer = await this.ctx.decodeAudioData(arr);
      }
    } catch {
      // Fallback synth handles victory if WAV unavailable
    }

    try {
      const res = await fetch('./assets/audio/intro_theme.wav');
      if (res.ok) {
        const arr = await res.arrayBuffer();
        this.introThemeBuffer = await this.ctx.decodeAudioData(arr);
        this._ensureMenuThemeSource();
        this._syncMenuThemeGain();
      }
    } catch {
      // Menu runs quietly if intro_theme.wav is unavailable
    }
  }

  _ensureMenuThemeSource() {
    if (!this.ctx || !this.introThemeBuffer || this.menuThemeSrc) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.introThemeBuffer;
    src.loop = true;
    src.connect(this.menuThemeGain);
    src.start();
    this.menuThemeSrc = src;
  }

  _syncMenuThemeGain() {
    if (!this.ctx || !this.menuThemeGain) return;
    const now = this.ctx.currentTime;
    const st = this.getStation();
    const shouldPlayMenu = !this.raceAudioActive && !this.radioPaused && !this.settings.muted && st.id !== 3;
    this.menuThemeGain.gain.setTargetAtTime(shouldPlayMenu ? 0.52 : 0, now, 0.14);
  }

  applySettings(next) {
    this.settings = { ...this.settings, ...next };
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const m = this.settings.muted ? 0 : this.settings.masterVol;
    const pauseDuck = this.racePaused ? 0.35 : 1.0;
    this.masterGain.gain.setTargetAtTime(m, now, 0.03);
    this.sfxGain.gain.setTargetAtTime(this.settings.sfxVol, now, 0.03);
    this.musicGain.gain.setTargetAtTime(this.radioPaused ? 0 : this.settings.musicVol * 0.42 * pauseDuck, now, 0.08);
    this._syncMenuThemeGain();
  }

  setRadioPaused(paused) {
    this.radioPaused = paused;
    this.applySettings(this.settings);
  }

  setRacePaused(paused) {
    this.racePaused = !!paused;
    this.applySettings(this.settings);
  }

  nextStation() {
    const next = (this.settings.radioStation + 1) % RADIO_STATIONS.length;
    this.applySettings({ radioStation: next });
    return RADIO_STATIONS[next];
  }

  getStation() {
    return RADIO_STATIONS[this.settings.radioStation] || RADIO_STATIONS[0];
  }

  _scheduleRadioStep(st, step, when) {
    // Kick on every quarter beat (every 4 sixteenth-steps)
    if (step % 4 === 0) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(135, when);
      osc.frequency.exponentialRampToValueAtTime(42, when + 0.14);
      g.gain.setValueAtTime(0.45, when);
      g.gain.exponentialRampToValueAtTime(0.001, when + 0.18);
      osc.connect(g).connect(this.musicGain);
      osc.start(when);
      osc.stop(when + 0.19);
    }

    // Snare / clap on backbeat
    if (step % 8 === 4 && this.noiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filt = this.ctx.createBiquadFilter();
      filt.type = 'bandpass';
      filt.frequency.value = st.id === 0 ? 1800 : 1400;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.18, when);
      g.gain.exponentialRampToValueAtTime(0.001, when + 0.12);
      src.connect(filt).connect(g).connect(this.musicGain);
      src.start(when);
      src.stop(when + 0.13);
    }

    // Driving Bass on eighth notes
    if (step % 2 === 0 && st.bass.length) {
      const bf = st.bass[Math.floor(step / 8) % st.bass.length];
      const osc = this.ctx.createOscillator();
      const filt = this.ctx.createBiquadFilter();
      const g = this.ctx.createGain();
      osc.type = st.id === 2 ? 'sawtooth' : 'triangle';
      osc.frequency.value = bf;
      filt.type = 'lowpass';
      filt.frequency.value = st.id === 0 ? 280 : 420;
      g.gain.setValueAtTime(0.28, when);
      g.gain.exponentialRampToValueAtTime(0.001, when + 0.19);
      osc.connect(filt).connect(g).connect(this.musicGain);
      osc.start(when);
      osc.stop(when + 0.21);
    }

    // Lead / Cowbell melody
    if (step % 2 === 0 && st.lead.length) {
      const lf = st.lead[(step / 2) % st.lead.length];
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = st.id === 0 ? 'square' : st.id === 1 ? 'sawtooth' : 'triangle';
      osc.frequency.value = lf;
      const filt = this.ctx.createBiquadFilter();
      filt.type = 'lowpass';
      filt.frequency.value = st.id === 0 ? 1400 : 1900;
      g.gain.setValueAtTime(0.08, when);
      g.gain.exponentialRampToValueAtTime(0.001, when + 0.15);
      osc.connect(filt).connect(g).connect(this.musicGain);
      osc.start(when);
      osc.stop(when + 0.16);
    }
  }

  _startRadioLoop() {
    if (this.radioTimer) clearInterval(this.radioTimer);
    const lookaheadSec = 0.12;
    const tick = () => {
      if (!this.ctx || this.ctx.state !== 'running' || this.radioPaused || this.settings.muted) {
        this.nextRadioNoteTime = 0;
        return;
      }
      const st = this.getStation();
      if (st.id === 3 || !this.raceAudioActive) {
        this.nextRadioNoteTime = 0;
        return;
      }
      const stepDur = 60 / (st.bpm || 128) / 4; // 16th-note step honoring station BPM
      const now = this.ctx.currentTime;
      if (this.nextRadioNoteTime < now - 0.05 || this.nextRadioNoteTime === 0) {
        this.nextRadioNoteTime = now + 0.01;
      }
      while (this.nextRadioNoteTime < now + lookaheadSec) {
        this._scheduleRadioStep(st, this.radioStep++, this.nextRadioNoteTime);
        this.nextRadioNoteTime += stepDur;
      }
    };
    this.radioTimer = setInterval(tick, 45);
  }

  startRaceEngine(audioProfile = 'v8_muscle') {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.stopRaceEngine();
    this.engineProfile = audioProfile;
    this.raceAudioActive = true;
    this.racePaused = false;
    this._syncMenuThemeGain();

    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const sub = ctx.createOscillator();
    const whine = ctx.createOscillator();
    const filt = ctx.createBiquadFilter();
    const engGain = ctx.createGain();
    const whineGain = ctx.createGain();

    if (audioProfile === 'v8_muscle') {
      osc1.type = 'sawtooth';
      osc2.type = 'triangle';
      sub.type = 'sawtooth';
      filt.type = 'lowpass';
      filt.frequency.value = 420;
    } else if (audioProfile === 'jdm_turbo') {
      osc1.type = 'sawtooth';
      osc2.type = 'sawtooth';
      sub.type = 'triangle';
      filt.type = 'bandpass';
      filt.frequency.value = 540;
      filt.Q.value = 0.85;
    } else if (audioProfile === 'italian_exotic') {
      osc1.type = 'sawtooth';
      osc2.type = 'square';
      sub.type = 'triangle';
      filt.type = 'bandpass';
      filt.frequency.value = 780;
      filt.Q.value = 0.9;
    } else {
      // german_gt
      osc1.type = 'sawtooth';
      osc2.type = 'triangle';
      sub.type = 'sine';
      filt.type = 'lowpass';
      filt.frequency.value = 560;
    }

    whine.type = 'sine';
    whineGain.gain.value = 0;
    engGain.gain.value = 0.001;

    osc1.connect(filt);
    osc2.connect(filt);
    sub.connect(filt);
    filt.connect(engGain).connect(this.sfxGain);
    whine.connect(whineGain).connect(this.sfxGain);

    // Continuous drift tire screech loop
    const driftSrc = ctx.createBufferSource();
    driftSrc.buffer = this.noiseBuffer;
    driftSrc.loop = true;
    const driftFilt = ctx.createBiquadFilter();
    driftFilt.type = 'bandpass';
    driftFilt.frequency.value = 1650;
    driftFilt.Q.value = 4.5;
    this.driftGain = ctx.createGain();
    this.driftGain.gain.value = 0;
    driftSrc.connect(driftFilt).connect(this.driftGain).connect(this.sfxGain);

    // Continuous nitro roar loop
    const nitroSrc = ctx.createBufferSource();
    nitroSrc.buffer = this.noiseBuffer;
    nitroSrc.loop = true;
    const nitroFilt = ctx.createBiquadFilter();
    nitroFilt.type = 'bandpass';
    nitroFilt.frequency.value = 420;
    nitroFilt.Q.value = 0.6;
    this.nitroGain = ctx.createGain();
    this.nitroGain.gain.value = 0;
    nitroSrc.connect(nitroFilt).connect(this.nitroGain).connect(this.sfxGain);

    osc1.start();
    osc2.start();
    sub.start();
    whine.start();
    driftSrc.start();
    nitroSrc.start();

    this.engineNodes = { osc1, osc2, sub, whine, filt, engGain, whineGain, driftSrc, nitroSrc, nitroFilt };
  }

  updateRaceEngine({ rpmRatio = 0.15, throttle = 0, driftIntensity = 0, nitro = false, paused = false }) {
    if (!this.ctx || !this.engineNodes) return;
    const now = this.ctx.currentTime;
    const n = this.engineNodes;
    if (paused) {
      n.engGain.gain.setTargetAtTime(0, now, 0.05);
      this.driftGain.gain.setTargetAtTime(0, now, 0.04);
      this.nitroGain.gain.setTargetAtTime(0, now, 0.04);
      return;
    }

    const r = Math.max(0.08, Math.min(1.08, rpmRatio));
    let baseF = 44 + r * 145;
    if (this.engineProfile === 'v8_muscle') {
      baseF = 38 + r * 112;
      n.osc2.frequency.setTargetAtTime(baseF * 1.015, now, 0.03);
      n.sub.frequency.setTargetAtTime(baseF * 0.5, now, 0.03);
      n.filt.frequency.setTargetAtTime(280 + r * 950 + throttle * 320, now, 0.04);
      n.whine.frequency.setTargetAtTime(420 + r * 1500, now, 0.04);
      n.whineGain.gain.setTargetAtTime(0.015 + r * throttle * 0.032, now, 0.04);
    } else if (this.engineProfile === 'jdm_turbo') {
      baseF = 62 + r * 195;
      n.osc2.frequency.setTargetAtTime(baseF * 1.505, now, 0.025);
      n.sub.frequency.setTargetAtTime(baseF * 0.5, now, 0.025);
      n.filt.frequency.setTargetAtTime(360 + r * 1450, now, 0.03);
      n.whine.frequency.setTargetAtTime(900 + r * 2400, now, 0.04);
      n.whineGain.gain.setTargetAtTime(throttle * r * 0.045, now, 0.04);
    } else if (this.engineProfile === 'italian_exotic') {
      baseF = 78 + r * 265;
      n.osc2.frequency.setTargetAtTime(baseF * 1.498, now, 0.02);
      n.sub.frequency.setTargetAtTime(baseF * 2.01, now, 0.02);
      n.filt.frequency.setTargetAtTime(520 + r * 2100, now, 0.03);
      n.whineGain.gain.setTargetAtTime(0, now, 0.05);
    } else {
      baseF = 50 + r * 155;
      n.osc2.frequency.setTargetAtTime(baseF * 1.008, now, 0.025);
      n.sub.frequency.setTargetAtTime(baseF * 0.5, now, 0.025);
      n.filt.frequency.setTargetAtTime(340 + r * 1250, now, 0.035);
      n.whine.frequency.setTargetAtTime(680 + r * 1700, now, 0.04);
      n.whineGain.gain.setTargetAtTime(throttle * r * 0.02, now, 0.04);
    }

    n.osc1.frequency.setTargetAtTime(baseF, now, 0.025);
    const vol = (0.09 + throttle * 0.09 + r * 0.07 + (nitro ? 0.05 : 0)) * (this.engineProfile === 'italian_exotic' ? 0.85 : 1);
    n.engGain.gain.setTargetAtTime(vol, now, 0.03);

    this.driftGain.gain.setTargetAtTime(Math.min(0.22, driftIntensity * 0.2), now, 0.04);
    this.nitroGain.gain.setTargetAtTime(nitro ? 0.26 : 0, now, 0.04);
    if (nitro) n.nitroFilt.frequency.setTargetAtTime(320 + r * 580, now, 0.05);
  }

  stopRaceEngine() {
    this.raceAudioActive = false;
    this.racePaused = false;
    this._syncMenuThemeGain();
    if (!this.engineNodes) return;
    try {
      const { osc1, osc2, sub, whine, driftSrc, nitroSrc } = this.engineNodes;
      [osc1, osc2, sub, whine, driftSrc, nitroSrc].forEach((node) => {
        try { node.stop(); } catch {}
      });
    } catch {}
    this.engineNodes = null;
    this.driftGain = null;
    this.nitroGain = null;
  }

  playShiftPop() {
    const ctx = this.ctx;
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filt = ctx.createBiquadFilter();
    filt.type = 'lowpass';
    filt.frequency.value = this.engineProfile === 'jdm_turbo' ? 2100 : 620;
    const g = ctx.createGain();
    g.gain.setValueAtTime(this.engineProfile === 'jdm_turbo' ? 0.16 : 0.2, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    src.connect(filt).connect(g).connect(this.sfxGain);
    src.start(now);
    src.stop(now + 0.12);
  }

  playCollision(strength = 0.6) {
    const ctx = this.ctx;
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    if (now - this.lastCollisionAt < 0.18) return;
    this.lastCollisionAt = now;
    const s = Math.min(1, Math.max(0.2, strength));
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(110, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.18);
    g.gain.setValueAtTime(0.32 * s, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    osc.connect(g).connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.24);

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filt = ctx.createBiquadFilter();
    filt.type = 'bandpass';
    filt.frequency.value = 950;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.18 * s, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    src.connect(filt).connect(ng).connect(this.sfxGain);
    src.start(now);
    src.stop(now + 0.17);
  }

  playCountdownBeep(go = false) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'square';
    osc.frequency.value = go ? 880 : 440;
    g.gain.setValueAtTime(0.15, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + (go ? 0.36 : 0.16));
    const filt = ctx.createBiquadFilter();
    filt.type = 'lowpass';
    filt.frequency.value = 2200;
    osc.connect(filt).connect(g).connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + (go ? 0.38 : 0.18));
  }

  playGarageRev(audioProfile = 'v8_muscle') {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const filt = ctx.createBiquadFilter();
    const g = ctx.createGain();

    const base = audioProfile === 'v8_muscle' ? 48 : audioProfile === 'italian_exotic' ? 92 : audioProfile === 'jdm_turbo' ? 74 : 58;
    const peak = audioProfile === 'italian_exotic' ? 360 : audioProfile === 'jdm_turbo' ? 250 : 175;
    osc1.type = 'sawtooth';
    osc2.type = audioProfile === 'italian_exotic' ? 'square' : 'triangle';

    osc1.frequency.setValueAtTime(base, now);
    osc1.frequency.exponentialRampToValueAtTime(peak, now + 0.42);
    osc1.frequency.exponentialRampToValueAtTime(base * 1.15, now + 0.92);

    osc2.frequency.setValueAtTime(base * (audioProfile === 'italian_exotic' ? 1.5 : 1.015), now);
    osc2.frequency.exponentialRampToValueAtTime(peak * (audioProfile === 'italian_exotic' ? 1.5 : 1.015), now + 0.42);
    osc2.frequency.exponentialRampToValueAtTime(base * 1.2, now + 0.92);

    filt.type = 'lowpass';
    filt.frequency.setValueAtTime(420, now);
    filt.frequency.exponentialRampToValueAtTime(audioProfile === 'italian_exotic' ? 2600 : 1400, now + 0.4);
    filt.frequency.exponentialRampToValueAtTime(320, now + 0.95);

    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.18, now + 0.12);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.98);

    osc1.connect(filt);
    osc2.connect(filt);
    filt.connect(g).connect(this.sfxGain);
    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + 1.0);
    osc2.stop(now + 1.0);
  }

  playUIClick() {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(620, now);
    osc.frequency.exponentialRampToValueAtTime(340, now + 0.04);
    g.gain.setValueAtTime(0.07, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
    osc.connect(g).connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.05);
  }

  playUpgradeChime() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      const t0 = now + idx * 0.055;
      osc.frequency.value = f;
      g.gain.setValueAtTime(0.11, t0);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.22);
      osc.connect(g).connect(this.sfxGain);
      osc.start(t0);
      osc.stop(t0 + 0.24);
    });
  }

  playVictoryFanfare() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (this.victoryBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.victoryBuffer;
      const g = ctx.createGain();
      g.gain.value = 0.55;
      src.connect(g).connect(this.sfxGain);
      src.start();
    } else {
      this.playUpgradeChime();
    }
  }
}

export const audioEngine = new AudioEngine();
