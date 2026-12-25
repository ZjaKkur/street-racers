import * as THREE from 'three';

function createAsphaltTexture(asphaltHex, wet = false, low = false) {
  const sz = low ? 256 : 512;
  const c = document.createElement('canvas');
  c.width = sz;
  c.height = sz;
  const ctx = c.getContext('2d');
  ctx.fillStyle = asphaltHex;
  ctx.fillRect(0, 0, sz, sz);
  const scale = sz / 512;

  // Subtle mineral grain
  const dots = low ? 1400 : 6500;
  for (let i = 0; i < dots; i++) {
    const x = Math.random() * sz;
    const y = Math.random() * sz;
    const v = wet ? 20 + Math.random() * 48 : 38 + Math.random() * 52;
    ctx.fillStyle = `rgba(${v},${v},${v + (wet ? 8 : 0)},0.22)`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Subtle tire rubber racing grooves
  ctx.fillStyle = wet ? 'rgba(0,0,0,0.22)' : 'rgba(10,12,16,0.16)';
  ctx.fillRect(105 * scale, 0, 68 * scale, sz);
  ctx.fillRect(339 * scale, 0, 68 * scale, sz);

  // Wet sheen longitudinal streak
  if (wet) {
    const g = ctx.createLinearGradient(0, 0, sz, 0);
    g.addColorStop(0, 'rgba(120,170,255,0)');
    g.addColorStop(0.5, 'rgba(160,205,255,0.08)');
    g.addColorStop(1, 'rgba(120,170,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, sz, sz);
  }

  // Crisp outer white edge lines
  ctx.fillStyle = 'rgba(240,244,248,0.88)';
  ctx.fillRect(16 * scale, 0, 12 * scale, sz);
  ctx.fillRect(484 * scale, 0, 12 * scale, sz);

  // Center dashed line
  ctx.fillStyle = wet ? 'rgba(255,210,85,0.78)' : 'rgba(240,244,248,0.72)';
  ctx.fillRect(251 * scale, 40 * scale, 10 * scale, 160 * scale);
  ctx.fillRect(251 * scale, 296 * scale, 10 * scale, 160 * scale);

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = low ? 1 : 4;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createWindowBuildingTexture(palette = ['#ffe7a8', '#8ad4ff', '#ffffff']) {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#121824';
  ctx.fillRect(0, 0, 128, 256);
  for (let y = 10; y < 246; y += 16) {
    for (let x = 8; x < 120; x += 14) {
      if (Math.random() < 0.56) {
        ctx.fillStyle = palette[Math.floor(Math.random() * palette.length)];
        ctx.globalAlpha = 0.55 + Math.random() * 0.4;
        ctx.fillRect(x, y, 8, 9);
      }
    }
  }
  ctx.globalAlpha = 1;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createCheckeredTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext('2d');
  for (let y = 0; y < 4; y++) {
    for (let x = 0; x < 16; x++) {
      ctx.fillStyle = (x + y) % 2 === 0 ? '#f8fafc' : '#111419';
      ctx.fillRect(x * 16, y * 16, 16, 16);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSkyDome(topHex, bottomHex, isNight = false, low = false) {
  const c = document.createElement('canvas');
  c.width = 32;
  c.height = 256;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, topHex);
  g.addColorStop(0.55, bottomHex);
  g.addColorStop(1, bottomHex);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 32, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide, fog: false, depthWrite: false });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1, low ? 14 : 24, low ? 10 : 16), mat);
  if (isNight && !low) {
    // Add subtle crisp stars on normalized unit sphere (scales with dome!)
    const pts = [];
    for (let i = 0; i < 420; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI * 0.44;
      const r = 0.94;
      pts.push(r * Math.sin(phi) * Math.cos(theta), r * Math.cos(phi), r * Math.sin(phi) * Math.sin(theta));
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    const sm = new THREE.PointsMaterial({ color: '#dbeafe', size: 2.8, sizeAttenuation: true, fog: false });
    dome.add(new THREE.Points(sg, sm));
  }
  return dome;
}

function sampleTrackSpline(points, count = 600) {
  const curve = new THREE.CatmullRomCurve3(
    points.map((p) => new THREE.Vector3(p[0], p[1], p[2])),
    true,
    'centripetal'
  );
  const totalLength = curve.getLength();
  const up = new THREE.Vector3(0, 1, 0);
  const samples = [];

  for (let i = 0; i < count; i++) {
    const u = i / count;
    const pos = curve.getPointAt(u);
    const tangent = curve.getTangentAt(u).normalize();
    const right = new THREE.Vector3().crossVectors(tangent, up).normalize();
    const normal = new THREE.Vector3().crossVectors(right, tangent).normalize();
    samples.push({
      pos,
      tangent,
      right,
      normal,
      s: u * totalLength,
      u,
      curvature: 0,
    });
  }

  for (let i = 0; i < count; i++) {
    const prev = samples[(i - 1 + count) % count].tangent;
    const next = samples[(i + 1) % count].tangent;
    const dTan = new THREE.Vector3().subVectors(next, prev);
    const ds = (2 * totalLength) / count;
    // Signed curvature around up axis (positive = right turn)
    const crossY = prev.z * next.x - prev.x * next.z;
    samples[i].curvature = (dTan.length() / ds) * (crossY >= 0 ? 1 : -1);
  }

  return { curve, samples, totalLength };
}

function buildRibbonGeometry(samples, offsetLeft, offsetRight, yOffset, uvRepeatPerMeter = 0.04) {
  const n = samples.length;
  const positions = new Float32Array((n + 1) * 2 * 3);
  const normals = new Float32Array((n + 1) * 2 * 3);
  const uvs = new Float32Array((n + 1) * 2 * 2);
  const indices = [];

  for (let i = 0; i <= n; i++) {
    const smp = samples[i % n];
    const dist = i === n ? samples[n - 1].s + smp.pos.distanceTo(samples[n - 1].pos) : smp.s;
    const v = dist * uvRepeatPerMeter;

    const pL = smp.pos.clone().addScaledVector(smp.right, offsetLeft);
    pL.y += yOffset;
    const pR = smp.pos.clone().addScaledVector(smp.right, offsetRight);
    pR.y += yOffset;

    const base = i * 2;
    positions[base * 3] = pL.x;
    positions[base * 3 + 1] = pL.y;
    positions[base * 3 + 2] = pL.z;
    positions[(base + 1) * 3] = pR.x;
    positions[(base + 1) * 3 + 1] = pR.y;
    positions[(base + 1) * 3 + 2] = pR.z;

    normals[base * 3] = 0;
    normals[base * 3 + 1] = 1;
    normals[base * 3 + 2] = 0;
    normals[(base + 1) * 3] = 0;
    normals[(base + 1) * 3 + 1] = 1;
    normals[(base + 1) * 3 + 2] = 0;

    uvs[base * 2] = 0;
    uvs[base * 2 + 1] = v;
    uvs[(base + 1) * 2] = 1;
    uvs[(base + 1) * 2 + 1] = v;

    if (i < n) {
      const a = base;
      const b = base + 1;
      const c = base + 2;
      const d = base + 3;
      indices.push(a, b, c, b, d, c);
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geom.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geom.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  return geom;
}

function buildBarrierWall(samples, lateralOffset, height, thickness, mat) {
  const n = samples.length;
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let i = 0; i <= n; i++) {
    const smp = samples[i % n];
    const basePos = smp.pos.clone().addScaledVector(smp.right, lateralOffset);
    const inDir = lateralOffset >= 0 ? -1 : 1;
    const pInB = basePos.clone().addScaledVector(smp.right, inDir * thickness * 0.5);
    const pInT = pInB.clone();
    pInT.y += height;
    const pOutT = basePos.clone().addScaledVector(smp.right, -inDir * thickness * 0.5);
    pOutT.y += height;
    const pOutB = basePos.clone().addScaledVector(smp.right, -inDir * thickness * 0.5);

    const v = i * 0.25;
    positions.push(
      pInB.x, pInB.y, pInB.z,
      pInT.x, pInT.y, pInT.z,
      pOutT.x, pOutT.y, pOutT.z,
      pOutB.x, pOutB.y, pOutB.z
    );
    uvs.push(0, v, 1, v, 2, v, 3, v);

    if (i < n) {
      const a = i * 4;
      const b = (i + 1) * 4;
      // Inner face, top face, outer face
      if (lateralOffset >= 0) {
        indices.push(a, a + 1, b, b, a + 1, b + 1);
        indices.push(a + 1, a + 2, b + 1, b + 1, a + 2, b + 2);
        indices.push(a + 2, a + 3, b + 2, b + 2, a + 3, b + 3);
      } else {
        indices.push(a, b, a + 1, b, b + 1, a + 1);
        indices.push(a + 1, b + 1, a + 2, b + 1, b + 2, a + 2);
        indices.push(a + 2, b + 2, a + 3, b + 2, b + 3, a + 3);
      }
    }
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  return new THREE.Mesh(g, mat);
}

function makeTrackMat(color, props = {}, fastShaders = false) {
  if (fastShaders) {
    const lambertProps = { color };
    if (props.map) lambertProps.map = props.map;
    if (props.emissive) lambertProps.emissive = props.emissive;
    if (props.emissiveMap) lambertProps.emissiveMap = props.emissiveMap;
    if (props.emissiveIntensity !== undefined) lambertProps.emissiveIntensity = props.emissiveIntensity;
    if (props.side !== undefined) lambertProps.side = props.side;
    if (props.transparent !== undefined) lambertProps.transparent = props.transparent;
    if (props.opacity !== undefined) lambertProps.opacity = props.opacity;
    return new THREE.MeshLambertMaterial(lambertProps);
  }
  return new THREE.MeshStandardMaterial({ color, ...props });
}

function buildCurbs(group, samples, halfW, theme, fastShaders = false) {
  const curbW = 1.15;
  const matA = makeTrackMat(theme.curbA, { roughness: 0.72 }, fastShaders);
  const matB = makeTrackMat(theme.curbB, { roughness: 0.72 }, fastShaders);
  const segGeom = new THREE.BoxGeometry(curbW, 0.22, 4.4);

  const instA = new THREE.InstancedMesh(segGeom, matA, samples.length);
  const instB = new THREE.InstancedMesh(segGeom, matB, samples.length);
  let ca = 0;
  let cb = 0;
  const dummy = new THREE.Object3D();

  for (let i = 0; i < samples.length; i += 2) {
    const s = samples[i];
    const yaw = Math.atan2(s.tangent.x, s.tangent.z);
    for (const side of [-1, 1]) {
      const p = s.pos.clone().addScaledVector(s.right, side * (halfW + curbW * 0.45));
      dummy.position.set(p.x, p.y + 0.05, p.z);
      dummy.rotation.set(0, yaw, 0);
      dummy.updateMatrix();
      if (((i / 2) | 0) % 2 === 0) {
        if (ca < instA.count) instA.setMatrixAt(ca++, dummy.matrix);
      } else {
        if (cb < instB.count) instB.setMatrixAt(cb++, dummy.matrix);
      }
    }
  }
  instA.count = ca;
  instB.count = cb;
  group.add(instA, instB);
}

function buildStartGantry(group, samples, halfW, fastShaders = false) {
  const s = samples[0];
  const yaw = Math.atan2(s.tangent.x, s.tangent.z);
  const gantry = new THREE.Group();
  gantry.position.copy(s.pos);
  gantry.rotation.y = yaw;

  // Checkered finish strip flush on asphalt
  const strip = new THREE.Mesh(
    new THREE.PlaneGeometry(halfW * 2, 4.2),
    new THREE.MeshBasicMaterial({ map: createCheckeredTexture() })
  );
  strip.rotation.x = -Math.PI / 2;
  strip.position.y = 0.08;
  gantry.add(strip);

  const trussMat = makeTrackMat('#1b2029', { metalness: 0.72, roughness: 0.35 }, fastShaders);
  const redMat = makeTrackMat('#e63946', { emissive: '#e63946', emissiveIntensity: 0.75 }, fastShaders);
  const pillarH = 10.5;

  for (const side of [-1, 1]) {
    const p = new THREE.Mesh(new THREE.BoxGeometry(1.1, pillarH, 1.4), trussMat);
    p.position.set(side * (halfW + 2.2), pillarH / 2, 0);
    gantry.add(p);
  }
  const beam = new THREE.Mesh(new THREE.BoxGeometry(halfW * 2 + 5.6, 2.2, 1.6), trussMat);
  beam.position.set(0, pillarH - 0.8, 0);
  gantry.add(beam);

  const bar = new THREE.Mesh(new THREE.BoxGeometry(halfW * 1.9, 0.38, 1.72), redMat);
  bar.position.set(0, pillarH - 1.6, 0);
  gantry.add(bar);

  // Starting light pods hanging below beam
  const podMat = makeTrackMat('#111419', { roughness: 0.5 }, fastShaders);
  const lightMats = [];
  for (let i = -2; i <= 2; i++) {
    const pod = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.4, 0.5), podMat);
    pod.position.set(i * 1.5, pillarH - 2.6, 0.35);
    gantry.add(pod);
    const lm = new THREE.MeshBasicMaterial({ color: '#2b1214' });
    const bulb = new THREE.Mesh(new THREE.CircleGeometry(0.28, 12), lm);
    bulb.position.set(i * 1.5, pillarH - 2.6, 0.62);
    gantry.add(bulb);
    const bulbBack = new THREE.Mesh(new THREE.CircleGeometry(0.28, 12), lm);
    bulbBack.rotation.y = Math.PI;
    bulbBack.position.set(i * 1.5, pillarH - 2.6, 0.08);
    gantry.add(bulbBack);
    lightMats.push(lm);
  }

  group.add(gantry);
  return lightMats;
}

function buildCornerChevrons(group, samples, halfW, fastShaders = false) {
  const mat = new THREE.MeshBasicMaterial({ color: '#ffae00' });
  const boardMat = makeTrackMat('#111419', { roughness: 0.6 }, fastShaders);
  const dummy = new THREE.Object3D();
  const positions = [];

  for (let i = 0; i < samples.length; i += 6) {
    const s = samples[i];
    if (Math.abs(s.curvature) > 0.0052) {
      const outerSide = s.curvature > 0 ? -1 : 1; // outside of curve
      const p = s.pos.clone().addScaledVector(s.right, outerSide * (halfW + 3.0));
      positions.push({ p, yaw: Math.atan2(s.tangent.x, s.tangent.z) });
    }
  }
  if (!positions.length) return;
  const instBoard = new THREE.InstancedMesh(new THREE.BoxGeometry(2.6, 1.15, 0.2), boardMat, positions.length);
  const instStrip = new THREE.InstancedMesh(new THREE.BoxGeometry(1.8, 0.32, 0.24), mat, positions.length);
  positions.forEach(({ p, yaw }, idx) => {
    dummy.position.set(p.x, p.y + 1.9, p.z);
    dummy.rotation.set(0, yaw, 0);
    dummy.updateMatrix();
    instBoard.setMatrixAt(idx, dummy.matrix);
    instStrip.setMatrixAt(idx, dummy.matrix);
  });
  group.add(instBoard, instStrip);
}

function scatterPropsAlongTrack(group, samples, halfW, opts) {
  const { count, minDist, maxDist, builder } = opts;
  const dummy = new THREE.Object3D();
  const chosen = [];
  for (let i = 0; i < count; i++) {
    const smp = samples[Math.floor((i / count) * samples.length) % samples.length];
    const side = i % 2 === 0 ? 1 : -1;
    const dist = halfW + minDist + Math.random() * (maxDist - minDist);
    const pos = smp.pos.clone().addScaledVector(smp.right, side * dist);
    chosen.push({ pos, smp, side });
  }
  builder(group, chosen, dummy);
}

function buildScenery(group, trackDef, samples, halfW, graphics = {}) {
  const { theme } = trackDef;
  const sc = theme.scenery;
  const animated = [];
  const density = graphics.sceneryDensity || 'medium';
  const propMul = density === 'low' ? 0.35 : density === 'medium' ? 0.65 : 1.0;
  const fastShaders = graphics.shaderQuality === 'fast';

  // Ground plane
  const groundMat = makeTrackMat(theme.groundColor, { roughness: 0.94, metalness: 0.04 }, fastShaders);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(2800, 2800), groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = theme.scenery === 'tokyo' ? -8 : -0.6;
  group.add(ground);

  // Water plane for coastal/bay tracks
  if (['italy', 'monaco', 'miami', 'singapore', 'tokyo'].includes(sc)) {
    const waterMat = makeTrackMat(theme.waterColor, { roughness: 0.22, metalness: 0.55 }, fastShaders);
    const water = new THREE.Mesh(new THREE.PlaneGeometry(3000, 3000), waterMat);
    water.rotation.x = -Math.PI / 2;
    water.position.y = theme.waterLevel;
    group.add(water);
  }

  // Track support deck beneath elevated road sections (important for Miami bridge & Tokyo Wangan & elevation changes)
  const deckMat = makeTrackMat('#2b303a', { roughness: 0.85, side: THREE.DoubleSide }, fastShaders);
  const pillarMat = makeTrackMat('#3b424f', { roughness: 0.85 }, fastShaders);
  const pillarInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(1.1, 1.35, 24, 8), pillarMat, Math.ceil(samples.length / 10));
  const dummy = new THREE.Object3D();
  let pCount = 0;
  for (let i = 0; i < samples.length; i += 10) {
    const s = samples[i];
    if (s.pos.y > 1.8) {
      dummy.position.set(s.pos.x, s.pos.y - 12.8, s.pos.z);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      pillarInst.setMatrixAt(pCount++, dummy.matrix);
    }
  }
  pillarInst.count = pCount;
  if (pCount > 0) group.add(pillarInst);

  // Add subtle skirt/embankment under road ribbon so edges never look paper-thin
  group.add(buildRibbonGeometryMesh(samples, -halfW - 2.4, halfW + 2.4, -0.35, deckMat));

  // Optional tunnel (Monaco)
  if (theme.tunnelRange) {
    const [u0, u1] = theme.tunnelRange;
    const tMat = makeTrackMat('#2a2e38', { roughness: 0.9, side: THREE.DoubleSide }, fastShaders);
    const lightMat = new THREE.MeshBasicMaterial({ color: '#ffe5aa' });
    for (let i = 0; i < samples.length; i += 3) {
      const s = samples[i];
      if (s.u >= u0 && s.u <= u1) {
        const yaw = Math.atan2(s.tangent.x, s.tangent.z);
        const arch = new THREE.Mesh(new THREE.BoxGeometry(halfW * 2 + 6, 1.4, 8.2), tMat);
        arch.position.set(s.pos.x, s.pos.y + 8.5, s.pos.z);
        arch.rotation.y = yaw;
        group.add(arch);
        for (const side of [-1, 1]) {
          const wp = s.pos.clone().addScaledVector(s.right, side * (halfW + 2.8));
          const wall = new THREE.Mesh(new THREE.BoxGeometry(1.2, 8.6, 8.2), tMat);
          wall.position.set(wp.x, wp.y + 4.2, wp.z);
          wall.rotation.y = yaw;
          group.add(wall);
        }
        if (i % 9 === 0) {
          const strip = new THREE.Mesh(new THREE.BoxGeometry(halfW * 0.9, 0.25, 3.0), lightMat);
          strip.position.set(s.pos.x, s.pos.y + 7.75, s.pos.z);
          strip.rotation.y = yaw;
          group.add(strip);
        }
      }
    }
  }

  // Optional cable-stayed bridge arches (Miami)
  if (theme.bridgeRange) {
    const [u0, u1] = theme.bridgeRange;
    const midU = (u0 + u1) * 0.5;
    const midIdx = Math.floor(midU * samples.length) % samples.length;
    const s = samples[midIdx];
    const yaw = Math.atan2(s.tangent.x, s.tangent.z);
    const towerMat = makeTrackMat('#e8edf2', { roughness: 0.45 }, fastShaders);
    const cableMat = new THREE.MeshBasicMaterial({ color: '#99f6ff' });
    const archGroup = new THREE.Group();
    archGroup.position.copy(s.pos);
    archGroup.rotation.y = yaw;
    for (const side of [-1, 1]) {
      const pylon = new THREE.Mesh(new THREE.BoxGeometry(2.6, 48, 3.2), towerMat);
      pylon.position.set(side * (halfW + 4.2), 20, 0);
      archGroup.add(pylon);
      for (let k = 1; k <= 5; k++) {
        const c = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 44, 6), cableMat);
        c.position.set(side * (halfW + 3.8), 18, k * 14);
        c.rotation.x = 0.65;
        archGroup.add(c);
        const c2 = c.clone();
        c2.position.z = -k * 14;
        c2.rotation.x = -0.65;
        archGroup.add(c2);
      }
    }
    const cross = new THREE.Mesh(new THREE.BoxGeometry(halfW * 2 + 12, 2.2, 2.8), towerMat);
    cross.position.set(0, 39, 0);
    archGroup.add(cross);
    group.add(archGroup);
  }

  // Regional Instanced Trees / Buildings / Landmarks
  if (sc === 'italy' || sc === 'germany' || sc === 'brazil') {
    const isCypress = sc === 'italy';
    const trunkMat = makeTrackMat('#4d3726', { roughness: 0.95 }, fastShaders);
    const foliageColor = sc === 'italy' ? '#2c5933' : sc === 'germany' ? '#1b3b28' : '#2d7a36';
    const foliageMat = makeTrackMat(foliageColor, { roughness: 0.9 }, fastShaders);
    const treeCount = Math.max(40, Math.round((sc === 'germany' ? 280 : 180) * propMul));
    const trunkInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.35, 0.55, 4.5, 6), trunkMat, treeCount);
    const crownGeom = isCypress
      ? new THREE.ConeGeometry(1.7, 13, 7)
      : new THREE.ConeGeometry(4.4, 12, 7);
    const crownInst = new THREE.InstancedMesh(crownGeom, foliageMat, treeCount);

    scatterPropsAlongTrack(group, samples, halfW, {
      count: treeCount,
      minDist: 10,
      maxDist: 95,
      builder: (_, pts, d) => {
        pts.forEach(({ pos }, idx) => {
          const scY = 0.8 + Math.random() * 0.7;
          d.position.set(pos.x, pos.y + 2.2 * scY, pos.z);
          d.scale.set(1, scY, 1);
          d.rotation.set(0, Math.random() * Math.PI, 0);
          d.updateMatrix();
          trunkInst.setMatrixAt(idx, d.matrix);
          d.position.set(pos.x, pos.y + (isCypress ? 9.5 : 8.5) * scY, pos.z);
          d.updateMatrix();
          crownInst.setMatrixAt(idx, d.matrix);
        });
      },
    });
    group.add(trunkInst, crownInst);

    // Distant grandstands near start/finish
    const standMat = makeTrackMat(sc === 'brazil' ? '#facc15' : '#e2e8f0', { roughness: 0.75 }, fastShaders);
    const roofMat = makeTrackMat('#1e2430', { roughness: 0.65 }, fastShaders);
    const s0 = samples[0];
    const yaw0 = Math.atan2(s0.tangent.x, s0.tangent.z);
    const standPos = s0.pos.clone().addScaledVector(s0.right, -(halfW + 18));
    const stand = new THREE.Group();
    stand.position.copy(standPos);
    stand.rotation.y = yaw0;
    const base = new THREE.Mesh(new THREE.BoxGeometry(14, 10, 72), standMat);
    base.position.y = 5;
    stand.add(base);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(18, 1.2, 74), roofMat);
    roof.position.set(2, 13.5, 0);
    stand.add(roof);
    group.add(stand);

    // Add coastal villas for Italy
    if (sc === 'italy') {
      const villaMat = makeTrackMat('#e6c5a3', { roughness: 0.85 }, fastShaders);
      const tileMat = makeTrackMat('#a84a2d', { roughness: 0.9 }, fastShaders);
      for (let i = 20; i < samples.length; i += 48) {
        const s = samples[i];
        const vp = s.pos.clone().addScaledVector(s.right, halfW + 40 + Math.random() * 25);
        const h = 10 + Math.random() * 12;
        const v = new THREE.Mesh(new THREE.BoxGeometry(14, h, 16), villaMat);
        v.position.set(vp.x, vp.y + h / 2, vp.z);
        const r = new THREE.Mesh(new THREE.ConeGeometry(12, 4.5, 4), tileMat);
        r.rotation.y = Math.PI / 4;
        r.position.set(vp.x, vp.y + h + 2.2, vp.z);
        group.add(v, r);
      }
    }
  } else if (sc === 'miami') {
    // Realistic multi-frond palm trees + pastel Art-Deco hotels
    const trunkMat = makeTrackMat('#6e5238', { roughness: 0.95 }, fastShaders);
    const leafMat = makeTrackMat('#2b8a4e', { roughness: 0.85, side: THREE.DoubleSide }, fastShaders);
    const palmCount = Math.max(30, Math.round(120 * propMul));
    const tInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.26, 0.48, 13, 6), trunkMat, palmCount);
    const frondGeom = new THREE.ConeGeometry(0.85, 5.2, 4);
    frondGeom.rotateX(Math.PI / 2);
    frondGeom.translate(0, 0, 2.4);
    const fInst = new THREE.InstancedMesh(frondGeom, leafMat, palmCount * 6);
    scatterPropsAlongTrack(group, samples, halfW, {
      count: palmCount,
      minDist: 7,
      maxDist: 38,
      builder: (_, pts, d) => {
        pts.forEach(({ pos }, idx) => {
          const sy = 0.82 + Math.random() * 0.48;
          d.position.set(pos.x, pos.y + 6.5 * sy, pos.z);
          d.scale.set(1, sy, 1);
          d.rotation.set(0.04, Math.random() * 6, 0.03);
          d.updateMatrix();
          tInst.setMatrixAt(idx, d.matrix);
          for (let f = 0; f < 6; f++) {
            const ang = (f / 6) * Math.PI * 2 + idx * 0.3;
            d.position.set(pos.x, pos.y + 13.0 * sy, pos.z);
            d.scale.set(1, 0.35, 1);
            d.rotation.set(0.42, ang, 0);
            d.updateMatrix();
            fInst.setMatrixAt(idx * 6 + f, d.matrix);
          }
        });
      },
    });
    group.add(tInst, fInst);

    const bTex = createWindowBuildingTexture(['#ffe5b4', '#9ceeff', '#ffb6d2']);
    const bMat = makeTrackMat('#e8d8df', { map: bTex, roughness: 0.45 }, fastShaders);
    for (let i = 0; i < samples.length; i += 24) {
      const s = samples[i];
      if (theme.bridgeRange && s.u >= theme.bridgeRange[0] && s.u <= theme.bridgeRange[1]) continue;
      const bp = s.pos.clone().addScaledVector(s.right, -(halfW + 45 + Math.random() * 30));
      const h = 28 + Math.random() * 68;
      const m = new THREE.Mesh(new THREE.BoxGeometry(22, h, 24), bMat);
      m.position.set(bp.x, bp.y + h / 2, bp.z);
      group.add(m);
    }
  } else if (sc === 'monaco') {
    // Terraced Riviera buildings + glowing yachts in harbor
    const bTex = createWindowBuildingTexture(['#ffe29e', '#fff4d4']);
    const bMat = makeTrackMat('#d8c5b4', { map: bTex, roughness: 0.6 }, fastShaders);
    const yachtMat = makeTrackMat('#f4f7fb', { roughness: 0.28, metalness: 0.2 }, fastShaders);
    for (let i = 0; i < samples.length; i += 18) {
      const s = samples[i];
      const bp = s.pos.clone().addScaledVector(s.right, -(halfW + 26 + Math.random() * 30));
      const h = 18 + Math.random() * 44;
      const m = new THREE.Mesh(new THREE.BoxGeometry(18, h, 20), bMat);
      m.position.set(bp.x, bp.y + h / 2, bp.z);
      group.add(m);
    }
    // Docked yachts inside harbor loop
    for (let i = 0; i < 14; i++) {
      const ang = (i / 14) * Math.PI * 2;
      const rr = 90 + Math.random() * 115;
      const y = new THREE.Group();
      y.position.set(Math.cos(ang) * rr, theme.waterLevel + 1.2, Math.sin(ang) * rr);
      y.rotation.y = ang + Math.PI / 2;
      const hull = new THREE.Mesh(new THREE.BoxGeometry(6, 2.6, 22), yachtMat);
      const deck = new THREE.Mesh(new THREE.BoxGeometry(4.6, 2.8, 12), yachtMat);
      deck.position.set(0, 2.5, -1);
      y.add(hull, deck);
      group.add(y);
    }
  } else if (sc === 'tokyo' || sc === 'singapore') {
    // Dense illuminated skyscrapers
    const bTex = createWindowBuildingTexture(
      sc === 'tokyo' ? ['#8ad4ff', '#ffbb66', '#ff6470', '#ffffff'] : ['#b6e4ff', '#ffeaa7', '#ffffff']
    );
    const bMat = makeTrackMat(
      '#ffffff',
      {
        map: bTex,
        emissiveMap: bTex,
        emissive: '#ffffff',
        emissiveIntensity: 0.72,
        roughness: 0.3,
        metalness: 0.6,
      },
      fastShaders
    );
    const bCount = Math.max(28, Math.round(96 * propMul));
    const bInst = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), bMat, bCount);
    scatterPropsAlongTrack(group, samples, halfW, {
      count: bCount,
      minDist: 28,
      maxDist: 140,
      builder: (_, pts, d) => {
        pts.forEach(({ pos }, idx) => {
          const w = 18 + Math.random() * 24;
          const h = 45 + Math.random() * 140;
          d.position.set(pos.x, h / 2 - 12, pos.z);
          d.scale.set(w, h, w);
          d.rotation.set(0, Math.random() * 0.4, 0);
          d.updateMatrix();
          bInst.setMatrixAt(idx, d.matrix);
        });
      },
    });
    group.add(bInst);

    // Street lamps / floodlights lining track
    const poleMat = makeTrackMat('#333a45', { roughness: 0.5, metalness: 0.7 }, fastShaders);
    const glowMat = new THREE.MeshBasicMaterial({ color: sc === 'tokyo' ? '#ffb74d' : '#eef6ff' });
    const lampCount = Math.floor(samples.length / 8);
    const poleInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.18, 0.25, 11, 6), poleMat, lampCount);
    const bulbInst = new THREE.InstancedMesh(new THREE.BoxGeometry(2.6, 0.38, 0.9), glowMat, lampCount);
    for (let i = 0; i < lampCount; i++) {
      const s = samples[(i * 8) % samples.length];
      const side = i % 2 === 0 ? 1 : -1;
      const p = s.pos.clone().addScaledVector(s.right, side * (halfW + 3.2));
      dummy.position.set(p.x, p.y + 5.5, p.z);
      dummy.rotation.set(0, Math.atan2(s.tangent.x, s.tangent.z), 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      poleInst.setMatrixAt(i, dummy.matrix);
      const pb = s.pos.clone().addScaledVector(s.right, side * (halfW + 1.8));
      dummy.position.set(pb.x, pb.y + 11, pb.z);
      dummy.updateMatrix();
      bulbInst.setMatrixAt(i, dummy.matrix);
    }
    group.add(poleInst, bulbInst);

    // Iconic Landmarks!
    if (sc === 'tokyo') {
      // Glowing red-white Tokyo Tower landmark inside city skyline
      const tGroup = new THREE.Group();
      tGroup.position.set(20, -10, -40);
      const redGlow = makeTrackMat('#ff3b30', { emissive: '#ff2b20', emissiveIntensity: 0.75 }, fastShaders);
      const whiteGlow = makeTrackMat('#f8fafc', { emissive: '#ffe4c4', emissiveIntensity: 0.55 }, fastShaders);
      const seg1 = new THREE.Mesh(new THREE.CylinderGeometry(16, 40, 80, 4), redGlow);
      seg1.position.y = 40;
      const obs1 = new THREE.Mesh(new THREE.BoxGeometry(36, 9, 36), whiteGlow);
      obs1.position.y = 78;
      const seg2 = new THREE.Mesh(new THREE.CylinderGeometry(6, 15, 75, 4), redGlow);
      seg2.position.y = 118;
      const obs2 = new THREE.Mesh(new THREE.BoxGeometry(16, 7, 16), whiteGlow);
      obs2.position.y = 152;
      const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 4.5, 58, 6), whiteGlow);
      spire.position.y = 184;
      tGroup.add(seg1, obs1, seg2, obs2, spire);
      group.add(tGroup);
    } else if (sc === 'singapore') {
      // Rotating illuminated Giant Ferris Wheel ("Singapore Flyer")
      const wheelWrap = new THREE.Group();
      wheelWrap.position.set(-40, 58, 20);
      const rimMat = new THREE.MeshBasicMaterial({ color: '#a5f3fc' });
      const ring = new THREE.Mesh(new THREE.TorusGeometry(48, 1.8, 10, 40), rimMat);
      const innerRing = new THREE.Mesh(new THREE.TorusGeometry(36, 0.8, 8, 36), new THREE.MeshBasicMaterial({ color: '#38bdf8' }));
      const wheelSpin = new THREE.Group();
      wheelSpin.add(ring, innerRing);
      for (let k = 0; k < 18; k++) {
        const ang = (k / 18) * Math.PI * 2;
        const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.5, 96, 0.5), new THREE.MeshBasicMaterial({ color: '#e0f2fe' }));
        spoke.rotation.z = ang;
        wheelSpin.add(spoke);
        const pod = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.2, 2.8), new THREE.MeshBasicMaterial({ color: '#fef08a' }));
        pod.position.set(Math.cos(ang) * 48, Math.sin(ang) * 48, 0);
        wheelSpin.add(pod);
      }
      const legMat = makeTrackMat('#cbd5e1', { metalness: 0.6, roughness: 0.4 }, fastShaders);
      const legL = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 2.2, 68, 8), legMat);
      legL.position.set(-16, -32, 0);
      legL.rotation.z = -0.25;
      const legR = legL.clone();
      legR.position.x = 16;
      legR.rotation.z = 0.25;
      wheelWrap.add(wheelSpin, legL, legR);
      group.add(wheelWrap);
      animated.push((dt) => {
        wheelSpin.rotation.z += dt * 0.14;
      });

      // Iconic 3-tower Marina Bay skypark silhouette
      const bayGroup = new THREE.Group();
      bayGroup.position.set(85, -4, -95);
      for (let k = -1; k <= 1; k++) {
        const tw = new THREE.Mesh(new THREE.BoxGeometry(20, 108, 22), bMat);
        tw.position.set(k * 32, 54, 0);
        bayGroup.add(tw);
      }
      const skypark = new THREE.Mesh(
        new THREE.BoxGeometry(118, 9, 28),
        makeTrackMat('#f1f5f9', { emissive: '#e0f2fe', emissiveIntensity: 0.35 }, fastShaders)
      );
      skypark.position.set(0, 111, 0);
      bayGroup.add(skypark);
      group.add(bayGroup);
    }
  }

  // Optional rain streaks for Tokyo Wangan (dynamically togglable via setParticlesMode)
  let rainPts = null;
  let rainGeom = null;
  if (theme.rain) {
    const maxRainCount = 900;
    const pos = new Float32Array(maxRainCount * 3);
    for (let i = 0; i < maxRainCount; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 160;
      pos[i * 3 + 1] = Math.random() * 55;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 160;
    }
    rainGeom = new THREE.BufferGeometry();
    rainGeom.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const rm = new THREE.PointsMaterial({ color: '#c8dcff', size: 0.32, transparent: true, opacity: 0.55 });
    rainPts = new THREE.Points(rainGeom, rm);
    const applyRainMode = (mode) => {
      if (!rainPts || !rainGeom) return;
      if (mode === 'off') {
        rainPts.visible = false;
      } else {
        rainPts.visible = true;
        rainGeom.setDrawRange(0, mode === 'low' ? 240 : maxRainCount);
      }
    };
    applyRainMode(graphics.particles || 'low');
    rainPts.userData.applyRainMode = applyRainMode;
    group.add(rainPts);
    animated.push((dt, playerPos) => {
      if (!rainPts.visible) return;
      if (playerPos) {
        rainPts.position.x = playerPos.x;
        rainPts.position.z = playerPos.z;
      }
      const activeCount = rainGeom.drawRange.count === Infinity ? maxRainCount : rainGeom.drawRange.count;
      const attr = rainGeom.attributes.position;
      for (let i = 0; i < activeCount; i++) {
        let y = attr.getY(i) - dt * 52;
        if (y < 0) y = 55;
        attr.setY(i, y);
      }
      attr.needsUpdate = true;
    });
  }

  return {
    animated,
    setParticlesMode: (mode) => {
      if (rainPts && rainPts.userData.applyRainMode) {
        rainPts.userData.applyRainMode(mode);
      }
    },
  };
}

