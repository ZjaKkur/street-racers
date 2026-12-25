import * as THREE from 'three';
import {
  PAINT_FINISHES,
  UNDERGLOW_COLORS,
  WINDOW_TINTS,
  NITRO_COLORS,
} from './carCatalog.js';

// Canonical coordinate frame:
// +Z = forward (front bumper / headlights)
// -Z = rear (taillights / spoiler / exhaust)
// +Y = up
// +X = left (driver side)

function createCarbonTexture() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#14171c';
  ctx.fillRect(0, 0, 64, 64);
  ctx.fillStyle = '#222730';
  for (let y = 0; y < 64; y += 8) {
    for (let x = 0; x < 64; x += 8) {
      if ((x + y) % 16 === 0) ctx.fillRect(x, y, 4, 4);
      else ctx.fillRect(x + 4, y + 4, 4, 4);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 8);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSoftGlowTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(128, 128, 10, 128, 128, 124);
  g.addColorStop(0, 'rgba(255,255,255,0.92)');
  g.addColorStop(0.42, 'rgba(255,255,255,0.45)');
  g.addColorStop(0.75, 'rgba(255,255,255,0.10)');
  g.addColorStop(1, 'rgba(255,255,255,0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(c);
}

function createShadowTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 512;
  const ctx = c.getContext('2d');
  ctx.save();
  ctx.translate(128, 256);
  ctx.scale(0.95, 1.88);
  const g = ctx.createRadialGradient(0, 0, 18, 0, 0, 128);
  g.addColorStop(0, 'rgba(0,0,0,0.82)');
  g.addColorStop(0.62, 'rgba(0,0,0,0.44)');
  g.addColorStop(1, 'rgba(0,0,0,0.0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, 128, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  return new THREE.CanvasTexture(c);
}

let sharedCarbonTex = null;
let sharedShadowTex = null;
let sharedGlowTex = null;

const getCarbonTex = () => (sharedCarbonTex ||= createCarbonTexture());
const getShadowTex = () => (sharedShadowTex ||= createShadowTexture());
const getGlowTex = () => (sharedGlowTex ||= createSoftGlowTexture());

let activeFastShaders = false;

function makeMat(color, props = {}) {
  if (activeFastShaders && !props.emissive) {
    return new THREE.MeshLambertMaterial({
      color,
      transparent: props.transparent,
      opacity: props.opacity,
      side: props.side,
      map: props.map,
    });
  }
  if (activeFastShaders && props.emissive) {
    return new THREE.MeshLambertMaterial({
      color,
      emissive: props.emissive,
      emissiveIntensity: props.emissiveIntensity,
      transparent: props.transparent,
      opacity: props.opacity,
      side: props.side,
    });
  }
  return new THREE.MeshStandardMaterial({ color, ...props });
}

function addBox(parent, w, h, d, x, y, z, mat, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  if (rx || ry || rz) m.rotation.set(rx, ry, rz);
  parent.add(m);
  return m;
}

function addCyl(parent, rTop, rBot, h, seg, x, y, z, mat, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, h, seg), mat);
  m.position.set(x, y, z);
  if (rx || ry || rz) m.rotation.set(rx, ry, rz);
  parent.add(m);
  return m;
}

function getFinish(finishId) {
  return PAINT_FINISHES.find((f) => f.id === finishId) || PAINT_FINISHES[0];
}

function getTint(tintId) {
  return WINDOW_TINTS.find((t) => t.id === tintId) || WINDOW_TINTS[1];
}

function getNitroHex(id) {
  const found = NITRO_COLORS.find((n) => n.id === id);
  return found ? found.hex : '#00d4ff';
}

function getUnderglowHex(id) {
  const found = UNDERGLOW_COLORS.find((u) => u.id === id);
  return found ? found.hex : null;
}

// Compute smooth per-car side profile with circular wheel arch cutouts!
function buildLowerChassis(carDef, bodyMat) {
  const { wheelbase, wheelRadius, width, length } = carDef.dimensions;
  const d = carDef.design;
  const halfL = length * 0.5;
  const wbHalf = wheelbase * 0.5;
  const archR = wheelRadius + 0.068;
  const archCy = wheelRadius;

  // Tail/belt/hood/nose heights customized per division & model silhouette,
  // guaranteeing clean painted fender metal above both wheel arches on low-nose supercars
  const maxY = Math.max(...d.profile.map((p) => p[1]));
  const isWedge = !!d.wedge;
  const isBoxy = !!d.boxyRetro;
  const isMid = !!d.midEngine;
  const minFenderY = wheelRadius * 2 + 0.11;
  const rearDeckY = Math.max(minFenderY, isWedge ? 0.84 : isBoxy ? 0.90 : maxY * 0.70);
  const beltY = Math.max(minFenderY, isWedge ? 0.83 : isBoxy ? 0.88 : maxY * 0.69);
  const axleCrownY = Math.max(minFenderY, beltY - 0.02);
  const nosePeakY = isWedge ? 0.52 : isMid ? 0.60 : isBoxy ? 0.78 : 0.72;
  const noseTipY = isWedge ? 0.30 : isMid ? 0.38 : isBoxy ? 0.54 : 0.44;
  const groundY = Math.max(0.18, wheelRadius * 0.54);

  const shape = new THREE.Shape();
  // Walk bottom edge counter-clockwise from rear bumper to front bumper,
  // tracing crisp semicircular wheel arches right around BOTH axles!
  shape.moveTo(-halfL + 0.08, groundY + 0.04);

  // Rear wheel arch (from rear side to front side)
  shape.lineTo(-wbHalf - archR, groundY);
  shape.absarc(-wbHalf, archCy, archR, Math.PI + 0.12, -0.12, true);

  // Rocker sill between wheels
  shape.lineTo(wbHalf - archR, groundY);

  // Front wheel arch
  shape.absarc(wbHalf, archCy, archR, Math.PI + 0.12, -0.12, true);

  // Front lower chin & bumper
  shape.lineTo(halfL - 0.05, groundY);
  shape.lineTo(halfL, noseTipY);

  // Sloped nose hood contour: plunges ahead of front axle while clearing front wheel arch cleanly
  if (isWedge) {
    shape.quadraticCurveTo(halfL - 0.14, nosePeakY + 0.06, wbHalf + 0.22, axleCrownY - 0.04);
    shape.lineTo(wbHalf - 0.18, beltY);
  } else if (isMid) {
    shape.quadraticCurveTo(halfL - 0.14, nosePeakY + 0.08, wbHalf + 0.20, axleCrownY - 0.02);
    shape.lineTo(wbHalf - 0.36, beltY);
  } else if (isBoxy) {
    shape.lineTo(halfL - 0.06, Math.max(nosePeakY, axleCrownY - 0.03));
    shape.lineTo(wbHalf - 0.25, beltY);
  } else {
    shape.quadraticCurveTo(halfL - 0.14, nosePeakY + 0.06, wbHalf + 0.22, Math.max(nosePeakY + 0.08, axleCrownY - 0.02));
    shape.lineTo(wbHalf - 0.38, beltY);
  }

  // Flat/muscular shoulder beltline toward rear deck
  shape.lineTo(-wbHalf + 0.18, beltY + 0.03);
  shape.lineTo(-halfL + 0.18, rearDeckY);
  shape.lineTo(-halfL, rearDeckY - 0.12);
  shape.lineTo(-halfL + 0.04, groundY + 0.04);
  shape.closePath();

  const bevel = 0.075;
  const innerW = Math.max(0.4, width - bevel * 2);
  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: innerW,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel * 0.55,
    bevelSegments: activeFastShaders ? 1 : 3,
    curveSegments: activeFastShaders ? 8 : 16,
  });
  geom.translate(0, 0, -innerW / 2);
  // Map shape +x -> +Z (forward), extrude depth -> X (width)
  geom.rotateY(-Math.PI / 2);
  geom.computeVertexNormals();

  const mesh = new THREE.Mesh(geom, bodyMat);
  mesh.updateMatrixWorld();
  const box = new THREE.Box3().setFromObject(mesh);

  return {
    mesh,
    frontZ: box.max.z,
    rearZ: box.min.z,
    halfW: box.max.x,
    beltY,
    rearDeckY,
    nosePeakY,
    noseTipY,
    maxY,
    groundY,
  };
}

