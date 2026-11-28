const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../public/js/engine.js');
const Statements = require('../public/js/statements.js');

const { GameRoom, PROMPT_MS, LOCKIN_MS, SNAP_GRACE_MS, REVEAL_MS, LEADERBOARD_MS, INTRO_MS, ROUNDS, MAX_PLAYERS } = E;

function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeRoom({ introMs = 0, maxPlayers, seed = 7 } = {}) {
  const sent = [];
  let tickFn = null;
  let clock = 1000;
  const room = new GameRoom('TEST', {
    broadcast: (ev, data) => sent.push({ to: '*', ev, data }),
    send: (to, ev, data) => sent.push({ to, ev, data }),
    setInterval: (fn) => { tickFn = fn; return 1; },
    clearInterval: () => { tickFn = null; },
    random: seeded(seed),
    now: () => clock,
    introMs,
    maxPlayers,
  });
  const advance = (ms) => { clock += ms; if (tickFn) tickFn(); };
  const last = (ev) => [...sent].reverse().find((m) => m.ev === ev);
  return { room, sent, last, advance, now: () => clock };
}
function startedGame(players = 3, options = {}, roomOptions = {}) {
  const ctx = makeRoom(roomOptions);
  for (let i = 1; i <= players; i++) ctx.room.join(`p${i}`, `P${i}`);
  assert.ok(ctx.room.start('p1', options));
  return ctx;
}
const toLockin = (ctx) => ctx.advance(ctx.room.phaseEndsAt - ctx.now());
const IMG = 'data:image/webp;base64,UklGRiQAAABXRUJQVlA4IBgAAAAwAQCdASoBAAEAAwA0JaQAA3AA/vuUAAA=';

test('statements: plenty, all different', () => {
  assert.ok(Statements.STATEMENTS.length >= 80, `${Statements.STATEMENTS.length}`);
  assert.equal(new Set(Statements.STATEMENTS.map((s) => s.toLowerCase())).size, Statements.STATEMENTS.length);
});

test('a game opens with the intro (host can skip), then prompt 5 s -> lock-in 10 s', () => {
  const ctx = startedGame(3, {}, { introMs: null });
  assert.equal(ctx.room.phase, 'intro');
  assert.equal(ctx.room.phaseEndsAt - ctx.now(), INTRO_MS);
  assert.equal(ctx.room.input('p2', { type: 'skipIntro' }), false, 'host only');
  assert.ok(ctx.room.input('p1', { type: 'skipIntro' }));
  assert.equal(ctx.room.phase, 'prompt');
  assert.equal(ctx.room.round, 1);
  assert.equal(ctx.room.phaseEndsAt - ctx.now(), PROMPT_MS);
  assert.ok(ctx.last('phase').data.statement);
  assert.equal(ctx.room.input('p1', { type: 'place', position: 30 }), false, 'no placing during the prompt');
  toLockin(ctx);
  assert.equal(ctx.room.phase, 'lockin');
  assert.equal(ctx.room.phaseEndsAt - ctx.now(), LOCKIN_MS);
});

test('the lock-in: drafts update the marker; at the buzzer everyone submits; reveal straight away when all are in', () => {
  const ctx = startedGame(3);
  toLockin(ctx);
  assert.ok(ctx.room.input('p1', { type: 'place', round: 1, position: 20 }));
  assert.deepEqual(ctx.last('phase').data.placed, ['p1']);
  assert.ok(ctx.room.input('p1', { type: 'place', round: 1, position: 140 }));
  assert.equal(ctx.room.positions.get('p1'), 100, 'clamped');
  assert.equal(ctx.room.input('p1', { type: 'place', round: 2, position: 20 }), false, 'wrong round');
  ctx.advance(LOCKIN_MS);
  assert.equal(ctx.room.phase, 'snap', 'the buzzer: a short wait for headshots');
  ctx.room.input('p1', { type: 'submit', round: 1, position: 10, snapshot: IMG });
  ctx.room.input('p2', { type: 'submit', round: 1, position: 15, snapshot: 'javascript:alert(1)' });
  assert.equal(ctx.room.phase, 'snap');
  ctx.room.input('p3', { type: 'submit', round: 1, position: 90, snapshot: null });
  assert.equal(ctx.room.phase, 'reveal');
  const r = ctx.last('phase').data.result;
  assert.equal(r.outcome, 'majority');
  const byId = Object.fromEntries(r.entries.map((e) => [e.id, e]));
  assert.equal(byId.p1.snapshot, IMG);
  assert.equal(byId.p2.snapshot, null, 'bad snapshot dropped');
  assert.equal(byId.p1.points, 400);
  assert.equal(ctx.room.totals.get('p1').total, 400);
  assert.equal(ctx.room.input('p1', { type: 'submit', round: 1, position: 50 }), false, 'once');
});

