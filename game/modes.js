/* ==========================================================================
   채움 게임관 1호 · 게임 옵션 4종 + 아케이드 연출 (shared: solo / board / phone)
   - 옵션: 🎤 단어 말하기(speak) · 🔤 알파벳 스펠링 누르기(spell) · 🇰🇷 뜻 누르기(meaning) · 🎲 섞기(mix)
   - 연출: 하늘에서 거대 알파벳 쾅!(slamLetter) · 8종 코니 떼춤(connyDance) ·
           별/하트 버스트(burst) · 픽셀 불꽃놀이(fireworks) · 화면 흔들림(shake)
   - 100% pure JS/CSS, 0 external deps, 0 cost.
   ========================================================================== */
(function (global) {
  'use strict';

  var MODES = [
    { id: 'speak',   label: '🎤 단어 말하기',        short: '🎤 말하기' },
    { id: 'spell',   label: '🔤 알파벳 스펠링 누르기', short: '🔤 스펠링' },
    { id: 'meaning', label: '🇰🇷 뜻 누르기',          short: '🇰🇷 뜻 고르기' },
    { id: 'mix',     label: '🎲 섞기',               short: '🎲 섞기' },
    /* 🔊 알파벳 소리 모드 — 단어 0개! A~Z 단일 알파벳 + 대표 음가만 사용 (선생님 ⭕통과/❌다시 판정) */
    { id: 'sound',   label: '🔊 알파벳 소리',         short: '🔊 알파벳 소리' },
    /* 🐣 파닉스 청크 모드 — 한 글자씩이 아니라 소리 덩어리(2~4조각) 큰 타일을 순서대로 톡톡! */
    { id: 'chunk',   label: '🐣 파닉스 청크',         short: '🐣 청크' }
  ];
  var NOTE = '뜻 누르기는 VOCA 단어에서 활성화, 파닉스는 자동으로 스펠링! · 🔊 알파벳 소리는 단어 없이 A~Z 소리만! · 🐣 파닉스 청크는 소리 덩어리 큰 타일!';
  var IDS = MODES.map(function (m) { return m.id; });

  function normMode(m) {
    var s = String(m || '').toLowerCase();
    return IDS.indexOf(s) >= 0 ? s : 'speak';
  }
  function modeById(id) {
    for (var i = 0; i < MODES.length; i++) if (MODES[i].id === id) return MODES[i];
    return MODES[0];
  }
  function modeShort(id) {
    if (!id) return MODES[0].short;
    if (id === 'mix') return MODES[3].short;
    return modeById(id).short;
  }
  function modeLabel(id) { return modeById(id || 'speak').label; }

  /* ---------- 한 턴의 실제 모드 결정 ------------------------------------- */
  function resolveMode(mode, word) {
    mode = normMode(mode);
    var hasM = !!(word && word.m);
    if (mode === 'sound') return 'sound';      // 명시적으로 고른 알파벳 소리 모드만 (mix 에는 절대 섞지 않음)
    if (mode === 'chunk') return 'chunk';      // 🐣 소리 덩어리 청크 타일 모드 (mix 에는 섞지 않음)
    if (mode === 'spell') return 'spell';
    if (mode === 'meaning') return hasM ? 'meaning' : 'spell';   // 파닉스(SD)는 자동 스펠링
    if (mode === 'mix') {
      var opts = hasM ? ['speak', 'spell', 'meaning'] : ['speak', 'spell'];
      return opts[Math.floor(Math.random() * opts.length)];
    }
    return 'speak';
  }

  function shuffle(arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  /* ---------- 🐣 파닉스 청크 퍼즐 (공용 도우미 phonics_mode.js) ---------- */
  /* 단어 → { chunks: ['c','at'], tiles: [{c:'at'},{c:'b'}...], total: 2 } (영단어 1개만) */
  function chunkOf(word) {
    var P = global.ChaeumPhonics;
    var raw = String(word == null ? '' : word).trim();
    if (!P || !/^[A-Za-z]+$/.test(raw) || raw.length < 2) return null;
    var chunks = P.splitChunks(raw);
    if (!chunks || chunks.length < 2) return null;
    var tiles = (P.makeChunkTiles(raw) || []).map(function (t) { return { c: String(t.ch).toLowerCase() }; });
    if (!tiles.length) return null;
    return { chunks: chunks, tiles: tiles, total: chunks.length };
  }
  /* 청크 칸 마크업 — pz = { chunks: [...] } · filled = 채워진 조각 수 */
  function chunkSlotsMarkup(pz, filled) {
    filled = filled || 0;
    var chunks = (pz && pz.chunks) || [];
    var html = '<span class="sp-word chunk-word">';
    for (var i = 0; i < chunks.length; i++) {
      var on = i < filled;
      html += '<span class="sp-slot chunk-slot' + (on ? ' filled' : '') + '" data-idx="' + i + '">' +
        (on ? escHtml(chunks[i]) : '') + '</span>';
    }
    html += '</span>';
    return html;
  }

  /* ---------- 스펠링 퍼즐 ------------------------------------------------ */
  /* 표시용 스펠링 문자열: [동의어]·(보충어)·to-v 제거 → 뜻이 하나로 또렷한 형태 */
  function spellDisplay(w) {
    var s = String(w || '');
    s = s.replace(/\[[^\]]*\]/g, ' ');
    s = s.replace(/\([^)]*\)/g, ' ');
    s = s.replace(/\s*-\s*v\b/gi, '');
    s = s.replace(/\s+/g, ' ').trim();
    return s;
  }
  /* { groups: [[{c:'C', L:true, idx:0}, ...], ...], letters:'cake', total:4 } */
  function spellForm(w) {
    var disp = spellDisplay(w);
    var groups = [], letters = '';
    disp.split(' ').forEach(function (tok) {
      if (!tok) return;
      var g = [];
      for (var i = 0; i < tok.length; i++) {
        var c = tok.charAt(i);
        if (/[a-z]/i.test(c)) {
          g.push({ c: c.toUpperCase(), L: true, idx: letters.length });
          letters += c.toLowerCase();
        } else {
          g.push({ c: c, L: false });
        }
      }
      if (g.length) groups.push(g);
    });
    return { disp: disp, groups: groups, letters: letters, total: letters.length };
  }

  /* 글자 타일(섞음) — 5~8글자 단어엔 정답에 없는 '착한' 함정 글자 2~3개 추가 */
  function makeTiles(letters) {
    var L = String(letters || '').split('');
    var tiles = L.slice();
    var nDist = (L.length >= 5 && L.length <= 8) ? (L.length >= 7 ? 3 : 2) : 0;
    var common = 'aeiourstnlpcmdgbhfwkyvjxz'.split('').filter(function (c) { return L.indexOf(c) < 0; });
    while (nDist-- > 0 && common.length) {
      var k = Math.floor(Math.random() * common.length);
      tiles.push(common[k]);
      common.splice(k, 1);
    }
    return shuffle(tiles).map(function (c) { return { c: c.toUpperCase() }; });
  }

  /* 뜻 고르기 4지선다 — 같은 유닛 → 같은 책 순서로 함정 뜻 3개 */
  function buildChoices(word, pool) {
    if (!word || !word.m) return null;
    var correct = String(word.m);
    var seen = {};
    seen[correct] = 1;
    var poolArr = pool || [];
    function collect(list) {
      var out = [];
      list.forEach(function (w) {
        if (!w || !w.m) return;
        var m = String(w.m);
        if (seen[m]) return;
        seen[m] = 1; out.push(m);
      });
      return out;
    }
    var sameUnit = poolArr.filter(function (w) { return w.unit && w.unit === word.unit; });
    var cand = shuffle(collect(sameUnit));
    if (cand.length < 3) {
      var rest = shuffle(collect(poolArr));
      cand = cand.concat(rest);
    }
    var picks = cand.slice(0, 3);
    var arr = [correct].concat(picks);
    arr = shuffle(arr);
    return { choices: arr, answer: arr.indexOf(correct) };
  }

  /* ---------- 슬롯 마크업 (보드 · 폰 · 솔로 공용) ------------------------- */
  function slotsMarkup(sf, filled) {
    filled = filled || 0;
    var html = '';
    sf.groups.forEach(function (g) {
      html += '<span class="sp-word">';
      g.forEach(function (c) {
        if (c.L) {
          var on = c.idx < filled;
          html += '<span class="sp-slot' + (on ? ' filled' : '') + '" data-idx="' + c.idx + '">' +
            (on ? sf.letters.charAt(c.idx).toUpperCase() : '') + '</span>';
        } else {
          html += '<span class="sp-fix">' + escHtml(c.c) + '</span>';
        }
      });
      html += '</span>';
    });
    return html;
  }
  function escHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }

  /* ======================================================================
     ARCADE FX
     ====================================================================== */
  var scriptUrl = (function () {
    try {
      if (document.currentScript && document.currentScript.src) return document.currentScript.src;
      var ss = document.querySelectorAll('script[src*="modes.js"]');
      if (ss.length) return ss[ss.length - 1].src;
    } catch (e) { }
    return location.href;
  })();
  function connySrc(id) {
    try { return new URL('assets/conny/conny' + id + '.png', scriptUrl).href; }
    catch (e) { return 'assets/conny/conny' + id + '.png'; }
  }
  function sfx() { return global.ChaeumSfx || {}; }

  function fxLayer() {
    var el = document.getElementById('chaeumFxLayer');
    if (!el) {
      el = document.createElement('div');
      el.id = 'chaeumFxLayer';
      el.className = 'fx-layer';
      el.setAttribute('aria-hidden', 'true');
      document.body.appendChild(el);
    }
    return el;
  }

  /* ---------- tiny punchy screen shake (WAAPI · 150ms) -------------------- */
  function shake(el, power) {
    if (!el || !el.animate) return;
    var p = power || 1;
    try {
      el.animate([
        { transform: 'translate(0px,0px) rotate(0deg)' },
        { transform: 'translate(' + (-7 * p) + 'px,' + (4 * p) + 'px) rotate(' + (-0.5 * p) + 'deg)' },
        { transform: 'translate(' + (7 * p) + 'px,' + (-4 * p) + 'px) rotate(' + (0.5 * p) + 'deg)' },
        { transform: 'translate(' + (-4 * p) + 'px,' + (-3 * p) + 'px) rotate(' + (-0.3 * p) + 'deg)' },
        { transform: 'translate(' + (4 * p) + 'px,' + (3 * p) + 'px) rotate(' + (0.3 * p) + 'deg)' },
        { transform: 'translate(0px,0px) rotate(0deg)' }
      ], { duration: 150, easing: 'linear' });
    } catch (e) { }
  }

  /* ---------- pixel dust puff at impact ----------------------------------- */
  function puff(cx, cy, size, big) {
    var L = fxLayer();
    var cols = ['#FFC93C', '#FFF7E3', '#FF8A2B', '#3B2A20', '#FF6FA5', '#8CC85C'];
    var n = big ? 14 : 10;
    var base = size || 80;
    for (var i = 0; i < n; i++) {
      var p = document.createElement('span');
      p.className = 'fx-px';
      var s = (big ? 8 : 6) + Math.random() * (big ? 12 : 8);
      p.style.width = s + 'px'; p.style.height = s + 'px';
      p.style.left = cx + 'px'; p.style.top = cy + 'px';
      p.style.background = cols[i % cols.length];
      L.appendChild(p);
      var ang = (Math.PI * 2 * i) / n + Math.random() * 0.5;
      var dist = base * (0.5 + Math.random() * 0.6);
      var dx = Math.cos(ang) * dist, dy = Math.sin(ang) * dist * 0.72 + base * 0.22;
      try {
        p.animate([
          { transform: 'translate(-50%,-50%) scale(1) rotate(0deg)', opacity: 1 },
          { transform: 'translate(calc(-50% + ' + dx.toFixed(1) + 'px), calc(-50% + ' + dy.toFixed(1) + 'px)) scale(.45) rotate(' + ((Math.random() * 120 - 60) | 0) + 'deg)', opacity: 0 }
        ], { duration: 340 + Math.random() * 200, easing: 'cubic-bezier(.2,.8,.4,1)', fill: 'forwards' });
      } catch (e) { }
      (function (el) { setTimeout(function () { try { el.remove(); } catch (e) { } }, 600); })(p);
    }
  }

  /* ---------- ⬇️ 하늘에서 거대 알파벳 쾅! --------------------------------- */
  function slamLetter(opts) {
    opts = opts || {};
    var ch = String(opts.ch || '?').charAt(0).toUpperCase();
    var isBoard = opts.size === 'board';
    var target = opts.targetEl;
    var size = isBoard
      ? Math.max(92, Math.min(global.innerHeight * 0.2, 168))
      : Math.max(64, Math.min(global.innerWidth * 0.24, 104));
    var cx, cy;
    if (target && target.getBoundingClientRect) {
      var r = target.getBoundingClientRect();
      cx = r.left + r.width / 2; cy = r.top + r.height / 2;
    } else { cx = global.innerWidth / 2; cy = global.innerHeight * 0.45; }
    var L = fxLayer();
    var tile = document.createElement('div');
    tile.className = 'slam-tile' + (isBoard ? ' big' : '');
    tile.textContent = ch;
    var h = Math.round(size * 1.06);
    tile.style.width = size + 'px'; tile.style.height = h + 'px';
    tile.style.fontSize = Math.round(size * 0.66) + 'px';
    tile.style.left = cx.toFixed(1) + 'px'; tile.style.top = cy.toFixed(1) + 'px';
    var rot = (Math.random() * 2 - 1) * 13;
    var drop = cy + h * 1.7;        // 화면 위 바깥에서 시작
    var dur = opts.dur || 420;
    L.appendChild(tile);
    var hit = false;
    function impact() {
      if (hit) return; hit = true;
      try { var S = sfx(); if (S.letterSlam) S.letterSlam(); } catch (e) { }
      shake(opts.shakeEl, isBoard ? 1.25 : 0.85);
      puff(cx, cy, size, isBoard);
      if (typeof opts.onLand === 'function') { try { opts.onLand(); } catch (e) { } }
    }
    if (tile.animate) {
      try {
        tile.animate([
          { transform: 'translate(-50%,-50%) translateY(' + (-drop).toFixed(1) + 'px) scale(1.75) rotate(' + rot.toFixed(1) + 'deg)', offset: 0, easing: 'cubic-bezier(.45,0,.9,.55)' },
          { transform: 'translate(-50%,-50%) translateY(0px) scale(1.22) rotate(0deg)', offset: 0.74, easing: 'ease-out' },
          { transform: 'translate(-50%,-50%) translateY(0px) scale(.9) rotate(0deg)', offset: 0.86, easing: 'ease-out' },
          { transform: 'translate(-50%,-50%) translateY(0px) scale(1) rotate(0deg)', offset: 1 }
        ], { duration: dur, fill: 'both' });
      } catch (e) { }
    }
    var hitAt = Math.round(dur * 0.74);
    setTimeout(impact, hitAt);
    return new Promise(function (resolve) {
      setTimeout(function () { try { tile.remove(); } catch (e) { } resolve(true); }, dur + 60);
    });
  }

  /* ---------- 별·하트 버스트 (도장 옆에서 톡톡) --------------------------- */
  var EMO = {
    stars: ['⭐', '✨', '💛', '🌟'],
    hearts: ['💖', '💛', '❤️', '✨']
  };
  function burst(x, y, kind, n, spread) {
    var L = fxLayer();
    n = n || 10; spread = spread || 110;
    var emo = EMO[kind] || EMO.stars;
    for (var i = 0; i < n; i++) {
      var p = document.createElement('span');
      p.className = 'fx-emoji';
      p.textContent = emo[Math.floor(Math.random() * emo.length)];
      p.style.left = x + 'px'; p.style.top = y + 'px';
      p.style.fontSize = (15 + Math.random() * 17) + 'px';
      L.appendChild(p);
      var ang = Math.random() * Math.PI * 2;
      var dist = spread * (0.45 + Math.random() * 0.75);
      var dx = Math.cos(ang) * dist, dy = Math.sin(ang) * dist - spread * 0.3;
      var r1 = (Math.random() - 0.5) * 90, r2 = (Math.random() - 0.5) * 160;
      try {
        p.animate([
          { transform: 'translate(-50%,-50%) scale(.4) rotate(0deg)', opacity: 0 },
          { transform: 'translate(calc(-50% + ' + (dx * 0.6).toFixed(1) + 'px), calc(-50% + ' + (dy * 0.6).toFixed(1) + 'px)) scale(1.25) rotate(' + r1.toFixed(0) + 'deg)', opacity: 1, offset: 0.45 },
          { transform: 'translate(calc(-50% + ' + dx.toFixed(1) + 'px), calc(-50% + ' + (dy + spread * 0.5).toFixed(1) + 'px)) scale(.85) rotate(' + r2.toFixed(0) + 'deg)', opacity: 0 }
        ], { duration: 760 + Math.random() * 420, easing: 'cubic-bezier(.2,.7,.4,1)', fill: 'forwards' });
      } catch (e) { }
      (function (el) { setTimeout(function () { try { el.remove(); } catch (e) { } }, 1300); })(p);
    }
  }

  /* ---------- 픽셀 불꽃놀이 (스펠링 완성!) -------------------------------- */
  function pixBurst(x, y, n, spread) {
    var L = fxLayer();
    var cols = ['#E5484D', '#FFC93C', '#2FC3A4', '#3E6BFF', '#FF6FA5', '#FF8A2B', '#8A5CF6', '#FFF7E3'];
    for (var i = 0; i < n; i++) {
      var p = document.createElement('span');
      p.className = 'fx-px';
      var s = 7 + Math.random() * 9;
      p.style.width = s + 'px'; p.style.height = s + 'px';
      p.style.left = x + 'px'; p.style.top = y + 'px';
      p.style.background = cols[(Math.random() * cols.length) | 0];
      p.style.borderRadius = '2px';
      L.appendChild(p);
      var ang = (Math.PI * 2 * i) / n + Math.random() * 0.4;
      var dist = spread * (0.55 + Math.random() * 0.55);
      var dx = Math.cos(ang) * dist, dy = Math.sin(ang) * dist;
      try {
        p.animate([
          { transform: 'translate(-50%,-50%) scale(1.1) rotate(0deg)', opacity: 1 },
          { transform: 'translate(calc(-50% + ' + (dx * 0.55).toFixed(1) + 'px), calc(-50% + ' + (dy * 0.55).toFixed(1) + 'px)) scale(1) rotate(90deg)', opacity: 1, offset: 0.5 },
          { transform: 'translate(calc(-50% + ' + dx.toFixed(1) + 'px), calc(-50% + ' + (dy + spread * 0.55).toFixed(1) + 'px)) scale(.4) rotate(200deg)', opacity: 0 }
        ], { duration: 720 + Math.random() * 380, easing: 'cubic-bezier(.15,.65,.4,1)', fill: 'forwards' });
      } catch (e) { }
      (function (el) { setTimeout(function () { try { el.remove(); } catch (e) { } }, 1250); })(p);
    }
  }
  function fireworks(n) {
    var W = global.innerWidth, H = global.innerHeight;
    n = n || 5;
    for (var i = 0; i < n; i++) {
      (function (k) {
        setTimeout(function () {
          var x = W * (0.16 + Math.random() * 0.68), y = H * (0.16 + Math.random() * 0.46);
          pixBurst(x, y, 16, Math.max(64, Math.min(W, H) * 0.15));
        }, k * 120);
      })(i);
    }
  }

  /* ---------- 🕺 8종 픽셀 코니 떼춤 세리머니 ------------------------------ */
  function connyDance(opts) {
    opts = opts || {};
    var isBoard = opts.size === 'board';
    var dur = opts.duration || 1650;
    var wrap = document.createElement('div');
    wrap.className = 'conny-dance' + (isBoard ? ' wide' : '');
    wrap.setAttribute('aria-hidden', 'true');
    var html = '';
    for (var i = 0; i < 8; i++) {
      html += '<div class="cd-actor" style="--i:' + i + '">' +
        '<div class="cd-wig"><img src="' + connySrc(i + 1) + '" alt="" draggable="false"></div>' +
        '<span class="cd-note">♪</span></div>';
    }
    for (var s = 0; s < 16; s++) {
      html += '<span class="cd-star" style="--x:' + (5 + Math.random() * 90).toFixed(1) + '%;--y:' + (5 + Math.random() * 46).toFixed(1) + '%;--d:' + (Math.random() * 0.55).toFixed(2) + 's">' +
        (s % 3 === 0 ? '✨' : '⭐') + '</span>';
    }
    wrap.innerHTML = html;
    document.body.appendChild(wrap);
    var S = sfx();
    try { if (S.dance) S.dance(); } catch (e) { }
    var actors = wrap.querySelectorAll('.cd-actor');
    for (var k = 0; k < actors.length; k++) {
      (function (el, idx) {
        if (!el.animate) return;
        var delay = idx * 55;
        var d = Math.max(700, dur - delay - 150);
        try {
          el.animate([
            { transform: 'translateY(118%) rotate(0deg)', opacity: 0, offset: 0, easing: 'cubic-bezier(.2,1.5,.4,1)' },
            { transform: 'translateY(0%) rotate(-4deg)', opacity: 1, offset: 0.14 },
            { transform: 'translateY(-15%) rotate(-11deg)', offset: 0.27 },
            { transform: 'translateY(0%) rotate(6deg)', offset: 0.40 },
            { transform: 'translateY(-15%) rotate(11deg)', offset: 0.53 },
            { transform: 'translateY(0%) rotate(-7deg)', offset: 0.66 },
            { transform: 'translateY(-13%) rotate(-10deg)', offset: 0.79 },
            { transform: 'translateY(0%) rotate(5deg)', offset: 0.90 },
            { transform: 'translateY(118%) rotate(0deg)', opacity: 0, offset: 1 }
          ], { duration: d, delay: delay, fill: 'both' });
        } catch (e) { }
      })(actors[k], k);
    }
    setTimeout(function () { try { wrap.remove(); } catch (e) { } }, dur + 520);
    return wrap;
  }

  /* ---------- 남은 쾅 타일·파티클 정리 ------------------------------------ */
  function clearFx() {
    var L = document.getElementById('chaeumFxLayer');
    if (!L) return;
    var tiles = L.querySelectorAll('.slam-tile, .fx-px, .fx-emoji');
    for (var i = 0; i < tiles.length; i++) { try { tiles[i].remove(); } catch (e) { } }
  }

  /* ======================================================================
     🔊 알파벳 소리 모드 — A~Z (26자) 전용 덱 · 대표 음가(IPA 기호만 표시 · 한국어 발음 힌트 없음)
     - 단어는 절대 쓰지 않아요. 알파벳 글자와 소리(IPA)만! (예: a → /æ/, b → /b/)
     - 개별 음가 오디오 파일이 생기면 ALPHA_AUDIO 에 경로만 채우면 자동 재생돼요.
       (지금은 0개 → 선생님/친구가 직접 소리를 들려주는 판정형으로 동작 · TTS 0회)
     ====================================================================== */
  var ALPHABET = [
    { l: 'a', ipa: '/æ/', tip: '입을 크게 벌리고', vowel: true },
    { l: 'b', ipa: '/b/', tip: '두 입술을 붙였다 떼며', vowel: false },
    { l: 'c', ipa: '/k/', tip: '목 안쪽에서 터뜨리며', vowel: false },
    { l: 'd', ipa: '/d/', tip: '혀끝을 윗잇몸에 대고', vowel: false },
    { l: 'e', ipa: '/e/', tip: '입을 옆으로 살짝 벌리고', vowel: true },
    { l: 'f', ipa: '/f/', tip: '윗니로 아랫입술을 물고 바람을', vowel: false },
    { l: 'g', ipa: '/g/', tip: '목 안쪽에서 울리며', vowel: false },
    { l: 'h', ipa: '/h/', tip: '입을 벌리고 숨을 내쉬며', vowel: false },
    { l: 'i', ipa: '/ɪ/', tip: '입을 살짝 옆으로 벌리고 짧게', vowel: true },
    { l: 'j', ipa: '/dʒ/', tip: '혀끝을 윗잇몸 뒤에 대고 울리며', vowel: false },
    { l: 'k', ipa: '/k/', tip: '목 안쪽에서 터뜨리며', vowel: false },
    { l: 'l', ipa: '/l/', tip: '혀끝을 윗잇몸에 대고', vowel: false },
    { l: 'm', ipa: '/m/', tip: '입을 다물고 울리며', vowel: false },
    { l: 'n', ipa: '/n/', tip: '혀끝을 윗잇몸에 대고 울리며', vowel: false },
    { l: 'o', ipa: '/ɑ/', tip: '입을 동그랗게 크게 벌리고', vowel: true },
    { l: 'p', ipa: '/p/', tip: '두 입술을 붙였다 떼며', vowel: false },
    { l: 'q', ipa: '/kw/', tip: '입술을 둥글게 모으며 두 소리를 이어서', vowel: false },
    { l: 'r', ipa: '/r/', tip: '혀를 뒤로 말며', vowel: false },
    { l: 's', ipa: '/s/', tip: '이 사이로 바람을', vowel: false },
    { l: 't', ipa: '/t/', tip: '혀끝을 윗잇몸에 대고 터뜨리며', vowel: false },
    { l: 'u', ipa: '/ʌ/', tip: '입술을 살짝 둥글게 하고 짧게', vowel: true },
    { l: 'v', ipa: '/v/', tip: '윗니로 아랫입술을 물고 울리며', vowel: false },
    { l: 'w', ipa: '/w/', tip: '입술을 동그랗게 모으고', vowel: false },
    { l: 'x', ipa: '/ks/', tip: '두 소리를 빠르게 이어서', vowel: false },
    { l: 'y', ipa: '/j/', tip: '두 소리를 빠르게 이어서', vowel: false },
    { l: 'z', ipa: '/z/', tip: '혀끝을 윗잇몸 뒤에 대고 울리며', vowel: false }
  ];
  /* 개별 음가 오디오 자산 목록 — 파일이 없으면 비워 두세요 (0건이면 선생님 판정형 안내) */
  var ALPHA_AUDIO = {};
  var ALPHA_CASES = ['Aa', 'A', 'a'];
  var ALPHA_RANGES = ['all', 'vowel', 'consonant'];

  function alphaDeck(range) {
    if (range === 'vowel') return ALPHABET.filter(function (a) { return a.vowel; });
    if (range === 'consonant') return ALPHABET.filter(function (a) { return !a.vowel; });
    return ALPHABET.slice();
  }
  function alphaById(l) {
    l = String(l || '').toLowerCase().charAt(0);
    for (var i = 0; i < ALPHABET.length; i++) if (ALPHABET[i].l === l) return ALPHABET[i];
    return null;
  }
  /* 표시 문자열: 'Aa'(기본) · 'A' · 'a' */
  function alphaLabel(a, showCase) {
    if (!a) return '';
    if (showCase === 'A') return a.l.toUpperCase();
    if (showCase === 'a') return a.l;
    return a.l.toUpperCase() + a.l;
  }
  /* 카드 안 글자 마크업 — 대문자(진한 잉크) + 소문자(빨강 포인트) */
  function alphaHTML(a, showCase) {
    if (!a) return '';
    var up = a.l.toUpperCase(), lo = a.l;
    if (showCase === 'A') return '<span class="snd-ch up">' + up + '</span>';
    if (showCase === 'a') return '<span class="snd-ch low">' + lo + '</span>';
    return '<span class="snd-ch up">' + up + '</span><span class="snd-ch low">' + lo + '</span>';
  }
  function alphaSay(a) { return a ? a.ipa : ''; }
  /* 실제 음가 오디오가 있으면 재생하고 true, 없으면 false (호출한 쪽이 친절한 안내를 띄워요) */
  function playAlphaSound(l) {
    var src = ALPHA_AUDIO[String(l || '').toLowerCase().charAt(0)];
    if (!src) return false;
    try { var au = new Audio(src); var pr = au.play(); if (pr && pr.catch) pr.catch(function () { }); return true; }
    catch (e) { return false; }
  }

  global.ChaeumGameModes = {
    MODES: MODES, NOTE: NOTE,
    normMode: normMode, modeById: modeById, modeShort: modeShort, modeLabel: modeLabel,
    resolveMode: resolveMode, shuffle: shuffle,
    ALPHABET: ALPHABET, ALPHA_AUDIO: ALPHA_AUDIO, ALPHA_CASES: ALPHA_CASES, ALPHA_RANGES: ALPHA_RANGES,
    alphaDeck: alphaDeck, alphaById: alphaById, alphaLabel: alphaLabel, alphaHTML: alphaHTML,
    alphaSay: alphaSay, playAlphaSound: playAlphaSound,
    chunkOf: chunkOf, chunkSlotsMarkup: chunkSlotsMarkup,
    spellDisplay: spellDisplay, spellForm: spellForm, makeTiles: makeTiles, buildChoices: buildChoices,
    slotsMarkup: slotsMarkup, esc: escHtml,
    shake: shake, puff: puff, slamLetter: slamLetter, burst: burst, fireworks: fireworks,
    connyDance: connyDance, clearFx: clearFx, connySrc: connySrc
  };
})(window);
