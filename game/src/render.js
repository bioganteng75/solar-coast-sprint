// render.js — everything drawn on the canvas: sand/grass backdrop, the
// asphalt ribbon with kerbs and the checkered start line, cars, skid marks,
// speed lines, and the minimap. The HUD itself is DOM (see main.js).
import { TRACK_HALF_WIDTH } from './track.js';

const GRASS_A = '#3f9e4d';
const GRASS_B = '#37914a';
const SAND = '#e8d29a';
const ASPHALT = '#3a3f4a';
const ASPHALT_EDGE = '#2c3038';

// Pre-render the whole world once to an offscreen canvas; each frame we
// blit the visible window. Rebuilt per track (the track never changes).
// The layer covers the track bounds plus WORLD_MARGIN on every side so the
// camera never shows the void beyond the painted world.
export const WORLD_MARGIN = 500;

export function buildWorldLayer(track) {
  const b = track.bounds;
  const width = Math.ceil(b.maxX - b.minX) + WORLD_MARGIN * 2;
  const height = Math.ceil(b.maxY - b.minY) + WORLD_MARGIN * 2;
  const layer = document.createElement('canvas');
  layer.width = width;
  layer.height = height;
  const g = layer.getContext('2d');
  // Paint in world coordinates: shift so world (minX - margin, minY - margin)
  // lands at layer (0, 0).
  g.translate(-b.minX + WORLD_MARGIN, -b.minY + WORLD_MARGIN);
  const worldW = b.maxX - b.minX + WORLD_MARGIN * 2;
  const worldH = b.maxY - b.minY + WORLD_MARGIN * 2;
  const left = b.minX - WORLD_MARGIN;
  const top = b.minY - WORLD_MARGIN;

  // Grass with a subtle checker mow pattern.
  g.fillStyle = GRASS_A;
  g.fillRect(left, top, worldW, worldH);
  g.fillStyle = GRASS_B;
  const cell = 160;
  for (let y = top; y < top + worldH; y += cell) {
    for (let x = left; x < left + worldW; x += cell) {
      if (((Math.round(x / cell)) + (Math.round(y / cell))) % 2 === 0) g.fillRect(x, y, cell, cell);
    }
  }
  // Beach strip along the bottom straight (the "coast" of Solar Coast),
  // with the sea at the very bottom edge of the world.
  g.fillStyle = SAND;
  g.fillRect(left, b.maxY - 240, worldW, 240 + WORLD_MARGIN);
  g.fillStyle = '#7ec8e3';
  g.fillRect(left, b.maxY + WORLD_MARGIN - 90, worldW, 90);
  g.fillStyle = 'rgba(255,255,255,0.5)';
  for (let x = left; x < left + worldW; x += 140) {
    g.beginPath();
    g.ellipse(x + 40, b.maxY + WORLD_MARGIN - 45, 60, 8, 0, 0, Math.PI * 2);
    g.fill();
  }

  // A few palm clusters and grandstand blocks for landmark variety.
  drawTrees(g, track);
  drawGrandstand(g, track);

  const pts = track.points;
  const n = pts.length;

  // Track ribbon: wide dark edge, asphalt, then the center dashes.
  tracePath(g, pts, true);
  g.lineWidth = TRACK_HALF_WIDTH * 2 + 16;
  g.strokeStyle = ASPHALT_EDGE;
  g.lineJoin = 'round';
  g.lineCap = 'round';
  g.stroke();
  tracePath(g, pts, true);
  g.lineWidth = TRACK_HALF_WIDTH * 2;
  g.strokeStyle = ASPHALT;
  g.stroke();

  // Red/white kerbs on the outside and inside edges.
  drawKerbs(g, pts, n, 1);
  drawKerbs(g, pts, n, -1);

  // Center dashed line.
  g.setLineDash([26, 34]);
  tracePath(g, pts, true);
  g.lineWidth = 4;
  g.strokeStyle = 'rgba(255,255,255,0.55)';
  g.stroke();
  g.setLineDash([]);

  // Checkered start/finish line across the ribbon at sample 0.
  drawStartLine(g, track);
  // World coordinates of the layer's top-left corner, for blitting.
  layer._ox = b.minX - WORLD_MARGIN;
  layer._oy = b.minY - WORLD_MARGIN;
  return layer;
}

