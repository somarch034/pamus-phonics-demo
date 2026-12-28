/* ============================================================
   Cony Phonics Duel! — duel.js
   100% 브라우저 내장 (Web Speech · Web Audio · MediaPipe Tasks Vision)
   카메라 영상은 이 기기 안에서만 처리 — 서버 전송/저장 0
   ============================================================ */

const $ = (sel, el = document) => el.querySelector(sel);
const $$ = (sel, el = document) => Array.from(el.querySelectorAll(sel));
const shuffle = (arr) => {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
const rand = (a, b) => a + Math.random() * (b - a);

/* ---------- SD 1 실제 교재 단어만 (10문제) ---------- */
const QUIZ = [
  { word: 'ten', other: 'pen',  icon: 'ic-ten' },
  { word: 'pig', other: 'pen',  icon: 'ic-pig' },
  { word: 'jam', other: 'jet',  icon: 'ic-jam' },
  { word: 'sun', other: 'sing', icon: 'ic-sun' },
  { word: 'van', other: 'vase', icon: 'ic-van' },
  { word: 'net', other: 'nest', icon: 'ic-net' },
  { word: 'lid', other: 'kid',  icon: 'ic-lid' },
  { word: 'bat', other: 'bag',  icon: 'ic-bat' },
  { word: 'dog', other: 'doll', icon: 'ic-dog' },
  { word: 'top', other: 'ten',  icon: 'ic-top' },
];

const ROUND_SECONDS = 60;
const QUESTION_MS = 6500;
const NEXT_DELAY_MS = 1150;

/* ============================================================
   Cony 2D 스티커 몸통
   ============================================================ */
function defaultFaceSVG() {
  return `<svg viewBox="0 0 200 200" aria-hidden="true">
    <circle cx="100" cy="100" r="100" fill="#FFF8EE"/>
    <circle cx="68" cy="84" r="11" fill="#1F1B22"/>
    <circle cx="132" cy="84" r="11" fill="#1F1B22"/>
    <circle cx="72" cy="80" r="3.4" fill="#fff"/>
    <circle cx="136" cy="80" r="3.4" fill="#fff"/>
    <ellipse cx="44" cy="112" rx="13" ry="8" fill="#FF9DB0" opacity=".7"/>
    <ellipse cx="156" cy="112" rx="13" ry="8" fill="#FF9DB0" opacity=".7"/>
    <path d="M52 124 Q100 102 148 124 Q146 160 100 160 Q54 160 52 124 Z" fill="#E8533F" stroke="#A62E48" stroke-width="5" stroke-linejoin="round"/>
    <path d="M60 130 Q100 142 140 130" fill="none" stroke="#A62E48" stroke-width="5" stroke-linecap="round"/>
    <path d="M68 138 Q100 158 132 138 Q124 156 100 156 Q76 156 68 138 Z" fill="#B8324F"/>
  </svg>`;
}

function conyMarkup(theme) {
  return `
  <div class="cony theme-${theme}" aria-hidden="true">
    <svg class="cony-svg" viewBox="0 0 300 360">
      <path d="M66 258 C28 254 14 226 32 210 C48 196 70 210 80 232 Z" fill="#fff" stroke="#2B2630" stroke-width="6" stroke-linejoin="round"/>
      <path d="M234 258 C272 254 286 226 268 210 C252 196 230 210 220 232 Z" fill="#fff" stroke="#2B2630" stroke-width="6" stroke-linejoin="round"/>
      <path d="M50 300 H250 Q246 350 150 353 Q54 350 50 300 Z" fill="#E8533F" stroke="#2B2630" stroke-width="6" stroke-linejoin="round"/>
      <path d="M64 314 Q150 331 236 314" fill="none" stroke="#C93C33" stroke-width="7" stroke-linecap="round" opacity=".8"/>
      <path d="M22 302 C2 280 20 246 52 250 C52 218 92 204 114 226 C134 202 170 202 188 226 C212 204 250 218 250 250 C284 246 300 280 280 302 Z" fill="#fff" stroke="#2B2630" stroke-width="6" stroke-linejoin="round"/>
      <path d="M46 284 q16 -16 34 -4 M120 280 q14 -14 30 -2 M176 280 q16 -12 30 2 M226 286 q12 -10 24 -2" fill="none" stroke="#DDD5CC" stroke-width="6" stroke-linecap="round"/>
      <path d="M150 36 C226 36 262 92 260 156 C258 224 214 266 150 266 C86 266 42 224 40 156 C38 92 74 36 150 36 Z" fill="#fff" stroke="#2B2630" stroke-width="6"/>
      <path class="cony-sprout" d="M150 40 C144 20 156 8 174 8 C170 24 162 34 150 40 Z" fill="#57B96B" stroke="#2B2630" stroke-width="5" stroke-linejoin="round"/>
      <path d="M86 242 Q150 262 214 242" fill="none" stroke="#EDE5DB" stroke-width="8" stroke-linecap="round"/>
    </svg>
    <div class="face-window">
      <div class="face-default">${defaultFaceSVG()}</div>
      <canvas class="face-canvas" width="256" height="256"></canvas>
      <div class="face-hint">얼굴 보여줘!</div>
    </div>
    <svg class="cony-front" viewBox="0 0 300 360">
      <circle cx="150" cy="148" r="89" fill="none" stroke="#fff" stroke-width="10"/>
      <circle cx="150" cy="148" r="97" fill="none" stroke="var(--theme)" stroke-width="7"/>
      <ellipse cx="73" cy="214" rx="13" ry="8" fill="#FF9DB0" opacity=".7"/>
      <ellipse cx="227" cy="214" rx="13" ry="8" fill="#FF9DB0" opacity=".7"/>
      <g class="cony-bow" transform="translate(206 58) rotate(16)">
        <path d="M0 0 L-28 -15 Q-36 0 -28 15 Z" fill="var(--bow)" stroke="#2B2630" stroke-width="5" stroke-linejoin="round"/>
        <path d="M0 0 L28 -15 Q36 0 28 15 Z" fill="var(--bow)" stroke="#2B2630" stroke-width="5" stroke-linejoin="round"/>
        <circle cx="0" cy="0" r="8" fill="#fff" stroke="#2B2630" stroke-width="5"/>
      </g>
      <g class="cony-crown">
        <path d="M98 58 L98 16 L121 33 L150 4 L179 33 L202 16 L202 58 Z" fill="#FFC93C" stroke="#2B2630" stroke-width="6" stroke-linejoin="round"/>
        <circle cx="150" cy="44" r="7" fill="#E8533F" stroke="#2B2630" stroke-width="4"/>
        <circle cx="120" cy="47" r="5" fill="#45B6C2" stroke="#2B2630" stroke-width="4"/>
        <circle cx="180" cy="47" r="5" fill="#45B6C2" stroke="#2B2630" stroke-width="4"/>
      </g>
    </svg>
  </div>`;
}

const conies = {};
$$('.cony-slot').forEach((slot) => {
  const theme = slot.dataset.theme || 'p1';
  const key = slot.dataset.cony;
  slot.innerHTML = conyMarkup(theme);
  conies[key] = {
    root: $('.cony', slot),
    win: $('.face-window', slot),
    canvas: $('.face-canvas', slot),
  };
});

/* ============================================================
   상태
   ============================================================ */
const state = {
  screen: 'lobby',          // lobby | game | result
  mode: 'touch',            // touch | camera
  questions: [],
  qIdx: 0,
  scores: [0, 0],
  locked: [false, false],
  answered: false,
  current: null,
  timeLeft: ROUND_SECONDS,
  lastShown: ROUND_SECONDS,
  roundStartAt: 0,
  tickId: null,
  qTimeout: null,
  nextTimeout: null,
  // 카메라/MediaPipe
  video: null,
  stream: null,
  faceDetector: null,
  handLandmarker: null,
  handLoading: false,
  running: false,
  rafId: 0,
  lastFaceAt: 0,
  lastHandAt: 0,
  faces: [null, null],      // 부드럽게 따라가는 크롭 {cx, cy, side} (raw px)
  facesRaw: [null, null],   // 마지막 감지 얼굴
  faceLastSeen: [0, 0],
  handPending: [null, null],
  handArmed: [true, true],
  handLastFire: [0, 0],
};

const panelEls = [$('#panel0'), $('#panel1')];
const badgeEls = [$('#badge0'), $('#badge1')];
const scoreEls = [$('#score0'), $('#score1')];
const cardEls = [
  $$('.opt', $('#panel0')),
  $$('.opt', $('#panel1')),
];
const winEls = [conies.p1.win, conies.p2.win];
const canvasEls = [conies.p1.canvas, conies.p2.canvas];
const resultSideEls = $$('.result-side', $('#result'));

/* ============================================================
   효과음 (Web Audio 합성 — 외부 파일 0)
   ============================================================ */
const Sfx = (() => {
  let ctx = null;
  function ac() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
    }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  }
  function tone(freq, t0, dur, type = 'sine', gain = 0.16, slideTo = null) {
    const c = ac();
    if (!c) return;
    const t = c.currentTime + t0;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(c.destination);
    o.start(t);
    o.stop(t + dur + 0.04);
  }
  return {
    unlock() { ac(); },
    correct() {
      tone(523.25, 0, .12, 'triangle', .2);
      tone(659.25, .09, .12, 'triangle', .2);
      tone(783.99, .18, .16, 'triangle', .22);
      tone(1046.5, .27, .34, 'triangle', .2);
    },
    wrong() {
      tone(220, 0, .15, 'sawtooth', .11, 150);
      tone(175, .1, .22, 'sawtooth', .09, 110);
    },
    tick() { tone(880, 0, .055, 'square', .05); },
    pop() { tone(660, 0, .09, 'sine', .15, 990); },
    start() {
      tone(440, 0, .1, 'triangle', .15);
      tone(660, .1, .1, 'triangle', .15);
      tone(880, .2, .22, 'triangle', .17);
    },
    win() {
      [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => tone(f, i * .12, .3, 'triangle', .19));
      tone(1046.5, .72, .5, 'triangle', .16);
    },
  };
})();