test('the snap grace: reveal after 1.5 s with whoever submitted; no marker means sitting the round out', () => {
  const ctx = startedGame(3);
  toLockin(ctx);
  ctx.room.input('p1', { type: 'place', position: 80 });
  ctx.room.input('p2', { type: 'place', position: 85 });
  ctx.advance(LOCKIN_MS);
  ctx.room.input('p1', { type: 'submit', position: 80, snapshot: null });
  ctx.advance(SNAP_GRACE_MS);
  assert.equal(ctx.room.phase, 'reveal');
  const r = ctx.room.result;
  assert.deepEqual(r.entries.map((e) => e.id).sort(), ['p1', 'p2'], 'p2 counted from their draft');
  assert.deepEqual(r.sitOut.map((m) => m.id), ['p3']);
});

test('dead-centre tax: 100 off the running total, never below 0', () => {
  const ctx = startedGame(4);
  const round = (xs) => {
    toLockin(ctx);
    xs.forEach((x, i) => ctx.room.input(`p${i + 1}`, { type: 'submit', position: x, snapshot: null }));
    ctx.advance(LOCKIN_MS);
    if (ctx.room.phase === 'snap') ctx.advance(SNAP_GRACE_MS);
    assert.equal(ctx.room.phase, 'reveal');
    const p4 = ctx.room.result.entries.find((e) => e.id === 'p4');
    ctx.advance(REVEAL_MS);
    ctx.advance(LEADERBOARD_MS);
    return p4;
  };
  assert.equal(round([10, 10, 10, 50]).taxed, true, 'p4 on the fence with 0: stays 0');
  assert.equal(ctx.room.totals.get('p4').total, 0);
  round([10, 10, 10, 90]); // p4 lone wolf: +300
  assert.equal(ctx.room.totals.get('p4').total, 300);
  assert.equal(round([10, 10, 10, 50]).change, -100, 'fence again: 300 - 100');
  assert.equal(ctx.room.totals.get('p4').total, 200);
});

test('the reveal: discussion time; Continue (everyone ready, or the host) moves on early', () => {
  const ctx = startedGame(2);
  toLockin(ctx);
  ctx.room.input('p1', { type: 'submit', position: 10, snapshot: null });
  ctx.room.input('p2', { type: 'submit', position: 90, snapshot: null });
  ctx.advance(LOCKIN_MS);
  assert.equal(ctx.room.phase, 'reveal');
  assert.ok(REVEAL_MS >= 15000, 'time to talk it over');
  assert.equal(ctx.room.input('p1', { type: 'next', round: 2 }), false, 'stale round');
  assert.ok(ctx.room.input('p2', { type: 'next', round: 1 }), 'a player is marked ready');
  assert.equal(ctx.room.phase, 'reveal', 'not everyone is ready yet');
  assert.deepEqual(ctx.last('phase').data.ready, ['p2']);
  assert.ok(ctx.room.input('p1', { type: 'next', round: 1 }), 'the host moves on straight away');
  assert.equal(ctx.room.phase, 'leaderboard');
  assert.equal(ctx.room.input('p1', { type: 'next', round: 1 }), false, 'only during the reveal');
});

test('the reveal: when every player presses Continue, it moves on without the host', () => {
  const ctx = startedGame(3);
  toLockin(ctx);
  ['p1', 'p2', 'p3'].forEach((id) => ctx.room.input(id, { type: 'submit', position: 10, snapshot: null }));
  ctx.advance(LOCKIN_MS);
  assert.equal(ctx.room.phase, 'reveal');
  ctx.room.input('p2', { type: 'next', round: 1 });
  ctx.room.input('p3', { type: 'next', round: 1 });
  assert.equal(ctx.room.phase, 'reveal', 'the host has not pressed it');
  ctx.room.leave('p1');
  ctx.room.input('p2', { type: 'next', round: 1 });
  assert.equal(ctx.room.phase, 'leaderboard', 'everyone left is ready');
});

