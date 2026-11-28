const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../public/js/engine.js');
const Dilemmas = require('../public/js/dilemmas.js');
const Scoring = require('../public/js/scoring.js');

const { GameRoom, PROMPT_MS, LOCKIN_MS, REVEAL_MS, LEADERBOARD_MS, WRITE_MS, SPLIT_ROUNDS } = E;

function makeRoom() {
  const sent = [];
  let tickFn = null;
  let clock = 1000;
  let a = 99;
  const room = new GameRoom('TEST', {
    broadcast: (ev, data) => sent.push({ to: '*', ev, data }),
    send: (to, ev, data) => sent.push({ to, ev, data }),
    setInterval: (fn) => { tickFn = fn; return 1; },
    clearInterval: () => { tickFn = null; },
    random: () => { a = (a * 9301 + 49297) % 233280; return a / 233280; },
    now: () => clock,
    introMs: 0,
  });
  const advance = (ms) => { clock += ms; if (tickFn) tickFn(); };
  const last = (ev) => [...sent].reverse().find((m) => m.ev === ev);
  return { room, sent, last, advance, now: () => clock };
}
function splitGame(players = 4) {
  const ctx = makeRoom();
  for (let i = 1; i <= players; i++) ctx.room.join(`p${i}`, `P${i}`);
  assert.ok(ctx.room.start('p1', { mode: 'split' }));
  return ctx;
}
const finish = (ctx) => ctx.advance(ctx.room.phaseEndsAt - ctx.now());

test('dilemmas: plenty of templates, each with one blank and some ideas', () => {
  assert.ok(Dilemmas.TEMPLATES.length >= 30);
  assert.equal(new Set(Dilemmas.TEMPLATES.map((t) => t.text)).size, Dilemmas.TEMPLATES.length);
  Dilemmas.TEMPLATES.forEach((t) => {
    assert.equal(t.text.split('___').length, 2, t.text);
    assert.ok(t.ideas.length >= 2, t.text);
  });
});

test('split scoring: only the author scores, for how evenly the room splits', () => {
  assert.equal(Scoring.scoreSplit({ a: 10, b: 90 }).points, 1000);
  assert.equal(Scoring.scoreSplit({ a: 10, b: 90 }).outcome, 'perfect');
  assert.equal(Scoring.scoreSplit({ a: 10, b: 20, c: 90 }).outcome, 'split', '2 v 1 is close, not perfect');
  assert.equal(Scoring.scoreSplit({ a: 10, b: 20, c: 90 }).points, 670);
  assert.equal(Scoring.scoreSplit({ a: 10, b: 20, c: 30, d: 90 }).points, 500, '3 v 1');
  assert.equal(Scoring.scoreSplit({ a: 10, b: 20, c: 30, d: 90, e: 80 }).points, 800, '3 v 2');
  assert.equal(Scoring.scoreSplit({ a: 10, b: 90, c: 50 }).outcome, 'perfect', '1 v 1 plus a fence sitter');
  assert.equal(Scoring.scoreSplit({ a: 10, b: 20, c: 30 }).outcome, 'unanimous');
  assert.equal(Scoring.scoreSplit({ a: 10, b: 20, c: 30 }).points, 0);
  assert.equal(Scoring.scoreSplit({ a: 50, b: 49 }).outcome, 'fence', 'fence votes do not count');
  assert.equal(Scoring.scoreSplit({ a: 50, b: 10 }).outcome, 'unanimous', 'one voter off the fence is one-sided');
  assert.equal(Scoring.scoreSplit({}).outcome, 'empty');
});

test('split needs 3 players', () => {
  const ctx = makeRoom();
  ctx.room.join('p1', 'A');
  ctx.room.join('p2', 'B');
  assert.equal(ctx.room.start('p1', { mode: 'split' }), false);
  ctx.room.join('p3', 'C');
  assert.ok(ctx.room.start('p1', { mode: 'split' }));
  assert.equal(ctx.room.phase, 'write');
  assert.equal(ctx.room.phaseMs, WRITE_MS);
});

