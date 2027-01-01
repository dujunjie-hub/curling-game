// render.js — everything drawn: the arena, the sheet from above, house
// rings, granite stones with coloured handles, sweepers and their brush
// trail, the aim arc, and a scoreboard in the sport's own spirit
// (per-end grid, hammer marker, stones remaining). Canvas 2D, no assets;
// ice pebble and crowd are generated once from a seed.

import { SHEET } from './physics.js';

export const W = 1280, H = 720;
export const TEAMS = [
  { name: 'AURORA', handle: '#19b8c9', dark: '#0b6e7a', light: '#7fe3f0' },
  { name: 'EMBER', handle: '#e8452c', dark: '#8f2413', light: '#ffb199' },
];

// World (metres) to screen. The sheet runs left (hack) to right (house).
const VIEW = { x0: 0.9, x1: 27.3, centreY: 318 };
const SX = (W - 56) / (VIEW.x1 - VIEW.x0);
const SY = SX;   // uniform scale: the house is a circle, stones are round
export function toScreen(x, y) {
  return [28 + (x - VIEW.x0) * SX, VIEW.centreY - y * SY];
}
export function scaleX() { return SX; }

function seededRand(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

let icePattern = null, crowd = null;
function makeIcePattern() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#e8f2f7'; g.fillRect(0, 0, 256, 256);
  const rnd = seededRand(20261229);
  for (let i = 0; i < 2600; i++) {
    const x = rnd() * 256, y = rnd() * 256, r = 0.6 + rnd() * 1.5;
    g.fillStyle = rnd() > 0.5 ? 'rgba(255,255,255,0.55)' : 'rgba(168,199,219,0.35)';
    g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
  }
  for (let i = 0; i < 26; i++) {           // skate scratches
    g.strokeStyle = 'rgba(150,180,200,0.16)';
    g.lineWidth = 1;
    const x = rnd() * 256, y = rnd() * 256, a = rnd() * Math.PI;
    g.beginPath(); g.moveTo(x, y);
    g.lineTo(x + Math.cos(a) * 60, y + Math.sin(a) * 60); g.stroke();
  }
  return c;
}
function makeCrowd() {
  const rnd = seededRand(7712);
  const dots = [];
  const palette = ['#3a4a6b', '#5b4a68', '#6b3a3a', '#2e5b54', '#74624a', '#44557a', '#7a4455'];
  for (let i = 0; i < 900; i++) {
    const top = rnd() > 0.5;
    dots.push({
      x: rnd() * W,
      y: top ? 70 + rnd() * 92 : 462 + rnd() * 76,
      r: 2.2 + rnd() * 2.6,
      c: palette[(rnd() * palette.length) | 0],
      ph: rnd() * 7,
    });
  }
  return dots;
}

function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

function drawArena(g, t) {
  const grad = g.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, '#10182b');
  grad.addColorStop(0.5, '#1a2742');
  grad.addColorStop(1, '#0c1220');
  g.fillStyle = grad; g.fillRect(0, 0, W, H);
  if (!crowd) crowd = makeCrowd();
  for (const d of crowd) {
    const bob = Math.sin(t * 1.7 + d.ph) * 1.1;
    g.fillStyle = d.c;
    g.beginPath(); g.arc(d.x, d.y + bob, d.r, 0, 7); g.fill();
    g.fillStyle = 'rgba(232,196,168,0.85)';
    g.beginPath(); g.arc(d.x, d.y + bob - d.r * 0.85, d.r * 0.55, 0, 7); g.fill();
  }
  // Boards with house sponsors (all invented).
  const boards = ['GRANITE & CO', 'NORTHLIGHT BANK', 'PEBBLE ICE Co.', 'BUTTON ALE', 'AURORA AIR', 'SWEEP HARDWARE'];
  g.font = '700 15px system-ui, sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  boards.forEach((name, i) => {
    const bw = W / boards.length;
    g.fillStyle = i % 2 ? '#f2f5f8' : '#dbe7f2';
    g.fillRect(i * bw + 2, 546, bw - 4, 30);
    g.fillStyle = i % 2 ? '#274b73' : '#7a2e1d';
    g.fillText(name, i * bw + bw / 2, 562);
  });
}

