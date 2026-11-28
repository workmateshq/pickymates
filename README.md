# Pickymates

A fast "this or that" party game for 1 to 8 players (plus a crowd that watches). Each round has a polarising statement. Slide your face from **HARD NO** to **HARD YES**, and at the buzzer your camera snaps your reaction. Then everyone's faces drop onto the same scale.

Play it at **https://workmateshq.github.io/pickymates/**, or jump straight into a shared room at **https://workmateshq.github.io/pickymates/mate**.

## How to play

1. **Create a room** and share the link or the 4-letter code. Anyone after the first 8 joins the crowd and watches.
2. **Turn your camera on** in the lobby (optional). Without it, you play as your avatar.
3. **Play 5 rounds.** Each round runs through four phases:

| Phase | Time | What happens |
| --- | --- | --- |
| **Prompt** | 5 s | The statement appears and the announcer reads it. |
| **Lock in** | 10 s | Drag or tap the scale (or use the keys) to place your face. Your live camera shows in your token. The last 5 seconds tick down. |
| **Snap** | buzzer | Your camera takes one headshot, and your final spot is sent with it. No face on the scale by the buzzer means you sit the round out. |
| **Reveal** | 20 s | Faces drop onto the scale 150 ms apart. Faces within ±4 of each other stack up on pins. The room average slides in, then the outcome banner and the points. Then it's discussion time ("Why did you pick that?") with a countdown, and the host can press **Next** to move on early. |
| **Leaderboard** | 5 s | Running totals, then the next round. |

After round 5 comes the podium, with a golf clap and (for a real winner among 2 or more players) a sarcastic winner voiceover from the host.

### Keyboard

The scale is an ARIA slider. Use **← / →** (or ↓ / ↑) to move ±2, **Shift + arrows** (or Page Up / Down) to move ±10, and **Home / End** to jump to 0 / 100. Phase changes and results are read out to screen readers through a polite live region.

## Scoring: split the room

Each position *x* is from 0 to 100. *x̄* is the room average.

- **Sides**: NO is *x* < 48. The **FENCE** is 48 to 52. YES is *x* > 52.
- **Dead-centre tax (−100)**: anyone on the fence loses 100 from their running total (never below 0).
- **50/50 Split Jackpot (+800)** goes to everyone off the fence. It triggers when 45 ≤ *x̄* ≤ 55, or, with 4 or more players, when the NO and YES head counts are within 1 of each other. Someone has to be off the fence. A jackpot replaces the majority points.
- **Majority (+400)**: otherwise, everyone on the bigger side scores. Equal sides score nothing.
- **Lone Wolf (+300 and a spotlight)**: when there's no jackpot, the only player on the losing side against 3 or more on the winning side scores this bonus and gets their mugshot full-screen.

The rules live in one pure, deterministic module, [`public/js/scoring.js`](public/js/scoring.js) (`scoreRound(positions)`).

## Statements

[`public/js/statements.js`](public/js/statements.js) has 211 workplace-safe statements, each built to split the room. 172 are originals. The other 39 are the Workmates "Would you rather" icebreakers, rewritten as statements. Each game deals them from a shuffled deck, so there are no repeats until the deck runs out.

## How it works

There is no game server. Pickymates is peer-to-peer, so it runs on any static host, including GitHub Pages.

