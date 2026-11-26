// Sky Courier 49 — world state, flight model, spawning, collisions, scoring.
// The plane flies forward over 7 sectors; rings, coins, fuel, parcels,
// balloons, birds and storm clouds stream toward it. All spawning is driven
// by one seeded RNG stream, so a fixed seed always plays the same run.

import { FLIGHT, SCORE, SECTORS, TOTAL_RINGS, RINGS_PER_SECTOR, VIEW_DIST, WIND } from './config.js';
import { mulberry32, hash2, clamp, lerp } from './random.js';

export const EVENT_NONE = 0;
export const EVENT_RING = 1;
export const EVENT_OVER = 2;
export const EVENT_SECTOR = 4;
export const EVENT_DELIVER = 8;
export const EVENT_CRASH = 16;
export const EVENT_LANDED = 32;
export const EVENT_PICKUP = 64;
export const EVENT_NEAR_MISS = 128;

const RING_SPACING = 350; // metres between rings
const RING_RADIUS = 0.17; // world units (lateral/altitude space)

export class World {
  constructor(seed = 7) {
    this.seed = seed;
    this.reset(seed);
  }

  reset(seed = this.seed) {
    this.seed = seed;
    this.rng = mulberry32(seed);
    this.time = 0;
    this.dist = 0; // metres flown
    this.plane = {
      x: 0, y: 0.32, altM: 0.32 * FLIGHT.maxAlt,
      speed: FLIGHT.cruiseSpeed, throttle: 0.62,
      bank: 0, heading: 90, vspeed: 0, vspeedSmooth: 0,
    };
    this.fuel = FLIGHT.fuelStart;
    this.hull = FLIGHT.hullStart;
    this.lives = FLIGHT.lives;
    this.score = 0;
    this.combo = 0;
    this.bestCombo = 0;
    this.ringsPassed = 0;
    this.sector = 0;
    this.cargo = 0; // parcels on board (max 3)
    this.delivered = 0;
    this.coins = 0;
    this.nearMisses = 0;
    this.invulnerable = 0;
    this.shake = 0;
    this.inStorm = false;
    this.wind = 0;
    this.windTimer = 0;
    this.nextWindAt = WIND.changeEvery;
    this.entities = [];
    this.particles = [];
    this.messages = [];
    this.spawnCursor = 120; // metres ahead to spawn the first ring
    this.spawnedRings = 0;
    this.clouds = [];
    for (let i = 0; i < 16; i += 1) {
      this.clouds.push(this._newCloud(this.rng() * VIEW_DIST));
    }
    this.over = false;
    this.landed = false;
    this.crashTimer = 0;
    this.stats = { ringsHit: 0, ringsMissed: 0, hits: 0 };
    this._spawnAhead();
  }

  _newCloud(z) {
    return {
      x: (this.rng() * 2 - 1) * 2.4,
      y: 0.55 + this.rng() * 0.4,
      z,
      s: 0.5 + this.rng() * 0.9,
    };
  }

  _ringAt(index) {
    // Rings wander across the sky; later sectors swing wider and higher.
    const swing = 1.05 + this.sector * 0.06;
    const x = (this.rng() * 2 - 1) * Math.min(1.35, swing);
    const y = 0.18 + this.rng() * 0.62;
    return {
      kind: 'ring', index, x, y,
      z: this.spawnCursor, r: RING_RADIUS,
      delivery: false, passed: false, nearMissed: false,
    };
  }

