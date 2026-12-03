// race.js — race state machine: countdown, laps, checkpoints (anti-cut),
// timing, positions, and the finish. Pure logic, no drawing.
import { checkpointIndices } from './track.js';

export const TOTAL_LAPS = 3;
export const COUNTDOWN_SECONDS = 3;

export function createRace(track) {
  return {
    track,
    phase: 'title', // title | countdown | racing | finished
    countdownT: 0,
    countdownShown: 4,
    raceTime: 0,
    lapStart: 0,
    lap: 1,
    lapTimes: [],
    bestLap: null,
    checkpoints: checkpointIndices(track),
    nextCheckpoint: 0,
    lastSample: 0,
    wrongWay: false,
    wrongWayT: 0,
    message: '',
    messageT: 0,
    results: [], // {name, color, time, bestLap} in finish order
    playerFinished: false,
  };
}

export function startCountdown(race) {
  race.phase = 'countdown';
  race.countdownT = COUNTDOWN_SECONDS + 0.9;
  race.countdownShown = 4;
  race.raceTime = 0;
  race.lapStart = 0;
  race.lap = 1;
  race.lapTimes = [];
  race.bestLap = null;
  race.nextCheckpoint = 0;
  race.lastSample = 0;
  race.results = [];
  race.playerFinished = false;
  race.message = '';
  race.messageT = 0;
}

// Advance the race clock. Returns events for the frame: {countTick, go,
// lapDone, finished} so the caller can play sounds and flash messages.
export function stepRace(race, cars, player, dt) {
  const events = { countTick: false, go: false, lapDone: false, finished: false };
  if (race.phase === 'countdown') {
    const prev = Math.ceil(race.countdownT);
    race.countdownT -= dt;
    const now = Math.ceil(race.countdownT);
    if (now !== prev && now >= 0) {
      race.countdownShown = now;
      events.countTick = true;
    }
    if (race.countdownT <= 0) {
      race.phase = 'racing';
      race.countdownShown = 0;
      events.go = true;
    }
    return events;
  }
  if (race.phase === 'finished') {
    // The player is done; rivals keep racing so the results table fills in.
    stepAiFinishers(race, cars);
    return events;
  }
  if (race.phase !== 'racing') return events;

  race.raceTime += dt;
  const n = race.track.count;

  // Lap / checkpoint logic for the player, from centerline progress.
  const sample = player.sample;
  // Detect crossing the start line forward (wrap from high sample to low).
  const crossedStart = race.lastSample > n * 0.85 && sample < n * 0.15;
  const crossedBackward = race.lastSample < n * 0.15 && sample > n * 0.85;
  race.wrongWay = crossedBackward || (race.wrongWay && race.wrongWayT > 0);
  if (crossedBackward) race.wrongWayT = 2.5;
  if (race.wrongWayT > 0) race.wrongWayT -= dt;

  // Checkpoints must be passed in order; cutting the track skips them and
  // the lap does not count.
  const cp = race.checkpoints[race.nextCheckpoint];
  const passedCp = samplePassed(race.lastSample, sample, cp, n);
  if (passedCp) {
    race.nextCheckpoint++;
    if (race.nextCheckpoint < race.checkpoints.length) events.checkpoint = true;
  }
  if (crossedStart && race.nextCheckpoint >= race.checkpoints.length) {
    const lapTime = race.raceTime - race.lapStart;
    race.lapTimes.push(lapTime);
    if (race.bestLap === null || lapTime < race.bestLap) race.bestLap = lapTime;
    race.lapStart = race.raceTime;
    race.nextCheckpoint = 0;
    race.lap++;
    events.lapDone = true;
    if (race.lap > TOTAL_LAPS) {
      race.phase = 'finished';
      race.playerFinished = true;
      player.finished = true;
      player.finishTime = race.raceTime;
      events.finished = true;
      recordResult(race, player, 'YOU', race.bestLap);
    }
  }
  race.lastSample = sample;

  // AI finishers: they complete laps on raw progress alone (they stay on
  // the racing line), and join the results table when they cross the line
  // for the final time.
  stepAiFinishers(race, cars);

  // Keep every car's total progress fresh for the live standings.
  for (const car of cars) {
    const lapsDone = car === player ? race.lap - 1 : (car._laps || 0);
    car.totalProgress = lapsDone * n + progressOf(car, race, n);
  }
  return events;
}

// AI finishers, shared by the racing and finished phases.
function stepAiFinishers(race, cars) {
  const n = race.track.count;
  for (const car of cars) {
    if (car.isPlayer || car.finished) continue;
    const c = car.sample;
    const crossed = car._lastSample > n * 0.85 && c < n * 0.15;
    if (crossed) {
      car._laps = (car._laps || 0) + 1;
      if (car._laps >= TOTAL_LAPS) {
        car.finished = true;
        // AI finish a touch after the player would at the same spot: their
        // time is the race clock plus a small per-car offset.
        car.finishTime = race.raceTime + (car._finishOffset || 0);
        recordResult(race, car, car.aiName);
      }
    }
    car._lastSample = c;
  }
}


function progressOf(car, race, n) {
  if (car === undefined) return 0;
  return car.sample;
}

function samplePassed(prev, cur, target, n) {
  if (prev === cur) return false;
  if (prev < cur) return prev < target && target <= cur;
  // prev > cur: only a real start-line wrap (end of the loop to the start)
  // counts; small backward jitter from the nearest-sample search does not.
  if (prev > n * 0.8 && cur < n * 0.2) return target > prev || target <= cur;
  return false;
}

function recordResult(race, car, name, bestLap) {
  race.results.push({
    name,
    color: car.def.color,
    time: car.finishTime,
    bestLap: bestLap === undefined ? null : bestLap,
  });
  race.results.sort((a, b) => a.time - b.time);
}

// Live standings, best first. Returns [{car, pos}] sorted by total progress
// (finished cars first, by finish time).
export function standings(cars, race) {
  const sorted = [...cars].sort((a, b) => {
    if (a.finished && b.finished) return (a.finishTime || 0) - (b.finishTime || 0);
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.totalProgress - a.totalProgress;
  });
  return sorted;
}

export function formatTime(t) {
  if (t === null || t === undefined || !isFinite(t)) return '--:--.---';
  const m = Math.floor(t / 60);
  const s = Math.floor(t % 60);
  const ms = Math.floor((t - Math.floor(t)) * 1000);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
}

export function kmh(speed) {
  // World units per second -> km/h, tuned so top speed reads ~230 km/h.
  return Math.round(speed * 0.36);
}
