import * as THREE from 'three';
import { buildCarMesh } from '../cars/carBuilder.js';
import { computeCarStats } from '../cars/carCatalog.js';
import { buildTrack } from '../tracks/trackBuilder.js';
import { audioEngine } from '../audio/audioEngine.js';
import { getRivalPool } from '../state/gameState.js';

const CAMERA_MODES = ['PERSECUCIÓN', 'ACCIÓN', 'CAPÓ', 'CINEMÁTICA'];

export class RaceEngine {
  constructor(callbacks = {}) {
    this.cb = callbacks;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(64, window.innerWidth / window.innerHeight, 0.25, 2200);

    this.track = null;
    this.trackDef = null;
    this.carDef = null;
    this.carConfig = null;
    this.stats = null;

    this.player = null;
    this.aiCars = [];
    this.allCars = [];

    this.keys = {};
    this.touchInput = { left: false, right: false, gas: false, brake: false, drift: false, nitro: false };

    this.camMode = 0;
    this.paused = false;
    this.finished = false;
    this.countdown = 3.2;
    this.lastCountInt = 4;
    this.raceTime = 0;
    this.lapStartTime = 0;
    this.bestLap = null;
    this.laps = 3;
    this.mode = 'race';
    this.difficulty = 'pro';

    this.driftSession = 0;
    this.driftTotal = 0;
    this.driftTimer = 0;
    this.topSpeedHit = 0;

    this.camPos = new THREE.Vector3();
    this.camTarget = new THREE.Vector3();
    this.camFov = 64;
    this.shake = 0;

    this.runtimeSettings = {
      fov: 64,
      drawDistance: 1400,
      shaderQuality: 'pbr',
      sceneryDensity: 'medium',
      particles: 'low',
      speedLines: true,
      cameraShake: true,
      speedUnit: 'kmh',
      showMinimap: true,
      defaultCamera: 0,
      steerSensitivity: 1.0,
    };

    // Lightweight particle pools (smoke + sparks)
    this.particles = [];
    this.particleGroup = new THREE.Group();
    this.scene.add(this.particleGroup);

    this._bindKeys();
  }

  applySettings(settings = {}) {
    this.runtimeSettings = { ...this.runtimeSettings, ...settings };
    const farDist = Math.max(400, Number(this.runtimeSettings.drawDistance) || 1400);
    this.camera.far = farDist;
    this.camera.updateProjectionMatrix();
    if (this.track && this.track.setSkyRadius) {
      this.track.setSkyRadius(farDist);
    }
    if (this.scene.fog && this.trackDef) {
      const baseFog = this.trackDef.theme.fogDensity || 0.0009;
      const boost = farDist <= 500 ? 2.4 : farDist <= 700 ? 1.65 : 1.0;
      this.scene.fog.density = baseFog * boost;
    }
  }

