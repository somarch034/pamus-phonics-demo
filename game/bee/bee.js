/* ==========================================================================
   채움 스펠링비 챔피언십 · Spelling Bee 서바이벌 5×5 — 학생 폰 클라이언트
   /game/bee/?room=XXXX&level=..&from=..&to=..&time=..&team=..
   · 칠판 5×5에 보이는 내 4자리 코드번호로 입장 (또는 코드가 없으면 이름으로 입장)
   · 코드 확인(lookup) → 이름·내 단어 범위 자동 표시 → [입장!] → hello
   · 라운드마다 내 범위에서 랜덤 단어 1개 → 🔊 발음 듣기(TTS) + 한국어 뜻 + 알파벳 키보드
   · 정답 = O 생존(연속 정답 스트릭) / 오답·시간 초과 = X 탈락 → 최후의 1인까지!
   · 같은 코드 재입장 → 생존/탈락 상태 그대로 이어받기 · bye · kicked · room_closed
   · 튕겨도 이어서 시험: 방·#4자리 코드·이름·clientId·playerId 를 localStorage(chaeum_bee_session_v1)에 보관 →
     새로고침·화면 잠금·네트워크 끊김 뒤 자동 재접속해 같은 라운드·같은 문제·남은 시간 그대로 이어서 응시!
     (재연결 중 배지 + [다시 연결] 버튼 폴백 · 끊겨도 제출한 답/점수/생존 상태 유지)
   ========================================================================== */
