// cars.js — car physics and the AI rivals.
// Arcade top-down model: heading + speed, drift via a velocity vector that
// lags the heading, grip that falls off at speed, off-track drag, and a
// hard clamp at the track edge that reads as a wall scrape.
import { TRACK_HALF_WIDTH, nearestSample, lateralOffset } from './track.js';

export const CAR_DEFS = [
  { id: 'comet', name: 'Comet GT', color: '#ff4757', dark: '#c0392b', accel: 340, top: 560, grip: 3.4, steer: 2.9, desc: 'Balanced all-rounder' },
  { id: 'dart', name: 'Dart RS', color: '#2ed573', dark: '#1e8e4e', accel: 430, top: 500, grip: 3.9, steer: 3.4, desc: 'Quick off the line, nimble' },
  { id: 'falcon', name: 'Falcon X', color: '#ffa502', dark: '#cc8400', accel: 290, top: 640, grip: 2.9, steer: 2.5, desc: 'Top-speed monster, lazy turns' },
];

export const AI_COLORS = [
  { color: '#70a1ff', dark: '#3b6fd4' },
  { color: '#eccc68', dark: '#b89b2e' },
  { color: '#ff6b81', dark: '#c94a5e' },
];

export function makeCar(def, x, y, heading) {
  return {
    def,
    x, y, heading,
    vx: 0, vy: 0,
    speed: 0,
    steer: 0,
    throttle: 0,
    brake: 0,
    offTrack: false,
    skidding: false,
    scraping: false,
    sample: 0,
    lapProgress: 0, // distance along the loop this lap, in samples
    totalProgress: 0, // laps * count + progress, for ranking
    finished: false,
    finishTime: null,
    ai: null, // { lane, aggression, targetSpeed }
  };
}

function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

// One fixed physics step. `input` is {throttle 0..1, brake 0..1, steer -1..1}.
// Returns nothing; mutates the car.
export function stepCar(car, input, dt, track) {
  const def = car.def;
  const forwardX = Math.cos(car.heading);
  const forwardY = Math.sin(car.heading);
  const forwardSpeed = car.vx * forwardX + car.vy * forwardY;

  // Steering only bites while moving; sharper at low speed, lazier at top.
  const steerAuthority = Math.min(1, Math.abs(forwardSpeed) / 120) * (1 - Math.min(0.45, Math.abs(forwardSpeed) / def.top * 0.45));
  car.heading += input.steer * def.steer * steerAuthority * dt * (forwardSpeed < -10 ? -1 : 1);

  // Throttle / brake / reverse.
  let accel = 0;
  if (input.throttle > 0) accel = def.accel * input.throttle;
  if (input.brake > 0) {
    accel = forwardSpeed > 20 ? -def.accel * 1.6 * input.brake : -def.accel * 0.55 * input.brake;
  }
  const newForward = forwardSpeed + accel * dt;

  // Rebuild velocity: keep the drift component, blend it toward the heading.
  const rightX = -forwardY;
  const rightY = forwardX;
  const lateral = car.vx * rightX + car.vy * rightY;
  const grip = car.offTrack ? def.grip * 0.55 : def.grip;
  const lateralKept = lateral * Math.exp(-grip * dt);
  const fwd = Math.max(-180, Math.min(def.top, newForward));
  car.vx = forwardX * fwd + rightX * lateralKept;
  car.vy = forwardY * fwd + rightY * lateralKept;

  // Drag and rolling resistance.
  const drag = car.offTrack ? 0.55 : 0.12;
  car.vx *= Math.exp(-drag * dt);
  car.vy *= Math.exp(-drag * dt);
  car.speed = Math.hypot(car.vx, car.vy);
  car.skidding = Math.abs(lateral) > 130 && car.speed > 200;

  car.x += car.vx * dt;
  car.y += car.vy * dt;

  // Track edges: nearest centerline sample, clamp inside the ribbon.
  const near = nearestSample(track, car.x, car.y, car.sample);
  car.sample = near.index;
  const lat = lateralOffset(track, near.index, car.x, car.y);
  const limit = TRACK_HALF_WIDTH - 14;
  car.offTrack = Math.abs(lat) > TRACK_HALF_WIDTH;
  if (Math.abs(lat) > limit) {
    const dir = track.dirs[near.index];
    const px = track.points[near.index][0];
    const py = track.points[near.index][1];
    const over = Math.abs(lat) - limit;
    const sign = lat > 0 ? 1 : -1;
    // Push back inside along the track normal.
    const nx = -Math.sin(dir) * sign;
    const ny = Math.cos(dir) * sign;
    car.x -= nx * over;
    car.y -= ny * over;
    // Kill the velocity component pointing into the wall (a scrape).
    const intoWall = car.vx * nx + car.vy * ny;
    if (intoWall > 0) {
      car.vx -= nx * intoWall * 1.4;
      car.vy -= ny * intoWall * 1.4;
      car.speed = Math.hypot(car.vx, car.vy);
      if (!car.scraping && car.speed > 120) car.scraping = true;
    }
    void px; void py;
  } else {
    car.scraping = false;
  }
}

// --- AI -------------------------------------------------------------------
// Rivals chase a point ahead on the centerline in their own lane, brake for
// sharp corners, and wobble a little so the field stays close but human.
export function makeAi(rng, index) {
  return {
    lane: (rng() - 0.5) * 44,
    aggression: 0.82 + rng() * 0.16,
    wobble: rng() * Math.PI * 2,
    cornerCaution: 0.75 + rng() * 0.2,
  };
}

export function aiInput(car, track, dt, time) {
  // The player has no ai profile; autopilot (self-test / screenshots)
  // drives with a neutral one.
  const ai = car.ai || { lane: 0, aggression: 0.95, wobble: 0, cornerCaution: 0.85 };
  const n = track.count;
  // Look ahead: the further ahead, the earlier the AI brakes for corners.
  const look = Math.floor(14 + car.speed * 0.045);
  const targetIdx = (car.sample + look) % n;
  const tp = track.points[targetIdx];
  // Corner sharpness ahead: angle between near and far directions.
  const dNow = track.dirs[car.sample];
  const dFar = track.dirs[(car.sample + Math.floor(50 + car.speed * 0.05)) % n];
  const corner = Math.abs(wrapAngle(dFar - dNow));
  const laneWobble = Math.sin(time * 0.7 + ai.wobble) * 10;
  const dir = track.dirs[targetIdx];
  const tx = tp[0] + -Math.sin(dir) * (ai.lane + laneWobble);
  const ty = tp[1] + Math.cos(dir) * (ai.lane + laneWobble);
  const wantHeading = Math.atan2(ty - car.y, tx - car.x);
  const diff = wrapAngle(wantHeading - car.heading);
  const steer = Math.max(-1, Math.min(1, diff * 2.2));
  // Brake when a sharp corner is coming and we are carrying speed.
  const cornerSpeed = 620 - corner * 620 * ai.cornerCaution;
  const targetSpeed = Math.min(car.def.top * ai.aggression, Math.max(200, cornerSpeed));
  const throttle = car.speed < targetSpeed ? 1 : 0;
  const brake = car.speed > targetSpeed + 40 ? 1 : 0;
  return { throttle, brake, steer };
}
