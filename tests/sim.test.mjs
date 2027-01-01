// sim.test.mjs — headless invariants: draw weight stops in the house,
// curl bends the stone, sweeping carries it farther and straighter,
// takeouts transfer momentum, scoring/hammer/steal/blank rules hold,
// and the AI can play a full end against itself without breaking.
import { SHEET, simulateShot, previewShot, speedToStopAt, makeStone, stepPhysics, anyMoving, outOfPlay } from '../game/src/physics.js';
import { Match, scoreEnd, inFreeGuardZone, freeGuardViolation } from '../game/src/rules.js';
import { chooseShot, candidateShots, strategyMode, evaluate } from '../game/src/ai.js';

let failures = 0;
function check(name, cond, extra = '') {
  console.log(`${cond ? 'ok' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`);
  if (!cond) failures++;
}

// Draw weight, no turn: stops near the tee.
{
  const sim = simulateShot([], 0, { angle: 0, speed: speedToStopAt(SHEET.teeX), turn: 0 });
  check('draw weight stops at tee', Math.abs(sim.stone.x - SHEET.teeX) < 0.45, `x=${sim.stone.x.toFixed(2)}`);
}
// Curl: in-turn bends left (+y) by a believable amount.
{
  const straight = simulateShot([], 0, { angle: 0, speed: speedToStopAt(SHEET.teeX), turn: 0 });
  const curled = simulateShot([], 0, { angle: 0, speed: speedToStopAt(SHEET.teeX), turn: 1 });
  const bend = curled.stone.y - straight.stone.y;
  check('in-turn curls 0.4–1.6m', bend > 0.4 && bend < 1.6, `bend=${bend.toFixed(2)}m`);
  const out = simulateShot([], 0, { angle: 0, speed: speedToStopAt(SHEET.teeX), turn: -1 });
  check('out-turn curls the other way', out.stone.y < -0.4, `y=${out.stone.y.toFixed(2)}`);
}
// Sweeping: farther and straighter.
{
  const plain = simulateShot([], 0, { angle: 0, speed: speedToStopAt(22), turn: 1 });
  const swept = simulateShot([], 0, { angle: 0, speed: speedToStopAt(22), turn: 1, sweep: 1, sweepFrom: 8 });
  check('sweeping carries farther', swept.stone.x > plain.stone.x + 0.5,
    `${plain.stone.x.toFixed(2)} -> ${swept.stone.x.toFixed(2)}`);
  check('sweeping straightens curl', Math.abs(swept.stone.y) < Math.abs(plain.stone.y),
    `${plain.stone.y.toFixed(2)} -> ${swept.stone.y.toFixed(2)}`);
}
// Takeout: nose hit removes the target, shooter stays near.
{
  const target = { team: 1, x: SHEET.teeX, y: 0, vx: 0, vy: 0, spin: 0, angle: 0, moving: false, removed: false, delivered: true, sweepHeat: 0, trail: [] };
  const sim = simulateShot([target], 0, { angle: 0, speed: speedToStopAt(SHEET.teeX + 4.5), turn: 0 });
  const struck = sim.stones[0];
  check('takeout drives target out of house', Math.hypot(struck.x - SHEET.teeX, struck.y) > SHEET.houseR,
    `target at ${struck.x.toFixed(2)},${struck.y.toFixed(2)}`);
  check('shooter stays in play area', sim.stone.x < SHEET.backX + 1.2, `x=${sim.stone.x.toFixed(2)}`);
}
// Scoring: only closer-than-best stones count.
{
  const mk = (team, x, y) => ({ team, x, y, removed: false });
  const stones = [mk(0, SHEET.teeX + 0.2, 0), mk(0, SHEET.teeX - 0.5, 0.3), mk(1, SHEET.teeX + 0.9, 0), mk(0, SHEET.teeX + 1.4, 0)];
  const r = scoreEnd(stones);
  check('scores 2, third stone cut off by opponent', r.team === 0 && r.points === 2);
  const blank = scoreEnd([mk(0, 20, 0), mk(1, 26.5, 0)]);
  check('empty house is blank', blank.team === -1 && blank.points === 0);
}
// Match flow: steal flips hammer, blank keeps it, tie goes extra.
{
  const m = new Match({ ends: 2, hammerTeam: 1 });
  const mk = (team, x, y) => ({ team, x, y, removed: false });
  let s = m.finishEnd([mk(0, SHEET.teeX, 0)]);       // team 0 steals 1
  check('steal detected, hammer to scored-against', s.steal && m.hammer === 1);
  s = m.finishEnd([mk(1, SHEET.teeX, 0)]);           // team 1 scores 1 with hammer... wait hammer is 1
  check('tied after regulation goes to extra end', m.extraEnd && !m.finished);
  s = m.finishEnd([]);                               // blank extra end, still tied
  check('blank extra end extends again', !m.finished && m.extraEnd);
  s = m.finishEnd([mk(0, SHEET.teeX, 0), mk(0, SHEET.teeX + 0.4, 0)]);
  check('match decided', m.finished && m.winner === 0 && m.totals[0] === 3);
}
// AI plays a full end against itself; stones end in legal places and
// the end produces a score or a blank, never a crash or NaN.
{
  const m = new Match({ ends: 8, hammerTeam: 1 });
  let stones = [];
  const order = m.throwOrder();
  let seed = 42;
  const rng = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  for (let i = 0; i < 16; i++) {
    const team = order[i];
    const shot = chooseShot(stones, team, {
      thrown: i, stonesLeft: order.slice(i).filter(t => t === team).length,
      hammerTeam: m.hammer, end: 1, totalEnds: 8,
    }, 'pro', rng);
    const sim = simulateShot(stones, team, { ...shot, sweep: 0.4, sweepFrom: 13 });
    stones = sim.stones;
    stones.forEach((s, i) => {
      if (outOfPlay(s, i === stones.length - 1 ? sim.touched : true)) s.removed = true;
    });
  }
  const live = stones.filter(s => !s.removed);
  check('AI end: no NaN positions', live.every(s => Number.isFinite(s.x) && Number.isFinite(s.y)));
  const r = scoreEnd(stones);
  console.log(`     AI end result: ${r.team < 0 ? 'blank' : `team ${r.team} scores ${r.points}`}, ${live.length} stones in play`);
  check('AI end: plausible stones in play', live.length >= 4 && live.length <= 16);
}


