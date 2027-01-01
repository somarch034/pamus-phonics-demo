/* ==========================================================================
   채움 게임관 2호 · 단어·그림 짝 맞추기 — 학생 폰 컨트롤러 (?room=XXXX)
   - /game/match/?room=XXXX 로 열리면 솔로 화면을 숨기고 이 모드가 동작
   - 칠판 보드(/game/match/board/)와 realtime.js 로 연결:
       · 방 코드로 들어가 이름·코니 고르고 입장 (같은 이름 재입장 → 점수·차례 그대로!)
       · 내 차례: 폰에 보이는 카드 번호판을 톡톡 → 칠판 카드가 뒤집혀요
       · 짝 성공 = +1점 + 한 번 더! / 실패 = 자동으로 다음 친구 차례
       · 🚪 나가기 → bye 전송 (칠판이 차례를 안전하게 넘겨요) · 토스트 하단 표시
   ========================================================================== */
(function () {
  'use strict';

  var params = new URLSearchParams(location.search);
  function RT_clean(r) { return String(r || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6); }
  var roomParam = RT_clean(params.get('room')) || '';
  if (!roomParam) return; // ── 솔로 / 패스앤플레이: match.js 가 그대로 동작 ──

  var CFG = window.CHAEUM_MATCH;
  var CORE = window.ChaeumMatchCore;
  var SFX = window.ChaeumSfx;
  var RT = window.ChaeumRealtime;

  var $ = function (s, r) { return (r || document).querySelector(s); };
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }
  function connyById(id) { return CFG.connies.filter(function (c) { return c.id === id; })[0] || CFG.connies[0]; }
  function connyImg(id) { return connyById(id).img; }

  /* ---------- hide solo UI, add room root -------------------------------- */
  ['joinScreen', 'gameScreen', 'winModal', 'pairFlash'].forEach(function (id) {
    var el = document.getElementById(id);
    if (el) el.hidden = true;
  });
  document.body.classList.add('room-mode');
  try { if (SFX && SFX.bgmEnable) SFX.bgmEnable(false); } catch (e) { }   // 📱 학생 폰 BGM OFF 고정 (#98763)
  try { document.title = '📱 짝 맞추기 컨트롤러 · 채움 플레이그라운드 2호'; } catch (e) { }

  var RM_LEAVE = '<button type="button" class="rm-leave" data-leave="1" aria-label="방에서 나가기">🚪 나가기</button>';
  function rmTop(tagId, tagTxt) {
    return '<header class="rm-top"><span class="rm-tag" id="' + tagId + '">' + tagTxt + '</span>' +
      '<span class="rm-conn">🟡 연결 중...</span>' + RM_LEAVE + '</header>';
  }

  var root = document.createElement('div');
  root.id = 'roomRoot';
  root.innerHTML =
    '<!-- JOIN -->' +
    '<section id="rmJoin" class="screen join-screen rm-screen rm-join" hidden>' +
    '  <header class="join-head">' +
    '    <div class="top-links"><span class="rm-tag" id="rmJoinRoom">📱 방 코드 ----</span><span class="rm-conn">🟡 연결 중...</span></div>' +
    '    <p class="kicker">CHAEUM PLAYGROUND · 2호 · 실시간</p>' +
    '    <h1 class="join-title">단어·그림 짝 맞추기</h1>' +
    '    <div class="deck-row"><span class="deck-pill" id="rmDeckPill">덱 확인 중...</span></div>' +
    '    <p class="rm-conn-line connecting" id="rmJoinConn">🟡 선생님 화면에 연결 중...</p>' +
    '  </header>' +
    '  <main class="join-card">' +
    '    <div class="join-form">' +
    '      <label class="field-label" for="rmName">이름이나 별명</label>' +
    '      <input id="rmName" class="name-input" type="text" maxlength="10" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="이름이나 별명을 입력하세요" enterkeyhint="done">' +
    '      <p class="pick-title">함께할 코니를 골라요!</p>' +
    '      <div class="av-grid" id="rmAvGrid" role="radiogroup" aria-label="코니 8마리 선택"></div>' +
    '      <p class="pick-note" id="rmAvNote" hidden></p>' +
    '      <p class="join-error" id="rmJoinError" role="alert"></p>' +
    '    </div>' +
    '    <div class="join-actions">' +
    '      <button type="button" class="btn primary big" id="rmEnterBtn" style="grid-column:1/-1">방 입장!</button>' +
    '    </div>' +
    '  </main>' +
    '  <p class="foot">© 2026 리더스채움학원 · CHAEUM STUDIOS</p>' +
    '</section>' +

    '<!-- LOBBY -->' +
    '<section id="rmLobby" class="rm-screen rm-lobby" hidden>' +
    rmTop('rmLobbyRoom', '📱 방 코드 ----') +
    '  <div class="rm-card rm-me-card">' +
    '    <div class="rm-me-art" id="rmLobbyArt"><img id="rmLobbyImg" alt=""></div>' +
    '    <h2 class="rm-me-name" id="rmLobbyName">민수</h2>' +
    '    <p class="rm-me-sub" id="rmLobbySub">방에 입장했어요! 🎉</p>' +
    '    <div class="team-bar" id="rmLobbyTeams" hidden></div>' +
    '    <div class="rm-mini-row" id="rmLobbyRoster"></div>' +
    '  </div>' +
    '  <div class="rm-card" style="text-align:center">' +
    '    <p class="rm-big-who">🃏 선생님이 게임을 시작할 때까지 기다려요!</p>' +
    '    <p class="rm-big-hint" id="rmLobbyHint">카드를 뒤집어 단어와 그림을 맞춰요. 짝을 맞추면 한 번 더!</p>' +
    '  </div>' +
    '  <p class="foot">© 2026 리더스채움학원 · CHAEUM STUDIOS</p>' +
    '</section>' +

    '<!-- WAIT -->' +
    '<section id="rmWait" class="rm-screen rm-wait" hidden>' +
    rmTop('rmWaitRoom', '📱 방 코드 ----') +
    '  <div class="rm-card rm-me-card">' +
    '    <div class="rm-me-art" id="rmWaitArt"><img id="rmWaitImg" alt=""></div>' +
    '    <h2 class="rm-me-name" id="rmWaitName">민수</h2>' +
    '    <p class="rm-big-who" id="rmWaitWho">○○님 차례예요!</p>' +
    '    <p class="rm-big-hint" id="rmWaitHint">조금만 기다려요~ 곧 내 차례가 와요!</p>' +
    '    <div class="team-bar" id="rmWaitTeams" hidden></div>' +
    '    <div class="rm-mini-row" id="rmWaitRoster"></div>' +
    '    <p class="rm-pause" id="rmWaitPause" hidden>⏸ 선생님이 게임을 잠깐 멈췄어요</p>' +
    '  </div>' +
    '  <p class="foot">© 2026 리더스채움학원 · CHAEUM STUDIOS</p>' +
    '</section>' +

    '<!-- PREVIEW (시작 전 5초 외우기) -->' +
    '<section id="rmPreview" class="rm-screen rm-preview" hidden>' +
    rmTop('rmPreviewRoom', '📱 방 코드 ----') +
    '  <div class="rm-preview-top">' +
    '    <div class="preview-badge" id="rmPvBadge">' +
    '      <span class="pv-ico" aria-hidden="true">👀</span>' +
    '      <span class="pv-label">외우세요!</span>' +
    '      <b class="pv-num" id="rmPvNum">5</b>' +
    '      <span class="pv-unit">초</span>' +
    '    </div>' +
    '  </div>' +
    '  <div class="rm-card">' +
    '    <div class="rm-turn-head">' +
    '      <span class="rm-turn-badge" id="rmPvBadgeTag">👀 외우는 시간!</span>' +
    '      <span class="rm-turn-sub" id="rmPvSub">5초 동안 카드를 외워요!</span>' +
    '    </div>' +
    '    <div class="team-bar" id="rmPreviewTeams" hidden style="margin:0 0 8px"></div>' +
    '    <div class="rm-slot-grid" id="rmPvGrid" aria-label="카드 미리보기"></div>' +
    '    <p class="rm-grid-note" id="rmPvNote">카드를 외우고 있으면 곧 뒤집혀요! 선생님이 시작하면 눌러서 뒤집을 수 있어요.</p>' +
    '  </div>' +
    '  <div class="rm-mini-row" id="rmPreviewRoster"></div>' +
    '  <p class="foot">© 2026 리더스채움학원 · CHAEUM STUDIOS</p>' +
    '</section>' +

    '<!-- MY TURN -->' +
    '<section id="rmTurn" class="rm-screen rm-turn" hidden>' +
    rmTop('rmTurnRoom', '📱 방 코드 ----') +
    '  <div class="rm-card">' +
    '    <div class="rm-turn-head">' +
    '      <span class="rm-turn-badge" id="rmTurnBadge">🎯 내 차례!</span>' +
    '      <span class="rm-turn-sub" id="rmTurnSub">카드를 두 장 톡톡!</span>' +
    '    </div>' +
    '    <div class="team-bar" id="rmTurnTeams" hidden style="margin:0 0 8px"></div>' +
    '    <div class="rm-slot-grid" id="rmSlotGrid" aria-label="카드 번호판"></div>' +
    '    <p class="rm-grid-note" id="rmGridNote">번호를 누르면 칠판 카드가 뒤집혀요!</p>' +
    '    <p class="rm-pause" id="rmTurnPause" hidden>⏸ 선생님이 게임을 잠깐 멈췄어요</p>' +
    '  </div>' +
    '  <div class="rm-mini-row" id="rmTurnRoster"></div>' +
    '  <p class="foot">© 2026 리더스채움학원 · CHAEUM STUDIOS</p>' +
    '</section>' +

    '<!-- WINNER -->' +
    '<section id="rmWinner" class="rm-screen rm-winner" hidden>' +
    rmTop('rmWinRoom', '📱 방 코드 ----') +
    '  <div class="rm-card rm-me-card">' +
    '    <div class="rm-me-art" id="rmWinArt"><img id="rmWinImg" alt=""></div>' +
    '    <h2 class="rm-me-name" id="rmWinWho">🏆 우승!</h2>' +
    '    <p class="rm-me-sub" id="rmWinSub"></p>' +
    '    <ol class="rank-list" id="rmWinRank"></ol>' +
    '    <p class="rm-big-hint" style="margin-top:10px">다음 판도 기대해요!</p>' +
    '  </div>' +
    '  <p class="foot">© 2026 리더스채움학원 · CHAEUM STUDIOS</p>' +
    '</section>' +

    '<!-- LEAVE CONFIRM -->' +
    '<div class="rm-confirm" id="rmConfirm" hidden>' +
    '  <div class="rm-confirm-card">' +
    '    <p>방에서 나갈까요?<br><small style="font-size:13px;color:var(--ink-soft)">같은 이름으로 다시 들어오면 이어서 할 수 있어요!</small></p>' +
    '    <div class="rm-confirm-btns">' +
    '      <button type="button" class="btn ghost small" id="rmLeaveNo">계속 하기</button>' +
    '      <button type="button" class="btn small" id="rmLeaveYes" style="background:#FFD9CF">🚪 나가기</button>' +
    '    </div>' +
    '  </div>' +
    '</div>' +
    '<div class="toast" id="rmToast" role="status" aria-live="polite" hidden></div>';
  document.body.appendChild(root);

  /* ---------- state -------------------------------------------------------- */
  var R = {
    room: roomParam, playerId: null, name: '', pickConny: null, pickTouched: false, myConny: null,
    joined: false, joining: false, state: null, paused: false, view: '',
    rt: null, joinTimer: null, gridKey: '', avKey: '', pvKey: '',
    lastMsgAt: 0, lastSyncAt: 0, syncDueAt: 0, stale: false, recoverAt: 0, recoverStartedAt: 0, auto: false,
    local: { pendingUntil: 0, lastFlipAt: 0 }
  };
  var VIEW_IDS = { join: 'rmJoin', lobby: 'rmLobby', wait: 'rmWait', preview: 'rmPreview', turn: 'rmTurn', winner: 'rmWinner' };

  /* ---------- reliable state sync ----------------------------------------
     폰이 배경에 있다 돌아오면 WebRTC 연결이 소리 없이 끊겨 있는 경우가 있어요.
     → 로비 대기 중에는 몇 초마다 상태를 다시 요청(sync_req)하고,
       응답이 없으면 연결이 끊긴 것으로 보고 조용히 다시 붙어요.
       다시 붙어도 계속 응답이 없으면(선생님 화면이 닫혔거나 꺼졌음) 방 종료 안내 화면으로. */
  var SYNC_EVERY = 1800;     // 로비 대기 중 상태 재요청 주기
  var SYNC_WAIT = 2200;      // 재요청 응답 대기 한도 (넘으면 끊긴 것)
  var PROBE_AFTER = 4500;    // 게임 화면(상태 변화가 뜸한 구간) 상태 확인 주기
  var RECOVER_WAIT = 4000;   // 재연결 시도 후 다시 시도까지 기다리는 시간
  var GONE_AFTER = 9000;     // 다시 붙었는데도 이만큼 응답이 없으면 방이 닫힌 것으로
  var ID_KEY = 'chaeum_match_pid_' + roomParam;
  function saveIdentity() {
    try {
      sessionStorage.setItem(ID_KEY, JSON.stringify({ playerId: R.playerId, name: R.name, conny: R.myConny || R.pickConny || 1 }));
    } catch (e) { }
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

  var toastTimer = null;
  function toast(msg, ms) {
    var t = $('#rmToast');
    t.textContent = msg; t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.hidden = true; }, ms || 2000);
  }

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

  /* ---------- realtime ----------------------------------------------------- */
  function connect() {
    var conn = RT.create({
      role: 'client',
      room: R.room,
      playerId: R.playerId,
      onMessage: function (msg) { if (conn !== R.rt) return; onRtMessage(msg); },
      onStatus: function () { if (conn === R.rt) { updateConnUI(); requestJoinState(); } },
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
  // 입장 전(이름·코니 고르는 화면)에도 방 상태를 받아 — 이미 누가 쓰는 코니는 막고, 8마리 다 쓰면 겹쳐 쓰기 안내를 띄워요
  var lastJoinSyncAt = 0;
  function requestJoinState() {
    if (R.joined || R.joining || !R.rt) return;
    if (document.visibilityState === 'hidden') return;
    var now = Date.now();
    if (now - lastJoinSyncAt < 1200) return;
    lastJoinSyncAt = now;
    try { R.rt.send({ type: 'sync_req' }); } catch (e) { }
  }
  function recoverConnection() {
    if (!R.joined) return;
    var now = Date.now();
    if (!R.stale) { R.stale = true; R.recoverStartedAt = now; }
    R.syncDueAt = 0; R.lastMsgAt = now; R.recoverAt = now;
    updateConnUI();
    try { if (R.rt) R.rt.close(); } catch (e) { }
    R.rt = null;
    connect();
    if (R.playerId && R.rt) R.rt.setPlayerId(R.playerId);
    // 같은 playerId·이름으로 다시 hello → 보드가 기존 자리(점수·차례·코니) 그대로 이어 줘요
    setTimeout(function () { if (R.rt && (R.joined || R.joining)) sendHello(); }, 60);
  }
  /* 자동 재입장 정보를 지우고 입장 화면으로 — 방 종료/추방/새 방/이름 중복 */
  function resetToJoin(errorMsg) {
    leaveOpen = false;
    R.joined = false; R.joining = false; R.auto = false; R.stale = false;
    R.syncDueAt = 0; R.paused = false; R.state = null; R.view = '';
    R.playerId = null; R.myConny = null; R.pickTouched = false; R.avKey = ''; R.gridKey = ''; R.pvKey = '';
    clearIdentity();
    try { if (R.rt) { R.rt.close(); R.rt = null; } } catch (e) { }
    joinError(errorMsg || '');
    render();
  }
  function stopBgm() {
    /* 📱 학생 폰은 BGM 을 재생하지 않는다 (#98763) */
    try { if (SFX && SFX.bgmEnable) SFX.bgmEnable(false); else if (SFX && SFX.bgmPause) SFX.bgmPause(true); } catch (e) { }
  }
  function roomGone() {
    // 선생님 화면이 사라졌어요(닫힘·꺼짐·무응답) → 깔끔한 '방 종료' 안내 + 자동 재입장 정보 삭제
    stopBgm();
    resetToJoin('🚪 선생님이 방을 종료했어요! 새 방 코드를 받아 다시 입장해 주세요.');
    toast('선생님이 방을 종료했어요!', 2800);
  }
  function onResume() {
    if (!R.joined || !R.rt) return;
    if (document.visibilityState === 'hidden') return;
    if (R.stale) return;                       // 이미 다시 붙는 중
    if (Date.now() - R.lastMsgAt > 12000) { recoverConnection(); return; }
    R.syncDueAt = 0;
    sendSyncReq();
  }
  function onRtMessage(msg) {
    R.lastMsgAt = Date.now();
    R.syncDueAt = 0;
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
        if (!msg.resync) {
          try { SFX.blip(); } catch (e) { }
          toast(msg.rejoined ? '🔄 다시 입장! 이어서 플레이해요!' : '🎉 방에 입장했어요!', 1800);
        }
        afterState();
        break;
      case 'replaced':
        resetToJoin('다른 기기에서 같은 이름으로 다시 들어왔어요. 이 화면은 잠시 쉬어요!');
        break;
      case 'full':
        clearTimeout(R.joinTimer);
        R.joining = false; R.joined = false; R.auto = false;
        clearIdentity();
        joinError('방이 가득 찼어요! (최대 ' + (CFG.maxPlayers || 10) + '명) 선생님께 말해 주세요.');
        render();
        break;
      case 'kicked':
        resetToJoin('선생님 화면에서 내보냈어요. 다시 입장할 수 있어요!');
        break;
      case 'room_closed':
        // 선생님이 방을 종료하거나 새 방을 열었어요 → 게임 화면 즉시 종료 + 입장 화면으로
        stopBgm();
        resetToJoin(msg.reason === 'newroom'
          ? '🆕 새 방이 열렸어요! QR을 다시 찍어 주세요.'
          : '🚪 선생님이 방을 종료했어요! 새 방 코드를 받아 다시 입장해 주세요.');
        toast(msg.reason === 'newroom'
          ? '선생님이 새 방을 열었어요! QR을 다시 찍어 주세요.'
          : '선생님이 방을 종료했어요!', 2800);
        break;
      case 'pause':
        R.paused = !!msg.paused;
        if (R.state) R.state.paused = R.paused;
        render();
        break;
    }
  }
  function afterState() {
    var st = R.state;
    R.paused = !!(st && st.paused);
    render();
  }

  /* ---------- join --------------------------------------------------------- */
  function joinError(msg) {
    var el = $('#rmJoinError');
    if (el) el.textContent = msg || '';
  }
  function deckPillText() {
    var st = R.state;
    if (st && st.settings) {
      return st.settings.short + ' · ' + st.settings.pairs + '쌍' + (st.teamCount ? ' · ' + st.teamCount + '팀전' : '');
    }
    var pDeck = params.get('deck');
    var pPairs = params.get('pairs');
    var pTeam = params.get('team');
    if (pDeck) {
      var d = CORE.deckById(pDeck);
      return d.short + (pPairs ? ' · ' + pPairs + '쌍' : '') + (pTeam && +pTeam ? ' · ' + pTeam + '팀전' : '');
    }
    return '선생님 화면에서 덱을 고르는 중...';
  }
  function nameKey(s) { return String(s || '').trim().replace(/\s+/g, ' ').toLowerCase(); }
  function takenConnies() {
    var used = {};
    var cnt = {};
    CFG.connies.forEach(function (c) { cnt[c.id] = 0; });
    var typed = nameKey(($('#rmName') || {}).value || '');
    if (R.state && R.state.players) {
      R.state.players.forEach(function (p) {
        if (p.id !== R.playerId && !(typed && nameKey(p.name) === typed)) {
          used[p.conny] = p.name;
          if (cnt[p.conny] != null) cnt[p.conny]++;
        }
      });
    }
    if (R.pickConny == null) {
      var pick = null;
      for (var i = 0; i < CFG.connies.length; i++) {
        if (!used[CFG.connies[i].id]) { pick = CFG.connies[i].id; break; }
      }
      // 코니 8마리 모두 사용 중(9·10번째 친구) → 가장 적게 쓴 코니를 기본으로 골라요
      if (pick == null) {
        pick = CFG.connies[0].id;
        for (var j = 0; j < CFG.connies.length; j++) {
          if (cnt[CFG.connies[j].id] < cnt[pick]) pick = CFG.connies[j].id;
        }
      }
      R.pickConny = pick;
    } else if (!R.pickTouched && used[R.pickConny]) {
      // 자동으로 골라 둔 코니를 다른 친구가 먼저 가져갔어요 → 빈 코니로 옮겨요
      for (var k = 0; k < CFG.connies.length; k++) {
        if (!used[CFG.connies[k].id]) { R.pickConny = CFG.connies[k].id; break; }
      }
    }
    return used;
  }
  function renderJoin() {
    $('#rmJoinRoom').textContent = '📱 방 코드 ' + R.room;
    $('#rmDeckPill').textContent = deckPillText();
    var used = takenConnies();
    var allUsed = CFG.connies.every(function (c) { return !!used[c.id]; });
    var note = $('#rmAvNote');
    if (note) {
      note.hidden = !allUsed;
      note.textContent = allUsed ? '코니는 8마리라 9·10번째 친구는 코니를 같이 써요! 원하는 코니를 골라 주세요.' : '';
    }
    var key = R.pickConny + '|' + Object.keys(used).map(function (k) { return k + used[k]; }).join(',');
    if (key !== R.avKey) {
      R.avKey = key;
      var grid = $('#rmAvGrid');
      grid.innerHTML = '';
      CFG.connies.forEach(function (c) {
        var takenBy = used[c.id];
        var locked = !!takenBy && !allUsed;   // 모두 사용 중이면 겹쳐 쓰기 허용 → 선택 가능
        var sel = R.pickConny === c.id;
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'av-opt' + (sel ? ' selected' : '') + (locked ? ' used' : '');
        b.style.setProperty('--cbg', c.bg);
        b.setAttribute('role', 'radio');
        b.setAttribute('aria-checked', sel ? 'true' : 'false');
        b.setAttribute('aria-label', c.name + (locked ? ' (' + takenBy + ' 사용 중)' : (takenBy ? ' (' + takenBy + '와 같이 씀)' : '')));
        if (locked) b.disabled = true;
        b.innerHTML = (locked ? '<span class="used-tag">' + esc(takenBy) + '</span>' : '') +
          '<span class="art"><img src="' + c.img + '" alt="" width="52" height="52"></span>' +
          '<span class="cname">' + esc(c.name) + '</span>';
        b.addEventListener('click', function () {
          if (locked) return;
          R.pickConny = c.id; R.pickTouched = true; SFX.pop(); renderJoin();
        });
        grid.appendChild(b);
      });
    }
    var btn = $('#rmEnterBtn');
    btn.disabled = R.joining;
    btn.textContent = R.joining ? '🟡 들어가는 중...' : '방 입장!';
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
    R.auto = false;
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
    if (!R.joined) return 'join';
    var st = R.state;
    if (!st) return 'lobby';
    if (st.phase === 'lobby') return 'lobby';
    if (st.phase === 'winner') return 'winner';
    if (st.phase === 'preview') return 'preview';
    if (st.phase === 'playing' && st.activeId === R.playerId) return 'turn';
    return 'wait';
  }
  function render() {
    var view = deriveView();
    R.view = view;
    Object.keys(VIEW_IDS).forEach(function (v) {
      var el = document.getElementById(VIEW_IDS[v]);
      if (el) el.hidden = v !== view;
    });
    switch (view) {
      case 'join': renderJoin(); break;
      case 'lobby': renderLobby(); break;
      case 'wait': renderWait(); break;
      case 'preview': renderPreview(); break;
      case 'turn': renderTurn(); break;
      case 'winner': renderWinner(); break;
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

  function roomTags() {
    ['#rmLobbyRoom', '#rmWaitRoom', '#rmPreviewRoom', '#rmTurnRoom', '#rmWinRoom'].forEach(function (s) {
      var el = $(s); if (el) el.textContent = '📱 방 코드 ' + R.room;
    });
  }

  function renderMiniRoster(el, opts) {
    opts = opts || {};
    if (!el) return;
    var st = R.state; if (!st) { el.innerHTML = ''; return; }
    var list = st.players.slice().sort(function (a, b) { return (b.score || 0) - (a.score || 0); });
    el.innerHTML = '';
    list.forEach(function (p) {
      var c = connyById(p.conny);
      var td = teamOf(p);
      var span = document.createElement('span');
      span.className = 'rm-mini' + (p.id === R.playerId ? ' me' : '') + (p.connected === false ? ' gone' : '');
      span.innerHTML = (td ? '<span class="team-dot" style="background:' + td.color + '"></span>' : '') +
        '<img src="' + c.img + '" alt="">' + esc(p.name) +
        (opts.noScore ? '' : ' <span class="rm-mini-score">' + (p.score || 0) + '</span>');
      el.appendChild(span);
    });
  }

  function renderTeamBar(el) {
    if (!el) return;
    var st = R.state;
    if (!st || !st.teamCount || !st.teams) { el.hidden = true; el.innerHTML = ''; return; }
    el.hidden = false;
    el.innerHTML = '';
    var max = 0;
    st.teams.forEach(function (t) { if (t.score > max) max = t.score; });
    st.teams.forEach(function (t) {
      var td = CORE.teamDef(t.team);
      var span = document.createElement('span');
      span.className = 'team-chip' + (t.score === max && max > 0 ? ' lead' : '');
      span.style.setProperty('--team-bg', td.bg);
      span.innerHTML = td.emoji + ' ' + td.name + ' <b>' + t.score + '</b>';
      el.appendChild(span);
    });
  }

  function renderLobby() {
    var st = R.state, me = myPlayer();
    roomTags();
    var connyId = (me && me.conny) || R.myConny || R.pickConny || 1;
    var c = connyById(connyId);
    var art = $('#rmLobbyArt');
    art.style.setProperty('--cbg', c.bg);
    $('#rmLobbyImg').src = c.img; $('#rmLobbyImg').alt = c.name;
    $('#rmLobbyName').textContent = (me && me.name) || R.name;
    $('#rmLobbySub').textContent = st ? '방에 입장했어요! 🎉 (' + st.players.length + '명 참가 중)' : '방에 입장했어요! 🎉';
    var td = teamOf(me);
    $('#rmLobbyHint').textContent = td
      ? td.emoji + ' ' + td.name + ' 소속! 친구들과 힘을 합쳐 짝을 맞춰요. 짝을 맞추면 한 번 더!'
      : (st && st.teamCount ? '선생님이 팀을 나눠 주면 내 팀이 여기에 보여요!' : '카드를 뒤집어 단어와 그림을 맞춰요. 짝을 맞추면 한 번 더!');
    renderTeamBar($('#rmLobbyTeams'));
    renderMiniRoster($('#rmLobbyRoster'), { noScore: true });
  }

  function renderWait() {
    var st = R.state, me = myPlayer();
    roomTags();
    if (!st || !me) return;
    var connyId = me.conny || R.myConny || R.pickConny || 1;
    var c = connyById(connyId);
    var art = $('#rmWaitArt');
    art.style.setProperty('--cbg', c.bg);
    $('#rmWaitImg').src = c.img; $('#rmWaitImg').alt = c.name;
    $('#rmWaitName').textContent = me.name;
    var who = $('#rmWaitWho'), hint = $('#rmWaitHint');
    if (st.phase === 'winner') {
      who.textContent = '🏆 게임 끝!';
      hint.textContent = '다음 판도 기대해요!';
    } else {
      var tp = playerById(st.activeId);
      if (tp) {
        who.textContent = tp.name + '님 차례예요!';
        hint.textContent = '조금만 기다려요~ 곧 내 차례가 와요! (짝 성공 = 한 번 더!)';
      } else {
        who.textContent = '차례를 정하는 중...';
        hint.textContent = '두구두구 두구두구...';
      }
    }
    var prog = (st.matched || 0) + ' / ' + (st.totalPairs || 0) + '쌍';
    $('#rmWaitPause').hidden = !R.paused;
    renderTeamBar($('#rmWaitTeams'));
    renderMiniRoster($('#rmWaitRoster'));
    var hintEl = $('#rmWaitHint');
    hintEl.dataset.prog = prog;
  }

  /* ⏱️ 시작 전 5초 외우기 — 폰에도 칠판과 똑같이 카드를 전부 앞면으로 보여주고 카운트다운!
     미리보기 동안에는 누를 수 없고, "시작!"하고 카드가 뒤집히면 내 차례 화면(누를 수 있음)으로 바뀌어요. */
  function renderPreview() {
    var st = R.state, me = myPlayer();
    roomTags();
    if (!st) return;
    var cards = st.cards || [];
    var total = cards.length;
    var key = (st.round || 0) + '|' + cards.map(function (c) { return c.kind + ':' + (c.img || c.text); }).join(',');
    var grid = $('#rmPvGrid');
    if (R.pvKey !== key) {
      R.pvKey = key;
      var cols = total <= 12 ? 3 : 4;
      grid.style.setProperty('--cols', String(cols));
      grid.innerHTML = cards.map(function (c, i) {
        var inner = c.kind === 'pic'
          ? '<img src="' + c.img + '" alt="" draggable="false">'
          : '<span style="padding:2px;text-align:center">' + esc(c.text) + '</span>';
        return '<span class="rm-slot up pv-card" aria-label="카드 ' + (i + 1) + '">' + inner + '</span>';
      }).join('');
    }
    var left = st.previewLeft != null ? Math.max(0, +st.previewLeft || 0) : 0;
    var numEl = $('#rmPvNum');
    var badge = $('#rmPvBadge');
    if (numEl && numEl.textContent !== String(left)) {
      numEl.textContent = String(left);
      if (badge) {
        badge.classList.toggle('is-last', left > 0 && left <= 3);
        badge.classList.remove('is-tick'); void badge.offsetWidth;
        if (left > 0 && left <= 3) badge.classList.add('is-tick');
      }
    }
    var sub = $('#rmPvSub');
    if (sub) sub.textContent = left > 0 ? (left + '초 동안 카드를 외워요! 곧 뒤집혀요!') : '시작! 이제 카드를 뒤집어요!';
    var note = $('#rmPvNote');
    if (note) note.textContent = me && me.id === st.activeId
      ? '네가 먼저 시작해요! 카드를 외워 두면 유리해요.'
      : '카드를 외우고 있으면 곧 뒤집혀요!';
    renderTeamBar($('#rmPreviewTeams'));
    renderMiniRoster($('#rmPreviewRoster'));
  }

  function slotHTML(card, i, canFlip) {
    var cls = 'rm-slot';
    if (card.state === 'matched') cls += ' matched';
    else if (card.state === 'up') cls += ' up';
    else if (!canFlip) cls += ' dim';
    var inner;
    if (card.state === 'down') inner = '<span class="num">' + (i + 1) + '</span>';
    else if (card.kind === 'pic') inner = '<img src="' + card.img + '" alt="" draggable="false">';
    else inner = '<span style="padding:2px;text-align:center">' + esc(card.text) + '</span>';
    return '<button type="button" class="' + cls + '" data-i="' + i + '"' +
      (card.state === 'down' && canFlip ? '' : ' disabled') +
      ' aria-label="카드 ' + (i + 1) + '">' + inner + '</button>';
  }

  function renderTurn() {
    var st = R.state, me = myPlayer();
    roomTags();
    if (!st || !st.players) return;
    var total = st.cards ? st.cards.length : 0;
    var canFlip = st.phase === 'playing' && st.activeId === R.playerId && !st.locked && !st.paused && !me.matchedLock;
    var now = Date.now();
    if (now < R.local.pendingUntil) canFlip = false;
    var grid = $('#rmSlotGrid');
    var cols = total <= 12 ? 3 : 4;
    grid.style.setProperty('--cols', String(cols));
    grid.innerHTML = (st.cards || []).map(function (c, i) { return slotHTML(c, i, canFlip); }).join('');
    var btns = grid.querySelectorAll('.rm-slot');
    for (var i = 0; i < btns.length; i++) {
      btns[i].addEventListener('click', onSlotTap);
    }
    var td = teamOf(me);
    $('#rmTurnBadge').textContent = '🎯 내 차례!';
    var sub = (st.matched || 0) + '/' + (st.totalPairs || 0) + '쌍';
    if (td) sub += ' · ' + td.emoji + ' ' + td.name;
    $('#rmTurnSub').textContent = sub;
    if (st.locked && st.phase === 'playing') $('#rmGridNote').textContent = st.banner || '👀 카드를 외우는 중... 곧 시작해요!';
    else if (st.paused) $('#rmGridNote').textContent = '⏸ 잠깐 멈췄어요. 곧 이어서!';
    else if (now < R.local.pendingUntil) $('#rmGridNote').textContent = '카드를 뒤집는 중...';
    else $('#rmGridNote').textContent = '번호를 누르면 칠판 카드가 뒤집혀요! 짝을 맞추면 한 번 더!';
    $('#rmTurnPause').hidden = !R.paused;
    renderTeamBar($('#rmTurnTeams'));
    renderMiniRoster($('#rmTurnRoster'));
  }

  function onSlotTap(e) {
    var st = R.state;
    if (!st || st.phase !== 'playing' || st.activeId !== R.playerId || st.locked || st.paused) return;
    if (Date.now() < R.local.pendingUntil) return;
    var btn = e.currentTarget;
    var i = +btn.dataset.i;
    var card = st.cards && st.cards[i];
    if (!card || card.state !== 'down') return;
    R.local.pendingUntil = Date.now() + 380;
    try { SFX.warm(); } catch (err) { }
    SFX.flip();
    try { R.rt.send({ type: 'flip', index: i, playerId: R.playerId }); } catch (err) { }
    render();
    // 잠금이 풀리면 번호판을 다시 활성화 (상태 메시지가 늦게 와도 막히지 않게)
    setTimeout(function () { if (R.view === 'turn' && Date.now() >= R.local.pendingUntil - 10) renderTurn(); }, 400);
  }

  function renderWinner() {
    var st = R.state, me = myPlayer();
    roomTags();
    if (!st) return;
    var connyId = (me && me.conny) || R.myConny || R.pickConny || 1;
    var c = connyById(connyId);
    var art = $('#rmWinArt');
    art.style.setProperty('--cbg', c.bg);
    $('#rmWinImg').src = c.img; $('#rmWinImg').alt = c.name;
    $('#rmWinWho').textContent = st.winnerLabel || '🏆 게임 끝!';
    $('#rmWinSub').textContent = (me ? me.name + ' · ' + (me.score || 0) + '쌍' : '') + ' · ' + (st.matched || 0) + '/' + (st.totalPairs || 0) + '쌍 완성';
    var ol = $('#rmWinRank');
    ol.innerHTML = '';
    (st.rank || []).forEach(function (r, i) {
      var li = document.createElement('li');
      if (i === 0) li.className = 'first';
      if (r.team >= 0) {
        var td = CORE.teamDef(r.team);
        li.innerHTML = '<span class="rk-pos">' + (i + 1) + '</span><span class="rk-dot" style="background:' + td.color + '"></span>' +
          '<span class="rk-name">' + td.emoji + ' ' + td.name + '</span><span class="rk-score">' + r.score + '쌍</span>';
      } else {
        var cc = connyById(r.conny || 1);
        li.innerHTML = '<span class="rk-pos">' + (i + 1) + '</span><img class="rk-av" src="' + cc.img + '" alt="">' +
          '<span class="rk-name">' + esc(r.name) + '</span><span class="rk-score">' + r.score + '쌍</span>';
      }
      ol.appendChild(li);
    });
  }

  /* ---------- leave confirm ------------------------------------------------ */
  var leaveOpen = false;
  function renderConfirm() {
    var c = $('#rmConfirm');
    if (c) c.hidden = !leaveOpen;
  }
  function openLeaveConfirm() { leaveOpen = true; renderConfirm(); }
  function closeLeaveConfirm() { leaveOpen = false; renderConfirm(); }
  function doLeave() {
    closeLeaveConfirm();
    try { if (R.rt && R.joined) R.rt.send({ type: 'bye', playerId: R.playerId }); } catch (e) { }
    R.joined = false; R.joining = false; R.auto = false; R.state = null; R.view = '';
    R.stale = false; R.syncDueAt = 0;
    R.playerId = null; R.myConny = null; R.pickTouched = false;
    R.avKey = ''; R.gridKey = ''; R.pvKey = '';
    clearIdentity();
    joinError('');
    render();
    toast('🚪 방에서 나왔어요. 같은 이름으로 다시 들어오면 이어서 할 수 있어요!', 2400);
  }

  /* ---------- events ------------------------------------------------------- */
  document.addEventListener('click', function (e) {
    if (e.target.closest('[data-leave]')) { openLeaveConfirm(); return; }
    if (e.target.closest('#rmLeaveNo')) { closeLeaveConfirm(); return; }
    if (e.target.closest('#rmLeaveYes')) { doLeave(); return; }
  });
  var nameInput = $('#rmName');
  if (nameInput) {
    nameInput.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); onEnterClick(); }
    });
    nameInput.addEventListener('input', function () { if (R.view === 'join') renderJoin(); });
  }
  var enterBtn = $('#rmEnterBtn');
  if (enterBtn) enterBtn.addEventListener('click', onEnterClick);

  window.addEventListener('pagehide', function () {
    if (R.joined && R.rt) { try { R.rt.send({ type: 'bye', playerId: R.playerId }); } catch (e) { } }
  });

  /* ---------- boot --------------------------------------------------------- */
  window.__room = { R: R, sync: sendSyncReq, recover: recoverConnection };

  // 새로고침·탭 복원 자동 재입장 — 같은 방에서 같은 이름(playerId)이면 보드가 자리를 그대로 돌려줘요
  var savedId = loadIdentity();
  if (savedId) {
    R.playerId = savedId.playerId; R.name = savedId.name; R.auto = true; R.joining = true;
    if (savedId.conny != null) R.pickConny = savedId.conny;
    var nameEl = $('#rmName'); if (nameEl) nameEl.value = savedId.name;
  }
  connect();
  if (R.playerId && R.rt) R.rt.setPlayerId(R.playerId);
  setTimeout(requestJoinState, 80);
  if (savedId) {
    sendHello();
    clearTimeout(R.joinTimer);
    R.joinTimer = setTimeout(function () {
      if (R.joining && !R.joined) {
        R.joining = false; R.auto = false; R.playerId = null;
        clearIdentity();
        joinError('선생님 화면과 다시 연결하지 못했어요. 이름을 확인하고 [방 입장!] 을 눌러 주세요!');
        render();
      }
    }, 6000);
  }

  // 상태 동기화 감시 — 로비 대기 중 재요청, 응답 없으면 조용히 재연결, 계속 없으면 방 종료 안내
  setInterval(function () {
    if (!R.joined || !R.rt) return;
    if (document.visibilityState === 'hidden') return;
    var now = Date.now();
    if (R.stale) {
      if (now - R.recoverStartedAt > GONE_AFTER) { roomGone(); return; }
      if (now - R.recoverAt > RECOVER_WAIT) recoverConnection();
      return;
    }
    if (R.syncDueAt && now > R.syncDueAt) { recoverConnection(); return; }
    if (R.view === 'lobby') {
      if (now - R.lastSyncAt >= SYNC_EVERY) sendSyncReq();
    } else if (now - R.lastMsgAt >= PROBE_AFTER) {
      sendSyncReq();
    }
  }, 700);
  // 입장 화면에서도 로스터·코니 사용 현황을 주기적으로 새로고침
  setInterval(requestJoinState, 1800);
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') onResume(); });
  window.addEventListener('pageshow', onResume);
  window.addEventListener('focus', onResume);
  window.addEventListener('online', onResume);

  render();
})();
