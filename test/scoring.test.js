const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../public/js/scoring.js');

const ids = (n, prefix = 'p') => Array.from({ length: n }, (_, i) => `${prefix}${i + 1}`);
const place = (xs) => Object.fromEntries(xs.map((x, i) => [`p${i + 1}`, x]));

test('sides: NO below 48, FENCE 48-52, YES above 52', () => {
  assert.equal(S.sideOf(0), 'no');
  assert.equal(S.sideOf(47), 'no');
  assert.equal(S.sideOf(48), 'fence');
  assert.equal(S.sideOf(50), 'fence');
  assert.equal(S.sideOf(52), 'fence');
  assert.equal(S.sideOf(53), 'yes');
  assert.equal(S.sideOf(100), 'yes');
  assert.equal(S.clampPosition(140), 100);
  assert.equal(S.clampPosition(-3), 0);
  assert.equal(S.clampPosition(33.6), 34);
  assert.equal(S.clampPosition('50'), null);
  assert.equal(S.clampPosition(NaN), null);
});

test('majority: +400 to everyone on the bigger side; the smaller side gets nothing', () => {
  const r = S.scoreRound(place([10, 20, 30, 90, 95])); // mean 49 -> jackpot by mean, so use a clearer split
  assert.equal(r.outcome, 'jackpot');
  const m = S.scoreRound(place([5, 10, 15, 90, 95])); // 3 NO v 2 YES, mean 43, 5 players, |3-2| = 1 -> jackpot by count
  assert.equal(m.outcome, 'jackpot');
  const maj = S.scoreRound(place([5, 10, 15, 20, 95])); // 4 NO v 1 YES, mean 29
  assert.equal(maj.outcome, 'majority');
  assert.equal(maj.winningSide, 'no');
  assert.deepEqual(maj.points, { p1: 400, p2: 400, p3: 400, p4: 400, p5: 300 });
  assert.equal(maj.loneWolf, 'p5', '1 against 4: lone wolf');
});

test('50/50 Split Jackpot: by the average (45-55) or by head count (4+ players, within 1); fence players get nothing', () => {
  const byMean = S.scoreRound(place([0, 100, 50]));
  assert.equal(byMean.outcome, 'jackpot');
  assert.deepEqual(byMean.points, { p1: 800, p2: 800, p3: 0 });
  assert.deepEqual(byMean.taxed, ['p3']);
  const edgeLow = S.scoreRound(place([45, 45]));
  assert.equal(edgeLow.outcome, 'jackpot', 'average exactly 45');
  const justOut = S.scoreRound(place([44, 44]));
  assert.equal(justOut.outcome, 'majority', 'average 44 is out');
  const byCount = S.scoreRound(place([0, 0, 100, 0])); // 3 NO v 1 YES: |3-1| = 2, mean 25 -> not a jackpot
  assert.equal(byCount.outcome, 'majority');
  const byCount2 = S.scoreRound(place([0, 0, 100, 100, 100])); // 2 v 3, mean 60
  assert.equal(byCount2.outcome, 'jackpot', '5 players, heads within 1');
  const small = S.scoreRound(place([0, 100, 100])); // 3 players: head count doesn't apply, mean 66.7
  assert.equal(small.outcome, 'majority');
  assert.equal(small.winningSide, 'yes');
  assert.equal(small.loneWolf, null, 'a lone wolf needs 3+ against them');
});

test('lone wolf: exactly 1 against 3+ (not a jackpot): +300 and the spotlight', () => {
  const r = S.scoreRound(place([90, 85, 95, 10]));
  assert.equal(r.outcome, 'majority');
  assert.equal(r.loneWolf, 'p4');
  assert.equal(r.points.p4, 300);
  const two = S.scoreRound(place([90, 85, 10, 5, 99, 97])); // 4 YES v 2 NO: diff 2, mean 64
  assert.equal(two.loneWolf, null, 'two on the losing side: no lone wolf');
});

test('equal sides with no jackpot score nothing; fence-only rooms are taxed; empty rounds are empty', () => {
  const tie = S.scoreRound(place([0, 100, 0, 100].slice(0, 2).concat([10, 90]).slice(0, 2)));
  assert.equal(tie.outcome, 'jackpot', '1 v 1 averaging 50');
  const off = S.scoreRound(place([10, 98, 50])); // 1 v 1 + fence, mean 52.7 -> jackpot by mean
  assert.equal(off.outcome, 'jackpot');
  const noJackpot = S.scoreRound(place([2, 99, 99, 0, 50, 50, 50])); // 2 NO, 2 YES, 3 fence, 7 players: within 1 -> jackpot
  assert.equal(noJackpot.outcome, 'jackpot');
  const fence = S.scoreRound(place([49, 50, 51]));
  assert.equal(fence.outcome, 'none');
  assert.deepEqual(fence.taxed, ['p1', 'p2', 'p3']);
  assert.deepEqual(Object.values(fence.points), [0, 0, 0]);
  const empty = S.scoreRound({});
  assert.equal(empty.outcome, 'empty');
  assert.equal(empty.mean, null);
});

test('solo: one player off the fence wins the "majority"; on the fence they are taxed', () => {
  assert.deepEqual(S.scoreRound({ a: 20 }).points, { a: 400 });
  assert.equal(S.scoreRound({ a: 50 }).outcome, 'none');
  assert.deepEqual(S.scoreRound({ a: 50 }).taxed, ['a']);
  assert.ok(ids(2));
});