// Build sleek tapered coupe greenhouse (narrower roof than beltline so it NEVER looks like a boxy van!)
function buildSleekGreenhouse(group, carDef, bodyMat, glassMat, lowerInfo) {
  const { width, wheelbase } = carDef.dimensions;
  const d = carDef.design;
  const beltY = lowerInfo.beltY + 0.01;
  const roofY = lowerInfo.maxY + 0.02;
  const cabH = Math.max(0.32, roofY - beltY);
  const isSedan = !!d.isSedan;
  const isMid = !!d.midEngine;
  const isWedge = !!d.wedge;
  const isLongHood = d.bodyStyle === 'amg';

  const baseZBack = isMid ? -wheelbase * 0.52 : isSedan ? -1.48 : -1.26;
  const baseZFront = isMid ? 0.98 : isWedge ? 1.15 : isLongHood ? 0.48 : 0.72;
  const roofZBack = isMid ? -0.58 : isSedan ? -0.96 : -0.78;
  const roofZFront = isMid ? 0.34 : isWedge ? 0.38 : isLongHood ? -0.02 : 0.16;

  const baseHalfW = (width * (d.cabinWidthScale || 0.80)) * 0.5;
  const roofHalfW = baseHalfW * 0.76;

  // Build custom 8-corner tapered frustum/coupe cabin BufferGeometry
  const verts = new Float32Array([
    // bottom ring (y = beltY - 0.05)
    -baseHalfW, beltY - 0.04, baseZBack,  // 0 BL back
     baseHalfW, beltY - 0.04, baseZBack,  // 1 BR back
     baseHalfW, beltY - 0.04, baseZFront, // 2 BR front
    -baseHalfW, beltY - 0.04, baseZFront, // 3 BL front
    // top ring (y = roofY)
    -roofHalfW, roofY, roofZBack,  // 4 TL back
     roofHalfW, roofY, roofZBack,  // 5 TR back
     roofHalfW, roofY, roofZFront, // 6 TR front
    -roofHalfW, roofY, roofZFront, // 7 TL front
  ]);
  const idx = [
    // Front windshield
    3, 2, 6, 3, 6, 7,
    // Rear window
    1, 0, 4, 1, 4, 5,
    // Left side glass
    0, 3, 7, 0, 7, 4,
    // Right side glass
    2, 1, 5, 2, 5, 6,
    // Roof cap
    7, 6, 5, 7, 5, 4,
  ];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(verts, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const glassMesh = new THREE.Mesh(g, d.blackCanopy ? makeMat('#111419', { roughness: 0.14, metalness: 0.86 }) : glassMat);
  group.add(glassMesh);

  // Solid painted roof panel slightly above top glass face
  const roofMat = d.blackCanopy ? makeMat('#111419', { roughness: 0.14, metalness: 0.86 }) : bodyMat;
  const roofLen = roofZFront - roofZBack + 0.04;
  const roofZMid = (roofZFront + roofZBack) * 0.5;
  addBox(group, roofHalfW * 2.02, 0.05, roofLen, 0, roofY + 0.005, roofZMid, roofMat);

  // Sleek painted A-pillars & C-pillars framing the glass!
  const pillarMat = d.blackCanopy ? makeMat('#0e1116', { roughness: 0.2 }) : bodyMat;
  for (const s of [-1, 1]) {
    // A-pillar
    const pA0 = new THREE.Vector3(s * baseHalfW, beltY, baseZFront);
    const pA1 = new THREE.Vector3(s * roofHalfW, roofY, roofZFront);
    addTubePillar(group, pA0, pA1, 0.045, pillarMat);
    // C-pillar
    const pC0 = new THREE.Vector3(s * baseHalfW, beltY, baseZBack);
    const pC1 = new THREE.Vector3(s * roofHalfW, roofY, roofZBack);
    addTubePillar(group, pC0, pC1, isMid ? 0.075 : 0.06, pillarMat);
  }

  return { zBack: baseZBack, zFront: baseZFront, zRoofBack: roofZBack, zRoofFront: roofZFront, roofY, baseHalfW, roofHalfW, cabH };
}

function addTubePillar(parent, p0, p1, radius, mat) {
  const dir = new THREE.Vector3().subVectors(p1, p0);
  const len = dir.length();
  const mid = new THREE.Vector3().addVectors(p0, p1).multiplyScalar(0.5);
  const m = new THREE.Mesh(new THREE.BoxGeometry(radius * 1.4, len, radius * 1.8), mat);
  m.position.copy(mid);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  parent.add(m);
}

function buildWheel(radius, width, rimStyle, rimColor, caliperColor, isLeft) {
  const wheelGroup = new THREE.Group();
  const tireMat = makeMat('#13161b', { roughness: 0.85, metalness: 0.08 });
  const rimMat = makeMat(rimColor, { roughness: 0.20, metalness: 0.88 });
  const discMat = makeMat('#aeb7c2', { roughness: 0.30, metalness: 0.90 });
  const calMat = makeMat(caliperColor, { roughness: 0.26, metalness: 0.45 });
  const sideSign = isLeft ? 1 : -1;

  const segMain = activeFastShaders ? 12 : 24;
  const segSub = activeFastShaders ? 10 : 18;
  // Tire cylinder
  addCyl(wheelGroup, radius, radius, width, segMain, 0, 0, 0, tireMat, 0, 0, Math.PI / 2);

  // Outer polished rim lip ring
  const rimR = radius * 0.72;
  const lipGeom = new THREE.TorusGeometry(rimR, rimStyle === 'deepdish' ? 0.036 : 0.024, activeFastShaders ? 6 : 8, segMain);
  lipGeom.rotateY(Math.PI / 2);
  const lip = new THREE.Mesh(lipGeom, rimMat);
  lip.position.x = sideSign * (width * 0.46);
  wheelGroup.add(lip);

  // Dark inner barrel recessed well behind spokes and brake rotor
  addCyl(wheelGroup, rimR * 0.96, rimR * 0.96, width * 0.56, segSub, -sideSign * 0.04, 0, 0, makeMat('#0d0f13', { roughness: 0.6 }), 0, 0, Math.PI / 2);

  // Metallic brake rotor
  addCyl(wheelGroup, rimR * 0.74, rimR * 0.74, 0.04, segSub, sideSign * (width * 0.28), 0, 0, discMat, 0, 0, Math.PI / 2);
  // Colored brake caliper
  addBox(wheelGroup, 0.075, rimR * 0.58, 0.14, sideSign * (width * 0.34), 0.02, -rimR * 0.42, calMat);

  // Spokes
  const spokeX = sideSign * (width * (rimStyle === 'deepdish' ? 0.38 : 0.45));
  let spokeCount = 5;
  let spokeW = 0.055;
  if (rimStyle === 'multispoke') { spokeCount = 10; spokeW = 0.026; }
  else if (rimStyle === 'jdm6') { spokeCount = 6; spokeW = 0.048; }
  else if (rimStyle === 'turbine') { spokeCount = 8; spokeW = 0.038; }
  else if (rimStyle === 'deepdish') { spokeCount = 5; spokeW = 0.062; }

  for (let i = 0; i < spokeCount; i++) {
    const ang = (i / spokeCount) * Math.PI * 2;
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.032, rimR * 0.95, spokeW), rimMat);
    const rr = rimR * 0.48;
    spoke.position.set(spokeX, Math.cos(ang) * rr, Math.sin(ang) * rr);
    spoke.rotation.x = rimStyle === 'turbine' ? ang + 0.24 : ang;
    wheelGroup.add(spoke);
  }

  // Center hub cap
  addCyl(wheelGroup, 0.055, 0.062, 0.065, 12, spokeX + sideSign * 0.015, 0, 0, rimMat, 0, 0, Math.PI / 2);
  return wheelGroup;
}