  _bindKeys() {
    this.onKeyDown = (e) => {
      const k = e.code;
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(k)) {
        if (!this.paused && this.player) e.preventDefault();
      }
      this.keys[k] = true;
      if (!e.repeat && this.player && !this.finished) {
        if (k === 'KeyC') this.cycleCamera();
        if (k === 'KeyR' && !this.paused && this.countdown <= 0) this.recoverPlayer();
        if (k === 'Escape' && this.cb.onTogglePause) this.cb.onTogglePause();
        if (k === 'KeyM' && this.cb.onNextRadio) this.cb.onNextRadio();
      }
    };
    this.onKeyUp = (e) => {
      this.keys[e.code] = false;
    };
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
  }

  setTouchInput(key, active) {
    this.touchInput[key] = active;
  }

  cycleCamera() {
    this.camMode = (this.camMode + 1) % CAMERA_MODES.length;
    if (this.cb.onCameraChange) this.cb.onCameraChange(CAMERA_MODES[this.camMode]);
  }

  getCameraModeName() {
    return CAMERA_MODES[this.camMode];
  }

  setPaused(flag) {
    this.paused = flag;
    if (flag) {
      audioEngine.updateRaceEngine({ paused: true });
    }
  }

  resize(width, height) {
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
  }

  setupRace({ carDef, carConfig, trackDef, laps = 3, difficulty = 'pro', mode = 'race', settings = null }) {
    this.dispose();
    if (settings) this.runtimeSettings = { ...this.runtimeSettings, ...settings };
    const rs = this.runtimeSettings;
    const fastShaders = rs.shaderQuality === 'fast';

    this.carDef = carDef;
    this.carConfig = carConfig;
    this.trackDef = trackDef;
    this.stats = computeCarStats(carDef, carConfig);
    this.laps = laps;
    this.difficulty = difficulty;
    this.mode = mode;
    this.camMode = Math.max(0, Math.min(CAMERA_MODES.length - 1, Number(rs.defaultCamera) || 0));

    this.paused = false;
    this.finished = false;
    this.countdown = 3.2;
    this.lastCountInt = 4;
    this.raceTime = 0;
    this.lapStartTime = 0;
    this.bestLap = null;
    this.driftSession = 0;
    this.driftTotal = 0;
    this.driftTimer = 0;
    this.topSpeedHit = 0;
    this.shake = 0;

    // Scene atmosphere matching track theme & draw distance
    const th = trackDef.theme;
    const farDist = Math.max(400, Number(rs.drawDistance) || 1400);
    const fogBoost = farDist <= 500 ? 2.4 : farDist <= 700 ? 1.65 : 1.0;
    this.camera.far = farDist;
    this.camFov = Number(rs.fov) || 64;
    this.camera.fov = this.camFov;
    this.camera.updateProjectionMatrix();

    this.scene.background = new THREE.Color(th.fogColor);
    this.scene.fog = new THREE.FogExp2(th.fogColor, th.fogDensity * fogBoost);

    // Lighting rig
    this.scene.add(new THREE.AmbientLight('#ffffff', fastShaders ? Math.min(1.0, th.ambient + 0.25) : th.ambient));
    this.scene.add(new THREE.HemisphereLight(th.hemiSky, th.hemiGround, th.night ? 0.65 : 1.0));
    const sun = new THREE.DirectionalLight(th.sunColor, th.sunIntensity);
    sun.position.set(160, 220, 120);
    this.scene.add(sun);

    // Build Track with performance settings
    this.track = buildTrack(trackDef, rs);
    this.scene.add(this.track.group);

    // Create particle pool group
    this.particleGroup = new THREE.Group();
    this.scene.add(this.particleGroup);
    this.particles = [];

    // Spawn Player car on grid
    const playerStartS = this.track.totalLength - 14;
    const pFrame = this.track.getFrameAtS(playerStartS);
    const playerMesh = buildCarMesh(carDef, carConfig, { fastShaders });
    const pPos = pFrame.sample.pos.clone().addScaledVector(pFrame.sample.right, mode === 'timetrial' ? 0 : -3.4);
    const startYaw = Math.atan2(pFrame.sample.tangent.x, pFrame.sample.tangent.z);
    playerMesh.group.position.copy(pPos);
    playerMesh.group.rotation.y = startYaw;
    this.scene.add(playerMesh.group);

    this.player = {
      isPlayer: true,
      name: carDef.name,
      carDef,
      mesh: playerMesh,
      pos: pPos.clone(),
      yaw: startYaw,
      headingYaw: startYaw,
      vel: new THREE.Vector3(),
      speed: 0,
      steerAngle: 0,
      rpm: 1400,
      gear: 1,
      nitro: this.stats.physicsParams.nitroCapacity,
      nitroActive: false,
      drifting: false,
      braking: false,
      wrongWay: false,
      trackIdx: pFrame.idx,
      s: playerStartS,
      lap: 1,
      maxCheckpoint: 0,
      progress: -14,
      finishTime: null,
    };

    // Spawn 5 AI Opponents (in 'race' mode)
    this.aiCars = [];
    if (mode === 'race') {
      const rivals = getRivalPool(carDef.id, 5);
      const diffBase = difficulty === 'rookie' ? 0.78 : difficulty === 'legend' ? 0.99 : 0.89;
      rivals.forEach((rDef, i) => {
        const slot = i + 1;
        const gridS = this.track.totalLength - 14 - Math.floor(slot / 2) * 11 - (slot % 2) * 5;
        const lat = slot % 2 === 1 ? 3.4 : -3.4;
        const fr = this.track.getFrameAtS(gridS);
        const rMesh = buildCarMesh(rDef, rDef.defaults, { fastShaders });
        const rp = fr.sample.pos.clone().addScaledVector(fr.sample.right, lat);
        const ryaw = Math.atan2(fr.sample.tangent.x, fr.sample.tangent.z);
        rMesh.group.position.copy(rp);
        rMesh.group.rotation.y = ryaw;
        this.scene.add(rMesh.group);

        const rStats = computeCarStats(rDef, { upgrades: { engine: 2, turbo: 2, transmission: 2, handling: 2, brakes: 2, nitro: 2 } });
        this.aiCars.push({
          isPlayer: false,
          name: rDef.name,
          carDef: rDef,
          mesh: rMesh,
          pos: rp.clone(),
          yaw: ryaw,
          speed: 0,
          targetLane: lat,
          laneTimer: 2 + Math.random() * 4,
          pace: diffBase + (Math.random() - 0.5) * 0.12 + (4 - i) * 0.015,
          maxSpeed: rStats.physicsParams.maxSpeed,
          nitroActive: false,
          nitroTimer: 0,
          trackIdx: fr.idx,
          s: gridS,
          lap: 1,
          maxCheckpoint: 0,
          progress: gridS - this.track.totalLength,
          finishTime: null,
        });
      });
    }

    this.allCars = [this.player, ...this.aiCars];

    // Position initial flyby camera
    const backPos = pPos.clone().addScaledVector(pFrame.sample.tangent, -12);
    backPos.y += 4.5;
    this.camPos.copy(backPos);
    this.camTarget.copy(pPos).add(new THREE.Vector3(0, 1.2, 0));
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camTarget);

    audioEngine.startRaceEngine(carDef.audioProfile);
  }

  recoverPlayer() {
    if (!this.player || !this.track) return;
    const smp = this.track.samples[this.player.trackIdx];
    this.player.pos.copy(smp.pos);
    this.player.yaw = Math.atan2(smp.tangent.x, smp.tangent.z);
    this.player.vel.multiplyScalar(0.25);
    this.player.speed *= 0.25;
  }

  _spawnParticle(pos, color, size = 0.55, life = 0.45, vel = null) {
    const mode = this.runtimeSettings.particles || 'low';
    const maxP = mode === 'off' ? 0 : mode === 'low' ? 24 : 90;
    if (maxP === 0 || this.particles.length >= maxP) return;
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.72, depthWrite: false });
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(size, 6, 5), mat);
    mesh.position.copy(pos);
    this.particleGroup.add(mesh);
    this.particles.push({
      mesh,
      vel: vel || new THREE.Vector3((Math.random() - 0.5) * 3, 1.8 + Math.random() * 2, (Math.random() - 0.5) * 3),
      life,
      maxLife: life,
    });
  }

  _updateParticles(dt) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particleGroup.remove(p.mesh);
        p.mesh.geometry.dispose();
        p.mesh.material.dispose();
        this.particles.splice(i, 1);
        continue;
      }
      p.mesh.position.addScaledVector(p.vel, dt);
      p.mesh.scale.setScalar(1 + (1 - p.life / p.maxLife) * 1.6);
      p.mesh.material.opacity = (p.life / p.maxLife) * 0.65;
    }
  }

  _updateProgress(car, prevS, totalLen) {
    const wrappedS = car.s;
    const cp = Math.floor((wrappedS / totalLen) * 8);
    if (cp > car.maxCheckpoint && cp <= car.maxCheckpoint + 2) {
      car.maxCheckpoint = cp;
    }

    // Crossing Start/Finish forward
    if (prevS > totalLen * 0.75 && wrappedS < totalLen * 0.25 && car.maxCheckpoint >= 5) {
      car.lap += 1;
      car.maxCheckpoint = 0;

      if (car.isPlayer && !this.finished) {
        const lapTime = this.raceTime - this.lapStartTime;
        this.lapStartTime = this.raceTime;
        if (lapTime > 8 && (!this.bestLap || lapTime < this.bestLap)) {
          this.bestLap = lapTime;
        }
        if (car.lap > this.laps) {
          car.finishTime = this.raceTime;
          this._finishRace();
        } else if (car.lap === this.laps) {
          if (this.cb.onToast) this.cb.onToast('¡ÚLTIMA VUELTA!');
          audioEngine.playCountdownBeep(true);
        } else {
          if (this.cb.onToast) this.cb.onToast(`VUELTA ${car.lap} / ${this.laps}`);
        }
      } else if (!car.isPlayer && car.lap > this.laps && !car.finishTime) {
        car.finishTime = this.raceTime;
      }
    }

    // Continuous progress score for live ranking
    let relS = wrappedS;
    if (car.lap === 1 && car.maxCheckpoint === 0 && relS > totalLen * 0.7) {
      relS -= totalLen;
    }
    car.progress = (car.lap - 1) * totalLen + relS;
  }

  _finishRace() {
    this.finished = true;
    const standings = this.getStandings();
    const pos = standings.findIndex((c) => c.isPlayer) + 1;
    audioEngine.playVictoryFanfare();
    if (this.cb.onFinish) {
      this.cb.onFinish({
        position: pos,
        totalCars: standings.length,
        raceTime: this.raceTime,
        bestLap: this.bestLap,
        driftTotal: Math.round(this.driftTotal),
        topSpeedKmh: Math.round(this.topSpeedHit),
        standings: standings.map((c, idx) => ({
          pos: idx + 1,
          name: c.name,
          isPlayer: c.isPlayer,
          time: c.finishTime || this.raceTime + (idx + 1) * 1.4,
        })),
      });
    }
  }

  getStandings() {
    return [...this.allCars].sort((a, b) => {
      if (a.finishTime && b.finishTime) return a.finishTime - b.finishTime;
      if (a.finishTime) return -1;
      if (b.finishTime) return 1;
      return b.progress - a.progress;
    });
  }

  _updatePlayer(dt) {
    const p = this.player;
    const phys = this.stats.physicsParams;
    const totalLen = this.track.totalLength;

    const accelIn = this.keys.KeyW || this.keys.ArrowUp || this.touchInput.gas ? 1 : 0;
    const brakeIn = this.keys.KeyS || this.keys.ArrowDown || this.touchInput.brake ? 1 : 0;
    const leftIn = this.keys.KeyA || this.keys.ArrowLeft || this.touchInput.left ? 1 : 0;
    const rightIn = this.keys.KeyD || this.keys.ArrowRight || this.touchInput.right ? 1 : 0;
    const driftIn = !!(this.keys.Space || this.touchInput.drift);
    const nitroIn = !!(this.keys.ShiftLeft || this.keys.ShiftRight || this.keys.KeyN || this.touchInput.nitro);

    const canDrive = this.countdown <= 0 && !this.finished;
    const throttle = canDrive ? accelIn : 0;
    const brake = canDrive ? brakeIn : 0;
    const sens = Number(this.runtimeSettings.steerSensitivity) || 1.0;
    const steerInput = canDrive ? (leftIn - rightIn) * sens : 0;

    // Nitro logic
    const wantsNitro = canDrive && nitroIn && p.nitro > 4 && (throttle > 0 || p.speed > 8);
    p.nitroActive = wantsNitro;
    if (p.nitroActive) {
      p.nitro = Math.max(0, p.nitro - phys.nitroDrain * dt);
      if (this.runtimeSettings.cameraShake !== false) {
        this.shake = Math.min(0.28, this.shake + dt * 1.5);
      } else {
        this.shake = 0;
      }
    } else {
      p.nitro = Math.min(phys.nitroCapacity, p.nitro + phys.nitroRechargePassive * dt);
      this.shake = Math.max(0, this.shake - dt * 2.2);
    }

    const forward = new THREE.Vector3(Math.sin(p.yaw), 0, Math.cos(p.yaw));
    const rightVec = new THREE.Vector3(Math.cos(p.yaw), 0, -Math.sin(p.yaw));

    let vFwd = p.vel.dot(forward);
    let vLat = p.vel.dot(rightVec);

    // Steering response
    const speedFactor = Math.min(1, Math.abs(vFwd) / 14);
    const highSpeedDamp = 1 - Math.min(0.42, Math.abs(vFwd) / 160);
    const driftMult = driftIn && vFwd > 14 ? 1.48 : 1.0;
    const dirSign = vFwd >= -1 ? 1 : -1;
    p.yaw += steerInput * phys.turnRate * driftMult * speedFactor * highSpeedDamp * dirSign * dt;
    p.steerAngle += (steerInput * 0.42 - p.steerAngle) * Math.min(1, dt * 10);

    // Recompute basis after yaw update
    const fwdNew = new THREE.Vector3(Math.sin(p.yaw), 0, Math.cos(p.yaw));
    const rightNew = new THREE.Vector3(Math.cos(p.yaw), 0, -Math.sin(p.yaw));

    const maxSpd = phys.maxSpeed * (p.nitroActive ? phys.nitroBoostMult : 1.0);
    if (throttle > 0) {
      const boostAccel = p.nitroActive ? 1.72 : 1.0;
      const curve = Math.max(0.25, 1 - (Math.max(0, vFwd) / maxSpd) * 0.78);
      vFwd += phys.accel * boostAccel * curve * dt;
    } else if (brake > 0) {
      if (vFwd > 1.5) vFwd -= phys.braking * dt;
      else vFwd = Math.max(-22, vFwd - phys.accel * 0.55 * dt);
    } else {
      vFwd *= Math.pow(0.55, dt);
    }

    // Clamp top speed softly
    if (vFwd > maxSpd) vFwd += (maxSpd - vFwd) * Math.min(1, dt * 3.5);

    // Lateral grip vs Drift slip
    const isDrifting = driftIn && Math.abs(vFwd) > 16 && (Math.abs(steerInput) > 0 || Math.abs(vLat) > 3.5);
    p.drifting = isDrifting;
    const latGrip = isDrifting ? phys.driftGrip : phys.grip;
    vLat *= Math.exp(-latGrip * dt);

    // Reassemble velocity
    p.vel.copy(fwdNew).multiplyScalar(vFwd).addScaledVector(rightNew, vLat);
    p.pos.addScaledVector(p.vel, dt);
    p.speed = vFwd;
    p.braking = brake > 0 && vFwd > 2;

    // Track spline projection, elevation follow & wall deflection
    const prevS = p.s;
    const proj = this.track.projectPoint(p.pos, p.trackIdx);
    p.trackIdx = proj.idx;
    p.s = proj.sample.s;

    const maxLat = this.track.halfWidth - 1.35;
    if (Math.abs(proj.lateral) > maxLat) {
      const sign = Math.sign(proj.lateral);
      const excess = Math.abs(proj.lateral) - maxLat;
      p.pos.addScaledVector(proj.sample.right, -sign * excess);
      // Bounce lateral velocity softly inward & trim speed slightly
      const latVel = p.vel.dot(proj.sample.right);
      if (latVel * sign > 0) {
        p.vel.addScaledVector(proj.sample.right, -latVel * 1.35);
        p.vel.multiplyScalar(0.86);
        audioEngine.playCollision(Math.min(1, Math.abs(latVel) / 14 + 0.25));
        this.shake = Math.min(0.42, this.shake + 0.16);
        this._spawnParticle(p.pos.clone().add(new THREE.Vector3(0, 0.7, 0)), '#ffbb33', 0.45, 0.28);
      }
    }

    // Lock height smoothly to road deck
    p.pos.y += (proj.sample.pos.y - p.pos.y) * Math.min(1, dt * 16);

    // Wrong way detection
    const dotTan = fwdNew.dot(proj.sample.tangent);
    p.wrongWay = canDrive && dotTan < -0.35 && Math.abs(vFwd) > 4;

    // Drift smoke + Nitro recharge + Score
    const driftSlip = Math.min(1, Math.abs(vLat) / 14);
    if (isDrifting || driftSlip > 0.45) {
      const pts = (160 + Math.abs(vFwd) * 4) * dt;
      this.driftSession += pts;
      this.driftTimer = 1.4;
      p.nitro = Math.min(phys.nitroCapacity, p.nitro + 12 * dt);
      if (Math.random() < 0.55) {
        const rearPos = p.pos.clone().addScaledVector(fwdNew, -1.7);
        rearPos.y += 0.22;
        this._spawnParticle(rearPos, '#cfd8e3', 0.65, 0.48);
      }
    } else if (this.driftTimer > 0) {
      this.driftTimer -= dt;
      if (this.driftTimer <= 0 && this.driftSession > 0) {
        this.driftTotal += this.driftSession;
        this.driftSession = 0;
      }
    }

    // Automatic 6-speed gearbox & RPM curve
    const kmh = Math.max(0, Math.abs(vFwd) * 3.6);
    if (kmh > this.topSpeedHit) this.topSpeedHit = kmh;
    const prevGear = p.gear;
    const speedRatio = Math.min(1.05, kmh / (this.stats.topSpeedKmh || 320));
    p.gear = Math.min(6, Math.max(1, Math.floor(speedRatio * 5.8) + 1));
    if (p.gear > prevGear && throttle > 0 && canDrive) {
      audioEngine.playShiftPop();
    }
    const gearMin = (p.gear - 1) / 6;
    const gearSpan = 1 / 6;
    const rpmNorm = canDrive
      ? Math.max(0.14, Math.min(1.04, (speedRatio - gearMin) / gearSpan * 0.85 + 0.18))
      : 0.16 + throttle * 0.6;
    p.rpm = Math.round(1100 + rpmNorm * 7700);

    // Apply mesh transform + pitch from track slope
    const pitch = Math.asin(Math.max(-0.3, Math.min(0.3, -proj.sample.tangent.y)));
    p.mesh.group.position.copy(p.pos);
    p.mesh.group.rotation.set(pitch, p.yaw, -steerInput * 0.032 * speedFactor);
    p.mesh.updateFX(dt, {
      speed: vFwd,
      steerAngle: p.steerAngle,
      braking: p.braking,
      nitro: p.nitroActive,
      revBurst: 0,
    });

    this._updateProgress(p, prevS, totalLen);

    audioEngine.updateRaceEngine({
      rpmRatio: rpmNorm,
      throttle: throttle || (p.nitroActive ? 1 : 0),
      driftIntensity: isDrifting ? Math.max(0.45, driftSlip) : driftSlip * 0.6,
      nitro: p.nitroActive,
      paused: this.paused,
    });
  }

  _updateAI(dt) {
    if (this.countdown > 0) return;
    const totalLen = this.track.totalLength;
    const playerProgress = this.player.progress;

    for (const ai of this.aiCars) {
      const prevS = ai.s;
      ai.laneTimer -= dt;
      if (ai.laneTimer <= 0) {
        ai.laneTimer = 2.5 + Math.random() * 4;
        ai.targetLane = (Math.random() - 0.5) * (this.track.halfWidth * 1.15);
      }

      // Mild rubber-banding keeps races exciting without feeling unfair
      const diffGap = playerProgress - ai.progress;
      let rb = 1.0;
      if (diffGap > 95) rb = 1.08;
      else if (diffGap < -140) rb = 0.90;

      // Corner braking lookahead
      const aheadFrame = this.track.getFrameAtS(ai.s + 38);
      const curveMag = Math.abs(aheadFrame.sample.curvature);
      const cornerFactor = Math.max(0.68, 1 - curveMag * 28);

      const straightBoost = curveMag < 0.002 && Math.random() < 0.004;
      if (straightBoost) ai.nitroTimer = 1.8;
      if (ai.nitroTimer > 0) ai.nitroTimer -= dt;
      ai.nitroActive = ai.nitroTimer > 0;

      const targetSpd = ai.maxSpeed * ai.pace * rb * cornerFactor * (ai.nitroActive ? 1.14 : 1.0);
      ai.speed += (targetSpd - ai.speed) * Math.min(1, dt * 1.65);

      const lookFrame = this.track.getFrameAtS(ai.s + 16);
      const targetPt = lookFrame.sample.pos.clone().addScaledVector(lookFrame.sample.right, ai.targetLane);
      const dx = targetPt.x - ai.pos.x;
      const dz = targetPt.z - ai.pos.z;
      const desiredYaw = Math.atan2(dx, dz);
      let dYaw = desiredYaw - ai.yaw;
      while (dYaw > Math.PI) dYaw -= Math.PI * 2;
      while (dYaw < -Math.PI) dYaw += Math.PI * 2;
      ai.yaw += dYaw * Math.min(1, dt * 5.2);

      ai.pos.x += Math.sin(ai.yaw) * ai.speed * dt;
      ai.pos.z += Math.cos(ai.yaw) * ai.speed * dt;

      const proj = this.track.projectPoint(ai.pos, ai.trackIdx);
      ai.trackIdx = proj.idx;
      ai.s = proj.sample.s;
      ai.pos.y = proj.sample.pos.y;

      const pitch = Math.asin(Math.max(-0.3, Math.min(0.3, -proj.sample.tangent.y)));
      ai.mesh.group.position.copy(ai.pos);
      ai.mesh.group.rotation.set(pitch, ai.yaw, 0);
      ai.mesh.updateFX(dt, {
        speed: ai.speed,
        steerAngle: Math.max(-0.3, Math.min(0.3, dYaw)),
        braking: targetSpd < ai.speed - 4,
        nitro: ai.nitroActive,
      });

      this._updateProgress(ai, prevS, totalLen);

      // Soft collision with player car
      const dist = ai.pos.distanceTo(this.player.pos);
      if (dist < 3.4 && dist > 0.01) {
        const push = new THREE.Vector3().subVectors(this.player.pos, ai.pos);
        push.y = 0;
        push.normalize();
        const overlap = 3.4 - dist;
        this.player.pos.addScaledVector(push, overlap * 0.65);
        ai.pos.addScaledVector(push, -overlap * 0.35);
        this.player.vel.addScaledVector(push, 4.5);
        audioEngine.playCollision(0.45);
        this._spawnParticle(
          this.player.pos.clone().lerp(ai.pos, 0.5).add(new THREE.Vector3(0, 0.8, 0)),
          '#ffaa22',
          0.42,
          0.25
        );
      }
    }
  }

  _updateCamera(dt) {
    const p = this.player;
    const fwd = new THREE.Vector3(Math.sin(p.yaw), 0, Math.cos(p.yaw));
    let desiredPos = new THREE.Vector3();
    let desiredTarget = new THREE.Vector3();
    const baseFov = Number(this.runtimeSettings.fov) || 64;
    const nitroExtra = this.runtimeSettings.speedLines !== false ? 14 : 7;
    let targetFov = p.nitroActive ? baseFov + nitroExtra : baseFov + Math.min(8, Math.abs(p.speed) * 0.09);

    if (this.countdown > 0.4) {
      // Sweeping pre-race flyby around player car on starting grid
      const t = this.countdown / 3.2;
      const ang = p.yaw + Math.PI + (t - 0.5) * 1.15;
      desiredPos.set(p.pos.x + Math.sin(ang) * 11, p.pos.y + 3.8, p.pos.z + Math.cos(ang) * 11);
      desiredTarget.copy(p.pos).add(new THREE.Vector3(0, 1.1, 0));
      targetFov = 58;
    } else if (this.camMode === 0) {
      // Dynamic Chase
      desiredPos.copy(p.pos).addScaledVector(fwd, -8.8);
      desiredPos.y += 3.55;
      desiredTarget.copy(p.pos).addScaledVector(fwd, 7.5);
      desiredTarget.y += 1.3;
    } else if (this.camMode === 1) {
      // Close Action Chase
      desiredPos.copy(p.pos).addScaledVector(fwd, -6.2);
      desiredPos.y += 2.35;
      desiredTarget.copy(p.pos).addScaledVector(fwd, 9.5);
      desiredTarget.y += 1.0;
    } else if (this.camMode === 2) {
      // Hood Cam
      desiredPos.copy(p.pos).addScaledVector(fwd, 0.75);
      desiredPos.y += 1.25;
      desiredTarget.copy(p.pos).addScaledVector(fwd, 22);
      desiredTarget.y += 1.05;
      this.camPos.copy(desiredPos);
      this.camTarget.copy(desiredTarget);
    } else {
      // Cinematic sweeping angle
      const s = Math.sin(this.raceTime * 0.42) * 3.8;
      const right = new THREE.Vector3(Math.cos(p.yaw), 0, -Math.sin(p.yaw));
      desiredPos.copy(p.pos).addScaledVector(fwd, -10.5).addScaledVector(right, s);
      desiredPos.y += 4.6;
      desiredTarget.copy(p.pos).addScaledVector(fwd, 5);
      desiredTarget.y += 1.2;
    }

    const lerp = this.camMode === 2 ? 1 : Math.min(1, dt * 8.2);
    this.camPos.lerp(desiredPos, lerp);
    this.camTarget.lerp(desiredTarget, lerp);

    this.camFov += (targetFov - this.camFov) * Math.min(1, dt * 6);
    if (Math.abs(this.camera.fov - this.camFov) > 0.05) {
      this.camera.fov = this.camFov;
      this.camera.updateProjectionMatrix();
    }

    const shakeAmt = this.runtimeSettings.cameraShake !== false ? this.shake : 0;
    const shX = (Math.random() - 0.5) * shakeAmt;
    const shY = (Math.random() - 0.5) * shakeAmt;
    this.camera.position.set(this.camPos.x + shX, this.camPos.y + shY, this.camPos.z);
    this.camera.lookAt(this.camTarget);
  }

  update(dt) {
    if (!this.player || !this.track || this.paused) return;

    // Countdown sequence
    if (this.countdown > 0) {
      this.countdown -= dt;
      const cInt = Math.ceil(this.countdown);
      if (cInt !== this.lastCountInt && cInt >= 0 && cInt <= 3) {
        this.lastCountInt = cInt;
        this.track.setCountdownLights(cInt);
        audioEngine.playCountdownBeep(cInt === 0);
        if (this.cb.onCountdown) this.cb.onCountdown(cInt);
      }
      if (this.countdown <= 0) {
        this.track.setCountdownLights(0);
        if (this.cb.onCountdown) this.cb.onCountdown(-1);
        setTimeout(() => {
          if (this.track) this.track.setCountdownLights(-1);
        }, 1200);
      }
    } else if (!this.finished) {
      this.raceTime += dt;
    }

    this._updatePlayer(dt);
    this._updateAI(dt);
    this._updateParticles(dt);
    this.track.update(dt, this.player.pos);
    this._updateCamera(dt);

    if (this.cb.onHudTick) {
      const standings = this.getStandings();
      const pos = standings.findIndex((c) => c.isPlayer) + 1;
      const phys = this.stats.physicsParams;
      this.cb.onHudTick({
        pos,
        totalCars: standings.length,
        lap: Math.min(this.laps, this.player.lap),
        totalLaps: this.laps,
        raceTime: this.raceTime,
        bestLap: this.bestLap,
        speedKmh: Math.round(Math.max(0, Math.abs(this.player.speed) * 3.6)),
        rpm: this.player.rpm,
        gear: this.player.gear,
        nitroRatio: this.player.nitro / phys.nitroCapacity,
        nitroActive: this.player.nitroActive,
        wrongWay: this.player.wrongWay,
        driftSession: Math.round(this.driftSession),
        speedUnit: this.runtimeSettings.speedUnit || 'kmh',
        showMinimap: this.runtimeSettings.showMinimap !== false,
        speedLines: this.runtimeSettings.speedLines !== false,
        track: this.track,
        cars: this.allCars,
      });
    }
  }

  dispose() {
    audioEngine.stopRaceEngine();
    if (this.track) {
      this.track.dispose();
      this.track = null;
    }
    for (const c of this.allCars) {
      c.mesh.dispose();
    }
    this.allCars = [];
    this.aiCars = [];
    this.player = null;
    while (this.scene.children.length > 0) {
      this.scene.remove(this.scene.children[0]);
    }
  }
}
