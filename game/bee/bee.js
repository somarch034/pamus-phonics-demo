/* ==========================================================================
   채움 게임관 3호 · Spelling Bee 서바이벌 5×5 — 학생 폰 클라이언트
   /game/bee/?room=XXXX&level=..&from=..&to=..&time=..&team=..
   · QR(방 코드) + 이름으로 입장 → 대기실 → 라운드마다 랜덤 단어 1개
   · 🔊 발음 듣기(TTS) + 한국어 뜻 힌트 + 알파벳 키보드 → 제출(1회) / 시간 0초 자동 제출
   · 정답 = O 생존 / 오답·시간 초과 = X 탈락 → 최후의 1인까지!
   · 같은 이름 재입장 → 생존/탈락 상태 그대로 이어받기 · bye · kicked · room_closed
   ========================================================================== */
(function () {
  'use strict';

  var CFG = window.CHAEUM_BEE || {};
  var CORE = window.ChaeumBeeCore;
  var SFX = window.ChaeumSfx;
  var RT = window.ChaeumRealtime;
  var esc = CORE.esc;
  var $ = function (s, r) { return (r || document).querySelector(s); };

  var params = new URLSearchParams(location.search);

  var R = {
    room: RT.cleanRoom(params.get('room')) || '',
    connectedRoom: '',
    playerId: null, name: '', joined: false, joining: false,
    state: null, view: '',
    rt: null, joinTimer: null, toastTimer: null, tickTimer: null,
    word: null,                 // { round, w, m }
    localRound: 0, deadline: 0, frozenMs: null, paused: false,
    answer: '', submitted: false, submittedAuto: false,
    resultData: null,           // { round, correct, timeout, word, meaning, answer, alive }
    spokenRound: 0, lastTickSec: -1,
    leaveOpen: false
  };
  var VIEWS = { join: 'vJoin', lobby: 'vLobby', play: 'vPlay', result: 'vResult', wait: 'vWait', win: 'vWin' };

  /* ---------------------------------------------------------------- 허니컴 */
  function band(svg, Rr, mode) {
    if (!svg || !CORE.honeycomb) return;
    var h = svg.clientHeight || 60;
    var w = Math.ceil(((svg.clientWidth || window.innerWidth) + 30) * (5 * Rr) / h);
    CORE.honeycomb(svg, { R: Rr, width: w, mode: mode, gap: Rr * 0.16 });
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
    var t = c.teamCount ? ('⚔️ 팀전 ' + c.teamCount + '팀') : '👤 개인전';
    return '🎟 ' + c.levelName + ' (' + c.levelKo + ') · Set ' + c.from + '~' + c.to + ' · ' + c.wordCount + '단어 · ' + c.time + '초 · ' + t;
  }

  /* ---------------------------------------------------------------- realtime */
  function connect(room) {
    if (R.rt) { try { R.rt.close(); } catch (e) { } }
    R.rt = null; R.connectedRoom = '';
    var conn = RT.create({
      role: 'client',
      room: room,
      onMessage: function (msg) { if (conn === R.rt) onRtMessage(msg); },
      onStatus: function () { if (conn === R.rt) updateConnUI(); },
      onPeerOpen: function () { if (conn === R.rt && (R.joined || R.joining)) sendHello(); },
      onPeerClose: function () { if (conn === R.rt) updateConnUI(); }
    });
    R.rt = conn;
    R.connectedRoom = room;
  }
  function sendHello() {
    if (!R.rt || !R.playerId || !R.name) return;
    try { R.rt.send({ type: 'hello', playerId: R.playerId, name: R.name }); } catch (e) { }
  }
  function onRtMessage(msg) {
    switch (msg.type) {
      case 'state':
        applyState(msg.state || null);
        break;
      case 'welcome':
        if (msg.playerId !== R.playerId) break;
        R.joined = true; R.joining = false;
        clearTimeout(R.joinTimer);
        if (msg.state) R.state = msg.state;
        try { SFX.blip(); } catch (e) { }
        toast(msg.rejoined ? '🔄 다시 입장! 이어서 플레이해요!' : '🎉 방에 입장했어요!', 1800);
        afterState();
        break;
      case 'word':
        onWord(msg);
        break;
      case 'result':
        onResult(msg);
        break;
      case 'replaced':
        R.joined = false; R.joining = false; R.state = null;
        joinError('다른 기기에서 같은 이름으로 다시 들어왔어요. 이 화면은 잠시 쉬어요!');
        render();
        break;
      case 'full':
        R.joining = false; R.joined = false;
        clearTimeout(R.joinTimer);
        joinError('방이 가득 찼어요! (최대 25명 = 5×5) 선생님께 말해 주세요.');
        render();
        break;
      case 'kicked':
        R.joined = false; R.joining = false; R.state = null;
        R.playerId = null; R.word = null; R.resultData = null; R.submitted = false;
        joinError('선생님 화면에서 내보냈어요. 다시 입장할 수 있어요!');
        render();
        break;
      case 'room_closed':
        R.leaveOpen = false;
        R.joined = false; R.joining = false; R.state = null; R.view = '';
        R.playerId = null; R.word = null; R.resultData = null; R.submitted = false;
        R.localRound = 0; R.deadline = 0; R.frozenMs = null; R.paused = false; R.answer = '';
        try { if (R.rt) { R.rt.close(); R.rt = null; } } catch (e) { }
        R.connectedRoom = '';
        joinError(msg.reason === 'newroom'
          ? '🆕 새 방이 열렸어요! 칠판의 새 QR을 다시 찍어 주세요.'
          : '🚪 선생님이 방을 종료했어요!');
        render();
        toast(msg.reason === 'newroom'
          ? '선생님이 새 방을 열었어요! 새 QR을 찍어 주세요.'
          : '선생님이 방을 종료했어요!', 3000);
        break;
      case 'pause':
        // (state 의 paused 로도 동기화되지만 별도 메시지도 처리)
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
      // 라운드가 새로 시작됐는데 내 단어가 아직 없으면 한 번만 다시 달라고 요청 (메시지 유실 대비)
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
    R.word = { round: round, w: String(msg.w || ''), m: String(msg.m || '') };
    R.localRound = round;
    R.deadline = Date.now() + (+msg.leftMs || 0);
    R.frozenMs = null;
    R.submitted = false; R.submittedAuto = false;
    R.answer = ''; R.resultData = null; R.lastTickSec = -1; R.syncRound = round;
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
      answer: String(msg.answer || ''), alive: !!msg.alive
    };
    try { if (msg.correct) SFX.correct(); else SFX.wrong(); } catch (e) { }
    render();
  }

  /* ---------------------------------------------------------------- join */
  function joinError(msg) { var el = $('#joinErr'); if (el) el.textContent = msg || ''; }

  function switchRoom(code) {
    R.room = code;
    if (R.joined) return;
    joinError('');
    R.state = null;
    if (code.length === 4) connect(code);
    updateJoinInfo();
  }
  function updateJoinInfo() {
    var info = $('#joinInfo');
    if (!info) return;
    if (R.room.length !== 4) { info.textContent = '📱 칠판에 적힌 방 코드 4자리를 입력해 주세요!'; return; }
    var st = R.state;
    if (st && st.config) info.textContent = cfgText();
    else if (R.rt && R.rt.getStatus().state === 'ready') info.textContent = '🟢 방 ' + R.room + ' 연결됨! 이름을 입력하고 입장하세요!';
    else info.textContent = '🟡 방 ' + R.room + ' · 선생님 칠판에 연결 중...';
  }

  function onEnter() {
    if (R.joining) return;
    var room = RT.cleanRoom($('#roomInput').value);
    if (room.length !== 4) { joinError('방 코드 4자리를 입력해 주세요! (칠판 QR을 찍으면 자동으로 채워져요)'); $('#roomInput').focus(); return; }
    var name = ($('#nameInput').value || '').trim();
    if (!name) { joinError('이름이나 별명을 입력해 주세요!'); $('#nameInput').focus(); return; }
    joinError('');
    try { localStorage.setItem('chaeum_bee_name', name); } catch (e) { }
    if (R.room !== room || !R.rt || R.connectedRoom !== room) { R.room = room; connect(room); }
    R.name = name.replace(/\s+/g, ' ').slice(0, 10);
    R.playerId = 'p' + Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-3);
    R.rt.setPlayerId(R.playerId);
    R.joining = true; R.joined = false;
    R.word = null; R.resultData = null; R.submitted = false; R.answer = '';
    R.localRound = 0; R.deadline = 0; R.frozenMs = null; R.paused = false; R.spokenRound = 0;
    warmTTS();
    sendHello();
    render();
    clearTimeout(R.joinTimer);
    R.joinTimer = setTimeout(function () {
      if (R.joining && !R.joined) {
        R.joining = false;
        joinError('선생님 화면(칠판)과 연결이 안 돼요. 방 코드와 칠판이 켜져 있는지 확인해 주세요!');
        render();
      }
    }, 6000);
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
    for (var i = 0; i < tags.length; i++) tags[i].textContent = '📱 방 코드 ' + (R.room || '----');
  }
  function updateConnUI() {
    var st = R.rt ? R.rt.getStatus() : { state: 'connecting' };
    var cls = 'connecting', txt = '🟡 연결 중...';
    if (st.state === 'ready') { cls = 'ready'; txt = '🟢 연결됨'; }
    else if (st.state === 'local') { cls = 'local'; txt = '🟠 같은 기기 연결'; }
    else if (st.state === 'offline') { cls = 'offline'; txt = '🔴 연결 안 됨'; }
    var conns = document.querySelectorAll('.rm-conn');
    for (var i = 0; i < conns.length; i++) { conns[i].textContent = txt; conns[i].dataset.conn = cls; }
    if (R.view === 'join') updateJoinInfo();
  }

  function renderJoin() {
    var pill = $('#joinRoomPill');
    if (pill) pill.textContent = '📱 방 코드 ' + (R.room || '----');
    var inp = $('#roomInput');
    if (inp && document.activeElement !== inp && inp.value !== R.room) inp.value = R.room;
    updateJoinInfo();
    var btn = $('#enterBtn');
    if (btn) {
      btn.disabled = R.joining;
      btn.textContent = R.joining ? '🟡 들어가는 중...' : '🐝 방 입장!';
    }
  }

  function renderLobby() {
    var st = R.state, me = myPlayer();
    $('#lobbyName').textContent = (me && me.name) || R.name;
    var n = st && st.players ? st.players : [];
    var aliveN = n.filter(function (p) { return p.alive; }).length;
    $('#lobbySub').textContent = st ? ('방에 입장했어요! 🎉 (' + n.length + '/' + (CFG.maxPlayers || 25) + '명 참가 중)') : '방에 입장했어요! 🎉';
    var tb = $('#lobbyTeam');
    var td = teamOf(me);
    if (td) {
      tb.hidden = false;
      tb.style.background = td.bg;
      tb.innerHTML = td.emoji + ' <b>' + esc(td.name) + '</b>' + (st && st.teamCount ? ' · 생존 ' + aliveN + '명' : '');
    } else { tb.hidden = true; tb.innerHTML = ''; }
    $('#lobbyConfig').textContent = cfgText();
  }

  function renderPlay() {
    var st = R.state, me = myPlayer();
    if (!st || !me || !R.word) return;
    $('#playRound').textContent = 'ROUND ' + st.round;
    var pt = $('#playTeam');
    var td = teamOf(me);
    if (td) { pt.hidden = false; pt.style.background = td.bg; pt.textContent = td.emoji + ' ' + td.name; }
    else { pt.hidden = true; }
    $('#meaning').textContent = R.word.m || '';
    renderSlots();
    var locked = R.submitted || R.paused;
    var keys = document.querySelectorAll('#keyboard .key');
    for (var i = 0; i < keys.length; i++) keys[i].disabled = locked;
    $('#playPaused').hidden = !R.paused;
    var sb = $('#submitBtn'), cb = $('#clearBtn');
    cb.disabled = locked || !R.answer.length;
    sb.disabled = R.submitted || R.paused || !R.answer.length;
    sb.textContent = R.submitted ? '✓ 제출 완료!' : (R.paused ? '⏸️ 잠깐 멈춤' : '✔ 제출!');
    var note = $('#playNote');
    if (R.submitted) note.textContent = '제출 완료! 결과를 기다리는 중...';
    else if (R.paused) note.textContent = '⏸️ 선생님이 잠깐 멈췄어요. 곧 이어서!';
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
    var stamp = $('#resultStamp'), title = $('#resultTitle');
    stamp.className = 'result-stamp ' + (correct ? 'ok' : 'x');
    stamp.textContent = correct ? 'O' : 'X';
    title.className = 'result-title ' + (correct ? 'ok' : 'x');
    title.textContent = correct ? '정답! 생존!' : (timeout ? '시간 초과! 탈락...' : '아쉬워요! 탈락...');
    $('#resultWord').textContent = word || '';
    $('#resultWord').hidden = !word;
    $('#resultMeaning').textContent = meaning || '';
    $('#resultMeaning').hidden = !meaning;
    var your = $('#resultYour');
    if (correct) your.textContent = '✔ "' + word + '" 정확해요!';
    else if (answer) your.textContent = '내 답: ' + answer + ' → 정답은 "' + word + '"';
    else your.textContent = '답을 적지 못했어요 → 정답은 "' + word + '"';
    $('#resultHint').textContent = correct
      ? '✔ 다음 라운드를 기다려요! 🐝'
      : '❌ 다음 라운드를 구경해요. 최후의 1인을 기다려요!';
  }

  function renderWait() {
    var st = R.state, me = myPlayer();
    var alive = me ? !!me.alive : false;
    $('#waitName').textContent = (me && me.name) || R.name;
    $('#waitEmoji').textContent = alive ? '🐝' : '😵';
    $('#waitState').textContent = alive ? '생존!' : '탈락...';
    var tb = $('#waitTeam');
    var td = teamOf(me);
    if (td) { tb.hidden = false; tb.style.background = td.bg; tb.innerHTML = td.emoji + ' <b>' + esc(td.name) + '</b>'; }
    else { tb.hidden = true; tb.innerHTML = ''; }
    var title = $('#waitTitle'), sub = $('#waitSub');
    if (!st || !me) { title.textContent = '연결을 기다리는 중...'; sub.textContent = ''; return; }
    var aliveN = st.aliveCount || 0, total = st.totalCount || 0;
    if (st.phase === 'round') {
      if (alive) {
        if (me.hasWord) { title.textContent = '🐝 단어가 곧 나와요!'; sub.textContent = 'ROUND ' + st.round + ' · 생존자 ' + aliveN + '명'; }
        else { title.textContent = '이번 라운드는 잠시 구경!'; sub.textContent = '다음 라운드부터 참여해요 · 생존자 ' + aliveN + '명'; }
      } else {
        title.textContent = '❌ 탈락! 친구들을 구경해요';
        sub.textContent = 'ROUND ' + st.round + ' 진행 중 · 생존자 ' + aliveN + '/' + total + '명';
      }
    } else if (st.phase === 'reveal') {
      if (alive) { title.textContent = '⭕ 생존! 다음 라운드를 기다려요!'; sub.textContent = 'ROUND ' + st.round + ' 끝 · 생존자 ' + aliveN + '/' + total + '명'; }
      else { title.textContent = '❌ 탈락! 다음 라운드를 구경해요'; sub.textContent = 'ROUND ' + st.round + ' 끝 · 생존자 ' + aliveN + '/' + total + '명'; }
    } else {
      title.textContent = alive ? '생존!' : '탈락...'; sub.textContent = '';
    }
    $('#waitPause').hidden = !st.paused;
  }

  function renderWin() {
    var st = R.state, me = myPlayer();
    if (!st) return;
    var wins = st.winners || [];
    var iAm = wins.some(function (w) { return w.id === R.playerId; });
    var names = wins.map(function (w) { return w.name; }).join(', ');
    var title = $('#winTitle'), sub = $('#winSub');
    if (iAm) { title.textContent = st.coWin ? '🏆 공동 우승!' : '🏆 최후의 1인!'; sub.textContent = '축하해요, ' + ((me && me.name) || R.name) + '님!'; }
    else { title.textContent = st.coWin ? '🏆 공동 우승!' : '🏆 우승자 발표!'; sub.textContent = (names || '？') + (st.teamCount && wins.length && wins[0].team >= 0 ? ' (' + CORE.teamLabel(wins[0].team) + ')' : ''); }
    var ol = $('#winRank');
    ol.innerHTML = '';
    wins.forEach(function (w) {
      var li = document.createElement('li');
      var td = (w.team >= 0 && st.teamCount) ? CORE.teamDef(w.team) : null;
      li.innerHTML = '<span class="rk-crown">👑</span>' +
        (td ? '<span class="rk-dot" style="background:' + td.color + '"></span>' : '') +
        '<b>' + esc(w.name) + '</b><span style="color:var(--ink-soft);font-size:14px">정답 ' + (w.correctCount || 0) + '개</span>';
      ol.appendChild(li);
    });
    if (me && !iAm) {
      var li2 = document.createElement('li');
      li2.style.background = '#F4F2EA';
      li2.innerHTML = '내 결과 · <b>' + (me.alive ? '생존' : ('ROUND ' + (me.eliminatedRound || '?') + ' 탈락')) + '</b> · 정답 ' + (me.correctCount || 0) + '개';
      ol.appendChild(li2);
    }
  }

  function deriveView() {
    if (!R.joined) return 'join';
    var st = R.state;
    if (!st) return 'lobby';
    var me = myPlayer();
    if (!me) return 'lobby';
    if (st.phase === 'lobby') return 'lobby';
    if (st.phase === 'winner') return 'win';
    if (st.phase === 'reveal') return 'wait';
    if (st.phase === 'round') {
      if (R.resultData && R.resultData.round === st.round) return 'result';
      if (me.alive && me.hasWord && !me.answered) {
        return (R.word && R.word.round === st.round) ? 'play' : 'wait';
      }
      if (me.answered && me.result === 'O' && me.alive) return 'result';
      return 'wait';
    }
    return 'wait';
  }

  function render() {
    var view = deriveView();
    R.view = view;
    Object.keys(VIEWS).forEach(function (v) {
      var el = document.getElementById(VIEWS[v]);
      if (el) el.hidden = v !== view;
    });
    switch (view) {
      case 'join': renderJoin(); break;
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
    R.joined = false; R.joining = false; R.state = null; R.view = '';
    R.playerId = null; R.word = null; R.resultData = null; R.submitted = false; R.answer = '';
    R.localRound = 0; R.deadline = 0; R.frozenMs = null; R.paused = false; R.spokenRound = 0;
    joinError('');
    render();
    toast('🚪 방에서 나왔어요. 같은 이름으로 다시 들어오면 이어서 할 수 있어요!', 2600);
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
      if (v.length === 4 && v !== R.room) switchRoom(v);
      else if (v.length < 4 && !R.joined) { updateJoinInfo(); }
    });
    roomInput.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); var n = $('#nameInput'); if (n) n.focus(); }
    });
  }
  var nameInput = $('#nameInput');
  if (nameInput) {
    nameInput.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); onEnter(); }
    });
  }
  $('#enterBtn').addEventListener('click', onEnter);
  $('#ttsBtn').addEventListener('click', function () {
    warmTTS();
    if (R.word) speak(R.word.w);
  });
  $('#clearBtn').addEventListener('click', function () {
    if (R.view !== 'play' || R.submitted || R.paused) return;
    if (!R.answer.length) return;
    R.answer = '';
    try { SFX.keyBack(); } catch (e) { }
    renderSlots(); renderPlay();
  });
  $('#submitBtn').addEventListener('click', function () { doSubmit(false); });

  window.addEventListener('pagehide', function () {
    if (R.joined && R.rt) { try { R.rt.send({ type: 'bye', playerId: R.playerId }); } catch (e) { } }
  });

  /* ---------------------------------------------------------------- boot */
  function init() {
    drawBands();
    buildKeyboard();
    try {
      var savedName = localStorage.getItem('chaeum_bee_name') || '';
      if (savedName && nameInput) nameInput.value = savedName.slice(0, 10);
    } catch (e) { }
    if (R.room) {
      if (roomInput) roomInput.value = R.room;
      connect(R.room);
    }
    render();
    R.tickTimer = setInterval(tick, 100);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  window.__beePhone = R;   // QC·디버그용
})();