function buildLiveries(group, carDef, config, lowerInfo, cabInfo) {
  const liv = config.livery || 'clean';
  if (liv === 'clean') return;
  const stripeMat = makeMat(config.stripeColor || '#12151a', { roughness: 0.28, metalness: 0.35 });
  const carbonMat = makeMat('#ffffff', { map: getCarbonTex(), roughness: 0.34, metalness: 0.45 });
  const hw = lowerInfo.halfW;
  const bodyLen = lowerInfo.frontZ - lowerInfo.rearZ;

  // Slope of hood roughly matches frontZ vs cabInfo.zFront
  const hoodZ0 = cabInfo.zFront + 0.06;
  const hoodZ1 = lowerInfo.frontZ - 0.16;
  const hoodLen = Math.max(0.4, hoodZ1 - hoodZ0);
  const hoodYMid = (lowerInfo.beltY + lowerInfo.nosePeakY) * 0.5 + 0.025;
  const hoodPitch = Math.atan2(lowerInfo.beltY - lowerInfo.nosePeakY, hoodLen);

  const roofLen = cabInfo.zRoofFront - cabInfo.zRoofBack;
  const roofZMid = (cabInfo.zRoofFront + cabInfo.zRoofBack) * 0.5;

  const rearLen = Math.max(0.25, cabInfo.zBack - lowerInfo.rearZ - 0.14);
  const rearZMid = lowerInfo.rearZ + 0.12 + rearLen * 0.5;

  if (liv === 'dual_stripes' || liv === 'center_gt') {
    const offsets = liv === 'dual_stripes' ? [-0.21, 0.21] : [0];
    const sw = liv === 'dual_stripes' ? 0.15 : 0.28;
    for (const ox of offsets) {
      addBox(group, sw, 0.022, hoodLen, ox, hoodYMid, (hoodZ0 + hoodZ1) * 0.5, stripeMat, hoodPitch);
      if (!carDef.design.blackCanopy) {
        addBox(group, sw, 0.022, roofLen + 0.04, ox, cabInfo.roofY + 0.032, roofZMid, stripeMat);
      }
      addBox(group, sw, 0.022, rearLen, ox, lowerInfo.rearDeckY + 0.025, rearZMid, stripeMat, -0.05);
    }
    if (liv === 'center_gt') {
      const pinMat = makeMat('#e63946', { roughness: 0.25 });
      for (const s of [-1, 1]) {
        addBox(group, 0.028, 0.024, hoodLen, s * 0.17, hoodYMid, (hoodZ0 + hoodZ1) * 0.5, pinMat, hoodPitch);
      }
    }
  } else if (liv === 'side_stripes') {
    for (const s of [-1, 1]) {
      addBox(group, 0.025, 0.11, bodyLen * 0.44, s * (hw + 0.008), 0.52, 0.0, stripeMat);
      addBox(group, 0.026, 0.038, bodyLen * 0.40, s * (hw + 0.009), 0.62, 0.0, makeMat('#e63946', { roughness: 0.3 }));
    }
  } else if (liv === 'carbon_hood') {
    addBox(group, hw * 1.44, 0.03, hoodLen, 0, hoodYMid, (hoodZ0 + hoodZ1) * 0.5, carbonMat, hoodPitch);
    addBox(group, cabInfo.roofHalfW * 1.88, 0.03, roofLen + 0.06, 0, cabInfo.roofY + 0.032, roofZMid, carbonMat);
  } else if (liv === 'two_tone') {
    for (const s of [-1, 1]) {
      addBox(group, 0.025, 0.16, bodyLen * 0.44, s * (hw + 0.008), 0.44, 0.0, stripeMat);
    }
    addBox(group, hw * 1.15, 0.026, hoodLen, 0, hoodYMid, (hoodZ0 + hoodZ1) * 0.5, stripeMat, hoodPitch);
  } else if (liv === 'm_stripe') {
    const mColors = ['#2596ff', '#1c3b8e', '#e63946'];
    mColors.forEach((col, i) => {
      const mMat = makeMat(col, { roughness: 0.24, metalness: 0.35 });
      const ox = (i - 1) * 0.11 + 0.24;
      addBox(group, 0.10, 0.024, hoodLen, ox, hoodYMid, (hoodZ0 + hoodZ1) * 0.5, mMat, hoodPitch);
      addBox(group, 0.10, 0.024, roofLen + 0.04, ox, cabInfo.roofY + 0.032, roofZMid, mMat);
      for (const s of [-1, 1]) {
        addBox(group, 0.026, 0.065, bodyLen * 0.36, s * (hw + 0.009), 0.48 + i * 0.072, -0.02, mMat);
      }
    });
  }
}