function drawSheet(g) {
  const [lx, ty] = toScreen(-0.4, SHEET.halfWidth + 0.55);
  const [rx, by] = toScreen(27.4, -SHEET.halfWidth - 0.55);
  g.save();
  g.shadowColor = 'rgba(0,0,0,0.55)'; g.shadowBlur = 26; g.shadowOffsetY = 8;
  g.fillStyle = '#dfeef6';
  roundRect(g, lx, ty, rx - lx, by - ty, 14); g.fill();
  g.restore();
  if (!icePattern) icePattern = makeIcePattern();
  g.save();
  roundRect(g, lx, ty, rx - lx, by - ty, 14); g.clip();
  g.fillStyle = g.createPattern(icePattern, 'repeat');
  g.fillRect(lx, ty, rx - lx, by - ty);
  const sheen = g.createLinearGradient(lx, ty, rx, by);
  sheen.addColorStop(0, 'rgba(255,255,255,0.20)');
  sheen.addColorStop(0.45, 'rgba(255,255,255,0)');
  sheen.addColorStop(1, 'rgba(120,170,210,0.14)');
  g.fillStyle = sheen; g.fillRect(lx, ty, rx - lx, by - ty);

  const line = (x, colour, width, dash = []) => {
    const [sx] = toScreen(x, 0);
    g.strokeStyle = colour; g.lineWidth = width; g.setLineDash(dash);
    g.beginPath(); g.moveTo(sx, ty + 4); g.lineTo(sx, by - 4); g.stroke();
    g.setLineDash([]);
  };
  // Centre line and side lines.
  const [, cy] = toScreen(0, 0);
  g.strokeStyle = 'rgba(70,110,160,0.5)'; g.lineWidth = 2;
  g.beginPath(); g.moveTo(lx + 6, cy); g.lineTo(rx - 6, cy); g.stroke();
  for (const sgn of [1, -1]) {
    const [, sy] = toScreen(0, sgn * SHEET.halfWidth);
    g.strokeStyle = 'rgba(70,110,160,0.65)';
    g.beginPath(); g.moveTo(lx + 6, sy); g.lineTo(rx - 6, sy); g.stroke();
  }
  line(SHEET.hogNearX, 'rgba(200,50,40,0.75)', 7);
  line(SHEET.hogFarX, 'rgba(200,50,40,0.85)', 7);
  line(SHEET.teeX, 'rgba(70,110,160,0.55)', 2.5);
  line(SHEET.backX, 'rgba(70,110,160,0.8)', 3.5);
  // Free-guard zone shading.
  const [fgx] = toScreen(SHEET.hogFarX, 0);
  const [fgx2] = toScreen(SHEET.teeX, 0);
  g.fillStyle = 'rgba(90,160,220,0.07)';
  g.fillRect(fgx, ty + 4, fgx2 - fgx, by - ty - 8);

  // The house: 12ft blue, 8ft white, 4ft red, button.
  const [hx, hy] = toScreen(SHEET.teeX, 0);
  const rings = [
    [SHEET.houseR, '#2b6cb8'],
    [SHEET.houseR * 0.67, '#f4f8fb'],
    [SHEET.houseR * 0.34, '#d23b2a'],
    [0.15, '#f4f8fb'],
  ];
  for (const [r, colour] of rings) {
    g.fillStyle = colour;
    g.beginPath(); g.ellipse(hx, hy, r * SX, r * SY, 0, 0, 7); g.fill();
  }
  g.strokeStyle = 'rgba(40,70,110,0.35)'; g.lineWidth = 1.5;
  g.beginPath(); g.ellipse(hx, hy, SHEET.houseR * SX, SHEET.houseR * SY, 0, 0, 7); g.stroke();
  // Near house ghost (the far end of the sheet) and hacks.
  const [nx] = toScreen(3.57, 0);
  g.strokeStyle = 'rgba(90,130,175,0.35)'; g.lineWidth = 3;
  g.beginPath(); g.ellipse(nx, cy, SHEET.houseR * SX * 0.98, SHEET.houseR * SY * 0.98, 0, 0, 7); g.stroke();
  for (const hxPos of [SHEET.hackX - 0.55, 26.9]) {
    const [px] = toScreen(hxPos, 0);
    g.fillStyle = '#33506e';
    roundRect(g, px - 4, cy - 15, 8, 30, 3); g.fill();
  }
  g.restore();
  // Labels a broadcast would paint on the ice.
  g.fillStyle = 'rgba(60,95,140,0.75)';
  g.font = '700 13px system-ui, sans-serif'; g.textAlign = 'center';
  const [hogX] = toScreen(SHEET.hogFarX, 0);
  g.fillText('HOG LINE', hogX, ty + 18);
  const [fgLabelX] = toScreen((SHEET.hogFarX + SHEET.teeX) / 2 - 0.9, 0);
  g.fillText('FREE-GUARD ZONE', fgLabelX, by - 14);
}

export function drawStone(g, s, opts = {}) {
  const [x, y] = toScreen(s.x, s.y);
  const r = SHEET.stoneR * SX * 1.62;  // drawn generous so handles read at thumbnail size
  const team = TEAMS[s.team];
  g.save();
  if (opts.ghost) g.globalAlpha = 0.45;
  g.fillStyle = 'rgba(30,55,85,0.30)';
  g.beginPath(); g.ellipse(x + 3, y + r * 0.42, r * 0.98, r * 0.55, 0, 0, 7); g.fill();
  const body = g.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.15, x, y, r);
  body.addColorStop(0, '#c9d2d9');
  body.addColorStop(0.55, '#8d9aa5');
  body.addColorStop(0.85, '#5d6b76');
  body.addColorStop(1, '#46525c');
  g.fillStyle = body;
  g.beginPath(); g.ellipse(x, y, r, r * 0.92, 0, 0, 7); g.fill();
  g.strokeStyle = 'rgba(28,42,58,0.85)'; g.lineWidth = 2.2;
  g.beginPath(); g.ellipse(x, y, r, r * 0.92, 0, 0, 7); g.stroke();
  // Running band and polished top.
  g.strokeStyle = 'rgba(240,246,250,0.8)'; g.lineWidth = 2;
  g.beginPath(); g.ellipse(x, y, r * 0.97, r * 0.89, 0, 0, 7); g.stroke();
  g.fillStyle = '#aeb9c2';
  g.beginPath(); g.ellipse(x, y - r * 0.06, r * 0.68, r * 0.6, 0, 0, 7); g.fill();
  // Handle: coloured grip on a stem, rotated by the stone's turn.
  const a = s.angle || 0;
  g.translate(x, y - r * 0.06);
  g.rotate(a);
  g.fillStyle = team.dark;
  roundRect(g, -r * 0.16, -r * 0.16, r * 0.32, r * 0.32, 3); g.fill();
  g.fillStyle = team.handle;
  roundRect(g, -r * 0.66, -r * 0.21, r * 1.32, r * 0.42, r * 0.21); g.fill();
  g.fillStyle = team.light;
  roundRect(g, -r * 0.66, -r * 0.21, r * 1.32, r * 0.15, r * 0.07); g.fill();
  g.restore();
  if (opts.ring) {
    g.strokeStyle = opts.ring; g.lineWidth = 3;
    g.setLineDash([6, 5]);
    g.beginPath(); g.ellipse(x, y, r + 6, (r + 6) * 0.92, 0, 0, 7); g.stroke();
    g.setLineDash([]);
  }
}

