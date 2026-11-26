// The archipelago: islands, the runway, sky rings and supply-drop zones, all grown
// from one seed so the same seed always builds the same world. The world also owns
// the mission state: which ring or drop is next, and whether the sortie is over.
import { DROP, LANDING, MISSIONS, PLANE, RING, WORLD } from './config.js';
import { angleDiff, clamp, smoothstep } from './random.js';

export const EVENT_NONE = 0;
export const EVENT_RING = 1;
export const EVENT_DROP = 2;
export const EVENT_LANDED = 4;
export const EVENT_CRASHED = 8;
export const EVENT_FUEL_EMPTY = 16;

const START = { x: 0, z: 200, y: 70, heading: 0, speed: 48, throttle: PLANE.cruiseThrottle };

/** Build the islands, rings and drops for `mission` from `random`. */
function buildWorld(random, mission) {
  const islands = [];
  // The runway island: a wide low plateau at the far end of the route.
  islands.push({ x: 0, z: 8500, r: 1900, h: 110, runway: true });
  // Scatter the rest clear of the runway corridor and the start line.
  for (let i = 0; i < 15; i += 1) {
    const x = (random() * 2 - 1) * 4800;
    const z = 700 + random() * 10800;
    if (Math.abs(x) < 500 && z > 7000) continue;
    if (Math.abs(x) < 350 && z < 900) continue;
    islands.push({ x, z, r: 260 + random() * 520, h: 90 + random() * 320, runway: false });
  }
  islands.sort((a, b) => a.z - b.z);

  const rings = [];
  if (mission.rings > 0) {
    for (let i = 0; i < mission.rings; i += 1) {
      const f = (i + 1) / (mission.rings + 1);
      rings.push({
        x: Math.sin(f * Math.PI * 2.2) * 1300 * (0.5 + f * 0.5),
        // Later rings sit lower, so the last one leaves a flyable final descent.
        y: 130 + 200 * Math.abs(Math.sin(f * Math.PI * 1.6)) * (1 - 0.5 * f),
        z: 1100 + f * 6000,
        passed: false,
      });
    }
  }
  const drops = [];
  if (mission.drops > 0) {
    const picks = islands.filter((isle) => !isle.runway && isle.r > 380).slice(0, mission.drops);
    for (const isle of picks) {
      drops.push({ x: isle.x, z: isle.z, y: isle.h + 60, done: false, r: DROP.radius });
    }
  }
  // Puffy clouds drifting over the sea.
  const clouds = [];
  for (let i = 0; i < 26; i += 1) {
    clouds.push({
      x: (random() * 2 - 1) * 7000,
      y: 620 + random() * 700,
      z: 300 + random() * 11500,
      s: 140 + random() * 260,
    });
  }
  // Distant ridge silhouettes, three layers, for the horizon.
  const ridges = [];
  for (let layer = 0; layer < 3; layer += 1) {
    const peaks = [];
    for (let i = 0; i <= 24; i += 1) peaks.push(0.35 + random() * 0.65);
    ridges.push({ peaks, depth: 0.35 + layer * 0.3 });
  }
  return { islands, rings, drops, clouds, ridges };
}

