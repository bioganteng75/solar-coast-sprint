// main.js — wires everything together: game loop, camera, HUD, menus,
// screenshot scenes (?shot=), and the headless self-test (?selftest=1).
import { buildTrack, nearestSample } from './track.js';
import { makeRng } from './rng.js';
import { CAR_DEFS, AI_COLORS, makeCar, makeAi, stepCar, aiInput } from './cars.js';
import { createRace, startCountdown, stepRace, standings, formatTime, kmh, TOTAL_LAPS } from './race.js';
import { buildWorldLayer, drawFrame, drawMinimap } from './render.js';
import { createAudio } from './audio.js';
import { createInput } from './input.js';

const params = new URLSearchParams(location.search);
const SEED = parseInt(params.get('seed') || '7', 10);
const SHOT = params.get('shot') || '';
const SELFTEST = params.get('selftest') === '1';

window.__errors = [];
window.addEventListener('error', (e) => window.__errors.push(String(e.message || e.error)));

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const minimap = document.getElementById('minimap');
const hudEl = document.getElementById('hud');
const hud = {
  lap: document.getElementById('hud-lap'),
  speed: document.getElementById('hud-speed'),
  time: document.getElementById('hud-time'),
  best: document.getElementById('hud-best'),
  pos: document.getElementById('hud-pos'),
  msg: document.getElementById('hud-msg'),
  count: document.getElementById('hud-count'),
  wrongway: document.getElementById('hud-wrongway'),
};
const titleEl = document.getElementById('title-screen');
const resultsEl = document.getElementById('results-screen');
const resultsBody = document.getElementById('results-body');
const resultsTitle = document.getElementById('results-title');
const carPickEl = document.getElementById('car-pick');

const track = buildTrack();
const race = createRace(track);
const rng = makeRng(SEED);
const audio = createAudio();
const input = createInput();

let selectedCar = 0;
let cars = [];
let player = null;
let layer = null;
let cam = { x: 0, y: 0, zoom: 0.8 };
let skidMarks = [];
let particles = [];
let elapsed = 0;
let paused = false;
let autopilot = false;
let lastTs = 0;

// --- setup ---------------------------------------------------------------
function resize() {
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
}
window.addEventListener('resize', resize);
resize();

function gridSpot(slot) {
  // Grid slots behind the start line: player first, rivals behind.
  const n = track.count;
  const idx = (n - 10 - slot * 9 + n) % n;
  const p = track.points[idx];
  const dir = track.dirs[idx];
  const lat = slot % 2 === 0 ? -24 : 24;
  return {
    x: p[0] + -Math.sin(dir) * lat,
    y: p[1] + Math.cos(dir) * lat,
    heading: dir,
    sample: idx,
  };
}

function buildField() {
  cars = [];
  const defs = [CAR_DEFS[selectedCar], CAR_DEFS[(selectedCar + 1) % 3], CAR_DEFS[(selectedCar + 2) % 3], CAR_DEFS[selectedCar]];
  const names = ['YOU', 'MIRA', 'DIEGO', 'SANA'];
  for (let i = 0; i < 4; i++) {
    const spot = gridSpot(i);
    const def = i === 0 ? defs[0] : { ...defs[i], color: AI_COLORS[i - 1].color, dark: AI_COLORS[i - 1].dark };
    const car = makeCar(def, spot.x, spot.y, spot.heading);
    car.sample = spot.sample;
    car._lastSample = spot.sample;
    car._laps = -1; // grid sits behind the line: the first crossing starts lap 1
    car._finishOffset = i * 2.5 + rng() * 2;
    car.aiName = names[i];
    if (i > 0) car.ai = makeAi(rng, i);
    if (i === 0) car.isPlayer = true;
    cars.push(car);
  }
  player = cars[0];
  skidMarks = [];
  particles = [];
}

function showTitle() {
  race.phase = 'title';
  titleEl.classList.remove('hidden');
  resultsEl.classList.add('hidden');
  buildField();
  // Camera parked over the start straight for the title backdrop.
  cam.x = track.points[0][0];
  cam.y = track.points[0][1];
  cam.zoom = 0.55;
}

function startRace() {
  titleEl.classList.add('hidden');
  resultsEl.classList.add('hidden');
  buildField();
  audio.unlock();
  startCountdown(race);
  race.lastSample = player.sample; // don't gift a checkpoint for the grid spot
  race.message = '';
  paused = false;
}