// A sweeper: simple top-down figure, broom working side to side ahead of
// the stone. phase drives the brush stroke; effort drives its speed.
function drawSweeper(g, x, y, team, phase, effort, side) {
  const [sx, sy] = toScreen(x, y);
  const brushX = sx + 16, brushY = sy + Math.sin(phase) * 15 * (0.4 + effort);
  g.strokeStyle = '#7a5a38'; g.lineWidth = 4; g.lineCap = 'round';
  g.beginPath(); g.moveTo(sx + 4, sy); g.lineTo(brushX, brushY); g.stroke();
  g.fillStyle = TEAMS[team].handle;
  roundRect(g, brushX - 3, brushY - 13, 9, 26, 3); g.fill();
  g.fillStyle = 'rgba(255,255,255,0.85)';
  for (let i = -2; i <= 2; i++) g.fillRect(brushX + 5, brushY + i * 5 - 1, 5, 2);
  // Body, head, team jacket.
  g.fillStyle = TEAMS[team].dark;
  g.beginPath(); g.ellipse(sx, sy, 10, 13, side * 0.3, 0, 7); g.fill();
  g.fillStyle = TEAMS[team].handle;
  g.beginPath(); g.ellipse(sx, sy, 7, 9.5, side * 0.3, 0, 7); g.fill();
  g.fillStyle = '#e8c4a8';
  g.beginPath(); g.arc(sx - 2, sy, 5.2, 0, 7); g.fill();
  g.fillStyle = '#22314a';
  g.beginPath(); g.arc(sx - 3.4, sy, 5.2, Math.PI * 0.55, Math.PI * 1.5); g.fill();
}

function drawBrushTrail(g, particles) {
  for (const p of particles) {
    const [x, y] = toScreen(p.x, p.y);
    g.fillStyle = `rgba(25,105,195,${0.75 * p.life})`;
    g.beginPath(); g.ellipse(x, y, 11 * p.life + 3.5, 5.5 * p.life + 2.2, 0, 0, 7); g.fill();
    g.fillStyle = `rgba(10,70,150,${0.5 * p.life})`;
    g.beginPath(); g.ellipse(x, y, 6 * p.life + 2, 3 * p.life + 1.4, 0, 0, 7); g.fill();
  }
}

function drawAim(g, aim) {
  if (!aim) return;
  g.save();
  // Swept-reach band first (under the true line): amber dots and a
  // hollow ghost where full sweeping could carry this delivery.
  if (aim.sweptPath) {
    for (let i = 1; i < aim.sweptPath.length; i++) {
      const [x, y] = toScreen(aim.sweptPath[i].x, aim.sweptPath[i].y);
      g.fillStyle = 'rgba(232,177,58,0.5)';
      g.beginPath(); g.arc(x, y, 5.2, 0, 7); g.fill();
    }
  }
  // The true unswept trajectory.
  const pts = aim.path;
  for (let i = 1; i < pts.length; i++) {
    const [x, y] = toScreen(pts[i].x, pts[i].y);
    const fade = 1 - i / pts.length;
    g.fillStyle = `rgba(20,90,160,${0.25 + fade * 0.6})`;
    g.beginPath(); g.arc(x, y, 4.0, 0, 7); g.fill();
  }
  if (aim.sweptStop) {
    drawStone(g, { x: aim.sweptStop.x, y: aim.sweptStop.y, team: aim.team, angle: 0 },
      { ghost: true, ring: 'rgba(200,140,20,0.9)' });
  }
  if (aim.stop) {
    drawStone(g, { x: aim.stop.x, y: aim.stop.y, team: aim.team, angle: 0 }, { ghost: true, ring: 'rgba(20,90,160,0.8)' });
  }
  // Labels so the two ghosts can never be confused.
  g.font = '800 11.5px system-ui, sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  const label = (pos, text, colour, dy) => {
    if (!pos) return;
    const [x, y] = toScreen(pos.x, pos.y);
    const w = g.measureText(text).width + 12;
    g.fillStyle = 'rgba(244,248,251,0.9)';
    roundRect(g, x - w / 2, y + dy - 9, w, 18, 5); g.fill();
    g.fillStyle = colour;
    g.fillText(text, x, y + dy);
  };
  label(aim.stop, 'NO SWEEP', '#14508c', 26);
  label(aim.sweptStop, 'FULL SWEEP', '#8a6410', -26);
  // Broom target where the skip stands.
  if (aim.target) {
    const [x, y] = toScreen(aim.target.x, aim.target.y);
    g.strokeStyle = '#c22f1d'; g.lineWidth = 3;
    g.beginPath();
    g.moveTo(x - 9, y - 9); g.lineTo(x + 9, y + 9);
    g.moveTo(x + 9, y - 9); g.lineTo(x - 9, y + 9);
    g.stroke();
  }
  g.restore();
}


