(() => {
  const net = window.PickymatesNet.createNet();
  const Engine = window.PickymatesEngine;
  const Audio = window.PickymatesAudio;
  const Camera = window.PickymatesCamera;
  const Dilemmas = window.PickymatesDilemmas;
  const PARAMS = new URLSearchParams(location.search);
  const DEBUG = PARAMS.has('debug');
  // ?debug&lockin=N / &write=N shorten the lock-in / writing timers; ?debug&nointro skips the intro; ?debug&min=N
  // needs N players to start.
  const startOptions = (mode = 'pick') => {
    const o = { mode };
    if (DEBUG && PARAMS.has('write')) o.writeSeconds = Number(PARAMS.get('write')) || undefined;
    if (DEBUG && PARAMS.has('lockin')) o.lockinSeconds = Number(PARAMS.get('lockin')) || undefined;
    if (DEBUG && PARAMS.has('nointro')) o.intro = false;
    if (DEBUG && PARAMS.has('min')) o.minPlayers = Number(PARAMS.get('min')) || 1;
    return o;
  };
  const DEBUG_MIN = DEBUG && PARAMS.has('min') ? Number(PARAMS.get('min')) || 1 : null;
  const minPlayers = (mode) => DEBUG_MIN || (mode === 'split' ? Engine.SPLIT_MIN_PLAYERS : Engine.MIN_PLAYERS);

  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const reduceMotion = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const play = (name, ...args) => Audio.play(name, ...args);
  // Screen readers hear phase changes and results.
  function announce(text) {
    const live = $('live');
    live.textContent = '';
    setTimeout(() => { live.textContent = text; }, 60);
  }

  const state = {
    playerId: null,
    hostId: null,
    linkRoom: false, // entered via a link like /pickymates/mate: no room code UI
    lobby: { players: [], crowd: [], started: false },
    game: null, // { order, totals }
    phase: null, // the latest phase payload from the host
    over: null, // the latest results
    away: false, // pressed Home mid-game: still in the room, not watching
  };

  // ---------- The announcer (speechSynthesis): reads the statements ----------
  let voices = [];
  const loadVoices = () => { if (window.speechSynthesis) voices = window.speechSynthesis.getVoices() || []; };
  if (window.speechSynthesis) {
    loadVoices();
    window.speechSynthesis.addEventListener('voiceschanged', loadVoices);
  }
  const NOVELTY = /\b(albert|bad news|bahh|bells|boing|bubbles|cellos|good news|jester|organ|superstar|trinoids|whisper|wobble|zarvox|hysterical|grandma|grandpa|junior)\b/i;
  function announcerVoice() {
    if (!voices.length) loadVoices();
    const en = voices.filter((v) => /^en([-_]|$)/i.test(v.lang) && !NOVELTY.test(v.name));
    // The announcer: a British (English) male voice. First a high-quality British one (Edge's neural
    // "Online (Natural)" voices, Apple's downloadable Premium / Enhanced ones); then Daniel on Apple devices or the
    // closest match on Chrome / Windows / Android; then any British male, any male, then any British or English one.
    const HQ = /\b(natural|neural|premium|enhanced)\b/i;
    const FEMALE = /\b(female|martha|serena|kate|stephanie|sonia|libby|hazel|maisie|emma|bella|abbi|olivia|natasha|clara|amy|emily|samantha|karen|moira|tessa|aria|jenny|zira|susan|fiona|allison|ava|nicky|catherine|michelle|ana|zoe|joanna|kendra|kimberly|salli|google us english)\b/i;
    const MALE = /\b(male|daniel|arthur|ryan|thomas|george|oliver|alex|aaron|fred|guy|david|mark|christopher|eric|roger|andrew|brian|jamie|rishi|tom|evan|reed|ralph)\b/i;
    const male = en.filter((x) => MALE.test(x.name) && !FEMALE.test(x.name));
    const gb = (x) => /^en[-_]GB/i.test(x.lang);
    const hq = male.filter((x) => HQ.test(x.name));
    if (hq.find(gb)) return hq.find(gb);
    for (const name of ['Daniel', 'Google UK English Male', 'Microsoft Ryan', 'Microsoft Thomas', 'Microsoft George', 'Arthur', 'Oliver']) {
      const v = male.find((x) => x.name.includes(name) && gb(x));
      if (v) return v;
    }
    return male.find(gb) || hq[0] || male[0] || en.find(gb) || en[0] || null;
  }
  // Lines queue up; cancel() clears them. Only with sound effects on.
  function say(text, { rate = 1.05, pitch = 1, cancel = false } = {}) {
    const synth = window.speechSynthesis;
    if (!synth || Audio.muted || !text) return;
    if (cancel) synth.cancel();
    // Blanks ("___") are read out as "blank".
    const u = new SpeechSynthesisUtterance(text.replace(/_{2,}/g, ' blank '));
    const v = announcerVoice();
    if (v) {
      u.voice = v;
      u.lang = v.lang;
    }
    u.rate = rate;
    u.pitch = pitch;
    synth.speak(u);
  }
  const hush = () => { if (window.speechSynthesis) window.speechSynthesis.cancel(); };


  // ---------- Sound effects and voice on/off ----------
  function applySoundPrefs() {
    const on = !Audio.muted;
    const btn = $('sfx-toggle');
    btn.querySelector('.sfx-label').textContent = `SFX ${on ? 'on' : 'off'}`;
    btn.classList.toggle('off', !on);
    btn.title = `Sound effects and voice ${on ? 'on' : 'off'} (click to turn ${on ? 'off' : 'on'})`;
  }
  $('sfx-toggle').addEventListener('click', (e) => {
    Audio.setMuted(!Audio.muted);
    applySoundPrefs();
    if (e.detail) e.currentTarget.blur();
  });
  applySoundPrefs();

  // ---------- Camera: your live face while you pick, and the headshot at the buzzer ----------
  const CAM_KEY = 'pickymates-camera';
  let camWanted = true;
  try { camWanted = localStorage.getItem(CAM_KEY) !== 'off'; } catch { /* private mode */ }
  const CAM_TEXT = {
    off: 'Your camera snaps your reaction at the buzzer each round. Only that one photo is shared.',
    starting: 'Starting your camera...',
    live: "Looking good. At the buzzer, this face goes on the scale.",
    plain: "Looking good. At the buzzer, this face goes on the scale.",
    blocked: "Camera blocked, so you'll play as your avatar. Allow the camera in your browser's address bar to use your face.",
    none: "No camera found, so you'll play as your avatar.",
  };
  function renderCam() {
    const s = Camera.status;
    const shown = s === 'off' && !camWanted ? 'Camera off: you play as your avatar.' : CAM_TEXT[s] || '';
    $('cam-status').textContent = shown;
    $('cam-face').classList.toggle('live', Camera.on);
    $('cam-btn').hidden = s === 'starting';
    $('cam-btn').textContent = Camera.on ? 'Turn camera off' : s === 'blocked' || s === 'none' ? 'Try again' : 'Turn camera on';
    $('cam-btn').classList.toggle('ghost', Camera.on);
    $('cam-btn').classList.toggle('yellow', !Camera.on);
    const m = me();
    $('cam-face').style.setProperty('--pc', m ? m.color : '');
    const name = (m && m.name) || savedName() || 'Player';
    if ($('cam-fallback').dataset.name !== name) {
      $('cam-fallback').dataset.name = name;
      $('cam-fallback').innerHTML = avatarImg(name);
    }
    const t = $('cam-toggle');
    t.classList.toggle('off', !Camera.on);
    t.setAttribute('aria-pressed', String(Camera.on));
    t.title = `Camera ${Camera.on ? 'on' : 'off'} (click to turn ${Camera.on ? 'off' : 'on'})`;
  }
  async function startCamera() {
    camWanted = true;
    try { localStorage.setItem(CAM_KEY, 'on'); } catch { /* private mode */ }
    const p = Camera.start();
    renderCam();
    await p;
    renderCam();
  }
  function stopCamera() {
    camWanted = false;
    try { localStorage.setItem(CAM_KEY, 'off'); } catch { /* private mode */ }
    Camera.stop();
    renderCam();
  }
  $('cam-btn').addEventListener('click', () => (Camera.on ? stopCamera() : startCamera()));
  $('cam-toggle').addEventListener('click', (e) => {
    if (Camera.on) stopCamera();
    else startCamera();
    if (e.detail) e.currentTarget.blur();
  });
  // The lobby preview runs while the lobby is on screen.
  // The lobby preview runs while the lobby is on screen: in the mugshot box and in your own player tile.
  (function previewLoop() {
    requestAnimationFrame(previewLoop);
    // The mugshot preview lives in the name pop-up.
    if ($('name-overlay').classList.contains('show')) Camera.drawPreview($('lobby-cam'));
    if ($('room-view').style.display !== 'block' || $('lobby-card').style.display === 'none') return;
    const slot = document.querySelector('#slots .slot.you .avatar');
    if (!slot) return;
    let cam = slot.querySelector('canvas.slot-cam');
    if (Camera.on && !cam) {
      cam = document.createElement('canvas');
      cam.className = 'slot-cam';
      cam.width = cam.height = 96;
      cam.setAttribute('aria-hidden', 'true');
      slot.append(cam);
    } else if (!Camera.on && cam) {
      cam.remove();
      cam = null;
    }
    slot.classList.toggle('live', !!cam);
    if (cam) Camera.drawPreview(cam);
  })();
  // If this site already has camera permission, start it straight away in the lobby (no button press needed).
  let camAutoTried = false;
  function autoStartCamera() {
    if (camAutoTried || !camWanted || Camera.on) return;
    camAutoTried = true;
    if (!navigator.permissions || !navigator.permissions.query) return;
    navigator.permissions.query({ name: 'camera' }).then((r) => { if (r.state === 'granted') startCamera(); }).catch(() => {});
  }

  // ---------- Avatars ----------
  // DiceBear's "Initial Face" (CC0, https://www.dicebear.com/styles/initial-face/), seeded by name so everyone
  // sees the same face, in a disc of the player's colour.
  const avatarUrl = (name) => `https://api.dicebear.com/10.x/initial-face/svg?seed=${encodeURIComponent(name || 'Player')}`;
  const avatarImg = (name, cls = '', color = '') => `<img class="av ${cls}" src="${avatarUrl(name)}" alt="" draggable="false" decoding="async"${color ? ` style="--pc:${color}"` : ''}>`;
  function replay(el, cls) {
    if (!el) return;
    el.classList.remove(cls);
    void el.offsetWidth;
    el.classList.add(cls);
  }

  // ---------- Lobby ----------

  function showError(msg) { $('error-msg').textContent = msg || ''; }
  const isHost = () => state.playerId && state.playerId === state.hostId;
  const everyone = () => [...state.lobby.players, ...state.lobby.crowd];
  const me = () => everyone().find((m) => m.id === state.playerId);
  const nameOf = (m) => (m && m.id === state.playerId ? 'You' : (m && m.name) || 'Someone');
  const PREVIEW = { id: 'preview', number: 1, name: 'You', color: Engine.PLAYER_COLORS[0] };

  function buildSlots() {
    $('slots').replaceChildren(...Array.from({ length: Engine.MAX_PLAYERS }, (_, i) => i + 1).map((n) => {
      const slot = document.createElement('div');
      slot.className = 'slot';
      slot.innerHTML = `<span class="slot-num">P${n}</span><span class="avatar" aria-hidden="true"></span><span class="slot-name"></span><span class="slot-tag"></span>`;
      return slot;
    }));
  }
  function slotTag(p, isYou) {
    if (!p || p === PREVIEW) return '';
    return [isYou && 'You', !state.linkRoom && p.id === state.hostId && 'Host'].filter(Boolean).join(' · ');
  }
  function renderSlots() {
    const players = state.playerId ? state.lobby.players : [PREVIEW];
    [...$('slots').children].forEach((slot, i) => {
      const p = players.find((pl) => pl.number === i + 1);
      const isYou = p && (p.id === state.playerId || p === PREVIEW);
      const key = p ? `${p.id}|${p.name}` : '';
      if (slot.dataset.key !== key) {
        slot.dataset.key = key;
        slot.classList.toggle('filled', !!p);
        slot.classList.toggle('you', !!isYou);
        slot.classList.toggle('editable', !!isYou && p !== PREVIEW);
        if (isYou && p !== PREVIEW) slot.title = 'Change your name or camera';
        else slot.removeAttribute('title');
        slot.style.setProperty('--pc', p ? p.color : '#ccc');
        slot.querySelector('.avatar').innerHTML = p ? avatarImg(p === PREVIEW ? savedName() || p.name : p.name) : '<span class="av av-empty"></span>';
        slot.querySelector('.slot-name').textContent = p ? p.name : 'Open seat';
      }
      slot.querySelector('.slot-tag').textContent = slotTag(p, isYou);
    });
    const crowd = state.lobby.crowd;
    $('crowd-line').hidden = !state.playerId || !crowd.length;
    $('crowd-line').innerHTML = `<b>Crowd: ${crowd.length}</b> `
      + crowd.map((m) => `<span class="chip${m.id === state.playerId ? ' you' : ''}">${esc(m.name)}${m.id === state.playerId ? ' (you)' : ''}</span>`).join('');
  }

  function applyLobby(payload) {
    state.hostId = payload.hostId;
    state.lobby = { players: payload.players || [], crowd: payload.crowd || [], started: !!payload.started };
    $('setup-view').style.display = 'none';
    $('room-view').style.display = 'block';
    $('room-code-txt').textContent = payload.roomCode;
    autoStartCamera();
    Audio.preload([...Object.values(OUTCOME_VOS).flat(), ...Array.from({ length: Engine.WINNER_VOS }, (_, i) => `winner-0${i + 1}`), 'tie-01']);
    renderCam();
    $('lobby-card').classList.toggle('link-room', state.linkRoom);
    renderSlots();
    const count = state.lobby.players.length;
    const host = everyone().find((m) => m.id === state.hostId);
    const need = (mode) => Math.max(0, minPlayers(mode) - count);
    const note = (mode, blurb) => (need(mode) ? `Needs ${need(mode)} more player${need(mode) === 1 ? '' : 's'}` : blurb);
    $('start-pick-note').textContent = note('pick', 'React hard yes or hard no to cheeky statements. 1 to 8 players.');
    $('start-split-note').textContent = note('split', 'Fill in the blanks and write your own dilemmas. 3 to 8 players.');
    $('start-btn').disabled = need('pick') > 0;
    $('start-split-btn').disabled = need('split') > 0;
    $('start-btn').closest('.modes').hidden = !(isHost() && !state.lobby.started);
    $('rejoin-btn').style.display = state.lobby.started && state.away ? 'block' : 'none';
    let wait = '';
    if (state.lobby.started) wait = state.away ? 'A game is on right now.' : '';
    else if (!isHost()) wait = `Waiting for ${host ? host.name : 'the host'} to start...`;
    if (!state.lobby.started && me() && me().role === 'crowd') wait = `You're in the crowd: you'll watch every reveal. ${wait}`;
    $('wait-msg').textContent = wait;
    $('room-code-txt').classList.toggle('long', payload.roomCode.length > 6);
    $('share-link').value = shareLink(payload.roomCode);
    history.replaceState(null, '', `${basePath()}?room=${encodeURIComponent(payload.roomCode.toLowerCase())}`);
    if (state.game) renderChips();
    updateResultsButtons();
  }

  function showLobby() {
    clearGameScreens();
    hush();
    $('game-view').style.display = 'none';
    $('lobby-card').style.display = 'block';
    document.body.classList.remove('in-game');
  }
  function enterGame() {
    $('lobby-card').style.display = 'none';
    $('game-view').style.display = 'flex';
    document.body.classList.add('in-game');
  }
  // Directory the game is served from, e.g. "/pickymates/" on GitHub Pages or "/" locally.
  const basePath = () => location.pathname.replace(/[^/]*$/, '');
  const shareLink = (roomCode) => `${location.origin}${basePath()}${roomCode.toLowerCase()}`;

  function resetToSetup() {
    history.replaceState(null, '', basePath());
    state.linkRoom = false;
    $('lobby-card').classList.remove('link-room');
    state.playerId = null;
    state.hostId = null;
    state.lobby = { players: [], crowd: [], started: false };
    state.game = null;
    state.phase = null;
    state.away = false;
    renderSlots();
    $('room-view').style.display = 'none';
    $('setup-view').style.display = 'block';
    showLobby();
  }
  function setConnecting(connecting) {
    if (connecting) showError('');
    $('connecting-hint').textContent = 'Connecting...';
    $('connecting-hint').style.display = connecting ? 'block' : 'none';
  }
  function handleJoinResponse(res) {
    setConnecting(false);
    if (!res.ok) {
      if (state.linkRoom || $('room-view').style.display === 'block') resetToSetup();
      return showError(res.error);
    }
    showError('');
    state.playerId = res.playerId;
    applyLobby(res);
  }

  // ---------- Your name ----------
  // Everyone picks their name in a pop-up when creating, joining or opening a room link (filled in with the
  // last one used on this device).
  const NAME_KEY = 'pickymates-name';
  function savedName() {
    try { return Engine.sanitizeName(localStorage.getItem(NAME_KEY) || ''); } catch { return ''; }
  }
  function saveName(name) {
    const clean = Engine.sanitizeName(name);
    try { localStorage.setItem(NAME_KEY, clean); } catch { /* private mode */ }
    net.setName(clean);
    return clean;
  }
  net.setName(savedName());
  let afterName = null;
  function withName(then, editing = false) {
    afterName = then;
    $('name-kicker').textContent = editing ? 'Edit your mugshot' : 'Welcome to Pickymates';
    $('name-submit').textContent = editing ? 'Save' : "Let's go";
    $('name-modal-input').value = editing && me() ? me().name : savedName();
    $('name-overlay').classList.add('show');
    renderCam();
    autoStartCamera();
    setTimeout(() => { $('name-modal-input').focus(); $('name-modal-input').select(); }, 50);
  }
  function cancelName() {
    afterName = null;
    $('name-overlay').classList.remove('show');
  }
  $('name-overlay').addEventListener('click', (e) => { if (e.target === $('name-overlay')) cancelName(); });
  $('name-modal-input').addEventListener('keydown', (e) => { if (e.key === 'Escape') cancelName(); });
  $('name-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const name = Engine.sanitizeName($('name-modal-input').value);
    if (!name) return $('name-modal-input').focus();
    saveName(name);
    $('name-overlay').classList.remove('show');
    const then = afterName;
    afterName = null;
    if (then) then();
  });

  // Your own tile in the lobby: change your name or camera.
  $('slots').addEventListener('click', (e) => {
    const slot = e.target.closest('.slot.editable');
    if (!slot || !state.playerId) return;
    withName(() => {
      if (me() && me().name !== savedName()) net.emit('input', { type: 'rename', name: savedName() });
    }, true);
  });

  $('create-btn').addEventListener('click', () => withName(() => {
    setConnecting(true);
    net.emit('createRoom', handleJoinResponse);
  }));
  $('join-btn').addEventListener('click', () => {
    const code = $('room-input').value.trim().toUpperCase();
    if (!/^[A-Z]{4}$/.test(code)) return showError('Enter a 4-letter room code.');
    // Like a room link: join the room if someone's hosting it (including its backup slots), otherwise open it
    // and host it, so shared rooms like MATE always work.
    withName(() => {
      setConnecting(true);
      net.emit('enterRoom', code, handleJoinResponse);
    });
  });
  $('room-input').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('join-btn').click(); });

  // Menu sounds on the home screen, lobby and name prompt.
  const UI_TARGETS = '.btn';
  ['lobby-card', 'name-overlay'].forEach((id) => {
    const root = $(id);
    let hovered = null;
    root.addEventListener('pointerover', (e) => {
      const el = e.target.closest(UI_TARGETS);
      if (el === hovered) return;
      hovered = el;
      if (el && !el.disabled && e.pointerType === 'mouse') play('hover');
    });
    root.addEventListener('pointerleave', () => { hovered = null; });
    root.addEventListener('click', (e) => {
      const el = e.target.closest(UI_TARGETS);
      if (el && !el.disabled) play('click');
    });
  });

  let lastMode = 'pick';
  $('start-btn').addEventListener('click', () => {
    Audio.wake();
    net.emit('startGame', startOptions('pick'));
  });
  $('start-split-btn').addEventListener('click', () => {
    Audio.wake();
    net.emit('startGame', startOptions('split'));
  });
  $('again-btn').addEventListener('click', () => {
    Audio.wake();
    net.emit('startGame', startOptions(lastMode));
  });
  $('rejoin-btn').addEventListener('click', () => {
    Audio.wake();
    state.away = false;
    $('rejoin-btn').style.display = 'none';
    enterGame();
    renderChips();
    if (state.phase) applyPhase(state.phase, true);
    if (state.phase && state.phase.phase === 'results' && state.over) showResults(state.over);
  });
  $('leave-btn').addEventListener('click', () => {
    Audio.stopPodium();
    net.emit('leaveRoom');
    resetToSetup();
  });
  $('exit-btn').addEventListener('click', () => {
    Audio.stopPodium();
    state.over = null;
    showLobby();
    applyLobby({ ...state.lobby, hostId: state.hostId, roomCode: $('room-code-txt').textContent });
  });
  // Home: back to the lobby (still in the room; the show goes on until you press "Back to the show").
  $('game-home').addEventListener('click', () => {
    state.away = !!state.lobby.started;
    showLobby();
    $('rejoin-btn').style.display = state.away ? 'block' : 'none';
  });
  $('home-btn').addEventListener('click', () => {
    net.emit('leaveRoom');
    resetToSetup();
  });

  net.on('lobbyUpdate', (payload) => applyLobby(payload));
  net.on('disconnect', (reason) => {
    resetToSetup();
    showError(reason || 'Disconnected.');
  });
  net.on('status', (text) => {
    if ($('connecting-hint').style.display === 'block') $('connecting-hint').textContent = text;
    if ($('reconnect-hint').style.display === 'block') $('reconnect-hint').textContent = text;
  });
  net.on('reconnecting', (message) => {
    state.game = null;
    state.phase = null;
    state.away = false;
    showLobby();
    $('start-btn').closest('.modes').hidden = true;
    $('rejoin-btn').style.display = 'none';
    showError('');
    $('reconnect-hint').textContent = message;
    $('reconnect-hint').style.display = 'block';
  });
  net.on('rejoined', (res) => {
    $('reconnect-hint').style.display = 'none';
    handleJoinResponse(res);
  });

  $('copy-btn').addEventListener('click', async () => {
    const input = $('share-link');
    try {
      await navigator.clipboard.writeText(input.value);
    } catch {
      input.select();
      document.execCommand('copy');
    }
    $('copy-btn').textContent = 'Copied!';
    setTimeout(() => { $('copy-btn').textContent = 'Copy link'; }, 1500);
  });

  // Apps that embed the game pass their own session id as ?group=<id>; it's hashed into a 4-letter code.
  const GROUP_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  function groupRoom(id) {
    if (!id) return null;
    let h1 = 0xdeadbeef;
    let h2 = 0x41c6ce57;
    for (let i = 0; i < id.length; i++) {
      const ch = id.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    let hash = 4294967296 * (2097151 & h2) + (h1 >>> 0);
    let code = '';
    for (let i = 0; i < 4; i++) {
      code += GROUP_LETTERS[hash % GROUP_LETTERS.length];
      hash = Math.floor(hash / GROUP_LETTERS.length);
    }
    return code;
  }
  // Links like /pickymates/mate (or ?room=mate) open that room: join it if someone is hosting, otherwise host it.
  function enterRoomFromUrl() {
    const requested = PARAMS.get('room') || groupRoom(PARAMS.get('group'));
    if (!requested) return;
    if (!window.PickymatesNet.normaliseRoomName(requested)) {
      history.replaceState(null, '', basePath());
      return showError('Room names are 2-16 letters, numbers or dashes.');
    }
    state.linkRoom = true;
    $('lobby-card').classList.add('link-room');
    withName(() => {
      setConnecting(true);
      net.emit('enterRoom', requested, handleJoinResponse);
    });
  }


  // ---------- Game: phases from the host ----------

  net.on('gameStarted', (payload) => {
    Audio.stopPodium();
    state.away = false;
    state.over = null;
    state.game = { id: payload.game, mode: payload.mode || 'pick', order: payload.order, totals: payload.totals || [] };
    lastMode = state.game.mode;
    applyLobby(payload);
    $('reconnect-hint').style.display = 'none';
    enterGame();
    renderChips();
    // Players get their camera going for the first buzzer (unless they've turned it off).
    if (payload.order.includes(state.playerId) && camWanted && !Camera.on) startCamera();
    applyPhase(payload);
  });
  net.on('phase', (p) => {
    if (!state.game) return;
    applyPhase(p);
  });
  net.on('gameOver', (over) => {
    state.over = over;
    state.phase = { phase: 'results' };
    state.lobby.started = false;
    if (state.away) return;
    showResults(over);
  });

  function hideOverlays() {
    document.querySelectorAll('#game-view .overlay').forEach((o) => o.classList.remove('show'));
  }
  // Everything game-screen goes away (back to the lobby, or between screens).
  function clearGameScreens() {
    hideOverlays();
    hideIntro();
    hideStage();
  }

  function applyPhase(p, force = false) {
    state.phase = p;
    if (state.game && p.totals) state.game.totals = p.totals;
    if (state.away) return;
    renderChips();
    if (p.phase === 'results') {
      if (state.over) showResults(state.over);
      return;
    }
    if (p.phase === 'intro') {
      hideStage();
      hideOverlays();
      showIntro(p);
      return;
    }
    hideIntro();
    $('results-overlay').classList.remove('show');
    if (p.phase !== 'leaderboard') $('standings-overlay').classList.remove('show');
    showStage(p, force);
    if (p.phase === 'leaderboard') showStandings(p);
  }

  function renderChips() {
    const chips = $('chips');
    if (!state.game) return chips.replaceChildren();
    const totals = new Map((state.game.totals || []).map((t) => [t.id, t.total]));
    const players = state.lobby.players.filter((p) => totals.has(p.id) || (state.game.order || []).includes(p.id));
    chips.classList.toggle('many', players.length > 4);
    chips.replaceChildren(...players.map((p) => {
      const chip = document.createElement('div');
      chip.className = 'chip-p';
      chip.style.setProperty('--pc', p.color);
      chip.innerHTML = `${avatarImg(p.name, 'chip-av')}<span class="name">${esc(p.name)}${p.id === state.playerId ? ' (you)' : ''}</span><span class="score">${totals.get(p.id) || 0}</span>`;
      return chip;
    }));
    const crowd = state.lobby.crowd.length;
    if (crowd) {
      const chip = document.createElement('div');
      chip.className = 'chip-p crowd';
      chip.innerHTML = `<span class="dot">👥</span><span>Crowd: ${crowd}</span>`;
      chips.append(chip);
    }
  }

  // ---------- Intro: how to play ----------
  // Over the voiceover (sound/intro-vo.mp3): `at` is when each line appears (seconds in), on the pauses.
  const RULES = [
    [6.0, 'A statement pops up. Slide your face from HARD NO to HARD YES.'],
    [15.1, 'At the buzzer, your camera snaps your reaction.'],
    [20.4, 'Side with the majority: +400.'],
    [23.2, 'Split the room 50/50: +800 for everyone off the fence.'],
    [24.6, 'Stand alone against 3 or more: +300 for the Lone Wolf.'],
    [26.4, 'Sit on the fence (48 to 52) and lose 100. Pick a side!'],
  ];
  const RULES_CTA = [30.5, "Five rounds. Let's find out which side you sit on."];
  // Divide the room, over sound/intro-divide-vo.mp3 (21.7 s), each line on its pause:
  // "Hello, dears. This one's called Divide the Room. Fill in the blank to make a dilemma so finely balanced, the
  // room can't agree. A perfect fifty-fifty earns the lion's share of points. If everyone agrees, you get nothing... which,
  // incidentally, is also the prize for winning. Three rounds. Go on then."
  const SPLIT_RULES = [
    [4.4, 'Fill in the blank of your own dilemma. You get 40 seconds.'],
    [7.2, 'Everyone else slides their face from HARD NO to HARD YES.'],
    [9.8, 'Divide the room 50/50: you earn 1000.'],
    [13.8, 'Everyone agrees? You get nothing. Fence-sitters don\'t count.'],
  ];
  const SPLIT_RULES_CTA = [19.8, 'Three rounds. Go on then.'];
  const introFor = (mode) => (mode === 'split' ? { rules: SPLIT_RULES, cta: SPLIT_RULES_CTA, vo: 'intro-divide-vo', title: 'Divide the room' } : { rules: RULES, cta: RULES_CTA, vo: 'intro-vo', title: 'Pick a side' });
  let introKey = null;
  let stopIntroVo = null;
  function showIntro(p) {
    $('intro-skip').hidden = !isHost();
    $('intro-overlay').classList.add('show');
    const key = `${state.game && state.game.id}:${p.phaseEndsAt}`;
    if (introKey === key) return;
    introKey = key;
    const started = p.phaseEndsAt - p.phaseMs;
    const elapsed = Math.max(0, (net.hostNow() - started) / 1000);
    const total = Math.max(0.1, p.phaseMs / 1000);
    const def = introFor(p.mode);
    $('intro-kicker').textContent = 'How To Play';
    $('intro-rules').innerHTML = def.rules.map(([at, text]) => `<li style="animation-delay:${Math.max(0, at - elapsed).toFixed(2)}s">${esc(text)}</li>`).join('');
    $('intro-cta').textContent = def.cta[1];
    $('intro-cta').style.animationDelay = `${Math.max(0, def.cta[0] - elapsed).toFixed(2)}s`;
    const bar = $('intro-progress');
    bar.style.transition = 'none';
    bar.style.width = `${Math.min(100, (elapsed / total) * 100)}%`;
    void bar.offsetWidth;
    bar.style.transition = `width ${Math.max(0, total - elapsed).toFixed(2)}s linear`;
    bar.style.width = '100%';
    announce(`How to play. ${def.rules.map((r) => r[1]).join(' ')}`);
    hush();
    if (stopIntroVo) stopIntroVo();
    stopIntroVo = Audio.voice(def.vo, elapsed);
  }
  function hideIntro() {
    $('intro-overlay').classList.remove('show');
    introKey = null;
    if (stopIntroVo) stopIntroVo();
    stopIntroVo = null;
  }
  $('intro-skip').addEventListener('click', () => {
    $('intro-skip').disabled = true;
    net.emit('input', { type: 'skipIntro' });
    setTimeout(() => { $('intro-skip').disabled = false; }, 1500);
  });

  // ---------- A round: the statement and the scale ----------
  const PHASE_LABEL = { write: 'Write your dilemma!', prompt: 'Get ready...', lockin: 'Pick your side!', snap: 'Say cheese!', reveal: 'The reveal', leaderboard: 'Leaderboard' };
  const SIDE_WORD = { no: 'No', fence: 'On the fence', yes: 'Yes' };
  const STATEMENT_VOICE_DELAY_MS = 1300;
  const round = { key: null, num: 0, pos: null, sentPos: null, submitted: false, revealKey: null, timers: [], dragging: false };
  // A new key for each statement (and, in Divide the room, each round's writing and each dilemma).
  const roundKey = (p) => `${state.game ? state.game.id : 0}:${p.round}:${p.phase === 'write' ? 'w' : p.dilemma ? p.dilemma.index : ''}`;
  // Who's on the scale: every player, but not the author of the dilemma being voted on.
  const amPlaying = (p) => !!(p && (p.voters || p.players) && (p.voters || p.players).includes(state.playerId));
  const amWriter = (p) => !!(p && p.players && p.players.includes(state.playerId));
  const amAuthor = (p) => !!(p && p.dilemma && p.dilemma.author.id === state.playerId);
  const isLive = () => {
    const p = state.phase;
    return !!p && p.phase === 'lockin' && amPlaying(p) && !round.submitted && !state.away;
  };
  const memberById = (id) => state.lobby.players.find((m) => m.id === id) || everyone().find((m) => m.id === id);

  function clearRoundTimers() {
    round.timers.forEach(clearTimeout);
    round.timers = [];
  }
  function later(ms, fn) { round.timers.push(setTimeout(fn, ms)); }

  function hideStage() {
    $('stage').hidden = true;
    if (stopOutcomeVo) stopOutcomeVo();
    stopOutcomeVo = null;
    $('spotlight').classList.remove('show');
    clearRoundTimers();
    round.revealKey = null;
  }

  function newRound(p) {
    clearRoundTimers();
    round.key = roundKey(p);
    round.num = p.round;
    round.pos = null;
    round.sentPos = null;
    round.submitted = false;
    round.revealKey = null;
    round.lastSec = null;
    round.discussing = false;
    round.focused = false;
    $('write-input').value = '';
    $('faces').replaceChildren();
    $('lane').style.height = '';
    $('banner').hidden = true;
    $('avg').hidden = true;
    $('spotlight').classList.remove('show');
    round.written = '';
    round.done = false;
    renderStatement(p);
    replay($('statement'), 'pop');
    if (p.phase === 'prompt' || p.phase === 'lockin') {
      play('whoop');
      hush();
      const ask = p.dilemma ? Dilemmas.TEMPLATES[p.dilemma.template].ask : '';
      // A beat after the card lands, so everyone reads it before the announcer does.
      later(STATEMENT_VOICE_DELAY_MS, () => say(`${p.statement}${ask ? ` ${ask}` : ''}`, { cancel: true }));
    }
  }

  // The statement card: a statement, or (Divide the room) a dilemma with its blank filled in and highlighted.
  function renderStatement(p, typed) {
    const by = $('statement-by');
    const ask = $('statement-ask');
    by.hidden = true;
    ask.hidden = true;
    let template = null;
    let answer = '';
    if (p.phase === 'write') {
      const mine = p.write && p.write.templates[state.playerId];
      if (mine === undefined) {
        $('statement-text').textContent = 'The players are writing their dilemmas...';
        return;
      }
      template = Dilemmas.TEMPLATES[mine];
      answer = typed !== undefined ? typed : round.written;
      by.textContent = 'Your dilemma';
      by.style.removeProperty('--pc');
    } else if (p.dilemma) {
      template = Dilemmas.TEMPLATES[p.dilemma.template];
      answer = p.dilemma.answer;
      const a = p.dilemma.author;
      by.textContent = a.id === state.playerId ? 'Your dilemma' : `${a.name}'s dilemma`;
      by.style.setProperty('--pc', a.color);
    }
    if (!template) {
      $('statement-text').textContent = p.statement || '';
      return;
    }
    by.hidden = false;
    const [before, after] = template.text.split('___');
    $('statement-text').innerHTML = `${esc(before)}${answer ? `<mark>${esc(answer)}</mark>` : '<mark class="blank">______</mark>'}${esc(after)}`;
    if (template.ask) {
      ask.textContent = template.ask;
      ask.hidden = false;
    }
  }

  function showStage(p, force) {
    $('stage').hidden = false;
    // The leaderboard sits over the last reveal (in Divide the room it doesn't name a dilemma).
    if (p.phase !== 'leaderboard' && roundKey(p) !== round.key) newRound(p);
    $('stage-round').innerHTML = `Round <b>${p.round}</b> of ${p.rounds}${p.dilemma ? ` <span class="dilemma-count">· ${p.dilemma.index + 1}/${p.dilemma.count}</span>` : ''}`;
    $('scale-box').hidden = p.phase === 'write';
    // Dilemmas are a plain yes or no.
    $('end-no-word').textContent = p.mode === 'split' ? 'NO' : 'HARD NO';
    $('end-yes-word').textContent = p.mode === 'split' ? 'YES' : 'HARD YES';
    $('write-box').hidden = !(p.phase === 'write' && amWriter(p));
    const phaseChanged = $('stage').dataset.phase !== `${round.key}:${p.phase}`;
    $('stage').dataset.phase = `${round.key}:${p.phase}`;
    $('stage-phase').textContent = PHASE_LABEL[p.phase] || '';
    // The card shrinks at the reveal. Its text keeps the same line breaks: its width is locked in em first,
    // so it shrinks with the font.
    const compact = p.phase === 'reveal' || p.phase === 'leaderboard';
    const text = $('statement-text');
    if (compact && !$('stage').classList.contains('compact')) {
      const fs = parseFloat(getComputedStyle(text).fontSize) || 1;
      text.style.width = `${(text.offsetWidth / fs).toFixed(3)}em`;
    } else if (!compact) text.style.width = '';
    $('stage').classList.toggle('compact', compact);
    const picking = p.phase === 'prompt' || p.phase === 'lockin' || p.phase === 'snap';
    if (p.phase === 'write') {
      renderWrite(p);
      if (phaseChanged) announce(amWriter(p) ? `Round ${p.round}. Fill in the blank of your dilemma. You have ${Math.round(p.phaseMs / 1000)} seconds.` : 'The players are writing their dilemmas.');
    } else if (picking) {
      renderPicking(p);
      if (phaseChanged) {
        if (p.phase === 'prompt') announce(`${p.dilemma ? `${p.dilemma.author.name}'s dilemma` : `Round ${p.round} of ${p.rounds}`}. ${p.statement}`);
        if (p.phase === 'lockin') announce(amPlaying(p) ? 'Pick your side now. Use the arrow keys or tap the scale.' : 'The players are picking their sides.');
      }
      if (p.phase === 'snap') snapNow();
    } else if (p.phase === 'reveal' || p.phase === 'leaderboard') {
      if (round.revealKey !== round.key && p.result) {
        const elapsed = net.hostNow() - (p.phaseEndsAt - p.phaseMs);
        showReveal(p.result, p.phase === 'reveal' && !force && elapsed < 1500);
      }
    }
    updateScale();
    tickClock();
  }

  // The scale while players pick: your face (live camera, or your avatar) and who's placed.
  function renderPicking(p) {
    const playing = amPlaying(p);
    let mine = $('faces').querySelector('.token.mine');
    if (playing && (p.phase === 'lockin' || p.phase === 'snap') && state.phase === p && !mine) {
      mine = document.createElement('div');
      mine.className = 'token mine ghost';
      const m = me() || {};
      mine.style.setProperty('--pc', m.color || '#ffd23f');
      mine.style.setProperty('--x', 50);
      mine.innerHTML = `<span class="readout">Tap the scale</span><div class="face">${avatarImg(m.name || 'You')}<canvas width="160" height="160" aria-hidden="true"></canvas></div><span class="tag">You</span>`;
      $('faces').append(mine);
      startTokenPreview();
    }
    if (mine) mine.hidden = !playing || p.phase === 'prompt';
    const placed = new Set(p.placed || []);
    const ids = p.voters || p.players || [];
    $('placed').replaceChildren(...(p.phase === 'prompt' ? [] : ids.map((id) => {
      const m = memberById(id) || { name: 'Someone', color: '#888' };
      const chip = document.createElement('div');
      chip.className = `chip-p${placed.has(id) || (id === state.playerId && round.pos !== null) ? ' in' : ''}`;
      chip.style.setProperty('--pc', m.color);
      chip.innerHTML = `${avatarImg(m.name, 'chip-av')}<span class="name">${esc(id === state.playerId ? 'You' : m.name)}</span>`;
      return chip;
    })));
    renderHelp(p);
  }
  function renderHelp(p) {
    const playing = amPlaying(p);
    let help = '';
    if (amAuthor(p)) help = p.phase === 'prompt' ? '<b>Your dilemma is up!</b> Fingers crossed for a 50/50.' : 'It\'s your dilemma: sit back and watch the room split.';
    else if (p.phase === 'prompt') help = playing ? 'Hard no or hard yes? Get ready to pick a side...' : 'Get ready...';
    else if (!playing) help = 'You\'re watching: the players are picking their sides.';
    else if (round.submitted) help = round.pos === null ? 'Too slow! You sat this round out.' : '<b>Locked in!</b> Waiting for the reveal...';
    else if (round.pos === null) help = 'Drag or tap the scale to place your face. <b>Arrow keys</b> work too.';
    else if (sideOf(round.pos) === 'fence') help = '<b>You\'re on the fence!</b> Pick a side or lose 100.';
    else help = 'Keep sliding until the buzzer.';
    $('stage-help').innerHTML = help;
  }

  // ---------- Divide the room: writing ----------
  function renderWrite(p) {
    const writing = amWriter(p);
    const done = new Set((p.write && p.write.done) || []);
    round.done = done.has(state.playerId);
    const input = $('write-input');
    input.disabled = round.done;
    $('write-done').textContent = round.done ? 'Edit' : 'Done';
    $('write-idea').disabled = round.done;
    if (writing && !round.done && document.activeElement !== input && !round.focused) {
      round.focused = true;
      setTimeout(() => input.focus({ preventScroll: true }), 300);
    }
    renderStatement(p);
    $('placed').replaceChildren(...(p.players || []).map((id) => {
      const m = memberById(id) || { name: 'Someone', color: '#888' };
      const chip = document.createElement('div');
      chip.className = `chip-p${done.has(id) ? ' in' : ''}`;
      chip.style.setProperty('--pc', m.color);
      chip.innerHTML = `${avatarImg(m.name, 'chip-av')}<span class="name">${esc(id === state.playerId ? 'You' : m.name)}</span>`;
      return chip;
    }));
    $('stage-help').innerHTML = !writing ? 'The players are writing. Get ready to pick a side on each one.'
      : round.done ? '<b>Done!</b> Waiting for everyone else...'
        : 'Make it tempting, but not <i>too</i> tempting. You want the room to split 50/50.';
  }
  let answerTimer = null;
  function sendAnswer() {
    clearTimeout(answerTimer);
    const p = state.phase;
    if (!p || p.phase !== 'write') return;
    net.emit('input', { type: 'answer', round: p.round, text: round.written });
  }
  $('write-input').addEventListener('input', () => {
    round.written = $('write-input').value;
    if (state.phase && state.phase.phase === 'write') renderStatement(state.phase);
    clearTimeout(answerTimer);
    answerTimer = setTimeout(sendAnswer, 250);
  });
  $('write-input').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('write-done').click(); });
  $('write-idea').addEventListener('click', () => {
    const p = state.phase;
    const mine = p && p.write && p.write.templates[state.playerId];
    if (mine === undefined) return;
    const ideas = Dilemmas.TEMPLATES[mine].ideas.filter((i) => i !== round.written);
    round.written = ideas[Math.floor(Math.random() * ideas.length)];
    $('write-input').value = round.written;
    renderStatement(p);
    sendAnswer();
    $('write-input').focus();
  });
  $('write-done').addEventListener('click', () => {
    const p = state.phase;
    if (!p || p.phase !== 'write') return;
    clearTimeout(answerTimer);
    round.done = !round.done;
    net.emit('input', { type: 'done', round: p.round, text: round.written, done: round.done });
    // On the host, the last Done starts the dilemmas there and then: don't redraw the writing screen over them.
    if (state.phase !== p) return;
    renderWrite({ ...p, write: { ...p.write, done: round.done ? [...p.write.done, state.playerId] : p.write.done.filter((id) => id !== state.playerId) } });
    if (!round.done) $('write-input').focus();
  });

  // Your live face in your token while you pick.
  let previewOn = false;
  function startTokenPreview() {
    if (previewOn) return;
    previewOn = true;
    const step = () => {
      const mine = $('faces').querySelector('.token.mine');
      if (!mine || $('stage').hidden) { previewOn = false; return; }
      const face = mine.querySelector('.face');
      const live = !round.submitted && Camera.drawPreview(mine.querySelector('canvas'));
      if (!round.submitted) face.classList.toggle('cam', live);
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  function updateScale() {
    const live = isLive();
    const box = $('scale-box');
    box.classList.toggle('live', live);
    box.classList.toggle('off', !live && ['prompt', 'lockin', 'snap'].includes(state.phase && state.phase.phase));
    const s = $('scale');
    s.setAttribute('aria-disabled', String(!live));
    s.setAttribute('aria-valuenow', String(round.pos ?? 50));
    s.setAttribute('aria-valuetext', round.pos === null ? 'Not placed yet' : `${round.pos}: ${SIDE_WORD[sideOf(round.pos)]}`);
  }
  const sideOf = (x) => window.PickymatesScoring.sideOf(x);

  // Moving your face: from a drag, a tap or the keyboard.
  let sendTimer = null;
  let lastSend = 0;
  function setPos(x) {
    if (!isLive()) return;
    const clamped = Math.max(0, Math.min(100, Math.round(x)));
    const first = round.pos === null;
    const prev = round.pos;
    round.pos = clamped;
    const mine = $('faces').querySelector('.token.mine');
    if (mine) {
      mine.classList.remove('ghost');
      mine.style.setProperty('--x', clamped);
      const side = sideOf(clamped);
      const read = mine.querySelector('.readout');
      read.className = `readout ${side}`;
      read.textContent = side === 'fence' ? `${clamped} · FENCE!` : `${clamped} · ${side === 'yes' ? 'YES' : 'NO'}`;
    }
    if (prev === null || Math.floor(prev / 5) !== Math.floor(clamped / 5)) play('nudge');
    if (first) renderPicking(state.phase);
    else renderHelp(state.phase);
    updateScale();
    queueSend();
  }
  function queueSend() {
    const now = performance.now();
    clearTimeout(sendTimer);
    const send = () => {
      if (!isLive() || round.pos === round.sentPos) return;
      round.sentPos = round.pos;
      lastSend = performance.now();
      net.emit('input', { type: 'place', round: round.num, position: round.pos });
    };
    if (now - lastSend > 150) send();
    else sendTimer = setTimeout(send, 150 - (now - lastSend));
  }
  function posFromPointer(e) {
    const r = $('scale').getBoundingClientRect();
    return ((e.clientX - r.left) / r.width) * 100;
  }
  $('scale-box').addEventListener('pointerdown', (e) => {
    if (!isLive() || e.button > 0) return;
    e.preventDefault();
    round.dragging = true;
    $('scale-box').setPointerCapture(e.pointerId);
    const mine = $('faces').querySelector('.token.mine');
    if (mine) mine.classList.add('dragging');
    setPos(posFromPointer(e));
    $('scale').focus({ preventScroll: true });
  });
  $('scale-box').addEventListener('pointermove', (e) => {
    if (round.dragging) setPos(posFromPointer(e));
  });
  const endDrag = () => {
    if (!round.dragging) return;
    round.dragging = false;
    const mine = $('faces').querySelector('.token.mine');
    if (mine) mine.classList.remove('dragging');
  };
  $('scale-box').addEventListener('pointerup', endDrag);
  $('scale-box').addEventListener('pointercancel', endDrag);
  $('scale').addEventListener('keydown', (e) => {
    if (!isLive()) return;
    const from = round.pos ?? 50;
    const step = e.shiftKey ? 10 : 2;
    let to = null;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') to = from - step;
    else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') to = from + step;
    else if (e.key === 'PageDown') to = from - 10;
    else if (e.key === 'PageUp') to = from + 10;
    else if (e.key === 'Home') to = 0;
    else if (e.key === 'End') to = 100;
    if (to === null) return;
    e.preventDefault();
    setPos(to);
  });

  // The buzzer: snap your headshot and send your final spot (or sit the round out if you never placed).
  function snapNow() {
    const p = state.phase;
    if (!p || round.submitted || !amPlaying(p) || roundKey(p) !== round.key) return;
    round.submitted = true;
    endDrag();
    clearTimeout(sendTimer);
    let snapshot = null;
    const mine = $('faces').querySelector('.token.mine');
    if (round.pos !== null) {
      snapshot = Camera.on ? Camera.snap(220) : null;
      play('shutter');
      if (!reduceMotion()) replay($('flash'), 'go');
      if (mine) {
        if (snapshot) {
          const face = mine.querySelector('.face');
          face.classList.remove('cam');
          face.querySelector('canvas').remove();
          face.insertAdjacentHTML('beforeend', `<img src="${snapshot}" alt="">`);
        } else {
          mine.querySelector('.face').classList.remove('cam');
        }
        replay(mine, 'snapped');
      }
    } else if (mine) mine.hidden = true;
    net.emit('input', { type: 'submit', round: round.num, position: round.pos, snapshot });
    // On the host the submit can finish the round there and then (the reveal is already on screen): stop here.
    if (state.phase !== p) return;
    renderPicking(p);
    updateScale();
    announce(round.pos === null ? 'Time\'s up. You sat this round out.' : `Locked in at ${round.pos}.`);
  }

  // The clock: the lock-in countdown ticks, then the buzzer; the leaderboard counts down to the next round.
  function tickClock() {
    const p = state.phase;
    const clock = $('clock');
    if (!p || state.away || $('stage').hidden) { clock.textContent = ''; return; }
    const left = Math.max(0, p.phaseEndsAt - net.hostNow());
    const secs = Math.ceil(left / 1000);
    if (p.phase === 'write') {
      clock.textContent = String(secs);
      clock.classList.toggle('panic', secs <= 5);
      if (secs !== round.lastSec && secs >= 1 && secs <= 5 && left > 0) play('tick', secs);
      round.lastSec = secs;
    } else if (p.phase === 'lockin' || p.phase === 'prompt') {
      clock.textContent = String(secs);
      clock.classList.toggle('panic', p.phase === 'lockin' && secs <= 3);
      if (p.phase === 'lockin' && secs !== round.lastSec && secs >= 1 && secs <= 5 && left > 0) play('tick', secs);
      round.lastSec = p.phase === 'lockin' ? secs : null;
      if (p.phase === 'lockin' && left <= 0) snapNow();
    } else if (p.phase === 'reveal' && round.discussing) {
      // Players get "Continue 12" to move on early (the host at once; anyone else once everyone's pressed it).
      // The crowd just sees the countdown.
      const canContinue = amWriter(p);
      clock.textContent = canContinue ? '' : String(secs);
      clock.classList.remove('panic');
      $('next-secs').textContent = String(Math.max(1, secs));
      const ready = p.ready || [];
      const waiting = !isHost() && ready.includes(state.playerId);
      $('next-label').textContent = waiting ? `Ready ${ready.length}/${(p.players || []).length}` : 'Continue';
      $('next-btn').classList.toggle('waiting', waiting);
      $('next-btn').disabled = waiting;
    } else {
      clock.textContent = '';
      clock.classList.remove('panic');
    }
    $('next-btn').hidden = !(p.phase === 'reveal' && round.discussing && amWriter(p));
    if (p.phase === 'leaderboard' && $('standings-overlay').classList.contains('show')) {
      $('standings-next').textContent = p.round >= p.rounds ? 'Final results coming up...' : `Next round in ${Math.max(1, secs)}...`;
    }
  }
  setInterval(tickClock, 100);

  // ---------- The reveal: faces drop onto the scale, the average slides in, then the outcome and points ----------
  const BASE_SIZE = () => (window.matchMedia('(max-width: 640px)').matches ? 52 : 68);
  const htmlZoom = () => parseFloat(getComputedStyle(document.documentElement).zoom) || 1;
  // Faces within ±4 (or close enough to overlap on this screen) stack upwards so nobody's hidden; shrink them if
  // the stack would be too tall for the lane.
  function stackFaces(entries) {
    const z = htmlZoom();
    const trackW = $('scale').getBoundingClientRect().width / z || 800;
    $('lane').style.height = '';
    const laneH = $('lane').getBoundingClientRect().height / z || 230;
    const minSize = BASE_SIZE() * 0.68;
    let size = BASE_SIZE();
    let levels;
    for (;;) {
      const step = size * 1.18;
      const gap = Math.max(4, ((size + 6) / trackW) * 100);
      const placed = [];
      levels = entries.map((e) => {
        let lvl = 0;
        while (placed.some((o) => o.lvl === lvl && Math.abs(o.x - e.position) < gap)) lvl += 1;
        placed.push({ lvl, x: e.position });
        return lvl;
      });
      const top = Math.max(0, ...levels) * step + size + 26;
      if (top <= laneH || size <= minSize) {
        $('faces').style.setProperty('--size', `${size.toFixed(1)}px`);
        $('faces').style.setProperty('--step', `${step.toFixed(1)}px`);
        // A big pile on one spot: the lane grows rather than the faces getting tiny.
        if (top > laneH) $('lane').style.height = `${Math.ceil(top)}px`;
        return levels;
      }
      size = Math.max(minSize, size * 0.88);
    }
  }
  const faceHtml = (e) => (e.snapshot ? `<img src="${esc(e.snapshot)}" alt="">` : avatarImg(e.name));
  function badgeFor(e) {
    if (e.taxed) return { cls: 'tax', text: e.points ? `+${e.points} −100` : '−100' };
    return e.points ? { cls: '', text: `+${e.points}` } : { cls: 'zero', text: '+0' };
  }
  function outcomeText(r) {
    if (r.mode === 'split') {
      const who = r.author.id === state.playerId ? 'you' : r.author.name;
      const c = r.counts || { no: 0, yes: 0, fence: 0 };
      const tally = `${c.no} no, ${c.yes} yes${c.fence ? `, ${c.fence} on the fence` : ''}`;
      const pts = `+${r.authorPoints} for ${who}`;
      if (r.outcome === 'perfect') return { cls: 'jackpot', title: 'Perfect split!', sub: `${tally}. ${pts}!` };
      if (r.outcome === 'unanimous') return { cls: `majority-${c.yes ? 'yes' : 'no'}`, title: `Unanimous ${c.yes ? 'YES' : 'NO'}!`, sub: `${tally}. Nothing for ${who}.` };
      if (r.outcome === 'split') return { cls: 'none', title: 'Close, but no 50/50', sub: `${tally}. ${pts}.` };
      if (r.outcome === 'fence') return { cls: 'none', title: 'Everyone sat on the fence!', sub: `Nothing for ${who}.` };
      return { cls: 'empty', title: 'Nobody picked a side!', sub: `Nothing for ${who}.` };
    }
    const taxed = r.entries.filter((e) => e.taxed).length;
    const tax = taxed ? ` Fence sitters lose 100.` : '';
    if (r.outcome === 'jackpot') return { cls: 'jackpot', title: '50/50 Split Jackpot!', sub: `+800 for everyone off the fence.${tax}` };
    if (r.outcome === 'majority') {
      const yes = r.winningSide === 'yes';
      return { cls: `majority-${r.winningSide}`, title: `Majority says ${yes ? 'YES' : 'NO'}!`, sub: `+400 for the ${yes ? 'yes' : 'no'} side.${tax}` };
    }
    if (r.outcome === 'empty') return { cls: 'empty', title: 'Nobody picked a side!', sub: 'No faces, no points.' };
    const all = taxed && taxed === r.entries.length;
    return { cls: 'none', title: all ? 'Everyone sat on the fence!' : 'Dead heat!', sub: all ? 'Fence sitters lose 100.' : `No majority, no points.${tax}` };
  }

  // The host's voice on each reveal (sound/*.mp3). One line a round, the juiciest first.
  const OUTCOME_VOS = {
    allFence: ['all-on-the-fence-01'],
    loneWolf: ['lone-wolf-01'],
    jackpot: ['split-01', 'split-02'],
    fence: ['on-the-fence-01'],
    majority: ['majority-01', 'majority-02'],
  };
  // Which variant: alternates through the game. Counted from the reveals everyone sees, so the room hears the same line.
  const voCounts = { game: null };
  function pickVo(kind) {
    const gid = state.game ? state.game.id : 0;
    if (voCounts.game !== gid) { Object.keys(voCounts).forEach((k) => { if (k !== 'game') delete voCounts[k]; }); voCounts.game = gid; }
    const list = OUTCOME_VOS[kind];
    const n = voCounts[kind] || 0;
    voCounts[kind] = n + 1;
    return { kind, name: list[n % list.length] };
  }
  function outcomeVo(r) {
    if (r.mode === 'split') {
      const c = r.counts || {};
      const kind = r.outcome === 'perfect' ? 'jackpot' : r.outcome === 'fence' ? 'allFence' : c.fence ? 'fence' : r.outcome === 'unanimous' ? 'majority' : null;
      if (!kind) return null;
      return pickVo(kind);
    }
    const allFence = r.entries.length > 0 && r.entries.every((e) => e.taxed);
    const kind = allFence ? 'allFence' : r.loneWolf ? 'loneWolf' : r.outcome === 'jackpot' ? 'jackpot'
      : r.entries.some((e) => e.taxed) ? 'fence' : r.outcome === 'majority' ? 'majority' : null;
    if (!kind) return null;
    return pickVo(kind);
  }
  let stopOutcomeVo = null;
  function playOutcomeVo(name) {
    hush();
    if (stopOutcomeVo) stopOutcomeVo();
    stopOutcomeVo = Audio.voice(name);
  }

  function showReveal(r, animate) {
    clearRoundTimers();
    round.revealKey = round.key;
    const k = animate && !reduceMotion() ? 1 : 0;
    const sounds = animate;
    const entries = r.entries.slice().sort((a, b) => a.position - b.position);
    const levels = stackFaces(entries);
    $('placed').replaceChildren();
    $('banner').hidden = true;
    $('avg').hidden = true;
    const tokens = entries.map((e, i) => {
      const t = document.createElement('div');
      t.className = `token${k ? ' drop' : ''}`;
      t.style.setProperty('--pc', e.color);
      t.style.setProperty('--x', e.position);
      t.style.setProperty('--lvl', levels[i]);
      t.style.setProperty('--d', `${(0.2 + i * 0.15).toFixed(2)}s`);
      t.innerHTML = `<span class="pin" aria-hidden="true"></span><div class="face">${faceHtml(e)}</div><span class="tag">${esc(e.id === state.playerId ? 'You' : e.name)}</span>`;
      t.title = `${e.name}: ${e.position}`;
      return t;
    });
    $('faces').replaceChildren(...tokens);
    // Nobody on the scale: no room needed for faces, so the scale and the banner sit up under the statement.
    if (!entries.length) $('lane').style.height = '60px';
    if (sounds) entries.forEach((e, i) => later(k * (200 + i * 150 + 450), () => play('plop', i)));
    const landed = k * (200 + entries.length * 150 + 750 + 250);
    const sat = (r.sitOut || []).map((m) => (m.id === state.playerId ? 'You' : m.name));
    const satLine = sat.length ? `Sat out: ${esc(sat.join(', '))}` : '';
    $('stage-help').innerHTML = satLine;
    round.discussing = false;
    // The room average
    later(landed, () => {
      if (r.mean === null || r.mean === undefined) return;
      const avg = $('avg');
      avg.style.setProperty('--x', k ? 50 : r.mean);
      avg.hidden = false;
      $('avg-num').textContent = Math.round(r.mean);
      if (k) requestAnimationFrame(() => requestAnimationFrame(() => avg.style.setProperty('--x', r.mean)));
      if (sounds) play('slide');
    });
    // The outcome
    const out = outcomeText(r);
    // Solo: nobody to agree or disagree with, so no outcome line from the host.
    const solo = ((state.phase && state.phase.players) || []).length < 2;
    const vo = sounds && !solo ? outcomeVo(r) : null;
    // The lone wolf's line goes with the spotlight; the others with the banner.
    if (vo && vo.kind !== 'loneWolf') later(landed + k * 1100 + 350, () => playOutcomeVo(vo.name));
    later(landed + k * 1100, () => {
      const b = $('banner');
      b.className = `banner ${out.cls}`;
      b.innerHTML = `${esc(out.title)}<small>${esc(out.sub)}</small>`;
      b.hidden = false;
      if (k) replay(b, 'banner');
      const big = r.outcome === 'jackpot' || r.outcome === 'perfect';
      // Nobody picked a side (solo too): the sad trombone.
      if (sounds) play(big ? 'jackpot' : r.outcome === 'majority' || r.outcome === 'split' ? 'majority' : r.outcome === 'empty' ? 'loser' : 'bonk');
      const mine = r.mode === 'split' ? null : r.entries.find((e) => e.id === state.playerId);
      announce(`${out.title} ${out.sub}${r.mean !== null ? ` Room average ${Math.round(r.mean)}.` : ''}${mine ? ` You placed at ${mine.position} and ${mine.change >= 0 ? 'gained' : 'lost'} ${Math.abs(mine.change)}.` : ''}`);
    });
    // Points over each face (in Divide the room only the author scores, in the banner)
    if (r.mode !== 'split') later(landed + k * 1800, () => {
      tokens.forEach((t, i) => {
        const e = entries[i];
        const badge = badgeFor(e);
        t.insertAdjacentHTML('beforeend', `<span class="pts ${badge.cls}">${badge.text}</span>`);
        if (r.loneWolf === e.id) t.classList.add('wolf');
      });
      if (sounds && entries.length) {
        play('points');
        if (entries.some((e) => e.taxed) && r.outcome !== 'none') later(k * 250, () => play('bonk'));
      }
    });
    // The lone wolf spotlight
    const wolf = r.loneWolf && r.entries.find((e) => e.id === r.loneWolf);
    if (wolf && sounds) {
      later(landed + k * 2300, () => {
        if (vo && vo.kind === 'loneWolf') playOutcomeVo(vo.name);
        $('spot-face').style.setProperty('--pc', wolf.color);
        $('spot-face').innerHTML = faceHtml(wolf);
        $('spot-name').textContent = wolf.id === state.playerId ? 'You!' : wolf.name;
        $('spotlight').classList.add('show');
        play('loneWolf');
        announce(`Lone wolf: ${wolf.name} stands alone and earns 300.`);
        later(4600, () => $('spotlight').classList.remove('show'));
      });
    }
    // Then time to talk it over (after the outcome line, or the lone wolf's moment in the spotlight).
    later(landed + k * (wolf && sounds ? 6900 : 5200), () => {
      round.discussing = true;
      announce(amWriter(state.phase) ? 'Discussion time. Press Continue when you\'re ready to move on.' : 'Discussion time.');
      tickClock();
    });
  }
  $('next-btn').addEventListener('click', () => {
    if (isHost()) $('next-btn').hidden = true;
    net.emit('input', { type: 'next', round: round.num });
  });

  // ---------- Leaderboard ----------
  function showStandings(p) {
    const totals = (p.totals || []).slice().sort((a, b) => b.total - a.total || (a.number || 0) - (b.number || 0));
    const changes = p.changes ? new Map(Object.entries(p.changes)) : new Map(((p.result && p.result.entries) || []).map((e) => [e.id, e.change]));
    const key = `${round.key}:board`;
    $('standings-kicker').textContent = `After round ${p.round} of ${p.rounds}`;
    $('standings-title').textContent = p.round >= p.rounds ? 'Final scores' : 'Leaderboard';
    if ($('standings-overlay').dataset.key !== key) {
      $('standings-overlay').dataset.key = key;
      let place = 0;
      $('standings-table').replaceChildren(...totals.map((t, i) => {
        if (!i || t.total !== totals[i - 1].total) place = i + 1;
        const ch = changes.get(t.id);
        const row = document.createElement('div');
        row.className = `standing${place === 1 && t.total > 0 ? ' lead' : ''}`;
        row.style.animationDelay = `${i * 0.06}s`;
        const gain = ch === undefined ? { cls: 'none', text: 'sat out' } : ch > 0 ? { cls: '', text: `+${ch}` } : ch < 0 ? { cls: 'down', text: `−${-ch}` } : { cls: 'none', text: '+0' };
        row.innerHTML = `<span class="pl">${place}</span>${avatarImg(t.name, 'st-av', t.color)}<span class="nm">${esc(t.id === state.playerId ? `${t.name} (you)` : t.name)}</span><span class="gain ${gain.cls}">${gain.text}</span><span class="tot">${t.total}</span>`;
        return row;
      }));
      const lead = totals[0];
      announce(`Leaderboard. ${totals.map((t) => `${t.name} ${t.total}`).join(', ')}.`);
      if (lead) play('whoop');
    }
    $('standings-overlay').classList.add('show');
    tickClock();
  }

  // ---------- Results ----------
  function updateResultsButtons() {
    $('again-btn').style.display = isHost() ? 'block' : 'none';
    const host = everyone().find((m) => m.id === state.hostId);
    $('results-wait').textContent = isHost() ? '' : `${host ? host.name : 'The host'} can start another game.`;
  }
  function showResults({ standings, winnerIds }) {
    clearGameScreens();
    const winners = standings.filter((r) => winnerIds.includes(r.id));
    let title = standings.length === 1 ? 'Practice over. Invite some mates to split the room!' : 'Nobody scored... all fence, no fun!';
    if (winners.length === 1) title = winners[0].id === state.playerId ? 'You read the room best!' : `${winners[0].name} read the room best!`;
    else if (winners.length > 1) title = `It's a tie! ${winners.map((w) => nameOf(w)).join(' & ')} share the crown!`;
    $('results-title').textContent = title;
    const places = standings.map((r, i) => (i && r.total === standings[i - 1].total ? null : i + 1));
    for (let i = 1; i < places.length; i++) if (places[i] === null) places[i] = places[i - 1];
    const ranked = standings.map((r, i) => ({ ...r, place: places[i] }));
    const display = ranked.length >= 2 ? [ranked[1], ranked[0], ...ranked.slice(2)] : ranked;
    const HEIGHTS = { 1: 150, 2: 112, 3: 84, 4: 62 };
    $('podium').classList.toggle('many', display.length > 4);
    $('podium').replaceChildren(...display.map((r, i) => {
      const step = document.createElement('div');
      step.className = 'step';
      step.style.setProperty('--pc', r.color);
      step.style.animationDelay = `${0.15 * (display.length - i)}s`;
      step.innerHTML = `<span class="avatar">${avatarImg(r.name, r.place === 1 ? 'hello' : '')}</span><span class="who">${esc(nameOf(r))}</span>`
        + `<div class="block" style="height:${HEIGHTS[r.place] || 60}px"><span class="place">${r.place}</span><span class="avg">${r.total}</span></div>`;
      return step;
    }));
    updateResultsButtons();
    $('results-overlay').classList.add('show');
    if (winners.length) confetti();
    // The golf clap always; the winner voiceover (picked by the host) only for a real winner among 2 or more players.
    const vo = state.over && state.over.winnerVo;
    // A draw at the top gets its own line ("It's a tie? How anticlimactic...").
    const winnerVo = winners.length > 1 ? 'tie-01' : `winner-0${Math.min(Engine.WINNER_VOS, Math.max(1, vo || 1))}`;
    Audio.podium(winners.length && standings.length > 1 ? winnerVo : null);
    announce(`${title} ${standings.map((r) => `${r.name} ${r.total}`).join(', ')}.`);
  }

  function confetti(emoji) {
    const box = $('confetti');
    if (reduceMotion()) return;
    const colours = ['#f2efe8', '#f2c230', '#9a958c', '#e5484d', '#46c97f'];
    for (let i = 0; i < (emoji ? 60 : 140); i++) {
      const c = document.createElement('div');
      c.className = emoji ? 'confetto emoji' : 'confetto';
      c.style.left = `${Math.random() * 100}%`;
      if (emoji) c.textContent = emoji[i % emoji.length];
      else c.style.background = colours[i % colours.length];
      c.style.setProperty('--dx', `${(Math.random() - 0.5) * 300}px`);
      c.style.setProperty('--rot', `${Math.random() * 1440 - 720}deg`);
      c.style.animationDuration = `${2.4 + Math.random() * 2.2}s`;
      c.style.animationDelay = `${Math.random() * 0.8}s`;
      if (!emoji && Math.random() < 0.4) { c.style.width = '8px'; c.style.height = '8px'; c.style.borderRadius = '50%'; }
      box.append(c);
    }
    setTimeout(() => box.replaceChildren(), 5600);
  }

  if (DEBUG) {
    window.__pickymatesDebug = { state, net, round, Audio, Camera, setPos, snapNow };
    $('debug-info').hidden = false;
    setInterval(() => { $('debug-info').textContent = `${state.playerId || '-'} ${state.phase ? state.phase.phase : '-'} r${round.num} pos ${round.pos}`; }, 500);
  }

  buildSlots();
  renderSlots();
  enterRoomFromUrl();
})();