// Regression: rink geometry per World Curling R1/R2. The far hog line
// is 6.401 m in front of the tee (not tangent to the house), so a
// normal guard at 19.6 m is in play and in the free-guard zone.
{
  check('tee to far hog line is 6.401m', Math.abs((SHEET.teeX - SHEET.hogFarX) - 6.401) < 0.001);
  check('tee to back line is 1.829m', Math.abs((SHEET.backX - SHEET.teeX) - 1.829) < 0.001);
  check('house radius 1.829m, sheet 4.750m wide',
    Math.abs(SHEET.houseR - 1.829) < 0.001 && Math.abs(SHEET.halfWidth * 2 - 4.75) < 0.001);
  const guard = { ...makeStone(0, 19.6, 0), delivered: true };
  check('guard at 19.6m is in play', outOfPlay(guard, false) === null);
  check('guard at 19.6m is in free-guard zone', inFreeGuardZone(guard));
  const hogged = { ...makeStone(0, SHEET.hogFarX + SHEET.stoneR - 0.01, 0), delivered: true };
  check('stone not completely over hog line is hogged', outOfPlay(hogged, false) === 'hogged');
  check('hogged stone that struck another stays', outOfPlay(hogged, true) === null);
  const side = { ...makeStone(0, SHEET.teeX, SHEET.halfWidth - SHEET.stoneR + 0.01), delivered: true };
  check('stone touching side line is out', outOfPlay(side, true) === 'side');
  const back = { ...makeStone(0, SHEET.backX + SHEET.stoneR + 0.01, 0), delivered: true };
  check('stone completely over back line is out', outOfPlay(back, true) === 'back');
  // Every AI guard candidate must rest legally, in the guard zone.
  const guards = candidateShots([], 1,
    { thrown: 0, stonesLeft: 8, hammerTeam: 1, end: 1, totalEnds: 8 })
    .filter(c => c.kind === 'guard');
  check('AI offers 6 guard candidates', guards.length === 6, `n=${guards.length}`);
  for (const c of guards) {
    const sim = simulateShot([], 1, { ...c, sweep: 0.4, sweepFrom: SHEET.hogNearX });
    check(`AI ${c.note} turn ${c.turn} rests legal in FGZ`,
      outOfPlay(sim.stone, sim.touched) === null && inFreeGuardZone(sim.stone),
      `rest ${sim.stone.x.toFixed(2)},${sim.stone.y.toFixed(2)}`);
  }
}
// Regression: aim preview is the true unswept trajectory. Compare the
// preview endpoint with a frame-stepped (1/60) unswept delivery —
// the exact integration the real shot gets — across weights/turns.
{
  for (const [wx, turn] of [[19.6, 1], [SHEET.teeX, 1], [SHEET.teeX, -1], [24.6, -1], [28.6, 1]]) {
    const shot = { angle: 0.01, speed: speedToStopAt(wx), turn };
    const { unswept, swept } = previewShot([], 0, shot);
    const st = makeStone(0, SHEET.hackX, 0);
    st.delivered = true; st.moving = true; st.spin = turn;
    st.vx = Math.cos(shot.angle) * shot.speed;
    st.vy = Math.sin(shot.angle) * shot.speed;
    const arr = [st];
    for (let t = 0; anyMoving(arr) && t < 30; t += 1 / 60) stepPhysics(arr, 1 / 60, st, 0);
    const diff = Math.hypot(unswept.stone.x - st.x, unswept.stone.y - st.y);
    check(`preview == unswept actual (weight ${wx.toFixed(1)}, turn ${turn})`,
      diff < 0.03, `diff ${(diff * 100).toFixed(2)}cm, rest ${st.x.toFixed(2)}`);
    check(`swept reach band carries beyond (weight ${wx.toFixed(1)})`,
      swept.stone.x > unswept.stone.x + 0.5,
      `${unswept.stone.x.toFixed(2)} -> ${swept.stone.x.toFixed(2)}`);
  }
}