// House zoom inset: a true house camera, not a thumbnail of one. The
// main sheet renders the house ~170 px across; this window renders it
// ~340 px (scale ~93 px/m vs the sheet's ~46), so collisions, the
// brush trail, measurement lines and the gold counting rings stay
// legible even at screenshot-thumbnail size. It sits top-left over
// the crowd and the delivery run; scoreboard, delivery panel and the
// house itself stay clear.
function drawHouseInset(g, view) {
  if (!view.inset) return;
  const x = 16, y = 76, w = 448, h = 408;
  const wx0 = SHEET.teeX - 2.45, wx1 = SHEET.teeX + 2.25;
  const wy = 2.02;
  const sc = Math.min((w - 12) / (wx1 - wx0), (h - 34) / (wy * 2));
  const cx = x + w / 2 - ((wx0 + wx1) / 2 - SHEET.teeX) * sc;
  const cy = y + 34 + (h - 40) / 2;
  const P = (mx, my) => [cx + (mx - SHEET.teeX) * sc, cy - my * sc];
  g.save();
  g.fillStyle = 'rgba(10,18,34,0.94)';
  roundRect(g, x, y, w, h, 12); g.fill();
  g.strokeStyle = 'rgba(232,177,58,0.75)'; g.lineWidth = 2;
  roundRect(g, x, y, w, h, 12); g.stroke();
  g.fillStyle = '#e8b13a';
  g.font = '800 14px system-ui, sans-serif';
  g.textAlign = 'left'; g.textBaseline = 'middle';
  g.fillText('HOUSE ZOOM · 2×', x + 14, y + 17);
  g.fillStyle = '#9fb4cc';
  g.font = '600 12px system-ui, sans-serif';
  g.textAlign = 'right';
  g.fillText('gold ring = counting · white = shot stone', x + w - 14, y + 17);
  g.beginPath(); roundRect(g, x + 6, y + 28, w - 12, h - 34, 8); g.clip();
  g.fillStyle = '#e8f2f7'; g.fillRect(x, y + 28, w, h - 28);
  // Free-guard zone tint, tee/back/centre lines, side lines.
  const [teex] = P(SHEET.teeX, 0);
  g.fillStyle = 'rgba(90,160,220,0.10)';
  g.fillRect(x + 6, y + 28, teex - (x + 6), h - 34);
  for (const [lx, col] of [[SHEET.teeX, 'rgba(70,110,160,0.55)'], [SHEET.backX, 'rgba(70,110,160,0.85)']]) {
    const [sx] = P(lx, 0);
    g.strokeStyle = col; g.lineWidth = 2.5;
    g.beginPath(); g.moveTo(sx, y + 28); g.lineTo(sx, y + h - 6); g.stroke();
  }
  g.strokeStyle = 'rgba(70,110,160,0.35)'; g.lineWidth = 2;
  g.beginPath(); g.moveTo(x + 6, cy); g.lineTo(x + w - 6, cy); g.stroke();
  for (const sy of [SHEET.halfWidth, -SHEET.halfWidth]) {
    const [, py] = P(SHEET.teeX, sy);
    g.strokeStyle = 'rgba(194,47,29,0.55)'; g.lineWidth = 3;
    g.beginPath(); g.moveTo(x + 6, py); g.lineTo(x + w - 6, py); g.stroke();
  }
  const [hx, hy] = P(SHEET.teeX, 0);
  for (const [r, colour] of [[SHEET.houseR, '#2b6cb8'], [SHEET.houseR * 0.67, '#f4f8fb'],
                             [SHEET.houseR * 0.34, '#d23b2a'], [0.15, '#f4f8fb']]) {
    g.fillStyle = colour;
    g.beginPath(); g.arc(hx, hy, r * sc, 0, 7); g.fill();
  }
  // Brush trail inside the zoom window, scaled with the camera.
  for (const p of view.trail || []) {
    if (p.x < wx0 || p.x > wx1) continue;
    const [px, py] = P(p.x, p.y);
    g.fillStyle = `rgba(25,105,195,${0.5 * p.life})`;
    g.beginPath(); g.ellipse(px, py, 17 * p.life + 4, 8 * p.life + 3, 0, 0, 7); g.fill();
  }
  // Sweepers working in the house, brooms down.
  for (const sw of view.sweepers || []) {
    if (sw.x < wx0 || sw.x > wx1) continue;
    const [px, py] = P(sw.x, sw.y);
    const brushX = px + 30, brushY = py + Math.sin(sw.phase) * 26 * (0.4 + sw.effort);
    g.strokeStyle = '#7a5a38'; g.lineWidth = 6; g.lineCap = 'round';
    g.beginPath(); g.moveTo(px + 6, py); g.lineTo(brushX, brushY); g.stroke();
    g.fillStyle = TEAMS[sw.team].handle;
    roundRect(g, brushX - 5, brushY - 22, 14, 44, 4); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.9)';
    for (let i = -2; i <= 2; i++) g.fillRect(brushX + 8, brushY + i * 8 - 1.5, 8, 3);
    g.fillStyle = TEAMS[sw.team].dark;
    g.beginPath(); g.ellipse(px, py, 16, 21, sw.side * 0.3, 0, 7); g.fill();
    g.fillStyle = TEAMS[sw.team].handle;
    g.beginPath(); g.ellipse(px, py, 11, 15, sw.side * 0.3, 0, 7); g.fill();
    g.fillStyle = '#e8c4a8';
    g.beginPath(); g.arc(px - 3, py, 8.5, 0, 7); g.fill();
    g.fillStyle = '#22314a';
    g.beginPath(); g.arc(px - 5.5, py, 8.5, Math.PI * 0.55, Math.PI * 1.5); g.fill();
  }
  // Stones; shot stone = closest to the button among those in house.
  const live = view.stones.filter(st => !st.removed && st.x > wx0 - 0.3 && st.x < wx1 + 0.3);
  let shot = null, best = 1e9;
  for (const st of live) {
    const d = Math.hypot(st.x - SHEET.teeX, st.y);
    if (d <= SHEET.houseR + SHEET.stoneR && d < best) { best = d; shot = st; }
  }
  for (const st of live) {
    const [px, py] = P(st.x, st.y);
    const r = SHEET.stoneR * sc * 1.32;
    g.fillStyle = 'rgba(30,55,85,0.30)';
    g.beginPath(); g.ellipse(px + 3, py + r * 0.4, r, r * 0.55, 0, 0, 7); g.fill();
    const body = g.createRadialGradient(px - r * 0.35, py - r * 0.4, r * 0.15, px, py, r);
    body.addColorStop(0, '#c9d2d9'); body.addColorStop(0.6, '#8d9aa5'); body.addColorStop(1, '#46525c');
    g.fillStyle = body;
    g.beginPath(); g.arc(px, py, r, 0, 7); g.fill();
    g.strokeStyle = 'rgba(28,42,58,0.85)'; g.lineWidth = 2.4;
    g.beginPath(); g.arc(px, py, r, 0, 7); g.stroke();
    g.save(); g.translate(px, py); g.rotate(st.angle || 0);
    g.fillStyle = TEAMS[st.team].handle;
    roundRect(g, -r * 0.66, -r * 0.21, r * 1.32, r * 0.42, r * 0.21); g.fill();
    g.restore();
    const counting = view.countingRings && view.countingRings.has(st);
    if (counting || st === shot) {
      g.strokeStyle = counting ? '#e8b13a' : '#ffffff';
      g.lineWidth = 4; g.setLineDash([8, 5]);
      g.beginPath(); g.arc(px, py, r + 7, 0, 7); g.stroke();
      g.setLineDash([]);
    }
  }
  // Measurement lines + cm labels, mirrored large during scoring.
  if (view.measure) {
    view.measure.forEach((m, i) => {
      const [px, py] = P(m.stone.x, m.stone.y);
      g.strokeStyle = m.counting ? '#e8b13a' : 'rgba(60,90,125,0.75)';
      g.lineWidth = m.counting ? 3.5 : 2;
      g.setLineDash([7, 5]);
      g.beginPath(); g.moveTo(hx, hy); g.lineTo(px, py); g.stroke();
      g.setLineDash([]);
      if (!m.label) return;
      // Stagger labels either side of the line so close measures
      // (39cm vs 47cm) never sit on top of each other.
      const mx = (hx + px) / 2 + (i % 2 ? 36 : -36);
      const my = (hy + py) / 2 + (i % 2 ? 22 : -22);
      g.font = '800 17px system-ui, sans-serif'; g.textAlign = 'center';
      g.fillStyle = 'rgba(244,248,251,0.92)';
      roundRect(g, mx - 34, my - 12, 68, 24, 6); g.fill();
      g.fillStyle = m.counting ? '#8a6410' : '#3c5a7d';
      g.fillText(m.label, mx, my + 1);
    });
  }
  // Collision impact ring.
  if (view.impact) {
    const [px, py] = P(view.impact.x, view.impact.y);
    const a = Math.max(0, 1 - view.impact.age / 0.9);
    g.strokeStyle = `rgba(232,69,44,${a})`;
    g.lineWidth = 5;
    g.beginPath(); g.arc(px, py, 12 + view.impact.age * 70, 0, 7); g.stroke();
    g.strokeStyle = `rgba(232,177,58,${a * 0.8})`;
    g.beginPath(); g.arc(px, py, 6 + view.impact.age * 44, 0, 7); g.stroke();
  }
  g.restore();
}