function buildFrontDetails(group, carDef, lowerInfo) {
  const darkMat = makeMat('#0b0d11', { roughness: 0.6, metalness: 0.35 });
  const meshMat = makeMat('#1a1f28', { roughness: 0.55, metalness: 0.5 });
  const chromeMat = makeMat('#dce4ee', { roughness: 0.14, metalness: 0.94 });
  const fmicMat = makeMat('#c4d0de', { roughness: 0.28, metalness: 0.85 });
  const drlMat = makeMat('#f5faff', { emissive: '#dff2ff', emissiveIntensity: 2.2, roughness: 0.1 });
  const amberMat = makeMat('#ffaa22', { emissive: '#ff9500', emissiveIntensity: 1.5 });

  const fs = carDef.design.frontStyle;
  const fz = lowerInfo.frontZ + 0.012;
  const width = lowerInfo.halfW * 2;
  const yBase = lowerInfo.groundY;
  const yMid = (lowerInfo.noseTipY + lowerInfo.groundY) * 0.55 + 0.10;
  const yHead = Math.min(lowerInfo.nosePeakY - 0.04, lowerInfo.noseTipY + 0.08);

  if (fs === 'bmw') {
    for (const s of [-1, 1]) {
      addBox(group, 0.30, 0.38, 0.05, s * 0.18, yMid + 0.05, fz, chromeMat);
      addBox(group, 0.24, 0.32, 0.06, s * 0.18, yMid + 0.05, fz + 0.008, darkMat);
      addBox(group, 0.28, 0.18, 0.05, s * 0.66, yBase + 0.14, fz - 0.01, darkMat);
      for (const gx of [0.46, 0.64]) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.062, 0.014, 8, 18), drlMat);
        ring.position.set(s * gx, yHead + 0.04, fz + 0.018);
        group.add(ring);
      }
    }
  } else if (fs === 'amg') {
    addBox(group, 0.94, 0.26, 0.05, 0, yMid + 0.04, fz, darkMat);
    for (let i = -5; i <= 5; i++) {
      addBox(group, 0.024, 0.24, 0.06, i * 0.075, yMid + 0.04, fz + 0.01, chromeMat);
    }
    addBox(group, width * 0.78, 0.11, 0.05, 0, yBase + 0.10, fz - 0.01, darkMat);
    for (const s of [-1, 1]) {
      addBox(group, 0.34, 0.075, 0.06, s * 0.66, yHead + 0.03, fz - 0.02, drlMat, 0, s * 0.18, s * -0.14);
    }
  } else if (fs === 'r8') {
    addBox(group, 1.00, 0.22, 0.05, 0, yBase + 0.16, fz, darkMat);
    addBox(group, 1.04, 0.028, 0.06, 0, yBase + 0.28, fz + 0.008, chromeMat);
    for (const s of [-1, 1]) {
      addBox(group, 0.32, 0.16, 0.05, s * 0.70, yBase + 0.16, fz - 0.01, darkMat);
      addBox(group, 0.40, 0.055, 0.06, s * 0.62, yHead, fz - 0.02, drlMat, 0, s * 0.16, 0);
    }
  } else if (fs === 'challenger') {
    addBox(group, width * 0.86, 0.24, 0.05, 0, yHead - 0.02, fz, darkMat);
    addBox(group, width * 0.72, 0.13, 0.05, 0, yBase + 0.12, fz, darkMat);
    for (const s of [-1, 1]) {
      for (const hx of [0.52, 0.72]) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.068, 0.016, 8, 18), drlMat);
        ring.position.set(s * hx, yHead - 0.02, fz + 0.028);
        group.add(ring);
      }
    }
  } else if (fs === 'charger') {
    addBox(group, 0.96, 0.14, 0.05, 0, yHead - 0.02, fz, darkMat);
    addBox(group, width * 0.78, 0.20, 0.05, 0, yBase + 0.14, fz, darkMat);
    for (const s of [-1, 1]) {
      addBox(group, 0.36, 0.075, 0.06, s * 0.64, yHead - 0.01, fz + 0.01, drlMat, 0, s * 0.1, 0);
    }
  } else if (fs === 'mustang') {
    addBox(group, 0.88, 0.22, 0.05, 0, yMid + 0.04, fz, meshMat);
    addBox(group, width * 0.78, 0.16, 0.05, 0, yBase + 0.11, fz, darkMat);
    for (const s of [-1, 1]) {
      addBox(group, 0.36, 0.085, 0.06, s * 0.62, yHead + 0.02, fz - 0.01, drlMat, 0, s * 0.14, 0);
      for (let g = 0; g < 3; g++) {
        addBox(group, 0.02, 0.085, 0.065, s * (0.49 + g * 0.048), yHead + 0.02, fz + 0.01, chromeMat, 0, 0, s * -0.22);
      }
    }
  } else if (fs === 'camaro') {
    addBox(group, 0.94, 0.11, 0.05, 0, yHead + 0.01, fz, darkMat);
    addBox(group, width * 0.84, 0.22, 0.05, 0, yBase + 0.14, fz, darkMat);
    for (const s of [-1, 1]) {
      addBox(group, 0.36, 0.065, 0.06, s * 0.64, yHead + 0.01, fz + 0.01, drlMat, 0, s * 0.12, s * -0.06);
    }
  } else if (fs === 'gtr34' || fs === 'supra') {
    // Exposed silver intercooler inside wide bumper opening
    addBox(group, width * 0.62, 0.22, 0.05, 0, yBase + 0.14, fz, darkMat);
    addBox(group, width * 0.48, 0.18, 0.06, 0, yBase + 0.14, fz + 0.01, fmicMat);
    for (let k = -2; k <= 2; k++) {
      addBox(group, width * 0.48, 0.012, 0.07, 0, yBase + 0.14 + k * 0.036, fz + 0.012, darkMat);
    }
    if (fs === 'gtr34') {
      addBox(group, 0.72, 0.11, 0.05, 0, yHead, fz, darkMat);
      for (const s of [-1, 1]) {
        addBox(group, 0.36, 0.11, 0.06, s * 0.58, yHead + 0.01, fz + 0.012, drlMat);
      }
    } else {
      for (const s of [-1, 1]) {
        addBox(group, 0.36, 0.10, 0.06, s * 0.56, yHead, fz - 0.02, drlMat, 0.14, s * 0.18, 0);
        addBox(group, 0.15, 0.045, 0.06, s * 0.64, yBase + 0.18, fz + 0.01, amberMat);
      }
    }
  } else if (fs === 'toyota86') {
    // GR86 wide low functional matrix grille + side air curtains + C-shaped LED DRLs
    addBox(group, width * 0.60, 0.23, 0.05, 0, yBase + 0.14, fz, meshMat);
    for (const s of [-1, 1]) {
      addBox(group, 0.16, 0.22, 0.05, s * 0.74, yBase + 0.14, fz - 0.01, darkMat);
      addBox(group, 0.32, 0.085, 0.06, s * 0.58, yHead + 0.02, fz - 0.015, drlMat, 0.15, s * 0.18, s * -0.10);
    }
  } else if (fs === 'nsx') {
    // NSX NA2 sleek wide lower intake + fixed projector headlamp pods
    addBox(group, width * 0.76, 0.14, 0.05, 0, yBase + 0.11, fz, darkMat);
    addBox(group, 0.52, 0.04, 0.055, 0, yBase + 0.22, fz, darkMat);
    for (const s of [-1, 1]) {
      addBox(group, 0.30, 0.065, 0.06, s * 0.56, yHead + 0.02, fz - 0.04, drlMat, 0.35, s * 0.12, 0);
      addBox(group, 0.18, 0.036, 0.06, s * 0.58, yBase + 0.20, fz + 0.01, amberMat);
    }
  } else if (fs === 'rx7') {
    // FD3S wide rounded intercooler mouth + pop-up headlamp hood seams + sleek bumper combo lights
    addBox(group, width * 0.56, 0.19, 0.05, 0, yBase + 0.12, fz, darkMat);
    addBox(group, width * 0.38, 0.13, 0.058, 0, yBase + 0.12, fz + 0.008, fmicMat);
    for (const s of [-1, 1]) {
      addBox(group, 0.24, 0.10, 0.05, s * 0.66, yBase + 0.12, fz - 0.01, darkMat);
      addBox(group, 0.26, 0.052, 0.06, s * 0.58, yBase + 0.24, fz + 0.01, drlMat, 0, s * 0.14, 0);
      addBox(group, 0.12, 0.036, 0.06, s * 0.72, yBase + 0.24, fz + 0.008, amberMat);
      // Pop-up headlight cover outline on nose
      addBox(group, 0.28, 0.016, 0.26, s * 0.54, yHead + 0.055, fz - 0.24, darkMat, 0.22);
    }
  } else if (fs === 'lambo') {
    for (const s of [-1, 1]) {
      addBox(group, 0.46, 0.14, 0.05, s * 0.52, yBase + 0.10, fz, darkMat, 0, s * 0.16, 0);
      addBox(group, 0.32, 0.036, 0.06, s * 0.62, yHead + 0.02, fz - 0.08, drlMat, 0.3, s * 0.2, s * -0.22);
      addBox(group, 0.15, 0.028, 0.06, s * 0.52, yHead - 0.01, fz - 0.05, drlMat, 0.3, s * 0.1, s * 0.45);
    }
  } else if (fs === 'ferrari488' || fs === 'f40') {
    addBox(group, width * 0.78, 0.14, 0.05, 0, yBase + 0.10, fz, darkMat);
    for (const s of [-1, 1]) {
      if (fs === 'ferrari488') {
        addBox(group, 0.12, 0.32, 0.06, s * 0.62, yHead + 0.04, fz - 0.10, drlMat, 0.95, s * 0.12, 0);
      } else {
        addBox(group, 0.30, 0.09, 0.06, s * 0.56, yHead, fz + 0.008, drlMat);
        addBox(group, 0.20, 0.042, 0.06, s * 0.56, yBase + 0.14, fz + 0.01, amberMat);
      }
    }
  } else {
    addBox(group, width * 0.66, 0.16, 0.05, 0, yBase + 0.12, fz, darkMat);
    for (const s of [-1, 1]) {
      addBox(group, 0.34, 0.09, 0.06, s * 0.56, yHead, fz - 0.01, drlMat, 0.12, s * 0.16, 0);
    }
  }
}

