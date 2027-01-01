// main.js — game flow: menu, delivery (aim, turn, weight), sweeping,
// AI turns, end scoring with measurement, match settlement, practice
// ice, pause and help. Physics lives in physics.js, rules in rules.js,
// the computer skip in ai.js, drawing in render.js, sound in audio.js.

import { SHEET, makeStone, stepPhysics, anyMoving, simulateShot, previewShot, speedToStopAt, weightName, WEIGHTS, outOfPlay } from './physics.js';
import { Match, scoreEnd, lying, inFreeGuardZone, freeGuardViolation, distToButton, STONES_PER_END } from './rules.js';
import { chooseShot, DIFFICULTY } from './ai.js';
import { drawScene, TEAMS, W, H, toScreen } from './render.js';
import { RinkAudio } from './audio.js';

const canvas = document.getElementById('game');
const g = canvas.getContext('2d');
canvas.width = W; canvas.height = H;
const audio = new RinkAudio();

const params = new URLSearchParams(location.search);
const shotMode = params.get('shot');

const state = {
  screen: 'menu',           // menu | play | help
  menuIndex: 0,
  settings: { mode: 'ai', difficulty: 'pro', ends: 8 },
  match: new Match({ ends: 8 }),
  stones: [],
  thrown: 0,                // stones delivered this end
  phase: 'aim',             // aim | charge | sliding | scoring | banner
  aimAngle: 0.012,
  turn: 1,
  power: 0,                 // 0..1 charge
  powerDir: 1,
  current: null,            // stone in play
  touched: false,
  sweepEffort: 0,
  sweepPhase: 0,
  stamina: 1,
  trail: [],
  log: [],
  callout: null,
  calloutUntil: 0,
  endBanner: null,
  measure: null,
  counting: new Set(),
  paused: false,
  aiTimer: 0,
  snapshot: null,           // pre-shot positions for free-guard restore
  lastShotNote: '',
  time: 0,
  practiceCount: 0,
  challenge: null,          // 60-second challenge state
  impact: null,             // last stone collision, for the zoom inset
};

const MENU = [
  { key: 'mode', label: () => `Mode: ${{ ai: 'You vs Computer Skip', '2p': 'Two Players, One Mouse', practice: 'Practice Ice', challenge: '60-Second Challenge' }[state.settings.mode]}`,
    sub: () => ({ ai: 'AURORA is you — out-skip the machine over a full match', '2p': 'Take turns delivering for both teams', practice: 'Throw stones freely, no score, learn the curl', challenge: 'One minute: land stones in the rings, closer scores more' }[state.settings.mode]),
    cycle: d => { const modes = ['ai', '2p', 'practice', 'challenge']; const i = modes.indexOf(state.settings.mode); state.settings.mode = modes[(i + d + 4) % 4]; } },
  { key: 'difficulty', label: () => `Computer skip: ${DIFFICULTY[state.settings.difficulty].label}`,
    sub: () => ({ club: 'Club night — generous with its misses', pro: 'Pro tour — guards, freezes and takeouts', elite: 'Elite — it reads the house like a skip' }[state.settings.difficulty]),
    cycle: d => { const ds = ['club', 'pro', 'elite']; const i = ds.indexOf(state.settings.difficulty); state.settings.difficulty = ds[(i + d + 3) % 3]; } },
  { key: 'ends', label: () => `Match length: ${state.settings.ends} ends`,
    sub: () => 'Hammer, steals, blanks and an extra end if tied',
    cycle: d => { const es = [4, 8, 10]; const i = es.indexOf(state.settings.ends); state.settings.ends = es[(i + d + 3) % 3]; } },
  { key: 'start', label: () => '▶  Start match', sub: () => 'First end: EMBER has the hammer', cycle: () => {} },
];

