/* ==========================================================================
   채움 플레이그라운드 · 시한폭탄 돌리기 — 실시간 칠판 보드 (HOST)
   · 학생 폰(/game/bomb/?room=XXXX) = 마이크 발음 폭탄 컨트롤러
   · 라운드(=폭탄 하나) 시작 → 랜덤 도화선(랜덤 12~25 / 짧게 8~15 / 길게 18~35초)
     → 랜덤 친구에게 폭탄 + 단어 → 그 친구가 정확히 발음하면 [패스] →
       💨 휙! 다른 친구에게 폭탄 + 새 단어 (도화선은 계속 타요!)
   · 선생님 [✓ 패스!] = 지금 폭탄 든 학생을 강제로 패스 (시끄러운 교실 대비)
   · 도화선 0 → 💥 펑! 폭탄 든 친구 +1 펑 → 2.5초 뒤 다음 폭탄 자동 시작
   · 모든 폭탄 끝 → 개인 우승(폭탄 덜 터진 순 · 패스 많은 순) / 팀 우승(TEAM WIN!)
   · 남은 초는 학생 폰에 보내지 않아요! 대신 점점 빨라지는 'fuse' 박자만 보내요.
   전송 계층: ../realtime.js (BroadcastChannel + PeerJS · chaeum-bomb- 방)
   ========================================================================== */