function showResults() {
  resultsEl.classList.remove('hidden');
  const rows = race.results.map((r, i) => {
    const best = r.bestLap ? formatTime(r.bestLap) : '—';
    return `<tr class="${r.name === 'YOU' ? 'you' : ''}"><td>${i + 1}</td><td>${r.name}</td><td>${formatTime(r.time)}</td><td>${best}</td></tr>`;
  }).join('');
  resultsBody.innerHTML = rows;
  resultsTitle.textContent = race.results[0] && race.results[0].name === 'YOU'
    ? '🏆 YOU WIN — Solar Coast Champion!'
    : `${race.results[0] ? race.results[0].name : '—'} takes the win`;
}

// Car picker buttons on the title screen.
CAR_DEFS.forEach((def, i) => {
  const b = document.createElement('button');
  b.className = 'car-card' + (i === 0 ? ' picked' : '');
  b.innerHTML = `<span class="swatch" style="background:${def.color}"></span><b>${def.name}</b><i>${def.desc}</i><small>Top ${kmh(def.top)} km/h · Accel ${Math.round(def.accel / 4.3)}</small>`;
  b.addEventListener('click', () => {
    audio.unlock();
    selectedCar = i;
    document.querySelectorAll('.car-card').forEach((el, j) => el.classList.toggle('picked', j === i));
    buildField();
  });
  carPickEl.appendChild(b);
});
document.getElementById('start-btn').addEventListener('click', () => { audio.unlock(); startRace(); });
document.getElementById('again-btn').addEventListener('click', () => { audio.unlock(); startRace(); });
document.getElementById('title-btn').addEventListener('click', () => { showTitle(); });

// --- screenshot scenes -----------------------------------------------------
// Deterministic staged states so each screenshot is a real render of the
// game code, readable at a glance.
function applyShot() {
  if (!SHOT) return;
  autopilot = true;
  if (SHOT === 'start') {
    showTitle();
    // Wide view: whole circuit visible behind the title card.
    const b = track.bounds;
    cam.x = (b.minX + b.maxX) / 2;
    cam.y = (b.minY + b.maxY) / 2;
    cam.zoom = 0.32;
    return;
  }
  startRace();
  race.phase = 'racing';
  race.countdownT = 0;
  if (SHOT === 'play') {
    // Mid-race, lap 2, flat out on the beach straight chasing the leader.
    race.lap = 2;
    race.lapTimes = [62.431];
    race.bestLap = 62.431;
    race.raceTime = 94.8;
    race.lapStart = 62.431;
    race.nextCheckpoint = 1;
    race.lastSample = Math.floor(track.count * 0.12);
    teleport(player, Math.floor(track.count * 0.12), -18, 500);
    teleport(cars[1], Math.floor(track.count * 0.12) + 26, 16, 510);
    teleport(cars[2], Math.floor(track.count * 0.12) - 40, -10, 480);
    teleport(cars[3], Math.floor(track.count * 0.12) - 90, 20, 460);
    race.message = 'LAP 2/3 — chase down MIRA!';
    race.messageT = 6;
  } else if (SHOT === 'drift') {
    // Hairpin at the lighthouse: player sliding, skid marks already down.
    race.lap = 1;
    race.raceTime = 31.2;
    const hairpin = Math.floor(track.count * 0.78);
    teleport(player, hairpin, 10, 380);
    player.heading = track.dirs[hairpin] + 0.5; // sideways, mid-drift
    seedSkids(player, 26);
    teleport(cars[1], hairpin - 30, -20, 360);
    teleport(cars[2], hairpin - 70, 18, 340);
    race.message = 'HAIRPIN — brake early, drift wide!';
    race.messageT = 6;
  } else if (SHOT === 'finish') {
    race.phase = 'finished';
    race.raceTime = 187.542;
    race.lapTimes = [62.431, 61.208, 63.903];
    race.bestLap = 61.208;
    race.lap = 4;
    player.finished = true;
    player.finishTime = 187.542;
    cars[1].finished = true; cars[1].finishTime = 189.912;
    cars[2].finished = true; cars[2].finishTime = 193.447;
    cars[3].finished = true; cars[3].finishTime = 198.03;
    race.results = [
      { name: 'YOU', color: player.def.color, time: 187.542, bestLap: 61.208 },
      { name: 'MIRA', color: cars[1].def.color, time: 189.912, bestLap: null },
      { name: 'DIEGO', color: cars[2].def.color, time: 193.447, bestLap: null },
      { name: 'SANA', color: cars[3].def.color, time: 198.03, bestLap: null },
    ];
    teleport(player, 6, 0, 120);
    showResults();
  }
}

