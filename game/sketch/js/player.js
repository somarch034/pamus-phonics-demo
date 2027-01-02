/*!
 * 스피드 스케치 (그림으로 말해요!) · 학생 폰 (player)
 * ------------------------------------------------------------
 * - 방 코드 + 이름(별명)으로 입장 → 칠판 보드(host)에 연결
 * - 출제자(scribe) : 비밀 영단어 + 힌트(m 있을 때만 "뜻", 없으면 grp/ipa 칩)
 *                    + 손가락/마우스 캔버스 그림판
 *                    (검정·빨강·파랑·노랑·초록·지우개·전체 지우기·실행취소)
 *                    → 스트로크를 실시간(점 단위) 전송해 칠판에 미러링
 * - 정답 맞히기(출제자 제외) : 단어만 크게 — "객관식 4지선다" 단어 보기 또는 "직접 쓰기" 빈칸/알파벳 패드
 *                    (그림은 칠판 보드에서만 · 폰은 그림 미러 없이 단어에 집중 · #99101)
 * - 정답 비교는 보드(host)가 수행 (대소문자·앞뒤 공백 무시)
 * - 개인정보·DB 저장 0건 (sessionStorage 의 임시 clientId 하나만 사용)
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

  var Icons = window.SketchIcons;
  /* 학생 폰은 BGM 을 재생하지 않습니다 — 배경음악은 선생님 칠판 전용 (#98763) */
  var Net = window.SketchNet;

  var PEN_SIZE = 0.014;
  var ERASER_SIZE = 0.045;

  var me = { id: '', name: '', roomCode: '', team: 0 };
  var net = null;
  var joined = false;
  var joinTimer = null;
  var closedFlag = false;

  /* ---------------- 자동 재연결 / 자동 재입장 ----------------
     폰이 배경에 있다 돌아오면 WebRTC 연결이 소리 없이 끊겨 있는 경우가 있어요.
     → 로비 대기 중에는 몇 초마다 상태를 다시 요청하고, 응답이 없으면 조용히 다시 붙어요.
       다시 붙어도 계속 응답이 없으면(선생님 화면이 닫혔거나 꺼졌음) 방 종료 안내 화면으로. */
  var lastMsgAt = 0, lastSyncAt = 0, syncDueAt = 0, stale = false, recoverAt = 0, recoverStartedAt = 0, autoJoin = false;
  var SYNC_WAIT = 2200;      // 재요청 응답 대기 한도 (넘으면 끊긴 것)
  var BEAT_AFTER = 3000;     // 게임 진행 중에는 보드가 0.5초마다 tick 을 보내요 — 이만큼 조용하면 확인
  var PROBE_AFTER = 5000;    // 로비·정지·결과처럼 조용한 구간에서 상태 확인 주기
  var RECOVER_WAIT = 4000;   // 재연결 시도 후 다시 시도까지 기다리는 시간
  var GONE_AFTER = 9000;     // 다시 붙었는데도 이만큼 응답이 없으면 방이 닫힌 것으로
  var SESSION_KEY = 'chaeum-sketch-session';
  function saveSession() {
    try { if (me.roomCode && me.name) sessionStorage.setItem(SESSION_KEY, JSON.stringify({ room: me.roomCode, name: me.name })); } catch (e) { /* ignore */ }
  }
  function clearSession() { try { sessionStorage.removeItem(SESSION_KEY); } catch (e) { /* ignore */ } }
  function loadSession() {
    try {
      var o = JSON.parse(sessionStorage.getItem(SESSION_KEY) || 'null');
      if (o && o.room && o.name) return o;
    } catch (e) { /* ignore */ }
    return null;
  }

  var ST = null;            // 마지막으로 받은 board state
  var tick = null;          // { phase, leftMs, totalMs, no, at }
  var secret = null;        // { no, word, meaning, grp, ipa, say }
  var myCorrect = null;     // { pts, first }
  var wrongChoices = {};    // idx → 1
  var pendingChoiceIdx = null;
  var lastRoundNo = 0;
  var strokes = [];         // 화면에 그려진 스트로크들 (정규화 좌표)
  var typed = [];           // 직접 쓰기: 터치 패드로 누른 알파벳(대문자) 목록
  var pattern = null;       // 직접 쓰기: 글자 수 빈칸 패턴 ['_','_',' ','-', ...]

  var scribeCanvas, scribeCtx;   /* 맞히는 학생 폰은 그림 미러 캔버스가 없어요 (단어만 표시 · #99101) */
  var SW = 1000, SH = 625;       /* 캔버스 기본 해상도(비상용) — 실제 버퍼는 칸 크기에 맞춰 layoutCanvas() 가 잡아요 (#101732) */
  var paperAr = 0;               /* 이번 라운드 그림 종이의 가로÷세로 비율 — 칸에 처음 배치될 때 칸 비율로 정하고, 그리기 시작하면 유지 */
  var paperRect = null;          /* 버퍼 픽셀 안의 종이 사각형 { x, y, w, h } — 칸 비율이 종이와 다르면 contain 여백 */
  var paperSentAr = 0;           /* 보드에 마지막으로 알린 종이 비율 — 같은 값은 다시 보내지 않아요 */
  var portraitOk = false;        /* [세로로 계속하기] — 회전 잠금이 걸린 학생용 */
  var orientLockTried = false;   /* screen.orientation.lock('landscape') 는 지원 브라우저에서만 한 번 조용히 시도 */

  var tool = { color: '#2b2b33', size: PEN_SIZE };
  var drawing = false;
  var lastPt = null;
  var strokeSeq = 0;


  /* ---------------- 유틸 ---------------- */
  function cleanCode(v) {
    return String(v == null ? '' : v).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
  }

  function getClientId() {
    var key = 'chaeum-sketch-client';
    try {
      var v = sessionStorage.getItem(key);
      if (!v) { v = 's' + Net.randomId(9); sessionStorage.setItem(key, v); }
      return v;
    } catch (e) {
      return 's' + Net.randomId(9);
    }
  }

  function setJoinMsg(text, ok) {
    var el = $('#joinMsg');
    el.textContent = text || '';
    el.classList.toggle('is-ok', !!ok);
  }

  function setAnswerMsg(text, kind) {
    var el = $('#answerMsg');
    el.textContent = text || '';
    el.className = 'answer-msg' + (kind === 'ok' ? ' is-ok' : kind === 'bad' ? ' is-bad' : '');
  }

  function shakeEl(el) {
    if (!el) return;
    el.classList.remove('shake');
    void el.offsetWidth;
    el.classList.add('shake');
  }

  /* ---------------- 캔버스 페인팅 ----------------
     종이 사각형(paperRect) 안에 정규화 좌표(0~1)를 매핑해요. 가로 모드에서는 칸이 보드(16:10)와 거의 같은 비율이라
     종이가 칸을 꽉 채우고, 세로 플레이에서는 칸이 길쭉한 만큼 종이도 그 비율로 커져요. 보드는 같은 비율로 contain (#101732) */
  function paintSegment(ctx2, W, H, color, size, a, b) {
    var r = paperRect || { x: 0, y: 0, w: W, h: H };
    ctx2.save();
    if (color === 'erase') ctx2.globalCompositeOperation = 'destination-out';
    ctx2.strokeStyle = color;
    ctx2.fillStyle = color;
    ctx2.lineWidth = Math.max(1, size * r.w);
    ctx2.lineCap = 'round';
    ctx2.lineJoin = 'round';
    if (!b) {
      ctx2.beginPath();
      ctx2.arc(r.x + a[0] * r.w, r.y + a[1] * r.h, Math.max(1, size * r.w / 2), 0, Math.PI * 2);
      ctx2.fill();
    } else {
      ctx2.beginPath();
      ctx2.moveTo(r.x + a[0] * r.w, r.y + a[1] * r.h);
      ctx2.lineTo(r.x + b[0] * r.w, r.y + b[1] * r.h);
      ctx2.stroke();
    }
    ctx2.restore();
  }

  function paintStrokes(ctx2, W, H, list) {
    ctx2.clearRect(0, 0, W, H);
    for (var i = 0; i < list.length; i++) {
      var st = list[i];
      var pts = st.pts;
      if (!pts || !pts.length) continue;
      for (var j = 1; j < pts.length; j++) paintSegment(ctx2, W, H, st.color, st.size, pts[j - 1], pts[j]);
      if (pts.length === 1) paintSegment(ctx2, W, H, st.color, st.size, pts[0], null);
    }
  }

  function isScribeNow() {
    return !!(ST && ST.round && ST.round.scribeId === me.id);
  }

  function paint() {
    /* 출제자 화면(그림판)이 보일 때만 캔버스를 다시 그려요 — 맞히는 학생 폰은 캔버스 작업 0 */
    if (scribeCtx && !$('#subScribe').hidden) paintStrokes(scribeCtx, scribeCanvas.width, scribeCanvas.height, strokes);
    updateCanvasHints();
  }

  /* 출제자 그림칸 크기 맞춤 — 칸(CSS) 크기에 맞춰 버퍼를 잡고, 종이 비율(paperAr) 안에 contain 으로 그려요.
     · 아직 아무것도 안 그렸으면 종이 비율을 지금 칸 비율로 다시 잡아요(세로→가로 회전해도 안전).
     · 한 번 그리기 시작하면 종이 비율 고정 — 그린 뒤 회전해도 그림이 늘어나지 않아요. */
  function layoutCanvas(force) {
    if (!scribeCanvas || !scribeCtx) return;
    var box = scribeCanvas.getBoundingClientRect();
    if (box.width < 8 || box.height < 8) return;   /* 숨겨진 동안에는 아무것도 안 함 */
    var boxAr = box.width / box.height;
    var arChanged = false;
    if (!paperAr || !strokes.length) {
      var nextAr = Math.round(boxAr * 1000) / 1000;
      if (!paperAr || Math.abs(nextAr - paperAr) > 0.004) { paperAr = nextAr; arChanged = true; }
    }
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var bw = Math.max(8, Math.round(box.width * dpr));
    var bh = Math.max(8, Math.round(box.height * dpr));
    var bufChanged = (scribeCanvas.width !== bw || scribeCanvas.height !== bh);
    if (bufChanged) { scribeCanvas.width = bw; scribeCanvas.height = bh; }
    var w = bw, h = bh, x = 0, y = 0;
    if (paperAr && Math.abs(boxAr - paperAr) > 0.002) {
      if (boxAr > paperAr) { w = bh * paperAr; x = (bw - w) / 2; }
      else { h = bw / paperAr; y = (bh - h) / 2; }
    }
    paperRect = { x: x, y: y, w: w, h: h };
    if (bufChanged || arChanged || force) paint();
    if (isScribeNow() && net && joined && Math.abs(paperAr - paperSentAr) > 0.0005) {
      paperSentAr = paperAr;
      net.send({ t: 'paper', ar: paperAr });
    }
  }
  var layoutRaf = 0;
  function queueLayout() {
    if (layoutRaf) return;
    layoutRaf = requestAnimationFrame(function () { layoutRaf = 0; layoutCanvas(false); });
  }

  function updateCanvasHints() {
    var sh = $('#scribeCanvasHint');
    if (sh) sh.hidden = strokes.length > 0 || !(ST && ST.phase === 'playing');
  }

  /* ---------------- 가로 플레이 · 회전 안내 (#101732) ---------------- */
  function isLandscapeNow() {
    return !!(window.matchMedia && window.matchMedia('(orientation: landscape)').matches);
  }
  function setPortraitOk(v) {
    portraitOk = !!v;
    document.body.classList.toggle('portrait-ok', portraitOk);
    try {
      if (portraitOk) sessionStorage.setItem('chaeum-sketch-portrait-ok', '1');
      else sessionStorage.removeItem('chaeum-sketch-portrait-ok');
    } catch (e) { /* ignore */ }
  }
  function onViewportChange() {
    if (isLandscapeNow() && portraitOk) setPortraitOk(false);   /* 한 번이라도 가로로 돌리면 다음엔 다시 안내해요 */
    queueLayout();
  }
  function tryLockLandscape() {
    /* 안드로이드 Chrome(전체화면) 등 지원 브라우저에서만 조용히 시도 — iOS Safari 등 미지원은 그냥 회전 안내로 유도 */
    try {
      if (!window.screen || !screen.orientation || typeof screen.orientation.lock !== 'function') return;
      var p = screen.orientation.lock('landscape');
      if (p && typeof p.catch === 'function') p.catch(function () { /* 미지원·거부 — 무시 */ });
    } catch (e) { /* ignore */ }
  }
  function clearPlayBody() {
    document.body.classList.remove('is-play');
    document.body.classList.remove('is-paused');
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
    $('#btnJoin').disabled = true;

    net = Net.join(code, me.id, {
      onMessage: onHostMessage,
      onTransport: function () { /* 전송 상태 표시는 생략 */ },
      onPeerOpen: function () { resendJoin(); }
    });
    sendJoin();

    clearTimeout(joinTimer);
    joinTimer = setTimeout(function () {
      if (!joined && net) {
        try { net.close(); } catch (e) { /* ignore */ }
        net = null;
        $('#btnJoin').disabled = false;
        clearSession();
        setJoinMsg(autoJoin
          ? '선생님 화면과 다시 연결하지 못했어요. 방 코드를 확인하고 [방 입장]을 눌러 주세요.'
          : '방을 찾을 수 없어요. 방 코드를 확인하거나 선생님께 다시 물어봐 주세요.');
        autoJoin = false;
      }
    }, 6000);
  }

  function resendJoin() {
    if (net && !closedFlag) sendJoin();
  }

  function teardownNet(sendLeave) {
    clearTimeout(joinTimer);
    if (net) {
      if (sendLeave) { try { net.send({ t: 'leave' }); } catch (e) { /* ignore */ } }
      try { net.close(); } catch (e) { /* ignore */ }
      net = null;
    }
    joined = false;
    stale = false; syncDueAt = 0;
  }

  function backToJoin() {
    teardownNet(false);
    closedFlag = false;
    autoJoin = false;
    orientLockTried = false;
    clearPlayBody();
    clearSession();
    ST = null; tick = null; secret = null; myCorrect = null; wrongChoices = {}; strokes = []; lastRoundNo = 0;
    $('#panelRoom').hidden = true;
    $('#panelJoin').hidden = false;
    $('#inputRoom').value = '';
    $('#inputName').value = me.name || '';
    $('#btnJoin').disabled = false;
    setJoinMsg('');
  }

  function onRoomClosed(reason) {
    if (closedFlag) return;
    closedFlag = true;
    autoJoin = false;
    clearPlayBody();
    clearSession();
    teardownNet(false);
    ST = null; tick = null; secret = null;
    $('#panelJoin').hidden = true;
    $('#panelRoom').hidden = false;
    ['subLobby', 'subScribe', 'subGuess', 'subReveal', 'subResult'].forEach(function (id) { $('#' + id).hidden = true; });
    $('#pauseVeil').hidden = true;
    $('#subClosed').hidden = false;
    $('#meChip').hidden = true;
    if (reason === 'new_room') {
      $('#closedTitle').textContent = '새 방이 만들어졌어요';
      $('#closedText').textContent = '선생님이 새 방을 열었어요. 새 방 코드를 받아 다시 입장해 주세요.';
    } else if (reason === 'host_left') {
      $('#closedTitle').textContent = '선생님이 방을 종료했어요';
      $('#closedText').textContent = '선생님의 칠판 화면이 닫혔어요. 다시 시작되면 새 방 코드로 입장해 주세요.';
    } else {
      $('#closedTitle').textContent = '선생님이 방을 종료했어요';
      $('#closedText').textContent = '선생님이 방을 정리했어요. 새 방 코드를 받아 다시 입장해 주세요.';
    }
  }

  function onRoomFull() {
    teardownNet(true);
    autoJoin = false;
    clearSession();
    $('#btnJoin').disabled = false;
    setJoinMsg('방이 가득 찼어요. 선생님께 알려 주세요.');
  }

  /* ---------------- 호스트 메시지 ---------------- */
  function onHostMessage(msg) {
    lastMsgAt = now();
    syncDueAt = 0;
    if (stale) stale = false;
    switch (msg.t) {
      case 'state':
        joined = true;
        autoJoin = false;
        clearTimeout(joinTimer);
        $('#btnJoin').disabled = false;
        saveSession();
        applyState(msg.state);
        break;
      case 'pong':
        joined = true;
        autoJoin = false;
        clearTimeout(joinTimer);
        $('#btnJoin').disabled = false;
        saveSession();
        break;
      case 'secret':
        secret = msg;
        if (ST && ST.round && msg.no === ST.round.no) renderSecret();
        break;
      case 'tick':
        tick = { phase: msg.phase, leftMs: msg.leftMs, totalMs: msg.totalMs, no: msg.no, at: now() };
        applyTick();
        break;
      case 'answer_result':
        onAnswerResult(msg);
        break;
      case 'draw':
        applyDraw(msg);
        break;
      case 'undo':
        applyUndo(msg.id);
        break;
      case 'clear':
        if (!isScribeNow()) break;
        strokes = [];
        paint();
        break;
      case 'canvas_snapshot':
        /* 다시 붙은 출제자 폰에만 그림을 복원해요 (맞히는 학생 폰은 그림을 받지 않아요) */
        if (!isScribeNow()) break;
        strokes = (msg.strokes || []).map(function (s) {
          return { id: s.id, color: s.color, size: s.size, pts: (s.pts || []).map(function (p) { return [p[0], p[1]]; }) };
        });
        if (msg.ar) { var snappedAr = Number(msg.ar); if (isFinite(snappedAr) && snappedAr > 0) paperAr = snappedAr; }   /* 보드가 쓰던 종이 비율 그대로 이어서 */
        layoutCanvas(true);
        break;
      case 'room_closed':
        onRoomClosed(msg.reason);
        break;
      case 'room_full':
        onRoomFull();
        break;
    }
  }

  /* ---------------- 상태 동기화 · 자동 재연결 ---------------- */
  function sendSyncReq() {
    if (!joined || !net) return;
    try { net.send({ t: 'sync_req' }); } catch (e) { /* ignore */ }
    lastSyncAt = now();
    if (!syncDueAt) syncDueAt = now() + SYNC_WAIT;
  }
  function sendPing() {
    if (!joined || !net) return;
    try { net.send({ t: 'ping' }); } catch (e) { /* ignore */ }
    lastSyncAt = now();
    if (!syncDueAt) syncDueAt = now() + SYNC_WAIT;
  }
  function recoverConnection() {
    if (!joined || !me.roomCode || !me.name || closedFlag) return;
    var t = now();
    if (!stale) { stale = true; recoverStartedAt = t; }
    recoverAt = t; syncDueAt = 0; lastMsgAt = t;
    var old = net; net = null;
    if (old) { try { old.close(); } catch (e) { /* ignore */ } }
    net = Net.join(me.roomCode, me.id, {
      onMessage: onHostMessage,
      onTransport: function () { /* 전송 상태 표시는 생략 */ },
      onPeerOpen: function () { resendJoin(); }
    });
    // 같은 clientId·이름으로 다시 join → 보드가 기존 자리·점수 그대로 이어서 현재 라운드를 내려 줘요
    sendJoin();
  }
  function onResume() {
    if (!joined || !net || closedFlag) return;
    if (document.hidden) return;
    if (stale) return;                       // 이미 다시 붙는 중
    if (now() - lastMsgAt > 12000) { recoverConnection(); return; }
    syncDueAt = 0;
    sendSyncReq();
  }

  function resetRoundLocal(newRound) {
    /* 새 라운드의 secret 이 이미 도착했으면 유지 (secret → state 순서로 올 수 있음) */
    if (!newRound || !secret || secret.no !== newRound.no) secret = null;
    myCorrect = null;
    wrongChoices = {};
    pendingChoiceIdx = null;
    strokes = [];
    paperAr = 0;            /* 새 라운드 = 새 종이 — 지금 칸 비율로 다시 (가로면 보드 16:10 그대로, 세로면 그 비율) */
    paperRect = null;
    paperSentAr = 0;
    tick = null;
    typed = [];
    pattern = null;
    drawing = false;
    lastPt = null;
    var inp = $('#inputAnswer');
    if (inp) { inp.value = ''; inp.disabled = false; }
    var sb = $('#btnSubmit');
    if (sb) sb.disabled = false;
    setAnswerMsg('');
    $('#answeredBanner').hidden = true;
    paint();
  }

  function applyState(state) {
    var prev = ST;
    ST = state;

    me.team = 0;
    (state.players || []).forEach(function (p) {
      if (p.id === me.id) { me.team = p.team || 0; me.name = p.name; }
    });

    var r = state.round;
    var rno = r ? r.no : 0;
    if (rno !== lastRoundNo) resetRoundLocal(r);
    lastRoundNo = rno;
    pattern = (r && r.difficulty !== 'choice' && Array.isArray(r.pattern)) ? r.pattern : null;

    tick = r ? { phase: state.phase, leftMs: r.leftMs || 0, totalMs: r.totalMs || 1, no: r.no, at: now() } : null;

    var chip = $('#meChip');
    chip.hidden = false;
    chip.textContent = me.name + (state.settings.mode === 'team' && me.team ? ' · ' + me.team + '팀' : '');

    render();

  }

  function onAnswerResult(msg) {
    if (ST && ST.round && msg.no != null && msg.no !== ST.round.no) return;
    if (msg.ok) {
      myCorrect = { pts: msg.pts, first: !!msg.first };
      pendingChoiceIdx = null;
      setAnswerMsg(msg.first ? '첫 정답! +' + msg.pts + '점 · 출제자도 +1점!' : '정답! +' + msg.pts + '점', 'ok');
    } else {
      if (pendingChoiceIdx != null) { wrongChoices[pendingChoiceIdx] = 1; pendingChoiceIdx = null; }
      setAnswerMsg('아직 아니에요! 다시 한번 생각해 봐요.', 'bad');
      shakeEl(ST && ST.round && ST.round.difficulty === 'choice' ? $('#answerChoice') : $('#answerWrite'));
    }
    if (ST && ST.phase === 'playing') renderGuess(ST);
  }

  /* 맞히는 학생 폰은 그림을 미러하지 않아요 (칠판만 보고, 폰에는 단어만) — 받아도 버려 CPU·발열 ↓ */
  function applyDraw(msg) {
    if (!isScribeNow() || $('#subScribe').hidden || !scribeCtx) return;
    if (!Array.isArray(msg.p) || msg.p.length < 2) return;
    var st = null;
    for (var i = strokes.length - 1; i >= 0; i--) if (strokes[i].id === msg.id) { st = strokes[i]; break; }
    var pts = (Array.isArray(msg.ps) && msg.ps.length) ? msg.ps : [msg.p];
    var isNew = false;
    if (!st) { st = { id: msg.id, color: msg.color, size: msg.size, pts: [] }; strokes.push(st); isNew = true; }
    for (var k = 0; k < pts.length; k++) {
      if (!Array.isArray(pts[k]) || pts[k].length < 2) continue;
      var pt = [pts[k][0], pts[k][1]];
      st.pts.push(pt);
      if (isNew || st.pts.length === 1) paintSegment(scribeCtx, scribeCanvas.width, scribeCanvas.height, st.color, st.size, pt, null);
      else paintSegment(scribeCtx, scribeCanvas.width, scribeCanvas.height, st.color, st.size, st.pts[st.pts.length - 2], pt);
    }
    updateCanvasHints();
  }

  function applyUndo(id) {
    if (!isScribeNow()) return;
    for (var i = strokes.length - 1; i >= 0; i--) {
      if (strokes[i].id === id) { strokes.splice(i, 1); break; }
    }
    paint();
  }

  /* ---------------- 렌더링 ---------------- */
  var lastSubKey = '';

  function render() {
    var state = ST;
    if (!state) return;
    var phase = state.phase;
    var r = state.round;
    var isScribe = !!(r && r.scribeId === me.id);

    $('#panelJoin').hidden = true;
    $('#panelRoom').hidden = false;

    var subs = [$('#subLobby'), $('#subScribe'), $('#subGuess'), $('#subReveal'), $('#subResult'), $('#subClosed')];
    subs.forEach(function (el) { el.hidden = true; });
    $('#pauseVeil').hidden = phase !== 'paused';
    /* 🎮 게임 시작 후(플레이·일시정지)에만 가로 플레이 레이아웃·세로 회전 안내를 켜요 — 로비·정답 공개·결과는 기존 세로 그대로 */
    var inPlay = (phase === 'playing' || phase === 'paused');
    document.body.classList.toggle('is-play', inPlay);
    document.body.classList.toggle('is-paused', phase === 'paused');
    if (inPlay && !orientLockTried) { orientLockTried = true; tryLockLandscape(); }

    var subKey = phase + '|' + (isScribe ? 's' : 'g') + '|' + (r ? r.no : 0);
    if (subKey !== lastSubKey) {
      lastSubKey = subKey;
      if (phase !== 'paused') { try { window.scrollTo(0, 0); } catch (e) { /* ignore */ } }
    }

    if (phase === 'lobby') {
      $('#subLobby').hidden = false;
      renderLobby();
    } else if (phase === 'playing' || phase === 'paused') {
      if (isScribe) { $('#subScribe').hidden = false; renderScribe(); paint(); }
      else { $('#subGuess').hidden = false; renderGuess(state); }
    } else if (phase === 'reveal') {
      $('#subReveal').hidden = false;
      renderReveal(state);
    } else if (phase === 'result') {
      $('#subResult').hidden = false;
      renderResult(state);
    }
    updateCanvasHints();
    applyTick();
  }

  function renderLobby() {
    var state = ST;
    $('#lobbyRoomCode').textContent = state.roomCode || me.roomCode;
    $('#lobbyMeName').textContent = me.name;
    var tb = $('#lobbyMeTeam');
    if (state.settings.mode === 'team' && me.team) {
      tb.hidden = false;
      tb.textContent = me.team + '팀';
      tb.className = 'team-badge t' + me.team;
    } else tb.hidden = true;

    var conn = (state.players || []).filter(function (p) { return p.connected; });
    $('#lobbyWaitText').textContent = conn.length < 2
      ? '다른 친구들이 입장하기를 기다리는 중... (' + conn.length + '명 입장)'
      : '선생님이 게임을 시작하기를 기다리는 중... (' + conn.length + '명 입장)';
    $('#lobbyRoster').innerHTML = conn.map(function (p) {
      var cls = (p.id === me.id ? 'me ' : '') + (state.settings.mode === 'team' && p.team ? 't' + p.team : '');
      return '<li class="' + cls.trim() + '">' + esc(p.name) +
        (state.settings.mode === 'team' && p.team ? ' · ' + p.team + '팀' : '') +
        (p.id === me.id ? ' (나)' : '') + '</li>';
    }).join('');
  }

  function renderSecret() {
    if (!secret) {
      $('#scribeWord').textContent = '...';
      $('#scribeHint').hidden = true;
      $('#scribeChips').innerHTML = '';
      return;
    }
    $('#scribeWord').textContent = secret.word;
    var hint = $('#scribeHint');
    if (secret.meaning) {
      hint.textContent = '뜻: ' + secret.meaning;
      hint.hidden = false;
    } else {
      hint.hidden = true;
    }
    var chips = [];
    if (secret.grp) chips.push('<span class="chip chip-soft">' + esc(secret.grp) + '</span>');
    if (secret.ipa) chips.push('<span class="chip chip-soft">' + esc(secret.ipa) + '</span>');
    if (!secret.meaning && !secret.grp && !secret.ipa) chips.push('<span class="chip chip-soft">뜻 힌트 없음</span>');
    $('#scribeChips').innerHTML = chips.join('');
  }

  function renderScribe() {
    renderSecret();
    layoutCanvas(true);   /* 칸 크기·종이 비율을 먼저 맞추고 그린 획까지 다시 (가로↔세로 전환 즉시 반영 · #101732) */
  }

  function renderGuess(state) {
    var r = state.round;
    if (!r) return;
    var gpEl = $('#subGuess');
    var modeKey = r.difficulty === 'choice' ? 'choice' : 'write';
    if (gpEl.getAttribute('data-mode') !== modeKey) gpEl.setAttribute('data-mode', modeKey);   /* 가로 레이아웃 분기(#101732) */
    $('#guessScribe').textContent = r.scribeName || '?';
    $('#guessRound').textContent = '라운드 ' + r.no;

    var mine = myCorrect;
    if (!mine) {
      (r.correct || []).forEach(function (c) { if (c.id === me.id) mine = { pts: c.pts, first: c.pts === 2 }; });
    }
    var answered = !!mine;

    var choiceEl = $('#answerChoice'), writeEl = $('#answerWrite');
    if (r.difficulty === 'choice' && Array.isArray(r.options)) {
      choiceEl.hidden = false;
      writeEl.hidden = true;
      choiceEl.innerHTML = r.options.map(function (opt, i) {
        var cls = 'choice-btn' + (wrongChoices[i] ? ' is-wrong' : '');
        return '<button type="button" class="' + cls + '" data-choice="' + i + '"' +
          (answered || wrongChoices[i] ? ' disabled' : '') + '>' + esc(opt) + '</button>';
      }).join('');
    } else {
      choiceEl.hidden = true;
      writeEl.hidden = false;
      choiceEl.innerHTML = '';
      if (!pattern) pattern = Array.isArray(r.pattern) ? r.pattern : [];
      renderWritePad(answered);
    }

    var banner = $('#answeredBanner');
    banner.hidden = !answered;
    if (answered) {
      $('#answeredText').textContent = '정답! +' + mine.pts + '점' + (mine.first ? ' · 첫 정답!' : '');
    }
    paint();
  }

  function renderReveal(state) {
    var r = state.round;
    if (!r) return;
    $('#pRevealWord').textContent = r.word || '';
    var mEl = $('#pRevealMeaning');
    if (r.meaning) { mEl.textContent = r.meaning; mEl.hidden = false; } else mEl.hidden = true;
    var chips = [];
    if (r.grp) chips.push('<span class="chip chip-soft">' + esc(r.grp) + '</span>');
    if (r.ipa) chips.push('<span class="chip chip-soft">' + esc(r.ipa) + '</span>');
    $('#pRevealChips').innerHTML = chips.join('');

    var mine = null;
    (r.correct || []).forEach(function (c, i) { if (c.id === me.id) mine = { pts: c.pts, ord: i + 1 }; });
    var mineEl = $('#pRevealMine');
    if (mine) {
      mineEl.className = 'my-result is-ok';
      mineEl.textContent = (mine.ord === 1 ? '첫 정답! ' : '정답! ') + '+' + mine.pts + '점';
    } else if (r.scribeId === me.id) {
      mineEl.className = 'my-result is-scribe';
      mineEl.textContent = r.scribeBonus ? '출제자 보너스 +' + r.scribeBonus + '점' : '출제자였어요! 다음엔 꼭 맞혀 봐요';
    } else {
      mineEl.className = 'my-result is-no';
      mineEl.textContent = r.reason === 'timeout' ? '아쉬워요! 시간 초과' : '아쉬워요! 다음엔 맞힐 수 있어요';
    }

    var html = '';
    (r.correct || []).forEach(function (c, i) {
      html += '<li><span class="rk ' + (i === 0 ? 'r1' : i === 1 ? 'r2' : 'r3') + '">' + (i === 0 ? '첫 정답' : (i + 1) + '번째') + '</span>' +
        '<span>' + esc(c.name) + '</span><span class="pts">+' + c.pts + '점</span></li>';
    });
    if (r.scribeBonus) {
      html += '<li><span class="rk scribe">출제자</span><span>' + esc(r.scribeName) + '</span><span class="pts">+' + r.scribeBonus + '점</span></li>';
    }
    if (!html) html = '<li class="none">아무도 못 맞혔어요</li>';
    $('#pRevealList').innerHTML = html;
  }

  function renderResult(state) {
    var isTeam = state.settings.mode === 'team';
    var rows = [];
    if (isTeam) {
      var n = Math.max(2, Math.min(4, state.settings.teams || 2));
      for (var t = 1; t <= n; t++) rows.push({ name: t + '팀', score: 0, members: [], me: false });
      state.players.forEach(function (p) {
        if (p.team >= 1 && p.team <= n) {
          rows[p.team - 1].score += p.score;
          rows[p.team - 1].members.push(p.name + ' ' + p.score + '점');
          if (p.id === me.id) rows[p.team - 1].me = true;
        }
      });
      rows.sort(function (a, b) { return b.score - a.score; });
    } else {
      rows = state.players.slice()
        .sort(function (a, b) { return b.score - a.score; })
        .map(function (p) { return { name: p.name, score: p.score, members: [], me: p.id === me.id }; });
    }
    $('#pResultList').innerHTML = rows.map(function (row, i) {
      return '<li class="result-row' + (i < 3 ? ' r' + (i + 1) : '') + '">' +
        '<span class="rank">' + (i + 1) + '</span>' +
        '<span class="nm">' + esc(row.name) + (row.me ? ' (나)' : '') +
          (row.members.length ? '<br><span class="members">' + esc(row.members.join(' · ')) + '</span>' : '') +
        '</span>' +
        '<span class="sc">' + row.score + '점</span></li>';
    }).join('') || '<li class="result-row"><span class="nm">결과가 없어요</span></li>';
  }

  function applyTick() {
    if (!ST || !ST.round) return;
    var left = 0, total = 1;
    if (tick && tick.no === ST.round.no) {
      total = tick.totalMs || ST.round.totalMs || 1;
      if (ST.phase === 'paused' || ST.phase === 'reveal' || ST.phase === 'result') left = tick.leftMs;
      else left = Math.max(0, tick.leftMs - (now() - tick.at));
    } else if (tick) {
      total = tick.totalMs || ST.round.totalMs || 1;
      left = tick.leftMs;
    }
    var sec = Math.max(0, Math.ceil(left / 1000));
    var warn = sec <= 10 && left > 0 && ST.phase === 'playing';

    ['scribeTimer', 'guessTimer'].forEach(function (id) {
      var el = document.getElementById(id);
      var s = String(sec);
      if (el && el.textContent !== s) el.textContent = s;   /* 같은 숫자로 DOM 갱신 반복 안 함 */
    });
    ['scribeTimerPill', 'guessTimerPill'].forEach(function (id) {
      var pill = document.getElementById(id);
      if (!pill) return;
      pill.classList.toggle('is-warn', warn);
      pill.classList.toggle('is-stopped', ST.phase === 'paused');
    });
    var psec = document.getElementById('pRevealSec');
    if (psec) { var ps = String(sec); if (psec.textContent !== ps) psec.textContent = ps; }
  }

  /* ---------------- 출제자 그림판 ---------------- */
  function canDraw() {
    return !!(ST && ST.phase === 'playing' && ST.round && ST.round.scribeId === me.id);
  }

  function canvasPoint(ev) {
    /* 손가락 위치를 '종이 사각형(paperRect)' 기준 0~1 좌표로 — 칸에 여백(contain)이 있어도 정확히 그 자리에 찍혀요 */
    var box = scribeCanvas.getBoundingClientRect();
    var r = paperRect || { x: 0, y: 0, w: scribeCanvas.width || SW, h: scribeCanvas.height || SH };
    var bw = scribeCanvas.width || SW, bh = scribeCanvas.height || SH;
    var px = box.width ? (ev.clientX - box.left) * (bw / box.width) : 0;
    var py = box.height ? (ev.clientY - box.top) * (bh / box.height) : 0;
    var x = r.w ? (px - r.x) / r.w : 0;
    var y = r.h ? (py - r.y) / r.h : 0;
    return [
      Math.round(Math.max(0, Math.min(1, x)) * 10000) / 10000,
      Math.round(Math.max(0, Math.min(1, y)) * 10000) / 10000
    ];
  }

  /* 색 고르기 즉시 반영 (#99102) : pointerdown 핸들러가 tool.color·스와치 활성 클래스를 0ms 로 바꿉니다.
     예전엔 click 만 써서 iOS 탭 대기(더블탭 확대 판정) + CSS .1s transition 만큼 늦게 바뀌었고,
     색을 고른 직후 바로 그으면 첫 획이 예전 색으로 나가는 일도 있었어요. */
  var drawQueue = null, drawRaf = 0;
  function sendDrawNow(st, pt) {
    if (!net) return;
    net.send({ t: 'draw', id: st.id, color: st.color, size: st.size, p: pt, ar: paperAr || 0 });
  }
  /* pointermove 는 초당 60~120번 와요 — 점을 모아서 프레임(≈16ms)마다 한 번만 보내요.
     (메인 스레드·데이터 채널이 밀려 색 버튼·그리기 반응이 늦어지는 것을 막음) */
  function queueDraw(st, pt) {
    if (!net) return;
    if (!drawQueue || drawQueue.id !== st.id) drawQueue = { id: st.id, color: st.color, size: st.size, pts: [] };
    drawQueue.pts.push(pt);
    if (!drawRaf) drawRaf = requestAnimationFrame(flushDraw);
  }
  function flushDraw() {
    if (drawRaf) { cancelAnimationFrame(drawRaf); drawRaf = 0; }
    var q = drawQueue; drawQueue = null;
    if (!q || !net || !q.pts.length) return;
    var msg = { t: 'draw', id: q.id, color: q.color, size: q.size, p: q.pts[q.pts.length - 1], ar: paperAr || 0 };
    if (q.pts.length > 1) msg.ps = q.pts;
    net.send(msg);
  }

  function onPointerDown(ev) {
    if (!canDraw()) return;
    if (ev.pointerType === 'mouse' && ev.button !== 0) return;
    ev.preventDefault();
    try { scribeCanvas.setPointerCapture(ev.pointerId); } catch (e) { /* ignore */ }
    drawing = true;
    document.body.classList.add('is-drawing');
    strokeSeq += 1;
    var id = me.id + '-' + (ST.round ? ST.round.no : 0) + '-' + strokeSeq;
    lastPt = canvasPoint(ev);
    var st = { id: id, color: tool.color, size: tool.size, pts: [lastPt] };
    strokes.push(st);
    paintSegment(scribeCtx, scribeCanvas.width, scribeCanvas.height, st.color, st.size, lastPt, null);
    sendDrawNow(st, lastPt);
    updateCanvasHints();
  }

  function onPointerMove(ev) {
    if (!drawing) return;
    if (!canDraw()) { drawing = false; lastPt = null; document.body.classList.remove('is-drawing'); return; }
    ev.preventDefault();
    var pt = canvasPoint(ev);
    if (lastPt && Math.abs(pt[0] - lastPt[0]) < 0.0012 && Math.abs(pt[1] - lastPt[1]) < 0.0012) return;
    var st = strokes[strokes.length - 1];
    if (!st) return;
    st.pts.push(pt);
    paintSegment(scribeCtx, scribeCanvas.width, scribeCanvas.height, st.color, st.size, lastPt, pt);
    lastPt = pt;
    queueDraw(st, pt);
  }

  function onPointerUp(ev) {
    if (!drawing) return;
    drawing = false;
    lastPt = null;
    document.body.classList.remove('is-drawing');
    flushDraw();   /* 마지막 점까지 바로 전송 */
    try { scribeCanvas.releasePointerCapture(ev.pointerId); } catch (e) { /* ignore */ }
  }

  /* ---------------- 정답 제출 ---------------- */
  function submitAnswer(text) {
    if (!ST || ST.phase !== 'playing' || !ST.round || !net) return;
    if (ST.round.scribeId === me.id) return;
    var mine = myCorrect || (ST.round.correct || []).some(function (c) { return c.id === me.id; });
    if (mine) return;
    net.send({ t: 'answer', text: text, no: ST.round.no });
  }

  function onChoiceClick(ev) {
    var btn = ev.target && ev.target.closest ? ev.target.closest('[data-choice]') : null;
    if (!btn || btn.disabled) return;
    if (!ST || ST.phase !== 'playing' || !ST.round || ST.round.scribeId === me.id) return;
    var idx = parseInt(btn.getAttribute('data-choice'), 10);
    if (!ST.round.options || !ST.round.options[idx]) return;
    pendingChoiceIdx = idx;
    setAnswerMsg('');
    submitAnswer(ST.round.options[idx]);
  }

  /* ---------------- 직접 쓰기: A~Z 알파벳 터치 패드 + 글자 수 빈칸 ---------------- */
  function letterSlots() {
    if (!pattern) return 0;
    var n = 0;
    for (var i = 0; i < pattern.length; i++) if (pattern[i] === '_') n++;
    return n;
  }

  function writeActive() {
    return !!(ST && ST.phase === 'playing' && ST.round && ST.round.difficulty !== 'choice' && $('#subGuess') && !$('#subGuess').hidden);
  }

  function isAnswered() {
    if (!ST || !ST.round) return false;
    if (myCorrect) return true;
    return (ST.round.correct || []).some(function (c) { return c.id === me.id; });
  }

  /* 누른 알파벳을 빈칸 순서대로 채워 완성한 문자열 (예: ['I','C','E','C','R','E','A','M'] → "ICE CREAM") */
  function displayTyped() {
    if (!pattern || !pattern.length) return typed.join('');
    var out = '', k = 0;
    for (var i = 0; i < pattern.length; i++) {
      var p = pattern[i];
      if (p === '_') {
        if (k < typed.length) out += typed[k];
        k++;
      } else {
        out += p;
      }
    }
    return out.replace(/\s+$/, '');
  }

  function renderWritePad(answered) {
    var slots = letterSlots();
    var row = $('#blankRow');
    var html = '';
    var k = 0;
    if (pattern && pattern.length) {
      for (var i = 0; i < pattern.length; i++) {
        var p = pattern[i];
        if (p === ' ') { html += '<span class="blank-gap" aria-hidden="true"></span>'; continue; }
        if (p === '-') { html += '<span class="blank-box blank-dash" aria-hidden="true">-</span>'; continue; }
        var ch = typed[k];
        html += '<span class="blank-box' + (ch ? ' is-filled' : '') + '">' + (ch ? esc(ch) : '') + '</span>';
        k++;
      }
    } else {
      html = '<span class="blank-empty">알파벳을 눌러 스펠링을 만들어 보세요</span>';
    }
    row.innerHTML = html;

    var inp = $('#inputAnswer');
    inp.value = displayTyped();
    inp.disabled = !!answered;

    var complete = slots > 0 && typed.length >= slots;
    var locked = !!answered || complete;
    $('#alphaPad').classList.toggle('is-locked', locked);
    $$('#alphaPad .key').forEach(function (b) { b.disabled = locked; });
    $('#btnPadBack').disabled = !!answered || typed.length === 0;
    $('#btnPadClear').disabled = !!answered || typed.length === 0;
    $('#btnSubmit').disabled = !!answered;
    $('#btnSubmit').classList.toggle('is-ready', complete && !answered);
  }

  function pressLetter(ch) {
    if (!writeActive() || isAnswered()) return;
    ch = String(ch || '').toUpperCase();
    if (!/^[A-Z]$/.test(ch)) return;
    if (typed.length >= letterSlots()) return;
    typed.push(ch);
    setAnswerMsg('');
    renderWritePad(false);
  }

  function pressBack() {
    if (!writeActive() || isAnswered()) return;
    if (!typed.length) return;
    typed.pop();
    renderWritePad(false);
  }

  function pressClear() {
    if (!writeActive() || isAnswered()) return;
    typed = [];
    setAnswerMsg('');
    renderWritePad(false);
  }

  function submitWrite() {
    if (!ST || ST.phase !== 'playing' || !ST.round) return;
    var slots = letterSlots();
    if (slots > 0 && typed.length < slots) {
      setAnswerMsg('빈칸을 모두 채운 뒤 [정답!]을 눌러 주세요.', 'bad');
      return;
    }
    var text = displayTyped();
    if (!String(text || '').trim()) { setAnswerMsg('알파벳을 눌러 스펠링을 만들어 보세요!', 'bad'); return; }
    pendingChoiceIdx = null;
    submitAnswer(text);
  }

  /* ---------------- 초기화 ---------------- */
  function init() {
    me.id = getClientId();
    scribeCanvas = $('#scribeCanvas');
    scribeCtx = scribeCanvas.getContext('2d');
    /* 맞히는 학생 폰에는 그림 미러 캔버스가 없어요 (index.html 에서 제거 · #99101) */

    /* 📐 출제자 그림칸 크기 추적 — 회전(가로↔세로)·창 크기 변화·패널 등장에 맞춰 버퍼와 종이 비율을 다시 (#101732) */
    if (window.ResizeObserver) {
      try { new ResizeObserver(function () { queueLayout(); }).observe(scribeCanvas); } catch (e) { /* ignore */ }
    }
    window.addEventListener('resize', onViewportChange);
    window.addEventListener('orientationchange', function () {
      onViewportChange();
      setTimeout(function () { layoutCanvas(true); }, 120);
      setTimeout(function () { layoutCanvas(true); }, 420);   /* iOS Safari 는 회전 직후 크기 반영이 조금 늦어요 */
    });
    try { portraitOk = sessionStorage.getItem('chaeum-sketch-portrait-ok') === '1'; } catch (e) { portraitOk = false; }
    document.body.classList.toggle('portrait-ok', portraitOk);

    var params = new URLSearchParams(location.search);
    if (params.get('room')) $('#inputRoom').value = cleanCode(params.get('room'));
    try {
      var savedName = sessionStorage.getItem('chaeum-sketch-name');
      if (savedName) $('#inputName').value = savedName;
    } catch (e) { /* ignore */ }

    $('#btnJoin').addEventListener('click', function () {
      try { sessionStorage.setItem('chaeum-sketch-name', $('#inputName').value.trim().slice(0, 10)); } catch (e) { /* ignore */ }
      doJoin();
    });
    $('#inputRoom').addEventListener('keydown', function (ev) { if (ev.key === 'Enter') $('#inputName').focus(); });
    $('#inputName').addEventListener('keydown', function (ev) { if (ev.key === 'Enter') $('#btnJoin').click(); });
    $('#inputRoom').addEventListener('input', function () {
      var el = $('#inputRoom');
      el.value = cleanCode(el.value);
    });
    $('#btnBackToJoin').addEventListener('click', backToJoin);
    /* 📱 세로 회전 안내에서 '세로로 계속하기' — 회전 잠금 걸린 학생은 세로 플레이(그림칸 확대)로 이어가요 */
    var btnPortraitOk = $('#btnPortraitOk');
    if (btnPortraitOk) btnPortraitOk.addEventListener('click', function () { setPortraitOk(true); queueLayout(); });

    /* 출제자 도구 — 색은 손끝이 닿는 즉시(pointerdown) 바꿔요 (탭 지연 0ms · #99102) */
    function pickColor(btn) {
      var c = btn.getAttribute('data-color');
      if (!c || tool.color === c) return;
      tool.color = c;
      tool.size = c === 'erase' ? ERASER_SIZE : PEN_SIZE;
      var all = $$('#palette .swatch');
      for (var i = 0; i < all.length; i++) all[i].classList.toggle('is-active', all[i] === btn);
    }
    $$('#palette .swatch').forEach(function (btn) {
      if (window.PointerEvent) {
        btn.addEventListener('pointerdown', function (ev) {
          if (ev.pointerType === 'mouse' && ev.button !== 0) return;
          ev.preventDefault();   /* 300ms 탭 대기·고스트 클릭·포커스 이동 차단 */
          pickColor(btn);
        }, { passive: false });
      } else {
        /* PointerEvent 가 없는 아주 오래된 브라우저 폴백 */
        btn.addEventListener('touchstart', function () { pickColor(btn); }, { passive: true });
      }
      /* 키보드(Enter/Space)와 pointer 이벤트가 없는 브라우저용 — 이미 고른 색이면 아무 일도 안 함 */
      btn.addEventListener('click', function () { pickColor(btn); });
      btn.addEventListener('contextmenu', function (ev) { ev.preventDefault(); });
    });
    $('#btnUndo').addEventListener('click', function () { if (canDraw() && net) net.send({ t: 'undo_req' }); });
    $('#btnClear').addEventListener('click', function () { if (canDraw() && net) net.send({ t: 'clear_req' }); });

    scribeCanvas.addEventListener('pointerdown', onPointerDown);
    scribeCanvas.addEventListener('pointermove', onPointerMove);
    scribeCanvas.addEventListener('pointerup', onPointerUp);
    scribeCanvas.addEventListener('pointercancel', onPointerUp);
    scribeCanvas.addEventListener('lostpointercapture', function () {
      drawing = false; lastPt = null; document.body.classList.remove('is-drawing');
    });

    /* 📱 iPhone Safari: 그리는 동안 스크롤·바운스·핀치 확대를 막아 캔버스가 흔들리지 않게 */
    function blockTouch(ev) { if (ev.cancelable) ev.preventDefault(); }
    ['touchstart', 'touchmove', 'touchend', 'touchcancel'].forEach(function (t) {
      scribeCanvas.addEventListener(t, blockTouch, { passive: false });
    });
    document.addEventListener('touchmove', function (ev) {
      if (drawing && ev.cancelable) ev.preventDefault();
    }, { passive: false });
    document.addEventListener('gesturestart', function (ev) { ev.preventDefault(); }, { passive: false });
    document.addEventListener('dblclick', function (ev) {
      if (ev.target && ev.target.closest && ev.target.closest('.canvas-wrap')) ev.preventDefault();
    }, { passive: false });

    /* 정답 맞히기 */
    $('#answerChoice').addEventListener('click', onChoiceClick);
    $('#btnSubmit').addEventListener('click', submitWrite);

    /* A~Z 알파벳 터치 패드 (26키) — OS 키보드 없이 탭해서 스펠링 조합 */
    var pad = $('#alphaPad');
    var letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
    pad.innerHTML = letters.map(function (ch, i) {
      return '<button type="button" class="key key-r' + Math.floor(i / 7) + '" data-letter="' + ch + '" aria-label="' + ch + '">' + ch + '</button>';
    }).join('');
    pad.addEventListener('click', function (ev) {
      var b = ev.target && ev.target.closest ? ev.target.closest('.key') : null;
      if (b && !b.disabled) pressLetter(b.getAttribute('data-letter'));
    });
    $('#btnPadBack').addEventListener('click', pressBack);
    $('#btnPadClear').addEventListener('click', pressClear);

    /* 데스크톱/키보드가 있는 기기에서는 물리 키보드로도 입력 가능 (모바일은 readonly 입력이라 OS 키보드가 뜨지 않음) */
    document.addEventListener('keydown', function (ev) {
      if (!writeActive() || isAnswered()) return;
      if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
      if (ev.key === 'Backspace') { ev.preventDefault(); pressBack(); return; }
      if (ev.key === 'Enter') { ev.preventDefault(); submitWrite(); return; }
      if (/^[a-zA-Z]$/.test(ev.key)) { ev.preventDefault(); pressLetter(ev.key); }
    });

    window.addEventListener('pagehide', function () {
      if (net) { try { net.send({ t: 'leave' }); } catch (e) { /* ignore */ } }
    });

    /* 다른 앱에 다녀오거나(홈/카메라) 뒤로가기로 페이지가 되살아났을 때:
       pagehide 때 보낸 leave 나 잠자기로 끊긴 P2P 때문에 칠판이 나를 '나감'으로 볼 수 있어 바로 다시 확인한다 */
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) onResume();
    });
    window.addEventListener('pageshow', onResume);
    window.addEventListener('focus', onResume);
    window.addEventListener('online', onResume);

    /* 상태 동기화 감시 — 게임 중 tick 이 조용해지면 ping, 로비·정지·결과에서는 sync_req,
       응답이 없으면 조용히 재연결, 다시 붙어도 계속 없으면 방 종료 안내 */
    setInterval(function () {
      if (!joined || !net || closedFlag) return;
      if (document.visibilityState === 'hidden') return;
      var t = now();
      if (stale) {
        if (t - recoverStartedAt > GONE_AFTER) { onRoomClosed('host_left'); return; }
        if (t - recoverAt > RECOVER_WAIT) recoverConnection();
        return;
      }
      if (syncDueAt && t > syncDueAt) { recoverConnection(); return; }
      var beatOn = !!(ST && ST.phase === 'playing');
      if (t - lastMsgAt >= (beatOn ? BEAT_AFTER : PROBE_AFTER)) {
        if (beatOn) sendPing(); else sendSyncReq();
      }
    }, 700);
    setInterval(applyTick, 200);

    window.__player = {
      me: me,
      recover: recoverConnection,
      sync: sendSyncReq,
      ST: function () { return ST; },
      stale: function () { return stale; },
      net: function () { return net; },
      closedFlag: function () { return closedFlag; },
      paper: function () { return { ar: paperAr, rect: paperRect, buf: scribeCanvas ? [scribeCanvas.width, scribeCanvas.height] : null, portraitOk: portraitOk }; }
    };

    /* 새로고침·탭 복원 자동 재입장 — 같은 방에서 같은 이름이면 보드가 자리·점수를 그대로 돌려줘요 */
    var saved = loadSession();
    if (saved) {
      autoJoin = true;
      $('#inputRoom').value = cleanCode(saved.room);
      $('#inputName').value = saved.name;
      doJoin();
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
