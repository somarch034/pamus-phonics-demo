/*!
 * Catch Catch! (스피드 퀴즈) · 소리 모듈 (Web Audio API 절차 합성 · 외부 음원 0개)
 * ------------------------------------------------------------
 * 1) BGM 5곡 (외부 파일/MP3 0개, 전부 Web Audio API 절차 합성)
 *      - 뚱땅 마림바 108 · 오락실 칩튠 138 · 서커스 바운스 126 · 우쿨렐레 팡 104 · 라일락 벨 96
 *      - 기본은 "랜덤 BGM": 재생이 시작될 때마다 5곡 중 하나를 무작위로 골라 재생
 *      - 마스터 볼륨 0.03 (잔잔하게), 음소거 토글
 * 2) 발음(speechSynthesis) — en-US · rate 0.92
 *      - 발음이 시작되면 BGM 을 자동 덕킹(15% 수준으로 감쇠), 끝나면 원래 볼륨으로 복귀
 *      - 음성 합성이 없는 기기에서도 안전하게(타이머로 덕킹 해제)
 * 3) 복귀 시 AudioContext.resume() — state 가 'suspended' / 'interrupted' 모두 대응, 음소거 상태 존중
 * 4) 효과음 — 정답 / 오답 / 카운트다운 / 시상 (SFX 는 덕킹과 별개, 음소거 시 함께 꺼짐)
 *
 * 사용법:
 *   ListenAudio.play(); ListenAudio.pause(); ListenAudio.setRandom(true); ListenAudio.setTrack('lilac');
 *   ListenAudio.speak('present'); ListenAudio.cancelSpeech();
 *   ListenAudio.sfx('correct'|'wrong'|'countdown'|'award');
 *   ListenAudio.toggleMute(); ListenAudio.isMuted(); ListenAudio.resume();
 *   ListenAudio.mount(el); ListenAudio.debugState(); ListenAudio.onChange(fn);
 */
