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
     🎵 BGM — 0원 절차 합성 루프 4종 (Web Audio 만으로 합성 · MP3 없음 · 0원)
       1) 🎵 뚱땅 마림바   (기본 · 108 BPM · 잔잔한 펜타토닉 마림바)
       2) 🕹 오락실 칩튠   (138 BPM · 통통 튀는 레트로 아케이드 스퀘어/트라이앵글)
       3) 🎪 서커스 바운스 (126 BPM · 옴-파 옴-파 서커스 스타카토 행진)
       4) 🌴 우쿨렐레 팡   (104 BPM · 햇살 통통 튀는 트로피컬 피치카토/플럭)
     · 마스터 볼륨 ~0.03 (12-31 기본 하향 · 교실에서 은은하게) · 발음 듣기(speechSynthesis)/말하기 모달 중엔 ~0.009 로 자동 duck
     · 선생님 일시정지(B.paused) · 탭 숨김 · 🔇 토글 중엔 자동 음소거
     ====================================================================== */
  var N = { C3: 130.81, D3: 146.83, E3: 164.81, G2: 98.00, A2: 110.00, C4: 261.63, D4: 293.66, E4: 329.63, G4: 392.00, A4: 440.00, C5: 523.25, D5: 587.33, E5: 659.25, G5: 783.99 };
  var BGM_MASTER = 0.03;   // 🔉 2026-12-31 기본 BGM 하향 (0.07 → 0.03 · 수업 방해 없이 은은하게)
  var BGM_DUCK = 0.009;    // 발음 듣기·말하기 중 자동 감쇠 (0.022 → 0.009)
  var BGM_MIC_MUTE = 0.0001;   // 🎤 음성인식 중 — 아이폰 Safari 마이크 보호용 완전 음소거
  var micMuted = false;

  /* 음이름("E5") → 주파수(Hz). 시퀀스 문자열: 음이름 · '.'=쉼표 · '|'=무시 */
  var _PC = { C: 0, 'C#': 1, D: 2, 'D#': 3, E: 4, F: 5, 'F#': 6, G: 7, 'G#': 8, A: 9, 'A#': 10, B: 11 };
  function nf(name) {
    var m = /^([A-G]#?)(\d)$/.exec(String(name));
    if (!m) return 0;
    var semi = _PC[m[1]] + (parseInt(m[2], 10) - 4) * 12 - 9;   // A4 = 440Hz
    return 440 * Math.pow(2, semi / 12);
  }
  function seq(str) {
    return String(str).replace(/\|/g, ' ').split(/\s+/).filter(Boolean).map(function (tk) { return tk === '.' ? 0 : nf(tk); });
  }

  /* ---------- 1) 🎵 뚱땅 마림바 (기본) ------------------------------------ */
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
  function voiceMarimba(t, i, sd) {
    var mf = MELODY[i];
    if (mf) {
      bgmNote(mf, t, sd * 1.35, 0.55, 'triangle');     // 뚱땅 마림바
      bgmNote(mf * 2, t, sd * 0.55, 0.09, 'sine');      // 띵- 반짝 배음
    }
    var bf = BASS[i];
    if (bf) bgmNote(bf, t, sd * 1.9, 0.45, 'triangle'); // 둥둥 베이스
  }

  /* ---------- 2) 🕹 오락실 칩튠 (138 BPM · 8분음표 64스텝) ---------------- */
  var ARCADE_MEL = seq(
    'C5 E5 G5 E5  C5 E5 G5 C6  A5 G5 E5 G5  A5 . G5 .  ' +
    'F5 A5 C6 A5  F5 A5 C6 A5  G5 B5 D6 B5  G5 . D5 G5  ' +
    'C5 E5 G5 E5  C5 E5 G5 C6  A5 G5 E5 D5  C5 D5 E5 G5  ' +
    'A5 F5 E5 C5  D5 E5 F5 G5  E5 D5 C5 .   . . C5 .');
  var ARCADE_BASS = seq(
    'C3 . C3 G2  C3 . C3 G2  A2 . A2 E3  A2 . A2 E3  ' +
    'F2 . F2 C3  F2 . F2 C3  G2 . G2 D3  G2 . G2 D3  ' +
    'C3 . C3 G2  C3 . C3 G2  A2 . A2 E3  A2 . A2 E3  ' +
    'F2 . F2 C3  G2 . G2 D3  C3 . C3 G2  C3 . C3 C3');
  function voiceArcade(t, i, sd) {
    var mf = ARCADE_MEL[i];
    if (mf) {
      bgmNote(mf, t, sd * 0.92, 0.17, 'square', 0.006);     // 통통 칩튠 리드 (사각파는 살짝만 — 찌르지 않게)
      bgmNote(mf, t, sd * 0.95, 0.24, 'triangle', 0.006);   // 몸통을 만드는 부드러운 톤
    }
    var bf = ARCADE_BASS[i];
    if (bf) bgmNote(bf, t, sd * 1.5, 0.42, 'triangle', 0.006);
    if (i % 4 === 2) bgmNote(1200, t, 0.04, 0.022, 'square', 0.002);   // 툭- 아케이드 하이햇
  }

  /* ---------- 3) 🎪 서커스 바운스 (126 BPM · 옴-파 옴-파 64스텝) --------- */
  var CIRCUS_MEL = seq(
    'G4 . C5 G4  E5 . D5 C5  D5 . B4 G4  C5 . . .  ' +
    'E5 . E5 D5  C5 . G4 C5  D5 E5 F5 D5  C5 . . .  ' +
    'G4 . C5 G4  E5 . G5 E5  F5 . D5 B4  C5 . . .  ' +
    'A4 . F4 A4  C5 . A4 .   G4 . B4 D5  C5 . . .');
  var _cC = seq('E4 G4'), _cF = seq('F4 A4'), _cG = seq('D4 G4');
  var CIRCUS_PAH = [_cC, _cC, _cC, _cC, _cF, _cC, _cC, _cC, _cG, _cG, _cG, _cG, _cF, _cG, _cC, _cC];
  var CIRCUS_OOM = seq('C3 G2 C3 G2 F2 C3 C3 G2 G2 D3 G2 D3 F2 G2 C3 G2');
  function voiceCircus(t, i, sd) {
    var mf = CIRCUS_MEL[i];
    if (mf) {
      bgmNote(mf, t, sd * 0.6, 0.15, 'square', 0.005);         // 경쾌한 스타카토 리드 (살짝만)
      bgmNote(mf, t, sd * 0.62, 0.22, 'triangle', 0.005);
    }
    if (i % 4 === 0) {
      var oom = CIRCUS_OOM[(i / 4) % CIRCUS_OOM.length];
      if (oom) bgmNote(oom, t, sd * 0.95, 0.5, 'triangle', 0.012);   // 옴!
    }
    if (i % 4 === 2) {
      var ch = CIRCUS_PAH[Math.floor(i / 4) % CIRCUS_PAH.length] || _cC;
      for (var k = 0; k < ch.length; k++) bgmNote(ch[k], t + k * 0.008, sd * 0.5, 0.17, 'triangle', 0.006);   // 파!
    }
  }

  /* ---------- 4) 🌴 우쿨렐레 팡 (104 BPM · 트로피컬 플럭 64스텝) ---------- */
  var UKU_MEL = seq(
    'E5 . C5 E5  G5 . E5 C5  A4 C5 E5 .  D5 C5 A4 .  ' +
    'C5 . A4 C5  D5 F5 D5 C5  D5 E5 D5 .  G4 . D5 .  ' +
    'E5 . C5 E5  G5 . A5 G5  E5 . C5 A4  C5 D5 E5 .  ' +
    'C5 . A4 C5  D5 F5 E5 D5  C5 . A4 C5  G4 . . .');
  var _uC = seq('E4 G4 C5'), _uAm = seq('E4 A4 C5'), _uF = seq('F4 A4 C5'), _uG = seq('D4 G4 B4');
  var UKU_PAH = [_uC, _uAm, _uF, _uG, _uC, _uAm, _uF, _uG];
  var UKU_BASS = seq('C3 G2 A2 E3 F2 C3 G2 D3 C3 G2 A2 E3 F2 C3 G2 D3');
  function voiceUkulele(t, i, sd) {
    var mf = UKU_MEL[i];
    if (mf) {
      bgmNote(mf, t, sd * 1.25, 0.42, 'triangle', 0.004);     // 톡- 우쿨렐레 플럭
      bgmNote(mf * 2, t, sd * 0.5, 0.06, 'sine', 0.003);
    }
    var bar = Math.floor(i / 8) % UKU_PAH.length;
    if (i % 8 === 0) bgmNote(UKU_BASS[bar * 2], t, sd * 1.4, 0.42, 'triangle', 0.004);
    if (i % 8 === 4) bgmNote(UKU_BASS[bar * 2 + 1], t, sd * 1.4, 0.38, 'triangle', 0.004);
    if (i % 4 === 2) {
      var ch = UKU_PAH[bar];
      for (var k = 0; k < ch.length; k++) bgmNote(ch[k], t + k * 0.012, sd * 0.42, 0.13, 'triangle', 0.003);   // 청크! 스트럼
    }
    if (i % 2 === 1) bgmNote(3400, t, 0.03, 0.03, 'sine', 0.002);   // 살랑 셰이커
  }

  var BGM_TRACKS = [
    { id: 'marimba', name: '뚱땅 마림바', bpm: 108, spb: 2, len: MELODY.length, voice: voiceMarimba },
    { id: 'arcade', name: '오락실 칩튠', bpm: 138, spb: 2, len: ARCADE_MEL.length, voice: voiceArcade },
    { id: 'circus', name: '서커스 바운스', bpm: 126, spb: 2, len: CIRCUS_MEL.length, voice: voiceCircus },
    { id: 'ukulele', name: '우쿨렐레 팡', bpm: 104, spb: 2, len: UKU_MEL.length, voice: voiceUkulele }
  ];
  function bgmFindTrack(id) {
    for (var i = 0; i < BGM_TRACKS.length; i++) if (BGM_TRACKS[i].id === id) return BGM_TRACKS[i];
    return BGM_TRACKS[0];
  }
  var bgm = { on: false, started: false, paused: false, ducked: false, softDucked: false, step: 0, nextTime: 0, timer: null, gainNode: null, trackId: 'marimba' };

  /* 📱 학생 폰 페이지(#98763): BGM 을 절대 재생하지 않는다 — 배경음악은 선생님 칠판 보드 전용.
     window.CHAEUM_NO_BGM = true 이거나 body.page-phone / body.page-join(학생 폰·컨트롤러)이면 BGM API 전부 차단. */
  function bgmBlocked() {
    if (global.CHAEUM_NO_BGM) return true;
    try {
      var b = typeof document !== 'undefined' && document.body;
      if (b && b.classList && (b.classList.contains('page-phone') || b.classList.contains('page-join') || b.classList.contains('page-player'))) return true;
    } catch (e) { }
    return false;
  }

  function bgmApplyGain() {
    if (!bgm.gainNode || !ctx) return;
    var hidden = (typeof document !== 'undefined') && document.hidden;
    var duck = bgm.ducked || bgm.softDucked;   // 발음 듣기 중이거나 말하기 문제 모달이 열려 있으면 ~0.009 로 속삭이듯
    var target = (bgm.on && bgm.started && !bgm.paused && !hidden) ? (duck ? BGM_DUCK : BGM_MASTER) : 0;
    if (micMuted) target = BGM_MIC_MUTE;       // 듣는 동안에는 0.0001 로 급강하 (아이폰 마이크 먹통 방지)
    try { bgm.gainNode.gain.setTargetAtTime(target, ctx.currentTime, micMuted ? 0.012 : 0.12); }
    catch (e) { try { bgm.gainNode.gain.value = target; } catch (e2) { } }
  }
  function bgmNote(freq, t, dur, vol, type, att) {
    var c = getCtx(); if (!c || !freq || !bgm.gainNode) return;
    try {
      var o = c.createOscillator(), g = c.createGain();
      o.type = type || 'triangle';
      o.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vol, t + Math.min(att || 0.018, dur * 0.5));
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
    if (micMuted) { bgm.nextTime = Math.max(bgm.nextTime, c.currentTime + 0.12); return; }   // 듣는 동안은 새 음도 예약하지 않아요
    if (bgm.paused || ((typeof document !== 'undefined') && document.hidden)) {
      bgm.nextTime = Math.max(bgm.nextTime, c.currentTime + 0.12);
      return;
    }
    if (bgm.nextTime < c.currentTime - 0.3) bgm.nextTime = c.currentTime + 0.06;   // 탭이 멈췄다 돌아오면 재정렬
    var tr = bgmFindTrack(bgm.trackId);
    var sd = 60 / tr.bpm / tr.spb;             // 8분음표 길이
    var horizon = c.currentTime + 0.38;
    var guard = 0;
    while (bgm.nextTime < horizon && guard++ < 16) {
      tr.voice(bgm.nextTime, bgm.step % tr.len, sd);
      bgm.step++;
      bgm.nextTime += sd;
    }
  }
  function bgmStart() {
    if (bgmBlocked()) { bgm.on = false; bgmStop(); return; }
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
    if (bgmBlocked()) { bgm.on = false; bgmStop(); return false; }
    bgm.on = !!on;
    if (bgm.on) { if (ctx) bgmStart(); }
    else bgmStop();
    return bgm.on;
  }
  function bgmPause(p) {
    bgm.paused = !!p;
    if (bgm.on && ctx) bgmApplyGain();
  }
  /* 말하기(마이크) 문제 모달이 열려 있는 동안 BGM 을 ~0.009 로 자동 감쇠 (음성인식 방해 방지) */
  function bgmDuck(on) {
    bgm.softDucked = !!on;
    if (bgm.on && ctx) bgmApplyGain();
  }
  /* 🎤 아이폰 Safari: 음성인식(Web Speech)이 켜져 있는 동안 Web Audio 를 내보내면 마이크가 먹통이 돼요.
     → 듣는 동안에는 BGM 완전 음소거(0.0001 로 급강하) + 도화선 소리(fuseTick) 정지, 끝나면 원래대로! */
  function micMute(on) {
    micMuted = !!on;
    if (ctx && bgm.gainNode) bgmApplyGain();
  }
  function isMicMuted() { return micMuted; }
  function bgmSetTrack(id) {
    var tr = bgmFindTrack(id);
    if (tr.id === bgm.trackId) return tr.id;
    bgm.trackId = tr.id;
    bgm.step = 0;
    if (ctx) bgm.nextTime = ctx.currentTime + 0.08;   // 새 트랙은 첫 음부터 다시
    return bgm.trackId;
  }
  function bgmDebug() {
    return {
      on: bgm.on, started: bgm.started, paused: bgm.paused, ducked: bgm.ducked || bgm.softDucked, softDucked: bgm.softDucked, micMuted: micMuted, step: bgm.step,
      track: bgm.trackId,
      ctx: ctx ? ctx.state : null, gain: bgm.gainNode && ctx ? bgm.gainNode.gain.value : null, timer: !!bgm.timer
    };
  }
  /* 🔉 iOS Safari: 배경·잠금 갔다 돌아오면 AudioContext 가 suspended/interrupted 로 남아 음악이 꺼져요.
     → 복귀(visibilitychange·pageshow·focus)와 다음 터치(pointerdown·touchstart) 때 resume() + BGM 재개.
     (음소거(bgm.on=false) · 일시정지(bgm.paused) · 탭 숨김 · 마이크 듣는 중 상태는 기존 규칙이 그대로 막아 줌) */
  function audioResume() {
    try {
      if (bgmBlocked()) return 'blocked';
      var c = getCtx();
      if (!c) return 'noctx';
      if (c.state !== 'running') {
        try { var p = c.resume(); if (p && p.catch) p.catch(function () { }); } catch (e) { }
      }
      if (bgm.on) {
        if (!bgm.started) bgmStart();
        else {
          if (!bgm.timer) bgm.timer = setInterval(bgmTick, 90);
          try { bgm.nextTime = Math.max(bgm.nextTime, c.currentTime + 0.05); } catch (e) { }
          bgmApplyGain();
          bgmTick();
        }
      }
      return c.state;
    } catch (e) { return 'err'; }
  }

  /* 짧은 잡음(노이즈) 버스트 — 펑! 터지는 소리의 공기감 */
  function noiseBurst(dur, vol, cutoff, delay) {
    var c = getCtx(); if (!c) return;
    try {
      var t0 = c.currentTime + (delay || 0);
      var len = Math.max(1, Math.floor(c.sampleRate * dur));
      var buf = c.createBuffer(1, len, c.sampleRate);
      var data = buf.getChannelData(0);
      for (var i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
      var src = c.createBufferSource(); src.buffer = buf;
      var flt = c.createBiquadFilter(); flt.type = 'lowpass'; flt.frequency.setValueAtTime(cutoff || 900, t0);
      flt.frequency.exponentialRampToValueAtTime(160, t0 + dur);
      var g = c.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(vol || 0.12, t0 + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      src.connect(flt); flt.connect(g); g.connect(c.destination);
      src.start(t0); src.stop(t0 + dur + 0.02);
    } catch (e) { }
  }
  var sfx = {
    warm: function () { ctx = getCtx(); if (bgmBlocked()) return; if (bgm.on && !bgm.started) bgmStart(); else if (bgm.on) bgmApplyGain(); },
    /* ---- 게임관 5호 (시한폭탄 돌리기) 전용 효과음 ---- */
    /* 도화선 타는 소리 — level 0(여유) → 3(임박) 일수록 높아지고 빨라져요 */
    fuseTick: function (level) {
      if (micMuted) return;   /* 🎤 아이가 말하는 동안에는 도화선 소리를 멈춰요 (아이폰 마이크 보호) */
      var lv = Math.max(0, Math.min(3, level | 0));
      var f = 620 + lv * 190;
      tone(f, 0.036, { type: 'square', vol: 0.028 + lv * 0.009 });
      tone(f * 1.5, 0.026, { type: 'triangle', vol: 0.02 + lv * 0.006, delay: 0.012 });
      if (lv >= 2) tone(f * 2, 0.02, { type: 'sine', vol: 0.018 });
    },
    /* 통통 튀는 몽글몽글 펑! — 무섭지 않은 귀여운 폭발 */
    boom: function () {
      tone(170, 0.3, { type: 'sine', vol: 0.17, slideTo: 48 });
      tone(88, 0.44, { type: 'triangle', vol: 0.15, slideTo: 36 });
      noiseBurst(0.34, 0.13, 1100, 0);
      tone(520, 0.16, { type: 'triangle', vol: 0.06, slideTo: 150, delay: 0.02 });
      /* 몽글 구름 퐁퐁 — 높은 반짝 소리 */
      [784, 988, 1175].forEach(function (f, i) { tone(f, 0.1, { type: 'triangle', vol: 0.04, delay: 0.16 + i * 0.06 }); });
    },
    /* 휙! 하고 폭탄이 날아가는 소리 (whoosh 강조판) */
    passWhoosh: function () {
      tone(260, 0.22, { type: 'sawtooth', vol: 0.04, slideTo: 1650 });
      tone(560, 0.18, { type: 'triangle', vol: 0.055, slideTo: 2100, delay: 0.035 });
      tone(1300, 0.07, { type: 'sine', vol: 0.045, delay: 0.15 });
    },
    /* 폭탄을 받았을 때 — 또로롱! */
    grab: function () {
      tone(392, 0.07, { type: 'triangle', vol: 0.06 });
      tone(523, 0.07, { type: 'triangle', vol: 0.06, delay: 0.06 });
      tone(784, 0.12, { type: 'triangle', vol: 0.065, delay: 0.12 });
    },
    blip: function () {
      tone(880, 0.07, { type: 'triangle', vol: 0.06 });
      tone(1318, 0.11, { type: 'triangle', vol: 0.06, delay: 0.075 });
    },
    pop: function () { tone(660, 0.05, { type: 'square', vol: 0.045, slideTo: 990 }); },
    tick: function () { tone(920, 0.04, { type: 'square', vol: 0.028 }); },
    /* ---- 게임관 2호 (단어·그림 짝 맞추기) 카드 전용 효과음 ---- */
    flip: function () {
      tone(360, 0.07, { type: 'triangle', vol: 0.055, slideTo: 700 });
      tone(920, 0.03, { type: 'sine', vol: 0.028, delay: 0.02 });
    },
    flipBack: function () {
      tone(520, 0.08, { type: 'triangle', vol: 0.04, slideTo: 260 });
    },
    match: function () {
      [784, 988, 1175, 1568].forEach(function (f, i) { tone(f, 0.1, { type: 'triangle', vol: 0.06, delay: i * 0.07 }); });
      tone(2093, 0.2, { type: 'sine', vol: 0.04, delay: 0.28 });
    },
    nomatch: function () {
      tone(300, 0.14, { type: 'triangle', vol: 0.05, slideTo: 170 });
      tone(180, 0.16, { type: 'square', vol: 0.022, slideTo: 120, delay: 0.05 });
    },
    cheer: function () {
      [659, 784, 988, 1175, 1319].forEach(function (f, i) { tone(f, 0.09, { type: 'square', vol: 0.045, delay: i * 0.06 }); });
      tone(1568, 0.28, { type: 'triangle', vol: 0.055, delay: 0.3 });
    },
    peek: function () { tone(740, 0.06, { type: 'triangle', vol: 0.04 }); tone(988, 0.08, { type: 'triangle', vol: 0.04, delay: 0.07 }); },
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
  sfx.micMute = micMute;
  sfx.isMicMuted = isMicMuted;
  sfx.bgmIsOn = function () { return bgm.on; };
  sfx.bgmTrack = bgmSetTrack;
  sfx.bgmGetTrack = function () { return bgm.trackId; };
  sfx.bgmTracks = function () { return BGM_TRACKS.map(function (t) { return { id: t.id, name: t.name }; }); };
  sfx.bgmDebug = bgmDebug;
  sfx.audioResume = audioResume;
  global.ChaeumSfx = sfx;
})(window);
