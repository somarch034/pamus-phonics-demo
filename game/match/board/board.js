/* ==========================================================================
   채움 게임관 2호 · 실시간 칠판 보드 (HOST)
   학생 폰(/game/match/?room=XXXX)은 카드 번호 컨트롤러, 이 화면은 교실 프로젝터 보드.
   교사가 보드 카드를 직접 눌러도 현재 차례 학생의 뒤집기로 처리돼요(폰 고장 대비 폴백).
   전송 계층: ../realtime.js (BroadcastChannel + PeerJS, anon key 넣으면 Supabase)
   ========================================================================== */
(function () {
  'use strict';

  var DATA = window.CHAEUM_MATCH_DATA;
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
  function connyImg(id) { return '../' + connyById(id).img; }   // board/ 하위 경로 보정

  var params = new URLSearchParams(location.search);
  var LS_KEY = 'chaeum_match_board_v1';
  var BGM_LS = 'chaeum_match_bgm';
  var BGM_TRACK_LS = 'chaeum_match_bgm_track';
  var MAX_PLAYERS = CFG.maxPlayers || 10;

  /* ---------- state -------------------------------------------------------- */
  var B = {
    room: '', deckId: 'idiom_e1', pairsSel: 8, diff: 'normal', teamCount: 0, turnMode: 'random',
    phase: 'lobby',                    // lobby | preview | playing | winner
    previewLeft: 0, previewEndAt: 0,
    players: [],                       // {id, name, conny, score, team, connected}
    activeId: null, winnerId: null, winnerLabel: '', rank: null,
    cards: [], firstIdx: -1, secondIdx: -1, busy: false, peekOn: false, paused: false,
    totalPairs: 0, matchedPairs: 0, moves: 0, round: 0, gridBuilt: -1,
    banner: '', lastEvent: null,
    rt: null, qrKey: '', rosterSeen: {}, goneTimers: {}, activeTimers: {},
    kickTarget: null, toastTimer: null, cheerTimer: null, bannerTimer: null,
    teamAssign: {}                     // playerId -> team (세션 동안 팀 유지)
  };

  /* ---------- helpers ------------------------------------------------------ */
  function getDeck(id) { return CORE.deckById(id); }
  function diffDef() { return CORE.diffById(B.diff); }
  function effPairs() { return Math.max(1, Math.min(B.pairsSel, getDeck(B.deckId).items.length)); }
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
  // 코니 8마리를 모두 쓴 뒤(9~10번째 학생)에는 가장 적게 쓴 코니를 골라 겹쳐 써요
  function connyCounts() {
    var cnt = {};
    CFG.connies.forEach(function (c) { cnt[c.id] = 0; });
    B.players.forEach(function (p) { if (cnt[p.conny] != null) cnt[p.conny]++; });
    return cnt;
  }
  function leastUsedConny() {
    var cnt = connyCounts();
    var best = CFG.connies[0].id;
    for (var i = 0; i < CFG.connies.length; i++) {
      var id = CFG.connies[i].id;
      if (cnt[id] < cnt[best]) best = id;
    }
    return best;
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
    else B.deckId = 'idiom_e1';

    var pPairs = +(params.get('pairs') || 0);
    if (CFG.pairs.some(function (p) { return p.v === pPairs; })) B.pairsSel = pPairs;
    else if (CFG.pairs.some(function (p) { return p.v === ls.pairsSel; })) B.pairsSel = ls.pairsSel;
    else B.pairsSel = 8;

    var pDiff = params.get('diff');
    if (pDiff && CFG.difficulties.some(function (d) { return d.id === pDiff; })) B.diff = pDiff;
    else if (ls.diff && CFG.difficulties.some(function (d) { return d.id === ls.diff; })) B.diff = ls.diff;
    else B.diff = 'normal';

    var pTeam = params.get('team');
    if (pTeam != null && ['0', '2', '3', '4'].indexOf(String(pTeam)) >= 0) B.teamCount = +pTeam;
    else if ([0, 2, 3, 4].indexOf(ls.teamCount) >= 0) B.teamCount = ls.teamCount;
    else B.teamCount = 0;

    var pTurn = params.get('turn');
    var turnCand = pTurn != null ? pTurn : ls.turnMode;
    B.turnMode = turnCand === 'seq' ? 'seq' : 'random';
  }
  function saveSettings() {
    try {
      localStorage.setItem(LS_KEY, JSON.stringify({
        deckId: B.deckId, pairsSel: B.pairsSel, diff: B.diff, teamCount: B.teamCount, turnMode: B.turnMode
      }));
    } catch (e) { }
  }
  function syncUrl() {
    var q = '?room=' + encodeURIComponent(B.room) +
      '&deck=' + encodeURIComponent(B.deckId) +
      '&pairs=' + B.pairsSel +
      '&diff=' + encodeURIComponent(B.diff) +
      '&team=' + B.teamCount +
      (B.turnMode === 'seq' ? '&turn=seq' : '');
    try { history.replaceState(null, '', location.pathname + q); } catch (e) { }
  }
  function joinUrl() {
    var base = new URL('../', location.href).href;
    return base + '?room=' + encodeURIComponent(B.room) +
      '&deck=' + encodeURIComponent(B.deckId) +
      '&pairs=' + B.pairsSel +
      '&diff=' + encodeURIComponent(B.diff) +
      '&team=' + B.teamCount;
  }
  function renderQR() {
    var url = joinUrl();
    if (B.qrKey !== url) {
      try { window.ChaeumQR.draw($('#qrCanvas'), url, { target: 520, quiet: 4, dark: '#4A2E1B', light: '#FFFBF0' }); }
      catch (e) { console.error('QR error', e); }
      B.qrKey = url;
    }
    $('#joinUrlText').textContent = url;
    $('#joinUrlText').title = url;
  }

  function fillDeckSelect() {
    var sel = $('#selDeck'); sel.innerHTML = '';
    var gIdiom = document.createElement('optgroup'); gIdiom.label = '💬 이디엄 (150장 · 15세트)';
    var gSd = document.createElement('optgroup'); gSd.label = '🔤 파닉스 SD 1~6 (380단어 · 37유닛)';
    DATA.decks.forEach(function (d) {
      var o = document.createElement('option');
      o.value = d.id;
      o.textContent = d.label + ' · ' + d.items.length + '장';
      (d.group === 'idiom' ? gIdiom : gSd).appendChild(o);
    });
    sel.appendChild(gIdiom); sel.appendChild(gSd);
    sel.value = B.deckId;
  }
  function fillPairsSelect() {
    var sel = $('#selPairs'); sel.innerHTML = '';
    CFG.pairs.forEach(function (p) {
      var o = document.createElement('option');
      o.value = String(p.v); o.textContent = p.label + ' (' + p.sub + ')';
      sel.appendChild(o);
    });
    sel.value = String(B.pairsSel);
  }
  function fillDiffSelect() {
    var sel = $('#selDiff'); sel.innerHTML = '';
    CFG.difficulties.forEach(function (d) {
      var o = document.createElement('option');
      o.value = d.id; o.textContent = d.short;
      sel.appendChild(o);
    });
    sel.value = B.diff;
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
    var editable = B.phase === 'lobby' && !B.busy;
    $('#selDeck').disabled = !editable;
    $('#selPairs').disabled = !editable;
    $('#selDiff').disabled = !editable;
    $('#selTeam').disabled = !editable;
    var btns = document.querySelectorAll('.b-mode-btn');
    for (var i = 0; i < btns.length; i++) {
      btns[i].classList.toggle('on', btns[i].dataset.mode === B.turnMode);
      btns[i].disabled = !editable;
    }
    $('#skipBtn').disabled = !(B.phase === 'playing' && B.activeId && !B.busy && !B.peekOn) || B.paused;
    $('#toLobbyBtn').disabled = B.busy;
    var pb = $('#pauseBtn');
    if (pb) {
      pb.textContent = B.paused ? '▶ 계속' : '⏸ 정지';
      pb.classList.toggle('on', !!B.paused);
      pb.disabled = B.phase === 'lobby' || B.phase === 'preview';
    }
    // 설정 요약 문구
    var deck = getDeck(B.deckId);
    var dd = diffDef();
    var note = '🎴 ' + deck.short + ' · ' + effPairs() + '쌍 · ' + dd.short +
      (B.teamCount ? ' · ⚔️ ' + B.teamCount + '팀전' : ' · 👤 개인전') + ' · 짝 성공 = +1점 + 한 번 더!';
    var mn = $('#modeNote'); if (mn) mn.textContent = note;
    var ts = $('#teamSummary');
    if (ts) ts.textContent = B.teamCount ? ('⚔️ 팀전 · ' + B.teamCount + '팀') : '👤 개인전';
    var tn = $('#teamNote');
    if (tn) {
      if (B.teamCount) {
        tn.hidden = false;
        tn.textContent = CORE.teamDefs(B.teamCount).map(function (t) { return t.emoji + ' ' + t.name; }).join(' · ') + ' 자동 배정';
      } else { tn.hidden = true; tn.textContent = ''; }
    }
    var sh = $('#startHint');
    if (sh) sh.textContent = B.players.length ? ('🎟 ' + B.players.length + '명 준비 완료! 게임을 시작해요!') : '학생 폰에서 QR을 찍어 들어오세요!';
    $('#startBtn').disabled = !(B.phase === 'lobby' && B.players.length > 0 && !B.busy);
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
      role: 'host',
      room: B.room,
      onMessage: onRtMessage,
      onStatus: onStatus,
      onPeerDisconnect: function (pid) { handleGone(pid); },
      onRoomTaken: onRoomTaken
    });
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
      case 'flip': handleFlip(msg.playerId, +msg.index); break;
      case 'bye': handleBye(msg.playerId); break;
      case 'peek': broadcastState(); break;
      case 'ping': case 'sync_req': replyState(msg.playerId); break;
    }
  }
  function broadcastState() {
    if (!B.rt) return;
    try { B.rt.send({ type: 'state', state: publicState() }); } catch (e) { }
  }
  /* 폰이 상태를 다시 요청(sync_req)하면 — 요청한 폰에게만 최신 상태를 바로 돌려줘요.
     (로비에서 대기 중이거나, 배경에 있다 돌아온 폰이 끊긴 화면에 머물지 않도록) */
  function replyState(pid) {
    if (!B.rt) return;
    var m = { type: 'state', state: publicState() };
    if (pid) m._to = pid;
    try { B.rt.send(m); } catch (e) { }
  }
  /* 🎵 BGM 규칙(#98750 · #98763): 페이지를 연 뒤부터 끊기지 않는다 — 미리보기·짝 공개·다음 차례·일시정지·우승 화면에서도 계속 재생.
     (예전에는 playing 이 아니거나 일시정지일 때 pause() 해서 짝을 맞추는 순간 음악이 끊겼음) */
  function syncBgm() {
    try { if (SFX && SFX.bgmPause) SFX.bgmPause(false); } catch (e) { }
  }
  /* 선생님이 방을 닫거나 새 방을 열 때 — 학생 폰 전부를 입장 화면으로 돌려보내요 */
  function closeRoomBroadcast(reason) {
    if (!B.rt) return;
    try { B.rt.send({ type: 'room_closed', reason: reason || 'closed' }); } catch (e) { }
  }
  function publicState() {
    var deck = getDeck(B.deckId);
    var dd = diffDef();
    return {
      room: B.room, phase: B.phase, round: B.round, paused: !!B.paused,
      settings: {
        deckId: B.deckId, label: deck.label, short: deck.short, group: deck.group,
        pairs: B.totalPairs || effPairs(), pairsSel: B.pairsSel, diff: B.diff, diffLabel: dd.short
      },
      teamCount: B.teamCount, turnMode: B.turnMode,
      players: B.players.map(function (p) {
        return { id: p.id, name: p.name, conny: p.conny, score: p.score, team: p.team, connected: p.connected };
      }),
      teams: B.teamCount ? CORE.teamScores(B.players, B.teamCount) : null,
      activeId: B.activeId, winnerId: B.winnerId, winnerLabel: B.winnerLabel, rank: B.rank,
      cards: B.cards.map(function (c) {
        return { state: c.state, kind: c.kind, text: c.item.text, img: c.item.img, meaning: c.item.meaning || '' };
      }),
      firstIdx: B.firstIdx, secondIdx: B.secondIdx,
      locked: B.phase === 'preview' || B.peekOn || B.busy, banner: B.banner,
      previewLeft: B.phase === 'preview' ? B.previewLeft : 0,
      matched: B.matchedPairs, totalPairs: B.totalPairs, moves: B.moves,
      lastEvent: B.lastEvent
    };
  }

  /* ---------- incoming messages ------------------------------------------- */
  function handleHello(msg) {
    var pid = String(msg.playerId || '').slice(0, 32);
    if (!pid) return;
    var name = String(msg.name || '').trim().slice(0, 10) || '친구';
    var conny = +msg.conny;
    if (!CFG.connies.some(function (c) { return c.id === conny; })) conny = 0;
    var p = findPlayer(pid);
    if (p) {
      clearGoneTimer(pid);
      p.name = name; p.connected = true;
      if (conny && p.conny !== conny && !connyTaken(conny, pid)) p.conny = conny;
      sendWelcome(p, { rejoined: true, resync: !!msg.resync });
      broadcastState(); renderAll();
      return;
    }
    // 같은 이름으로 다시 입장 → 유령/중복 없이 기존 자리(점수·팀·차례)를 그대로 이어받아요!
    var same = findPlayerByName(name, pid);
    if (same) {
      var oldId = same.id;
      clearGoneTimer(oldId);
      rebindPlayerId(oldId, pid);
      same.name = name; same.connected = true;
      try { B.rt.send({ type: 'replaced', _to: oldId }); } catch (e) { }
      sendWelcome(same, { rejoined: true, resync: !!msg.resync });
      broadcastState(); renderAll();
      if (!msg.resync) {
        SFX.blip();
        toast('🔄 ' + same.name + '님이 다시 들어왔어요! ' + same.score + '쌍 그대로 이어서 해요!' + (same.team >= 0 ? ' (' + CORE.teamLabel(same.team) + ')' : ''), 2400);
      }
      return;
    }
    if (B.players.length >= MAX_PLAYERS) {
      B.rt.send({ type: 'full', _to: pid });
      return;
    }
    if (!conny) {
      // 코니를 안 골랐으면 빈 코니 → 다 썼으면 가장 적게 쓴 코니(겹쳐 쓰기)
      conny = nextFreeConny() || leastUsedConny();
    } else if (connyTaken(conny)) {
      // 빈 코니가 남아 있으면 그쪽으로, 8마리 모두 사용 중(9~10번째 학생)이면 고른 코니를 그대로 겹쳐 써요
      // (단, 이미 두 명 이상이 쓰는 코니를 또 고르면 가장 적게 쓴 코니로 골고루 나눠 줘요)
      if (B.players.length < CFG.connies.length) conny = nextFreeConny() || conny;
      else {
        var least = leastUsedConny();
        if (connyCounts()[conny] > connyCounts()[least]) conny = least;
      }
    }
    var team = -1;
    if (B.teamCount) {
      team = (B.phase === 'lobby') ? 0 : CORE.leastFilledTeam(B.players, B.teamCount);
    }
    p = { id: pid, name: name, conny: conny, score: 0, team: team, connected: true };
    B.players.push(p);
    if (B.teamCount && B.phase === 'lobby') rebalanceTeams();
    B.rosterSeen[pid] = true;
    SFX.blip();
    sendWelcome(p, {});
    broadcastState(); renderAll();
    if (B.phase !== 'lobby') {
      toast('🎟 ' + p.name + '님 입장!' + (p.team >= 0 ? ' → ' + CORE.teamLabel(p.team) : ''), 1800);
    } else {
      toast('🎟 ' + p.name + '님 입장!' + (p.team >= 0 ? ' → ' + CORE.teamLabel(p.team) : ''), 1600);
    }
  }
  function rebindPlayerId(oldId, newId) {
    if (!oldId || !newId || oldId === newId) return null;
    var p = findPlayer(oldId);
    if (!p) return null;
    p.id = newId;
    if (B.activeId === oldId) B.activeId = newId;
    if (B.winnerId === oldId) B.winnerId = newId;
    if (B.lastEvent && B.lastEvent.by === oldId) B.lastEvent.by = newId;
    if (B.rosterSeen[oldId]) { B.rosterSeen[newId] = true; delete B.rosterSeen[oldId]; }
    if (B.teamAssign[oldId] != null) { B.teamAssign[newId] = B.teamAssign[oldId]; delete B.teamAssign[oldId]; }
    if (B.goneTimers[oldId]) { clearTimeout(B.goneTimers[oldId]); delete B.goneTimers[oldId]; }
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
    if (B.teamCount && B.phase === 'lobby') rebalanceTeams();
  }
  // 명시적 나가기(bye) — 로비면 목록에서 제거, 게임 중이면 연결 끊김 처리 + 차례 잠금 해제
  function handleBye(pid) {
    var p = findPlayer(pid);
    if (!p) return;
    clearGoneTimer(pid);
    if (B.phase === 'lobby') {
      dropFromRoom(pid);
      SFX.tick();
      broadcastState(); renderAll();
      return;
    }
    var wasScore = p.score;
    p.connected = false;
    if (B.activeId === pid) {
      // 같은 이름으로 곧바로 다시 들어오면 차례를 그대로 이어받을 수 있게 잠시 유예 후 넘겨요
      B.goneTimers[pid] = setTimeout(function () {
        delete B.goneTimers[pid];
        var q = findPlayer(pid);
        if (!q || q.connected !== false) return;
        if (releaseTurnIfMine(pid)) { broadcastState(); renderAll(); }
      }, 4500);
    }
    broadcastState(); renderAll();
    toast('🚪 ' + p.name + '님이 나갔어요 — 같은 이름으로 다시 들어오면 ' + wasScore + '쌍 그대로 이어가요!', 2600);
  }
  function handleGone(pid) {
    var p = findPlayer(pid);
    if (!p) return;
    if (B.phase === 'lobby') {
      dropFromRoom(pid);
      broadcastState(); renderAll();
      return;
    }
    p.connected = false;
    broadcastState(); renderAll();
    if (B.goneTimers[pid]) return;
    B.goneTimers[pid] = setTimeout(function () {
      delete B.goneTimers[pid];
      var q = findPlayer(pid);
      if (!q || q.connected !== false) return;
      if (releaseTurnIfMine(pid)) { broadcastState(); renderAll(); }
    }, 6000);
  }
  // 차례가 이 학생에게 열려 있었으면 안전하게 다음 학생에게 넘겨요 (방 잠금 방지)
  function releaseTurnIfMine(pid) {
    if (B.activeId !== pid) return false;
    if (B.phase !== 'playing') return false;
    if (B.busy || B.peekOn) {
      // 카드를 뒤집는 중이었으면 잠시 뒤에 정리
      clearRoundTimers();
      B.cards.forEach(function (c) { if (c.state === 'up') c.state = 'down'; });
      B.firstIdx = -1; B.secondIdx = -1; B.busy = false; B.peekOn = false;
      hideCheer();
    }
    var others = B.players.filter(function (x) { return x.id !== pid && x.connected !== false; });
    if (others.length) { advanceTurn(); return true; }
    return false;
  }
  function advanceTurn() {
    var n = B.players.length;
    if (!n) { B.activeId = null; return; }
    var idx = -1;
    for (var i = 0; i < n; i++) if (B.players[i].id === B.activeId) idx = i;
    for (var k = 1; k <= n; k++) {
      var p = B.players[(idx + k + n) % n];
      if (p.connected !== false) { B.activeId = p.id; return; }
    }
  }
  /* ---------- 게임 중 학생 빼기 (선생님 전용) ------------------------------ */
  function askKick(pid) {
    var p = findPlayer(pid);
    if (!p) return;
    B.kickTarget = pid;
    $('#kickMsg').textContent = p.name + '님을 게임에서 뺄까요?';
    $('#kickSub').textContent = (p.id === B.activeId)
      ? '지금 차례인 학생이에요. 빼면 다음 학생 차례로 바로 넘어가요!'
      : (p.connected === false ? '연결이 끊긴 학생이에요.' : '보드와 명단에서 빠지고, 그 학생 폰은 입장 화면으로 돌아가요.');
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
    var wasActive = (B.activeId === pid);
    var wasWinner = (B.winnerId === pid);
    B.players.splice(idx, 1);
    delete B.rosterSeen[pid];
    delete B.teamAssign[pid];
    try { B.rt.send({ type: 'kicked', _to: pid }); } catch (e) { }

    if (!B.players.length) {
      // 남은 학생 0명 → 로비로
      clearRoundTimers();
      hidePreviewBadge(); B.previewLeft = 0;
      hideCheer();
      B.cards = []; B.firstIdx = -1; B.secondIdx = -1; B.busy = false; B.peekOn = false;
      if (B.paused) B.paused = false;
      B.activeId = null; B.winnerId = null; B.phase = 'lobby';
      $('#winnerModal').hidden = true;
      broadcastState(); renderAll();
      toast('학생이 모두 나가서 로비로 돌아왔어요. 방 코드는 그대로예요!', 2400);
      return;
    }

    if (B.phase === 'lobby' && B.teamCount) rebalanceTeams();

    if (B.phase === 'preview') {
      // ⏱️ 미리보기 중에 뺐어요 — 카운트다운은 그대로 이어가고, 뺀 학생이 차례이면 다음 친구로만 교체
      if (wasActive) {
        var nxtP = B.players[idx % B.players.length];
        if (nxtP) B.activeId = nxtP.id;
      }
      if (B.teamCount) rebalanceTeams();
      broadcastState(); renderAll();
      toast('🚪 ' + p.name + '님을 뺐어요. 곧 바로 시작해요!', 1800);
      return;
    }

    if (wasActive || (B.phase === 'winner' && wasWinner)) {
      clearRoundTimers();
      hideCheer();
      if (B.busy || B.peekOn) {
        B.cards.forEach(function (c) { if (c.state === 'up') c.state = 'down'; });
        B.firstIdx = -1; B.secondIdx = -1; B.busy = false; B.peekOn = false;
      }
      if (B.phase === 'winner') $('#winnerModal').hidden = true;
      if (B.paused) B.paused = false;
      if (B.phase === 'winner') B.phase = 'playing';
      if (B.phase === 'playing') {
        var next = B.players[idx % B.players.length];
        B.activeId = next.id;
      }
      broadcastState(); renderAll();
      toast('🚪 ' + p.name + '님을 뺐어요' + (B.phase === 'playing' && B.activeId ? ' — ' + (findPlayer(B.activeId) || {}).name + '님 차례!' : ''), 2200);
      return;
    }
    broadcastState(); renderAll();
    toast('🚪 ' + p.name + '님을 뺐어요. ' + B.players.length + '명 남았어요!', 2000);
  }

  /* ======================================================================
     GAME FLOW (host authoritative)
     ====================================================================== */
  function clearRoundTimers() {
    ['resolve', 'wrong', 'peek', 'finish', 'banner', 'pvHide'].forEach(function (k) {
      if (B.activeTimers[k]) { clearTimeout(B.activeTimers[k]); delete B.activeTimers[k]; }
    });
    clearInterval(B.activeTimers.tick);
    delete B.activeTimers.tick;
  }

  function buildRound() {
    var deck = getDeck(B.deckId);
    var r = CORE.buildRound(deck, B.pairsSel);
    B.cards = r.cards;
    B.totalPairs = r.totalPairs;
    B.matchedPairs = 0;
    B.moves = 0;
    B.firstIdx = -1; B.secondIdx = -1;
    B.busy = false; B.peekOn = false;
    B.previewLeft = 0; B.previewEndAt = 0;
    B.winnerId = null; B.winnerLabel = ''; B.rank = null;
    B.lastEvent = null;
    B.gridBuilt = -1;
    B.paused = false;
    B.players.forEach(function (p) { p.score = 0; });
    B.round++;
  }

  function pickFirstPlayer() {
    var conn = B.players.filter(function (p) { return p.connected !== false; });
    var pool = conn.length ? conn : B.players;
    if (!pool.length) return null;
    if (B.turnMode === 'seq') return pool[0].id;
    return pool[Math.floor(Math.random() * pool.length)].id;
  }

  function startGame() {
    if (B.phase !== 'lobby' || !B.players.length) return;
    closeKickConfirm();
    $('#winnerModal').hidden = true;
    syncUrl(); saveSettings();
    launchRound();
  }

  function onAgain() {
    if (B.phase !== 'winner') return;
    $('#winnerModal').hidden = true;
    launchRound();
  }

  /* 새 판 시작: 카드 섞기 → 첫 차례 정하기 → 5초 미리보기(전부 앞면) → "시작!" */
  function launchRound() {
    buildRound();
    B.activeId = pickFirstPlayer();
    try { applyBgmForStart(); } catch (e) { }   // 🔀 랜덤이면 판마다 새 곡 선택 — 소리는 미리보기 끝나고!
    SFX.warm();
    beginPreview();
    renderAll(); broadcastState();
  }

  /* ======================================================================
     ⏱️ 시작 전 5초 외우기 미리보기 + 카운트다운
     - 보드·학생 폰 모두 카드를 전부 앞면(전체 그림 · contain)으로 보여주고
       "외우세요! 5 → 4 → … → 1 → 시작!" · 미리보기 중 뒤집기 잠금 · 끝나면 카드가 뒤집히며 BGM·게임 시작
     ====================================================================== */
  var PREVIEW_SECS = (CFG && CFG.previewSecs) || 5;
  function showPreviewBadge(n) {
    var b = $('#previewBadge'); if (!b) return;
    b.hidden = false;
    b.classList.remove('is-go', 'is-tick', 'is-last');
    $('#pvLabel').textContent = '외우세요!';
    var num = $('#pvNum'); num.hidden = false; num.textContent = String(n);
    $('#pvUnit').hidden = false;
    var sk = $('#pvSkip'); sk.hidden = false; sk.disabled = false;
    b.style.animation = 'none'; void b.offsetWidth; b.style.animation = '';
  }
  function updatePreviewBadge(left) {
    var b = $('#previewBadge'); if (!b) return;
    var num = $('#pvNum'); if (num) num.textContent = String(left);
    b.classList.toggle('is-last', left <= 3);
    b.classList.remove('is-tick'); void b.offsetWidth;
    if (left <= 3) b.classList.add('is-tick');
  }
  function showGoBadge() {
    var b = $('#previewBadge'); if (!b) return;
    b.hidden = false;
    b.classList.remove('is-tick', 'is-last'); b.classList.add('is-go');
    $('#pvLabel').textContent = '시작!';
    $('#pvNum').hidden = true; $('#pvUnit').hidden = true; $('#pvSkip').hidden = true;
    b.style.animation = 'none'; void b.offsetWidth; b.style.animation = '';
    if (B.activeTimers.pvHide) clearTimeout(B.activeTimers.pvHide);
    B.activeTimers.pvHide = setTimeout(function () { b.hidden = true; b.classList.remove('is-go'); }, 950);
  }
  function hidePreviewBadge() {
    var b = $('#previewBadge'); if (b) { b.hidden = true; b.classList.remove('is-go', 'is-tick', 'is-last'); }
    if (B.activeTimers.pvHide) { clearTimeout(B.activeTimers.pvHide); delete B.activeTimers.pvHide; }
  }

  function beginPreview() {
    clearInterval(B.activeTimers.tick);
    if (B.activeTimers.pvHide) { clearTimeout(B.activeTimers.pvHide); delete B.activeTimers.pvHide; }
    B.phase = 'preview';
    B.peekOn = true; B.busy = false; B.banner = '';
    B.previewLeft = PREVIEW_SECS;
    B.previewEndAt = Date.now() + PREVIEW_SECS * 1000;
    SFX.peek();
    showPreviewBadge(PREVIEW_SECS);
    B.activeTimers.tick = setInterval(previewTick, 120);
  }

  function previewTick() {
    if (B.phase !== 'preview') return;
    var remain = B.previewEndAt - Date.now();
    var left = Math.max(0, Math.ceil(remain / 1000));
    if (left === B.previewLeft) return;
    var prev = B.previewLeft;
    B.previewLeft = left;
    if (left <= 0) { endPreview(false); return; }
    updatePreviewBadge(left);
    if (left < prev && left <= 3) { try { SFX.tick(); } catch (e) { } }   // 마지막 3초 또각또각
    updateTurnUI();
    broadcastState();
  }

  function endPreview(skipped) {
    if (B.phase !== 'preview') return;
    clearInterval(B.activeTimers.tick); delete B.activeTimers.tick;
    B.peekOn = false; B.busy = false;
    B.previewLeft = 0;
    B.phase = 'playing';
    SFX.flipBack(); SFX.blip();
    showGoBadge();
    // 미리보기 중 차례 학생 연결이 끊겼으면 다음 친구로
    var ap = B.activeId ? findPlayer(B.activeId) : null;
    if (!ap || ap.connected === false) advanceTurn();
    B.banner = skipped ? '🃏 바로 시작! 카드를 두 장 뒤집어 짝을 맞춰요!' : '🃏 시작! 카드를 두 장 뒤집어 짝을 맞춰요!';
    syncBgm();   // 🎵 이제 BGM ON (phase === 'playing')
    updateBoard(); updateTurnUI(); updateScoreUI(); syncSettingsUI(); renderLiveBar(); broadcastState();
    B.activeTimers.banner = setTimeout(function () { B.banner = ''; updateTurnUI(); broadcastState(); }, 1500);
  }

  function skipPreview() {
    if (B.phase !== 'preview') return;
    SFX.pop();
    endPreview(true);
  }

  function onBoardCardClick(i) {
    if (B.phase !== 'playing' || B.paused || B.peekOn || B.busy || !B.activeId) return;
    handleFlip(B.activeId, i);
  }

  function handleFlip(pid, index) {
    if (B.phase !== 'playing' || B.paused || B.peekOn || B.busy) return;
    if (!pid || pid !== B.activeId) return;
    var card = B.cards[index];
    if (!card || card.state !== 'down') return;
    try { SFX.warm(); } catch (e) { }
    SFX.flip();
    card.state = 'up';
    if (B.firstIdx < 0) {
      B.firstIdx = index;
      updateBoard(); broadcastState();
      return;
    }
    B.secondIdx = index;
    B.busy = true;
    B.moves++;
    var a = B.cards[B.firstIdx];
    var b = card;
    updateBoard(); broadcastState();

    if (a.pairId === b.pairId) {
      B.activeTimers.resolve = setTimeout(function () {
        a.state = 'matched'; b.state = 'matched';
        B.matchedPairs++;
        var p = findPlayer(B.activeId);
        if (p) p.score++;
        SFX.match(); SFX.cheer();
        burstAtCard(a.el, 30, 1);
        burstAtCard(b.el, 30, 1);
        showCheer(p, a.item);
        B.lastEvent = {
          type: 'match', by: p ? p.id : null, name: p ? p.name : '', team: p ? p.team : -1,
          text: a.item.text, meaning: a.item.meaning || '', ts: Date.now()
        };
        B.firstIdx = -1; B.secondIdx = -1; B.busy = false;
        if (B.matchedPairs >= B.totalPairs) {
          updateBoard(); updateTurnUI(); updateScoreUI(); broadcastState();
          B.activeTimers.finish = setTimeout(finishGame, 900);
          return;
        }
        B.banner = '';
        updateBoard(); updateTurnUI(true); updateScoreUI(); broadcastState();
      }, 430);
    } else {
      a.el.classList.add('wrong'); b.el.classList.add('wrong');
      SFX.nomatch();
      B.activeTimers.wrong = setTimeout(function () {
        a.el.classList.remove('wrong'); b.el.classList.remove('wrong');
        SFX.flipBack();
        a.state = 'down'; b.state = 'down';
        B.firstIdx = -1; B.secondIdx = -1; B.busy = false;
        var prev = findPlayer(B.activeId);
        B.lastEvent = { type: 'miss', by: prev ? prev.id : null, name: prev ? prev.name : '', ts: Date.now() };
        advanceTurn();
        updateBoard(); updateTurnUI(); updateScoreUI(); broadcastState();
      }, diffDef().flipBack || 1150);
    }
  }

  // 순위가 9줄 이상(최대 10명)이면 모달이 넘치지 않게 촘촘한 목록으로
  function markManyRanks(ol) {
    var n = ol ? ol.children.length : 0;
    var many = n >= 9;
    if (ol && ol.classList) ol.classList.toggle('many', many);
    var card = ol && ol.closest ? ol.closest('.modal-card') : null;
    if (card && card.classList) card.classList.toggle('many-ranks', many);
  }

  function finishGame() {
    if (B.phase === 'winner') return;
    B.phase = 'winner';
    B.busy = false; B.peekOn = false; B.banner = '';
    SFX.win();
    confetti.rain(110);
    var titleEl = $('#winTitle'), nameEl = $('#winName'), statsEl = $('#winStats'), ol = $('#rankList');
    var avWrap = $('#winAvatarWrap');
    ol.innerHTML = '';

    if (B.teamCount) {
      var ts = CORE.teamScores(B.players, B.teamCount).slice().sort(function (x, y) { return y.score - x.score; });
      var top = ts[0].score;
      var winners = ts.filter(function (t) { return t.score === top; });
      B.winnerId = null;
      B.winnerLabel = winners.map(function (t) { return CORE.teamLabel(t.team); }).join(' · ') + ' 우승!';
      B.rank = ts.map(function (t) { return { team: t.team, score: t.score }; });
      titleEl.textContent = '🏆 팀 우승!';
      nameEl.textContent = B.winnerLabel;
      avWrap.hidden = true;
      statsEl.textContent = B.totalPairs + '쌍 완성 · ' + B.moves + '번 뒤집기';
      ts.forEach(function (t, i) {
        var td = CORE.teamDef(t.team);
        var mem = B.players.filter(function (p) { return p.team === t.team; });
        var li = document.createElement('li');
        if (i === 0) li.className = 'first';
        li.innerHTML = '<span class="rk-pos">' + (i + 1) + '</span>' +
          '<span class="rk-dot" style="background:' + td.color + '"></span>' +
          '<span class="rk-name">' + td.emoji + ' ' + td.name + ' · ' + esc(mem.map(function (p) { return p.name; }).join(', ') || '-') + '</span>' +
          '<span class="rk-score">' + t.score + '쌍</span>';
        ol.appendChild(li);
      });
    } else {
      var sorted = B.players.slice().sort(function (x, y) { return y.score - x.score; });
      var win = sorted[0];
      var wc = connyById(win.conny);
      B.winnerId = win.id;
      B.winnerLabel = win.name + ' 우승!';
      B.rank = sorted.map(function (p) { return { id: p.id, name: p.name, conny: p.conny, score: p.score, team: -1 }; });
      titleEl.textContent = '🏆 우승!';
      nameEl.textContent = win.name + ' · ' + wc.name + ' · ' + win.score + '쌍';
      avWrap.hidden = false;
      avWrap.style.setProperty('--cbg', wc.bg);
      $('#winImg').src = connyImg(wc.id); $('#winImg').alt = wc.name;
      statsEl.textContent = B.totalPairs + '쌍 완성 · ' + B.moves + '번 뒤집기';
      sorted.forEach(function (p, i) {
        var cc = connyById(p.conny);
        var li = document.createElement('li');
        if (i === 0) li.className = 'first';
        li.innerHTML = '<span class="rk-pos">' + (i + 1) + '</span>' +
          '<img class="rk-av" src="' + connyImg(cc.id) + '" alt="">' +
          '<span class="rk-name">' + esc(p.name) + ' · ' + esc(cc.name) + '</span>' +
          '<span class="rk-score">' + p.score + '쌍</span>';
        ol.appendChild(li);
      });
    }
    $('#winnerModal').hidden = false;
    markManyRanks(ol);
    updateTurnUI(); updateScoreUI();
    broadcastState();
    renderAll(true);
  }

  function toLobby() {
    if (B.busy) return;
    clearRoundTimers();
    hidePreviewBadge(); B.previewLeft = 0;
    hideCheer();
    $('#winnerModal').hidden = true;
    closeKickConfirm();
    B.phase = 'lobby';
    B.cards = []; B.firstIdx = -1; B.secondIdx = -1; B.busy = false; B.peekOn = false; B.paused = false;
    B.activeId = null; B.winnerId = null; B.winnerLabel = ''; B.rank = null;
    B.matchedPairs = 0; B.moves = 0; B.banner = ''; B.lastEvent = null; B.gridBuilt = -1;
    B.players.forEach(function (p) { p.score = 0; p.connected = p.connected !== false; });
    if (B.teamCount) rebalanceTeams();
    renderAll(); broadcastState();
  }

  /* ======================================================================
     RENDER
     ====================================================================== */
  function cardFaceHTML(c) {
    var dd = diffDef();
    if (c.kind === 'pic') {
      var cap = '';
      if (dd.hint) {
        var hintTxt = getDeck(B.deckId).group === 'idiom' ? (c.item.meaning || '') : CORE.maskWord(c.item.text);
        if (hintTxt) cap = '<span class="pic-cap">' + esc(hintTxt) + '</span>';
      }
      return '<span class="pic-wrap"><img src="../' + c.item.img + '" alt="" draggable="false" loading="eager">' + cap + '</span>';
    }
    var badge = getDeck(B.deckId).group === 'idiom' ? 'IDIOM' : ((c.item.grp || '') + (c.item.ipa ? ' · ' + c.item.ipa : '') || 'WORD');
    return '<span class="face-badge">' + esc(badge) + '</span>' +
      '<span class="ftext ' + CORE.fitClass(c.item.text) + '">' + esc(c.item.text) + '</span>';
  }

  function renderBoard() {
    var grid = $('#board');
    if (B.gridBuilt === B.round && grid.children.length) return;
    B.gridBuilt = B.round;
    var total = B.cards.length;
    var cols = total <= 12 ? 4 : (total <= 16 ? 4 : 5);
    var rows = Math.ceil(total / cols) || 1;
    grid.style.setProperty('--cols', String(cols));
    grid.style.setProperty('--rows', String(rows));
    grid.className = 'mgrid grid-board';
    grid.innerHTML = '';
    B.cards.forEach(function (c, i) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'mcard';
      b.dataset.i = String(i);
      b.setAttribute('aria-label', '카드 ' + (i + 1));
      b.innerHTML = '<span class="mcard-in">' +
        '<span class="mcard-back"><span class="studs"><i></i><i></i><i></i><i></i></span><span class="qmark">?</span></span>' +
        '<span class="mcard-face">' + cardFaceHTML(c) + '</span>' +
        '</span>';
      b.addEventListener('click', function () { onBoardCardClick(i); });
      c.el = b;
      grid.appendChild(b);
    });
  }
  function updateBoard() {
    var grid = $('#board');
    if (!grid) return;
    grid.classList.toggle('peek', !!B.peekOn);
    grid.classList.toggle('locked', !!(B.peekOn || B.busy));
    B.cards.forEach(function (c) {
      if (!c.el) return;
      c.el.classList.toggle('flipped', c.state === 'up');
      c.el.classList.toggle('matched', c.state === 'matched');
    });
  }

  function updateTurnUI(keepSub) {
    var p = B.activeId ? findPlayer(B.activeId) : null;
    var who = $('#turnWho'), sub = $('#turnSub'), img = $('#turnImg'), av = $('#turnAvatar');
    if ((B.phase === 'playing' || B.phase === 'preview') && p) {
      var c = connyById(p.conny);
      av.style.setProperty('--cbg', c.bg);
      img.src = connyImg(c.id); img.alt = c.name;
      var label = p.name + (p.team >= 0 ? ' · ' + CORE.teamLabel(p.team) : '');
      who.textContent = label + ' 차례!';
      if (!keepSub) {
        if (B.phase === 'preview') sub.textContent = '👀 외우세요! ' + (B.previewLeft || PREVIEW_SECS) + '초 동안 카드를 외워요!';
        else if (B.paused) sub.textContent = '⏸ 선생님이 잠깐 멈췄어요 — ▶ 계속을 누르면 이어져요!';
        else if (B.peekOn) sub.textContent = B.banner || '👀 카드를 외우는 시간!';
        else if (B.banner) sub.textContent = B.banner;
        else sub.textContent = '카드를 두 장 뒤집어 짝을 맞춰요! 짝 성공 = +1점 + 한 번 더!';
      } else {
        sub.textContent = '✨ 짝 성공! ' + p.name + ' 한 번 더!';
      }
    } else if (B.phase === 'winner') {
      who.textContent = '🏆 ' + (B.winnerLabel || '게임 끝!');
      sub.textContent = '모두 짝을 찾았어요! 다시 하기 또는 로비로!';
    }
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
        '<span class="bp-sub">' + esc(c.name) + (p.id === B.activeId && B.phase === 'playing' ? ' · 🎯 차례' : '') +
        (p.connected === false ? ' · 📴 연결 끊김' : '') + '</span></span>' +
        (td ? '<span class="team-badge" style="--team-bg:' + td.bg + '">' + td.emoji + ' ' + td.name + '</span>' : '') +
        '<button type="button" class="bp-x" data-kick="' + esc(p.id) + '" aria-label="' + esc(p.name) + ' 빼기" title="게임에서 빼기">✕</button>';
      list.appendChild(el);
    });
    var xs = list.querySelectorAll('[data-kick]');
    for (var i = 0; i < xs.length; i++) {
      xs[i].addEventListener('click', function () { askKick(this.dataset.kick); });
    }
  }

  function renderLiveBar() {
    var bar = $('#liveBar');
    if (!bar) return;
    if (B.phase === 'lobby' || !B.players.length) { bar.hidden = true; bar.innerHTML = ''; return; }
    bar.hidden = false;
    bar.innerHTML = '';
    B.players.forEach(function (p) {
      var el = document.createElement('span');
      el.className = 'b-live-chip';
      var td = p.team >= 0 ? CORE.teamDef(p.team) : null;
      el.innerHTML = (td ? td.emoji + ' ' : '') + esc(p.name) +
        (p.connected === false ? ' 📴' : '') +
        '<button type="button" class="bx" data-kick="' + esc(p.id) + '" aria-label="' + esc(p.name) + ' 빼기">✕</button>';
      bar.appendChild(el);
    });
    var xs = bar.querySelectorAll('[data-kick]');
    for (var i = 0; i < xs.length; i++) {
      xs[i].addEventListener('click', function () { askKick(this.dataset.kick); });
    }
  }

  /* 오른쪽 실시간 등수판 — 점수가 높은 순(1등) 세로 순위 리스트 (#98802) */
  function updateScoreUI() {
    var bar = $('#scoreBar');
    if (!bar) return;
    bar.innerHTML = '';
    if (!B.players.length) {
      var empty = document.createElement('div');
      empty.className = 'b-rank-empty';
      empty.textContent = '학생을 기다리는 중...';
      bar.appendChild(empty);
      return;
    }
    var active = B.activeId ? findPlayer(B.activeId) : null;
    if (B.teamCount) {
      var ts = CORE.teamScores(B.players, B.teamCount);
      ts.sort(function (a, b) { return b.score - a.score || a.team - b.team; });
      ts.forEach(function (t, i) {
        var td = CORE.teamDef(t.team);
        if (!td) return;
        var mem = B.players.filter(function (p) { return p.team === t.team; });
        var row = document.createElement('div');
        row.className = 'b-rank-row team' + (i === 0 && t.score > 0 ? ' lead' : '') + (active && active.team === t.team ? ' active-team' : '');
        row.style.setProperty('--team-bg', td.bg);
        row.title = mem.map(function (p) { return p.name; }).join(', ') || '팀원 없음';
        row.innerHTML = '<span class="rk">' + (i + 1) + '</span>' +
          '<span class="rk-dot" style="background:' + td.color + '"></span>' +
          '<span class="rk-name"><b>' + td.emoji + ' ' + td.name + '</b><small>' + esc(mem.map(function (p) { return p.name; }).join(', ') || '팀원 없음') + '</small></span>' +
          '<span class="rk-score"><b>' + t.score + '</b>점</span>';
        bar.appendChild(row);
      });
      return;
    }
    B.players.slice().sort(function (a, b) { return (b.score || 0) - (a.score || 0) || String(a.name).localeCompare(String(b.name)); })
      .forEach(function (p, i) {
        var c = connyById(p.conny);
        var td = p.team >= 0 ? CORE.teamDef(p.team) : null;
        var row = document.createElement('div');
        row.className = 'b-rank-row' + (i === 0 && p.score > 0 ? ' lead' : '') +
          (p.id === B.activeId && B.phase === 'playing' ? ' active' : '') +
          (p.connected === false ? ' offline' : '');
        if (td) row.style.borderColor = td.color;
        row.innerHTML = '<span class="rk">' + (i + 1) + '</span>' +
          '<img class="rk-av" src="' + connyImg(c.id) + '" alt="">' +
          '<span class="rk-name">' + esc(p.name) + (p.id === B.activeId && B.phase === 'playing' ? ' 🎯' : '') + '</span>' +
          '<span class="rk-score"><b>' + (p.score || 0) + '</b>점</span>';
        bar.appendChild(row);
      });
  }

  function showCheer(p, item) {
    var el = $('#cheerBanner');
    if (!el || !p) return;
    var c = connyById(p.conny);
    var td = p.team >= 0 ? CORE.teamDef(p.team) : null;
    el.style.setProperty('--cbg', c.bg);
    el.innerHTML = '<img src="' + connyImg(c.id) + '" alt="">' +
      '<span class="cb-main">🎉 ' + esc(p.name) + ' 짝 성공! <b style="font-family:var(--f-en)">+1</b>' +
      (td ? ' <span style="font-size:.7em;color:' + td.color + '">' + td.emoji + ' ' + td.name + '</span>' : '') +
      '<span class="cb-sub">' + (item ? ('"' + esc(item.text) + '"' + (item.meaning ? ' · ' + esc(item.meaning) : '')) : '') + ' · 한 번 더!</span></span>';
    el.hidden = false;
    el.style.animation = 'none'; void el.offsetWidth; el.style.animation = '';
    clearTimeout(B.cheerTimer);
    B.cheerTimer = setTimeout(function () { el.hidden = true; }, 1700);
  }
  function hideCheer() {
    var el = $('#cheerBanner');
    if (el) el.hidden = true;
    clearTimeout(B.cheerTimer);
  }

  function renderLobbyExtras() {
    $('#roomCode').textContent = B.room;
    renderQR();
  }

  function renderAll(skipBoard) {
    var inLobby = B.phase === 'lobby';
    $('#lobbyView').hidden = !inLobby;
    $('#gameView').hidden = inLobby;
    syncBgm();
    if (inLobby) renderLobbyExtras();
    syncSettingsUI();
    renderRoster();
    if (!inLobby) {
      if (!skipBoard) renderBoard();
      updateBoard();
      updateTurnUI();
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
    var COLORS = ['#E5484D', '#FFC93C', '#18B49A', '#3E6BFF', '#FF6FA5', '#FF8A2B', '#8A5CF6', '#FFF7E3'];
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
  function burstAtCard(el, n, power) {
    if (!el) return;
    var r = el.getBoundingClientRect();
    confetti.burst(r.left + r.width / 2, r.top + r.height * 0.45, n || 30, power || 1);
  }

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
    try { SFX.bgmPause(false); } catch (e) { }   // 로비에서도 BGM 재생 — 끊김 없이 계속 (#98763)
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
    fillPairsSelect();
    fillDiffSelect();
    fillTeamSelect();
    syncUrl();

    // 설정 변경 (로비에서만)
    $('#selDeck').addEventListener('change', function () {
      B.deckId = this.value; saveSettings(); syncUrl(); syncSettingsUI(); B.qrKey = ''; broadcastState();
      var d = getDeck(B.deckId);
      if (d.items.length < B.pairsSel) toast('📌 ' + d.label + '은(는) ' + d.items.length + '장 → ' + d.items.length + '쌍으로 자동 조정!', 2200);
    });
    $('#selPairs').addEventListener('change', function () { B.pairsSel = +this.value; saveSettings(); syncUrl(); syncSettingsUI(); B.qrKey = ''; broadcastState(); });
    $('#selDiff').addEventListener('change', function () { B.diff = this.value; saveSettings(); syncUrl(); syncSettingsUI(); B.qrKey = ''; broadcastState(); });
    $('#selTeam').addEventListener('change', function () {
      B.teamCount = +this.value;
      if (B.teamCount) rebalanceTeams(); else B.players.forEach(function (p) { p.team = -1; });
      saveSettings(); syncUrl(); syncSettingsUI(); B.qrKey = ''; broadcastState(); renderAll();
      toast(B.teamCount ? ('⚔️ 팀전 ' + B.teamCount + '팀! 학생들이 자동으로 팀에 배정됐어요') : '👤 개인전으로 바꿨어요', 1900);
    });
    var mbtns = document.querySelectorAll('.b-mode-btn');
    for (var i = 0; i < mbtns.length; i++) {
      mbtns[i].addEventListener('click', function () {
        if (B.phase !== 'lobby') return;
        B.turnMode = this.dataset.mode === 'seq' ? 'seq' : 'random';
        saveSettings(); syncUrl(); syncSettingsUI(); broadcastState();
      });
    }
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
    $('#skipBtn').addEventListener('click', function () {
      if (B.phase !== 'playing' || B.busy || B.peekOn || B.paused) return;
      SFX.pop();
      hideCheer();
      B.banner = '';
      advanceTurn();
      updateTurnUI(); updateScoreUI(); broadcastState(); renderLiveBar();
    });
    var pvSkipBtn = $('#pvSkip');
    if (pvSkipBtn) pvSkipBtn.addEventListener('click', skipPreview);
    $('#pauseBtn').addEventListener('click', function () {
      if (B.phase === 'lobby' || B.phase === 'preview') return;
      B.paused = !B.paused;
      SFX.pop();
      if (B.paused) { B.banner = ''; hideCheer(); if (B.activeTimers.tick) clearInterval(B.activeTimers.tick); }
      syncBgm();
      updateTurnUI(); syncSettingsUI(); broadcastState();
      toast(B.paused ? '⏸ 게임을 잠깐 멈췄어요' : '▶ 다시 이어서!', 1300);
    });
    $('#newRoomBtn').addEventListener('click', function () {
      if (B.phase !== 'lobby') { toast('게임 중에는 새 방을 만들 수 없어요. 로비로 돌아온 뒤 눌러 주세요!', 2000); return; }
      // ① 학생들 폰에 room_closed 먼저 알림 → ② 잠시 뒤 새 방 코드로 연결
      closeRoomBroadcast('newroom');
      clearRoundTimers(); hidePreviewBadge(); B.previewLeft = 0; hideCheer(); closeKickConfirm();
      $('#winnerModal').hidden = true;
      B.players = []; B.rosterSeen = {}; B.teamAssign = {};
      B.activeId = null; B.winnerId = null; B.winnerLabel = ''; B.rank = null; B.lastEvent = null;
      B.phase = 'lobby'; B.cards = []; B.gridBuilt = -1;
      B.firstIdx = -1; B.secondIdx = -1; B.busy = false; B.peekOn = false; B.paused = false; B.banner = '';
      B.matchedPairs = 0; B.moves = 0;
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
    window.addEventListener('pointerdown', function once() {
      try { SFX.warm(); } catch (e) { }
      window.removeEventListener('pointerdown', once);
    });
    window.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { closeKickConfirm(); }
    });

    // ← 뒤로가기 / 선생님 설정 · 플레이그라운드로 나가기: 학생 폰 전부 room_closed 로 정리
    var tLink = $('#tLink');
    if (tLink) tLink.addEventListener('click', function (e) {
      e.preventDefault();
      closeRoomBroadcast('closed');
      var href = tLink.getAttribute('href');
      setTimeout(function () { location.href = href; }, 160);
    });
    var hallLink = document.querySelector('.b-top a[href*="hall"]');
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

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
  window.__board = B;   // QC·디버그용 (보드 상태 읽기 전용)
})();