(function (global) {
  'use strict';

  var TRACKS = [
    { id: 'marimba', name: '뚱땅 마림바', bpm: 108 },
    { id: 'chiptune', name: '오락실 칩튠', bpm: 138 },
    { id: 'circus', name: '서커스 바운스', bpm: 126 },
    { id: 'ukulele', name: '우쿨렐레 팡', bpm: 104 },
    { id: 'lilac', name: '라일락 벨', bpm: 96 }
  ];

  var MASTER_VOLUME = 0.03;   // BGM 마스터 볼륨
  var SFX_VOLUME = 0.16;      // 효과음 볼륨
  var DUCK_LEVEL = 0.3;       // 발음 중 BGM 감쇠 비율 (0.03 × 0.3 = 0.009 · 채움 플레이그라운드 공통)
  var LOOKAHEAD = 0.14;
  var TIMER_MS = 30;
  var SPEECH_LANG = 'en-US';
  var SPEECH_RATE = 0.92;

  var ctx = null;
  var bgmGain = null;
  var sfxGain = null;
  var noiseBuf = null;

  var trackId = 'marimba';
  var randomMode = true;
  var muted = false;
  var volume = 1;             // 0..1 배율 (최종 = MASTER_VOLUME * volume)
  var playing = false;        // 사용자가 요청한 재생 의도
  var wantPlayWhileHidden = false;
  var hiddenPaused = false;
  var stepIndex = 0;
  var nextStepTime = 0;
  var schedTimer = null;
  var panels = [];
  var changeListeners = [];

  var ducked = false;
  var speaking = false;
  var speakCount = 0;
  var lastSpoken = '';
  var speakSafetyTimer = null;
  var currentUtter = null;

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

  /* 5) 라일락 벨 · 96 BPM · F 장조 (F | Dm | Bb | C) — 종소리 같은 절차 합성 */
  var LILAC_BELL = parseSeq(
    'A5 . . . C6 . . . F6 . . . C6 . . . ' +
    'D6 . . . A5 . . . F5 . . . A5 . . . ' +
    'Bb5 . . . D6 . . . F6 . . . D6 . . . ' +
    'C6 . . . E6 . . . G5 . . . C6 . . .'
  );
  var LILAC_BASS = parseSeq(
    'F3 . . . . . . . C4 . . . . . . . ' +
    'D3 . . . . . . . A3 . . . . . . . ' +
    'Bb2 . . . . . . . F3 . . . . . . . ' +
    'C3 . . . . . . . G3 . . . . . . .'
  );
  var LILAC_PAD = parseSeq(
    'A4 . . . . . . . . . . . . . . . ' +
    'F4 . . . . . . . . . . . . . . . ' +
    'D4 . . . . . . . . . . . . . . . ' +
    'E4 . . . . . . . . . . . . . . .'
  );

  /* ---------------- 오디오 엔진 ---------------- */
  function bgmGainValue() {
    if (muted) return 0;
    return MASTER_VOLUME * volume * (ducked ? DUCK_LEVEL : 1);
  }
  function sfxGainValue() { return muted ? 0 : SFX_VOLUME; }

  function applyGains() {
    if (!ctx) return;
    try { if (bgmGain) bgmGain.gain.setTargetAtTime(bgmGainValue(), ctx.currentTime, 0.03); }
    catch (e) { if (bgmGain) bgmGain.gain.value = bgmGainValue(); }
    try { if (sfxGain) sfxGain.gain.setTargetAtTime(sfxGainValue(), ctx.currentTime, 0.02); }
    catch (e) { if (sfxGain) sfxGain.gain.value = sfxGainValue(); }
  }

  function ensureCtx() {
    if (ctx) return true;
    var AC = global.AudioContext || global.webkitAudioContext;
    if (!AC) return false;
    try {
      ctx = new AC();
      bgmGain = ctx.createGain();
      bgmGain.gain.value = bgmGainValue();
      bgmGain.connect(ctx.destination);
      sfxGain = ctx.createGain();
      sfxGain.gain.value = sfxGainValue();
      sfxGain.connect(ctx.destination);
      if (ctx.addEventListener) {
        ctx.addEventListener('statechange', function () { emit(); });
      }
      return true;
    } catch (e) { ctx = null; bgmGain = null; sfxGain = null; return false; }
  }

  /* 'suspended' / 'interrupted' 모두 resume 시도. 음소거 상태는 gain 으로만 반영하므로 존중됨. */
  function resume() {
    if (!ctx) return false;
    try {
      if (ctx.state === 'suspended' || ctx.state === 'interrupted' || (ctx.state !== 'running' && ctx.state !== 'closed')) {
        var p = ctx.resume();
        if (p && typeof p.catch === 'function') p.catch(function () { /* ignore */ });
        return true;
      }
    } catch (e) { /* ignore */ }
    return false;
  }

  function tone(type, freq, t, dur, peak, opt) {
    if (!ctx) return;
    opt = opt || {};
    var dest = opt.sfx ? sfxGain : bgmGain;
    if (!dest) return;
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
      g.connect(dest);
      osc.start(t);
      osc.stop(end + 0.08);
    } catch (e) { /* 오디오 노드 오류는 조용히 무시 */ }
  }

  function noise(t, dur, peak, hp, lp, opt) {
    if (!ctx) return;
    opt = opt || {};
    var dest = opt.sfx ? sfxGain : bgmGain;
    if (!dest) return;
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
      var a = opt.attack == null ? 0.002 : opt.attack;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(Math.max(peak, 0.0002), t + a);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      var out = src;
      if (hp) { var f1 = ctx.createBiquadFilter(); f1.type = 'highpass'; f1.frequency.value = hp; out.connect(f1); out = f1; }
      if (lp) { var f2 = ctx.createBiquadFilter(); f2.type = 'lowpass'; f2.frequency.value = lp; out.connect(f2); out = f2; }
      out.connect(g);
      g.connect(dest);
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
  function bellNote(midi, t, peak) {
    var f = mtof(midi);
    tone('sine', f, t, 0.85, peak, { attack: 0.004 });
    tone('sine', f * 2.76, t, 0.35, peak * 0.32, { attack: 0.002 });
    tone('sine', f * 5.4, t, 0.14, peak * 0.12, { attack: 0.002 });
    noise(t, 0.03, peak * 0.05, 5000, null);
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
    } else if (trackId === 'lilac') {
      var lb = LILAC_BELL[s]; if (lb) bellNote(lb, t, 0.42);
      var lbass = LILAC_BASS[s]; if (lbass) tone('sine', mtof(lbass), t, 0.6, 0.4, { attack: 0.02, sustain: 0.5 });
      var lpad = LILAC_PAD[s]; if (lpad) tone('triangle', mtof(lpad), t, 1.1, 0.12, { attack: 0.08, sustain: 0.7 });
      if (inBar === 0 || inBar === 8) noise(t, 0.18, 0.04, 6500, null, { attack: 0.05 });
    }
  }

  function bpmOf(id) {
    for (var i = 0; i < TRACKS.length; i++) if (TRACKS[i].id === id) return TRACKS[i].bpm;
    return 108;
  }
  function trackNameOf(id) {
    for (var i = 0; i < TRACKS.length; i++) if (TRACKS[i].id === id) return TRACKS[i].name;
    return id;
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

  function pickRandomTrack() {
    var pool = [];
    for (var i = 0; i < TRACKS.length; i++) if (TRACKS[i].id !== trackId) pool.push(TRACKS[i].id);
    return pool[Math.floor(Math.random() * pool.length)] || TRACKS[0].id;
  }

  /* ---------------- 공개 API ---------------- */
  function emit() {
    refreshPanels();
    if (document.body) {
      document.body.setAttribute('data-bgm', (playing ? 'playing' : 'stopped') + (muted ? '+muted' : '') + (ducked ? '+ducked' : ''));
    }
    var st = debugState();
    changeListeners.forEach(function (fn) { try { fn(st); } catch (e) { /* ignore */ } });
  }

  function onChange(fn) { if (typeof fn === 'function') changeListeners.push(fn); }

  /* 학생 폰은 BGM 금지 (규칙 #98763) — 배경음악은 선생님 칠판 보드에서만 재생한다.
     page-player(학생 폰) 본문이거나 window.CHAEUM_NO_BGM 이 켜져 있으면 BGM API 를 전부 막는다. */
  function bgmAllowed() {
    if (global.CHAEUM_NO_BGM) return false;
    var b = global.document && global.document.body;
    if (b && b.classList && b.classList.contains('page-player')) return false;
    return true;
  }

  function play() {
    if (!bgmAllowed()) return;
    wantPlayWhileHidden = false;
    if (document.hidden) { wantPlayWhileHidden = true; hiddenPaused = true; return; }
    if (!ensureCtx()) return;
    resume();
    if (playing) { emit(); return; }
    if (randomMode) {
      trackId = pickRandomTrack();
      stepIndex = 0;
    }
    playing = true;
    stepIndex = 0;
    nextStepTime = ctx.currentTime + 0.06;
    if (schedTimer) clearInterval(schedTimer);
    schedTimer = setInterval(scheduler, TIMER_MS);
    emit();
  }

  function pause() {
    wantPlayWhileHidden = false;
    hiddenPaused = false;
    if (!playing) { emit(); return; }
    playing = false;
    if (schedTimer) { clearInterval(schedTimer); schedTimer = null; }
    if (ctx) { try { if (ctx.state === 'running') ctx.suspend(); } catch (e) { /* ignore */ } }
    emit();
  }

  function setTrack(id) {
    if (!bgmAllowed()) return;
    var ok = false;
    for (var i = 0; i < TRACKS.length; i++) if (TRACKS[i].id === id) ok = true;
    if (!ok) return;
    randomMode = false;
    if (id === trackId) { emit(); return; }
    trackId = id;
    stepIndex = 0;
    if (ctx) nextStepTime = ctx.currentTime + 0.05;
    emit();
  }

  function setRandom(on) {
    if (!bgmAllowed()) return;
    randomMode = on !== false;
    if (randomMode) {
      trackId = pickRandomTrack();
      stepIndex = 0;
      if (ctx) nextStepTime = ctx.currentTime + 0.05;
    }
    emit();
  }

  function setMuted(b) { muted = !!b; applyGains(); emit(); }
  function toggleMute() { setMuted(!muted); }
  function isMuted() { return muted; }

  function setVolume(v) {
    v = Number(v);
    if (!isFinite(v)) return;
    volume = Math.max(0, Math.min(1, v));
    applyGains();
    emit();
  }

  function unlock() {
    if (ensureCtx()) resume();
  }

  /* ---------------- 발음 (speechSynthesis) + BGM 덕킹 ---------------- */
  function synthApi() { return global.speechSynthesis || null; }

  function pickEnglishVoice(synth) {
    var list = [];
    try { list = synth.getVoices ? (synth.getVoices() || []) : []; } catch (e) { list = []; }
    var enUS = null, enAny = null;
    for (var i = 0; i < list.length; i++) {
      var v = list[i];
      var lang = String(v.lang || '').replace('_', '-').toLowerCase();
      if (lang === 'en-us' && !enUS) enUS = v;
      if (lang.indexOf('en') === 0 && !enAny) enAny = v;
    }
    return enUS || enAny || null;
  }

  function setDucking(on) {
    if (ducked === !!on) return;
    ducked = !!on;
    applyGains();
    emit();
  }

  function cancelSpeech() {
    if (speakSafetyTimer) { clearTimeout(speakSafetyTimer); speakSafetyTimer = null; }
    speaking = false;
    currentUtter = null;
    var synth = synthApi();
    if (synth) { try { synth.cancel(); } catch (e) { /* ignore */ } }
    setDucking(false);
  }

  function speak(text, onDone) {
    text = String(text == null ? '' : text);
    cancelSpeech();
    if (!text) { if (onDone) try { onDone(); } catch (e) { /* ignore */ } return false; }
    speakCount++;
    lastSpoken = text;
    setDucking(true);          // 발음 시작과 동시에 BGM 덕킹
    var synth = synthApi();
    var forced = null;         // 일시정지 우회용 타임아웃

    function finish() {
      if (forced) { clearTimeout(forced); forced = null; }
      if (speakSafetyTimer) { clearTimeout(speakSafetyTimer); speakSafetyTimer = null; }
      speaking = false;
      currentUtter = null;
      setDucking(false);
      if (onDone) { try { onDone(); } catch (e) { /* ignore */ } }
    }

    // 음성 합성이 없는 환경(또는 발음이 아예 시작되지 않을 때)을 위한 안전 타이머
    var estMs = Math.max(900, 420 + text.length * 95);
    speakSafetyTimer = setTimeout(function () {
      // 발화가 아직 큐에 남아 "speaking" 인데 끝나지 않은 경우를 대비 → 강제 종료
      finish();
    }, estMs + 1600);

    if (!synth || typeof global.SpeechSynthesisUtterance === 'undefined') {
      // 음성 합성 미지원: 잠깐의 덕킹만 유지하고 종료
      speaking = true;
      setTimeout(finish, 500);
      return false;
    }

    try {
      var u = new global.SpeechSynthesisUtterance(text);
      u.lang = SPEECH_LANG;
      u.rate = SPEECH_RATE;
      u.pitch = 1;
      u.volume = 1;
      var voice = pickEnglishVoice(synth);
      if (voice) u.voice = voice;
      u.onstart = function () { speaking = true; setDucking(true); emit(); };
      u.onend = finish;
      u.onerror = finish;
      currentUtter = u;
      speaking = true;
      emit();
      synth.speak(u);
      // 일부 브라우저(특히 백그라운드 탭)에서 시작이 지연되면 resume 으로 깨움
      forced = setTimeout(function () {
        try { if (synth.paused) synth.resume(); } catch (e) { /* ignore */ }
      }, 300);
      return true;
    } catch (e) {
      speaking = true;
      setTimeout(finish, 500);
      return false;
    }
  }

  /* ---------------- 효과음 ---------------- */
  function sfx(kind) {
    if (!ensureCtx()) return;
    resume();
    if (muted) return;                       // 음소거 상태 존중 (조용히 넘어감)
    if (ctx.state !== 'running') setTimeout(function () { sfx(kind); }, 120);
    var t = ctx.currentTime + 0.02;
    if (kind === 'correct') {
      // 반짝반짝 정답 소리 — 올라가는 3음 차임
      tone('triangle', mtof(72), t, 0.14, 0.8, { sfx: true, attack: 0.004 });
      tone('triangle', mtof(76), t + 0.075, 0.14, 0.8, { sfx: true, attack: 0.004 });
      tone('triangle', mtof(79), t + 0.15, 0.16, 0.85, { sfx: true, attack: 0.004 });
      tone('sine', mtof(84), t + 0.225, 0.34, 0.9, { sfx: true, attack: 0.004 });
      noise(t + 0.22, 0.16, 0.18, 6000, null, { sfx: true, attack: 0.01 });
    } else if (kind === 'wrong') {
      // 짧은 뿌잉 소리 — 내려가는 두 음
      tone('square', mtof(54), t, 0.10, 0.5, { sfx: true, lp: 1600 });
      tone('square', mtof(49), t + 0.085, 0.15, 0.5, { sfx: true, lp: 1400 });
    } else if (kind === 'countdown') {
      // 카운트다운 틱 — 또렷한 짧은 맑은 소리
      tone('sine', mtof(88), t, 0.07, 0.7, { sfx: true, attack: 0.002 });
      tone('sine', mtof(96), t, 0.05, 0.3, { sfx: true, attack: 0.002 });
    } else if (kind === 'timeup') {
      tone('sine', mtof(76), t, 0.12, 0.7, { sfx: true });
      tone('sine', mtof(71), t + 0.11, 0.18, 0.7, { sfx: true });
    } else if (kind === 'award') {
      // 시상 팡파르
      var seq = [72, 76, 79, 84, 79, 84, 88];
      var offs = [0, 0.11, 0.22, 0.33, 0.50, 0.61, 0.72];
      for (var i = 0; i < seq.length; i++) {
        tone('triangle', mtof(seq[i]), t + offs[i], 0.24, 0.8, { sfx: true, attack: 0.006 });
        tone('square', mtof(seq[i] + 12), t + offs[i], 0.12, 0.14, { sfx: true, lp: 4000 });
      }
      var ch = [72, 76, 79, 84];
      for (var j = 0; j < ch.length; j++) tone('sine', mtof(ch[j]), t + 0.86, 0.9, 0.5, { sfx: true, attack: 0.01, sustain: 0.5 });
      noise(t + 0.84, 0.5, 0.16, 5000, null, { sfx: true, attack: 0.02 });
    } else if (kind === 'click') {
      tone('sine', mtof(84), t, 0.05, 0.4, { sfx: true, attack: 0.002 });
    }
  }

  function debugState() {
    return {
      playing: playing,
      audible: !!(playing && ctx && ctx.state === 'running' && !muted),
      ctxState: ctx ? ctx.state : 'none',
      trackId: trackId,
      trackName: trackNameOf(trackId),
      bpm: bpmOf(trackId),
      randomMode: randomMode,
      muted: muted,
      volume: volume,
      masterVolume: MASTER_VOLUME,
      ducked: ducked,
      duckLevel: DUCK_LEVEL,
      bgmGain: bgmGain ? bgmGain.gain.value : null,
      speaking: speaking,
      speakCount: speakCount,
      lastSpoken: lastSpoken,
      speechLang: SPEECH_LANG,
      speechRate: SPEECH_RATE
    };
  }

  /* ---------------- BGM 컨트롤 패널 UI ---------------- */
  function refreshPanels() {
    panels = panels.filter(function (p) { return document.body.contains(p.el); });
    panels.forEach(function (p) {
      var btns = p.list.querySelectorAll('.bgm-track');
      for (var i = 0; i < btns.length; i++) {
        var tid = btns[i].getAttribute('data-track');
        var active = tid === '__random' ? randomMode : (!randomMode && tid === trackId);
        btns[i].classList.toggle('is-active', active);
        btns[i].setAttribute('aria-pressed', active ? 'true' : 'false');
      }
      var icon = p.muteBtn.querySelector('[data-icon]');
      if (icon) {
        var want = muted ? 'soundOff' : 'soundOn';
        if (icon.getAttribute('data-icon') !== want) {
          icon.setAttribute('data-icon', want);
          icon.removeAttribute('data-icon-done');
          if (global.ListenIcons) global.ListenIcons.mount(p.muteBtn);
        }
      }
      p.muteBtn.classList.toggle('is-muted', muted);
      p.muteBtn.setAttribute('aria-pressed', muted ? 'true' : 'false');
      if (p.status) {
        var txt = muted ? '음소거' : (playing ? (randomMode ? '랜덤 재생 중 · ' + trackNameOf(trackId) : '재생 중') : '정지');
        p.status.textContent = txt;
        p.status.className = 'bgm-status' + (playing && !muted ? ' is-playing' : '');
      }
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
    var rnd = document.createElement('button');
    rnd.type = 'button';
    rnd.className = 'bgm-track bgm-random';
    rnd.setAttribute('data-track', '__random');
    rnd.innerHTML = '<span class="bgm-track-name">랜덤</span><span class="bgm-track-bpm">기본</span>';
    rnd.addEventListener('click', function () { setRandom(true); });
    list.appendChild(rnd);
    TRACKS.forEach(function (t) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'bgm-track';
      b.setAttribute('data-track', t.id);
      b.innerHTML = '<span class="bgm-track-name">' + t.name + '</span><span class="bgm-track-bpm">' + t.bpm + ' BPM</span>';
      b.addEventListener('click', function () { setTrack(t.id); });
      list.appendChild(b);
    });
    container.appendChild(list);

    var row = document.createElement('div');
    row.className = 'bgm-row';
    row.innerHTML =
      '<button type="button" class="bgm-mute" data-bgm="mute" aria-label="음소거"><span data-icon="soundOn"></span></button>' +
      '<span class="bgm-hint">발음이 나오면 음악이 잠시 작아져요</span>';
    container.appendChild(row);

    var muteBtn = row.querySelector('[data-bgm="mute"]');
    muteBtn.addEventListener('click', function () { toggleMute(); });

    if (global.ListenIcons) global.ListenIcons.mount(container);
    panels.push({ el: container, muteBtn: muteBtn, status: container.querySelector('[data-bgm="status"]'), list: list });
    refreshPanels();
    return container;
  }

  /* 탭 숨김 시 즉시 정지, 돌아오면 직전 재생 의도에 따라 복귀 (+ AudioContext.resume) */
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) {
      if (playing && ctx) {
        hiddenPaused = true;
        if (schedTimer) { clearInterval(schedTimer); schedTimer = null; }
        try { if (ctx.state === 'running') ctx.suspend(); } catch (e) { /* ignore */ }
      }
      if (playing) { playing = false; refreshPanels(); }
      if (document.body) document.body.setAttribute('data-bgm', 'stopped' + (muted ? '+muted' : ''));
    } else {
      resume();                         // suspended / interrupted 모두 대응
      if (hiddenPaused || wantPlayWhileHidden) {
        hiddenPaused = false;
        wantPlayWhileHidden = false;
        playing = false;
        play();
      } else if (playing) {
        resume();
      }
      emit();
    }
  });
  window.addEventListener('pageshow', resume);
  window.addEventListener('focus', resume);

  /* 초기 트랙: 랜덤 모드의 첫 곡을 무작위로 골라 둠 */
  (function initTrack() {
    var idx = Math.floor(Math.random() * TRACKS.length);
    trackId = TRACKS[idx].id;
  })();

  global.ListenAudio = {
    TRACKS: TRACKS,
    MASTER_VOLUME: MASTER_VOLUME,
    SFX_VOLUME: SFX_VOLUME,
    DUCK_LEVEL: DUCK_LEVEL,
    SPEECH_LANG: SPEECH_LANG,
    SPEECH_RATE: SPEECH_RATE,
    play: play,
    pause: pause,
    stop: pause,
    setTrack: setTrack,
    setRandom: setRandom,
    getTrack: function () { return trackId; },
    isRandom: function () { return randomMode; },
    setMuted: setMuted,
    toggleMute: toggleMute,
    isMuted: isMuted,
    setVolume: setVolume,
    getVolume: function () { return volume; },
    isPlaying: function () { return playing; },
    isDucked: function () { return ducked; },
    isSpeaking: function () { return speaking; },
    unlock: unlock,
    resume: resume,
    bgmAllowed: bgmAllowed,
    speak: speak,
    cancelSpeech: cancelSpeech,
    sfx: sfx,
    debugState: debugState,
    onChange: onChange,
    mount: mount
  };
})(window);