function buildRearDetails(group, carDef, lowerInfo) {
  const darkMat = makeMat('#0d1015', { roughness: 0.65, metalness: 0.35 });
  const tailMat = makeMat('#ff1e32', { emissive: '#ff1128', emissiveIntensity: 2.5, roughness: 0.15 });
  const rs = carDef.design.rearStyle;

  const rz = lowerInfo.rearZ - 0.014;
  const width = lowerInfo.halfW * 2;
  const yTail = Math.min(lowerInfo.rearDeckY - 0.14, 0.72);

  // Rear diffuser panel
  addBox(group, width * 0.80, 0.20, 0.08, 0, lowerInfo.groundY + 0.10, rz + 0.01, darkMat);
  for (let i = -3; i <= 3; i++) {
    addBox(group, 0.025, 0.16, 0.12, i * 0.16, lowerInfo.groundY + 0.08, rz - 0.02, darkMat);
  }

  if (rs === 'mustang') {
    addBox(group, width * 0.84, 0.24, 0.03, 0, yTail, rz + 0.008, darkMat);
    for (const s of [-1, 1]) {
      for (let b = 0; b < 3; b++) {
        addBox(group, 0.048, 0.21, 0.05, s * (0.48 + b * 0.115), yTail, rz - 0.012, tailMat, 0, 0, s * -0.10);
      }
    }
  } else if (rs === 'charger') {
    addBox(group, width * 0.88, 0.18, 0.03, 0, yTail, rz + 0.008, darkMat);
    addBox(group, width * 0.84, 0.042, 0.05, 0, yTail + 0.07, rz - 0.015, tailMat);
    addBox(group, width * 0.84, 0.042, 0.05, 0, yTail - 0.07, rz - 0.015, tailMat);
    for (const s of [-1, 1]) {
      addBox(group, 0.045, 0.18, 0.05, s * (width * 0.42), yTail, rz - 0.015, tailMat);
    }
  } else if (rs === 'challenger') {
    addBox(group, width * 0.86, 0.20, 0.03, 0, yTail, rz + 0.008, darkMat);
    for (const s of [-1, 1]) {
      const lx = s * 0.54;
      addBox(group, 0.46, 0.038, 0.05, lx, yTail + 0.07, rz - 0.015, tailMat);
      addBox(group, 0.46, 0.038, 0.05, lx, yTail - 0.07, rz - 0.015, tailMat);
      addBox(group, 0.038, 0.17, 0.05, lx - 0.21, yTail, rz - 0.015, tailMat);
      addBox(group, 0.038, 0.17, 0.05, lx + 0.21, yTail, rz - 0.015, tailMat);
    }
  } else if (rs === 'gtr34' || rs === 'f40') {
    addBox(group, width * 0.88, 0.24, 0.03, 0, yTail, rz + 0.008, darkMat);
    for (const s of [-1, 1]) {
      for (const [rx, rad] of [[0.44, rs === 'gtr34' ? 0.072 : 0.078], [0.68, rs === 'gtr34' ? 0.090 : 0.078]]) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(rad, 0.025, 8, 20), tailMat);
        ring.position.set(s * rx, yTail, rz - 0.022);
        group.add(ring);
      }
    }
  } else if (rs === 'ferrari488') {
    for (const s of [-1, 1]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.028, 8, 20), tailMat);
      ring.position.set(s * 0.62, yTail, rz - 0.02);
      group.add(ring);
    }
  } else if (rs === 'supra') {
    for (const s of [-1, 1]) {
      addBox(group, 0.48, 0.14, 0.03, s * 0.54, yTail, rz + 0.008, darkMat);
      for (let i = 0; i < 3; i++) {
        const dot = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.044, 0.045, 14), tailMat);
        dot.rotation.x = Math.PI / 2;
        dot.position.set(s * (0.40 + i * 0.125), yTail, rz - 0.015);
        group.add(dot);
      }
    }
  } else if (rs === 'nsx') {
    addBox(group, width * 0.86, 0.15, 0.03, 0, yTail, rz + 0.008, darkMat);
    addBox(group, width * 0.82, 0.075, 0.05, 0, yTail, rz - 0.015, tailMat);
  } else if (rs === 'lambo') {
    addBox(group, width * 0.86, 0.20, 0.03, 0, yTail, rz + 0.008, darkMat);
    for (const s of [-1, 1]) {
      addBox(group, 0.36, 0.042, 0.05, s * 0.60, yTail, rz - 0.018, tailMat);
      addBox(group, 0.17, 0.036, 0.05, s * 0.46, yTail + 0.05, rz - 0.018, tailMat, 0, 0, s * -0.5);
      addBox(group, 0.17, 0.036, 0.05, s * 0.46, yTail - 0.05, rz - 0.018, tailMat, 0, 0, s * 0.5);
    }
  } else if (rs === 'rx7') {
    addBox(group, width * 0.84, 0.14, 0.03, 0, yTail, rz + 0.008, darkMat);
    for (const s of [-1, 1]) {
      for (const ox of [0.36, 0.54, 0.70]) {
        const dot = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.045, 14), tailMat);
        dot.rotation.x = Math.PI / 2;
        dot.position.set(s * ox, yTail, rz - 0.015);
        group.add(dot);
      }
    }
  } else if (rs === 'toyota86') {
    // GR86 black trim bar connecting C-blade LED taillights
    addBox(group, width * 0.82, 0.045, 0.03, 0, yTail + 0.02, rz + 0.006, darkMat);
    for (const s of [-1, 1]) {
      addBox(group, 0.34, 0.065, 0.05, s * 0.58, yTail, rz - 0.015, tailMat);
      addBox(group, 0.06, 0.11, 0.05, s * 0.74, yTail + 0.02, rz - 0.015, tailMat);
    }
  } else if (rs === 'bmw') {
    // BMW M4 sculpted L-shaped OLED tail light blades
    for (const s of [-1, 1]) {
      addBox(group, 0.44, 0.052, 0.05, s * 0.56, yTail - 0.02, rz - 0.015, tailMat);
      addBox(group, 0.24, 0.036, 0.05, s * 0.66, yTail + 0.035, rz - 0.015, tailMat);
      addBox(group, 0.05, 0.10, 0.05, s * 0.76, yTail + 0.01, rz - 0.015, tailMat);
    }
  } else if (rs === 'r8') {
    // Audi R8 full-width honeycomb rear grille + signature segmented LED tail bars
    addBox(group, width * 0.88, 0.22, 0.03, 0, yTail - 0.02, rz + 0.008, darkMat);
    for (const s of [-1, 1]) {
      addBox(group, 0.42, 0.048, 0.05, s * 0.58, yTail + 0.04, rz - 0.016, tailMat);
      for (let g = 0; g < 4; g++) {
        addBox(group, 0.026, 0.065, 0.052, s * (0.42 + g * 0.09), yTail - 0.01, rz - 0.016, tailMat);
      }
    }
  } else {
    for (const s of [-1, 1]) {
      addBox(group, 0.44, 0.082, 0.05, s * 0.56, yTail, rz - 0.015, tailMat);
      if (rs === 'camaro') {
        addBox(group, 0.18, 0.042, 0.05, s * 0.48, yTail - 0.06, rz - 0.015, tailMat);
      }
    }
    if (rs === 'amg') {
      addBox(group, width * 0.78, 0.036, 0.05, 0, yTail + 0.01, rz - 0.015, tailMat);
    }
  }

  return [tailMat];
}

