/*!
 * Catch Catch! (스피드 퀴즈) · 학생 폰 (student)
 * ------------------------------------------------------------
 * - 방 코드 + 이름(별명)으로 입장 → 칠판 보드(host)에 연결
 * - 라운드가 시작되면 큰 파스텔 단어 카드 2×2 (4장) 표시
 *     · 오답 터치 → 그 카드는 빨간 표시 + 1.5초 동안 전체 잠금 + 살짝 흔들림 (연타 방지)
 *     · 정답 터치 → 즉시 속도 보너스 점수 + 피드백 (빠를수록 높은 점수)
 * - 자동 재연결 · 새로고침 자동 재입장 (sessionStorage, sync_req 하트비트, "다시 연결 중..." 배지)
 * - 선생님이 방을 닫으면(room_closed) 즉시 종료 화면 + 세션 삭제
 * - 개인정보·DB 저장 0건 (sessionStorage 의 임시 id·세션뿐)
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

  var Icons = window.ListenIcons;
  var Snd = window.ListenAudio;
  var Net = window.ListenNet;

  var SESSION_KEY = 'chaeum-listen-session';
  var CLIENT_KEY = 'chaeum-listen-client';
  var LOCK_MS = 1500;

  var me = { id: '', name: '', roomCode: '' };
  var net = null;
  var joined = false;
  var joinTimer = null;
  var closedFlag = false;

  var ST = null;            // 마지막으로 받은 board state
  var tick = null;          // { phase, leftMs, totalMs, no, at }
  var lastRoundNo = 0;
  var cardsKey = '';
  var answered = false;     // 이번 라운드 정답 처리됨
  var myAnswer = null;      // { word, timeSec, pts, first }
  var wrongWords = {};      // word → 1 (이번 라운드 오답 처리된 카드)
  var lockUntil = 0;        // 전체 잠금 종료 시각
  var pendingWord = null;   // 응답 대기 중인 카드
  var pendingUntil = 0;
  var uiTimer = null;
  var lastSubKey = '';
  var lastTickAt = 0;

  /* ---------------- 유틸 ---------------- */
  function cleanCode(v) {
    return String(v == null ? '' : v).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
  }

  function getClientId() {
    try {
      var v = sessionStorage.getItem(CLIENT_KEY);
      if (!v) { v = 's' + Net.randomId(9); sessionStorage.setItem(CLIENT_KEY, v); }
      return v;
    } catch (e) {
      return 's' + Net.randomId(9);
    }
  }

  function loadSession() {
    try {
      var raw = sessionStorage.getItem(SESSION_KEY);
      if (!raw) return null;
      var s = JSON.parse(raw);
      if (!s || !s.room || !s.name) return null;
      return s;
    } catch (e) { return null; }
  }
  function saveSession() {
    try { sessionStorage.setItem(SESSION_KEY, JSON.stringify({ room: me.roomCode, name: me.name, id: me.id })); } catch (e) { /* ignore */ }
  }
  function clearSession() {
    try { sessionStorage.removeItem(SESSION_KEY); } catch (e) { /* ignore */ }
  }

  function setJoinMsg(text, ok) {
    var el = $('#joinMsg');
    el.textContent = text || '';
    el.classList.toggle('is-ok', !!ok);
  }

  function showReconnectBadge(on) {
    var el = $('#reconnectBadge');
    if (el) el.hidden = !on;
  }

  function shakeEl(el) {
    if (!el) return;
    el.classList.remove('shake');
    void el.offsetWidth;
    el.classList.add('shake');
  }

  /* ---------------- 입장 / 퇴장 ---------------- */
  function sendJoin() {
    if (net) net.send({ t: 'join', name: me.name });
  }

  function doJoin() {
    if (net) return;
    var code = cleanCode($('#inputRoom').value);
    var name = String($('#inputName').value || '').replace(/\s+/g, ' ').trim().slice(0, 10);
    $('#inputRoom').value = code;
    if (code.length < 4) { setJoinMsg('방 코드를 확인해 주세요. (예: ABCDE)'); $('#inputRoom').focus(); return; }
    if (!name) { setJoinMsg('이름(별명)을 적어 주세요.'); $('#inputName').focus(); return; }
    setJoinMsg('');
    me.name = name;
    me.roomCode = code;
    joined = false;
    closedFlag = false;
    if (Snd) Snd.unlock();
    $('#btnJoin').disabled = true;
    saveSession();

    net = Net.join(code, me.id, {
      name: name,
      onMessage: onHostMessage,
      onTransport: function (info) {
        if (info.status === 'reconnecting') showReconnectBadge(true);
        else if (info.status === 'connected') showReconnectBadge(false);
      },
      onStatus: function (info) {
        if (info.status === 'reconnecting') showReconnectBadge(true);
        else if (info.status === 'connected') {
          showReconnectBadge(false);
          if (joined) sendJoin();          // 다시 연결되면 자동 재입장
        }
      },
      onPeerOpen: function () { if (joined) sendJoin(); }
    });
    sendJoin();
    showReconnectBadge(false);

    clearTimeout(joinTimer);
    joinTimer = setTimeout(function () {
      if (!joined && net) {
        try { net.close(); } catch (e) { /* ignore */ }
        net = null;
        $('#btnJoin').disabled = false;
        clearSession();
        setJoinMsg('방을 찾을 수 없어요. 방 코드를 확인하거나 선생님께 다시 물어봐 주세요.');
      }
    }, 6000);
  }

  function teardownNet(sendLeave) {
    clearTimeout(joinTimer);
    if (net) {
      if (sendLeave) { try { net.send({ t: 'leave' }); } catch (e) { /* ignore */ } }
      try { net.close(); } catch (e) { /* ignore */ }
      net = null;
    }
    joined = false;
    showReconnectBadge(false);
  }

  function resetLocalRound() {
    answered = false;
    myAnswer = null;
    wrongWords = {};
    lockUntil = 0;
    pendingWord = null;
    pendingUntil = 0;
    tick = null;
    $('#lockBadge').hidden = true;
    $('#feedback').hidden = true;
    $('#feedback').className = 'feedback-banner';
  }

  function backToJoin() {
    teardownNet(false);
    closedFlag = false;
    ST = null; lastRoundNo = 0; cardsKey = '';
    resetLocalRound();
    clearSession();
    $('#panelRoom').hidden = true;
    $('#panelJoin').hidden = false;
    $('#inputRoom').value = '';
    $('#inputName').value = me.name || '';
    $('#btnJoin').disabled = false;
    setJoinMsg('');
    $('#meChip').hidden = true;
  }

  function onRoomClosed(reason) {
    if (closedFlag) return;
    closedFlag = true;
    teardownNet(false);
    clearSession();
    ST = null; tick = null;
    resetLocalRound();
    $('#panelJoin').hidden = true;
    $('#panelRoom').hidden = false;
    ['subLobby', 'subPlay', 'subReveal', 'subResult'].forEach(function (id) { var el = $('#' + id); if (el) el.hidden = true; });
    $('#subClosed').hidden = false;
    $('#meChip').hidden = true;

    var title = $('#closedTitle'), text = $('#closedText');
    if (reason === 'new_room') {
      title.textContent = '새 방이 열렸어요!';
      text.textContent = '선생님이 새 방을 열었어요. 새 방 코드를 받아 다시 입장해 주세요.';
    } else if (reason === 'playground') {
      title.textContent = '선생님이 방을 종료했어요';
      text.textContent = '선생님이 플레이그라운드로 이동했어요. 다음 게임에서 만나요!';
    } else if (reason === 'host_left') {
      title.textContent = '선생님이 방을 종료했어요';
      text.textContent = '선생님의 칠판 화면이 닫혔어요. 다시 시작되면 새 방 코드로 입장해 주세요.';
    } else {
      title.textContent = '선생님이 방을 종료했어요';
      text.textContent = '선생님이 게임을 정리했어요. 새 방 코드를 받아 다시 입장해 주세요.';
    }
  }

  function onRoomFull() {
    teardownNet(true);
    clearSession();
    $('#btnJoin').disabled = false;
    setJoinMsg('방이 가득 찼어요. 선생님께 알려 주세요.');
  }

  /* ---------------- 호스트 메시지 ---------------- */
  function onHostMessage(msg) {
    switch (msg.t) {
      case 'state':
        joined = true;
        clearTimeout(joinTimer);
        $('#btnJoin').disabled = false;
        showReconnectBadge(false);
        applyState(msg.state);
        break;
      case 'tick':
        tick = { phase: msg.phase, leftMs: msg.leftMs, totalMs: msg.totalMs, no: msg.no, at: now() };
        applyTick();
        break;
      case 'answer_result':
        onAnswerResult(msg);
        break;
      case 'room_closed':
        onRoomClosed(msg.reason);
        break;
      case 'room_full':
        onRoomFull();
        break;
      case 'sync_ack':
        break;
    }
  }

  function applyState(state) {
    ST = state;
    $('#meChip').hidden = false;
    $('#meChip').textContent = me.name;

    var r = state.round;
    var rno = r ? r.no : 0;
    if (rno !== lastRoundNo) {
      resetLocalRound();
      lastRoundNo = rno;
    }

    if (r) {
      var key = rno + '|' + (r.options || []).join('~');
      if (key !== cardsKey) {
        cardsKey = key;
        renderCards(r);
      }
    } else {
      cardsKey = '';
    }

    if (r && tick == null) {
      tick = { phase: state.phase, leftMs: r.leftMs || 0, totalMs: r.totalMs || 8000, no: r.no, at: now() };
    } else if (r && tick && tick.no !== r.no) {
      tick = { phase: state.phase, leftMs: r.leftMs || 0, totalMs: r.totalMs || 8000, no: r.no, at: now() };
    } else if (r && state.phase !== 'playing') {
      tick = { phase: state.phase, leftMs: r.leftMs || 0, totalMs: r.totalMs || 8000, no: r.no, at: now() };
    }

    render();
  }

  function onAnswerResult(msg) {
    if (ST && ST.round && msg.no != null && msg.no !== ST.round.no) return;
    var picked = pendingWord;
    pendingWord = null;
    pendingUntil = 0;
    if (msg.ok) {
      answered = true;
      myAnswer = { word: picked, timeSec: msg.timeSec, pts: msg.pts, first: !!msg.first };
      var fb = $('#feedback');
      fb.hidden = false;
      fb.className = 'feedback-banner is-ok';
      fb.innerHTML = '<span data-icon="check"></span><b>' + (msg.first ? '1등으로 잡았다! ' : '정답! ') + '+' + msg.pts + '점</b>' +
        '<small>' + Number(msg.timeSec).toFixed(2) + '초 만에 잡았어요</small>';
      Icons.mount(fb);
      if (Snd) Snd.sfx('correct');
      $('#playStatus').textContent = '정답! 다른 친구들을 기다리는 중...';
      markCardsAfterCorrect(picked);
    } else {
      if (picked) wrongWords[String(picked).toLowerCase()] = 1;
      lockUntil = now() + LOCK_MS;
      var fbb = $('#feedback');
      fbb.hidden = false;
      fbb.className = 'feedback-banner is-bad';
      fbb.innerHTML = '<span data-icon="cross"></span><b>아직 아니에요!</b><small>잠깐! 1.5초 뒤에 다시 잡아 보세요</small>';
      Icons.mount(fbb);
      if (Snd) Snd.sfx('wrong');
      var grid = $('#cardGrid');
      shakeEl(grid);
      $('#playStatus').textContent = '잠깐 쉬었다가 다시 잡아 보세요!';
      applyLockState();
    }
  }

  /* ---------------- 카드 렌더 ---------------- */
  function isPhonicsRound(round) { return !!(round && round.phonics); }
  function playPrompt() {
    return isPhonicsRound(ST && ST.round) ? '들려주는 소리를 듣고 빈칸에 들어갈 글자를 톡!' : '들려주는 단어를 빨리 잡아 보세요!';
  }
  function blankWordHTML(display) {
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
  function renderCards(round) {
    var grid = $('#cardGrid');
    if (!grid) return;
    var html = '';
    if (isPhonicsRound(round)) {
      /* 🐣 파닉스 빈칸 모드 — 큰 빈칸 단어 + 왕 큰 글자 보기 4개 */
      grid.className = 'card-grid phonics-grid';
      var ph = round.phonics;
      html += '<div class="phonics-blank" id="phonicsBlank" aria-label="빈칸 단어">' + blankWordHTML(ph.display) + '</div>';
      html += '<div class="phonics-choices">';
      (ph.choices || []).forEach(function (letter, i) {
        var cls = 'word-card phonics-letter card-' + (i % 4);
        if (wrongWords[String(letter).toLowerCase()]) cls += ' is-wrong';
        if (answered) cls += ' is-locked';
        html += '<button type="button" class="' + cls + '" data-word="' + esc(letter) + '" data-idx="' + i + '" aria-label="보기 ' + esc(letter) + '">' +
          '<span class="word-text">' + esc(letter) + '</span></button>';
      });
      html += '</div>';
    } else {
      grid.className = 'card-grid';
      var opts = round.options || [];
      opts.forEach(function (w, i) {
        var cls = 'word-card card-' + (i % 4);
        if (wrongWords[w.toLowerCase()]) cls += ' is-wrong';
        if (answered) cls += ' is-locked';
        html += '<button type="button" class="' + cls + '" data-word="' + esc(w) + '" data-idx="' + i + '">' +
          '<span class="word-text">' + esc(w) + '</span></button>';
      });
    }
    grid.innerHTML = html;
    var fb = $('#feedback'); fb.hidden = true; fb.className = 'feedback-banner';
    $('#lockBadge').hidden = true;
    $('#playStatus').textContent = playPrompt();
    applyLockState();
  }

  function markCardsAfterCorrect(picked) {
    $$('#cardGrid .word-card').forEach(function (b) {
      b.classList.add('is-locked');
      b.classList.remove('is-pending');
      if (picked && String(b.getAttribute('data-word')) === String(picked)) b.classList.add('is-correct');
    });
  }

  function applyLockState() {
    var t = now();
    var locked = answered || t < lockUntil || !!pendingWord;
    $$('#cardGrid .word-card').forEach(function (b) {
      var w = String(b.getAttribute('data-word') || '').toLowerCase();
      var wrong = !!wrongWords[w];
      var isPending = pendingWord && w === String(pendingWord).toLowerCase();
      b.classList.toggle('is-wrong', wrong);
      b.classList.toggle('is-pending', !!isPending);
      b.classList.toggle('is-locked', locked || wrong);
      b.disabled = locked || wrong;
      if (isPending) b.classList.remove('is-wrong');
    });
    var badge = $('#lockBadge');
    if (t < lockUntil && !answered) {
      badge.hidden = false;
      var left = (lockUntil - t) / 1000;
      $('#lockText').textContent = '잠깐! ' + left.toFixed(1) + '초';
    } else {
      badge.hidden = true;
    }
  }

  function onCardClick(ev) {
    var btn = ev.target && ev.target.closest ? ev.target.closest('.word-card') : null;
    if (!btn) return;
    if (!ST || ST.phase !== 'playing' || !ST.round) return;
    var t = now();
    if (answered || t < lockUntil || pendingWord) return;
    var word = String(btn.getAttribute('data-word') || '');
    if (wrongWords[word.toLowerCase()]) return;
    pendingWord = word;
    pendingUntil = t + 2500;
    applyLockState();
    if (Snd) Snd.sfx('click');
    if (net) net.send({ t: 'answer', no: ST.round.no, word: word });
  }

  /* ---------------- 렌더 ---------------- */
  function render() {
    var state = ST;
    if (!state) return;
    var phase = state.phase;

    $('#panelJoin').hidden = true;
    $('#panelRoom').hidden = false;

    ['subLobby', 'subPlay', 'subReveal', 'subResult', 'subClosed'].forEach(function (id) {
      var el = $('#' + id);
      if (el) el.hidden = true;
    });

    var subKey = phase + '|' + (state.round ? state.round.no : 0);
    if (subKey !== lastSubKey) {
      lastSubKey = subKey;
      try { window.scrollTo(0, 0); } catch (e) { /* ignore */ }
    }

    if (phase === 'lobby') {
      $('#subLobby').hidden = false;
      renderLobby();
    } else if (phase === 'playing') {
      $('#subPlay').hidden = false;
      renderPlay();
    } else if (phase === 'reveal') {
      $('#subReveal').hidden = false;
      renderReveal();
    } else if (phase === 'result') {
      $('#subResult').hidden = false;
      renderResult();
    }
    applyTick();
  }

  function renderLobby() {
    var state = ST;
    $('#lobbyRoomCode').textContent = state.roomCode || me.roomCode;
    $('#lobbyMeName').textContent = me.name;
    var conn = (state.players || []).filter(function (p) { return p.connected; });
    $('#lobbyWaitText').textContent = conn.length < 2
      ? '다른 친구들이 입장하기를 기다리는 중... (' + conn.length + '명 입장)'
      : '선생님이 게임을 시작하기를 기다리는 중... (' + conn.length + '명 입장)';
    $('#lobbyRoster').innerHTML = conn.map(function (p) {
      return '<li class="' + (p.id === me.id ? 'me' : '') + '">' + esc(p.name) + (p.id === me.id ? ' (나)' : '') + '</li>';
    }).join('');
  }

  function renderPlay() {
    var r = ST.round;
    if (!r) return;
    $('#playRoundChip').textContent = '라운드 ' + r.no + ' / ' + ST.settings.rounds;
    if (answered) {
      $('#playStatus').textContent = '정답! 다른 친구들을 기다리는 중...';
    } else if (now() < lockUntil) {
      $('#playStatus').textContent = '잠깐 쉬었다가 다시 잡아 보세요!';
    } else {
      $('#playStatus').textContent = playPrompt();
    }
    applyLockState();
  }

  function rankOf(id) {
    var r = ST && ST.round;
    if (!r || !r.correct) return -1;
    for (var i = 0; i < r.correct.length; i++) if (r.correct[i].id === id) return i + 1;
    return -1;
  }

  function renderReveal() {
    var r = ST.round;
    if (!r) return;
    $('#pRevealWord').textContent = r.word || '';
    var mEl = $('#pRevealMeaning');
    if (r.meaning) { mEl.textContent = r.meaning; mEl.hidden = false; } else { mEl.hidden = true; }

    var mineEl = $('#pRevealMine');
    var rank = rankOf(me.id);
    if (rank > 0) {
      var c = r.correct[rank - 1];
      mineEl.className = 'my-result is-ok';
      mineEl.innerHTML = '<b>' + (rank === 1 ? '1등으로 잡았어요!' : rank + '번째로 잡았어요!') + '</b> ' +
        Number(c.timeSec).toFixed(2) + '초 · +' + c.pts + '점';
    } else if (myAnswer) {
      mineEl.className = 'my-result is-ok';
      mineEl.innerHTML = '<b>정답!</b> ' + Number(myAnswer.timeSec).toFixed(2) + '초 · +' + myAnswer.pts + '점';
    } else {
      mineEl.className = 'my-result is-bad';
      mineEl.innerHTML = '<b>아쉽게 놓쳤어요!</b> 다음엔 더 빨리 잡아 봐요';
    }

    var fast = $('#pRevealFastest');
    if (r.correct && r.correct.length) {
      var top = r.correct[0];
      $('#pRevealFastestText').textContent = top.name + ' · ' + Number(top.timeSec).toFixed(2) + 's!';
      fast.hidden = false;
    } else {
      fast.hidden = true;
    }
  }

  function renderResult() {
    var rows = (ST.players || []).slice().sort(function (a, b) { return b.score - a.score; });
    var myRank = 0;
    rows.forEach(function (p, i) { if (p.id === me.id) myRank = i + 1; });
    $('#pResultTitle').textContent = myRank ? ('내 순위 ' + myRank + '위 · ' + (rows[myRank - 1] ? rows[myRank - 1].score : 0) + '점') : '게임 결과';
    $('#pResultList').innerHTML = rows.map(function (p, i) {
      return '<li class="result-row' + (i < 3 ? ' r' + (i + 1) : '') + (p.id === me.id ? ' is-me' : '') + '">' +
        '<span class="rank">' + (i + 1) + '</span>' +
        '<span class="nm">' + esc(p.name) + (p.id === me.id ? ' (나)' : '') + '</span>' +
        '<span class="sc">' + p.score + '점</span></li>';
    }).join('') || '<li class="result-row"><span class="nm">참가한 학생이 없어요</span></li>';
  }

  function applyTick() {
    var barFill = $('#playBarFill');
    var timerEl = $('#playTimer');
    if (!ST || ST.phase !== 'playing' || !tick || tick.phase !== 'playing') {
      if (ST && ST.phase === 'playing' && ST.round) {
        /* tick 이 아직 없으면 state 의 leftMs 사용 */
        tick = { phase: 'playing', leftMs: ST.round.leftMs || 0, totalMs: ST.round.totalMs || 8000, no: ST.round.no, at: now() };
      } else {
        return;
      }
    }
    var elapsed = now() - tick.at;
    var left = Math.max(0, tick.leftMs - elapsed);
    var total = tick.totalMs || 8000;
    var frac = Math.max(0, Math.min(1, left / total));
    if (barFill) barFill.style.width = (frac * 100).toFixed(1) + '%';
    if (timerEl) timerEl.textContent = (left / 1000).toFixed(1) + '초';
    var bar = $('#playBar');
    if (bar) {
      bar.classList.toggle('is-warn', left <= 3000 && left > 0);
      bar.setAttribute('data-frac', frac.toFixed(3));
    }
    if (left <= 0 && !answered && ST.phase === 'playing') {
      $('#playStatus').textContent = '시간 종료! 정답을 기다려요...';
    }
  }

  function uiLoop() {
    if (!ST) return;
    var t = now();
    if (ST.phase === 'playing') {
      applyTick();
      /* 잠금 시간이 끝나면 다시 풀기 */
      if (!answered && lockUntil && t >= lockUntil) {
        lockUntil = 0;
        applyLockState();
        if (ST.round) $('#playStatus').textContent = '다시 잡아 보세요!';
      } else if (!answered && lockUntil && t < lockUntil) {
        applyLockState();
      }
      /* 응답이 오지 않으면 pending 해제 (네트워크 지연 대비) */
      if (pendingWord && pendingUntil && t > pendingUntil) {
        pendingWord = null;
        pendingUntil = 0;
        applyLockState();
      }
    } else if (ST.phase === 'reveal') {
      var r = ST.round;
      if (r) {
        var leftR = tick && tick.phase === 'reveal' ? Math.max(0, tick.leftMs - (t - tick.at)) : Math.max(0, (r.leftMs || 0) - 0);
        var sec = $('#pRevealSec');
        if (sec) sec.textContent = (Math.max(0, leftR) / 1000).toFixed(1);
      }
    }
  }

  /* ---------------- 이벤트 ---------------- */
  function bind() {
    $('#btnJoin').addEventListener('click', doJoin);
    $('#inputRoom').addEventListener('keydown', function (ev) { if (ev.key === 'Enter') $('#inputName').focus(); });
    $('#inputName').addEventListener('keydown', function (ev) { if (ev.key === 'Enter') doJoin(); });
    $('#btnBackToJoin').addEventListener('click', backToJoin);
    $('#cardGrid').addEventListener('click', onCardClick);

    var muteBtn = $('#btnMute');
    if (muteBtn) {
      muteBtn.addEventListener('click', function () {
        if (!Snd) return;
        Snd.toggleMute();
        var icon = muteBtn.querySelector('[data-icon]');
        if (icon) {
          icon.setAttribute('data-icon', Snd.isMuted() ? 'soundOff' : 'soundOn');
          icon.removeAttribute('data-icon-done');
          Icons.mount(muteBtn);
        }
        muteBtn.classList.toggle('is-muted', Snd.isMuted());
      });
      /* 학생 폰은 효과음만 사용 — BGM 재생·마운트 금지 (규칙 #98763, audio.js 에서도 page-player 차단) */
    }

    window.addEventListener('pagehide', function () {
      if (net && !closedFlag) { try { net.send({ t: 'leave' }); } catch (e) { /* ignore */ } }
    });
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden && Snd) Snd.resume();
    });
    window.addEventListener('focus', function () { if (Snd) Snd.resume(); });
  }

  function init() {
    me.id = getClientId();
    bind();
    uiTimer = setInterval(uiLoop, 100);

    /* 새로고침 자동 재입장: sessionStorage 세션이 있으면 바로 다시 들어간다 */
    var s = loadSession();
    if (s) {
      me.id = s.id || me.id;
      $('#inputRoom').value = s.room;
      $('#inputName').value = s.name;
      setJoinMsg('다시 입장 중...', true);
      doJoin();
    } else {
      /* 주소의 ?room= 코드를 자동 입력 */
      try {
        var sp = new URLSearchParams(location.search);
        var q = sp.get('room');
        if (q) $('#inputRoom').value = cleanCode(q);
        if (sp.get('phonics') === '1') {
          var sub = $('.join-sub');
          if (sub) sub.innerHTML = '들려주는 소리를 듣고<br>빈칸에 들어갈 글자를 골라 보세요!';
        }
      } catch (e) { /* ignore */ }
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
