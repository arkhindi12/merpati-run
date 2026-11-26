// The instruments: altitude, speed, heading, artificial horizon, throttle, fuel,
// score and the mission objective, drawn flat over the chase view and never rolled.
import { FIELD, PALETTE, PLANE, WORLD } from './config.js';
import { clamp, headingDegrees } from './random.js';

const CX = FIELD.width / 2;

function mono(ctx, size, weight) {
  ctx.font = `${weight || 'bold'} ${size}px "SF Mono", ui-monospace, Menlo, Consolas, monospace`;
}

function label(ctx, text, x, y, align) {
  ctx.textAlign = align || 'left';
  ctx.fillStyle = PALETTE.muted;
  ctx.font = '11px system-ui, sans-serif';
  ctx.fillText(text, x, y);
}

function readout(ctx, text, x, y, align, colour) {
  ctx.textAlign = align || 'left';
  ctx.fillStyle = colour || PALETTE.text;
  mono(ctx, 30);
  ctx.fillText(text, x, y);
}

function bar(ctx, x, y, w, h, frac, colour, bg) {
  ctx.fillStyle = bg || 'rgba(255,255,255,0.16)';
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = colour;
  ctx.fillRect(x, y, w * clamp(frac, 0, 1), h);
}

/** Compass strip across the top, with the current heading bugged in the middle. */
function drawCompass(ctx, heading) {
  const y = 34;
  const deg = headingDegrees(heading);
  ctx.fillStyle = 'rgba(10,18,30,0.55)';
  ctx.fillRect(CX - 190, 12, 380, 44);
  ctx.strokeStyle = PALETTE.panelEdge;
  ctx.strokeRect(CX - 190, 12, 380, 44);
  ctx.save();
  ctx.beginPath();
  ctx.rect(CX - 190, 12, 380, 44);
  ctx.clip();
  ctx.textAlign = 'center';
  for (let d = -60; d <= 60; d += 5) {
    const hd = ((deg + d) % 360 + 360) % 360;
    const x = CX + d * 3;
    const major = hd % 30 === 0;
    ctx.strokeStyle = major ? PALETTE.text : 'rgba(255,255,255,0.45)';
    ctx.beginPath();
    ctx.moveTo(x, major ? y - 8 : y - 4);
    ctx.lineTo(x, y + 8);
    ctx.stroke();
    if (major) {
      ctx.fillStyle = PALETTE.text;
      ctx.font = 'bold 12px system-ui, sans-serif';
      const name = hd === 0 ? 'N' : hd === 90 ? 'E' : hd === 180 ? 'S' : hd === 270 ? 'W' : String(hd).padStart(3, '0');
      ctx.fillText(name, x, y - 12);
    }
  }
  ctx.restore();
  // Heading bug.
  ctx.fillStyle = PALETTE.accent;
  ctx.beginPath();
  ctx.moveTo(CX - 7, 12);
  ctx.lineTo(CX + 7, 12);
  ctx.lineTo(CX, 24);
  ctx.closePath();
  ctx.fill();
  mono(ctx, 15);
  ctx.fillStyle = PALETTE.accent;
  ctx.fillText(String(deg).padStart(3, '0'), CX, 52);
}

/** Artificial horizon: sky and ground halves that roll and pitch with the aircraft. */
function drawAttitude(ctx, pitch, roll) {
  const x = 92;
  const y = 150;
  const r = 52;
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.clip();
  ctx.translate(x, y);
  ctx.rotate(-roll);
  const pitchPx = clamp(pitch * 90, -r, r);
  ctx.fillStyle = '#3f8fd2';
  ctx.fillRect(-r - 2, -r - 2 - pitchPx, r * 2 + 4, r + 2 + pitchPx);
  ctx.fillStyle = '#7a5a34';
  ctx.fillRect(-r - 2, pitchPx, r * 2 + 4, r + 2 - pitchPx + 2);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-r, pitchPx);
  ctx.lineTo(r, pitchPx);
  ctx.stroke();
  ctx.restore();
  ctx.strokeStyle = PALETTE.panelEdge;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.stroke();
  // Fixed wings.
  ctx.strokeStyle = PALETTE.accent;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(x - 34, y);
  ctx.lineTo(x - 12, y);
  ctx.moveTo(x + 12, y);
  ctx.lineTo(x + 34, y);
  ctx.stroke();
  label(ctx, 'ATTITUDE', x, y + r + 18, 'center');
}