function buildRibbonGeometryMesh(samples, offsetLeft, offsetRight, yOffset, mat) {
  const geom = buildRibbonGeometry(samples, offsetLeft, offsetRight, yOffset, 0.05);
  return new THREE.Mesh(geom, mat);
}

export function buildTrack(trackDef, graphics = {}) {
  const { theme } = trackDef;
  const halfWidth = trackDef.roadWidth / 2;
  const density = graphics.sceneryDensity || 'medium';
  const isLow = density === 'low';
  const fastShaders = graphics.shaderQuality === 'fast';
  const sampleCount = isLow ? 280 : density === 'medium' ? 420 : 600;
  const drawDistance = graphics.drawDistance || 1400;

  const { curve, samples, totalLength } = sampleTrackSpline(trackDef.points, sampleCount);

  // Precompute 2D bounds once for zero-cost HUD minimap rendering
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < samples.length; i++) {
    const p = samples[i].pos;
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.z < minZ) minZ = p.z;
    if (p.z > maxZ) maxZ = p.z;
  }
  const bounds = { minX, maxX, minZ, maxZ };

  const group = new THREE.Group();
  group.name = `track_${trackDef.id}`;

  // Sky dome scaled inside camera far plane so it never clips even on 450m draw distance
  const skyDome = createSkyDome(theme.skyTop, theme.skyBottom, theme.night, isLow);
  const setSkyRadius = (farDist) => {
    const skyR = Math.max(360, Math.min(1400, (farDist || 1400) * 0.86));
    skyDome.scale.setScalar(skyR);
  };
  setSkyRadius(drawDistance);
  group.add(skyDome);

  // Road surface ribbon
  const asphaltTex = createAsphaltTexture(theme.asphaltColor, theme.wet, isLow);
  const roadMat = makeTrackMat(
    '#ffffff',
    {
      map: asphaltTex,
      roughness: theme.wet ? 0.24 : 0.78,
      metalness: theme.wet ? 0.38 : 0.06,
      side: THREE.DoubleSide,
    },
    fastShaders
  );
  const roadMesh = new THREE.Mesh(buildRibbonGeometry(samples, -halfWidth, halfWidth, 0.02, 0.042), roadMat);
  group.add(roadMesh);

  // Outer barrier walls (concrete / steel guardrails)
  const wallColor = theme.night ? '#3f4858' : '#b8c0c9';
  const wallMat = makeTrackMat(wallColor, { roughness: 0.65, metalness: 0.25 }, fastShaders);
  group.add(buildBarrierWall(samples, -halfWidth - 1.15, 1.35, 0.65, wallMat));
  group.add(buildBarrierWall(samples, halfWidth + 1.15, 1.35, 0.65, wallMat));

  // Curbs, Gantry, Chevrons & Environment Scenery
  buildCurbs(group, samples, halfWidth, theme, fastShaders);
  const gantryLights = buildStartGantry(group, samples, halfWidth, fastShaders);
  buildCornerChevrons(group, samples, halfWidth, fastShaders);
  const { animated, setParticlesMode } = buildScenery(group, trackDef, samples, halfWidth, graphics);

  const fallbackDistSq = (halfWidth * 2.5) * (halfWidth * 2.5);

  function projectPoint(worldPos, hintIdx = -1) {
    const n = samples.length;
    let bestIdx = 0;
    let bestDistSq = Infinity;

    if (hintIdx >= 0) {
      for (let off = -28; off <= 28; off++) {
        const idx = (hintIdx + off + n) % n;
        const p = samples[idx].pos;
        const dx = worldPos.x - p.x;
        const dz = worldPos.z - p.z;
        const dSq = dx * dx + dz * dz;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestIdx = idx;
        }
      }
    }

    if (hintIdx < 0 || bestDistSq > fallbackDistSq) {
      bestDistSq = Infinity;
      for (let i = 0; i < n; i++) {
        const p = samples[i].pos;
        const dx = worldPos.x - p.x;
        const dz = worldPos.z - p.z;
        const dSq = dx * dx + dz * dz;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestIdx = i;
        }
      }
    }

    const smp = samples[bestIdx];
    const relX = worldPos.x - smp.pos.x;
    const relZ = worldPos.z - smp.pos.z;
    const lateral = relX * smp.right.x + relZ * smp.right.z;
    return { idx: bestIdx, sample: smp, lateral, distSq: bestDistSq };
  }

  function getFrameAtS(sVal) {
    const wrapped = ((sVal % totalLength) + totalLength) % totalLength;
    const f = (wrapped / totalLength) * samples.length;
    const idx = Math.floor(f) % samples.length;
    return { idx, sample: samples[idx], s: wrapped };
  }

  function setCountdownLights(stage) {
    // stage: 3,2,1 (red), 0 (green), -1 (off)
    gantryLights.forEach((mat, i) => {
      if (stage === 0) mat.color.set('#22ff66');
      else if (stage > 0 && i < 4 - stage + 2) mat.color.set('#ff2636');
      else mat.color.set('#221114');
    });
  }

  function update(dt, playerPos) {
    if (playerPos) {
      skyDome.position.set(playerPos.x, 0, playerPos.z);
    }
    for (const fn of animated) fn(dt, playerPos);
  }

  function disposeMat(mat) {
    if (!mat) return;
    if (mat.map) mat.map.dispose();
    if (mat.emissiveMap) mat.emissiveMap.dispose();
    mat.dispose();
  }

  function dispose() {
    group.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) {
        if (Array.isArray(obj.material)) obj.material.forEach(disposeMat);
        else disposeMat(obj.material);
      }
    });
  }

  return {
    group,
    curve,
    samples,
    bounds,
    totalLength,
    halfWidth,
    projectPoint,
    getFrameAtS,
    setCountdownLights,
    setSkyRadius,
    setParticlesMode,
    update,
    dispose,
  };
}
