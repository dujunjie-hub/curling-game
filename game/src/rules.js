// rules.js — ends, hammer, scoring and the free-guard zone.
//
// A match is a set number of ends. In each end the teams alternate eight
// stones; the team with the hammer throws last. Only one team scores in
// an end: one point for every stone of theirs closer to the button than
// the opponent's best. The team scored against takes the hammer next
// end; a blank end (nobody scores) keeps the hammer where it is, which
// is why teams sometimes blank on purpose. Scoring without the hammer
// is a steal. A tied match goes to an extra end.

import { SHEET } from './physics.js';

export const STONES_PER_END = 8;

export function distToButton(s) {
  return Math.hypot(s.x - SHEET.teeX, s.y);
}

export function inHouse(s) {
  return !s.removed && distToButton(s) <= SHEET.houseR + SHEET.stoneR;
}

// Two closest stones this near in distance (0.1 mm — below anything a
// measure could separate) are tied: neither is closer, so the end is
// blank. A full millimetre of difference still scores normally.
export const TIE_EPS = 0.0001;

// Score the house as it stands. Returns {team, points, counting} where
// team is -1 for a blank end (empty house, or both teams' closest
// stones tied — `tied` says which); counting lists the stones that
// score: the winner's stones strictly closer than the opponent's best.
export function scoreEnd(stones) {
  const live = stones.filter(s => inHouse(s))
    .sort((a, b) => distToButton(a) - distToButton(b));
  if (!live.length) return { team: -1, points: 0, counting: [], tied: false };
  const best = [Infinity, Infinity];
  for (const s of live) best[s.team] = Math.min(best[s.team], distToButton(s));
  if (Math.abs(best[0] - best[1]) <= TIE_EPS) {
    return { team: -1, points: 0, counting: [], tied: true };
  }
  const winner = best[0] < best[1] ? 0 : 1;
  const counting = live.filter(s =>
    s.team === winner && distToButton(s) < best[1 - winner] - TIE_EPS);
  return { team: winner, points: counting.length, counting, tied: false };
}

// Who is lying shot right now, and by how much. Used for the live
// "lying 2" callout and by the AI.
export function lying(stones) {
  const r = scoreEnd(stones);
  return { team: r.team, count: r.points, tied: r.tied };
}

// Free-guard zone: the area between the hog line and the tee line,
// outside the house. Until five stones of the end have been played, an
// opponent stone resting there may not be removed from play; if it is,
// the stones are restored and the delivered stone is removed instead.
export function inFreeGuardZone(s) {
  return !s.removed
    && s.x > SHEET.hogFarX
    && s.x < SHEET.teeX
    && !inHouse(s)
    && Math.abs(s.y) <= SHEET.halfWidth;
}

export class Match {
  constructor({ ends = 8, hammerTeam = 1 } = {}) {
    this.totalEnds = ends;
    this.end = 1;
    this.hammer = hammerTeam;       // team throwing last this end
    this.scores = [[], []];         // points per end, per team
    this.totals = [0, 0];
    this.finished = false;
    this.winner = -1;
    this.extraEnd = false;
    this.log = [];                  // human-readable end summaries
  }

  // Throwing order for one end: non-hammer first, alternating, hammer
  // team throws stones 2,4,..16 and so has last stone.
  throwOrder() {
    const first = 1 - this.hammer;
    return Array.from({ length: STONES_PER_END * 2 }, (_, i) => (i % 2 === 0 ? first : this.hammer));
  }

  // Record a finished end from its stones. Returns the summary the UI
  // announces: {team, points, steal, blank, hammerNext, matchOver}.
  finishEnd(stones) {
    const r = scoreEnd(stones);
    const blank = r.team === -1;
    const steal = !blank && r.team !== this.hammer;
    this.scores[0].push(r.team === 0 ? r.points : 0);
    this.scores[1].push(r.team === 1 ? r.points : 0);
    if (!blank) this.totals[r.team] += r.points;
    const hammerNext = blank ? this.hammer : 1 - r.team;
    const played = this.scores[0].length;
    let matchOver = false;
    if (played >= this.totalEnds) {
      if (this.totals[0] !== this.totals[1]) {
        matchOver = true;
        this.finished = true;
        this.winner = this.totals[0] > this.totals[1] ? 0 : 1;
      } else {
        this.extraEnd = true;       // tied: one more end decides it
        this.totalEnds = played + 1;
      }
    }
    const summary = {
      end: this.end, team: r.team, points: r.points, blank, steal,
      hammerNext, matchOver, counting: r.counting,
      totals: [...this.totals],
    };
    this.log.push(summary);
    this.hammer = hammerNext;
    this.end = played + 1;
    return summary;
  }

  // Can the trailing team still catch up? For the scoreboard's
  // "concede" hint and late-match AI aggression.
  maxPossible(team) {
    const endsLeft = this.totalEnds - this.scores[0].length;
    return this.totals[team] + endsLeft * STONES_PER_END;
  }
}

// Free-guard-zone protection for the first five stones of an end
// (thrown = stones already delivered before this one, so thrown < 5
// means this is stone 1-5): if an opponent stone that was resting in
// the FGZ before the shot has been removed from play, it is a
// violation — stones are restored and the delivered stone removed.
// snapshot: [{s, x, y}] pre-shot positions, as main.js records them.
export function freeGuardViolation(snapshot, deliveredTeam, thrown) {
  if (thrown >= 5 || !snapshot) return false;
  return snapshot.some(({ s, x, y }) =>
    s.team !== deliveredTeam && s.removed
    && inFreeGuardZone({ ...s, removed: false, x, y }));
}
