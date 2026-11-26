// Every tuning number, colour and mission in one place. The playfield is a fixed
// 1280x720 logical area; the renderer scales it to the window, so no rule below
// depends on the screen size.
export const FIELD = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** World size, in metres: the archipelago the courier flies across. */
export const WORLD = {
  halfWidth: 6000,
  length: 12000,
  seaLevel: 0,
  /** The runway island's plateau height; the runway sits on it. */
  runwayHeight: 40,
  runway: { x: 0, zStart: 7900, zEnd: 9100, halfWidth: 26 },
};

export const PLANE = {
  /** m/s at full throttle, level flight. */
  maxSpeed: 98,
  minSpeed: 24,
  cruiseThrottle: 0.72,
  /** Below this speed the wing stops flying and the nose drops. */
  stallSpeed: 34,
  accel: 14,
  decel: 9,
  maxPitch: 0.38,
  pitchRate: 0.85,
  maxRoll: 1.05,
  rollRate: 2.1,
  /** Fuel units; burn is per second, scaled by throttle. */
  fuel: 100,
  fuelBurnBase: 0.12,
  fuelBurnThrottle: 0.45,
};

export const RING = { radius: 38, passSlack: 12, points: 250, centreBonus: 100 };
export const DROP = { radius: 90, maxAlt: 130, points: 300 };
export const LANDING = { points: 500, maxSink: 5, maxRoll: 0.35, maxSpeed: 62, minSpeed: 26 };

/** Three sorties with different goals, weather and fuel. */
export const MISSIONS = [
  {
    id: 'ring-run',
    name: 'Ring Run',
    blurb: 'Thread 8 sky rings over the islands, then land on Runway 07.',
    rings: 8,
    drops: 0,
    fuel: 100,
    wind: 0,
    sky: 'morning',
    par: 150,
  },
  {
    id: 'island-hop',
    name: 'Island Hop',
    blurb: 'Drop supplies low over 3 island villages, then land on Runway 07.',
    rings: 0,
    drops: 3,
    fuel: 100,
    wind: 0.4,
    sky: 'midday',
    par: 170,
  },
  {
    id: 'storm-courier',
    name: 'Storm Courier',
    blurb: 'Six rings in a dusk storm, gusts included, on 70 fuel. Land before dark.',
    rings: 6,
    drops: 0,
    fuel: 70,
    wind: 1,
    sky: 'dusk',
    par: 160,
  },
];

/** Sky palettes, one per time of day. */
export const SKIES = {
  morning: {
    top: '#2f6fb4', mid: '#7db3dd', horizon: '#f6d9a0', sun: '#fff3c4',
    seaDeep: '#14506e', seaShallow: '#2f8aa8', sunGlitter: 'rgba(255,236,170,0.55)',
    ridgeFar: '#8fa8c4', ridgeNear: '#5d7d99', cloud: 'rgba(255,255,255,0.92)',
    fog: 'rgba(246,217,160,0.25)',
  },
  midday: {
    top: '#1f6fc0', mid: '#5ea8e6', horizon: '#cfe8f7', sun: '#ffffff',
    seaDeep: '#0f4d6e', seaShallow: '#1f8fb4', sunGlitter: 'rgba(255,255,255,0.5)',
    ridgeFar: '#7fa0bd', ridgeNear: '#4f7492', cloud: 'rgba(255,255,255,0.95)',
    fog: 'rgba(207,232,247,0.22)',
  },
  dusk: {
    top: '#2a2350', mid: '#7a4a72', horizon: '#f08a4b', sun: '#ffd9a0',
    seaDeep: '#1c2340', seaShallow: '#3c4a6e', sunGlitter: 'rgba(255,170,90,0.5)',
    ridgeFar: '#6b5578', ridgeNear: '#453a5e', cloud: 'rgba(255,190,150,0.85)',
    fog: 'rgba(240,138,75,0.22)',
  },
};

export const PALETTE = {
  panel: 'rgba(10,18,30,0.72)',
  panelEdge: 'rgba(255,255,255,0.22)',
  text: '#f4f8fc',
  muted: '#aebfd0',
  accent: '#ffb03a',
  good: '#7ee787',
  warn: '#ffb03a',
  bad: '#ff5d5d',
  ringNext: '#ffc93a',
  ringDone: '#7ee787',
  ringFar: 'rgba(255,255,255,0.55)',
  runway: '#3a4149',
  runwayLine: '#f4f8fc',
  beach: '#e9d8a2',
  jungle: '#2e7d4f',
  jungleDark: '#256b43',
  rock: '#5b7a8c',
  snow: '#f4f8fc',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best score is kept between visits (this browser only). */
export const BEST_KEY = 'merpati-run.best';