function teamToThrow() {
  if (state.settings.mode === 'challenge') return 0;
  if (state.settings.mode === 'practice') return state.practiceCount % 2;
  return state.match.throwOrder()[state.thrown];
}
function isHumanTurn() {
  if (state.settings.mode !== 'ai') return true;
  return teamToThrow() === 0;
}
function stonesLeft() {
  if (state.settings.mode === 'practice' || state.settings.mode === 'challenge') return [8, 8];
  const order = state.match.throwOrder();
  const left = [0, 0];
  for (let i = state.thrown; i < order.length; i++) left[order[i]]++;
  return left;
}

function say(title, sub = '', seconds = 2.6) {
  state.callout = { title, sub };
  state.calloutUntil = state.time + seconds;
}
function logShot(team, text) {
  state.log.push({ team, text });
  if (state.log.length > 12) state.log.shift();
}

function startMatch() {
  if (state.settings.mode === 'challenge') {
    state.match = new Match({ ends: 1, hammerTeam: 0 });
    state.challenge = { timeLeft: 60, score: 0, thrown: 0, over: false };
    state.log = [];
    startEnd();
    state.screen = 'play';
    say('60-SECOND CHALLENGE', 'Land stones in the rings — button 5, closer scores more', 3.2);
    return;
  }
  state.challenge = null;
  state.match = new Match({ ends: state.settings.ends, hammerTeam: 1 });
  state.log = [];
  state.practiceCount = 0;
  startEnd();
  state.screen = 'play';
  say(`END 1 — ${TEAMS[state.match.hammer].name} HAS THE HAMMER`,
    state.settings.mode === 'practice' ? 'Practice ice: throw, sweep, learn the curl' : 'Draw, guard, take out — only one team scores', 3.2);
}

function startEnd() {
  state.stones = [];
  state.thrown = 0;
  state.phase = 'aim';
  state.current = null;
  state.measure = null;
  state.counting = new Set();
  state.endBanner = null;
  state.trail = [];
  state.aimAngle = 0.01;
  state.aiTimer = 0;
}

function snapshotStones() {
  return state.stones.filter(s => !s.removed).map(s => ({ s, x: s.x, y: s.y }));
}

function deliver(team, angle, speed, turn, note) {
  state.snapshot = snapshotStones();
  const stone = makeStone(team, SHEET.hackX, 0);
  stone.delivered = true;
  stone.moving = true;
  stone.spin = turn;
  stone.angle = turn * 0.5;
  stone.vx = Math.cos(angle) * speed;
  stone.vy = Math.sin(angle) * speed;
  state.stones.push(stone);
  state.current = stone;
  state.touched = false;
  state.phase = 'sliding';
  state.stamina = 1;
  state.lastShotNote = note || `${weightName(speed)} weight`;
  logShot(team, `${TEAMS[team].name}: ${state.lastShotNote}`);
}

