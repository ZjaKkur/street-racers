import * as THREE from 'three';
import { buildCarMesh } from '../cars/carBuilder.js';

const CAMERA_PRESETS = {
  overview: { theta: 0.72, phi: 0.28, radius: 7.4, targetY: 0.65 },
  front: { theta: 0.22, phi: 0.16, radius: 6.0, targetY: 0.60 },
  rear: { theta: Math.PI - 0.34, phi: 0.20, radius: 6.2, targetY: 0.65 },
  wheels: { theta: 1.48, phi: 0.12, radius: 5.2, targetY: 0.42 },
  hood: { theta: 0.32, phi: 0.52, radius: 5.4, targetY: 0.72 },
  side: { theta: Math.PI / 2, phi: 0.14, radius: 6.8, targetY: 0.58 },
};

export class GarageScene {
  constructor(domElement) {
    this.domElement = domElement;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#0c1017');
    this.scene.fog = new THREE.Fog('#0c1017', 16, 42);

    this.camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.2, 80);

    this.turntable = new THREE.Group();
    this.scene.add(this.turntable);

    this.carInstance = null;
    this.revBurst = 0;

    // Orbit camera state
    this.theta = CAMERA_PRESETS.overview.theta;
    this.phi = CAMERA_PRESETS.overview.phi;
    this.radius = CAMERA_PRESETS.overview.radius;
    this.targetY = CAMERA_PRESETS.overview.targetY;

    this.targetTheta = this.theta;
    this.targetPhi = this.phi;
    this.targetRadius = this.radius;
    this.targetLookY = this.targetY;

    this.autoSpin = true;
    this.dragging = false;
    this.lastX = 0;
    this.lastY = 0;
    this.offsetX = 0; // Shifts car slightly left when right drawer open