function drawScoreboard(g, view) {
  const m = view.match;
  g.save();
  // Top bar.
  g.fillStyle = 'rgba(10,16,30,0.92)';
  g.fillRect(0, 0, W, 62);
  g.fillStyle = '#e8b13a'; g.fillRect(0, 62, W, 3);
  g.textBaseline = 'middle';
  // Title block.
  g.textAlign = 'left';
  g.fillStyle = '#f4f7fb';
  g.font = '800 21px system-ui, sans-serif';
  g.fillText('BUTTON & BROOM', 18, 22);
  g.font = '600 11.5px system-ui, sans-serif';
  g.fillStyle = '#9fb4cc';
  g.fillText('HAMMER · STEALS · SWEEPING PHYSICS', 18, 45);
  // Team scores with hammer marker.
  const ends = Math.max(m.totalEnds, m.scores[0].length);
  const gridX = 566, cellW = 34;
  for (let team = 0; team < 2; team++) {
    const y = team === 0 ? 16 : 42;
    g.fillStyle = TEAMS[team].handle;
    roundRect(g, 352, y - 10, 16, 20, 4); g.fill();
    g.fillStyle = '#f4f7fb';
    g.font = '800 18px system-ui, sans-serif';
    g.fillText(TEAMS[team].name, 374, y + 1);
    if (m.hammer === team && !m.finished) {
      const nameW = g.measureText(TEAMS[team].name).width;
      g.font = '800 12.5px system-ui, sans-serif';
      g.fillStyle = '#e8b13a';
      g.fillText('HAMMER', 374 + nameW + 26, y + 1);
      // little hammer glyph
      const hx = 374 + nameW + 12;
      g.save(); g.translate(hx, y); g.rotate(-0.6);
      g.fillStyle = '#c9a15a'; g.fillRect(-1.6, -2, 3.2, 13);
      g.fillStyle = '#e8b13a'; g.fillRect(-6, -8, 12, 6.5);
      g.restore();
    }
    g.font = '700 16px system-ui, sans-serif';
    g.textAlign = 'center';
    for (let e = 0; e < ends; e++) {
      const cx = gridX + e * cellW + cellW / 2;
      const played = e < m.scores[team].length;
      const current = e === m.scores[team].length && !m.finished;
      g.fillStyle = current ? 'rgba(232,177,58,0.22)' : 'rgba(255,255,255,0.06)';
      roundRect(g, gridX + e * cellW + 2, y - 11, cellW - 4, 22, 4); g.fill();
      g.fillStyle = played ? '#f4f7fb' : '#5d718c';
      g.fillText(played ? String(m.scores[team][e]) : '·', cx, y + 1);
    }
    const tx = gridX + ends * cellW + 26;
    g.fillStyle = TEAMS[team].light;
    g.font = '800 25px system-ui, sans-serif';
    g.fillText(String(m.totals[team]), tx, y + 1);
    g.textAlign = 'left';
  }
  // End indicator.
  g.textAlign = 'right';
  g.fillStyle = '#f4f7fb';
  g.font = '800 20px system-ui, sans-serif';
  const endLabel = view.endLabel || (m.finished ? 'FINAL'
    : `END ${view.endDisplay ?? Math.min(m.end, m.totalEnds)} / ${m.totalEnds}${m.extraEnd ? ' · EXTRA' : ''}`);
  g.fillText(endLabel, W - 18, 22);
  g.font = '600 12px system-ui, sans-serif';
  g.fillStyle = '#9fb4cc';
  g.fillText(view.modeLabel || '', W - 18, 45);
  g.restore();
}

