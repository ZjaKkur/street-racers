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
    this.countdownClearTimer = null;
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
    this.collisionCooldown = 0;
    this.recoverCooldown = 0;

    this.camPos = new THREE.Vector3();
    this.camTarget = new THREE.Vector3();
    this.camFov = 64;
    this.shake = 0;

    // Reusable scratch vectors to reduce per-frame GC pressure on ThinkPad T420
    this._vFwd = new THREE.Vector3();
    this._vRight = new THREE.Vector3();
    this._vDesiredPos = new THREE.Vector3();
    this._vDesiredTarget = new THREE.Vector3();
    this._vPush = new THREE.Vector3();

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

    // Zero-allocation recycled particle pool (smoke + sparks)
    this.sharedParticleGeom = new THREE.SphereGeometry(1, 6, 5);
    this.particles = [];
    this.particlePool = [];
    this.particleGroup = new THREE.Group();
    this.scene.add(this.particleGroup);

    this._bindKeys();
  }

  clearInputs() {
    this.keys = {};
    for (const k of Object.keys(this.touchInput)) {
      this.touchInput[k] = false;
    }
  }

  _rebuildActiveCars(fastShaders) {
    if (!this.player) return;
    const swapCarMesh = (carObj, def, cfg) => {
      const pos = carObj.mesh.group.position.clone();
      const rot = carObj.mesh.group.rotation.clone();
      this.scene.remove(carObj.mesh.group);
      carObj.mesh.dispose();
      const nextMesh = buildCarMesh(def, cfg, { fastShaders });
      nextMesh.group.position.copy(pos);
      nextMesh.group.rotation.copy(rot);
      this.scene.add(nextMesh.group);
      carObj.mesh = nextMesh;
    };
    swapCarMesh(this.player, this.carDef, this.carConfig);
    for (const ai of this.aiCars) {
      swapCarMesh(ai, ai.carDef, ai.carDef.defaults);
    }
  }

  applySettings(settings = {}) {
    const prevShader = this.runtimeSettings.shaderQuality;
    this.runtimeSettings = { ...this.runtimeSettings, ...settings };
    const farDist = Math.max(400, Number(this.runtimeSettings.drawDistance) || 1400);
    const nextFov = Number(this.runtimeSettings.fov) || 64;
    this.camera.far = farDist;
    if (this.paused || !this.player) {
      this.camFov = nextFov;
      this.camera.fov = nextFov;
    }
    this.camera.updateProjectionMatrix();
    if (this.track) {
      if (this.track.setSkyRadius) this.track.setSkyRadius(farDist);
      if (this.track.setParticlesMode) this.track.setParticlesMode(this.runtimeSettings.particles || 'low');
    }
    if (this.scene.fog && this.trackDef) {
      const baseFog = this.trackDef.theme.fogDensity || 0.0009;
      const boost = farDist <= 500 ? 2.4 : farDist <= 700 ? 1.65 : 1.0;
      this.scene.fog.density = baseFog * boost;
    }
    if (this.player && prevShader !== this.runtimeSettings.shaderQuality) {
      this._rebuildActiveCars(this.runtimeSettings.shaderQuality === 'fast');
    }
  }

  _bindKeys() {
    this.onKeyDown = (e) => {
      const k = e.code;
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(k)) {
        if (!this.paused && this.player) e.preventDefault();
      }
      this.keys[k] = true;
      if (!e.repeat && this.player && !this.finished && !this.paused) {
        if (k === 'KeyC') this.cycleCamera();
        if (k === 'KeyR' && this.countdown <= 0) this.recoverPlayer();
        if (k === 'KeyM' && this.cb.onNextRadio) this.cb.onNextRadio();
      }
    };
    this.onKeyUp = (e) => {
      this.keys[e.code] = false;
    };
    this.onBlur = () => this.clearInputs();
    this.onVisChange = () => {
      if (document.hidden) this.clearInputs();
    };
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    document.addEventListener('visibilitychange', this.onVisChange);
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
      this.clearInputs();
    }
    audioEngine.setRacePaused(flag);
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
    this.clearInputs();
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
    this.collisionCooldown = 0;
    this.recoverCooldown = 0;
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

    // Re-attach recycled particle pool group
    this.scene.add(this.particleGroup);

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
      gearLabel: 'N',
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
    if (!this.player || !this.track || this.recoverCooldown > 0) return;
    this.recoverCooldown = 1.0;
    const smp = this.track.samples[this.player.trackIdx];
    this.player.pos.copy(smp.pos);
    this.player.yaw = Math.atan2(smp.tangent.x, smp.tangent.z);
    const fwdSpeed = Math.max(0, this.player.speed * 0.25);
    this.player.vel.copy(smp.tangent).multiplyScalar(fwdSpeed);
    this.player.speed = fwdSpeed;
    this.player.steerAngle = 0;
    this.player.wrongWay = false;
    if (this.cb.onToast) this.cb.onToast('VEHÍCULO RECUPERADO', 1200);
  }

  _acquireParticleMesh() {
    if (this.particlePool.length > 0) {
      const m = this.particlePool.pop();
      m.visible = true;
      return m;
    }
    const mat = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.72, depthWrite: false });
    const mesh = new THREE.Mesh(this.sharedParticleGeom, mat);
    this.particleGroup.add(mesh);
    return mesh;
  }

  _spawnParticle(pos, color, size = 0.55, life = 0.45, vel = null) {
    const mode = this.runtimeSettings.particles || 'low';
    const maxP = mode === 'off' ? 0 : mode === 'low' ? 24 : 90;
    if (maxP === 0 || this.particles.length >= maxP) return;
    const mesh = this._acquireParticleMesh();
    mesh.material.color.set(color);
    mesh.material.opacity = 0.72;
    mesh.position.copy(pos);
    mesh.scale.setScalar(size);
    this.particles.push({
      mesh,
      baseSize: size,
      vel: vel
        ? vel.clone()
        : new THREE.Vector3((Math.random() - 0.5) * 3, 1.8 + Math.random() * 2, (Math.random() - 0.5) * 3),
      life,
      maxLife: life,
    });
  }

  _clearActiveParticles() {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.mesh.visible = false;
      this.particlePool.push(p.mesh);
    }
    this.particles.length = 0;
  }

  _updateParticles(dt) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        p.mesh.visible = false;
        this.particlePool.push(p.mesh);
        this.particles.splice(i, 1);
        continue;
      }
      p.mesh.position.addScaledVector(p.vel, dt);
      p.mesh.scale.setScalar(p.baseSize * (1 + (1 - p.life / p.maxLife) * 1.6));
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

    // Continuous progress score for live ranking (safe across all laps when sitting just behind finish line)
    let relS = wrappedS;
    if (car.maxCheckpoint === 0 && relS > totalLen * 0.7) {
      relS -= totalLen;
    }
    car.progress = (car.lap - 1) * totalLen + relS;
  }

  _finishRace() {
    this.finished = true;
    // Bank any active drift combo at the finish line
    if (this.driftSession > 0) {
      this.driftTotal += this.driftSession;
      this.driftSession = 0;
    }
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

    if (this.collisionCooldown > 0) this.collisionCooldown = Math.max(0, this.collisionCooldown - dt);
    if (this.recoverCooldown > 0) this.recoverCooldown = Math.max(0, this.recoverCooldown - dt);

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

    this._vFwd.set(Math.sin(p.yaw), 0, Math.cos(p.yaw));
    this._vRight.set(Math.cos(p.yaw), 0, -Math.sin(p.yaw));

    let vFwd = p.vel.dot(this._vFwd);
    let vLat = p.vel.dot(this._vRight);

    // Steering response
    const speedFactor = Math.min(1, Math.abs(vFwd) / 14);
    const highSpeedDamp = 1 - Math.min(0.42, Math.abs(vFwd) / 160);
    const driftMult = driftIn && vFwd > 14 ? 1.48 : 1.0;
    const dirSign = vFwd >= -1 ? 1 : -1;
    p.yaw += steerInput * phys.turnRate * driftMult * speedFactor * highSpeedDamp * dirSign * dt;
    p.steerAngle += (steerInput * 0.42 - p.steerAngle) * Math.min(1, dt * 10);

    // Recompute basis after yaw update
    this._vFwd.set(Math.sin(p.yaw), 0, Math.cos(p.yaw));
    this._vRight.set(Math.cos(p.yaw), 0, -Math.sin(p.yaw));

    const maxSpd = phys.maxSpeed * (p.nitroActive ? phys.nitroBoostMult : 1.0);
    if (throttle > 0) {
      const boostAccel = p.nitroActive ? 1.72 : 1.0;
      const curve = Math.max(0.25, 1 - (Math.max(0, vFwd) / maxSpd) * 0.78);
      vFwd += phys.accel * boostAccel * curve * dt;
    } else if (brake > 0) {
      if (vFwd > 1.5) vFwd -= phys.braking * dt;
      else vFwd = Math.max(-22, vFwd - phys.accel * 0.55 * dt);
    } else if (canDrive && driftIn && Math.abs(vFwd) > 1.5) {
      // Handbrake off-throttle slows rear wheels to initiate hairpin entry
      vFwd -= Math.sign(vFwd) * phys.braking * 0.55 * dt;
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
    p.vel.copy(this._vFwd).multiplyScalar(vFwd).addScaledVector(this._vRight, vLat);
    p.pos.addScaledVector(p.vel, dt);
    p.speed = vFwd;
    p.braking = (brake > 0 || (driftIn && throttle === 0)) && vFwd > 2;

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
        p.vel.multiplyScalar(0.88);
        if (this.collisionCooldown <= 0 && Math.abs(latVel) > 1.8) {
          this.collisionCooldown = 0.20;
          audioEngine.playCollision(Math.min(1, Math.abs(latVel) / 14 + 0.25));
          this.shake = Math.min(0.42, this.shake + 0.16);
          this._spawnParticle(
            this._vDesiredPos.set(p.pos.x, p.pos.y + 0.7, p.pos.z),
            '#ffbb33',
            0.45,
            0.28
          );
        }
      }
    }

    // Lock height smoothly to road deck
    p.pos.y += (proj.sample.pos.y - p.pos.y) * Math.min(1, dt * 16);

    // Wrong way detection
    const dotTan = this._vFwd.dot(proj.sample.tangent);
    p.wrongWay = canDrive && dotTan < -0.35 && Math.abs(vFwd) > 4;

    // Drift smoke + Nitro recharge + Score
    const driftSlip = Math.min(1, Math.abs(vLat) / 14);
    if (canDrive && (isDrifting || driftSlip > 0.45)) {
      const pts = (160 + Math.abs(vFwd) * 4) * dt;
      this.driftSession += pts;
      this.driftTimer = 1.4;
      p.nitro = Math.min(phys.nitroCapacity, p.nitro + 12 * dt);
      if (Math.random() < 0.55) {
        this._vDesiredPos.copy(p.pos).addScaledVector(this._vFwd, -1.7);
        this._vDesiredPos.y += 0.22;
        this._spawnParticle(this._vDesiredPos, '#cfd8e3', 0.65, 0.48);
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
    if (this.countdown > 0) {
      p.gearLabel = 'N';
    } else if (vFwd < -1.0) {
      p.gearLabel = 'R';
    } else {
      p.gearLabel = `M${p.gear}`;
    }
    if (p.gear > prevGear && throttle > 0 && canDrive && vFwd > 0) {
      audioEngine.playShiftPop();
    }
    const gearMin = (p.gear - 1) / 6;
    const gearSpan = 1 / 6;
    const rpmNorm = canDrive
      ? Math.max(0.14, Math.min(1.04, ((speedRatio - gearMin) / gearSpan) * 0.85 + 0.18))
      : 0.16 + accelIn * 0.6;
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
      revBurst: this.countdown > 0 ? accelIn * 0.55 : 0,
    });

    this._updateProgress(p, prevS, totalLen);

    audioEngine.updateRaceEngine({
      rpmRatio: rpmNorm,
      throttle: (canDrive ? throttle : accelIn * 0.65) || (p.nitroActive ? 1 : 0),
      driftIntensity: isDrifting ? Math.max(0.45, driftSlip) : driftSlip * 0.6,
      nitro: p.nitroActive,
      paused: this.paused,
    });
  }

  _updateAI(dt) {
    if (this.countdown > 0) return;
    const totalLen = this.track.totalLength;
    const playerProgress = this.player.progress;
    const maxAiLane = Math.max(2.5, this.track.halfWidth - 2.2);
    const maxAiWall = this.track.halfWidth - 1.5;

    for (const ai of this.aiCars) {
      const prevS = ai.s;
      ai.laneTimer -= dt;
      if (ai.laneTimer <= 0) {
        ai.laneTimer = 2.5 + Math.random() * 4;
        ai.targetLane = (Math.random() - 0.5) * 2 * maxAiLane * 0.82;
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
      this._vDesiredTarget.copy(lookFrame.sample.pos).addScaledVector(lookFrame.sample.right, ai.targetLane);
      const dx = this._vDesiredTarget.x - ai.pos.x;
      const dz = this._vDesiredTarget.z - ai.pos.z;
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
      if (Math.abs(proj.lateral) > maxAiWall) {
        const sign = Math.sign(proj.lateral);
        ai.pos.addScaledVector(proj.sample.right, -sign * (Math.abs(proj.lateral) - maxAiWall));
        ai.targetLane = Math.max(-maxAiLane, Math.min(maxAiLane, -sign * maxAiLane * 0.45));
      }
      ai.pos.y = proj.sample.pos.y;

      this._updateProgress(ai, prevS, totalLen);
      ai._lastDYaw = dYaw;
      ai._lastTargetSpd = targetSpd;
      ai._lastSlopeY = proj.sample.tangent.y;
    }

    // AI-vs-AI soft separation so rival cars don't stack inside one another
    for (let i = 0; i < this.aiCars.length; i++) {
      const a = this.aiCars[i];
      for (let j = i + 1; j < this.aiCars.length; j++) {
        const b = this.aiCars[j];
        const dx = a.pos.x - b.pos.x;
        const dz = a.pos.z - b.pos.z;
        const dSq = dx * dx + dz * dz;
        if (dSq < 10.24 && dSq > 0.0001) {
          const dist = Math.sqrt(dSq);
          const overlap = (3.2 - dist) * 0.5;
          const nx = dx / dist;
          const nz = dz / dist;
          a.pos.x += nx * overlap;
          a.pos.z += nz * overlap;
          b.pos.x -= nx * overlap;
          b.pos.z -= nz * overlap;
        }
      }
    }

    // Commit AI transforms & resolve AI-vs-Player collisions cleanly
    for (const ai of this.aiCars) {
      const pitch = Math.asin(Math.max(-0.3, Math.min(0.3, -ai._lastSlopeY)));
      ai.mesh.group.position.copy(ai.pos);
      ai.mesh.group.rotation.set(pitch, ai.yaw, 0);
      ai.mesh.updateFX(dt, {
        speed: ai.speed,
        steerAngle: Math.max(-0.3, Math.min(0.3, ai._lastDYaw || 0)),
        braking: (ai._lastTargetSpd || ai.speed) < ai.speed - 4,
        nitro: ai.nitroActive,
      });

      const dist = ai.pos.distanceTo(this.player.pos);
      if (dist < 3.4 && dist > 0.01) {
        this._vPush.subVectors(this.player.pos, ai.pos);
        this._vPush.y = 0;
        this._vPush.normalize();
        const overlap = 3.4 - dist;
        this.player.pos.addScaledVector(this._vPush, overlap * 0.65);
        ai.pos.addScaledVector(this._vPush, -overlap * 0.35);

        // Only apply outward velocity bounce if cars are approaching each other
        const aiVx = Math.sin(ai.yaw) * ai.speed;
        const aiVz = Math.cos(ai.yaw) * ai.speed;
        const relVelAlongNormal =
          (this.player.vel.x - aiVx) * this._vPush.x + (this.player.vel.z - aiVz) * this._vPush.z;
        if (relVelAlongNormal < 2.5) {
          this.player.vel.addScaledVector(this._vPush, 3.2 - relVelAlongNormal * 0.65);
        }

        if (this.collisionCooldown <= 0) {
          this.collisionCooldown = 0.22;
          audioEngine.playCollision(0.45);
          this._vDesiredPos.copy(this.player.pos).lerp(ai.pos, 0.5);
          this._vDesiredPos.y += 0.8;
          this._spawnParticle(this._vDesiredPos, '#ffaa22', 0.42, 0.25);
        }
      }
    }
  }

  _updateCamera(dt) {
    const p = this.player;
    this._vFwd.set(Math.sin(p.yaw), 0, Math.cos(p.yaw));
    const desiredPos = this._vDesiredPos;
    const desiredTarget = this._vDesiredTarget;
    const baseFov = Number(this.runtimeSettings.fov) || 64;
    const nitroExtra = this.runtimeSettings.speedLines !== false ? 14 : 7;
    let targetFov = p.nitroActive ? baseFov + nitroExtra : baseFov + Math.min(8, Math.abs(p.speed) * 0.09);

    if (this.countdown > 0.4) {
      // Sweeping pre-race flyby around player car on starting grid
      const t = this.countdown / 3.2;
      const ang = p.yaw + Math.PI + (t - 0.5) * 1.15;
      desiredPos.set(p.pos.x + Math.sin(ang) * 11, p.pos.y + 3.8, p.pos.z + Math.cos(ang) * 11);
      desiredTarget.set(p.pos.x, p.pos.y + 1.1, p.pos.z);
      targetFov = 58;
    } else if (this.camMode === 0) {
      // Dynamic Chase
      desiredPos.copy(p.pos).addScaledVector(this._vFwd, -8.8);
      desiredPos.y += 3.55;
      desiredTarget.copy(p.pos).addScaledVector(this._vFwd, 7.5);
      desiredTarget.y += 1.3;
    } else if (this.camMode === 1) {
      // Close Action Chase
      desiredPos.copy(p.pos).addScaledVector(this._vFwd, -6.2);
      desiredPos.y += 2.35;
      desiredTarget.copy(p.pos).addScaledVector(this._vFwd, 9.5);
      desiredTarget.y += 1.0;
    } else if (this.camMode === 2) {
      // Hood Cam
      desiredPos.copy(p.pos).addScaledVector(this._vFwd, 0.75);
      desiredPos.y += 1.25;
      desiredTarget.copy(p.pos).addScaledVector(this._vFwd, 22);
      desiredTarget.y += 1.05;
      this.camPos.copy(desiredPos);
      this.camTarget.copy(desiredTarget);
    } else {
      // Cinematic sweeping angle
      const s = Math.sin(this.raceTime * 0.42) * 3.8;
      this._vRight.set(Math.cos(p.yaw), 0, -Math.sin(p.yaw));
      desiredPos.copy(p.pos).addScaledVector(this._vFwd, -10.5).addScaledVector(this._vRight, s);
      desiredPos.y += 4.6;
      desiredTarget.copy(p.pos).addScaledVector(this._vFwd, 5);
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
        if (this.countdownClearTimer) clearTimeout(this.countdownClearTimer);
        this.countdownClearTimer = setTimeout(() => {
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
        gearLabel: this.player.gearLabel,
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
    if (this.countdownClearTimer) {
      clearTimeout(this.countdownClearTimer);
      this.countdownClearTimer = null;
    }
    this.clearInputs();
    audioEngine.setRacePaused(false);
    audioEngine.stopRaceEngine();
    this._clearActiveParticles();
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