function finishShot() {
  const stone = state.current;
  // Remove out-of-play stones, with the callout a broadcast would make.
  // A side-line stone was already removed mid-slide by the physics.
  let removedNote = stone.removed && stone.outReason === 'side' ? 'Out the side' : '';
  for (const s of state.stones) {
    if (s.removed) continue;
    const why = outOfPlay(s, s === stone ? state.touched : true);
    if (why) {
      s.removed = true;
      if (s === stone && why === 'hogged') removedNote = 'Hogged — never crossed the hog line';
      else if (s === stone && why === 'back') removedNote = 'Through the house — too much weight';
      else if (s === stone && why === 'side') removedNote = 'Out the side';
    }
  }
  // Free-guard zone: before the sixth stone, an opponent guard there
  // may not be removed. Restore the sheet, remove the delivered stone.
  if (state.settings.mode !== 'practice' && state.thrown < 5 && state.snapshot) {
    const violated = freeGuardViolation(state.snapshot, stone.team, state.thrown);
    if (violated) {
      for (const { s, x, y } of state.snapshot) { s.x = x; s.y = y; s.vx = s.vy = 0; s.moving = false; s.removed = false; s.outReason = null; }
      stone.removed = true;
      removedNote = 'Free-guard violation — stones restored';
    }
  }
  state.current = null;
  state.thrown++;
  if (state.settings.mode === 'challenge' && state.challenge) {
    const c = state.challenge;
    c.thrown++;
    const d = stone.removed ? Infinity : distToButton(stone);
    const pts = d <= 0.45 ? 5 : d <= 0.82 ? 3 : d <= 1.41 ? 2 : d <= SHEET.houseR + SHEET.stoneR ? 1 : 0;
    c.score += pts;
    state.match.totals[0] = c.score;
    if (state.stones.filter(s => !s.removed).length >= 12) state.stones = [];
    if (c.timeLeft <= 0) { endChallenge(); return; }
    state.phase = 'aim';
    say(pts ? `+${pts} — ${c.score} POINTS` : 'NO SCORE', `${Math.ceil(c.timeLeft)}s left · ${c.thrown} thrown`, 1.4);
    return;
  }
  if (state.settings.mode === 'practice') {
    state.practiceCount++;
    if (state.stones.filter(s => !s.removed).length >= 16) state.stones = [];
    state.phase = 'aim';
    if (removedNote) say(removedNote, '', 2);
    return;
  }
  const lyingNow = lying(state.stones);
  if (state.thrown >= STONES_PER_END * 2) { scoreTheEnd(); return; }
  state.phase = 'aim';
  state.aiTimer = 0;
  if (removedNote) say(removedNote, lyingText(lyingNow), 2.4);
  else if (lyingNow.team >= 0) say(lyingText(lyingNow), nextThrowText(), 2.0);
}

function lyingText(l) {
  if (l.tied) return 'Dead even — closest stones tied, no score';
  return l.team < 0 ? 'House is empty' : `${TEAMS[l.team].name} LYING ${l.count}`;
}
function nextThrowText() {
  const team = teamToThrow();
  const left = stonesLeft()[team];
  const hammer = state.match.hammer === team;
  return `${TEAMS[team].name} to throw · ${left} left${hammer && left === 1 ? ' · hammer stone' : ''}`;
}

function scoreTheEnd() {
  state.phase = 'scoring';
  const r = scoreEnd(state.stones);
  state.counting = new Set(r.counting);
  state.measure = state.stones
    .filter(s => !s.removed && distToButton(s) <= SHEET.houseR + SHEET.stoneR)
    .sort((a, b) => distToButton(a) - distToButton(b))
    .map((s, i) => ({
      stone: s,
      counting: state.counting.has(s),
      // Label the counting stones and the first stone that cuts them off.
      label: state.counting.has(s) || i === r.counting.length
        ? `${Math.round(distToButton(s) * 100)}cm` : '',
    }));
  const summary = state.match.finishEnd(state.stones);
  const title = summary.blank
    ? `END ${summary.end} BLANKED`
    : `${TEAMS[summary.team].name} SCORES ${summary.points}${summary.steal ? ' — A STEAL!' : ''}`;
  const sub = summary.matchOver
    ? `${TEAMS[state.match.winner].name} wins the match`
    : summary.blank
      ? `${TEAMS[summary.hammerNext].name} keeps the hammer`
      : `${TEAMS[summary.hammerNext].name} takes the hammer into end ${summary.end + 1}`;
  if (!summary.blank) audio.cheer(summary.points >= 3);
  setTimeout(() => {
    state.endBanner = {
      kicker: summary.matchOver ? 'MATCH RESULT' : `END ${summary.end} OF ${state.match.totalEnds} COMPLETE`,
      title, sub,
      totals: summary.totals,
      hint: summary.matchOver ? 'Enter — back to menu' : 'Enter — next end',
    };
    state.phase = 'banner';
  }, shotMode ? 0 : 2100);
}

// --- Input ---------------------------------------------------------------
const keys = {};
let mouse = { x: W / 2, y: H / 2, down: false, lastX: 0, wiggle: 0 };

