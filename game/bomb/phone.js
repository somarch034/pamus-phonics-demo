/* ==========================================================================
   채움 플레이그라운드 · 시한폭탄 돌리기 — 학생 폰
   (솔로 연습 + 실시간 컨트롤러 ?room=XXXX · 0원)
   --------------------------------------------------------------------------
   ① 솔로 모드 (room 파라미터 없음): 덱 고르고 30초 동안 폭탄을 최대한 많이 패스!
   ② 방 모드 (?room=XXXX): /game/bomb/board/ 칠판과 realtime.js(chaeum-bomb-) 로 연결
      · 입장(이름) → 로비 → 폭탄을 들면: 큰 폭탄 + 단어 + [🎤 마이크 눌러 말하기]
      · Web Speech API(en-US · interimResults · maxAlternatives 3)로 정확히 들렸을 때만 패스!
        - iOS Safari: 말하는 '도중'에 올라오는 중간 결과도 즉시 검사 → 바로 통과!
        - 듣는 동안은 도화선 소리(fuseTick)·BGM·TTS 를 모두 멈춰 아이폰 마이크를 보호!
        → 💨 휙!! 폭탄이 다음 친구에게 날아가요 (칠판이 판정)
      · 마이크 권한이 없거나 막히면 → [터치 퀴즈로 패스] (작고 다정한 대체 버튼)
      · 안 들고 있으면 → "휴~ 안전해요!" + 누구에게 폭탄이 갔는지
      · 도화선 0 → 💥 펑!! (남은 초는 숨겨요 · 쿵쿵 뛰는 박자와 도화선 소리만 빨라져요)
      · 선생님이 방을 닫으면 room_closed → 입장 화면으로
   ========================================================================== */
