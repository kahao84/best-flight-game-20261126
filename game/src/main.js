// Sky Courier 49 — boot, game loop and screen state machine.
// ?shot=start|play|rings|end&seed=N stages one deterministic frame for a
// screenshot and sets window.__shotReady when it is drawn.

import { VIEW, STEP, KEYS } from './config.js';
import { World, EVENT_RING, EVENT_OVER, EVENT_LANDED, EVENT_SECTOR, EVENT_DELIVER, EVENT_PICKUP, EVENT_CRASH, EVENT_NEAR_MISS } from './world.js';
import { render, SCREEN_TITLE, SCREEN_PLAY, SCREEN_OVER, SCREEN_LANDED, SCREEN_PAUSED } from './render.js';
import { AudioEngine } from './audio.js';
import { Input } from './input.js';
import { stageShot } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
canvas.width = VIEW.width;
canvas.height = VIEW.height;

const params = new URLSearchParams(window.location.search);
const shotName = params.get('shot');
const seed = Number.parseInt(params.get('seed') || '7', 10) || 7;
const shotMode = shotName !== null;

const world = new World(shotMode ? seed : (Date.now() % 100000));
const input = new Input(canvas);
const audio = new AudioEngine();

let best = 0;
try {
  if (!shotMode) best = Number(window.localStorage.getItem('sky-courier-49-best') || 0);
} catch {
  best = 0;
}

let screen = SCREEN_TITLE;
let audioStarted = false;

input.onFirstGesture = () => {
  audio.ensure();
  audioStarted = true;
};

function saveBest() {
  if (shotMode) return;
  if (world.score > best) {
    best = Math.floor(world.score);
    try {
      window.localStorage.setItem('sky-courier-49-best', String(best));
    } catch {
      // storage unavailable; best lives for this session only
    }
  }
}

function startGame() {
  world.reset(shotMode ? seed : (Date.now() % 100000));
  screen = SCREEN_PLAY;
  audio.ensure();
  audio.setMuted(audio.muted);
}

function handleEvents(events) {
  if (events & EVENT_RING) audio.ring(world.combo);
  if (events & EVENT_PICKUP) audio.pickup();
  if (events & EVENT_DELIVER) audio.deliver();
  if (events & EVENT_SECTOR) audio.sector();
  if (events & EVENT_NEAR_MISS) audio.coin();
  if (events & EVENT_CRASH) audio.crash();
  if (events & EVENT_OVER) {
    screen = SCREEN_OVER;
    saveBest();
  }
  if (events & EVENT_LANDED) {
    screen = SCREEN_LANDED;
    saveBest();
  }
}

let last = performance.now();
let acc = 0;
let lastWarnAt = -10;

function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (screen === SCREEN_PLAY) {
    acc += dt;
    while (acc >= STEP) {
      acc -= STEP;
      const axes = input.axes();
      const events = world.step(STEP, {
        x: axes.x,
        y: axes.y,
        throttle: input.throttleDelta(),
      });
      handleEvents(events);
      if (screen !== SCREEN_PLAY) break;
    }
    if (audioStarted) audio.update(world.plane.throttle, world.plane.speed, screen === SCREEN_PLAY);
  } else {
    // Title screen idles the world slowly so clouds and the sun stay alive.
    world.time += dt;
  }

  // Screen transitions.
  if (input.consume(KEYS.start) && (screen === SCREEN_TITLE || screen === SCREEN_OVER || screen === SCREEN_LANDED)) {
    startGame();
  }
  if (input.consume(KEYS.pause) && (screen === SCREEN_PLAY || screen === SCREEN_PAUSED)) {
    screen = screen === SCREEN_PLAY ? SCREEN_PAUSED : SCREEN_PLAY;
  }
  if (input.consume(KEYS.restart) && screen !== SCREEN_TITLE) {
    startGame();
  }
  if (input.consume(KEYS.mute)) {
    audio.ensure();
    audio.setMuted(!audio.muted);
  }
  if (world.fuel < 25 && screen === SCREEN_PLAY && world.time - lastWarnAt > 2) {
    lastWarnAt = world.time;
    audio.warn();
  }

  render(ctx, world, screen, best);
  if (shotMode) {
    window.__shotReady = true;
    return; // one staged frame is enough for a screenshot
  }
  requestAnimationFrame(frame);
}

if (shotMode) {
  const staged = stageShot(shotName, world);
  screen = staged.screen;
  best = staged.best;
  render(ctx, world, screen, best);
  window.__shotReady = true;
} else {
  requestAnimationFrame(frame);
}
