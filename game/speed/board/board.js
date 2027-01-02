/* ==========================================================================
   채움 게임관 · 스피드 단어 만들기 — 실시간 칠판 보드 (HOST)
   · 학생 폰(/game/speed/?room=XXXX) = 알파벳 카드 컨트롤러
   · 라운드 시작 → 단어 발음 재생(TTS) → 학생들이 카드 탭 + [제출!]
   · 가장 먼저 정답을 제출한 학생 +1점 (선착순 1등!) → 다음 단어로 자동 진행
   · 시간 초과 / 선생님 [다음 단어] 때도 다음 라운드로
   · N라운드(10/15/20) 끝 → 개인 우승 / 팀 우승(TEAM WIN!) 발표
   전송 계층: ../realtime.js (BroadcastChannel + PeerJS · chaeum-speed- 방)
   ========================================================================== */
(function () {
  'use strict';

  var DATA = window.CHAEUM_SPEED_DATA;
  var CFG = window.CHAEUM_SPEED;
  var CORE = window.ChaeumSpeedCore;
  var SFX = window.ChaeumSfx;
  var RT = window.ChaeumRealtime;
  var PHON = window.ChaeumPhonics;   /* 🐣 파닉스 청크 모드 공용 도우미 */

  var $ = function (s, r) { return (r || document).querySelector(s); };
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }
  function connyById(id) { return CFG.connies.filter(function (c) { return c.id === id; })[0] || CFG.connies[0]; }
  function connyImg(id) { return '../' + connyById(id).img; }   // board/ 하위 경로 보정

  var params = new URLSearchParams(location.search);
  var LS_KEY = 'chaeum_speed_board_v1';
  var BGM_LS = 'chaeum_speed_bgm';
  var BGM_TRACK_LS = 'chaeum_speed_bgm_track';
  var MAX_PLAYERS = CFG.maxPlayers || 16;
  var WIN_HOLD = 1500, TIMEOUT_HOLD = 1500;   /* 정답·시간 초과 공개 → 다음 단어 1.5초 (#98763 · 8게임 표준) */

  /* ---------- state -------------------------------------------------------- */
  var B = {
    room: '', deckId: 'sd1_u1', roundsSel: 10, timeSel: 15, teamCount: 0,
    phonics: false,                        // 🐣 파닉스 청크 모드 (타이핑 0% · 소리 덩어리 큰 버튼)
    phase: 'lobby',                        // lobby | playing | winner
    players: [],                           // {id, name, conny, score, team, connected}
    totalRounds: 10, roundIndex: 0, roundState: 'idle',   // idle | active | reveal | done
    queue: [], round: null, reveal: null, roundWinner: null,
    timeLeft: 0, deadline: 0, paused: false, pausedLeft: 0,
    winnerId: null, winnerLabel: '', rank: null,
    rt: null, qrKey: '', rosterSeen: {}, goneTimers: {}, teamAssign: {},
    kickTarget: null, toastTimer: null, cheerTimer: null,
    tickId: null, nextTimer: null, bannerTimer: null, lastTickSec: -1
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

  /* ======================================================================
     🔊 TTS — 칠판 스피커로 단어 발음
     ====================================================================== */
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
  function speak(text) {
    try {
      if (!window.speechSynthesis || !text) return;
      window.speechSynthesis.cancel();
      var u = new window.SpeechSynthesisUtterance(String(text));
      u.lang = 'en-US'; u.rate = 0.84; u.pitch = 1.04;
      if (ttsVoice) u.voice = ttsVoice;
      try { if (SFX && SFX.bgmDuck) SFX.bgmDuck(true); } catch (e) { }
      u.onend = function () { try { if (SFX && SFX.bgmDuck) SFX.bgmDuck(false); } catch (e) { } };
      u.onerror = function () { try { if (SFX && SFX.bgmDuck) SFX.bgmDuck(false); } catch (e) { } };
      window.speechSynthesis.speak(u);
    } catch (e) { }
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
    else B.deckId = CFG.defaults.deckId;

    var pRounds = +(params.get('rounds') || 0);
    if (CFG.rounds.some(function (r) { return r.v === pRounds; })) B.roundsSel = pRounds;
    else if (CFG.rounds.some(function (r) { return r.v === ls.roundsSel; })) B.roundsSel = ls.roundsSel;
    else B.roundsSel = CFG.defaults.rounds;

    var pTime = +(params.get('time') || 0);
    if (CFG.times.some(function (t) { return t.v === pTime; })) B.timeSel = pTime;
    else if (CFG.times.some(function (t) { return t.v === ls.timeSel; })) B.timeSel = ls.timeSel;
    else B.timeSel = CFG.defaults.time;

    var pTeam = params.get('team');
    if (pTeam != null && ['0', '2', '3', '4'].indexOf(String(pTeam)) >= 0) B.teamCount = +pTeam;
    else if ([0, 2, 3, 4].indexOf(ls.teamCount) >= 0) B.teamCount = ls.teamCount;
    else B.teamCount = CFG.defaults.teamCount;

    /* 🐣 파닉스 청크 모드 — URL(?phonics=1/0) → 저장값 → 기본 OFF */
    var pPh = params.get('phonics');
    if (pPh != null) B.phonics = (pPh === '1' || pPh === 'true');
    else if (ls.phonics != null) B.phonics = !!ls.phonics;
    else B.phonics = false;
  }
  function saveSettings() {
    try {
      localStorage.setItem(LS_KEY, JSON.stringify({
        deckId: B.deckId, roundsSel: B.roundsSel, timeSel: B.timeSel, teamCount: B.teamCount, phonics: !!B.phonics
      }));
    } catch (e) { }
  }
  function syncUrl() {
    var q = '?room=' + encodeURIComponent(B.room) +
      '&deck=' + encodeURIComponent(B.deckId) +
      '&rounds=' + B.roundsSel +
      '&time=' + B.timeSel +
      '&team=' + B.teamCount +
      '&phonics=' + (B.phonics ? '1' : '0');
    try { history.replaceState(null, '', location.pathname + q); } catch (e) { }
  }
  function joinUrl() {
    var base = new URL('../', location.href).href;
    return base + '?room=' + encodeURIComponent(B.room) +
      '&deck=' + encodeURIComponent(B.deckId) +
      '&rounds=' + B.roundsSel +
      '&time=' + B.timeSel +
      '&team=' + B.teamCount +
      '&phonics=' + (B.phonics ? '1' : '0');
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
  function fillRoundsSelect() {
    var sel = $('#selRounds'); sel.innerHTML = '';
    CFG.rounds.forEach(function (r) {
      var o = document.createElement('option');
      o.value = String(r.v); o.textContent = r.label + ' (' + r.sub + ')';
      sel.appendChild(o);
    });
    sel.value = String(B.roundsSel);
  }
  function fillTimeSelect() {
    var sel = $('#selTime'); sel.innerHTML = '';
    CFG.times.forEach(function (t) {
      var o = document.createElement('option');
      o.value = String(t.v); o.textContent = t.label + ' (' + t.sub + ')';
      sel.appendChild(o);
    });
    sel.value = String(B.timeSel);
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
    $('#selRounds').disabled = !editable;
    $('#selTime').disabled = !editable;
    $('#selTeam').disabled = !editable;
    var pt = $('#phonicsToggle');
    if (pt) {
      pt.disabled = !editable;
      pt.classList.toggle('on', !!B.phonics);
      pt.setAttribute('aria-pressed', B.phonics ? 'true' : 'false');
    }
    var pbBadge = $('#bPhonicsBadge');
    if (pbBadge) pbBadge.hidden = !B.phonics;
    $('#skipBtn').disabled = !(B.phase === 'playing' && !B.paused);
    $('#toLobbyBtn').disabled = B.phase === 'lobby';
    var pb = $('#pauseBtn');
    if (pb) {
      pb.textContent = B.paused ? '▶ 계속' : '⏸ 정지';
      pb.classList.toggle('on', !!B.paused);
      pb.disabled = !(B.phase === 'playing' && (B.roundState === 'active' || B.paused));
    }
    var deck = getDeck(B.deckId);
    var note = '🎴 ' + deck.short + ' · ' + B.roundsSel + '문제 · ' + B.timeSel + '초 · ' +
      (B.teamCount ? '⚔️ ' + B.teamCount + '팀전' : '👤 개인전') +
      (B.phonics ? ' · 🐣 파닉스 청크(소리 덩어리 톡톡!)' : ' · 알파벳 1글자 3×3') + ' · 선착순 1등 = +1점!';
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
    if (sh) sh.textContent = B.players.length
      ? ('🎟 ' + B.players.length + '명 준비 완료! 게임을 시작해요!')
      : '학생 폰에서 QR을 찍어 들어오세요!';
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
      case 'submit': handleSubmit(msg.playerId, msg.text); break;
      case 'bye': handleBye(msg.playerId); break;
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
  /* 🎵 BGM 규칙: 게임 진행 중(playing)에만 재생 — 로비·일시정지·우승 화면에서는 자동 음소거 */
  function syncBgm() {
    /* BGM 은 페이지를 연 뒤부터 끊기지 않는다 — 정답 공개·다음 단어·일시정지·우승 화면에서도 계속 재생 (#98750 · #98763).
       (예전에는 playing 이 아니거나 일시정지일 때 pause() 해서 음악이 끊겼음) */
    try { if (SFX && SFX.bgmPause) SFX.bgmPause(false); } catch (e) { }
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
        rounds: B.roundsSel, time: B.timeSel, phonics: !!B.phonics
      },
      totalRounds: B.totalRounds, roundIndex: B.roundIndex, roundState: B.roundState,
      timeLeft: B.timeLeft,
      teamCount: B.teamCount,
      players: B.players.map(function (p) {
        return { id: p.id, name: p.name, conny: p.conny, score: p.score, team: p.team, connected: p.connected };
      }),
      teams: B.teamCount ? CORE.teamScores(B.players, B.teamCount) : null,
      round: (B.phase === 'playing' && B.round) ? {
        slots: B.round.slots, pool: B.round.pool, say: B.round.say,
        phonics: !!B.round.phonics, chunks: B.round.chunks || null
      } : null,
      roundWinner: B.roundWinner,
      reveal: B.reveal,
      winnerId: B.winnerId, winnerLabel: B.winnerLabel, rank: B.rank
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
      if (conny && p.conny !== conny && !connyTaken(conny, pid)) p.conny = conny;
      sendWelcome(p, { rejoined: true, resync: !!msg.resync });
      broadcastState(); renderAll();
      return;
    }
    // 같은 이름으로 다시 입장 → 기존 자리(점수·팀)를 그대로 이어받아요
    var same = findPlayerByName(name, pid);
    if (same) {
      var oldId = same.id;
      clearGoneTimer(oldId);
      rebindPlayerId(oldId, pid);
      same.name = name; same.connected = true;
      try { B.rt.send({ type: 'replaced', _to: oldId }); } catch (e) { }
      SFX.blip();
      sendWelcome(same, { rejoined: true, resync: !!msg.resync });
      broadcastState(); renderAll();
      toast('🔄 ' + same.name + '님이 다시 들어왔어요! ' + same.score + '점 그대로 이어서 해요!', 2300);
      return;
    }
    if (B.players.length >= MAX_PLAYERS) {
      try { B.rt.send({ type: 'full', _to: pid }); } catch (e) { }
      return;
    }
    if (!conny) { try { B.rt.send({ type: 'full', _to: pid }); } catch (e) { } return; }
    var team = -1;
    if (B.teamCount) team = (B.phase === 'lobby') ? 0 : CORE.leastFilledTeam(B.players, B.teamCount);
    p = { id: pid, name: name, conny: conny, score: 0, team: team, connected: true };
    B.players.push(p);
    if (B.teamCount && B.phase === 'lobby') rebalanceTeams();
    B.rosterSeen[pid] = true;
    SFX.blip();
    sendWelcome(p, {});
    broadcastState(); renderAll();
    toast('🎟 ' + p.name + '님 입장!' + (p.team >= 0 ? ' → ' + CORE.teamLabel(p.team) : ''), 1600);
  }
  function rebindPlayerId(oldId, newId) {
    if (!oldId || !newId || oldId === newId) return null;
    var p = findPlayer(oldId);
    if (!p) return null;
    p.id = newId;
    if (B.winnerId === oldId) B.winnerId = newId;
    if (B.roundWinner && B.roundWinner.id === oldId) B.roundWinner.id = newId;
    if (B.rank) {
      B.rank.forEach(function (r) { if (r.id === oldId) r.id = newId; });
    }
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
    broadcastState(); renderAll();
    toast('🚪 ' + p.name + '님이 나갔어요 — 같은 이름으로 다시 들어오면 ' + wasScore + '점 그대로 이어가요!', 2500);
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
    try { B.rt.send({ type: 'kicked', _to: pid }); } catch (e) { }

    if (!B.players.length) {
      clearRoundTimers(); hideCheer();
      $('#winnerModal').hidden = true;
      B.phase = 'lobby'; B.round = null; B.reveal = null; B.roundWinner = null;
      B.roundIndex = 0; B.roundState = 'idle'; B.paused = false;
      B.winnerId = null; B.winnerLabel = ''; B.rank = null;
      broadcastState(); renderAll();
      toast('학생이 모두 나가서 로비로 돌아왔어요. 방 코드는 그대로예요!', 2400);
      return;
    }
    if (B.phase === 'lobby' && B.teamCount) rebalanceTeams();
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
    clearTimeout(B.bannerTimer); B.bannerTimer = null;
  }
  function startGame() {
    if (B.phase !== 'lobby' || !B.players.length) return;
    closeKickConfirm();
    $('#winnerModal').hidden = true;
    hideCheer();
    var deck = getDeck(B.deckId);
    B.queue = CORE.buildQueue(deck.items, B.roundsSel);
    B.totalRounds = B.roundsSel;
    B.roundIndex = 0;
    B.roundState = 'idle';
    B.round = null; B.reveal = null; B.roundWinner = null;
    B.winnerId = null; B.winnerLabel = ''; B.rank = null;
    B.paused = false; B.pausedLeft = 0;
    B.players.forEach(function (p) { p.score = 0; });
    B.phase = 'playing';
    try { SFX.warm(); } catch (e) { }
    try { applyBgmForStart(); } catch (e) { }   // 🔀 랜덤이면 게임 시작마다 새 곡부터!
    syncUrl(); saveSettings();
    startRound();
  }
  function startRound() {
    if (B.phase !== 'playing') return;
    if (!B.queue.length) {
      var deck = getDeck(B.deckId);
      B.queue = CORE.buildQueue(deck.items, B.totalRounds);
    }
    if (B.roundIndex >= B.totalRounds) { finishGame(); return; }
    clearRoundTimers();
    hideCheer();
    B.roundIndex++;
    var item = B.queue[B.roundIndex - 1];
    var ph = !!B.phonics && !!PHON;
    var chunks = ph ? PHON.splitChunks(item.w) : null;
    if (ph && (!chunks || chunks.length < 2)) { ph = false; chunks = null; }   /* 짧은 단어 예외 안전 */
    B.round = {
      word: item.w, say: item.say || item.w, m: item.m || '', grp: item.grp || '', ipa: item.ipa || '',
      phonics: ph, chunks: chunks,
      pool: ph ? PHON.makeChunkTiles(item.w, 2) : CORE.buildPool(item.w),
      slots: ph ? chunks.length : item.w.length
    };
    B.reveal = null; B.roundWinner = null;
    B.roundState = 'active';
    B.paused = false;
    B.timeLeft = B.timeSel;
    B.deadline = Date.now() + B.timeSel * 1000;
    B.lastTickSec = -1;
    beginTimer();
    renderAll(); broadcastState();
    try { SFX.peek(); } catch (e) { }
    speak(B.round.say);
  }
  function beginTimer() {
    clearInterval(B.tickId);
    B.tickId = setInterval(function () {
      if (B.phase !== 'playing' || B.roundState !== 'active' || B.paused) return;
      var now = Date.now();
      var left = Math.max(0, Math.ceil((B.deadline - now) / 1000));
      if (left !== B.timeLeft) {
        B.timeLeft = left;
        if (left <= 3 && left > 0 && left !== B.lastTickSec) { B.lastTickSec = left; try { SFX.tick(); } catch (e) { } }
        updateStageLive();
        broadcastState();
      }
      if (now >= B.deadline) onTimeout();
    }, 200);
  }
  function updateStageLive() {
    $('#bTimer').innerHTML = '<b>' + Math.max(0, B.timeLeft) + '</b>초';
    $('#bTimer').classList.toggle('low', B.timeLeft <= 5);
    var pct = Math.max(0, Math.min(100, (B.timeLeft / Math.max(1, B.timeSel)) * 100));
    $('#bTimeFill').style.width = pct + '%';
    $('#bTimeBar').classList.toggle('low', B.timeLeft <= 5);
  }

  function handleSubmit(pid, text) {
    if (B.phase !== 'playing' || B.paused || B.roundState !== 'active' || !B.round) return;
    var p = findPlayer(pid);
    if (!p || p.connected === false) return;
    var guess = String(text == null ? '' : text).trim().toLowerCase().slice(0, 20);
    if (!guess) return;
    if (guess === String(B.round.word).toLowerCase()) {
      winRound(p);
    } else {
      try { B.rt.send({ type: 'wrong', _to: pid }); } catch (e) { }
    }
  }

  function winRound(p) {
    if (B.roundState !== 'active') return;
    clearInterval(B.tickId); B.tickId = null;
    B.roundState = 'reveal';
    p.score += 1;
    B.roundWinner = { id: p.id, name: p.name, conny: p.conny, team: p.team, score: p.score };
    B.reveal = { word: B.round.word, meaning: B.round.m, grp: B.round.grp, ipa: B.round.ipa };
    try { SFX.correct(); SFX.cheer(); } catch (e) { }
    try { confetti.burst(window.innerWidth / 2, window.innerHeight * 0.35, 70, 1.25); } catch (e) { }
    showCheer(p, B.round.word, B.round.m);
    renderAll(); broadcastState();
    clearTimeout(B.nextTimer);
    B.nextTimer = setTimeout(function () {
      if (B.phase === 'playing' && B.roundState === 'reveal') startRound();
    }, WIN_HOLD);
  }

  function onTimeout() {
    if (B.roundState !== 'active' || !B.round) return;
    clearInterval(B.tickId); B.tickId = null;
    B.roundState = 'reveal';
    B.roundWinner = null;
    B.timeLeft = 0;
    B.reveal = { word: B.round.word, meaning: B.round.m, grp: B.round.grp, ipa: B.round.ipa };
    try { SFX.flipBack(); } catch (e) { }
    showTimeoutBanner(B.round.word, B.round.m);
    renderAll(); broadcastState();
    clearTimeout(B.nextTimer);
    B.nextTimer = setTimeout(function () {
      if (B.phase === 'playing' && B.roundState === 'reveal') startRound();
    }, TIMEOUT_HOLD);
  }

  function nextWord() {
    if (B.phase !== 'playing' || B.paused) return;
    if (B.roundState !== 'active' && B.roundState !== 'reveal') return;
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
    }
    try { SFX.pop(); } catch (e) { }
    syncBgm();
    renderAll(); broadcastState();
    toast(B.paused ? '⏸ 게임을 잠깐 멈췄어요' : '▶ 다시 이어서!', 1300);
  }

  function computeRank() {
    var out = { rank: [], winnerLabel: '', title: '', kicker: '', win: null, topScore: 0 };
    if (B.teamCount) {
      var ts = CORE.teamScores(B.players, B.teamCount).slice().sort(function (x, y) { return y.score - x.score; });
      var top = ts.length ? ts[0].score : 0;
      var winners = ts.filter(function (t) { return t.score === top; });
      out.winnerLabel = winners.map(function (t) { return CORE.teamLabel(t.team); }).join(' · ') + ' 우승!';
      out.title = 'TEAM WIN!';
      out.kicker = '⚔️ TEAM WIN ⚔️';
      out.topScore = top;
      out.win = null;
      out.rank = ts.map(function (t) {
        var mem = B.players.filter(function (p) { return p.team === t.team; });
        return { team: t.team, score: t.score, members: mem.map(function (p) { return p.name; }) };
      });
    } else {
      var sorted = B.players.slice().sort(function (x, y) { return y.score - x.score; });
      var topS = sorted.length ? sorted[0].score : 0;
      var ws = sorted.filter(function (p) { return p.score === topS; });
      out.winnerLabel = ws.map(function (p) { return p.name; }).join(' · ') + ' 우승!';
      out.title = '🏆 우승!';
      out.kicker = '✨ GAME OVER ✨';
      out.topScore = topS;
      out.win = sorted[0] || null;
      out.rank = sorted.map(function (p) {
        return { id: p.id, name: p.name, conny: p.conny, score: p.score, team: -1 };
      });
    }
    return out;
  }

  function updateWinnerModal() {
    var info = computeRank();
    B.winnerId = info.win ? info.win.id : null;
    B.winnerLabel = info.winnerLabel;
    B.rank = info.rank;
    $('#winKicker').textContent = info.kicker;
    $('#winTitle').textContent = info.title;
    $('#winName').textContent = info.winnerLabel;
    var avWrap = $('#winAvatarWrap');
    if (B.teamCount || !info.win) {
      avWrap.hidden = true;
    } else {
      var wc = connyById(info.win.conny);
      avWrap.hidden = false;
      avWrap.style.setProperty('--cbg', wc.bg);
      $('#winImg').src = connyImg(wc.id); $('#winImg').alt = wc.name;
    }
    $('#winStats').textContent = B.totalRounds + '문제 완주 · 최고 ' + info.topScore + '점 · ' + B.players.length + '명 참가';
    var ol = $('#rankList'); ol.innerHTML = '';
    if (B.teamCount) {
      B.rank.forEach(function (r, i) {
        var td = CORE.teamDef(r.team);
        var li = document.createElement('li');
        if (i === 0) li.className = 'first';
        li.innerHTML = '<span class="rk-pos">' + (i + 1) + '</span>' +
          '<span class="rk-dot" style="background:' + td.color + '"></span>' +
          '<span class="rk-name">' + td.name + ' · ' + esc((r.members || []).join(', ') || '-') + '</span>' +
          '<span class="rk-score">' + r.score + '점</span>';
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
          '<span class="rk-score">' + r.score + '점</span>';
        ol.appendChild(li);
      });
    }
    $('#winnerModal').hidden = false;
  }

  function finishGame() {
    if (B.phase === 'winner') return;
    clearRoundTimers();
    B.phase = 'winner';
    B.roundState = 'done';
    B.roundWinner = null; B.reveal = null;
    B.paused = false;
    hideCheer();
    updateWinnerModal();
    try { SFX.win(); SFX.cheer(); } catch (e) { }
    try { confetti.rain(130); } catch (e) { }
    renderAll(); broadcastState();
  }

  function onAgain() {
    if (B.phase !== 'winner') return;
    $('#winnerModal').hidden = true;
    var deck = getDeck(B.deckId);
    B.queue = CORE.buildQueue(deck.items, B.roundsSel);
    B.totalRounds = B.roundsSel;
    B.roundIndex = 0; B.roundState = 'idle';
    B.round = null; B.reveal = null; B.roundWinner = null;
    B.winnerId = null; B.winnerLabel = ''; B.rank = null;
    B.paused = false; B.pausedLeft = 0;
    B.players.forEach(function (p) { p.score = 0; });
    B.phase = 'playing';
    try { SFX.blip(); } catch (e) { }
    try { applyBgmForStart(); } catch (e) { }   // 🔀 랜덤이면 다시 하기에서도 새 곡!
    startRound();
  }

  function toLobby() {
    if (B.phase === 'lobby') return;
    clearRoundTimers();
    hideCheer();
    $('#winnerModal').hidden = true;
    closeKickConfirm();
    B.phase = 'lobby';
    B.round = null; B.reveal = null; B.roundWinner = null;
    B.roundIndex = 0; B.roundState = 'idle';
    B.winnerId = null; B.winnerLabel = ''; B.rank = null;
    B.paused = false; B.pausedLeft = 0; B.timeLeft = 0;
    B.players.forEach(function (p) { p.score = 0; p.connected = p.connected !== false; });
    if (B.teamCount) rebalanceTeams();
    renderAll(); broadcastState();
  }

  /* ======================================================================
     RENDER
     ====================================================================== */
  function renderStage() {
    var n = B.round ? B.round.slots : 0;
    var isPh = !!(B.round && B.round.phonics);
    $('#bRound').textContent = 'ROUND ' + B.roundIndex + ' / ' + B.totalRounds + (isPh ? ' · 🐣' : '');
    updateStageLive();
    var hint = $('#bStageHint'), foot = $('#bStageFoot'), slots = $('#bSlots');
    var st = B.roundState;
    slots.classList.toggle('phonics', isPh);
    slots.style.setProperty('--n', n || 1);
    if (st === 'reveal' && B.reveal) {
      var w = String(B.reveal.word || '').toLowerCase();
      var pieces = (isPh && B.round && B.round.chunks && B.round.chunks.length) ? B.round.chunks : w.split('');
      var cls = B.roundWinner ? 'slot ok' : 'slot filled';
      slots.innerHTML = pieces.map(function (ch) { return '<div class="' + cls + '">' + esc(ch) + '</div>'; }).join('');
      var line = B.reveal.meaning || [B.reveal.grp, B.reveal.ipa].filter(Boolean).join(' · ');
      if (B.roundWinner) {
        hint.innerHTML = '🏆 <b>' + esc(B.roundWinner.name) + '</b>님 선착순 정답! <b>+1점</b>';
        foot.innerHTML = '<b>' + esc(B.reveal.word) + '</b>' + (line ? ' · ' + esc(line) : '') + ' — 다음 단어를 준비해요…';
      } else {
        hint.innerHTML = '⏰ 시간 초과! <b>정답</b>을 확인해요!';
        foot.innerHTML = '<b>' + esc(B.reveal.word) + '</b>' + (line ? ' · ' + esc(line) : '') + ' — 다음 단어를 준비해요…';
      }
    } else {
      var dots = '';
      for (var i = 0; i < n; i++) dots += '<div class="slot empty">·</div>';
      slots.innerHTML = dots;
      hint.innerHTML = B.paused ? '⏸ 선생님이 잠깐 멈췄어요 — <b>▶ 계속</b>을 누르면 이어져요!'
        : (isPh ? '🐣 소리 덩어리를 순서대로 톡톡! <b>선착순 1등 +1점!</b>' : '🔊 단어를 듣고 알파벳을 모아요! <b>선착순 1등 +1점!</b>');
      foot.innerHTML = n ? ('총 <b>' + n + '</b>' + (isPh ? '조각' : '글자') + ' · ' + B.timeSel + '초 안에 가장 먼저 제출!') : '';
    }
    $('#bListenBtn').disabled = !(B.phase === 'playing' && B.round && B.roundState === 'active');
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
        '<span class="bp-sub">' + esc(c.name) + (p.score ? ' · ' + p.score + '점' : '') +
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

  /* 오른쪽 실시간 등수판 — 점수가 높은 순(1등) 세로 순위 리스트 (#98802) */
  function updateScoreUI() {
    var bar = $('#scoreBar');
    if (!bar) return;
    bar.innerHTML = '';
    var winnerId = B.roundWinner ? B.roundWinner.id : null;
    var winnerTeam = (B.roundWinner && B.roundWinner.team >= 0) ? B.roundWinner.team : -1;
    if (!B.players.length) {
      var empty = document.createElement('div');
      empty.className = 'b-rank-empty';
      empty.textContent = '학생을 기다리는 중...';
      bar.appendChild(empty);
      return;
    }
    if (B.teamCount) {
      var ts = CORE.teamScores(B.players, B.teamCount);
      ts.sort(function (a, b) { return b.score - a.score || a.team - b.team; });
      ts.forEach(function (t, i) {
        var td = CORE.teamDef(t.team);
        if (!td) return;
        var mem = B.players.filter(function (p) { return p.team === t.team; });
        var row = document.createElement('div');
        row.className = 'b-rank-row team' + (i === 0 && t.score > 0 ? ' lead' : '') + (t.team === winnerTeam ? ' won' : '');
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
        row.className = 'b-rank-row' + (i === 0 && p.score > 0 ? ' lead' : '') + (p.id === winnerId ? ' won' : '') + (p.connected === false ? ' offline' : '');
        if (td) row.style.borderColor = td.color;
        row.innerHTML = '<span class="rk">' + (i + 1) + '</span>' +
          '<img class="rk-av" src="' + connyImg(c.id) + '" alt="">' +
          '<span class="rk-name">' + esc(p.name) + '</span>' +
          '<span class="rk-score"><b>' + (p.score || 0) + '</b>점</span>';
        bar.appendChild(row);
      });
  }

  function showCheer(p, word, meaning) {
    var el = $('#cheerBanner');
    if (!el || !p) return;
    var c = connyById(p.conny);
    var td = p.team >= 0 ? CORE.teamDef(p.team) : null;
    el.classList.remove('timeout');
    el.style.setProperty('--cbg', c.bg);
    el.innerHTML = '<img src="' + connyImg(c.id) + '" alt="">' +
      '<span class="cb-main">🏆 ' + esc(p.name) + '님 선착순 정답! <b style="font-family:var(--f-en)">+1점</b>' +
      (td ? ' <span style="font-size:.7em;color:' + td.color + '">' + td.emoji + ' ' + td.name + '</span>' : '') +
      '<span class="cb-sub">"' + esc(word) + '"' + (meaning ? ' · ' + esc(meaning) : '') + '</span></span>';
    el.hidden = false;
    el.style.animation = 'none'; void el.offsetWidth; el.style.animation = '';
    clearTimeout(B.cheerTimer);
    B.cheerTimer = setTimeout(function () { el.hidden = true; }, WIN_HOLD + 200);
  }
  function showTimeoutBanner(word, meaning) {
    var el = $('#cheerBanner');
    if (!el) return;
    el.classList.add('timeout');
    el.innerHTML = '<span class="cb-main" style="padding:6px 14px 6px 22px">⏰ 시간 초과!' +
      '<span class="cb-sub">정답은 "' + esc(word) + '"' + (meaning ? ' · ' + esc(meaning) : '') + '</span></span>';
    el.hidden = false;
    el.style.animation = 'none'; void el.offsetWidth; el.style.animation = '';
    clearTimeout(B.cheerTimer);
    B.cheerTimer = setTimeout(function () { el.hidden = true; }, TIMEOUT_HOLD + 200);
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
    fillRoundsSelect();
    fillTimeSelect();
    fillTeamSelect();
    syncUrl();

    $('#selDeck').addEventListener('change', function () {
      B.deckId = this.value; saveSettings(); syncUrl(); syncSettingsUI(); B.qrKey = ''; broadcastState();
    });
    $('#selRounds').addEventListener('change', function () {
      B.roundsSel = +this.value; saveSettings(); syncUrl(); syncSettingsUI(); B.qrKey = ''; broadcastState();
    });
    $('#selTime').addEventListener('change', function () {
      B.timeSel = +this.value; saveSettings(); syncUrl(); syncSettingsUI(); B.qrKey = ''; broadcastState();
    });
    $('#selTeam').addEventListener('change', function () {
      B.teamCount = +this.value;
      if (B.teamCount) rebalanceTeams(); else B.players.forEach(function (p) { p.team = -1; });
      saveSettings(); syncUrl(); syncSettingsUI(); B.qrKey = ''; broadcastState(); renderAll();
      toast(B.teamCount ? ('⚔️ 팀전 ' + B.teamCount + '팀! 학생들이 자동으로 팀에 배정됐어요') : '👤 개인전으로 바꿨어요', 1900);
    });
    var phToggle = $('#phonicsToggle');
    if (phToggle) phToggle.addEventListener('click', function () {
      if (B.phase !== 'lobby') { toast('파닉스 모드는 로비에서만 바꿀 수 있어요!', 1800); return; }
      B.phonics = !B.phonics;
      saveSettings(); syncUrl(); syncSettingsUI(); B.qrKey = ''; broadcastState(); renderAll();
      try { SFX.warm(); SFX.pop(); } catch (e) { }
      toast(B.phonics
        ? '🐣 파닉스 청크 모드 ON — 학생 폰이 소리 덩어리 큰 버튼 4~6개로 바뀌어요!'
        : '🔤 일반 모드 — 알파벳 1글자 3×3 카드로 돌아왔어요!', 2300);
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
    $('#skipBtn').addEventListener('click', nextWord);
    $('#pauseBtn').addEventListener('click', togglePause);
    $('#bListenBtn').addEventListener('click', function () {
      if (!B.round || B.roundState !== 'active') return;
      speak(B.round.say);
      this.classList.remove('playing'); void this.offsetWidth; this.classList.add('playing');
    });
    $('#newRoomBtn').addEventListener('click', function () {
      if (B.phase !== 'lobby') { toast('게임 중에는 새 방을 만들 수 없어요. 로비로 돌아온 뒤 눌러 주세요!', 2000); return; }
      closeRoomBroadcast('newroom');
      clearRoundTimers(); hideCheer(); closeKickConfirm();
      $('#winnerModal').hidden = true;
      B.players = []; B.rosterSeen = {}; B.teamAssign = {};
      B.round = null; B.reveal = null; B.roundWinner = null; B.roundIndex = 0; B.roundState = 'idle';
      B.winnerId = null; B.winnerLabel = ''; B.rank = null; B.paused = false; B.timeLeft = 0;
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