(function () {
  'use strict';

  var DATA = window.CHAEUM_BOMB_DATA;
  var CFG = window.CHAEUM_BOMB;
  var CORE = window.ChaeumBombCore;
  var SFX = window.ChaeumSfx;
  var RT = window.ChaeumRealtime;
  var PHON = window.ChaeumPhonics;      /* 🐣 파닉스 빈칸 공용 도우미 (phonics_mode.js) */

  var $ = function (s, r) { return (r || document).querySelector(s); };
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }
  function connyById(id) { return CFG.connies.filter(function (c) { return c.id === id; })[0] || CFG.connies[0]; }
  function connyImg(id) { return '../' + connyById(id).img; }
  function meaningLine(it) {
    if (!it) return '';
    if (it.m) return it.m;
    return [it.grp, it.ipa].filter(Boolean).join(' · ');
  }

  var params = new URLSearchParams(location.search);
  var LS_KEY = 'chaeum_bomb_board_v1';
  var PHONICS_LS = 'chaeum_bomb_phonics_v1';
  var BGM_LS = 'chaeum_bomb_bgm';
  var BGM_TRACK_LS = 'chaeum_bomb_bgm_track';
  var MAX_PLAYERS = CFG.maxPlayers || 16;
  var BOOM_HOLD = 1500;   /* 펑! → 다음 폭탄 자동 전환 1.5초 (#98763 · 8게임 표준) */
  var TICK_GAP = [1000, 650, 400, 220];   // 도화선 박자 간격 (ms) — level 0~3

  /* ---------- state -------------------------------------------------------- */
  var B = {
    room: '', deckId: 'sd1_u1', fuseSel: 'rand', roundsSel: 7, teamCount: 0,
    phonics: false,                       // 🐣 파닉스 빈칸 모드 — 폰에서 빈칸 1글자 큰 보기 4개를 톡!
    phase: 'lobby',                        // lobby | playing | winner
    players: [],                           // {id, name, conny, booms, passes, team, connected}
    totalRounds: 7, roundIndex: 0, roundState: 'idle',   // idle | active | boom
    bag: null, word: '', wordSub: '', wordBlank: null, blankSeq: 0, holderId: null, prevHolderId: null,
    fuseMs: 0, deadline: 0, fuseLeft: 0, fuseLevel: 0,
    paused: false, pausedLeft: 0,
    tickId: null, nextTickAt: 0, nextTimer: null,
    lastPass: null, boomInfo: null,
    winnerLabel: '', rank: null,
    rt: null, qrKey: '', rosterSeen: {}, goneTimers: {}, teamAssign: {},
    listening: {}, kickTarget: null, toastTimer: null
  };

  /* ---------- helpers ------------------------------------------------------ */
  function getDeck(id) { return CORE.deckById(id); }
  function findPlayer(id) { return B.players.filter(function (p) { return p.id === id; })[0] || null; }
  function nameKey(s) { return String(s || '').trim().replace(/\s+/g, ' ').toLowerCase(); }
  function findPlayerByName(name, exceptId) {
    var key = nameKey(name);
    if (!key) return null;
    for (var i = 0; i < B.players.length; i++) {
      var p = B.players[i];
      if (p.id !== exceptId && nameKey(p.name) === key) return p;
    }
    return null;
  }
  function connyTaken(conny, exceptId) {
    return B.players.some(function (p) { return p.conny === conny && p.id !== exceptId; });
  }
  function nextFreeConny() {
    for (var i = 0; i < CFG.connies.length; i++) if (!connyTaken(CFG.connies[i].id)) return CFG.connies[i].id;
    return null;
  }
  function rebalanceTeams() {
    if (!B.teamCount) { B.players.forEach(function (p) { p.team = -1; }); return; }
    CORE.assignTeamsRoundRobin(B.players, B.teamCount);
    B.players.forEach(function (p) { B.teamAssign[p.id] = p.team; });
  }
  function toast(msg, ms) {
    var t = $('#toast');
    if (!t) return;
    t.textContent = msg; t.hidden = false;
    clearTimeout(B.toastTimer);
    B.toastTimer = setTimeout(function () { t.hidden = true; }, ms || 2000);
  }
  function alivePlayers() { return B.players.filter(function (p) { return p.connected !== false; }); }

  /* ======================================================================
     SETTINGS + URL
     ====================================================================== */
  function loadSettings() {
    var ls = {};
    try { ls = JSON.parse(localStorage.getItem(LS_KEY) || '{}') || {}; } catch (e) { ls = {}; }
    var pRoom = RT.cleanRoom(params.get('room'));
    B.room = (pRoom && pRoom.length === 4) ? pRoom : RT.newRoomCode();

    var pDeck = params.get('deck');
    if (pDeck && DATA.decks.some(function (d) { return d.id === pDeck; })) B.deckId = pDeck;
    else if (ls.deckId && DATA.decks.some(function (d) { return d.id === ls.deckId; })) B.deckId = ls.deckId;
    else B.deckId = CFG.defaults.deckId;

    var pFuse = params.get('fuse');
    if (pFuse && CFG.fuses.some(function (f) { return f.v === pFuse; })) B.fuseSel = pFuse;
    else if (ls.fuseSel && CFG.fuses.some(function (f) { return f.v === ls.fuseSel; })) B.fuseSel = ls.fuseSel;
    else B.fuseSel = CFG.defaults.fuse;

    var pRounds = +(params.get('rounds') || 0);
    if (CFG.rounds.some(function (r) { return r.v === pRounds; })) B.roundsSel = pRounds;
    else if (CFG.rounds.some(function (r) { return r.v === ls.roundsSel; })) B.roundsSel = ls.roundsSel;
    else B.roundsSel = CFG.defaults.rounds;

    var pTeam = params.get('team');
    if (pTeam != null && ['0', '2', '3', '4'].indexOf(String(pTeam)) >= 0) B.teamCount = +pTeam;
    else if ([0, 2, 3, 4].indexOf(ls.teamCount) >= 0) B.teamCount = ls.teamCount;
    else B.teamCount = CFG.defaults.teamCount;

    /* 🐣 파닉스 빈칸 모드 — URL ?phonics=1 우선 → localStorage */
    var pPh = params.get('phonics');
    if (pPh != null) B.phonics = (pPh === '1' || pPh === 'true');
    else if (ls.phonics != null) B.phonics = !!ls.phonics;
    else B.phonics = false;
    if (!PHON) B.phonics = false;
  }
  function saveSettings() {
    try {
      localStorage.setItem(LS_KEY, JSON.stringify({
        deckId: B.deckId, fuseSel: B.fuseSel, roundsSel: B.roundsSel, teamCount: B.teamCount, phonics: !!B.phonics
      }));
      localStorage.setItem(PHONICS_LS, B.phonics ? '1' : '0');
    } catch (e) { }
  }
  function queryStr() {
    return '?room=' + encodeURIComponent(B.room) +
      '&deck=' + encodeURIComponent(B.deckId) +
      '&fuse=' + encodeURIComponent(B.fuseSel) +
      '&rounds=' + B.roundsSel +
      '&team=' + B.teamCount +
      (B.phonics ? '&phonics=1' : '');
  }
  function syncUrl() {
    try { history.replaceState(null, '', location.pathname + queryStr()); } catch (e) { }
  }
  function joinUrl() {
    var base = new URL('../', location.href).href;
    return base + queryStr();
  }
  function renderQR() {
    var url = joinUrl();
    if (B.qrKey !== url) {
      try { window.ChaeumQR.draw($('#qrCanvas'), url, { target: 520, quiet: 4, dark: '#5E506E', light: '#FFFCF7' }); }
      catch (e) { console.error('QR error', e); }
      B.qrKey = url;
    }
    $('#joinUrlText').textContent = url;
    $('#joinUrlText').title = url;
  }

  function fillDeckSelect() {
    var sel = $('#selDeck'); sel.innerHTML = '';
    CORE.groups().forEach(function (g) {
      var og = document.createElement('optgroup');
      og.label = g.label + ' (' + g.count + '단어)';
      CORE.groupDecks(g.id).forEach(function (d) {
        var o = document.createElement('option');
        o.value = d.id;
        o.textContent = d.label + (d.sub && d.sub !== d.book ? ' · ' + d.sub : '') + ' · ' + d.items.length + '단어';
        og.appendChild(o);
      });
      sel.appendChild(og);
    });
    sel.value = B.deckId;
  }
  function fillFuseSelect() {
    var sel = $('#selFuse'); sel.innerHTML = '';
    CFG.fuses.forEach(function (f) {
      var o = document.createElement('option');
      o.value = f.v; o.textContent = f.label;
      sel.appendChild(o);
    });
    sel.value = B.fuseSel;
  }
  function fillRoundsSelect() {
    var sel = $('#selRounds'); sel.innerHTML = '';
    CFG.rounds.forEach(function (r) {
      var o = document.createElement('option');
      o.value = String(r.v); o.textContent = r.label;
      o.title = r.label + ' (' + r.sub + ')';
      sel.appendChild(o);
    });
    sel.value = String(B.roundsSel);
  }
  function fillTeamSelect() {
    var sel = $('#selTeam'); sel.innerHTML = '';
    CFG.teamModes.forEach(function (m) {
      var o = document.createElement('option');
      o.value = String(m.v); o.textContent = m.label;
      sel.appendChild(o);
    });
    sel.value = String(B.teamCount);
  }
  function syncSettingsUI() {
    var editable = B.phase === 'lobby';
    $('#selDeck').disabled = !editable;
    $('#selFuse').disabled = !editable;
    $('#selRounds').disabled = !editable;
    $('#selTeam').disabled = !editable;
    var ph = $('#chkPhonics');
    if (ph) {
      ph.disabled = !editable;
      ph.checked = !!B.phonics;
      var phWrap = $('#phonicsToggle');
      if (phWrap) phWrap.classList.toggle('is-off', !editable);
      var phBadge = $('#bPhonicsBadge');
      if (phBadge) phBadge.hidden = !B.phonics;
    }
    $('#skipBtn').disabled = !(B.phase === 'playing' && !B.paused);
    $('#toLobbyBtn').disabled = B.phase === 'lobby';
    var pb = $('#pauseBtn');
    if (pb) {
      pb.textContent = B.paused ? '▶ 계속' : '⏸ 정지';
      pb.classList.toggle('on', !!B.paused);
      pb.disabled = !(B.phase === 'playing' && (B.roundState === 'active' || B.paused));
    }
    var ts = $('#teamSummary');
    if (ts) ts.textContent = B.teamCount ? ('⚔️ 팀전 · ' + B.teamCount + '팀') : '👤 개인전';
    var tn = $('#teamNote');
    if (tn) {
      if (B.teamCount) {
        tn.hidden = false;
        tn.textContent = CORE.teamDefs(B.teamCount).map(function (t) { return t.emoji + ' ' + t.name; }).join(' · ') + ' 자동 배정';
      } else { tn.hidden = true; tn.textContent = ''; }
    }
    $('#startBtn').disabled = !(B.phase === 'lobby' && B.players.length > 0);
  }

  /* ======================================================================
     REALTIME (host)
     ====================================================================== */
  function onStatus(st) {
    var el = $('#connBadge');
    if (!el) return;
    var cls = 'connecting', txt = '🟡 연결 중...';
    if (st.state === 'ready') { cls = 'ready'; txt = '🟢 실시간 연결됨'; }
    else if (st.state === 'local') { cls = 'local'; txt = '🟠 같은 기기만 연결'; }
    else if (st.state === 'offline') { cls = 'offline'; txt = '🔴 연결 안 됨'; }
    el.className = 'conn-badge ' + cls;
    el.textContent = txt;
    el.title = (st.detail || '') + (st.direct ? ' · 직접 연결 ' + st.direct + '대' : '');
  }
  function connectRt() {
    if (B.rt) { try { B.rt.close(); } catch (e) { } }
    B.rt = RT.create({
      role: 'host', room: B.room,
      onMessage: onRtMessage, onStatus: onStatus,
      onRoomTaken: onRoomTaken,
      onPeerDisconnect: onPeerDisconnect
    });
  }
  function onPeerDisconnect(pid) {
    handleGone(pid);
  }
  function onRoomTaken(oldRoom) {
    if (B.room !== oldRoom || B.phase !== 'lobby') return;
    B.room = RT.newRoomCode();
    B.qrKey = '';
    syncUrl();
    connectRt();
    renderAll();
    toast('방 코드가 새 코드로 바뀌었어요: ' + B.room);
  }
  function onRtMessage(msg) {
    switch (msg.type) {
      case 'hello': handleHello(msg); break;
      case 'pass': handlePass(msg.playerId, msg); break;
      case 'listening': handleListening(msg.playerId, !!msg.on); break;
      case 'bye': handleBye(msg.playerId); break;
      case 'ping': case 'sync_req': replyState(msg.playerId); break;
    }
  }
  function broadcastState() {
    if (!B.rt) return;
    try { B.rt.send({ type: 'state', state: publicState() }); } catch (e) { }
  }
  /* 폰이 상태를 다시 요청(sync_req)하면 — 요청한 폰에게만 최신 상태를 바로 돌려줘요.
     (대기 중이거나, 배경에 있다 돌아온 폰이 끊긴 화면에 머물지 않도록) */
  function replyState(pid) {
    if (!B.rt) return;
    var m = { type: 'state', state: publicState() };
    if (pid) m._to = pid;
    try { B.rt.send(m); } catch (e) { }
  }
  function sendFuse(level) {
    if (!B.rt) return;
    try { B.rt.send({ type: 'fuse', level: level | 0 }); } catch (e) { }
  }
  /* 🎵 BGM 규칙: 게임 진행 중(playing)에만 재생 — 로비·일시정지·우승 화면에서는 자동 음소거 */
  function syncBgm() {
    /* BGM 은 페이지를 연 뒤부터 끊기지 않는다 — 정답·펑!·다음 폭탄·일시정지·우승 화면에서도 계속 재생 (#98750 · #98763).
       (예전에는 playing 이 아니거나 일시정지일 때 pause() 해서 음악이 끊겼음) */
    try { if (SFX && SFX.bgmPause) SFX.bgmPause(false); } catch (e) { }
  }
  /* 🔉 iOS Safari: 배경·잠금을 갔다 돌아오면 AudioContext 가 멈춰 음악이 꺼져요.
     → 돌아오자마자(visibilitychange·pageshow·focus) + 다음 터치(pointerdown·touchstart)에 resume + BGM 재개.
     게임 중(playing)이고 🔇 음소거·⏸ 정지·🎤 마이크 듣는 중이 아니면 그대로 다시 들려요. */
  function resumeBgmOnReturn() {
    if (!SFX) return;
    try { syncBgm(); } catch (e) { }
    try { if (SFX.audioResume) SFX.audioResume(); } catch (e) { }
  }
  function bindBgmResumeEvents() {
    document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') resumeBgmOnReturn(); });
    window.addEventListener('pageshow', resumeBgmOnReturn);
    window.addEventListener('focus', resumeBgmOnReturn);
    document.addEventListener('pointerdown', resumeBgmOnReturn, true);
    document.addEventListener('touchstart', resumeBgmOnReturn, true);
  }
  function listeningCount() {
    var n = 0;
    for (var k in B.listening) if (B.listening[k]) n++;
    return n;
  }
  function applyDuck() {
    try { if (SFX && SFX.bgmDuck) SFX.bgmDuck(listeningCount() > 0); } catch (e) { }
  }
  function clearListening() {
    B.listening = {};
    applyDuck();
  }
  function handleListening(pid, on) {
    if (!pid) return;
    B.listening[pid] = !!on;
    applyDuck();
  }
  /* 선생님이 방을 닫거나 새 방을 열 때 — 학생 폰 전부를 입장 화면으로 */
  function closeRoomBroadcast(reason) {
    if (!B.rt) return;
    try { B.rt.send({ type: 'room_closed', reason: reason || 'closed' }); } catch (e) { }
  }
  function publicState() {
    var deck = getDeck(B.deckId);
    return {
      room: B.room, phase: B.phase, paused: !!B.paused,
      settings: {
        deckId: B.deckId, label: deck.label, short: deck.short, group: deck.group,
        fuse: B.fuseSel, fuseLabel: CORE.fuseLabel(B.fuseSel), rounds: B.roundsSel,
        phonics: !!B.phonics
      },
      totalRounds: B.totalRounds, roundIndex: B.roundIndex, roundState: B.roundState,
      teamCount: B.teamCount,
      players: B.players.map(function (p) {
        return { id: p.id, name: p.name, conny: p.conny, booms: p.booms, passes: p.passes, team: p.team, connected: p.connected };
      }),
      teams: B.teamCount ? CORE.teamStats(B.players, B.teamCount) : null,
      holderId: B.holderId,
      word: B.roundState === 'active' ? B.word : '',
      sub: B.roundState === 'active' ? B.wordSub : '',
      blank: (B.roundState === 'active' && B.phonics && B.wordBlank) ? {
        display: B.wordBlank.display, answer: B.wordBlank.answer, choices: B.wordBlank.choices,
        blankIndex: B.wordBlank.blankIndex, kind: B.wordBlank.kind
      } : null,
      fuseLevel: B.fuseLevel,
      boom: B.roundState === 'boom' ? B.boomInfo : null,
      lastPass: B.lastPass,
      winnerLabel: B.winnerLabel, rank: B.rank
    };
  }

  /* ---------- incoming messages ------------------------------------------- */
  function handleHello(msg) {
    var pid = String(msg.playerId || '').slice(0, 32);
    if (!pid) return;
    var name = String(msg.name || '').trim().slice(0, 10) || '친구';
    var conny = +msg.conny;
    if (!(conny >= 1 && conny <= 8) || connyTaken(conny, pid)) {
      conny = nextFreeConny() || (((B.players.length) % CFG.connies.length) + 1);
    }
    var p = findPlayer(pid);
    if (p) {
      clearGoneTimer(pid);
      p.name = name; p.connected = true;
      if (!msg.resync && conny && p.conny !== conny && !connyTaken(conny, pid)) p.conny = conny;
      if (B.teamCount && p.team < 0) p.team = CORE.leastFilledTeam(B.players, B.teamCount, pid);
      sendWelcome(p, { rejoined: true, resync: !!msg.resync });
      broadcastState(); renderAll();
      return;
    }
    /* 같은 이름으로 다시 입장 → 기존 자리(펑! 횟수·패스·팀)를 그대로 이어받아요 */
    var same = findPlayerByName(name, pid);
    if (same) {
      var oldId = same.id;
      clearGoneTimer(oldId);
      rebindPlayerId(oldId, pid);
      same.name = name; same.connected = true;
      try { B.rt.send({ type: 'replaced', _to: oldId }); } catch (e) { }
      if (!msg.resync) {
        SFX.blip();
        toast('🔄 ' + same.name + '님이 다시 들어왔어요! 💥' + same.booms + ' · 💨' + same.passes + ' 그대로 이어서 해요!', 2300);
      }
      sendWelcome(same, { rejoined: true, resync: !!msg.resync });
      broadcastState(); renderAll();
      return;
    }
    if (B.players.length >= MAX_PLAYERS) {
      try { B.rt.send({ type: 'full', _to: pid }); } catch (e) { }
      return;
    }
    if (!conny) { try { B.rt.send({ type: 'full', _to: pid }); } catch (e) { } return; }
    var team = -1;
    if (B.teamCount) team = (B.phase === 'lobby') ? 0 : CORE.leastFilledTeam(B.players, B.teamCount);
    p = { id: pid, name: name, conny: conny, booms: 0, passes: 0, team: team, connected: true };
    B.players.push(p);
    if (B.teamCount && B.phase === 'lobby') rebalanceTeams();
    B.rosterSeen[pid] = true;
    SFX.blip();
    sendWelcome(p, {});
    broadcastState(); renderAll();
    toast('🎉 ' + p.name + '님 입장!' + (p.team >= 0 ? ' → ' + CORE.teamLabel(p.team) : ''), 1600);
  }
  function rebindPlayerId(oldId, newId) {
    if (!oldId || !newId || oldId === newId) return null;
    var p = findPlayer(oldId);
    if (!p) return null;
    p.id = newId;
    if (B.holderId === oldId) B.holderId = newId;
    if (B.prevHolderId === oldId) B.prevHolderId = newId;
    if (B.boomInfo && B.boomInfo.id === oldId) B.boomInfo.id = newId;
    if (B.lastPass) {
      if (B.lastPass.fromId === oldId) B.lastPass.fromId = newId;
      if (B.lastPass.toId === oldId) B.lastPass.toId = newId;
    }
    if (B.rank) B.rank.forEach(function (r) { if (r.id === oldId) r.id = newId; });
    if (B.rosterSeen[oldId]) { B.rosterSeen[newId] = true; delete B.rosterSeen[oldId]; }
    if (B.teamAssign[oldId] != null) { B.teamAssign[newId] = B.teamAssign[oldId]; delete B.teamAssign[oldId]; }
    if (B.goneTimers[oldId]) { clearTimeout(B.goneTimers[oldId]); delete B.goneTimers[oldId]; }
    delete B.listening[oldId];
    return p;
  }
  function sendWelcome(p, extra) {
    var m = { type: 'welcome', _to: p.id, playerId: p.id, conny: p.conny, state: publicState() };
    if (extra) for (var k in extra) m[k] = extra[k];
    try { B.rt.send(m); } catch (e) { }
  }
  function clearGoneTimer(pid) {
    if (B.goneTimers[pid]) { clearTimeout(B.goneTimers[pid]); delete B.goneTimers[pid]; }
  }
  function dropFromRoom(pid) {
    for (var k = 0; k < B.players.length; k++) if (B.players[k].id === pid) { B.players.splice(k, 1); break; }
    delete B.rosterSeen[pid];
    delete B.teamAssign[pid];
    delete B.listening[pid];
    if (B.teamCount && B.phase === 'lobby') rebalanceTeams();
  }
  function handleBye(pid) {
    var p = findPlayer(pid);
    if (!p) return;
    clearGoneTimer(pid);
    delete B.listening[pid]; applyDuck();
    if (B.phase === 'lobby') {
      dropFromRoom(pid);
      SFX.tick();
      broadcastState(); renderAll();
      return;
    }
    p.connected = false;
    // 같은 학생이 새로고침·앱 복귀로 곧 돌아올 수 있어요 → 폭탄 넘기기는 4초 유예 (그 사이 돌아오면 그대로!)
    if (!B.goneTimers[pid]) {
      B.goneTimers[pid] = setTimeout(function () {
        delete B.goneTimers[pid];
        var q = findPlayer(pid);
        if (!q || q.connected !== false) return;
        passIfHolderLeft(pid);
        broadcastState(); renderAll();
      }, 4000);
    }
    broadcastState(); renderAll();
    toast('🚪 ' + p.name + '님이 나갔어요 — 같은 이름으로 다시 들어오면 💥' + p.booms + ' · 💨' + p.passes + ' 그대로 이어가요!', 2500);
  }
  function handleGone(pid) {
    var p = findPlayer(pid);
    if (!p) return;
    delete B.listening[pid]; applyDuck();
    if (B.phase === 'lobby') {
      dropFromRoom(pid);
      broadcastState(); renderAll();
      return;
    }
    if (p.connected === false) return;
    p.connected = false;
    passIfHolderLeft(pid);
    broadcastState(); renderAll();
  }
  /* 폭탄을 들고 있던 친구가 나가 버리면 → 다른 친구에게 폭탄을 넘겨요 (도화선은 계속) */
  function passIfHolderLeft(pid) {
    if (B.phase !== 'playing' || B.roundState !== 'active') return;
    if (B.holderId !== pid) return;
    var alive = alivePlayers();
    if (!alive.length) { toLobby(); return; }
    var nh = chooseNextHolder(pid) || alive[0];
    B.prevHolderId = pid;
    B.holderId = nh.id;
    nextWord();
  }

  /* ---------- 게임 중 학생 빼기 (선생님 전용) ------------------------------ */
  function askKick(pid) {
    var p = findPlayer(pid);
    if (!p) return;
    B.kickTarget = pid;
    $('#kickMsg').textContent = p.name + '님을 게임에서 뺄까요?';
    $('#kickSub').textContent = p.connected === false
      ? '연결이 끊긴 학생이에요.'
      : '보드와 명단에서 빠지고, 그 학생 폰은 입장 화면으로 돌아가요.';
    $('#kickConfirm').hidden = false;
    SFX.pop();
  }
  function closeKickConfirm() { B.kickTarget = null; $('#kickConfirm').hidden = true; }
  function kickPlayer(pid) {
    closeKickConfirm();
    var p = findPlayer(pid);
    if (!p) return;
    clearGoneTimer(pid);
    var idx = B.players.indexOf(p);
    B.players.splice(idx, 1);
    delete B.rosterSeen[pid];
    delete B.teamAssign[pid];
    delete B.listening[pid]; applyDuck();
    try { B.rt.send({ type: 'kicked', _to: pid }); } catch (e) { }

    if (!B.players.length) {
      resetToLobbyState();
      broadcastState(); renderAll();
      toast('학생이 모두 나가서 로비로 돌아왔어요. 방 코드는 그대로예요!', 2400);
      return;
    }
    if (B.phase === 'lobby' && B.teamCount) rebalanceTeams();
    if (B.phase === 'playing') passIfHolderLeft(pid);
    if (B.phase === 'winner' && B.rank) {
      B.rank = B.rank.filter(function (r) { return r.team >= 0 || r.id !== pid; });
      updateWinnerModal();
    }
    broadcastState(); renderAll();
    toast('🚪 ' + p.name + '님을 뺐어요. ' + B.players.length + '명 남았어요!', 2000);
  }

  /* ======================================================================
     GAME FLOW (host authoritative)
     ====================================================================== */
  function clearRoundTimers() {
    clearInterval(B.tickId); B.tickId = null;
    clearTimeout(B.nextTimer); B.nextTimer = null;
  }
  function resetToLobbyState() {
    clearRoundTimers();
    $('#winnerModal').hidden = true;
    var bo = $('#bBoom'); if (bo) bo.hidden = true;
    closeKickConfirm();
    B.phase = 'lobby';
    B.roundState = 'idle'; B.roundIndex = 0; B.totalRounds = B.roundsSel;
    B.holderId = null; B.prevHolderId = null; B.word = ''; B.wordSub = ''; B.wordBlank = null;
    B.boomInfo = null; B.lastPass = null; B.bag = null;
    B.paused = false; B.pausedLeft = 0; B.fuseLeft = 0; B.fuseLevel = 0;
    B.winnerLabel = ''; B.rank = null;
    B.listening = {}; applyDuck();
  }
  function nextWord() {
    if (!B.bag) return '';
    var it = B.bag.next();
    if (!it) return '';
    B.word = it.w;
    B.wordSub = meaningLine(it);
    B.wordBlank = (B.phonics && PHON) ? makeBlankFor(it.w) : null;
    return it.w;
  }
  /* 🐣 파닉스 빈칸 — 첫소리 → 가운데 모음 → 끝소리 → auto 순환 */
  var BLANK_KINDS = ['first', 'middle', 'last', 'auto'];
  function makeBlankFor(word) {
    if (!PHON) return null;
    if (!/^[A-Za-z]+$/.test(String(word || ''))) return null;
    var kind = BLANK_KINDS[(B.blankSeq++) % BLANK_KINDS.length];
    var b = PHON.makeBlank(word, kind);
    if (!b) return null;
    return { display: b.display, answer: b.answer, choices: b.choices, blankIndex: b.blankIndex, kind: b.kind };
  }
  function blankWordHtml(display) {
    var s = String(display || '');
    var html = '';
    for (var i = 0; i < s.length; i++) {
      var ch = s.charAt(i);
      if (ch === '_') html += '<span class="ph-blank">_</span>';
      else if (ch === ' ') html += '<span class="ph-space"> </span>';
      else html += esc(ch);
    }
    return html;
  }
  function chooseNextHolder(excludeId) {
    var others = B.players.filter(function (p) { return p.id !== excludeId && p.connected !== false; });
    if (!others.length) others = B.players.filter(function (p) { return p.id !== excludeId; });
    if (!others.length) return findPlayer(excludeId) || B.players[0] || null;
    if (others.length > 1 && B.prevHolderId && B.prevHolderId !== excludeId) {
      var noBack = others.filter(function (p) { return p.id !== B.prevHolderId; });
      if (noBack.length) others = noBack;
    }
    return others[Math.floor(Math.random() * others.length)];
  }
  function chooseInitialHolder() {
    var alive = alivePlayers();
    if (!alive.length) alive = B.players.slice();
    if (!alive.length) return null;
    var pool = alive;
    if (alive.length > 1 && B.prevHolderId) {
      var noRepeat = alive.filter(function (p) { return p.id !== B.prevHolderId; });
      if (noRepeat.length) pool = noRepeat;
    }
    return pool[Math.floor(Math.random() * pool.length)];
  }

  function startGame() {
    if (B.phase !== 'lobby' || !B.players.length) return;
    closeKickConfirm();
    $('#winnerModal').hidden = true;
    var bo = $('#bBoom'); if (bo) bo.hidden = true;
    var deck = getDeck(B.deckId);
    B.bag = CORE.makeBag(deck.items);
    B.totalRounds = B.roundsSel;
    B.roundIndex = 0;
    B.roundState = 'idle';
    B.holderId = null; B.prevHolderId = null; B.word = ''; B.wordSub = ''; B.wordBlank = null; B.blankSeq = 0;
    B.boomInfo = null; B.lastPass = null;
    B.winnerLabel = ''; B.rank = null;
    B.paused = false; B.pausedLeft = 0;
    B.players.forEach(function (p) { p.booms = 0; p.passes = 0; });
    B.phase = 'playing';
    try { SFX.warm(); } catch (e) { }
    try { applyBgmForStart(); } catch (e) { }   // 🔀 랜덤이면 게임 시작마다 새 곡부터!
    syncUrl(); saveSettings();
    startRound();
  }

  function startRound() {
    if (B.phase !== 'playing') return;
    if (B.roundIndex >= B.totalRounds) { finishGame(); return; }
    clearRoundTimers();
    clearListening();
    var bo = $('#bBoom'); if (bo) bo.hidden = true;
    B.roundIndex++;
    var holder = chooseInitialHolder();
    if (!holder) { resetToLobbyState(); renderAll(); broadcastState(); return; }
    B.holderId = holder.id;
    B.prevHolderId = null;
    B.boomInfo = null;
    B.lastPass = null;
    B.word = nextWord();
    B.fuseMs = CORE.fuseMs(B.fuseSel);
    B.fuseLeft = B.fuseMs;
    B.deadline = Date.now() + B.fuseMs;
    B.fuseLevel = 0;
    B.nextTickAt = 0;
    B.roundState = 'active';
    B.paused = false; B.pausedLeft = 0;
    renderAll(); broadcastState();
    try { SFX.peek(); } catch (e) { }
    B.tickId = setInterval(fuseLoop, 100);
  }

  function fuseLoop() {
    if (B.phase !== 'playing' || B.roundState !== 'active' || B.paused) return;
    var now = Date.now();
    var left = Math.max(0, B.deadline - now);
    B.fuseLeft = left;
    var ratio = left / Math.max(1, B.fuseMs);
    var lv = ratio > 0.5 ? 0 : ratio > 0.22 ? 1 : ratio > 0.07 ? 2 : 3;
    if (lv !== B.fuseLevel) {
      B.fuseLevel = lv;
      broadcastState();   // 폰의 폭탄 쿵쾅 박자 단계 갱신 (남은 초는 안 보내요!)
    }
    updateFuseUI(ratio);
    if (now >= B.nextTickAt) {
      B.nextTickAt = now + TICK_GAP[lv];
      try { SFX.fuseTick(lv); } catch (e) { }
      sendFuse(lv);
    }
    if (left <= 0) onBoom();
  }
  function updateFuseUI(ratio) {
    var r = (ratio == null) ? Math.max(0, Math.min(1, B.fuseLeft / Math.max(1, B.fuseMs))) : ratio;
    var fill = $('#bFuseFill'); if (fill) fill.style.width = (r * 100).toFixed(1) + '%';
    var bar = $('#bFuse'); if (bar) bar.classList.toggle('low', r <= 0.22);
    var lv = B.fuseLevel;
    var wrap = $('#bBombWrap'); if (wrap) wrap.dataset.lv = String(lv);
    var w = $('#bFuseWord'), st = $('#bStage');
    if (w) {
      w.textContent = B.paused ? '⏸ 잠깐 멈췄어요' : (lv === 0 ? '🔥 도화선 타는 중…' : lv === 1 ? '🔥🔥 점점 빨라져요!' : lv === 2 ? '🔥🔥🔥 거의 다 됐어요!' : '💥 곧 펑!!');
      w.classList.toggle('hot', lv >= 2);
    }
    if (st) st.classList.toggle('holding-glow', B.roundState === 'active' && lv >= 1);
  }

  function handlePass(pid, msg) {
    if (B.phase !== 'playing' || B.paused || B.roundState !== 'active' || !B.word) {
      try { B.rt.send({ type: 'misfire', _to: pid }); } catch (e) { }
      return;
    }
    if (pid !== B.holderId) {
      try { B.rt.send({ type: 'misfire', _to: pid }); } catch (e) { }
      return;
    }
    if (msg.word && String(msg.word).toLowerCase() !== String(B.word).toLowerCase()) {
      try { B.rt.send({ type: 'misfire', _to: pid }); } catch (e) { }
      return;
    }
    /* 🐣 파닉스 빈칸 모드 — 보낸 글자가 빈칸 정답이어야 패스! */
    if (B.phonics && B.wordBlank) {
      var heardL = String(msg.heard || '').toLowerCase().trim();
      if (heardL !== String(B.wordBlank.answer || '').toLowerCase()) {
        try { B.rt.send({ type: 'misfire', _to: pid }); } catch (e) { }
        return;
      }
    }
    doPass(pid, msg.mode === 'tap' ? 'tap' : 'mic', String(msg.heard || '').slice(0, 40), false);
  }

  /* 선생님 [✓ 패스!] — 지금 폭탄을 든 친구를 바로 패스 */
  function teacherPass() {
    if (B.phase !== 'playing' || B.paused || B.roundState !== 'active' || !B.holderId) return;
    if (Date.now() < (B.passLock || 0)) return;
    B.passLock = Date.now() + 550;
    doPass(B.holderId, 'teacher', '', true);
  }

  function doPass(pid, mode, heard, byTeacher) {
    var from = findPlayer(pid);
    if (!from) return;
    clearListening();
    var nh = chooseNextHolder(pid) || from;
    from.passes = (from.passes || 0) + 1;
    B.prevHolderId = pid;
    B.holderId = nh.id;
    var prevWord = B.word;
    nextWord();
    B.lastPass = {
      fromId: from.id, fromName: from.name, toId: nh.id, toName: nh.name,
      word: prevWord, heard: heard, mode: mode, byTeacher: !!byTeacher, at: Date.now()
    };
    try { SFX.passWhoosh(); } catch (e) { }
    var btn = $('#bPassBtn');
    if (btn) { btn.classList.remove('flash'); void btn.offsetWidth; btn.classList.add('flash'); }
    broadcastState();
    renderAll();
  }

  function onBoom() {
    if (B.roundState !== 'active') return;
    clearInterval(B.tickId); B.tickId = null;
    clearListening();
    var holder = findPlayer(B.holderId);
    if (!holder) { startRound(); return; }
    holder.booms = (holder.booms || 0) + 1;
    B.roundState = 'boom';
    B.fuseLeft = 0;
    B.boomInfo = {
      id: holder.id, name: holder.name, conny: holder.conny, team: holder.team, booms: holder.booms
    };
    try { SFX.boom(); } catch (e) { }
    try { confetti.burst(window.innerWidth * 0.32, window.innerHeight * 0.42, 46, 1.1); } catch (e) { }
    broadcastState();
    renderAll();
    shakeStage();
    clearTimeout(B.nextTimer);
    B.nextTimer = setTimeout(function () {
      if (B.phase === 'playing' && B.roundState === 'boom') startRound();
    }, BOOM_HOLD);
  }
  function shakeStage() {
    var st = $('#bStage');
    if (!st) return;
    st.classList.remove('shake'); void st.offsetWidth; st.classList.add('shake');
  }

  function skipRound() {
    if (B.phase !== 'playing' || B.paused) return;
    if (B.roundState !== 'active' && B.roundState !== 'boom') return;
    try { SFX.pop(); } catch (e) { }
    clearRoundTimers();
    startRound();
  }

  function togglePause() {
    if (B.phase !== 'playing') return;
    if (!B.paused && B.roundState !== 'active') return;
    B.paused = !B.paused;
    if (B.paused) {
      B.pausedLeft = Math.max(0, B.deadline - Date.now());
    } else {
      B.deadline = Date.now() + Math.max(500, B.pausedLeft);
      B.nextTickAt = 0;
    }
    try { SFX.pop(); } catch (e) { }
    syncBgm();
    renderAll(); broadcastState();
    toast(B.paused ? '⏸ 게임을 잠깐 멈췄어요' : '▶ 다시 이어서!', 1300);
  }

  /* ---------- winner ------------------------------------------------------- */
  function computeRank() {
    var out = { rank: [], winnerLabel: '', title: '', kicker: '', win: null };
    if (B.teamCount) {
      var ts = CORE.rankTeams(B.players, B.teamCount);
      if (!ts.length) { out.winnerLabel = '우승!'; out.title = 'TEAM WIN!'; out.kicker = '⚔️ TEAM WIN ⚔️'; out.rank = []; return out; }
      var minB = ts[0].booms;
      var winners = ts.filter(function (t) { return t.booms === minB; });
      out.winnerLabel = winners.map(function (t) { return CORE.teamLabel(t.team); }).join(' · ') + ' 우승!';
      out.title = 'TEAM WIN!';
      out.kicker = '⚔️ TEAM WIN ⚔️';
      out.win = null;
      out.rank = ts.map(function (t) {
        return { team: t.team, booms: t.booms, passes: t.passes, members: t.members };
      });
    } else {
      var sorted = CORE.rankPlayers(B.players);
      if (!sorted.length) { out.winnerLabel = '우승!'; out.title = '🏆 우승!'; out.kicker = '✨ GAME OVER ✨'; out.rank = []; return out; }
      var best = sorted[0];
      var ws = sorted.filter(function (p) { return p.booms === best.booms && p.passes === best.passes; });
      out.winnerLabel = ws.map(function (p) { return p.name; }).join(' · ') + ' 우승!';
      out.title = '🏆 우승!';
      out.kicker = '✨ GAME OVER ✨';
      out.win = best;
      out.rank = sorted.map(function (p) {
        return { id: p.id, name: p.name, conny: p.conny, booms: p.booms, passes: p.passes, team: -1 };
      });
    }
    return out;
  }

  function updateWinnerModal() {
    var info = computeRank();
    B.winnerLabel = info.winnerLabel;
    B.rank = info.rank;
    $('#winKicker').textContent = info.kicker;
    $('#winTitle').textContent = info.title;
    $('#winName').textContent = info.winnerLabel;
    var tw = $('#winTrophyWrap');
    if (tw && !tw.dataset.built) { tw.innerHTML = CORE.trophySvg(); tw.dataset.built = '1'; }
    var avWrap = $('#winAvatarWrap');
    if (B.teamCount || !info.win) {
      avWrap.hidden = true;
    } else {
      var wc = connyById(info.win.conny);
      avWrap.hidden = false;
      avWrap.style.setProperty('--cbg', wc.bg);
      $('#winImg').src = connyImg(wc.id); $('#winImg').alt = wc.name;
    }
    $('#winStats').textContent = B.totalRounds + '폭탄 완주 · ' + B.players.length + '명 참가 · 폭탄이 덜 터진 쪽이 우승!';
    var ol = $('#rankList'); ol.innerHTML = '';
    if (B.teamCount) {
      B.rank.forEach(function (r, i) {
        var td = CORE.teamDef(r.team);
        if (!td) return;
        var li = document.createElement('li');
        if (i === 0) li.className = 'first';
        li.innerHTML = '<span class="rk-pos">' + (i + 1) + '</span>' +
          '<span class="rk-dot" style="background:' + td.color + '"></span>' +
          '<span class="rk-name">' + td.name + ' · ' + esc((r.members || []).join(', ') || '-') + '</span>' +
          '<span class="rk-score">💥 <b>' + r.booms + '</b> · 💨 ' + r.passes + '</span>';
        ol.appendChild(li);
      });
    } else {
      B.rank.forEach(function (r, i) {
        var cc = connyById(r.conny || 1);
        var li = document.createElement('li');
        if (i === 0) li.className = 'first';
        li.innerHTML = '<span class="rk-pos">' + (i + 1) + '</span>' +
          '<img class="rk-av" src="' + connyImg(cc.id) + '" alt="">' +
          '<span class="rk-name">' + esc(r.name) + ' · ' + esc(cc.name) + '</span>' +
          '<span class="rk-score">💥 <b>' + r.booms + '</b> · 💨 ' + r.passes + '</span>';
        ol.appendChild(li);
      });
    }
    $('#winnerModal').hidden = false;
  }

  function finishGame() {
    if (B.phase === 'winner') return;
    clearRoundTimers();
    clearListening();
    B.phase = 'winner';
    B.roundState = 'done';
    B.holderId = null;
    B.boomInfo = null;
    B.paused = false;
    var bo = $('#bBoom'); if (bo) bo.hidden = true;
    updateWinnerModal();
    try { SFX.win(); SFX.cheer(); } catch (e) { }
    try { confetti.rain(130); } catch (e) { }
    renderAll(); broadcastState();
  }

  function onAgain() {
    if (B.phase !== 'winner') return;
    $('#winnerModal').hidden = true;
    var deck = getDeck(B.deckId);
    B.bag = CORE.makeBag(deck.items);
    B.totalRounds = B.roundsSel;
    B.roundIndex = 0; B.roundState = 'idle';
    B.holderId = null; B.prevHolderId = null; B.word = ''; B.wordSub = ''; B.wordBlank = null; B.blankSeq = 0;
    B.boomInfo = null; B.lastPass = null;
    B.winnerLabel = ''; B.rank = null;
    B.paused = false; B.pausedLeft = 0;
    B.players.forEach(function (p) { p.booms = 0; p.passes = 0; });
    B.phase = 'playing';
    try { SFX.blip(); } catch (e) { }
    try { applyBgmForStart(); } catch (e) { }   // 🔀 랜덤이면 다시 하기에서도 새 곡!
    startRound();
  }

  function toLobby() {
    if (B.phase === 'lobby') return;
    resetToLobbyState();
    B.players.forEach(function (p) { p.booms = 0; p.passes = 0; p.connected = p.connected !== false; });
    B.totalRounds = B.roundsSel;
    if (B.teamCount) rebalanceTeams();
    renderAll(); broadcastState();
  }

  /* ======================================================================
     RENDER
     ====================================================================== */
  function renderStage() {
    $('#bRound').textContent = B.roundIndex + ' / ' + B.totalRounds + ' 폭탄';
    var holder = findPlayer(B.holderId);
    var holderEl = $('#bHolder');
    if (B.roundState === 'active' && holder) {
      holderEl.innerHTML = '<b>' + esc(holder.name) + '</b>님께 폭탄!';
    } else holderEl.innerHTML = '';
    var wrap = $('#bBombWrap');
    if (wrap && !wrap.dataset.built) { wrap.innerHTML = CORE.bombSvg(); wrap.dataset.built = '1'; }
    var wEl = $('#bWord');
    if (B.roundState === 'active' && B.phonics && B.wordBlank) wEl.innerHTML = blankWordHtml(B.wordBlank.display);
    else wEl.textContent = B.roundState === 'active' ? (B.word || '') : '';
    $('#bSub').textContent = B.roundState === 'active' ? (B.wordSub || '') : '';
    var kh = $('#bKeyHint');
    if (kh) kh.innerHTML = B.phonics ? '학생 폰에서 <b>빈칸에 들어갈 글자를 톡!</b> 누르면 바로 패스!' : '마이크가 안 되면 선생님이 <b>[✓ 패스!]</b> 를 눌러요!';
    var pl = $('#bPassLog');
    if (B.lastPass && B.roundState === 'active') {
      var lp = B.lastPass;
      var how = lp.mode === 'teacher' ? '선생님 패스' : lp.mode === 'tap' ? ((lp.heard && lp.heard.length <= 2) ? '“' + lp.heard + '” 톡!' : '터치 패스') : (lp.heard ? '“' + lp.heard + '”' : '말하기');
      pl.innerHTML = '💨 <b>' + esc(lp.fromName) + '</b> ' + esc(how) + ' → <b>' + esc(lp.toName) + '</b>님께 휙!';
    } else pl.textContent = '';
    $('#bPassBtn').disabled = !(B.phase === 'playing' && B.roundState === 'active' && !B.paused);
    $('#bListenBtn').disabled = !(B.phase === 'playing' && B.roundState === 'active');
    var bo = $('#bBoom');
    if (B.roundState === 'boom' && B.boomInfo) {
      var bm = B.boomInfo;
      var td = (bm.team >= 0 && B.teamCount) ? CORE.teamDef(bm.team) : null;
      bo.innerHTML = '<div class="b-boom-art">' + CORE.puffSvg({ label: '펑!' }) + '</div>' +
        '<p class="b-boom-title">' + esc(bm.name) + '님이 펑!!</p>' +
        '<p class="b-boom-sub">' + (td ? td.emoji + ' ' + td.name + ' · ' : '') + '💥 +1 펑! 다음 폭탄을 준비해요…</p>';
      bo.hidden = false;
    } else bo.hidden = true;
    updateFuseUI();
  }

  function renderRoster() {
    var list = $('#rosterList');
    if (!list) return;
    list.innerHTML = '';
    $('#rosterCount').textContent = B.players.length + '/' + MAX_PLAYERS;
    $('#rosterEmpty').hidden = B.players.length > 0;
    B.players.forEach(function (p) {
      var c = connyById(p.conny);
      var td = p.team >= 0 ? CORE.teamDef(p.team) : null;
      var el = document.createElement('div');
      el.className = 'b-player' + (p.connected === false ? ' offline' : '');
      el.style.setProperty('--cbg', td ? td.bg : c.bg);
      el.innerHTML = '<img class="bp-av" src="' + connyImg(c.id) + '" alt="">' +
        '<span class="bp-text"><span class="bp-name">' + esc(p.name) + '</span>' +
        '<span class="bp-sub">' + esc(c.name) + (p.booms ? ' · 💥' + p.booms : '') +
        (p.connected === false ? ' · 📴 연결 끊김' : '') + '</span></span>' +
        (td ? '<span class="team-badge" style="--team-bg:' + td.bg + '">' + td.emoji + ' ' + td.name + '</span>' : '') +
        '<button type="button" class="bp-x" data-kick="' + esc(p.id) + '" aria-label="' + esc(p.name) + ' 빼기" title="게임에서 빼기">✕</button>';
      list.appendChild(el);
    });
    var xs = list.querySelectorAll('[data-kick]');
    for (var i = 0; i < xs.length; i++) xs[i].addEventListener('click', function () { askKick(this.dataset.kick); });
  }

  function renderLiveBar() {
    var bar = $('#liveBar');
    if (!bar) return;
    if (B.phase === 'lobby' || !B.players.length) { bar.hidden = true; bar.innerHTML = ''; return; }
    bar.hidden = false; bar.innerHTML = '';
    B.players.forEach(function (p) {
      var el = document.createElement('span');
      el.className = 'b-live-chip';
      var td = p.team >= 0 ? CORE.teamDef(p.team) : null;
      el.innerHTML = (td ? td.emoji + ' ' : '') + esc(p.name) + (p.connected === false ? ' 📴' : '') +
        '<button type="button" class="bx" data-kick="' + esc(p.id) + '" aria-label="' + esc(p.name) + ' 빼기">✕</button>';
      bar.appendChild(el);
    });
    var xs = bar.querySelectorAll('[data-kick]');
    for (var i = 0; i < xs.length; i++) xs[i].addEventListener('click', function () { askKick(this.dataset.kick); });
  }

  /* 오른쪽 실시간 등수판 — 폭탄이 덜 터진 순(1등) 세로 순위 리스트 (#98802) */
  function updateScoreUI() {
    var bar = $('#scoreBar');
    if (!bar) return;
    bar.innerHTML = '';
    var boomId = (B.boomInfo && B.roundState === 'boom') ? B.boomInfo.id : null;
    var boomTeam = (B.boomInfo && B.roundState === 'boom' && B.boomInfo.team >= 0) ? B.boomInfo.team : -1;
    if (!B.players.length) {
      var empty = document.createElement('div');
      empty.className = 'b-rank-empty';
      empty.textContent = '학생을 기다리는 중...';
      bar.appendChild(empty);
      return;
    }
    if (B.teamCount) {
      CORE.rankTeams(B.players, B.teamCount).forEach(function (t, i) {
        var td = CORE.teamDef(t.team);
        if (!td) return;
        var row = document.createElement('div');
        row.className = 'b-rank-row team' + (i === 0 ? ' lead' : '') + (t.team === boomTeam ? ' boom' : '');
        row.style.setProperty('--team-bg', td.bg);
        row.title = (t.members || []).join(', ') || '팀원 없음';
        row.innerHTML = '<span class="rk">' + (i + 1) + '</span>' +
          '<span class="rk-dot" style="background:' + td.color + '"></span>' +
          '<span class="rk-name"><b>' + td.emoji + ' ' + td.name + '</b><small>' + esc((t.members || []).join(', ') || '팀원 없음') + '</small></span>' +
          '<span class="rk-score"><span class="bc-booms">💥<b>' + t.booms + '</b></span><span>💨' + t.passes + '</span></span>';
        bar.appendChild(row);
      });
      return;
    }
    CORE.rankPlayers(B.players).forEach(function (p, i) {
      var c = connyById(p.conny);
      var td = p.team >= 0 ? CORE.teamDef(p.team) : null;
      var row = document.createElement('div');
      row.className = 'b-rank-row' + (i === 0 ? ' lead' : '') +
        (p.id === boomId ? ' boom' : '') +
        (p.id === B.holderId && B.roundState === 'active' ? ' holding' : '') +
        (p.connected === false ? ' offline' : '');
      if (td) row.style.borderColor = td.color;
      row.innerHTML = '<span class="rk">' + (i + 1) + '</span>' +
        '<img class="rk-av" src="' + connyImg(c.id) + '" alt="">' +
        '<span class="rk-name">' + esc(p.name) +
        (p.id === B.holderId && B.roundState === 'active' ? ' 🧨' : '') + '</span>' +
        '<span class="rk-score"><span class="bc-booms">💥<b>' + (p.booms || 0) + '</b></span><span>💨' + (p.passes || 0) + '</span></span>';
      bar.appendChild(row);
    });
  }

  function renderLobbyExtras() {
    $('#roomCode').textContent = B.room;
    var hint = document.querySelector('.b-qr-card .b-hint');
    if (hint) hint.innerHTML = B.phonics
      ? '학생 폰이 <b>🐣 파닉스 빈칸</b> 컨트롤러가 돼요! 큰 보기 4개를 톡! · 최대 16명'
      : '학생 폰이 <b>마이크 발음 폭탄</b> 컨트롤러가 돼요! · 최대 16명';
    renderQR();
  }

  function renderAll() {
    var inLobby = B.phase === 'lobby';
    $('#lobbyView').hidden = !inLobby;
    $('#gameView').hidden = inLobby;
    syncBgm();
    if (inLobby) renderLobbyExtras();
    syncSettingsUI();
    renderRoster();
    if (!inLobby) {
      renderStage();
      updateScoreUI();
      renderLiveBar();
    }
  }

  /* ======================================================================
     CONFETTI
     ====================================================================== */
  var confetti = (function () {
    var cv = $('#confetti');
    if (!cv) return { burst: function () { }, rain: function () { } };
    var ctx = cv.getContext('2d');
    var parts = [], raf = null;
    var COLORS = ['#FF8F73', '#FFD65C', '#8FD8C0', '#8FBFF2', '#FFAFC5', '#C4B2F2', '#FFF1D6'];
    function resize() {
      var dpr = Math.min(window.devicePixelRatio || 1, 2);
      cv.width = Math.floor(innerWidth * dpr);
      cv.height = Math.floor(innerHeight * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    window.addEventListener('resize', resize);
    resize();
    function spawn(x, y, n, power) {
      for (var i = 0; i < n; i++) {
        var ang = Math.random() * Math.PI * 2, sp = (2 + Math.random() * 7) * (power || 1);
        parts.push({
          x: x, y: y, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp - 4,
          w: 5 + Math.random() * 6, h: 5 + Math.random() * 6,
          c: COLORS[(Math.random() * COLORS.length) | 0],
          rot: Math.random() * 6, vr: (Math.random() - 0.5) * 0.4,
          life: 70 + Math.random() * 40
        });
      }
      if (!raf) raf = requestAnimationFrame(loop);
    }
    function loop() {
      ctx.clearRect(0, 0, innerWidth, innerHeight);
      for (var i = parts.length - 1; i >= 0; i--) {
        var p = parts[i];
        p.vy += 0.28; p.x += p.vx; p.y += p.vy; p.vx *= 0.99; p.rot += p.vr; p.life--;
        if (p.life <= 0 || p.y > innerHeight + 20) { parts.splice(i, 1); continue; }
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
        ctx.fillStyle = p.c; ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        ctx.restore();
      }
      if (parts.length) raf = requestAnimationFrame(loop);
      else { raf = null; ctx.clearRect(0, 0, innerWidth, innerHeight); }
    }
    return {
      burst: function (x, y, n, power) { spawn(x, y, n || 40, power || 1); },
      rain: function (n) {
        for (var i = 0; i < (n || 80); i++) {
          spawn(Math.random() * innerWidth, -10, 1, 0.5);
          var p = parts[parts.length - 1];
          p.vy = 2 + Math.random() * 3; p.vx = (Math.random() - 0.5) * 2.4;
        }
        if (!raf) raf = requestAnimationFrame(loop);
      }
    };
  })();

  /* ======================================================================
     BGM (sfx.js · 4 tracks + 🔀 랜덤 기본)
     ====================================================================== */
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
  /* 게임(라운드)을 시작할 때마다: 🔀 랜덤이면 4트랙 중 지난 곡과 다른 곡을 골라 첫 음부터 재생 */
  function applyBgmForStart() {
    if (!SFX || !SFX.bgmTrack) return;
    if (bgmChoice !== BGM_RANDOM) { SFX.bgmTrack(bgmChoice); return; }
    var cur = SFX.bgmGetTrack ? SFX.bgmGetTrack() : '';
    var pick = bgmPickRandom(cur);
    if (pick) SFX.bgmTrack(pick);
    var sel = $('#bgmTrackSel');
    if (sel && sel.value !== BGM_RANDOM) sel.value = BGM_RANDOM;
  }
  function fillBgmTracks() {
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
  function selectBgmTrack(id, silent) {
    if (!SFX || !SFX.bgmTrack) return;
    if (id === BGM_RANDOM) {
      bgmChoice = BGM_RANDOM;
      try { localStorage.setItem(BGM_TRACK_LS, BGM_RANDOM); } catch (e) { }
      var cur = SFX.bgmGetTrack ? SFX.bgmGetTrack() : '';
      var pick = bgmPickRandom(cur);
      if (pick) SFX.bgmTrack(pick);
      var selR = $('#bgmTrackSel');
      if (selR) selR.value = BGM_RANDOM;
      if (!silent) {
        try { SFX.warm(); } catch (e) { }
        toast('🔀 랜덤! 게임을 시작할 때마다 4곡 중 하나가 무작위로 나와요' + (SFX.bgmIsOn && SFX.bgmIsOn() ? ' (이번엔 ' + bgmTrackName(pick) + ')' : ' (🔇 꺼짐 상태)'), 1900);
      }
      return;
    }
    bgmChoice = id;
    var picked = SFX.bgmTrack(id);
    try { localStorage.setItem(BGM_TRACK_LS, picked); } catch (e) { }
    var sel = $('#bgmTrackSel');
    if (sel && sel.value !== picked) sel.value = picked;
    if (!silent) {
      try { SFX.warm(); } catch (e) { }
      toast('🎵 ' + bgmTrackName(picked) + ' 로 바꿨어요!' + (SFX.bgmIsOn && SFX.bgmIsOn() ? '' : ' (🔇 꺼짐 상태)'), 1500);
    }
  }
  function updateBgmBtn() {
    var btn = $('#bgmBtn'); if (!btn) return;
    var on = (SFX && SFX.bgmIsOn) ? SFX.bgmIsOn() : false;
    btn.textContent = on ? '🎵' : '🔇';
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    btn.title = on ? '배경음악 끄기' : '배경음악 켜기';
    btn.classList.toggle('on', on);
  }
  function initBgm() {
    if (!SFX || !SFX.bgmEnable) return;
    var saved = '1';
    try { saved = localStorage.getItem(BGM_LS) || '1'; } catch (e) { }
    SFX.bgmEnable(saved !== '0');
    try { SFX.bgmPause(false); } catch (e) { }
    // 🔀 랜덤이 기본값 — 저장된 값(구체 트랙 id 또는 'random')이 있으면 그대로 존중
    var savedTrack = BGM_RANDOM;
    try { savedTrack = localStorage.getItem(BGM_TRACK_LS) || BGM_RANDOM; } catch (e) { }
    var ids = bgmTrackList().map(function (t) { return t.id; });
    bgmChoice = (savedTrack === BGM_RANDOM || ids.indexOf(savedTrack) >= 0) ? savedTrack : BGM_RANDOM;
    if (bgmChoice !== BGM_RANDOM) SFX.bgmTrack(bgmChoice);
    fillBgmTracks();
    var sel = $('#bgmTrackSel');
    if (sel) sel.addEventListener('change', function () { selectBgmTrack(sel.value); });
    updateBgmBtn();
    var btn = $('#bgmBtn');
    if (btn) btn.addEventListener('click', function () {
      var now = SFX.bgmEnable(!SFX.bgmIsOn());
      try { localStorage.setItem(BGM_LS, now ? '1' : '0'); } catch (e) { }
      try { SFX.warm(); } catch (e) { }
      updateBgmBtn();
      toast(now ? ('🎵 ' + bgmChoiceLabel() + ' 음악을 켰어요!') : '🔇 배경음악을 껐어요.', 1400);
    });
  }

  /* ======================================================================
     INIT
     ====================================================================== */
  function init() {
    loadSettings();
    fillDeckSelect();
    fillFuseSelect();
    fillRoundsSelect();
    fillTeamSelect();
    syncUrl();
    ['#selDeck', '#selFuse', '#selRounds', '#selTeam'].forEach(function (id) {
      var el = $(id);
      var sync = function () { var o = el.options[el.selectedIndex]; if (o) el.title = o.textContent; };
      el.addEventListener('change', sync); sync();
    });

    $('#selDeck').addEventListener('change', function () {
      B.deckId = this.value; saveSettings(); syncUrl(); syncSettingsUI(); B.qrKey = ''; broadcastState();
    });
    $('#selFuse').addEventListener('change', function () {
      B.fuseSel = this.value; saveSettings(); syncUrl(); syncSettingsUI(); B.qrKey = ''; broadcastState();
    });
    $('#selRounds').addEventListener('change', function () {
      B.roundsSel = +this.value; saveSettings(); syncUrl(); syncSettingsUI(); B.qrKey = ''; broadcastState();
    });
    $('#selTeam').addEventListener('change', function () {
      B.teamCount = +this.value;
      if (B.teamCount) rebalanceTeams(); else B.players.forEach(function (p) { p.team = -1; });
      saveSettings(); syncUrl(); syncSettingsUI(); B.qrKey = ''; broadcastState(); renderAll();
      toast(B.teamCount ? ('⚔️ 팀전 ' + B.teamCount + '팀! 학생들이 자동으로 팀에 배정됐어요') : '👤 개인전으로 바꿨어요', 1900);
    });
    var chkPh = $('#chkPhonics');
    if (chkPh) chkPh.addEventListener('change', function () {
      if (B.phase !== 'lobby') { this.checked = !!B.phonics; return; }
      B.phonics = !!this.checked && !!PHON;
      saveSettings(); syncUrl(); syncSettingsUI(); B.qrKey = ''; broadcastState(); renderAll();
      toast(B.phonics ? '🐣 파닉스 빈칸 모드 ON — 폰에서 빈칸 1글자 큰 보기 4개로 톡!' : '파닉스 빈칸 모드 OFF — 일반 마이크 모드', 1900);
    });
    $('#copyLinkBtn').addEventListener('click', function () {
      var url = joinUrl();
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url);
        else { var ta = document.createElement('textarea'); ta.value = url; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); }
        toast('🔗 링크를 복사했어요!', 1400);
      } catch (e) { toast('복사가 안 돼요. 링크를 길게 눌러 복사해 주세요.', 2000); }
    });
    $('#startBtn').addEventListener('click', startGame);
    $('#againBtn').addEventListener('click', onAgain);
    $('#toLobbyBtn').addEventListener('click', toLobby);
    $('#toLobbyBtn2').addEventListener('click', toLobby);
    $('#skipBtn').addEventListener('click', skipRound);
    $('#pauseBtn').addEventListener('click', togglePause);
    $('#bPassBtn').addEventListener('click', teacherPass);
    $('#bListenBtn').addEventListener('click', function () {
      if (!(B.phase === 'playing' && B.roundState === 'active') || !B.word) return;
      speakWord(B.word);
      this.classList.remove('playing'); void this.offsetWidth; this.classList.add('playing');
    });
    $('#newRoomBtn').addEventListener('click', function () {
      if (B.phase !== 'lobby') { toast('게임 중에는 새 방을 만들 수 없어요. 로비로 돌아온 뒤 눌러 주세요!', 2000); return; }
      closeRoomBroadcast('newroom');
      clearRoundTimers();
      resetToLobbyState();
      B.players = []; B.rosterSeen = {}; B.teamAssign = {};
      renderAll();
      setTimeout(function () {
        B.room = RT.newRoomCode();
        B.qrKey = '';
        syncUrl(); connectRt(); broadcastState(); renderAll();
        toast('🔄 새 방이 열렸어요! 방 코드: ' + B.room + ' — 학생은 새 QR을 찍어 주세요!', 2400);
      }, 180);
    });
    $('#kickCancelBtn').addEventListener('click', closeKickConfirm);
    $('#kickOkBtn').addEventListener('click', function () { if (B.kickTarget) kickPlayer(B.kickTarget); });

    initBgm();
    bindBgmResumeEvents();
    window.addEventListener('pointerdown', function once() {
      try { SFX.warm(); } catch (e) { }
      window.removeEventListener('pointerdown', once);
    });
    window.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') closeKickConfirm();
    });

    // ← 선생님 설정으로 나가기 / 탭 닫기: 학생 폰 전부 room_closed 로 정리
    var tLink = $('#tLink');
    if (tLink) tLink.addEventListener('click', function (e) {
      e.preventDefault();
      closeRoomBroadcast('closed');
      var href = tLink.getAttribute('href');
      setTimeout(function () { location.href = href; }, 160);
    });
    // 🏠 플레이그라운드로 나가기: 학생 폰 전부 room_closed 로 정리한 뒤 이동
    var hallLink = $('#hallLink');
    if (hallLink) hallLink.addEventListener('click', function (e) {
      e.preventDefault();
      closeRoomBroadcast('closed');
      var href = hallLink.getAttribute('href');
      setTimeout(function () { location.href = href; }, 160);
    });
    window.addEventListener('pagehide', function () { closeRoomBroadcast('closed'); });
    window.addEventListener('beforeunload', function () { closeRoomBroadcast('closed'); });

    connectRt();
    renderAll();
    broadcastState();
  }

  /* 🔊 단어 발음 힌트 (TTS en-US) — 보드에서도 선생님이 눌러 들려줄 수 있어요 */
  var ttsVoice = null;
  function loadVoices() {
    try {
      if (!window.speechSynthesis) return;
      var vs = window.speechSynthesis.getVoices() || [];
      var pref = ['Samantha', 'Google US English', 'Karen', 'Daniel', 'Microsoft Zira', 'Microsoft Aria', 'Alex'];
      var en = vs.filter(function (v) { return /^en/i.test(v.lang); });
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
  function speakWord(text) {
    try {
      if (!window.speechSynthesis || !text) return;
      window.speechSynthesis.cancel();
      var u = new window.SpeechSynthesisUtterance(String(text));
      u.lang = 'en-US'; u.rate = 0.86; u.pitch = 1.04;
      if (ttsVoice) u.voice = ttsVoice;
      try { if (SFX && SFX.bgmDuck) SFX.bgmDuck(true); } catch (e) { }
      u.onend = function () { try { if (SFX && SFX.bgmDuck) SFX.bgmDuck(listeningCount() > 0); } catch (e) { } };
      u.onerror = function () { try { if (SFX && SFX.bgmDuck) SFX.bgmDuck(listeningCount() > 0); } catch (e) { } };
      window.speechSynthesis.speak(u);
    } catch (e) { }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
  window.__board = B;   // QC·디버그용 (보드 상태 읽기 전용)
})();