function drawStonesRemaining(g, view) {
  // Two rows of mini stones under the sheet showing who has what left.
  for (let team = 0; team < 2; team++) {
    const y = 694; // single row, split left/right
    const left = team === 0;
    for (let i = 0; i < 8; i++) {
      const x = left ? 30 + i * 26 : W - 30 - i * 26;
      const remaining = i < view.stonesLeft[team];
      g.globalAlpha = remaining ? 1 : 0.18;
      g.fillStyle = '#93a3b0';
      g.beginPath(); g.arc(x, y - 6, 9, 0, 7); g.fill();
      g.fillStyle = TEAMS[team].handle;
      roundRect(g, x - 6, y - 8.5, 12, 5, 2.5); g.fill();
      g.globalAlpha = 1;
    }
    g.fillStyle = '#c7d5e6';
    g.font = '700 11px system-ui, sans-serif';
    g.textAlign = left ? 'left' : 'right';
    g.fillText(`${TEAMS[team].name} TO THROW: ${view.stonesLeft[team]}`, left ? 30 : W - 30, 710);
  }
}

function drawDeliveryPanel(g, view) {
  if (!view.delivery) return;
  const d = view.delivery;
  g.save();
  const x = 28, y = 588, w = 452, h = 86;
  g.fillStyle = 'rgba(10,18,34,0.88)';
  roundRect(g, x, y, w, h, 12); g.fill();
  g.strokeStyle = 'rgba(140,180,225,0.35)'; g.lineWidth = 1.5;
  roundRect(g, x, y, w, h, 12); g.stroke();
  g.textAlign = 'left'; g.textBaseline = 'middle';
  g.fillStyle = TEAMS[d.team].light;
  g.font = '800 16px system-ui, sans-serif';
  g.fillText(d.headline, x + 16, y + 20);
  // Power / weight meter with called weights marked.
  const mx = x + 16, mw = w - 32, my = y + 42;
  g.fillStyle = 'rgba(255,255,255,0.12)';
  roundRect(g, mx, my, mw, 14, 7); g.fill();
  const frac = Math.max(0, Math.min(1, d.powerFrac));
  const grad = g.createLinearGradient(mx, 0, mx + mw, 0);
  grad.addColorStop(0, '#2ea8c9'); grad.addColorStop(0.55, '#e8b13a'); grad.addColorStop(1, '#e8452c');
  g.fillStyle = grad;
  if (frac > 0.01) { roundRect(g, mx, my, mw * frac, 14, 7); g.fill(); }
  g.font = '600 10px system-ui, sans-serif';
  g.fillStyle = '#9fb4cc'; g.textAlign = 'center';
  for (const mark of d.weightMarks) {
    const px = mx + mw * mark.frac;
    g.fillRect(px, my - 3, 1.5, 20);
    g.fillText(mark.name.toUpperCase(), px, my + 26);
  }
  g.textAlign = 'right';
  g.fillStyle = '#f4f7fb';
  g.font = '800 15px system-ui, sans-serif';
  g.fillText(d.weightLabel, x + w - 16, y + 20);
  g.restore();
}

