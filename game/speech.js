/* ==========================================================================
   채움 게임관 1호 · 파닉스 주사위 레이스 — 발음 매칭 정규화 (0원 · 외부 의존 0)
   --------------------------------------------------------------------------
   game/bomb/core.js (3350f97) 의 검증된 매칭을 그대로 옮긴 모듈.
   iOS Safari 음성인식은 아이가 "ten" 을 또박또박 읽어도 결과를 "10" 으로 돌려주고
   "sea" 를 "see" 로 돌려줘요. 그래서 철자 그대로 비교하기 전에
   숫자 ↔ 영어 단어(0~1000 · 서수 1st~20th …) 와 파닉스 동음이의어를 같은 키로 정규화합니다.
   (오인식 방지: 정답 단어와 같은 '키' 일 때만 통과 — "cat" 과 "dog" 은 여전히 불통과)
   ========================================================================== */
(function (global) {
  'use strict';

  var NUM_WORD_ONES = {
    zero: 0, oh: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
    ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19
  };
  var NUM_WORD_TENS = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
  var NUM_ORD_WORDS = {
    first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10,
    eleventh: 11, twelfth: 12, thirteenth: 13, fourteenth: 14, fifteenth: 15, sixteenth: 16, seventeenth: 17,
    eighteenth: 18, nineteenth: 19, twentieth: 20, thirtieth: 30, fortieth: 40, fiftieth: 50, sixtieth: 60,
    seventieth: 70, eightieth: 80, ninetieth: 90, hundredth: 100, thousandth: 1000
  };
  /* 동음이의어 묶음 — 그룹의 첫 단어가 대표 철자 (아이가 맞게 말해도 iOS 가 다른 철자로 돌려줄 때) */
  var HOMOPHONE_GROUPS = [
    ['one', 'won'], ['two', 'to', 'too'], ['four', 'for', 'fore'], ['eight', 'ate'],
    ['be', 'bee'], ['see', 'sea'], ['hi', 'high'], ['no', 'know'], ['bye', 'by', 'buy'],
    ['sun', 'son'], ['red', 'read'], ['right', 'write', 'wright'], ['here', 'hear'],
    ['meet', 'meat'], ['week', 'weak'], ['eye', 'i'], ['pair', 'pear'], ['hour', 'our'],
    ['night', 'knight'], ['flower', 'flour'], ['bear', 'bare'], ['blue', 'blew'],
    ['new', 'knew'], ['wear', 'where'], ['there', 'their'], ['dear', 'deer'],
    ['tail', 'tale'], ['sail', 'sale'], ['mail', 'male'], ['rain', 'reign'],
    ['way', 'weigh'], ['wait', 'weight'], ['whole', 'hole'], ['wood', 'would'],
    ['piece', 'peace'], ['break', 'brake'], ['made', 'maid'], ['road', 'rode'],
    ['toe', 'tow'], ['so', 'sew'], ['ant', 'aunt'], ['hair', 'hare'], ['plane', 'plain'],
    ['stare', 'stair'], ['main', 'mane'], ['pale', 'pail']
  ];
  var HOMOPHONE_ALIAS = (function () {
    var m = {};
    for (var i = 0; i < HOMOPHONE_GROUPS.length; i++) {
      var g = HOMOPHONE_GROUPS[i];
      for (var j = 1; j < g.length; j++) m[g[j]] = g[0];
    }
    return m;
  })();
  /* 소문자로 · 구두점(마침표·쉼표·하이픈 등)은 공백 · 아포스트로피는 제거 · 숫자는 유지 */
  function cleanSpeech(s) {
    return String(s == null ? '' : s).toLowerCase().replace(/(\d),(\d{3})(?!\d)/g, '$1$2')
      .replace(/[^a-z0-9' ]+/g, ' ').replace(/'/g, '').replace(/\s+/g, ' ').trim();
  }
  function speechTokens(s) {
    var c = cleanSpeech(s);
    return c ? c.split(' ') : [];
  }
  function aliasTok(t) { return HOMOPHONE_ALIAS[t] || t; }
  /* "twenty one" → 21 · "one hundred" → 100 · "thousand" → 1000 · "oh" → 0 (숫자 단어가 아니면 null) */
  function parseCardinal(toks) {
    if (!toks.length) return null;
    var total = 0, cur = 0, used = false;
    for (var i = 0; i < toks.length; i++) {
      var t = toks[i];
      if (t === 'and') { if (!used) return null; continue; }
      if (t === 'a' && i + 1 < toks.length && (toks[i + 1] === 'hundred' || toks[i + 1] === 'thousand')) { cur += 1; used = true; continue; }
      if (NUM_WORD_ONES.hasOwnProperty(t)) { cur += NUM_WORD_ONES[t]; used = true; continue; }
      if (NUM_WORD_TENS.hasOwnProperty(t)) { cur += NUM_WORD_TENS[t]; used = true; continue; }
      if (t === 'hundred') { cur = (cur || 1) * 100; used = true; continue; }
      if (t === 'thousand') { total += (cur || 1) * 1000; cur = 0; used = true; continue; }
      return null;
    }
    return used ? total + cur : null;
  }
  /* "twenty first" → 21 · "one hundred first" → 101 · "hundredth" → 100 (서수) */
  function parseOrdinal(toks) {
    if (!toks.length) return null;
    var last = toks[toks.length - 1];
    if (toks.length === 1) return NUM_ORD_WORDS.hasOwnProperty(last) ? NUM_ORD_WORDS[last] : null;
    if (NUM_ORD_WORDS.hasOwnProperty(last) && NUM_ORD_WORDS[last] < 10) {
      var c = parseCardinal(toks.slice(0, -1));
      if (c != null && c > 0 && c % 10 === 0) return c + NUM_ORD_WORDS[last];
    }
    return null;
  }
  /* 토큰 배열 → 비교용 키: "num:10" · "ord:1" · "w:apple" (동음이의어는 대표 철자로) */
  function canonicalPhrase(toks) {
    if (!toks.length) return '';
    var al = [];
    for (var i = 0; i < toks.length; i++) al.push(aliasTok(toks[i]));
    if (al.length === 1) {
      var t = al[0];
      var mo = /^(\d+)(st|nd|rd|th)$/.exec(t);
      if (mo) return 'ord:' + String(parseInt(mo[1], 10));
      if (/^\d+$/.test(t)) return 'num:' + String(parseInt(t, 10));
    }
    var ord = parseOrdinal(al);
    if (ord != null) return 'ord:' + String(ord);
    var num = parseCardinal(al);
    if (num != null) return 'num:' + String(num);
    return 'w:' + al.join(' ');
  }
  function speechMatches(word, transcript) {
    var wToks = speechTokens(word);
    if (!wToks.length) return false;
    var tToks = speechTokens(transcript);
    if (!tToks.length) return false;
    var wFlat = wToks.join('');
    /* 1) 구두점만 지운 철자 그대로(띄어쓰기 무시) — 기존 동작 유지 */
    if (tToks.join('') === wFlat) return true;
    /* 2) 정규화 키 비교 — 숫자 ↔ 영어 단어 · 서수 · 동음이의어 */
    var wKey = canonicalPhrase(wToks);
    var maxN = Math.min(tToks.length, Math.max(wToks.length, 4));
    for (var len = 1; len <= maxN; len++) {
      for (var i = 0; i + len <= tToks.length; i++) {
        if (canonicalPhrase(tToks.slice(i, i + len)) === wKey) return true;
      }
    }
    /* 3) 띄어쓰기 없이 붙은 토큰 하나 (예: "icecream" ↔ "ice cream") */
    for (var j = 0; j < tToks.length; j++) if (tToks[j] === wFlat) return true;
    return false;
  }
  /* alts: ['apple', 'apples'] 같은 인식 후보 배열 → { ok, heard, matched? } */
  function matchAlternatives(word, alts) {
    var list = (alts || []).map(function (a) { return String(a == null ? '' : a); }).filter(Boolean);
    for (var i = 0; i < list.length; i++) {
      if (speechMatches(word, list[i])) return { ok: true, heard: list[i], matched: list[i] };
    }
    return { ok: false, heard: list[0] || '' };
  }


  /* ---------- 레이스(주사위)용 '엄격한' 매칭 --------------------------------
     · 통과: 철자 그대로(띄어쓰기 무시) · 복수형(-s/-es) · 문장 속에 단어가 통째로
             · 숫자↔영어(0~1000 · 서수) · 정해진 동음이의어 목록(위 HOMOPHONE_GROUPS)
     · 불통과: 비슷하게 들리는 '다른' 단어 — bear↔there · cat↔bat · dog↔log · bear↔pear
     (느슨한 편집거리/유사발음 매칭은 넣지 않아요!) */
  function normWord(s) {
    return String(s == null ? '' : s).toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
  }
  function stripLeadFillers(s) {
    var t = s, guard = 0;
    var fill = ['it is ', 'its ', 'this is ', 'that is ', 'i see a ', 'i see ', 'a ', 'an ', 'the ', 'uh ', 'um ', 'ah ', 'and ', 'is '];
    while (guard++ < 6) {
      var hit = false;
      for (var i = 0; i < fill.length; i++) {
        if (t.indexOf(fill[i]) === 0) { t = t.slice(fill[i].length); hit = true; break; }
      }
      if (!hit) break;
    }
    return t.trim();
  }
  function strictMatch(heard, word) {
    if (!word) return false;
    var raw = String(heard == null ? '' : heard);
    var h0 = stripLeadFillers(normWord(raw));
    if (!h0) return false;
    var targets = [word.w, word.say].filter(Boolean);
    /* 0) 숫자·서수·동음이의어·구두점 정규화 (bomb/core.js 3350f97 그대로) */
    for (var i = 0; i < targets.length; i++) {
      try { if (speechMatches(targets[i], raw)) return true; } catch (e) { }
      try { if (speechMatches(targets[i], h0)) return true; } catch (e) { }
    }
    var toks = h0.split(' ');
    var flat = toks.join('');
    for (var ti = 0; ti < targets.length; ti++) {
      var t = normWord(String(targets[ti]).replace(/[-']/g, ' ')).replace(/\s+/g, '');
      if (!t) continue;
      /* 1) 철자 그대로(띄어쓰기 무시) · 복수형까지 '정확히 같은 단어'만 */
      if (flat === t) return true;
      if (flat === t + 's' || flat === t + 'es') return true;
      /* 2) 문장 속에 이 단어가 통째로 들어 있을 때만 (예: "it's a bear") */
      for (var k = 0; k < toks.length; k++) {
        if (toks[k] === t || toks[k] === t + 's' || toks[k] === t + 'es') return true;
      }
    }
    return false;
  }

  global.ChaeumSpeech = {
    cleanSpeech: cleanSpeech,
    speechTokens: speechTokens,
    canonicalPhrase: canonicalPhrase,
    speechMatches: speechMatches,
    matchAlternatives: matchAlternatives,
    strictMatch: strictMatch
  };

  /* ==========================================================================
     🎤 ChaeumMic — 하나만 만들어 계속 다시 쓰는 SpeechRecognition
     --------------------------------------------------------------------------
     · Android Chrome: 단어·차례마다 new SpeechRecognition() 을 만들면
       "마이크 허용하시겠습니까?" 팝업이 매번 떠요 → 인스턴스 1개를 만들어 재사용!
       (getUserMedia 는 전혀 쓰지 않음 · SpeechRecognition 이 직접 권한을 받아요)
     · iOS Safari: interimResults=true — 말하는 도중 중간 결과도 즉시 판정
     · 듣는 동안 BGM·효과음 완전 음소거(SFX.micMute) → 끝나면 원래대로
     · network·no-speech·aborted 같은 일시 오류로 영구 잠김 없음 — 다시 누르면 초기화
     ========================================================================== */
  var SR = global.SpeechRecognition || global.webkitSpeechRecognition;
  var mic = { rec: null, sess: null, pending: null, running: false, token: 0, active: false, denied: false, broken: false, lastError: '', hinted: false };
  var PERM_HINT = "팝업에서 '사이트 방문 시 허용'을 눌러 주세요!";
  var permGranted = false;
  try {
    if (global.navigator && global.navigator.permissions && global.navigator.permissions.query) {
      global.navigator.permissions.query({ name: 'microphone' }).then(function (p) {
        permGranted = (p && p.state === 'granted');
      }).catch(function () { });
    }
  } catch (e) { }

  function micMute(on) {
    try { var S = global.ChaeumSfx; if (S && S.micMute) S.micMute(!!on); } catch (e) { }
  }
  function micSupports() { return !!SR; }
  function micHint() {
    if (mic.hinted || permGranted) return '';
    mic.hinted = true;
    return PERM_HINT;
  }
  function micErrText(code) {
    switch (code) {
      case 'not-allowed':
      case 'service-not-allowed': return "마이크 권한이 없어요. 팝업에서 '사이트 방문 시 허용'을 눌러 주세요!";
      case 'no-speech': return '잘 안 들렸어요. 한 번 더 눌러 보세요!';
      case 'network': return '음성 인식 연결이 잠깐 끊겼어요. 다시 눌러 보세요!';
      case 'audio-capture': return '마이크를 찾지 못했어요. 다시 눌러 보세요!';
      case 'language-not-supported': return '이 기기에서는 영어 음성 인식을 지원하지 않아요. 선생님 판정을 눌러 주세요!';
      case 'unsupported': return '이 브라우저는 마이크 읽기를 지원하지 않아요. 선생님 판정을 눌러 주세요!';
      case 'start-failed': return '마이크를 켜지 못했어요. 다시 눌러 보세요!';
      case 'aborted': return '';
      default: return '잘 안 들렸어요. 다시 눌러 보세요!';
    }
  }
  /* 일시 오류(network·no-speech 등)로 표시된 잠금을 다시 누를 때마다 초기화 */
  function micRetryReset() { mic.broken = false; mic.denied = false; }
  function micBlocked() { return (!SR) || mic.denied || mic.broken; }

  /* 페이지당 1번만 만드는 SpeechRecognition — 권한 팝업 반복 방지 */
  function micEnsureRec() {
    if (mic.rec) return mic.rec;
    if (!SR) return null;
    var rec;
    try { rec = new SR(); } catch (e) { return null; }
    rec.lang = 'en-US';
    rec.interimResults = true;   /* 말하는 도중 중간 결과도 즉시 판정 */
    rec.continuous = false;
    rec.maxAlternatives = 3;     /* 3개까지 — 정답 단어가 '정확히' 들렸을 때만 통과 (오인식 방지) */
    rec.onstart = function () {
      var s = mic.sess; if (!s) return;
      try { s.h.onStart && s.h.onStart(); } catch (e) { }
    };
    rec.onresult = function (ev) { onMicResult(ev); };
    rec.onerror = function (ev) { onMicError(ev); };
    rec.onend = function () { onMicEnd(); };
    mic.rec = rec;
    return rec;
  }
  function micAlts(ev) {
    var results = (ev && ev.results) || [];
    var alts = [];
    for (var i = results.length - 1; i >= 0; i--) {   /* 최신 결과(중간 포함)의 후보부터 */
      var res = results[i]; if (!res) continue;
      for (var a = 0; a < res.length; a++) {
        var tr = res[a] && res[a].transcript ? String(res[a].transcript).trim() : '';
        if (tr && alts.indexOf(tr) < 0) alts.push(tr);
      }
    }
    return alts;
  }
  function micFinish(s, kind, heard, alts) {
    if (!s || s.settled) return;
    s.settled = true; mic.active = false; micMute(false);
    try {
      if (kind === 'match') s.h.onMatch && s.h.onMatch(heard, alts || []);
      else if (kind === 'fail') s.h.onFail && s.h.onFail(heard, alts || []);
    } catch (e) { }
    try { if (mic.rec) mic.rec.stop(); } catch (e) { }
  }
  function onMicResult(ev) {
    var s = mic.sess; if (!s || s.settled) return;
    var alts = micAlts(ev);
    if (!alts.length) return;
    s.got = true; s.lastAlts = alts; s.lastHeard = alts[0];
    var matched = '';
    try { matched = s.match(alts) || ''; } catch (e) { matched = ''; }
    if (matched) { micFinish(s, 'match', matched, alts); return; }
    var results = (ev && ev.results) || [];
    var lastRes = results[results.length - 1];
    if (lastRes && lastRes.isFinal) { micFinish(s, 'fail', s.lastHeard, alts); return; }
    try { s.h.onInterim && s.h.onInterim(s.lastHeard, alts); } catch (e) { }
  }
  function onMicError(ev) {
    var code = (ev && ev.error) || 'error';
    if (code === 'aborted') return;
    mic.lastError = code;
    if (code === 'not-allowed' || code === 'service-not-allowed' || code === 'audio-capture') mic.denied = true;
    else if (code === 'network' || code === 'language-not-supported') mic.broken = true;
    micMute(false); mic.active = false;
    var s = mic.sess;
    if (s && !s.settled) {
      s.settled = true;
      try { s.h.onError && s.h.onError(code); } catch (e) { }
    }
  }
  function onMicEnd() {
    mic.running = false;
    micMute(false);
    var s = mic.sess;
    if (s) {
      mic.active = false;
      if (!s.settled && s.lastAlts && s.lastAlts.length) {
        /* onend 가 왔는데 아직 판정 전 — 마지막으로 들린 말로 정답인지만 한 번 더 확인 */
        var matched = '';
        try { matched = s.match(s.lastAlts) || ''; } catch (e) { matched = ''; }
        if (matched) micFinish(s, 'match', matched, s.lastAlts);
      }
      if (!s.ended) { s.ended = true; try { s.h.onEnd && s.h.onEnd(!!s.got); } catch (e) { } }
      if (mic.sess === s) mic.sess = null;
    }
    if (mic.pending) setTimeout(launchPending, 0);
  }
  function launchPending() {
    var p = mic.pending; if (!p) return;
    mic.pending = null;
    var rec = mic.rec;
    if (!rec) { try { p.h.onError && p.h.onError('unsupported'); } catch (e) { } return; }
    var s = { id: ++mic.token, match: p.matchFn, h: p.h, settled: false, ended: false, got: false, lastAlts: [], lastHeard: '' };
    mic.sess = s; mic.active = true; micMute(true);
    var tries = 0;
    (function attempt() {
      if (mic.sess !== s || s.settled || mic.running) return;
      try { rec.start(); mic.running = true; }
      catch (e) {
        /* Android Chrome: 앞 세션이 아직 stopping 이라 start() 가 거부될 수 있어요 — 조금 기다렸다 다시 */
        mic.active = false; micMute(false);
        if (++tries > 5) {
          if (mic.sess === s) mic.sess = null;
          if (!s.settled) { s.settled = true; try { p.h.onError && p.h.onError('start-failed'); } catch (e2) { } }
          return;
        }
        setTimeout(function () { mic.active = true; micMute(true); attempt(); }, 140);
      }
    })();
  }
  /* start(word, matchFn(alts)->matchedString|'', handlers) — 클릭 핸들러 안에서 동기 호출 */
  function micStart(word, matchFn, h) {
    h = h || {};
    if (!SR) { try { h.onError && h.onError('unsupported'); } catch (e) { } return false; }
    /* 🔇 발음 듣기 TTS 가 남아 있으면 마이크가 먹통 — 시작 직전에 반드시 취소 (await 금지!) */
    try { if (global.speechSynthesis) global.speechSynthesis.cancel(); } catch (e) { }
    var rec = micEnsureRec();
    if (!rec) { try { h.onError && h.onError('unsupported'); } catch (e) { } return false; }
    /* 이전 시도 정리 (인스턴스는 그대로 재사용) */
    if (mic.sess) {
      var old = mic.sess;
      mic.sess = null; mic.active = false;
      if (!old.settled) { old.settled = true; old.ended = true; }
    }
    mic.pending = { matchFn: matchFn, h: h };
    if (mic.running) {
      /* 앞 시도가 아직 stopping — onend 가 오면 그때 이어서 시작 */
      try { rec.abort(); } catch (e) { }
      return true;
    }
    launchPending();
    return true;
  }
  function micStop() {
    mic.pending = null;
    var s = mic.sess;
    mic.sess = null; mic.active = false; micMute(false);
    if (s && !s.settled) s.settled = true;
    if (s && !s.ended) { s.ended = true; try { s.h.onEnd && s.h.onEnd(false); } catch (e) { } }
    try { if (mic.rec && mic.running) mic.rec.abort(); } catch (e) { }
  }

  global.ChaeumMic = {
    supports: micSupports,
    start: micStart,
    stop: micStop,
    hint: micHint,
    errText: micErrText,
    retryReset: micRetryReset,
    blocked: micBlocked,
    hintText: PERM_HINT,
    state: function () { return { active: mic.active, running: mic.running, denied: mic.denied, broken: mic.broken, lastError: mic.lastError, hasRec: !!mic.rec, token: mic.token }; }
  };
})(typeof window !== 'undefined' ? window : globalThis);
