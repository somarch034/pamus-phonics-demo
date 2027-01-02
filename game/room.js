/* ==========================================================================
   채움 게임관 1호 · 학생 폰 주사위 컨트롤러 모드 (?room=XXXX)
   - /game/?room=XXXX 로 열리면 솔로 화면을 숨기고 이 모드가 동작 (솔로는 그대로!)
   - 칠판 보드(/game/board/)와 realtime.js 로 연결:
       · 내 차례: 화면 가득한 주사위를 "위로 휙!" (스와이프/탭/흔들기)
       · 단어 도전: 마이크로 읽으면 보드에 실시간 전달 + 자동 판정
       · 대기/우승 화면도 보드 상태와 100% 동기화
   ========================================================================== */
(function () {
  'use strict';

  var params = new URLSearchParams(location.search);
  var roomParam = RT_clean(params.get('room')) || '';
  if (!roomParam) return; // ── 솔로 / 같은 기기 모드: 기존 game.js 가 그대로 동작 ──

  var WORDS = window.CHAEUM_GAME_WORDS;
  var CFG = window.CHAEUM_GAME;
  var SFX = window.ChaeumSfx;
  var RT = window.ChaeumRealtime;
  var GM = window.ChaeumGameModes;

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }
  function RT_clean(r) { return String(r || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6); }
  function connyById(id) { return CFG.connies.filter(function (c) { return c.id === id; })[0] || CFG.connies[0]; }
  function connyImg(id) { return 'assets/conny/conny' + id + '.png'; }
  function teamDef(t) { return (CFG.teams && CFG.teams[t]) || null; }
  function teamCountOf() {
    var st = R.state;
    return (st && st.settings && st.settings.teamCount) || 0;
  }
  /* 전화면 공통: 팀 배지 + 한 줄 팀 점수판 */
  function setTeamBadge(sel, team) {
    var el = $(sel); if (!el) return;
    var d = teamDef(team);
    if (!d) { el.hidden = true; el.innerHTML = ''; return; }
    el.hidden = false;
    el.className = 'rm-team-line team-badge t' + d.id;
    el.style.setProperty('--tc', d.color); el.style.setProperty('--tbg', d.bg);
    el.textContent = d.emoji + ' ' + d.name;
  }
  function teamScoresHTML(meTeam) {
    var st = R.state; if (!st) return '';
    var n = teamCountOf();
    if (!(n > 0)) return '';
    var parts = [];
    for (var t = 0; t < n; t++) {
      var d = teamDef(t); if (!d) continue;
      var mem = (st.players || []).filter(function (p) { return p.team === t; });
      if (!mem.length) continue;
      var score = mem.reduce(function (a, p) { return a + (p.pos || 0); }, 0);
      parts.push('<span class="rm-ts' + (t === meTeam ? ' me' : '') + '" style="--tc:' + d.color + ';--tbg:' + d.bg + '">' +
        '<span class="rm-ts-emoji">' + d.emoji + '</span>' + d.short + ' <b>' + score + '</b><small>칸</small></span>');
    }
    if (!parts.length) return '';
    return '<span class="rm-ts-title">⚔️ 팀 점수</span>' + parts.join('') +
      '<span class="rm-ts-rule">칸 수 합 · 먼저 결승선에 닿은 학생의 팀 우승!</span>';
  }
  function setTeamScore(sel, meTeam) {
    var el = $(sel); if (!el) return;
    var html = teamScoresHTML(meTeam);
    el.hidden = !html;
    el.innerHTML = html;
  }

  /* ---------- hide solo UI, add room root -------------------------------- */
  ['joinScreen', 'gameScreen', 'challengeModal', 'winnerModal'].forEach(function (id) {
    var el = document.getElementById(id);
    if (el) el.hidden = true;
  });
  document.body.classList.add('room-mode');
  try { document.title = '📱 주사위 컨트롤러 · 채움 플레이그라운드 1호'; } catch (e) { }

  // 📱 학생 폰은 BGM OFF 고정 (BGM 은 선생님 칠판 전용 · #98763)
  try { if (SFX && SFX.bgmEnable) SFX.bgmEnable(false); } catch (e) { }

  var root = document.createElement('div');
  root.id = 'roomRoot';
  var RM_LEAVE = '<button type="button" class="rm-leave" data-leave="1" aria-label="방에서 나가기">🚪 나가기</button>';
  function rmTop(tagId, tagTxt) {
    return '<header class="rm-top"><span class="rm-tag" id="' + tagId + '">' + tagTxt + '</span>' +
      '<span class="rm-conn">🟡 연결 중...</span>' + RM_LEAVE + '</header>';
  }
  root.innerHTML =
    '<!-- JOIN -->' +
    '<section id="rmJoin" class="screen join-screen rm-join" hidden>' +
    '  <header class="join-head">' +
    '    <div class="top-links">' +
    '      <span class="rm-room-pill" id="rmJoinRoom">📱 방 코드 ----</span>' +
    '    </div>' +
    '    <p class="kicker">CHAEUM PLAYGROUND · 1호 · 실시간</p>' +
    '    <h1 class="join-title">파닉스 주사위 레이스</h1>' +
    '    <div class="book-row"><span class="book-pill" id="rmBookPill">SD 1 · 전체 유닛 · 18칸</span></div>' +
    '    <p class="rm-conn-line connecting" id="rmJoinConn">🟡 선생님 화면에 연결 중...</p>' +
    '  </header>' +
    '  <main class="join-card">' +
    '    <div class="join-form">' +
    '      <label class="field-label" for="rmName">이름이나 별명</label>' +
    '      <input id="rmName" class="name-input" type="text" maxlength="10" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="이름이나 별명을 입력하세요" enterkeyhint="done">' +
    '      <p class="pick-title">달릴 코니를 골라요!</p>' +
    '      <div class="conny-grid" id="rmConnyGrid" role="radiogroup" aria-label="코니 8마리 선택"></div>' +
    '      <p class="join-error" id="rmJoinError" role="alert"></p>' +
    '    </div>' +
    '    <div class="join-actions">' +
    '      <button type="button" class="pix-btn primary big" id="rmEnterBtn">방 입장!</button>' +
    '    </div>' +
    '  </main>' +
    '  <p class="foot">© 2026 리더스채움학원 · CHAEUM STUDIOS</p>' +
    '</section>' +

    '<!-- CLOSED (선생님이 방을 종료 · 새 방 · 선생님 화면이 오랫동안 응답 없음) -->' +
    '<section id="rmClosed" class="rm-screen rm-closed-screen" hidden>' +
    '  <div class="rm-closed-card">' +
    '    <div class="rm-closed-ico" aria-hidden="true">🚪</div>' +
    '    <p class="rm-closed-kicker">ROOM CLOSED</p>' +
    '    <h2 class="rm-closed-title" id="rmClosedTitle">선생님이 방을 종료했어요</h2>' +
    '    <p class="rm-closed-sub" id="rmClosedSub">방이 닫혔어요. 다시 하려면 선생님께 새 QR을 받아 주세요.</p>' +
    '    <button type="button" class="pix-btn primary big" id="rmClosedAgain">처음 화면으로</button>' +
    '  </div>' +
    '  <p class="foot">© 2026 리더스채움학원 · CHAEUM STUDIOS</p>' +
    '</section>' +

    '<!-- LOBBY -->' +
    '<section id="rmLobby" class="rm-screen" hidden>' +
    rmTop('rmLobbyRoom', '방 코드 ----') +
    '  <div class="rm-card rm-me-card">' +
    '    <div class="rm-me-art" id="rmLobbyArt"><img id="rmLobbyImg" alt=""></div>' +
    '    <h2 class="rm-me-name" id="rmLobbyName">민수</h2>' +
    '    <p class="rm-team-line team-badge" id="rmLobbyTeam" hidden></p>' +
    '    <p class="rm-me-sub" id="rmLobbySub">방에 입장했어요! 🎉</p>' +
    '    <p class="rm-wait-hint">선생님이 <b>🚀 게임 시작!</b>을 누르면<br>이 폰이 주사위 컨트롤러로 바뀌어요!</p>' +
    '    <div class="rm-mini-roster" id="rmLobbyRoster"></div>' +
    '  </div>' +
    '  <p class="foot">© 2026 리더스채움학원 · CHAEUM STUDIOS</p>' +
    '</section>' +

    '<!-- WAIT -->' +
    '<section id="rmWait" class="rm-screen" hidden>' +
    rmTop('rmWaitRoom', '방 코드 ----') +
    '  <div class="rm-card rm-me-card">' +
    '    <div class="rm-me-art" id="rmWaitArt"><img id="rmWaitImg" alt=""></div>' +
    '    <h2 class="rm-me-name" id="rmWaitName">민수</h2>' +
    '    <p class="rm-team-line team-badge" id="rmWaitTeam" hidden></p>' +
    '    <p class="rm-wait-who" id="rmWaitWho">차례를 기다리는 중...</p>' +
    '    <p class="rm-wait-hint" id="rmWaitHint">조금만 기다려요~</p>' +
    '    <div class="rm-pos-chip" id="rmWaitPos">📍 지금 출발선</div>' +
    '    <div class="rm-team-score" id="rmWaitScore" hidden></div>' +
    '    <div class="rm-mini-roster" id="rmWaitRoster"></div>' +
    '  </div>' +
    '  <p class="foot">© 2026 리더스채움학원 · CHAEUM STUDIOS</p>' +
    '</section>' +

    '<!-- DICE CONTROLLER -->' +
    '<section id="rmDice" class="rm-screen rm-dice-screen" hidden>' +
    rmTop('rmDiceRoom', '방 코드 ----') +
    '  <div class="rm-dice-wrap">' +
    '    <div class="rm-turn-badge">🔥 내 차례!</div>' +
    '    <p class="rm-team-line team-badge" id="rmDiceTeam" hidden></p>' +
    '    <h2 class="rm-dice-title" id="rmDiceTitle">주사위를 위로 휙!</h2>' +
    '    <p class="rm-dice-sub" id="rmDiceSub">화면을 위로 쓸어올려요 (톡 눌러도 OK!)</p>' +
    '    <div class="rm-stage" id="rmStage">' +
    '      <div class="rm-swipe-hint" aria-hidden="true">⬆</div>' +
    '      <div class="rd-dice" id="gdice" aria-label="주사위"><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i></div>' +
    '      <div class="rm-swipe-hint bottom" aria-hidden="true">⬆</div>' +
    '    </div>' +
    '    <div class="rm-dice-result" id="rmDiceResult" hidden></div>' +
    '    <button type="button" class="pix-btn primary rm-tap-dice" id="rmTapBtn" aria-label="주사위 던지기">🎲 던지기!</button>' +
    '    <button type="button" class="shake-pill" id="rmShakeBtn" aria-pressed="false" hidden>📳 흔들어서 던지기</button>' +
    '    <div class="rm-mini-roster" id="rmDiceRoster"></div>' +
    '  </div>' +
    '  <p class="foot">© 2026 리더스채움학원 · CHAEUM STUDIOS</p>' +
    '</section>' +

    '<!-- CHALLENGE -->' +
    '<section id="rmChallenge" class="rm-screen" hidden>' +
    rmTop('rmChRoom', '방 코드 ----') +
    '  <div class="rm-card challenge-card rm-ch-card">' +
    '    <div class="ch-head">' +
    '      <div class="ch-avatar"><img id="rmChImg" alt=""></div>' +
    '      <div class="ch-who"><strong id="rmChName">민수</strong><span id="rmChCell">8번 칸</span><span class="ch-team team-badge" id="rmChTeam" hidden></span></div>' +
    '      <div class="ch-badges">' +
    '        <span class="mode-badge" id="rmChModeBadge">🎤 말하기</span>' +
    '        <span class="sound-badge" id="rmChSound">a_e · /eɪ/</span>' +
    '      </div>' +
    '    </div>' +
    '    <div class="word-box" id="rmChWordBox"><div class="word" id="rmChWord">cake</div><div class="word-mean" id="rmChMean" hidden></div></div>' +
    '    <div class="ch-play" id="rmChPlay" hidden></div>' +
    '    <div id="rmChAsk">' +
    '      <p class="rm-ch-say">큰 소리로 읽어 보세요!</p>' +
    '      <div class="ask-row">' +
    '        <button type="button" class="pix-btn ghost small" id="rmTtsBtn">🔊 발음 듣기</button>' +
    '        <span class="ask-hint">선생님 화면에도 보여요!</span>' +
    '      </div>' +
    '      <button type="button" class="pix-btn mic" id="rmMicBtn"><span class="mic-ico">🎤</span><span id="rmMicLabel">마이크 켜고 읽기</span></button>' +
    '      <p class="heard" id="rmHeard" aria-live="polite"></p>' +
    '      <p class="mic-note" id="rmNote" role="status"></p>' +
    '    </div>' +
    '    <div id="rmChResult" class="ch-result" hidden>' +
    '      <div class="res-icon" id="rmResIcon">✅</div>' +
    '      <strong class="res-title" id="rmResTitle">정답! 통과!</strong>' +
    '      <p class="res-sub" id="rmResSub">선생님 화면을 봐요!</p>' +
    '    </div>' +
    '  </div>' +
    '  <p class="foot">© 2026 리더스채움학원 · CHAEUM STUDIOS</p>' +
    '</section>' +

    '<!-- WINNER -->' +
    '<section id="rmWinner" class="rm-screen" hidden>' +
    rmTop('rmWinRoom', '방 코드 ----') +
    '  <div class="rm-card rm-me-card rm-win-card">' +
    '    <p class="win-kicker">🏆 FINISH! 🏆</p>' +
    '    <h2 class="win-title" id="rmWinTitle">우승!</h2>' +
    '    <div class="rm-me-art big" id="rmWinArt"><img id="rmWinImg" alt=""></div>' +
    '    <p class="rm-team-line team-badge" id="rmWinTeam" hidden></p>' +
    '    <p class="rm-me-sub" id="rmWinSub">축하해요!</p>' +
    '    <div class="rm-team-score" id="rmWinScore" hidden></div>' +
    '    <div class="rm-mini-roster" id="rmWinRoster"></div>' +
    '    <p class="rm-wait-hint">선생님이 <b>🔁 다시 하기</b>를 누르면<br>새 판이 시작돼요!</p>' +
    '  </div>' +
    '  <p class="foot">© 2026 리더스채움학원 · CHAEUM STUDIOS</p>' +
    '</section>' +

    '<div class="toast rm-toast" id="rmToast" role="status" aria-live="polite" hidden></div>' +
    '<div class="rm-flash" id="rmFlash" hidden></div>' +

    '<!-- TEACHER PAUSE (선생님 화면에서만 누름 · 학생 폰은 잠겨요) -->' +
    '<div class="rm-pause" id="rmPause" role="dialog" aria-modal="true" aria-label="게임 잠깐 멈춤" hidden>' +
    '  <div class="rm-pause-card">' +
    '    <div class="rm-pause-ico" aria-hidden="true">⏸</div>' +
    '    <strong class="rm-pause-title">잠깐 멈춤!</strong>' +
    '    <p class="rm-pause-sub">선생님을 봐 주세요~</p>' +
    '  </div>' +
    '</div>' +

    '<!-- LEAVE CONFIRM -->' +
    '<div class="rm-confirm" id="rmLeaveConfirm" role="dialog" aria-modal="true" aria-labelledby="rmLeaveTitle" hidden>' +
    '  <div class="rm-confirm-card">' +
    '    <div class="rm-confirm-ico" aria-hidden="true">🚪</div>' +
    '    <strong id="rmLeaveTitle">방에서 나갈까요?</strong>' +
    '    <p>나가면 선생님 화면에서 내 자리가 빠지고<br>다시 들어와야 해요!</p>' +
    '    <div class="rm-confirm-btns">' +
    '      <button type="button" class="pix-btn ghost" id="rmLeaveNo">취소</button>' +
    '      <button type="button" class="pix-btn fail" id="rmLeaveYes">🚪 나가기</button>' +
    '    </div>' +
    '  </div>' +
    '</div>';
  document.body.appendChild(root);

  /* ---------- state -------------------------------------------------------- */
  function freshLocal() {
    return {
      thrown: false, dice: 0, chKey: '', resultSent: false,
      micOn: false, rec: null, micWord: null,
      quizKey: '', picked: null, pickedOk: null,
      spellSf: null, spellPlaced: 0, spellUsed: {}, spellStack: [],
      saidSent: '',
      turnSig: '', leaving: false
    };
  }
  var R = {
    room: roomParam,
    playerId: null, name: '', pickConny: null, myConny: null,
    joined: false, joining: false,
    state: null,
    view: '',
    gridKey: '',
    joinTimer: null, toastTimer: null, flashTimer: null,
    confettiKey: '',
    local: freshLocal(),
    paused: false,
    rt: null,
    /* 연결 감시 · 자동 재연결 · 방 닫힘 */
    lastMsgAt: 0, lastSyncAt: 0, syncDueAt: 0, stale: false, recoverAt: 0, auto: false,
    deadSince: 0, closed: false, closedReason: '', peekTimer: null
  };

  function myPlayer() {
    var st = R.state; if (!st) return null;
    for (var i = 0; i < st.players.length; i++) if (st.players[i].id === R.playerId) return st.players[i];
    return null;
  }
  function playerById(id) {
    var st = R.state; if (!st) return null;
    for (var i = 0; i < st.players.length; i++) if (st.players[i].id === id) return st.players[i];
    return null;
  }

  var toastTimer = null;
  function toast(msg, ms) {
    var t = $('#rmToast');
    t.textContent = msg; t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.hidden = true; }, ms || 2000);
  }
  function flash(msg) {
    var el = $('#rmFlash');
    el.textContent = msg; el.hidden = false;
    clearTimeout(R.flashTimer);
    R.flashTimer = setTimeout(function () { el.hidden = true; }, 1900);
  }

  /* ======================================================================
     REALTIME (client) — iOS Safari 배경/복귀 자동 재연결 + 새로고침 자동 재입장
     ----------------------------------------------------------------------
     폰이 배경에 있다 돌아오면 WebRTC 연결이 소리 없이 끊겨 있는 경우가 있어요.
     그때 화면이 '연결됨' + 멈춘 화면에 그대로 남지 않도록:
       · 로비 대기 중에는 몇 초마다 상태를 다시 요청(sync_req)
       · 진행 중에도 이만큼 조용하면 확인 요청
       · 응답이 없으면 연결이 끊긴 것으로 보고 같은 playerId·이름으로 조용히 다시 붙음
       · 그래도 계속 응답이 없으면 '선생님이 방을 종료했어요' 화면으로
     ====================================================================== */
  var SYNC_EVERY = 1800;     // 로비 대기 중 상태 재요청 주기
  var SYNC_WAIT = 1800;      // 재요청 응답 대기 한도 (넘으면 끊긴 것)
  var PROBE_AFTER = 3000;    // 조용한 화면(대기·우승 등)에서 상태 확인 주기
  var BEAT_AFTER = 1800;     // 내 차례(주사위·단어 도전)처럼 바로 이어야 할 때 확인 주기
  var RECOVER_WAIT = 8000;   // 재연결 시도 후 다시 시도까지 기다리는 시간
  var DEAD_AFTER = 15000;    // 다시 붙어도 계속 응답이 없으면 선생님 화면이 닫힌 것으로 판단
  var ID_KEY = 'chaeum_dice_pid_' + roomParam;
  function saveIdentity() {
    try { sessionStorage.setItem(ID_KEY, JSON.stringify({ playerId: R.playerId, name: R.name, conny: R.myConny || R.pickConny || null })); } catch (e) { }
  }
  function clearIdentity() {
    try { sessionStorage.removeItem(ID_KEY); } catch (e) { }
  }
  function loadIdentity() {
    try {
      var o = JSON.parse(sessionStorage.getItem(ID_KEY) || 'null');
      if (o && o.playerId && o.name) return o;
    } catch (e) { }
    return null;
  }

  function connect() {
    var conn = null;
    // 이미 갈아탄(닫는 중인) 예전 연결의 메시지는 무시해요 — 새 연결만 이 화면을 움직임
    conn = RT.create({
      role: 'client',
      room: R.room,
      playerId: R.playerId,
      onMessage: function (msg) { if (conn !== R.rt) return; onRtMessage(msg); },
      onStatus: function () { if (conn === R.rt) updateConnUI(); },
      onPeerOpen: function () { if (conn === R.rt && (R.joined || R.joining)) sendHello(); },
      onPeerClose: function () { if (conn === R.rt) updateConnUI(); }
    });
    R.rt = conn;
  }
  function sendHello() {
    if (!R.playerId || !R.name || !R.rt) return;
    if (R.pickConny == null) R.pickConny = 1;
    var m = { type: 'hello', playerId: R.playerId, name: R.name, conny: R.myConny || R.pickConny };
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
    // 같은 playerId·이름으로 다시 hello → 보드가 기존 자리(칸·코니·차례) 그대로 이어 줘요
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
        R.state = msg.state || null;
        afterState();
        break;
      case 'welcome':
        if (msg.playerId !== R.playerId) break;
        R.joined = true; R.joining = false; R.auto = false;
        clearTimeout(R.joinTimer);
        if (!msg.rejoined && msg.conny && msg.conny !== R.pickConny && R.pickConny != null) {
          toast('코니가 겹쳐서 ' + connyById(msg.conny).name + '로 바뀌었어요!', 2200);
        }
        R.myConny = msg.conny || R.pickConny;
        R.pickConny = R.myConny;
        if (msg.state) R.state = msg.state;
        saveIdentity();
        if (R.peekTimer) { clearInterval(R.peekTimer); R.peekTimer = null; }
        if (!msg.resync) {
          try { SFX.blip(); } catch (e) { }
          flash(msg.rejoined ? '🔄 다시 입장! 이어서 달려요!' : '🎉 방에 입장했어요!');
        }
        afterState();
        break;
      case 'replaced':
        // 다른 기기에서 같은 이름으로 다시 들어왔어요 → 이 화면은 입장 화면으로
        R.joined = false; R.joining = false; R.auto = false;
        R.stale = false; R.syncDueAt = 0; R.deadSince = 0;
        clearIdentity();
        R.local = freshLocal();
        stopMic(); resetDiceVisual();
        joinError('다른 기기에서 같은 이름으로 다시 들어왔어요. 이 화면은 잠시 쉬어요!');
        render();
        break;
      case 'full':
        R.joining = false; R.joined = false; R.auto = false;
        R.stale = false; R.syncDueAt = 0; R.deadSince = 0;
        clearTimeout(R.joinTimer);
        clearIdentity();
        joinError('방이 가득 찼어요! (최대 8명) 선생님께 말해 주세요.');
        render();
        break;
      case 'kicked':
        R.joined = false; R.joining = false; R.auto = false;
        R.stale = false; R.syncDueAt = 0; R.deadSince = 0;
        clearIdentity();
        R.local = freshLocal();
        stopMic(); resetDiceVisual();
        joinError('선생님 화면에서 내보냈어요. 다시 입장할 수 있어요!');
        render();
        break;
      case 'pause':
        R.paused = !!msg.paused;
        if (R.paused) { try { stopMic(); } catch (e) { } }
        renderPause();
        break;
      case 'room_closed':
        handleRoomClosed(msg.reason);
        break;
    }
  }
  /* 🚪 선생님이 방을 닫았어요 (뒤로가기 · 플레이그라운드 · 새 방 · 탭 닫기 · 선생님 화면이 오랫동안 응답 없음)
     → 폰은 방 상태를 즉시 지우고, 마이크·소리를 멈추고, '방이 끝났어요' 화면만 보여 줘요. */
  function handleRoomClosed(reason) {
    var isNew = (reason === 'new_room' || reason === 'newroom');
    var notice = isNew ? '🔄 새 방이 열렸어요! 선생님께 새 QR을 다시 찍어 주세요.' : '🚪 선생님이 방을 종료했어요!';
    try { stopMic(); } catch (e) { }
    try { resetDiceVisual(); } catch (e) { }
    try { if (SFX && SFX.bgmPause) SFX.bgmPause(true); } catch (e) { }
    try { if (window.speechSynthesis) window.speechSynthesis.cancel(); } catch (e) { }
    clearIdentity();
    var old = R.rt;
    R.rt = null;
    if (old) setTimeout(function () { try { old.close(); } catch (e) { } }, 80);
    if (R.peekTimer) { clearInterval(R.peekTimer); R.peekTimer = null; }
    R.joined = false; R.joining = false; R.auto = false; R.state = null;
    R.stale = false; R.syncDueAt = 0; R.deadSince = 0; R.lastMsgAt = 0;
    R.playerId = null; R.name = ''; R.myConny = null; R.pickConny = null;
    R.paused = false; R.view = ''; R.gridKey = ''; R.confettiKey = '';
    R.local = freshLocal();
    R.closed = true; R.closedReason = isNew ? 'new_room' : 'closed';
    var nm = $('#rmName'); if (nm) nm.value = '';
    joinError(notice);
    renderPause();
    render();
  }
  /* '방이 끝났어요' 화면에서 [처음 화면으로] → 입장 화면 다시 열기 */
  function reopenJoin() {
    if (!R.closed) return;
    R.closed = false; R.closedReason = '';
    joinError('');
    if (!R.rt) connect();
    startPeek();
    render();
  }
  function renderClosed() {
    var isNew = R.closedReason === 'new_room';
    var t = $('#rmClosedTitle'), s = $('#rmClosedSub');
    if (t) t.textContent = isNew ? '새 방이 열렸어요!' : '선생님이 방을 종료했어요';
    if (s) s.textContent = isNew ? '선생님께 새 QR을 받아 다시 입장해 주세요.' : '방이 닫혔어요. 다시 하려면 선생님께 새 QR을 받아 주세요.';
  }
  function renderPause() {
    var el = $('#rmPause');
    if (el) el.hidden = !(R.joined && R.paused);
  }
  function afterState() {
    var st = R.state;
    R.paused = !!(st && st.paused);
    if (st && st.challenge) {
      var key = (st.round || 0) + '|' + st.challenge.playerId + '|' + st.challenge.word.w + '|' + st.challenge.target + '|' + st.challenge.dice + '|' + (st.challenge.mode || 'speak') + '|' + (st.challenge.nonce || 0);
      if (R.local.chKey !== key) {
        R.local.chKey = key;
        R.local.resultSent = false;
        R.local.quizKey = '';
        R.local.saidSent = '';
        R.local.picked = null; R.local.pickedOk = null;
        R.local.spellSf = null; R.local.spellPlaced = 0; R.local.spellUsed = {}; R.local.spellStack = [];
        R.local.chunkChunks = null; R.local.chunkTiles = null; R.local.chunkPlaced = 0; R.local.chunkUsed = {};
      }
    } else if (!st || !st.challenge) {
      R.local.chKey = '';
    }
    render();
  }

  /* ======================================================================
     JOIN SCREEN
     ====================================================================== */
  function joinError(msg) {
    var el = $('#rmJoinError');
    if (el) el.textContent = msg || '';
  }
  function bookPillText() {
    var st = R.state;
    if (st && st.settings) return st.settings.label + ' · ' + st.settings.len + '칸';
    var b = params.get('book') || 'SD1';
    var book = WORDS.books.filter(function (x) { return x.id === b; })[0] || WORDS.books[0];
    var len = params.get('len') || '18';
    var unit = (params.get('unit') || 'ALL').toUpperCase();
    var ul = '전체 유닛';
    if (unit !== 'ALL') {
      var first = unit.split(',')[0];
      var u = book.units.filter(function (x) { return x.id === first; })[0];
      if (u) ul = u.label + ' (' + u.title + ')';
    }
    return book.name + ' · ' + ul + ' · ' + len + '칸';
  }
  function nameKey(s) { return String(s || '').trim().replace(/\s+/g, ' ').toLowerCase(); }
  function takenConnies() {
    var used = {};
    var typed = nameKey(($('#rmName') || {}).value || '');
    if (R.state && R.state.players) {
      R.state.players.forEach(function (p) {
        // 같은 이름을 입력 중이면 그 사람은 '내가 다시 이어받을 자리'라서 코니를 막지 않아요
        if (p.id !== R.playerId && !(typed && nameKey(p.name) === typed)) used[p.conny] = p.name;
      });
    }
    if (R.pickConny == null) {
      for (var i = 0; i < CFG.connies.length; i++) {
        if (!used[CFG.connies[i].id]) { R.pickConny = CFG.connies[i].id; break; }
      }
      if (R.pickConny == null) R.pickConny = CFG.connies[0].id;
    }
    return used;
  }
  function renderJoin() {
    $('#rmJoinRoom').textContent = '📱 방 코드 ' + R.room;
    $('#rmBookPill').textContent = bookPillText();
    var used = takenConnies();
    var key = R.pickConny + '|' + Object.keys(used).map(function (k) { return k + used[k]; }).join(',');
    if (key !== R.gridKey) {
      R.gridKey = key;
      var grid = $('#rmConnyGrid');
      grid.innerHTML = '';
      CFG.connies.forEach(function (c) {
        var takenBy = used[c.id];
        var isSel = R.pickConny === c.id;
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'conny-opt' + (isSel ? ' selected' : '') + (takenBy ? ' used' : '');
        btn.style.setProperty('--cbg', c.bg);
        btn.style.setProperty('--cc', c.color);
        btn.setAttribute('role', 'radio');
        btn.setAttribute('aria-checked', isSel ? 'true' : 'false');
        btn.setAttribute('aria-label', c.name + (takenBy ? ' (' + takenBy + ' 사용 중)' : ''));
        if (takenBy) btn.disabled = true;
        btn.innerHTML = (takenBy ? '<span class="used-tag">' + esc(takenBy) + '</span>' : '') +
          '<span class="art"><img src="' + connyImg(c.id) + '" alt="" width="' + c.w + '" height="' + c.h + '"></span>' +
          '<span class="cname">' + c.name + '</span>';
        btn.addEventListener('click', function () {
          if (takenBy) return;
          R.pickConny = c.id;
          SFX.pop();
          renderJoin();
        });
        grid.appendChild(btn);
      });
    }
    var btnEnter = $('#rmEnterBtn');
    btnEnter.disabled = R.joining;
    btnEnter.textContent = R.joining ? '🟡 들어가는 중...' : '방 입장!';
  }
  function onEnterClick() {
    if (R.joining) return;
    var input = $('#rmName');
    var name = (input.value || '').trim();
    if (!name) { joinError('이름이나 별명을 입력해 주세요!'); input.focus(); return; }
    joinError('');
    takenConnies();
    R.name = name.slice(0, 10);
    R.myConny = null;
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

  /* ======================================================================
     RENDER — view switching
     ====================================================================== */
  function deriveView() {
    if (R.closed) return 'closed';
    if (!R.joined) return 'join';
    var st = R.state;
    if (!st) return 'lobby';
    if (st.phase === 'lobby') return 'lobby';
    if (st.phase === 'winner') return 'winner';
    if (st.phase === 'challenge' && st.challenge && st.challenge.playerId === R.playerId) return 'challenge';
    if (st.phase === 'playing' && st.activeId === R.playerId) return 'dice';
    return 'wait';
  }
  var VIEW_IDS = { join: 'rmJoin', lobby: 'rmLobby', wait: 'rmWait', dice: 'rmDice', challenge: 'rmChallenge', winner: 'rmWinner', closed: 'rmClosed' };

  function render() {
    var view = deriveView();
    var prev = R.view;
    R.view = view;
    Object.keys(VIEW_IDS).forEach(function (v) {
      var el = document.getElementById(VIEW_IDS[v]);
      if (el) el.hidden = v !== view;
    });
    document.body.classList.toggle('rm-on-dice', view === 'dice');
    if (view !== prev) {
      if (prev === 'challenge') { stopMic(); }
      if (prev === 'dice') { resetDiceVisual(); }
      if (view === 'dice') prepareDiceView();
      if (view === 'challenge') prepareChallengeView();
      window.scrollTo(0, 0);
    }
    switch (view) {
      case 'join': renderJoin(); break;
      case 'lobby': renderLobby(); break;
      case 'wait': renderWait(); break;
      case 'dice': updateDiceView(); break;
      case 'challenge': updateChallengeView(); break;
      case 'winner': renderWinner(); break;
      case 'closed': renderClosed(); break;
    }
    updateConnUI();
    renderPause();
  }

  function updateConnUI() {
    var st = R.rt ? R.rt.getStatus() : { state: 'offline' };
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
      if (!R.rt) { c2 = 'offline'; t2 = '🔴 선생님이 방을 닫았어요 — 새 QR을 찍어 주세요'; }
      else if (R.joining) { c2 = 'connecting'; t2 = '🟡 방에 들어가는 중...'; }
      else if (st.state === 'ready') { c2 = 'ready'; t2 = '🟢 선생님 화면에 연결됐어요!'; }
      else if (st.state === 'connecting') { c2 = 'connecting'; t2 = '🟡 선생님 화면에 연결 중...'; }
      j.className = 'rm-conn-line ' + c2;
      j.textContent = t2;
    }
  }

  function renderMiniRoster(el, opts) {
    opts = opts || {};
    if (!el) return;
    var st = R.state; if (!st) { el.innerHTML = ''; return; }
    var list = st.players.slice().sort(function (a, b) { return b.pos - a.pos; });
    el.innerHTML = '';
    list.forEach(function (p) {
      var c = connyById(p.conny);
      var span = document.createElement('span');
      span.className = 'rm-mini' + (p.id === R.playerId ? ' me' : '') + (p.id === st.winnerId ? ' win' : '');
      var td = teamDef(p.team);
      span.innerHTML = (td ? '<span class="rm-mini-team" title="' + td.name + '">' + td.emoji + '</span>' : '') +
        '<img src="' + connyImg(c.id) + '" alt="">' + esc(p.name) +
        (opts.noPos ? '' : ' <span class="rm-mini-pos">' + p.pos + '칸</span>');
      el.appendChild(span);
    });
  }

  function roomTags() {
    ['#rmLobbyRoom', '#rmWaitRoom', '#rmDiceRoom', '#rmChRoom', '#rmWinRoom'].forEach(function (s) {
      var el = $(s); if (el) el.textContent = '방 코드 ' + R.room;
    });
  }

  function renderLobby() {
    var st = R.state, me = myPlayer();
    roomTags();
    var connyId = (me && me.conny) || R.myConny || R.pickConny || 1;
    var c = connyById(connyId);
    var art = $('#rmLobbyArt');
    art.style.setProperty('--cbg', c.bg);
    $('#rmLobbyImg').src = connyImg(c.id);
    $('#rmLobbyName').textContent = (me && me.name) || R.name;
    setTeamBadge('#rmLobbyTeam', me ? me.team : -1);
    $('#rmLobbySub').textContent = st ? '방에 입장했어요! 🎉 (' + st.players.length + '명 참가 중)' : '방에 입장했어요! 🎉';
    renderMiniRoster($('#rmLobbyRoster'), { noPos: true });
  }

  function renderWait() {
    var st = R.state, me = myPlayer();
    roomTags();
    if (!st || !me) return;
    var connyId = me.conny || R.myConny || R.pickConny || 1;
    var c = connyById(connyId);
    var art = $('#rmWaitArt');
    art.style.setProperty('--cbg', c.bg);
    $('#rmWaitImg').src = connyImg(c.id);
    $('#rmWaitName').textContent = me.name;
    setTeamBadge('#rmWaitTeam', me.team);
    var who = $('#rmWaitWho'), hint = $('#rmWaitHint');
    var ch = st.challenge;
    if (st.phase === 'challenge' && ch) {
      var cp = playerById(ch.playerId);
      if ((ch.mode || '') === 'sound') {
        who.textContent = (cp ? cp.name : '친구') + '님이 알파벳 소리를 내고 있어요!';
        hint.textContent = '통과하면 주사위를 굴려서 달려가요!';
      } else {
        who.textContent = (cp ? cp.name : '친구') + '님이 단어를 읽고 있어요!';
        hint.textContent = '주사위는 이미 굴렸어요. 잠깐만 기다려요~';
      }
    } else if (st.phase === 'winner') {
      var wp = playerById(st.winnerId);
      who.textContent = (wp ? wp.name : '친구') + '님이 우승했어요!';
      hint.textContent = '다음 판도 기대해요!';
    } else {
      var tp = playerById(st.activeId);
      if (tp && tp.connected === false) {
        who.textContent = tp.name + '님 차례를 기다리는 중...';
        hint.textContent = '선생님이 차례를 넘기면 내 차례이니 조금만 기다려요~';
      } else if (tp) {
        who.textContent = tp.name + '님 차례예요!';
        hint.textContent = '조금만 기다려요~ 곧 내 차례가 와요!';
      } else {
        who.textContent = '차례를 정하는 중...';
        hint.textContent = '두구두구 두구두구...';
      }
    }
    var len = st.settings ? st.settings.len : 18;
    var rank = 1;
    (st.players || []).forEach(function (p) { if (p.pos > me.pos) rank++; });
    var pillTxt;
    if (me.pos === 0) pillTxt = '📍 지금 출발선';
    else pillTxt = '📍 현재 ' + rank + '위 · ' + (me.pos === len ? '🏁 결승선!' : me.pos + '번 칸');
    $('#rmWaitPos').textContent = pillTxt;
    setTeamScore('#rmWaitScore', me.team);
    renderMiniRoster($('#rmWaitRoster'));
  }

  /* ======================================================================
     GIANT DICE CONTROLLER
     ====================================================================== */
  var DICE_PIPS = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
  function showGiantDie(n) {
    var pips = DICE_PIPS[n] || [];
    var kids = $('#gdice').children;
    for (var i = 0; i < kids.length; i++) kids[i].classList.toggle('on', pips.indexOf(i) >= 0);
  }
  function resetDiceVisual() {
    var g = $('#gdice'); if (!g) return;
    g.classList.remove('thrown', 'rolling');
    g.style.transform = '';
    var stage = $('#rmStage'); if (stage) stage.classList.remove('armed', 'dragging');
    var res = $('#rmDiceResult'); if (res) { res.hidden = true; res.innerHTML = ''; }
  }
  function updateDiceControls() {
    var btn = $('#rmTapBtn');
    var can = R.view === 'dice' && !R.local.thrown && R.joined && !R.paused;
    if (btn) {
      btn.disabled = !can;
      btn.textContent = R.local.thrown ? '🎲 날아가는 중...' : '🎲 던지기!';
    }
    var disc = document.querySelectorAll('.rm-dice-wrap .rm-turn-badge');
    for (var i = 0; i < disc.length; i++) disc[i].style.opacity = R.local.thrown ? '.45' : '';
  }
  function turnSig(st) {
    if (!st) return '';
    return (st.round || 0) + '|' + (st.activeId || '') + '|' + (st.phase || '') + '|' +
      (st.players || []).map(function (p) { return String(p.id).slice(-4) + ':' + p.pos; }).join(',');
  }
  function diceTitleText() { return isSoundMode() ? '🎉 통과! 주사위를 위로 휙!' : '주사위를 위로 휙!'; }
  function diceSubText() { return isSoundMode() ? '소리 통과! 위로 쓸어올리거나 톡 눌러요!' : '위로 쓸어올리거나 톡 눌러요!'; }
  function prepareDiceView() {
    R.local.thrown = false; R.local.dice = 0;
    resetDiceVisual();
    showGiantDie(1 + Math.floor(Math.random() * 6));
    $('#rmDiceTitle').textContent = diceTitleText();
    $('#rmDiceSub').textContent = diceSubText();
    var g = $('#gdice'); if (g) g.style.opacity = '';
    SFX.blip();
    updateDiceControls();
  }
  function updateDiceView() {
    roomTags();
    var st = R.state, me = myPlayer();
    if (!st || !me) return;
    setTeamBadge('#rmDiceTeam', me.team);
    renderMiniRoster($('#rmDiceRoster'));
    // 새 차례 감지: 굴리기 잠금(thrown)이 어떤 턴 전환에서도 절대 안 풀리는 일이 없게!
    var sig = turnSig(st);
    if (R.local.turnSig !== sig) {
      var first = !R.local.turnSig;
      R.local.turnSig = sig;
      var myTurn = st.phase === 'playing' && st.activeId === R.playerId && !st.paused;
      if (!first && R.local.thrown && myTurn) {
        R.local.thrown = false; R.local.dice = 0;
        resetDiceVisual();
        showGiantDie(1 + Math.floor(Math.random() * 6));
        $('#rmDiceTitle').textContent = diceTitleText();
        $('#rmDiceSub').textContent = diceSubText();
      }
    }
    if (!R.local.thrown) {
      var tp = playerById(st.activeId);
      if (tp && tp.id === R.playerId) {
        $('#rmDiceSub').textContent = diceSubText();
      }
    }
    updateDiceControls();
  }
  function toss() {
    if (R.view !== 'dice' || R.local.thrown || !R.joined || R.paused) return;
    R.local.thrown = true;
    updateDiceControls();
    var dice = 1 + Math.floor(Math.random() * 6);
    R.local.dice = dice;
    SFX.warm(); SFX.whoosh();
    var g = $('#gdice');
    g.style.transform = '';
    g.classList.remove('thrown');
    void g.offsetWidth;
    g.classList.add('thrown');
    $('#rmDiceTitle').textContent = '위로 휙~!';
    $('#rmDiceSub').textContent = '주사위가 하늘로 날아갔어요!';
    var spin = setInterval(function () { showGiantDie(1 + Math.floor(Math.random() * 6)); }, 55);
    setTimeout(function () { clearInterval(spin); showGiantDie(dice); }, 420);
    R.rt.send({ type: 'roll', dice: dice });
    setTimeout(function () {
      if (R.view !== 'dice') return;
      var res = $('#rmDiceResult');
      res.hidden = false;
      res.innerHTML = '🎲 <b>' + dice + '</b>!';
      $('#rmDiceTitle').textContent = '던졌어요!';
      $('#rmDiceSub').textContent = '코니가 달려가요... 잠깐!';
    }, 540);
    // 보드 응답이 없을 때 한 번 더 던질 수 있게 (7초)
    setTimeout(function () {
      if (R.view !== 'dice' || !R.local.thrown) return;
      var st = R.state;
      if (st && st.phase === 'playing' && st.activeId === R.playerId) {
        R.local.thrown = false;
        resetDiceVisual();
        showGiantDie(1 + Math.floor(Math.random() * 6));
        $('#rmDiceTitle').textContent = diceTitleText();
        $('#rmDiceSub').textContent = '응답이 없어요... 한 번 더 던져 보세요!';
        updateDiceControls();
      }
    }, 7000);
  }

  /* ---------- giant dice gestures (iPhone Safari 하드닝) -------------------
     · 손가락을 따라 주사위가 위로 딸려 올라가요 (즉각 피드백)
     · 위로 32px 만 밀어도 / 빠른 플릭도 / 가벼운 톡 탭도 즉시 발사
     · touchstart·touchmove 는 { passive:false } + preventDefault 로
       iOS Safari 의 세로 스크롤·고무줄 바운스가 스와이프를 먹지 못하게!
     · pointer 이벤트와 touch 이벤트가 둘 다 와도 한 번만 처리 (src 잠금)
  ------------------------------------------------------------------------- */
  function bindDiceGestures() {
    var stage = $('#rmStage');
    if (!stage) return;
    var sx = 0, sy = 0, st = 0, active = false, src = null, lastDy = 0, pid = null;

    function canGrab() { return R.view === 'dice' && !R.local.thrown && !R.paused && R.joined; }
    function begin(x, y, from) {
      if (active) return;
      if (!canGrab()) return;
      active = true; src = from; pid = null;
      sx = x; sy = y; st = performance.now(); lastDy = 0;
      stage.classList.add('dragging');
      stage.classList.remove('armed');
    }
    function drag(x, y) {
      if (!active) return;
      var dy = y - sy;
      lastDy = dy;
      // 손가락을 따라 즉시 이동 (위로는 그대로, 아래로는 살짝 저항)
      var pull = dy < 0 ? Math.max(dy, -190) : Math.min(dy * 0.2, 24);
      var g = $('#gdice');
      if (g) {
        g.style.transform = 'translateY(' + pull.toFixed(1) + 'px) rotate(' + (pull * 0.32).toFixed(1) + 'deg) scale(' + (1 + Math.min(0.07, Math.max(0, -pull) / 2400)).toFixed(3) + ')';
      }
      stage.classList.toggle('armed', dy <= -32);
    }
    function finish(x, y, cancelled) {
      if (!active) return;
      active = false;
      stage.classList.remove('dragging', 'armed');
      var g = $('#gdice');
      if (!canGrab()) { if (g) g.style.transform = ''; src = null; return; }
      var now = performance.now();
      var dy = (typeof y === 'number') ? (y - sy) : lastDy;
      var dx = (typeof x === 'number') ? Math.abs(x - sx) : 0;
      var dt = Math.max(1, now - st);
      var velocity = dy / dt * 1000;                 // px/s (음수 = 위로)
      var swipe = dy <= -32;                          // 조금만 위로 밀어도 발사!
      var flick = dy <= -14 && velocity <= -380;      // 짧고 빠른 튕김
      var tap = Math.abs(dy) < 18 && dx < 18 && dt < 450;   // 톡 눌러도 OK
      src = null;
      if (!cancelled && (swipe || flick || tap)) {
        toss();
      } else if (g && !R.local.thrown) {
        g.style.transform = '';
        try {
          g.animate([{ transform: 'translateY(' + (dy < 0 ? Math.max(dy, -190) : 0) + 'px)' }, { transform: 'translateY(0px)' }],
            { duration: 180, easing: 'cubic-bezier(.2,1.4,.4,1)' });
        } catch (e) { }
      }
    }

    if (window.PointerEvent) {
      stage.addEventListener('pointerdown', function (e) {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        begin(e.clientX, e.clientY, 'pointer');
        if (active && src === 'pointer') {
          pid = e.pointerId;
          try { stage.setPointerCapture(e.pointerId); } catch (err) { }
          e.preventDefault();
        }
      });
      stage.addEventListener('pointermove', function (e) {
        if (!active || src !== 'pointer' || e.pointerId !== pid) return;
        drag(e.clientX, e.clientY);
      });
      stage.addEventListener('pointerup', function (e) {
        if (!active || src !== 'pointer' || e.pointerId !== pid) return;
        finish(e.clientX, e.clientY, false);
        pid = null;
      });
      stage.addEventListener('pointercancel', function (e) {
        if (!active || src !== 'pointer' || e.pointerId !== pid) return;
        // 브라우저가 끼어들어도 위로 쓸어올린 제스처라면 그대로 발사
        finish(e.clientX, e.clientY, false);
        pid = null;
      });
    }

    // 터치 이벤트: pointer 가 없던 브라우저 폴백 + iOS Safari 기본 스크롤 차단
    stage.addEventListener('touchstart', function (e) {
      if (e.cancelable) e.preventDefault();
      if (!active) {
        var t = (e.changedTouches && e.changedTouches[0]) || (e.touches && e.touches[0]);
        if (t) begin(t.clientX, t.clientY, 'touch');
      }
    }, { passive: false });
    stage.addEventListener('touchmove', function (e) {
      if (e.cancelable) e.preventDefault();
      if (active && src === 'touch') {
        var t = (e.changedTouches && e.changedTouches[0]) || (e.touches && e.touches[0]);
        if (t) drag(t.clientX, t.clientY);
      }
    }, { passive: false });
    stage.addEventListener('touchend', function (e) {
      if (e.cancelable) e.preventDefault();
      if (active && src === 'touch') {
        var t = (e.changedTouches && e.changedTouches[0]) || (e.touches && e.touches[0]);
        if (t) finish(t.clientX, t.clientY, false);
      }
    }, { passive: false });
    stage.addEventListener('touchcancel', function (e) {
      if (active && src === 'touch') {
        var t = (e.changedTouches && e.changedTouches[0]) || null;
        finish(t ? t.clientX : undefined, t ? t.clientY : undefined, true);
      }
    }, { passive: false });
    stage.addEventListener('gesturestart', function (e) { if (e.cancelable) e.preventDefault(); });

    // 아래 🎲 던지기 버튼
    var tapBtn = $('#rmTapBtn');
    if (tapBtn) tapBtn.addEventListener('click', function (e) { e.preventDefault(); toss(); });
  }

  /* ---------- shake to roll (DeviceMotion) -------------------------------- */
  function setupShake() {
    var btn = $('#rmShakeBtn');
    if (!('DeviceMotionEvent' in window)) { btn.hidden = true; return; }
    btn.hidden = false;
    var listening = false, lastShake = 0, lx = null, ly = null, lz = null;
    function onMotion(e) {
      var a = e.accelerationIncludingGravity || e.acceleration;
      if (!a) return;
      var x = a.x || 0, y = a.y || 0, z = a.z || 0;
      if (lx !== null) {
        var delta = Math.abs(x - lx) + Math.abs(y - ly) + Math.abs(z - lz);
        var now = Date.now();
        if (delta > 16 && now - lastShake > 900) {
          lastShake = now;
          if (R.view === 'dice' && !R.local.thrown) toss();
        }
      }
      lx = x; ly = y; lz = z;
    }
    btn.addEventListener('click', function () {
      if (listening) {
        window.removeEventListener('devicemotion', onMotion);
        listening = false; lx = ly = lz = null;
        btn.setAttribute('aria-pressed', 'false');
        return;
      }
      var attach = function () {
        window.addEventListener('devicemotion', onMotion);
        listening = true; lx = ly = lz = null;
        btn.setAttribute('aria-pressed', 'true');
        toast('📳 휴대폰을 흔들어 주사위를 던져요!');
      };
      try {
        if (typeof window.DeviceMotionEvent.requestPermission === 'function') {
          window.DeviceMotionEvent.requestPermission().then(function (res) {
            if (res === 'granted') attach();
            else toast('흔들기 권한이 없어요. 주사위를 위로 쓸어올려 주세요!');
          }).catch(function () { toast('흔들기를 켤 수 없어요. 주사위를 위로 쓸어올려 주세요!'); });
        } else attach();
      } catch (err) { toast('이 기기에서는 흔들기를 쓸 수 없어요.'); }
    });
  }

  /* ======================================================================
     CHALLENGE (word + mic + TTS)
     ====================================================================== */
  function renderWordTo(el, word) {
    el.innerHTML = '';
    el.className = 'word' + (word.m ? ' voca' : '');
    var w = word.w, hi = word.hi;
    if (hi && hi[0] >= 0) {
      el.appendChild(document.createTextNode(w.slice(0, hi[0])));
      var s = document.createElement('span');
      s.className = 'hl';
      s.textContent = w.slice(hi[0], hi[1]);
      el.appendChild(s);
      el.appendChild(document.createTextNode(w.slice(hi[1])));
    } else el.textContent = w;
  }
  function prepareChallengeView() {
    stopMic();
    R.local.resultSent = false;
    R.local.quizKey = '';
    R.local.picked = null; R.local.pickedOk = null;
    R.local.spellSf = null; R.local.spellPlaced = 0; R.local.spellUsed = {}; R.local.spellStack = [];
    R.local.chunkChunks = null; R.local.chunkTiles = null; R.local.chunkPlaced = 0; R.local.chunkUsed = {};
    $('#rmHeard').innerHTML = '';
    $('#rmNote').textContent = '';
    $('#rmChPlay').innerHTML = '';
    $('#rmChPlay').hidden = true;
    $('#rmChResult').hidden = true;
  }

  /* ---------- 폰 퀴즈 UI (스펠링 타일 · 뜻 카드) -------------------------- */
  function buildPhoneQuiz(ch, mode) {
    var play = $('#rmChPlay');
    if (mode === 'spell') {
      var sf = GM.spellForm(ch.word.w);
      R.local.spellSf = sf;
      R.local.spellPlaced = Math.max(0, Math.min(sf.total, ch.filled || 0));
      R.local.spellUsed = {}; R.local.spellStack = [];
      // 이미 채워진 글자가 있으면 같은 글자 타일부터 소진 처리
      for (var k = 0; k < R.local.spellPlaced; k++) {
        var want = sf.letters.charAt(k);
        var tiles0 = ch.tiles || [];
        for (var ti = 0; ti < tiles0.length; ti++) {
          if (!R.local.spellUsed[ti] && String(tiles0[ti].c).toLowerCase() === want) {
            R.local.spellUsed[ti] = true; R.local.spellStack.push({ ti: ti, idx: k }); break;
          }
        }
      }
      var html = '<div class="sp-hint">';
      if (ch.word.m) html += '<span class="sp-mean">뜻: ' + esc(ch.word.m) + '</span>';
      else html += '<span class="sp-mean sd">🔊 듣고 스펠링!</span>';
      html += '<button type="button" class="pix-btn ghost small" data-tts="1">🔊 발음 듣기</button></div>';
      html += '<div class="sp-slots" id="rmSpSlots">' + GM.slotsMarkup(sf, R.local.spellPlaced) + '</div>';
      html += '<div class="sp-tiles" id="rmSpTiles">';
      (ch.tiles || []).forEach(function (t, i) {
        html += '<button type="button" class="sp-tile' + (R.local.spellUsed[i] ? ' used' : '') + '" data-tile="' + i + '">' + esc(String(t.c).toUpperCase()) + '</button>';
      });
      html += '</div>';
      html += '<div class="sp-tools"><button type="button" class="pix-btn ghost small" id="rmSpUndo">⌫ 지우기</button>' +
        '<span class="sp-count" id="rmSpCount">' + R.local.spellPlaced + ' / ' + sf.total + '</span></div>';
      play.innerHTML = html;
    } else if (mode === 'chunk') {
      /* 🐣 파닉스 청크 — 소리 덩어리 큰 타일을 순서대로 톡톡! 틀리면 흔들림 + 다시 시도 */
      var cChunks = ch.chunks || [];
      var cTiles = ch.tiles || [];
      R.local.chunkChunks = cChunks;
      R.local.chunkTiles = cTiles;
      R.local.chunkPlaced = Math.max(0, Math.min(cChunks.length, ch.filled || 0));
      R.local.chunkUsed = {};
      for (var ck = 0; ck < R.local.chunkPlaced; ck++) {
        var cwant = cChunks[ck];
        for (var cti = 0; cti < cTiles.length; cti++) {
          if (!R.local.chunkUsed[cti] && String(cTiles[cti].c).toLowerCase() === String(cwant).toLowerCase()) {
            R.local.chunkUsed[cti] = true; break;
          }
        }
      }
      var htmlC = '<div class="sp-hint"><span class="sp-mean sd">🐣 소리 덩어리를 순서대로!</span>' +
        '<button type="button" class="pix-btn ghost small" data-tts="1">🔊 발음 듣기</button></div>';
      htmlC += '<div class="sp-slots chunk" id="rmSpSlots">' + GM.chunkSlotsMarkup({ chunks: cChunks }, R.local.chunkPlaced) + '</div>';
      htmlC += '<div class="sp-tiles chunk" id="rmSpTiles">';
      cTiles.forEach(function (t, i) {
        htmlC += '<button type="button" class="sp-tile chunk-tile' + (R.local.chunkUsed[i] ? ' used' : '') + '" data-chunk="' + i + '">' + esc(String(t.c).toLowerCase()) + '</button>';
      });
      htmlC += '</div>';
      htmlC += '<p class="sp-note" id="rmChunkNote">순서대로 톡톡! 틀려도 다시 할 수 있어요</p>';
      htmlC += '<div class="sp-tools"><span class="sp-count" id="rmSpCount">' + R.local.chunkPlaced + ' / ' + cChunks.length + '</span></div>';
      play.innerHTML = htmlC;
      play.hidden = false;
    } else if (mode === 'meaning') {
      R.local.picked = null; R.local.pickedOk = null;
      var html2 = '<div class="sp-hint"><span class="sp-mean sd">뜻을 고르세요!</span>' +
        '<button type="button" class="pix-btn ghost small" data-tts="1">🔊 발음 듣기</button></div>';
      html2 += '<div class="mn-grid" id="rmMnGrid">';
      (ch.choices || []).forEach(function (t, i) {
        html2 += '<button type="button" class="mn-card" data-i="' + i + '"><span class="mn-num">' + (i + 1) + '</span>' +
          '<span class="mn-txt">' + esc(t) + '</span><span class="mn-stamp"></span></button>';
      });
      html2 += '</div>';
      play.innerHTML = html2;
    } else if (mode === 'sound') {
      // 🔊 알파벳 소리: 마이크 0%! 큰 알파벳 카드 + [🎤 소리 냈어요!] → 선생님 ⭕통과 → 주사위
      R.local.picked = null; R.local.pickedOk = null;
      var a = ch.alpha || (ch.word && ch.word.alpha);
      if (!a) { play.innerHTML = ''; play.hidden = true; return; }
      var showC = (R.state && R.state.settings && R.state.settings.alphaCase) || 'Aa';
      var hintOn = !(R.state && R.state.settings && R.state.settings.soundHint === false);
      var html3 = '<div class="snd-phone">';
      html3 += '<div class="snd-card phone' + (a.vowel ? ' vowel' : '') + '" id="rmSndCard" data-shown="' + esc(a.l + '|' + showC) + '">' + GM.alphaHTML(a, showC) + '</div>';
      html3 += '<div class="snd-hint phone" id="rmSndHint"' + (hintOn ? '' : ' hidden') + '><span class="snd-hint-ipa">' + esc(a.ipa) + '</span></div>';
      html3 += '<button type="button" class="pix-btn primary big rm-snd-said-btn" id="rmSndSaidBtn">🎤 소리 냈어요!</button>';
      html3 += '<p class="rm-snd-msg" id="rmSndMsg"></p>';
      html3 += '</div>';
      play.innerHTML = html3;
    } else {
      play.innerHTML = '';
      play.hidden = true;
    }
  }
  function phoneSlotEl(idx) { return document.querySelector('#rmSpSlots .sp-slot[data-idx="' + idx + '"]'); }
  function fillPhoneSlot(idx, letter) {
    var el = phoneSlotEl(idx);
    if (!el) return;
    el.textContent = String(letter || '').toUpperCase();
    el.classList.add('filled');
  }
  function phoneSpellCount() {
    var c = $('#rmSpCount');
    if (c && R.local.spellSf) c.textContent = R.local.spellPlaced + ' / ' + R.local.spellSf.total;
  }
  function onSpellTile(ti) {
    var st = R.state, ch = st && st.challenge;
    if (R.view !== 'challenge' || !ch || ch.mode !== 'spell' || st.result || R.paused || R.local.resultSent) return;
    var sf = R.local.spellSf; if (!sf) return;
    if (R.local.spellPlaced >= sf.total || R.local.spellUsed[ti]) return;
    var tile = (ch.tiles || [])[ti]; if (!tile) return;
    var tileEl = document.querySelector('#rmSpTiles .sp-tile[data-tile="' + ti + '"]');
    var want = sf.letters.charAt(R.local.spellPlaced);
    if (String(tile.c).toLowerCase() === want) {
      var idx = R.local.spellPlaced;
      R.local.spellUsed[ti] = true; R.local.spellStack.push({ ti: ti, idx: idx });
      R.local.spellPlaced++;
      if (tileEl) tileEl.classList.add('used');
      // 📱 학생 폰: 하늘에서 알파벳이 떨어지는 '쾅!' 연출은 숨김 — 큰 연출은 칠판 보드에서만!
      // 폰은 깔끔하게 슬롯에 바로 '톡' 채워지기만 해요.
      fillPhoneSlot(idx, want);
      phoneSpellCount();
      try { SFX.pop(); } catch (e) { }
      R.rt.send({ type: 'letter', ch: want, idx: idx, total: sf.total, progress: R.local.spellPlaced });
      if (R.local.spellPlaced >= sf.total) {
        try { SFX.firework(); } catch (e) { }
        GM.fireworks(4);
        var keyNow = R.local.chKey;
        setTimeout(function () {
          if (R.view !== 'challenge' || R.local.chKey !== keyNow) return;
          if (!R.state || !R.state.challenge || R.state.result || R.local.resultSent) return;
          R.local.resultSent = true;
          R.rt.send({ type: 'result', pass: true, heard: ch.word.w });
        }, 460);
      }
    } else {
      // ❌ 한 글자만 틀려도 그 자리에서 바로 탈락! (두 번째 기회 없음) → 보드에 즉시 전달
      if (R.local.resultSent) return;
      R.local.resultSent = true;
      if (tileEl) {
        tileEl.classList.remove('wrong'); void tileEl.offsetWidth; tileEl.classList.add('wrong');
        setTimeout(function () { tileEl.classList.remove('wrong'); }, 520);
      }
      var tilesWrap = $('#rmSpTiles');
      if (tilesWrap) tilesWrap.classList.add('locked');
      SFX.wrong();
      GM.shake($('#rmChallenge'), 0.8);
      R.rt.send({ type: 'result', pass: false, heard: ch.word.w, wrong: tile.c });
    }
  }
  /* 🐣 파닉스 청크 (학생 폰) — 소리 덩어리를 순서대로! 틀린 조각은 흔들림 + 다시 시도 (탈락 아님) */
  function chunkPhoneCount() {
    var c = $('#rmSpCount');
    if (c && R.local.chunkChunks) c.textContent = R.local.chunkPlaced + ' / ' + R.local.chunkChunks.length;
  }
  function fillChunkPhoneSlot(idx, chunk) {
    var el = document.querySelector('#rmSpSlots .chunk-slot[data-idx="' + idx + '"]');
    if (!el) return;
    el.textContent = String(chunk || '').toLowerCase();
    el.classList.remove('filled'); void el.offsetWidth; el.classList.add('filled');
  }
  function onChunkTile(ti) {
    var st = R.state, ch = st && st.challenge;
    if (R.view !== 'challenge' || !ch || ch.mode !== 'chunk' || st.result || R.paused || R.local.resultSent) return;
    var chunks = R.local.chunkChunks || [];
    var tiles = R.local.chunkTiles || [];
    if (!chunks.length || R.local.chunkPlaced >= chunks.length || R.local.chunkUsed[ti]) return;
    var tile = tiles[ti]; if (!tile) return;
    var tileEl = document.querySelector('#rmSpTiles .chunk-tile[data-chunk="' + ti + '"]');
    var want = chunks[R.local.chunkPlaced];
    var got = String(tile.c).toLowerCase();
    if (got === String(want).toLowerCase()) {
      var idx = R.local.chunkPlaced;
      R.local.chunkUsed[ti] = true; R.local.chunkPlaced++;
      if (tileEl) tileEl.classList.add('used');
      fillChunkPhoneSlot(idx, want);
      chunkPhoneCount();
      var noteC = $('#rmChunkNote'); if (noteC) noteC.textContent = '톡! 순서대로 톡톡!';
      try { SFX.pop(); } catch (e) { }
      R.rt.send({ type: 'letter', ch: want, idx: idx, total: chunks.length, progress: R.local.chunkPlaced });
      if (R.local.chunkPlaced >= chunks.length) {
        try { SFX.firework(); } catch (e) { }
        GM.fireworks(4);
        var keyNow = R.local.chKey;
        setTimeout(function () {
          if (R.view !== 'challenge' || R.local.chKey !== keyNow) return;
          if (!R.state || !R.state.challenge || R.state.result || R.local.resultSent) return;
          R.local.resultSent = true;
          R.rt.send({ type: 'result', pass: true, heard: ch.word.w });
        }, 460);
      }
    } else {
      if (tileEl) {
        tileEl.classList.remove('wrong'); void tileEl.offsetWidth; tileEl.classList.add('wrong');
        setTimeout(function () { tileEl.classList.remove('wrong'); }, 520);
      }
      try { SFX.wrong(); } catch (e) { }
      GM.shake($('#rmChallenge'), 0.55);
      var noteW = $('#rmChunkNote'); if (noteW) noteW.textContent = '❌ 다시! 순서대로 톡톡!';
    }
  }
  function onSpellUndo() {
    var st = R.state, ch = st && st.challenge;
    if (R.view !== 'challenge' || !ch || ch.mode !== 'spell' || st.result || R.paused || R.local.resultSent) return;
    if (!R.local.spellPlaced) return;
    var last = R.local.spellStack.pop();
    if (!last) return;
    delete R.local.spellUsed[last.ti];
    R.local.spellPlaced--;
    var tileEl = document.querySelector('#rmSpTiles .sp-tile[data-tile="' + last.ti + '"]');
    if (tileEl) tileEl.classList.remove('used');
    var slotEl = phoneSlotEl(last.idx);
    if (slotEl) { slotEl.textContent = ''; slotEl.classList.remove('filled'); }
    phoneSpellCount();
    SFX.pop();
    R.rt.send({ type: 'spellUndo', idx: last.idx });
  }
  function applyPhoneMeaningPicked(ch) {
    var picked = R.local.picked;
    if (picked == null && typeof ch.picked === 'number' && ch.picked >= 0) picked = ch.picked;
    if (picked == null) return;
    var correct = (R.local.picked != null && R.local.picked === picked)
      ? !!R.local.pickedOk
      : (ch.choices && ch.choices[picked] === ch.word.m);
    var cards = document.querySelectorAll('#rmMnGrid .mn-card');
    for (var i = 0; i < cards.length; i++) {
      cards[i].disabled = true;
      cards[i].classList.add('locked');
      if (i === picked && !cards[i].classList.contains('stamped')) {
        cards[i].classList.add('picked', 'stamped', correct ? 'ok' : 'ng');
        var stEl = cards[i].querySelector('.mn-stamp');
        if (stEl) stEl.innerHTML = '<span class="st">' + (correct ? '⭕ 정답!' : '❌ 땡!') + '</span>';
      }
    }
  }
  function jumpAvatar() {
    var av = document.querySelector('#rmChallenge .ch-avatar');
    if (!av) return;
    av.classList.remove('jump'); void av.offsetWidth; av.classList.add('jump');
    setTimeout(function () { av.classList.remove('jump'); }, 600);
  }
  function onMeaningPick(i) {
    var st = R.state, ch = st && st.challenge;
    if (R.view !== 'challenge' || !ch || ch.mode !== 'meaning' || st.result || R.paused) return;
    if (R.local.picked != null) return;
    if (!ch.choices || i < 0 || i >= ch.choices.length) return;
    var correct = ch.choices[i] === ch.word.m;
    R.local.picked = i; R.local.pickedOk = correct;
    applyPhoneMeaningPicked(ch);
    var cardEl = document.querySelector('#rmMnGrid .mn-card[data-i="' + i + '"]');
    if (cardEl) {
      var r = cardEl.getBoundingClientRect();
      if (correct) {
        SFX.stamp();
        GM.burst(r.left + r.width / 2, r.top + r.height / 2, 'stars', 10, 120);
        GM.burst(r.left + r.width / 2, r.top + r.height / 2, 'hearts', 6, 90);
        jumpAvatar();
      } else {
        SFX.boing();
        GM.shake($('#rmChallenge'), 0.75);
        GM.puff(r.left + r.width / 2, r.top + r.height / 2, 70, false);
      }
    }
    R.rt.send({ type: 'choice', picked: i, correct: correct });
  }

  /* ---------- 🔊 알파벳 소리 — 폰 화면 (마이크 없음 · 선생님 판정) ----------- */
  function isSoundMode() {
    var st = R.state;
    return !!(st && st.settings && st.settings.mode === 'sound');
  }
  function applyPhoneSoundUI(ch) {
    var st = R.state;
    var a = ch.alpha; if (!a) return;
    var showC = (st && st.settings && st.settings.alphaCase) || 'Aa';
    var hintOn = !(st && st.settings && st.settings.soundHint === false);
    var card = $('#rmSndCard');
    if (card && card.dataset.shown !== a.l + '|' + showC) {
      card.dataset.shown = a.l + '|' + showC;
      card.className = 'snd-card phone' + (a.vowel ? ' vowel' : '');
      card.innerHTML = GM.alphaHTML(a, showC);
    }
    var hint = $('#rmSndHint'); if (hint) hint.hidden = !hintOn;
    // ❌ 다시! 를 받으면 '소리 냈어요!'를 다시 누를 수 있게 풀어 줘요
    if (ch.feedback === 'again' && R.local.saidSent === R.local.chKey) R.local.saidSent = '';
    var sent = R.local.saidSent && R.local.saidSent === R.local.chKey;
    var msg = $('#rmSndMsg');
    if (msg) {
      if (ch.feedback === 'again') msg.textContent = '❌ 다시! 선생님이 다시 불러요 — 크게 한 번 더!';
      else if (sent) msg.textContent = '🎤 선생님께 확인 요청! ⭕ 통과되면 주사위가 켜져요!';
      else if (ch.said) msg.textContent = '🎤 선생님이 듣고 있어요!';
      else if (hintOn) msg.textContent = '큰 소리로 ' + a.ipa + ' 소리를 내 볼까요?';
      else msg.textContent = '큰 소리로 알파벳 소리를 내 볼까요?';
      msg.classList.toggle('again', ch.feedback === 'again');
    }
    var btn = $('#rmSndSaidBtn');
    if (btn) { btn.disabled = !!sent; btn.textContent = sent ? '✅ 확인 요청 보냄!' : '🎤 소리 냈어요!'; }
  }
  function onPhoneSaid() {
    var st = R.state, ch = st && st.challenge;
    if (R.view !== 'challenge' || !ch || ch.mode !== 'sound' || st.result || R.paused) return;
    if (R.local.saidSent === R.local.chKey) return;
    R.local.saidSent = R.local.chKey;
    try { SFX.blip(); } catch (e) { }
    try { R.rt.send({ type: 'said' }); } catch (e) { }
    applyPhoneSoundUI(ch);
  }

  function updateChallengeView() {
    roomTags();
    var st = R.state; if (!st || !st.challenge) return;
    var ch = st.challenge;
    if (ch.playerId !== R.playerId) return;
    var me = myPlayer();
    var c = connyById(me ? me.conny : (R.myConny || 1));
    var av = $('#rmChImg');
    av.src = connyImg(c.id); av.alt = c.name;
    $('.ch-avatar').style.setProperty('--pbg', c.bg);
    $('#rmChName').textContent = me ? me.name : R.name;
    setTeamBadge('#rmChTeam', me ? me.team : -1);
    var bonusTxt = ch.type === 'star' ? ' · 🌟 한 번 더' : (ch.type === 'finish' ? ' · 🏁 결승선!' : '');
    var mode = ch.mode || 'speak';
    if (mode === 'sound') $('#rmChCell').textContent = '📍 ' + (me ? me.pos : 0) + '번 칸 · 🔊 알파벳 소리';
    else $('#rmChCell').textContent = '🎲 ' + ch.dice + ' → ' + ch.target + '번 칸' + bonusTxt;
    var sb = $('#rmChSound');
    if (mode === 'sound') sb.hidden = true;
    else if (ch.word.grp && ch.word.ipa) { sb.hidden = false; sb.textContent = ch.word.grp.replace('-', '') + ch.word.ipa; }
    else if (ch.word.m) {
      sb.hidden = false;
      var bkN = (st.settings && st.settings.label) ? String(st.settings.label).split(' · ')[0] : '';
      sb.textContent = bkN + (ch.word.unitLabel ? ' · ' + ch.word.unitLabel : '');
    }
    else sb.hidden = true;

    var mb = $('#rmChModeBadge');
    if (mb) {
      mb.hidden = false;
      mb.textContent = GM.modeShort(mode);
      mb.className = 'mode-badge m-' + mode;
    }
    var qkey = R.local.chKey + '|' + mode;
    if (R.local.quizKey !== qkey) {
      R.local.quizKey = qkey;
      buildPhoneQuiz(ch, mode);
    }
    var wb = $('#rmChWordBox'), wm = $('#rmChMean'), play = $('#rmChPlay');
    if (mode === 'spell' || mode === 'chunk') {
      wb.hidden = true;
      if (play) play.hidden = false;
    } else if (mode === 'meaning') {
      wb.hidden = false;
      renderWordTo($('#rmChWord'), ch.word);
      if (wm) { wm.hidden = true; wm.textContent = ''; }
      if (play) play.hidden = false;
      applyPhoneMeaningPicked(ch);
    } else if (mode === 'sound') {
      wb.hidden = true;
      if (wm) { wm.hidden = true; wm.textContent = ''; }
      if (play) play.hidden = false;
      applyPhoneSoundUI(ch);
    } else {
      wb.hidden = false;
      renderWordTo($('#rmChWord'), ch.word);
      if (wm) {
        if (ch.word.m) { wm.hidden = false; wm.textContent = ch.word.m; }
        else { wm.hidden = true; wm.textContent = ''; }
      }
      if (play) play.hidden = true;
    }

    if (st.result) {
      stopMic();
      $('#rmChAsk').hidden = true;
      $('#rmChResult').hidden = false;
      var pass = !!st.result.pass;
      $('#rmResIcon').textContent = pass ? '✅' : '💥';
      var rt = $('#rmResTitle');
      rt.textContent = pass ? (st.result.finish ? '정답! 결승선 통과!' : '정답! 통과!') : '탈락!';
      rt.className = 'res-title ' + (pass ? 'ok' : 'ng');
      var sub;
      if (pass) {
        if (mode === 'meaning') sub = ch.word.w + ' = ' + ch.word.m + ' — 정답! 잠시 후 자동으로 넘어가요!';
        else if (mode === 'spell') sub = ch.word.w + ' — 스펠링 완벽! 잠시 후 자동으로 넘어가요!';
        else if (mode === 'chunk') sub = ch.word.w + ' — 소리 덩어리 완벽! 잠시 후 자동으로 넘어가요!';
        else if (mode === 'sound') sub = ch.word.w + ' — 소리 통과! 잠시 후 자동으로 넘어가요!';
        else sub = ch.word.w + ' — 잘 읽었어요! 잠시 후 자동으로 넘어가요!';
      } else {
        var fromTxt = ch.prev === 0 ? '출발선' : (ch.prev + '번 칸');
        if (mode === 'meaning') sub = '정답은 “' + ch.word.m + '” — 탈락! ' + fromTxt + '으로 돌아가요 — 잠시 후 다음 차례!';
        else if (mode === 'spell') sub = '❌ 한 글자만 틀렸어요! 정답: ' + ch.word.w + ' — 탈락! ' + fromTxt + '으로 돌아가요 — 잠시 후 다음 차례!';
        else if (mode === 'chunk') sub = '아쉬워요! 정답: ' + ch.word.w + ' — 탈락! ' + fromTxt + '으로 돌아가요 — 잠시 후 다음 차례!';
        else if (mode === 'sound') sub = '아쉬워요! ' + fromTxt + '으로 돌아가요 — 잠시 후 다음 차례!';
        else sub = '탈락! ' + fromTxt + '으로 돌아가요 — 잠시 후 다음 차례!';
      }
      $('#rmResSub').textContent = sub;
      if (!R.local.cued || R.local.cued !== R.local.chKey + '|r') {
        R.local.cued = R.local.chKey + '|r';
        if (pass) {
          SFX.correct();
          if (mode === 'speak') {
            GM.connyDance({ size: 'phone' });
            jumpAvatar();
          } else if (mode === 'spell' || mode === 'chunk') {
            GM.fireworks(4);
            jumpAvatar();
          } else if (mode === 'meaning') {
            try { SFX.stamp(); } catch (e) { }
            var ico = $('#rmResIcon');
            if (ico) {
              var ir = ico.getBoundingClientRect();
              GM.burst(ir.left + ir.width / 2, ir.top + ir.height / 2, 'stars', 12, 120);
              GM.burst(ir.left + ir.width / 2, ir.top + ir.height / 2, 'hearts', 8, 95);
            }
          }
        } else SFX.wrong();
      }
    } else {
      $('#rmChResult').hidden = true;
      $('#rmChAsk').hidden = (mode !== 'speak');
    }
  }

  /* ---------- TTS + speech recognition + forgiving match ------------------ */
  var voices = [];
  function loadVoices() { try { voices = window.speechSynthesis.getVoices() || []; } catch (e) { voices = []; } }
  if ('speechSynthesis' in window) {
    loadVoices();
    try { window.speechSynthesis.addEventListener('voiceschanged', loadVoices); } catch (e) { }
  }
  function speak(text) {
    if (!('speechSynthesis' in window)) { $('#rmNote').textContent = '이 브라우저는 소리를 지원하지 않아요.'; return; }
    try {
      window.speechSynthesis.cancel();
      var u = new SpeechSynthesisUtterance(text);
      u.lang = 'en-US'; u.rate = 0.82; u.pitch = 1.05;
      var v = voices.filter(function (x) { return /en[-_]US/i.test(x.lang) && /Samantha|Google US|Aria|Jenny|Zira|Michelle|Alex/i.test(x.name); })[0] ||
        voices.filter(function (x) { return /en[-_]US/i.test(x.lang); })[0] ||
        voices.filter(function (x) { return /^en/i.test(x.lang); })[0];
      if (v) u.voice = v;
      window.speechSynthesis.speak(u);
    } catch (e) { }
  }

  var SR = window.SpeechRecognition || window.webkitSpeechRecognition;

  function resetMicButton() {
    R.local.micOn = false;
    var b = $('#rmMicBtn');
    if (!b) return;
    b.classList.remove('listening');
    $('#rmMicLabel').textContent = '마이크 켜고 읽기';
  }
  function stopMic() {
    try { if (window.ChaeumMic) window.ChaeumMic.stop(); } catch (e) { }
    R.local.rec = null;
    resetMicButton();
  }
  function sendResult(pass, heard) {
    if (R.local.resultSent || R.paused) return;
    R.local.resultSent = true;
    R.rt.send({ type: 'result', pass: !!pass, heard: heard || '' });
    $('#rmNote').textContent = pass ? '통과! 선생님 화면에서 확인해요...' : '탈락! 선생님 화면에서 확인해요...';
    resetMicButton();
  }
  /* 🎤 마이크: ChaeumMic(하나만 만들어 재사용하는 SpeechRecognition) —
     · Android Chrome 권한 팝업이 단어마다 반복되지 않아요 (인스턴스 1개 재사용)
     · iOS Safari: interimResults=true — 말하는 도중 중간 결과도 즉시 판정!
     · 듣는 동안 BGM 완전 음소거(SFX.micMute) → 끝나면 원래대로 */
  function toggleMic() {
    var st = R.state, ch = st && st.challenge;
    if (R.view !== 'challenge' || !ch || st.result || R.paused) return;
    if (R.local.micOn) { stopMic(); $('#rmNote').textContent = ''; return; }
    if (R.local.resultSent) return;
    var MIC = window.ChaeumMic;
    if (!MIC || !MIC.supports()) {
      $('#rmNote').textContent = '이 브라우저는 마이크 읽기를 지원하지 않아요. 선생님 화면에서 통과를 눌러 주세요!';
      return;
    }
    MIC.retryReset();           // network·no-speech 등 일시 오류 뒤 다시 누르면 스스로 회복
    $('#rmHeard').textContent = '';
    $('#rmNote').textContent = MIC.hint();   // 첫 요청이면 "팝업에서 '사이트 방문 시 허용'을 눌러 주세요!"
    R.local.micOn = true;
    R.local.micWord = ch.word;
    var btn = $('#rmMicBtn');
    btn.classList.add('listening');
    $('#rmMicLabel').textContent = '듣고 있어요... 읽어 보세요!';
    var word = ch.word;
    var started = MIC.start(word, function (alts) {
      for (var q = 0; q < alts.length && q < 3; q++) { if (matchWord(alts[q], word)) return alts[q]; }
      return '';
    }, {
      onStart: function () { if (R.local.micOn) $('#rmNote').textContent = ''; },
      onInterim: function (heard) {
        if (!heard) return;
        $('#rmHeard').innerHTML = '듣는 중: <b>“' + esc(heard) + '”</b>';
        try { R.rt.send({ type: 'heard', text: heard.slice(0, 80) }); } catch (e) { }
      },
      onMatch: function (matched) {
        resetMicButton();
        // 실제로 매칭된 발화를 그대로 보여주고·방송하고·그 발화로 판정 (화면엔 "be", 판정은 정답! 불일치 방지)
        var shown = String(matched || '').trim();
        if (shown) {
          $('#rmHeard').innerHTML = '내가 말한 소리: <b>“' + esc(shown) + '”</b>';
          try { R.rt.send({ type: 'heard', text: shown.slice(0, 80) }); } catch (e) { }
        }
        sendResult(true, matched);
      },
      onFail: function (heard) {
        resetMicButton();
        var shown = String(heard || '').trim();
        if (shown) {
          $('#rmHeard').innerHTML = '내가 말한 소리: <b>“' + esc(shown) + '”</b>';
          try { R.rt.send({ type: 'heard', text: shown.slice(0, 80) }); } catch (e) { }
        }
        sendResult(false, heard);
      },
      onError: function (code) {
        resetMicButton();
        var msg = MIC.errText(code);
        if (msg) $('#rmNote').textContent = msg;
      },
      onEnd: function () { resetMicButton(); }
    });
    if (!started) resetMicButton();
  }

  /* ---------- speech matching ---------------------------------------------- */
  /* ---------- speech matching (ChaeumSpeech.strictMatch) -------------------
     숫자↔영어(0~1000 · 서수) · 정해진 동음이의어만 같은 키로 정규화하고,
     나머지는 '정확히 같은 단어'(복수형 포함)만 통과해요.
     비슷하게 들리는 다른 단어(bear↔there · cat↔bat · dog↔log)는 절대 통과하지 않아요! */
  function matchWord(heard, word) {
    var SP = window.ChaeumSpeech;
    if (!SP || !SP.strictMatch) return false;
    try { return SP.strictMatch(heard, word); } catch (e) { return false; }
  }

  /* ======================================================================
     WINNER
     ====================================================================== */
  function party() {
    var wrap = document.createElement('div');
    wrap.className = 'rm-party';
    var emo = ['🎉', '🎊', '⭐', '🏆', '✨', '🥳'];
    for (var i = 0; i < 26; i++) {
      var s = document.createElement('span');
      s.textContent = emo[i % emo.length];
      s.style.left = (Math.random() * 96) + 'vw';
      s.style.animationDuration = (1.6 + Math.random() * 1.6) + 's';
      s.style.animationDelay = (Math.random() * 0.5) + 's';
      wrap.appendChild(s);
    }
    document.body.appendChild(wrap);
    setTimeout(function () { try { wrap.remove(); } catch (e) { } }, 4200);
  }
  function renderWinner() {
    var st = R.state; if (!st) return;
    var me = myPlayer();
    var winner = playerById(st.winnerId);
    var isMe = winner && me && winner.id === me.id;
    var wtd = winner ? teamDef(winner.team) : null;
    var myTeamWon = !!(wtd && me && me.team === winner.team);
    var celebrated = isMe || myTeamWon;
    $('#rmWinTitle').textContent = wtd
      ? (wtd.emoji + (myTeamWon ? ' 우리 팀 우승!' : ' ' + wtd.name + ' 우승!'))
      : (isMe ? '우승!' : 'FINISH!');
    var c = connyById(isMe ? me.conny : (winner ? winner.conny : 1));
    var art = $('#rmWinArt'); art.style.setProperty('--cbg', c.bg);
    $('#rmWinImg').src = connyImg(c.id);
    setTeamBadge('#rmWinTeam', winner ? winner.team : -1);
    setTeamScore('#rmWinScore', me ? me.team : -1);
    if (wtd) {
      $('#rmWinSub').textContent = myTeamWon
        ? ('👑 MVP ' + winner.name + ' — 우리 팀이 우승했어요! 🎉')
        : (winner ? ('👑 MVP ' + winner.name + ' · ' + connyById(winner.conny).name + ' — 다음 판엔 우리 팀이 이겨요!') : '축하해요!');
    } else {
      $('#rmWinSub').textContent = isMe
        ? (me.name + ' · ' + c.name + ' — 축하해요! 🎉')
        : (winner ? winner.name + '님이 우승했어요!' + (me ? ' (내 자리: ' + me.pos + '번 칸)' : '') : '축하해요!');
    }
    renderMiniRoster($('#rmWinRoster'));
    var key = (st.round || 0) + '|' + st.winnerId;
    if (R.confettiKey !== key) {
      R.confettiKey = key;
      if (celebrated) { SFX.win(); party(); }
      else SFX.bonus();
    }
  }

  /* ======================================================================
     INIT
     ====================================================================== */
  /* ======================================================================
     나가기 (🚪) — 확인 → bye 전송 → 연결 정리 → 입장 화면으로
     ====================================================================== */
  function openLeaveConfirm() {
    if (!R.joined) return;
    var el = $('#rmLeaveConfirm');
    if (el) el.hidden = false;
  }
  function closeLeaveConfirm() {
    var el = $('#rmLeaveConfirm');
    if (el) el.hidden = true;
  }
  function leaveRoom() {
    closeLeaveConfirm();
    if (R.local.leaving) return;
    R.local.leaving = true;
    var old = R.rt;
    try { if (old && R.joined) old.send({ type: 'bye' }); } catch (e) { }
    try { stopMic(); } catch (e) { }
    try { resetDiceVisual(); } catch (e) { }
    clearIdentity();
    R.joined = false; R.joining = false; R.auto = false; R.closed = false; R.closedReason = '';
    R.stale = false; R.syncDueAt = 0; R.deadSince = 0; R.state = null;
    R.playerId = null; R.name = ''; R.myConny = null; R.pickConny = null;
    R.paused = false; R.view = ''; R.gridKey = ''; R.confettiKey = '';
    R.local = freshLocal();
    var nm = $('#rmName'); if (nm) nm.value = '';
    var err = $('#rmJoinError'); if (err) err.textContent = '';
    renderPause();
    connect();   // 바로 새 연결을 준비해 둬요 (이전 연결은 bye 가 나간 뒤 잠시 뒤에 닫기)
    if (old) setTimeout(function () { try { old.close(); } catch (e) { } }, 180);
    startPeek();
    render();
    setTimeout(function () {
      R.local.leaving = false;
      render();
      setTimeout(function () { if (R.rt && !R.state) { try { R.rt.send({ type: 'peek' }); } catch (e) { } } }, 350);
    }, 200);
  }

  function bindEvents() {
    $('#rmEnterBtn').addEventListener('click', onEnterClick);
    $('#rmName').addEventListener('input', function () { if (this.value.trim()) joinError(''); renderJoin(); });
    $('#rmName').addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); onEnterClick(); }
    });
    $('#rmTtsBtn').addEventListener('click', function () {
      var st = R.state;
      if (st && st.challenge && st.challenge.word) speak(st.challenge.word.say);
    });
    $('#rmMicBtn').addEventListener('click', toggleMic);
    // 폰 퀴즈(스펠링 타일 · 뜻 카드 · 지우기 · 발음 듣기) — 위임 클릭
    $('#rmChallenge').addEventListener('click', function (e) {
      var tile = e.target.closest('.sp-tile');
      if (tile) {
        if (tile.classList.contains('chunk-tile')) onChunkTile(+tile.dataset.chunk);
        else onSpellTile(+tile.dataset.tile);
        return;
      }
      var undo = e.target.closest('#rmSpUndo');
      if (undo) { onSpellUndo(); return; }
      var card = e.target.closest('#rmMnGrid .mn-card');
      if (card) { onMeaningPick(+card.dataset.i); return; }
      if (e.target.closest('#rmSndSaidBtn')) { onPhoneSaid(); return; }
      if (e.target.closest('[data-tts]')) {
        var st = R.state;
        if (st && st.challenge && st.challenge.word) speak(st.challenge.word.say);
      }
    });
    // 🚪 나가기 (모든 화면 상단 바 공통)
    document.addEventListener('click', function (e) {
      if (e.target.closest('[data-leave]')) { openLeaveConfirm(); return; }
      if (e.target.closest('#rmClosedAgain')) { reopenJoin(); return; }
    });
    $('#rmLeaveNo').addEventListener('click', closeLeaveConfirm);
    $('#rmLeaveYes').addEventListener('click', leaveRoom);
    $('#rmLeaveConfirm').addEventListener('click', function (e) { if (e.target === this) closeLeaveConfirm(); });
    bindDiceGestures();
    setupShake();

    document.addEventListener('pointerdown', function () { try { SFX.warm(); } catch (e) { } }, { once: true });

    // iOS Safari: 배경에 있다 돌아오기 · bfcache 복원 · 포커스 · 온라인 복귀 → 즉시 다시 동기화
    document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') onResume(); });
    window.addEventListener('pageshow', onResume);
    window.addEventListener('focus', onResume);
    // 참고: 이름을 정리할 때(탭 닫기·새로고침 등) bye 를 보내 보드는 바로 '나갔어요'로 표시하지만,
    // 보드는 6초 유예를 두고 차례를 넘겨요 → 그 사이 같은 playerId 로 다시 붙으면 차례까지 그대로!
    // (iOS Safari 앱 전환·bfcache 는 persisted=true 라서 bye 를 보내지 않아요.)
    window.addEventListener('pagehide', function (e) {
      if (e && e.persisted) return;
      if (R.joined && R.rt) { try { R.rt.send({ type: 'bye' }); } catch (e2) { } }
    });
    window.addEventListener('online', onResume);
  }

  function startPeek() {
    if (R.peekTimer) return;
    R.peekTimer = setInterval(function () {
      if (R.closed || R.joined) { clearInterval(R.peekTimer); R.peekTimer = null; return; }
      if (R.state || !R.rt) return;
      try { R.rt.send({ type: 'peek' }); } catch (e) { }
    }, 1500);
  }

  function init() {
    bindEvents();
    // 새로고침 · 탭 복원 자동 재입장 — 같은 방·같은 playerId 이면 보드가 기존 자리(칸·코니)를 그대로 돌려줘요
    var saved = loadIdentity();
    if (saved) {
      R.playerId = saved.playerId; R.name = saved.name;
      if (saved.conny) { R.pickConny = saved.conny; R.myConny = saved.conny; }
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
          joinError('선생님 화면과 다시 연결하지 못했어요. 이름을 확인하고 [방 입장!]을 눌러 주세요!');
          startPeek();
          render();
        }
      }, 6000);
    } else {
      // 입장 화면에서도 현재 방 상태(교재·사용 중인 코니)를 받기 위해 가볍게 요청
      setTimeout(function () { if (R.rt && !R.state) { try { R.rt.send({ type: 'peek' }); } catch (e) { } } }, 350);
      startPeek();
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
        var mine = (R.view === 'dice' || R.view === 'challenge');
        if (now - R.lastMsgAt >= (mine ? BEAT_AFTER : PROBE_AFTER)) sendSyncReq();
      }
    }, 700);

    // debug / QA hooks
    window.__room = {
      R: R, toss: toss, sendResult: sendResult, matchWord: matchWord, render: render,
      leaveRoom: leaveRoom, onSpellTile: onSpellTile, onChunkTile: onChunkTile, onMeaningPick: onMeaningPick,
      onPhoneSaid: onPhoneSaid, isSoundMode: isSoundMode,
      getTransport: function () { return R.rt; },
      sync: sendSyncReq, recover: recoverConnection, reopen: reopenJoin
    };
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