function drawCallout(g, view) {
  if (!view.callout) return;
  const c = view.callout;
  g.save();
  g.globalAlpha = Math.min(1, c.alpha ?? 1);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = '800 27px system-ui, sans-serif';   // measure at title size
  const w = Math.max(430, g.measureText(c.title).width + 90);
  // Shifted right of centre so it never covers the house zoom inset.
  const cx = W / 2 + 150;
  const x = cx - w / 2, y = 96;
  g.fillStyle = 'rgba(10,18,34,0.9)';
  roundRect(g, x, y, w, c.sub ? 74 : 54, 14); g.fill();
  g.strokeStyle = '#e8b13a'; g.lineWidth = 2;
  roundRect(g, x, y, w, c.sub ? 74 : 54, 14); g.stroke();
  g.fillStyle = '#f4f7fb';
  g.font = '800 27px system-ui, sans-serif';
  g.fillText(c.title, cx, y + 28);
  if (c.sub) {
    g.font = '600 15px system-ui, sans-serif';
    g.fillStyle = '#b9cadd';
    g.fillText(c.sub, cx, y + 56);
  }
  g.restore();
}

function drawShotLog(g, view) {
  if (!view.log || !view.log.length) return;
  g.save();
  const x = W - 318, y = 588, w = 290;
  g.fillStyle = 'rgba(10,18,34,0.82)';
  roundRect(g, x, y, w, 86, 12); g.fill();
  g.textAlign = 'left'; g.textBaseline = 'middle';
  g.fillStyle = '#9fb4cc';
  g.font = '800 11px system-ui, sans-serif';
  g.fillText('SHOT LOG', x + 14, y + 15);
  g.font = '600 13.5px system-ui, sans-serif';
  view.log.slice(-3).forEach((entry, i) => {
    g.fillStyle = TEAMS[entry.team].light;
    g.fillText(entry.text, x + 14, y + 36 + i * 19);
  });
  g.restore();
}

function drawMeasurement(g, view) {
  if (!view.measure) return;
  const [hx, hy] = toScreen(SHEET.teeX, 0);
  g.save();
  for (const m of view.measure) {
    const [x, y] = toScreen(m.stone.x, m.stone.y);
    g.strokeStyle = m.counting ? '#e8b13a' : 'rgba(120,150,190,0.7)';
    g.lineWidth = m.counting ? 2.5 : 1.5;
    g.setLineDash([5, 4]);
    g.beginPath(); g.moveTo(hx, hy); g.lineTo(x, y); g.stroke();
    g.setLineDash([]);
    if (!m.label) continue;
    g.fillStyle = m.counting ? '#8a6410' : '#3c5a7d';
    g.font = '800 13px system-ui, sans-serif'; g.textAlign = 'center';
    const mx = (hx + x) / 2, my = (hy + y) / 2;
    g.fillStyle = 'rgba(244,248,251,0.88)';
    roundRect(g, mx - 26, my - 22, 52, 19, 5); g.fill();
    g.fillStyle = m.counting ? '#8a6410' : '#3c5a7d';
    g.fillText(m.label, mx, my - 12);
  }
  g.restore();
}

function drawMenu(g, view, t) {
  g.save();
  g.fillStyle = 'rgba(8,13,26,0.72)';
  g.fillRect(0, 62, W, H - 62);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = '#f4f7fb';
  g.font = '900 64px system-ui, sans-serif';
  g.fillText('BUTTON & BROOM', W / 2, 150);
  g.font = '600 19px system-ui, sans-serif';
  g.fillStyle = '#b9cadd';
  g.fillText('Championship curling — real curl, real sweeping, hammer and steals', W / 2, 192);
  const opts = view.menuOptions;
  opts.forEach((opt, i) => {
    const y = 248 + i * 58;
    const selected = i === view.menuIndex;
    g.fillStyle = selected ? 'rgba(232,177,58,0.92)' : 'rgba(20,34,58,0.92)';
    roundRect(g, W / 2 - 300, y - 24, 600, 48, 12); g.fill();
    if (selected) { g.strokeStyle = '#fff2cf'; g.lineWidth = 2; roundRect(g, W / 2 - 300, y - 24, 600, 48, 12); g.stroke(); }
    g.fillStyle = selected ? '#241a04' : '#e6eef8';
    g.font = '800 21px system-ui, sans-serif';
    g.fillText(opt.label, W / 2, y - 6);
    g.font = '600 13px system-ui, sans-serif';
    g.fillStyle = selected ? '#5c4708' : '#93a9c4';
    g.fillText(opt.sub, W / 2, y + 14);
  });
  g.font = '600 14px system-ui, sans-serif';
  g.fillStyle = '#8fa6c2';
  g.fillText('↑ ↓ choose · ← → change · Enter start · H how to play · M mute', W / 2, 248 + opts.length * 58 + 18);
  void t;
  g.restore();
}

