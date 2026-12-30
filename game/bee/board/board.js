/* ==========================================================================
   채움 게임관 3호 · Spelling Bee 5×5 서바이벌 — 실시간 칠판 보드 (HOST)
   /game/bee/board/?level=basic1&from=1&to=40&time=20&team=0&room=ABCD
   · 학생 폰(/game/bee/?room=XXXX)과 realtime.js(chaeum-bee- 네임스페이스)로 연결
   · 라운드마다 생존자 전원에게 같은 범위의 랜덤 단어 1개 + 같은 제한시간
   · 정답 O 생존 / 오답·시간 초과 X 탈락(즉시 회색) → 최후의 1인까지!
   · BGM 4트랙은 라운드 진행 중(!paused)에만 · room_closed 일괄 알림
   ========================================================================== */
(function () {
  'use strict';

  var DATA = window.CHAEUM_BEE_DATA;
  var CFG = window.CHAEUM_BEE;
  var CORE = window.ChaeumBeeCore;
  var SFX = window.ChaeumSfx;
  var RT = window.ChaeumRealtime;

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var esc = CORE.esc;
  var params = new URLSearchParams(location.search);
  var LS_KEY = 'chaeum_bee_board_v1';
  var BGM_LS = 'chaeum_bee_bgm';
  var BGM_TRACK_LS = 'chaeum_bee_bgm_track';
  var MAX = CFG.maxPlayers || 25;
  var COLS = CFG.cols || 5, ROWS = CFG.rows || 5;

  /* ---------------------------------------------------------------- state */
  var B = {
    room: '', levelId: 'basic1', from: 1, to: 40, timeSec: 20, teamCount: 0,
    phase: 'lobby',             // lobby | round | reveal | winner
    round: 0, pool: [],
    players: [],                // {id,name,slot,team,alive,connected,answered,result,hasWord,correctCount,eliminatedRound,seen,lastAnswer}
    current: {},                // pid -> { w, m, s }   (이번 라운드 개인 단어 — 비공개)
    roundEndsAt: 0, remainMs: 0, paused: false,
    winners: [], coWin: false, finale: false,
    rt: null, qrKey: '', goneTimers: {}, tickTimer: null, lastTickSec: -1,
    kickTarget: null, toastTimer: null, winnerTimer: null, cellMarks: {},
    bgmInit: false, applying: false
  };

  /* ---------------------------------------------------------------- helpers */
  function cfg() { return { levelId: B.levelId, from: B.from, to: B.to, time: B.timeSec, teamCount: B.teamCount }; }
  function findPlayer(id) {
    for (var i = 0; i < B.players.length; i++) if (B.players[i].id === id) return B.players[i];
    return null;
  }
  function nameKey(s) { return String(s || '').trim().replace(/\s+/g, ' ').toLowerCase(); }
  function findPlayerByName(name, exceptId) {
    var key = nameKey(name); if (!key) return null;
    for (var i = 0; i < B.players.length; i++) {
      if (B.players[i].id !== exceptId && nameKey(B.players[i].name) === key) return B.players[i];
    }
    return null;
  }
  function playerBySlot(slot) {
    for (var i = 0; i < B.players.length; i++) if (B.players[i].slot === slot) return B.players[i];
    return null;
  }
  function nextFreeSlot() {
    var used = {};
    B.players.forEach(function (p) { used[p.slot] = 1; });
    for (var s = 0; s < MAX; s++) if (!used[s]) return s;
    return -1;
  }
  function alivePlayers() { return B.players.filter(function (p) { return p.alive; }).sort(function (a, b) { return a.slot - b.slot; }); }
  function toast(msg, ms) {
    var t = $('#toast'); if (!t) return;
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

    var raw = {
      levelId: params.get('level') || ls.levelId || 'basic1',
      from: params.get('from') || ls.from || 1,
      to: params.get('to') || ls.to || 0,
      time: params.get('time') || ls.time || CFG.defaultTime || 20,
      teamCount: params.get('team') != null ? params.get('team') : (ls.teamCount != null ? ls.teamCount : 0)
    };
    if (!CORE.levelById(raw.levelId)) raw.levelId = 'basic1';
    if (!raw.to) raw.to = CORE.setCountOf(raw.levelId);
    var c = CORE.normalizeConfig(raw);
    B.levelId = c.levelId; B.from = c.from; B.to = c.to; B.timeSec = c.time; B.teamCount = c.teamCount;
    rebuildPool();
  }
  function saveSettings() {
    try {
      localStorage.setItem(LS_KEY, JSON.stringify({ levelId: B.levelId, from: B.from, to: B.to, time: B.timeSec, teamCount: B.teamCount }));
    } catch (e) { }
  }
  function rebuildPool() { B.pool = CORE.rangeWords(B.levelId, B.from, B.to); }
  function syncUrl() {
    var q = '?' + CORE.configQuery(cfg(), B.room);
    try { history.replaceState(null, '', location.pathname + q); } catch (e) { }
  }
  function joinUrl() {
    var base = new URL('../', location.href).href;   // /game/bee/
    return base + '?' + CORE.configQuery(cfg(), B.room);
  }
  function renderQR() {
    var url = joinUrl();
    if (B.qrKey !== url) {
      try { window.ChaeumQR.draw($('#qrCanvas'), url, { target: 432, quiet: 4, dark: '#2B2A26', light: '#FFFFFF' }); }
      catch (e) { console.error('QR error', e); }
      B.qrKey = url;
    }
    $('#joinUrlText').textContent = url;
    $('#joinUrlText').title = url;
    $('#roomCode').textContent = B.room;
  }

  /* select 채우기 */
  function fillLevelSelect() {
    var sel = $('#selLevel'); sel.innerHTML = '';
    CORE.levels().forEach(function (lv) {
      var o = document.createElement('option');
      o.value = lv.id;
      o.textContent = lv.name + ' · ' + lv.ko + ' (' + lv.count + '단어)';
      sel.appendChild(o);
    });
    sel.value = B.levelId;
  }
  function fillSetSelects() {
    var n = CORE.setCountOf(B.levelId);
    var from = $('#selFrom'), to = $('#selTo');
    from.innerHTML = ''; to.innerHTML = '';
    for (var i = 1; i <= n; i++) {
      var o1 = document.createElement('option'); o1.value = String(i); o1.textContent = 'Set ' + i;
      from.appendChild(o1);
      var o2 = document.createElement('option'); o2.value = String(i); o2.textContent = 'Set ' + i;
      to.appendChild(o2);
    }
    from.value = String(B.from);
    to.value = String(B.to);
  }
  function fillTimeSelect() {
    var sel = $('#selTime'); sel.innerHTML = '';
    CFG.times.forEach(function (t) {
      var o = document.createElement('option'); o.value = String(t.v);
      o.textContent = t.label + ' (' + t.sub + ')';
      sel.appendChild(o);
    });
    sel.value = String(B.timeSec);
  }
  function fillTeamSelect() {
    var sel = $('#selTeam'); sel.innerHTML = '';
    CFG.teamOptions.forEach(function (m) {
      var o = document.createElement('option'); o.value = String(m.v); o.textContent = m.label;
      sel.appendChild(o);
    });
    sel.value = String(B.teamCount);
  }

  /* ======================================================================
     REALTIME (host)
     ====================================================================== */
  function onStatus(st) {
    var el = $('#connBadge'); if (!el) return;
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
      onPeerDisconnect: function (pid) { handleGone(pid); },
      onRoomTaken: onRoomTaken
    });
  }
  function onRoomTaken(oldRoom) {
    if (B.room !== oldRoom || B.phase !== 'lobby') return;
    B.room = RT.newRoomCode();
    B.qrKey = '';
    syncUrl(); connectRt(); renderAll();
    toast('방 코드가 새 코드로 바뀌었어요: ' + B.room, 2200);
  }
  function onRtMessage(msg) {
    switch (msg.type) {
      case 'hello': handleHello(msg); break;
      case 'answer': handleAnswer(msg.playerId, msg.answer); break;
      case 'bye': handleBye(msg.playerId); break;
      case 'sync':
        var sp = findPlayer(String(msg.playerId || ''));
        if (sp) { sp.connected = true; resendWord(sp); }
        broadcastState();
        break;
    }
  }
  function currentRemain() {
    if (B.phase !== 'round') return 0;
    if (B.paused) return Math.max(0, B.remainMs);
    return Math.max(0, B.roundEndsAt - Date.now());
  }
  function publicState() {
    var lv = CORE.levelById(B.levelId);
    return {
      room: B.room, phase: B.phase, round: B.round, paused: !!B.paused, teamCount: B.teamCount,
      timeSec: B.timeSec, remainMs: currentRemain(), roundEndsAt: B.roundEndsAt,
      config: {
        levelId: B.levelId, levelName: lv ? lv.name : '', levelKo: lv ? lv.ko : '',
        from: B.from, to: B.to, wordCount: B.pool.length, time: B.timeSec, teamCount: B.teamCount
      },
      players: B.players.slice().sort(function (a, b) { return a.slot - b.slot; }).map(function (p) {
        return {
          id: p.id, name: p.name, slot: p.slot, team: p.team, alive: !!p.alive,
          connected: p.connected !== false, answered: !!p.answered, result: p.result || null,
          hasWord: !!p.hasWord, correctCount: p.correctCount || 0, eliminatedRound: p.eliminatedRound || null
        };
      }),
      aliveCount: alivePlayers().length, totalCount: B.players.length,
      teams: B.teamCount ? CORE.teamStats(B.players, B.teamCount) : null,
      winners: B.winners.map(function (p) { return { id: p.id, name: p.name, team: p.team, slot: p.slot, correctCount: p.correctCount || 0 }; }),
      coWin: !!B.coWin, finale: !!B.finale
    };
  }
  function broadcastState() {
    if (!B.rt) return;
    try { B.rt.send({ type: 'state', state: publicState() }); } catch (e) { }
  }
  /* 🎵 BGM: 라운드가 실제로 진행 중(!paused)일 때만 재생 — 로비·정지·결과 공개·우승 화면에서는 자동 음소거 */
  function syncBgm() {
    try { if (SFX && SFX.bgmPause) SFX.bgmPause(!(B.phase === 'round' && !B.paused)); } catch (e) { }
  }
  function closeRoomBroadcast(reason) {
    if (!B.rt) return;
    try { B.rt.send({ type: 'room_closed', reason: reason || 'closed' }); } catch (e) { }
  }

  /* ---------- players ------------------------------------------------------ */
  function sendWelcome(p, extra) {
    var m = { type: 'welcome', _to: p.id, playerId: p.id, slot: p.slot, rejoined: !!(extra && extra.rejoined), state: publicState() };
    try { B.rt.send(m); } catch (e) { }
  }
  function sendWord(p) {
    var cur = B.current[p.id]; if (!cur) return;
    try {
      B.rt.send({
        type: 'word', _to: p.id, playerId: p.id, round: B.round,
        w: cur.w, m: cur.m, s: cur.s, leftMs: currentRemain()
      });
    } catch (e) { }
  }
  function resendWord(p) {
    if (B.phase === 'round' && p.alive && !p.answered && B.current[p.id]) sendWord(p);
  }
  function sendResult(p, correct, timeout) {
    var cur = B.current[p.id] || {};
    try {
      B.rt.send({
        type: 'result', _to: p.id, playerId: p.id, round: B.round,
        correct: !!correct, timeout: !!timeout, word: cur.w || '', meaning: cur.m || '',
        answer: p.lastAnswer || '', alive: !!p.alive
      });
    } catch (e) { }
  }
  function clearGoneTimer(pid) { if (B.goneTimers[pid]) { clearTimeout(B.goneTimers[pid]); delete B.goneTimers[pid]; } }
  function dropFromRoom(pid) {
    for (var k = 0; k < B.players.length; k++) if (B.players[k].id === pid) { B.players.splice(k, 1); break; }
    delete B.current[pid];
    if (B.teamCount && B.phase === 'lobby') CORE.assignTeamsRoundRobin(B.players, B.teamCount);
  }
  function rebindPlayerId(oldId, newId) {
    if (!oldId || !newId || oldId === newId) return null;
    var p = findPlayer(oldId); if (!p) return null;
    p.id = newId;
    if (B.current[oldId]) { B.current[newId] = B.current[oldId]; delete B.current[oldId]; }
    if (B.goneTimers[oldId]) { clearTimeout(B.goneTimers[oldId]); delete B.goneTimers[oldId]; }
    return p;
  }

  function handleHello(msg) {
    var pid = String(msg.playerId || '').slice(0, 32);
    if (!pid) return;
    var name = String(msg.name || '').trim().replace(/\s+/g, ' ').slice(0, 10) || '친구';
    var p = findPlayer(pid);
    if (p) {
      clearGoneTimer(pid);
      p.name = name; p.connected = true;
      sendWelcome(p, { rejoined: true });
      resendWord(p);
      broadcastState(); renderAll();
      return;
    }
    // 같은 이름으로 재입장 → 생존/탈락·팀·칸 그대로 이어받기
    var same = findPlayerByName(name, pid);
    if (same) {
      var oldId = same.id;
      clearGoneTimer(oldId);
      rebindPlayerId(oldId, pid);
      same.name = name; same.connected = true;
      try { B.rt.send({ type: 'replaced', _to: oldId }); } catch (e) { }
      try { SFX.blip(); } catch (e) { }
      sendWelcome(same, { rejoined: true });
      resendWord(same);
      broadcastState(); renderAll();
      toast('🔄 ' + same.name + '님이 다시 들어왔어요! ' + (same.alive ? '생존 상태 그대로 이어가요!' : '탈락 상태 그대로예요.'), 2400);
      return;
    }
    if (B.players.length >= MAX) {
      try { B.rt.send({ type: 'full', _to: pid }); } catch (e) { }
      return;
    }
    var slot = nextFreeSlot();
    if (slot < 0) { try { B.rt.send({ type: 'full', _to: pid }); } catch (e) { } return; }
    var team = -1;
    if (B.teamCount) team = (B.phase === 'lobby') ? 0 : CORE.leastFilledTeam(B.players, B.teamCount);
    p = {
      id: pid, name: name, slot: slot, team: team, alive: true, connected: true,
      answered: false, result: null, hasWord: false, correctCount: 0, eliminatedRound: null, seen: {}, lastAnswer: ''
    };
    B.players.push(p);
    if (B.teamCount && B.phase === 'lobby') CORE.assignTeamsRoundRobin(B.players, B.teamCount);
    try { SFX.blip(); } catch (e) { }
    sendWelcome(p, {});
    broadcastState(); renderAll();
    toast('🎟 ' + p.name + '님 입장!' + (p.team >= 0 ? ' → ' + CORE.teamLabel(p.team) : ''), 1600);
  }

  function handleBye(pid) {
    var p = findPlayer(pid); if (!p) return;
    clearGoneTimer(pid);
    if (B.phase === 'lobby') {
      dropFromRoom(pid);
      try { SFX.tick(); } catch (e) { }
      broadcastState(); renderAll();
      toast('🚪 ' + p.name + '님이 나갔어요', 1400);
      return;
    }
    p.connected = false;
    broadcastState(); renderAll();
    toast('🚪 ' + p.name + '님이 나갔어요 — 같은 이름으로 다시 들어오면 그대로 이어가요!', 2400);
  }
  function handleGone(pid) {
    var p = findPlayer(pid); if (!p) return;
    if (B.phase === 'lobby') {
      dropFromRoom(pid);
      broadcastState(); renderAll();
      return;
    }
    p.connected = false;
    broadcastState(); renderAll();
  }

  /* ---------- kick (teacher only) ----------------------------------------- */
  function askKick(pid) {
    var p = findPlayer(pid); if (!p) return;
    B.kickTarget = pid;
    $('#kickMsg').textContent = p.name + '님을 뺄까요?';
    $('#kickSub').textContent = (B.phase === 'round' && p.alive && !p.answered)
      ? '아직 답하지 않은 학생이에요. 빼면 이번 라운드에서 사라져요.'
      : (p.connected === false ? '연결이 끊긴 학생이에요.' : '보드와 명단에서 빠지고, 그 학생 폰은 입장 화면으로 돌아가요.');
    $('#kickConfirm').hidden = false;
    try { SFX.pop(); } catch (e) { }
  }
  function closeKickConfirm() { B.kickTarget = null; $('#kickConfirm').hidden = true; }
  function kickPlayer(pid) {
    closeKickConfirm();
    var p = findPlayer(pid); if (!p) return;
    try { B.rt.send({ type: 'kicked', _to: pid, playerId: pid }); } catch (e) { }
    clearGoneTimer(pid);
    dropFromRoom(pid);
    if (B.phase === 'round' && B.players.filter(function (x) { return B.current[x.id] && !x.answered; }).length === 0) {
      endRound();
    } else {
      broadcastState(); renderAll();
    }
    toast('🚪 ' + p.name + '님을 내보냈어요', 1400);
  }

  /* ======================================================================
     ROUNDS
     ====================================================================== */
  function assignWords(alive) {
    var usedThisRound = {};
    alive.forEach(function (p) {
      var cand = [], fallback = [];
      for (var i = 0; i < B.pool.length; i++) {
        var it = B.pool[i], key = CORE.norm(it.w);
        if (p.seen[key]) continue;
        if (usedThisRound[key]) fallback.push(it); else cand.push(it);
      }
      if (!cand.length) cand = fallback.length ? fallback : B.pool;
      var pick = cand[Math.floor(Math.random() * cand.length)];
      var pk = CORE.norm(pick.w);
      p.seen[pk] = 1;
      usedThisRound[pk] = 1;
      B.current[p.id] = { w: pick.w, m: pick.m, s: pick.s };
      p.hasWord = true; p.answered = false; p.result = null; p.lastAnswer = '';
    });
  }

  function startRound() {
    if (B.phase === 'round') return;
    if (B.phase === 'lobby' || B.phase === 'winner') {
      B.players.forEach(function (p) {
        p.alive = true; p.result = null; p.answered = false; p.hasWord = false;
        p.correctCount = 0; p.eliminatedRound = null; p.seen = {}; p.lastAnswer = '';
      });
      B.round = 0; B.winners = []; B.coWin = false; B.finale = false;
      if (B.teamCount) CORE.assignTeamsRoundRobin(B.players, B.teamCount);
      hideWinnerModal();
    }
    clearTimeout(B.winnerTimer);
    rebuildPool();
    var alive = alivePlayers();
    if (!alive.length) { toast('먼저 학생이 입장해야 시작할 수 있어요!', 1800); return; }
    if (!B.pool.length) { toast('이 Set 범위에 단어가 없어요. 설정을 확인해 주세요!', 2200); return; }
    B.round++;
    B.paused = false; B.remainMs = 0; B.current = {};
    assignWords(alive);
    B.phase = 'round';
    B.roundEndsAt = Date.now() + B.timeSec * 1000;
    B.lastTickSec = -1;
    try { SFX.warm(); } catch (e) { }
    syncBgm();
    broadcastState();
    alive.forEach(function (p) { sendWord(p); });
    renderAll();
    try { SFX.beeStart(); } catch (e) { }
  }

  function handleAnswer(pid, answer) {
    var p = findPlayer(pid); if (!p) return;
    if (B.phase !== 'round' || B.paused) return;
    if (!p.alive || p.answered || !B.current[pid]) return;
    var cur = B.current[pid];
    var ans = String(answer == null ? '' : answer).trim().slice(0, 40);
    var correct = CORE.norm(ans) === CORE.norm(cur.w);
    p.answered = true; p.lastAnswer = ans;
    if (correct) {
      p.result = 'O'; p.correctCount = (p.correctCount || 0) + 1;
      try { SFX.oCorrect(); } catch (e) { }
    } else {
      p.result = 'X'; p.alive = false; p.eliminatedRound = B.round;
      try { SFX.xWrong(); } catch (e) { }
    }
    sendResult(p, correct, false);
    broadcastState(); renderAll();
    var pending = B.players.filter(function (x) { return B.current[x.id] && !x.answered; });
    if (pending.length === 0) endRound();
  }

  function endRound() {
    if (B.phase !== 'round') return;
    var timedOut = [];
    B.players.forEach(function (p) {
      if (B.current[p.id] && !p.answered) {
        p.answered = true; p.result = 'X'; p.alive = false; p.eliminatedRound = B.round; p.lastAnswer = '';
        timedOut.push(p);
      }
    });
    B.paused = false; B.remainMs = 0;
    var survivors = alivePlayers();
    B.phase = 'reveal';
    B.finale = survivors.length <= 1;
    if (survivors.length === 1) { B.winners = survivors.slice(); B.coWin = false; }
    else if (survivors.length === 0) {
      // 모두 같은 라운드에서 탈락 → 그 라운드 생존자 전원 공동 우승!
      B.winners = B.players.filter(function (p) { return B.current[p.id] && p.eliminatedRound === B.round; });
      B.coWin = true;
    } else { B.winners = []; B.coWin = false; }
    timedOut.forEach(function (p) { sendResult(p, false, true); });
    try { SFX.timeUp(); } catch (e) { }
    syncBgm();
    broadcastState(); renderAll();
    if (B.finale) {
      clearTimeout(B.winnerTimer);
      B.winnerTimer = setTimeout(function () { enterWinner(); }, 2300);
    }
  }

  function enterWinner() {
    if (B.phase === 'winner') return;
    if (B.phase !== 'reveal' || !B.finale) return;
    B.phase = 'winner';
    B.paused = false;
    syncBgm();
    broadcastState(); renderAll();
    try { SFX.win(); SFX.dance(); } catch (e) { }
    confetti.rain(140);
    setTimeout(function () { if (B.phase === 'winner') confetti.rain(110); }, 750);
    showWinnerModal();
  }

  function togglePause() {
    if (B.phase !== 'round') return;
    if (!B.paused) {
      B.remainMs = Math.max(0, B.roundEndsAt - Date.now());
      B.paused = true;
    } else {
      B.roundEndsAt = Date.now() + B.remainMs;
      B.paused = false; B.remainMs = 0;
    }
    try { SFX.pop(); } catch (e) { }
    syncBgm();
    broadcastState(); renderAll();
    toast(B.paused ? '⏸️ 라운드를 잠깐 멈췄어요' : '▶ 다시 이어서!', 1300);
  }

  function onAgain() {
    hideWinnerModal();
    clearTimeout(B.winnerTimer);
    B.phase = 'lobby';
    B.round = 0; B.winners = []; B.coWin = false; B.finale = false; B.current = {}; B.cellMarks = {};
    B.players.forEach(function (p) {
      p.alive = true; p.result = null; p.answered = false; p.hasWord = false;
      p.correctCount = 0; p.eliminatedRound = null; p.seen = {}; p.lastAnswer = '';
    });
    if (B.teamCount) CORE.assignTeamsRoundRobin(B.players, B.teamCount);
    startRound();
  }
  function toLobby() {
    hideWinnerModal();
    clearTimeout(B.winnerTimer);
    B.phase = 'lobby';
    B.round = 0; B.winners = []; B.coWin = false; B.finale = false; B.current = {}; B.cellMarks = {};
    B.paused = false; B.remainMs = 0;
    B.players.forEach(function (p) {
      p.alive = true; p.result = null; p.answered = false; p.hasWord = false;
      p.correctCount = 0; p.eliminatedRound = null; p.seen = {}; p.lastAnswer = '';
    });
    if (B.teamCount) CORE.assignTeamsRoundRobin(B.players, B.teamCount);
    syncBgm();
    broadcastState(); renderAll();
  }

  /* ---------- tick ---------------------------------------------------------- */
  function tick() {
    if (B.phase !== 'round') return;
    if (B.paused) { updateTimerUI(); return; }
    var remain = B.roundEndsAt - Date.now();
    updateTimerUI(Math.max(0, remain));
    if (remain <= -350) { endRound(); return; }
    var sec = Math.ceil(Math.max(0, remain) / 1000);
    if (remain <= 5000 && sec !== B.lastTickSec && sec > 0) {
      B.lastTickSec = sec;
      try { SFX.tick(); } catch (e) { }
    }
  }

  /* ======================================================================
     RENDER
     ====================================================================== */
  function renderAll() {
    $('#lobbyView').hidden = B.phase !== 'lobby';
    $('#gameView').hidden = B.phase === 'lobby';
    if (B.phase === 'lobby') renderQR();
    renderHeader();
    renderSettingsUI();
    renderRoster();
    if (B.phase !== 'lobby') {
      renderTeamStrip();
      renderGrid();
      renderLiveBar();
    } else {
      $('#liveBar').hidden = true;
    }
    updateControls();
    updateTimerUI();
  }

  function renderHeader() {
    $('#roundNum').textContent = String(B.round);
    $('#aliveNum').textContent = String(alivePlayers().length);
    $('#totalNum').textContent = String(B.players.length);
    var tag = $('#phaseTag');
    if (B.phase === 'lobby') tag.textContent = '🙋 학생 입장을 기다려요 · 최대 25명 (5×5)';
    else if (B.phase === 'round') tag.textContent = B.paused ? '⏸️ 라운드를 잠깐 멈췄어요' : '🐝 ROUND ' + B.round + ' 진행 중 — 제출한 학생부터 O / X!';
    else if (B.phase === 'reveal') tag.textContent = B.finale ? '✨ 최후의 1인이 가려졌어요!' : '👀 결과 공개 — ▶ 다음 라운드를 눌러 계속!';
    else tag.textContent = '🏆 게임 끝! 최후의 1인 탄생!';
  }

  function renderSettingsUI() {
    var editable = B.phase === 'lobby';
    ['selLevel', 'selFrom', 'selTo', 'selTime', 'selTeam'].forEach(function (id) {
      var el = $('#' + id); if (el) el.disabled = !editable;
    });
    var lv = CORE.levelById(B.levelId);
    var sum = '🎟 ' + (lv ? lv.name + ' (' + lv.ko + ')' : B.levelId) + ' · Set ' + B.from + '~' + B.to +
      ' · ' + B.pool.length + '단어 · ' + B.timeSec + '초 · ' +
      (B.teamCount ? ('⚔️ 팀전 ' + B.teamCount + '팀') : '👤 개인전') + ' · 5×5 최대 ' + MAX + '명';
    $('#setSummary').textContent = sum;
    var tn = $('#teamNote');
    if (tn) {
      if (B.teamCount) {
        tn.hidden = false;
        tn.textContent = '⚔️ ' + CORE.teamList(B.teamCount).map(function (t) { return t.emoji + ' ' + t.name; }).join(' · ') + ' · 입장 순서대로 자동 배정';
      } else { tn.hidden = true; tn.textContent = ''; }
    }
    $('#rosterCount').textContent = B.players.length + '/' + MAX;
  }

  function renderRoster() {
    var list = $('#rosterList');
    if (!list) return;
    $('#rosterEmpty').hidden = B.players.length > 0;
    var ps = B.players.slice().sort(function (a, b) { return a.slot - b.slot; });
    var html = '';
    ps.forEach(function (p) {
      var td = (p.team >= 0 && B.teamCount) ? CORE.teamDef(p.team) : null;
      html += '<span class="roster-chip">' +
        (td ? '<i class="rc-dot" style="background:' + td.color + '"></i>' : '') +
        esc(p.name) +
        (td ? ' <span class="rc-team">' + td.emoji + td.short + '</span>' : '') +
        (p.connected === false ? ' 📴' : '') +
        '<button type="button" class="rc-x" data-kick="' + esc(p.id) + '" aria-label="' + esc(p.name) + ' 빼기">✕</button></span>';
    });
    list.innerHTML = html;
    var xs = list.querySelectorAll('[data-kick]');
    for (var i = 0; i < xs.length; i++) xs[i].addEventListener('click', function () { askKick(this.dataset.kick); });
  }

  function renderTeamStrip() {
    var el = $('#teamStrip');
    if (!el) return;
    if (!B.teamCount) { el.hidden = true; el.innerHTML = ''; return; }
    el.hidden = false;
    var stats = CORE.teamStats(B.players, B.teamCount);
    var max = 0, active = 0;
    stats.forEach(function (t) { if (t.alive > max) max = t.alive; if (t.alive > 0) active++; });
    var leadOpen = active > 1;
    el.innerHTML = '';
    stats.forEach(function (t) {
      var span = document.createElement('span');
      span.className = 'team-chip' + (leadOpen && t.alive === max && max > 0 ? ' lead' : '');
      span.style.setProperty('--tb-bg', t.bg);
      span.innerHTML = t.emoji + ' ' + esc(t.name) + ' <b>' + t.alive + '</b><small>/' + t.total + ' 생존</small>';
      el.appendChild(span);
    });
  }

  function cellHTML(slot) {
    var p = playerBySlot(slot);
    if (!p) return '<div class="cell cell-empty" data-slot="' + slot + '"></div>';
    var td = (p.team >= 0 && B.teamCount) ? CORE.teamDef(p.team) : null;
    var dot = td ? '<span class="cell-dot" style="background:' + td.color + '"></span>' : '';
    var isWinner = B.phase === 'winner' && B.winners.some(function (w) { return w.id === p.id; });
    var cls = 'cell';
    var mark = '';
    if (!p.alive) {
      cls += ' cell-dead';
      mark = '<span class="cell-mark mark-x">X</span>';
    } else if (p.result === 'O') {
      cls += ' cell-ok';
      mark = '<span class="cell-mark mark-o">O</span>';
    } else if (B.phase === 'round') {
      cls += ' cell-wait';
      mark = '<span class="cell-mark mark-wait"><i></i><i></i><i></i></span>';
    } else {
      cls += ' cell-wait';
      mark = '<span class="cell-mark mark-wait"><i></i><i></i><i></i></span>';
    }
    if (isWinner) cls += ' cell-win';
    var key = p.id + '|' + (p.alive ? 'A' : 'D') + '|' + (p.result || '') + '|' + (p.answered ? '1' : '0') + '|' + (isWinner ? 'W' : '');
    if (B.cellMarks[slot] !== key && (p.result === 'O' || p.result === 'X')) cls += ' fresh';
    return '<div class="' + cls + '" data-slot="' + slot + '" data-pid="' + esc(p.id) + '">' +
      '<div class="cell-top">' + dot + '<span class="cell-name">' + esc(p.name) +
      (p.connected === false ? ' <span class="cell-off">📴</span>' : '') + '</span>' +
      (isWinner ? '<span class="cell-crown">👑</span>' : '') + '</div>' +
      '<div class="cell-body">' + mark + '</div></div>';
  }

  function renderGrid() {
    var grid = $('#grid'); if (!grid) return;
    var next = {};
    var html = '';
    for (var s = 0; s < COLS * ROWS; s++) {
      var p = playerBySlot(s);
      if (p) {
        var isWinner = B.phase === 'winner' && B.winners.some(function (w) { return w.id === p.id; });
        next[s] = p.id + '|' + (p.alive ? 'A' : 'D') + '|' + (p.result || '') + '|' + (p.answered ? '1' : '0') + '|' + (isWinner ? 'W' : '');
      } else next[s] = '';
      html += cellHTML(s);
    }
    grid.innerHTML = html;
    B.cellMarks = next;
  }

  function renderLiveBar() {
    var bar = $('#liveBar'); if (!bar) return;
    if (!B.players.length) { bar.hidden = true; bar.innerHTML = ''; return; }
    bar.hidden = false;
    var ps = B.players.slice().sort(function (a, b) { return a.slot - b.slot; });
    var html = '';
    ps.forEach(function (p) {
      var td = (p.team >= 0 && B.teamCount) ? CORE.teamDef(p.team) : null;
      html += '<span class="b-live-chip' + (p.connected === false ? ' gone' : '') + '">' +
        (td ? td.emoji + ' ' : '') + esc(p.name) + (p.alive ? '' : ' ✖') +
        '<button type="button" class="bx" data-kick="' + esc(p.id) + '" aria-label="' + esc(p.name) + ' 빼기">✕</button></span>';
    });
    bar.innerHTML = html;
    var xs = bar.querySelectorAll('[data-kick]');
    for (var i = 0; i < xs.length; i++) xs[i].addEventListener('click', function () { askKick(this.dataset.kick); });
  }

  function updateControls() {
    var nb = $('#nextBtn'), pb = $('#pauseBtn'), nr = $('#newRoomBtn');
    if (B.phase === 'lobby') {
      nb.textContent = '🚀 게임 시작!';
      nb.disabled = B.players.length === 0;
      pb.disabled = true; pb.textContent = '⏸️ 정지'; pb.classList.remove('on');
      nr.disabled = false;
    } else if (B.phase === 'round') {
      nb.textContent = '⏱ 라운드 진행 중'; nb.disabled = true;
      pb.disabled = false; pb.textContent = B.paused ? '▶ 계속' : '⏸️ 정지'; pb.classList.toggle('on', !!B.paused);
      nr.disabled = true;
    } else if (B.phase === 'reveal') {
      nb.textContent = B.finale ? '🏆 우승자 발표 중...' : '▶ 다음 라운드';
      nb.disabled = !!B.finale;
      pb.disabled = true; pb.textContent = '⏸️ 정지'; pb.classList.remove('on');
      nr.disabled = true;
    } else {
      nb.textContent = '🔁 다시 하기'; nb.disabled = false;
      pb.disabled = true; pb.textContent = '⏸️ 정지'; pb.classList.remove('on');
      nr.disabled = false;
    }
  }

  function updateTimerUI(remain) {
    var box = $('#timerBox'), num = $('#timerNum');
    if (!box || !num) return;
    if (B.phase === 'round') {
      if (remain == null) remain = currentRemain();
      var sec = Math.max(0, Math.ceil(remain / 1000));
      num.textContent = String(sec);
      box.style.setProperty('--p', Math.max(0, Math.min(100, remain / (B.timeSec * 1000) * 100)).toFixed(1));
      box.classList.toggle('low', remain <= 5000 && !B.paused);
      box.classList.toggle('paused', !!B.paused);
    } else {
      var lobby = B.phase === 'lobby';
      num.textContent = B.phase === 'winner' ? '🏆' : (lobby ? String(B.timeSec) : '–');
      box.style.setProperty('--p', (B.phase === 'winner' || !lobby) ? '0' : '100');
      box.classList.remove('low', 'paused');
      box.classList.toggle('done', !lobby);
    }
  }

  function showWinnerModal() {
    var wins = B.winners;
    var kick = $('#winKicker');
    if (kick) kick.textContent = B.coWin ? '🏆 CO-WINNERS · 공동 우승' : '🏆 SURVIVOR · 최후의 1인';
    $('#winTrophy').textContent = B.coWin ? '🏆🤝🏆' : '🏆';
    $('#winTitle').textContent = B.coWin ? '공동 우승!' : '최후의 1인!';
    $('#winName').textContent = wins.map(function (w) { return w.name; }).join(' · ') || '—';
    var parts = [];
    if (B.teamCount && wins.length && wins[0].team >= 0) parts.push('우승 팀 ' + CORE.teamLabel(wins[0].team));
    if (wins.length > 4) {
      parts.push('공동 우승 ' + wins.length + '명 · 정답 ' + (wins[0].correctCount || 0) + '개');
    } else {
      wins.forEach(function (w) { parts.push(w.name + ' 정답 ' + (w.correctCount || 0) + '개'); });
    }
    parts.push('ROUND ' + B.round + ' 종료');
    $('#winSub').textContent = parts.join(' · ');
    $('#winnerModal').hidden = false;
  }
  function hideWinnerModal() { var m = $('#winnerModal'); if (m) m.hidden = true; }

  /* ======================================================================
     CONFETTI
     ====================================================================== */
  var confetti = (function () {
    var cv = $('#confetti');
    if (!cv) return { burst: function () { }, rain: function () { } };
    var ctx = cv.getContext('2d');
    var parts = [], raf = null;
    var COLORS = ['#FFD21F', '#F5E03C', '#FFB800', '#2B2A26', '#16A55B', '#E5484D', '#3E6BFF', '#FFFFFF'];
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
          w: 6 + Math.random() * 6, h: 6 + Math.random() * 6,
          c: COLORS[(Math.random() * COLORS.length) | 0],
          rot: Math.random() * 6, vr: (Math.random() - 0.5) * 0.4,
          life: 80 + Math.random() * 50
        });
      }
      if (!raf) raf = requestAnimationFrame(loop);
    }
    function loop() {
      ctx.clearRect(0, 0, innerWidth, innerHeight);
      for (var i = parts.length - 1; i >= 0; i--) {
        var p = parts[i];
        p.vy += 0.26; p.x += p.vx; p.y += p.vy; p.vx *= 0.99; p.rot += p.vr; p.life--;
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
     BGM (sfx.js · 4 tracks)
     ====================================================================== */
  function bgmTrackName(id) {
    var list = (SFX && SFX.bgmTracks ? SFX.bgmTracks() : []) || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i].name;
    return list.length ? list[0].name : '배경음악';
  }
  function fillBgmTracks() {
    var sel = $('#bgmTrackSel');
    if (!sel || !SFX || !SFX.bgmTracks) return;
    var list = SFX.bgmTracks() || [];
    var icons = { marimba: '🎵', arcade: '🕹️', circus: '🎪', ukulele: '🌴' };
    var html = '';
    for (var i = 0; i < list.length; i++) html += '<option value="' + list[i].id + '">' + (icons[list[i].id] || '🎵') + ' ' + esc(list[i].name) + '</option>';
    sel.innerHTML = html;
    sel.value = SFX.bgmGetTrack ? SFX.bgmGetTrack() : 'marimba';
  }
  function selectBgmTrack(id, silent) {
    if (!SFX || !SFX.bgmTrack) return;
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
    try { SFX.bgmPause(true); } catch (e) { }
    var savedTrack = 'marimba';
    try { savedTrack = localStorage.getItem(BGM_TRACK_LS) || 'marimba'; } catch (e) { }
    if (SFX.bgmTrack) SFX.bgmTrack(savedTrack);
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
      if (now && !(B.phase === 'round' && !B.paused)) toast('🎵 ' + bgmTrackName(SFX.bgmGetTrack ? SFX.bgmGetTrack() : '') + ' 음악 준비 완료! 라운드를 시작하면 나와요.', 1600);
      else toast(now ? ('🎵 ' + bgmTrackName(SFX.bgmGetTrack ? SFX.bgmGetTrack() : '') + ' 음악을 켰어요!') : '🔇 배경음악을 껐어요.', 1400);
    });
  }

  /* ======================================================================
     INIT
     ====================================================================== */
  function init() {
    loadSettings();
    fillLevelSelect();
    fillSetSelects();
    fillTimeSelect();
    fillTeamSelect();
    syncUrl();

    $('#selLevel').addEventListener('change', function () {
      B.levelId = this.value;
      var n = CORE.setCountOf(B.levelId);
      B.from = 1; B.to = n;
      fillSetSelects(); rebuildPool();
      saveSettings(); syncUrl(); B.qrKey = '';
      broadcastState(); renderAll();
    });
    $('#selFrom').addEventListener('change', function () {
      B.from = +this.value;
      if (B.from > B.to) { B.to = B.from; $('#selTo').value = String(B.to); }
      rebuildPool(); saveSettings(); syncUrl(); B.qrKey = ''; broadcastState(); renderAll();
    });
    $('#selTo').addEventListener('change', function () {
      B.to = +this.value;
      if (B.to < B.from) { B.from = B.to; $('#selFrom').value = String(B.from); }
      rebuildPool(); saveSettings(); syncUrl(); B.qrKey = ''; broadcastState(); renderAll();
    });
    $('#selTime').addEventListener('change', function () {
      B.timeSec = +this.value; saveSettings(); syncUrl(); B.qrKey = ''; broadcastState(); renderAll();
    });
    $('#selTeam').addEventListener('change', function () {
      B.teamCount = +this.value;
      if (B.teamCount) CORE.assignTeamsRoundRobin(B.players, B.teamCount);
      else B.players.forEach(function (p) { p.team = -1; });
      saveSettings(); syncUrl(); B.qrKey = ''; broadcastState(); renderAll();
      toast(B.teamCount ? ('⚔️ 팀전 ' + B.teamCount + '팀! 입장 순서대로 팀을 나눴어요') : '👤 개인전으로 바꿨어요', 1800);
    });

    $('#copyLinkBtn').addEventListener('click', function () {
      var url = joinUrl();
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url);
        else { var ta = document.createElement('textarea'); ta.value = url; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); }
        toast('🔗 링크를 복사했어요!', 1400);
      } catch (e) { toast('복사가 안 돼요. 링크를 길게 눌러 복사해 주세요.', 2000); }
    });

    $('#nextBtn').addEventListener('click', function () {
      if (B.phase === 'lobby') startRound();
      else if (B.phase === 'reveal' && !B.finale) startRound();
      else if (B.phase === 'winner') onAgain();
    });
    $('#pauseBtn').addEventListener('click', togglePause);
    $('#againBtn').addEventListener('click', onAgain);
    $('#toLobbyBtn').addEventListener('click', toLobby);

    $('#newRoomBtn').addEventListener('click', function () {
      if (B.phase === 'round' || B.phase === 'reveal') { toast('게임 중에는 새 방을 만들 수 없어요. 로비나 우승 화면에서 눌러 주세요!', 2000); return; }
      closeRoomBroadcast('newroom');
      clearTimeout(B.winnerTimer);
      hideWinnerModal(); closeKickConfirm();
      B.players = []; B.current = {}; B.cellMarks = {}; B.round = 0; B.phase = 'lobby';
      B.winners = []; B.coWin = false; B.finale = false; B.paused = false; B.remainMs = 0;
      renderAll();
      setTimeout(function () {
        B.room = RT.newRoomCode(); B.qrKey = '';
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

    // ← 뒤로가기 / 🏠 게임관: 학생 폰 전부 room_closed 로 정리 후 이동
    ['#tLink', '#hallLink'].forEach(function (sel) {
      var a = $(sel);
      if (!a) return;
      a.addEventListener('click', function (e) {
        e.preventDefault();
        closeRoomBroadcast('closed');
        var href = a.getAttribute('href');
        setTimeout(function () { location.href = href; }, 160);
      });
    });
    window.addEventListener('pagehide', function () { closeRoomBroadcast('closed'); });
    window.addEventListener('beforeunload', function () { closeRoomBroadcast('closed'); });

    // 허니컴 띠
    drawBands();
    window.addEventListener('resize', function () {
      clearTimeout(B._bandT);
      B._bandT = setTimeout(drawBands, 160);
    });

    connectRt();
    renderAll();
    broadcastState();
    B.tickTimer = setInterval(tick, 100);
  }

  function band(svg, Rr, mode) {
    if (!svg || !CORE.honeycomb) return;
    var h = svg.clientHeight || 30;
    var w = Math.ceil(((svg.clientWidth || window.innerWidth) + 30) * (5 * Rr) / h);
    CORE.honeycomb(svg, { R: Rr, width: w, mode: mode, gap: Rr * 0.16 });
  }
  function drawBands() {
    band($('#hcTop'), 7.6, 'top');
    band($('#hcBottom'), 6.4, 'bottom');
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
  window.__board = B;   // QC·디버그용 (읽기 전용)
})();
