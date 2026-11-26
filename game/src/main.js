// Boot and the one loop: input is read every frame, the world advances in fixed
// 1/60 s steps (several in a slow frame, none in a fast one), and the renderer
// paints what is there. The game moves between five screens: title, play, paused,
// crashed and delivered.
//
// ?seed=N fixes the archipelago. ?shot=start|play|approach|end (with &seed=N)
// stages that scene instead of running the loop, paints it twice and sets
// window.__shotReady for a screenshot.
import { BEST_KEY, MISSIONS, STEP } from './config.js';
import { createRandom } from './random.js';
import { createWorld, EVENT_CRASHED, EVENT_DROP, EVENT_FUEL_EMPTY, EVENT_LANDED, EVENT_RING } from './world.js';
import { ACTION_CONFIRM, ACTION_GEAR, ACTION_MUTE, ACTION_PAUSE, ACTION_RESTART, createInput } from './input.js';
import { createAudio } from './audio.js';
import { createRenderer, SCREEN_DONE, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);
const missionParam = Number.parseInt(params.get('mission') ?? '', 10);
const startMission = Number.isInteger(missionParam) && missionParam >= 0 && missionParam < MISSIONS.length ? missionParam : 0;

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const audio = createAudio();

let world = createWorld(createRandom(seed), startMission);
const renderer = createRenderer(canvas);

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best score then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    try {
      renderer.draw(world, scene.screen, scene.best);
    } catch (err) {
      window.__shotError = String(err && err.message ? err.message : err);
      return;
    }
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();
  let muted = false;
  let warnAt = 0;

  // Screen readers (and anyone watching the page's text) hear the screen changes and each event.
  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    world.reset();
    accumulator = 0;
    screen = SCREEN_PLAY;
    audio.unlock();
    announce(`Flying ${world.state.mission.name}.`);
  }

  function pickMission(index) {
    if (index < 0 || index >= MISSIONS.length || index === world.state.missionIndex) return;
    world = createWorld(createRandom(seed), index);
    announce(`${MISSIONS[index].name}. Press Space to fly.`);
  }

  function endFlight(events) {
    if (events & EVENT_LANDED) {
      screen = SCREEN_DONE;
      audio.land();
      announce(`Delivered. Landed on Runway 07. Score ${world.state.score}.`);
    } else {
      screen = SCREEN_OVER;
      audio.crash();
      announce(`Crashed. ${world.state.crashed ?? ''} Score ${world.state.score}.`);
    }
    if (world.state.score > best) {
      best = world.state.score;
      saveBest(best);
    }
  }

  function handleActions() {
    const actions = input.takeActions();
    const click = input.takeClick();
    if (actions & ACTION_MUTE) {
      muted = audio.toggleMute();
      announce(muted ? 'Sound off.' : 'Sound on.');
    }
    if (click) audio.unlock();
    if (screen === SCREEN_TITLE) {
      const missionKey = input.missionKey();
      if (missionKey > 0) pickMission(missionKey - 1);
      if (click) {
        const cards = renderer.missionCards();
        for (let i = 0; i < cards.length; i += 1) {
          const c = cards[i];
          if (click.x >= c.x && click.x <= c.x + c.w && click.y >= c.y && click.y <= c.y + c.h) {
            pickMission(i);
            break;
          }
        }
      }
      if (actions & ACTION_CONFIRM) startGame();
      return;
    }
    if (actions & ACTION_GEAR && screen === SCREEN_PLAY) {
      world.state.gearDown = !world.state.gearDown;
      announce(world.state.gearDown ? 'Gear down.' : 'Gear up.');
    }
    if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Playing.');
    } else if (actions & ACTION_RESTART && (screen === SCREEN_OVER || screen === SCREEN_DONE)) {
      startGame();
    } else if (actions & ACTION_CONFIRM && (screen === SCREEN_OVER || screen === SCREEN_DONE)) {
      startGame();
    }
    if (screen === SCREEN_TITLE) return;
    const missionKey = input.missionKey();
    if (missionKey > 0 && (screen === SCREEN_OVER || screen === SCREEN_DONE)) pickMission(missionKey - 1);
  }

  function step() {
    if (screen === SCREEN_TITLE) {
      world.step(STEP, { pitch: 0, roll: 0, throttleDelta: 0 }, true);
      return;
    }
    if (screen !== SCREEN_PLAY) return;
    const ctl = {
      pitch: input.pitchAxis(),
      roll: input.rollAxis(),
      throttleDelta: input.throttleAxis() * 0.55,
    };
    const events = world.step(STEP, ctl, false);
    audio.update(world.state.plane.throttle, world.state.plane.speed, true);
    if (events & EVENT_RING) {
      audio.ring();
      announce(`Ring ${world.state.ringIndex} of ${world.state.mission.rings}. Score ${world.state.score}.`);
    }
    if (events & EVENT_DROP) {
      audio.drop();
      announce(`Supplies dropped. Score ${world.state.score}.`);
    }
    if (events & EVENT_FUEL_EMPTY && performance.now() - warnAt > 4000) {
      warnAt = performance.now();
      audio.warn();
      announce('Fuel empty. Glide to the runway.');
    }
    if (events & (EVENT_LANDED | EVENT_CRASHED)) endFlight(events);
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        step();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    renderer.draw(world, screen, best, muted);
  }

  // Leaving the tab pauses a running game rather than letting the fuel burn unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('Merpati Run. Pick a mission, then press Space to fly.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
