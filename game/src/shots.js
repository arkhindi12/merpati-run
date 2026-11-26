// The screenshot scenes behind ?shot=start|play|approach|end. Each one flies the
// real rules forward from a fresh world for a fixed time, steered by a simple
// autopilot (bank toward the next ring, drop or runway, hold its altitude, ease
// the throttle off on final), so the frame is what a real flight looks like and
// the same seed always gives the same frame.
import { STEP, WORLD } from './config.js';
import { EVENT_CRASHED, EVENT_LANDED } from './world.js';
import { SCREEN_DONE, SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { angleDiff, clamp } from './random.js';

const START_SECONDS = 6;
const PLAY_SECONDS = 42;
const APPROACH_LIMIT_SECONDS = 300;
const END_LIMIT_SECONDS = 420;
const SAMPLE = STEP;

/** One autopilot decision: bank hard toward the next target, hold its altitude, ease
 * the throttle off on final and slow down for a big turn. */
export function autopilot(world) {
  const p = world.state.plane;
  const target = world.nextTarget();
  const dx = target.x - p.x;
  const dy = target.y - p.y;
  const dz = target.z - p.z;
  const dist = Math.hypot(dx, dy, dz);
  const wantHeading = Math.atan2(dx, dz);
  const headingError = angleDiff(wantHeading, p.heading);
  const roll = clamp(headingError * 3.5, -1, 1);
  let wantAlt = target.y;
  if (target.kind === 'runway') {
    // Final: hold 80 m over the island slope while far out, then settle to just
    // above the strip — the wheels must actually reach the ground to land.
    wantAlt = dist > 900 ? 80 : WORLD.runwayHeight + 0.5;
  } else if (target.kind === 'drop') {
    wantAlt = target.y + 30;
  }
  // Never fly into a hillside while chasing a target: stay above the ground
  // ahead, except on final, where the strip itself is flat.
  if (target.kind !== 'runway') {
    const aheadX = p.x + Math.sin(p.heading) * 300;
    const aheadZ = p.z + Math.cos(p.heading) * 300;
    const floorAlt = Math.max(world.heightAt(p.x, p.z), world.heightAt(aheadX, aheadZ)) + 45;
    wantAlt = Math.max(wantAlt, floorAlt);
  }
  const pitchDiv = target.kind === 'runway' ? (dist > 900 ? 100 : 60) : 70;
  const pitchClamp = target.kind === 'runway' ? (dist > 900 ? 0.6 : 0.18) : 1;
  const pitch = clamp(clamp((wantAlt - p.y) / pitchDiv, -pitchClamp, pitchClamp), -1, 1);
  let wantThrottle = 0.74;
  if (target.kind === 'runway') wantThrottle = dist < 1200 ? 0.42 : 0.55;
  if (Math.abs(headingError) > 0.5) wantThrottle = Math.min(wantThrottle, 0.5);
  if (p.speed < 40) wantThrottle = 0.9;
  if (p.speed > 85 && target.kind !== 'runway') wantThrottle = 0.6;
  const throttleDelta = (wantThrottle - p.throttle) * 3;
  if (target.kind === 'runway' && dist < 2000) world.state.gearDown = true;
  return { pitch, roll, throttleDelta };
}

/** Run the world forward with the autopilot until `stop` says so, or the limit. */
function fly(world, limitSeconds, stop) {
  let events = 0;
  for (let t = 0; t < limitSeconds; t += SAMPLE) {
    const ctl = autopilot(world);
    events = world.step(SAMPLE, ctl, false);
    if (events & (EVENT_CRASHED | EVENT_LANDED)) break;
    if (stop && stop(world)) break;
  }
  return events;
}

/**
 * Set `world` to the named scene and return the screen to draw over it and the
 * best score to show. Unknown names stage the title scene.
 */
export function stageShot(name, world) {
  world.reset();
  if (name === 'play') {
    // Stop on a good frame: a ring ahead, roughly level, wings nearly flat.
    fly(world, PLAY_SECONDS, (w) => {
      const target = w.nextTarget();
      if (target.kind !== 'ring') return false;
      const p = w.state.plane;
      const dist = Math.hypot(target.x - p.x, target.y - p.y, target.z - p.z);
      if (dist < 450 || dist > 1100) return false;
      const err = Math.abs(angleDiff(Math.atan2(target.x - p.x, target.z - p.z), p.heading));
      // A small heading error keeps the ring beside the aircraft instead of
      // hidden dead behind it.
      return err > 0.06 && err < 0.35 && Math.abs(p.roll) < 0.3;
    });
    return { screen: SCREEN_PLAY, best: world.state.score };
  }
  if (name === 'approach') {
    // Stop on a good final: runway ahead, gear down, wings nearly level.
    fly(world, APPROACH_LIMIT_SECONDS, (w) => {
      const target = w.nextTarget();
      if (target.kind !== 'runway') return false;
      const p = w.state.plane;
      const horiz = Math.hypot(p.x - target.x, p.z - target.z);
      if (horiz < 1300 || horiz > 1800 || !w.state.gearDown) return false;
      const err = Math.abs(angleDiff(Math.atan2(target.x - p.x, target.z - p.z), p.heading));
      return err < 0.3 && Math.abs(p.roll) < 0.35 && p.vspeed > -8;
    });
    return { screen: SCREEN_PLAY, best: world.state.score };
  }
  if (name === 'end') {
    const events = fly(world, END_LIMIT_SECONDS);
    const landed = (events & EVENT_LANDED) !== 0 || world.state.landed;
    const crashed = (events & EVENT_CRASHED) !== 0 || world.state.crashed;
    return { screen: landed ? SCREEN_DONE : crashed ? SCREEN_OVER : SCREEN_PLAY, best: world.state.score };
  }
  for (let index = 0; index < START_SECONDS / STEP; index += 1) world.step(STEP, { pitch: 0, roll: 0, throttleDelta: 0 }, true);
  return { screen: SCREEN_TITLE, best: 0 };
}