/* ============================================================
   원어민 발음 (Web Speech API · en-US)
   ============================================================ */
let voices = [];
function refreshVoices() {
  if ('speechSynthesis' in window) {
    try { voices = speechSynthesis.getVoices() || []; } catch (e) { voices = []; }
  }
}
if ('speechSynthesis' in window) {
  refreshVoices();
  try { speechSynthesis.addEventListener('voiceschanged', refreshVoices); } catch (e) {}
}
function pickVoice() {
  if (!voices.length) refreshVoices();
  const prefs = [/Samantha/i, /Google US English/i, /Microsoft Aria/i, /Microsoft Jenny/i, /Aria/i, /Jenny/i, /Ava/i, /Allison/i, /Zira/i, /Karen/i, /Alex/i];
  for (const re of prefs) {
    const v = voices.find((x) => re.test(x.name) && /^en/i.test(x.lang));
    if (v) return v;
  }
  return voices.find((x) => /^en[-_]US/i.test(x.lang)) || voices.find((x) => /^en/i.test(x.lang)) || null;
}
function speakWord(word, rate = 0.8) {
  if (!('speechSynthesis' in window)) return;
  try {
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(word);
    u.lang = 'en-US';
    const v = pickVoice();
    if (v) u.voice = v;
    u.rate = rate;
    u.pitch = 1.08;
    u.volume = 1;
    speechSynthesis.speak(u);
  } catch (e) {}
}
function speakCue(text) {
  if (!('speechSynthesis' in window)) return;
  try {
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'en-US';
    const v = pickVoice();
    if (v) u.voice = v;
    u.rate = 0.95;
    u.pitch = 1.1;
    u.volume = 1;
    speechSynthesis.speak(u);
  } catch (e) {}
}
function speechUnlock() {
  if (!('speechSynthesis' in window)) return;
  try {
    const u = new SpeechSynthesisUtterance(' ');
    u.lang = 'en-US';
    u.volume = 0.01;
    speechSynthesis.speak(u);
  } catch (e) {}
}