- **The host's browser runs the room** ([`public/js/engine.js`](public/js/engine.js), a `GameRoom`). It runs the phase loop (10 ticks a second against host deadlines), deals the statements, scores each round and keeps the totals. Positions stay secret until the reveal.
- **Players only send inputs**:
  - `place {round, position}`: draft spots during the lock-in.
  - `submit {round, position, snapshot}`: once, at the buzzer.
  - `skipIntro` and `next {round}` (end the reveal's discussion early): the host only.
- **Safety**: the host clamps positions to whole numbers from 0 to 100. It only accepts `data:image/webp|jpeg|png` headshots up to 120 KB.
- **Headshots** ([`public/js/camera.js`](public/js/camera.js), from Photomates):
  - `getUserMedia` is kept on while you play.
  - MediaPipe's face detector centres your head. The selfie segmenter cuts you out of the background, so your face sits on your colour.
  - At the buzzer, a 220×220 WebP is captured. Safari gets PNG, falling back to JPEG.
  - The camera never streams. Each round, only that one image is sent, with your answer, and the host passes them all on once, with the reveal.
  - If the camera is blocked or missing, or nobody's in frame at the buzzer, you play as your avatar.
- **Connections**: players connect over WebRTC with [PeerJS](https://peerjs.com/) ([`public/js/net.js`](public/js/net.js)). PeerJS's JSON channel caps a message at about 16 KB, so `net.js` splits bigger messages into chunks and reassembles them. For networks that can't connect directly, add a TURN relay in [`public/js/config.js`](public/js/config.js).
- **Audio** ([`public/js/audio.js`](public/js/audio.js)): every sound effect is synthesised with the Web Audio API.
  - Countdown ticks: an 800 Hz blip, stepping up in pitch for 3-2-1.
  - The camera shutter: a filtered noise burst and a mechanical click.
  - Each face landing: a plop and boing.
  - The Jackpot: a major arpeggio.
  - The Lone Wolf: a record scratch and a sad trombone.
  - The fence tax: a bonk.
  - The recordings, in `public/sound/`, are the host's voiceovers and the podium golf clap:
    - `intro-vo.mp3` (31 s) plays over the 32-second intro. The rules pop up on its pauses, late joiners hear it from the right point, and skipping stops it.
    - One reveal line a round, the juiciest that applies: `all-on-the-fence-01` (everyone on the fence), then `lone-wolf-01` (with the spotlight), `split-01` (the jackpot), `on-the-fence-01` (someone was taxed) and `majority-01`/`-02`. Variants go by round number, so the whole room hears the same line.
    - At the podium the golf clap plays, then 2.2 s later `winner-01`..`05` (one a game in turn, picked by the host) while the clap dips under it. Solo games get the clap only.
  - The announcer is a British male `speechSynthesis` voice that reads each statement.
  - One mute toggle covers sound and voice, and it's remembered on your device.

### Files

```
public/
  index.html        markup only
  404.html          GitHub Pages fallback: turns /pickymates/<room> links into ?room=<room>
  css/              base.css, lobby.css, scale.css, overlays.css (loaded in that order)
  js/               config.js, statements.js, scoring.js, engine.js, net.js, camera.js, audio.js, client.js
  sound/            the host's voiceovers (intro, reveal lines, winners) and golf-clap.mp3
test/               node --test suite for the scoring and the engine
```

The deploy stamps `?v=__BUILD__` on every CSS and JS link in `index.html` with the commit, so players get fresh files straight after a deploy.

## Run locally

```
npm install
npm start
```

Open http://localhost:3000 (the camera works on `localhost`), create a room in one window, then join from another window or device. You still need an internet connection to reach the PeerJS service and the MediaPipe models.

## Test

```
npm test
```

The tests cover:

- **Scoring**: the fence tax, the jackpot (by average and by head count), the majority, the lone wolf and ties.
- **The game flow**: the phase timings, placing and submitting, the buzzer grace period, sitting a round out, running totals that never go below 0, leavers, and the intro and skipping it.

**Debug URL options** (the host's URL decides):

| Option | What it does |
| --- | --- |
| `?debug&lockin=6` | 6-second lock-in (3–30) |
| `&nointro` | Skip the intro |
| `&min=3` | Require at least that many players to start |

With `?debug`, `window.__pickymatesDebug` exposes `setPos(x)` and `snapNow()` for scripted test players.

## Deploy

Every push to `main` runs the tests and publishes the `public/` folder to GitHub Pages ([`.github/workflows/pages.yml`](.github/workflows/pages.yml)). The build and deploy jobs are separate.

## Credits

- **Avatars**: [“Initial Face”](https://www.dicebear.com/styles/initial-face/) by [DiceBear](https://www.dicebear.com), licensed under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). Each player's face is seeded by their name, so everyone in the room sees the same one.
- **Face framing and background removal**: [MediaPipe Tasks Vision](https://developers.google.com/mediapipe) (Apache 2.0), loaded from jsDelivr.
- **Fonts**: [Archivo](https://fonts.google.com/specimen/Archivo) and [Bungee](https://fonts.google.com/specimen/Bungee), from Google Fonts under the SIL Open Font License.
- **Code**: built on the [Decimates](https://github.com/workmateshq/decimates) engine, with the camera pipeline from Photomates. All statements are original or adapted from Workmates.
