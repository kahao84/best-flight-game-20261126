// The screenshot scenes behind ?shot=start|play|rings|end. Each one plays the
// real rules forward from a fresh world for a fixed number of steps, steered
// by a simple autopilot (aim at the next ring, dodge balloons, grab fuel when
// low), so the frame is what a real game looks like and the same seed always
// gives the same frame.
import { STEP } from './config.js';
import { EVENT_OVER, EVENT_LANDED } from './world.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE, SCREEN_LANDED } from './render.js';

const START_SECONDS = 1.5;
const PLAY_SECONDS = 24;
const RINGS_SECONDS = 42;
const END_LIMIT_SECONDS = 600;
const SAMPLE = 1 / 30;

/** Steer toward the next ring; dodge the nearest balloon/bird in the way. */
function autopilot(world, careful) {
  const p = world.plane;
  const ring = world.nextRing();
  let x = 0;
  let y = 0;
  if (ring) {
    x = Math.max(-1, Math.min(1, (ring.x - p.x) * 1.8));
    y = Math.max(-1, Math.min(1, (ring.y - p.y) * 1.6));
  }
  // Fuel: dive for a canister when the tank is low.
  if (world.fuel < 45) {
    let can = null;
    for (const e of world.entities) {
      if (e.kind === 'canister' && !e.taken && e.z > 0 && (can === null || e.z < can.z)) can = e;
    }
    if (can && can.z < 900) {
      x = Math.max(-1, Math.min(1, (can.x - p.x) * 2.2));
      y = Math.max(-1, Math.min(1, (can.y - p.y) * 2.6));
    }
  }
  if (careful) {
    // Sidestep a hazard dead ahead.
    for (const e of world.entities) {
      if ((e.kind !== 'balloon' && e.kind !== 'bird') || e.taken) continue;
      if (e.z > 0 && e.z < 320) {
        const dx = e.x - p.x;
        const dy = (e.y - p.y) * 1.4;
        if (Math.abs(dx) < 0.3 && Math.abs(dy) < 0.3) {
          x = dx >= 0 ? -1 : 1;
          if (Math.abs(dy) < 0.2) y = dy >= 0 ? -0.8 : 0.8;
          break;
        }
      }
    }
  }
  return { x, y, throttle: world.fuel < 30 ? 0.2 : 0.35 };
}

/**
 * Set `world` to the named scene (start, play, rings or end; anything else is
 * start) and return the screen to draw over it and the best score to show.
 */
export function stageShot(name, world) {
  world.reset();
  if (name !== 'play' && name !== 'rings' && name !== 'end') {
    for (let i = 0; i < START_SECONDS / STEP; i += 1) world.step(STEP, { x: 0, y: 0, throttle: 0 });
    // Push the first ring and its coins farther out so they frame the title
    // instead of sitting on top of it.
    for (const e of world.entities) e.z += 900;
    return { screen: SCREEN_TITLE, best: 0 };
  }
  const limit = name === 'end' ? END_LIMIT_SECONDS : name === 'rings' ? RINGS_SECONDS : PLAY_SECONDS;
  const careful = name !== 'end';
  let events = 0;
  for (let i = 0; i < limit / STEP; i += 1) {
    const input = autopilot(world, careful);
    events = world.step(STEP, input);
    if (events & (EVENT_OVER | EVENT_LANDED)) break;
  }
  if (world.landed) return { screen: SCREEN_LANDED, best: world.score };
  if (world.over) return { screen: SCREEN_OVER, best: world.score };
  return { screen: SCREEN_PLAY, best: world.score };
}