/* ============================================================
   컨페티
   ============================================================ */
const fx = (() => {
  const cv = $('#fx');
  const ctx = cv.getContext('2d');
  const COLORS = ['#B8324F', '#137A86', '#FFC93C', '#45B6C2', '#FF8FA3', '#57B96B', '#E0536F'];
  let parts = [];
  let raf = 0;
  let W = innerWidth, H = innerHeight;

  function resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    W = innerWidth; H = innerHeight;
    cv.width = Math.round(W * dpr);
    cv.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  window.addEventListener('resize', resize);
  resize();

  function make(x, y, vx, vy, life = 1) {
    return {
      x, y, vx, vy,
      w: 6 + Math.random() * 7,
      h: 4 + Math.random() * 5,
      rot: Math.random() * Math.PI * 2,
      vr: (Math.random() - 0.5) * 0.35,
      color: COLORS[(Math.random() * COLORS.length) | 0],
      life,
      decay: 0.011 + Math.random() * 0.01,
      circle: Math.random() < 0.25,
    };
  }
  function loop() {
    raf = requestAnimationFrame(loop);
    ctx.clearRect(0, 0, W, H);
    if (!parts.length) {
      cancelAnimationFrame(raf);
      raf = 0;
      return;
    }
    for (const p of parts) {
      p.vy += 0.24;
      p.vx *= 0.992;
      p.vy *= 0.996;
      p.x += p.vx;
      p.y += p.vy;
      p.rot += p.vr;
      p.life -= p.decay;
    }
    parts = parts.filter((p) => p.life > 0 && p.y < H + 40 && p.x > -60 && p.x < W + 60);
    for (const p of parts) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, p.life));
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.color;
      if (p.circle) {
        ctx.beginPath();
        ctx.arc(0, 0, p.w * 0.52, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      }
      ctx.restore();
    }
    if (!raf) raf = requestAnimationFrame(loop);
  }
  function ensureLoop() {
    if (!raf) raf = requestAnimationFrame(loop);
  }
  return {
    burst(x, y, n = 46) {
      for (let i = 0; i < n; i++) {
        const ang = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.5;
        const sp = 4.5 + Math.random() * 6.5;
        parts.push(make(x, y, Math.cos(ang) * sp, Math.sin(ang) * sp - 2));
      }
      ensureLoop();
    },
    rain() {
      for (let i = 0; i < 110; i++) {
        parts.push(make(
          Math.random() * W,
          -30 - Math.random() * H * 0.5,
          (Math.random() - 0.5) * 1.6,
          1.2 + Math.random() * 2.4,
          1.1
        ));
      }
      for (let i = 0; i < 60; i++) {
        const ang = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI;
        const sp = 5 + Math.random() * 8;
        parts.push(make(W / 2, H * 0.32, Math.cos(ang) * sp, Math.sin(ang) * sp));
      }
      ensureLoop();
    },
    clear() {
      parts = [];
      ctx.clearRect(0, 0, W, H);
    },
  };
})();

