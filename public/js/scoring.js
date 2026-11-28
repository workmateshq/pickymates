// Pickymates scoring: "split the room". Pure and deterministic, so the host and the tests agree.
// Runs in the browser (window.PickymatesScoring) and in Node for tests (require).
//
// Positions are 0 (HARD NO) to 100 (HARD YES).
//   NO side: x < 48 · FENCE: 48-52 · YES side: x > 52
//   50/50 Split Jackpot (+800 to every non-fence player): room average 45-55, or (4+ players and the NO and
//     YES head counts within 1 of each other). Overrides the majority.
//   Otherwise Majority (+400) to everyone on the strictly bigger side (equal sides: nobody).
//   Otherwise Lone Wolf (+300, spotlight): exactly 1 player on the smaller side against 3+.
//   Dead-Centre Tax (-100) for fence players, off their running total (applied by the engine, never below 0).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PickymatesScoring = factory();
})(typeof self !== 'undefined' ? self : this, () => {
  const FENCE_LOW = 48;
  const FENCE_HIGH = 52;
  const JACKPOT_LOW = 45;
  const JACKPOT_HIGH = 55;
  const JACKPOT_MIN_PLAYERS = 4; // for the head-count way to a jackpot
  const LONE_WOLF_MAJORITY = 3; // the lone wolf has to be up against at least this many
  const POINTS = { jackpot: 800, majority: 400, loneWolf: 300, fenceTax: 100 };

  const sideOf = (x) => (x < FENCE_LOW ? 'no' : x > FENCE_HIGH ? 'yes' : 'fence');
  // A position from a player: a whole number 0-100.
  const clampPosition = (x) => (typeof x === 'number' && Number.isFinite(x) ? Math.max(0, Math.min(100, Math.round(x))) : null);

  /**
   * @param {Object<string, number>} positions player id -> 0-100 (only players who placed a marker)
   * @returns {{ mean: number|null, sides: {no: string[], fence: string[], yes: string[]}, outcome: 'jackpot'|'majority'|'none'|'empty',
   *   winningSide: 'no'|'yes'|null, loneWolf: string|null, points: Object<string, number>, taxed: string[] }}
   */
  function scoreRound(positions) {
    const ids = Object.keys(positions);
    const sides = { no: [], fence: [], yes: [] };
    const points = {};
    ids.forEach((id) => { sides[sideOf(positions[id])].push(id); points[id] = 0; });
    if (!ids.length) return { mean: null, sides, outcome: 'empty', winningSide: null, loneWolf: null, points, taxed: [] };
    const mean = ids.reduce((sum, id) => sum + positions[id], 0) / ids.length;
    const taxed = sides.fence.slice();
    const nNo = sides.no.length;
    const nYes = sides.yes.length;
    const byMean = mean >= JACKPOT_LOW && mean <= JACKPOT_HIGH;
    const byCount = ids.length >= JACKPOT_MIN_PLAYERS && Math.abs(nNo - nYes) <= 1;
    // A split needs someone off the fence: a room of fence-sitters (or one player) can't hit the jackpot.
    if ((byMean || byCount) && nNo + nYes > 0) {
      [...sides.no, ...sides.yes].forEach((id) => { points[id] += POINTS.jackpot; });
      return { mean, sides, outcome: 'jackpot', winningSide: null, loneWolf: null, points, taxed };
    }
    if (nNo === nYes) return { mean, sides, outcome: 'none', winningSide: null, loneWolf: null, points, taxed };
    const winningSide = nNo > nYes ? 'no' : 'yes';
    const losers = winningSide === 'no' ? sides.yes : sides.no;
    sides[winningSide].forEach((id) => { points[id] += POINTS.majority; });
    let loneWolf = null;
    if (losers.length === 1 && sides[winningSide].length >= LONE_WOLF_MAJORITY) {
      loneWolf = losers[0];
      points[loneWolf] += POINTS.loneWolf;
    }
    return { mean, sides, outcome: 'majority', winningSide, loneWolf, points, taxed };
  }

  // ---------- "Split the room" mode ----------
  const SPLIT_MAX = 1000; // a perfect split

  /**
   * Scores a written dilemma: only its author scores, for how evenly the voters split between NO and YES.
   * Fence votes don't count either way. A perfect split (equal sides, or one apart with an odd number of voters)
   * is worth 1000; a unanimous room is worth 0; in between, by how close it came. One lone voter is worth 500.
   * @param {Object<string, number>} positions voter id -> 0-100 (the author isn't in it)
   * @returns {{ mean: number|null, sides: {no: string[], fence: string[], yes: string[]}, outcome: 'perfect'|'split'|'unanimous'|'fence'|'empty', points: number }}
   */
  function scoreSplit(positions) {
    const ids = Object.keys(positions);
    const sides = { no: [], fence: [], yes: [] };
    ids.forEach((id) => sides[sideOf(positions[id])].push(id));
    if (!ids.length) return { mean: null, sides, outcome: 'empty', points: 0 };
    const mean = ids.reduce((sum, id) => sum + positions[id], 0) / ids.length;
    const nNo = sides.no.length;
    const nYes = sides.yes.length;
    const voters = nNo + nYes;
    if (!voters) return { mean, sides, outcome: 'fence', points: 0 };
    if (voters === 1) return { mean, sides, outcome: 'split', points: SPLIT_MAX / 2 };
    const diff = Math.abs(nNo - nYes);
    const best = voters % 2; // the closest split possible
    const points = Math.round(SPLIT_MAX * (1 - (diff - best) / (voters - best)));
    const outcome = diff <= best ? 'perfect' : !nNo || !nYes ? 'unanimous' : 'split';
    return { mean, sides, outcome, points };
  }

  return {
    scoreRound, scoreSplit, SPLIT_MAX, sideOf, clampPosition, POINTS,
    FENCE_LOW, FENCE_HIGH, JACKPOT_LOW, JACKPOT_HIGH, JACKPOT_MIN_PLAYERS, LONE_WOLF_MAJORITY,
  };
});