addEventListener('keydown', e => {
  if (e.repeat) return;
  keys[e.code] = true;
  audio.ensure();
  if (e.code === 'KeyM') { audio.setMuted(!audio.muted); say(audio.muted ? 'Sound off' : 'Sound on', '', 1.2); }
  if (state.screen === 'menu') {
    if (e.code === 'ArrowUp' || e.code === 'KeyW') state.menuIndex = (state.menuIndex + MENU.length - 1) % MENU.length;
    if (e.code === 'ArrowDown' || e.code === 'KeyS') state.menuIndex = (state.menuIndex + 1) % MENU.length;
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') MENU[state.menuIndex].cycle(-1);
    if (e.code === 'ArrowRight' || e.code === 'KeyD') MENU[state.menuIndex].cycle(1);
    if (e.code === 'KeyH') { state.returnTo = 'menu'; state.screen = 'help'; }
    if (e.code === 'Enter' || e.code === 'Space') {
      if (MENU[state.menuIndex].key === 'start') startMatch();
      else MENU[state.menuIndex].cycle(1);
    }
    audio.uiClick();
    return;
  }
  if (state.screen === 'help') {
    if (e.code === 'KeyH' || e.code === 'Escape' || e.code === 'Enter') state.screen = state.returnTo || 'menu';
    return;
  }
  if (e.code === 'KeyH') { state.returnTo = 'play'; state.screen = 'help'; cancelCharge(); }
  if (e.code === 'KeyP') { state.paused = !state.paused; if (state.paused) cancelCharge(); }
  if (e.code === 'Escape') { state.screen = 'menu'; state.paused = false; cancelCharge(); }
  if (state.paused) return;   // no delivery input while paused
  if (state.phase === 'banner' && (e.code === 'Enter' || e.code === 'Space')) advanceAfterEnd();
  if (state.phase === 'aim' && isHumanTurn()) {
    if (e.code === 'KeyQ') state.turn = 1;
    if (e.code === 'KeyE') state.turn = -1;
    if (e.code === 'Space') beginCharge();
  }
});
addEventListener('keyup', e => {
  keys[e.code] = false;
  if (e.code === 'Space' && state.phase === 'charge') releaseDelivery();
});

function canvasPos(e) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: (e.clientX - rect.left) * (W / rect.width),
    y: (e.clientY - rect.top) * (H / rect.height),
  };
}
canvas.addEventListener('mousemove', e => {
  const p = canvasPos(e);
  mouse.wiggle = Math.min(1, mouse.wiggle + Math.abs(p.x - mouse.lastX) / 90);
  mouse.lastX = p.x;
  mouse.x = p.x; mouse.y = p.y;
});
canvas.addEventListener('mousedown', e => {
  audio.ensure();
  mouse.down = true;
  if (state.screen === 'menu') {
    const p = canvasPos(e);
    MENU.forEach((opt, i) => {
      const y = 248 + i * 58;
      if (Math.abs(p.y - y) < 26 && Math.abs(p.x - W / 2) < 310) {
        state.menuIndex = i;
        if (opt.key === 'start') startMatch(); else opt.cycle(1);
      }
    });
    return;
  }
  if (state.screen !== 'play' || state.paused) return;  // help/menu/paused: clicks never throw
  if (state.phase === 'banner') { advanceAfterEnd(); return; }
  if (state.phase === 'aim' && isHumanTurn()) beginCharge();
});
addEventListener('mouseup', () => {
  mouse.down = false;
  if (state.phase === 'charge') releaseDelivery();
});

function endChallenge() {
  const c = state.challenge;
  c.over = true;
  state.phase = 'banner';
  state.endBanner = {
    kicker: '60-SECOND CHALLENGE',
    title: `${c.score} POINTS`,
    sub: `${c.thrown} stones thrown in one minute`,
    totals: [c.score, 0],
    hint: 'Enter — back to menu',
  };
}

function advanceAfterEnd() {
  if (state.settings.mode === 'challenge' || state.match.finished) {
    state.screen = 'menu'; state.endBanner = null; state.challenge = null; return;
  }
  startEnd();
  say(`END ${state.match.end} — ${TEAMS[state.match.hammer].name} HAS THE HAMMER`, nextThrowText(), 2.6);
}