(function () {
  'use strict';

  var CFG = window.CHAEUM_BOMB;
  var CORE = window.ChaeumBombCore;
  var SFX = window.ChaeumSfx;
  var RT = window.ChaeumRealtime;

  var $ = function (s, r) { return (r || document).querySelector(s); };
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }
  function connyById(id) { return CFG.connies.filter(function (c) { return c.id === id; })[0] || CFG.connies[0]; }
  function vibrate(pattern) { try { if (navigator.vibrate) navigator.vibrate(pattern); } catch (e) { } }

  /* ======================================================================
     🔊 TTS — 🔊 힌트 버튼을 누를 때만 단어 발음을 들려줘요 (en-US)
     ====================================================================== */
  var ttsVoice = null;
  function loadVoices() {
    try {
      if (!window.speechSynthesis) return;
      var vs = window.speechSynthesis.getVoices() || [];
      var pref = ['Samantha', 'Google US English', 'Karen', 'Daniel', 'Microsoft Zira', 'Microsoft Aria', 'Alex'];
      var en = vs.filter(function (v) { return /^en[-_]US/i.test(v.lang) || /^en[-_]GB/i.test(v.lang) || /^en/i.test(v.lang); });
      if (!en.length) return;
      for (var p = 0; p < pref.length; p++) {
        for (var i = 0; i < en.length; i++) if (en[i].name.indexOf(pref[p]) >= 0) { ttsVoice = en[i]; return; }
      }
      ttsVoice = en.filter(function (v) { return /^en[-_]US/i.test(v.lang); })[0] || en[0];
    } catch (e) { }
  }
  if (window.speechSynthesis) {
    loadVoices();
    try { window.speechSynthesis.onvoiceschanged = loadVoices; } catch (e) { }
  }
  function speak(text) {
    try {
      if (!window.speechSynthesis || !text) return;
      if (MIC.active) return;   /* 🎤 듣는 동안엔 TTS 금지 — 아이폰 Safari 마이크 먹통 방지 */
      window.speechSynthesis.cancel();
      var u = new window.SpeechSynthesisUtterance(String(text));
      u.lang = 'en-US'; u.rate = 0.86; u.pitch = 1.04;
      if (ttsVoice) u.voice = ttsVoice;
      window.speechSynthesis.speak(u);
    } catch (e) { }
  }
  function pulse(el) { if (!el) return; el.classList.remove('playing'); void el.offsetWidth; el.classList.add('playing'); }

  var toastTimer = null;
  function toast(msg, ms) {
    var t = $('#toast');
    if (!t) return;
    t.textContent = msg; t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.hidden = true; }, ms || 2000);
  }
  function shake(el) { if (!el) return; el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake'); }

  function showWhoosh(text) {
    var el = document.createElement('div');
    el.className = 'whoosh-banner';
    el.textContent = text || '💨 휙!!';
    document.body.appendChild(el);
    setTimeout(function () { try { el.remove(); } catch (e) { } }, 950);
  }

  /* ======================================================================
     🎤 마이크 (Web Speech API · en-US · maxAlternatives = 3)
     · 엉뚱한 오인식이 섞여도 '정답 단어가 정확히' 들렸을 때만 통과!
     · iOS Safari: interimResults = true — 말하는 '도중'에 올라오는 중간 결과까지
       전부 CORE.matchAlternatives 로 즉시 검사 → 정답이면 그 자리에서 바로 통과!
       (onend 때 아직 판정 전이면 마지막으로 들린 말로 한 번 더 판정!)
     · iOS Safari: 음성인식 중에 Web Audio(도화선 소리·BGM)나 TTS 가 나오면
       마이크가 먹통이 돼요 → 듣는 동안 fuseTick 정지 + BGM 완전 음소거(0.0001),
       rec.start() 직전에 speechSynthesis.cancel()!
     · 일시적인 오류(network 등)로 마이크가 영구히 잠기지 않게 다시 누르면 초기화!
     ====================================================================== */
  var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  /* 🎤 Android Chrome: 단어·차례마다 new SpeechRecognition() 을 만들면 "마이크 허용하시겠습니까?"
     팝업이 매번 떠요 → 인스턴스 1개를 만들어 계속 재사용 (getUserMedia 는 전혀 쓰지 않음) */
  var MIC = { rec: null, session: null, pending: null, running: false, active: false, denied: false, broken: false, lastError: '', hinted: false };
  var PERM_HINT = "팝업에서 '사이트 방문 시 허용'을 눌러 주세요!";
  var permGranted = false;
  try {
    if (navigator.permissions && navigator.permissions.query) {
      navigator.permissions.query({ name: 'microphone' }).then(function (p) { permGranted = (p && p.state === 'granted'); }).catch(function () { });
    }
  } catch (e) { }

  function micMute(on) { try { if (SFX && SFX.micMute) SFX.micMute(!!on); } catch (e) { } }
  /* 첫 권한 요청 때만 한 줄 안내 — 이미 허용된 기기에서는 뜨지 않음 */
  function micHint() {
    if (MIC.hinted || permGranted) return '';
    MIC.hinted = true;
    return PERM_HINT;
  }

  function micEnsureRec() {
    if (MIC.rec) return MIC.rec;
    if (!SR) return null;
    var rec;
    try { rec = new SR(); } catch (e) { return null; }
    rec.lang = 'en-US';
    rec.interimResults = true;   /* iOS Safari: 짧은 단어도 말하는 즉시 중간 결과로 잡아요 */
    rec.continuous = false;
    rec.maxAlternatives = 3;     /* 3개까지 — 정답 단어가 '정확히' 들렸을 때만 통과 (오인식 방지) */
    rec.onstart = function () {
      var s = MIC.session; if (!s) return;
      try { s.h.onStart && s.h.onStart(); } catch (e) { }
    };
    rec.onresult = function (ev) { onRecResult(ev); };
    rec.onerror = function (ev) { onRecError(ev); };
    rec.onend = function () { onRecEnd(); };
    MIC.rec = rec;
    return rec;
  }
  function recAlts(ev) {
    var results = (ev && ev.results) || [];
    var alts = [];
    for (var i = results.length - 1; i >= 0; i--) {   /* 최신 결과(중간 포함)의 후보부터 */
      var res = results[i];
      if (!res) continue;
      for (var a = 0; a < res.length; a++) {
        var tr = res[a] && res[a].transcript ? String(res[a].transcript).trim() : '';
        if (tr && alts.indexOf(tr) < 0) alts.push(tr);
      }
    }
    return alts;
  }
  function micSettle(s, ok, heard, alts, matched) {
    if (!s || s.settled) return;
    s.settled = true;
    MIC.active = false;
    micMute(false);
    try { s.h.onResult && s.h.onResult(ok, heard, alts || [], matched || ''); } catch (e) { }
    try { if (MIC.rec) MIC.rec.stop(); } catch (e) { }
  }
  function onRecResult(ev) {
    var s = MIC.session;
    if (!s || s.settled) return;
    var alts = recAlts(ev);
    if (!alts.length) return;
    s.got = true;
    s.lastAlts = alts;
    s.lastHeard = alts[0];
    var m = CORE.matchAlternatives(s.word, alts);
    if (m.ok) {                                      /* 말하는 도중이라도 정답이면 즉시 통과! */
      micSettle(s, true, String(m.heard || s.lastHeard).trim(), alts, m.matched || '');
      return;
    }
    var results = (ev && ev.results) || [];
    var lastRes = results[results.length - 1];
    if (lastRes && lastRes.isFinal) {                 /* 최종 결과까지 왔는데 정답이 아니에요 */
      micSettle(s, false, s.lastHeard, alts, '');
    } else {
      try { s.h.onInterim && s.h.onInterim(s.lastHeard, alts); } catch (e) { }    /* "듣는 중: bat" 실시간 자막 */
    }
  }
  function onRecError(ev) {
    var code = (ev && ev.error) || 'error';
    if (code === 'aborted') return;                  /* 내가 멈춤 / 새 시도로 교체 */
    MIC.lastError = code;
    if (code === 'not-allowed' || code === 'service-not-allowed' || code === 'audio-capture') MIC.denied = true;
    else if (code === 'network' || code === 'language-not-supported') MIC.broken = true;
    micMute(false);
    MIC.active = false;
    var s = MIC.session;
    if (s && !s.settled) {
      s.settled = true;
      try { s.h.onError && s.h.onError(code); } catch (e) { }
    }
  }
  function onRecEnd() {
    MIC.running = false;
    micMute(false);
    var s = MIC.session;
    if (s) {
      MIC.active = false;
      if (!s.settled && s.lastAlts && s.lastAlts.length) {
        /* onend 가 왔는데 아직 판정 전 — 마지막으로 들린 말로 한 번 더 판정! */
        var m = CORE.matchAlternatives(s.word, s.lastAlts);
        if (m.ok) micSettle(s, true, String(m.heard || s.lastHeard).trim(), s.lastAlts, m.matched || '');
        else if (s.lastHeard) micSettle(s, false, s.lastHeard, s.lastAlts, '');
      }
      if (!s.ended) { s.ended = true; try { s.h.onEnd && s.h.onEnd(!!s.got); } catch (e) { } }
      if (MIC.session === s) MIC.session = null;
    }
    if (MIC.pending) setTimeout(launchPending, 0);
  }
  function launchPending() {
    var p = MIC.pending; if (!p) return;
    MIC.pending = null;
    var rec = MIC.rec;
    if (!rec) { try { p.h.onError && p.h.onError('unsupported'); } catch (e) { } return; }
    var s = { word: p.word, h: p.h, settled: false, ended: false, got: false, lastAlts: [], lastHeard: '' };
    MIC.session = s; MIC.active = true; micMute(true);
    var tries = 0;
    (function attempt() {
      if (MIC.session !== s || s.settled || MIC.running) return;
      try { rec.start(); MIC.running = true; }
      catch (e) {
        /* Android Chrome: 앞 세션이 아직 stopping 이라 start() 가 거부될 수 있어요 — 조금 기다렸다 다시 */
        MIC.active = false; micMute(false);
        if (++tries > 5) {
          if (MIC.session === s) MIC.session = null;
          if (!s.settled) { s.settled = true; try { p.h.onError && p.h.onError('start-failed'); } catch (e2) { } }
          return;
        }
        setTimeout(function () { MIC.active = true; micMute(true); attempt(); }, 140);
      }
    })();
  }
  function micAbort() {
    MIC.pending = null;
    var s = MIC.session;
    MIC.session = null; MIC.active = false;
    micMute(false);
    if (s && !s.settled) s.settled = true;
    if (s && !s.ended) s.ended = true;
    try { if (MIC.rec && MIC.running) MIC.rec.abort(); } catch (e) { }
  }
  /* h = { onStart, onInterim(heard, alts), onResult(ok, heard, alts, matched), onError(code), onEnd(got) } */
  function listenOnce(word, h) {
    h = h || {};
    if (!SR) { h.onError && h.onError('unsupported'); return false; }
    /* 🔇 발음 듣기 TTS 가 남아 있으면 마이크가 먹통 — 시작 직전에 반드시 취소 (await 금지: 클릭 안에서 동기 호출!) */
    try { if (window.speechSynthesis) window.speechSynthesis.cancel(); } catch (e) { }
    var rec = micEnsureRec();
    if (!rec) { h.onError && h.onError('unsupported'); return false; }
    /* 이전 시도 정리 (인스턴스는 그대로 재사용) */
    if (MIC.session) {
      var old = MIC.session;
      MIC.session = null; MIC.active = false;
      if (!old.settled) { old.settled = true; old.ended = true; }
    }
    MIC.pending = { word: word, h: h };
    if (MIC.running) {
      /* 앞 시도가 아직 stopping — onend 가 오면 그때 이어서 시작 */
      try { rec.abort(); } catch (e) { }
      return true;
    }
    launchPending();
    return true;
  }
  function micBlocking(code) {
    return code === 'not-allowed' || code === 'service-not-allowed' || code === 'audio-capture' ||
      code === 'network' || code === 'language-not-supported' || code === 'unsupported' || code === 'start-failed';
  }
  /* 실패한 정확한 이유를 한 줄로 — 선생님이 화면만 보고 원인을 바로 알 수 있게 */
  function micErrText(code) {
    switch (code) {
      case 'no-speech': return '잘 안 들렸어요! 한 번 더 말해 보세요. (no-speech)';
      case 'not-allowed':
      case 'service-not-allowed': return "마이크 권한이 없어요. 팝업에서 '사이트 방문 시 허용'을 눌러 주세요!";
      case 'audio-capture': return '마이크를 찾지 못했어요. 아래 [터치 퀴즈로 패스]를 눌러요! (audio-capture)';
      case 'network': return '음성 인식 연결이 잠깐 끊겼어요. 다시 [🎤 마이크]를 눌러 말해요! (network)';
      case 'language-not-supported': return '이 기기에서는 영어 음성 인식을 지원하지 않아요. 아래 [터치 퀴즈로 패스]를 눌러요! (language-not-supported)';
      case 'unsupported': return '이 브라우저는 마이크 인식을 지원하지 않아요. 아래 [터치 퀴즈로 패스]를 눌러요! (unsupported)';
      case 'start-failed': return '마이크를 켜지 못했어요. 다시 눌러 보거나 아래 [터치 퀴즈로 패스]를 눌러요! (start-failed)';
      case 'aborted': return '';
      default: return '마이크 오류 (' + code + ') — 다시 한 번 말해 보세요!';
    }
  }
  /* 마이크를 못 쓰는 상황이면 다정하게 안내 문구를 돌려줘요 */
  function micIssueNote() {
    if (!SR) return '이 브라우저는 마이크 인식을 지원하지 않아요. 아래 [터치 퀴즈로 패스]를 눌러요!';
    if (MIC.denied) return "마이크 권한이 없어요. 팝업에서 '사이트 방문 시 허용'을 눌러 주세요!";
    if (MIC.broken) return '마이크 인식이 잠깐 불안정했어요. 다시 [🎤 마이크]를 누르거나 아래 [터치 퀴즈로 패스]를 눌러요!';
    return '';
  }
  /* 일시적인 오류(network 등)로 잠긴 마이크를 다시 누를 때마다 초기화 — 스스로 회복! */
  function micRetryReset() {
    if (!MIC.broken && !MIC.denied) return;
    MIC.broken = false; MIC.denied = false;
    var notes = [document.getElementById('soloMicNote'), document.getElementById('rmMicNote')];
    for (var i = 0; i < notes.length; i++) if (notes[i]) notes[i].textContent = '';
  }
  function micBlocked() { return (!SR) || MIC.denied || MIC.broken; }

  /* ======================================================================
     🎧 SOLO MODE — 30초 동안 폭탄을 얼마나 많이 패스?
     ====================================================================== */
  var SOLO_TIME = 30;
  var SOLO_LS = 'chaeum_bomb_solo_v1';
  var SOLO_BGM_LS = 'chaeum_bomb_solo_bgm';
  var SOLO_BGM_TRACK_LS = 'chaeum_bomb_solo_bgm_track';
  var BGM_RANDOM = 'random';
  var bgmChoice = BGM_RANDOM;            // 'random' 또는 구체 트랙 id
  function bgmTrackList() { return (SFX && SFX.bgmTracks ? SFX.bgmTracks() : []) || []; }
  function bgmTrackName(id) {
    var list = bgmTrackList();
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i].name;
    return list.length ? list[0].name : '배경음악';
  }
  function bgmPickRandom(excludeId) {
    var list = bgmTrackList();
    var pool = list.filter(function (t) { return t.id !== excludeId; });
    if (!pool.length) pool = list;
    if (!pool.length) return '';
    return pool[(Math.random() * pool.length) | 0].id;
  }
  function bgmChoiceLabel() {
    if (bgmChoice === BGM_RANDOM) return '🔀 랜덤 (' + bgmTrackName(SFX && SFX.bgmGetTrack ? SFX.bgmGetTrack() : '') + ')';
    return bgmTrackName(bgmChoice);
  }
  /* 게임을 시작할 때마다: 🔀 랜덤이면 4트랙 중 지난 곡과 다른 곡을 골라 첫 음부터 재생 */
  function applyBgmForStart() {
    if (!SFX || !SFX.bgmTrack) return;
    if (bgmChoice !== BGM_RANDOM) { SFX.bgmTrack(bgmChoice); return; }
    var cur = SFX.bgmGetTrack ? SFX.bgmGetTrack() : '';
    var pick = bgmPickRandom(cur);
    if (pick) SFX.bgmTrack(pick);
    var sel = $('#bgmTrackSel');
    if (sel && sel.value !== BGM_RANDOM) sel.value = BGM_RANDOM;
  }
  function fillBgmTrackOptions() {
    var sel = $('#bgmTrackSel');
    if (!sel || !SFX || !SFX.bgmTracks) return;
    var list = bgmTrackList();
    var icons = { marimba: '🎵', arcade: '🕹️', circus: '🎪', ukulele: '🌴' };
    var html = '<option value="' + BGM_RANDOM + '">🔀 랜덤</option>';
    for (var i = 0; i < list.length; i++) {
      html += '<option value="' + list[i].id + '">' + (icons[list[i].id] || '🎵') + ' ' + esc(list[i].name) + '</option>';
    }
    sel.innerHTML = html;
    sel.value = bgmChoice;
  }
  var S = {
    deckId: 'sd1_u1', bag: null, word: null, passes: 0, phase: 'join',
    deadline: 0, fuseMs: SOLO_TIME * 1000, tickId: null, lv: -1, nextTickAt: 0,
    busy: false, best: 0
  };

  function soloShow(view) {
    S.phase = view;
    $('#soloJoin').hidden = view !== 'join';
    $('#soloGame').hidden = view !== 'game';
    $('#soloWin').hidden = view !== 'win';
    soloBgmSync();
  }
  function soloBgmSync() {
    try { if (SFX && SFX.bgmPause) SFX.bgmPause(S.phase !== 'game'); } catch (e) { }
  }
  function soloGroupFill() {
    var sel = $('#soloGroup'); sel.innerHTML = '';
    CORE.groups().forEach(function (g) {
      var o = document.createElement('option');
      o.value = g.id; o.textContent = g.label + ' (' + g.count + '단어)';
      sel.appendChild(o);
    });
    sel.value = CORE.deckById(S.deckId).group;
  }
  function soloDeckFill() {
    var group = CORE.deckById(S.deckId).group;
    var sel = $('#soloDeck'); sel.innerHTML = '';
    CORE.groupDecks(group).forEach(function (d) {
      var o = document.createElement('option');
      o.value = d.id; o.textContent = d.label + ' · ' + d.items.length + '단어';
      sel.appendChild(o);
    });
    sel.value = S.deckId;
    var d = CORE.deckById(S.deckId);
    $('#soloInfo').textContent = d.label + ' · ' + d.items.length + '단어 · ' + d.items.slice(0, 5).map(function (it) { return it.w; }).join(', ') + ' …';
  }
  function soloSave() { try { localStorage.setItem(SOLO_LS, JSON.stringify({ deckId: S.deckId, best: S.best })); } catch (e) { } }
  function meaningLine(it) {
    if (!it) return '';
    if (it.m) return it.m;
    return [it.grp, it.ipa].filter(Boolean).join(' · ');
  }
  function soloSetBomb() {
    var wrap = $('#soloBombWrap');
    if (!wrap.dataset.built) { wrap.innerHTML = CORE.bombSvg(); wrap.dataset.built = '1'; }
    wrap.dataset.lv = '0';
  }
  function soloNextWord() {
    if (!S.bag) return;
    S.word = S.bag.next();
    if (!S.word) return;
    $('#soloWord').textContent = S.word.w;
    $('#soloWordSub').textContent = meaningLine(S.word);
    setHeard($('#soloHeard'), '', '');
  }
  function setHeard(el, text, cls) {
    if (!el) return;
    el.textContent = text || '';
    el.className = 'heard' + (cls ? ' ' + cls : '');
  }
  function soloInit() {
    try {
      var o = JSON.parse(localStorage.getItem(SOLO_LS) || '{}') || {};
      if (o.deckId && CORE.decks().some(function (d) { return d.id === o.deckId; })) S.deckId = o.deckId;
      S.best = +o.best || 0;
    } catch (e) { }
    soloGroupFill(); soloDeckFill();
    $('#soloGroup').addEventListener('change', function () {
      var list = CORE.groupDecks(this.value);
      if (list.length) S.deckId = list[0].id;
      soloDeckFill(); soloSave();
    });
    $('#soloDeck').addEventListener('change', function () { S.deckId = this.value; soloDeckFill(); soloSave(); });
    $('#soloStartBtn').addEventListener('click', function () { try { SFX.warm(); } catch (e) { } soloStart(); });
    $('#soloHintListen').addEventListener('click', function () {
      if (S.word) { speak(S.word.say || S.word.w); pulse(this); }
    });
    $('#soloMic').addEventListener('click', soloMicClick);
    $('#soloTap').addEventListener('click', function () { soloPass('(터치 패스)', 'tap'); });
    $('#soloAgainBtn').addEventListener('click', function () { try { SFX.warm(); } catch (e) { } soloStart(); });
    $('#soloAgainDeck').addEventListener('click', function () { soloShow('join'); });

    /* 📱 학생 폰은 BGM 을 재생하지 않습니다 — 배경음악은 선생님 칠판 전용 (#98763) */
    soloShow('join');
  }

  function soloStart() {
    var deck = CORE.deckById(S.deckId);
    S.bag = CORE.makeBag(deck.items);
    S.passes = 0;
    try { applyBgmForStart(); } catch (e) { }   // 🔀 랜덤이면 게임 시작마다 새 곡부터!
    S.busy = false;
    S.fuseMs = SOLO_TIME * 1000;
    S.deadline = Date.now() + S.fuseMs;
    S.lv = -1; S.nextTickAt = 0;
    $('#soloScore').innerHTML = '💨 <b>0</b>개 패스';
    $('#soloBoom').hidden = true;
    setHeard($('#soloHeard'), '', '');
    $('#soloMicNote').textContent = micBlocked() ? micIssueNote() : '';
    $('#soloTap').classList.toggle('urgent', micBlocked());
    soloSetBomb();
    soloNextWord();
    soloShow('game');
    clearInterval(S.tickId);
    S.tickId = setInterval(soloTick, 120);
    try { SFX.peek(); } catch (e) { }
  }
  function soloTick() {
    if (S.phase !== 'game') return;
    var left = Math.max(0, S.deadline - Date.now());
    var ratio = left / S.fuseMs;
    var lv = ratio > 0.5 ? 0 : ratio > 0.22 ? 1 : ratio > 0.07 ? 2 : 3;
    if (lv !== S.lv) {
      S.lv = lv;
      $('#soloBombWrap').dataset.lv = String(lv);
    }
    $('#soloFuseFill').style.width = Math.max(0, Math.min(100, ratio * 100)) + '%';
    $('#soloFuseBar').classList.toggle('low', ratio <= 0.22);
    var now = Date.now();
    if (now >= S.nextTickAt) {
      var gap = [1000, 650, 400, 220][lv];
      S.nextTickAt = now + gap;
      /* 🎤 듣는 동안에는 도화선 소리를 멈춰요 (아이폰 Safari 마이크 먹통 방지) */
      if (!MIC.active) { try { SFX.fuseTick(lv); } catch (e) { } }
    }
    if (left <= 0) soloBoom();
  }
  function soloMicClick() {
    if (S.phase !== 'game' || S.busy || !S.word) return;
    var btn = $('#soloMic');
    if (MIC.active) { micAbort(); btn.classList.remove('listening'); btn.textContent = '🎤 마이크 눌러 말하기'; setHeard($('#soloHeard'), '마이크를 멈췄어요. 다시 눌러 말해요!', ''); return; }
    micRetryReset();
    var hintS = micHint(); if (hintS) $('#soloMicNote').textContent = hintS;
    var word = S.word.w;
    var started = listenOnce(word, {
      onStart: function () {
        btn.classList.add('listening'); btn.textContent = '🎤 듣고 있어요…';
        var sn = $('#soloMicNote'); if (sn && sn.textContent === PERM_HINT) sn.textContent = '';
        setHeard($('#soloHeard'), '듣고 있어요! 단어를 또박또박 말해 보세요.', '');
      },
      onInterim: function (heard) {
        setHeard($('#soloHeard'), '듣는 중: “' + heard + '”', '');
      },
      onResult: function (ok, heard) {
        if (ok) {
          soloPass(heard, 'mic');
        } else {
          setHeard($('#soloHeard'), '다시 한 번! 들린 말: “' + heard + '”', 'bad');
          try { SFX.wrong(); } catch (e) { }
          shake(btn);
        }
      },
      onError: function (code) {
        var msg = micErrText(code);
        if (msg) setHeard($('#soloHeard'), msg, 'bad');
        if (micBlocking(code)) {
          $('#soloMicNote').textContent = micIssueNote();
          $('#soloTap').classList.add('urgent');
        }
      },
      onEnd: function () {
        btn.classList.remove('listening'); btn.textContent = '🎤 마이크 눌러 말하기';
      }
    });
    if (!started) { $('#soloMicNote').textContent = micIssueNote(); $('#soloTap').classList.add('urgent'); }
  }
  function soloPass(heard, mode) {
    if (S.phase !== 'game' || S.busy || !S.word) return;
    S.busy = true;
    micAbort();
    $('#soloMic').classList.remove('listening');
    $('#soloMic').textContent = '🎤 마이크 눌러 말하기';
    S.passes++;
    $('#soloScore').innerHTML = '💨 <b>' + S.passes + '</b>개 패스';
    try { SFX.correct(); SFX.passWhoosh(); } catch (e) { }
    showWhoosh('💨 휙!!');
    var wrap = $('#soloBombWrap');
    wrap.classList.remove('drop-in'); void wrap.offsetWidth; wrap.classList.add('fly-away');
    setTimeout(function () {
      if (S.phase !== 'game') return;
      wrap.classList.remove('fly-away');
      soloNextWord();
      wrap.classList.add('drop-in');
      S.busy = false;
    }, 420);
  }
  function soloBoom() {
    if (S.phase !== 'game') return;
    clearInterval(S.tickId); S.tickId = null;
    micAbort();
    try { SFX.boom(); } catch (e) { }
    vibrate([90, 60, 140]);
    var ov = $('#soloBoom');
    ov.innerHTML = '<div class="boom-card">' +
      '<div class="boom-art">' + CORE.puffSvg({ label: '펑!' }) + '</div>' +
      '<p class="boom-title">펑!! 하고 터졌어요</p>' +
      '<p class="boom-sub">' + S.passes + '개 패스!</p></div>';
    ov.hidden = false;
    shake($('#soloGame'));
    soloBgmSync();
    if (S.passes > S.best) { S.best = S.passes; soloSave(); }
    setTimeout(function () {
      ov.hidden = true;
      soloShow('win');
      $('#soloWinScore').textContent = S.passes + '개 패스!';
      var d = CORE.deckById(S.deckId);
      $('#soloWinSub').textContent = d.label + ' · 최고 기록 ' + S.best + '개';
      try { SFX.cheer(); } catch (e) { }
    }, 1500);
  }

  /* ======================================================================
     📱 ROOM MODE (?room=XXXX)
     ====================================================================== */
  function cleanRoom(r) { return String(r || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6); }
  var params = new URLSearchParams(location.search);
  var roomParam = cleanRoom(params.get('room')) || '';

  if (!roomParam) {
    soloInit();
    window.__phone = { S: S, MIC: MIC };
    return;   // ── 솔로 모드 ──
  }

  /* ---------- room mode: hide solo screens -------------------------------- */
  document.body.classList.add('room-mode');
  ['soloJoin', 'soloGame', 'soloWin'].forEach(function (id) {
    var el = document.getElementById(id); if (el) el.hidden = true;
  });
  try { document.title = '📱 시한폭탄 돌리기 · 채움 플레이그라운드'; } catch (e) { }

  var R = {
    room: roomParam, playerId: null, name: '', joined: false, joining: false, state: null,
    rt: null, joinTimer: null, view: '', lastHoldKey: '', wasHolder: false,
    holdPhKey: '',
    lastBoomKey: '', lastRoundKey: '', passLockUntil: 0, passLockTimer: null,
    leaveOpen: false, conn: null,
    /* 연결 감시 · 자동 재연결 · 방 닫힘 */
    lastMsgAt: 0, lastSyncAt: 0, syncDueAt: 0, stale: false, recoverAt: 0, auto: false,
    deadSince: 0, closed: false, closedReason: ''
  };
  var VIEW_IDS = { join: 'rmJoin', lobby: 'rmLobby', play: 'rmPlay', winner: 'rmWinner', closed: 'rmClosed' };

  function myPlayer() {
    var st = R.state;
    if (!st || !st.players) return null;
    return st.players.filter(function (p) { return p.id === R.playerId; })[0] || null;
  }
  function playerById(id) {
    var st = R.state;
    if (!st || !st.players) return null;
    return st.players.filter(function (p) { return p.id === id; })[0] || null;
  }
  function teamOf(p) { return (p && p.team >= 0 && R.state && R.state.teamCount) ? CORE.teamDef(p.team) : null; }

  /* ---------- realtime (iOS Safari 배경/복귀 자동 재연결 + 새로고침 자동 재입장) ----
     폰이 배경에 있다 돌아오면 WebRTC 연결이 소리 없이 끊겨 있는 경우가 있어요.
     → 대기 중에는 몇 초마다 상태를 다시 요청(sync_req), 조용한 화면도 확인 요청,
       응답이 없으면 같은 playerId·이름으로 조용히 다시 붙고,
       그래도 계속 응답이 없으면 '선생님이 방을 종료했어요' 화면으로. */
  var SYNC_EVERY = 1800;     // 로비 대기 중 상태 재요청 주기
  var SYNC_WAIT = 1800;      // 재요청 응답 대기 한도 (넘으면 끊긴 것)
  var PROBE_AFTER = 3000;    // 조용한 화면에서 상태 확인 주기
  var BEAT_AFTER = 1800;     // 폭탄을 들고 있을 때 확인 주기
  var RECOVER_WAIT = 8000;   // 재연결 시도 후 다시 시도까지 기다리는 시간
  var DEAD_AFTER = 15000;    // 다시 붙어도 계속 응답이 없으면 선생님 화면이 닫힌 것으로 판단
  var ID_KEY = 'chaeum_bomb_pid_' + roomParam;
  function saveIdentity() {
    try { sessionStorage.setItem(ID_KEY, JSON.stringify({ playerId: R.playerId, name: R.name })); } catch (e) { }
  }
  function clearIdentity() { try { sessionStorage.removeItem(ID_KEY); } catch (e) { } }
  function loadIdentity() {
    try {
      var o = JSON.parse(sessionStorage.getItem(ID_KEY) || 'null');
      if (o && o.playerId && o.name) return o;
    } catch (e) { }
    return null;
  }

  function connect() {
    var conn = RT.create({
      role: 'client', room: R.room, playerId: R.playerId,
      onMessage: function (msg) { if (conn !== R.rt) return; onRtMessage(msg); },
      onStatus: function () { if (conn === R.rt) updateConnUI(); },
      onPeerOpen: function () { if (conn === R.rt && (R.joined || R.joining)) sendHello(); },
      onPeerClose: function () { if (conn === R.rt) updateConnUI(); }
    });
    R.rt = conn;
  }
  function sendHello() {
    if (!R.playerId || !R.name || !R.rt) return;
    var m = { type: 'hello', playerId: R.playerId, name: R.name };
    if (R.joined || R.auto) m.resync = true;   // 조용한 재연결 — 보드는 환영 토스트 없이 상태만 다시 보내요
    try { R.rt.send(m); } catch (e) { }
  }
  function sendSyncReq() {
    if (!R.joined || !R.rt) return;
    try { R.rt.send({ type: 'sync_req' }); } catch (e) { }
    R.lastSyncAt = Date.now();
    if (!R.syncDueAt) R.syncDueAt = Date.now() + SYNC_WAIT;
  }
  function recoverConnection() {
    if (!R.joined) return;
    if (!R.stale) R.deadSince = Date.now();
    R.stale = true; R.syncDueAt = 0; R.lastMsgAt = Date.now(); R.recoverAt = Date.now();
    updateConnUI();
    try { if (R.rt) R.rt.close(); } catch (e) { }
    R.rt = null;
    connect();
    if (R.playerId && R.rt) R.rt.setPlayerId(R.playerId);
    // 같은 playerId·이름으로 다시 hello → 보드가 기존 자리(펑! 횟수·패스·팀) 그대로 이어 줘요
    setTimeout(function () { if (R.rt && (R.joined || R.joining)) sendHello(); }, 60);
  }
  function onResume() {
    if (!R.joined || !R.rt || R.closed) return;
    if (document.visibilityState === 'hidden') return;
    if (R.stale) { if (Date.now() - R.recoverAt > 1500) recoverConnection(); return; }
    if (Date.now() - R.lastMsgAt > 12000) { recoverConnection(); return; }
    R.lastSyncAt = 0;
    sendSyncReq();
  }
  function onRtMessage(msg) {
    R.lastMsgAt = Date.now();
    R.syncDueAt = 0;
    R.deadSince = 0;
    if (R.stale) { R.stale = false; updateConnUI(); }
    switch (msg.type) {
      case 'state':
        R.state = msg.state || null; afterState(); break;
      case 'welcome':
        if (msg.playerId !== R.playerId) break;
        R.joined = true; R.joining = false; R.auto = false;
        clearTimeout(R.joinTimer);
        if (msg.state) R.state = msg.state;
        saveIdentity();
        if (!msg.resync) {
          try { SFX.blip(); } catch (e) { }
          toast(msg.rejoined ? '🔄 다시 입장! 이어서 해요!' : '🎉 방에 입장했어요!', 1700);
        }
        afterState(); break;
      case 'replaced':
        R.joined = false; R.joining = false; R.auto = false;
        R.stale = false; R.syncDueAt = 0; R.deadSince = 0; R.state = null;
        clearIdentity();
        joinError('다른 기기에서 같은 이름으로 다시 들어왔어요. 이 화면은 잠시 쉬어요!');
        render(); break;
      case 'full':
        R.joining = false; R.joined = false; R.auto = false;
        R.stale = false; R.syncDueAt = 0; R.deadSince = 0;
        clearTimeout(R.joinTimer);
        clearIdentity();
        joinError('방이 가득 찼어요! 선생님께 말해 주세요.');
        render(); break;
      case 'kicked':
        R.joined = false; R.joining = false; R.auto = false;
        R.stale = false; R.syncDueAt = 0; R.deadSince = 0; R.state = null;
        clearIdentity();
        micAbort();
        joinError('선생님 화면에서 내보냈어요. 다시 입장할 수 있어요!');
        render(); break;
      case 'room_closed':
        handleRoomClosed(msg.reason);
        break;
      case 'fuse':
        /* 도화선 박자 — 남은 초는 모른 채 점점 빨라지는 쿵쿵 소리만!
           🎤 아이가 마이크로 말하는 동안에는 소리를 멈춰요 (아이폰 Safari 마이크 먹통 방지) */
        if (R.view === 'play' && R.state && R.state.roundState === 'active' && !R.state.paused) {
          if (!MIC.active) { try { SFX.fuseTick(msg.level | 0); } catch (e) { } }
          setBombLevel(msg.level | 0);
          if (msg.level >= 2) vibrate(18);
        }
        break;
      case 'misfire':
        try { SFX.wrong(); } catch (e) { }
        setHeard($('#rmHeard'), '앗, 폭탄이 이미 넘어갔어요!', 'bad');
        break;
    }
  }

  function setBombLevel(lv) {
    var wrap = $('#rmBombWrap');
    if (wrap) wrap.dataset.lv = String(Math.max(0, Math.min(3, lv | 0)));
  }

  /* 🚪 선생님이 방을 닫았어요 (뒤로가기 · 플레이그라운드 · 새 방 · 탭 닫기 · 선생님 화면이 오랫동안 응답 없음)
     → 폰은 방 상태를 즉시 지우고, 마이크·소리를 멈추고, '방이 끝났어요' 화면만 보여 줘요. */
  function handleRoomClosed(reason) {
    var isNew = (reason === 'new_room' || reason === 'newroom');
    var notice = isNew ? '🔄 새 방이 열렸어요! 선생님께 새 QR을 다시 찍어 주세요.' : '🚪 선생님이 방을 종료했어요!';
    R.leaveOpen = false;
    try { micAbort(); } catch (e) { }
    try { if (SFX && SFX.bgmPause) SFX.bgmPause(true); } catch (e) { }
    try { if (window.speechSynthesis) window.speechSynthesis.cancel(); } catch (e) { }
    clearIdentity();
    var old = R.rt;
    R.rt = null;
    if (old) setTimeout(function () { try { old.close(); } catch (e) { } }, 80);
    R.joined = false; R.joining = false; R.auto = false; R.state = null; R.view = '';
    R.stale = false; R.syncDueAt = 0; R.deadSince = 0; R.lastMsgAt = 0;
    R.playerId = null; R.lastHoldKey = ''; R.wasHolder = false; R.lastBoomKey = ''; R.lastRoundKey = '';
    R.closed = true; R.closedReason = isNew ? 'new_room' : 'closed';
    var nm = $('#rmName'); if (nm) nm.value = '';
    joinError(notice);
    render();
  }
  /* '방이 끝났어요' 화면에서 [처음 화면으로] → 입장 화면 다시 열기 */
  function reopenJoin() {
    if (!R.closed) return;
    R.closed = false; R.closedReason = '';
    joinError('');
    if (!R.rt) connect();
    render();
  }
  function renderClosed() {
    var isNew = R.closedReason === 'new_room';
    var t = $('#rmClosedTitle'), s = $('#rmClosedSub');
    if (t) t.textContent = isNew ? '새 방이 열렸어요!' : '선생님이 방을 종료했어요';
    if (s) s.textContent = isNew ? '선생님께 새 QR을 받아 다시 입장해 주세요.' : '방이 닫혔어요. 다시 하려면 선생님께 새 QR을 받아 주세요.';
  }

  function afterState() {
    var st = R.state;
    if (!st) { render(); return; }

    /* 도화선 단계 반영 */
    if (st.phase === 'playing') setBombLevel(st.fuseLevel || 0);

    /* 💥 펑! 순간 — 오버레이 */
    if (st.phase === 'playing' && st.roundState === 'boom' && st.boom) {
      var key = (st.roundIndex || 0) + ':' + st.boom.id;
      if (R.lastBoomKey !== key) {
        R.lastBoomKey = key;
        micAbort();
        setMicBtn(false);
        showBoomOverlay(st.boom);
      }
    } else if (st.phase !== 'playing' || st.roundState !== 'boom') {
      var ov = $('#rmBoom');
      if (ov) ov.hidden = true;
      if (st.phase === 'playing' && st.roundState === 'active') R.lastBoomKey = '';
    }

    /* 폭탄이 나에게 왔는지 */
    var holding = (st.phase === 'playing' && st.roundState === 'active' && st.holderId === R.playerId);
    if (holding) {
      var hkey = (st.roundIndex || 0) + ':' + (st.word || '') + ':' + (st.blank ? st.blank.display : '');
      if (R.lastHoldKey !== hkey) {
        R.lastHoldKey = hkey;
        setHeard($('#rmHeard'), '', '');
        $('#rmMicNote').textContent = micBlocked() ? micIssueNote() : '';
        $('#rmTap').classList.toggle('urgent', micBlocked());
        var wrap = $('#rmBombWrap');
        if (!wrap.dataset.built) { wrap.innerHTML = CORE.bombSvg(); wrap.dataset.built = '1'; }
        if (R.wasHolder) {
          /* 새 단어로 폭탄이 다시 돌아옴 (내가 패스한 직후) */
        } else {
          try { SFX.grab(); } catch (e) { }
          vibrate([40, 30, 60]);
        }
        wrap.classList.remove('fly-away'); void wrap.offsetWidth; wrap.classList.add('drop-in');
      }
      R.wasHolder = true;
    } else {
      if (R.wasHolder) {
        /* 내가 폭탄을 넘겼어요 */
        micAbort();
        setMicBtn(false);
      }
      R.wasHolder = false;
      R.lastHoldKey = '';
      R.holdPhKey = '';
    }

    render();
  }

  /* 🐣 파닉스 빈칸 (폰) — 큰 빈칸 단어 + 왕 큰 터치 보기 4개 */
  function isPhonicsHold(st) { return !!(st && st.blank && st.blank.display); }
  function blankWordHtml(display) {
    var s = String(display || '');
    var html = '';
    for (var i = 0; i < s.length; i++) {
      var ch = s.charAt(i);
      if (ch === '_') html += '<span class="ph-char ph-blank">_</span>';
      else if (ch === ' ') html += '<span class="ph-char ph-space"> </span>';
      else html += '<span class="ph-char">' + esc(ch) + '</span>';
    }
    return html;
  }
  function setHoldMode(ph) {
    var hz = $('#rmHold'); if (hz) hz.classList.toggle('is-phonics', !!ph);
    ['#rmWordRow', '#rmWordSub', '#rmHeard', '#rmMic', '#rmTap', '#rmMicNote'].forEach(function (s) {
      var el = $(s); if (el) el.hidden = !!ph;
    });
    var phEl = $('#rmPhonics'); if (phEl) phEl.hidden = !ph;
  }
  function renderHoldingWord(st) {
    if (!st) return;
    var ph = isPhonicsHold(st);
    setHoldMode(ph);
    if (ph) {
      var key = (st.roundIndex || 0) + ':' + st.blank.display;
      if (R.holdPhKey !== key) {
        R.holdPhKey = key;
        $('#rmPhWord').innerHTML = blankWordHtml(st.blank.display);
        var html = '';
        (st.blank.choices || []).forEach(function (letter, i) {
          html += '<button type="button" class="rm-ph-choice card-' + (i % 4) + '" data-letter="' + esc(letter) + '" aria-label="보기 ' + esc(letter) + '">' + esc(letter) + '</button>';
        });
        $('#rmPhChoices').innerHTML = html;
        setHeard($('#rmPhNote'), '빈칸에 들어갈 글자를 톡!', '');
        var hr = $('#rmHolderLine'); if (hr) hr.textContent = '빈칸을 채워 폭탄을 넘겨요!';
      }
    } else {
      R.holdPhKey = '';
      $('#rmWord').textContent = st.word || '';
      $('#rmWordSub').textContent = st.sub || '';
      var hr2 = $('#rmHolderLine'); if (hr2) hr2.textContent = '내가 폭탄을 들고 있어요!';
    }
  }
  function onPhChoice(btn) {
    var st = R.state;
    if (!st || !canAct() || !isPhonicsHold(st)) return;
    if (!btn || btn.disabled || btn.classList.contains('is-right')) return;
    var letter = String(btn.getAttribute('data-letter') || '').toLowerCase();
    var ans = String(st.blank.answer || '').toLowerCase();
    var note = $('#rmPhNote');
    if (!letter) return;
    if (letter === ans) {
      btn.classList.add('is-right');
      try { SFX.correct(); } catch (e) { }
      setHeard(note, '정답! “' + letter + '” → 휙!', 'ok');
      sendPass('tap', letter);
    } else {
      btn.classList.remove('is-wrong'); void btn.offsetWidth; btn.classList.add('is-wrong');
      setTimeout(function () { btn.classList.remove('is-wrong'); }, 520);
      try { SFX.wrong(); } catch (e) { }
      shake($('#rmPhonics'));
      setHeard(note, '❌ 다시! 다른 글자를 골라 봐요', 'bad');
    }
  }

  function showBoomOverlay(boom) {
    var ov = $('#rmBoom');
    if (!ov) return;
    var mine = boom.id === R.playerId;
    var td = (boom.team >= 0 && R.state && R.state.teamCount) ? CORE.teamDef(boom.team) : null;
    ov.innerHTML = '<div class="boom-card">' +
      '<div class="boom-art">' + CORE.puffSvg({ label: '펑!' }) + '</div>' +
      '<p class="boom-title">' + (mine ? '내가 펑!! 💥' : '펑! ' + esc(boom.name) + '님이 펑!') + '</p>' +
      '<p class="boom-sub">' + (mine ? '+1 펑! 다음 폭탄을 조심해요!' : (td ? td.emoji + ' ' + td.name + ' · ' : '') + '다음 폭탄이 곧 와요!') + '</p>' +
      '</div>';
    ov.hidden = false;
    try { SFX.boom(); } catch (e) { }
    if (mine) { vibrate([120, 70, 180]); shake(document.body); }
  }

  /* ---------- join --------------------------------------------------------- */
  function joinError(msg) {
    var el = $('#rmJoinError'); if (el) el.textContent = msg || '';
  }
  function onEnterClick() {
    if (R.joining) return;
    var input = $('#rmName');
    var name = (input.value || '').trim();
    if (!name) { joinError('이름이나 별명을 입력해 주세요!'); input.focus(); return; }
    joinError('');
    try { SFX.warm(); } catch (e) { }
    R.name = name.slice(0, 10);
    R.auto = false; R.closed = false; R.closedReason = '';
    R.stale = false; R.syncDueAt = 0; R.deadSince = 0;
    R.playerId = 'p' + Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-3);
    saveIdentity();
    if (!R.rt) connect();
    R.rt.setPlayerId(R.playerId);
    R.joining = true;
    sendHello();
    render();
    clearTimeout(R.joinTimer);
    R.joinTimer = setTimeout(function () {
      if (R.joining && !R.joined) {
        R.joining = false;
        joinError('선생님 화면(칠판)과 연결이 안 돼요. 칠판이 켜져 있는지 확인해 주세요!');
        render();
      }
    }, 6000);
  }

  /* ---------- render ------------------------------------------------------- */
  function deriveView() {
    if (R.closed) return 'closed';
    if (!R.joined) return 'join';
    var st = R.state;
    if (!st) return 'lobby';
    if (st.phase === 'lobby') return 'lobby';
    if (st.phase === 'winner') return 'winner';
    return 'play';
  }
  function render() {
    var view = deriveView(); R.view = view;
    Object.keys(VIEW_IDS).forEach(function (v) {
      var el = document.getElementById(VIEW_IDS[v]);
      if (el) el.hidden = v !== view;
    });
    switch (view) {
      case 'join': renderJoin(); break;
      case 'lobby': renderLobby(); break;
      case 'play': renderRoomPlay(); break;
      case 'winner': renderWinner(); break;
      case 'closed': renderClosed(); break;
    }
    updateConnUI();
    renderConfirm();
  }
  function updateConnUI() {
    var st = R.rt ? R.rt.getStatus() : { state: 'connecting' };
    var cls = 'connecting', txt = '🟡 연결 중...';
    if (st.state === 'ready') { cls = 'ready'; txt = '🟢 연결됨'; }
    else if (st.state === 'local') { cls = 'local'; txt = '🟠 같은 기기 연결'; }
    else if (st.state === 'offline') { cls = 'offline'; txt = '🔴 연결 안 됨'; }
    if (R.stale) { cls = 'connecting'; txt = '🟡 다시 연결 중...'; }   // 응답 없는 연결은 '연결됨'으로 표시하지 않아요
    var conns = document.querySelectorAll('.rm-conn');
    for (var i = 0; i < conns.length; i++) {
      conns[i].className = 'rm-conn ' + cls;
      conns[i].textContent = txt;
    }
    var j = $('#rmJoinConn');
    if (j) {
      var c2 = cls, t2 = txt;
      if (R.joining) { c2 = 'connecting'; t2 = '🟡 방에 들어가는 중...'; }
      else if (st.state === 'ready') { c2 = 'ready'; t2 = '🟢 선생님 화면에 연결됐어요!'; }
      else if (st.state === 'connecting') { c2 = 'connecting'; t2 = '🟡 선생님 화면에 연결 중...'; }
      j.className = 'rm-conn-line ' + c2;
      j.textContent = t2;
    }
  }
  function renderJoin() {
    $('#rmJoinRoom').textContent = '📱 방 코드 ' + R.room;
    var btn = $('#rmEnterBtn');
    btn.disabled = R.joining;
    btn.textContent = R.joining ? '🟡 들어가는 중...' : '입장!';
  }
  function roomTags() {
    ['#rmLobbyRoom', '#rmPlayRoom', '#rmWinRoom'].forEach(function (s) {
      var el = $(s); if (el) el.textContent = '📱 방 코드 ' + R.room;
    });
  }
  function renderMiniRoster(el) {
    if (!el) return;
    var st = R.state; if (!st) { el.innerHTML = ''; return; }
    el.innerHTML = '';
    st.players.forEach(function (p) {
      var c = connyById(p.conny);
      var td = teamOf(p);
      var span = document.createElement('span');
      span.className = 'rm-mini' + (p.id === R.playerId ? ' me' : '') + (p.connected === false ? ' gone' : '');
      span.innerHTML = (td ? '<span class="team-dot" style="background:' + td.color + '"></span>' : '') +
        '<img src="' + c.img + '" alt="">' + esc(p.name) +
        ' <span class="rm-mini-score">💥' + (p.booms || 0) + '</span>';
      el.appendChild(span);
    });
  }
  function renderTeamBar(el) {
    if (!el) return;
    var st = R.state;
    if (!st || !st.teamCount || !st.teams) { el.hidden = true; el.innerHTML = ''; return; }
    el.hidden = false; el.innerHTML = '';
    st.teams.forEach(function (t) {
      var td = CORE.teamDef(t.team);
      var span = document.createElement('span');
      span.className = 'team-chip';
      span.style.setProperty('--team-bg', td.bg);
      span.innerHTML = td.emoji + ' ' + td.name + ' 💥<b>' + t.booms + '</b>';
      el.appendChild(span);
    });
  }
  function renderLobby() {
    var st = R.state, me = myPlayer();
    roomTags();
    var connyId = (me && me.conny) || 1;
    var c = connyById(connyId);
    $('#rmLobbyArt').style.setProperty('--cbg', c.bg);
    $('#rmLobbyImg').src = c.img; $('#rmLobbyImg').alt = c.name;
    $('#rmLobbyName').textContent = (me && me.name) || R.name;
    $('#rmLobbySub').textContent = st ? '방에 입장했어요! 🎉 (' + st.players.length + '명 참가 중)' : '방에 입장했어요! 🎉';
    var td = teamOf(me);
    var hint = (st && st.settings && st.settings.phonics)
      ? '폭탄을 들면 빈칸에 들어갈 글자를 큰 보기 4개에서 톡! 누르면 바로 패스! 도화선이 다 타면 펑!'
      : '폭탄을 들면 마이크를 눌러 단어를 말하고 휙! 넘겨요. 도화선이 다 타면 펑!';
    if (td) hint = td.emoji + ' ' + td.name + ' 소속! 폭탄이 우리 팀에서 덜 터지게! ' + hint;
    if (st && st.settings) {
      hint += ' · ' + st.settings.short + ' · ' + st.totalRounds + '폭탄 · ' + st.settings.fuseLabel;
    }
    $('#rmLobbyHint').textContent = hint;
    renderTeamBar($('#rmLobbyTeams'));
    renderMiniRoster($('#rmLobbyRoster'));
  }

  function setMicBtn(listening) {
    var btn = $('#rmMic');
    if (!btn) return;
    btn.classList.toggle('listening', !!listening);
    btn.textContent = listening ? '🎤 듣고 있어요…' : '🎤 마이크 눌러 말하기';
  }

  function renderRoomPlay() {
    var st = R.state;
    if (!st || !st.players) return;
    roomTags();
    var me = myPlayer();
    $('#rmRound').textContent = (st.roundIndex || 0) + '/' + (st.totalRounds || 0) + ' 폭탄';
    $('#rmMyBooms').textContent = String((me && me.booms) || 0);
    $('#rmMyPasses').textContent = String((me && me.passes) || 0);
    renderTeamBar($('#rmTeams'));

    var active = st.phase === 'playing' && st.roundState === 'active';
    var holding = active && st.holderId === R.playerId;
    var safe = !holding;
    $('#rmHold').hidden = !holding;
    $('#rmSafe').hidden = holding;
    $('#rmPaused').hidden = !(st.paused && st.roundState === 'active');

    if (holding) {
      renderHoldingWord(st);
    } else {
      R.holdPhKey = '';
      setHoldMode(false);
      var hp = playerById(st.holderId);
      var nm = hp ? hp.name : '친구';
      var td = hp ? teamOf(hp) : null;
      $('#rmSafeWho').innerHTML = (td ? td.emoji + ' ' + td.name + ' · ' : '') + esc(nm) + '님께 폭탄!';
      $('#rmSafeSub').textContent = (st.roundState === 'boom')
        ? '곧 다음 폭탄이 와요!'
        : '폭탄이 오면 마이크를 누르고 단어를 말해요!';
    }
  }
  function renderWinner() {
    var st = R.state, me = myPlayer();
    roomTags();
    if (!st) return;
    var tr = $('#rmWinTrophy');
    if (tr && !tr.dataset.built) { tr.innerHTML = CORE.trophySvg(); tr.dataset.built = '1'; }
    $('#rmWinWho').textContent = st.winnerLabel || '🏆 게임 끝!';
    $('#rmWinSub').textContent = (me ? me.name + ' · 💥 ' + (me.booms || 0) + ' · 💨 ' + (me.passes || 0) : '') +
      (st.totalRounds ? ' · ' + st.totalRounds + '폭탄 완주' : '');
    var ol = $('#rmWinRank'); ol.innerHTML = '';
    (st.rank || []).forEach(function (r, i) {
      var li = document.createElement('li');
      if (i === 0) li.className = 'first';
      if (r.team >= 0) {
        var td = CORE.teamDef(r.team);
        li.innerHTML = '<span class="rk-pos">' + (i + 1) + '</span><span class="rk-dot" style="background:' + td.color + '"></span>' +
          '<span class="rk-name">' + td.name + ' · ' + esc((r.members || []).join(', ') || '-') + '</span>' +
          '<span class="rk-score">💥 <b>' + r.booms + '</b> · 💨 ' + r.passes + '</span>';
      } else {
        var cc = connyById(r.conny || 1);
        li.innerHTML = '<span class="rk-pos">' + (i + 1) + '</span><img class="rk-av" src="' + cc.img + '" alt="">' +
          '<span class="rk-name">' + esc(r.name) + '</span>' +
          '<span class="rk-score">💥 <b>' + r.booms + '</b> · 💨 ' + r.passes + '</span>';
      }
      ol.appendChild(li);
    });
  }

  /* ---------- play interactions (mic / tap fallback) ----------------------- */
  function canAct() {
    var st = R.state;
    return !!(st && st.phase === 'playing' && st.roundState === 'active' && !st.paused && st.holderId === R.playerId);
  }
  function sendPass(mode, heard) {
    var st = R.state;
    if (!st || !canAct()) return;
    if (Date.now() < R.passLockUntil) return;
    if (micBlocked() && mode === 'mic') return;
    R.passLockUntil = Date.now() + 900;
    try { R.rt.send({ type: 'pass', round: st.roundIndex, word: st.word, heard: heard || '', mode: mode }); } catch (e) { }
    try { SFX.passWhoosh(); } catch (e) { }
    showWhoosh('💨 휙!!');
    var wrap = $('#rmBombWrap');
    if (wrap) { wrap.classList.remove('drop-in'); void wrap.offsetWidth; wrap.classList.add('fly-away'); }
    setHeard($('#rmHeard'), mode === 'tap' ? '터치 패스! 휙!' : '좋아요! “' + heard + '” → 휙!', 'ok');
    if (isPhonicsHold(st)) setHeard($('#rmPhNote'), '정답! “' + (heard || '') + '” → 휙!', 'ok');
    clearTimeout(R.passLockTimer);
    R.passLockTimer = setTimeout(function () { if (R.view === 'play') renderRoomPlay(); }, 950);
  }
  function onRmMicClick() {
    if (!canAct()) return;
    var st = R.state;
    var btn = $('#rmMic');
    if (MIC.active) {
      micAbort(); setMicBtn(false);
      try { R.rt.send({ type: 'listening', on: false }); } catch (e) { }
      setHeard($('#rmHeard'), '마이크를 멈췄어요. 다시 눌러 말해요!', '');
      return;
    }
    micRetryReset();
    var hintR = micHint(); if (hintR) $('#rmMicNote').textContent = hintR;
    var word = st.word;
    var started = listenOnce(word, {
      onStart: function () {
        setMicBtn(true);
        var rn = $('#rmMicNote'); if (rn && rn.textContent === PERM_HINT) rn.textContent = '';
        setHeard($('#rmHeard'), '듣고 있어요! 단어를 또박또박 말해 보세요.', '');
        try { R.rt.send({ type: 'listening', on: true }); } catch (e) { }
      },
      onInterim: function (heard) {
        setHeard($('#rmHeard'), '듣는 중: “' + heard + '”', '');
      },
      onResult: function (ok, heard) {
        try { R.rt.send({ type: 'listening', on: false }); } catch (e) { }
        if (ok) {
          try { SFX.correct(); } catch (e) { }
          sendPass('mic', heard);
        } else {
          setHeard($('#rmHeard'), '다시 한 번! 들린 말: “' + heard + '”', 'bad');
          try { SFX.wrong(); } catch (e) { }
          shake(btn);
        }
      },
      onError: function (code) {
        var msg = micErrText(code);
        if (msg) setHeard($('#rmHeard'), msg, 'bad');
        if (micBlocking(code)) {
          $('#rmMicNote').textContent = micIssueNote();
          $('#rmTap').classList.add('urgent');
        }
      },
      onEnd: function () {
        setMicBtn(false);
        try { if (R.rt) R.rt.send({ type: 'listening', on: false }); } catch (e) { }
      }
    });
    if (!started) {
      $('#rmMicNote').textContent = micIssueNote();
      $('#rmTap').classList.add('urgent');
    }
  }

  /* ---------- leave confirm ------------------------------------------------ */
  function renderConfirm() {
    var c = $('#rmConfirm'); if (c) c.hidden = !R.leaveOpen;
  }
  function openLeaveConfirm() { R.leaveOpen = true; renderConfirm(); }
  function closeLeaveConfirm() { R.leaveOpen = false; renderConfirm(); }
  function doLeave() {
    closeLeaveConfirm();
    micAbort();
    try { if (R.rt && R.joined) R.rt.send({ type: 'bye', playerId: R.playerId }); } catch (e) { }
    clearIdentity();
    R.joined = false; R.joining = false; R.auto = false; R.closed = false; R.closedReason = '';
    R.stale = false; R.syncDueAt = 0; R.deadSince = 0; R.state = null; R.view = '';
    R.playerId = null; R.lastHoldKey = ''; R.wasHolder = false; R.lastBoomKey = '';
    joinError('');
    render();
    toast('🚪 방에서 나왔어요. 같은 이름으로 다시 들어오면 이어서 할 수 있어요!', 2400);
  }

  /* ---------- events ------------------------------------------------------- */
  document.addEventListener('click', function (e) {
    var phBtn = e.target.closest ? e.target.closest('.rm-ph-choice') : null;
    if (phBtn) { onPhChoice(phBtn); return; }
    if (e.target.closest('[data-leave]')) { openLeaveConfirm(); return; }
    if (e.target.closest('#rmLeaveNo')) { closeLeaveConfirm(); return; }
    if (e.target.closest('#rmLeaveYes')) { doLeave(); return; }
    if (e.target.closest('#rmClosedAgain')) { reopenJoin(); return; }
  });
  var nameInput = $('#rmName');
  if (nameInput) nameInput.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); onEnterClick(); } });
  $('#rmEnterBtn').addEventListener('click', onEnterClick);
  $('#rmMic').addEventListener('click', onRmMicClick);
  $('#rmTap').addEventListener('click', function () { if (canAct()) sendPass('tap', '(터치 패스)'); });
  $('#rmHintListen').addEventListener('click', function () {
    var st = R.state;
    if (canAct() && st) { speak(st.word); pulse(this); }
  });
  $('#rmPhListen').addEventListener('click', function () {
    var st = R.state;
    if (canAct() && st) { speak(st.word); pulse(this); }
  });
  // 참고: 탭 닫기·새로고침 때 박는 bye — 보드는 4초 유예를 두고 폭탄을 넘겨요 → 그 사이 같은 playerId 로
  // 다시 붙으면 폭탄까지 그대로! (iOS Safari 앱 전환·bfcache 는 persisted=true 라서 bye 를 보내지 않아요.)
  window.addEventListener('pagehide', function (e) {
    if (e && e.persisted) return;
    if (R.joined && R.rt) { try { R.rt.send({ type: 'bye', playerId: R.playerId }); } catch (e2) { } }
  });
  window.addEventListener('pointerdown', function once() {
    try { SFX.warm(); } catch (e) { }
    window.removeEventListener('pointerdown', once);
  });

  /* iOS Safari: 배경에 있다 돌아오기 · bfcache 복원 · 포커스 · 온라인 복귀 → 즉시 다시 동기화 */
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') onResume(); });
  window.addEventListener('pageshow', onResume);
  window.addEventListener('focus', onResume);
  window.addEventListener('online', onResume);

  /* ---------- boot --------------------------------------------------------- */
  window.__phone = { R: R, MIC: MIC, sync: sendSyncReq, recover: recoverConnection, reopen: reopenJoin, onPhChoice: onPhChoice };
  // 새로고침 · 탭 복원 자동 재입장 — 같은 방·같은 playerId 이면 보드가 기존 자리(펑! 횟수·패스)를 그대로 돌려줘요
  var saved = loadIdentity();
  if (saved) {
    R.playerId = saved.playerId; R.name = saved.name;
    R.auto = true; R.joining = true;
    var nmEl = $('#rmName'); if (nmEl) nmEl.value = saved.name;
  }
  connect();
  if (R.playerId && R.rt) R.rt.setPlayerId(R.playerId);
  render();
  if (saved) {
    sendHello();
    clearTimeout(R.joinTimer);
    R.joinTimer = setTimeout(function () {
      if (R.joining && !R.joined) {
        R.joining = false; R.auto = false; R.playerId = null; R.name = '';
        clearIdentity();
        joinError('선생님 화면과 다시 연결하지 못했어요. 이름을 확인하고 [입장!]을 눌러 주세요!');
        render();
      }
    }, 6000);
  }

  // 상태 동기화 감시 — 대기 중 재요청, 응답 없으면 조용히 재연결, 계속 응답 없으면 방이 닫힌 것으로
  setInterval(function () {
    if (!R.joined || !R.rt || R.closed) return;
    if (document.visibilityState === 'hidden') return;
    var now = Date.now();
    if (R.stale) {
      if (R.deadSince && now - R.deadSince > DEAD_AFTER) { handleRoomClosed('closed'); return; }
      if (now - R.recoverAt > RECOVER_WAIT) recoverConnection();
      return;
    }
    if (R.syncDueAt && now > R.syncDueAt) { recoverConnection(); return; }
    if (R.view === 'lobby') {
      if (now - R.lastSyncAt >= SYNC_EVERY) sendSyncReq();
    } else {
      var holding = !!(R.state && R.state.holderId === R.playerId && R.state.roundState === 'active');
      if (now - R.lastMsgAt >= (holding ? BEAT_AFTER : PROBE_AFTER)) sendSyncReq();
    }
  }, 700);
})();
