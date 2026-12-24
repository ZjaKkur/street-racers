import * as THREE from 'three';
import { TRACKS } from '../src/tracks/trackCatalog.js';

function segsIntersect2D(a, b, c, d) {
  const cross = (p, q, r) => (q.x - p.x) * (r.z - p.z) - (q.z - p.z) * (r.x - p.x);
  const d1 = cross(a, b, c);
  const d2 = cross(a, b, d);
  const d3 = cross(c, d, a);
  const d4 = cross(c, d, b);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}

let allPass = true;
for (const tr of TRACKS) {
  const curve = new THREE.CatmullRomCurve3(
    tr.points.map((p) => new THREE.Vector3(p[0], p[1], p[2])),
    true,
    'centripetal'
  );
  const n = 300;
  const pts = [];
  for (let i = 0; i < n; i++) pts.push(curve.getPointAt(i / n));
  const length = curve.getLength();

  // Check self-intersections (skip adjacent segments)
  let hits = 0;
  for (let i = 0; i < n; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    for (let j = i + 3; j < n; j++) {
      if (i === 0 && j >= n - 2) continue;
      const c = pts[j];
      const d = pts[(j + 1) % n];
      if (segsIntersect2D(a, b, c, d)) hits++;
    }
  }

  // Check minimum curve radius
  let minRadius = Infinity;
  for (let i = 0; i < n; i++) {
    const t0 = curve.getTangentAt(i / n);
    const t1 = curve.getTangentAt(((i + 2) % n) / n);
    const dAng = t0.angleTo(t1);
    const ds = (2 * length) / n;
    if (dAng > 1e-4) {
      const r = ds / dAng;
      if (r < minRadius) minRadius = r;
    }
  }

  const halfW = tr.roadWidth / 2;
  const ok = hits === 0 && minRadius > halfW * 1.6 && length >= 1600 && length <= 4500;
  if (!ok) allPass = false;
  console.log(
    `${ok ? 'PASS' : 'FAIL'} ${tr.id.padEnd(15)} len=${length.toFixed(0)}m  minR=${minRadius.toFixed(1)}m  halfW=${halfW}m  intersections=${hits}`
  );
}

if (!allPass) {
  process.exit(1);
}
console.log(`ALL ${TRACKS.length} TRACKS VERIFIED OK.`);
