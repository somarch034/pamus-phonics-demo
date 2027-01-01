/*!
 * 단어 퍼즐 조립 (Word Puzzle) · 배경음악 & 효과음 (Web Audio API 절차 합성)
 * ------------------------------------------------------------
 * - 외부 음원 파일 / MP3 0개. 모든 소리를 브라우저 Web Audio API 로 절차 합성합니다.
 * - BGM 5곡 (기본 = 랜덤 곡), 마스터 볼륨 0.03 (잔잔), 음소거 토글 · 곡 선택 UI
 *     1. 뚱땅 마림바   · 108 BPM
 *     2. 오락실 칩튠   · 138 BPM
 *     3. 서커스 바운스 · 126 BPM
 *     4. 우쿨렐레 팡   · 104 BPM
 *     5. 아기 오리 행진 · 120 BPM
 * - 복귀 시 AudioContext.resume() : state 가 'suspended' / 'interrupted' 모두 대응.
 *   음소거 상태이면 소리를 되살리지 않고(존중), 음소거를 풀면 그때 이어서 재생합니다.
 * - 탭 숨김(document.hidden) 시 즉시 정지, 돌아오면 직전 재생 의도에 따라 복귀.
 * - 효과음: ChaeumPuzzleAudio.sfx('tap' | 'complete' | 'wrong' | 'tick' | 'award' | 'pop')
 *
 * 사용법:
 *   ChaeumPuzzleAudio.play(); ChaeumPuzzleAudio.pause();
 *   ChaeumPuzzleAudio.setTrack('chiptune'); ChaeumPuzzleAudio.randomTrack();
 *   ChaeumPuzzleAudio.toggleMute(); ChaeumPuzzleAudio.mount(containerEl);
 */