export function drawHud(ctx, world, muted) {
  const state = world.state;
  const p = state.plane;
  const target = world.nextTarget();
  const knots = Math.round(p.speed * 1.944);
  const altM = Math.max(0, Math.round(p.y));
  const terrain = Math.max(0, Math.round(p.y - world.heightAt(p.x, p.z)));

  // Backing chips so the digits stay readable over bright sky or sea.
  ctx.fillStyle = 'rgba(10,18,30,0.55)';
  ctx.fillRect(16, 12, 210, 86);
  ctx.fillRect(FIELD.width - 226, 12, 210, 86);

  // Altitude (left) and speed (right).
  label(ctx, 'ALTITUDE · m', 28, 30);
  readout(ctx, String(altM), 28, 62);
  label(ctx, `AGL ${terrain} m`, 28, 86);
  label(ctx, 'AIRSPEED · kt', FIELD.width - 28, 30, 'right');
  readout(ctx, String(knots), FIELD.width - 28, 62, 'right');
  const vs = p.vspeed;
  ctx.fillStyle = vs > 0.5 ? PALETTE.good : vs < -0.5 ? PALETTE.bad : PALETTE.muted;
  ctx.font = 'bold 13px system-ui, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(vs > 0.5 ? `▲ +${vs.toFixed(1)} m/s` : vs < -0.5 ? `▼ ${vs.toFixed(1)} m/s` : '— level', FIELD.width - 28, 86);

  drawCompass(ctx, p.heading);
  drawAttitude(ctx, p.pitch, p.roll);

  // Throttle bar, right edge.
  label(ctx, 'THROTTLE', FIELD.width - 44, 128, 'right');
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.fillRect(FIELD.width - 44, 136, 18, 150);
  ctx.fillStyle = state.fuel <= 0 ? PALETTE.bad : PALETTE.accent;
  const th = p.throttle * 150;
  ctx.fillRect(FIELD.width - 44, 136 + 150 - th, 18, th);
  mono(ctx, 13);
  ctx.fillStyle = PALETTE.text;
  ctx.textAlign = 'right';
  ctx.fillText(`${Math.round(p.throttle * 100)}%`, FIELD.width - 44, 304);

  // Fuel, bottom left, with a gear light.
  label(ctx, 'FUEL', 28, 640);
  bar(ctx, 28, 648, 180, 12, state.fuel / state.mission.fuel, state.fuel < 20 ? PALETTE.bad : state.fuel < 45 ? PALETTE.warn : PALETTE.good);
  ctx.fillStyle = PALETTE.text;
  ctx.font = 'bold 13px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(`${Math.round(state.fuel)}`, 214, 659);
  ctx.fillStyle = state.gearDown ? PALETTE.good : PALETTE.muted;
  ctx.beginPath();
  ctx.arc(34, 684, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = PALETTE.text;
  ctx.font = '13px system-ui, sans-serif';
  ctx.fillText(state.gearDown ? 'GEAR DOWN' : 'GEAR UP — press G to land', 46, 688);

  // Score and objective, bottom right.
  ctx.textAlign = 'right';
  label(ctx, 'SCORE', FIELD.width - 28, 640, 'right');
  readout(ctx, String(state.score), FIELD.width - 28, 668, 'right');
  ctx.fillStyle = PALETTE.text;
  ctx.font = '15px system-ui, sans-serif';
  let objective;
  if (target.kind === 'ring') objective = `RING ${target.index + 1} / ${target.total}`;
  else if (target.kind === 'drop') objective = `DROP ${target.index + 1} / ${target.total} — stay low`;
  else objective = 'LAND ON RUNWAY 07';
  ctx.fillText(objective, FIELD.width - 28, 692);

  // Next-target distance, under the compass.
  const dist = Math.round(Math.hypot(p.x - target.x, p.y - target.y, p.z - target.z));
  ctx.textAlign = 'center';
  ctx.fillStyle = PALETTE.accent;
  ctx.font = 'bold 15px system-ui, sans-serif';
  ctx.fillText(`${target.kind === 'runway' ? 'RUNWAY' : target.kind.toUpperCase()} ${dist} m`, CX, 78);

  // Flight-path reticle.
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(CX, 330, 9, 0, Math.PI * 2);
  ctx.moveTo(CX - 16, 330);
  ctx.lineTo(CX - 9, 330);
  ctx.moveTo(CX + 9, 330);
  ctx.lineTo(CX + 16, 330);
  ctx.moveTo(CX, 314);
  ctx.lineTo(CX, 321);
  ctx.moveTo(CX, 339);
  ctx.lineTo(CX, 346);
  ctx.stroke();

  // Warnings, flashing.
  const blink = Math.sin(state.time * 6) > 0;
  let warn = null;
  if (state.fuel <= 0) warn = 'FUEL EMPTY — GLIDE TO THE RUNWAY';
  else if (state.fuel < 15) warn = 'LOW FUEL';
  else if (p.speed < PLANE.stallSpeed) warn = 'STALL — NOSE DOWN, THROTTLE UP';
  else if (p.y - world.heightAt(p.x, p.z) < 60 && p.vspeed < -2 && !(target.kind === 'runway' && state.gearDown)) warn = 'PULL UP';
  else if (target.kind === 'runway' && !state.gearDown && Math.hypot(p.x - WORLD.runway.x, p.z - 8500) < 2500) warn = 'GEAR UP — PRESS G';
  if (warn && blink) {
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.bad;
    ctx.font = 'bold 20px system-ui, sans-serif';
    ctx.fillText(warn, CX, 108);
  }
  if (muted) {
    ctx.textAlign = 'left';
    ctx.fillStyle = PALETTE.muted;
    ctx.font = '13px system-ui, sans-serif';
    ctx.fillText('MUTED (M)', 28, 620);
  }
}
