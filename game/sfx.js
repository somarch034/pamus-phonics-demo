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
  var sfx = {
    warm: function () { getCtx(); },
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
    win: function () {
      var seq = [523, 523, 659, 784, 880, 1046, 1318];
      seq.forEach(function (f, i) { tone(f, 0.16, { type: 'square', vol: 0.05, delay: i * 0.13 }); });
      tone(1568, 0.5, { type: 'triangle', vol: 0.055, delay: seq.length * 0.13 });
    }
  };
  global.ChaeumSfx = sfx;
})(window);