function buildSpoiler(group, carDef, config, lowerInfo) {
  const sp = config.spoiler || 'stock';
  const finish = getFinish(config.finish);
  const bodyMat = makeMat(config.color, { roughness: finish.roughness, metalness: finish.metalness });
  const carbonMat = makeMat('#ffffff', { map: getCarbonTex(), roughness: 0.34, metalness: 0.45 });
  const width = lowerInfo.halfW * 2;
  const rearZ = lowerInfo.rearZ + 0.18;
  const deckY = lowerInfo.rearDeckY;
  const style = sp === 'stock' ? carDef.design.stockSpoiler : sp;

  if (style === 'lip' || style === 'duck') {
    addBox(group, width * 0.86, 0.085, 0.18, 0, deckY + 0.05, rearZ - 0.06, bodyMat, -0.35);
  } else if (style === 'ducktail') {
    addBox(group, width * 0.90, 0.17, 0.24, 0, deckY + 0.09, rearZ - 0.08, carbonMat, -0.52);
  } else if (style === 'supra_hoop') {
    addBox(group, width * 0.86, 0.075, 0.26, 0, deckY + 0.34, rearZ - 0.04, bodyMat, 0.12);
    for (const s of [-1, 1]) {
      addBox(group, 0.10, 0.36, 0.22, s * (width * 0.40), deckY + 0.16, rearZ, bodyMat, -0.2);
    }
  } else if (style === 'f40_box') {
    addBox(group, width * 0.94, 0.075, 0.32, 0, deckY + 0.44, rearZ - 0.04, bodyMat, 0.06);
    for (const s of [-1, 1]) {
      addBox(group, 0.11, 0.48, 0.38, s * (width * 0.44), deckY + 0.22, rearZ + 0.02, bodyMat);
    }
  } else if (style === 'nsx_wing' || style === 'gtr_wing') {
    addBox(group, width * 0.88, 0.06, 0.26, 0, deckY + 0.28, rearZ - 0.02, bodyMat, 0.10);
    for (const s of [-1, 1]) {
      addBox(group, 0.07, 0.28, 0.22, s * (width * 0.36), deckY + 0.14, rearZ, bodyMat);
    }
  } else if (style === 'gt_low') {
    addBox(group, width * 0.92, 0.055, 0.28, 0, deckY + 0.26, rearZ - 0.04, carbonMat, 0.12);
    for (const s of [-1, 1]) {
      addBox(group, 0.05, 0.28, 0.22, s * 0.32, deckY + 0.12, rearZ, carbonMat);
    }
  } else if (style === 'track_wing' || style === 'gt_carbon') {
    addBox(group, width * 0.98, 0.055, 0.32, 0, deckY + 0.38, rearZ - 0.08, carbonMat, 0.15);
    for (const s of [-1, 1]) {
      addBox(group, 0.045, 0.38, 0.20, s * 0.42, deckY + 0.19, rearZ, carbonMat, -0.18);
      addBox(group, 0.03, 0.20, 0.36, s * (width * 0.49), deckY + 0.36, rearZ - 0.08, carbonMat);
    }
  } else if (style === 'double_drift') {
    for (const [dy, dz] of [[0.26, 0], [0.46, -0.12]]) {
      addBox(group, width * 0.98, 0.045, 0.26, 0, deckY + dy, rearZ + dz, carbonMat, 0.16);
    }
    for (const s of [-1, 1]) {
      addBox(group, 0.045, 0.48, 0.22, s * 0.44, deckY + 0.22, rearZ - 0.04, carbonMat, -0.22);
      addBox(group, 0.03, 0.28, 0.34, s * (width * 0.49), deckY + 0.38, rearZ - 0.08, carbonMat);
    }
  } else if (style === 'big_wang') {
    addBox(group, width * 1.10, 0.06, 0.38, 0, deckY + 0.56, rearZ - 0.14, carbonMat, 0.18);
    for (const s of [-1, 1]) {
      addBox(group, 0.045, 0.58, 0.24, s * 0.48, deckY + 0.28, rearZ - 0.04, carbonMat, -0.24);
      addBox(group, 0.035, 0.30, 0.44, s * (width * 0.55), deckY + 0.54, rearZ - 0.14, carbonMat);
    }
  }
}

