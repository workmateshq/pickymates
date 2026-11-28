// Authoritative Pickymates room logic: a "Hard no to Hard yes" party game.
//
// Each round: a polarising statement (PROMPT), then everyone drags their face along a 0-100 scale
// (LOCK IN). At the buzzer every client snaps a webcam headshot and sends its final position (SNAP, a short
// grace window), then everyone's faces land on the scale with the room average and the outcome (REVEAL),
// then the running totals (LEADERBOARD). 5 rounds, then the podium. Scoring is in scoring.js.
// Like Decimates, a room can play with 1 to 8 players; anyone after that (or arriving mid-game) watches.
//
// Runs in the host's browser (window.PickymatesEngine) and in Node for tests (require). It knows nothing
// about networking: the caller supplies broadcast(event, data) and send(playerId, event, data). Every
// deadline is on the host's clock (now()).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./statements.js'), require('./scoring.js'));
  else root.PickymatesEngine = factory(root.PickymatesStatements, root.PickymatesScoring);
})(typeof self !== 'undefined' ? self : this, (Statements, Scoring) => {
  const TICK_RATE = 10; // phase checks per second
  const MAX_PLAYERS = 8;
  const MIN_PLAYERS = 1;
  const ROUNDS = 5;
  const PROMPT_MS = 5000; // the statement on its own
  const LOCKIN_MS = 10000; // place your face on the scale; the buzzer snaps your headshot
  const SNAP_GRACE_MS = 1500; // after the buzzer: waiting for everyone's position and headshot
  const REVEAL_MS = 20000; // faces land, the average, the outcome and the points, then time to argue about it (the host can move on)
  const LEADERBOARD_MS = 5000; // running totals before the next round
  const WINNER_VOS = 5; // sound/winner-01..05.mp3, one a game in turn (the host picks, so everyone hears the same)
  const INTRO_MS = 35000; // how to play, over the 34 s voiceover (the host can skip it)
  const MAX_SNAPSHOT_CHARS = 120000; // a headshot's data: URL (a 160x160 WebP is ~10-25k)
  const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; // no I/O to avoid confusion with 1/0
  const PLAYER_COLORS = ['#E8432E', '#2E7DD7', '#F5B400', '#3BA55C', '#9B59D0', '#EE7A1F', '#E64E9B', '#1FA9A0'];
  const NAME_MAX = 16; // characters in a player's name

  const CONTROL_CHARS = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g;
  const cleanText = (text, max) => {
    if (typeof text !== 'string') return '';
    const clean = text.replace(CONTROL_CHARS, ' ').replace(/\s+/g, ' ').trim();
    return Array.from(clean).slice(0, max).join('').trim();
  };
  // A name as typed: no control characters, spaces collapsed, at most NAME_MAX characters.
  const sanitizeName = (name) => cleanText(name, NAME_MAX);
  // A headshot from a player: a small image data: URL, or nothing.
  const sanitizeSnapshot = (s) => (typeof s === 'string' && s.length <= MAX_SNAPSHOT_CHARS && /^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(s) ? s : null);

  const randInt = (n, random = Math.random) => Math.floor(random() * n);

  function generateRoomCode(isTaken = () => false) {
    for (let attempt = 0; attempt < 1000; attempt++) {
      let code = '';
      for (let i = 0; i < 4; i++) code += ROOM_CODE_ALPHABET[randInt(ROOM_CODE_ALPHABET.length)];
      if (!isTaken(code)) return code;
    }
    throw new Error('Unable to allocate a unique room code');
  }

  // Most points across the game; everyone tied on a top score above 0 wins.
  function standingsOf(totals) {
    const standings = totals.slice().sort((a, b) => b.total - a.total || a.number - b.number);
    const top = standings.length ? standings[0].total : 0;
    const winnerIds = top > 0 ? standings.filter((r) => r.total === top).map((r) => r.id) : [];
    return { standings, winnerIds };
  }

  class GameRoom {
    /**
     * @param {string} code room code
     * @param {object} hooks broadcast(event, data), send(playerId, event, data), optional
     *   setInterval/clearInterval, random (the deck), now() (the host clock, ms), maxPlayers, introMs
     */
    constructor(code, hooks) {
      this.code = code;
      this.broadcast = hooks.broadcast;
      this.send = hooks.send;
      this.setInterval = hooks.setInterval || ((fn, ms) => setInterval(fn, ms));
      this.clearInterval = hooks.clearInterval || ((id) => clearInterval(id));
      this.random = hooks.random || Math.random;
      this.now = hooks.now || (() => Date.now());
      this.introMs = hooks.introMs; // the intro's length (tests use 0 to skip it); default INTRO_MS
      this.maxPlayers = Math.min(MAX_PLAYERS, hooks.maxPlayers || MAX_PLAYERS);
      this.hostId = null;
      this.members = new Map(); // id -> { id, role: 'player'|'crowd', number, name, color, seq }
      this.seq = 0;
      this.started = false;
      this.loop = null;
      this.game = 0; // games played in this room
      this.phase = null; // 'intro' | 'prompt' | 'lockin' | 'snap' | 'reveal' | 'leaderboard' | 'results' | null
      this.phaseEndsAt = 0;
      this.phaseMs = 0;
      this.order = []; // player ids in this game, P1 first
      this.round = 0;
      this.deck = [];
      this.statement = null; // index into STATEMENTS
      this.positions = new Map(); // this round: id -> 0-100 (latest)
      this.snapshots = new Map(); // this round: id -> data: URL (or null: no camera)
      this.submitted = new Set(); // this round: sent their final position (and headshot) at the buzzer
      this.result = null; // this round's reveal
      this.totals = new Map(); // id -> { id, name, number, color, total }
      this.lockinMs = LOCKIN_MS;
    }

    get size() {
      return this.members.size;
    }

    // Players (with a P1-P8 slot), by number.
    get players() {
      return [...this.members.values()].filter((m) => m.role === 'player').sort((a, b) => a.number - b.number);
    }

    get crowd() {
      return [...this.members.values()].filter((m) => m.role === 'crowd').sort((a, b) => a.seq - b.seq);
    }

    // Everyone picks their own name; a clash gets a number ("Zak 2"), and no name becomes "Player".
    pickName(preferredName) {
      const used = new Set([...this.members.values()].map((m) => m.name.toLowerCase()));
      const base = sanitizeName(preferredName) || 'Player';
      if (!used.has(base.toLowerCase())) return base;
      for (let n = 2; ; n++) {
        const name = `${Array.from(base).slice(0, NAME_MAX - String(n).length - 1).join('').trim()} ${n}`;
        if (!used.has(name.toLowerCase())) return name;
      }
    }

    // Adds a member without messaging anyone; call announceJoin() after acknowledging the joiner.
    // Before a game the first 8 get player slots; everyone else (and anyone arriving mid-game) joins the crowd.
    join(id, preferredName) {
      if (this.members.has(id)) return { ok: false, error: 'Already in this room.' };
      const players = this.players;
      const member = { id, name: this.pickName(preferredName), seq: ++this.seq };
      if (!this.started && players.length < this.maxPlayers) {
        const taken = new Set(players.map((p) => p.number));
        let number = 1;
        while (taken.has(number)) number++;
        Object.assign(member, { role: 'player', number, color: PLAYER_COLORS[number - 1] });
      } else {
        Object.assign(member, { role: 'crowd', number: null, color: '#8a8a8a' });
      }
      this.members.set(id, member);
      if (!this.hostId) this.hostId = id;
      return { ok: true, payload: { playerId: id, ...this.lobbyPayload() } };
    }

    announceJoin(id) {
      this.broadcastLobby();
      if (this.started) this.send(id, 'gameStarted', this.gamePayload());
    }

    leave(id) {
      if (!this.members.get(id)) return;
      this.members.delete(id);
      if (this.members.size === 0) {
        this.destroy();
        return;
      }
      if (this.hostId === id) this.hostId = this.nextHostId();
      if (!this.started) this.fillSlots();
      else this.afterLeave();
      this.broadcastLobby();
    }

    // Someone left mid-game: drop them from the rest of the game (their score stays on the board).
    afterLeave() {
      this.order = this.order.filter((id) => this.members.has(id));
      if (!this.order.length) return this.endGame();
      if (this.phase === 'snap' && this.allSnapped()) return this.reveal();
      this.broadcastPhase();
    }

    // Between games, free player slots go to whoever's waited longest in the crowd.
    fillSlots() {
      for (let number = 1; number <= this.maxPlayers; number++) {
        if (this.players.some((p) => p.number === number)) continue;
        const promoted = this.crowd[0];
        if (!promoted) return;
        Object.assign(promoted, { role: 'player', number, color: PLAYER_COLORS[number - 1] });
      }
    }

    // Who takes over hosting: players in slot order, then the crowd in the order they arrived.
    nextHostId() {
      const next = this.players[0] || this.crowd[0];
      return next ? next.id : null;
    }

    // The host starts (or restarts) the game.
    // options.lockinSeconds: a shorter lock-in for testing; options.intro === false skips the intro;
    // options.minPlayers: more players needed (testing).
    start(requesterId, options = {}) {
      if (this.started || requesterId !== this.hostId) return false;
      const min = Number.isFinite(options.minPlayers) ? Math.max(1, options.minPlayers) : MIN_PLAYERS;
      if (this.players.length < min) return false;
      this.game += 1;
      this.started = true;
      this.order = this.players.map((p) => p.id);
      this.round = 0;
      this.deck = Statements.shuffledIndexes(Statements.STATEMENTS.length, this.random);
      this.totals = new Map(this.players.map((m) => [m.id, { id: m.id, name: m.name, number: m.number, color: m.color, total: 0 }]));
      this.result = null;
      const secs = Number.isFinite(options.lockinSeconds) ? Math.max(3, Math.min(30, options.lockinSeconds)) : LOCKIN_MS / 1000;
      this.lockinMs = secs * 1000;
      const introMs = options.intro === false ? 0 : (this.introMs ?? INTRO_MS);
      if (introMs > 0) this.setPhase('intro', introMs, false);
      else this.beginRound(false);
      this.broadcast('gameStarted', this.gamePayload());
      this.stopLoop();
      this.loop = this.setInterval(() => this.gameTick(), 1000 / TICK_RATE);
      return true;
    }

    /**
     * Input from anyone in the room:
     *   { type: 'skipIntro' } the host skips the intro.
     *   { type: 'next', round } the host ends the reveal's discussion early.
     *   { type: 'place', round, position } a player's marker so far (0-100), during the lock-in.
     *   { type: 'submit', round, position, snapshot } at the buzzer: the final position (or none) and a headshot
     *     data: URL (or null: no camera).
     */
    input(id, msg) {
      if (!msg || typeof msg !== 'object' || !this.started) return false;
      if (msg.type === 'skipIntro') return this.skipIntro(id);
      if (msg.type === 'next') return this.next(id, msg);
      if (msg.type === 'place') return this.place(id, msg);
      if (msg.type === 'submit') return this.submit(id, msg);
      return false;
    }

    next(id, msg) {
      if (this.phase !== 'reveal' || id !== this.hostId) return false;
      if (msg.round !== undefined && msg.round !== this.round) return false;
      this.setPhase('leaderboard', LEADERBOARD_MS);
      return true;
    }

    skipIntro(id) {
      if (this.phase !== 'intro' || id !== this.hostId) return false;
      this.beginRound();
      return true;
    }

    destroy() {
      this.stopLoop();
      this.started = false;
      this.phase = null;
    }

    setPhase(phase, ms, announce = true) {
      this.phase = phase;
      this.phaseMs = ms;
      this.phaseEndsAt = this.now() + ms;
      if (announce) this.broadcastPhase();
    }

    // ---------- A round ----------

    drawStatement() {
      if (!this.deck.length) this.deck = Statements.shuffledIndexes(Statements.STATEMENTS.length, this.random);
      return this.deck.shift();
    }

    beginRound(announce = true) {
      this.order = this.order.filter((id) => this.members.has(id));
      if (!this.order.length) return this.endGame();
      this.round += 1;
      this.statement = this.drawStatement();
      this.positions = new Map();
      this.snapshots = new Map();
      this.submitted = new Set();
      this.result = null;
      this.setPhase('prompt', PROMPT_MS, announce);
    }

    isPlaying(id) {
      return this.order.includes(id) && this.members.has(id);
    }

    place(id, msg) {
      if (!this.isPlaying(id) || (this.phase !== 'lockin' && this.phase !== 'snap') || this.submitted.has(id)) return false;
      if (msg.round !== undefined && msg.round !== this.round) return false;
      const x = Scoring.clampPosition(msg.position);
      if (x === null) return false;
      const first = !this.positions.has(id);
      this.positions.set(id, x);
      if (first) this.broadcastPhase(); // "3 of 5 placed"
      return true;
    }

    submit(id, msg) {
      if (!this.isPlaying(id) || (this.phase !== 'lockin' && this.phase !== 'snap') || this.submitted.has(id)) return false;
      if (msg.round !== undefined && msg.round !== this.round) return false;
      const x = Scoring.clampPosition(msg.position);
      if (x !== null) this.positions.set(id, x);
      this.snapshots.set(id, sanitizeSnapshot(msg.snapshot));
      this.submitted.add(id);
      if (this.phase === 'snap' && this.allSnapped()) this.reveal();
      return true;
    }

    allSnapped() {
      return this.order.every((id) => !this.members.has(id) || this.submitted.has(id));
    }

    // Faces on the scale: score the round, apply the points and the fence tax to the running totals.
    reveal() {
      const placed = {};
      this.order.forEach((id) => { if (this.positions.has(id)) placed[id] = this.positions.get(id); });
      const s = Scoring.scoreRound(placed);
      const entries = Object.keys(placed).map((id) => {
        const t = this.totals.get(id);
        const taxed = s.taxed.includes(id);
        const before = t ? t.total : 0;
        const after = Math.max(0, before + s.points[id] - (taxed ? Scoring.POINTS.fenceTax : 0));
        if (t) t.total = after;
        return {
          ...this.memberInfo(id), position: placed[id], side: Scoring.sideOf(placed[id]),
          points: s.points[id], taxed, change: after - before, snapshot: this.snapshots.get(id) || null,
        };
      });
      this.result = {
        round: this.round, mean: s.mean, outcome: s.outcome, winningSide: s.winningSide, loneWolf: s.loneWolf, entries,
        sitOut: this.order.filter((id) => !(id in placed)).map((id) => this.memberInfo(id)),
      };
      this.setPhase('reveal', REVEAL_MS);
    }

    gameTick() {
      if (!this.started) return;
      if (this.now() < this.phaseEndsAt) return;
      if (this.phase === 'intro') this.beginRound();
      else if (this.phase === 'prompt') this.setPhase('lockin', this.lockinMs);
      else if (this.phase === 'lockin') {
        // The buzzer: clients snap and submit now; wait a moment for them.
        if (this.allSnapped()) this.reveal();
        else this.setPhase('snap', SNAP_GRACE_MS);
      } else if (this.phase === 'snap') this.reveal();
      else if (this.phase === 'reveal') this.setPhase('leaderboard', LEADERBOARD_MS);
      else if (this.phase === 'leaderboard') {
        if (this.round >= ROUNDS) this.endGame();
        else this.beginRound();
      }
    }

    endGame() {
      this.stopLoop();
      this.started = false;
      this.phase = 'results';
      this.fillSlots();
      this.broadcast('gameOver', { game: this.game, winnerVo: ((this.game - 1) % WINNER_VOS) + 1, ...standingsOf([...this.totals.values()]) });
      this.broadcastLobby();
    }

    stopLoop() {
      if (this.loop !== null) this.clearInterval(this.loop);
      this.loop = null;
    }

    // ---------- Payloads ----------

    serializeMember(m) {
      return { id: m.id, role: m.role, number: m.number, name: m.name, color: m.color };
    }

    memberInfo(id) {
      const m = this.members.get(id) || this.totals.get(id);
      return m ? { id, name: m.name, color: m.color, number: m.number } : { id, name: 'Gone', color: '#8a8a8a', number: null };
    }

    phasePayload() {
      const p = {
        phase: this.phase, round: this.round, rounds: ROUNDS, now: this.now(), phaseEndsAt: this.phaseEndsAt, phaseMs: this.phaseMs,
        totals: [...this.totals.values()].map((t) => ({ ...t })), players: this.order.slice(),
      };
      if (this.statement !== null && this.phase !== 'intro') p.statement = Statements.STATEMENTS[this.statement];
      if (this.phase === 'lockin' || this.phase === 'snap') p.placed = [...this.positions.keys()];
      // Headshots travel once, with the reveal; the leaderboard doesn't need them.
      if (this.result && this.phase === 'reveal') p.result = this.result;
      if (this.result && this.phase === 'leaderboard') p.result = { ...this.result, entries: this.result.entries.map((e) => ({ ...e, snapshot: null })) };
      return p;
    }

    broadcastPhase() {
      this.broadcast('phase', this.phasePayload());
    }

    lobbyPayload() {
      return {
        roomCode: this.code,
        hostId: this.hostId,
        started: this.started,
        players: this.players.map((m) => this.serializeMember(m)),
        crowd: this.crowd.map((m) => this.serializeMember(m)),
      };
    }

    gamePayload() {
      return { game: this.game, order: this.order.slice(), ...this.phasePayload(), ...this.lobbyPayload() };
    }

    broadcastLobby() {
      this.broadcast('lobbyUpdate', this.lobbyPayload());
    }
  }

  return {
    GameRoom,
    generateRoomCode,
    standingsOf,
    sanitizeName,
    sanitizeSnapshot,
    TICK_RATE,
    MAX_PLAYERS,
    MIN_PLAYERS,
    ROUNDS,
    PROMPT_MS,
    LOCKIN_MS,
    SNAP_GRACE_MS,
    REVEAL_MS,
    LEADERBOARD_MS,
    INTRO_MS,
    WINNER_VOS,
    MAX_SNAPSHOT_CHARS,
    PLAYER_COLORS,
    NAME_MAX,
  };
});