  _spawnAhead() {
    // Keep spawning until the world ahead is full (VIEW_DIST metres).
    while (this.spawnCursor < this.dist + VIEW_DIST) {
      const ringIndex = this.spawnedRings;
      const z = this.spawnCursor;
      const ring = this._ringAt(ringIndex);
      ring.z = z;
      this.entities.push(ring);
      this.spawnedRings += 1;
      // Coins arc between this ring and the next one.
      const coins = 3 + Math.floor(this.rng() * 3);
      for (let i = 0; i < coins; i += 1) {
        const t = (i + 1) / (coins + 1);
        this.entities.push({
          kind: 'coin',
          x: lerp(ring.x, (this.rng() * 2 - 1) * 1.2, t),
          y: clamp(lerp(ring.y, 0.2 + this.rng() * 0.6, t), 0.12, 0.9),
          z: z + t * RING_SPACING * 0.8,
          r: 0.07, taken: false,
        });
      }
      // Fuel canister every 4th gap, parcel every 5th, hazards in between.
      if (ringIndex % 4 === 2) {
        this.entities.push({
          kind: 'canister',
          x: (this.rng() * 2 - 1) * 1.1,
          y: 0.2 + this.rng() * 0.55,
          z: z + RING_SPACING * 0.5, r: 0.09, taken: false,
        });
      }
      if (ringIndex % 5 === 3) {
        this.entities.push({
          kind: 'parcel',
          x: (this.rng() * 2 - 1) * 1.1,
          y: 0.25 + this.rng() * 0.5,
          z: z + RING_SPACING * 0.55, r: 0.09, taken: false,
        });
      }
      const hazards = 1 + (this.sector >= 2 ? 1 : 0) + (this.sector >= 4 ? 1 : 0);
      for (let h = 0; h < hazards; h += 1) {
        const hz = z + 90 + this.rng() * (RING_SPACING - 140);
        if (this.rng() < 0.62) {
          this.entities.push({
            kind: 'balloon',
            x: (this.rng() * 2 - 1) * 1.5,
            y: 0.2 + this.rng() * 0.65,
            z: hz, r: 0.13, bob: this.rng() * 6.28, nearMissed: false,
          });
        } else {
          this.entities.push({
            kind: 'bird',
            x: (this.rng() * 2 - 1) * 1.4,
            y: 0.25 + this.rng() * 0.55,
            z: hz, r: 0.06, vx: (this.rng() * 2 - 1) * 0.25, nearMissed: false,
          });
        }
      }
      if (this.sector >= 3 && this.rng() < 0.5) {
        this.entities.push({
          kind: 'storm',
          x: (this.rng() * 2 - 1) * 1.2,
          y: 0.5 + this.rng() * 0.3,
          z: z + 140 + this.rng() * 120, r: 0.34,
        });
      }
      this.spawnCursor += RING_SPACING;
    }
  }

  addMessage(text, sub = '', ttl = 1.6) {
    this.messages.push({ text, sub, t: 0, ttl });
    if (this.messages.length > 3) this.messages.shift();
  }

  burst(x, y, color, n = 22, speed = 1) {
    for (let i = 0; i < n; i += 1) {
      const a = this.rng() * Math.PI * 2;
      const v = (0.3 + this.rng() * 0.7) * speed;
      this.particles.push({
        x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v,
        life: 0, ttl: 0.5 + this.rng() * 0.5, color,
        size: 2 + this.rng() * 4,
      });
    }
  }