export function createWorld(random, missionIndex) {
  const mission = MISSIONS[missionIndex] ?? MISSIONS[0];
  const built = buildWorld(random, mission);

  const state = {
    missionIndex,
    mission,
    time: 0,
    score: 0,
    fuel: mission.fuel,
    gearDown: false,
    crashed: null,
    landed: false,
    over: false,
    ringIndex: 0,
    dropIndex: 0,
    elapsed: 0,
    bestRingGap: Infinity,
    plane: { ...START, pitch: 0, roll: 0, vspeed: 0 },
    windGust: 0,
    gustTimer: 0,
  };

  /** Ground height at (x, z): sea is 0, islands rise as cones, the runway is a flat plateau. */
  function heightAt(x, z) {
    let h = 0;
    for (const isle of built.islands) {
      const dx = x - isle.x;
      const dz = z - isle.z;
      const d = Math.sqrt(dx * dx + dz * dz);
      if (d >= isle.r) continue;
      const cone = isle.h * (1 - (d / isle.r) * (d / isle.r));
      if (isle.runway) {
        // Flatten the plateau around the runway strip.
        const nearStrip = smoothstep(420, 180, Math.abs(x - WORLD.runway.x)) * smoothstep(1300, 900, Math.abs(z - 8500));
        h = Math.max(h, cone * (1 - nearStrip) + WORLD.runwayHeight * nearStrip);
      } else {
        h = Math.max(h, cone);
      }
    }
    return h;
  }

  function nextTarget() {
    if (state.ringIndex < built.rings.length) {
      return { kind: 'ring', ...built.rings[state.ringIndex], index: state.ringIndex, total: built.rings.length };
    }
    if (state.dropIndex < built.drops.length) {
      return { kind: 'drop', ...built.drops[state.dropIndex], index: state.dropIndex, total: built.drops.length };
    }
    // The runway target is the far threshold, so the pilot keeps flying down the
    // strip instead of turning around at its midpoint.
    return { kind: 'runway', x: WORLD.runway.x, y: WORLD.runwayHeight + 8, z: WORLD.runway.zEnd - 100, index: 0, total: 1 };
  }

  function reset() {
    state.time = 0;
    state.score = 0;
    state.fuel = mission.fuel;
    state.gearDown = false;
    state.crashed = null;
    state.landed = false;
    state.over = false;
    state.ringIndex = 0;
    state.dropIndex = 0;
    state.elapsed = 0;
    state.bestRingGap = Infinity;
    state.plane = { ...START, pitch: 0, roll: 0, vspeed: 0 };
    state.windGust = 0;
    state.gustTimer = 0;
    for (const ring of built.rings) { ring.passed = false; ring.missed = false; }
    for (const drop of built.drops) { drop.done = false; drop.missed = false; }
  }

  /**
   * Advance the flight model one fixed step. `ctl` is { pitch, roll, throttleDelta }.
   * `demo` steps the world for the title backdrop without fuel or crashes.
   * Returns an event bitmask.
   */
  function step(dt, ctl, demo) {
    const p = state.plane;
    state.time += dt;
    if (!demo) state.elapsed += dt;

    // Wind gusts in the storm sortie push the nose and the airframe around.
    if (mission.wind > 0 && !demo) {
      state.gustTimer -= dt;
      if (state.gustTimer <= 0) {
        state.windGust = (Math.random() * 2 - 1) * 0.22 * mission.wind;
        state.gustTimer = 0.7 + Math.random() * 1.4;
      }
    } else {
      state.windGust = 0;
    }

    // Throttle, then speed chasing its target for that throttle.
    p.throttle = clamp(p.throttle + ctl.throttleDelta * dt, 0, 1);
    if (state.fuel <= 0) p.throttle = 0;
    const targetSpeed = PLANE.minSpeed + p.throttle * (PLANE.maxSpeed - PLANE.minSpeed);
    const rate = targetSpeed > p.speed ? PLANE.accel : PLANE.decel;
    p.speed += clamp(targetSpeed - p.speed, -rate * dt, rate * dt);

    // Pitch and roll ease toward what the pilot asks for.
    const stalled = p.speed < PLANE.stallSpeed && !demo;
    const pitchTarget = stalled ? -0.3 : clamp(ctl.pitch, -1, 1) * PLANE.maxPitch;
    const rollTarget = clamp(ctl.roll, -1, 1) * PLANE.maxRoll;
    const control = stalled ? 0.35 : 1;
    p.pitch += clamp(pitchTarget - p.pitch, -PLANE.pitchRate * control * dt, PLANE.pitchRate * control * dt);
    p.roll += clamp(rollTarget - p.roll, -PLANE.rollRate * control * dt, PLANE.rollRate * control * dt);

    // A banked wing turns the nose toward the low wing: positive roll (bank right)
    // raises the heading, which grows clockwise from north.
    const lift = clamp(p.speed / PLANE.stallSpeed, 0.25, 1);
    p.heading += (Math.tan(p.roll) * 9.81 * 1.35) / Math.max(p.speed, 20) * dt;
    p.heading += state.windGust * dt * 0.4;
    p.vspeed = p.speed * Math.sin(p.pitch) * lift;
    p.x += Math.sin(p.heading) * p.speed * dt + state.windGust * 14 * dt;
    p.z += Math.cos(p.heading) * p.speed * dt;
    p.y += p.vspeed * dt;
    if (p.y < 0) p.y = 0;

    // Stay inside the charted sea.
    if (p.x < -WORLD.halfWidth) { p.x = -WORLD.halfWidth; p.heading = Math.abs(p.heading) < Math.PI / 2 ? -p.heading : p.heading; }
    if (p.x > WORLD.halfWidth) { p.x = WORLD.halfWidth; p.heading = Math.abs(p.heading) < Math.PI / 2 ? -p.heading : p.heading; }
    if (p.z < 0) { p.z = 0; p.heading = Math.PI - p.heading; }
    if (p.z > WORLD.length) { p.z = WORLD.length; p.heading = Math.PI - p.heading; }

    if (demo) return EVENT_NONE;

    // Fuel burns with the throttle; an empty tank means a glide, not a flame-out crash.
    state.fuel -= (PLANE.fuelBurnBase + p.throttle * PLANE.fuelBurnThrottle) * dt;
    if (state.fuel <= 0) {
      state.fuel = 0;
      if (p.throttle > 0) return EVENT_FUEL_EMPTY;
    }

    let events = EVENT_NONE;
    const target = nextTarget();

    // Rings and drops are scored by 3D distance to their centre. One flown past
    // by more than 350 m is missed: the sortie moves on instead of circling back.
    if (target.kind === 'ring') {
      const dx = p.x - target.x;
      const dy = p.y - target.y;
      const dz = p.z - target.z;
      const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
      state.bestRingGap = Math.min(state.bestRingGap, dist);
      if (dist < RING.radius + RING.passSlack) {
        const ring = built.rings[state.ringIndex];
        ring.passed = true;
        state.ringIndex += 1;
        const centre = clamp(1 - state.bestRingGap / (RING.radius + RING.passSlack), 0, 1);
        state.score += RING.points + Math.round(centre * RING.centreBonus);
        state.bestRingGap = Infinity;
        events |= EVENT_RING;
      } else if (p.z - target.z > 350) {
        built.rings[state.ringIndex].missed = true;
        state.ringIndex += 1;
        state.bestRingGap = Infinity;
      }
    } else if (target.kind === 'drop') {
      const dx = p.x - target.x;
      const dz = p.z - target.z;
      const dist = Math.sqrt(dx * dx + dz * dz);
      if (dist < DROP.radius && p.y < DROP.maxAlt + heightAt(target.x, target.z)) {
        const drop = built.drops[state.dropIndex];
        drop.done = true;
        state.dropIndex += 1;
        state.score += DROP.points;
        events |= EVENT_DROP;
      } else if (p.z - target.z > 450) {
        built.drops[state.dropIndex].missed = true;
        state.dropIndex += 1;
      }
    }

    // The ground decides the ending: a gentle touchdown on the strip, anything else a crash.
    const ground = heightAt(p.x, p.z);
    // The landing zone is the strip plus a little grass before it: a touchdown
    // just short of the threshold is still a landing, not a crash.
    const onStrip =
      Math.abs(p.x - WORLD.runway.x) < WORLD.runway.halfWidth + 20 &&
      p.z > WORLD.runway.zStart - 200 && p.z < WORLD.runway.zEnd;
    if (p.y <= ground + 2.5) {
      if (onStrip && Math.abs(p.vspeed) < LANDING.maxSink && Math.abs(p.roll) < LANDING.maxRoll && p.speed < LANDING.maxSpeed && p.speed > LANDING.minSpeed && state.gearDown) {
        state.landed = true;
        state.over = true;
        state.score += LANDING.points + Math.round(state.fuel * 5) + Math.max(0, Math.round((mission.par - state.elapsed) * 2));
        events |= EVENT_LANDED;
      } else if (onStrip && !state.gearDown && Math.abs(p.vspeed) < LANDING.maxSink && Math.abs(p.roll) < LANDING.maxRoll && p.speed < LANDING.maxSpeed) {
        state.crashed = 'Belly landing — the gear was still up.';
      } else if (onStrip) {
        state.crashed = 'Too fast, too steep or too banked for the runway.';
      } else if (ground <= 1) {
        state.crashed = 'Ditched in the sea.';
      } else {
        state.crashed = 'Flew into the mountainside.';
      }
      if (state.crashed) {
        state.over = true;
        events |= EVENT_CRASHED;
      }
    }
    return events;
  }

  return {
    state,
    islands: built.islands,
    rings: built.rings,
    drops: built.drops,
    clouds: built.clouds,
    ridges: built.ridges,
    heightAt,
    nextTarget,
    reset,
    step,
    /** Heading the autopilot wants, for the screenshot scenes. */
    headingTo(target) {
      return Math.atan2(target.x - state.plane.x, target.z - state.plane.z);
    },
    angleDiff,
  };
}