const POWER_MIN = speedToStopAt(SHEET.hogFarX + 0.3);  // barely over the hog line
const POWER_MAX = speedToStopAt(33);         // full peel weight
function cancelCharge() {
  if (state.phase === 'charge') { state.phase = 'aim'; state.power = 0; }
}
function beginCharge() {
  if (state.screen !== 'play' || state.paused || state.phase !== 'aim') return;
  state.phase = 'charge';
  state.power = 0;
  state.powerDir = 1;
}
function releaseDelivery() {
  if (state.screen !== 'play' || state.paused || state.phase !== 'charge') { cancelCharge(); return; }
  const speed = POWER_MIN + (POWER_MAX - POWER_MIN) * state.power;
  deliver(teamToThrow(), state.aimAngle, speed, state.turn,
    `${weightName(speed)} weight · ${state.turn > 0 ? 'in-turn' : 'out-turn'}`);
}

// --- Per-frame update ----------------------------------------------------
function update(dt) {
  state.time += dt;
  mouse.wiggle *= Math.pow(0.02, dt);
  if (state.callout && state.time > state.calloutUntil) state.callout = null;
  // Brush-trail particles fade.
  for (const p of state.trail) p.life -= dt * 0.55;
  state.trail = state.trail.filter(p => p.life > 0);
  if (state.paused || state.screen !== 'play') return;
  if (state.challenge && !state.challenge.over && state.phase !== 'banner') {
    state.challenge.timeLeft -= dt;
    if (state.challenge.timeLeft <= 0 && state.phase !== 'sliding') { endChallenge(); return; }
  }

  if (state.phase === 'aim' || state.phase === 'charge') {
    // Aim: mouse height sets the line; the arc preview does the rest.
    const [, hackY] = toScreen(SHEET.hackX, 0);
    const aimY = (hackY - mouse.y) / 2600;   // radians, gentle
    state.aimAngle += (aimY - state.aimAngle) * Math.min(1, dt * 10);
    if (keys.ArrowLeft || keys.KeyA) state.aimAngle += dt * 0.02;
    if (keys.ArrowRight || keys.KeyD) state.aimAngle -= dt * 0.02;
    state.aimAngle = Math.max(-0.09, Math.min(0.09, state.aimAngle));
    if (state.phase === 'charge') {
      state.power += state.powerDir * dt * 0.62;
      if (state.power >= 1) { state.power = 1; state.powerDir = -1; }
      if (state.power <= 0) { state.power = 0; state.powerDir = 1; }
    }
    // Computer skip thinks, then throws.
    if (!isHumanTurn() && state.phase === 'aim') {
      state.aiTimer += dt;
      if (state.aiTimer > 1.15) {
        const team = teamToThrow();
        const shot = chooseShot(state.stones, team, {
          thrown: state.thrown,
          stonesLeft: stonesLeft()[team],
          hammerTeam: state.match.hammer,
          end: state.match.end,
          totalEnds: state.match.totalEnds,
          totals: [...state.match.totals],
        }, state.settings.difficulty);
        state.aiSweepSkill = shot.sweepSkill;
        deliver(team, shot.angle, shot.speed, shot.turn, shot.note);
      }
    }
  }

  if (state.phase === 'sliding') {
    const stone = state.current;
    // Sweeping: hold mouse/Space and wiggle; the AI sweeps by skill.
    let effort = 0;
    if (stone && stone.moving && stone.x > SHEET.hogNearX) {
      if (isHumanTurn() || state.settings.mode !== 'ai') {
        const holding = mouse.down || keys.Space;
        if (holding && state.stamina > 0) {
          effort = 0.35 + mouse.wiggle * 0.65;
          if (keys.ArrowLeft || keys.ArrowRight) effort = Math.max(effort, 0.8);
          state.stamina = Math.max(0, state.stamina - dt * 0.16 * effort);
        }
      } else {
        // AI sweeps when the stone looks light for its call.
        const v = Math.hypot(stone.vx, stone.vy);
        const willReach = stone.x + (v * v) / (2 * SHEET.friction);
        effort = willReach < SHEET.teeX + 0.6 ? (state.aiSweepSkill ?? 0.7) : 0.15;
      }
    }
    state.sweepEffort += (effort - state.sweepEffort) * Math.min(1, dt * 9);
    state.sweepPhase += dt * (6 + state.sweepEffort * 15);
    const events = stepPhysics(state.stones, dt, stone, state.sweepEffort);
    for (const ev of events) {
      if (ev.out) continue;   // side-line removal, not a stone contact
      state.touched = true;
      if (ev.impact > 0.35) {
        state.impact = { x: (ev.a.x + ev.b.x) / 2, y: (ev.a.y + ev.b.y) / 2, at: state.time, strength: ev.impact };
      }
      audio.clack(ev.impact);
      if (ev.impact > 1.6) say('TAKEOUT!', '', 1.1);
    }
    if (stone && stone.moving && state.sweepEffort > 0.12) {
      state.trail.push({ x: stone.x + 0.25, y: stone.y + (Math.random() - 0.5) * 0.3, life: 1 });
      if (state.trail.length > 130) state.trail.shift();
    }
    const v = stone ? Math.hypot(stone.vx, stone.vy) : 0;
    audio.update(v, state.sweepEffort);
    if (!anyMoving(state.stones)) {
      audio.update(0, 0);
      finishShot();
    }
  } else {
    audio.update(0, 0);
    state.sweepEffort *= Math.pow(0.001, dt);
  }
}

