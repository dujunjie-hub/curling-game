// ai.js — the computer skip. It reads the house, names the shots a real
// skip would call (draw, guard, takeout, freeze, peel, blank), then
// plays each candidate through the physics engine with execution error
// and keeps the one whose resulting position grades best. Difficulty
// is mostly how much error its arm has and how deep it searches.

import { SHEET, simulateShot, speedToStopAt, outOfPlay } from './physics.js';
import { scoreEnd, distToButton, inHouse, inFreeGuardZone, STONES_PER_END } from './rules.js';

export const DIFFICULTY = {
  club:  { label: 'Club',  angleErr: 0.011, speedErr: 0.045, samples: 3, sweepSkill: 0.45 },
  pro:   { label: 'Pro',   angleErr: 0.006, speedErr: 0.026, samples: 5, sweepSkill: 0.75 },
  elite: { label: 'Elite', angleErr: 0.0032, speedErr: 0.014, samples: 7, sweepSkill: 0.95 },
};

function gauss(rng) {
  let u = 0, v = 0;
  while (!u) u = rng();
  while (!v) v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

// Grade a resting position from `team`'s point of view. Points lying
// dominate; guards in front of counting stones and stones buried behind
// cover add value, exposed shot stone subtracts a little.
// Match situation shapes the call: trailing late, the skip chases
// multi-point ends and steals and refuses blanks; leading late, it
// protects — opponent points hurt more, guards and blanks gain value.
export function strategyMode(ctx, team) {
  if (!ctx || !ctx.totals) return 'standard';
  const diff = ctx.totals[team] - ctx.totals[1 - team];
  const endsLeft = Math.max(1, (ctx.totalEnds ?? ctx.end ?? 1) - (ctx.end ?? 1) + 1);
  if (endsLeft <= 2 && diff <= -1) return 'chase';
  if (endsLeft <= 2 && diff >= 2) return 'protect';
  if (endsLeft === 1 && diff === 1) return 'protect';
  return 'standard';
}

export function evaluate(stones, team, hammerTeam, stonesLeft, ctx = {}) {
  const mode = strategyMode(ctx, team);
  const r = scoreEnd(stones);
  let v = 0;
  const pointW = mode === 'chase' ? 3.2 : 2.2;
  const oppW = mode === 'protect' ? 3.4 : 2.2;
  if (r.team === team) v += pointW * r.points + 0.9;
  else if (r.team === 1 - team) v -= oppW * r.points + 0.9;
  else if (mode === 'protect' && hammerTeam === team) v += 0.8;   // blank keeps hammer
  else if (mode === 'chase') v -= 0.7;                            // a blank wastes the comeback
  const mine = stones.filter(s => !s.removed && s.team === team);
  const theirs = stones.filter(s => !s.removed && s.team !== team);
  for (const s of mine) {
    const d = distToButton(s);
    if (inHouse(s)) v += Math.max(0, 1.1 - d * 0.45);
    // A guard only matters if it sits in front of the house centre lane.
    if (inFreeGuardZone(s) && Math.abs(s.y) < 1.1) v += mode === 'protect' ? 0.55 : 0.34;
  }
  for (const s of theirs) {
    const d = distToButton(s);
    if (inHouse(s)) v -= Math.max(0, 1.1 - d * 0.45);
    if (inFreeGuardZone(s) && Math.abs(s.y) < 1.1) v -= 0.3;
  }
  // Last-stone advantage is worth real points late in the end.
  if (stonesLeft <= 2) v += hammerTeam === team ? 0.55 : -0.55;
  return v;
}

// Candidate shots a skip would call, as {kind, angle, speed, turn, note}.
// Angles are solved against the physics: to finish at a target with a
// given turn, aim off by the curl the stone will pick up on the way.
function aimAt(tx, ty, speed, turn) {
  // Binary-search the launch angle whose simulated stone stops nearest
  // the target on an empty sheet. Cheap and always consistent with the
  // real physics, sweeping included at a nominal effort.
  let lo = Math.atan2(ty - 2.2, tx - SHEET.hackX);
  let hi = Math.atan2(ty + 2.2, tx - SHEET.hackX);
  for (let i = 0; i < 14; i++) {
    const mid = (lo + hi) / 2;
    const sim = simulateShot([], 0, { angle: mid, speed, turn, sweep: 0.35, sweepFrom: SHEET.hogNearX });
    if (sim.stone.y < ty) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
}

export function candidateShots(stones, team, ctx) {
  const out = [];
  const live = stones.filter(s => !s.removed);
  const theirs = live.filter(s => s.team !== team && inHouse(s))
    .sort((a, b) => distToButton(a) - distToButton(b));
  const mine = live.filter(s => s.team === team && inHouse(s))
    .sort((a, b) => distToButton(a) - distToButton(b));
  const lyingNow = scoreEnd(stones);
  const lastStone = ctx.stonesLeft === 1;
  const push = (kind, tx, ty, weightX, note) => {
    for (const turn of [1, -1]) {
      // Solve the speed against the same swept simulation the shot
      // will be graded (and played) with: an unswept speedToStopAt
      // would carry a guard ~2 m long, into the house.
      let lo = speedToStopAt(weightX) * 0.7, hi = speedToStopAt(weightX) * 1.1;
      let angle = aimAt(tx, ty, (lo + hi) / 2, turn);
      for (let i = 0; i < 9; i++) {
        const mid = (lo + hi) / 2;
        const sim = simulateShot([], 0,
          { angle, speed: mid, turn, sweep: 0.35, sweepFrom: SHEET.hogNearX });
        if (sim.stone.x < weightX) lo = mid; else hi = mid;
      }
      const speed = (lo + hi) / 2;
      angle = aimAt(tx, ty, speed, turn);
      out.push({ kind, turn, speed, angle, note });
    }
  };
  // Draw to the button, or to the side of the house away from trouble.
  push('draw', SHEET.teeX, 0, SHEET.teeX + 0.15, 'Draw to the button');
  push('draw', SHEET.teeX - 0.55, 0.75, SHEET.teeX - 0.4, 'Draw to the wing');
  push('draw', SHEET.teeX - 0.55, -0.75, SHEET.teeX - 0.4, 'Draw to the wing');
  // Guard the centre lane when we are lying or early in the end.
  if (lyingNow.team === team || ctx.thrown < 6 || strategyMode(ctx, team) === 'protect') {
    // Guards rest beyond the far hog line, in front of the house:
    // centre guard ~3.8 m short of the tee, corner guards a touch
    // shorter and wide. All inside the free-guard zone.
    push('guard', SHEET.teeX - 3.83, 0, SHEET.teeX - 3.83, 'Centre guard');
    push('guard', SHEET.teeX - 4.3, 0.62, SHEET.teeX - 4.3, 'Corner guard');
    push('guard', SHEET.teeX - 4.3, -0.62, SHEET.teeX - 4.3, 'Corner guard');
  }
  // Take out their best, hit and roll, or freeze onto it.
  if (theirs.length) {
    const t = theirs[0];
    push('takeout', t.x, t.y, SHEET.teeX + 4.6, 'Takeout on shot stone');
    push('takeout', t.x, t.y, SHEET.teeX + 2.4, 'Hit and stay');
    push('freeze', t.x - 0.42, t.y, t.x - 0.25, 'Freeze to their stone');
    if (theirs.length >= 2) {
      const t2 = theirs[1];
      push('takeout', t2.x, t2.y, SHEET.teeX + 4.6, 'Double takeout try');
    }
  }
  // Peel a guard that is protecting their shot stone.
  const guards = live.filter(s => s.team !== team && inFreeGuardZone(s) && Math.abs(s.y) < 1.0);
  if (guards.length && lyingNow.team !== team && !lastStone) {
    const g = guards[0];
    push('peel', g.x, g.y, SHEET.teeX + 6.5, 'Peel the guard');
  }
  // With hammer and nothing to gain, blank the end and keep last stone.
  if (ctx.hammerTeam === team && lyingNow.team === team && lyingNow.points === 1 && lastStone && ctx.end < ctx.totalEnds) {
    push('blank', SHEET.teeX, 0, SHEET.teeX + 9, 'Blank the end, keep hammer');
  }
  // Come around a guard: draw wide and curl in behind it.
  if (guards.length) {
    const g = guards[0];
    push('draw', SHEET.teeX - 0.3, g.y > 0 ? -0.55 : 0.55, SHEET.teeX, 'Come around the guard');
  }
  void mine;
  return out;
}

// Pick and execute a shot. Returns the delivered {angle, speed, turn,
// kind, note} with the difficulty's execution error already applied,
// plus how hard the AI sweepers will work.
export function chooseShot(stones, team, ctx, difficulty = 'pro', rng = Math.random) {
  const diff = DIFFICULTY[difficulty] ?? DIFFICULTY.pro;
  const cands = candidateShots(stones, team, ctx);
  let best = null, bestValue = -Infinity;
  for (const c of cands) {
    let total = 0;
    for (let i = 0; i < diff.samples; i++) {
      const shot = {
        angle: c.angle + gauss(rng) * diff.angleErr,
        speed: c.speed * (1 + gauss(rng) * diff.speedErr),
        turn: c.turn,
        sweep: 0.35 * diff.sweepSkill + 0.2,
        sweepFrom: SHEET.hogNearX,
      };
      const sim = simulateShot(stones, team, shot);
      const rest = sim.stones.map(s => ({ ...s }));
      // Hogged or out stones leave play before grading.
      rest.forEach((s, i) => {
        const isDelivered = i === rest.length - 1;
        if (outOfPlay(s, isDelivered ? sim.touched : true)) s.removed = true;
      });
      total += evaluate(rest, team, ctx.hammerTeam, ctx.stonesLeft - 1, ctx);
    }
    const value = total / diff.samples;
    if (value > bestValue) { bestValue = value; best = c; }
  }
  return {
    kind: best.kind, note: best.note, turn: best.turn,
    angle: best.angle + gauss(rng) * diff.angleErr,
    speed: best.speed * (1 + gauss(rng) * diff.speedErr),
    sweepSkill: diff.sweepSkill,
  };
}

export { STONES_PER_END };
