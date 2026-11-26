// Sky Courier 49 — configuration: sectors, palettes, physics, scoring.
// A mail plane flies 49 rings across 7 skies. All art is drawn in code;
// all sound is synthesized with WebAudio. No network, no assets.

export const VIEW = { width: 1280, height: 720 };
export const STEP = 1 / 60;
export const TOTAL_RINGS = 49;
export const RINGS_PER_SECTOR = 7;
export const SECTOR_COUNT = 7;
export const VIEW_DIST = 2400; // metres ahead the camera can see
export const PROJ_K = 150000; // projection constant (px * m)
export const PROJ_KX = 82000;
export const FOCAL_Z = 150; // +z offset so nothing divides by zero

// Flight model (speeds in m/s, altitudes in metres).
export const FLIGHT = {
  minSpeed: 55,
  maxSpeed: 165,
  cruiseSpeed: 120,
  maxAlt: 900,
  climbRate: 80, // m/s at full pitch up
  sinkRate: 70,
  lateralRange: 1.7, // world units left/right of the course line
  lateralSpeed: 1.15, // world units per second at full bank
  fuelBurnBase: 0.22, // per second
  fuelBurnThrottle: 0.85, // per second at full throttle
  fuelStart: 100,
  fuelCanister: 30,
  hullStart: 100,
  balloonDamage: 20,
  birdDamage: 12,
  lives: 3,
};

// Scoring.
export const SCORE = {
  ring: 100,
  comboMax: 5,
  coin: 25,
  parcelPickup: 50,
  delivery: 250,
  sectorClear: 500,
  nearMiss: 50,
  canister: 10,
};

// Seven skies: name, sky colours, ground palette, sun position, fog tint.
export const SECTORS = [
  {
    name: 'DAWN FIELDS',
    skyTop: '#2b4a7a', skyMid: '#e8907c', skyBot: '#f7c489',
    groundA: '#5d8a4a', groundB: '#6f9a55', groundC: '#8a7a4a',
    mountain: '#5a6a8a', mountainFar: '#7d8aa8',
    sunX: 0.82, sunY: 0.30, sunColor: '#ffd9a0', night: false,
    cloud: 'rgba(255,235,220,0.85)',
  },
  {
    name: 'DESERT RUN',
    skyTop: '#3f7ec2', skyMid: '#9fc6e8', skyBot: '#f2e3b8',
    groundA: '#d9b06a', groundB: '#c99e58', groundC: '#b98d4e',
    mountain: '#a8763e', mountainFar: '#c09a68',
    sunX: 0.5, sunY: 0.16, sunColor: '#fff3c4', night: false,
    cloud: 'rgba(255,250,240,0.9)',
  },
  {
    name: 'ISLAND HOP',
    skyTop: '#2f6fb4', skyMid: '#7fb8e6', skyBot: '#cfeef7',
    groundA: '#2f7fb0', groundB: '#2a6f9e', groundC: '#3f8f6a',
    mountain: '#4a7a9a', mountainFar: '#7aa3bd',
    sunX: 0.24, sunY: 0.20, sunColor: '#fff8d0', night: false,
    cloud: 'rgba(255,255,255,0.92)',
  },
  {
    name: 'CITY DUSK',
    skyTop: '#2c2350', skyMid: '#b45a6e', skyBot: '#f0905a',
    groundA: '#4a4a58', groundB: '#55555f', groundC: '#3f3f4c',
    mountain: '#3a2f4e', mountainFar: '#5a4a72',
    sunX: 0.15, sunY: 0.34, sunColor: '#ff9a5a', night: false,
    cloud: 'rgba(255,190,170,0.8)',
  },
  {
    name: 'SNOW PEAKS',
    skyTop: '#4a7ab0', skyMid: '#a8c8e4', skyBot: '#e8f2f8',
    groundA: '#e8eef2', groundB: '#d5e2ea', groundC: '#9fb8c8',
    mountain: '#7d9ab5', mountainFar: '#a8bdd0',
    sunX: 0.7, sunY: 0.18, sunColor: '#ffffff', night: false,
    cloud: 'rgba(255,255,255,0.95)',
  },
  {
    name: 'CANYON SUNSET',
    skyTop: '#40204a', skyMid: '#c65a3a', skyBot: '#ffb060',
    groundA: '#b0603a', groundB: '#9e5232', groundC: '#7d4028',
    mountain: '#6e3226', mountainFar: '#96503c',
    sunX: 0.5, sunY: 0.30, sunColor: '#ff8040', night: false,
    cloud: 'rgba(255,200,160,0.8)',
  },
  {
    name: 'NIGHT FREIGHT',
    skyTop: '#060a18', skyMid: '#101a38', skyBot: '#233058',
    groundA: '#1c2438', groundB: '#222c44', groundC: '#161d2e',
    mountain: '#0e1424', mountainFar: '#1a2440',
    sunX: 0.78, sunY: 0.22, sunColor: '#e8ecff', night: true,
    cloud: 'rgba(120,140,190,0.5)',
  },
];

export const WIND = {
  // gusts change every few seconds; strength in world units/s of lateral push
  maxGust: 0.35,
  changeEvery: 4,
};

export const KEYS = {
  up: ['ArrowUp', 'KeyW'],
  down: ['ArrowDown', 'KeyS'],
  left: ['ArrowLeft', 'KeyA'],
  right: ['ArrowRight', 'KeyD'],
  throttleUp: ['ShiftLeft', 'ShiftRight', 'Equal'],
  throttleDown: ['ControlLeft', 'ControlRight', 'Minus'],
  pause: ['KeyP', 'Escape'],
  restart: ['KeyR'],
  mute: ['KeyM'],
  start: ['Enter', 'Space'],
};
