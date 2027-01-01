/*!
 * 스피드 스케치 (그림으로 말해요!) · 배경음악 (Web Audio API 절차 합성)
 * ------------------------------------------------------------
 * - 외부 음원 파일 / MP3 0개. 모든 소리를 브라우저 Web Audio API 로 절차 합성합니다.
 * - BGM 4종 (채움 플레이그라운드 공통 루프 기준) + 🔀 랜덤(기본)
 *     1. 뚱땅 마림바   · 108 BPM
 *     2. 오락실 칩튠         · 138 BPM
 *     3. 서커스 바운스       · 126 BPM
 *     4. 우쿨렐레 팡         · 104 BPM
 * - 기본은 '랜덤' — 게임을 시작할 때마다(pickForStart) 4곡 중 직전 곡과 다른 곡을 골라 첫 음부터 재생.
 *   패널에서 구체 곡을 고르면 그 곡으로 고정, '랜덤'을 누르면 다시 매 시작마다 무작위.
 * - 마스터 볼륨 0.03 (12-31 기본 하향 · 교실에서 은은하게), 볼륨 슬라이더 / 음소거 토글 / 곡 선택 UI 제공
 * - 재생 규칙: 게임 진행 중(phase = playing)에만 재생.
 *   로비 · 일시정지 · 정답 공개 · 결과 · 탭 숨김(document.hidden) 시 즉시 정지.
 *   → 이 규칙은 board.js / player.js 가 play() / pause() 를 호출해 지킵니다.
 *   → 이 모듈도 document.hidden 을 감시해 숨김 시 즉시 pause(), 돌아오면 직전 의도대로 복귀.
 *
 * 사용법:
 *   SketchBgm.play(); SketchBgm.pause(); SketchBgm.setTrack('chiptune');
 *   SketchBgm.setTrack('random');        // 🔀 랜덤 모드
 *   SketchBgm.pickForStart();            // 게임 시작 때 호출 — 랜덤이면 직전 곡과 다른 곡 선택
 *   SketchBgm.toggleMute(); SketchBgm.setVolume(0.8);
 *   SketchBgm.mount(containerEl);          // 곡 선택 + 볼륨 + 음소거 UI 패널
 */
