// Pickymates sound: every effect is synthesised with the Web Audio API, plus the recordings: the host's voiceovers
// (intro, round outcomes, winners) and the podium golf clap. One mute toggle, remembered on this device.
(function (root) {
  const MUTE_KEY = 'pickymates-muted';
  let ac = null;
  let out = null;
  let muted = false;
  try { muted = localStorage.getItem(MUTE_KEY) === '1'; } catch { /* private mode */ }

  function ctx() {
    if (!ac) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      ac = new Ctx({ latencyHint: 'interactive' });
      const comp = ac.createDynamicsCompressor();
      comp.threshold.value = -10;
      comp.ratio.value = 4;
      comp.connect(ac.destination);
      out = ac.createGain();
      out.gain.value = muted ? 0 : 0.8;
      out.connect(comp);
    }
    if (ac.state === 'suspended') ac.resume().catch(() => {});
    return ac;
  }
  // Browsers only allow sound after a tap or key press.
  ['pointerdown', 'keydown'].forEach((ev) => window.addEventListener(ev, () => { if (!ac || ac.state !== 'running') ctx(); }, true));
  const ready = () => !muted && ac && ac.state === 'running';

  function env(t, peak, attack, decay, dest = out) {
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    g.connect(dest);
    return g;
  }
  function tone(t, type, f0, f1, dur, peak, attack = 0.005) {
    const o = ac.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    o.connect(env(t, peak, attack, dur));
    o.start(t);
    o.stop(t + attack + dur + 0.05);
    return o;
  }
  let noiseBuf = null;
  function noise(t, dur, type, freq, peak, q = 1) {
    if (!noiseBuf) {
      noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    const src = ac.createBufferSource();
    src.buffer = noiseBuf;
    const f = ac.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    src.connect(f).connect(env(t, peak, 0.002, dur));
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.05);
  }

  const sfx = {
    hover() { tone(ac.currentTime, 'sine', 1900, 1600, 0.035, 0.05, 0.002); },
    click() {
      const t = ac.currentTime;
      tone(t, 'triangle', 520, 880, 0.07, 0.18, 0.002);
      noise(t, 0.02, 'highpass', 3000, 0.06, 0.7);
    },
    // Countdown: a short 800 Hz blip; the last three (3-2-1) step up in pitch.
    tick(n) {
      const t = ac.currentTime;
      const f = n && n <= 3 ? 800 * 2 ** ((4 - n) * 2 / 12) : 800;
      tone(t, 'sine', f, f, 0.06, n && n <= 3 ? 0.22 : 0.12, 0.002);
    },
    // The prompt arrives: a quick rising whoop.
    whoop() { tone(ac.currentTime, 'sine', 420, 1500, 0.32, 0.14, 0.02); },
    // Your marker moves: a tiny tick (rate-limited by the caller).
    nudge() { tone(ac.currentTime, 'triangle', 1200, 1100, 0.025, 0.05, 0.001); },
    // Camera shutter: a filtered noise burst and a crisp mechanical click.
    shutter() {
      const t = ac.currentTime;
      noise(t, 0.09, 'bandpass', 2400, 0.4, 0.9);
      tone(t, 'square', 2200, 1400, 0.012, 0.12, 0.001);
      tone(t + 0.07, 'square', 1800, 1200, 0.012, 0.1, 0.001);
      noise(t + 0.07, 0.03, 'highpass', 5000, 0.18, 0.7);
    },
    // A face lands on the scale: a plop that boings up.
    plop(i = 0) {
      const t = ac.currentTime;
      const base = 220 * 2 ** ((i % 5) / 12);
      tone(t, 'sine', base * 2, base, 0.09, 0.22, 0.003);
      tone(t + 0.06, 'triangle', base, base * 1.8, 0.14, 0.12, 0.004);
    },
    // The room average slides in.
    slide() { tone(ac.currentTime, 'sine', 300, 900, 0.45, 0.08, 0.05); },
    // Majority: a bright two-note chime.
    majority() {
      const t = ac.currentTime;
      [659.25, 987.77].forEach((f, i) => tone(t + i * 0.1, 'triangle', f, f, 0.35, 0.16, 0.01));
    },
    // 50/50 Split Jackpot: an upbeat major arpeggio, up and sparkling.
    jackpot() {
      const t = ac.currentTime;
      [523.25, 659.25, 783.99, 1046.5, 1318.5, 1568].forEach((f, i) => tone(t + i * 0.07, 'triangle', f, f, 0.3, 0.14, 0.006));
      [2093, 2637, 3136].forEach((f, i) => tone(t + 0.45 + i * 0.06, 'sine', f, f, 0.5, 0.06, 0.01));
    },
    // Lone Wolf: a record scratch, then a sad trombone pitch-drop.
    loneWolf() {
      const t = ac.currentTime;
      noise(t, 0.18, 'bandpass', 1200, 0.35, 3);
      tone(t, 'sawtooth', 900, 250, 0.16, 0.08, 0.005);
      [[392, 370], [370, 349], [349, 330], [330, 233]].forEach(([a, b], i) => {
        const at = t + 0.35 + i * 0.38;
        const o = tone(at, 'sawtooth', a, b, i === 3 ? 0.9 : 0.32, 0.09, 0.03);
        if (i === 3) {
          const lfo = ac.createOscillator();
          const depth = ac.createGain();
          lfo.frequency.value = 6;
          depth.gain.value = 8;
          lfo.connect(depth).connect(o.frequency);
          lfo.start(at + 0.2);
          lfo.stop(at + 1);
        }
      });
    },
    // Nobody picked a side: a slow, sad trombone "wah wah wah waaah".
    loser() {
      const t = ac.currentTime;
      [[311, 294], [294, 277], [277, 262], [262, 196]].forEach(([a, b], i) => {
        const at = t + i * 0.5;
        const long = i === 3;
        const o = tone(at, 'sawtooth', a, b, long ? 1.3 : 0.42, 0.1, 0.04);
        const f = ac.createBiquadFilter();
        f.type = 'lowpass';
        f.frequency.value = 1400;
        o.disconnect();
        o.connect(f).connect(env(at, 0.1, 0.04, long ? 1.3 : 0.42));
        if (long) {
          const lfo = ac.createOscillator();
          const depth = ac.createGain();
          lfo.frequency.value = 5.5;
          depth.gain.value = 7;
          lfo.connect(depth).connect(o.frequency);
          lfo.start(at + 0.25);
          lfo.stop(at + 1.4);
        }
      });
    },
    // Dead-Centre Tax: a low comedic bonk.
    bonk() {
      const t = ac.currentTime;
      tone(t, 'sine', 180, 60, 0.28, 0.5, 0.002);
      noise(t, 0.05, 'lowpass', 600, 0.3, 1);
    },
    // Points pop up over a face.
    points() { tone(ac.currentTime, 'sine', 880, 1320, 0.08, 0.1, 0.003); },
  };

  // Recorded sounds (sound/*.mp3).
  const samples = {};
  const loading = {};
  function load(name) {
    const a = ctx();
    if (!a) return Promise.resolve(null);
    if (!loading[name]) {
      loading[name] = fetch(`sound/${name}.mp3`)
        .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(r.status))))
        .then((ab) => new Promise((res, rej) => a.decodeAudioData(ab, res, rej)))
        .then((b) => { samples[name] = b; return b; })
        .catch(() => { delete loading[name]; return null; });
    }
    return loading[name];
  }
  let playing = [];
  let podiumToken = 0;
  const WINNER_VO_DELAY = 2.2;

  const Audio = {
    get muted() { return muted; },
    setMuted(on) {
      muted = !!on;
      try { localStorage.setItem(MUTE_KEY, muted ? '1' : '0'); } catch { /* private mode */ }
      if (out && ac) out.gain.setTargetAtTime(muted ? 0 : 0.8, ac.currentTime, 0.02);
      if (muted && root.speechSynthesis) root.speechSynthesis.cancel();
    },
    play(name, ...args) {
      if (!ready() || !sfx[name]) return;
      try { sfx[name](...args); } catch (err) { console.warn('Sound failed', name, err); }
    },
    preload(names = []) { ['golf-clap', 'intro-vo', 'intro-divide-vo', ...names].forEach(load); },
    // A voiceover from `offset` seconds in (late joiners pick it up mid-way). Returns stop(); the sound toggle
    // mutes it like everything else.
    voice(name, offset = 0) {
      let src = null;
      let gain = null;
      let stopped = false;
      const asked = performance.now();
      load(name).then((buf) => {
        const a = ctx();
        // Still loading when it was due: pick it up where it should be by now, so it stays in time with the screen.
        offset += (performance.now() - asked) / 1000;
        if (stopped || !buf || !a || offset >= buf.duration - 0.3) return;
        src = a.createBufferSource();
        src.buffer = buf;
        gain = a.createGain();
        gain.gain.value = 1.1;
        src.connect(gain).connect(out);
        src.start(a.currentTime + 0.02, Math.max(0, offset));
      });
      return () => {
        stopped = true;
        if (!src || !ac) return;
        const n = ac.currentTime;
        gain.gain.setValueAtTime(gain.gain.value, n);
        gain.gain.linearRampToValueAtTime(0.0001, n + 0.25);
        try { src.stop(n + 0.3); } catch { /* already stopped */ }
      };
    },
    // The podium: the golf clap, then (when there's a real winner) the winner voiceover a couple of seconds in,
    // with the clap dipping under it. Waits for the files and wakes the audio up so the voiceover always plays.
    async podium(voName) {
      Audio.stopPodium();
      const token = podiumToken;
      const a = ctx();
      if (!a) return;
      if (a.state !== 'running') await a.resume().catch(() => {});
      const [clap, vo] = await Promise.all([load('golf-clap'), voName ? load(voName) : null]);
      if (token !== podiumToken || !ready()) return;
      const t = a.currentTime + 0.05;
      const clapGain = a.createGain();
      clapGain.connect(out);
      if (vo) {
        const v = t + WINNER_VO_DELAY;
        clapGain.gain.setValueAtTime(1, v - 0.2);
        clapGain.gain.linearRampToValueAtTime(0.25, v + 0.15);
      }
      const voGain = a.createGain();
      voGain.gain.value = 1.1;
      voGain.connect(out);
      [[clap, t, clapGain], [vo, t + WINNER_VO_DELAY, voGain]].forEach(([buf, at, dest]) => {
        if (!buf) return;
        const src = a.createBufferSource();
        src.buffer = buf;
        src.connect(dest);
        src.start(at);
        playing.push(src);
      });
    },
    stopPodium() {
      podiumToken += 1;
      playing.forEach((s) => { try { s.stop(); } catch { /* done */ } });
      playing = [];
    },
    wake: ctx,
  };

  root.PickymatesAudio = Audio;
})(window);