test('split: write, then each dilemma voted on by everyone but its author; the author scores the split', () => {
  const ctx = splitGame(4);
  const w = ctx.last('phase') ? ctx.last('phase').data : ctx.last('gameStarted').data;
  assert.equal(w.mode, 'split');
  assert.equal(w.rounds, SPLIT_ROUNDS);
  assert.equal(Object.keys(w.write.templates).length, 4);
  assert.ok(ctx.room.input('p1', { type: 'answer', round: 1, text: '  your boss comes too  ' }));
  assert.ok(ctx.room.input('p2', { type: 'done', round: 1, text: 'it rains every day' }));
  assert.equal(ctx.last('phase').data.write.done.length, 1, 'done is broadcast');
  // Blanks stay secret while writing.
  assert.ok(!JSON.stringify(ctx.last('phase').data).includes('rains every day'));
  finish(ctx); // time's up: p3 and p4 get an idea
  assert.equal(ctx.room.phase, 'prompt');
  assert.ok(ctx.room.dilemmas.every((d) => d.answer));
  assert.equal(ctx.room.dilemmas.find((d) => d.author === 'p1').answer, 'your boss comes too');
  assert.ok(ctx.room.dilemmas.find((d) => d.author === 'p3').auto);

  const seen = new Set();
  for (let i = 0; i < 4; i++) {
    const p = ctx.last('phase').data;
    assert.equal(p.phase, 'prompt');
    const author = p.dilemma.author.id;
    seen.add(author);
    assert.ok(p.statement.length > 10);
    assert.ok(!p.voters.includes(author));
    ctx.advance(PROMPT_MS);
    assert.equal(ctx.room.phase, 'lockin');
    assert.equal(ctx.room.input(author, { type: 'place', position: 90 }), false, 'the author cannot vote');
    const voters = p.voters;
    // 1 no, 1 yes and one on the fence: a perfect split.
    voters.forEach((id, k) => ctx.room.input(id, { type: 'submit', position: [10, 90, 50][k], snapshot: null }));
    const before = ctx.room.totals.get(author).total;
    ctx.advance(LOCKIN_MS);
    assert.equal(ctx.room.phase, 'reveal');
    const r = ctx.last('phase').data.result;
    assert.equal(r.author.id, author);
    assert.equal(r.outcome, 'perfect');
    assert.equal(r.authorPoints, 1000);
    assert.equal(ctx.room.totals.get(author).total, before + 1000);
    assert.ok(voters.every((id) => ctx.room.totals.get(id).total === (seen.has(id) ? 1000 : 0)), 'voters do not score');
    ctx.advance(REVEAL_MS);
  }
  assert.equal(seen.size, 4, 'every dilemma went up once');
  assert.equal(ctx.room.phase, 'leaderboard');
  const lb = ctx.last('phase').data;
  assert.deepEqual(Object.values(lb.changes), [1000, 1000, 1000, 1000]);
  ctx.advance(LEADERBOARD_MS);
  assert.equal(ctx.room.phase, 'write');
  assert.equal(ctx.room.round, 2);
});

test('split: everyone done ends writing early; the host can move on from a reveal; 3 rounds then results', () => {
  const ctx = splitGame(3);
  for (let r = 1; r <= SPLIT_ROUNDS; r++) {
    assert.equal(ctx.room.phase, 'write');
    ['p1', 'p2', 'p3'].forEach((id) => ctx.room.input(id, { type: 'done', round: r, text: 'x' }));
    assert.equal(ctx.room.phase, 'prompt', 'all done: straight to the dilemmas');
    for (let i = 0; i < 3; i++) {
      ctx.advance(PROMPT_MS);
      ctx.advance(LOCKIN_MS); // nobody votes: snap grace, then reveal
      finish(ctx);
      assert.equal(ctx.room.phase, 'reveal');
      assert.equal(ctx.last('phase').data.result.outcome, 'empty');
      assert.ok(ctx.room.input('p1', { type: 'next', round: r }));
    }
    assert.equal(ctx.room.phase, 'leaderboard');
    ctx.advance(LEADERBOARD_MS);
  }
  assert.equal(ctx.room.phase, 'results');
});

test('split: a player leaving while writing takes their dilemma with them', () => {
  const ctx = splitGame(4);
  ['p1', 'p2', 'p3'].forEach((id) => ctx.room.input(id, { type: 'done', round: 1, text: 'y' }));
  assert.equal(ctx.room.phase, 'write');
  ctx.room.leave('p4');
  assert.equal(ctx.room.phase, 'prompt', 'everyone left is done');
  assert.equal(ctx.room.dilemmas.length, 3);
});
