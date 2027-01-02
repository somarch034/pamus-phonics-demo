/*!
 * 단어 퍼즐 조립 (Word Puzzle) · 학생 폰
 * ------------------------------------------------------------
 * - 방 코드 + 별명 입장 (QR 로 ?room=CODE 가 채워지면 코드 자동 입력)
 * - 뜻 힌트 + 빈칸 뚫린 단어 (a _ p _ e) 표시
 * - 알파벳 터치 입력 : [보기 타일] (정답 글자 + 오답 더미 셔플) / [A~Z 패드] 전환, 지우기 / 전체 지우기
 * - 빈칸을 다 채우면 자동으로 정답 확인 → 맞으면 속도 보너스 점수, 틀리면 다시 고치기
 * - 새로고침해도 sessionStorage 로 같은 방·같은 이름 자동 재입장
 * - sync_req 하트비트 + '다시 연결 중...' 배지
 * - 선생님이 방을 종료하면 room_closed → 종료 화면 + 세션 삭제
 * - 개인정보·DB 저장 0건 (sessionStorage 에 방 코드·임시 id·별명만)
 */
(function () {
  'use strict';

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };
  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function now() { return Date.now(); }

  var Icons = window.ChaeumPuzzleIcons;
  var Audio = window.ChaeumPuzzleAudio;
  var Net = window.PuzzleNet;
  var ALPHA = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');

  var HEARTBEAT_MS = 4000;
  var RECONNECT_BADGE_MS = 8000;
  var JOIN_TIMEOUT_MS = 13000;      /* 이 시간 동안 보드 소식이 없으면 '연결 중' 안내로 바꿈 (내보내지 않음) */
  var WHO_KEY = 'chaeum-puzzle-who-v1';   /* 같은 폰·같은 브라우저에서 같은 방으로 돌아오면 같은 슬롯으로 재입장 */

  function loadWho() {
    try { return JSON.parse(window.localStorage.getItem(WHO_KEY) || 'null'); } catch (e) { return null; }
  }
  function saveWho() {
    if (!S.roomCode || !S.playerId || !S.name) return;
    try { window.localStorage.setItem(WHO_KEY, JSON.stringify({ roomCode: S.roomCode, playerId: S.playerId, name: S.name })); } catch (e) { /* ignore */ }
  }
  function clearWho() {
    try { window.localStorage.removeItem(WHO_KEY); } catch (e) { /* ignore */ }
  }

  var S = {
    roomCode: null,
    playerId: null,
    name: '',
    net: null,
    inRoom: false,
    phase: 'join',
    joinedAt: 0,
    lastHostMsgAt: 0,
    everHeardHost: false,
    // 라운드
    roundId: null,
    round: null,
    phonics: false,    // 🐣 파닉스 청크 모드 — 1글자 대신 소리 덩어리 큰 타일을 순서대로 톡톡!
    chunks: [],        // 정답 소리 덩어리 배열 (예: ['ap','ple'])
    chunkTiles: [],    // 학생 타일 (정답 조각 + 방해 조각, 문자열)
    chunkPlaced: 0,    // 맞게 놓은 덩어리 수
    chunkUsed: {},     // tileIdx → true
    chunkSlotTile: [], // slotIdx → tileIdx
    blanks: [],        // 빈칸의 단어 인덱스 순서
    filled: {},        // pos → { ch, tileIdx }
    usedTiles: {},     // tileIdx → pos
    mode: 'tiles',
    awaiting: false,
    done: false,
    timeUp: false,
    deadlineLocal: 0,
    revealShownId: null,
    podiumShown: false,
    pendingClosed: null,
    timerHandle: null,
    hbHandle: null,
    badgeHandle: null,
    helloHandle: null,
    helloLeft: 0,
    helloTick: 0,
    badgeMode: '',
    okHideHandle: null,
    lastScore: 0
  };

  function show(el, on) { if (el) el.hidden = !on; }
  function subpanel(name) {
    ['subLobby', 'subPlay', 'subReveal', 'subPodium', 'subClosed'].forEach(function (id) {
      var el = $('#' + id);
      if (el) el.hidden = id !== name;
    });
  }
  function setJoinMsg(text, kind) {
    var el = $('#joinMsg');
    el.textContent = text || '';
    el.className = 'join-msg' + (kind ? ' is-' + kind : '');
  }

  /* ---------------- 배지 & 하트비트 ---------------- */
  function setBadge(mode, text, iconName) {
    var el = $('#reconnectBadge');
    if (!el) return;
    if (!mode) { el.hidden = true; el.className = 'reconnect-badge'; S.badgeMode = ''; return; }
    if (S.badgeMode === mode && el.getAttribute('data-text') === text) return;
    S.badgeMode = mode;
    el.className = 'reconnect-badge is-' + mode;
    el.setAttribute('data-text', text);
    el.innerHTML = (iconName && Icons ? Icons.svg(iconName, 16) : '') + '<span>' + esc(text) + '</span>';
    el.hidden = false;
  }
  function flashConnected() {
    clearTimeout(S.okHideHandle);
    setBadge('ok', '연결됨', 'check');
    S.okHideHandle = setTimeout(function () { if (S.badgeMode === 'ok') setBadge('', ''); }, 1600);
  }
  function markHeard() {
    var wasWaiting = !S.everHeardHost || (now() - S.lastHostMsgAt > RECONNECT_BADGE_MS);
    S.lastHostMsgAt = now();
    S.everHeardHost = true;
    stopHelloRetry();
    if (wasWaiting && S.badgeMode) flashConnected();
    else if (S.badgeMode === 'connecting') setBadge('', '');
  }
  /* hello 재전송: P2P 데이터 채널이 열리기 전에 보낸 hello 가 사라져도
     보드가 우리를 알 수 있게, 첫 응답을 받을 때까지 hello 를 다시 보냅니다.
     처음 18초는 0.6초마다, 그 뒤에는 3초에 한 번씩 계속 보내 영영 포기하지 않습니다. */
  function stopHelloRetry() {
    if (S.helloHandle) { clearInterval(S.helloHandle); S.helloHandle = null; }
  }
  function sendHello(resume) {
    if (!S.net || !S.inRoom) return;
    S.net.send({ type: 'hello', name: S.name, resume: !!resume });
  }
  function startHelloRetry(resume) {
    stopHelloRetry();
    S.helloLeft = 30;
    S.helloTick = 0;
    S.helloHandle = setInterval(function () {
      if (!S.net || !S.inRoom || S.everHeardHost) { stopHelloRetry(); return; }
      S.helloTick++;
      if (S.helloLeft > 0) S.helloLeft--;
      else if (S.helloTick % 5 !== 0) return;   /* 18초 후부터는 3초 간격 */
      sendHello(true);
    }, 600);
  }
  function startHeartbeat() {
    clearInterval(S.hbHandle);
    S.hbHandle = setInterval(function () {
      if (!S.net || !S.inRoom) return;
      S.net.send({ type: 'sync_req', roundId: S.roundId || null, phase: S.phase, name: S.name });
    }, HEARTBEAT_MS);
    clearInterval(S.badgeHandle);
    S.badgeHandle = setInterval(function () {
      if (!S.inRoom) { setBadge('', ''); return; }
      var since = now() - S.lastHostMsgAt;
      if (!S.everHeardHost) {
        if (since > 2500) {
          setBadge('connecting', '선생님 보드 연결 중...', 'wifiOff');
        }
        if (since > JOIN_TIMEOUT_MS) onJoinSlow();
      } else if (since > RECONNECT_BADGE_MS) {
        setBadge('reconnecting', '연결 복구 중...', 'wifiOff');
        if (since > RECONNECT_BADGE_MS + 3000) onJoinSlow();
      } else if (S.badgeMode === 'reconnecting' || S.badgeMode === 'connecting') {
        flashConnected();
      }
    }, 1000);
  }
  function stopHeartbeat() {
    clearInterval(S.hbHandle); S.hbHandle = null;
    clearInterval(S.badgeHandle); S.badgeHandle = null;
    clearTimeout(S.okHideHandle);
    setBadge('', '');
  }
  /* 연결이 늦어질 때: 내보내지 않고 다시 붙어 보기만 합니다(최대 6초에 한 번). */
  function onJoinSlow() {
    var t = now();
    if (S.lastReconnectTry && t - S.lastReconnectTry < 6000) return;
    S.lastReconnectTry = t;
    if (S.net && S.net.reconnectNow) {
      try {
        /* 보드 소식이 오래 끊긴 경우에는 낡은 연결을 강제로 끊고 새로 맺는다 */
        S.net.reconnectNow(S.everHeardHost && now() - S.lastHostMsgAt > RECONNECT_BADGE_MS + 3000);
      } catch (e) { /* ignore */ }
    }
    if (!S.everHeardHost) sendHello(true);
  }
  /* 화면 복귀·네트워크 복구: 끊겨 있으면 즉시 다시 붙어 봅니다. */
  function wakeUp() {
    if (!S.inRoom || !S.net) return;
    S.net.send({ type: 'sync_req', roundId: S.roundId || null, phase: S.phase, name: S.name });
    if (S.net.isConnected && !S.net.isConnected()) {
      if (S.net.reconnectNow) { try { S.net.reconnectNow(); } catch (e) { /* ignore */ } }
      if (!S.everHeardHost) sendHello(true);
    }
  }

  /* ---------------- 입장 / 재입장 ---------------- */
  function normalizeCode(s) { return String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8); }

  function joinRoom(code, name, existingId, isRejoin) {
    S.roomCode = code;
    S.name = name;
    S.playerId = existingId || Net.randomId(10);
    S.inRoom = true;
    S.phase = 'join';
    S.joinedAt = now();
    S.lastHostMsgAt = now();
    S.everHeardHost = false;
    S.lastTickSec = 0;
    S.roundId = null; S.revealShownId = null; S.podiumShown = false;
    S.pendingClosed = null;
    S.lastReconnectTry = 0;
    S.badgeMode = '';

    $('#meChip').hidden = false;
    $('#meChip').textContent = name;
    $('#lobbyMeName').textContent = name;
    show($('#panelJoin'), false);
    show($('#panelRoom'), true);
    subpanel('subLobby');
    $('#lobbyRoomCode').textContent = code;

    if (S.net) { try { S.net.close(); } catch (e) { /* ignore */ } }
    S.net = Net.join(code, S.playerId, {
      onMessage: onMessage,
      onTransport: function () { /* 전송 상태는 하트비트 배지로 판단 */ },
      /* P2P 데이터 채널이 열린 바로 그 순간 hello 를 다시 보냅니다 (실제 폰은 BroadcastChannel 이 닿지 않음) */
      onPeerOpen: function () { sendHello(true); }
    });
    sendHello(isRejoin);
    startHelloRetry(isRejoin);
    Net.saveSession({ roomCode: code, playerId: S.playerId, name: name });
    saveWho();
    startHeartbeat();
  }

  function onJoinClick() {
    var code = normalizeCode($('#inputRoom').value);
    var name = $('#inputName').value.trim().slice(0, 10);
    if (code.length < 3) { setJoinMsg('방 코드를 정확히 입력해 주세요. (예: ABCDE)', 'error'); return; }
    if (!name) { setJoinMsg('이름(별명)을 입력해 주세요.', 'error'); return; }
    setJoinMsg('');
    joinRoom(code, name, null, false);
  }

  function leaveRoom(keepSession) {
    stopHeartbeat();
    stopHelloRetry();
    clearInterval(S.timerHandle); S.timerHandle = null;
    if (S.net) { try { S.net.close(); } catch (e) { /* ignore */ } S.net = null; }
    S.inRoom = false;
    if (!keepSession) Net.clearSession();
  }

  function backToJoin(prefillCode, prefillName) {
    leaveRoom(false);
    S.roundId = null; S.round = null; S.phase = 'join';
    $('#meChip').hidden = true;
    show($('#panelRoom'), false);
    show($('#panelJoin'), true);
    $('#inputRoom').value = prefillCode || '';
    if (prefillName) $('#inputName').value = prefillName;
    setJoinMsg('');
  }

  /* ---------------- 메시지 ---------------- */
  function onMessage(msg) {
    if (!msg || !msg.type) return;
    markHeard();
    switch (msg.type) {
      case 'state': applyState(msg.state); break;
      case 'round_start': onRoundStart(msg); break;
      case 'tick': onTick(msg); break;
      case 'progress': onProgress(msg); break;
      case 'guess_result': onGuessResult(msg); break;
      case 'round_reveal': onReveal(msg); break;
      case 'podium': onPodium(msg); break;
      case 'lobby': onLobby(msg); break;
      case 'room_closed': onRoomClosed(msg); break;
      /* 보드가 '이 슬롯 아직 살아 있니?' 하고 물으면 즉시 답합니다 (끊긴 슬롯 정리를 위함) */
      case 'ping': if (S.net) S.net.send({ type: 'pong', ts: msg.ts || now() }); break;
    }
  }

  function applyState(st) {
    if (!st) return;
    S.phase = st.phase;
    if (st.players) updateScoreChip(st.players);
    if (st.phase === 'lobby') {
      S.roundId = null; S.round = null;
      clearInterval(S.timerHandle); S.timerHandle = null;
      renderLobby(st);
      subpanel('subLobby');
      return;
    }
    if (st.phase === 'playing' && st.round) {
      if (S.roundId === st.round.id) {
        renderProgress(st.round.completed);
        if (typeof st.remainingMs === 'number') { S.deadlineLocal = now() + st.remainingMs; renderTimer(); }
        updateScoreChip(st.players);
      } else {
        // 아직 이 라운드의 타일을 받지 못함 → 대기 화면 대신 힌트/빈칸 먼저 보여 주고 타일 요청
        renderPlayWaiting(st.round);
        subpanel('subPlay');
        if (S.net) S.net.send({ type: 'sync_req', roundId: null, phase: 'playing', needRound: true });
      }
      return;
    }
    if (st.phase === 'reveal' && st.reveal) {
      if (S.revealShownId !== st.reveal.roundId) onReveal(st.reveal);
      return;
    }
    if (st.phase === 'podium' && st.podium) {
      if (!S.podiumShown) onPodium(st.podium);
      return;
    }
  }

  function renderLobby(st) {
    $('#lobbyRoomCode').textContent = st.roomCode || S.roomCode;
    $('#lobbyMeName').textContent = S.name;
    var roster = $('#lobbyRoster');
    var list = st.players || [];
    if (!list.length) {
      roster.innerHTML = '<li class="mini-roster-empty">아직 아무도 없어요</li>';
    } else {
      roster.innerHTML = list.map(function (p) {
        return '<li class="mini-chip' + (p.id === S.playerId ? ' is-me' : '') + (p.connected ? '' : ' is-off') + '">' + esc(p.name) + '</li>';
      }).join('');
    }
    var waitSub = $('.wait-sub');
    if (waitSub) waitSub.textContent = '칠판 보드 선생님이 시작하기를 기다리는 중...';
  }

  /* ---------------- 라운드 시작 ---------------- */
  function onRoundStart(m) {
    if (!m || !m.roundId) return;
    if (S.roundId === m.roundId && S.round && !S.timeUp) return;   // 이미 받음
    S.roundId = m.roundId;
    S.round = m;
    S.phonics = !!m.phonics;
    S.chunks = S.phonics ? (m.chunks || []).slice() : [];
    S.chunkTiles = S.phonics ? (m.tiles || []).map(function (t) { return String(t).toLowerCase(); }) : [];
    S.chunkPlaced = 0; S.chunkUsed = {}; S.chunkSlotTile = [];
    S.blanks = [];
    for (var i = 0; i < m.pattern.length; i++) if (m.pattern[i] === '_') S.blanks.push(i);
    S.filled = {};
    S.usedTiles = {};
    S.awaiting = false;
    S.done = false;
    S.timeUp = false;
    S.lastScore = S.lastScore || 0;
    S.deadlineLocal = now() + (m.remainingMs || m.timeLimitMs || 15000);
    $('#subPlay').hidden = false;
    subpanel('subPlay');
    $('#stMsg').textContent = '';
    $('#stMsg').className = 'st-msg';
    show($('#stDone'), false);
    renderPlay();
    startLocalTimer();
    Audio.sfx('pop');
  }

  function renderPlayWaiting(rd) {
    S.round = S.round && S.round.id === rd.id ? S.round : { id: rd.id, index: rd.index, total: rd.total, hint: rd.hint, pattern: rd.pattern, hiddenIdx: rd.hiddenIdx, tiles: [], timeLimitMs: 15000, remainingMs: rd.remainingMs || 0 };
    S.phonics = !!rd.phonics;
    S.chunks = S.phonics ? (rd.chunks || []).slice() : [];
    S.chunkTiles = []; S.chunkPlaced = 0; S.chunkUsed = {}; S.chunkSlotTile = [];
    S.blanks = [];
    if (!S.phonics) for (var i = 0; i < rd.pattern.length; i++) if (rd.pattern[i] === '_') S.blanks.push(i);
    S.filled = {}; S.usedTiles = {}; S.awaiting = false; S.done = false; S.timeUp = false;
    renderPlay();
    $('#stMsg').textContent = S.phonics ? '소리 덩어리 타일을 준비하고 있어요...' : '타일을 준비하고 있어요...';
    $('#stMsg').className = 'st-msg';
  }

  function startLocalTimer() {
    clearInterval(S.timerHandle);
    S.timerHandle = setInterval(function () {
      if (!S.round) return;
      renderTimer();
      var left = S.deadlineLocal - now();
      if (left <= 0 && !S.timeUp) {
        S.timeUp = true;
        renderTimer();
        if (!S.done) {
          $('#stMsg').textContent = '시간이 다 됐어요! 정답은 곧 공개돼요';
          $('#stMsg').className = 'st-msg is-warn';
          setInputEnabled(false);
        }
        clearInterval(S.timerHandle); S.timerHandle = null;
      }
    }, 100);
  }

  function renderTimer() {
    var left = Math.max(0, S.deadlineLocal - now());
    var sec = Math.ceil(left / 1000);
    $('#stTimer').textContent = String(sec);
    $('#stTimerPill').classList.toggle('is-low', sec <= 3);
    var limit = (S.round && S.round.timeLimitMs) || 15000;
    var ratio = Math.max(0, Math.min(1, left / limit));
    var bar = $('#stTimerBar');
    if (bar) bar.style.width = (ratio * 100).toFixed(1) + '%';
  }

  function onTick(msg) {
    if (msg.roundId !== S.roundId) return;
    if (S.done) return;
    S.deadlineLocal = now() + msg.remainingMs;
    renderTimer();
    if (msg.remainingMs <= 3000 && msg.remainingMs > 0 && S.lastTickSec !== Math.ceil(msg.remainingMs / 1000)) {
      S.lastTickSec = Math.ceil(msg.remainingMs / 1000);
      Audio.sfx('tick');
    }
  }

  function onProgress(msg) {
    if (msg.roundId !== S.roundId) return;
    renderProgress(msg.completed);
  }

  function updateScoreChip(players) {
    if (!players) return;
    for (var i = 0; i < players.length; i++) {
      if (players[i].id === S.playerId) {
        S.lastScore = players[i].score;
        var chip = $('#stScoreChip');
        chip.hidden = false;
        chip.textContent = '내 점수 ' + players[i].score + '점';
        return;
      }
    }
  }

  /* ---------------- 퍼즐 UI ---------------- */
  function renderPlay() {
    var r = S.round;
    if (!r) return;
    var ph = !!S.phonics;
    var ic = $('#stInputCard'); if (ic) ic.classList.toggle('is-phonics', ph);
    var tg = $('#tileGrid'); if (tg) tg.classList.toggle('is-chunk', ph);
    var guide = $('#stPhonicsGuide'); if (guide) guide.hidden = !ph;
    var pat = $('#stPattern'); if (pat) pat.classList.toggle('is-phonics', ph);
    $('#stRoundBadge').innerHTML = Icons.svg('puzzle', 20) + '라운드 ' + r.index + ' / ' + r.total + (ph ? ' · 🐣 청크' : '');
    $('#stHint').textContent = r.hint;
    var chip = $('#stScoreChip');
    chip.hidden = false;
    chip.textContent = '내 점수 ' + (S.lastScore || 0) + '점';
    renderBlankCells();
    renderTiles();
    renderAlphaPad();
    renderMode();
    renderProgress(r.completed || []);
    renderTimer();
    setInputEnabled(!S.done && !S.timeUp);
  }

  /* 🐣 파닉스 청크 칸 — 맞게 놓은 덩어리만 앞부터 차례대로 보여 줌 */
  function renderChunkSlots() {
    var el = $('#stPattern');
    var html = '';
    for (var i = 0; i < S.chunks.length; i++) {
      var on = i < S.chunkPlaced;
      var cls = 'pz-cell chunk-slot is-blank' + (on ? ' is-filled' : '');
      if (!on && !S.done && !S.timeUp && !S.awaiting && i === S.chunkPlaced) cls += ' is-active';
      html += '<button type="button" class="' + cls + '" data-chunk-slot="' + i + '" aria-label="소리 덩어리 칸 ' + (i + 1) + '">' + (on ? esc(S.chunks[i]) : '?') + '</button>';
    }
    el.innerHTML = html;
  }

  function renderBlankCells() {
    if (S.phonics) { renderChunkSlots(); return; }
    var r = S.round;
    var el = $('#stPattern');
    var html = '';
    var blankPos = 0;
    for (var i = 0; i < r.pattern.length; i++) {
      var ch = r.pattern[i];
      if (ch === '_') {
        var f = S.filled[blankPos];
        var cls = 'pz-cell is-blank' + (f ? ' is-filled' : '');
        if (!f && !S.done && !S.timeUp && nextEmptyPos() === blankPos) cls += ' is-active';
        html += '<button type="button" class="' + cls + '" data-blank="' + blankPos + '" aria-label="빈칸 ' + (blankPos + 1) + '">' + (f ? esc(f.ch) : '_') + '</button>';
        blankPos++;
      } else {
        html += '<span class="pz-cell is-given">' + esc(ch) + '</span>';
      }
    }
    el.innerHTML = html;
  }

  function nextEmptyPos() {
    for (var p = 0; p < S.blanks.length; p++) if (!S.filled[p]) return p;
    return -1;
  }

  function renderTiles() {
    var r = S.round;
    var grid = $('#tileGrid');
    if (S.phonics) {
      var ct = S.chunkTiles || [];
      if (!ct.length) { grid.innerHTML = '<div class="tiles-wait">타일 준비 중...</div>'; return; }
      grid.innerHTML = ct.map(function (ch, ti) {
        var used = !!S.chunkUsed[ti];
        return '<button type="button" class="chunk-tile' + (used ? ' is-used' : '') + '" data-chunk-ti="' + ti + '"' + (used ? ' disabled' : '') + ' aria-label="소리 덩어리 ' + esc(ch) + '">' + esc(ch) + '</button>';
      }).join('');
      return;
    }
    var tiles = r.tiles || [];
    if (!tiles.length) { grid.innerHTML = '<div class="tiles-wait">타일 준비 중...</div>'; return; }
    grid.innerHTML = tiles.map(function (ch, ti) {
      var used = S.usedTiles[ti] != null;
      return '<button type="button" class="letter-tile' + (used ? ' is-used' : '') + '" data-ti="' + ti + '"' + (used ? ' disabled' : '') + ' aria-label="알파벳 ' + esc(ch) + '">' + esc(ch) + '</button>';
    }).join('');
  }

  function renderAlphaPad() {
    var pad = $('#alphaPad');
    if (pad.childNodes.length === ALPHA.length) return;
    pad.innerHTML = ALPHA.map(function (ch) {
      return '<button type="button" class="alpha-key" data-ch="' + ch + '" aria-label="알파벳 ' + ch + '">' + ch + '</button>';
    }).join('');
  }

  function renderMode() {
    var isTiles = S.mode === 'tiles';
    $('#modeTiles').classList.toggle('is-active', isTiles);
    $('#modePad').classList.toggle('is-active', !isTiles);
    $('#modeTiles').setAttribute('aria-selected', isTiles ? 'true' : 'false');
    $('#modePad').setAttribute('aria-selected', isTiles ? 'false' : 'true');
    show($('#tileGrid'), S.phonics ? true : isTiles);
    show($('#alphaPad'), S.phonics ? false : !isTiles);
  }

  function setInputEnabled(on) {
    var tiles = $$('#tileGrid .letter-tile');
    tiles.forEach(function (b) {
      var ti = parseInt(b.getAttribute('data-ti'), 10);
      b.disabled = !on || S.usedTiles[ti] != null;
      b.classList.toggle('is-used', S.usedTiles[ti] != null);
    });
    $$('#tileGrid .chunk-tile').forEach(function (b) {
      var ci = parseInt(b.getAttribute('data-chunk-ti'), 10);
      var used = !!S.chunkUsed[ci];
      b.disabled = !on || used;
      b.classList.toggle('is-used', used);
    });
    $$('#alphaPad .alpha-key').forEach(function (b) { b.disabled = !on; });
    $('#btnBack').disabled = !on;
    $('#btnClear').disabled = !on;
    $('#modeTiles').disabled = false;
    $('#modePad').disabled = false;
    var pattern = $('#stPattern');
    if (pattern) pattern.classList.toggle('is-locked', !on);
  }

  function renderProgress(completed) {
    var el = $('#stProgress');
    if (!completed || !completed.length) { el.hidden = true; el.innerHTML = ''; return; }
    el.hidden = false;
    el.innerHTML = completed.slice().sort(function (a, b) { return a.rank - b.rank; }).map(function (c) {
      return '<span class="finish-chip rank-' + c.rank + '">' + Icons.svg(c.rank === 1 ? 'medal' : 'star', 18) + '<b>' + c.rank + '등</b> ' + esc(c.name) + ' <em>+' + c.points + '</em></span>';
    }).join('');
  }

  /* ---------------- 입력 ---------------- */
  function placeLetter(ch, tileIdx) {
    if (S.phonics) return;
    if (S.done || S.timeUp || S.awaiting) return;
    var pos = nextEmptyPos();
    if (pos < 0) return;
    S.filled[pos] = { ch: ch, tileIdx: tileIdx == null ? null : tileIdx };
    if (tileIdx != null) S.usedTiles[tileIdx] = pos;
    Audio.sfx('tap');
    var msg = $('#stMsg');
    if (msg.className.indexOf('is-wrong') >= 0) { msg.textContent = ''; msg.className = 'st-msg'; }
    renderBlankCells();
    updateTilesState();
    if (nextEmptyPos() < 0) submitGuess();
  }

  function updateChunkTilesState() {
    $$('#tileGrid .chunk-tile').forEach(function (b) {
      var ci = parseInt(b.getAttribute('data-chunk-ti'), 10);
      var used = !!S.chunkUsed[ci];
      b.classList.toggle('is-used', used);
      b.disabled = used || S.done || S.timeUp || S.awaiting;
    });
  }

  /* 🐣 파닉스 청크 타일 톡! — 순서대로 맞는 조각만 쏙, 틀린 조각은 흔들림 + 다시 시도 */
  function onChunkTile(ti) {
    if (!S.phonics || S.done || S.timeUp || S.awaiting || isNaN(ti)) return;
    if (S.chunkPlaced >= S.chunks.length || S.chunkUsed[ti]) return;
    var tile = S.chunkTiles[ti];
    if (tile == null) return;
    var tileEl = document.querySelector('#tileGrid .chunk-tile[data-chunk-ti="' + ti + '"]');
    var want = S.chunks[S.chunkPlaced];
    var msg = $('#stMsg');
    if (String(tile).toLowerCase() === String(want).toLowerCase()) {
      var idx = S.chunkPlaced;
      S.chunkUsed[ti] = true; S.chunkSlotTile[idx] = ti; S.chunkPlaced++;
      if (msg) { msg.textContent = ''; msg.className = 'st-msg'; }
      Audio.sfx('tap');
      renderChunkSlots();
      updateChunkTilesState();
      if (S.chunkPlaced >= S.chunks.length) {
        Audio.sfx('pop');
        submitGuess(S.chunks.join(''));
      }
    } else {
      if (tileEl) {
        tileEl.classList.remove('is-wrong'); void tileEl.offsetWidth; tileEl.classList.add('is-wrong');
        setTimeout(function () { tileEl.classList.remove('is-wrong'); }, 520);
      }
      Audio.sfx('wrong');
      var pat = $('#stPattern');
      if (pat) { pat.classList.remove('is-shake'); void pat.offsetWidth; pat.classList.add('is-shake'); }
      if (msg) { msg.textContent = '❌ 다시! 순서대로 톡톡!'; msg.className = 'st-msg is-wrong'; }
    }
  }

  function undoChunksFrom(slot) {
    if (!S.phonics || S.done || S.timeUp || S.awaiting) return;
    if (slot < 0 || slot >= S.chunkPlaced) return;
    for (var i = S.chunkPlaced - 1; i >= slot; i--) {
      var ti = S.chunkSlotTile[i];
      if (ti != null) delete S.chunkUsed[ti];
      delete S.chunkSlotTile[i];
    }
    S.chunkPlaced = slot;
    Audio.sfx('pop');
    var msg = $('#stMsg'); if (msg) { msg.textContent = ''; msg.className = 'st-msg'; }
    renderChunkSlots();
    updateChunkTilesState();
  }

  function updateTilesState() {
    $$('#tileGrid .letter-tile').forEach(function (b) {
      var ti = parseInt(b.getAttribute('data-ti'), 10);
      var used = S.usedTiles[ti] != null;
      b.classList.toggle('is-used', used);
      b.disabled = used || S.done || S.timeUp || S.awaiting;
    });
  }

  function backspace() {
    if (S.done || S.timeUp || S.awaiting) return;
    if (S.phonics) { undoChunksFrom(S.chunkPlaced - 1); return; }
    var last = -1;
    for (var p = 0; p < S.blanks.length; p++) if (S.filled[p]) last = p;
    if (last < 0) return;
    var f = S.filled[last];
    if (f.tileIdx != null) delete S.usedTiles[f.tileIdx];
    delete S.filled[last];
    Audio.sfx('pop');
    renderBlankCells();
    updateTilesState();
  }

  function clearAll() {
    if (S.done || S.timeUp || S.awaiting) return;
    if (S.phonics) { undoChunksFrom(0); return; }
    if (!Object.keys(S.filled).length) return;
    S.filled = {};
    S.usedTiles = {};
    Audio.sfx('pop');
    renderBlankCells();
    updateTilesState();
    $('#stMsg').textContent = '';
    $('#stMsg').className = 'st-msg';
  }

  function assembleWord() {
    var r = S.round;
    if (S.phonics) return (S.chunks || []).join('');
    var chars = r.pattern.slice();
    var blankPos = 0;
    for (var i = 0; i < chars.length; i++) {
      if (chars[i] === '_') {
        var f = S.filled[blankPos];
        chars[i] = f ? f.ch : '_';
        blankPos++;
      }
    }
    return chars.join('');
  }

  function submitGuess(wordOverride) {
    if (S.awaiting || S.done) return;
    var word = (typeof wordOverride === 'string') ? wordOverride : assembleWord();
    S.awaiting = true;
    setInputEnabled(false);
    $('#stMsg').textContent = '확인 중...';
    $('#stMsg').className = 'st-msg';
    if (S.net) S.net.send({ type: 'guess', roundId: S.roundId, word: word });
  }

  function onGuessResult(msg) {
    if (msg.roundId && S.roundId && msg.roundId !== S.roundId) return;
    S.awaiting = false;
    var msgEl = $('#stMsg');
    if (msg.correct) {
      S.done = true;
      setInputEnabled(false);
      Audio.sfx('complete');
      var done = $('#stDone');
      done.hidden = false;
      $('#stDoneTitle').textContent = '정답! ' + msg.rank + '등 · +' + msg.points + '점';
      var b = msg.breakdown || {};
      $('#stDoneSub').textContent = '기본 ' + b.base + ' + 속도 ' + (b.speed || 0) + (b.rankBonus ? ' + 순위 ' + b.rankBonus : '') + ' · 다른 친구들을 기다리는 중...';
      S.lastScore = msg.totalScore != null ? msg.totalScore : S.lastScore;
      var chip = $('#stScoreChip');
      chip.hidden = false; chip.textContent = '내 점수 ' + S.lastScore + '점';
      msgEl.textContent = '';
      msgEl.className = 'st-msg';
      var card = $('.hint-card');
      if (card) { card.classList.remove('is-correct'); void card.offsetWidth; card.classList.add('is-correct'); }
    } else {
      Audio.sfx('wrong');
      msgEl.textContent = msg.already ? '이미 완성했어요!' : (S.phonics ? '❌ 다시! 순서대로 톡톡!' : '아직 아니에요! 지우기(←)로 고쳐 보세요');
      msgEl.className = 'st-msg is-wrong';
      if (S.phonics) {
        S.chunkPlaced = 0; S.chunkUsed = {}; S.chunkSlotTile = [];
        renderChunkSlots();
      }
      var pat = $('#stPattern');
      if (pat) { pat.classList.remove('is-shake'); void pat.offsetWidth; pat.classList.add('is-shake'); }
      setInputEnabled(!S.timeUp);
    }
  }

  /* ---------------- 공개 / 결과 / 종료 ---------------- */
  function onReveal(rv) {
    if (!rv) return;
    S.revealShownId = rv.roundId;
    clearInterval(S.timerHandle); S.timerHandle = null;
    setInputEnabled(false);
    $('#pRevealWord').textContent = rv.word;
    var m = $('#pRevealMeaning');
    m.hidden = false;
    m.textContent = '뜻 · ' + rv.hint;
    var fast = $('#pRevealFastest');
    fast.hidden = false;
    if (rv.completed && rv.completed.length) {
      var first = rv.completed[0];
      fast.classList.remove('is-none');
      fast.innerHTML = '<span class="medal-ico">' + Icons.svg('medal', 34) + '</span><div><b>' + esc(first.name) + '</b> · 1등 완성! <em>' + (first.timeMs / 1000).toFixed(2) + '초</em></div>';
    } else {
      fast.classList.add('is-none');
      fast.innerHTML = '<span class="medal-ico">' + Icons.svg('timer', 30) + '</span><div>아무도 완성하지 못했어요</div>';
    }
    var mine = rv.completed ? rv.completed.filter(function (c) { return c.playerId === S.playerId; })[0] : null;
    var mineEl = $('#pRevealMine');
    if (mine) {
      mineEl.textContent = '내 결과 · ' + mine.rank + '등 완성! +' + mine.points + '점';
      mineEl.className = 'my-result is-good';
    } else {
      mineEl.textContent = '내 결과 · 이번 단어는 아쉬웠어요. 다음엔 꼭!';
      mineEl.className = 'my-result';
    }
    var list = $('#pRevealList');
    if (rv.completed && rv.completed.length) {
      list.innerHTML = rv.completed.slice().sort(function (a, b) { return a.rank - b.rank; }).map(function (c) {
        return '<li class="reveal-point-item' + (c.playerId === S.playerId ? ' is-me' : '') + '"><span class="rp-rank">' + c.rank + '등</span><b>' + esc(c.name) + '</b><span class="rp-pts">+' + c.points + '점</span></li>';
      }).join('');
    } else {
      list.innerHTML = '<li class="reveal-point-item is-none">정답은 <b>' + esc(rv.word) + '</b> (' + esc(rv.hint) + ')</li>';
    }
    subpanel('subReveal');
    Audio.sfx(mine ? 'complete' : 'pop');
  }

  function onPodium(pd) {
    if (!pd) return;
    S.podiumShown = true;
    clearInterval(S.timerHandle); S.timerHandle = null;
    var list = pd.players || [];
    var myIdx = -1;
    for (var i = 0; i < list.length; i++) if (list[i].id === S.playerId) { myIdx = i; break; }
    var mineEl = $('#pPodiumMine');
    if (myIdx >= 0) {
      mineEl.textContent = '내 순위 · ' + (myIdx + 1) + '위 · ' + list[myIdx].score + '점';
      mineEl.className = 'my-result' + (myIdx === 0 ? ' is-good' : '');
    } else {
      mineEl.textContent = '최종 순위';
      mineEl.className = 'my-result';
    }
    var medalFor = ['medal', 'medalSilver', 'medalBronze'];
    $('#pPodiumList').innerHTML = list.map(function (p, idx) {
      var ico = idx < 3 ? Icons.svg(medalFor[idx], 26) : '<span class="rank-num">' + (idx + 1) + '</span>';
      return '<li class="result-item' + (p.id === S.playerId ? ' is-me' : '') + (idx < 3 ? ' top-' + (idx + 1) : '') + '">' +
        '<span class="res-ico">' + ico + '</span><span class="nm">' + esc(p.name) + '</span><span class="pts">' + p.score + '점</span></li>';
    }).join('');
    subpanel('subPodium');
    Audio.sfx('award');
  }

  function onLobby(msg) {
    S.roundId = null; S.round = null; S.revealShownId = null; S.podiumShown = false;
    clearInterval(S.timerHandle); S.timerHandle = null;
    $('#pRevealWord').textContent = '-';
    subpanel('subLobby');
  }

  function onRoomClosed(msg) {
    var reason = msg && msg.reason;
    var newCode = msg && msg.newRoomCode;
    clearInterval(S.timerHandle); S.timerHandle = null;
    stopHeartbeat();
    stopHelloRetry();
    if (S.net) { try { S.net.close(); } catch (e) { /* ignore */ } S.net = null; }
    S.inRoom = false;
    Net.clearSession();
    clearWho();                 /* 방이 문을 닫았으니 이 방의 재입장 기록도 정리 */
    S.pendingClosed = { reason: reason, newCode: newCode };
    $('#closedTitle').textContent = reason === 'new_room' ? '새 방이 열렸어요!' : '선생님이 방을 종료했어요';
    $('#closedText').textContent = reason === 'new_room'
      ? ('선생님이 새 방을 만들었어요. 새 방 코드는 ' + (newCode || '새 코드') + ' 예요. 아래 버튼을 눌러 입장해 주세요!')
      : '방이 정리됐어요. 선생님이 알려 준 새 방 코드로 다시 입장해 주세요.';
    var btn = $('#btnClosedAction');
    btn.innerHTML = reason === 'new_room' ? Icons.svg('door', 20) + '새 방 입장' : Icons.svg('back', 20) + '처음으로';
    subpanel('subClosed');
  }

  function onClosedAction() {
    var info = S.pendingClosed || {};
    var name = S.name;
    if (info.reason === 'new_room' && info.newCode) {
      backToJoin(info.newCode, name);
    } else {
      backToJoin('', '');
    }
  }

  /* ---------------- 초기화 ---------------- */
  function bind() {
    $('#btnJoin').addEventListener('click', onJoinClick);
    $('#inputName').addEventListener('keydown', function (ev) { if (ev.key === 'Enter') onJoinClick(); });
    $('#inputRoom').addEventListener('keydown', function (ev) { if (ev.key === 'Enter') $('#inputName').focus(); });
    $('#inputRoom').addEventListener('input', function () { this.value = normalizeCode(this.value); });

    $('#tileGrid').addEventListener('click', function (ev) {
      var cb = ev.target.closest ? ev.target.closest('.chunk-tile') : null;
      if (cb) { if (!cb.disabled) onChunkTile(parseInt(cb.getAttribute('data-chunk-ti'), 10)); return; }
      var b = ev.target.closest ? ev.target.closest('.letter-tile') : null;
      if (!b || b.disabled) return;
      var ti = parseInt(b.getAttribute('data-ti'), 10);
      var ch = b.textContent.charAt(0).toLowerCase();
      placeLetter(ch, ti);
    });
    $('#alphaPad').addEventListener('click', function (ev) {
      var b = ev.target.closest ? ev.target.closest('.alpha-key') : null;
      if (!b || b.disabled) return;
      placeLetter(b.getAttribute('data-ch').toLowerCase(), null);
    });
    $('#stPattern').addEventListener('click', function (ev) {
      var cs = ev.target.closest ? ev.target.closest('.chunk-slot') : null;
      if (cs) { undoChunksFrom(parseInt(cs.getAttribute('data-chunk-slot'), 10)); return; }
      var b = ev.target.closest ? ev.target.closest('.pz-cell.is-blank') : null;
      if (!b) return;
      if (S.phonics) return;
      // 채워진 칸을 누르면 그 칸부터 뒤쪽을 지워 다시 채울 수 있게
      if (S.done || S.timeUp || S.awaiting) return;
      var pos = parseInt(b.getAttribute('data-blank'), 10);
      if (isNaN(pos) || !S.filled[pos]) return;
      for (var p = S.blanks.length - 1; p >= pos; p--) {
        if (S.filled[p]) {
          var f = S.filled[p];
          if (f.tileIdx != null) delete S.usedTiles[f.tileIdx];
          delete S.filled[p];
        }
      }
      Audio.sfx('pop');
      renderBlankCells();
      updateTilesState();
    });
    $('#btnBack').addEventListener('click', backspace);
    $('#btnClear').addEventListener('click', clearAll);
    $('#modeTiles').addEventListener('click', function () { S.mode = 'tiles'; renderMode(); setInputEnabled(!S.done && !S.timeUp && !S.awaiting); });
    $('#modePad').addEventListener('click', function () { S.mode = 'pad'; renderMode(); setInputEnabled(!S.done && !S.timeUp && !S.awaiting); });
    $('#btnClosedAction').addEventListener('click', onClosedAction);

    document.addEventListener('keydown', function (ev) {
      if ($('#panelRoom').hidden || $('#subPlay').hidden) return;
      if (ev.key === 'Backspace') { ev.preventDefault(); backspace(); }
      else if (!S.phonics && /^[a-zA-Z]$/.test(ev.key) && !ev.ctrlKey && !ev.metaKey && !ev.altKey) {
        if (S.mode === 'pad') { ev.preventDefault(); placeLetter(ev.key.toLowerCase(), null); }
      }
    });

    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) wakeUp();
    });
    window.addEventListener('pageshow', function () { wakeUp(); });
    window.addEventListener('online', function () { wakeUp(); });
    window.addEventListener('focus', function () { if (S.inRoom && now() - S.lastHostMsgAt > RECONNECT_BADGE_MS) wakeUp(); });
    window.addEventListener('pagehide', function () {
      // 세션은 유지(새로고침·탭 복귀 대비). 방 종료는 선생님 몫.
    });
  }

  function init() {
    bind();
    if (Icons) Icons.mount();
    var params = new URLSearchParams(window.location.search);
    var queryRoom = normalizeCode(params.get('room') || '');
    if (queryRoom) $('#inputRoom').value = queryRoom;
    if (params.get('phonics') === '1') {
      var sub = $('.join-sub');
      if (sub) sub.innerHTML = '🐣 소리 덩어리 큰 타일을<br>순서대로 톡톡 눌러 단어를 완성해 보세요!';
    }
    var session = Net.loadSession();
    if (session && session.roomCode && session.name) {
      if (!queryRoom || queryRoom === session.roomCode) {
        // 새로고침 자동 재입장(같은 탭 · 같은 playerId)
        $('#inputRoom').value = session.roomCode;
        $('#inputName').value = session.name;
        joinRoom(session.roomCode, session.name, session.playerId, true);
        return;
      }
    }
    /* QR을 다시 찍거나 뒤로가기·새 탭으로 돌아온 경우:
       이 폰이 같은 방에 들어왔던 기록(localStorage)이 있으면 같은 playerId·별명으로 바로 재입장 →
       기존 슬롯(점수·라운드)을 그대로 이어받습니다. */
    var who = loadWho();
    if (queryRoom && who && who.roomCode === queryRoom && who.playerId && who.name) {
      $('#inputRoom').value = queryRoom;
      $('#inputName').value = who.name;
      joinRoom(queryRoom, who.name, who.playerId, true);
      return;
    }
    if (who && who.name) $('#inputName').value = who.name;   /* 다른 방 코드여도 마지막 별명은 미리 채워 주기 */
    if (queryRoom) $('#inputName').focus();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  window.ChaeumPuzzleStudent = {
    state: function () { return S; },
    onChunkTile: onChunkTile
  };
})();