function drawHelp(g) {
  g.save();
  g.fillStyle = 'rgba(8,13,26,0.88)';
  g.fillRect(0, 62, W, H - 62);
  g.textAlign = 'left'; g.textBaseline = 'middle';
  g.fillStyle = '#f4f7fb';
  g.font = '900 34px system-ui, sans-serif';
  g.fillText('How to play', 180, 120);
  const lines = [
    ['Aim', 'Blue arc = true unswept line · amber = full-sweep reach'],
    ['Turn', 'Q / E choose in-turn or out-turn; the stone bends that way late'],
    ['Weight', 'Hold mouse or Space to charge, release to deliver'],
    ['Sweep', 'Hold mouse or Space while it runs; wiggle ← → to sweep harder'],
    ['Sweeping', 'Warms the ice: the stone runs farther and holds its line'],
    ['Scoring', 'Only one team scores per end — stones closer than their best'],
    ['Hammer', 'Last stone of the end. Score against it and you steal'],
    ['Blank', 'Score nothing with hammer and you keep it for the next end'],
    ['Guards', 'Free-guard zone stones cannot be removed before stone six'],
    ['Zoom', 'House zoom (top left) mirrors the playing end large'],
    ['Challenge', '60-second mode: ring points, button is worth 5'],
    ['Pause', 'P pauses · Esc back to menu · M mute'],
  ];
  lines.forEach(([k, v], i) => {
    const y = 168 + i * 40;
    g.fillStyle = '#e8b13a';
    g.font = '800 17px system-ui, sans-serif';
    g.fillText(k, 180, y);
    g.fillStyle = '#d7e3f2';
    g.font = '600 16.5px system-ui, sans-serif';
    g.fillText(v, 300, y);
  });
  g.fillStyle = '#8fa6c2';
  g.font = '600 14px system-ui, sans-serif';
  g.fillText('Press H or Esc to return', 180, 168 + lines.length * 40 + 16);
  g.restore();
}

function drawEndBanner(g, view) {
  if (!view.endBanner) return;
  const b = view.endBanner;
  g.save();
  g.fillStyle = 'rgba(8,13,26,0.55)';
  g.fillRect(0, 62, W, H - 62);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  const w = 640, x = W / 2 - w / 2, y = 210;
  g.fillStyle = 'rgba(12,20,38,0.96)';
  roundRect(g, x, y, w, 250, 18); g.fill();
  g.strokeStyle = '#e8b13a'; g.lineWidth = 2.5;
  roundRect(g, x, y, w, 250, 18); g.stroke();
  g.fillStyle = '#9fb4cc';
  g.font = '800 15px system-ui, sans-serif';
  g.fillText(b.kicker, W / 2, y + 36);
  g.fillStyle = '#f4f7fb';
  g.font = '900 44px system-ui, sans-serif';
  g.fillText(b.title, W / 2, y + 82);
  g.font = '600 18px system-ui, sans-serif';
  g.fillStyle = '#b9cadd';
  g.fillText(b.sub, W / 2, y + 124);
  g.font = '900 40px system-ui, sans-serif';
  g.fillStyle = TEAMS[0].light;
  g.fillText(`${TEAMS[0].name}  ${b.totals[0]}`, W / 2 - 150, y + 178);
  g.fillStyle = TEAMS[1].light;
  g.fillText(`${b.totals[1]}  ${TEAMS[1].name}`, W / 2 + 150, y + 178);
  g.font = '600 14.5px system-ui, sans-serif';
  g.fillStyle = '#8fa6c2';
  g.fillText(b.hint, W / 2, y + 220);
  g.restore();
}

// view: {match, modeLabel, stones, stonesLeft, aim, delivery, callout,
// log, measure, menu, menuOptions, menuIndex, help, endBanner,
// sweepers: [{x,y,team,phase,effort,side}], trail: [particles],
// countingRings: Set of stones, paused}
export function drawScene(g, view, t) {
  drawArena(g, t);
  drawSheet(g);
  drawBrushTrail(g, view.trail || []);
  drawAim(g, view.aim);
  const stones = [...view.stones].filter(s => !s.removed)
    .sort((a, b) => a.y - b.y);
  for (const s of stones) {
    const ring = view.countingRings && view.countingRings.has(s) ? '#e8b13a' : null;
    drawStone(g, s, { ring });
  }
  for (const sw of view.sweepers || []) {
    drawSweeper(g, sw.x, sw.y, sw.team, sw.phase, sw.effort, sw.side);
  }
  drawMeasurement(g, view);
  drawHouseInset(g, view);
  drawScoreboard(g, view);
  drawDeliveryPanel(g, view);
  drawShotLog(g, view);
  drawStonesRemaining(g, view);
  drawCallout(g, view);
  if (view.menu) drawMenu(g, view, t);
  if (view.help) drawHelp(g);
  drawEndBanner(g, view);
  if (view.paused) {
    g.fillStyle = 'rgba(8,13,26,0.6)';
    g.fillRect(0, 62, W, H - 62);
    g.fillStyle = '#f4f7fb';
    g.font = '900 44px system-ui, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('PAUSED', W / 2, H / 2);
  }
}