/* ============================================================
   게임 흐름
   ============================================================ */
function buildQuestions() {
  const arr = shuffle(QUIZ.map((q) => ({ ...q })));
  const sides = shuffle([0, 0, 0, 0, 0, 1, 1, 1, 1, 1]);
  return arr.map((q, i) => {
    const c = sides[i];
    return {
      word: q.word,
      icon: q.icon,
      options: c === 0 ? [q.word, q.other] : [q.other, q.word],
      correctOpt: c,
    };
  });
}

function showScreen(which) {
  $('#lobby').classList.toggle('hidden', which !== 'lobby');
  $('#game').classList.toggle('hidden', which !== 'game');
}

function updateModeHints() {
  const cam = state.mode === 'camera';
  $('#qEyebrow').textContent = cam
    ? '✋ 손을 번쩍 들거나 카드를 터치! (얼굴 왼쪽 = 왼쪽 카드)'
    : '🔊 어떤 단어일까요?';
  const labels = cam
    ? [['✋', '✋'], ['✋', '✋']]
    : [['A', 'D'], ['←', '→']];
  for (let p = 0; p < 2; p++) {
    for (let o = 0; o < 2; o++) {
      const k = $('.key', cardEls[p][o]);
      if (k) k.textContent = labels[p][o];
    }
  }
}

function updateScores(pop = true) {
  for (let p = 0; p < 2; p++) {
    scoreEls[p].textContent = String(state.scores[p]);
    if (pop) {
      badgeEls[p].classList.remove('pop');
      void badgeEls[p].offsetWidth;
      badgeEls[p].classList.add('pop');
    }
  }
}

function startRound(mode) {
  state.mode = mode;
  document.body.dataset.mode = mode;
  state.questions = buildQuestions();
  state.qIdx = 0;
  state.scores = [0, 0];
  state.locked = [false, false];
  state.answered = false;
  state.current = null;
  state.handPending = [null, null];
  state.handArmed = [true, true];
  state.handLastFire = [0, 0];
  clearInterval(state.tickId);
  clearTimeout(state.qTimeout);
  clearTimeout(state.nextTimeout);

  fx.clear();
  $('#result').classList.add('hidden');
  $('#qBar').classList.remove('run');
  showScreen('game');
  updateModeHints();
  updateScores(false);
  state.screen = 'game';

  Sfx.start();
  state.roundStartAt = performance.now();
  state.timeLeft = ROUND_SECONDS;
  state.lastShown = ROUND_SECONDS;
  $('#timeNum').textContent = String(ROUND_SECONDS);
  $('#timerPill').classList.remove('urgent');
  state.tickId = setInterval(onTick, 100);

  showQuestion();
  if (mode === 'camera') startCameraLoop();
  else stopCameraLoop();
}

function onTick() {
  if (state.screen !== 'game') return;
  const elapsed = (performance.now() - state.roundStartAt) / 1000;
  const left = Math.max(0, ROUND_SECONDS - elapsed);
  state.timeLeft = left;
  const shown = Math.ceil(left);
  if (shown !== state.lastShown) {
    state.lastShown = shown;
    $('#timeNum').textContent = String(shown);
    if (shown <= 10 && shown > 0) {
      Sfx.tick();
      $('#timerPill').classList.add('urgent');
    }
  }
  if (left <= 0) endRound('time');
}

function showQuestion() {
  const q = state.questions[state.qIdx];
  if (!q) return;
  state.current = q;
  state.answered = false;
  state.locked = [false, false];
  state.handPending = [null, null];
  clearTimeout(state.qTimeout);
  clearTimeout(state.nextTimeout);

  $('#qIconUse').setAttribute('href', '#' + q.icon);
  const pic = $('.q-picture svg');
  pic.classList.remove('pop');
  void pic.offsetWidth;
  pic.classList.add('pop');

  for (let p = 0; p < 2; p++) {
    for (let o = 0; o < 2; o++) {
      const btn = cardEls[p][o];
      $('.word', btn).textContent = q.options[o];
      btn.classList.remove('correct', 'wrong', 'dim');
    }
  }
  $('#qCount').textContent = `${state.qIdx + 1} / ${state.questions.length}`;

  const bar = $('#qBar');
  bar.classList.remove('run');
  void bar.offsetWidth;
  bar.classList.add('run');

  const myQ = q;
  setTimeout(() => {
    if (state.screen === 'game' && state.current === myQ) speakWord(q.word);
  }, 320);

  state.qTimeout = setTimeout(() => {
    if (state.screen === 'game' && state.current === myQ && !state.answered) revealAndNext();
  }, QUESTION_MS);
}