(function (global) {
  'use strict';

  var TRACKS = [
    { id: 'marimba', name: '뚱땅 마림바', short: '마림바', bpm: 108 },
    { id: 'chiptune', name: '오락실 칩튠', short: '칩튠', bpm: 138 },
    { id: 'circus', name: '서커스 바운스', short: '서커스', bpm: 126 },
    { id: 'ukulele', name: '우쿨렐레 팡', short: '우쿨렐레', bpm: 104 }
  ];
  var RANDOM = 'random';         // 🔀 랜덤(기본) — 실제 트랙 id 가 아니라 '매 게임 시작마다 무작위' 선택 모드

  var MASTER_VOLUME = 0.03;      // 🔉 2026-12-31 기본 BGM 하향 (0.07 → 0.03 · 채움 플레이그라운드 공통)
  var LOOKAHEAD = 0.14;          // 초
  var TIMER_MS = 30;

  var ctx = null;
  var master = null;
  var noiseBuf = null;

  var choice = RANDOM;           // 'random' 또는 구체 트랙 id (패널 강조 표시는 choice 기준)
  var trackId = 'marimba';       // 실제로 울리고 있는 트랙 id
  var muted = false;
  var volume = 1;                // 0..1 배율 (최종 = MASTER_VOLUME * volume)
  var playing = false;           // 요청된 재생 의도
  var wantPlayWhileHidden = false;
  var hiddenPaused = false;
  var stepIndex = 0;
  var nextStepTime = 0;
  var schedTimer = null;
  var panels = [];
  var changeListeners = [];

  /* ---------------- 음악 데이터 (16분음표 그리드 · 64스텝 = 4마디) ---------------- */

  var NOTE_BASE = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

  function noteToMidi(tok) {
    var m = /^([A-G])([#b]?)(-?\d)$/.exec(tok);
    if (!m) return 0;
    var v = NOTE_BASE[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
    return v + (parseInt(m[3], 10) + 1) * 12;
  }

  function parseSeq(str) {
    return str.replace(/\s+/g, ' ').trim().split(' ').map(function (t) {
      return (t === '.' || t === '-') ? 0 : noteToMidi(t);
    });
  }

  function mtof(midi) { return 440 * Math.pow(2, (midi - 69) / 12); }

  /* 1) 뚱땅 마림바 · 108 BPM · C 장조 */
  var MARIMBA_LEAD = parseSeq(
    'C5 . E5 . G5 . E5 . A5 . G5 . E5 . D5 . ' +
    'C5 . E5 . G5 . C6 . A5 . G5 . E5 . D5 . ' +
    'E5 . G5 . C6 . G5 . A5 . F5 . E5 . D5 . ' +
    'C5 . D5 . E5 . G5 . E5 . D5 . C5 . . .'
  );
  var MARIMBA_BASS = parseSeq(
    'C3 . . . G3 . . . C3 . . . G3 . . . ' +
    'A2 . . . E3 . . . A2 . . . E3 . . . ' +
    'F2 . . . C3 . . . F2 . . . C3 . . . ' +
    'G2 . . . D3 . . . G2 . . . D3 . . .'
  );
  var MARIMBA_PAH = parseSeq(
    '. . E4 . . . G4 . . . E4 . . . G4 . ' +
    '. . E4 . . . A4 . . . E4 . . . A4 . ' +
    '. . F4 . . . A4 . . . F4 . . . A4 . ' +
    '. . D4 . . . G4 . . . D4 . . . G4 .'
  );

  /* 2) 오락실 칩튠 · 138 BPM · A 단조 */
  var CHIP_LEAD = parseSeq(
    'A4 C5 E5 A5 E5 C5 A4 . F4 A4 C5 F5 C5 A4 F4 . ' +
    'C5 E5 G5 C6 G5 E5 C5 . G4 B4 D5 G5 D5 B4 G4 . ' +
    'A4 C5 E5 A5 E5 C5 A4 . F4 A4 C5 F5 A5 G5 F5 E5 ' +
    'D4 F4 A4 D5 F5 E5 D5 C5 E5 G5 C6 . . . .'
  );
  var CHIP_BASS = parseSeq(
    'A2 . A3 . A2 . A3 . A2 . A3 . A2 . A3 . ' +
    'F2 . F3 . F2 . F3 . F2 . F3 . F2 . F3 . ' +
    'C3 . C4 . C3 . C4 . C3 . C4 . C3 . C4 . ' +
    'G2 . G3 . G2 . G3 . G2 . G3 . G2 . G3 .'
  );

  /* 3) 서커스 바운스 · 126 BPM · C 장조 (C | G7 | C | G7) */
  var CIRCUS_LEAD = parseSeq(
    'E5 . G5 . C6 . . G5 . E5 . G5 . C6 . . ' +
    'D5 . G5 . B5 . . D6 . B5 . G5 . D5 . . ' +
    'E5 . G5 . C6 . E6 . D6 . C6 . G5 . E5 . ' +
    'D5 . G5 . B5 . D6 . G5 . D5 . B4 . D5 .'
  );
  var CIRCUS_BASS = parseSeq(
    'C3 . . . E3 . . . G3 . . . E3 . . . ' +
    'G2 . . . B2 . . . D3 . . . B2 . . . ' +
    'C3 . . . E3 . . . G3 . . . E3 . . . ' +
    'G2 . . . B2 . . . D3 . . . F3 . . .'
  );
  var CIRCUS_CHORDS = { C: [64, 67], G7: [65, 71] };
  var CIRCUS_BARS = ['C', 'G7', 'C', 'G7'];

  /* 4) 우쿨렐레 팡 · 104 BPM · C 장조 (C | G | Am | F) */
  var UKE_CHORDS = [
    [60, 64, 67, 72],
    [59, 62, 67, 71],
    [57, 60, 64, 69],
    [57, 60, 65, 69]
  ];
  var UKE_STRUM = { 0: 1, 4: 0.7, 6: 0.55, 8: 0.95, 10: 0.55, 12: 0.85, 14: 0.55 };
  var UKE_UP = { 4: 1, 6: 1, 10: 1, 14: 1 };
  var UKE_MELODY = parseSeq(
    'E5 . . G5 . . C6 . . . B5 . . G5 . . ' +
    'D5 . . G5 . . B5 . . . A5 . . G5 . . ' +
    'E5 . . A5 . . C6 . . . B5 . . A5 . . ' +
    'A5 . . F5 . . C5 . . . F5 . . A5 . .'
  );
  var UKE_BASS = parseSeq(
    'C3 . . . . . . . C3 . . . . . . . ' +
    'G2 . . . . . . . G2 . . . . . . . ' +
    'A2 . . . . . . . A2 . . . . . . . ' +
    'F2 . . . . . . . F2 . . . . . . .'
  );

  /* ---------------- 오디오 엔진 ---------------- */

  function gainValue() { return muted ? 0 : MASTER_VOLUME * volume; }

  function applyGain() {
    if (!master || !ctx) return;
    try { master.gain.setTargetAtTime(gainValue(), ctx.currentTime, 0.02); }
    catch (e) { master.gain.value = gainValue(); }
  }

  function ensureCtx() {
    if (ctx) return true;
    var AC = global.AudioContext || global.webkitAudioContext;
    if (!AC) return false;
    try {
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = gainValue();
      master.connect(ctx.destination);
      return true;
    } catch (e) { ctx = null; master = null; return false; }
  }

  /* iOS Safari: AudioContext 가 잠들어 있으면(suspended / interrupted) 깨우기 */
  function resumeCtx() {
    if (!ensureCtx()) return false;
    try { if (ctx.state !== 'running') ctx.resume(); } catch (e) { /* ignore */ }
    return true;
  }

  function tone(type, freq, t, dur, peak, opt) {
    if (!ctx) return;
    opt = opt || {};
    try {
      var osc = ctx.createOscillator();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t);
      if (opt.toFreq) osc.frequency.exponentialRampToValueAtTime(opt.toFreq, t + dur);
      var g = ctx.createGain();
      var a = opt.attack == null ? 0.004 : opt.attack;
      var end = t + Math.max(dur, a + 0.02);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(Math.max(peak, 0.0002), t + a);
      if (opt.sustain) {
        g.gain.setValueAtTime(Math.max(peak * opt.sustain, 0.0002), end - 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, end + 0.04);
      } else {
        g.gain.exponentialRampToValueAtTime(0.0001, end);
      }
      var out = osc;
      if (opt.lp) {
        var f = ctx.createBiquadFilter();
        f.type = 'lowpass';
        f.frequency.setValueAtTime(opt.lp, t);
        if (opt.lpTo) f.frequency.exponentialRampToValueAtTime(opt.lpTo, t + dur);
        osc.connect(f);
        out = f;
      }
      out.connect(g);
      g.connect(master);
      osc.start(t);
      osc.stop(end + 0.08);
    } catch (e) { /* 오디오 노드 오류는 조용히 무시 */ }
  }

  function noise(t, dur, peak, hp, lp, attack) {
    if (!ctx) return;
    try {
      if (!noiseBuf) {
        var len = Math.floor(ctx.sampleRate * 0.5);
        noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
        var d = noiseBuf.getChannelData(0);
        for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      }
      var src = ctx.createBufferSource();
      src.buffer = noiseBuf;
      var g = ctx.createGain();
      var a = attack == null ? 0.002 : attack;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(Math.max(peak, 0.0002), t + a);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      var out = src;
      if (hp) { var f1 = ctx.createBiquadFilter(); f1.type = 'highpass'; f1.frequency.value = hp; out.connect(f1); out = f1; }
      if (lp) { var f2 = ctx.createBiquadFilter(); f2.type = 'lowpass'; f2.frequency.value = lp; out.connect(f2); out = f2; }
      out.connect(g);
      g.connect(master);
      src.start(t);
      src.stop(t + dur + 0.05);
    } catch (e) { /* ignore */ }
  }

  /* ---------------- 악기 ---------------- */

  function marimbaNote(midi, t, peak, soft) {
    var f = mtof(midi);
    tone('sine', f, t, soft ? 0.34 : 0.26, peak, { attack: 0.003 });
    tone('sine', f * 3.98, t, 0.07, peak * 0.28, { attack: 0.002 });
    tone('triangle', f * 2, t, 0.05, peak * 0.16, { attack: 0.002 });
    noise(t, 0.02, peak * 0.06, 2000, null);
  }

  function chipNote(midi, t, dur, peak, type) {
    tone(type || 'square', mtof(midi), t, dur, peak, { attack: 0.002 });
  }

  function circusNote(midi, t, dur, peak) {
    var f = mtof(midi);
    tone('square', f, t, dur, peak * 0.5, { attack: 0.005, lp: 2600, sustain: 0.6 });
    tone('triangle', f, t, dur, peak * 0.85, { attack: 0.005, sustain: 0.6 });
    tone('sine', f * 0.5, t, dur, peak * 0.28, { attack: 0.005 });
  }

  function pluck(midi, t, peak, dur) {
    var f = mtof(midi);
    tone('triangle', f, t, dur || 0.22, peak, { attack: 0.003 });
    tone('sawtooth', f, t, dur || 0.22, peak * 0.2, { attack: 0.003, lp: 1900, lpTo: 480 });
    noise(t, 0.012, peak * 0.14, 3000, null);
  }

  /* ---------------- 스텝 스케줄러 ---------------- */

  function scheduleStep(step, t) {
    var s = step % 64;
    var inBar = s % 16;
    var bar = Math.floor(s / 16);

    if (trackId === 'marimba') {
      var l1 = MARIMBA_LEAD[s]; if (l1) marimbaNote(l1, t, 0.5, false);
      var b1 = MARIMBA_BASS[s]; if (b1) marimbaNote(b1, t, 0.4, true);
      var p1 = MARIMBA_PAH[s]; if (p1) marimbaNote(p1, t, 0.2, true);
      if (inBar % 4 === 2) noise(t, 0.03, 0.045, 5200, null);
    } else if (trackId === 'chiptune') {
      var l2 = CHIP_LEAD[s]; if (l2) chipNote(l2, t, 0.11, 0.32, 'square');
      var b2 = CHIP_BASS[s]; if (b2) chipNote(b2, t, 0.13, 0.4, 'triangle');
      if (inBar === 4 || inBar === 12) noise(t, 0.09, 0.2, 900, 6200);
      if (inBar % 4 === 2) noise(t, 0.02, 0.06, 7000, null);
      if (inBar === 0) tone('sine', 140, t, 0.12, 0.35, { toFreq: 45, attack: 0.002 });
    } else if (trackId === 'circus') {
      var l3 = CIRCUS_LEAD[s]; if (l3) circusNote(l3, t, 0.16, 0.32);
      var b3 = CIRCUS_BASS[s]; if (b3) tone('triangle', mtof(b3), t, 0.19, 0.46, { attack: 0.01, sustain: 0.7 });
      if (inBar === 4 || inBar === 12) {
        var chord = CIRCUS_CHORDS[CIRCUS_BARS[bar]];
        for (var i = 0; i < chord.length; i++) chipNote(chord[i], t, 0.07, 0.15, 'square');
      }
      if ((bar === 1 || bar === 3) && inBar >= 12) noise(t, 0.05, 0.12, 1400, 7000);
      if (inBar === 0 || inBar === 8) noise(t, 0.06, 0.1, 200, 2500);
    } else if (trackId === 'ukulele') {
      var gstrum = UKE_STRUM[inBar];
      if (gstrum) {
        var ukeChord = UKE_CHORDS[bar];
        if (UKE_UP[inBar]) {
          for (var j = ukeChord.length - 1; j >= 1; j--) pluck(ukeChord[j], t + (ukeChord.length - 1 - j) * 0.008, 0.26 * gstrum, 0.13);
        } else {
          for (var k = 0; k < ukeChord.length; k++) pluck(ukeChord[k], t + k * 0.01, (k === 0 ? 0.32 : 0.27) * gstrum, 0.27);
        }
      }
      var um = UKE_MELODY[s]; if (um) pluck(um, t, 0.19, 0.4);
      var ub = UKE_BASS[s]; if (ub) tone('triangle', mtof(ub), t, 0.3, 0.38, { attack: 0.01 });
      if (inBar === 2 || inBar === 6 || inBar === 10 || inBar === 14) noise(t, 0.03, 0.04, 6000, null);
    }
  }

  function bpmOf(id) {
    for (var i = 0; i < TRACKS.length; i++) if (TRACKS[i].id === id) return TRACKS[i].bpm;
    return 108;
  }

  function isTrackId(id) {
    for (var i = 0; i < TRACKS.length; i++) if (TRACKS[i].id === id) return true;
    return false;
  }

  function trackNameOf(id) {
    for (var i = 0; i < TRACKS.length; i++) if (TRACKS[i].id === id) return TRACKS[i].name;
    return '';
  }

  /* 4곡 중 직전 곡(excludeId)을 뺀 나머지에서 무작위 선택 */
  function pickRandom(excludeId) {
    var pool = TRACKS.filter(function (t) { return t.id !== excludeId; });
    if (!pool.length) pool = TRACKS;
    if (!pool.length) return '';
    return pool[(Math.random() * pool.length) | 0].id;
  }

  function scheduler() {
    if (!playing || !ctx || ctx.state !== 'running') return;
    var dur = 60 / bpmOf(trackId) / 4;
    var guard = 0;
    while (nextStepTime < ctx.currentTime + LOOKAHEAD && guard < 32) {
      try { scheduleStep(stepIndex, nextStepTime); } catch (e) { /* ignore */ }
      nextStepTime += dur;
      stepIndex++;
      guard++;
    }
  }

  /* ---------------- 공개 API ---------------- */

  function emit() {
    refreshPanels();
    if (document.body) document.body.setAttribute('data-bgm', (playing ? 'playing' : 'stopped') + (muted ? '+muted' : ''));
    var st = debugState();
    changeListeners.forEach(function (fn) { try { fn(st); } catch (e) { /* ignore */ } });
  }

  function onChange(fn) {
    if (typeof fn === 'function') changeListeners.push(fn);
  }

  /* 📱 학생 폰에서는 BGM 을 절대 재생하지 않는다 (#98763 — 배경음악은 선생님 칠판 전용) */
  function bgmAllowed() {
    if (global.SKETCH_NO_BGM) return false;
    if (document.body && document.body.classList && document.body.classList.contains('page-player')) return false;
    return true;
  }

  function play() {
    if (!bgmAllowed()) return;
    wantPlayWhileHidden = false;
    if (document.hidden) { wantPlayWhileHidden = true; hiddenPaused = true; return; }
    if (!resumeCtx()) return;
    if (playing) { emit(); return; }
    playing = true;
    stepIndex = 0;
    nextStepTime = ctx.currentTime + 0.06;
    if (schedTimer) clearInterval(schedTimer);
    schedTimer = setInterval(scheduler, TIMER_MS);
    emit();
  }

  function pause() {
    if (!bgmAllowed()) return;
    wantPlayWhileHidden = false;
    hiddenPaused = false;
    if (!playing) { emit(); return; }
    playing = false;
    if (schedTimer) { clearInterval(schedTimer); schedTimer = null; }
    if (ctx) { try { if (ctx.state === 'running') ctx.suspend(); } catch (e) { /* ignore */ } }
    emit();
  }

  /* 랜덤(또는 구체 트랙)으로 새로 시작 — 첫 음부터 다시 */
  function switchTrack(id) {
    if (!id || id === trackId) return;
    trackId = id;
    stepIndex = 0;
    if (ctx) nextStepTime = ctx.currentTime + 0.05;
  }

  function setTrack(id) {
    if (!bgmAllowed()) return;
    if (id === RANDOM) {
      choice = RANDOM;
      switchTrack(pickRandom(trackId));
      emit();
      return;
    }
    if (!isTrackId(id)) return;
    choice = id;
    switchTrack(id);
    emit();
  }

  /* 게임 시작 때 호출: 랜덤 모드면 직전 곡과 다른 곡을 골라 첫 음부터 재생 */
  function pickForStart() {
    if (!bgmAllowed()) return trackId;
    if (choice !== RANDOM) return trackId;
    switchTrack(pickRandom(trackId));
    emit();
    return trackId;
  }

  function setMuted(b) {
    muted = !!b;
    applyGain();
    emit();
  }

  function toggleMute() { setMuted(!muted); }

  function setVolume(v) {
    v = Number(v);
    if (!isFinite(v)) return;
    volume = Math.max(0, Math.min(1, v));
    applyGain();
    emit();
  }

  function unlock() {
    if (!bgmAllowed()) return;
    if (!ensureCtx()) return;
    /* iOS Safari 는 'suspended' 뿐 아니라 'interrupted' 상태도 있어요 — running 이 아니면 무조건 재개 */
    try { if (ctx.state !== 'running') ctx.resume(); } catch (e) { /* ignore */ }
  }

  function debugState() {
    return {
      playing: playing,
      audible: !!(playing && ctx && ctx.state === 'running' && !muted),
      ctxState: ctx ? ctx.state : 'none',
      trackId: trackId,
      trackName: trackNameOf(trackId),
      choice: choice,
      random: choice === RANDOM,
      bpm: bpmOf(trackId),
      muted: muted,
      volume: volume,
      masterVolume: MASTER_VOLUME
    };
  }

  /* ---------------- BGM 컨트롤 패널 UI ---------------- */

  function refreshPanels() {
    panels = panels.filter(function (p) { return document.body.contains(p.el); });
    panels.forEach(function (p) {
      var btns = p.list.querySelectorAll('.bgm-track');
      for (var i = 0; i < btns.length; i++) {
        var tid = btns[i].getAttribute('data-track');
        var active = tid === choice;
        btns[i].classList.toggle('is-active', active);
        btns[i].setAttribute('aria-pressed', active ? 'true' : 'false');
        /* 랜덤 모드일 때 지금 울리는 곡에 살짝 표시 */
        btns[i].classList.toggle('is-now', choice === RANDOM && tid === trackId);
        if (tid === RANDOM) {
          var sub = btns[i].querySelector('.bgm-track-bpm');
          if (sub) sub.textContent = '지금 ' + trackNameOf(trackId) + ' · 4곡 중 무작위';
        }
      }
      var icon = p.muteBtn.querySelector('[data-icon]');
      if (icon) {
        var want = muted ? 'soundOff' : 'soundOn';
        if (icon.getAttribute('data-icon') !== want) {
          icon.setAttribute('data-icon', want);
          icon.removeAttribute('data-icon-done');
          if (global.SketchIcons) global.SketchIcons.mount(p.muteBtn);
        }
      }
      p.muteBtn.classList.toggle('is-muted', muted);
      p.muteBtn.setAttribute('aria-pressed', muted ? 'true' : 'false');
      if (p.status) {
        p.status.textContent = muted ? '음소거' : (playing ? '재생 중' : '정지');
        p.status.className = 'bgm-status' + (playing && !muted ? ' is-playing' : '');
      }
      if (document.activeElement !== p.vol) p.vol.value = String(Math.round(volume * 100));
    });
  }

  function mount(container) {
    if (!container || !bgmAllowed()) return null;
    container.innerHTML = '';
    container.classList.add('bgm-panel');

    var head = document.createElement('div');
    head.className = 'bgm-head';
    head.innerHTML = '<span class="bgm-title"><span data-icon="music"></span><b>배경음악</b></span><span class="bgm-status" data-bgm="status">정지</span>';
    container.appendChild(head);

    var list = document.createElement('div');
    list.className = 'bgm-tracks';
    /* 🔀 랜덤 (맨 앞 · 기본 선택) — 두 칸 전체 폭 */
    var rnd = document.createElement('button');
    rnd.type = 'button';
    rnd.className = 'bgm-track bgm-track-random';
    rnd.setAttribute('data-track', RANDOM);
    rnd.innerHTML = '<span class="bgm-track-name"><span data-icon="shuffle"></span><b>랜덤</b></span><span class="bgm-track-bpm">게임 시작마다 4곡 중 무작위</span>';
    rnd.addEventListener('click', function () { setTrack(RANDOM); });
    list.appendChild(rnd);
    TRACKS.forEach(function (t) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'bgm-track';
      b.setAttribute('data-track', t.id);
      b.title = t.name + ' · ' + t.bpm + ' BPM';
      b.innerHTML = '<span class="bgm-track-name">' + (t.short || t.name) + '</span><span class="bgm-track-bpm">' + t.bpm + ' BPM</span>';
      b.addEventListener('click', function () { setTrack(t.id); });
      list.appendChild(b);
    });
    container.appendChild(list);

    var row = document.createElement('div');
    row.className = 'bgm-row';
    row.innerHTML =
      '<button type="button" class="bgm-mute" data-bgm="mute" aria-label="음소거"><span data-icon="soundOn"></span></button>' +
      '<input type="range" min="0" max="100" step="1" class="bgm-vol" data-bgm="vol" aria-label="배경음악 볼륨">' +
      '<span class="bgm-hint">게임 진행 중에만 재생</span>';
    container.appendChild(row);

    var muteBtn = row.querySelector('[data-bgm="mute"]');
    muteBtn.addEventListener('click', function () { toggleMute(); });
    var vol = row.querySelector('[data-bgm="vol"]');
    vol.value = String(Math.round(volume * 100));
    vol.addEventListener('input', function () { setVolume(Number(vol.value) / 100); });

    if (global.SketchIcons) global.SketchIcons.mount(container);
    panels.push({ el: container, muteBtn: muteBtn, vol: vol, status: container.querySelector('[data-bgm="status"]'), list: list });
    refreshPanels();
    return container;
  }

  /* 탭 숨김 시 즉시 정지, 돌아오면 직전 재생 의도에 따라 복귀 */
  document.addEventListener('visibilitychange', function () {
    if (!bgmAllowed()) return;
    if (document.hidden) {
      if (playing && ctx) {
        hiddenPaused = true;
        if (schedTimer) { clearInterval(schedTimer); schedTimer = null; }
        try { if (ctx.state === 'running') ctx.suspend(); } catch (e) { /* ignore */ }
      }
      if (playing) { playing = false; refreshPanels(); }
      if (document.body) document.body.setAttribute('data-bgm', 'stopped' + (muted ? '+muted' : ''));
    } else {
      wake();
    }
  });

  /* 📱 iPhone Safari: 다른 앱에 갔다 돌아오면 AudioContext 가 'interrupted' 로 잠들어 음악이 꺼져요.
     화면 복귀·다시 보기·첫 손가락 터치마다 다시 깨우고, 게임 중(play 상태)이면 BGM 을 자동으로 이어서 재생해요. */
  function wake() {
    if (!bgmAllowed()) return;
    if (document.hidden) return;
    if (hiddenPaused || wantPlayWhileHidden) {
      hiddenPaused = false; wantPlayWhileHidden = false;
      playing = false;
      play();
      return;
    }
    if (!resumeCtx()) return;
    if (playing && !schedTimer) schedTimer = setInterval(scheduler, TIMER_MS);
  }
  ['pointerdown', 'touchstart', 'mousedown', 'keydown'].forEach(function (ev) {
    document.addEventListener(ev, wake, { passive: true, capture: true });
  });
  window.addEventListener('pageshow', wake);
  window.addEventListener('focus', wake);
  window.addEventListener('online', wake);

  global.SketchBgm = {
    TRACKS: TRACKS,
    RANDOM: RANDOM,
    MASTER_VOLUME: MASTER_VOLUME,
    play: play,
    pause: pause,
    stop: pause,
    setTrack: setTrack,
    pickForStart: pickForStart,
    getTrack: function () { return trackId; },
    getChoice: function () { return choice; },
    isRandom: function () { return choice === RANDOM; },
    setMuted: setMuted,
    toggleMute: toggleMute,
    isMuted: function () { return muted; },
    setVolume: setVolume,
    getVolume: function () { return volume; },
    isPlaying: function () { return playing; },
    unlock: unlock,
    debugState: debugState,
    onChange: onChange,
    mount: mount
  };
})(window);