  /** One fixed step. `input` is {x, y, throttle} in [-1,1]. Returns an event mask. */
  step(dt, input) {
    if (this.over || this.landed) return EVENT_NONE;
    let events = EVENT_NONE;
    const p = this.plane;
    this.time += dt;

    // Wind gusts.
    this.windTimer += dt;
    if (this.windTimer >= this.nextWindAt) {
      this.windTimer = 0;
      this.nextWindAt = WIND.changeEvery * (0.7 + this.rng() * 0.6);
      this.wind = (this.rng() * 2 - 1) * WIND.maxGust;
    }

    // Throttle and speed.
    p.throttle = clamp(p.throttle + input.throttle * dt * 0.7, 0, 1);
    const targetSpeed = FLIGHT.minSpeed + p.throttle * (FLIGHT.maxSpeed - FLIGHT.minSpeed);
    p.speed = lerp(p.speed, targetSpeed, Math.min(1, dt * 0.8));
    if (this.fuel <= 0) p.speed = lerp(p.speed, FLIGHT.minSpeed * 0.75, dt);

    // Steering: bank changes lateral position, pitch changes altitude.
    const bankTarget = input.x * 0.9;
    p.bank = lerp(p.bank, bankTarget, Math.min(1, dt * 6));
    p.x = clamp(p.x + (p.bank * FLIGHT.lateralSpeed + this.wind) * dt, -FLIGHT.lateralRange, FLIGHT.lateralRange);
    const climb = input.y * FLIGHT.climbRate * (0.55 + p.speed / FLIGHT.maxSpeed * 0.45);
    const prevY = p.y;
    p.y = clamp(p.y + (climb / FLIGHT.maxAlt) * dt, 0, 1);
    p.vspeed = (p.y - prevY) * FLIGHT.maxAlt / dt;
    p.vspeedSmooth = lerp(p.vspeedSmooth, p.vspeed, Math.min(1, dt * 2));
    p.altM = p.y * FLIGHT.maxAlt;
    p.heading = (90 + p.bank * 22 + this.wind * 14 + 360) % 360;

    // Fuel burn; empty tank means gliding down.
    this.fuel = Math.max(0, this.fuel - (FLIGHT.fuelBurnBase + FLIGHT.fuelBurnThrottle * p.throttle) * dt);
    if (this.fuel <= 0 && p.y > 0) {
      p.y = Math.max(0, p.y - (FLIGHT.sinkRate / FLIGHT.maxAlt) * dt * 1.6);
      p.altM = p.y * FLIGHT.maxAlt;
      if (this.time % 1 < dt * 2) this.addMessage('FUEL EMPTY — GLIDING', 'find a canister', 1.2);
    }

    this.dist += p.speed * dt;
    this.invulnerable = Math.max(0, this.invulnerable - dt);
    this.shake = Math.max(0, this.shake - dt * 2.2);

    // Advance the world toward the plane.
    const dz = p.speed * dt;
    for (const e of this.entities) e.z -= dz;
    for (const c of this.clouds) {
      c.z -= dz * 0.92;
      if (c.z < -40) Object.assign(c, this._newCloud(VIEW_DIST + this.rng() * 300));
    }
    this._spawnAhead();
    this.entities = this.entities.filter((e) => e.z > -80);

    // Storm check: inside a storm cloud = slow + shake.
    this.inStorm = false;
    for (const e of this.entities) {
      if (e.kind === 'storm' && Math.abs(e.z) < 40) {
        const d = Math.hypot(e.x - p.x, (e.y - p.y) * 1.4);
        if (d < e.r) {
          this.inStorm = true;
          p.speed = Math.max(FLIGHT.minSpeed, p.speed - 30 * dt);
          this.shake = Math.max(this.shake, 0.35);
        }
      }
    }

    // Collisions and pickups at the plane's z.
    for (const e of this.entities) {
      if (Math.abs(e.z) > 30 || e.passed || e.taken) continue;
      const dx = e.x - p.x;
      const dy = (e.y - p.y) * 1.4;
      const d = Math.hypot(dx, dy);
      if (e.kind === 'ring') {
        if (e.z <= 0 && !e.counted) {
          e.counted = true;
          if (d < e.r) {
            this.ringsPassed += 1;
            this.stats.ringsHit += 1;
            this.combo = Math.min(this.combo + 1, SCORE.comboMax);
            this.bestCombo = Math.max(this.bestCombo, this.combo);
            const gain = SCORE.ring * this.combo;
            this.score += gain;
            events |= EVENT_RING;
            this.burst(0.5, 0.42, '#ffd94a', 26, 1.4);
            if (e.delivery && this.cargo > 0) {
              this.cargo -= 1;
              this.delivered += 1;
              this.score += SCORE.delivery;
              events |= EVENT_DELIVER;
              this.addMessage(`DELIVERED +${SCORE.delivery}`, `${this.delivered} parcels delivered`, 1.8);
            } else if (this.cargo > 0 && this.ringsPassed % RINGS_PER_SECTOR === 3) {
              e.delivery = false;
            }
            // Every 3rd ring after picking up cargo becomes a delivery ring.
            if (this.cargo > 0) {
              const upcoming = this.entities.find((n) => n.kind === 'ring' && !n.counted && n.z > 0);
              if (upcoming) upcoming.delivery = true;
            }
            const sector = Math.floor(this.ringsPassed / RINGS_PER_SECTOR);
            if (sector !== this.sector && sector < SECTORS.length) {
              this.sector = sector;
              this.score += SCORE.sectorClear;
              this.fuel = Math.min(100, this.fuel + 20);
              events |= EVENT_SECTOR;
              this.addMessage(`SECTOR ${sector + 1} — ${SECTORS[sector].name}`, `+${SCORE.sectorClear}  ·  fuel +20`, 2.2);
            }
            if (this.ringsPassed >= TOTAL_RINGS) {
              this.landed = true;
              this.score += Math.round(this.fuel) * 5 + this.lives * 500;
              events |= EVENT_LANDED;
            }
          } else {
            this.stats.ringsMissed += 1;
            if (this.combo > 0) this.addMessage('RING MISSED', 'combo reset', 1.2);
            this.combo = 0;
          }
        }
      } else if (e.kind === 'coin' && d < e.r + 0.09) {
        e.taken = true;
        this.coins += 1;
        this.score += SCORE.coin;
        this.burst(0.5, 0.42, '#ffe27a', 8, 0.8);
      } else if (e.kind === 'canister' && d < e.r + 0.09) {
        e.taken = true;
        this.fuel = Math.min(100, this.fuel + FLIGHT.fuelCanister);
        this.score += SCORE.canister;
        this.addMessage(`FUEL +${FLIGHT.fuelCanister}`, '', 1.2);
      } else if (e.kind === 'parcel' && d < e.r + 0.09) {
        if (this.cargo < 3) {
          e.taken = true;
          this.cargo += 1;
          this.score += SCORE.parcelPickup;
          events |= EVENT_PICKUP;
          this.addMessage('PARCEL ON BOARD', 'fly the green ring to deliver', 1.6);
          const upcoming = this.entities.find((n) => n.kind === 'ring' && !n.counted && n.z > 0);
          if (upcoming) upcoming.delivery = true;
        }
      } else if ((e.kind === 'balloon' || e.kind === 'bird') && d < e.r + 0.1) {
        if (this.invulnerable <= 0) {
          e.taken = true;
          this.hull -= e.kind === 'balloon' ? FLIGHT.balloonDamage : FLIGHT.birdDamage;
          this.stats.hits += 1;
          this.combo = 0;
          this.shake = 0.8;
          this.burst(0.5, 0.5, '#ff5a4a', 24, 1.6);
          events |= EVENT_CRASH;
          if (this.hull <= 0) {
            this.lives -= 1;
            if (this.lives <= 0) {
              this.over = true;
              events |= EVENT_OVER;
            } else {
              this.hull = FLIGHT.hullStart;
              this.fuel = Math.max(this.fuel, 50);
              p.x = 0;
              p.y = 0.45;
              p.speed = FLIGHT.cruiseSpeed;
              this.invulnerable = 3;
              this.addMessage(`PLANE DOWN — ${this.lives} ${this.lives === 1 ? 'LIFE' : 'LIVES'} LEFT`, 'back in the air', 2);
            }
          }
        }
      } else if ((e.kind === 'balloon' || e.kind === 'bird') && !e.nearMissed && d < e.r + 0.32 && e.z < 0) {
        e.nearMissed = true;
        this.nearMisses += 1;
        this.score += SCORE.nearMiss;
        events |= EVENT_NEAR_MISS;
        this.addMessage(`CLOSE! +${SCORE.nearMiss}`, '', 1);
      }
    }

    // Ground hit: flying into the dirt.
    if (p.y <= 0 && p.speed > 40) {
      if (this.invulnerable <= 0) {
        this.lives -= 1;
        this.hull = FLIGHT.hullStart;
        this.fuel = Math.max(this.fuel, 50);
        this.shake = 1;
        events |= EVENT_CRASH;
        if (this.lives <= 0) {
          this.over = true;
          events |= EVENT_OVER;
        } else {
          p.y = 0.45;
          p.x = 0;
          p.speed = FLIGHT.cruiseSpeed;
          this.invulnerable = 3;
          this.addMessage(`GROUND HIT — ${this.lives} ${this.lives === 1 ? 'LIFE' : 'LIVES'} LEFT`, '', 2);
        }
      }
      p.y = 0.02;
    }

    // Particles and messages age.
    for (const pt of this.particles) {
      pt.life += dt;
      pt.x += pt.vx * dt * 0.12;
      pt.y += pt.vy * dt * 0.12;
    }
    this.particles = this.particles.filter((pt) => pt.life < pt.ttl);
    for (const m of this.messages) m.t += dt;
    this.messages = this.messages.filter((m) => m.t < m.ttl);
    return events;
  }

  /** Sector palette for the current distance (sectors advance with rings). */
  sectorAt(dist) {
    return SECTORS[Math.min(this.sector, SECTORS.length - 1)];
  }

  /** Deterministic ground tile for a distance slice (metres). */
  tileAt(sliceDist) {
    const slice = Math.floor(sliceDist / 220);
    const h = hash2(slice, this.sector, this.seed);
    const h2 = hash2(slice, 7, this.seed);
    return { h, h2, slice };
  }

  nextRing() {
    let best = null;
    for (const e of this.entities) {
      if (e.kind === 'ring' && !e.counted && e.z > -10 && (best === null || e.z < best.z)) best = e;
    }
    return best;
  }
}