function answer(player, opt) {
  if (state.screen !== 'game' || !state.current) return;
  const q = state.current;
  if (state.answered || state.locked[player]) return;
  const btn = cardEls[player][opt];
  if (opt === q.correctOpt) {
    state.answered = true;
    state.scores[player]++;
    clearTimeout(state.qTimeout);
    updateScores(true);
    // 정답 공개: 양쪽 모두 정답 카드는 초록, 다른 카드는 흐리게 (앞서 고른 오답 표시는 지움)
    for (let p = 0; p < 2; p++) {
      for (let o = 0; o < 2; o++) {
        const b2 = cardEls[p][o];
        b2.classList.remove('wrong');
        if (o === q.correctOpt) {
          b2.classList.add('correct');
          b2.classList.remove('dim');
        } else {
          b2.classList.add('dim');
        }
      }
    }
    Sfx.correct();
    celebrate(player);
    state.nextTimeout = setTimeout(nextQuestion, NEXT_DELAY_MS);
  } else {
    state.locked[player] = true;
    btn.classList.add('wrong');
    cardEls[player][1 - opt].classList.add('dim');
    panelEls[player].classList.remove('shake');
    void panelEls[player].offsetWidth;
    panelEls[player].classList.add('shake');
    Sfx.wrong();
    if (state.locked[0] && state.locked[1]) {
      state.answered = true;
      clearTimeout(state.qTimeout);
      for (let p = 0; p < 2; p++) {
        const c = cardEls[p][q.correctOpt];
        c.classList.add('correct');
        c.classList.remove('dim');
      }
      Sfx.pop();
      state.nextTimeout = setTimeout(nextQuestion, NEXT_DELAY_MS - 150);
    }
  }
}

function revealAndNext() {
  const q = state.current;
  if (!q) return;
  state.answered = true;
  for (let p = 0; p < 2; p++) {
    const c = cardEls[p][q.correctOpt];
    c.classList.add('correct');
    c.classList.remove('dim');
  }
  Sfx.pop();
  state.nextTimeout = setTimeout(nextQuestion, 950);
}

function nextQuestion() {
  if (state.screen !== 'game') return;
  state.qIdx++;
  if (state.qIdx >= state.questions.length || state.timeLeft <= 0) {
    endRound(state.timeLeft <= 0 ? 'time' : 'done');
    return;
  }
  showQuestion();
}

function celebrate(player) {
  const cony = player === 0 ? conies.p1.root : conies.p2.root;
  cony.classList.remove('jump');
  void cony.offsetWidth;
  cony.classList.add('jump');
  setTimeout(() => cony.classList.remove('jump'), 680);

  const panel = panelEls[player];
  panel.classList.remove('jump-panel');
  void panel.offsetWidth;
  panel.classList.add('jump-panel');
  setTimeout(() => panel.classList.remove('jump-panel'), 520);

  const plus = document.createElement('div');
  plus.className = 'plus1';
  plus.textContent = '+1';
  panel.appendChild(plus);
  setTimeout(() => plus.remove(), 900);

  const r = panel.getBoundingClientRect();
  fx.burst(r.left + r.width / 2, r.top + r.height * 0.32, 46);
}

function endRound(reason) {
  if (state.screen !== 'game') return;
  state.screen = 'result';
  clearInterval(state.tickId);
  clearTimeout(state.qTimeout);
  clearTimeout(state.nextTimeout);
  stopCameraLoop();
  stopCamera();

  const [a, b] = state.scores;
  const winner = a === b ? -1 : (a > b ? 0 : 1);
  $('#rScore0').textContent = String(a);
  $('#rScore1').textContent = String(b);
  $('#resultSub').textContent = reason === 'time' ? '⏰ 시간 종료!' : '🏆 10문제 완주!';
  $('#resultTitle').textContent = winner === -1 ? '🤝 무승부!' : `🎉 Player ${winner + 1} 우승!`;

  const r1 = conies.r1.root;
  const r2 = conies.r2.root;
  [r1, r2].forEach((c) => c.classList.remove('is-winner', 'loser'));
  resultSideEls.forEach((el) => el.classList.remove('win'));
  if (winner === 0) { r1.classList.add('is-winner'); r2.classList.add('loser'); resultSideEls[0].classList.add('win'); }
  if (winner === 1) { r2.classList.add('is-winner'); r1.classList.add('loser'); resultSideEls[1].classList.add('win'); }

  $('#result').classList.remove('hidden');
  Sfx.win();
  fx.rain();
}

