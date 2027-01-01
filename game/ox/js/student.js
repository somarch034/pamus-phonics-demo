/*!
 * O/X 퀴즈 서바이벌 · 학생 폰 화면 (client)
 * ------------------------------------------------------------
 * - 방 코드(QR ?room= 자동 입력) + 닉네임 입장 (개인정보 수집 없음 · sessionStorage 에만 임시 세션)
 * - 진행 : 큰 영어 단어 + 한글 뜻 짝 → 큼직한 O(민트) / X(코랄) 버튼 → 제한시간 카운트다운 바
 * - 서바이벌에서 탈락하면 같은 문제를 실시간 관전(관전 중 배지 · O/X/대기 수 표시)
 * - 라운드 공개 : 정답 O/X · 올바른 한글 뜻 · 내 결과(생존/탈락 · 점수) · 미니 점수판
 * - 새로고침해도 sessionStorage 의 같은 clientId 로 자동 재입장
 * - 연결이 끊기면 '다시 연결 중...' 배지 + sync_req 하트비트로 자동 복구
 * - 선생님이 방을 닫으면(room_closed) 즉시 종료 화면 + 세션 삭제
 */
(function () {
  'use strict';

  var $ = function (sel) { return document.querySelector(sel); };
  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function now() { return Date.now(); }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

  var Icons = window.OXIcon;
  var Audio = window.OXAudio;
  var Net = window.OXNet;

  var SS_SESSION = 'chaeum-ox-session';
  var SS_CLIENT = 'chaeum-ox-client';
  var SS_NAME = 'chaeum-ox-last-name';

  var S = {
    clientId: null,
    roomCode: null,
    name: '',
    net: null,
    joined: false,
    state: null,
    phase: null,
    screen: 'join',
    me: null,
    roundNo: 0,
    myAnswer: null,
    answered: false,
    pendingAnswer: null,
    localDeadline: 0,
    localRevealDeadline: 0,
    totalMs: 5000,
    lastTickSec: 0,
    reconnecting: false,
    gotState: false,
    retryTimer: null,
    retryCount: 0,
    lastRevealSfxRound: 0,
    podiumSfxDone: false
  };

  /* ---------------- 세션 (sessionStorage 만) ---------------- */
  function ensureClientId() {
    if (S.clientId) return S.clientId;
    var v = null;
    try { v = sessionStorage.getItem(SS_CLIENT); } catch (e) { /* ignore */ }
    if (!v) {
      v = 'p' + Net.randomId(9);
      try { sessionStorage.setItem(SS_CLIENT, v); } catch (e) { /* ignore */ }
    }
    S.clientId = v;
    return v;
  }
  function readSession() {
    try {
      var raw = sessionStorage.getItem(SS_SESSION);
      if (!raw) return null;
      var o = JSON.parse(raw);
      if (!o || !o.room) return null;
      return o;
    } catch (e) { return null; }
  }
  function saveSession(room, name) {
    try {
      sessionStorage.setItem(SS_SESSION, JSON.stringify({ room: room, playerId: ensureClientId(), name: name }));
      sessionStorage.setItem(SS_NAME, name);
    } catch (e) { /* ignore */ }
  }
  function clearSession() {
    try { sessionStorage.removeItem(SS_SESSION); } catch (e) { /* ignore */ }
  }
  /* 주소창의 ?room= 을 지금 방 코드로 맞춰 둔다 (새로고침 자동 재입장이 항상 같은 방으로 가도록) */
  function syncUrlRoom(code) {
    try {
      var u = new URL(location.href);
      if (code) u.searchParams.set('room', code);
      else u.searchParams.delete('room');
      history.replaceState(null, '', u.pathname + (u.searchParams.toString() ? '?' + u.searchParams.toString() : '') + u.hash);
    } catch (e) { /* ignore */ }
  }

  /* ---------------- 화면 전환 ---------------- */
  function showScreen(name) {
    S.screen = name;
    $('#panelJoin').hidden = name !== 'join';
    $('#panelRoom').hidden = name === 'join';
    $('#subLobby').hidden = name !== 'lobby';
    $('#subPlay').hidden = name !== 'play';
    $('#subReveal').hidden = name !== 'reveal';
    $('#subResult').hidden = name !== 'result';
    $('#subClosed').hidden = name !== 'closed';
  }

  function setReconnectBadge(flag) {
    S.reconnecting = !!flag;
    var el = $('#reconnectBadge');
    if (el) el.hidden = !flag;
  }

  function findMe(st) {
    if (!st || !st.players) return null;
    for (var i = 0; i < st.players.length; i++) if (st.players[i].id === S.clientId) return st.players[i];
    return null;
  }

  /* ---------------- 오디오 규칙 ---------------- */
  function applyAudioRule(phase) {
    if (!Audio) return;
    if (phase === 'lobby' || phase === 'playing') Audio.play();
    else Audio.pause();
  }
  function updateMuteIcon() {
    var btn = $('#btnBgmMute');
    if (!btn) return;
    var slot = btn.querySelector('[data-icon]');
    if (!slot) return;
    var want = Audio.isMuted() ? 'soundOff' : 'soundOn';
    if (slot.getAttribute('data-icon') !== want) {
      slot.setAttribute('data-icon', want);
      slot.removeAttribute('data-icon-done');
      Icons.mount(btn);
    }
    btn.classList.toggle('is-muted', Audio.isMuted());
  }

  /* ---------------- 입장 / 재입장 ---------------- */
  function sendJoin() {
    if (!S.net) return;
    S.net.send({ t: 'join', name: S.name, playerId: S.clientId });
  }

  function clearRetry() {
    if (S.retryTimer) { clearInterval(S.retryTimer); S.retryTimer = null; }
  }

  function joinRoom(rawCode, rawName, auto) {
    var code = String(rawCode || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
    var name = String(rawName || '').replace(/\s+/g, ' ').trim().slice(0, 10);
    if (!code) { $('#joinMsg').textContent = '방 코드를 입력해 주세요.'; return; }
    if (!name) { $('#joinMsg').textContent = '이름(별명)을 입력해 주세요.'; return; }

    if (S.net) { try { S.net.close(); } catch (e) { /* ignore */ } S.net = null; }
    clearRetry();
    ensureClientId();
    S.roomCode = code;
    S.name = name;
    S.joined = true;
    S.gotState = false;
    S.state = null;
    S.phase = null;
    S.me = null;
    S.roundNo = 0;
    S.myAnswer = null;
    S.answered = false;
    S.pendingAnswer = null;
    S.retryCount = 0;
    S.podiumSfxDone = false;
    saveSession(code, name);
    syncUrlRoom(code);

    $('#joinMsg').textContent = '';
    $('#meChip').textContent = name;
    $('#meChip').hidden = false;
    $('#lobbyRoomCode').textContent = code;
    $('#lobbyMeName').textContent = name;
    $('#lobbyWaitText').textContent = '칠판 보드에 연결하는 중...';
    $('#lobbyRoster').innerHTML = '';
    showScreen('lobby');

    S.net = Net.join(code, ensureClientId(), {
      onMessage: onMessage,
      onTransport: onTransport,
      onLink: onLink
    });
    sendJoin();

    S.retryTimer = setInterval(function () {
      if (!S.joined) { clearRetry(); return; }
      if (S.gotState) { clearRetry(); return; }
      S.retryCount++;
      if (S.retryCount > 10) {
        clearRetry();
        if (S.net) { try { S.net.close(); } catch (e) { /* ignore */ } S.net = null; }
        S.joined = false;
        S.roomCode = null;
        clearSession();
        $('#meChip').hidden = true;
        showScreen('join');
        $('#joinMsg').textContent = auto
          ? '방에 다시 들어가지 못했어요. 선생님께 새 방 코드를 확인해 주세요.'
          : '방을 찾을 수 없어요. 방 코드를 확인해 주세요.';
      } else {
        sendJoin();
      }
    }, 1500);
  }

  function leaveToJoin(msg) {
    clearRetry();
    if (S.net) { try { S.net.close(); } catch (e) { /* ignore */ } S.net = null; }
    S.joined = false; S.roomCode = null; S.state = null; S.phase = null; S.me = null;
    clearSession();
    setReconnectBadge(false);
    $('#meChip').hidden = true;
    showScreen('join');
    $('#joinMsg').textContent = msg || '';
    if (Audio) Audio.pause();
  }

  /* ---------------- 통신 이벤트 ---------------- */
  function onTransport(info) { /* 상태 배지는 onLink 가 담당 */ }

  function onLink(link) {
    if (!link) return;
    setReconnectBadge(link.reconnecting);
    if (!link.reconnecting && S.joined) {
      /* 연결 복구 → 내 자리를 다시 알려 상태를 받아옵니다 */
      sendJoin();
    }
  }

  function onMessage(msg) {
    if (!msg || !msg.t) return;
    switch (msg.t) {
      case 'state': applyState(msg.state); break;
      case 'answer_ack':
        S.pendingAnswer = null;
        S.answered = true;
        if (!S.myAnswer) S.myAnswer = msg.choice;
        updateAnswerButtons();
        break;
      case 'need_join': sendJoin(); break;
      case 'room_full': leaveToJoin('방이 가득 찼어요. 선생님께 말씀해 주세요.'); break;
      case 'tick': onTick(msg); break;
      case 'room_closed': onRoomClosed(msg.reason || 'closed'); break;
    }
  }

  function onTick(msg) {
    if (msg.phase === 'playing' && S.phase === 'playing' && msg.no === S.roundNo) {
      S.localDeadline = now() + msg.leftMs;
      if (msg.totalMs) S.totalMs = msg.totalMs;
      /* 아직 확인 못 받은 답이 있으면 다시 보냅니다 (한 번만 인정되므로 안전) */
      if (S.pendingAnswer && S.pendingAnswer.no === S.roundNo && S.net) {
        S.net.send({ t: 'answer', no: S.pendingAnswer.no, choice: S.pendingAnswer.choice });
      }
    } else if (msg.phase === 'reveal' && S.phase === 'reveal') {
      S.localRevealDeadline = now() + msg.leftMs;
    }
  }

  /* ---------------- 상태 반영 ---------------- */
  function applyState(st) {
    if (!st) return;
    S.gotState = true;
    S.state = st;
    S.phase = st.phase;
    if (st.roomCode) S.roomCode = st.roomCode;
    S.me = findMe(st);

    if (st.bgm && st.bgm.track && Audio && Audio.getTrack() !== st.bgm.track) Audio.setTrack(st.bgm.track);
    if (S.me) {
      S.name = S.me.name;
      $('#meChip').textContent = S.name;
      $('#meChip').hidden = false;
    }

    if (st.phase === 'lobby') {
      S.phase = 'lobby';
      S.podiumSfxDone = false;
      renderLobby(st);
      showScreen('lobby');
    } else if (st.phase === 'playing') {
      S.podiumSfxDone = false;
      handlePlaying(st);
    } else if (st.phase === 'reveal') {
      handleReveal(st);
    } else if (st.phase === 'podium') {
      handleResult(st);
    }
    applyAudioRule(st.phase);
    updateMuteIcon();
  }

  function renderLobby(st) {
    var modeLabel = st.settings.mode === 'survival' ? '서바이벌' : '다득점';
    $('#lobbyRoomCode').textContent = st.roomCode || S.roomCode || '-----';
    $('#lobbyMeName').textContent = S.me ? S.me.name : S.name;
    $('#lobbyModeChip').textContent = modeLabel + ' · ' + st.settings.rounds + '문제 · ' + st.settings.timeLimit + '초';
    $('#lobbyWaitText').textContent = '칠판 보드의 선생님이 시작하기를 기다리는 중... (' + (st.settings.deckName || '전체 덱') + ')';
    var list = $('#lobbyRoster');
    list.innerHTML = (st.players || []).map(function (p) {
      return '<li class="mini-chip' + (p.id === S.clientId ? ' is-me' : '') + (p.connected ? '' : ' is-offline') + '">' + esc(p.name) + '</li>';
    }).join('');
  }

  /* ---- 진행 화면 ---- */
  function isSpectator(st) {
    return st.settings.mode === 'survival' && S.me && !S.me.alive;
  }

  function handlePlaying(st) {
    var r = st.round;
    if (!r) return;
    if (S.roundNo !== r.no) {
      S.roundNo = r.no;
      S.myAnswer = null;
      S.answered = false;
      S.pendingAnswer = null;
      S.lastTickSec = 0;
      $('#btnO').classList.remove('is-picked', 'is-dim', 'is-shake');
      $('#btnX').classList.remove('is-picked', 'is-dim', 'is-shake');
    }
    if (S.me && S.me.answered) S.answered = true;

    S.totalMs = r.totalMs || st.settings.timeLimit * 1000;
    S.localDeadline = now() + (r.leftMs || 0);

    var modeLabel = st.settings.mode === 'survival' ? '서바이벌' : '다득점';
    $('#playModeChip').textContent = modeLabel;
    $('#playRoundChip').textContent = '라운드 ' + r.no + ' / ' + r.total;
    $('#playKicker').textContent = '이 짝이 맞을까요?';
    var w = $('#playWord');
    w.textContent = r.word;
    w.classList.toggle('is-long', String(r.word).length > 9);
    $('#playMeaning').textContent = r.meaning;

    var spect = isSpectator(st);
    $('#spectatorCard').hidden = !spect;
    $('#answerArea').hidden = spect;
    $('#liveSummary').hidden = !spect;
    $('#playStatus').hidden = spect;

    if (spect) {
      var c = r.counts || { o: 0, x: 0, wait: 0 };
      $('#liveO').textContent = String(c.o);
      $('#liveX').textContent = String(c.x);
      $('#liveWait').textContent = String(c.wait);
      $('#playStatus').textContent = '';
    } else {
      updateAnswerButtons();
    }
    updateTimerVisual(Math.max(0, S.localDeadline - now()));
    showScreen('play');
  }

  function updateAnswerButtons() {
    var btnO = $('#btnO'), btnX = $('#btnX');
    var st = S.state;
    if (!st || st.phase !== 'playing') return;
    var spect = isSpectator(st);
    if (spect) return;
    var locked = !!S.answered;
    btnO.disabled = locked;
    btnX.disabled = locked;
    btnO.classList.toggle('is-picked', locked && S.myAnswer === 'O');
    btnX.classList.toggle('is-picked', locked && S.myAnswer === 'X');
    btnO.classList.toggle('is-dim', locked && S.myAnswer === 'X');
    btnX.classList.toggle('is-dim', locked && S.myAnswer === 'O');
    var status = $('#playStatus');
    if (locked) {
      status.textContent = S.myAnswer ? (S.myAnswer + ' 선택 완료! 정답 공개를 기다려요') : '이미 제출했어요! 정답 공개를 기다려요';
      status.className = 'p-status is-good';
    } else {
      status.textContent = '빨리 누를수록 점수가 높아요!';
      status.className = 'p-status';
    }
  }

  function updateTimerVisual(leftMs) {
    var sec = Math.max(0, Math.ceil(leftMs / 1000));
    var ts = $('#myTimerSec');
    if (ts) ts.textContent = String(sec);
    var pill = $('#myTimer');
    if (pill) pill.classList.toggle('is-low', leftMs <= 2000 && leftMs > 0);
    var fill = $('#playCountFill');
    if (fill) fill.style.width = (S.totalMs > 0 ? clamp(leftMs / S.totalMs, 0, 1) * 100 : 0) + '%';
  }

  function pickAnswer(choice) {
    var st = S.state;
    if (!st || st.phase !== 'playing' || !st.round) return;
    if (isSpectator(st)) return;
    if (S.answered || S.pendingAnswer) return;
    S.myAnswer = choice;
    S.answered = true;
    S.pendingAnswer = { no: st.round.no, choice: choice };
    Audio.sfx('click');
    updateAnswerButtons();
    if (S.net) S.net.send({ t: 'answer', no: st.round.no, choice: choice });
  }

  /* ---- 공개 화면 ---- */
  function sortPlayers(players, mode) {
    var list = (players || []).slice();
    if (mode === 'survival') {
      list.sort(function (a, b) {
        if (a.alive !== b.alive) return a.alive ? -1 : 1;
        if (!a.alive && (a.outRound || 0) !== (b.outRound || 0)) return (b.outRound || 0) - (a.outRound || 0);
        return b.score - a.score;
      });
    } else {
      list.sort(function (a, b) { return b.score - a.score; });
    }
    return list;
  }

  function handleReveal(st) {
    var r = st.round;
    if (!r) return;
    S.roundNo = r.no;
    S.answered = false;
    S.pendingAnswer = null;
    S.localRevealDeadline = now() + (r.leftMs || 0);

    var results = r.results || [];
    var mine = null;
    for (var i = 0; i < results.length; i++) if (results[i].id === S.clientId) mine = results[i];
    var mode = st.settings.mode;
    var survival = mode === 'survival';

    var card = $('#myResultCard');
    var ico = $('#myResultIco');
    var title = $('#myResultTitle');
    var sub = $('#myResultSub');
    var pts = $('#myResultPts');

    var resultKind = mine ? mine.result : 'spectator';
    card.className = 'my-result-card ' + (resultKind === 'correct' ? 'is-correct' : 'is-wrong');
    var iconName = 'eye';
    if (resultKind === 'correct') {
      iconName = 'check';
      title.textContent = survival ? '정답! 생존!' : '정답!';
      sub.textContent = '+' + mine.pts + '점 획득!' + (survival ? ' 살아남았어요.' : ' (10점 + 속도 보너스 ' + (mine.pts - 10) + '점)');
    } else if (resultKind === 'wrong') {
      iconName = survival ? 'heartBroken' : 'cross';
      title.textContent = survival ? '아쉽게 탈락!' : '오답!';
      sub.textContent = survival ? '틀린 짝이었어요. 다음 문제부터는 관전으로 지켜봐요.' : '틀린 짝이었어요. 다음 문제에서 다시 도전!';
    } else if (resultKind === 'timeout') {
      iconName = 'timer';
      title.textContent = survival ? '시간 초과! 탈락!' : '시간 초과!';
      sub.textContent = survival ? '시간 안에 누르지 못했어요. 다음 문제부터는 관전으로 지켜봐요.' : '시간 안에 누르지 못했어요. 다음 문제에서 다시 도전!';
    } else {
      iconName = 'eye';
      title.textContent = '관전 중';
      sub.textContent = '이번 라운드도 친구들을 지켜봤어요.';
    }
    ico.setAttribute('data-icon', iconName);
    ico.removeAttribute('data-icon-done');
    Icons.mount(card);
    var myScore = mine ? mine.score : (S.me ? S.me.score : 0);
    pts.textContent = '내 점수 ' + myScore + '점';

    $('#rpWord').textContent = r.word;
    $('#rpMeaning').textContent = r.correctMeaning;
    $('#rpAnswer').innerHTML = '정답은 <b>' + (r.isTrue ? 'O' : 'X') + '</b> 였어요!';
    var wrongNote = $('#rpWrongNote');
    if (!r.isTrue) {
      wrongNote.hidden = false;
      wrongNote.innerHTML = '칠판에 보여 준 뜻은 <b>' + esc(r.meaning) + '</b> — 짝이 맞지 않았어요.';
    } else {
      wrongNote.hidden = true;
      wrongNote.innerHTML = '';
    }

    var sorted = sortPlayers(st.players, mode);
    $('#miniBoard').innerHTML = sorted.slice(0, 8).map(function (p, idx) {
      return '<div class="mini-row' + (p.id === S.clientId ? ' is-me' : '') + '">' +
        '<span class="mini-rank">' + (idx + 1) + '</span>' +
        '<span class="mini-name">' + esc(p.name) + (p.id === S.clientId ? ' (나)' : '') + '</span>' +
        '<span class="mini-pts">' + p.score + '점</span>' +
        '</div>';
    }).join('');

    $('#pRevealSec').textContent = String(Math.max(0, Math.ceil((r.leftMs || 0) / 1000)));
    $('#revealNextLine').innerHTML = (r.no >= r.total || (survival && sorted.every(function (p) { return !p.alive; })))
      ? '곧 시상대가 열려요! <b id="pRevealSec">' + Math.max(0, Math.ceil((r.leftMs || 0) / 1000)) + '</b>'
      : '다음 문제까지 <b id="pRevealSec">' + Math.max(0, Math.ceil((r.leftMs || 0) / 1000)) + '</b>초';

    if (S.lastRevealSfxRound !== r.no) {
      S.lastRevealSfxRound = r.no;
      if (resultKind === 'correct') Audio.sfx('correct');
      else if (resultKind === 'wrong') Audio.sfx(mine && mine.out ? 'eliminated' : 'wrong');
      else if (resultKind === 'timeout') Audio.sfx(mine && mine.out ? 'eliminated' : 'wrong');
    }
    showScreen('reveal');
  }

  /* ---- 최종 결과 ---- */
  function handleResult(st) {
    var mode = st.settings.mode;
    var survival = mode === 'survival';
    var sorted = sortPlayers(st.players, mode);
    var myIdx = -1;
    for (var i = 0; i < sorted.length; i++) if (sorted[i].id === S.clientId) myIdx = i;

    var alive = sorted.filter(function (p) { return p.alive; });
    $('#pResultTitle').textContent = survival && alive.length ? '최후의 생존자!' : '게임 결과';
    $('#pResultMine').textContent = myIdx >= 0
      ? '내 순위 ' + (myIdx + 1) + '위 · ' + sorted[myIdx].score + '점 (정답 ' + sorted[myIdx].correct + ')'
      : '내 순위 -';

    $('#pResultList').innerHTML = sorted.map(function (p, idx) {
      var place = idx + 1;
      var medal = '';
      if (place === 1) medal = '<span class="r-medal" data-icon="crown"></span>';
      else if (place <= 3) medal = '<span class="r-medal" data-icon="medal"></span>';
      return '<li class="result-item' + (p.id === S.clientId ? ' is-me' : '') + '">' +
        '<span class="r-rank">' + place + '</span>' +
        medal +
        '<span class="r-name">' + esc(p.name) + (p.id === S.clientId ? ' (나)' : '') + '</span>' +
        '<span class="r-pts">' + p.score + '점</span>' +
        '</li>';
    }).join('');
    Icons.mount($('#pResultList'));

    if (!S.podiumSfxDone) {
      S.podiumSfxDone = true;
      Audio.sfx('podium');
    }
    showScreen('result');
  }

  /* ---- 방 닫힘 ---- */
  function onRoomClosed(reason) {
    clearRetry();
    if (S.net) { try { S.net.close(); } catch (e) { /* ignore */ } S.net = null; }
    S.joined = false;
    S.state = null;
    S.phase = null;
    S.me = null;
    S.roomCode = null;
    S.myAnswer = null;
    S.answered = false;
    S.pendingAnswer = null;
    clearSession();                     // sessionStorage 세션 삭제 → 새로고침해도 다시 안 들어감
    syncUrlRoom(null);
    setReconnectBadge(false);
    $('#meChip').hidden = true;

    var title = $('#closedTitle'), text = $('#closedText');
    if (reason === 'new_room') {
      title.textContent = '새 방이 열렸어요!';
      text.textContent = '선생님이 새 방을 열었어요. 칠판에 뜬 새 방 코드를 입력해 입장해 주세요.';
    } else if (reason === 'playground') {
      title.textContent = '선생님이 방을 종료했어요';
      text.textContent = '선생님이 플레이그라운드로 이동했어요. 다시 하려면 새 방 코드를 입력해 주세요.';
    } else {
      title.textContent = '선생님이 방을 종료했어요';
      text.textContent = '선생님이 방을 정리했어요. 다시 하려면 새 방 코드를 입력해 주세요.';
    }
    if (Audio) Audio.pause();
    showScreen('closed');
  }

  /* ---------------- 타이머 애니메이션 ---------------- */
  function tickLoop() {
    if (S.screen === 'play' && S.phase === 'playing' && S.localDeadline) {
      var left = Math.max(0, S.localDeadline - now());
      updateTimerVisual(left);
      var sec = Math.ceil(left / 1000);
      if (sec <= 3 && sec >= 1 && sec !== S.lastTickSec) {
        S.lastTickSec = sec;
        Audio.sfx('tick');
      }
    } else if (S.screen === 'reveal' && S.phase === 'reveal' && S.localRevealDeadline) {
      var rleft = Math.max(0, S.localRevealDeadline - now());
      var el = $('#pRevealSec');
      if (el) el.textContent = String(Math.ceil(rleft / 1000));
    }
  }

  /* ---------------- 초기화 ---------------- */
  function init() {
    Icons.mount();
    updateMuteIcon();

    /* URL ?room=CODE 자동 입력 + sessionStorage 자동 재입장 */
    var params = new URLSearchParams(location.search);
    var roomParam = (params.get('room') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
    var session = readSession();
    if (roomParam) $('#inputRoom').value = roomParam;
    if (session && session.name) $('#inputName').value = session.name;
    else {
      try {
        var ln = sessionStorage.getItem(SS_NAME);
        if (ln) $('#inputName').value = ln;
      } catch (e) { /* ignore */ }
    }

    $('#btnJoin').addEventListener('click', function () {
      Audio.sfx('click');
      joinRoom($('#inputRoom').value, $('#inputName').value, false);
    });
    $('#inputName').addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter') $('#btnJoin').click();
    });
    $('#inputRoom').addEventListener('input', function () {
      this.value = this.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
    });

    $('#btnO').addEventListener('click', function () { pickAnswer('O'); });
    $('#btnX').addEventListener('click', function () { pickAnswer('X'); });

    $('#btnBackToJoin').addEventListener('click', function () {
      $('#inputRoom').value = '';
      $('#joinMsg').textContent = '';
      $('#inputName').value = S.name || $('#inputName').value;
      showScreen('join');
    });

    $('#btnBgmMute').addEventListener('click', function () {
      Audio.toggleMute();
      updateMuteIcon();
    });

    document.addEventListener('pointerdown', function () { if (Audio) Audio.unlock(); }, { passive: true });
    if (Audio && Audio.onChange) Audio.onChange(updateMuteIcon);

    setInterval(tickLoop, 100);

    /* 자동 재입장: 저장된 세션이 있고, 주소의 방 코드가 없거나 같으면 곧바로 다시 입장 */
    if (session && session.room && (!roomParam || roomParam === session.room)) {
      ensureClientId();
      S.clientId = session.playerId || S.clientId;
      joinRoom(session.room, session.name || $('#inputName').value || '학생', true);
    } else {
      showScreen('join');
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else init();
})();