function currentAim() {
  if (state.screen !== 'play' || (state.phase !== 'aim' && state.phase !== 'charge')) return null;
  if (!isHumanTurn()) return null;
  const speed = state.phase === 'charge'
    ? POWER_MIN + (POWER_MAX - POWER_MIN) * state.power
    : speedToStopAt(SHEET.teeX);
  // The dotted line is the true unswept trajectory; the amber band is
  // only where full sweeping could carry the same delivery.
  const { unswept, swept } = previewShot(state.stones, teamToThrow(), {
    angle: state.aimAngle, speed, turn: state.turn,
  });
  return {
    path: unswept.path,
    stop: { x: unswept.stone.x, y: unswept.stone.y },
    sweptPath: swept.path,
    sweptStop: { x: swept.stone.x, y: swept.stone.y },
    team: teamToThrow(),
    target: { x: SHEET.teeX, y: 0 },
  };
}

function viewModel() {
  const team = teamToThrow();
  const charging = state.phase === 'charge';
  const speed = charging ? POWER_MIN + (POWER_MAX - POWER_MIN) * state.power : speedToStopAt(SHEET.teeX);
  const sweepers = [];
  if (state.phase === 'sliding' && state.current && state.current.moving && state.sweepEffort > 0.1) {
    const s = state.current;
    sweepers.push(
      { x: s.x + 0.55, y: s.y + 0.42, team: s.team, phase: state.sweepPhase, effort: state.sweepEffort, side: 1 },
      { x: s.x + 0.55, y: s.y - 0.42, team: s.team, phase: state.sweepPhase + Math.PI, effort: state.sweepEffort, side: -1 },
    );
  }
  return {
    match: state.match,
    modeLabel: state.settings.mode === 'ai'
      ? `YOU vs ${DIFFICULTY[state.settings.difficulty].label.toUpperCase()} SKIP`
      : state.settings.mode === '2p' ? 'TWO PLAYERS'
      : state.settings.mode === 'challenge' ? '60-SECOND CHALLENGE' : 'PRACTICE ICE',
    // During scoring/banner match.end has already advanced; show the
    // end that was just played, not the next one.
    endDisplay: (state.phase === 'scoring' || state.phase === 'banner')
      ? Math.max(1, state.match.scores[0].length)
      : Math.min(state.match.end, state.match.totalEnds),
    endLabel: state.settings.mode === 'challenge'
      ? `⏱ ${Math.max(0, Math.ceil(state.challenge?.timeLeft ?? 60))}s` : null,
    inset: state.screen === 'play',
    impact: state.impact && state.time - state.impact.at < 0.9
      ? { ...state.impact, age: state.time - state.impact.at } : null,
    stones: state.stones,
    stonesLeft: stonesLeft(),
    aim: currentAim(),
    delivery: state.screen === 'play' && (state.phase === 'aim' || charging) ? {
      team,
      headline: state.settings.mode === 'challenge'
        ? `⏱ ${Math.max(0, Math.ceil(state.challenge?.timeLeft ?? 60))}s · SCORE ${state.challenge?.score ?? 0} · ${state.turn > 0 ? 'IN-TURN ↷' : 'OUT-TURN ↶'}`
        : isHumanTurn()
        ? `${TEAMS[team].name} TO THROW · ${state.turn > 0 ? 'IN-TURN ↷' : 'OUT-TURN ↶'}`
        : `${TEAMS[team].name} SKIP IS READING THE HOUSE…`,
      powerFrac: charging ? state.power : (speed - POWER_MIN) / (POWER_MAX - POWER_MIN),
      weightLabel: charging ? `${weightName(speed).toUpperCase()} WEIGHT` : 'HOLD TO CHARGE',
      weightMarks: WEIGHTS.filter(w => ['Guard', 'Draw', 'Hack', 'Normal', 'Peel'].includes(w.name)).map(w => ({
        name: w.name,
        frac: (speedToStopAt(w.x) - POWER_MIN) / (POWER_MAX - POWER_MIN),
      })).filter(m => m.frac > 0.02 && m.frac < 0.99),
    } : state.screen === 'play' && state.phase === 'sliding' && state.current ? {
      team: state.current.team,
      headline: isHumanTurn() ? 'SWEEP! HOLD + WIGGLE ← →' : `${TEAMS[state.current.team].name} SWEEPERS AT WORK`,
      powerFrac: state.stamina,
      weightLabel: `SWEEP ${Math.round(state.sweepEffort * 100)}%`,
      weightMarks: [{ name: 'Sweeper stamina', frac: 0.5 }],
    } : null,
    callout: state.callout,
    log: state.log,
    measure: state.measure,
    countingRings: state.counting,
    sweepers,
    trail: state.trail,
    menu: state.screen === 'menu',
    menuOptions: MENU.map(o => ({ label: o.label(), sub: o.sub() })),
    menuIndex: state.menuIndex,
    help: state.screen === 'help',
    endBanner: state.endBanner,
    paused: state.paused,
  };
}

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (!shotMode) update(dt);
  drawScene(g, viewModel(), now / 1000);
  requestAnimationFrame(frame);
}