function buildAeroAddons(group, carDef, config, lowerInfo, cabInfo) {
  const carbonMat = makeMat('#ffffff', { map: getCarbonTex(), roughness: 0.36, metalness: 0.44 });
  const width = lowerInfo.halfW * 2;
  const fz = lowerInfo.frontZ;
  const wbHalf = carDef.dimensions.wheelbase * 0.5;
  const archR = carDef.dimensions.wheelRadius + 0.085;

  // Front Splitter
  if (config.splitter === 'carbon_lip' || config.splitter === 'pro_canards') {
    addBox(group, width * 0.98, 0.045, 0.34, 0, lowerInfo.groundY - 0.01, fz - 0.02, carbonMat);
    if (config.splitter === 'pro_canards') {
      for (const s of [-1, 1]) {
        addBox(group, 0.15, 0.03, 0.24, s * (lowerInfo.halfW + 0.02), lowerInfo.groundY + 0.15, fz - 0.26, carbonMat, 0, s * 0.28, s * 0.32);
        addBox(group, 0.13, 0.03, 0.20, s * (lowerInfo.halfW + 0.02), lowerInfo.groundY + 0.26, fz - 0.34, carbonMat, 0, s * 0.28, s * 0.30);
      }
    }
  }

  // Hood Add-ons (aligned flush with sloped hood surface)
  const hoodZ0 = cabInfo.zFront + 0.08;
  const hoodZ1 = lowerInfo.frontZ - 0.18;
  const hoodLen = Math.max(0.4, hoodZ1 - hoodZ0);
  const hoodZMid = (hoodZ0 + hoodZ1) * 0.5;
  const hoodYMid = (lowerInfo.beltY + lowerInfo.nosePeakY) * 0.5 + 0.025;
  const hoodPitch = Math.atan2(lowerInfo.beltY - lowerInfo.nosePeakY, hoodLen);

  if (config.hood === 'dual_vents') {
    const ventMat = makeMat('#0f131a', { roughness: 0.65, metalness: 0.4 });
    for (const s of [-1, 1]) {
      addBox(group, 0.26, 0.035, 0.42, s * 0.34, hoodYMid, hoodZMid, ventMat, hoodPitch);
    }
  } else if (config.hood === 'blower_intake') {
    const chromeMat = makeMat('#d2dce8', { roughness: 0.15, metalness: 0.94 });
    addBox(group, 0.54, 0.20, 0.64, 0, hoodYMid + 0.09, hoodZMid - 0.08, carbonMat, hoodPitch * 0.4);
    addBox(group, 0.44, 0.12, 0.08, 0, hoodYMid + 0.12, hoodZMid + 0.22, makeMat('#e63946', { emissive: '#660008', emissiveIntensity: 0.5 }));
    addBox(group, 0.48, 0.03, 0.12, 0, hoodYMid + 0.20, hoodZMid + 0.20, chromeMat);
  } else if (config.hood === 'gt_louvers') {
    for (let i = 0; i < 4; i++) {
      addBox(group, 0.86, 0.025, 0.07, 0, hoodYMid + 0.018, hoodZMid - 0.22 + i * 0.15, carbonMat, hoodPitch + 0.22);
    }
  }

  // Side Skirts (strictly between the wheel arches so rims are NEVER covered!)
  const sillLen = Math.max(0.8, carDef.dimensions.wheelbase - archR * 2.08);
  if (config.skirt === 'carbon_aero' || config.skirt === 'widebody_pro') {
    for (const s of [-1, 1]) {
      addBox(group, 0.12, 0.055, sillLen, s * (lowerInfo.halfW + 0.01), lowerInfo.groundY, 0, carbonMat);
      if (config.skirt === 'widebody_pro') {
        // Curved over-fender flare arcs ABOVE the wheels only!
        for (const wz of [wbHalf, -wbHalf]) {
          const arcGeom = new THREE.TorusGeometry(archR + 0.02, 0.055, 8, 20, Math.PI);
          arcGeom.rotateY(Math.PI / 2);
          const arc = new THREE.Mesh(arcGeom, carbonMat);
          arc.position.set(s * (lowerInfo.halfW + 0.015), carDef.dimensions.wheelRadius, wz);
          group.add(arc);
        }
      }
    }
  }
}