function quitToLobby() {
  clearInterval(state.tickId);
  clearTimeout(state.qTimeout);
  clearTimeout(state.nextTimeout);
  state.screen = 'lobby';
  stopCameraLoop();
  stopCamera();
  fx.clear();
  try { speechSynthesis.cancel(); } catch (e) {}
  document.body.dataset.mode = 'touch';
  showScreen('lobby');
  $('#result').classList.add('hidden');
}

function goHome() {
  quitToLobby();
}

/* ============================================================
   카메라 + MediaPipe (얼굴 감지 · 손 들기)
   ============================================================ */
let visionMod = null;
let visionFiles = null;

function showLoading(on, title) {
  $('#loading').classList.toggle('hidden', !on);
  if (title) $('#loadingTitle').textContent = title;
}

function showCamError(err) {
  const name = (err && err.name) || '';
  let title = '카메라를 켜지 못했어요';
  let msg = '브라우저 주소창의 카메라 아이콘에서 허용으로 바꾸거나, 터치/키보드 모드로 바로 플레이할 수 있어요.';
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    title = '카메라 권한이 필요해요';
    msg = '주소창의 카메라 아이콘을 눌러 "허용"으로 바꾼 뒤 다시 시도해 주세요. 또는 터치/키보드 모드로 바로 플레이할 수 있어요.';
  } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError' || name === 'OverconstrainedError') {
    title = '카메라를 찾지 못했어요';
    msg = '이 기기에 사용할 수 있는 카메라가 없어요. 터치/키보드 모드로 플레이해 주세요.';
  } else if (name === 'NotReadableError' || name === 'TrackStartError') {
    title = '카메라가 사용 중이에요';
    msg = '다른 앱에서 카메라를 쓰고 있다면 닫고 다시 시도해 주세요. 터치/키보드 모드로도 플레이할 수 있어요.';
  } else if (name === 'InsecureContext') {
    title = 'HTTPS 주소에서 카메라를 켤 수 있어요';
    msg = '보안 주소(https://)로 열면 카메라를 사용할 수 있어요. 터치/키보드 모드로 플레이해 주세요.';
  } else if (err && err.message) {
    msg = err.message + ' — 터치/키보드 모드로도 플레이할 수 있어요.';
  }
  $('#camDialogTitle').textContent = title;
  $('#camDialogMsg').textContent = msg;
  $('#camDialog').classList.remove('hidden');
}

async function ensureCamera() {
  if (state.stream && state.video.srcObject) return;
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    const e = new Error('이 브라우저에서는 카메라를 사용할 수 없어요');
    e.name = 'InsecureContext';
    throw e;
  }
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: false,
    video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } },
  });
  state.stream = stream;
  const v = state.video;
  v.srcObject = stream;
  await new Promise((resolve, reject) => {
    if (v.readyState >= 2 && v.videoWidth > 0) return resolve();
    const to = setTimeout(() => reject(new Error('카메라 영상이 시작되지 않았어요')), 9000);
    v.onloadedmetadata = () => { clearTimeout(to); resolve(); };
  });
  try { await v.play(); } catch (e) {}
}

async function initFaceModel() {
  if (state.faceDetector) return;
  if (!visionMod) {
    visionMod = await import('./vendor/mediapipe/vision_bundle.mjs');
    visionFiles = await visionMod.FilesetResolver.forVisionTasks('./vendor/mediapipe/wasm');
  }
  const base = (delegate) => ({
    baseOptions: { modelAssetPath: './vendor/models/blaze_face_short_range.tflite', delegate },
    runningMode: 'VIDEO',
    minDetectionConfidence: 0.45,
    minSuppressionThreshold: 0.3,
  });
  try {
    state.faceDetector = await visionMod.FaceDetector.createFromOptions(visionFiles, base('GPU'));
  } catch (e) {
    state.faceDetector = await visionMod.FaceDetector.createFromOptions(visionFiles, base('CPU'));
  }
  if (!state.faceDetector) throw new Error('얼굴 인식 모델을 준비하지 못했어요');
  loadHandModelInBackground();
}

async function loadHandModelInBackground() {
  if (state.handLandmarker || state.handLoading || !visionMod) return;
  state.handLoading = true;
  try {
    const base = (delegate) => ({
      baseOptions: { modelAssetPath: './vendor/models/hand_landmarker.task', delegate },
      runningMode: 'VIDEO',
      numHands: 4,
      minHandDetectionConfidence: 0.5,
      minHandPresenceConfidence: 0.5,
      minTrackingConfidence: 0.5,
    });
    try {
      state.handLandmarker = await visionMod.HandLandmarker.createFromOptions(visionFiles, base('GPU'));
    } catch (e) {
      state.handLandmarker = await visionMod.HandLandmarker.createFromOptions(visionFiles, base('CPU'));
    }
  } catch (e) {
    state.handLandmarker = null;
  }
  state.handLoading = false;
}