function tracePath(g, pts, close) {
  g.beginPath();
  g.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
  if (close) g.closePath();
}

function drawKerbs(g, pts, n, side) {
  const step = 14;
  for (let i = 0; i < n; i += step) {
    const p = pts[i];
    const dir = Math.atan2(pts[(i + 1) % n][1] - p[1], pts[(i + 1) % n][0] - p[0]);
    const nx = -Math.sin(dir) * side;
    const ny = Math.cos(dir) * side;
    const cx = p[0] + nx * TRACK_HALF_WIDTH;
    const cy = p[1] + ny * TRACK_HALF_WIDTH;
    g.fillStyle = (Math.floor(i / step) % 2 === 0) ? '#e74c3c' : '#f5f6fa';
    g.beginPath();
    g.arc(cx, cy, 7, 0, Math.PI * 2);
    g.fill();
  }
}

function drawStartLine(g, track) {
  const p = track.points[0];
  const dir = track.dirs[0];
  const nx = -Math.sin(dir);
  const ny = Math.cos(dir);
  const cell = 13;
  const rows = 2;
  const cols = Math.floor((TRACK_HALF_WIDTH * 2) / cell);
  g.save();
  g.translate(p[0], p[1]);
  g.rotate(dir);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      g.fillStyle = (r + c) % 2 === 0 ? '#111' : '#fff';
      g.fillRect(-TRACK_HALF_WIDTH + c * cell, -8 + r * cell, cell, cell);
    }
  }
  g.restore();
  void nx; void ny;
}

function drawTrees(g, track) {
  // Palm clusters away from the ribbon, at fixed spots for a stable look.
  const spots = [[500, 500], [2600, 700], [1500, 500], [2400, 1500], [900, 900], [3000, 1100]];
  for (const [x, y] of spots) {
    for (let k = 0; k < 5; k++) {
      const px = x + (k % 3) * 46 - 40;
      const py = y + Math.floor(k / 3) * 44 - 20;
      g.strokeStyle = '#8b5a2b';
      g.lineWidth = 5;
      g.beginPath();
      g.moveTo(px, py);
      g.lineTo(px + 6, py - 26);
      g.stroke();
      g.fillStyle = '#27ae60';
      for (let f = 0; f < 5; f++) {
        const a = (f / 5) * Math.PI * 2;
        g.beginPath();
        g.ellipse(px + 6 + Math.cos(a) * 16, py - 28 + Math.sin(a) * 10, 18, 6, a, 0, Math.PI * 2);
        g.fill();
      }
    }
  }
}

function drawGrandstand(g, track) {
  // Grandstand block on the clear infield grass between the top straight
  // and the S-bend — well away from the ribbon.
  g.fillStyle = '#8e44ad';
  g.fillRect(1150, 620, 320, 60);
  g.fillStyle = '#9b59b6';
  g.fillRect(1150, 590, 320, 30);
  g.fillStyle = '#f5f6fa';
  for (let i = 0; i < 10; i++) g.fillRect(1162 + i * 30, 602, 18, 12);
  g.fillStyle = '#fff';
  g.font = 'bold 20px system-ui, sans-serif';
  g.fillText('SOLAR COAST', 1190, 670);
}

// --- per-frame drawing ----------------------------------------------------
export function drawFrame(ctx, layer, cam, cars, player, skidMarks, particles, view) {
  const { w, h } = view;
  ctx.fillStyle = '#222';
  ctx.fillRect(0, 0, w, h);
  const scale = cam.zoom;
  const ox = w / 2 - cam.x * scale;
  const oy = h / 2 - cam.y * scale;
  ctx.save();
  ctx.translate(ox, oy);
  ctx.scale(scale, scale);
  ctx.drawImage(layer, layer._ox, layer._oy);
  drawSkids(ctx, skidMarks);
  for (const p of particles) drawParticle(ctx, p);
  // AI cars first, player on top.
  for (const car of cars) {
    if (car !== player) drawCar(ctx, car);
  }
  drawCar(ctx, player);
  ctx.restore();
  // Speed lines at the screen edge when flat out.
  if (player.speed > 420) drawSpeedLines(ctx, w, h, player.speed);
}

