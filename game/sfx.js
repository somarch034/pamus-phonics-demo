/* ==========================================================================
   채움 게임관 1호 · 공용 칩튠 효과음 (Web Audio, 0 external deps)
   실시간 칠판(board/) · 폰 컨트롤러(room.js) 에서 사용. 실패해도 게임은 계속.
   ========================================================================== */
(function (global) {
  'use strict';
  var ctx = null;
  function getCtx() {
    try {
      if (!ctx) {
        var C = global.AudioContext || global.webkitAudioContext;
        if (!C) return null;
        ctx = new C();
      }
      if (ctx.state === 'suspended') ctx.resume();
      return ctx;
    } catch (e) { return null; }
  }
  function tone(freq, dur, opt) {
    opt = opt || {};
    var c = getCtx(); if (!c) return;
    try {
      var t0 = c.currentTime + (opt.delay || 0);
      var o = c.createOscillator(), g = c.createGain();
      o.type = opt.type || 'square';
      o.frequency.setValueAtTime(freq, t0);
      if (opt.slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(40, opt.slideTo), t0 + dur);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(opt.vol || 0.05, t0 + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      o.connect(g); g.connect(c.destination);
      o.start(t0); o.stop(t0 + dur + 0.02);
    } catch (e) { }
  }
  /* ======================================================================
     🎵 BGM — 뚱땅띵땅 코지 8비트 마림바 루프 (Web Audio 절차 합성 · MP3 없음 · 0원)
     · 108 BPM · 펜타토닉 멜로디(triangle) + 반짝 배음(sine) + 부드러운 베이스(triangle)
     · 마스터 볼륨 ~0.07 (매우 잔잔) · 발음 듣기(speechSynthesis) 중엔 자동으로 더 작게(duck)
     · 선생님 일시정지(B.paused) 중엔 자동 음소거
     ====================================================================== */
  var N = { C3: 130.81, D3: 146.83, E3: 164.81, G2: 98.00, A2: 110.00, C4: 261.63, D4: 293.66, E4: 329.63, G4: 392.00, A4: 440.00, C5: 523.25, D5: 587.33, E5: 659.25, G5: 783.99 };
  var BGM_BEAT = 60 / 108;
  var BGM_STEP = BGM_BEAT / 2;          // 8분음표
  var BGM_MASTER = 0.07;
  var BGM_DUCK = 0.022;
  var MELODY = [
    N.E5, 0, N.G5, N.E5, N.D5, 0, N.C5, N.D5,
    N.E5, 0, N.D5, N.C5, N.A4, 0, N.C5, 0,
    N.G4, N.A4, N.C5, N.D5, N.E5, 0, N.D5, N.C5,
    N.A4, 0, N.G4, N.A4, N.C5, 0, 0, 0
  ];
  var BASS = [
    N.C3, 0, N.G2, 0, N.A2, 0, N.G2, 0,
    N.C3, 0, N.G2, 0, N.A2, 0, N.D3, 0,
    N.C3, 0, N.G2, 0, N.A2, 0, N.G2, 0,
    N.A2, 0, N.G2, 0, N.C3, 0, 0, 0
  ];
  var bgm = { on: false, started: false, paused: false, ducked: false, softDucked: false, step: 0, nextTime: 0, timer: null, gainNode: null };

  function bgmApplyGain() {
    if (!bgm.gainNode || !ctx) return;
    var hidden = (typeof document !== 'undefined') && document.hidden;
    var duck = bgm.ducked || bgm.softDucked;   // 발음 듣기 중이거나 말하기 문제 모달이 열려 있으면 ~0.02 로 속삭이듯
    var target = (bgm.on && bgm.started && !bgm.paused && !hidden) ? (duck ? BGM_DUCK : BGM_MASTER) : 0;
    try { bgm.gainNode.gain.setTargetAtTime(target, ctx.currentTime, 0.12); }
    catch (e) { try { bgm.gainNode.gain.value = target; } catch (e2) { } }
  }
  function bgmNote(freq, t, dur, vol, type) {
    var c = getCtx(); if (!c || !freq || !bgm.gainNode) return;
    try {
      var o = c.createOscillator(), g = c.createGain();
      o.type = type || 'triangle';
      o.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vol, t + 0.018);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); g.connect(bgm.gainNode);
      o.start(t); o.stop(t + dur + 0.03);
    } catch (e) { }
  }
  function bgmTick() {
    var c = ctx;
    if (!c || !bgm.on || !bgm.started || !bgm.gainNode) return;
    try { bgm.ducked = !!(global.speechSynthesis && global.speechSynthesis.speaking); } catch (e) { bgm.ducked = false; }
    bgmApplyGain();
    if (bgm.paused || ((typeof document !== 'undefined') && document.hidden)) {
      bgm.nextTime = Math.max(bgm.nextTime, c.currentTime + 0.12);
      return;
    }
    if (bgm.nextTime < c.currentTime - 0.3) bgm.nextTime = c.currentTime + 0.06;   // 탭이 멈췄다 돌아오면 재정렬
    var horizon = c.currentTime + 0.38;
    var guard = 0;
    while (bgm.nextTime < horizon && guard++ < 12) {
      var i = bgm.step % MELODY.length;
      var mf = MELODY[i];
      if (mf) {
        bgmNote(mf, bgm.nextTime, BGM_STEP * 1.35, 0.55, 'triangle');     // 뚱땅 마림바
        bgmNote(mf * 2, bgm.nextTime, BGM_STEP * 0.55, 0.09, 'sine');      // 띵- 반짝 배음
      }
      var bf = BASS[i];
      if (bf) bgmNote(bf, bgm.nextTime, BGM_STEP * 1.9, 0.45, 'triangle'); // 둥둥 베이스
      bgm.step++;
      bgm.nextTime += BGM_STEP;
    }
  }
  function bgmStart() {
    if (!bgm.on) return;
    var c = getCtx(); if (!c) return;
    if (!bgm.gainNode) {
      try {
        bgm.gainNode = c.createGain();
        bgm.gainNode.gain.value = 0;
        bgm.gainNode.connect(c.destination);
      } catch (e) { bgm.gainNode = null; return; }
    }
    if (!bgm.started) {
      bgm.started = true;
      bgm.step = 0;
      bgm.nextTime = c.currentTime + 0.12;
    }
    if (!bgm.timer) bgm.timer = setInterval(bgmTick, 90);
    bgmApplyGain();
    bgmTick();
  }
  function bgmStop() {
    if (bgm.timer) { clearInterval(bgm.timer); bgm.timer = null; }
    bgm.started = false;
    if (bgm.gainNode && ctx) { try { bgm.gainNode.gain.setTargetAtTime(0, ctx.currentTime, 0.08); } catch (e) { } }
  }
  function bgmEnable(on) {
    bgm.on = !!on;
    if (bgm.on) { if (ctx) bgmStart(); }
    else bgmStop();
    return bgm.on;
  }
  function bgmPause(p) {
    bgm.paused = !!p;
    if (bgm.on && ctx) bgmApplyGain();
  }
  /* 말하기(마이크) 문제 모달이 열려 있는 동안 BGM 을 ~0.02 로 자동 감쇠 (음성인식 방해 방지) */
  function bgmDuck(on) {
    bgm.softDucked = !!on;
    if (bgm.on && ctx) bgmApplyGain();
  }
  function bgmDebug() {
    return {
      on: bgm.on, started: bgm.started, paused: bgm.paused, ducked: bgm.ducked || bgm.softDucked, softDucked: bgm.softDucked, step: bgm.step,
      ctx: ctx ? ctx.state : null, gain: bgm.gainNode && ctx ? bgm.gainNode.gain.value : null, timer: !!bgm.timer
    };
  }

  var sfx = {
    warm: function () { ctx = getCtx(); if (bgm.on && !bgm.started) bgmStart(); else if (bgm.on) bgmApplyGain(); },
    blip: function () {
      tone(880, 0.07, { type: 'triangle', vol: 0.06 });
      tone(1318, 0.11, { type: 'triangle', vol: 0.06, delay: 0.075 });
    },
    pop: function () { tone(660, 0.05, { type: 'square', vol: 0.045, slideTo: 990 }); },
    tick: function () { tone(920, 0.04, { type: 'square', vol: 0.028 }); },
    hop: function () { tone(520, 0.085, { type: 'triangle', vol: 0.07, slideTo: 820 }); },
    land: function () { tone(240, 0.07, { type: 'square', vol: 0.05 }); tone(380, 0.07, { type: 'square', vol: 0.045, delay: 0.055 }); },
    dice: function () { for (var i = 0; i < 5; i++) tone(170 + Math.random() * 150, 0.05, { type: 'square', vol: 0.04, delay: i * 0.09 }); },
    diceRattle: function () {
      for (var i = 0; i < 13; i++) tone(150 + Math.random() * 230, 0.045, { type: 'square', vol: 0.042, delay: i * 0.058 });
      for (var j = 0; j < 4; j++) tone(90 + Math.random() * 60, 0.07, { type: 'triangle', vol: 0.05, delay: i * 0.058 + j * 0.19 });
    },
    whoosh: function () {
      tone(240, 0.26, { type: 'sawtooth', vol: 0.045, slideTo: 1500 });
      tone(520, 0.2, { type: 'triangle', vol: 0.05, slideTo: 1900, delay: 0.04 });
    },
    correct: function () {
      [523, 659, 784, 1046].forEach(function (f, i) { tone(f, 0.11, { type: 'square', vol: 0.05, delay: i * 0.085 }); });
      tone(1318, 0.24, { type: 'triangle', vol: 0.055, delay: 0.35 });
    },
    wrong: function () { tone(420, 0.42, { type: 'sawtooth', vol: 0.045, slideTo: 110 }); tone(210, 0.42, { type: 'square', vol: 0.03, slideTo: 85 }); },
    bonus: function () { [880, 1174, 1568].forEach(function (f, i) { tone(f, 0.09, { type: 'triangle', vol: 0.06, delay: i * 0.07 }); }); },
    /* ---- 게임 옵션 4종 아케이드 효과음 ---- */
    letterSlam: function () {
      tone(150, 0.22, { type: 'square', vol: 0.085, slideTo: 52 });
      tone(86, 0.26, { type: 'triangle', vol: 0.11, slideTo: 42 });
      tone(700, 0.035, { type: 'square', vol: 0.05, slideTo: 180 });
      tone(1250, 0.03, { type: 'triangle', vol: 0.04, delay: 0.008 });
    },
    boing: function () {
      tone(520, 0.16, { type: 'triangle', vol: 0.07, slideTo: 190 });
      tone(260, 0.2, { type: 'square', vol: 0.035, slideTo: 130, delay: 0.05 });
    },
    stamp: function () {
      tone(180, 0.14, { type: 'square', vol: 0.08, slideTo: 70 });
      tone(70, 0.2, { type: 'triangle', vol: 0.1, slideTo: 45 });
      [1046, 1318, 1568, 2093].forEach(function (f, i) { tone(f, 0.09, { type: 'triangle', vol: 0.05, delay: 0.06 + i * 0.055 }); });
    },
    dance: function () {
      var seq = [523, 659, 784, 659, 784, 988, 1046, 1318];
      seq.forEach(function (f, i) { tone(f, 0.085, { type: 'square', vol: 0.04, delay: 0.02 + i * 0.075 }); });
      seq.forEach(function (f, i) { tone(f / 2, 0.07, { type: 'triangle', vol: 0.05, delay: 0.02 + i * 0.075 }); });
    },
    firework: function () {
      tone(120, 0.18, { type: 'square', vol: 0.07, slideTo: 50 });
      for (var i = 0; i < 10; i++) tone(900 + Math.random() * 900, 0.04, { type: 'square', vol: 0.035, delay: 0.05 + i * 0.06 });
    },
    win: function () {
      var seq = [523, 523, 659, 784, 880, 1046, 1318];
      seq.forEach(function (f, i) { tone(f, 0.16, { type: 'square', vol: 0.05, delay: i * 0.13 }); });
      tone(1568, 0.5, { type: 'triangle', vol: 0.055, delay: seq.length * 0.13 });
    }
  };
  sfx.bgmEnable = bgmEnable;
  sfx.bgmPause = bgmPause;
  sfx.bgmDuck = bgmDuck;
  sfx.bgmIsOn = function () { return bgm.on; };
  sfx.bgmDebug = bgmDebug;
  global.ChaeumSfx = sfx;
})(window);