(function () {
  'use strict';

  var CFG = window.CHAEUM_BEE || {};
  var CORE = window.ChaeumBeeCore;
  var SFX = window.ChaeumSfx;
  var RT = window.ChaeumRealtime;
  var PHON = window.ChaeumPhonics;   /* 🐣 파닉스 빈칸 모드 공용 도우미 */
  var esc = CORE.esc;
  var $ = function (s, r) { return (r || document).querySelector(s); };

  var params = new URLSearchParams(location.search);
  var HAS_ROOM_PARAM = !!params.get('room');

  var R = {
    room: RT.cleanRoom(params.get('room')) || '',
    connectedRoom: '',
    playerId: null, name: '', joined: false, joining: false,
    state: null, view: '',
    rt: null, joinTimer: null, toastTimer: null, tickTimer: null,
    word: null,                 // { round, w, m, blank }
    phonicsPick: '',            // 🐣 파닉스 빈칸 모드 — 고른 글자 보기
    localRound: 0, deadline: 0, frozenMs: null, paused: false,
    answer: '', submitted: false, submittedAuto: false,
    resultData: null,           // { round, correct, timeout, word, meaning, answer, alive, streak }
    spokenRound: 0, lastTickSec: -1,
    leaveOpen: false,
    /* 개인 코드번호 입장 */
    code: '', lookup: null, lookupCode: '', lookupBusy: false,
    lookupTimeout: null, lookupTimer: null, helloCode: '', guestOpen: false,
    /* 조용한 연결 끊김 감지·자동 복구 (game/speed 와 같은 방식) */
    lastMsgAt: 0, pingAt: 0, pingDueAt: 0, stale: false, recoverAt: 0, lookupTries: 0,
    /* 세션 보존 · 자동 재접속 (새로고침·튕김 → 이어서 시험) */
    clientId: '', autoResume: false, autoFailed: false, autoSince: 0, resumeTries: 0,
    badgeMode: '', badgeHideT: null
  };
  var SESSION_KEY = 'chaeum_bee_session_v1';   /* 방·코드·이름·playerId — 이 폰에서 튕겨도 같은 슬롯으로 */
  var CLIENT_KEY = 'chaeum_bee_client_v1';     /* 이 브라우저(폰) 고유 id — 같은 기기 재접속 식별 */
  var AUTO_GIVEUP_MS = 15000;                  /* 자동 재접속을 이만큼 시도해도 안 되면 [다시 연결] 버튼 안내 */
  var PING_EVERY = 1800;     // 입장 화면·로비·플레이 중 칠판에 확인 핑 보내는 주기
  var PONG_WAIT = 2800;      // 확인 응답 대기 한도 (넘으면 끊긴 것으로 보고 조용히 재연결)
  var RECOVER_WAIT = 7000;   // 재연결 후 다시 시도까지 기다리는 시간
  var VIEWS = { join: 'vJoin', lobby: 'vLobby', play: 'vPlay', result: 'vResult', wait: 'vWait', win: 'vWin', resume: 'vResume' };

  /* ---------------------------------------------------------------- 세션 · 재연결 배지 */
  function ensureClientId() {
    if (R.clientId) return R.clientId;
    try {
      var c = localStorage.getItem(CLIENT_KEY);
      if (!c) { c = 'c' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4); localStorage.setItem(CLIENT_KEY, c); }
      R.clientId = c;
    } catch (e) { if (!R.clientId) R.clientId = 'c' + Math.random().toString(36).slice(2, 10); }
    return R.clientId;
  }
  function loadSession() {
    try {
      var o = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null');
      if (!o || typeof o !== 'object') return null;
      var room = RT.cleanRoom(o.room || '');
      if (room.length !== 4 || !o.playerId) return null;
      o.room = room; o.code = String(o.code || '').replace(/\D/g, '').slice(0, 4);
      o.name = String(o.name || '').slice(0, 10); o.playerId = String(o.playerId).slice(0, 32);
      return (o.code.length === 4 || o.name) ? o : null;
    } catch (e) { return null; }
  }
  function saveSession() {
    if (!R.room || R.room.length !== 4 || !R.playerId) return;
    try {
      localStorage.setItem(SESSION_KEY, JSON.stringify({
        room: R.room, code: R.helloCode || '', name: R.name || '',
        playerId: R.playerId, clientId: ensureClientId(), ts: Date.now()
      }));
    } catch (e) { }
  }
  function clearSession() { try { localStorage.removeItem(SESSION_KEY); } catch (e) { } }
  function setBadge(mode, text, showBtn) {
    var el = $('#reconnectBadge'), tx = $('#reconnectText'), btn = $('#reconnectBtn');
    if (!el) return;
    if (!mode) {
      if (el.hidden && !R.badgeMode) return;
      el.hidden = true; el.className = 'reconnect-badge'; R.badgeMode = '';
      if (btn) btn.hidden = true;
      return;
    }
    var cls = 'reconnect-badge is-' + mode;
    if (!el.hidden && el.className === cls && tx && tx.textContent === text && btn && btn.hidden === !showBtn) return;
    el.className = cls; el.hidden = false; R.badgeMode = mode;
    if (tx) tx.textContent = text;
    if (btn) btn.hidden = !showBtn;
  }
  function flashBadgeOk() {
    setBadge('ok', '다시 연결됐어요! 이어서 해요', false);
    clearTimeout(R.badgeHideT);
    R.badgeHideT = setTimeout(function () { if (R.badgeMode === 'ok') setBadge('', ''); }, 1800);
  }
  function updateBadge() {
    var now = Date.now();
    if (R.autoResume || R.autoFailed) {
      var long = R.autoFailed || (now - R.autoSince > 5000);
      setBadge(long ? 'reconnecting' : 'connecting', long ? '연결이 늦어지고 있어요...' : '다시 연결 중...', long);
      return;
    }
    if (R.joined && R.stale) {
      var slow = now - (R.recoverAt || now) > 5000;
      setBadge('reconnecting', slow ? '연결이 끊겼어요' : '연결 복구 중...', slow);
      return;
    }
    if (R.joined && R.badgeMode && R.badgeMode !== 'ok') { flashBadgeOk(); return; }
    if (!R.joined && R.badgeMode && R.badgeMode !== 'ok') setBadge('', '');
  }
  function startAutoResume() {
    if (R.room.length !== 4) return;
    R.autoResume = true; R.autoFailed = false; R.autoSince = Date.now(); R.resumeTries = 0;
    R.name = R.name || '친구';
    if (!R.rt || R.connectedRoom !== R.room) connect(R.room);
    enterWithHello(R.code.length === 4 ? R.code : '');
    updateBadge();
  }
  function autoResumeRetry() {
    if (R.joined || !R.autoResume) return;
    R.resumeTries = (R.resumeTries || 0) + 1;
    if (R.resumeTries % 3 === 0) {   /* 몇 번 안 되면 연결을 새로 맺아 봐요 */
      if (R.rt) { try { R.rt.close(); } catch (e) { } }
      connect(R.room);
      if (R.playerId && R.rt) R.rt.setPlayerId(R.playerId);
    }
    R.joining = true;
    sendHello();
    updateBadge(); render();
    if (Date.now() - R.autoSince > AUTO_GIVEUP_MS) {
      R.autoResume = false; R.autoFailed = true; R.joining = false;
      updateBadge(); render();
      return;
    }
    clearTimeout(R.joinTimer);
    R.joinTimer = setTimeout(autoResumeRetry, 2500);
  }
  function forceReconnect() {
    if (R.autoFailed || (R.autoResume && !R.joined)) { startAutoResume(); return; }
    if (R.joined) { beeRecover(); return; }
    if (R.room.length === 4 && R.helloCode) enterWithHello(R.helloCode);
  }

  /* ---------------------------------------------------------------- 허니컴 (황금 셔머) */
  function band(svg, Rr, mode) {
    if (!svg || !CORE.honeycomb) return;
    var h = svg.clientHeight || 60;
    var w = Math.ceil(((svg.clientWidth || window.innerWidth) + 30) * (5 * Rr) / h);
    CORE.honeycomb(svg, { R: Rr, width: w, mode: mode, gap: Rr * 0.16, color: '#F4C95D', alpha: 0.30 });
  }
  var bandTimer = null;
  function drawBands() {
    var narrow = window.innerWidth < 480;
    band($('#hcTop'), narrow ? 12 : 15, 'top');
    band($('#hcBottom'), narrow ? 8.5 : 11, 'bottom');
  }
  window.addEventListener('resize', function () {
    clearTimeout(bandTimer);
    bandTimer = setTimeout(function () { drawBands(); if (R.view === 'play') renderSlots(); }, 160);
  });

  /* ---------------------------------------------------------------- toast */
  function toast(msg, ms) {
    var t = $('#toast');
    if (!t) return;
    t.textContent = msg; t.hidden = false;
    clearTimeout(R.toastTimer);
    R.toastTimer = setTimeout(function () { t.hidden = true; }, ms || 2200);
  }

  /* ---------------------------------------------------------------- TTS */
  var ttsOk = (typeof window.speechSynthesis !== 'undefined' && typeof window.SpeechSynthesisUtterance !== 'undefined');
  var voices = [];
  function loadVoices() { try { voices = window.speechSynthesis.getVoices() || []; } catch (e) { voices = []; } }
  if (ttsOk) { loadVoices(); try { window.speechSynthesis.onvoiceschanged = loadVoices; } catch (e) { } }
  function pickVoice() {
    if (!voices.length) loadVoices();
    var prefs = ['Google US English', 'Samantha', 'Ava', 'Allison', 'Microsoft Aria', 'Microsoft Jenny', 'Microsoft Zira', 'Karen', 'Moira'];
    var i, p;
    for (p = 0; p < prefs.length; p++) {
      for (i = 0; i < voices.length; i++) if (voices[i].name.indexOf(prefs[p]) >= 0) return voices[i];
    }
    for (i = 0; i < voices.length; i++) if (/^en[-_]US/i.test(voices[i].lang)) return voices[i];
    for (i = 0; i < voices.length; i++) if (/^en/i.test(voices[i].lang)) return voices[i];
    return null;
  }
  function speak(word, quiet) {
    if (!ttsOk || !word) return;
    try {
      window.speechSynthesis.cancel();
      var u = new window.SpeechSynthesisUtterance(String(word));
      u.lang = 'en-US';
      u.rate = 0.8; u.pitch = 1.08; u.volume = 1;
      var v = pickVoice(); if (v) u.voice = v;
      var btn = $('#ttsBtn');
      u.onstart = function () { if (btn) btn.classList.add('playing'); };
      u.onend = u.onerror = function () { if (btn) btn.classList.remove('playing'); };
      window.speechSynthesis.speak(u);
    } catch (e) { }
  }
  function warmTTS() {
    if (!ttsOk) return;
    try { var u = new window.SpeechSynthesisUtterance(' '); u.volume = 0; window.speechSynthesis.speak(u); } catch (e) { }
  }

  /* ---------------------------------------------------------------- state helpers */
  function myPlayer() {
    var st = R.state;
    if (!st || !st.players) return null;
    for (var i = 0; i < st.players.length; i++) if (st.players[i].id === R.playerId) return st.players[i];
    return null;
  }
  function teamOf(p) { return (p && p.team >= 0 && R.state && R.state.teamCount) ? CORE.teamDef(p.team) : null; }
  function remainMs() {
    if (R.paused) return Math.max(0, R.frozenMs == null ? 0 : R.frozenMs);
    if (!R.deadline) return 0;
    return Math.max(0, R.deadline - Date.now());
  }
  function cfgText() {
    var st = R.state;
    if (!st || !st.config) return '선생님 설정을 받는 중...';
    var c = st.config;
    var t = c.teamCount ? ('팀전 ' + c.teamCount + '팀') : '개인전';
    return c.levelName + ' (' + c.levelKo + ') · Set ' + c.from + '~' + c.to + ' · ' + c.wordCount + '단어 · ' + c.time + '초 · ' + t + (c.phonicsBlank ? ' · 🐣 파닉스 빈칸' : '');
  }
  function levelNameOf(id) { var lv = CORE.levelById(id); return lv ? lv.name : (id || ''); }
  function levelKoOf(id) { var lv = CORE.levelById(id); return lv ? lv.ko : ''; }
  function deckLongOf(p) {
    if (!p) return '';
    var nm = p.levelName || levelNameOf(p.levelId);
    var ko = p.levelKo || levelKoOf(p.levelId);
    return 'VOCA ' + nm + (ko ? ' (' + ko + ')' : '') + ' · Set ' + p.from + '~' + p.to;
  }
  function deckShortOf(p) {
    if (!p) return '';
    var nm = p.levelName || levelNameOf(p.levelId);
    return nm + ' · Set ' + p.from + '~' + p.to;
  }

  /* ------------------------------------------------ 대회 구분 · 경기 규칙 */
  function currentScopeInfo() {
    var st = R.state;
    if (st && st.scope) {
      var si = CORE.scopeInfo(st.scope, st.scopeLabel || '');
      if (st.eventTitle) si.title = st.eventTitle;
      if (st.winnerTitle) si.winnerTitle = st.winnerTitle;
      if (st.scopeBadge) si.badge = st.scopeBadge;
      return si;
    }
    return CORE.scopeInfo(params.get('scope') || 'academy', params.get('label') || '');
  }
  function currentModeInfo() {
    var st = R.state;
    if (st && st.gameMode) return CORE.modeInfo(st.gameMode, st.totalRounds);
    return CORE.modeInfo(params.get('mode') || 'survival', params.get('rounds') || 10);
  }
  function applyScopeDOM() {
    var si = currentScopeInfo(), mi = currentModeInfo();
    var jr = $('#joinRibbon'); if (jr) jr.textContent = si.title;
    var jw = $('#joinRibbonWrap'); if (jw) jw.className = 'j-ribbon' + (si.isClass ? ' class' : '');
    var jk = $('#joinKicker'); if (jk) jk.textContent = si.kicker;
    var js = $('#joinSub');
    if (js) js.textContent = mi.isScore ? '다득점 대결 · 정답을 가장 많이 맞힌 친구가 1등!' : '5×5 서바이벌 · 최후의 1인을 가려라!';
    var sb = document.querySelectorAll('[data-scope-badge]');
    for (var i = 0; i < sb.length; i++) { sb[i].className = 'scope-badge ' + si.scope; var bt = sb[i].querySelector('b'); if (bt) bt.textContent = si.badge; }
    var mb = document.querySelectorAll('[data-mode-badge]');
    for (var k = 0; k < mb.length; k++) { mb[k].className = 'mode-badge ' + mi.mode; var mt = mb[k].querySelector('b'); if (mt) mt.textContent = mi.badge; }
    var tl = document.querySelectorAll('[data-scope-title]');
    for (var j = 0; j < tl.length; j++) tl[j].textContent = si.title;
    var wr = $('#winRibbonText'); if (wr) wr.textContent = si.winnerTitle;
    var wc = $('#winCard'); if (wc) wc.className = 'win-card frame-royal' + (si.isClass ? ' is-class' : '');
    document.title = si.title + ' · Spelling Bee 5×5';
  }

  /* ---------------------------------------------------------------- realtime */
  function connect(room) {
    if (R.rt) { try { R.rt.close(); } catch (e) { } }
    R.rt = null; R.connectedRoom = '';
    var conn = RT.create({
      role: 'client',
      room: room,
      onMessage: function (msg) { if (conn === R.rt) onRtMessage(msg); },
      onStatus: function () {
        if (conn !== R.rt) return;
        updateConnUI();
        var stt = conn.getStatus().state;
        if (stt === 'ready' && !R.joined && !R.joining && R.code.length === 4 && (!R.lookup || R.lookup.code !== R.code)) {
          clearTimeout(R.lookupTimer); clearTimeout(R.lookupTimeout);
          sendLookup(R.code);
        }
      },
      onPeerOpen: function () {
        if (conn !== R.rt) return;
        if (R.joined || R.joining) { sendHello(); return; }
        /* 코드번호를 먼저 입력해 두었는데 연결이 늦게 열린 경우 — 조회를 바로 다시 보내요 */
        if (R.code.length === 4 && R.room.length === 4) { clearTimeout(R.lookupTimer); R.lookupBusy = false; sendLookup(R.code); }
      },
      onPeerClose: function () { if (conn === R.rt) updateConnUI(); }
    });
    R.rt = conn;
    R.connectedRoom = room;
    if (R.playerId) conn.setPlayerId(R.playerId);
  }
  /* ---- 조용한 연결 끊김 복구 (스피드 단어 만들기 c2523ab 와 같은 패턴) ---- */
  function beePing() {
    if (!R.rt || R.room.length !== 4 || document.visibilityState === 'hidden') return;
    if (!R.playerId) ensurePid();
    try { R.rt.send({ type: 'ping' }); } catch (e) { }
    R.pingAt = Date.now();
    if (!R.pingDueAt) R.pingDueAt = Date.now() + PONG_WAIT;
  }
  function beeRecover() {
    if (R.room.length !== 4) return;
    R.stale = true; R.pingDueAt = 0; R.pingAt = 0; R.lastMsgAt = Date.now(); R.recoverAt = Date.now();
    updateConnUI();
    connect(R.room);   // 기존 연결 닫고 새로 연결 (같은 playerId 유지)
    if (R.playerId && R.rt) R.rt.setPlayerId(R.playerId);
    updateConnUI();
    updateBadge();
    setTimeout(function () {
      if (!R.rt) return;
      if (R.joined || R.joining) {
        R.helloCode = R.helloCode || (R.lookup && R.lookup.code) || R.code || '';
        sendHello();
      } else if (R.code.length === 4) {
        R.lookup = null; R.lookupBusy = false;
        clearTimeout(R.lookupTimer);
        sendLookup(R.code);
      }
    }, 90);
  }
  function onResume() {
    if (document.visibilityState === 'hidden') return;
    if (R.room.length !== 4) return;
    if (R.stale) return;
    if (R.autoResume || R.autoFailed) { if (R.autoResume) autoResumeRetry(); return; }
    if (Date.now() - R.lastMsgAt > 9000) { beeRecover(); return; }
    if (R.joined) { beePing(); return; }
    if (R.code.length === 4) { R.lookup = null; R.lookupBusy = false; clearTimeout(R.lookupTimer); sendLookup(R.code); }
    else beePing();
  }
  function ensurePid() {
    if (!R.playerId) R.playerId = 'p' + Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-3);
    if (R.rt) R.rt.setPlayerId(R.playerId);
    return R.playerId;
  }
  function sendHello() {
    if (!R.rt || !R.playerId || !R.name) return;
    try { R.rt.send({ type: 'hello', playerId: R.playerId, name: R.name, code: R.helloCode || '', clientId: ensureClientId() }); } catch (e) { }
  }
  function onRtMessage(msg) {
    R.lastMsgAt = Date.now(); R.pingDueAt = 0;
    if (R.stale) { R.stale = false; updateConnUI(); }
    switch (msg.type) {
      case 'pong':
        break;
      case 'state':
        applyState(msg.state || null);
        break;
      case 'welcome':
        if (msg.playerId !== R.playerId) break;
        var wasAuto = R.autoResume || R.autoFailed || R.stale || R.joining;
        R.joined = true; R.joining = false; R.autoResume = false; R.autoFailed = false;
        clearTimeout(R.joinTimer);
        if (msg.state) R.state = msg.state;
        saveSession();
        try { SFX.blip(); } catch (e) { }
        toast(msg.rejoined ? '다시 입장! 이어서 플레이해요!' : '방에 입장했어요!', 1800);
        if (wasAuto && R.badgeMode && R.badgeMode !== 'ok') flashBadgeOk(); else updateBadge();
        afterState();
        break;
      case 'lookup_ok':
        if (msg.playerId !== R.playerId) break;
        if (String(msg.code || '') !== R.lookupCode) break;
        R.lookupBusy = false; R.lookupTries = 0; clearTimeout(R.lookupTimeout);
        R.lookup = msg.entry || null;
        R.lookupErr = '';
        joinError('');
        if (R.lookup) {
          R.name = R.lookup.name;
          try { localStorage.setItem('chaeum_bee_code', R.lookup.code); } catch (e) { }
        }
        try { SFX.blip(); } catch (e) { }
        render();
        break;
      case 'lookup_err':
        if (msg.playerId !== R.playerId) break;
        if (String(msg.code || '') !== R.lookupCode) break;
        R.lookupBusy = false; R.lookupTries = 0; clearTimeout(R.lookupTimeout);
        R.lookup = null;
        joinError(msg.message || '등록되지 않은 코드예요. 칠판의 내 코드번호를 다시 확인해 주세요!');
        try { SFX.pop(); } catch (e) { }
        render();
        break;
      case 'code_err':
        R.joined = false; R.joining = false; R.autoResume = false; R.autoFailed = false;
        clearTimeout(R.joinTimer);
        R.state = null; R.lookup = null; R.lookupBusy = false;
        clearSession();
        joinError(msg.message || '등록되지 않은 코드예요. 칠판의 내 코드번호를 다시 확인해 주세요!');
        updateBadge(); render();
        break;
      case 'word':
        onWord(msg);
        break;
      case 'result':
        onResult(msg);
        break;
      case 'replaced':
        R.joined = false; R.joining = false; R.autoResume = false; R.autoFailed = false; R.state = null; R.lookup = null;
        clearSession();
        joinError('다른 기기에서 같은 코드로 다시 들어왔어요. 이 화면은 잠시 쉬어요!');
        updateBadge(); render();
        break;
      case 'full':
        R.joining = false; R.joined = false; R.autoResume = false; R.autoFailed = false;
        clearTimeout(R.joinTimer);
        clearSession();
        joinError('방이 가득 찼어요! (최대 25명 = 5×5) 선생님께 말해 주세요.');
        updateBadge(); render();
        break;
      case 'kicked':
        R.joined = false; R.joining = false; R.autoResume = false; R.autoFailed = false; R.state = null;
        R.playerId = null; R.word = null; R.resultData = null; R.submitted = false;
        R.lookup = null; R.lookupBusy = false;
        clearSession();
        joinError('선생님 화면에서 내보냈어요. 다시 입장할 수 있어요!');
        updateBadge(); render();
        break;
      case 'room_closed':
        R.leaveOpen = false; R.autoResume = false; R.autoFailed = false;
        R.joined = false; R.joining = false; R.state = null; R.view = '';
        R.playerId = null; R.word = null; R.resultData = null; R.submitted = false;
        R.localRound = 0; R.deadline = 0; R.frozenMs = null; R.paused = false; R.answer = '';
        R.lookup = null; R.lookupBusy = false;
        clearSession();
        try { if (R.rt) { R.rt.close(); R.rt = null; } } catch (e) { }
        R.connectedRoom = '';
        joinError(msg.reason === 'newroom'
          ? '새 방이 열렸어요! 칠판의 새 QR을 다시 찍어 주세요.'
          : '선생님이 방을 종료했어요!');
        updateBadge(); render();
        toast(msg.reason === 'newroom'
          ? '선생님이 새 방을 열었어요! 새 QR을 찍어 주세요.'
          : '선생님이 방을 종료했어요!', 3000);
        break;
      case 'pause':
        if (R.state) { R.state.paused = !!msg.paused; }
        applyPause(!!msg.paused);
        break;
    }
  }

  function applyPause(paused) {
    var st = R.state;
    if (!st || st.phase !== 'round') { R.paused = false; R.frozenMs = null; return; }
    if (paused) {
      if (!R.paused) {
        var rem = (st.remainMs != null) ? st.remainMs : Math.max(0, R.deadline - Date.now());
        R.frozenMs = rem; R.paused = true;
      }
    } else if (R.paused) {
      R.paused = false;
      if (st.remainMs != null) R.deadline = Date.now() + st.remainMs;
      else if (R.frozenMs != null) R.deadline = Date.now() + R.frozenMs;
      R.frozenMs = null;
    }
  }

  function applyState(st) {
    R.state = st || null;
    if (st && st.phase === 'round') {
      applyPause(!!st.paused);
      var me = myPlayer();
      if (me && me.alive && me.hasWord && !me.answered && (!R.word || R.word.round !== st.round) && R.syncRound !== st.round) {
        R.syncRound = st.round;
        try { if (R.rt) R.rt.send({ type: 'sync', playerId: R.playerId }); } catch (e) { }
      }
    } else {
      R.paused = false; R.frozenMs = null;
    }
    render();
  }
  function afterState() { applyState(R.state); }

  function onWord(msg) {
    var round = +msg.round || 0;
    var st = R.state;
    var phOn = !!(msg.phonicsBlank || (st && st.config && st.config.phonicsBlank));
    var blank = msg.blank || null;
    if (phOn && !blank && PHON && msg.w) blank = PHON.makeBlank(msg.w, 'auto');
    R.word = { round: round, w: String(msg.w || ''), m: String(msg.m || ''), blank: phOn ? blank : null };
    R.localRound = round;
    R.deadline = Date.now() + (+msg.leftMs || 0);
    R.frozenMs = null;
    R.submitted = false; R.submittedAuto = false;
    R.answer = ''; R.phonicsPick = ''; R.resultData = null; R.lastTickSec = -1; R.syncRound = round;
    if (R.state && R.state.paused) { R.paused = true; R.frozenMs = Math.max(0, +msg.leftMs || 0); }
    else R.paused = false;
    if (R.spokenRound !== round) {
      R.spokenRound = round;
      setTimeout(function () { if (R.word && R.word.round === round) speak(R.word.w); }, 140);
    }
    try { SFX.beeStart(); } catch (e) { }
    render();
  }
  function onResult(msg) {
    R.resultData = {
      round: +msg.round || 0, correct: !!msg.correct, timeout: !!msg.timeout,
      word: String(msg.word || ''), meaning: String(msg.meaning || ''),
      answer: String(msg.answer || ''), alive: !!msg.alive, streak: +msg.streak || 0
    };
    try { if (msg.correct) SFX.correct(); else SFX.wrong(); } catch (e) { }
    render();
  }

  /* ---------------------------------------------------------------- join (개인 코드번호 → 이름·범위 자동 표시) */
  function joinError(msg) { var el = $('#joinErr'); if (el) el.textContent = msg || ''; }

  function switchRoom(code) {
    R.room = code;
    if (R.joined) return;
    joinError('');
    R.state = null;
    R.lookup = null; R.lookupBusy = false; R.lookupCode = '';
    if (code.length === 4) connect(code);
    updateJoinInfo();
  }
  function updateJoinInfo() {
    var info = $('#joinInfo');
    if (!info) return;
    if (R.room.length !== 4) { info.textContent = '칠판에 적힌 우리 반 코드 4자리를 입력해 주세요!'; return; }
    var st = R.state;
    if (R.rt && R.rt.getStatus().state === 'ready') {
      info.textContent = '우리 반 ' + R.room + ' 연결됨! 칠판에서 내 코드번호 4자리를 확인해요!';
    } else if (st && st.config) {
      info.textContent = '우리 반 ' + R.room + ' · ' + cfgText();
    } else {
      info.textContent = '우리 반 ' + R.room + ' · 선생님 칠판에 연결 중...';
    }
  }

  function scheduleLookup() {
    clearTimeout(R.lookupTimer);
    if (R.joined || R.joining) return;
    if (R.code.length !== 4 || R.room.length !== 4) return;
    var code = R.code;
    R.lookupTimer = setTimeout(function () { if (R.code === code && !R.joined && !R.joining) sendLookup(code); }, 320);
  }
  function sendLookup(code) {
    if (!code || code.length !== 4) return;
    if (R.room.length !== 4) { joinError('먼저 칠판 QR로 우리 반에 연결해 주세요!'); renderJoin(); return; }
    if (!R.rt || R.connectedRoom !== R.room) connect(R.room);
    ensurePid();
    R.lookupCode = code; R.lookupBusy = true; R.lookup = null; joinError('');
    try { R.rt.send({ type: 'lookup', playerId: R.playerId, code: code, clientId: ensureClientId() }); } catch (e) { }
    renderJoin();
    clearTimeout(R.lookupTimeout);
    R.lookupTimeout = setTimeout(function () {
      if (R.lookupBusy && R.lookupCode === code) {
        R.lookupBusy = false;
        R.lookupTries = (R.lookupTries || 0) + 1;
        if (R.lookupTries <= 2) {
          /* 응답이 없으면 연결이 조용히 끊겼을 수 있어요 — 다시 붙어서 조회를 한 번 더! */
          joinError('칠판과 다시 연결하고 있어요...');
          renderJoin();
          beeRecover();
          return;
        }
        joinError('확인 응답이 없어요. 칠판과 연결을 확인하고 다시 [확인]을 눌러 주세요.');
        renderJoin();
      }
    }, 2200);
  }
  function doLookupNow() {
    clearTimeout(R.lookupTimer);
    if (R.joining) return;
    if (!R.code || R.code.length !== 4) { joinError('코드번호 4자리를 입력해 주세요!'); var ci = $('#codeInput'); if (ci) ci.focus(); return; }
    sendLookup(R.code);
  }

  function resetPlayState() {
    R.word = null; R.resultData = null; R.submitted = false; R.submittedAuto = false; R.answer = '';
    R.localRound = 0; R.deadline = 0; R.frozenMs = null; R.paused = false; R.spokenRound = 0;
    R.lastTickSec = -1; R.syncRound = 0;
  }
  function enterWithHello(code) {
    if (R.joining && !R.autoResume) return;
    if (R.room.length !== 4) { joinError('먼저 칠판 QR로 우리 반에 연결해 주세요!'); render(); return; }
    if (!R.rt || R.connectedRoom !== R.room) connect(R.room);
    ensurePid();
    R.helloCode = code || '';
    R.joining = true; R.joined = false; R.state = null;
    resetPlayState();
    if (!R.autoResume) warmTTS();
    sendHello();
    render();
    clearTimeout(R.joinTimer);
    R.joinTimer = setTimeout(function () {
      if (R.joining && !R.joined) {
        if (R.autoResume) { autoResumeRetry(); return; }
        R.joining = false;
        joinError('선생님 화면(칠판)과 연결이 안 돼요. 우리 반 코드와 칠판이 켜져 있는지 확인해 주세요!');
        render();
      }
    }, R.autoResume ? 2500 : 6000);
  }
  function onEnterByCode() {
    if (R.joining) return;
    if (!R.code || R.code.length !== 4) { joinError('코드번호 4자리를 입력해 주세요!'); var ci = $('#codeInput'); if (ci) ci.focus(); return; }
    if (R.lookupBusy) return;
    var lk = R.lookup;
    if (!lk || lk.code !== R.code) { doLookupNow(); return; }
    joinError('');
    R.name = lk.name;
    enterWithHello(lk.code);
  }
  function onEnterGuest() {
    if (R.joining) return;
    var roomInput = $('#roomInput');
    var room = RT.cleanRoom(roomInput ? roomInput.value : R.room);
    if (room.length === 4 && room !== R.room) { R.room = room; connect(room); updateJoinInfo(); }
    if (R.room.length !== 4) { joinError('우리 반 코드 4자리를 입력해 주세요! (칠판 QR을 찍으면 자동으로 채워져요)'); if (roomInput) roomInput.focus(); return; }
    var name = ($('#nameInput').value || '').trim();
    if (!name) { joinError('이름이나 별명을 입력해 주세요!'); $('#nameInput').focus(); return; }
    joinError('');
    try { localStorage.setItem('chaeum_bee_name', name); } catch (e) { }
    R.name = name.replace(/\s+/g, ' ').slice(0, 10);
    enterWithHello('');
  }

  /* ---------------------------------------------------------------- play input */
  var KEY_ROWS = [
    ['A', 'B', 'C', 'D', 'E', 'F'],
    ['G', 'H', 'I', 'J', 'K', 'L'],
    ['M', 'N', 'O', 'P', 'Q', 'R'],
    ['S', 'T', 'U', 'V', 'W', 'X'],
    ['Y', 'Z', '←', '', '', '']
  ];
  function buildKeyboard() {
    var el = $('#keyboard');
    if (!el || el.dataset.built) return;
    el.dataset.built = '1';
    var html = '';
    KEY_ROWS.forEach(function (row) {
      row.forEach(function (k) {
        if (k === '') { html += '<span class="key-space" aria-hidden="true"></span>'; return; }
        if (k === '←') { html += '<button type="button" class="key wide" data-k="←" style="grid-column: span 2" aria-label="지우기">←</button>'; return; }
        html += '<button type="button" class="key" data-k="' + k + '">' + k + '</button>';
      });
    });
    el.innerHTML = html;
    el.addEventListener('click', function (e) {
      var b = e.target.closest('.key');
      if (b) onKey(b.dataset.k);
    });
  }
  function onKey(k) {
    if (R.view !== 'play' || R.submitted || R.paused) return;
    if (phonicsOn()) return;   /* 🐣 파닉스 빈칸 모드에서는 키보드 대신 큰 보기 4개 */
    if (k === '←') {
      if (R.answer.length) {
        R.answer = R.answer.slice(0, -1);
        try { SFX.keyBack(); } catch (e) { }
        renderSlots(); renderPlay();
      }
      return;
    }
    var wlen = R.word ? R.word.w.length : 10;
    if (R.answer.length >= wlen + 2) return;
    R.answer += k;
    try { SFX.keyTap(); } catch (e) { }
    renderSlots(); renderPlay();
  }
  function doSubmit(auto) {
    if (R.view !== 'play' || R.submitted) return;
    R.submitted = true; R.submittedAuto = !!auto;
    try { if (R.rt) R.rt.send({ type: 'answer', playerId: R.playerId, answer: R.answer }); } catch (e) { }
    try { SFX.pop(); } catch (e) { }
    render();
  }

  /* ---------------------------------------------------------------- render */
  function updateRoomTags() {
    var tags = document.querySelectorAll('.rm-tag');
    for (var i = 0; i < tags.length; i++) tags[i].textContent = '방 코드 ' + (R.room || '----');
  }
  function updateConnUI() {
    var st = R.rt ? R.rt.getStatus() : { state: 'connecting' };
    var cls = 'connecting', txt = '연결 중...';
    if (st.state === 'ready') { cls = 'ready'; txt = '연결됨'; }
    else if (st.state === 'local') { cls = 'local'; txt = '같은 기기 연결'; }
    else if (st.state === 'offline') { cls = 'offline'; txt = '연결 안 됨'; }
    var conns = document.querySelectorAll('.rm-conn');
    for (var i = 0; i < conns.length; i++) { conns[i].textContent = txt; conns[i].dataset.conn = cls; }
    if (R.view === 'join') updateJoinInfo();
    updateBadge();
  }

  function renderJoin() {
    var pill = $('#joinRoomPill');
    if (pill) pill.textContent = '방 코드 ' + (R.room || '----');
    var inp = $('#roomInput');
    if (inp && document.activeElement !== inp && inp.value !== R.room) inp.value = R.room;
    var ci = $('#codeInput');
    if (ci && document.activeElement !== ci && ci.value !== R.code) ci.value = R.code;
    updateJoinInfo();

    var found = !!(R.lookup && R.lookup.code === R.code && R.code.length === 4 && !R.lookupBusy);
    var foundEl = $('#codeFound');
    if (foundEl) foundEl.hidden = !found;
    var checkBtn = $('#codeCheckBtn');
    if (checkBtn) {
      checkBtn.hidden = found;
      checkBtn.disabled = R.joining || R.lookupBusy || R.code.length !== 4;
      checkBtn.textContent = R.lookupBusy ? '확인 중...' : '확인';
    }
    if (found) {
      var lk = R.lookup;
      var hello = $('#codeHello'), deck = $('#codeDeck'), note = $('#codeNote'), eb = $('#enterBtn');
      if (hello) hello.textContent = lk.name + '님 환영합니다!';
      if (deck) deck.textContent = 'VOCA ' + lk.levelName + ' (' + lk.levelKo + ') · Set ' + lk.from + '~' + lk.to + ' · ' + lk.wordCount + '단어';
      if (note) note.textContent = lk.joined
        ? ((lk.alive === false ? '탈락 상태 그대로 이어서 플레이해요!' : '생존 상태 그대로 이어서 플레이해요!') + ' [입장!]을 눌러 주세요.')
        : '칠판에 내 이름이 보이면 [입장!] 버튼을 눌러요!';
      if (eb) { eb.disabled = R.joining; eb.textContent = R.joining ? '들어가는 중...' : '입장!'; }
    }
    var gb = $('#guestEnterBtn'); if (gb) gb.disabled = R.joining;
    var gbox = $('#guestBox'); if (gbox) gbox.hidden = !R.guestOpen;
    var gt = $('#guestToggle'); if (gt) gt.textContent = R.guestOpen ? '← 코드번호로 입장할래요' : '코드가 없어요 → 이름으로 입장';
  }

  function renderLobby() {
    var st = R.state, me = myPlayer();
    var mi = currentModeInfo();
    $('#lobbyName').textContent = (me && me.name) || R.name;
    var n = st && st.players ? st.players : [];
    var aliveN = n.filter(function (p) { return p.alive; }).length;
    $('#lobbySub').textContent = st
      ? (mi.isScore
        ? ('방에 입장했어요! (' + n.length + '/' + (CFG.maxPlayers || 25) + '명 참가 중 · 총 ' + mi.totalRounds + '라운드)')
        : ('방에 입장했어요! (' + n.length + '/' + (CFG.maxPlayers || 25) + '명 참가 중 · 생존 ' + aliveN + '명)'))
      : '방에 입장했어요!';
    var lr = $('#lobbyRule');
    var phLobby = !!(st && st.config && st.config.phonicsBlank);
    if (lr) lr.innerHTML = phLobby
      ? (mi.isScore
        ? '🐣 <b>파닉스 빈칸 모드</b> — 빈칸에 알맞은 글자를 <b>큰 보기 4개</b>에서 톡!<br>맞히면 <b class="t-ok">+1점</b> · 틀려도 <b class="t-x">탈락 없이</b> 다음 라운드 계속!'
        : '🐣 <b>파닉스 빈칸 모드</b> — 빈칸에 알맞은 글자를 <b>큰 보기 4개</b>에서 톡!<br>맞히면 <b class="t-ok">O 생존</b> · 틀리거나 시간 초과면 <b class="t-x">X 탈락</b>!')
      : (mi.isScore
        ? '라운드마다 <b>내 단어</b>가 랜덤으로 나와요.<br>맞히면 <b class="t-ok">+1점</b> · 틀려도 <b class="t-x">탈락 없이</b> 다음 라운드 계속! · 정답 많은 순 <b>1등</b>!'
        : '라운드마다 <b>내 단어</b>가 랜덤으로 나와요.<br>맞히면 <b class="t-ok">O 생존</b> · 틀리거나 시간 초과면 <b class="t-x">X 탈락</b>!');
    var tb = $('#lobbyTeam');
    var td = teamOf(me);
    if (td) {
      tb.hidden = false;
      tb.style.background = td.bg;
      tb.innerHTML = '<i class="team-dot" style="background:' + td.color + '"></i><b>' + esc(td.name) + '</b>' + (st && st.teamCount ? ' · 생존 ' + aliveN + '명' : '');
    } else { tb.hidden = true; tb.innerHTML = ''; }
    $('#lobbyConfig').textContent = me ? ('내 단어 범위 · ' + deckLongOf(me)) : cfgText();
  }

  /* ---------- 🐣 파닉스 빈칸 모드 ---------- */
  function phonicsOn() {
    var st = R.state;
    return !!(R.word && R.word.blank) || !!(st && st.config && st.config.phonicsBlank);
  }
  function renderPhonicsUI() {
    var bl = R.word && R.word.blank;
    var wEl = $('#phonicsWord'), cEl = $('#phonicsChoices');
    if (!wEl || !cEl) return;
    if (!bl) { wEl.innerHTML = ''; cEl.innerHTML = ''; return; }
    var locked = R.submitted || R.paused;
    var w = R.word.w || '';
    var pick = R.phonicsPick || '';
    var html = '';
    for (var i = 0; i < w.length; i++) {
      if (i === bl.blankIndex) html += '<span class="ph-box blank' + (pick ? ' filled' : '') + '">' + (pick ? esc(pick) : '_') + '</span>';
      else html += '<span class="ph-box">' + esc(w[i]) + '</span>';
    }
    wEl.innerHTML = html;
    var ch = '';
    (bl.choices || []).forEach(function (c) {
      ch += '<button type="button" class="choice-btn' + (pick === c ? ' on' : '') + '" data-choice="' + esc(c) + '"' +
        (locked ? ' disabled' : '') + ' aria-label="보기 ' + esc(c) + '">' + esc(c) + '</button>';
    });
    cEl.innerHTML = ch;
  }

  function renderPlay() {
    var st = R.state, me = myPlayer();
    if (!st || !me || !R.word) return;
    var ph = phonicsOn();
    $('#playRound').textContent = 'ROUND ' + st.round + (ph ? ' · 🐣' : '');
    var pt = $('#playTeam');
    var td = teamOf(me);
    if (td) { pt.hidden = false; pt.style.background = td.bg; pt.style.backgroundImage = 'none'; pt.innerHTML = '<i class="team-dot" style="background:' + td.color + '"></i>' + esc(td.name); }
    else { pt.hidden = true; }
    var pd = $('#playDeck');
    if (pd) { pd.textContent = deckShortOf(me); pd.hidden = !pd.textContent; }
    $('#meaning').textContent = R.word.m || '';
    var ms = $('#meaningSub');
    if (ms) ms.textContent = ph ? '뜻을 보고, 빈칸에 들어갈 글자를 큰 보기에서 톡!' : '뜻을 보고, 들리는 단어를 철자해요!';
    var slotsEl = $('#slots'), kb = $('#keyboard'), pad = $('#phonicsPad'), pw = $('#phonicsWord'), pb = $('#playPhonicsBadge');
    if (ph) {
      if (slotsEl) slotsEl.hidden = true;
      if (pw) pw.hidden = false;
      if (kb) kb.hidden = true;
      if (pad) pad.hidden = false;
      if (pb) pb.hidden = false;
      renderPhonicsUI();
    } else {
      if (slotsEl) slotsEl.hidden = false;
      if (pw) pw.hidden = true;
      if (kb) kb.hidden = false;
      if (pad) pad.hidden = true;
      if (pb) pb.hidden = true;
      renderSlots();
    }
    var locked = R.submitted || R.paused;
    var keys = document.querySelectorAll('#keyboard .key');
    for (var i = 0; i < keys.length; i++) keys[i].disabled = locked;
    $('#playPaused').hidden = !R.paused;
    var sb = $('#submitBtn'), cb = $('#clearBtn');
    var hasAns = ph ? !!R.phonicsPick : !!R.answer.length;
    cb.disabled = locked || !hasAns;
    cb.textContent = ph ? '← 지우기' : '← 지우기';
    sb.disabled = R.submitted || R.paused || !hasAns;
    sb.textContent = R.submitted ? '제출 완료!' : (R.paused ? '잠깐 멈춤' : '제출!');
    var note = $('#playNote');
    if (R.submitted) note.textContent = '제출 완료! 결과를 기다리는 중...';
    else if (R.paused) note.textContent = '선생님이 잠깐 멈췄어요. 곧 이어서!';
    else if (ph) note.textContent = '보기를 톡 누르고 [제출!] · 제출은 한 번만! 시간이 끝나면 자동으로 제출돼요.';
    else note.textContent = '제출은 한 번만! 시간이 끝나면 자동으로 제출돼요.';
    var tts = $('#ttsBtn');
    if (tts && !tts.disabled) tts.setAttribute('aria-label', '발음 듣기: ' + (R.word.w || ''));
    updatePlayTimer(remainMs());
  }
  function renderSlots() {
    var w = R.word ? R.word.w : '';
    var n = Math.max(w.length, R.answer.length, 1);
    var el = $('#slots');
    if (!el) return;
    if (R.word && R.word.blank) { el.hidden = true; return; }
    var avail = Math.min(window.innerWidth, 560) - 66;
    var slot = Math.floor(avail / n) - 4;
    slot = Math.max(14, Math.min(36, slot));
    el.style.setProperty('--slot', slot + 'px');
    var html = '';
    for (var i = 0; i < n; i++) {
      var ch = R.answer[i] || '';
      html += '<span class="slot' + (ch ? ' filled' : ' empty') + '">' + esc(ch) + '</span>';
    }
    el.innerHTML = html;
  }
  function updatePlayTimer(remain) {
    var box = $('#playTimer');
    if (!box) return;
    var total = ((R.state && R.state.timeSec) || 20) * 1000;
    var pct = Math.max(0, Math.min(100, remain / total * 100));
    var sec = Math.max(0, Math.ceil(remain / 1000));
    box.style.setProperty('--p', pct.toFixed(1));
    var num = $('#playTimerNum');
    if (num && num.textContent !== String(sec)) num.textContent = String(sec);
    box.classList.toggle('low', remain <= 5000 && !R.paused);
    box.classList.toggle('paused', !!R.paused);
  }

  function renderResult() {
    var st = R.state, me = myPlayer();
    if (!st || !me) return;
    var d = (R.resultData && R.resultData.round === st.round) ? R.resultData : null;
    var correct = d ? d.correct : (me.result === 'O');
    var timeout = d ? d.timeout : false;
    var word = (d && d.word) ? d.word : ((R.word && R.word.round === st.round) ? R.word.w : '');
    var meaning = (d && d.meaning) ? d.meaning : ((R.word && R.word.round === st.round) ? R.word.m : '');
    var answer = d ? d.answer : (R.answer || '');
    var streak = d ? (d.streak || 0) : (me.streak || 0);
    var mi = currentModeInfo(), isScore = mi.isScore;
    var card = $('#resultCard'); if (card) card.classList.toggle('score', isScore);
    var stamp = $('#resultStamp'), title = $('#resultTitle');
    var rcls = correct ? 'ok' : (isScore ? 'miss' : 'x');
    stamp.className = 'result-stamp ' + rcls;
    stamp.textContent = correct ? 'O' : 'X';
    title.className = 'result-title ' + rcls;
    if (isScore) title.textContent = correct ? '정답! +1점!' : (timeout ? '시간 초과! 아쉬워요' : '오답! 다음 라운드 계속 도전!');
    else title.textContent = correct ? '정답! 생존!' : (timeout ? '시간 초과! 탈락...' : '아쉬워요! 탈락...');
    $('#resultWord').textContent = word || '';
    $('#resultWord').hidden = !word;
    $('#resultMeaning').textContent = meaning || '';
    $('#resultMeaning').hidden = !meaning;
    var your = $('#resultYour');
    if (correct) your.textContent = '✔ "' + word + '" 정확해요!' + (streak >= 2 ? ' · ' + streak + '연속 정답!' : '');
    else if (answer) your.textContent = '내 답: ' + answer + ' → 정답은 "' + word + '"';
    else your.textContent = (R.word && R.word.blank ? '보기를 고르지 못했어요' : '답을 적지 못했어요') + ' → 정답은 "' + word + '"';
    var sc = $('#resultScore');
    if (sc) {
      sc.hidden = !isScore;
      if (isScore) sc.innerHTML = '현재 <b>' + (me.correctCount || 0) + '점</b> · ROUND ' + st.round + ' / ' + (st.totalRounds || mi.totalRounds);
    }
    $('#resultHint').textContent = correct
      ? '다음 라운드를 기다려요!'
      : (isScore ? '다음 라운드에서 다시 도전! 점수는 그대로예요!' : '다음 라운드를 구경해요. 최후의 1인을 기다려요!');
  }

  function renderWait() {
    var st = R.state, me = myPlayer();
    var alive = me ? !!me.alive : false;
    $('#waitName').textContent = (me && me.name) || R.name;
    var wm = $('#waitEmoji');
    if (wm) wm.innerHTML = '<img class="' + (alive ? '' : 'out') + '" src="img/royal_bee.svg?v=3" alt="' + (alive ? '생존' : '탈락') + '">';
    if (wm) wm.className = 'p-avatar' + (alive ? '' : ' out');
    var mi = currentModeInfo(), isScore = mi.isScore;
    var ws = $('#waitState');
    ws.textContent = isScore ? ('현재 ' + ((me && me.correctCount) || 0) + '점') : (alive ? '생존!' : '탈락...');
    ws.style.color = (isScore || alive) ? 'var(--green)' : 'var(--ink-faint)';
    var tb = $('#waitTeam');
    var td = teamOf(me);
    if (td) { tb.hidden = false; tb.style.background = td.bg; tb.innerHTML = '<i class="team-dot" style="background:' + td.color + '"></i><b>' + esc(td.name) + '</b>'; }
    else { tb.hidden = true; tb.innerHTML = ''; }
    var wd = $('#waitDeck');
    if (wd) { wd.textContent = me ? ('내 단어 범위 · ' + deckShortOf(me)) : ''; wd.hidden = !me; }
    var title = $('#waitTitle'), sub = $('#waitSub');
    if (!st || !me) { title.textContent = '연결을 기다리는 중...'; sub.textContent = ''; return; }
    var aliveN = st.aliveCount || 0, total = st.totalCount || 0;
    if (isScore) {
      var pts = me ? (me.correctCount || 0) : 0, tr = st.totalRounds || mi.totalRounds;
      if (st.phase === 'round') {
        title.textContent = (me && me.hasWord) ? '단어가 곧 나와요!' : '이번 라운드 준비 중...';
        sub.textContent = 'ROUND ' + st.round + ' / ' + tr + ' · 현재 ' + pts + '점';
      } else if (st.phase === 'reveal') {
        title.textContent = '다음 라운드를 기다려요!';
        sub.textContent = 'ROUND ' + st.round + ' / ' + tr + ' 끝 · 현재 ' + pts + '점';
      } else { title.textContent = '현재 ' + pts + '점'; sub.textContent = ''; }
    } else if (st.phase === 'round') {
      if (alive) {
        if (me.hasWord) { title.textContent = '단어가 곧 나와요!'; sub.textContent = 'ROUND ' + st.round + ' · 생존자 ' + aliveN + '명'; }
        else { title.textContent = '이번 라운드는 잠시 구경!'; sub.textContent = '다음 라운드부터 참여해요 · 생존자 ' + aliveN + '명'; }
      } else {
        title.textContent = '탈락! 친구들을 구경해요';
        sub.textContent = 'ROUND ' + st.round + ' 진행 중 · 생존자 ' + aliveN + '/' + total + '명';
      }
    } else if (st.phase === 'reveal') {
      if (alive) { title.textContent = '생존! 다음 라운드를 기다려요!'; sub.textContent = 'ROUND ' + st.round + ' 끝 · 생존자 ' + aliveN + '/' + total + '명'; }
      else { title.textContent = '탈락! 다음 라운드를 구경해요'; sub.textContent = 'ROUND ' + st.round + ' 끝 · 생존자 ' + aliveN + '/' + total + '명'; }
    } else {
      title.textContent = alive ? '생존!' : '탈락...'; sub.textContent = '';
    }
    $('#waitPause').hidden = !st.paused;
  }

  function renderWin() {
    var st = R.state, me = myPlayer();
    if (!st) return;
    var si = currentScopeInfo(), mi = currentModeInfo();
    var kick = $('#winKicker'); if (kick) kick.textContent = mi.isScore ? 'FINAL AWARD!' : 'CHAMPION!';
    var title = $('#winTitle'), sub = $('#winSub');
    var ol = $('#winRank');
    ol.innerHTML = '';
    if (mi.isScore) {
      var rk = st.ranking || [];
      var mine = null;
      for (var i = 0; i < rk.length; i++) if (rk[i].id === R.playerId) mine = rk[i];
      title.textContent = (mine && mine.rank === 1) ? (st.coWin ? '공동 1등!' : '1등 우승!') : '최종 순위 발표!';
      sub.textContent = (mine && mine.rank === 1)
        ? ('축하해요, ' + ((me && me.name) || R.name) + '님! ' + si.winnerTitle)
        : (mine ? ('내 순위 · ' + (mine.co ? '공동 ' : '') + mine.rank + '등 · ' + (mine.correctCount || 0) + '점') : '');
      rk.forEach(function (r) {
        var li = document.createElement('li');
        li.className = 'r' + (r.rank <= 3 ? r.rank : 'x') + (r.co ? ' co' : '') + (r.id === R.playerId ? ' mine' : '');
        var td = (r.team >= 0 && st.teamCount) ? CORE.teamDef(r.team) : null;
        li.innerHTML = '<span class="rk-medal">' + r.rank + '등</span>' +
          (td ? '<span class="rk-dot" style="background:' + td.color + '"></span>' : '') +
          '<b>' + esc(r.name) + '</b>' + (r.co ? '<span class="rk-co">공동 ' + r.rank + '등</span>' : '') +
          '<span class="rk-score">' + (r.correctCount || 0) + '점</span>' +
          (r.rank === 1 ? '<img class="rk-crown" src="img/crown.svg?v=2" alt="1등 왕관">' : '');
        ol.appendChild(li);
      });
      return;
    }
    var wins = st.winners || [];
    var iAm = wins.some(function (w) { return w.id === R.playerId; });
    var names = wins.map(function (w) { return w.name; }).join(', ');
    if (iAm) {
      title.textContent = st.coWin ? '공동 우승!' : '최후의 1인!';
      sub.textContent = '축하해요, ' + ((me && me.name) || R.name) + '님! ' + si.winnerTitle;
    } else {
      title.textContent = st.coWin ? '공동 우승!' : '우승자 발표!';
      sub.textContent = (names || '？') + (st.teamCount && wins.length && wins[0].team >= 0 ? ' (' + CORE.teamLabel(wins[0].team) + ')' : '');
    }
    wins.forEach(function (w) {
      var li = document.createElement('li');
      var td = (w.team >= 0 && st.teamCount) ? CORE.teamDef(w.team) : null;
      li.innerHTML = '<img class="rk-crown" src="img/crown.svg?v=2" alt="왕관">' +
        (td ? '<span class="rk-dot" style="background:' + td.color + '"></span>' : '') +
        '<b>' + esc(w.name) + '</b><span style="color:var(--ink-soft);font-size:14px">정답 ' + (w.correctCount || 0) + '개</span>';
      ol.appendChild(li);
    });
    if (me && !iAm) {
      var li2 = document.createElement('li');
      li2.className = 'mine';
      li2.innerHTML = '내 결과 · <b>' + (me.alive ? '생존' : ('ROUND ' + (me.eliminatedRound || '?') + ' 탈락')) + '</b> · 정답 ' + (me.correctCount || 0) + '개';
      ol.appendChild(li2);
    }
  }

  function deriveView() {
    if (R.autoResume || R.autoFailed) return 'resume';
    if (!R.joined) return 'join';
    var st = R.state;
    if (!st) return 'lobby';
    var me = myPlayer();
    if (!me) return 'lobby';
    if (st.phase === 'lobby') return 'lobby';
    if (st.phase === 'winner') return 'win';
    if (st.phase === 'reveal') {
      /* 다득점: 라운드가 끝나도 다음 라운드 전까지 내 결과(득점/오답 · 현재 N점)를 계속 보여요 */
      if (st.gameMode === 'score' && R.resultData && R.resultData.round === st.round) return 'result';
      return 'wait';
    }
    if (st.phase === 'round') {
      if (R.resultData && R.resultData.round === st.round) return 'result';
      if (me.alive && me.hasWord && !me.answered) {
        return (R.word && R.word.round === st.round) ? 'play' : 'wait';
      }
      if (me.answered) {
        if (st.gameMode === 'score') return 'result';
        if (me.result === 'O' && me.alive) return 'result';
      }
      return 'wait';
    }
    return 'wait';
  }

  function renderResume() {
    var t = $('#resumeTitle'), s = $('#resumeSub'), b = $('#resumeRetryBtn');
    if (R.autoFailed) {
      if (t) t.textContent = '연결이 끊겼어요';
      if (s) s.textContent = '[다시 연결]을 누르면 아까 하던 자리로 이어서 들어가요!';
      if (b) b.hidden = false;
    } else {
      if (t) t.textContent = '이어서 연결하고 있어요...';
      if (s) s.textContent = (R.name ? R.name + '님, ' : '') + '아까 하던 ' + (R.state && R.state.phase === 'round' ? 'ROUND ' + R.state.round + ' 자리' : '자리') + ' 그대로 다시 들어갈게요!';
      if (b) b.hidden = Date.now() - R.autoSince < 5000;
    }
  }

  function render() {
    var view = deriveView();
    R.view = view;
    Object.keys(VIEWS).forEach(function (v) {
      var el = document.getElementById(VIEWS[v]);
      if (el) el.hidden = v !== view;
    });
    applyScopeDOM();
    switch (view) {
      case 'join': renderJoin(); break;
      case 'resume': renderResume(); break;
      case 'lobby': renderLobby(); break;
      case 'play': renderPlay(); break;
      case 'result': renderResult(); break;
      case 'wait': renderWait(); break;
      case 'win': renderWin(); break;
    }
    updateRoomTags();
    updateConnUI();
    renderConfirm();
  }

  /* ---------------------------------------------------------------- confirm / leave */
  function renderConfirm() { var c = $('#rmConfirm'); if (c) c.hidden = !R.leaveOpen; }
  function doLeave() {
    R.leaveOpen = false;
    try { if (R.rt && R.joined) R.rt.send({ type: 'bye', playerId: R.playerId }); } catch (e) { }
    R.joined = false; R.joining = false; R.autoResume = false; R.autoFailed = false; R.state = null; R.view = '';
    R.playerId = null; R.word = null; R.resultData = null; R.submitted = false; R.answer = '';
    R.localRound = 0; R.deadline = 0; R.frozenMs = null; R.paused = false; R.spokenRound = 0;
    R.lookup = null; R.lookupBusy = false;
    clearSession();
    joinError('');
    updateBadge(); render();
    toast('방에서 나왔어요. 같은 코드번호로 다시 들어오면 이어서 할 수 있어요!', 2600);
  }

  /* ---------------------------------------------------------------- timer loop */
  function tick() {
    if (R.view !== 'play' || !R.joined) return;
    if (R.paused) { updatePlayTimer(remainMs()); return; }
    var remain = remainMs();
    updatePlayTimer(remain);
    if (!R.submitted) {
      var sec = Math.ceil(remain / 1000);
      if (remain <= 5000 && remain > 0 && sec !== R.lastTickSec) {
        R.lastTickSec = sec;
        try { SFX.tick(); } catch (e) { }
      }
      if (remain <= 0) doSubmit(true);
    }
  }

  /* ---------------------------------------------------------------- events */
  document.addEventListener('click', function (e) {
    if (e.target.closest('[data-leave]')) { R.leaveOpen = true; renderConfirm(); return; }
    if (e.target.closest('#rmLeaveNo')) { R.leaveOpen = false; renderConfirm(); return; }
    if (e.target.closest('#rmLeaveYes')) { doLeave(); return; }
  });

  var roomInput = $('#roomInput');
  if (roomInput) {
    roomInput.addEventListener('input', function () {
      var v = RT.cleanRoom(this.value).slice(0, 4);
      if (this.value !== v) this.value = v;
      if (v.length === 4 && v !== R.room) {
        switchRoom(v);
        if (R.code.length === 4) scheduleLookup();
      } else if (v.length < 4 && !R.joined) { updateJoinInfo(); }
    });
    roomInput.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); var ci = $('#codeInput'); if (ci) ci.focus(); }
    });
  }
  var codeInput = $('#codeInput');
  if (codeInput) {
    codeInput.addEventListener('input', function () {
      var v = this.value.replace(/\D/g, '').slice(0, 4);
      if (this.value !== v) this.value = v;
      if (v !== R.code) {
        R.code = v; R.lookup = null; R.lookupBusy = false; R.lookupCode = ''; R.lookupTries = 0;
        clearTimeout(R.lookupTimer); clearTimeout(R.lookupTimeout);
        joinError('');
        renderJoin();
        if (v.length === 4) scheduleLookup();
      }
    });
    codeInput.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        if (R.lookup && R.lookup.code === R.code && !R.lookupBusy) onEnterByCode(); else doLookupNow();
      }
    });
  }
  var codeCheckBtn = $('#codeCheckBtn');
  if (codeCheckBtn) codeCheckBtn.addEventListener('click', doLookupNow);
  var enterBtn = $('#enterBtn');
  if (enterBtn) enterBtn.addEventListener('click', onEnterByCode);
  var guestToggle = $('#guestToggle');
  if (guestToggle) guestToggle.addEventListener('click', function () { R.guestOpen = !R.guestOpen; renderJoin(); });
  var guestEnterBtn = $('#guestEnterBtn');
  if (guestEnterBtn) guestEnterBtn.addEventListener('click', onEnterGuest);
  var nameInput = $('#nameInput');
  if (nameInput) {
    nameInput.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); onEnterGuest(); }
    });
  }
  $('#ttsBtn').addEventListener('click', function () {
    warmTTS();
    if (R.word) speak(R.word.w);
  });
  $('#clearBtn').addEventListener('click', function () {
    if (R.view !== 'play' || R.submitted || R.paused) return;
    if (phonicsOn()) {
      if (!R.phonicsPick && !R.answer.length) return;
      R.phonicsPick = ''; R.answer = '';
      try { SFX.keyBack(); } catch (e) { }
      renderPlay();
      return;
    }
    if (!R.answer.length) return;
    R.answer = '';
    try { SFX.keyBack(); } catch (e) { }
    renderSlots(); renderPlay();
  });
  var phChoicesEl = $('#phonicsChoices');
  if (phChoicesEl) phChoicesEl.addEventListener('click', function (e) {
    var b = e.target.closest('.choice-btn'); if (!b) return;
    if (R.view !== 'play' || R.submitted || R.paused) return;
    var bl = R.word && R.word.blank; if (!bl) return;
    var letter = b.dataset.choice || '';
    var w = (R.word.w || '').toLowerCase();
    R.phonicsPick = letter;
    R.answer = w.slice(0, bl.blankIndex) + letter + w.slice(bl.blankIndex + 1);
    try { SFX.keyTap(); } catch (e) { }
    renderPlay();
  });
  $('#submitBtn').addEventListener('click', function () { doSubmit(false); });

  var reconnectBtn = $('#reconnectBtn');
  if (reconnectBtn) reconnectBtn.addEventListener('click', forceReconnect);
  var resumeRetryBtn = $('#resumeRetryBtn');
  if (resumeRetryBtn) resumeRetryBtn.addEventListener('click', forceReconnect);

  /* 새로고침·화면 잠금·탐 닫기로 페이지가 사라져도 [나가기]가 아니면 세션을 남겨 둡니다 —
     다시 열면 같은 슬롯으로 자동 재접속해 끊겼던 자리에서 이어서 시험을 봐요. */
  window.addEventListener('pagehide', function () { /* 세션 유지 (bye 보내지 않음) */ });

  /* ---------------------------------------------------------------- boot */
  function init() {
    drawBands();
    buildKeyboard();
    ensureClientId();
    var roomBox = $('#roomBox');
    if (roomBox) roomBox.hidden = HAS_ROOM_PARAM;
    try {
      var savedName = localStorage.getItem('chaeum_bee_name') || '';
      if (savedName && nameInput) nameInput.value = savedName.slice(0, 10);
      var savedCode = localStorage.getItem('chaeum_bee_code') || '';
      if (/^\d{4}$/.test(savedCode)) { R.code = savedCode; if (codeInput) codeInput.value = savedCode; }
    } catch (e) { }
    /* 튕김·새로고침 자동 이어보기 — 같은 방의 저장된 세션(방·#4자리 코드·이름·playerId)이 있으면
       버튼을 누르지 않아도 바로 그 슬롯으로 다시 연결해요. */
    var sess = loadSession();
    if (sess) {
      if (HAS_ROOM_PARAM && R.room && R.room !== sess.room) {
        clearSession();   /* 다른 방 QR을 새로 적은 경우 — 새 방으로 새로 시작 */
      } else {
        R.room = sess.room;
        if (roomInput) roomInput.value = R.room;
        if (sess.code.length === 4) { R.code = sess.code; if (codeInput) codeInput.value = R.code; }
        if (sess.name) { R.name = sess.name; if (nameInput) nameInput.value = sess.name; }
        if (sess.playerId) R.playerId = sess.playerId;
        if (R.rt) { try { R.rt.close(); } catch (e) { } }
        connect(R.room);
        if (R.playerId && R.rt) R.rt.setPlayerId(R.playerId);
        startAutoResume();
        render();
        R.tickTimer = setInterval(tick, 100);
        R.lastMsgAt = Date.now();
        setInterval(function () {
          if (!R.rt || R.room.length !== 4) return;
          if (document.visibilityState === 'hidden') return;
          var now = Date.now();
          if (R.stale) { if (now - R.recoverAt > RECOVER_WAIT) beeRecover(); return; }
          if (R.pingDueAt && now > R.pingDueAt) { beeRecover(); return; }
          if (now - R.pingAt >= PING_EVERY) beePing();
          updateBadge();
        }, 700);
        document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') onResume(); });
        window.addEventListener('pageshow', onResume);
        window.addEventListener('focus', onResume);
        window.addEventListener('online', onResume);
        return;
      }
    }
    if (R.room) {
      if (roomInput) roomInput.value = R.room;
      connect(R.room);
    }
    render();
    if (R.room.length === 4 && R.code.length === 4) setTimeout(scheduleLookup, 500);
    R.tickTimer = setInterval(tick, 100);

    /* 상태 동기화 감시 — 응답이 없으면 조용히 다시 붙어요 (입장 화면 포함) */
    R.lastMsgAt = Date.now();
    setInterval(function () {
      if (!R.rt || R.room.length !== 4) return;
      if (document.visibilityState === 'hidden') return;
      var now = Date.now();
      if (R.stale) { if (now - R.recoverAt > RECOVER_WAIT) beeRecover(); return; }
      if (R.pingDueAt && now > R.pingDueAt) { beeRecover(); return; }
      if (now - R.pingAt >= PING_EVERY) beePing();
      updateBadge();
    }, 700);
    document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') onResume(); });
    window.addEventListener('pageshow', onResume);
    window.addEventListener('focus', onResume);
    window.addEventListener('online', onResume);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  window.__beePhone = R;   // QC·디버그용
})();