function stopCamera() {
  if (state.stream) {
    try { state.stream.getTracks().forEach((t) => t.stop()); } catch (e) {}
    state.stream = null;
  }
  const v = state.video;
  if (v) {
    try { v.pause(); } catch (e) {}
    try { v.srcObject = null; } catch (e) {}
  }
  state.faces = [null, null];
  state.facesRaw = [null, null];
  state.faceLastSeen = [0, 0];
  winEls.forEach((w) => w.classList.remove('live'));
}

async function startCameraMode() {
  Sfx.unlock();
  speechUnlock();
  showLoading(true, '카메라와 얼굴 인식 준비 중…');
  try {
    await ensureCamera();
    showLoading(true, '얼굴 인식 모델 불러오는 중…');
    await initFaceModel();
    showLoading(false);
    startRound('camera');
  } catch (err) {
    showLoading(false);
    stopCamera();
    showCamError(err);
  }
}

function startTouchMode() {
  Sfx.unlock();
  speechUnlock();
  startRound('touch');
}

/* ---------- 카메라 프레임 루프 ---------- */
function startCameraLoop() {
  if (state.running) return;
  state.running = true;
  state.lastFaceAt = 0;
  state.lastHandAt = 0;
  state.faces = [null, null];
  state.facesRaw = [null, null];
  state.faceLastSeen = [0, 0];
  state.rafId = requestAnimationFrame(camFrame);
}

function stopCameraLoop() {
  state.running = false;
  cancelAnimationFrame(state.rafId);
}

function camFrame(now) {
  if (!state.running) return;
  state.rafId = requestAnimationFrame(camFrame);
  const v = state.video;
  if (!v || v.readyState < 2 || !v.videoWidth) return;

  if (state.faceDetector && now - state.lastFaceAt > 95) {
    state.lastFaceAt = now;
    try {
      const res = state.faceDetector.detectForVideo(v, now);
      handleFaces(res, now);
    } catch (e) {}
  }
  if (state.handLandmarker && state.screen === 'game' && !state.answered && now - state.lastHandAt > 150) {
    state.lastHandAt = now;
    try {
      const res = state.handLandmarker.detectForVideo(v, now);
      handleHands(res, now);
    } catch (e) {}
  }
  drawFaces(now);
}

function handleFaces(res, now) {
  const vw = state.video.videoWidth;
  const dets = ((res && res.detections) || [])
    .map((d) => {
      const bb = d.boundingBox;
      return {
        x: bb.originX, y: bb.originY, w: bb.width, h: bb.height,
        cx: bb.originX + bb.width / 2,
        cy: bb.originY + bb.height / 2,
        score: (d.categories && d.categories[0] && d.categories[0].score) || 0,
      };
    })
    .filter((d) => d.w > vw * 0.045 && d.w < vw * 0.92);
  dets.forEach((d) => { d.mx = 1 - d.cx / vw; }); // 거울 모드 화면 x (0..1)

  let p1 = null;
  let p2 = null;
  if (dets.length >= 2) {
    const top2 = dets.slice().sort((a, b) => b.w * b.h - a.w * a.h).slice(0, 2).sort((a, b) => a.mx - b.mx);
    p1 = top2[0];
    p2 = top2[1];
  } else if (dets.length === 1) {
    // 1명만 보일 때는 절대 P1·P2 양쪽에 복제되지 않게 한쪽만 배정 + 반대쪽 즉시 비움
    const d = dets[0];
    const prevP1 = state.faceLastSeen[0] > state.faceLastSeen[1];
    const goP1 = d.mx < 0.46 ? true : (d.mx > 0.54 ? false : prevP1);
    if (goP1) {
      p1 = d;
      state.faces[1] = null;
      state.faceLastSeen[1] = 0;
    } else {
      p2 = d;
      state.faces[0] = null;
      state.faceLastSeen[0] = 0;
    }
  }
  state.facesRaw = [p1, p2];
  if (p1) state.faceLastSeen[0] = now;
  if (p2) state.faceLastSeen[1] = now;
}

function drawFaces(now) {
  const v = state.video;
  const vw = v.videoWidth;
  const vh = v.videoHeight;
  for (let p = 0; p < 2; p++) {
    const face = state.facesRaw[p];
    const win = winEls[p];
    const cv = canvasEls[p];
    const alive = !!face || (now - state.faceLastSeen[p] < 700 && !!state.faces[p]);
    if (!alive) {
      win.classList.remove('live');
      continue;
    }
    let target = state.faces[p];
    if (face) {
      const side = Math.min(Math.max(face.w, face.h) * 1.9, Math.min(vw, vh));
      const half = side / 2;
      let cx = face.cx;
      let cy = face.cy + face.h * 0.04;
      cx = Math.min(Math.max(cx, half), vw - half);
      cy = Math.min(Math.max(cy, half), vh - half);
      if (!target) {
        target = { cx, cy, side };
      } else {
        target.cx += (cx - target.cx) * 0.35;
        target.cy += (cy - target.cy) * 0.35;
        target.side += (side - target.side) * 0.25;
      }
      state.faces[p] = target;
    }
    const W = cv.width;
    const H = cv.height;
    const ctx = cv.getContext('2d');
    const sx = target.cx - target.side / 2;
    const sy = target.cy - target.side / 2;
    ctx.setTransform(-1, 0, 0, 1, W, 0); // 셀피 거울 모드
    ctx.clearRect(0, 0, W, H);
    try {
      ctx.drawImage(v, sx, sy, target.side, target.side, 0, 0, W, H);
    } catch (e) {}
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    win.classList.add('live');
  }
}