(function (global) {
  'use strict';

  var TRACKS = [
    { id: 'marimba', name: '뚱땅 마림바', bpm: 108 },
    { id: 'chiptune', name: '오락실 칩튠', bpm: 138 },
    { id: 'circus', name: '서커스 바운스', bpm: 126 },
    { id: 'ukulele', name: '우쿨렐레 팡', bpm: 104 },
    { id: 'duck', name: '아기 오리 행진', bpm: 120 }
  ];

  var MASTER_VOLUME = 0.03;      // 잔잔한 기본 마스터 볼륨
  var SFX_VOLUME = 0.22;         // 효과음 기준 볼륨 (음소거 시 0)
  var LOOKAHEAD = 0.14;
  var TIMER_MS = 30;

  var ctx = null;
  var master = null;
  var sfxBus = null;
  var noiseBuf = null;

  var trackId = pickRandomTrack();
  var muted = false;
  var volume = 1;
  var playing = false;
  var wantPlayWhileHidden = false;
  var hiddenPaused = false;
  var stepIndex = 0;
  var nextStepTime = 0;
  var schedTimer = null;
  var panels = [];
  var changeListeners = [];

  function rnd(n) { return Math.floor(Math.random() * n); }
  function pickRandomTrack(exclude) {
    var pool = TRACKS.filter(function (t) { return t.id !== exclude; });
    return pool[rnd(pool.length)].id;
  }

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
  var UKE_CHORDS = [[60, 64, 67, 72], [59, 62, 67, 71], [57, 60, 64, 69], [57, 60, 65, 69]];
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

  /* 5) 아기 오리 행진 · 120 BPM · F 장조 (F | C | F | C7) */
  var DUCK_LEAD = parseSeq(
    'F5 . A5 . C6 . A5 . F5 . G5 . A5 . . . ' +
    'E5 . G5 . C6 . G5 . E5 . F5 . G5 . . . ' +
    'F5 . A5 . C6 . D6 . C6 . A5 . F5 . . . ' +
    'E5 . G5 . C6 . Bb5 . A5 . G5 . E5 . . .'
  );
  var DUCK_BASS = parseSeq(
    'F3 . . . C4 . . . F3 . . . C4 . . . ' +
    'C3 . . . G3 . . . C3 . . . G3 . . . ' +
    'F3 . . . C4 . . . F3 . . . C4 . . . ' +
    'C3 . . . G3 . . . C3 . . . . . . .'
  );
  var DUCK_PAH = parseSeq(
    '. . A4 . . . C5 . . . A4 . . . C5 . ' +
    '. . G4 . . . E5 . . . G4 . . . E5 . ' +
    '. . A4 . . . C5 . . . A4 . . . C5 . ' +
    '. . G4 . . . E5 . . . G4 . . . Bb4 .'
  );

  /* ---------------- 오디오 엔진 ---------------- */

  function gainValue() { return muted ? 0 : MASTER_VOLUME * volume; }
  function applyGain() {
    if (master && ctx) {
      try { master.gain.setTargetAtTime(gainValue(), ctx.currentTime, 0.02); }
      catch (e) { master.gain.value = gainValue(); }
    }
    if (sfxBus && ctx) {
      try { sfxBus.gain.setTargetAtTime(muted ? 0 : SFX_VOLUME, ctx.currentTime, 0.02); }
      catch (e) { sfxBus.gain.value = muted ? 0 : SFX_VOLUME; }
    }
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
      sfxBus = ctx.createGain();
      sfxBus.gain.value = muted ? 0 : SFX_VOLUME;
      sfxBus.connect(ctx.destination);
      return true;
    } catch (e) { ctx = null; master = null; sfxBus = null; return false; }
  }

  /* suspended / interrupted 모두 대응. 음소거 상태면 소리를 되살리지 않음 */
  function resumeCtx(force) {
    if (!ctx) return;
    if (muted && !force) return;          // 음소거 존중
    try {
      if (ctx.state === 'suspended' || ctx.state === 'interrupted') {
        var p = ctx.resume();
        if (p && typeof p.catch === 'function') p.catch(function () { /* 사용자 제스처 전에는 거부될 수 있음 */ });
      }
    } catch (e) { /* ignore */ }
  }

  function tone(type, freq, t, dur, peak, opt) {
    if (!ctx) return;
    opt = opt || {};
    var dest = opt.bus || master;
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
    } catch (e) { /* ignore */ }
  }

  function noise(t, dur, peak, hp, lp, bus) {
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
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(Math.max(peak, 0.0002), t + 0.002);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      var out = src;
      if (hp) { var f1 = ctx.createBiquadFilter(); f1.type = 'highpass'; f1.frequency.value = hp; out.connect(f1); out = f1; }
      if (lp) { var f2 = ctx.createBiquadFilter(); f2.type = 'lowpass'; f2.frequency.value = lp; out.connect(f2); out = f2; }
      out.connect(g);
      g.connect(bus || master);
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
    } else if (trackId === 'duck') {
      var l5 = DUCK_LEAD[s]; if (l5) marimbaNote(l5, t, 0.46, false);
      var b5 = DUCK_BASS[s]; if (b5) tone('triangle', mtof(b5), t, 0.2, 0.42, { attack: 0.008, sustain: 0.6 });
      var p5 = DUCK_PAH[s]; if (p5) chipNote(p5, t, 0.08, 0.12, 'triangle');
      if (inBar === 0 || inBar === 8) noise(t, 0.05, 0.12, 180, 2200);
      if (inBar % 4 === 2) noise(t, 0.025, 0.05, 6000, null);
    }
  }

  function bpmOf(id) {
    for (var i = 0; i < TRACKS.length; i++) if (TRACKS[i].id === id) return TRACKS[i].bpm;
    return 108;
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

  /* ---------------- 효과음 ---------------- */

  function sfx(kind) {
    if (!ensureCtx()) return;
    if (muted) return;
    resumeCtx();
    var t = ctx.currentTime + 0.01;
    var bus = sfxBus || master;
    try {
      if (kind === 'tap') {
        tone('sine', 680, t, 0.07, 0.6, { attack: 0.002, bus: bus });
        noise(t, 0.02, 0.2, 3200, null, bus);
      } else if (kind === 'pop') {
        tone('triangle', 520, t, 0.08, 0.55, { attack: 0.002, toFreq: 760, bus: bus });
      } else if (kind === 'wrong') {
        tone('sawtooth', 200, t, 0.16, 0.5, { attack: 0.004, toFreq: 130, lp: 900, bus: bus });
        tone('square', 150, t + 0.02, 0.14, 0.3, { attack: 0.004, lp: 700, bus: bus });
      } else if (kind === 'complete') {
        var notes = [72, 76, 79, 84];
        for (var i = 0; i < notes.length; i++) marimbaSfx(notes[i], t + i * 0.07, 0.7);
      } else if (kind === 'tick') {
        tone('square', 880, t, 0.045, 0.35, { attack: 0.001, bus: bus });
      } else if (kind === 'award') {
        var fan = [72, 72, 72, 76, 79, 84, 79, 84];
        var offs = [0, 0.12, 0.24, 0.36, 0.48, 0.62, 0.82, 0.98];
        for (var j = 0; j < fan.length; j++) {
          tone('triangle', mtof(fan[j]), t + offs[j], 0.22, 0.6, { attack: 0.005, bus: bus });
          tone('square', mtof(fan[j]), t + offs[j], 0.12, 0.22, { attack: 0.005, lp: 3200, bus: bus });
        }
      }
    } catch (e) { /* ignore */ }
  }
  function marimbaSfx(midi, t, peak) {
    var f = mtof(midi);
    var bus = sfxBus || master;
    tone('sine', f, t, 0.28, 0.6 * peak, { attack: 0.003, bus: bus });
    tone('sine', f * 3.98, t, 0.07, 0.16 * peak, { attack: 0.002, bus: bus });
  }

  /* ---------------- 공개 API ---------------- */

  function emit() {
    refreshPanels();
    if (document.body) document.body.setAttribute('data-bgm', (playing ? 'playing' : 'stopped') + (muted ? '+muted' : ''));
    var st = debugState();
    changeListeners.forEach(function (fn) { try { fn(st); } catch (e) { /* ignore */ } });
  }
  function onChange(fn) { if (typeof fn === 'function') changeListeners.push(fn); }

  function bgmDisabled() { return !!global.CHAEUM_PUZZLE_NO_BGM; }
  function play() {
    if (bgmDisabled()) return;   /* 학생 폰: 노래(BGM) 금지 — 효과음만 */
    wantPlayWhileHidden = false;
    if (document.hidden) { wantPlayWhileHidden = true; hiddenPaused = true; return; }
    if (!ensureCtx()) return;
    resumeCtx(true);
    if (playing) { emit(); return; }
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
    var ok = false;
    for (var i = 0; i < TRACKS.length; i++) if (TRACKS[i].id === id) ok = true;
    if (!ok) return;
    trackId = id;
    stepIndex = 0;
    if (ctx) nextStepTime = ctx.currentTime + 0.05;
    emit();
  }
  function randomTrack() {
    var next = pickRandomTrack(trackId);
    setTrack(next);
    return next;
  }

  function setMuted(b) {
    muted = !!b;
    applyGain();
    if (!muted && playing) resumeCtx(true);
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
    if (bgmDisabled()) return;
    if (!ensureCtx()) return;
    if (playing) resumeCtx();
  }

  function debugState() {
    return {
      playing: playing,
      audible: !!(playing && ctx && ctx.state === 'running' && !muted),
      ctxState: ctx ? ctx.state : 'none',
      trackId: trackId,
      bpm: bpmOf(trackId),
      muted: muted,
      volume: volume,
      masterVolume: MASTER_VOLUME
    };
  }

  /* ---------------- BGM 컨트롤 패널 UI ---------------- */

  function refreshPanels() {
    panels = panels.filter(function (p) { return document.body && document.body.contains(p.el); });
    panels.forEach(function (p) {
      var btns = p.list.querySelectorAll('.bgm-track');
      for (var i = 0; i < btns.length; i++) {
        var on = btns[i].getAttribute('data-track') === trackId;
        btns[i].classList.toggle('is-active', on);
        btns[i].setAttribute('aria-pressed', on ? 'true' : 'false');
      }
      var icon = p.muteBtn.querySelector('[data-icon]');
      if (icon) {
        var want = muted ? 'soundOff' : 'soundOn';
        if (icon.getAttribute('data-icon') !== want) {
          icon.setAttribute('data-icon', want);
          icon.removeAttribute('data-icon-done');
          if (global.ChaeumPuzzleIcons) global.ChaeumPuzzleIcons.mount(p.muteBtn);
        }
      }
      p.muteBtn.classList.toggle('is-muted', muted);
      p.muteBtn.setAttribute('aria-pressed', muted ? 'true' : 'false');
      if (p.status) {
        p.status.textContent = muted ? '음소거' : (playing ? '재생 중' : '정지');
        p.status.className = 'bgm-status' + (playing && !muted ? ' is-playing' : '');
      }
      if (p.vol && document.activeElement !== p.vol) p.vol.value = String(Math.round(volume * 100));
    });
  }

  function mount(container) {
    if (!container) return null;
    container.innerHTML = '';
    container.classList.add('bgm-panel');

    var head = document.createElement('div');
    head.className = 'bgm-head';
    head.innerHTML = '<span class="bgm-title"><span data-icon="music"></span><b>배경음악</b></span><span class="bgm-status" data-bgm="status">정지</span>';
    container.appendChild(head);

    var list = document.createElement('div');
    list.className = 'bgm-tracks';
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
      '<input type="range" min="0" max="100" step="1" class="bgm-vol" data-bgm="vol" aria-label="배경음악 볼륨">' +
      '<button type="button" class="bgm-random" data-bgm="random" aria-label="랜덤 곡"><span data-icon="refresh"></span>랜덤</button>';
    container.appendChild(row);

    var muteBtn = row.querySelector('[data-bgm="mute"]');
    muteBtn.addEventListener('click', function () { toggleMute(); });
    var vol = row.querySelector('[data-bgm="vol"]');
    vol.value = String(Math.round(volume * 100));
    vol.addEventListener('input', function () { setVolume(Number(vol.value) / 100); });
    var randBtn = row.querySelector('[data-bgm="random"]');
    randBtn.addEventListener('click', function () { randomTrack(); });

    if (global.ChaeumPuzzleIcons) global.ChaeumPuzzleIcons.mount(container);
    panels.push({ el: container, muteBtn: muteBtn, vol: vol, status: container.querySelector('[data-bgm="status"]'), list: list });
    refreshPanels();
    return container;
  }

  /* 탭 숨김 시 즉시 정지, 돌아오면 직전 재생 의도에 따라 복귀 */
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) {
      if (playing && ctx) {
        hiddenPaused = true;
        if (schedTimer) { clearInterval(schedTimer); schedTimer = null; }
        try { if (ctx.state === 'running') ctx.suspend(); } catch (e) { /* ignore */ }
      }
      if (playing) { playing = false; refreshPanels(); }
      if (document.body) document.body.setAttribute('data-bgm', 'stopped' + (muted ? '+muted' : ''));
    } else if (hiddenPaused || wantPlayWhileHidden) {
      hiddenPaused = false;
      wantPlayWhileHidden = false;
      playing = false;
      play();
    } else {
      resumeCtx();   // iOS 가 interrupted 상태로 되돌린 경우
    }
  });
  /* 페이지 복귀(focus / pageshow)와 사용자 제스처에서 AudioContext.resume() */
  global.addEventListener('focus', function () { resumeCtx(); });
  global.addEventListener('pageshow', function () { resumeCtx(); });
  document.addEventListener('pointerdown', function () { if (playing) resumeCtx(); }, true);
  document.addEventListener('keydown', function () { if (playing) resumeCtx(); }, true);

  global.ChaeumPuzzleAudio = {
    TRACKS: TRACKS,
    MASTER_VOLUME: MASTER_VOLUME,
    SFX_VOLUME: SFX_VOLUME,
    play: play,
    pause: pause,
    stop: pause,
    setTrack: setTrack,
    getTrack: function () { return trackId; },
    randomTrack: randomTrack,
    setMuted: setMuted,
    toggleMute: toggleMute,
    isMuted: function () { return muted; },
    setVolume: setVolume,
    getVolume: function () { return volume; },
    isPlaying: function () { return playing; },
    unlock: unlock,
    resumeCtx: resumeCtx,
    sfx: sfx,
    debugState: debugState,
    onChange: onChange,
    mount: mount
  };
})(window);