// --- Screenshot scenes (?shot=cover|aim|score|menu) ----------------------
// Deterministic set-ups rendered from the real game state, used for the
// entry screenshots. Each freezes a genuine mid-game moment.
function place(team, x, y, angle = 0.4) {
  const s = makeStone(team, x, y);
  s.delivered = true; s.angle = angle;
  state.stones.push(s);
  return s;
}
function setupShot(kind) {
  state.screen = kind === 'menu' ? 'menu' : 'play';
  state.settings = { mode: 'ai', difficulty: 'pro', ends: 8 };
  state.match = new Match({ ends: 8, hammerTeam: 1 });
  // A match in progress: five ends played, tight score.
  const played = [[0, 2], [1, 0], [2, 0], [0, 1], [1, 0]];
  for (const [a, b] of played) {
    state.match.scores[0].push(a); state.match.scores[1].push(b);
    state.match.totals[0] += a; state.match.totals[1] += b;
  }
  state.match.end = 6;
  state.match.hammer = 0;
  state.log = [
    { team: 1, text: 'EMBER: Centre guard' },
    { team: 0, text: 'AURORA: Come around the guard' },
    { team: 1, text: 'EMBER: Freeze to their stone' },
  ];
  if (kind === 'menu') { state.menuIndex = 3; return; }
  if (kind === 'cover' || kind === 'score') {
    // End 6, late: guards up, stones buried, one lying shot.
    place(1, 20.35, 0.12, 0.3);          // centre guard
    place(0, 22.55, -0.62, 1.1);         // drawn around
    place(1, 23.05, -0.28, -0.4);        // freeze attempt
    place(0, 23.62, 0.34, 0.8);          // back of house
    place(1, 24.15, -0.85, 1.9);
    place(0, 22.95, 0.95, -1.2);
    place(1, 21.15, -1.05, 0.2);         // corner guard
    place(0, 23.38, -0.08, 2.4);         // shot stone on the button
    place(1, 24.55, 0.55, -0.9);
    state.thrown = 9;
  }
  if (kind === 'cover') {
    // AURORA's stone on its way in, sweepers working, brush trail behind.
    const s = place(0, 18.6, 0.55, 0.9);
    s.moving = true; s.vx = 2.1; s.vy = -0.12; s.spin = 1;
    state.current = s;
    state.phase = 'sliding';
    state.sweepEffort = 0.92;
    state.sweepPhase = 2.2;
    state.stamina = 0.72;
    for (let i = 0; i < 46; i++) {
      state.trail.push({ x: 18.9 - i * 0.16, y: 0.55 + Math.sin(i * 0.7) * 0.14, life: 1 - i / 52 });
    }
    say('AURORA LYING 2', 'End 6 · AURORA has the hammer · sweep it home!', 999);
  }
  if (kind === 'aim') {
    place(1, 20.35, 0.1, 0.3);
    place(0, 23.5, 0.42, 1.0);
    place(1, 23.95, -0.95, -0.6);
    place(0, 22.6, 1.15, 2.0);
    place(1, 24.2, 0.9, 0.1);
    state.thrown = 5;
    state.phase = 'charge';
    state.power = 0.40;
    state.turn = 1;
    state.aimAngle = -0.032;  // wide of the guard, curl brings it back
    mouse.y = 330;
    say('DRAW AROUND THE GUARD', 'In-turn · tee weight · sweep to hold the line', 999);
  }
  if (kind === 'hit') {
    // The takeout moment: shooter on the nose of their shot stone,
    // sweepers in, impact ring blooming in the house zoom.
    place(1, 20.35, 0.12, 0.3);
    place(0, 22.55, -0.62, 1.1);
    place(1, 23.35, 0.18, -0.4);         // their shot stone
    place(0, 23.75, -0.55, 0.8);
    place(1, 24.3, 0.75, 1.9);
    place(0, 22.9, 0.95, -1.2);
    const s = place(0, 22.97, 0.1, 0.2); // shooter at contact
    s.moving = true; s.vx = 3.1; s.vy = 0.05; s.spin = 1;
    state.current = s;
    state.thrown = 11;
    state.phase = 'sliding';
    state.sweepEffort = 0.85;
    state.sweepPhase = 1.4;
    state.stamina = 0.6;
    state.impact = { x: 23.16, y: 0.14, at: -0.18, strength: 2.6 };
    for (let i = 0; i < 40; i++) {
      state.trail.push({ x: 23.1 - i * 0.15, y: 0.1 + Math.sin(i * 0.7) * 0.13, life: 1 - i / 46 });
    }
    say('TAKEOUT!', 'End 6 · nose hit on their shot stone · AURORA lying 2', 999);
  }
  if (kind === 'score') {
    state.thrown = 16;
    scoreTheEnd();
    state.endBanner = null;   // show measurement, not the banner
    state.phase = 'scoring';
    say('AURORA SCORES 2 — MEASURED', 'Counting stones ringed in gold · EMBER takes the hammer', 999);
  }
}

if (shotMode) {
  setupShot(shotMode);
  drawScene(g, viewModel(), 3.7);
  document.title = 'shot-ready';
} else {
  requestAnimationFrame(frame);
}

// Hooks for headless play-tests.
window.__curling = { state, startMatch, deliver, finishShot, teamToThrow, stonesLeft, update, advanceAfterEnd, chooseShot, SHEET, speedToStopAt };