// Free-guard zone protection: first five stones only.
{
  const guard = { ...makeStone(1, 19.6, 0), delivered: true, removed: true };
  const snap = [{ s: guard, x: 19.6, y: 0 }];
  check('FGZ: removing opponent guard on stone 3 is a violation',
    freeGuardViolation(snap, 0, 2) === true);
  check('FGZ: same removal on stone 6 is legal',
    freeGuardViolation(snap, 0, 5) === false);
  const own = { ...makeStone(0, 19.6, 0), delivered: true, removed: true };
  check('FGZ: own guard removed is no violation',
    freeGuardViolation([{ s: own, x: 19.6, y: 0 }], 0, 2) === false);
  const inHouseStone = { ...makeStone(1, SHEET.teeX, 0), delivered: true, removed: true };
  check('FGZ: house stone removed early is legal (takeout)',
    freeGuardViolation([{ s: inHouseStone, x: SHEET.teeX, y: 0 }], 0, 2) === false);
  const alive = { ...makeStone(1, 19.6, 0), delivered: true, removed: false };
  check('FGZ: guard still in play is no violation',
    freeGuardViolation([{ s: alive, x: 19.6, y: 0 }], 0, 2) === false);
}
// AI strategy reads score, ends left and hammer.
{
  check('strategy: trailing late chases',
    strategyMode({ totals: [2, 5], end: 7, totalEnds: 8 }, 0) === 'chase');
  check('strategy: leading late protects',
    strategyMode({ totals: [6, 2], end: 7, totalEnds: 8 }, 0) === 'protect');
  check('strategy: level early is standard',
    strategyMode({ totals: [2, 2], end: 3, totalEnds: 8 }, 0) === 'standard');
  const blank = [];
  const protectCtx = { totals: [6, 2], end: 8, totalEnds: 8 };
  const chaseCtx = { totals: [2, 6], end: 8, totalEnds: 8 };
  check('strategy: blank valued when protecting with hammer, refused when chasing',
    evaluate(blank, 0, 0, 1, protectCtx) > evaluate(blank, 0, 0, 1, chaseCtx));
  const oppTwo = [{ ...makeStone(1, SHEET.teeX, 0) }, { ...makeStone(1, SHEET.teeX + 0.5, 0.2) }];
  check('strategy: opponent 2 hurts more when protecting',
    evaluate(oppTwo, 0, 1, 2, protectCtx) < evaluate(oppTwo, 0, 1, 2, { totals: [2, 2], end: 3, totalEnds: 8 }));
}

