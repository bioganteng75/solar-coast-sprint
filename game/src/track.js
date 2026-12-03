// track.js — the Solar Coast circuit: a closed loop built from a Catmull-Rom
// spline through hand-placed control points. Owns all track geometry:
// sampled centerline, per-sample direction, nearest-point lookup, and the
// start/finish + checkpoint positions the race logic uses.
export const TRACK_HALF_WIDTH = 52;
export const TRACK_LENGTH_SAMPLES = 720;

// Control points of the coastal loop (world units). The shape is a lopsided
// ring: a long beach straight, a tight hairpin at the lighthouse, a fast
// sweeper past the marina, and a technical infield S-bend.
const CONTROL_POINTS = [
  [420, 1560], [900, 1680], [1420, 1620], [1960, 1760], [2480, 1620],
  [2920, 1320], [3060, 900], [2820, 520], [2320, 340], [1760, 300],
  [1220, 380], [820, 560], [620, 900], [700, 1180], [1020, 1240],
  [1240, 1020], [1560, 980], [1760, 1240], [1580, 1500], [1080, 1520],
  [760, 1420],
];

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (p2[0] - p0[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (3 * p1[0] - p0[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (p2[1] - p0[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (3 * p1[1] - p0[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

// Sample the closed spline into evenly spaced points with a heading each.
export function buildTrack() {
  const n = CONTROL_POINTS.length;
  const raw = [];
  const perSeg = Math.ceil(TRACK_LENGTH_SAMPLES / n);
  for (let i = 0; i < n; i++) {
    const p0 = CONTROL_POINTS[(i - 1 + n) % n];
    const p1 = CONTROL_POINTS[i];
    const p2 = CONTROL_POINTS[(i + 1) % n];
    const p3 = CONTROL_POINTS[(i + 2) % n];
    for (let s = 0; s < perSeg; s++) raw.push(catmullRom(p0, p1, p2, p3, s / perSeg));
  }
  // Resample to equal arc length so "progress" maps evenly to distance.
  const pts = resampleEven(raw, TRACK_LENGTH_SAMPLES);
  const dirs = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    dirs.push(Math.atan2(b[1] - a[1], b[0] - a[0]));
  }
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const [x, y] of pts) {
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }
  return {
    points: pts,
    dirs,
    count: pts.length,
    bounds: { minX: minX - 220, minY: minY - 220, maxX: maxX + 220, maxY: maxY + 220 },
  };
}

function resampleEven(raw, count) {
  // Cumulative lengths along the raw polyline.
  const cum = [0];
  for (let i = 1; i <= raw.length; i++) {
    const a = raw[i - 1];
    const b = raw[i % raw.length];
    cum.push(cum[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const total = cum[raw.length];
  const out = [];
  let seg = 0;
  for (let k = 0; k < count; k++) {
    const target = (k / count) * total;
    while (seg < raw.length - 1 && cum[seg + 1] < target) seg++;
    const a = raw[seg];
    const b = raw[(seg + 1) % raw.length];
    const span = cum[seg + 1] - cum[seg] || 1;
    const f = (target - cum[seg]) / span;
    out.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]);
  }
  return out;
}

// Nearest centerline sample to a world point. Starts the search near the
// caller's last known index so a full 720-point scan is rarely needed.
export function nearestSample(track, x, y, hint) {
  const pts = track.points;
  const n = pts.length;
  const start = hint | 0;
  let best = start;
  let bestD = Infinity;
  const window = 48;
  for (let o = -window; o <= window; o++) {
    const i = (((start + o) % n) + n) % n;
    const dx = pts[i][0] - x;
    const dy = pts[i][1] - y;
    const d = dx * dx + dy * dy;
    if (d < bestD) { bestD = d; best = i; }
  }
  // If the window search looks lost (car far from the hint), scan everything.
  if (bestD > TRACK_HALF_WIDTH * TRACK_HALF_WIDTH * 9) {
    for (let i = 0; i < n; i++) {
      const dx = pts[i][0] - x;
      const dy = pts[i][1] - y;
      const d = dx * dx + dy * dy;
      if (d < bestD) { bestD = d; best = i; }
    }
  }
  return { index: best, dist: Math.sqrt(bestD) };
}

// Signed lateral offset from the centerline at a sample (+ = left of travel).
export function lateralOffset(track, sampleIndex, x, y) {
  const p = track.points[sampleIndex];
  const dir = track.dirs[sampleIndex];
  const dx = x - p[0];
  const dy = y - p[1];
  return -dx * Math.sin(dir) + dy * Math.cos(dir);
}

// Checkpoint sample indices: quarter, half and three-quarter marks.
export function checkpointIndices(track) {
  const n = track.count;
  return [Math.floor(n * 0.25), Math.floor(n * 0.5), Math.floor(n * 0.75)];
}

// World bounds helpers for the background painter.
export function trackBounds(track) {
  return track.bounds;
}
