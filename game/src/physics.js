// physics.js — stone sliding, curl, sweeping and stone-stone collisions.
//
// The sheet is measured in metres. x runs from the hack (left) to the far
// house (right); y is across the sheet, 0 on the centre line. A stone is a
// disc with velocity, spin (turn) and a team. Friction is a constant
// deceleration; curl is a lateral acceleration that grows as the stone
// slows, which is why a real stone bends most at the end of its run.
// Sweeping warms the ice in front of the stone: friction drops and the
// curl straightens, so a swept stone runs farther and holds its line.

// Playing-end geometry follows World Curling, Rules of Curling
// (1 Sep 2026) R1: hog line inside edge 6.401 m (21 ft) from the tee,
// back line outside edge 1.829 m (6 ft) behind the tee, house radius
// 1.829 m (6 ft), sheet width 4.750 m. All playing-end lines are
// derived from teeX so they can never drift apart. The delivery run
// (hack to far hog) is compressed versus a full 44.5 m sheet so a
// stone reaches the house in game time; every distance that decides
// legality at the playing end — hog, guard zone, house, back, sides —
// is the real one.
const TEE_X = 23.43;
export const SHEET = {
  hackX: 1.6,                    // delivery point
  hogNearX: 7.4,                 // near hog line (compressed run, see above)
  hogFarX: TEE_X - 6.401,        // far hog line, 21 ft in front of the tee
  teeX: TEE_X,                   // centre of the house (the button)
  backX: TEE_X + 1.829,          // back line, 6 ft behind the tee
  halfWidth: 2.375,              // side lines: 4.750 m sheet
  houseR: 1.829,                 // 12-foot ring radius
  stoneR: 0.19,                  // slightly generous so stones read at a glance
  friction: 0.62,                // m/s^2 deceleration on unswept ice
  curlK: 0.055,                  // lateral accel scale from rotation
  restitution: 0.94,             // stone-stone bounce
};

export function makeStone(team, x, y) {
  return {
    team, x, y, vx: 0, vy: 0, spin: 0, angle: 0,
    moving: false, removed: false, delivered: false, outReason: null,
    sweepHeat: 0, trail: [],
  };
}

export function speedOf(s) { return Math.hypot(s.vx, s.vy); }

// R2(h): a stone touching a side line is out of play at the moment of
// contact — it does not finish its slide, and it must not collide with
// anything afterwards. stepPhysics enforces this inside the
// integration, so the live game, the aim preview and every AI
// simulation share the same instant removal.
export function touchesSideLine(s) {
  return Math.abs(s.y) + SHEET.stoneR >= SHEET.halfWidth;
}

// Advance every stone by dt seconds. `sweep` is 0..1 sweeping effort on
// the stone currently in play (the only one sweepers may touch).
// Returns events: collisions [{a, b, impact}] for sound and callouts,
// plus side-line removals [{a, b: null, impact: 0, out: 'side'}] at the
// instant a stone touches a side line and leaves play.
export function stepPhysics(stones, dt, sweepStone = null, sweepEffort = 0) {
  const events = [];
  const sub = Math.max(1, Math.ceil(dt / (1 / 480)));
  const h = dt / sub;
  const removeAtSideLine = (s) => {
    if (s.removed || !touchesSideLine(s)) return;
    s.removed = true;
    s.outReason = 'side';
    s.moving = false;
    s.vx = s.vy = 0;
    events.push({ a: s, b: null, impact: 0, out: 'side' });
  };
  for (let i = 0; i < sub; i++) {
    // Anything already touching a side line is out before it can move
    // or be struck this substep.
    for (const s of stones) removeAtSideLine(s);
    for (const s of stones) {
      if (s.removed || !s.moving) continue;
      const v = speedOf(s);
      if (v <= 0.001) { s.moving = false; s.vx = s.vy = 0; continue; }
      const swept = s === sweepStone ? sweepEffort : 0;
      s.sweepHeat = Math.max(0, Math.min(1, s.sweepHeat + (swept > 0 ? h * 2.2 * swept : -h * 0.9)));
      const heat = s.sweepHeat;
      // Friction: hard sweeping takes about a fifth of it away, worth
      // roughly two metres on a draw — enough to save a light stone.
      const decel = SHEET.friction * (1 - 0.21 * heat);
      // Curl: lateral push from rotation, stronger as speed falls,
      // straightened by sweeping. Sign follows the turn chosen.
      const curl = s.spin * SHEET.curlK * (2.6 / (v + 1.1)) * (1 - 0.78 * heat);
      const ux = s.vx / v, uy = s.vy / v;
      // perpendicular, left of travel
      const px = -uy, py = ux;
      let nvx = s.vx + (px * curl - ux * decel) * h;
      let nvy = s.vy + (py * curl - uy * decel) * h;
      // Never let friction reverse the stone.
      if (nvx * s.vx + nvy * s.vy <= 0 && v < decel * h * 1.5) {
        nvx = 0; nvy = 0;
      }
      s.vx = nvx; s.vy = nvy;
      s.x += s.vx * h; s.y += s.vy * h;
      s.angle += s.spin * h * 1.4;
      if (speedOf(s) < 0.012) { s.vx = s.vy = 0; s.moving = false; }
      // Out the side the instant it touches — before the collision
      // pass below, so it can never strike another stone afterwards.
      removeAtSideLine(s);
    }
    // Collisions: equal masses, elastic along the line of centres with a
    // little tangential drag, so a hit stone rolls off at an angle and a
    // nose hit transfers nearly all the weight (a clean takeout).
    for (let a = 0; a < stones.length; a++) {
      const A = stones[a];
      if (A.removed) continue;
      for (let b = a + 1; b < stones.length; b++) {
        if (A.removed) break;
        const B = stones[b];
        if (B.removed) continue;
        if (!A.moving && !B.moving) continue;
        const dx = B.x - A.x, dy = B.y - A.y;
        const d2 = dx * dx + dy * dy;
        const min = SHEET.stoneR * 2;
        if (d2 >= min * min || d2 === 0) continue;
        const d = Math.sqrt(d2);
        const nx = dx / d, ny = dy / d;
        // Separate the overlap.
        const push = (min - d) / 2;
        A.x -= nx * push; A.y -= ny * push;
        B.x += nx * push; B.y += ny * push;
        const rvx = B.vx - A.vx, rvy = B.vy - A.vy;
        const along = rvx * nx + rvy * ny;
        if (along < 0) {
          const j = -(1 + SHEET.restitution) * along / 2;
          A.vx -= j * nx; A.vy -= j * ny;
          B.vx += j * nx; B.vy += j * ny;
          // Tangential friction drags the struck stone sideways a touch
          // and sets both stones turning.
          const tx = -ny, ty = nx;
          const tang = (rvx * tx + rvy * ty) * 0.06;
          A.vx += tang * tx; A.vy += tang * ty;
          B.vx -= tang * tx; B.vy -= tang * ty;
          A.spin += tang * 0.8; B.spin -= tang * 0.8;
          A.moving = speedOf(A) > 0.012;
          B.moving = speedOf(B) > 0.012;
          events.push({ a: A, b: B, impact: -along });
        }
        // A hit can also shove a stone onto the side line; it leaves
        // play now, not at rest, and takes no further part.
        removeAtSideLine(A);
        removeAtSideLine(B);
      }
    }
  }
  return events;
}