function buildExhaustsAndNitro(group, carDef, config, lowerInfo) {
  const chromeMat = makeMat('#cad3de', { roughness: 0.16, metalness: 0.95 });
  const darkInMat = makeMat('#0a0c10', { roughness: 0.9 });
  const style = config.exhaust || 'dual';
  const nitroHex = getNitroHex(config.nitroColor);
  const rz = lowerInfo.rearZ;
  const ey = lowerInfo.groundY + 0.10;

  let positions = [-0.48, 0.48];
  let pipeR = 0.058;
  if (style === 'quad') positions = [-0.62, -0.46, 0.46, 0.62];
  else if (style === 'center_triple') positions = [-0.14, 0, 0.14];
  else if (style === 'oval_rs') { positions = [-0.48, 0.48]; pipeR = 0.08; }

  const nitroFlames = [];
  for (const px of positions) {
    const tip = addCyl(group, pipeR, pipeR, 0.18, 14, px, ey, rz - 0.06, chromeMat, Math.PI / 2, 0, 0);
    if (style === 'oval_rs') tip.scale.set(1.35, 1, 0.85);
    addCyl(group, pipeR * 0.78, pipeR * 0.78, 0.05, 12, px, ey, rz - 0.14, darkInMat, Math.PI / 2, 0, 0);

    const flameGeom = new THREE.ConeGeometry(pipeR * 1.45, 1.35, 12, 1, true);
    flameGeom.rotateX(-Math.PI / 2);
    flameGeom.translate(0, 0, -0.68);
    const flameMat = new THREE.MeshBasicMaterial({
      color: nitroHex,
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const flame = new THREE.Mesh(flameGeom, flameMat);
    flame.position.set(px, ey, rz - 0.12);
    flame.visible = false;
    group.add(flame);
    nitroFlames.push(flame);
  }
  return nitroFlames;
}

export function buildCarMesh(carDef, carConfig, opts = {}) {
  const prevFast = activeFastShaders;
  activeFastShaders = !!opts.fastShaders;
  try {
  const config = { ...carDef.defaults, ...(carConfig || {}) };
  const finish = getFinish(config.finish);
  const tint = getTint(config.tint);

  const root = new THREE.Group();
  root.name = `car_${carDef.id}`;

  const bodyMat = makeMat(config.color, {
    metalness: finish.metalness,
    roughness: finish.roughness,
  });
  const carbonMat = makeMat('#ffffff', { map: getCarbonTex(), roughness: 0.36, metalness: 0.45 });
  const glassMat = makeMat(tint.hex, {
    metalness: 0.86,
    roughness: 0.10,
    transparent: true,
    opacity: Math.max(0.62, tint.opacity),
  });

  // 1) Sculpted lower body WITH circular wheel arch cutouts!
  const lowerInfo = buildLowerChassis(carDef, bodyMat);
  root.add(lowerInfo.mesh);

  // Dark inner wheel well drums so you never see through the chassis between wheels
  const wbHalf = carDef.dimensions.wheelbase * 0.5;
  const wellMat = makeMat('#0a0c10', { roughness: 0.92 });
  const wellR = carDef.dimensions.wheelRadius + 0.028;
  for (const s of [-1, 1]) {
    for (const wz of [wbHalf, -wbHalf]) {
      addCyl(root, wellR, wellR, 0.34, activeFastShaders ? 10 : 16, s * (lowerInfo.halfW - 0.25), carDef.dimensions.wheelRadius - 0.01, wz, wellMat, 0, 0, Math.PI / 2);
    }
  }

  // 2) Sleek tapered coupe greenhouse
  const cabInfo = buildSleekGreenhouse(root, carDef, bodyMat, glassMat, lowerInfo);

  // Side mirrors
  for (const s of [-1, 1]) {
    addBox(root, 0.20, 0.09, 0.13, s * (lowerInfo.halfW + 0.02), lowerInfo.beltY + 0.06, cabInfo.zFront - 0.18, bodyMat);
  }

  // Signature model-specific sculptural features
  if (carDef.design.sideblades) {
    for (const s of [-1, 1]) {
      addBox(root, 0.055, 0.50, 0.52, s * (lowerInfo.halfW + 0.008), lowerInfo.beltY - 0.08, -0.52, carbonMat);
    }
  }
  if (carDef.design.roofSnorkel) {
    addBox(root, 0.22, 0.12, 0.38, 0, cabInfo.roofY + 0.05, cabInfo.zRoofBack + 0.05, carbonMat);
    addBox(root, 0.035, 0.18, 0.72, 0, lowerInfo.beltY + 0.16, cabInfo.zRoofBack - 0.36, carbonMat, -0.22);
  }
  if (carDef.design.glassEngineBay) {
    addBox(root, 0.74, 0.05, 0.76, 0, lowerInfo.beltY + 0.02, -1.24, glassMat, -0.06);
    addBox(root, 0.42, 0.07, 0.52, 0, lowerInfo.beltY - 0.02, -1.24, makeMat('#c81e2b', { roughness: 0.35, metalness: 0.6 }), -0.06);
  }
  if (carDef.design.louveredRear) {
    addBox(root, 0.88, 0.04, 0.84, 0, lowerInfo.beltY + 0.01, -1.20, glassMat, -0.04);
    for (let i = 0; i < 6; i++) {
      addBox(root, 0.84, 0.022, 0.045, 0, lowerInfo.beltY + 0.03, -0.84 - i * 0.14, makeMat('#161920', { roughness: 0.5 }));
    }
    addBox(root, 0.42, 0.07, 0.46, 0, lowerInfo.beltY - 0.03, -1.20, makeMat('#cc1122', { roughness: 0.4 }));
  }

  // 3) Liveries & Paint Stripes
  buildLiveries(root, carDef, config, lowerInfo, cabInfo);

  // 4) Signature Front & Rear Fascias (flush OUTSIDE exact beveled bounding box!)
  buildFrontDetails(root, carDef, lowerInfo);
  const brakeLightMats = buildRearDetails(root, carDef, lowerInfo);

  // 5) Spoiler & Aero Parts
  buildSpoiler(root, carDef, config, lowerInfo);
  buildAeroAddons(root, carDef, config, lowerInfo, cabInfo);

  // 6) Exhausts & Nitro Flames
  const nitroFlames = buildExhaustsAndNitro(root, carDef, config, lowerInfo);

  // 7) Exposed Deep Wheels with Steering Pivots (flush with fender outer edge!)
  const r = carDef.dimensions.wheelRadius;
  const wheelW = 0.28;
  const trackHalfX = lowerInfo.halfW - 0.09;
  const wheels = [];
  const frontSteerPivots = [];
  const rimStyle = config.rimStyle || 'classic5';
  const rimColor = config.rimColor || '#c8d0dc';
  const calColor = config.caliperColor || '#e63946';

  for (const [isFront, wz] of [[true, wbHalf], [false, -wbHalf]]) {
    for (const [isLeft, wx] of [[true, trackHalfX], [false, -trackHalfX]]) {
      const wMesh = buildWheel(r, wheelW, rimStyle, rimColor, calColor, isLeft);
      if (isFront) {
        const pivot = new THREE.Group();
        pivot.position.set(wx, r, wz);
        pivot.add(wMesh);
        root.add(pivot);
        frontSteerPivots.push(pivot);
      } else {
        wMesh.position.set(wx, r, wz);
        root.add(wMesh);
      }
      wheels.push(wMesh);
    }
  }

  // 8) Soft Ground Contact Shadow
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(carDef.dimensions.width * 1.48, carDef.dimensions.length * 1.24),
    new THREE.MeshBasicMaterial({ map: getShadowTex(), transparent: true, opacity: 0.85, depthWrite: false })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.03;
  root.add(shadow);

  // 9) Soft Radial Underglow Neon (never a hard-edged rectangle!)
  const ugHex = getUnderglowHex(config.underglow);
  let underglowMesh = null;
  if (ugHex) {
    underglowMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(carDef.dimensions.width * 1.75, carDef.dimensions.length * 1.28),
      new THREE.MeshBasicMaterial({
        map: getGlowTex(),
        color: ugHex,
        transparent: true,
        opacity: 0.62,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    underglowMesh.rotation.x = -Math.PI / 2;
    underglowMesh.position.y = 0.045;
    root.add(underglowMesh);
  }

  function updateFX(dt, fx = {}) {
    const { speed = 0, steerAngle = 0, braking = false, nitro = false, revBurst = 0 } = fx;
    const wheelOmega = speed / Math.max(0.2, r);
    for (const w of wheels) w.rotation.x += wheelOmega * dt;
    for (const p of frontSteerPivots) p.rotation.y = steerAngle;

    const targetBrake = braking ? 4.4 : 2.2;
    for (const bm of brakeLightMats) {
      bm.emissiveIntensity += (targetBrake - bm.emissiveIntensity) * Math.min(1, dt * 12);
    }

    const flameActive = nitro || revBurst > 0.05;
    const flicker = 0.82 + Math.random() * 0.45;
    for (const fl of nitroFlames) {
      fl.visible = flameActive;
      if (flameActive) {
        const power = nitro ? 1.15 : revBurst * 0.8;
        fl.scale.set(0.95 + power * 0.35, 0.95 + power * 0.35, Math.max(0.3, power * flicker));
        fl.material.opacity = Math.min(0.95, 0.55 + power * 0.4);
      }
    }

    if (underglowMesh) {
      underglowMesh.material.opacity = 0.55 + (nitro ? 0.25 : 0);
    }
  }

  function dispose() {
    root.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) {
        if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
        else obj.material.dispose();
      }
    });
  }

  return {
    group: root,
    wheels,
    frontSteerPivots,
    nitroFlames,
    brakeLightMats,
    underglowMesh,
    updateFX,
    dispose,
  };
  } finally {
    activeFastShaders = prevFast;
  }
}