function teleport(car, sample, lat, speed) {
  const n = track.count;
  const idx = ((sample % n) + n) % n;
  const p = track.points[idx];
  const dir = track.dirs[idx];
  car.sample = idx;
  car._lastSample = idx;
  car.x = p[0] + -Math.sin(dir) * lat;
  car.y = p[1] + Math.cos(dir) * lat;
  car.heading = dir;
  car.vx = Math.cos(dir) * speed;
  car.vy = Math.sin(dir) * speed;
  car.speed = speed;
}

function seedSkids(car, count) {
  for (let i = 0; i < count; i++) {
    const back = i * 9;
    const bx = car.x - Math.cos(car.heading) * back;
    const by = car.y - Math.sin(car.heading) * back;
    skidMarks.push({ x1: bx - 8, y1: by - 8, x2: bx - 2, y2: by - 8 });
    skidMarks.push({ x1: bx - 8, y1: by + 8, x2: bx - 2, y2: by + 8 });
  }
}

// --- self-test -------------------------------------------------------------
// ?selftest=1 runs the whole race headlessly (fixed steps, autopilot for
// every car) and reports lap counting + finish + speed into the DOM.
function runSelfTest() {
  const dt = 1 / 60;
  startRace();
  race.phase = 'racing';
  const log = [];
  let steps = 0;
  let maxSpeed = 0;
  while (race.phase === 'racing' && steps < 60 * 240) {
    const t = steps * dt;
    for (const car of cars) {
      const inp = car === player ? aiInput(player, track, dt, t) : aiInput(car, track, dt, t);
      stepCar(car, inp, dt, track);
    }
    const ev = stepRace(race, cars, player, dt);
    if (ev.lapDone) log.push(`lap${race.lap - 1}@${race.raceTime.toFixed(2)}`);
    maxSpeed = Math.max(maxSpeed, player.speed);
    steps++;
  }
  const result = {
    phase: race.phase,
    lapsDone: race.lapTimes.length,
    lapTimes: race.lapTimes.map((x) => +x.toFixed(3)),
    totalTime: +race.raceTime.toFixed(3),
    maxKmh: kmh(maxSpeed),
    results: race.results.map((r) => r.name),
    steps,
    errors: window.__errors,
  };
  document.title = 'SELFTEST ' + JSON.stringify(result);
  const div = document.createElement('div');
  div.id = 'selftest';
  div.textContent = JSON.stringify(result);
  document.body.appendChild(div);
  window.__selftest = result;
}