export function anyMoving(stones) {
  return stones.some(s => !s.removed && s.moving);
}

// Out of play, per R2(f)-(h): a delivered stone that does not come to
// rest completely beyond the inside edge of the far hog line is
// removed (unless it struck another stone); a stone completely across
// the back line is removed; a stone touching a side line is removed.
export function outOfPlay(s, touchedStone) {
  const r = SHEET.stoneR;
  if (touchesSideLine(s)) return 'side';
  if (s.x - r > SHEET.backX) return 'back';
  if (s.delivered && !touchedStone && s.x - r <= SHEET.hogFarX) return 'hogged';
  return null;
}

// Simulate one delivery on a clone of the sheet and return where every
// stone ends. Used for the aim preview and by the AI to grade shots.
// shot: {angle (rad from +x), speed, turn (-1, 0, 1), sweep: 0..1 effort
// applied while the stone travels, sweepFrom: x where sweeping starts}
export function simulateShot(stones, team, shot, maxTime = 30) {
  const sim = stones.filter(s => !s.removed).map(s => ({ ...s, trail: [] }));
  const stone = makeStone(team, SHEET.hackX, 0);
  stone.delivered = true;
  stone.moving = true;
  stone.spin = shot.turn;
  stone.vx = Math.cos(shot.angle) * shot.speed;
  stone.vy = Math.sin(shot.angle) * shot.speed;
  sim.push(stone);
  let touched = false;
  const path = [{ x: stone.x, y: stone.y }];
  let t = 0;
  const dt = 1 / 240;
  while (t < maxTime && anyMoving(sim)) {
    const effort = shot.sweep && stone.x > (shot.sweepFrom ?? 0) ? shot.sweep : 0;
    const ev = stepPhysics(sim, dt, stone.moving ? stone : null, effort);
    // Only a real stone-stone hit counts as "touched" for the hog
    // rule; a side-line removal event is not contact with a stone.
    if (ev.some(e => !e.out)) touched = true;
    t += dt;
    if (path.length === 0 || Math.hypot(stone.x - path[path.length - 1].x, stone.y - path[path.length - 1].y) > 0.35) {
      path.push({ x: stone.x, y: stone.y });
    }
  }
  return { stones: sim, stone, touched, path, time: t };
}

// Aim preview: the honest line is the unswept shot, integrated with
// exactly the physics the real delivery uses — no nominal sweeping
// baked in. The swept simulation is only a reach band: where full
// sweeping from the near hog line could carry the same delivery.
export function previewShot(stones, team, shot) {
  const unswept = simulateShot(stones, team, { ...shot, sweep: 0 });
  const swept = simulateShot(stones, team,
    { ...shot, sweep: 1, sweepFrom: SHEET.hogNearX });
  return { unswept, swept };
}

// Weight names curlers actually call: guard, draw, tee, hack, control,
// normal, peel. Speed that stops an unswept stone at a given x.
export function speedToStopAt(x) {
  const d = Math.max(0.1, x - SHEET.hackX);
  return Math.sqrt(2 * SHEET.friction * d);
}

export const WEIGHTS = [
  { name: 'Guard', x: 19.6 },
  { name: 'Draw', x: 23.0 },
  { name: 'Tee', x: SHEET.teeX },
  { name: 'Hack', x: 24.6 },
  { name: 'Control', x: 26.4 },
  { name: 'Normal', x: 28.6 },
  { name: 'Peel', x: 31.5 },
];

export function weightName(speed) {
  let best = WEIGHTS[0], bd = 1e9;
  for (const w of WEIGHTS) {
    const d = Math.abs(speedToStopAt(w.x) - speed);
    if (d < bd) { bd = d; best = w; }
  }
  return best.name;
}