function handleHands(res, now) {
  const v = state.video;
  const vw = v.videoWidth;
  const vh = v.videoHeight;
  const found = [null, null];
  const lands = (res && res.landmarks) || [];

  for (let i = 0; i < lands.length; i++) {
    const lm = lands[i];
    if (!lm || !lm[12]) continue;
    const tip = lm[12];
    const sx = 1 - tip.x; // 거울 화면 x (0..1)
    const rawX = tip.x * vw;
    const rawY = tip.y * vh;

    const f1 = state.facesRaw[0];
    const f2 = state.facesRaw[1];
    let player;
    if (f1 && f2) {
      const d1 = Math.abs(sx - (1 - f1.cx / vw));
      const d2 = Math.abs(sx - (1 - f2.cx / vw));
      player = d1 <= d2 ? 0 : 1;
    } else if (f1) {
      player = sx < 0.6 ? 0 : 1;
    } else if (f2) {
      player = sx > 0.4 ? 1 : 0;
    } else {
      player = sx < 0.5 ? 0 : 1;
    }
    if (state.locked[player] || state.answered) continue;

    const f = player === 0 ? f1 : f2;
    // 손끝이 얼굴 위쪽(이마 위)에 있으면 "든 것"
    const raised = f ? rawY < f.y + f.h * 0.12 : tip.y < 0.42;
    if (!raised) continue;

    const faceSX = f ? (1 - f.cx / vw) : (player === 0 ? 0.25 : 0.75);
    const opt = sx < faceSX ? 0 : 1;
    const strength = f ? (f.cy - rawY) : (vh * 0.45 - rawY);
    if (!found[player] || strength > found[player].strength) found[player] = { opt, strength };
  }

  for (let p = 0; p < 2; p++) {
    const cur = found[p];
    if (!cur) {
      state.handPending[p] = null;
      state.handArmed[p] = true;
      continue;
    }
    const pend = state.handPending[p];
    state.handPending[p] = { opt: cur.opt, n: pend && pend.opt === cur.opt ? pend.n + 1 : 1 };
    const pnd = state.handPending[p];
    if (state.handArmed[p] && pnd.n >= 2 && now - state.handLastFire[p] > 600) {
      state.handArmed[p] = false;
      state.handLastFire[p] = now;
      state.handPending[p] = null;
      answer(p, pnd.opt);
    }
  }
}

/* ============================================================
   입력 · 버튼
   ============================================================ */
cardEls.forEach((row, p) => {
  row.forEach((btn, o) => {
    btn.addEventListener('click', () => {
      answer(p, o);
      btn.blur();
    });
  });
});

window.addEventListener('keydown', (e) => {
  if (state.screen !== 'game' || e.repeat) return;
  const k = e.key;
  let hit = true;
  if (k === 'a' || k === 'A' || k === 'ㅁ') answer(0, 0);
  else if (k === 'd' || k === 'D' || k === 'ㅇ') answer(0, 1);
  else if (k === 'ArrowLeft') answer(1, 0);
  else if (k === 'ArrowRight') answer(1, 1);
  else hit = false;
  if (hit) e.preventDefault();
});

$('#btnSpeak').addEventListener('click', () => {
  Sfx.unlock();
  if (state.current) speakWord(state.current.word);
});

$('#btnQuit').addEventListener('click', () => {
  if (state.screen === 'game') quitToLobby();
});

$('#btnCamera').addEventListener('click', () => { startCameraMode(); });
$('#btnTouch').addEventListener('click', () => { startTouchMode(); });

$('#camRetry').addEventListener('click', () => {
  $('#camDialog').classList.add('hidden');
  startCameraMode();
});
$('#camFallback').addEventListener('click', () => {
  $('#camDialog').classList.add('hidden');
  startTouchMode();
});
$('#camDialogClose').addEventListener('click', () => {
  $('#camDialog').classList.add('hidden');
});

$('#btnAgain').addEventListener('click', () => {
  if (state.mode === 'camera') startCameraMode();
  else startTouchMode();
});
$('#btnHome').addEventListener('click', () => { goHome(); });

/* ---------- 초기화 ---------- */
state.video = $('#cam');
showScreen('lobby');
document.body.dataset.mode = 'touch';