function drawSkids(ctx, marks) {
  ctx.strokeStyle = 'rgba(20,20,20,0.35)';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  for (const m of marks) {
    ctx.beginPath();
    ctx.moveTo(m.x1, m.y1);
    ctx.lineTo(m.x2, m.y2);
    ctx.stroke();
  }
}

function drawParticle(ctx, p) {
  ctx.globalAlpha = Math.max(0, p.life / p.max);
  ctx.fillStyle = p.color;
  ctx.beginPath();
  ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
}

export function drawCar(ctx, car) {
  const def = car.def;
  ctx.save();
  ctx.translate(car.x, car.y);
  ctx.rotate(car.heading);
  // Shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  roundRect(ctx, -20, -10 + 4, 42, 22, 7);
  ctx.fill();
  // Body: nose to the right, spoiler at the back.
  ctx.fillStyle = def.dark;
  roundRect(ctx, -22, -11, 44, 22, 7);
  ctx.fill();
  ctx.fillStyle = def.color;
  roundRect(ctx, -20, -10, 40, 20, 6);
  ctx.fill();
  // Cabin + windshield.
  ctx.fillStyle = '#1e272e';
  roundRect(ctx, -4, -8, 14, 16, 4);
  ctx.fill();
  ctx.fillStyle = 'rgba(180,220,255,0.85)';
  roundRect(ctx, 2, -7, 7, 14, 3);
  ctx.fill();
  // Nose stripe and spoiler.
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.fillRect(8, -2, 10, 4);
  ctx.fillStyle = def.dark;
  ctx.fillRect(-24, -13, 5, 26);
  // Wheels.
  ctx.fillStyle = '#111';
  ctx.fillRect(-14, -13, 10, 5);
  ctx.fillRect(-14, 8, 10, 5);
  ctx.fillRect(8, -13, 10, 5);
  ctx.fillRect(8, 8, 10, 5);
  ctx.restore();
  // Player marker: small arrow above the car so it is findable at a glance.
  if (car.isPlayer) {
    ctx.save();
    ctx.translate(car.x, car.y - 30);
    ctx.fillStyle = '#ffeaa7';
    ctx.beginPath();
    ctx.moveTo(0, 8);
    ctx.lineTo(-7, -4);
    ctx.lineTo(7, -4);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawSpeedLines(ctx, w, h, speed) {
  const n = Math.floor((speed - 400) / 30);
  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  ctx.lineWidth = 2;
  for (let i = 0; i < n; i++) {
    const y = ((i * 137) % h);
    const len = 30 + ((i * 53) % 60);
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(len, y);
    ctx.moveTo(w, h - y);
    ctx.lineTo(w - len, h - y);
    ctx.stroke();
  }
}

// Minimap: whole track + dots for every car, drawn on its own small canvas.
export function drawMinimap(canvas, track, cars, player) {
  const g = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  const b = track.bounds;
  const sx = w / (b.maxX - b.minX);
  const sy = h / (b.maxY - b.minY);
  const s = Math.min(sx, sy);
  const ox = (w - (b.maxX - b.minX) * s) / 2 - b.minX * s;
  const oy = (h - (b.maxY - b.minY) * s) / 2 - b.minY * s;
  g.clearRect(0, 0, w, h);
  g.fillStyle = 'rgba(0,0,0,0.45)';
  g.fillRect(0, 0, w, h);
  g.beginPath();
  track.points.forEach(([x, y], i) => {
    const px = x * s + ox;
    const py = y * s + oy;
    if (i === 0) g.moveTo(px, py); else g.lineTo(px, py);
  });
  g.closePath();
  g.strokeStyle = '#dfe6e9';
  g.lineWidth = 5;
  g.stroke();
  for (const car of cars) {
    g.fillStyle = car.def.color;
    g.beginPath();
    g.arc(car.x * s + ox, car.y * s + oy, car === player ? 5 : 3.5, 0, Math.PI * 2);
    g.fill();
    if (car === player) {
      g.strokeStyle = '#fff';
      g.lineWidth = 1.5;
      g.stroke();
    }
  }
}