// Regression: side-line contact removes the stone immediately, inside
// the integration — it must not keep sliding or collide afterwards.
{
  // Delivered stone drifting out the side, with a resting stone just
  // beyond the line in its path. Before the fix the slider reached it
  // and knocked it; now it leaves play at first touch.
  const beyond = { ...makeStone(1, 22.6, 2.1), delivered: true };
  const slider = { ...makeStone(0, 20.5, 1.7), delivered: true, moving: true, vx: 2.6, vy: 0.85 };
  const stones = [beyond, slider];
  let sideEvents = 0, collisions = 0, removedAt = null;
  for (let t = 0; t < 6 && anyMoving(stones); t += 1 / 60) {
    for (const ev of stepPhysics(stones, 1 / 60)) {
      if (ev.out === 'side') { sideEvents++; removedAt = { ...ev.a }; }
      else collisions++;
    }
  }
  check('side line: stone removed at contact, mid-slide',
    slider.removed && slider.outReason === 'side' && sideEvents >= 1,
    `removed at y=${removedAt?.y.toFixed(3)} (touch at ${(SHEET.halfWidth - SHEET.stoneR).toFixed(3)})`);
  check('side line: removed stone never collides afterwards',
    collisions === 0 && !beyond.removed && beyond.x === 22.6 && beyond.y === 2.1,
    `collisions=${collisions}`);
  check('side line: removal happens at the line, not beyond it',
    removedAt && Math.abs(removedAt.y) < SHEET.halfWidth - SHEET.stoneR + 0.02);
  // Same through the shared simulation path the AI and preview use:
  // a wide takeout that clips the side stone's neighbour out the side.
  const nearSide = { ...makeStone(1, SHEET.teeX, 1.95), delivered: true };
  const sim = simulateShot([nearSide], 0,
    { angle: Math.atan2(1.95, SHEET.teeX - SHEET.hackX), speed: speedToStopAt(29), turn: 0 });
  const struck = sim.stones[0];
  check('side line: struck stone leaves play at contact in simulation',
    struck.removed === true || Math.abs(struck.y) + SHEET.stoneR < SHEET.halfWidth,
    `struck y=${struck.y.toFixed(2)} removed=${struck.removed}`);
}
// Regression: tied closest stones score nothing; 1 mm still decides.
{
  const mk = (team, x, y) => ({ team, x, y, removed: false });
  const tied = scoreEnd([mk(0, SHEET.teeX + 0.3, 0), mk(1, SHEET.teeX - 0.3, 0),
                         mk(0, SHEET.teeX + 0.6, 0.2)]);
  check('tie: exactly equidistant closest stones = blank, no points',
    tied.team === -1 && tied.points === 0 && tied.tied === true && tied.counting.length === 0);
  const byMm = scoreEnd([mk(0, SHEET.teeX + 0.300, 0), mk(1, SHEET.teeX - 0.301, 0)]);
  check('tie: 1mm closer still scores 1',
    byMm.team === 0 && byMm.points === 1 && byMm.tied === false);
  const byMmOther = scoreEnd([mk(0, SHEET.teeX + 0.301, 0), mk(1, SHEET.teeX - 0.300, 0),
                              mk(1, SHEET.teeX, 0.3005)]);
  check('tie: 1mm the other way scores for the other team',
    byMmOther.team === 1 && byMmOther.points === 2);
  // A second stone exactly level with the opponent's best is not
  // closer, so it does not count even though its team lies shot.
  const levelSecond = scoreEnd([mk(0, SHEET.teeX + 0.2, 0), mk(1, SHEET.teeX - 0.5, 0),
                                mk(0, SHEET.teeX + 0.5, 0)]);
  check('tie: stone level with opponent best does not count',
    levelSecond.team === 0 && levelSecond.points === 1);
  const m = new Match({ ends: 8, hammerTeam: 1 });
  const s = m.finishEnd([mk(0, SHEET.teeX + 0.3, 0), mk(1, SHEET.teeX - 0.3, 0)]);
  check('tie: tied end is blank and hammer stays',
    s.blank && s.points === 0 && m.hammer === 1 && m.totals[0] === 0 && m.totals[1] === 0);
}

console.log(failures ? `\n${failures} FAILURE(S)` : '\nall invariants hold');
process.exit(failures ? 1 : 0);