// --- main loop ---------------------------------------------------------------
function frame(ts) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (ts - lastTs) / 1000 || 0.016);
  lastTs = ts;
  elapsed += dt;

  if (input.wasPressed('Enter') && race.phase === 'title') startRace();
  if (input.wasPressed('KeyR') && race.phase !== 'title') startRace();
  if (input.wasPressed('KeyM')) audio.toggleMute();
  if (input.wasPressed('KeyP') && (race.phase === 'racing' || race.phase === 'countdown')) paused = !paused;
  if (input.wasPressed('Enter') && race.phase === 'finished') startRace();
  input.takeClick();

  if (!paused) {
    if (race.phase === 'countdown' || race.phase === 'racing') {
      const ev = stepRace(race, cars, player, dt);
      if (ev.countTick && race.countdownShown > 0) audio.countBeep(false);
      if (ev.go) audio.countBeep(true);
      if (ev.checkpoint) audio.checkpoint();
      if (ev.lapDone) audio.lapBeep();
      if (ev.finished) { audio.finish(); showResults(); }
      const driving = race.phase === 'racing';
      for (const car of cars) {
        let inp;
        if (car === player) {
          inp = autopilot ? aiInput(player, track, dt, elapsed) : input.drive();
          if (!driving) inp = { throttle: 0, brake: 1, steer: 0 };
        } else {
          inp = driving ? aiInput(car, track, dt, elapsed) : { throttle: 0, brake: 1, steer: 0 };
        }
        const px = car.x;
        const py = car.y;
        stepCar(car, inp, dt, track);
        if (car.skidding) {
          skidMarks.push({ x1: px, y1: py, x2: car.x, y2: car.y });
          if (skidMarks.length > 500) skidMarks.splice(0, skidMarks.length - 500);
        }
        if (car.scraping && Math.random() < 0.5) {
          particles.push({ x: car.x, y: car.y, life: 0.4, max: 0.4, size: 2 + Math.random() * 2, color: '#f5c542' });
        }
        if (car.offTrack && car.speed > 100 && Math.random() < 0.4) {
          particles.push({ x: car.x, y: car.y, life: 0.5, max: 0.5, size: 3 + Math.random() * 3, color: '#d8c49a' });
        }
      }
      if (player.scraping) audio.scrape();
      audio.updateEngine(player.speed / player.def.top, driving, player.skidding);
    } else if (race.phase === 'finished') {
      // Rivals keep racing until they cross the line; refresh the table.
      const before = race.results.length;
      for (const car of cars) {
        if (car.isPlayer || car.finished) continue;
        stepCar(car, aiInput(car, track, dt, elapsed), dt, track);
      }
      stepRace(race, cars, player, dt);
      if (race.results.length !== before) showResults();
      audio.updateEngine(0, false, false);
    }
  }
  for (const p of particles) { p.life -= dt; p.x += (Math.random() - 0.5) * 20 * dt; p.y += (Math.random() - 0.5) * 20 * dt; }
  particles = particles.filter((p) => p.life > 0);

  // Camera: follow the player, ease the zoom out with speed.
  const targetZoom = SHOT === 'start' ? 0.32 : Math.max(0.62, 0.95 - player.speed / 2400);
  const tx = race.phase === 'title' && SHOT !== 'start' ? track.points[0][0] : player.x;
  const ty = race.phase === 'title' && SHOT !== 'start' ? track.points[0][1] : player.y;
  if (SHOT === 'start') {
    const b = track.bounds;
    cam.x = (b.minX + b.maxX) / 2;
    cam.y = (b.minY + b.maxY) / 2;
    cam.zoom = 0.32;
  } else {
    cam.x += (tx - cam.x) * Math.min(1, dt * 5);
    cam.y += (ty - cam.y) * Math.min(1, dt * 5);
    cam.zoom += (targetZoom - cam.zoom) * Math.min(1, dt * 2);
  }

  drawFrame(ctx, layer, cam, cars, player, skidMarks, particles, { w: canvas.width, h: canvas.height });
  drawMinimap(minimap, track, cars, player);
  updateHud();
  input.endFrame();
}

function updateHud() {
  const racing = race.phase === 'racing' || race.phase === 'countdown' || race.phase === 'finished';
  hudEl.classList.toggle('hidden', race.phase === 'title');
  hud.lap.textContent = racing ? `LAP ${Math.min(race.lap, TOTAL_LAPS)}/${TOTAL_LAPS}` : 'LAP –/3';
  hud.speed.textContent = `${kmh(player.speed)} km/h`;
  hud.time.textContent = formatTime(race.raceTime);
  hud.best.textContent = 'BEST ' + formatTime(race.bestLap);
  const pos = standings(cars, race).indexOf(player) + 1;
  hud.pos.textContent = `P${pos}/4`;
  hud.pos.style.background = pos === 1 ? '#f5c542' : 'rgba(0,0,0,0.55)';
  hud.pos.style.color = pos === 1 ? '#111' : '#fff';
  if (race.phase === 'countdown' && race.countdownShown > 0) {
    hud.count.textContent = race.countdownShown;
    hud.count.classList.remove('hidden');
  } else if (race.phase === 'racing' && race.raceTime < 1.2) {
    hud.count.textContent = 'GO!';
    hud.count.classList.remove('hidden');
  } else {
    hud.count.classList.add('hidden');
  }
  hud.wrongway.classList.toggle('hidden', !race.wrongWay);
  if (race.messageT > 0) {
    race.messageT -= 1 / 60;
    hud.msg.textContent = race.message;
    hud.msg.classList.remove('hidden');
  } else {
    hud.msg.classList.add('hidden');
  }
  window.__game = {
    phase: race.phase,
    lap: race.lap,
    speedKmh: kmh(player.speed),
    raceTime: +race.raceTime.toFixed(2),
    bestLap: race.bestLap,
    position: pos,
    errors: window.__errors,
  };
}

// --- boot ------------------------------------------------------------------
layer = buildWorldLayer(track);
showTitle();
applyShot();
if (SELFTEST) {
  runSelfTest();
} else {
  requestAnimationFrame(frame);
}