    this._buildStudio();
    this._bindControls();
  }

  _buildStudio() {
    // Sleek motorsport dark dome
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(34, 24, 16),
      new THREE.MeshBasicMaterial({ color: '#111622', side: THREE.BackSide })
    );
    this.scene.add(dome);

    // Metallic showroom floor
    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(28, 48),
      new THREE.MeshStandardMaterial({ color: '#141923', roughness: 0.68, metalness: 0.25 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.15;
    this.scene.add(floor);

    // Raised turntable platform
    const pad = new THREE.Mesh(
      new THREE.CylinderGeometry(3.75, 4.05, 0.14, 48),
      new THREE.MeshStandardMaterial({ color: '#1e2433', roughness: 0.55, metalness: 0.35 })
    );
    pad.position.y = -0.07;
    this.scene.add(pad);

    // Illuminated crimson & crisp white accent ring
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(3.82, 0.035, 8, 64),
      new THREE.MeshBasicMaterial({ color: '#e63946' })
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.015;
    this.scene.add(ring);

    const outerRing = new THREE.Mesh(
      new THREE.TorusGeometry(5.6, 0.02, 6, 64),
      new THREE.MeshBasicMaterial({ color: '#2b3446' })
    );
    outerRing.rotation.x = Math.PI / 2;
    outerRing.position.y = 0.01;
    this.scene.add(outerRing);

    // Overhead glowing studio softbox strips
    const stripMat = new THREE.MeshBasicMaterial({ color: '#f1f5ff' });
    for (const sx of [-3.2, 0, 3.2]) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.08, 12), stripMat);
      strip.position.set(sx, 6.8, 0);
      this.scene.add(strip);
    }

    // Studio lighting rig for rich automotive highlights
    this.scene.add(new THREE.AmbientLight('#b8ccf0', 0.95));
    this.scene.add(new THREE.HemisphereLight('#eef5ff', '#2d3748', 1.25));

    const key = new THREE.DirectionalLight('#ffffff', 2.0);
    key.position.set(6, 10, 8);
    this.scene.add(key);

    const warmRim = new THREE.DirectionalLight('#ffd0a0', 1.0);
    warmRim.position.set(-7, 5, -6);
    this.scene.add(warmRim);

    const coolRim = new THREE.DirectionalLight('#8ac8ff', 1.05);
    coolRim.position.set(6, 4, -8);
    this.scene.add(coolRim);

    const frontFill = new THREE.DirectionalLight('#eef4ff', 1.15);
    frontFill.position.set(0, 3.2, 9);
    this.scene.add(frontFill);
  }

  _bindControls() {
    this.onDown = (e) => {
      if (e.target.closest('button, input, aside, header, .modal, .garage-carousel-wrap')) return;
      this.dragging = true;
      this.autoSpin = false;
      this.lastX = e.clientX ?? e.touches?.[0]?.clientX ?? 0;
      this.lastY = e.clientY ?? e.touches?.[0]?.clientY ?? 0;
    };
    this.onMove = (e) => {
      if (!this.dragging) return;
      const cx = e.clientX ?? e.touches?.[0]?.clientX ?? this.lastX;
      const cy = e.clientY ?? e.touches?.[0]?.clientY ?? this.lastY;
      const dx = cx - this.lastX;
      const dy = cy - this.lastY;
      this.lastX = cx;
      this.lastY = cy;
      this.targetTheta -= dx * 0.0085;
      this.targetPhi = Math.max(0.08, Math.min(0.88, this.targetPhi + dy * 0.006));
    };
    this.onUp = () => {
      this.dragging = false;
    };
    this.onWheel = (e) => {
      if (e.target.closest('aside, .drawer-body, .garage-carousel-wrap, .modal')) return;
      this.targetRadius = Math.max(4.4, Math.min(11.5, this.targetRadius + e.deltaY * 0.004));
    };

    window.addEventListener('pointerdown', this.onDown);
    window.addEventListener('pointermove', this.onMove);
    window.addEventListener('pointerup', this.onUp);
    window.addEventListener('wheel', this.onWheel, { passive: true });
  }

  showCar(carDef, carConfig, fastShaders = false) {
    if (this.carInstance) {
      this.turntable.remove(this.carInstance.group);
      this.carInstance.dispose();
      this.carInstance = null;
    }
    this.carInstance = buildCarMesh(carDef, carConfig, { fastShaders });
    this.turntable.add(this.carInstance.group);
  }

  setCameraPreset(presetName) {
    const p = CAMERA_PRESETS[presetName] || CAMERA_PRESETS.overview;
    this.targetTheta = p.theta;
    this.targetPhi = p.phi;
    this.targetRadius = p.radius;
    this.targetLookY = p.targetY;
    this.autoSpin = presetName === 'overview';
  }

  setPanelOffset(offsetX) {
    this.offsetX = offsetX;
  }

  triggerRev() {
    this.revBurst = 1.0;
  }

  resize(width, height) {
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
  }

  update(dt) {
    if (this.autoSpin && !this.dragging) {
      this.targetTheta += dt * 0.24;
    }

    const lerp = Math.min(1, dt * 6.5);
    this.theta += (this.targetTheta - this.theta) * lerp;
    this.phi += (this.targetPhi - this.phi) * lerp;
    this.radius += (this.targetRadius - this.radius) * lerp;
    this.targetY += (this.targetLookY - this.targetY) * lerp;

    const rHoriz = this.radius * Math.cos(this.phi);
    const camX = Math.sin(this.theta) * rHoriz;
    const camZ = Math.cos(this.theta) * rHoriz;
    const camY = Math.max(0.55, this.radius * Math.sin(this.phi) + 0.55);

    this.camera.position.set(camX, camY, camZ);
    // Offset camera look target right so car visually sits left of right-side panels
    const rightVec = new THREE.Vector3(-Math.cos(this.theta), 0, Math.sin(this.theta));
    const lookTarget = new THREE.Vector3(0, this.targetY, 0).addScaledVector(rightVec, -this.offsetX);
    this.camera.lookAt(lookTarget);

    if (this.revBurst > 0) {
      this.revBurst = Math.max(0, this.revBurst - dt * 1.45);
      if (this.carInstance) {
        this.carInstance.group.rotation.z = Math.sin(performance.now() * 0.04) * 0.018 * this.revBurst;
      }
    } else if (this.carInstance) {
      this.carInstance.group.rotation.z *= 0.85;
    }

    if (this.carInstance) {
      this.carInstance.updateFX(dt, {
        speed: 0,
        steerAngle: 0.14,
        braking: false,
        nitro: false,
        revBurst: this.revBurst,
      });
    }
  }
}
