/* ==========================================================================
   채움 플레이그라운드 · 🐣 파닉스 모드 공용 도우미 (0원 · AI 0회 · 의존성 0)
   --------------------------------------------------------------------------
   모든 게임이 같은 방식으로 "타이핑 없이 터치로 단어 맞추기"를 붙일 수 있게
   소리 덩어리(청크) 분리 + 빈칸 1글자 만들기만 담은 작은 순수 JS 헬퍼.

   window.ChaeumPhonics
     · splitChunks(word)            → ["c","at"] / ["sh","ip"] / ["ap","ple"] … (2~4조각)
     · makeBlank(word, kind)        → { display:"_at", answer:"c", choices:["c","b","m","s"],
                                        blankIndex:0, kind:"first", word:"cat" }
                                      kind = 'first' | 'middle' | 'last' | 'auto'
     · makeChunkTiles(word, extra)  → [{id, ch, ok}, …] 셔플된 청크 타일(정답 청크 + 방해 조각 1~2장)
     · chunkOptions(word, extra)    → 위와 같은 타일 배열(별칭)
   ========================================================================== */
(function (global) {
  'use strict';

  var VOWELS = 'aeiou';
  /* 이중모음 · 장모음 · r-통제 모음 — 긴 것부터 검사 */
  var VOWEL_PAT = [
    'eau', 'air', 'ear', 'eer', 'oar', 'our', 'igh',
    'ee', 'ea', 'oo', 'ai', 'ay', 'oa', 'oi', 'oy', 'ou', 'ow',
    'ue', 'ui', 'aw', 'ew', 'ey', 'ie', 'ei', 'au',
    'ar', 'er', 'ir', 'or', 'ur'
  ];
  /* 다음 음절 앞머리로 갈 수 있는 자음군(blend) · 이중자음(digraph) */
  var ONSET2 = {
    bl: 1, cl: 1, fl: 1, gl: 1, pl: 1, sl: 1,
    br: 1, cr: 1, dr: 1, fr: 1, gr: 1, pr: 1, tr: 1,
    sc: 1, sk: 1, sm: 1, sn: 1, sp: 1, st: 1, sw: 1,
    th: 1, sh: 1, ch: 1, wh: 1, ph: 1, qu: 1,
    tw: 1, dw: 1, wr: 1, kn: 1, gn: 1
  };
  var ONSET3 = { str: 1, spl: 1, spr: 1, scr: 1, shr: 1, thr: 1, squ: 1, sch: 1, phr: 1, sph: 1 };

  /* 헷갈리기 쉬운 자음 — 오답 보기 우선 순위 */
  var CONFUSE = {
    b: ['d', 'p', 'v', 'm'], d: ['b', 't', 'p', 'g'], p: ['b', 'd', 'q', 't'],
    m: ['n', 'w', 'b'], n: ['m', 'r', 'h'], s: ['z', 'c', 'x'], c: ['k', 's', 'g'],
    k: ['c', 'g', 'q'], t: ['d', 'f', 'p'], f: ['t', 'v', 'p'], g: ['j', 'k', 'c'],
    j: ['g', 'y', 'z'], l: ['r', 'i', 't'], r: ['l', 'n', 'w'], v: ['f', 'w', 'b'],
    w: ['m', 'v', 'n'], h: ['n', 'b', 'r'], z: ['s', 'j', 'x'], y: ['j', 'i', 'w'],
    q: ['g', 'p', 'k'], x: ['s', 'z', 'k']
  };

  /* 방해 조각 은행 — 실제 단어에서 자주 쓰는 소리 덩어리 */
  var CHUNK_BANK = [
    'at', 'an', 'ap', 'it', 'in', 'ip', 'op', 'ot', 'og', 'un', 'up', 'ut', 'ed', 'en', 'et',
    'ell', 'ill', 'ock', 'ing', 'and', 'end', 'ake', 'ain', 'ale', 'ame', 'ate', 'ave', 'ide',
    'ike', 'ile', 'ime', 'ine', 'ipe', 'ite', 'ive', 'oke', 'one', 'ope', 'ore', 'ote', 'ube',
    'ude', 'uke', 'une', 'use', 'ute', 'ee', 'ea', 'oo', 'ai', 'oa', 'ar', 'or', 'er', 'ir', 'ur',
    'sh', 'ch', 'th', 'ph', 'wh', 'bl', 'cl', 'fl', 'gl', 'pl', 'sl', 'br', 'cr', 'dr', 'fr',
    'gr', 'pr', 'tr', 'sk', 'sm', 'sn', 'sp', 'st', 'sw', 'ck', 'ng', 'nk'
  ];

  function clean(word) { return String(word == null ? '' : word).toLowerCase().replace(/[^a-z]/g, ''); }
  function shuffle(a) {
    var arr = a.slice();
    for (var i = arr.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    }
    return arr;
  }
  function isVowelChar(c) { return VOWELS.indexOf(c) >= 0; }

  /* ---------- 모음 핵(음절의 중심) 찾기 ---------- */
  function findNuclei(w) {
    var n = w.length, out = [], i = 0;
    while (i < n) {
      var ch = w[i];
      /* qu 의 u 는 모음이 아니라 반자음 — qu 를 한 앞머리로 묶는다 */
      if (ch === 'u' && i > 0 && w[i - 1] === 'q') { i++; continue; }
      var matched = '';
      if (isVowelChar(ch)) {
        for (var p = 0; p < VOWEL_PAT.length; p++) {
          var pat = VOWEL_PAT[p];
          if (pat.length <= n - i && w.substr(i, pat.length) === pat) { matched = pat; break; }
        }
        if (!matched) {
          /* 끝의 조용한 e (cake · bike · home) — 앞에 모음 핵이 이미 있고, -le 끝이 아니면 조용한 e */
          var silentE = (ch === 'e' && i === n - 1 && i > 0 && !isVowelChar(w[i - 1]) && w[i - 1] !== 'y' &&
            out.length > 0 && !(i >= 2 && w[i - 1] === 'l'));
          if (!silentE) matched = ch;
        }
      } else if (ch === 'y' && i > 0) {
        /* 낱말 끝·자음 뒤의 y 는 모음 (happy · candy · fly) */
        var nextIsV = i + 1 < n && (isVowelChar(w[i + 1]) || w[i + 1] === 'y');
        if (!nextIsV) matched = 'y';
      }
      if (matched) {
        out.push({ start: i, end: i + matched.length - 1, text: matched });
        i += matched.length;
      } else {
        i++;
      }
    }
    return out;
  }

  /* 음절 사이 자음 덩어리에서 다음 음절 앞머리(onset) 길이 정하기 */
  function onsetSizeOf(cluster, wordEndsLe) {
    var len = cluster.length;
    if (len <= 0) return 0;
    if (len === 1) return 1;
    if (wordEndsLe && len >= 2) {
      /* apple → ap|ple, little → lit|tle : 끝 -Cle 는 C+l 을 통째로 다음 조각으로 */
      return 2;
    }
    if (len >= 3 && ONSET3[cluster.slice(len - 3)]) return 3;
    if (ONSET2[cluster.slice(len - 2)]) return 2;
    return 1;
  }

  function capChunks(parts) {
    while (parts.length > 4) {
      var best = 0, bestLen = Infinity;
      for (var i = 0; i < parts.length - 1; i++) {
        var l = parts[i].length + parts[i + 1].length;
        if (l < bestLen) { bestLen = l; best = i; }
      }
      parts.splice(best, 2, parts[best] + parts[best + 1]);
    }
    return parts;
  }

  /* ---------- splitChunks(word) ---------- */
  function splitChunks(word) {
    var w = clean(word);
    var n = w.length;
    if (!n) return [];
    if (n === 1) return [w];
    if (n === 2) return [w.slice(0, 1), w.slice(1)];

    var nuclei = findNuclei(w);
    if (!nuclei.length) {
      var mid = Math.ceil(n / 2);
      return [w.slice(0, mid), w.slice(mid)];
    }

    /* 한 음절 단어 → 앞머리(onset) + 나머지(rime) 2조각 (cat → c|at, ship → sh|ip, frog → fr|og, cake → c|ake) */
    if (nuclei.length === 1) {
      var nuc = nuclei[0];
      var onsetEnd = nuc.start;
      if (onsetEnd <= 0) {
        /* 모음으로 시작 (ant · eat · owl · ice) */
        if (n >= 3 && w[n - 1] === 'e' && nuc.end <= n - 2) return [w.slice(0, n - 2), w.slice(n - 2)];
        if (n >= 3) return [w.slice(0, n - 1), w.slice(n - 1)];
        return [w.slice(0, 1), w.slice(1)];
      }
      if (onsetEnd >= n - 1) {
        var half = Math.ceil(n / 2);
        return [w.slice(0, half), w.slice(half)];
      }
      return [w.slice(0, onsetEnd), w.slice(onsetEnd)];
    }

    /* 여러 음절 → 모음 핵 사이 자음 덩어리에서 경계 긋기 */
    var starts = [0];
    for (var k = 0; k < nuclei.length - 1; k++) {
      var a = nuclei[k], b = nuclei[k + 1];
      var cStart = a.end + 1;
      var cluster = w.slice(cStart, b.start);
      var endsLe = (b.start === n - 1 && w[n - 1] === 'e' && w[n - 2] === 'l');
      var onset = endsLe ? Math.min(2, cluster.length) : onsetSizeOf(cluster, false);
      var boundary = b.start - onset;
      if (boundary <= starts[starts.length - 1]) boundary = b.start;
      if (boundary > b.start) boundary = b.start;
      starts.push(boundary);
    }
    starts.push(n);
    var parts = [];
    for (var s = 0; s < starts.length - 1; s++) {
      var piece = w.slice(starts[s], starts[s + 1]);
      if (piece) parts.push(piece);
    }
    /* 안전: 1조각이면 반으로 */
    if (parts.length <= 1) {
      var m2 = Math.ceil(n / 2);
      return [w.slice(0, m2), w.slice(m2)];
    }
    if (parts.length === 2 && parts[0].length >= n - 1) {
      /* 비정상적으로 긴 덩어리 보정 */
      var splitAt = Math.max(1, Math.min(n - 1, nuclei[0].end + 1));
      return [w.slice(0, splitAt), w.slice(splitAt)];
    }
    return capChunks(parts);
  }

  /* ---------- makeBlank(word, kind) ---------- */
  var KINDS = { first: 1, middle: 1, last: 1, auto: 1 };

  function blankLetterIndex(w, kind) {
    var n = w.length;
    if (n <= 1) return 0;
    if (kind === 'first') return 0;
    if (kind === 'last') return n - 1;
    var nuclei = findNuclei(w);
    var vowels = [];
    nuclei.forEach(function (nu) { vowels.push(nu.start); });
    if (kind === 'middle') {
      var center = (n - 1) / 2, best = -1, bestD = Infinity;
      for (var i = 0; i < vowels.length; i++) {
        var d = Math.abs(vowels[i] - center);
        if (d < bestD) { bestD = d; best = vowels[i]; }
      }
      if (best >= 0 && bestD <= 2) return best;
      return Math.floor(n / 2);
    }
    /* auto — 핵심 모음(이중모음이면 그 첫 글자) → 없으면 y → 마지막 글자 */
    if (vowels.length) return vowels[0];
    var yi = w.indexOf('y', 1);
    if (yi > 0) return yi;
    return n - 1;
  }

  function makeChoices(answer) {
    var a = String(answer || '').toLowerCase().charAt(0);
    var pool;
    if (isVowelChar(a)) {
      pool = VOWELS.replace(a, '').split('');
    } else {
      var conf = (CONFUSE[a] || []).filter(function (c) { return c !== a && !isVowelChar(c); });
      var rest = 'bcdfghjklmnpqrstvwxyz'.split('').filter(function (c) { return c !== a && conf.indexOf(c) < 0; });
      pool = shuffle(conf).concat(shuffle(rest));
    }
    /* 중복 없이 3개 */
    var picked = [];
    for (var i = 0; i < pool.length && picked.length < 3; i++) {
      if (pool[i] !== a && picked.indexOf(pool[i]) < 0) picked.push(pool[i]);
    }
    return shuffle([a].concat(picked));
  }

  function makeBlank(word, kind) {
    var orig = String(word == null ? '' : word).toLowerCase().trim();
    var w = clean(orig);
    if (!w) return null;
    var k = KINDS[kind] ? kind : 'auto';

    /* 원문(공백·기호 포함 가능)에서 a~z 글자 위치로 환산 */
    var letterPos = [], i;
    for (i = 0; i < orig.length; i++) if (/[a-z]/.test(orig[i])) letterPos.push(i);
    var li = blankLetterIndex(w, k);
    if (li < 0 || li >= letterPos.length) li = 0;
    var pos = letterPos[li];
    var ans = orig.charAt(pos);
    var display = orig.slice(0, pos) + '_' + orig.slice(pos + 1);
    return {
      display: display,
      answer: ans,
      choices: makeChoices(ans),
      blankIndex: pos,
      kind: k,
      word: orig
    };
  }

  /* ---------- makeChunkTiles(word, extraCount) ---------- */
  function makeChunkTiles(word, extraCount) {
    var chunks = splitChunks(word);
    if (!chunks.length) return [];
    var extra = (typeof extraCount === 'number') ? extraCount : Math.min(2, Math.max(1, 6 - chunks.length));
    if (chunks.length + extra < 4) extra = 4 - chunks.length;
    if (chunks.length + extra > 6) extra = 6 - chunks.length;
    var taken = {};
    chunks.forEach(function (c) { taken[c] = 1; });
    var lens = chunks.map(function (c) { return c.length; });
    var bank = shuffle(CHUNK_BANK).filter(function (c) { return !taken[c]; });
    var close = bank.filter(function (c) { return lens.indexOf(c.length) >= 0; });
    var rest = bank.filter(function (c) { return lens.indexOf(c.length) < 0; });
    var extras = [];
    close.concat(rest).forEach(function (c) {
      if (extras.length >= extra) return;
      if (taken[c] || extras.indexOf(c) >= 0) return;
      extras.push(c);
    });
    var all = chunks.map(function (c) { return { ch: c, ok: true }; })
      .concat(extras.map(function (c) { return { ch: c, ok: false }; }));
    return shuffle(all).map(function (t, idx) { return { id: idx, ch: t.ch, ok: t.ok }; });
  }

  global.ChaeumPhonics = {
    splitChunks: splitChunks,
    makeBlank: makeBlank,
    makeChunkTiles: makeChunkTiles,
    chunkOptions: makeChunkTiles,
    VOWELS: VOWELS,
    ONSET2: ONSET2,
    ONSET3: ONSET3,
    CONFUSE: CONFUSE
  };
})(window);
