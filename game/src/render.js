// The painter: sky, sea, islands, runway, rings, the aircraft and the screens, all
// drawn on one 2D canvas in a fixed 1280x720 logical space. The world is projected
// from the aircraft's nose (a chase view): points ahead are scaled by 1/distance,
// the horizon slides with pitch, and the whole world rolls with bank.
import { FIELD, MISSIONS, PALETTE, SKIES, WORLD } from './config.js';
import { clamp } from './random.js';
import { drawHud } from './hud.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';
export const SCREEN_DONE = 'done';

const CX = FIELD.width / 2;
const CY = FIELD.height / 2;
const FOCAL = 780;
const SUN_AZIMUTH = -0.9; // radians, left of the departure heading
const SUN_ELEVATION = 0.32;

export function createRenderer(canvas) {
  canvas.width = FIELD.width;
  canvas.height = FIELD.height;
  const ctx = canvas.getContext('2d');

  // Deterministic wave sparkles scattered over the sea.
  const sparkles = [];
  let s = 1234567;
  for (let i = 0; i < 130; i += 1) {
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    const x = ((s / 0x7fffffff) * 2 - 1) * 5500;
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    const z = 300 + (s / 0x7fffffff) * 11500;
    sparkles.push({ x, z, phase: (s % 1000) / 1000 });
  }

  /** Project a world point into screen space; null when behind the camera. */
  function project(p, x, y, z) {
    const dx = x - p.x;
    const dz = z - p.z;
    const sin = Math.sin(p.heading);
    const cos = Math.cos(p.heading);
    const fwd = dx * sin + dz * cos;
    if (fwd < 18) return null;
    const rgt = dx * cos - dz * sin;
    const scale = FOCAL / fwd;
    const horizonY = CY + Math.tan(p.pitch) * FOCAL;
    return { x: CX + rgt * scale, y: horizonY - (y - p.y) * scale, scale, fwd };
  }

  function drawSky(p, sky, time) {
    const horizonY = CY + Math.tan(p.pitch) * FOCAL;
    const grad = ctx.createLinearGradient(0, 0, 0, FIELD.height);
    grad.addColorStop(0, sky.top);
    grad.addColorStop(0.55, sky.mid);
    grad.addColorStop(0.72, sky.horizon);
    grad.addColorStop(1, sky.seaDeep);
    ctx.fillStyle = grad;
    // Oversized on purpose: the world layer is rotated with the bank, so the
    // sky must cover the corners that rotate in.
    ctx.fillRect(-700, -700, FIELD.width + 1400, FIELD.height + 1400);
    // Sun: a glowing disc fixed in the sky, ahead-left of the departure heading.
    const diff = SUN_AZIMUTH - p.heading;
    if (Math.abs(diff) < 1.2) {
      const sx = CX + Math.tan(diff) * FOCAL;
      const sy = horizonY - Math.tan(SUN_ELEVATION) * FOCAL;
      const glow = ctx.createRadialGradient(sx, sy, 4, sx, sy, 150);
      glow.addColorStop(0, sky.sun);
      glow.addColorStop(0.25, 'rgba(255,240,190,0.55)');
      glow.addColorStop(1, 'rgba(255,240,190,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(sx - 160, sy - 160, 320, 320);
      ctx.fillStyle = sky.sun;
      ctx.beginPath();
      ctx.arc(sx, sy, 26, 0, Math.PI * 2);
      ctx.fill();
    }
    // Sun glitter: a shimmering band on the sea under the sun.
    if (Math.abs(diff) < 1.2) {
      const sx = CX + Math.tan(diff) * FOCAL;
      const glitter = ctx.createLinearGradient(0, horizonY, 0, FIELD.height);
      glitter.addColorStop(0, sky.sunGlitter);
      glitter.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = glitter;
      ctx.fillRect(sx - 70, horizonY + 2, 140, FIELD.height - horizonY);
    }
  }

  function drawRidges(p, sky) {
    const horizonY = CY + Math.tan(p.pitch) * FOCAL;
    // Each ridge is a smooth skyline sampled by absolute direction, so it pans
    // with the heading instead of wrapping into diagonal streaks.
    const ridges = worldRef.ridges;
    for (let layer = 0; layer < ridges.length; layer += 1) {
      const ridge = ridges[layer];
      const base = 40 + layer * 32;
      ctx.fillStyle = layer === 2 ? sky.ridgeNear : sky.ridgeFar;
      ctx.globalAlpha = 0.5 + layer * 0.22;
      ctx.beginPath();
      ctx.moveTo(-60, horizonY + 2);
      for (let sx = -60; sx <= FIELD.width + 60; sx += 30) {
        const ang = p.heading + (sx - CX) / FOCAL;
        const wobble = 0.5 + 0.5 * Math.sin(ang * 2.3 + layer * 5.1 + ridge.peaks[3] * 6);
        const wobble2 = 0.5 + 0.5 * Math.sin(ang * 5.7 + layer * 2.7 + ridge.peaks[11] * 9);
        const peak = (0.35 + 0.65 * wobble * (0.4 + 0.6 * wobble2)) * base;
        ctx.lineTo(sx, horizonY + 2 - peak);
      }
      ctx.lineTo(FIELD.width + 60, horizonY + 2);
      ctx.closePath();
      ctx.fill();
      ctx.globalAlpha = 1;
    }
  }

  function drawSea(p, sky, time) {
    const horizonY = CY + Math.tan(p.pitch) * FOCAL;
    const grad = ctx.createLinearGradient(0, horizonY, 0, FIELD.height);
    grad.addColorStop(0, sky.seaShallow);
    grad.addColorStop(1, sky.seaDeep);
    ctx.fillStyle = grad;
    ctx.fillRect(-1200, horizonY, FIELD.width + 2400, FIELD.height - horizonY + 1200);
    // Hazy fog right at the horizon.
    ctx.fillStyle = sky.fog;
    ctx.fillRect(-1200, horizonY - 4, FIELD.width + 2400, 26);
    // Wave sparkles.
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    for (const sp of sparkles) {
      const q = project(p, sp.x, 0, sp.z);
      if (!q || q.y < horizonY + 4 || q.y > FIELD.height) continue;
      const a = 0.22 + 0.4 * (0.5 + 0.5 * Math.sin(time * 2 + sp.phase * 12));
      ctx.globalAlpha = a;
      ctx.fillRect(q.x, q.y, 3, 2);
    }
    ctx.globalAlpha = 1;
  }

  function drawIsland(p, isle) {
    const base = project(p, isle.x, 0, isle.z);
    if (!base) return;
    if (base.x < -600 || base.x > FIELD.width + 600 || base.y < -100 || base.y > FIELD.height + 200) return;
    const rx = isle.r * base.scale;
    if (rx < 3) return;
    const ry = Math.max(3, rx * 0.3);
    const apex = project(p, isle.x, isle.h, isle.z);
    // Soft shadow on the water, down-sun.
    ctx.fillStyle = 'rgba(8,30,48,0.28)';
    ctx.beginPath();
    ctx.ellipse(base.x + rx * 0.12, base.y + ry * 0.25, rx * 1.05, ry * 0.9, 0, 0, Math.PI * 2);
    ctx.fill();
    // Beach, then jungle, then the mountain cone.
    ctx.fillStyle = PALETTE.beach;
    ctx.beginPath();
    ctx.ellipse(base.x, base.y, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = PALETTE.jungle;
    ctx.beginPath();
    ctx.ellipse(base.x, base.y - ry * 0.18, rx * 0.86, ry * 0.8, 0, 0, Math.PI * 2);
    ctx.fill();
    if (apex) {
      const topY = apex.y;
      ctx.beginPath();
      ctx.moveTo(base.x - rx * 0.62, base.y - ry * 0.1);
      ctx.lineTo(base.x, topY);
      ctx.lineTo(base.x + rx * 0.62, base.y - ry * 0.1);
      ctx.closePath();
      const shade = ctx.createLinearGradient(base.x - rx * 0.6, 0, base.x + rx * 0.6, 0);
      shade.addColorStop(0, '#7fa3b5');
      shade.addColorStop(0.55, PALETTE.rock);
      shade.addColorStop(1, '#3d5a6b');
      ctx.fillStyle = shade;
      ctx.fill();
      if (isle.h > 260) {
        ctx.fillStyle = PALETTE.snow;
        ctx.beginPath();
        ctx.moveTo(base.x - rx * 0.16, topY + (base.y - topY) * 0.22);
        ctx.lineTo(base.x, topY);
        ctx.lineTo(base.x + rx * 0.16, topY + (base.y - topY) * 0.22);
        ctx.lineTo(base.x, topY + (base.y - topY) * 0.3);
        ctx.closePath();
        ctx.fill();
      }
    }
    if (isle.runway) drawRunway(p, isle);
  }

  function drawRunway(p) {
    const rw = WORLD.runway;
    const y = WORLD.runwayHeight;
    const c1 = project(p, -rw.halfWidth, y, rw.zStart);
    const c2 = project(p, rw.halfWidth, y, rw.zStart);
    const c3 = project(p, rw.halfWidth, y, rw.zEnd);
    const c4 = project(p, -rw.halfWidth, y, rw.zEnd);
    if (!c1 || !c2 || !c3 || !c4) return;
    ctx.fillStyle = PALETTE.runway;
    ctx.beginPath();
    ctx.moveTo(c1.x, c1.y);
    ctx.lineTo(c2.x, c2.y);
    ctx.lineTo(c3.x, c3.y);
    ctx.lineTo(c4.x, c4.y);
    ctx.closePath();
    ctx.fill();
    // Centreline dashes.
    ctx.fillStyle = PALETTE.runwayLine;
    for (let z = rw.zStart + 120; z < rw.zEnd - 60; z += 180) {
      const a = project(p, 0, y + 0.5, z);
      const b = project(p, 0, y + 0.5, z + 90);
      if (!a || !b) continue;
      ctx.fillRect(Math.min(a.x, b.x) - 2, Math.min(a.y, b.y), 4, Math.abs(b.y - a.y) + 2);
    }
    // Threshold bars and the 07 numbers at the near end.
    const t1 = project(p, -rw.halfWidth + 3, y + 0.5, rw.zStart + 30);
    const t2 = project(p, rw.halfWidth - 3, y + 0.5, rw.zStart + 30);
    if (t1 && t2) {
      ctx.fillStyle = PALETTE.runwayLine;
      ctx.fillRect(Math.min(t1.x, t2.x), Math.min(t1.y, t2.y) - 2, Math.abs(t2.x - t1.x), 4);
      const size = clamp(Math.abs(t2.x - t1.x) * 0.28, 8, 44);
      ctx.font = `bold ${size}px ${'system-ui, sans-serif'}`;
      ctx.textAlign = 'center';
      ctx.fillText('07', (t1.x + t2.x) / 2, Math.max(t1.y, t2.y) + size + 8);
    }
    // Edge lights, blinking gently.
    const blink = 0.55 + 0.45 * Math.sin(p.time * 2.4);
    ctx.fillStyle = `rgba(255,200,90,${blink})`;
    for (let z = rw.zStart; z <= rw.zEnd; z += 200) {
      for (const side of [-1, 1]) {
        const q = project(p, side * rw.halfWidth, y + 1, z);
        if (q) {
          ctx.beginPath();
          ctx.arc(q.x, q.y, 2.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    // Control tower and terminal block beside the strip.
    const base = project(p, rw.halfWidth + 90, y, 8600);
    if (base) {
      const h = 90 * base.scale;
      const w = 60 * base.scale;
      ctx.fillStyle = '#e8e2d4';
      ctx.fillRect(base.x - w / 2, base.y - h, w, h);
      ctx.fillStyle = '#274b63';
      ctx.fillRect(base.x - w * 0.7, base.y - h - 14 * base.scale, w * 1.4, 14 * base.scale);
      ctx.fillStyle = '#c94f32';
      ctx.fillRect(base.x - w / 2, base.y - h, w, 5 * base.scale);
    }
  }

  function drawRings(p, world, time) {
    const target = world.nextTarget();
    for (let i = 0; i < world.rings.length; i += 1) {
      const ring = world.rings[i];
      const q = project(p, ring.x, ring.y, ring.z);
      if (!q) continue;
      const radius = 38 * q.scale;
      if (radius < 2) continue;
      // A ring just flown through sits almost on the camera plane: its huge
      // arc would slash across the screen, so passed rings are only drawn
      // while they are still well ahead, and missed ones never.
      if (ring.missed) continue;
      if (ring.passed && q.fwd < 300) continue;
      const isNext = target.kind === 'ring' && target.index === i;
      ctx.save();
      ctx.lineWidth = isNext ? 7 : 4;
      ctx.strokeStyle = ring.passed ? PALETTE.ringDone : isNext ? PALETTE.ringNext : PALETTE.ringFar;
      if (isNext) {
        ctx.shadowColor = '#ffc93a';
        ctx.shadowBlur = 22;
      }
      ctx.beginPath();
      ctx.arc(q.x, q.y, radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      if (isNext) {
        // Beacon beam above the next ring, and its distance.
        ctx.strokeStyle = 'rgba(255,201,58,0.35)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(q.x, q.y - radius);
        ctx.lineTo(q.x, q.y - radius - 130 * q.scale);
        ctx.stroke();
        ctx.fillStyle = '#fff3c4';
        ctx.font = `bold ${clamp(radius * 0.42, 12, 26)}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        const dist = Math.round(Math.hypot(p.x - ring.x, p.y - ring.y, p.z - ring.z));
        ctx.fillText(`${dist} m`, q.x, q.y + radius + 26);
      }
      if (ring.passed) {
        ctx.strokeStyle = PALETTE.ringDone;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(q.x - radius * 0.4, q.y);
        ctx.lineTo(q.x - radius * 0.1, q.y + radius * 0.35);
        ctx.lineTo(q.x + radius * 0.45, q.y - radius * 0.35);
        ctx.stroke();
      }
    }
    // Drop zones: dashed circles on the ground with a marker arrow.
    for (let i = 0; i < world.drops.length; i += 1) {
      const drop = world.drops[i];
      const ground = world.heightAt(drop.x, drop.z);
      const q = project(p, drop.x, ground + 2, drop.z);
      if (!q) continue;
      const rx = drop.r * q.scale;
      if (rx < 3) continue;
      const isNext = target.kind === 'drop' && target.index === i;
      ctx.save();
      ctx.setLineDash([10, 8]);
      ctx.lineWidth = isNext ? 4 : 3;
      ctx.strokeStyle = drop.done ? PALETTE.ringDone : isNext ? PALETTE.ringNext : PALETTE.ringFar;
      ctx.beginPath();
      ctx.ellipse(q.x, q.y, rx, Math.max(2, rx * 0.3), 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      if (isNext) {
        const bob = Math.sin(time * 3) * 8;
        ctx.fillStyle = PALETTE.ringNext;
        ctx.beginPath();
        ctx.moveTo(q.x, q.y - 46 + bob);
        ctx.lineTo(q.x - 12, q.y - 66 + bob);
        ctx.lineTo(q.x + 12, q.y - 66 + bob);
        ctx.closePath();
        ctx.fill();
        ctx.font = 'bold 15px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('DROP ZONE', q.x, q.y - 72 + bob);
      }
    }
  }

  function drawClouds(p, world) {
    const sorted = [...world.clouds].sort((a, b) => {
      const da = Math.hypot(a.x - p.x, a.z - p.z);
      const db = Math.hypot(b.x - p.x, b.z - p.z);
      return db - da;
    });
    for (const c of sorted) {
      const q = project(p, c.x, c.y, c.z);
      if (!q) continue;
      const r = c.s * q.scale;
      if (r < 4 || r > 900) continue;
      ctx.fillStyle = world.state.mission.sky === 'dusk' ? 'rgba(255,190,150,0.75)' : 'rgba(255,255,255,0.85)';
      ctx.beginPath();
      ctx.ellipse(q.x, q.y, r, r * 0.36, 0, 0, Math.PI * 2);
      ctx.ellipse(q.x - r * 0.5, q.y + r * 0.06, r * 0.55, r * 0.3, 0, 0, Math.PI * 2);
      ctx.ellipse(q.x + r * 0.5, q.y + r * 0.06, r * 0.55, r * 0.3, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  /** The courier's own aircraft, seen from behind and above in the chase view. */
  function drawPlane(p, state, time) {
    const bob = Math.sin(time * 2.2) * 2.5;
    const px = CX;
    const py = 468 + bob;
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(p.roll * 0.85);
    ctx.scale(1, 1 - p.pitch * 0.18);
    // Propeller: a translucent disc and two blades spinning with time.
    const propY = -118;
    ctx.fillStyle = 'rgba(220,230,240,0.16)';
    ctx.beginPath();
    ctx.ellipse(0, propY, 34, 34, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(40,50,60,0.75)';
    ctx.lineWidth = 5;
    const a = time * 22;
    ctx.beginPath();
    ctx.moveTo(-Math.cos(a) * 30, propY - Math.sin(a) * 30);
    ctx.lineTo(Math.cos(a) * 30, propY + Math.sin(a) * 30);
    ctx.moveTo(-Math.cos(a + Math.PI / 2) * 30, propY - Math.sin(a + Math.PI / 2) * 30);
    ctx.lineTo(Math.cos(a + Math.PI / 2) * 30, propY + Math.sin(a + Math.PI / 2) * 30);
    ctx.stroke();
    // Main wings, swept slightly, teal with orange tips.
    ctx.fillStyle = '#f4f1e8';
    ctx.beginPath();
    ctx.moveTo(-158, -58);
    ctx.lineTo(-138, -84);
    ctx.lineTo(138, -84);
    ctx.lineTo(158, -58);
    ctx.lineTo(120, -40);
    ctx.lineTo(-120, -40);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#0f7d8c';
    ctx.beginPath();
    ctx.moveTo(-158, -58);
    ctx.lineTo(-138, -84);
    ctx.lineTo(-118, -84);
    ctx.lineTo(-136, -58);
    ctx.closePath();
    ctx.moveTo(158, -58);
    ctx.lineTo(138, -84);
    ctx.lineTo(118, -84);
    ctx.lineTo(136, -58);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ff7a2f';
    ctx.fillRect(-158, -64, 10, 12);
    ctx.fillRect(148, -64, 10, 12);
    // Fuselage: nose away (up-screen), tail toward the viewer.
    const body = ctx.createLinearGradient(-26, 0, 26, 0);
    body.addColorStop(0, '#dfe7ea');
    body.addColorStop(0.5, '#ffffff');
    body.addColorStop(1, '#c9d4d8');
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.moveTo(0, -128);
    ctx.quadraticCurveTo(20, -96, 24, -40);
    ctx.quadraticCurveTo(26, 10, 20, 58);
    ctx.quadraticCurveTo(12, 78, 0, 80);
    ctx.quadraticCurveTo(-12, 78, -20, 58);
    ctx.quadraticCurveTo(-26, 10, -24, -40);
    ctx.quadraticCurveTo(-20, -96, 0, -128);
    ctx.fill();
    // Teal belly stripe and cockpit canopy.
    ctx.fillStyle = '#0f7d8c';
    ctx.beginPath();
    ctx.moveTo(-21, -30);
    ctx.quadraticCurveTo(-22, 20, -16, 56);
    ctx.lineTo(-8, 56);
    ctx.quadraticCurveTo(-12, 10, -12, -30);
    ctx.closePath();
    ctx.moveTo(21, -30);
    ctx.quadraticCurveTo(22, 20, 16, 56);
    ctx.lineTo(8, 56);
    ctx.quadraticCurveTo(12, 10, 12, -30);
    ctx.closePath();
    ctx.fill();
    const glass = ctx.createLinearGradient(0, -118, 0, -82);
    glass.addColorStop(0, '#1d3a52');
    glass.addColorStop(1, '#5f9cc4');
    ctx.fillStyle = glass;
    ctx.beginPath();
    ctx.ellipse(0, -100, 13, 17, 0, 0, Math.PI * 2);
    ctx.fill();
    // Tailplane and fin.
    ctx.fillStyle = '#e8e4d8';
    ctx.beginPath();
    ctx.moveTo(-64, 52);
    ctx.lineTo(-56, 40);
    ctx.lineTo(56, 40);
    ctx.lineTo(64, 52);
    ctx.lineTo(40, 62);
    ctx.lineTo(-40, 62);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#0f7d8c';
    ctx.beginPath();
    ctx.moveTo(-8, 62);
    ctx.lineTo(0, 6);
    ctx.lineTo(8, 62);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ff7a2f';
    ctx.beginPath();
    ctx.moveTo(-4, 26);
    ctx.lineTo(0, 6);
    ctx.lineTo(4, 26);
    ctx.closePath();
    ctx.fill();
    // Landing gear, when down.
    if (state.gearDown) {
      ctx.strokeStyle = '#2a343c';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(-16, 40);
      ctx.lineTo(-20, 78);
      ctx.moveTo(16, 40);
      ctx.lineTo(20, 78);
      ctx.stroke();
      ctx.fillStyle = '#1c242c';
      ctx.beginPath();
      ctx.arc(-20, 82, 6, 0, Math.PI * 2);
      ctx.arc(20, 82, 6, 0, Math.PI * 2);
      ctx.fill();
    }
    // Navigation lights: red left, green right, blinking white tail.
    ctx.fillStyle = '#ff4d4d';
    ctx.beginPath();
    ctx.arc(-152, -62, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#39d353';
    ctx.beginPath();
    ctx.arc(152, -62, 4, 0, Math.PI * 2);
    ctx.fill();
    if (Math.sin(time * 4) > 0) {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(0, 80, 4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function panel(x, y, w, h) {
    ctx.fillStyle = PALETTE.panel;
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 10);
    ctx.fill();
    ctx.stroke();
  }

  function drawTitle(world, best) {
    ctx.fillStyle = 'rgba(8,16,28,0.42)';
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.text;
    ctx.font = 'bold 84px system-ui, sans-serif';
    ctx.shadowColor = 'rgba(0,0,0,0.5)';
    ctx.shadowBlur = 18;
    ctx.fillText('MERPATI RUN', CX, 168);
    ctx.shadowBlur = 0;
    ctx.font = '28px system-ui, sans-serif';
    ctx.fillStyle = '#ffd9a0';
    ctx.fillText('— Archipelago Courier —', CX, 210);
    ctx.font = '19px system-ui, sans-serif';
    ctx.fillStyle = PALETTE.muted;
    ctx.fillText('Fly the mail plane across the islands. Rings, drops, one runway, one tank of fuel.', CX, 246);
    const cards = missionCards();
    for (let i = 0; i < cards.length; i += 1) {
      const c = cards[i];
      const cx = c.x + c.w / 2;
      panel(c.x, c.y, c.w, c.h);
      ctx.fillStyle = i === 0 ? PALETTE.accent : PALETTE.text;
      ctx.font = 'bold 24px system-ui, sans-serif';
      ctx.fillText(`${i + 1} · ${c.mission.name}`, cx, c.y + 38);
      ctx.fillStyle = PALETTE.muted;
      ctx.font = '16px system-ui, sans-serif';
      wrapText(c.mission.blurb, cx, c.y + 66, 300, 21);
    }
    ctx.fillStyle = PALETTE.text;
    ctx.font = '17px system-ui, sans-serif';
    ctx.fillText('↑ ↓ pitch      ← → bank      W / S throttle      G gear      P pause      M sound', CX, 596);
    ctx.fillStyle = PALETTE.accent;
    ctx.font = 'bold 20px system-ui, sans-serif';
    ctx.fillText('Click a mission, or press 1–3, then Space to fly', CX, 632);
    if (best > 0) {
      ctx.fillStyle = PALETTE.muted;
      ctx.font = '16px system-ui, sans-serif';
      ctx.fillText(`Best score: ${best}`, CX, 662);
    }
  }

  function wrapText(text, x, y, maxWidth, lineHeight) {
    const words = text.split(' ');
    let line = '';
    let yy = y;
    for (const word of words) {
      const test = line ? `${line} ${word}` : word;
      if (ctx.measureText(test).width > maxWidth && line) {
        ctx.fillText(line, x, yy);
        line = word;
        yy += lineHeight;
      } else {
        line = test;
      }
    }
    ctx.fillText(line, x, yy);
  }

  function drawCentre(message, sub, colour, scoreLine) {
    panel(CX - 330, 250, 660, 190);
    ctx.textAlign = 'center';
    ctx.fillStyle = colour || PALETTE.text;
    ctx.font = 'bold 44px system-ui, sans-serif';
    ctx.fillText(message, CX, 312);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = '19px system-ui, sans-serif';
    ctx.fillText(sub, CX, 352);
    ctx.fillStyle = PALETTE.accent;
    ctx.font = 'bold 18px system-ui, sans-serif';
    ctx.fillText('Press R to fly again · 1–3 to change mission', CX, 382);
    if (scoreLine) {
      ctx.fillStyle = PALETTE.text;
      ctx.font = 'bold 21px system-ui, sans-serif';
      ctx.fillText(scoreLine, CX, 420);
    }
  }

  // Set by draw() so the ridge painter can read the world.
  let worldRef = null;

  function draw(world, screen, best, muted) {
    worldRef = world;
    const state = world.state;
    const p = state.plane;
    const sky = SKIES[state.mission.sky];
    const time = state.time;

    ctx.save();
    ctx.clearRect(0, 0, FIELD.width, FIELD.height);
    // The world rolls with the bank; the HUD never does.
    ctx.translate(CX, CY);
    ctx.rotate(-p.roll);
    ctx.translate(-CX, -CY);
    drawSky(p, sky, time);
    drawRidges(p, sky);
    drawSea(p, sky, time);
    const farFirst = [...world.islands].sort((a, b) => {
      const da = Math.hypot(a.x - p.x, a.z - p.z);
      const db = Math.hypot(b.x - p.x, b.z - p.z);
      return db - da;
    });
    for (const isle of farFirst) drawIsland(p, isle);
    drawRings(p, world, time);
    drawClouds(p, world);
    ctx.restore();

    // Soft vignette for depth.
    const vig = ctx.createRadialGradient(CX, CY, 320, CX, CY, 780);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(0,0,0,0.28)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);

    if (screen !== SCREEN_TITLE) drawPlane(p, state, time);
    if (screen === SCREEN_PLAY || screen === SCREEN_PAUSED) {
      drawHud(ctx, world, muted);
    }
    if (screen === SCREEN_TITLE) drawTitle(world, best);
    else if (screen === SCREEN_PAUSED) drawCentre('PAUSED', 'The mail can wait a minute.', PALETTE.text);
    else if (screen === SCREEN_OVER) {
      drawCentre('CRASHED', state.crashed || 'The flight is over.', PALETTE.bad, `Score ${state.score}   ·   Best ${Math.max(best, state.score)}`);
    } else if (screen === SCREEN_DONE) {
      drawCentre('DELIVERED', `Landed on Runway 07 · ${Math.round(state.elapsed)}s in the air.`, PALETTE.good, `Score ${state.score}   ·   Best ${Math.max(best, state.score)}`);
    }
  }

  /** Title-screen mission cards, in logical coordinates (also used for clicks). */
  function missionCards() {
    const w = 330;
    const h = 128;
    const gap = 26;
    const total = 3 * w + 2 * gap;
    const x0 = (FIELD.width - total) / 2;
    return MISSIONS.map((mission, i) => ({
      mission,
      x: x0 + i * (w + gap),
      y: 292,
      w,
      h,
    }));
  }

  return { draw, missionCards };
}