test('5 rounds, then the podium; statements never repeat in a game', () => {
  const ctx = startedGame(2);
  const seen = [];
  for (let r = 1; r <= ROUNDS; r++) {
    assert.equal(ctx.room.round, r);
    seen.push(ctx.room.phasePayload().statement);
    toLockin(ctx);
    ctx.room.input('p1', { type: 'submit', position: 0, snapshot: null });
    ctx.room.input('p2', { type: 'submit', position: 100, snapshot: null });
    assert.equal(ctx.room.phase, 'lockin', 'early submits wait for the buzzer');
    ctx.advance(LOCKIN_MS);
    assert.equal(ctx.room.phase, 'reveal', 'everyone already in: no grace needed');
    ctx.advance(REVEAL_MS);
    assert.equal(ctx.room.phase, 'leaderboard');
    assert.equal(ctx.last('phase').data.result.entries[0].snapshot, null, 'no headshots resent');
    ctx.advance(LEADERBOARD_MS);
  }
  assert.equal(ctx.room.phase, 'results');
  assert.equal(new Set(seen).size, ROUNDS);
  const over = ctx.last('gameOver').data;
  assert.equal(over.standings[0].total, 800 * ROUNDS, '1 v 1 averaging 50: jackpot every round');
  assert.equal(over.winnerVo, 1, 'the first game gets winner voiceover 1');
});

test('players and the crowd: first 8 play; late joiners and leavers', () => {
  const { room } = makeRoom();
  for (let i = 1; i <= 10; i++) room.join(`m${i}`, 'Picky');
  assert.equal(room.players.length, MAX_PLAYERS);
  assert.equal(room.crowd.length, 2);
  const ctx = startedGame(3);
  ctx.room.join('late', 'Late');
  assert.equal(ctx.room.members.get('late').role, 'crowd');
  toLockin(ctx);
  assert.equal(ctx.room.input('late', { type: 'place', position: 20 }), false, 'the crowd watches');
  ctx.room.input('p1', { type: 'submit', position: 20, snapshot: null });
  ctx.room.input('p2', { type: 'submit', position: 30, snapshot: null });
  ctx.advance(LOCKIN_MS);
  assert.equal(ctx.room.phase, 'snap');
  ctx.room.leave('p3');
  assert.equal(ctx.room.phase, 'reveal', 'the last one left: reveal now');
  assert.deepEqual(ctx.room.order, ['p1', 'p2']);
});

test('solo practice: one player can play', () => {
  const ctx = startedGame(1);
  toLockin(ctx);
  ctx.room.input('p1', { type: 'submit', position: 25, snapshot: null });
  ctx.advance(LOCKIN_MS);
  assert.equal(ctx.room.phase, 'reveal');
  assert.equal(ctx.room.totals.get('p1').total, 400);
});

test('the host hands over; everyone leaving ends the game', () => {
  const ctx = startedGame(2);
  ctx.room.leave('p1');
  assert.equal(ctx.room.hostId, 'p2');
  ctx.room.leave('p2');
  assert.equal(ctx.room.started, false);
});

test('renaming: from the lobby, a clash gets a number, empty names are refused', () => {
  const ctx = makeRoom();
  ctx.room.join('p1', 'Zak');
  ctx.room.join('p2', 'Bo');
  assert.ok(ctx.room.input('p1', { type: 'rename', name: '  Ned Kelly ' }));
  assert.equal(ctx.room.members.get('p1').name, 'Ned Kelly');
  assert.equal(ctx.last('lobbyUpdate').data.players[0].name, 'Ned Kelly');
  assert.ok(ctx.room.input('p2', { type: 'rename', name: 'ned kelly' }));
  assert.equal(ctx.room.members.get('p2').name, 'ned kelly 2');
  assert.ok(ctx.room.input('p1', { type: 'rename', name: 'Ned Kelly' }), 'keeping your own name is fine');
  assert.equal(ctx.room.members.get('p1').name, 'Ned Kelly');
  assert.equal(ctx.room.input('p1', { type: 'rename', name: '   ' }), false);
});
