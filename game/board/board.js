/* ==========================================================================
   채움 게임관 1호 · 실시간 칠판 보드 (HOST)
   학생 폰(/game/?room=XXXX)은 주사위 컨트롤러, 이 화면은 교실 프로젝터 보드.
   전송 계층: ../realtime.js (BroadcastChannel + PeerJS, anon key 넣으면 Supabase)
   ========================================================================== */
(function () {
  'use strict';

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
  function connyById(id) { return CFG.connies.filter(function (c) { return c.id === id; })[0] || CFG.connies[0]; }
  function teamDef(t) { return (CFG.teams && CFG.teams[t]) || null; }
  function teamBadge(t, cls) {
    var d = teamDef(t);
    if (!d) return '';
    return '<span class="team-badge t' + d.id + (cls ? ' ' + cls : '') + '" style="--tc:' + d.color + ';--tbg:' + d.bg + '">' + d.emoji + ' ' + d.name + '</span>';
  }

  var params = new URLSearchParams(location.search);
  var MODE_NOTE_BASE = '';   // 로비 '게임 옵션' 안내 원문 (🔊 알파벳 소리 모드에서만 잠시 바꿔 끼워요)
  var LS_KEY = 'chaeum_game_board_v1';
  var MAX_PLAYERS = 8;
  var CONNY_SRC = '../assets/conny/conny';

  /* ---------- tiny pixel SVG icons (same as solo game.js) ------------------ */
  var SVG = {
    flag: '<svg width="22" height="22" viewBox="0 0 16 16" shape-rendering="crispEdges" aria-hidden="true">' +
      '<rect x="3" y="1" width="2" height="14" fill="#3B2A20"/><rect x="5" y="2" width="8" height="2" fill="#E5484D"/>' +
      '<rect x="5" y="4" width="6" height="2" fill="#E5484D"/><rect x="5" y="6" width="4" height="1" fill="#E5484D"/>' +
      '<rect x="2" y="14" width="5" height="1" fill="#3B2A20"/></svg>',
    trophy: '<svg width="22" height="22" viewBox="0 0 16 16" shape-rendering="crispEdges" aria-hidden="true">' +
      '<rect x="4" y="1" width="8" height="2" fill="#FFC93C"/><rect x="3" y="3" width="10" height="4" fill="#FFC93C"/>' +
      '<rect x="2" y="2" width="1" height="4" fill="#E5A100"/><rect x="13" y="2" width="1" height="4" fill="#E5A100"/>' +
      '<rect x="4" y="7" width="8" height="2" fill="#FFC93C"/><rect x="7" y="9" width="2" height="3" fill="#E5A100"/>' +
      '<rect x="5" y="12" width="6" height="2" fill="#B5762F"/><rect x="4" y="14" width="8" height="1" fill="#3B2A20"/>' +
      '<rect x="5" y="2" width="2" height="2" fill="#FFF3B0"/></svg>',
    star: '<svg width="24" height="24" viewBox="0 0 16 16" shape-rendering="crispEdges" aria-hidden="true">' +
      '<rect x="7" y="1" width="2" height="2" fill="#FFB020"/><rect x="6" y="3" width="4" height="2" fill="#FFB020"/>' +
      '<rect x="5" y="5" width="6" height="2" fill="#FFB020"/><rect x="2" y="6" width="12" height="2" fill="#FFB020"/>' +
      '<rect x="3" y="8" width="10" height="1" fill="#FFB020"/><rect x="4" y="9" width="8" height="1" fill="#F0A000"/>' +
      '<rect x="4" y="10" width="2" height="2" fill="#FFB020"/><rect x="10" y="10" width="2" height="2" fill="#FFB020"/>' +
      '<rect x="3" y="12" width="2" height="2" fill="#F0A000"/><rect x="11" y="12" width="2" height="2" fill="#F0A000"/>' +
      '<rect x="7" y="6" width="2" height="2" fill="#FFE36B"/><rect x="7" y="3" width="2" height="1" fill="#FFE36B"/></svg>',
    gift: '<svg width="22" height="22" viewBox="0 0 16 16" shape-rendering="crispEdges" aria-hidden="true">' +
      '<rect x="2" y="6" width="12" height="9" fill="#FF7FA8"/><rect x="1" y="4" width="14" height="3" fill="#E5484D"/>' +
      '<rect x="7" y="4" width="2" height="11" fill="#FFE36B"/><rect x="4" y="1" width="3" height="3" fill="#E5484D"/>' +
      '<rect x="9" y="1" width="3" height="3" fill="#E5484D"/><rect x="6" y="3" width="4" height="1" fill="#FFE36B"/></svg>'
  };

  /* ---------- state -------------------------------------------------------- */
  var B = {
    room: '', bookId: 'SD1', unitMode: 'ALL', len: 18, turnMode: 'random', mode: 'speak', teamCount: 0,
    bgmPref: true,
    alpha: { range: 'all', showCase: 'Aa', hint: true },   // 🔊 알파벳 소리 모드: 범위 · 표시(Aa/A/a) · 발음 힌트 ON/OFF
    chSeq: 0,                                              // 챌린지 고유 번호(같은 글자가 다시 나와도 폰이 새 문제로 인식)
    phase: 'lobby',                      // lobby | playing | challenge | winner
    players: [],                         // {id, name, conny, pos, prevPos, connected}
    activeId: null, winnerId: null,
    challenge: null,                     // {playerId, word, prev, target, type, dice, stage, pass, heardLast}
    result: null, lastEvent: null,
    busy: false, round: 0,
    pool: [], recent: [],
    rt: null, cellEls: [], tokenEls: {}, // tokenEls: playerId -> el
    rosterSeen: {}, qrKey: '', prevPos: {},
    toastTimer: null,
    paused: false, autoNextTimer: null, autoPending: false,
    kickTarget: null, goneTimers: {}
  };
  var AUTO_NEXT_MS = 1300;   // 정답(발음 일치) → 자동으로 다음 차례로 넘어가는 시간
  var LENGTHS = [12, 18, 24];
  var ALPHA_LS = 'chaeum_game_alpha_v1';
  var ALPHA_CASES = ['Aa', 'A', 'a'];
  var ALPHA_RANGES = ['all', 'vowel', 'consonant'];
  function loadAlphaPrefs() {
    var ls = {};
    try { ls = JSON.parse(localStorage.getItem(ALPHA_LS) || '{}') || {}; } catch (e) { ls = {}; }
    B.alpha = {
      range: ALPHA_RANGES.indexOf(ls.range) >= 0 ? ls.range : 'all',
      showCase: ALPHA_CASES.indexOf(ls.showCase) >= 0 ? ls.showCase : 'Aa',
      hint: ls.hint !== false
    };
  }
  function saveAlphaPrefs() {
    try { localStorage.setItem(ALPHA_LS, JSON.stringify(B.alpha)); } catch (e) { }
  }
  function alphaRangeLabel() {
    return B.alpha.range === 'vowel' ? '모음 a e i o u' : (B.alpha.range === 'consonant' ? '자음' : 'A~Z');
  }
  function alphaWord(a) { return { w: GM.alphaLabel(a, B.alpha.showCase), alpha: a }; }
  /* A~Z 덱에서 최근에 안 나온 글자 하나 (excludeL 은 절대 제외) */
  function pickAlpha(excludeL) {
    var deck = GM.alphaDeck(B.alpha.range);
    if (!deck.length) deck = GM.alphaDeck('all');
    var cands = deck.filter(function (a) { return a.l !== excludeL && B.recent.indexOf('a:' + a.l) < 0; });
    if (!cands.length) cands = deck.filter(function (a) { return a.l !== excludeL; });
    if (!cands.length) cands = deck;
    var a = cands[Math.floor(Math.random() * cands.length)];
    B.recent.push('a:' + a.l);
    if (B.recent.length > 4) B.recent.shift();
    return a;
  }

  function getBook(id) {
    return WORDS.books.filter(function (b) { return b.id === id; })[0] || WORDS.books[0];
  }
  function allUnitIds(bookId) { return getBook(bookId).units.map(function (u) { return u.id; }); }
  function resolveUnitIds() {
    var all = allUnitIds(B.bookId);
    if (B.unitMode === 'ALL') return all.slice();
    return all.indexOf(B.unitMode) >= 0 ? [B.unitMode] : all.slice();
  }
  function currentUnitParam() {
    var ids = resolveUnitIds();
    return ids.length >= allUnitIds(B.bookId).length ? 'ALL' : ids.join(',');
  }
  function buildPool() {
    if (B.mode === 'sound') return GM.alphaDeck(B.alpha.range);   // 🔊 단어 세트와 무관하게 A~Z 전용 덱!
    var book = getBook(B.bookId), pool = [];
    var ids = resolveUnitIds();
    book.units.forEach(function (u) {
      if (ids.indexOf(u.id) < 0) return;
      u.words.forEach(function (w) { pool.push(Object.assign({}, w, { unit: u.id, unitLabel: u.label })); });
    });
    return pool;
  }
  function poolLabel() {
    if (B.mode === 'sound') return '알파벳 ' + alphaRangeLabel();
    var book = getBook(B.bookId), ids = resolveUnitIds();
    if (ids.length >= book.units.length) return book.name + ' · 전체 유닛';
    if (ids.length === 1) {
      var u = book.units.filter(function (x) { return x.id === ids[0]; })[0];
      return book.name + ' · ' + u.label + ' (' + u.title + ')';
    }
    return book.name + ' · ' + ids.length + '개 유닛';
  }
  function cellTypeAt(pos) {
    if (pos === 0) return 'start';
    if (pos === B.len) return 'finish';
    var b = CFG.bonus[B.len] || {};
    return b[pos] || 'num';
  }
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
  // 같은 이름으로 다시 입장한 학생: 예전 id(유령)를 새 id로 갈아끼워 칸·코니·차례를 그대로 이어받게 함
  function rebindPlayerId(oldId, newId) {
    if (!oldId || !newId || oldId === newId) return null;
    var p = findPlayer(oldId);
    if (!p) return null;
    p.id = newId;
    if (B.tokenEls[oldId]) {
      B.tokenEls[newId] = B.tokenEls[oldId]; delete B.tokenEls[oldId];
      try { B.tokenEls[newId].dataset.pid = newId; } catch (e) { }
    }
    if (B.activeId === oldId) B.activeId = newId;
    if (B.winnerId === oldId) B.winnerId = newId;
    if (B.challenge && B.challenge.playerId === oldId) B.challenge.playerId = newId;
    if (B.result && B.result.playerId === oldId) B.result.playerId = newId;
    if (B.lastEvent && B.lastEvent.playerId === oldId) B.lastEvent.playerId = newId;
    if (B.rosterSeen[oldId]) { B.rosterSeen[newId] = true; delete B.rosterSeen[oldId]; }
    if (B.prevPos && B.prevPos[oldId] != null) { B.prevPos[newId] = B.prevPos[oldId]; delete B.prevPos[oldId]; }
    return p;
  }
  function connyTaken(conny, exceptId) {
    return B.players.some(function (p) { return p.conny === conny && p.id !== exceptId; });
  }
  function nextFreeConny() {
    for (var i = 0; i < CFG.connies.length; i++) if (!connyTaken(CFG.connies[i].id)) return CFG.connies[i].id;
    return null;
  }

  /* ======================================================================
     SETTINGS + URL
     ====================================================================== */
  function loadSettings() {
    var ls = {};
    try { ls = JSON.parse(localStorage.getItem(LS_KEY) || '{}') || {}; } catch (e) { ls = {}; }
    var pRoom = RT.cleanRoom(params.get('room'));
    B.room = (pRoom && pRoom.length === 4) ? pRoom : RT.newRoomCode();
    var pBook = params.get('book');
    if (pBook && WORDS.books.some(function (b) { return b.id === pBook; })) B.bookId = pBook;
    else if (ls.bookId && WORDS.books.some(function (b) { return b.id === ls.bookId; })) B.bookId = ls.bookId;
    else B.bookId = 'SD1';
    var book = getBook(B.bookId);
    var unitCand = params.get('unit') != null ? params.get('unit') : ls.unitMode;
    if (!unitCand || unitCand === 'ALL' || unitCand === 'CUSTOM') B.unitMode = 'ALL';
    else {
      var first = String(unitCand).split(',')[0].trim().toUpperCase();
      B.unitMode = book.units.some(function (u) { return u.id === first; }) ? first : 'ALL';
    }
    var pLen = +(params.get('len') != null ? params.get('len') : ls.len);
    B.len = LENGTHS.indexOf(pLen) >= 0 ? pLen : 18;
    // 게임 옵션: ?mode=speak|spell|meaning|mix (없으면 저장값, 기본 speak)
    var pMode = params.get('mode');
    B.mode = GM.normMode((pMode && pMode !== 'seq') ? pMode : ls.mode);
    // 차례 정하기: ?turn=seq (새 이름) · 옛 ?mode=seq 도 호환
    var pTurn = params.get('turn');
    var turnCand = pTurn != null ? pTurn : (pMode === 'seq' ? 'seq' : ls.turnMode);
    B.turnMode = turnCand === 'seq' ? 'seq' : 'random';
    // ⚔️ 팀전: ?team=2|3|4 (없으면 저장값, 기본 0 = 👤 개인전)
    var pTeam = +(params.get('team') != null ? params.get('team') : ls.teamCount);
    B.teamCount = [0, 2, 3, 4].indexOf(pTeam) >= 0 ? pTeam : 0;
    loadAlphaPrefs();
  }
  function saveSettings() {
    try {
      localStorage.setItem(LS_KEY, JSON.stringify({
        bookId: B.bookId, unitMode: B.unitMode, len: B.len, turnMode: B.turnMode, mode: B.mode, teamCount: B.teamCount
      }));
    } catch (e) { }
  }
  function syncUrl() {
    var q = '?room=' + encodeURIComponent(B.room) +
      '&book=' + encodeURIComponent(B.bookId) +
      '&unit=' + encodeURIComponent(currentUnitParam()) +
      '&len=' + B.len +
      '&mode=' + encodeURIComponent(B.mode) +
      (B.teamCount ? '&team=' + B.teamCount : '') +
      (B.turnMode === 'seq' ? '&turn=seq' : '');
    try { history.replaceState(null, '', location.pathname + q); } catch (e) { }
  }
  function joinUrl() {
    var base = new URL('../', location.href).href;
    return base + '?room=' + encodeURIComponent(B.room) +
      '&book=' + encodeURIComponent(B.bookId) +
      '&unit=' + encodeURIComponent(currentUnitParam()) +
      '&len=' + B.len +
      '&mode=' + encodeURIComponent(B.mode) +
      (B.teamCount ? '&team=' + B.teamCount : '');
  }

  /* ---------- ⚔️ 팀 배정 (입장 순서대로 빨강→파랑→초록→노랑 라운드로빈) -------- */
  function assignTeams() {
    if (!(B.teamCount > 0)) { B.players.forEach(function (p) { p.team = -1; }); return; }
    B.players.forEach(function (p, i) { p.team = i % B.teamCount; });
  }
  function leastFilledTeam() {
    if (!(B.teamCount > 0)) return -1;
    var counts = [];
    for (var t = 0; t < B.teamCount; t++) counts.push(0);
    B.players.forEach(function (p) { if (p.team >= 0 && p.team < B.teamCount) counts[p.team]++; });
    var best = 0;
    for (var k = 1; k < B.teamCount; k++) if (counts[k] < counts[best]) best = k;
    return best;
  }
  function renderQR() {
    var url = joinUrl();
    if (B.qrKey !== url) {
      try { window.ChaeumQR.draw($('#qrCanvas'), url, { target: 520, quiet: 4, dark: '#3B2A20', light: '#FFFDF4' }); }
      catch (e) { console.error('QR error', e); }
      B.qrKey = url;
    }
    $('#joinUrlText').textContent = url;
    $('#joinUrlText').title = url;
  }

  function fillBookSelect() {
    var sel = $('#selBook'); sel.innerHTML = '';
    WORDS.books.forEach(function (b) {
      var n = b.units.reduce(function (a, u) { return a + u.words.length; }, 0);
      var o = document.createElement('option');
      o.value = b.id; o.textContent = b.name + ' · ' + b.sub + ' (' + n + ')';
      sel.appendChild(o);
    });
    sel.value = B.bookId;
  }
  function fillUnitSelect() {
    var book = getBook(B.bookId), sel = $('#selUnit'); sel.innerHTML = '';
    var tot = book.units.reduce(function (a, u) { return a + u.words.length; }, 0);
    var oAll = document.createElement('option');
    oAll.value = 'ALL'; oAll.textContent = '전체 유닛 (' + tot + '단어)';
    sel.appendChild(oAll);
    book.units.forEach(function (u) {
      var o = document.createElement('option');
      o.value = u.id; o.textContent = u.label + ' · ' + u.title + ' (' + u.words.length + ')';
      sel.appendChild(o);
    });
    sel.value = B.unitMode;
  }
  function fillLenSelect() {
    var sel = $('#selLen'); sel.innerHTML = '';
    CFG.lengths.forEach(function (l) {
      var o = document.createElement('option');
      o.value = String(l.v); o.textContent = l.label + ' (' + l.sub + ')';
      sel.appendChild(o);
    });
    sel.value = String(B.len);
  }
  function fillModeSelect() {
    var sel = $('#selMode');
    if (!sel) return;
    sel.innerHTML = '';
    GM.MODES.forEach(function (m) {
      var o = document.createElement('option');
      o.value = m.id; o.textContent = m.label;
      sel.appendChild(o);
    });
    sel.value = B.mode;
    sel.title = GM.NOTE;
    var nv = $('#modeNoteVal');
    if (nv) nv.textContent = GM.modeLabel(B.mode);
  }
  function fillTeamSelect() {
    var sel = $('#selTeam');
    if (!sel) return;
    sel.innerHTML = '';
    (CFG.teamOptions || []).forEach(function (o) {
      var op = document.createElement('option');
      op.value = String(o.v); op.textContent = o.label;
      sel.appendChild(op);
    });
    sel.value = String(B.teamCount || 0);
  }
  function syncSettingsUI() {
    var editable = B.phase === 'lobby' && !B.busy;
    $('#selBook').disabled = !editable;
    $('#selUnit').disabled = !editable;
    $('#selLen').disabled = !editable;
    var stSel = $('#selTeam');
    if (stSel) { stSel.disabled = !editable; if (stSel.value !== String(B.teamCount || 0)) stSel.value = String(B.teamCount || 0); }
    var tn = $('#teamNote');
    if (tn) {
      tn.hidden = !(B.teamCount > 0);
      if (B.teamCount > 0) tn.innerHTML = '⚔️ <b>' + B.teamCount + '팀전</b> — 입장 순서대로 ' +
        (CFG.teams || []).slice(0, B.teamCount).map(function (t) { return t.emoji + ' ' + t.name; }).join(' · ') +
        ' 로 골고루 나뉘어요! 팀 점수 = 팀원 칸 수 합 · 먼저 결승선에 닿은 학생의 팀이 우승, 그 학생이 MVP!';
    }
    var sm = $('#selMode');
    if (sm) { sm.disabled = !editable; if (sm.value !== B.mode) sm.value = B.mode; sm.title = GM.NOTE; }
    var nv = $('#modeNoteVal');
    if (nv) nv.textContent = GM.modeLabel(B.mode);
    var mn = $('#modeNote');
    if (mn) {
      if (B.mode === 'sound') mn.innerHTML = '🎮 게임 옵션: <b>🔊 알파벳 소리</b> · 단어 없이 A~Z 소리만! 선생님 <b>⭕ 통과</b> → 폰에서 주사위!';
      else if (B.mode === 'chunk') mn.innerHTML = '🎮 게임 옵션: <b>🐣 파닉스 청크</b> · 소리 덩어리 큰 타일을 순서대로 톡톡!';
      else if (MODE_NOTE_BASE) { mn.innerHTML = MODE_NOTE_BASE; var nv2 = $('#modeNoteVal'); if (nv2) nv2.textContent = GM.modeLabel(B.mode); }
    }
    var btns = document.querySelectorAll('.b-mode-btn');
    for (var i = 0; i < btns.length; i++) {
      btns[i].classList.toggle('on', btns[i].dataset.mode === B.turnMode);
      btns[i].disabled = !editable;
    }
    $('#skipBtn').disabled = !(B.phase === 'playing' && B.activeId && !B.busy) || B.paused;
    $('#toLobbyBtn').disabled = B.busy;
    var pb = $('#pauseBtn');
    if (pb) {
      pb.textContent = B.paused ? '▶ 계속' : '⏸ 정지';
      pb.classList.toggle('on', !!B.paused);
      pb.disabled = B.phase === 'lobby';
    }
    var pm = $('#chPauseBtn');
    if (pm) {
      pm.textContent = B.paused ? '▶ 계속' : '⏸ 정지';
      pm.classList.toggle('on', !!B.paused);
      pm.disabled = B.phase === 'lobby';
    }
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
      case 'roll': handleRoll(msg); break;
      case 'heard': handleHeard(msg); break;
      case 'letter': handleLetter(msg); break;
      case 'spellUndo': handleSpellUndo(msg); break;
      case 'choice': handleChoice(msg); break;
      case 'said': handleSaid(msg); break;
      case 'result': handleStudentResult(msg); break;
      case 'bye': handleBye(msg.playerId); break;
      case 'peek': broadcastState(); break;
      case 'ping': case 'sync_req': replyState(msg.playerId); break;
    }
  }
  function broadcastState() {
    if (!B.rt) return;
    B.rt.send({ type: 'state', state: publicState() });
  }
  /* 폰이 상태를 다시 요청(sync_req)하면 — 요청한 폰에게만 최신 상태를 바로 돌려줘요.
     (대기 중이거나, 배경에 있다 돌아온 폰이 끊긴 화면에 머물지 않도록) */
  function replyState(pid) {
    if (!B.rt) return;
    var m = { type: 'state', state: publicState() };
    if (pid) m._to = pid;
    try { B.rt.send(m); } catch (e) { }
  }
  function publicState() {
    return {
      room: B.room, phase: B.phase, round: B.round,
      settings: { bookId: B.bookId, label: poolLabel(), unitParam: currentUnitParam(), len: B.len, mode: B.mode, teamCount: B.teamCount || 0,
        alphaRange: B.alpha.range, alphaCase: B.alpha.showCase, soundHint: !!B.alpha.hint },
      turnMode: B.turnMode,
      paused: !!B.paused,
      players: B.players.map(function (p) {
        return { id: p.id, name: p.name, conny: p.conny, pos: p.pos, connected: p.connected, team: (typeof p.team === 'number' ? p.team : -1) };
      }),
      activeId: B.activeId, winnerId: B.winnerId,
      challenge: B.challenge ? {
        playerId: B.challenge.playerId, word: B.challenge.word,
        prev: B.challenge.prev, target: B.challenge.target, type: B.challenge.type,
        dice: B.challenge.dice, stage: B.challenge.stage, pass: B.challenge.pass,
        mode: B.challenge.mode || 'speak',
        tiles: B.challenge.spell ? B.challenge.spell.tiles : (B.challenge.tiles || null),
        chunks: B.challenge.chunks || null,
        filled: B.challenge.filled || 0,
        choices: B.challenge.choices || null,
        answer: (typeof B.challenge.answer === 'number') ? B.challenge.answer : -1,
        picked: (typeof B.challenge.picked === 'number') ? B.challenge.picked : -1,
        alpha: B.challenge.alpha || null,
        said: !!B.challenge.said, feedback: B.challenge.feedback || '', tries: B.challenge.tries || 0,
        nonce: B.challenge.nonce || 0
      } : null,
      result: B.result,
      lastEvent: B.lastEvent
    };
  }

  /* ---------- incoming messages ------------------------------------------- */
  function handleHello(msg) {
    var pid = String(msg.playerId || '').slice(0, 32);
    if (!pid) return;
    var name = String(msg.name || '').trim().slice(0, 10) || '친구';
    var conny = +msg.conny;
    if (!(conny >= 1 && conny <= 8)) conny = 0;
    var p = findPlayer(pid);
    if (p) {
      clearGoneTimer(pid);
      p.name = name; p.connected = true;
      if (!msg.resync && conny && p.conny !== conny && !connyTaken(conny, pid)) p.conny = conny;
      sendWelcome(p, { rejoined: true, resync: !!msg.resync });
      broadcastState();
      renderAll();
      return;
    }
    // 같은 이름으로 다시 입장 → 유령/중복을 만들지 않고 기존 자리(칸·코니·차례)를 그대로 이어받아요!
    var same = findPlayerByName(name, pid);
    if (same) {
      var oldId = same.id;
      clearGoneTimer(oldId);
      rebindPlayerId(oldId, pid);
      same.name = name; same.connected = true;
      try { B.rt.send({ type: 'replaced', _to: oldId }); } catch (e) { }   // 예전 기기가 살아 있으면 입장 화면으로
      if (!msg.resync) {
        SFX.blip();
        toast('🔄 ' + same.name + '님이 다시 들어왔어요! ' + same.pos + '번 칸 그대로 이어서 달려요!', 2200);
      }
      sendWelcome(same, { rejoined: true, resync: !!msg.resync });
      broadcastState();
      renderAll();
      return;
    }
    if (B.players.length >= MAX_PLAYERS) {
      B.rt.send({ type: 'full', _to: pid });
      return;
    }
    if (!conny || connyTaken(conny)) conny = nextFreeConny();
    if (!conny) { B.rt.send({ type: 'full', _to: pid }); return; }
    p = { id: pid, name: name, conny: conny, pos: 0, prevPos: 0, connected: true, team: -1 };
    B.players.push(p);
    if (B.teamCount > 0) {
      if (B.phase === 'lobby') assignTeams();
      else p.team = leastFilledTeam();
    }
    SFX.blip();
    sendWelcome(p);
    broadcastState();
    renderAll();
  }
  function sendWelcome(p, extra) {
    var m = { type: 'welcome', _to: p.id, playerId: p.id, conny: p.conny, state: publicState() };
    if (extra) for (var k in extra) m[k] = extra[k];
    B.rt.send(m);
  }
  function clearGoneTimer(pid) {
    if (B.goneTimers && B.goneTimers[pid]) { clearTimeout(B.goneTimers[pid]); delete B.goneTimers[pid]; }
  }
  function dropFromRoom(pid) {
    for (var k = 0; k < B.players.length; k++) if (B.players[k].id === pid) { B.players.splice(k, 1); break; }
    delete B.rosterSeen[pid];
    if (B.tokenEls[pid]) { try { B.tokenEls[pid].remove(); } catch (e) { } delete B.tokenEls[pid]; }
    if (B.phase === 'lobby') assignTeams();
  }
  // 명시적 나가기(bye) — 로비면 목록에서 제거, 게임 중이면 연결 끊김 처리 + 차례 잠금 해제
  function handleBye(pid) {
    var p = findPlayer(pid);
    if (!p) return;
    clearGoneTimer(pid);
    if (B.phase === 'lobby') {
      dropFromRoom(pid);
      broadcastState();
      renderAll();
      return;
    }
    var wasPos = p.pos;
    p.connected = false;
    // 같은 학생이 새로고침·앱 복귀로 곧 돌아올 수 있어요 → 차례 넘기기는 6초 유예
    // (그 사이 같은 playerId 로 hello 가 오면 clearGoneTimer 로 그대로 지켜 줘요!)
    if (!B.goneTimers[pid]) {
      B.goneTimers[pid] = setTimeout(function () {
        delete B.goneTimers[pid];
        var q = findPlayer(pid);
        if (!q || q.connected !== false) return;
        if (releaseTurnIfMine(pid)) { broadcastState(); renderAll(); }
      }, 6000);
    }
    broadcastState();
    renderAll();
    toast('🚪 ' + p.name + '님이 나갔어요 — 같은 이름으로 다시 들어오면 ' + wasPos + '번 칸 그대로 이어가요!', 2600);
  }
  // 연결 끊김(PeerJS close) — 6초 유예 후에도 안 돌아오면 차례 잠금을 풀어 줘요 (그 사이 돌아오면 그대로!)
  function handleGone(pid) {
    var p = findPlayer(pid);
    if (!p) return;
    if (B.phase === 'lobby') {
      dropFromRoom(pid);
      broadcastState();
      renderAll();
      return;
    }
    p.connected = false;
    broadcastState();
    renderAll();
    if (B.goneTimers[pid]) return;
    B.goneTimers[pid] = setTimeout(function () {
      delete B.goneTimers[pid];
      var q = findPlayer(pid);
      if (!q || q.connected !== false) return;
      if (releaseTurnIfMine(pid)) { broadcastState(); renderAll(); }
    }, 6000);
  }
  // 이 학생의 차례/문제가 열려 있었으면 닫고, 다음 학생에게 안전하게 넘겨요 (방 잠금 방지)
  function releaseTurnIfMine(pid) {
    var chMine = !!(B.challenge && B.challenge.playerId === pid);
    var activeMine = (B.activeId === pid);
    if (!chMine && !activeMine) return false;
    cancelAutoNext();
    hideGiantDice();
    GM.clearFx();
    if (chMine) { $('#challengeModal').hidden = true; B.challenge = null; B.result = null; }
    B.lastEvent = null;
    B.busy = false;
    if (B.phase === 'winner') return false;
    if (B.phase === 'challenge') B.phase = 'playing';
    if (B.phase !== 'playing') return false;
    var others = B.players.filter(function (x) { return x.id !== pid && x.connected !== false; });
    if (others.length) { advanceTurn(); return true; }
    return false;
  }
  /* ---------- 게임 중 학생 빼기 (선생님 전용 · 확인 → 제거 → 차례 정리) --- */
  function askKick(pid) {
    var p = findPlayer(pid);
    if (!p) return;
    if (B.busy && B.phase === 'playing') { /* 굴리는 중에도 뺄 수 있게 허용 */ }
    B.kickTarget = pid;
    var msg = $('#kickMsg');
    if (msg) msg.textContent = p.name + '님을 게임에서 뺄까요?';
    var sub = $('#kickSub');
    if (sub) sub.textContent = (p.id === B.activeId || (B.challenge && B.challenge.playerId === p.id))
      ? '지금 차례인 학생이에요. 빼면 다음 학생 차례로 바로 넘어가요!'
      : (p.connected === false ? '연결이 끊긴 학생이에요.' : '보드와 명단에서 빠지고, 그 학생 폰은 입장 화면으로 돌아가요.');
    var el = $('#kickConfirm');
    if (el) el.hidden = false;
    SFX.pop();
  }
  function closeKickConfirm() {
    B.kickTarget = null;
    var el = $('#kickConfirm'); if (el) el.hidden = true;
  }
  function kickPlayer(pid) {
    closeKickConfirm();
    var p = findPlayer(pid);
    if (!p) return;
    clearGoneTimer(pid);
    if (SFX.bgmDuck) SFX.bgmDuck(false);
    var idx = B.players.indexOf(p);
    var wasActive = (B.activeId === pid);
    var inChallenge = !!(B.challenge && B.challenge.playerId === pid);
    var wasWinner = (B.winnerId === pid);
    B.players.splice(idx, 1);
    delete B.rosterSeen[pid];
    if (B.tokenEls[pid]) { try { B.tokenEls[pid].remove(); } catch (e) { } delete B.tokenEls[pid]; }
    if (B.phase === 'lobby') assignTeams();
    try { B.rt.send({ type: 'kicked', _to: pid }); } catch (e) { }

    // 남은 학생이 0명 → 깔끔하게 로비로 (방 코드는 그대로라 다시 들어올 수 있어요)
    if (!B.players.length) {
      cancelAutoNext();
      hideGiantDice();
      GM.clearFx();
      if (B.paused) { B.paused = false; updatePauseUI(); }
      $('#challengeModal').hidden = true;
      $('#winnerModal').hidden = true;
      B.challenge = null; B.result = null; B.lastEvent = null;
      B.activeId = null; B.winnerId = null; B.busy = false;
      B.phase = 'lobby';
      broadcastState();
      renderAll();
      toast('학생이 모두 나가서 로비로 돌아왔어요. 방 코드는 그대로예요!', 2400);
      return;
    }

    // 차례 중이거나 그 학생의 문제 모달이 떠 있으면 → 모달 닫고 다음 학생 차례!
    if (inChallenge || wasActive || (B.phase === 'winner' && wasWinner)) {
      cancelAutoNext();
      hideGiantDice();
      GM.clearFx();
      $('#challengeModal').hidden = true;
      if (B.phase === 'winner') $('#winnerModal').hidden = true;
      if (B.paused) { B.paused = false; updatePauseUI(); }
      B.challenge = null; B.result = null; B.lastEvent = null;
      B.busy = false;
      var next = B.players[idx % B.players.length];
      B.phase = 'playing';
      rebuildTokens();
      setActive(next);
      broadcastState();
      renderAll();
      toast('🚪 ' + p.name + '님을 게임에서 뺐어요 — ' + next.name + '님 차례!', 2200);
      return;
    }

    // 대기 중인 학생이면 토큰만 정리
    if (B.phase !== 'lobby') rebuildTokens();
    broadcastState();
    renderAll();
    toast('🚪 ' + p.name + '님을 게임에서 뺐어요. ' + B.players.length + '명 남았어요!', 2000);
  }

  /* ======================================================================
     GAME FLOW (host authoritative)
     ====================================================================== */
  function pickWord() {
    var pool = B.pool;
    var cands = pool.filter(function (w) { return B.recent.indexOf(w.w) < 0; });
    if (!cands.length) cands = pool;
    var w = cands[Math.floor(Math.random() * cands.length)];
    B.recent.push(w.w);
    if (B.recent.length > 3) B.recent.shift();
    return w;
  }

  function startGame() {
    if (B.phase !== 'lobby' || B.busy) return;
    cancelAutoNext();
    if (B.paused) setPaused(false);
    var ready = B.players.filter(function (p) { return p.connected; });
    if (!ready.length) { toast('먼저 학생 폰이 들어와야 해요!'); return; }
    B.pool = buildPool();
    if (!B.pool.length) { toast('이 교재에 단어가 없어요!'); return; }
    SFX.warm();
    B.players = ready;
    B.players.forEach(function (p) { p.pos = 0; p.prevPos = 0; });
    assignTeams();
    B.recent = []; B.challenge = null; B.result = null; B.winnerId = null; B.lastEvent = null;
    B.activeId = null;
    B.round++;
    B.phase = 'playing';
    try { applyBgmForStart(); } catch (e) { }   // 🔀 랜덤이면 게임 시작마다 새 곡부터!
    applyBgm();          // 🎵 게임 시작하면 그때부터 노래가 나와요!
    $('#winnerModal').hidden = true;
    $('#challengeModal').hidden = true;
    showView('game');
    buildBoard();
    syncSettingsUI();
    var first = B.players[0];
    if (B.turnMode === 'random' && B.players.length > 1) {
      B.busy = true; syncSettingsUI();
      roulette().then(function (p) {
        B.busy = false;
        beginTurn(p);
      });
    } else {
      beginTurn(first);
    }
    SFX.blip();
  }
  /* 차례 시작 — 🔊 알파벳 소리 모드면 주사위 전에 알파벳 카드부터! */
  function beginTurn(p) {
    setActive(p);
    if (B.mode === 'sound') { startSoundChallenge(p); return; }
    broadcastState();
    renderAll();
  }

  async function roulette(pool) {
    var players = (pool && pool.length) ? pool : B.players;
    if (players.length <= 1) return players[0];
    var bar = $('#turnBar');
    bar.classList.add('roulette');
    var idx = Math.floor(Math.random() * players.length);
    var steps = 12 + Math.floor(Math.random() * 7);
    for (var s = 0; s < steps; s++) {
      idx = (idx + 1) % players.length;
      var p = players[idx], c = connyById(p.conny);
      $('#turnAvatar').innerHTML = '<img src="' + CONNY_SRC + c.id + '.png" alt="" class="px">';
      $('#turnWho').textContent = p.name + '님...?';
      $('#turnSub').textContent = '두구두구 두구두구...';
      SFX.tick();
      await wait(55 + s * 6);
    }
    bar.classList.remove('roulette');
    return players[idx];
  }

  function setActive(p) {
    B.activeId = p.id;
    Object.keys(B.tokenEls).forEach(function (id) {
      B.tokenEls[id].classList.toggle('active', id === p.id);
    });
    var c = connyById(p.conny);
    $('#turnAvatar').innerHTML = '<img src="' + CONNY_SRC + c.id + '.png" alt="' + c.name + '" class="px">';
    $('#turnWho').textContent = p.name + '님 차례!';
    $('#turnSub').textContent = '📱 폰에서 주사위를 위로 휙! 던져요!';
    if (p.connected === false) $('#turnSub').textContent = '⚠ 연결이 끊겼어요 — ⏭ 차례 넘기기를 눌러요';
    highlightActiveCell(p);
    syncSettingsUI();
  }
  function setTurnSub(txt) { $('#turnSub').textContent = txt; }

  async function handleRoll(msg) {
    if (B.phase !== 'playing' || B.busy || B.paused) return;
    if (!msg.playerId || msg.playerId !== B.activeId) return;
    var p = findPlayer(msg.playerId);
    if (!p) return;
    var dice = Math.max(1, Math.min(6, Math.floor(+msg.dice || 1)));
    B.busy = true; B.lastEvent = null;
    syncSettingsUI();
    $('#turnSub').textContent = '🎲 ' + dice + '! 주사위가 굴러가요...';
    await playGiantDice(p, dice);
    if (!findPlayer(p.id) || B.phase !== 'playing') { B.busy = false; syncSettingsUI(); return; }   // 굴리는 중에 빼였으면 중단
    var prev = p.pos;
    var target = Math.min(B.len, prev + dice);
    p.prevPos = prev;
    $('#turnSub').textContent = '🎲 ' + dice + ' → ' + target + '번 칸으로!';
    await hopTo(p, target);
    if (!findPlayer(p.id) || B.phase !== 'playing') { B.busy = false; syncSettingsUI(); return; }   // 이동 중에 빼였으면 중단
    highlightActiveCell(p);
    var type = cellTypeAt(target);
    if (B.mode === 'sound') {
      // 🔊 알파벳 소리 모드: 소리 통과 → 주사위 → 이동하면 끝! (단어 문제 없음)
      if (type === 'gift') {
        SFX.bonus();
        toast('🎁 소리 패스! 소리 없이 통과했어요!');
        celebrateCell(target);
        B.busy = false;
        await wait(1100);
        await advanceTurn();
        return;
      }
      B.busy = false;
      if (target === B.len) { showWinner(p); return; }
      if (type === 'star') {
        toast('🌟 한 번 더! 알파벳 소리 하나 더!', 1700);
        await wait(650);
        if (findPlayer(p.id) && B.phase === 'playing') startSoundChallenge(p);
        return;
      }
      await wait(420);
      if (findPlayer(p.id) && B.phase === 'playing') await advanceTurn();
      return;
    }
    if (type === 'gift') {
      SFX.bonus();
      toast('🎁 단어 패스! 읽지 않고 통과했어요!');
      celebrateCell(target);
      B.busy = false;
      await wait(1100);
      B.lastEvent = { kind: 'gift', playerId: p.id, dice: dice, target: target };
      await advanceTurn();
      return;
    }
    var word = pickWord();
    B.challenge = makeChallenge(p.id, word, prev, target, type, dice);
    B.phase = 'challenge';
    B.busy = false;
    openChallengeUI();
    broadcastState();
    renderAll();
  }

  /* ======================================================================
     🔊 알파벳 소리 모드 — 주사위 전에 알파벳 카드! 선생님 ⭕ 통과 / ❌ 다시
     오박 → ❌ 다시(같은 글자로 한 번 더) → ⭕ 통과 → 학생 폰 주사위 → 이동
     ====================================================================== */
  function makeSoundChallenge(pid, a) {
    return {
      playerId: pid, word: alphaWord(a), alpha: a, prev: 0, target: 0, type: 'sound', dice: 0,
      stage: 'ask', pass: null, heardLast: '', mode: 'sound', filled: 0, picked: -1, pendingJudge: null,
      tries: 0, said: false, feedback: '', nonce: ++B.chSeq
    };
  }
  function startSoundChallenge(p) {
    if (!p) return;
    B.challenge = makeSoundChallenge(p.id, pickAlpha());
    B.phase = 'challenge';
    B.result = null;
    B.lastEvent = null;
    openChallengeUI();
    broadcastState();
    renderAll();
  }
  function soundPass() {
    var ch = B.challenge;
    if (!ch || ch.mode !== 'sound' || ch.stage !== 'ask' || B.paused) return;
    var p = findPlayer(ch.playerId); if (!p) return;
    ch.stage = 'passed';
    cancelAutoNext();
    GM.clearFx();
    $('#challengeModal').hidden = true;
    if (SFX.bgmDuck) SFX.bgmDuck(false);
    B.challenge = null; B.result = null;
    B.phase = 'playing';
    B.lastEvent = { kind: 'soundPass', playerId: p.id };
    SFX.correct();
    celebrateCell(p.pos);
    burstAtToken(p, 62, 1.1);
    try { SFX.firework(); } catch (e) { }
    GM.fireworks(5);
    jumpToken(p);
    $('#turnSub').textContent = '🎉 알파벳 소리 통과! 📱 폰에서 주사위를 굴려요!';
    syncSettingsUI();
    broadcastState();
    renderAll();
    toast('⭕ 통과! ' + p.name + '님이 폰에서 주사위를 굴려요!', 1900);
  }
  function soundAgain() {
    var ch = B.challenge;
    if (!ch || ch.mode !== 'sound' || ch.stage !== 'ask' || B.paused) return;
    ch.tries = (ch.tries || 0) + 1;
    ch.feedback = 'again';
    ch.said = false;
    SFX.wrong();
    GM.shake($('#challengeModal'), 0.7);
    var p = findPlayer(ch.playerId);
    $('#turnSub').textContent = '🔁 다시! ' + (p ? p.name : '') + '님, 소리를 한 번 더!';
    refreshSoundBits();
    broadcastState();
    renderAll();
    toast('❌ 다시! ' + (p ? p.name + '님, ' : '') + '한 번 더 소리 내어 봐요!', 1700);
  }
  function soundNextAlpha() {
    var ch = B.challenge;
    if (!ch || ch.mode !== 'sound' || ch.stage !== 'ask' || B.paused) return;
    var a = pickAlpha(ch.alpha ? ch.alpha.l : '');
    ch.alpha = a; ch.word = alphaWord(a);
    ch.feedback = ''; ch.said = false; ch.tries = 0;
    ch.nonce = ++B.chSeq;
    SFX.pop();
    openChallengeUI();
    broadcastState();
    renderAll();
  }
  function soundListen() {
    var ch = B.challenge;
    if (!ch || ch.mode !== 'sound' || !ch.alpha) return;
    var a = ch.alpha;
    if (GM.playAlphaSound && GM.playAlphaSound(a.l)) return;   // 실제 음가 오디오 자산이 있으면 재생
    var m = $('#sndMsg');
    if (m) {
      m.hidden = false;
      m.innerHTML = '🔊 선생님/친구가 크게 <b>' + esc(a.ipa) + '</b> 소리를 들려주세요!' +
        (a.tip ? '<small>' + esc(a.tip) + '</small>' : '');
    }
    try { SFX.blip(); } catch (e) { }
    var card = $('#sndCard');
    if (card) { card.classList.remove('listen-pulse'); void card.offsetWidth; card.classList.add('listen-pulse'); }
  }
  function soundSetOpt(kind, val) {
    var ch = B.challenge;
    if (kind === 'case') {
      if (ALPHA_CASES.indexOf(val) < 0) return;
      B.alpha.showCase = val;
    } else if (kind === 'hint') {
      B.alpha.hint = !B.alpha.hint;
    } else if (kind === 'range') {
      if (ALPHA_RANGES.indexOf(val) < 0) return;
      B.alpha.range = val;
      if (B.phase === 'lobby') B.pool = buildPool();
    }
    if (ch && ch.mode === 'sound' && ch.stage === 'ask' && ch.alpha) {
      if (kind === 'range') {
        var inDeck = GM.alphaDeck(B.alpha.range).some(function (x) { return x.l === ch.alpha.l; });
        if (!inDeck) { ch.alpha = pickAlpha(ch.alpha.l); ch.nonce = ++B.chSeq; ch.feedback = ''; ch.said = false; }
      }
      ch.word = alphaWord(ch.alpha);
    }
    saveAlphaPrefs();
    if (B.phase === 'challenge' && ch && ch.mode === 'sound') openChallengeUI();
    broadcastState();
    renderAll();
    try { SFX.pop(); } catch (e) { }
  }
  function handleSaid(msg) {
    var ch = B.challenge;
    if (!ch || ch.mode !== 'sound' || ch.stage !== 'ask') return;
    if (msg.playerId !== ch.playerId) return;
    if (ch.said) return;
    ch.said = true; ch.feedback = '';
    try { SFX.blip(); } catch (e) { }
    refreshSoundBits();
    broadcastState();
  }

  /* ---------- 게임 옵션 마당 턴 모드/문제 준비 --------------------------- */
  function makeChallenge(pid, word, prev, target, type, dice) {
    var mode = GM.resolveMode(B.mode, word);
    if (mode === 'sound') return makeSoundChallenge(pid, pickAlpha());
    var ch = {
      playerId: pid, word: word, prev: prev, target: target, type: type, dice: dice,
      stage: 'ask', pass: null, heardLast: '', mode: mode, filled: 0, picked: -1, pendingJudge: null
    };
    if (mode === 'chunk') {
      var pz = GM.chunkOf(word.w);
      if (!pz) { ch.mode = 'spell'; var sf0 = GM.spellForm(word.w); ch.spell = { letters: sf0.letters, total: sf0.total, tiles: GM.makeTiles(sf0.letters) }; }
      else { ch.chunks = pz.chunks; ch.tiles = pz.tiles; }
    } else if (mode === 'spell') {
      var sf = GM.spellForm(word.w);
      ch.spell = { letters: sf.letters, total: sf.total, tiles: GM.makeTiles(sf.letters) };
    } else if (mode === 'meaning') {
      var mc = GM.buildChoices(word, B.pool);
      if (!mc) { ch.mode = 'spell'; var sf2 = GM.spellForm(word.w); ch.spell = { letters: sf2.letters, total: sf2.total, tiles: GM.makeTiles(sf2.letters) }; }
      else { ch.choices = mc.choices; ch.answer = mc.answer; }
    }
    return ch;
  }

  /* ---------- 🔤 스펠링: 글자가 하늘에서 쾅! 쾅! 쾅! --------------------- */
  var letterQueue = Promise.resolve();
  function spellSlotEl(idx) { return document.querySelector('#chPlay .sp-slot[data-idx="' + idx + '"]'); }
  function fillSpellSlot(idx, letter) {
    var el = spellSlotEl(idx);
    if (!el) return;
    el.textContent = String(letter || '').toUpperCase();
    el.classList.add('filled');
  }
  function clearSpellSlot(idx) {
    var el = spellSlotEl(idx);
    if (!el) return;
    el.textContent = '';
    el.classList.remove('filled');
  }
  function enqueueLetterSlam(ch, idx, letter) {
    letterQueue = letterQueue.then(function () {
      var slot = spellSlotEl(idx);
      if (!slot) return null;
      return GM.slamLetter({
        ch: letter, targetEl: slot, size: 'board', dur: 340, shakeEl: $('#challengeModal'),
        onLand: function () { fillSpellSlot(idx, letter); }
      });
    }).catch(function () { });
  }
  function handleLetter(msg) {
    var ch = B.challenge;
    if (!ch || ch.stage !== 'ask' || B.paused) return;
    if (ch.mode !== 'spell' && ch.mode !== 'chunk') return;
    if (msg.playerId !== ch.playerId) return;
    if (msg.undo) { if (ch.mode === 'spell') handleSpellUndo(msg); return; }
    /* 🐣 파닉스 청크 — 소리 덩어리를 순서대로! 틀린 조각은 그냥 무시(폰에서 흔들림 + 다시 시도) */
    if (ch.mode === 'chunk') {
      if (!ch.chunks || !ch.chunks.length) return;
      if (ch.filled >= ch.chunks.length) return;
      var wantC = ch.chunks[ch.filled];
      var gotC = String(msg.ch || '').toLowerCase();
      if (gotC !== wantC) return;
      var idxC = ch.filled;
      ch.filled++;
      fillChunkSlot(idxC, wantC);
      broadcastState();
      return;
    }
    if (!ch.spell) return;
    var letters = ch.spell.letters;
    if (ch.filled >= letters.length) return;
    var want = letters.charAt(ch.filled);
    var got = String(msg.ch || '').toLowerCase().charAt(0);
    if (got !== want) return;
    var idx = ch.filled;
    ch.filled++;
    enqueueLetterSlam(ch, idx, want);
    broadcastState();
  }
  /* 🐣 청크 칸 채우기 (보드) */
  function chunkSlotEl(idx) { return document.querySelector('#chPlay .chunk-slot[data-idx="' + idx + '"]'); }
  function fillChunkSlot(idx, chunk) {
    var el = chunkSlotEl(idx);
    if (!el) return;
    el.textContent = String(chunk || '').toLowerCase();
    el.classList.remove('filled');
    void el.offsetWidth;
    el.classList.add('filled');
    try { SFX.pop(); } catch (e) { }
  }
  function handleSpellUndo(msg) {
    var ch = B.challenge;
    if (!ch || ch.stage !== 'ask' || ch.mode !== 'spell' || !ch.spell || B.paused) return;
    if (msg.playerId !== ch.playerId) return;
    if (ch.filled <= 0) return;
    ch.filled--;
    clearSpellSlot(ch.filled);
    broadcastState();
  }

  /* ---------- 🇰🇷 뜻 고르기: 도장 쾅! ------------------------------------- */
  function handleChoice(msg) {
    var ch = B.challenge;
    if (!ch || ch.stage !== 'ask' || ch.mode !== 'meaning' || !ch.choices || B.paused) return;
    if (msg.playerId !== ch.playerId) return;
    if (typeof ch.picked === 'number' && ch.picked >= 0) return;
    var picked = +msg.picked;
    if (!(picked >= 0 && picked < ch.choices.length)) return;
    var correct = picked === ch.answer;
    ch.picked = picked;
    ch.pickedCorrect = correct;
    applyChoiceStamp(ch, picked, correct);
    broadcastState();
    setTimeout(function () {
      if (B.challenge !== ch || ch.stage !== 'ask') return;
      if (B.paused) { ch.pendingJudge = correct; return; }
      judge(correct, ch.choices[picked]);
    }, correct ? 640 : 800);
  }
  function applyChoiceStamp(ch, picked, correct) {
    var cards = document.querySelectorAll('#mnGrid .mn-card');
    for (var i = 0; i < cards.length; i++) {
      cards[i].classList.add('locked');
      if (i === picked) {
        cards[i].classList.add('picked', 'stamped', correct ? 'ok' : 'ng');
        var stEl = cards[i].querySelector('.mn-stamp');
        if (stEl) stEl.innerHTML = '<span class="st">' + (correct ? '⭕ 정답!' : '❌ 땡!') + '</span>';
      }
    }
    var card = document.querySelector('#mnGrid .mn-card[data-i="' + picked + '"]');
    if (!card) return;
    var r = card.getBoundingClientRect();
    var cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    if (correct) {
      SFX.stamp();
      GM.burst(cx, cy, 'stars', 12, Math.max(110, r.width * 0.85));
      GM.burst(cx, cy, 'hearts', 8, Math.max(90, r.width * 0.7));
    } else {
      SFX.boing();
      GM.shake($('#challengeModal'), 0.7);
      GM.puff(cx, cy, Math.min(r.width, 120), false);
    }
  }

  function handleHeard(msg) {
    var ch = B.challenge;
    if (!ch || ch.stage !== 'ask' || ch.mode !== 'speak' || msg.playerId !== ch.playerId || B.paused) return;
    ch.heardLast = String(msg.text || '').slice(0, 80);
    var el = $('#heardLine');
    if (ch.heardLast) el.innerHTML = '🎤 학생이 읽은 말: <b>“' + esc(ch.heardLast) + '”</b>';
  }
  function handleStudentResult(msg) {
    var ch = B.challenge;
    if (!ch || ch.stage !== 'ask' || B.busy) return;
    if (ch.mode === 'meaning') return;      // 뜻 고르기는 보드가 choice 로 직접 판정
    if (ch.mode === 'sound') return;        // 알파벳 소리는 선생님 ⭕통과/❌다시 만으로 판정
    if (msg.playerId !== ch.playerId) return;
    if (B.paused) {   // 잠깐 멈춤 중이면 결과를 쟁여 뒀다가 ▶ 계속 누를 때 바로 판정
      ch.pendingResult = { pass: !!msg.pass, heard: msg.heard, wrong: msg.wrong };
      return;
    }
    judge(!!msg.pass, msg.heard, msg.wrong);
  }

  /* ---------- 🎵 배경음악 (BGM) 토글 · 곡 고르기 · 일시정지/말하기 모달 연동 · 🔀 랜덤 기본 ---------- */
  var BGM_LS = 'chaeum_game_board_bgm';
  var BGM_TRACK_LS = 'chaeum_game_board_bgm_track';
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
    if (!sel || !SFX.bgmTracks) return;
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
    if (!SFX.bgmTrack) return;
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
      toast('🎵 ' + bgmTrackName(picked) + ' 로 바꿨어요!' + (SFX.bgmIsOn && SFX.bgmIsOn() ? '' : ' (게임 시작하면 나와요)'), 1500);
    }
  }
  function updateBgmBtn() {
    var btn = $('#bgmBtn'); if (!btn) return;
    var pref = !!B.bgmPref;
    var playing = SFX.bgmIsOn ? SFX.bgmIsOn() : false;
    btn.textContent = pref ? '🎵' : '🔇';
    btn.setAttribute('aria-pressed', pref ? 'true' : 'false');
    btn.title = pref ? (playing ? '배경음악 끄기' : '배경음악 켜짐 — 게임을 시작하면 나와요!') : '배경음악 켜기';
    btn.classList.toggle('on', pref);
  }
  /* 🎵 게임 노래는 '게임 중(playing/challenge)'일 때만! 로비·정지·우승 화면은 자동으로 꺼요 */
  function bgmActivePhase() { return B.phase === 'playing' || B.phase === 'challenge'; }
  function applyBgm() {
    if (!SFX.bgmEnable) return;
    var want = !!B.bgmPref && bgmActivePhase() && !B.paused;
    if (SFX.bgmIsOn && SFX.bgmIsOn() !== want) {
      if (want) { try { SFX.warm(); } catch (e) { } }
      SFX.bgmEnable(want);
    }
    updateBgmBtn();
  }
  function initBgm() {
    if (!SFX.bgmEnable) return;
    var saved = '1';
    try { saved = localStorage.getItem(BGM_LS); } catch (e) { }
    B.bgmPref = saved !== '0';
    SFX.bgmEnable(false);                  // 🎵 로비·QR 화면에서는 켜지 않아요 (게임 시작하면 켜짐)
    var savedTrack = BGM_RANDOM;
    try { savedTrack = localStorage.getItem(BGM_TRACK_LS) || BGM_RANDOM; } catch (e) { }
    // 🔀 랜덤이 기본값 — 저장된 값(구체 트랙 id 또는 'random')이 있으면 그대로 존중
    var ids = bgmTrackList().map(function (t) { return t.id; });
    bgmChoice = (savedTrack === BGM_RANDOM || ids.indexOf(savedTrack) >= 0) ? savedTrack : BGM_RANDOM;
    if (bgmChoice !== BGM_RANDOM) SFX.bgmTrack(bgmChoice);
    fillBgmTracks();
    var sel = $('#bgmTrackSel');
    if (sel) sel.addEventListener('change', function () { selectBgmTrack(sel.value); });
    updateBgmBtn();
  }
  function toggleBgm() {
    if (!SFX.bgmEnable) return;
    B.bgmPref = !B.bgmPref;
    try { localStorage.setItem(BGM_LS, B.bgmPref ? '1' : '0'); } catch (e) { }
    try { SFX.warm(); } catch (e) { }
    applyBgm();
    var nm = bgmChoiceLabel();
    if (!bgmActivePhase() || B.paused) {
      toast(B.bgmPref ? ('🎵 ' + nm + ' 준비 완료! 게임을 시작하면 나와요!') : '🔇 배경음악을 껐어요.', 1500);
    } else {
      toast(B.bgmPref ? ('🎵 ' + nm + ' 음악을 켰어요!') : '🔇 배경음악을 껐어요.', 1400);
    }
  }

  /* 🔉 iOS Safari: 배경·잠금을 갔다 돌아오면 AudioContext 가 멈춰 음악이 꺼져요.
     → 돌아오자마자(visibilitychange·pageshow·focus) + 다음 터치(pointerdown·touchstart)에 resume + BGM 재개.
     게임 중(playing/challenge)이고 🔇 음소거·⏸ 정지가 아니면 그대로 다시 들려요. */
  function resumeBgmOnReturn() {
    if (!SFX) return;
    try { applyBgm(); } catch (e) { }
    try { if (SFX.audioResume) SFX.audioResume(); } catch (e) { }
  }
  function bindBgmResumeEvents() {
    document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') resumeBgmOnReturn(); });
    window.addEventListener('pageshow', resumeBgmOnReturn);
    window.addEventListener('focus', resumeBgmOnReturn);
    document.addEventListener('pointerdown', resumeBgmOnReturn, true);
    document.addEventListener('touchstart', resumeBgmOnReturn, true);
  }

  function jumpToken(p) {
    var el = B.tokenEls[p.id];
    if (!el) return;
    el.classList.remove('jump'); void el.offsetWidth; el.classList.add('jump');
    setTimeout(function () { el.classList.remove('jump'); }, 540);
  }
  function judge(pass, heard, wrongLetter) {
    var ch = B.challenge;
    if (!ch || ch.stage !== 'ask') return;
    var p = findPlayer(ch.playerId);
    if (!p) return;
    var word = ch.word;
    var mode = ch.mode || 'speak';
    ch.stage = 'result';
    ch.pass = !!pass;
    if (heard) ch.heardLast = String(heard).slice(0, 80);
    if (wrongLetter) ch.wrongLetter = String(wrongLetter).slice(0, 1).toUpperCase();
    var icon, title, sub, nextLabel;
    var okSub = mode === 'meaning' ? (word.w + ' = ' + word.m + ' — 정확해요!')
      : (mode === 'spell' ? (word.w + ' — 스펠링 완벽!')
        : (mode === 'chunk' ? (word.w + ' — 소리 덩어리 완벽!')
          : (word.w + ' — 잘 읽었어요!')));
    if (pass) {
      SFX.correct();
      celebrateCell(p.pos);
      burstAtToken(p, 62, 1.1);
      if (mode === 'speak') {
        GM.connyDance({ size: 'board' });
      } else if (mode === 'spell' || mode === 'chunk') {
        try { SFX.firework(); } catch (e) { }
        GM.fireworks(6);
        jumpToken(p);
      } else if (mode === 'meaning') {
        var card = document.querySelector('#mnGrid .mn-card.picked');
        if (card) {
          var cr = card.getBoundingClientRect();
          GM.burst(cr.left + cr.width / 2, cr.top + cr.height / 2, 'stars', 12, Math.max(110, cr.width * 0.85));
        }
        jumpToken(p);
      }
      if (ch.target === B.len) {
        icon = '🏆'; title = '정답! 결승선 통과!'; sub = word.w + ' — 완벽해요!'; nextLabel = '🏆 우승 확인!';
      } else if (ch.type === 'star') {
        icon = '✅'; title = '정답! 통과!'; sub = '🌟 한 번 더! ' + p.name + '님이 주사위를 한 번 더!'; nextLabel = '🌟 한 번 더 던지기';
      } else {
        icon = '✅'; title = '정답! 통과!'; sub = okSub; nextLabel = '다음 차례 ▶';
      }
    } else {
      SFX.wrong();
      rollbackToken(p, ch.prev);            // 🎲 굴리기 전(출발) 칸으로 슝~ 제자리 롤백
      dropStamp(p);                          // 💥 탈락! 스탬프가 토큰 위에 탁!
      var fromTxt = ch.prev === 0 ? '출발선' : (ch.prev + '번 칸');
      icon = '💥'; title = '탈락!';
      sub = mode === 'meaning' ? ('정답은 “' + word.m + '” — 탈락! ' + fromTxt + '으로 슝~ 돌아가요!')
        : (mode === 'spell'
          ? ((ch.wrongLetter ? ('❌ “' + ch.wrongLetter + '” — 한 글자만 틀렸어요! ') : '아쉬워요! ') + '정답: ' + word.w + ' — 탈락! ' + fromTxt + '으로 슝~ 돌아가요!')
          : (mode === 'chunk'
            ? ('아쉬워요! 정답: ' + word.w + ' — 탈락! ' + fromTxt + '으로 슝~ 돌아가요!')
            : ('탈락! ' + fromTxt + '으로 슝~ 돌아가요!')));
      nextLabel = '다음 차례 ▶';
    }
    B.result = {
      playerId: p.id, pass: !!pass, word: word.w, icon: icon, title: title, sub: sub, nextLabel: nextLabel,
      mode: mode,
      finish: !!(pass && ch.target === B.len),
      star: !!(pass && ch.type === 'star' && ch.target !== B.len)
    };
    showResultUI();
    broadcastState();
    renderAll();
    // 정답이든 오답(제자리 롤백)이든 잠시 뒤 자동으로 다음 차례! (선생님이 다음 차례를 안 눌러도)
    // 말하기(마이크) 문제가 끝나면 BGM 을 원래 볼륨으로
    if (mode === 'speak' && SFX.bgmDuck) SFX.bgmDuck(false);
    if (pass) scheduleAutoNext(ch, mode === 'speak' ? 1800 : 1650);
    else scheduleAutoNext(ch, 1700);   // 롤백 슬라이드(0.52s) + 여운 ~1.2s
  }

  /* ---------- 정답 → 자동으로 다음 차례 (선생님이 다음 차례를 안 눌러도!) -- */
  function cancelAutoNext(keepPending) {
    if (B.autoNextTimer) { clearTimeout(B.autoNextTimer); B.autoNextTimer = null; }
    if (!keepPending) B.autoPending = false;
  }
  function scheduleAutoNext(ch, hold) {
    cancelAutoNext();
    if (B.paused) { B.autoPending = true; return; }
    var delay = hold || AUTO_NEXT_MS;
    function fire() {
      B.autoNextTimer = null;
      if (B.paused) { B.autoPending = true; return; }
      if (B.challenge !== ch || ch.stage !== 'result') return;
      if (B.busy) { B.autoNextTimer = setTimeout(fire, 220); return; }   // 잠깐 바쁘면 조금 뒤 다시!
      onNext();
    }
    B.autoNextTimer = setTimeout(fire, delay);
  }

  function onNext() {
    cancelAutoNext();
    if (!B.challenge || B.challenge.stage !== 'result' || B.busy) return;
    var ch = B.challenge, res = B.result;
    $('#challengeModal').hidden = true;
    if (SFX.bgmDuck) SFX.bgmDuck(false);
    GM.clearFx();
    B.challenge = null; B.result = null;
    var p = findPlayer(ch.playerId);
    if (res && res.finish && p) { showWinner(p); return; }
    if (res && res.star && p) {
      B.phase = 'playing'; B.lastEvent = null;
      setActive(p);
      toast('🌟 한 번 더! 다시 주사위를 던져요!');
      broadcastState();
      renderAll();
      return;
    }
    advanceTurn();
  }

  async function advanceTurn() {
    if (B.players.length === 0) return;
    B.phase = 'playing';
    B.challenge = null; B.result = null;
    // 연결된 학생을 우선으로 다음 차례를 골라요 (끊긴 학생에게 차례가 가서 멈추는 일 방지)
    var cands = B.players.filter(function (p) { return p.connected !== false; });
    if (!cands.length) cands = B.players.slice();
    var next = null;
    if (cands.length === 1) next = cands[0];
    else if (B.turnMode === 'seq') {
      var curIdx = -1;
      for (var i = 0; i < B.players.length; i++) if (B.players[i].id === B.activeId) curIdx = i;
      for (var step = 1; step <= B.players.length; step++) {
        var cand = B.players[(curIdx + step) % B.players.length];
        if (cand && cand.connected !== false) { next = cand; break; }
      }
      if (!next) next = cands[0];
    } else {
      B.busy = true; syncSettingsUI();
      next = await roulette(cands);
      B.busy = false;
      if (!next || !findPlayer(next.id)) next = cands[0];
    }
    if (!next) next = cands[0] || B.players[0];
    if (B.mode === 'sound') { beginTurn(next); return; }
    setActive(next);
    broadcastState();
    renderAll();
  }

  function skipTurn() {
    if (B.phase !== 'playing' || !B.activeId || B.busy || B.paused) return;
    B.lastEvent = null;
    toast('⏭ 다음 차례로 넘어가요!');
    advanceTurn();
  }

  function showWinner(p) {
    B.winnerId = p.id;
    B.phase = 'winner';
    applyBgm();           // 🏆 우승 화면에서는 노래를 꺼요!
    SFX.win();
    confettiRain(90);
    var c = connyById(p.conny);
    var td = teamDef(p.team);
    var img = $('#winImg');
    img.src = CONNY_SRC + c.id + '.png'; img.alt = c.name;
    var kick = $('#winKicker'), wt = $('#winTitle'), wn = $('#winName');
    if (kick) kick.textContent = td ? '🏆 TEAM WIN! 🏆' : '🏆 FINISH! 🏆';
    if (wt) { wt.textContent = td ? (td.emoji + ' ' + td.name + ' 우승!') : '우승!'; wt.style.color = td ? td.color : ''; }
    wn.textContent = td ? ('👑 MVP: ' + p.name + ' · ' + c.name) : (p.name + ' · ' + c.name);
    var wtEl = $('#winTeams');
    if (wtEl) {
      if (td) {
        var stats = teamStats().slice().sort(function (a, b) { return b.score - a.score || a.id - b.id; });
        wtEl.hidden = false;
        wtEl.innerHTML = stats.map(function (s) {
          return '<div class="win-team t' + s.id + (s.id === td.id ? ' champ' : '') + '" style="--tc:' + s.def.color + ';--tbg:' + s.def.bg + '">' +
            '<span class="wt-emoji">' + s.def.emoji + '</span><span class="wt-name">' + s.def.name + (s.id === td.id ? ' 🏆' : '') + '</span>' +
            '<span class="wt-score">' + s.score + '칸</span>' +
            '<span class="wt-members">' + s.members.map(function (m) { return esc(m.name); }).join(' · ') + '</span></div>';
        }).join('');
      } else { wtEl.hidden = true; wtEl.innerHTML = ''; }
    }
    var rest = B.players.filter(function (x) { return x !== p; })
      .sort(function (a, b) { return b.pos - a.pos; });
    var order = [p].concat(rest);
    var ol = $('#rankList'); ol.innerHTML = '';
    order.forEach(function (pl, i) {
      var cc = connyById(pl.conny);
      var ptd = teamDef(pl.team);
      var li = document.createElement('li');
      if (i === 0) li.className = 'first';
      li.innerHTML = '<span class="rk-pos">' + (i + 1) + '</span>' +
        '<img src="' + CONNY_SRC + cc.id + '.png" alt="" width="' + cc.w + '" height="' + cc.h + '">' +
        '<span class="rk-name">' + esc(pl.name) + ' · ' + cc.name + '</span>' +
        (ptd ? teamBadge(ptd.id, 'sm') : '') +
        '<span class="rk-pos-val">' + (pl.pos === B.len ? '🏁 완주!' : pl.pos + '번 칸') + '</span>';
      ol.appendChild(li);
    });
    $('#winnerModal').hidden = false;
    broadcastState();
    renderAll();
    setTimeout(function () { burstAtToken(p, 70, 1.3); }, 220);
  }

  function onAgain() {
    cancelAutoNext();
    if (B.paused) setPaused(false);
    hideGiantDice();
    GM.clearFx();
    $('#winnerModal').hidden = true;
    if (!B.players.length) { toLobby(); return; }
    B.winnerId = null; B.phase = 'playing'; B.round++;
    try { applyBgmForStart(); } catch (e) { }   // 🔀 랜덤이면 다시 하기에서도 새 곡!
    applyBgm();
    B.players.forEach(function (p) { p.pos = 0; p.prevPos = 0; });
    B.pool = buildPool();
    B.recent = []; B.challenge = null; B.result = null; B.lastEvent = null; B.activeId = null;
    buildBoard();
    var first = B.players[0];
    if (B.turnMode === 'random' && B.players.length > 1) {
      B.busy = true; syncSettingsUI();
      roulette().then(function (p) {
        B.busy = false; beginTurn(p);
      });
    } else {
      beginTurn(first);
    }
    SFX.blip();
  }

  function toLobby() {
    if (B.busy) return;
    cancelAutoNext();
    if (B.paused) setPaused(false);
    hideGiantDice();
    GM.clearFx();
    $('#winnerModal').hidden = true;
    $('#challengeModal').hidden = true;
    B.phase = 'lobby'; B.challenge = null; B.result = null; B.lastEvent = null;
    B.activeId = null; B.winnerId = null;
    assignTeams();
    B.players.forEach(function (p) { p.pos = 0; p.prevPos = 0; });
    applyBgm();
    showView('lobby');
    syncSettingsUI();
    renderAll();
    broadcastState();
  }

  /* ======================================================================
     TEACHER PAUSE (선생님 화면 전용 · ⏸ 정지 / ▶ 계속)
     ====================================================================== */
  function updatePauseUI() {
    var ov = $('#pauseOverlay');
    if (ov) ov.hidden = !B.paused;
    syncSettingsUI();
  }
  function setPaused(on) {
    on = !!on;
    if (B.paused === on) { updatePauseUI(); return; }
    B.paused = on;
    if (SFX.bgmPause) SFX.bgmPause(B.paused);   // 일시정지 중엔 BGM 자동 음소거
    applyBgm();
    if (B.paused) {
      // 대기 중인 자동 넘김 타이머는 멈춰 두고, 계속할 때 이어서 넘깁니다
      if (B.autoNextTimer) { clearTimeout(B.autoNextTimer); B.autoNextTimer = null; B.autoPending = true; }
    }
    updatePauseUI();
    broadcastState();
    if (B.rt) B.rt.send({ type: 'pause', paused: B.paused });
    if (!B.paused && B.autoPending) {
      B.autoPending = false;
      // 축하·롤백 결과 화면에서 멈춰 있었다면 → 계속 누르자마자 다음 차례로!
      if (B.challenge && B.challenge.stage === 'result' && B.result && !B.busy) {
        onNext();
      }
    }
    if (!B.paused && B.challenge && B.challenge.stage === 'ask' && B.challenge.pendingJudge != null) {
      var pj = B.challenge.pendingJudge;
      B.challenge.pendingJudge = null;
      judge(!!pj, B.challenge.choices ? B.challenge.choices[B.challenge.picked] : '');
    }
    if (!B.paused && B.challenge && B.challenge.stage === 'ask' && B.challenge.pendingResult) {
      var pr = B.challenge.pendingResult;
      B.challenge.pendingResult = null;
      judge(pr.pass, pr.heard, pr.wrong);
    }
  }
  function togglePause() { setPaused(!B.paused); }

  /* ======================================================================
     NEW ROOM (새 방 만들기) — 새 방 코드 + 로비/키운 초기화
     ====================================================================== */
  /* ---------- 🚪 방 닫힘 알림 (뒤로가기 · 새 방 · 탭 닫기) → 학생 폰도 같이 나가요 ---- */
  function notifyRoomClosed(reason) {
    try { if (B.rt) B.rt.send({ type: 'room_closed', reason: reason || 'closed' }); } catch (e) { }
  }
  function askNewRoom() {
    var old = $('#newRoomOld');
    if (old) old.textContent = B.room || '----';
    $('#newRoomModal').hidden = false;
  }
  function newRoom() {
    $('#newRoomModal').hidden = true;
    cancelAutoNext();
    hideGiantDice();
    GM.clearFx();
    if (B.paused) { B.paused = false; updatePauseUI(); }
    $('#challengeModal').hidden = true;
    $('#winnerModal').hidden = true;
    notifyRoomClosed('new_room');        // 학생 폰에도 "새 방이 열렸어요!" 알림이 먼저 가요
    setTimeout(doNewRoom, 180);          // 알림이 도착할 틈을 주고 새 방으로
  }
  function doNewRoom() {
    B.pool = []; B.recent = []; B.challenge = null; B.result = null; B.lastEvent = null;
    B.activeId = null; B.winnerId = null; B.busy = false;
    B.players = []; B.rosterSeen = {}; B.prevPos = {}; B.tokenEls = {}; B.cellEls = [];
    B.phase = 'lobby';
    B.autoPending = false;
    B.room = RT.newRoomCode();
    B.qrKey = '';
    applyBgm();
    connectRt();
    syncUrl();
    showView('lobby');
    renderAll();
    SFX.pop();
    toast('🔄 새 방 ' + B.room + ' 이 만들어졌어요! 새 QR을 찍어 주세요!', 2600);
  }

  /* ======================================================================
     CHALLENGE MODAL (board)
     ====================================================================== */
  function renderWord(word) {
    var el = $('#wordText');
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
  function spellPlayHTML(ch) {
    var sf = GM.spellForm(ch.word.w);
    var html = '<div class="sp-hint">';
    if (ch.word.m) html += '<span class="sp-mean">뜻: ' + esc(ch.word.m) + '</span>';
    else html += '<span class="sp-mean sd">🔊 소리를 듣고 스펠링을 맞춰요!</span>';
    html += '<button type="button" class="pix-btn ghost small" data-tts="1">🔊 발음 듣기</button></div>';
    html += '<div class="sp-slots" id="spSlots">' + GM.slotsMarkup(sf, 0) + '</div>';
    html += '<p class="sp-note">📱 학생 폰에서 글자를 누르면 여기로 쾅! 쾅! 쾅! 떨어져요!</p>';
    return html;
  }
  function chunkPlayHTML(ch) {
    var pz = { chunks: ch.chunks || [] };
    var html = '<div class="sp-hint">';
    if (ch.word.m) html += '<span class="sp-mean">뜻: ' + esc(ch.word.m) + '</span>';
    else html += '<span class="sp-mean sd">🐣 소리 덩어리를 순서대로!</span>';
    html += '<button type="button" class="pix-btn ghost small" data-tts="1">🔊 발음 듣기</button></div>';
    html += '<div class="sp-slots chunk" id="spSlots">' + GM.chunkSlotsMarkup(pz, ch.filled || 0) + '</div>';
    html += '<p class="sp-note">📱 학생 폰에서 소리 덩어리를 순서대로 톡톡!</p>';
    return html;
  }
  function meaningPlayHTML(ch) {
    var html = '<div class="sp-hint"><span class="sp-mean sd">뜻을 골라요! 📱 학생 폰에서 카드를 눌러요</span>' +
      '<button type="button" class="pix-btn ghost small" data-tts="1">🔊 발음 듣기</button></div>';
    html += '<div class="mn-grid" id="mnGrid">';
    ch.choices.forEach(function (t, i) {
      html += '<div class="mn-card" data-i="' + i + '"><span class="mn-num">' + (i + 1) + '</span>' +
        '<span class="mn-txt">' + esc(t) + '</span><span class="mn-stamp"></span></div>';
    });
    html += '</div>';
    return html;
  }
  /* ---------- 🔊 알파벳 소리 카드 (보드) ---------------------------------- */
  var lastSlamNonce = 0;
  function soundPlayHTML(ch) {
    var a = ch.alpha, c = B.alpha.showCase, hintOn = !!B.alpha.hint;
    var p = findPlayer(ch.playerId);
    var html = '<div class="snd-board">';
    html += '<div class="snd-card' + (a.vowel ? ' vowel' : '') + '" id="sndCard">' + GM.alphaHTML(a, c) + '</div>';
    html += '<div class="snd-side">';
    html += '<div class="snd-hint" id="sndHint"' + (hintOn ? '' : ' hidden') + '>' +
      '<span class="snd-hint-ipa">' + esc(a.ipa) + '</span></div>';
    html += '<p class="snd-said" id="sndSaid" hidden>🎤 <b>' + esc(p ? p.name : '') + '</b>님이 소리 냈어요!</p>';
    html += '<p class="snd-again" id="sndAgain" hidden>❌ 다시! 한 번 더 소리 내어 봐요!</p>';
    html += '<p class="snd-msg" id="sndMsg" hidden></p>';
    html += '<div class="snd-tools">' +
      '<button type="button" class="pix-btn primary snd-listen" id="sndListen">🔊 소리 듣기</button>' +
      '<button type="button" class="pix-btn ghost small snd-hint-btn' + (hintOn ? ' on' : '') + '" id="sndHintBtn" aria-pressed="' + (hintOn ? 'true' : 'false') + '">' + (hintOn ? '💡 힌트 ON' : '💡 힌트 OFF') + '</button>' +
      '<button type="button" class="pix-btn ghost small snd-next" id="sndNextAlpha">⏭ 다음 알파벳</button>' +
      '</div>';
    html += '<div class="snd-opts">' +
      '<span class="snd-opt" role="group" aria-label="글자 표시">' +
      ALPHA_CASES.map(function (x) { return '<button type="button" class="snd-opt-btn' + (c === x ? ' on' : '') + '" data-acase="' + x + '">' + esc(x) + '</button>'; }).join('') +
      '</span>' +
      '<span class="snd-opt" role="group" aria-label="알파벳 범위">' +
      [['all', 'A–Z'], ['vowel', '모음'], ['consonant', '자음']].map(function (r) { return '<button type="button" class="snd-opt-btn' + (B.alpha.range === r[0] ? ' on' : '') + '" data-arange="' + r[0] + '">' + r[1] + '</button>'; }).join('') +
      '</span>' +
      '</div>';
    html += '</div></div>';
    return html;
  }
  function refreshSoundBits() {
    var ch = B.challenge;
    if (!ch || ch.mode !== 'sound') return;
    var hint = document.getElementById('sndHint');
    if (hint) hint.hidden = !B.alpha.hint;
    var hb = document.getElementById('sndHintBtn');
    if (hb) {
      hb.textContent = B.alpha.hint ? '💡 힌트 ON' : '💡 힌트 OFF';
      hb.setAttribute('aria-pressed', B.alpha.hint ? 'true' : 'false');
      hb.classList.toggle('on', !!B.alpha.hint);
    }
    var said = document.getElementById('sndSaid');
    if (said) {
      said.hidden = !ch.said;
      if (ch.said) { var p = findPlayer(ch.playerId); var b = said.querySelector('b'); if (b && p) b.textContent = p.name; }
    }
    var again = document.getElementById('sndAgain');
    if (again) again.hidden = ch.feedback !== 'again';
    var msg = document.getElementById('sndMsg');
    if (msg && ch.feedback === 'again') msg.hidden = true;
  }
  function openChallengeUI() {
    var ch = B.challenge, p = findPlayer(ch.playerId);
    if (!ch || !p) return;
    GM.clearFx();
    var c = connyById(p.conny);
    var av = $('#chImg');
    av.src = CONNY_SRC + c.id + '.png'; av.alt = c.name;
    $('.ch-avatar').style.setProperty('--pbg', c.bg);
    $('#chName').textContent = p.name;
    var ct = $('#chTeam');
    if (ct) {
      var ctd = teamDef(p.team);
      if (ctd) {
        ct.hidden = false; ct.className = 'ch-team team-badge t' + ctd.id;
        ct.style.setProperty('--tc', ctd.color); ct.style.setProperty('--tbg', ctd.bg);
        ct.textContent = ctd.emoji + ' ' + ctd.name;
      } else ct.hidden = true;
    }
    var bonusTxt = ch.type === 'star' ? ' · 🌟 한 번 더' : (ch.type === 'finish' ? ' · 🏁 결승선!' : '');
    $('#chCell').textContent = '🎲 ' + ch.dice + ' → ' + ch.target + '번 칸' + bonusTxt;
    var sb = $('#chSound');
    if (ch.word.grp && ch.word.ipa) { sb.hidden = false; sb.textContent = ch.word.grp.replace('-', '') + ' · ' + ch.word.ipa; }
    else if (ch.word.m) {
      sb.hidden = false;
      sb.textContent = getBook(B.bookId).name + (ch.word.unitLabel ? ' · ' + ch.word.unitLabel : '');
    }
    else sb.hidden = true;
    var mode = ch.mode || 'speak';
    var mb = $('#chModeBadge');
    if (mb) {
      mb.hidden = false;
      mb.textContent = GM.modeShort(mode);
      mb.className = 'mode-badge m-' + mode;
      mb.title = B.mode === 'mix' ? ('🎲 섞기 → 이번 턴: ' + GM.modeShort(mode)) : GM.modeLabel(B.mode);
    }
    var wb = $('#chWordBox'), wm = $('#wordMean'), play = $('#chPlay');
    var passBtn = $('#passBtn'), failBtn = $('#failBtn'), tjLabel = $('#judgeRow .tj-label');
    if (mode === 'spell' || mode === 'chunk' || mode === 'sound') {
      wb.hidden = true;
    } else {
      wb.hidden = false;
      renderWord(ch.word);
      if (wm) {
        if (mode === 'meaning') { wm.hidden = true; wm.textContent = ''; }
        else if (ch.word.m) { wm.hidden = false; wm.textContent = ch.word.m; }
        else { wm.hidden = true; wm.textContent = ''; }
      }
    }
    if (play) {
      if (mode === 'spell') { play.hidden = false; play.innerHTML = spellPlayHTML(ch); }
      else if (mode === 'chunk') { play.hidden = false; play.innerHTML = chunkPlayHTML(ch); }
      else if (mode === 'meaning') { play.hidden = false; play.innerHTML = meaningPlayHTML(ch); }
      else if (mode === 'sound') { play.hidden = false; play.innerHTML = soundPlayHTML(ch); }
      else { play.hidden = true; play.innerHTML = ''; }
    }
    if (mode === 'sound') {
      if (sb) sb.hidden = true;
      $('#chCell').textContent = '📍 ' + p.pos + '번 칸 · 🔊 알파벳 소리';
      if (passBtn) passBtn.textContent = '⭕ 통과! 주사위 굴리기';
      if (failBtn) failBtn.textContent = '❌ 다시!';
      if (tjLabel) tjLabel.textContent = '선생님! 소리를 들었나요?';
    } else {
      if (passBtn) passBtn.textContent = '✅ 통과';
      if (failBtn) failBtn.textContent = '❌ 제자리';
      if (tjLabel) tjLabel.textContent = '선생님 판정';
    }
    $('#chAsk').hidden = mode !== 'speak';
    $('#chResult').hidden = true;
    $('#judgeRow').hidden = false;
    $('#heardLine').textContent = '';
    $('#challengeModal').hidden = false;
    // 🎤 말하기 문제 모달이 열려 있는 동안 BGM 을 ~0.02 로 자동 감쇠 (학생 마이크 방해 방지)
    if (SFX.bgmDuck) SFX.bgmDuck(mode === 'speak');
    if (mode === 'sound') {
      refreshSoundBits();
      var sa = ch.alpha;
      if (sa && ch.nonce !== lastSlamNonce) {
        lastSlamNonce = ch.nonce;
        var cardEl = document.getElementById('sndCard');
        setTimeout(function () {
          try { GM.slamLetter({ ch: sa.l.toUpperCase(), targetEl: cardEl, size: 'board', dur: 380 }); } catch (e) { }
        }, 40);
      }
    }
    renderLiveBar();
    renderTeamBoard();
  }
  function showResultUI() {
    var r = B.result, ch = B.challenge;
    var mode = (ch && ch.mode) || 'speak';
    $('#chAsk').hidden = true;
    if ($('#chPlay')) $('#chPlay').hidden = (mode === 'speak');
    $('#chResult').hidden = false;
    $('#judgeRow').hidden = true;
    $('#resIcon').textContent = r.icon;
    var rt = $('#resTitle');
    rt.textContent = r.title;
    rt.className = 'res-title ' + (r.pass ? 'ok' : 'ng');
    $('#resSub').textContent = r.sub;
    $('#nextBtn').textContent = r.nextLabel;
  }

  /* ======================================================================
     BOARD RENDERING (adapted from solo game.js — larger projector tokens)
     ====================================================================== */
  function tokScale() {
    var w = window.innerWidth;
    return w >= 1100 ? 1.7 : (w >= 760 ? 1.45 : 1.15);
  }
  function tokenSize(p) {
    var c = connyById(p.conny), s = tokScale();
    return { w: Math.round(c.w * s), h: Math.round(c.h * s) };
  }
  function createToken(p, layer) {
    var c = connyById(p.conny), ts = tokenSize(p);
    var el = document.createElement('div');
    el.className = 'token no-trans' + (teamDef(p.team) ? ' team-' + p.team : '');
    el.dataset.pid = p.id;
    el.style.width = ts.w + 'px';
    el.style.height = ts.h + 'px';
    el.style.setProperty('--cc', c.color);
    el.innerHTML = '<div class="tok-inner" style="--cc:' + c.color + '">' +
      '<span class="tok-shadow"></span>' +
      '<img src="' + CONNY_SRC + c.id + '.png" alt="' + c.name + '" style="width:' + ts.w + 'px;height:' + ts.h + 'px" draggable="false">' +
      '<span class="tok-badge">' + esc(p.name.slice(0, 1)) + '</span></div>';
    layer.appendChild(el);
    return el;
  }
  function buildBoard() {
    var board = $('#board');
    var total = B.len + 1;
    var cols = window.innerWidth < 760 ? 5 : 7;
    board.style.setProperty('--cols', cols);
    board.innerHTML = '';
    var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', 'board-path');
    svg.setAttribute('aria-hidden', 'true');
    board.appendChild(svg);
    B.cellEls = [];
    for (var k = 0; k < total; k++) {
      var row = Math.floor(k / cols);
      var col = (row % 2 === 0) ? (k % cols) : (cols - 1 - (k % cols));
      var type = cellTypeAt(k);
      var cell = document.createElement('div');
      cell.className = 'cell t' + ((k + row * 2) % 6) + ' c-' + type;
      cell.style.gridRow = String(row + 1);
      cell.style.gridColumn = String(col + 1);
      cell.dataset.pos = String(k);
      if (type === 'start') cell.innerHTML = SVG.flag + '<span class="lbl">START</span>';
      else if (type === 'finish') cell.innerHTML = SVG.trophy + '<span class="lbl">FINISH</span>';
      else if (type === 'star') cell.innerHTML = SVG.star + '<span class="lbl">한 번 더</span>';
      else if (type === 'gift') cell.innerHTML = SVG.gift + '<span class="lbl">' + (B.mode === 'sound' ? '소리 패스' : '단어 패스') + '</span>';
      else cell.innerHTML = '<span class="num">' + k + '</span>';
      board.appendChild(cell);
      B.cellEls.push(cell);
    }
    var layer = document.createElement('div');
    layer.className = 'token-layer';
    layer.id = 'tokenLayer';
    board.appendChild(layer);
    B.tokenEls = {};
    B.players.forEach(function (p) { B.tokenEls[p.id] = createToken(p, layer); });
    requestAnimationFrame(function () {
      drawPath();
      placeAllTokens(true);
      var act = B.activeId && findPlayer(B.activeId);
      if (act) {
        highlightActiveCell(act);
        if (B.tokenEls[act.id]) B.tokenEls[act.id].classList.add('active');
      }
    });
  }
  function syncTokens() {
    var layer = $('#tokenLayer');
    if (!layer) return;
    var needRebuild = false;
    if (Object.keys(B.tokenEls).length !== B.players.length) needRebuild = true;
    if (!needRebuild) {
      for (var i = 0; i < B.players.length; i++) if (!B.tokenEls[B.players[i].id]) { needRebuild = true; break; }
    }
    if (needRebuild) {
      layer.innerHTML = '';
      B.tokenEls = {};
      B.players.forEach(function (p) { B.tokenEls[p.id] = createToken(p, layer); });
      requestAnimationFrame(function () { drawPath(); placeAllTokens(true); });
    }
  }
  function rebuildTokens() {
    var layer = $('#tokenLayer');
    if (!layer) return;
    layer.innerHTML = '';
    B.tokenEls = {};
    B.players.forEach(function (p) { B.tokenEls[p.id] = createToken(p, layer); });
    requestAnimationFrame(function () { drawPath(); placeAllTokens(true); });
  }

  function cellFootPos(pos, p, spread, dy) {
    var cell = B.cellEls[pos];
    if (!cell) return { x: 0, y: 0 };
    var ts = tokenSize(p);
    var cx = cell.offsetLeft + cell.offsetWidth / 2 + (spread || 0);
    var bottom = cell.offsetTop + cell.offsetHeight - 3 + (dy || 0);
    return { x: cx - ts.w / 2, y: bottom - ts.h };
  }
  function moveTokenEl(p, x, y, dur) {
    var el = B.tokenEls[p.id];
    if (!el) return;
    el.style.transitionDuration = (dur == null ? 160 : dur) + 'ms';
    el.style.transform = 'translate3d(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px,0)';
  }
  function placeAllTokens(instant) {
    var groups = {};
    B.players.forEach(function (p) { (groups[p.pos] = groups[p.pos] || []).push(p); });
    Object.keys(groups).forEach(function (posStr) {
      var pos = +posStr, arr = groups[posStr], cell = B.cellEls[pos];
      if (!cell) return;
      var n = arr.length;
      arr.forEach(function (p, i) {
        var spread = n > 1 ? Math.min(cell.offsetWidth * 0.3, 26) * (i - (n - 1) / 2) : 0;
        var dy = n > 1 ? ((i % 3) - 1) * 5 : 0;
        var fp = cellFootPos(pos, p, spread, dy);
        var el = B.tokenEls[p.id];
        if (!el) return;
        if (instant) {
          el.classList.add('no-trans');
          moveTokenEl(p, fp.x, fp.y, 0);
          void el.offsetWidth;
          requestAnimationFrame(function () { el.classList.remove('no-trans'); });
        } else {
          moveTokenEl(p, fp.x, fp.y, 180);
        }
      });
    });
  }
  function drawPath() {
    var board = $('#board');
    var svg = board.querySelector('.board-path');
    if (!svg || !B.cellEls.length) return;
    var W = board.clientWidth, H = board.clientHeight;
    svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
    var pts = [];
    for (var k = 0; k <= B.len; k++) {
      var c = B.cellEls[k];
      pts.push((c.offsetLeft + c.offsetWidth / 2).toFixed(1) + ',' + (c.offsetTop + c.offsetHeight / 2).toFixed(1));
    }
    var d = 'M' + pts.join(' L');
    var cw = B.cellEls[0].offsetWidth || 60;
    var w1 = Math.max(14, cw * 0.56);
    svg.innerHTML =
      '<path d="' + d + '" fill="none" stroke="#3B2A20" stroke-width="' + (w1 + 9) + '" stroke-linecap="round" stroke-linejoin="round" opacity=".9"/>' +
      '<path d="' + d + '" fill="none" stroke="#F1D9A6" stroke-width="' + w1 + '" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<path d="' + d + '" fill="none" stroke="#C9A36B" stroke-width="' + Math.max(2, cw * 0.075) + '" stroke-dasharray="' + Math.max(4, cw * 0.11) + ' ' + Math.max(6, cw * 0.17) + '" stroke-linecap="round" stroke-linejoin="round"/>';
  }
  function highlightActiveCell(p) {
    B.cellEls.forEach(function (el) { el.classList.remove('lit'); el.style.removeProperty('--cc'); });
    var cell = B.cellEls[p.pos];
    if (!cell) return;
    var c = connyById(p.conny);
    cell.style.setProperty('--cc', c.color);
    cell.classList.add('lit');
  }
  function celebrateCell(pos) {
    var cell = B.cellEls[pos];
    if (!cell) return;
    cell.classList.remove('celebrate');
    void cell.offsetWidth;
    cell.classList.add('celebrate');
    setTimeout(function () { cell.classList.remove('celebrate'); }, 620);
  }

  async function hopTo(p, target) {
    for (var k = p.pos + 1; k <= target; k++) {
      var fp = cellFootPos(k, p);
      moveTokenEl(p, fp.x, fp.y, 150);
      SFX.hop();
      await wait(170);
    }
    p.pos = target;
    placeAllTokens(false);
  }
  function rollbackToken(p, toPos) {
    var fp = cellFootPos(toPos, p);
    var el = B.tokenEls[p.id];
    p.pos = toPos;
    if (!el) return;
    el.classList.add('rollback', 'slideback');
    el.style.transitionDuration = '520ms';
    el.style.transform = 'translate3d(' + fp.x.toFixed(1) + 'px,' + fp.y.toFixed(1) + 'px,0)';
    setTimeout(function () { el.classList.remove('rollback', 'slideback'); }, 560);
    setTimeout(function () {
      placeAllTokens(false);
      if (B.activeId === p.id) highlightActiveCell(p);
    }, 570);
  }
  /* ---------- 💥 탈락! 토큰 위에 떠오르는 스탬프 (제자리 롤백과 함께) ------- */
  function dropStamp(p) {
    var el = B.tokenEls[p.id];
    if (!el) return;
    var r = el.getBoundingClientRect();
    var s = document.createElement('div');
    s.className = 'drop-stamp';
    s.setAttribute('aria-hidden', 'true');
    s.textContent = '탈락!';
    s.style.left = (r.left + r.width / 2).toFixed(1) + 'px';
    s.style.top = (r.top + r.height * 0.25).toFixed(1) + 'px';
    document.body.appendChild(s);
    setTimeout(function () { try { s.remove(); } catch (e) { } }, 1300);
  }

  /* ---------- dice on the turn bar ---------------------------------------- */
  var DICE_PIPS = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
  function buildDice() {
    var d = $('#bDice');
    d.innerHTML = '';
    for (var i = 0; i < 9; i++) d.appendChild(document.createElement('i'));
    showDie(1);
  }
  function showDie(n) {
    var pips = DICE_PIPS[n] || [];
    var kids = $('#bDice').children;
    for (var i = 0; i < kids.length; i++) kids[i].classList.toggle('on', pips.indexOf(i) >= 0);
  }
  /* ---------- giant center-screen dice throw (student roll) ---------------- */
  function showGiantDie(n) {
    var pips = DICE_PIPS[n] || [];
    var kids = $('#giantDice').children;
    for (var i = 0; i < kids.length; i++) kids[i].classList.toggle('on', pips.indexOf(i) >= 0);
  }
  var giantTimers = [];
  function giantLater(fn, ms) {
    var t = setTimeout(fn, ms); giantTimers.push(t); return t;
  }
  function hideGiantDice() {
    giantTimers.forEach(function (t) { clearTimeout(t); clearInterval(t); });
    giantTimers = [];
    var ov = $('#diceOverlay'); if (!ov) return;
    ov.classList.remove('out');
    ov.hidden = true;
    var g = $('#giantDice'); if (g) g.className = 'b-dice-giant';
    var num = $('#diceNum'); if (num) num.className = 'b-dice-num';
    var ring = $('#diceRing'); if (ring) ring.className = 'b-dice-ring';
    var d = $('#bDice'); if (d) d.classList.remove('rolling');
  }
  async function playGiantDice(p, finalFace) {
    var ov = $('#diceOverlay'), g = $('#giantDice'), num = $('#diceNum'), ring = $('#diceRing');
    if (!ov || !g) return;
    var c = connyById(p.conny);
    var img = $('#diceWhoImg');
    if (img) { img.src = CONNY_SRC + c.id + '.png'; img.alt = c.name; }
    var nm = $('#diceWhoName');
    if (nm) nm.textContent = '🎲 ' + p.name + '님이 주사위를 던졌어요!';
    hideGiantDice();
    var who = $('.b-dice-who');
    if (who) { who.style.animation = 'none'; void who.offsetWidth; who.style.animation = ''; }
    ov.hidden = false;
    showGiantDie(1 + Math.floor(Math.random() * 6));
    g.className = 'b-dice-giant fly';
    num.className = 'b-dice-num';
    ring.className = 'b-dice-ring';
    // 작은 턴바 주사위도 같이 굴러가요
    var d = $('#bDice');
    d.classList.remove('landed'); d.classList.add('rolling');
    SFX.diceRattle();
    // ~750ms: 아래에서 솟구쳐 올라와 통통 튀며 면이 마구 바뀌어요
    var spin = setInterval(function () {
      var n = 1 + Math.floor(Math.random() * 6);
      showGiantDie(n); showDie(n);
    }, 62);
    giantTimers.push(spin);
    // 탭이 숨겨져도 절대 보드를 못 막게: 6초 뒤 강제로 내려요
    giantLater(hideGiantDice, 6000);
    await wait(520);
    g.classList.remove('fly');
    void g.offsetWidth;
    g.classList.add('rattle');
    await wait(230);
    clearInterval(spin);
    showGiantDie(finalFace); showDie(finalFace);
    g.classList.remove('rattle');
    void g.offsetWidth;
    g.classList.add('land');
    d.classList.remove('rolling'); d.classList.add('landed');
    giantLater(function () { d.classList.remove('landed'); }, 460);
    num.textContent = '🎉 ' + finalFace + '!';
    num.classList.add('go');
    ring.classList.add('go');
    SFX.land();
    confetti.burst(window.innerWidth / 2, window.innerHeight * 0.46, 54, 1.15);
    await wait(900);
    ov.classList.add('out');
    await wait(240);
    hideGiantDice();
  }

  /* ======================================================================
     RENDER
     ====================================================================== */
  function showView(which) {
    $('#lobbyView').hidden = which !== 'lobby';
    $('#gameView').hidden = which !== 'game';
  }
  function renderAll() {
    syncSettingsUI();
    if (B.phase === 'lobby') {
      showView('lobby');
      renderLobby();
    } else {
      showView('game');
      renderGame();
    }
  }
  function renderLobby() {
    renderQR();
    $('#roomCode').textContent = B.room;
    var list = $('#rosterList');
    list.innerHTML = '';
    var aliveSeen = {};
    B.players.forEach(function (p) {
      aliveSeen[p.id] = true;
      var c = connyById(p.conny);
      var isNew = !B.rosterSeen[p.id];
      B.rosterSeen[p.id] = true;
      var el = document.createElement('div');
      el.className = 'b-player' + (isNew ? ' pop' : '') + (p.connected ? '' : ' offline');
      el.style.setProperty('--cbg', c.bg);
      el.style.setProperty('--cc', c.color);
      el.innerHTML = '<img src="' + CONNY_SRC + c.id + '.png" alt="' + c.name + '">' +
        '<div class="bp-text"><span class="bp-name">' + esc(p.name) + (teamDef(p.team) ? teamBadge(p.team, 'sm') : '') + '</span>' +
        '<span class="bp-sub">' + c.name + ' · ' + (p.connected ? '연결됨' : '연결 끊김') + '</span></div>' +
        '<button type="button" class="bp-x" aria-label="' + esc(p.name) + ' 내보내기" title="내보내기">✕</button>';
      el.querySelector('.bp-x').addEventListener('click', function () { kickPlayer(p.id); });
      list.appendChild(el);
    });
    for (var k in B.rosterSeen) if (!aliveSeen[k]) delete B.rosterSeen[k];
    $('#rosterEmpty').hidden = B.players.length > 0;
    $('#rosterCount').textContent = B.players.length + '/' + MAX_PLAYERS;
    var connectedN = B.players.filter(function (p) { return p.connected; }).length;
    $('#startBtn').disabled = connectedN === 0;
    $('#startHint').textContent = connectedN === 0
      ? '학생 폰에서 QR을 찍어 들어오세요!'
      : '준비 완료! ' + connectedN + '명과 게임을 시작해요!';
  }
  function liveChipsHTML() {
    var html = '';
    B.players.forEach(function (p) {
      var c = connyById(p.conny);
      var td = teamDef(p.team);
      html += '<div class="b-live-chip' + (p.id === B.activeId ? ' active' : '') + (p.id === B.winnerId ? ' win' : '') + (p.connected === false ? ' offline' : '') + (td ? ' team-' + td.id : '') + '"' +
        ' style="--cbg:' + c.bg + ';--cc:' + c.color + (td ? ';--tc:' + td.color + ';--tbg:' + td.bg : '') + '">' +
        '<img src="' + CONNY_SRC + c.id + '.png" alt="">' +
        (td ? '<span class="lc-team">' + td.emoji + ' ' + td.short + '</span>' : '') +
        '<span class="lc-name">' + esc(p.name) + '</span>' +
        '<span class="lc-pos">' + (p.pos === B.len ? '🏁 완주' : p.pos + '칸') + '</span>' +
        (p.id === B.activeId ? '<span class="lc-turn">차례</span>' : '') +
        (p.connected === false ? '<span class="lc-off">끊김</span>' : '') +
        '<button type="button" class="lc-x" data-kick="' + esc(p.id) + '" aria-label="' + esc(p.name) + ' 게임에서 빼기" title="게임에서 빼기">✕</button>' +
        '</div>';
    });
    return html;
  }
  function renderLiveBar() {
    var bar = $('#liveBar');
    var mod = $('#liveBarModal');
    var show = (B.phase !== 'lobby' && B.players.length > 0);
    var html = show ? liveChipsHTML() : '';
    if (bar) { bar.hidden = !show; bar.innerHTML = html; }
    if (mod) {
      var modalOpen = show && !$('#challengeModal').hidden;
      mod.hidden = !modalOpen;
      mod.innerHTML = modalOpen ? '<span class="b-live-lab">참가 학생</span>' + html : '';
    }
  }
  /* ---------- ⚔️ 팀전 실시간 팀 점수판 -------------------------------------- */
  function teamStats() {
    if (!(B.teamCount > 0)) return [];
    var out = [];
    for (var t = 0; t < B.teamCount; t++) {
      var d = teamDef(t); if (!d) continue;
      var members = B.players.filter(function (p) { return p.team === t; });
      if (!members.length) continue;
      var score = members.reduce(function (a, p) { return a + (p.pos || 0); }, 0);
      out.push({ id: t, def: d, members: members, score: score, max: Math.max(1, B.len * members.length) });
    }
    return out;
  }
  function teamBoardHTML() {
    var stats = teamStats();
    if (!stats.length) return '';
    var top = 0;
    stats.forEach(function (s) { if (s.score > top) top = s.score; });
    var html = '<div class="tb-head"><span class="tb-title">⚔️ 팀 점수판</span>' +
      '<span class="tb-rule">팀 점수 = 팀원 칸 수 합 · 먼저 결승선에 닿은 학생의 팀이 우승, 그 학생이 MVP!</span></div><div class="tb-rows">';
    stats.forEach(function (s) {
      var lead = top > 0 && s.score === top;
      var pct = Math.max(0, Math.min(100, Math.round(s.score / s.max * 100)));
      html += '<div class="tb-card t' + s.id + (lead ? ' lead' : '') + '" style="--tc:' + s.def.color + ';--tbg:' + s.def.bg + '">' +
        '<span class="tb-emoji">' + s.def.emoji + '</span>' +
        '<span class="tb-name">' + s.def.name + '</span>' +
        '<span class="tb-score">' + s.score + '<small>칸</small></span>' +
        (lead ? '<span class="tb-crown" aria-label="1등">👑</span>' : '') +
        '<span class="tb-bar"><i style="width:' + pct + '%"></i></span>' +
        '<span class="tb-members">' + s.members.map(function (p) { return esc(p.name) + ' ' + (p.pos === B.len ? '🏁' : p.pos); }).join(' · ') + '</span>' +
        '</div>';
    });
    html += '</div>';
    return html;
  }
  function renderTeamBoard() {
    var el = $('#teamBoard');
    if (!el) return;
    if (!(B.teamCount > 0) || B.phase === 'lobby') { el.hidden = true; el.innerHTML = ''; return; }
    el.hidden = false;
    el.innerHTML = teamBoardHTML();
  }
  function renderGame() {
    renderLiveBar();
    renderTeamBoard();
    syncTokens();
    var act = B.activeId && findPlayer(B.activeId);
    if (!act && B.phase === 'playing' && !B.busy) {
      $('#turnWho').textContent = '차례를 정하는 중...';
      $('#turnSub').textContent = '두구두구 두구두구...';
    }
  }

  /* ======================================================================
     TOAST + CONFETTI + TTS (same as solo)
     ====================================================================== */
  function toast(msg, ms) {
    var t = $('#toast');
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(B.toastTimer);
    B.toastTimer = setTimeout(function () { t.hidden = true; }, ms || 1900);
  }

  var confetti = (function () {
    var cv = $('#confetti');
    var ctx = cv.getContext('2d');
    var parts = [], raf = null;
    var COLORS = ['#E5484D', '#FFC93C', '#2FC3A4', '#3E6BFF', '#FF6FA5', '#FF8A2B', '#8A5CF6', '#FFF7E3'];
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
          w: 6 + Math.random() * 7, h: 6 + Math.random() * 7,
          c: COLORS[(Math.random() * COLORS.length) | 0],
          rot: Math.random() * 6, vr: (Math.random() - 0.5) * 0.4,
          life: 80 + Math.random() * 45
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
  function confettiRain(n) { confetti.rain(n); }
  function burstAtToken(p, n, power) {
    var el = B.tokenEls[p.id];
    if (!el) return;
    var r = el.getBoundingClientRect();
    confetti.burst(r.left + r.width / 2, r.top + r.height * 0.45, n || 40, power || 1);
  }

  var voices = [];
  function loadVoices() { try { voices = window.speechSynthesis.getVoices() || []; } catch (e) { voices = []; } }
  if ('speechSynthesis' in window) {
    loadVoices();
    try { window.speechSynthesis.addEventListener('voiceschanged', loadVoices); } catch (e) { }
  }
  function speak(text) {
    if (!('speechSynthesis' in window)) return;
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

  /* ======================================================================
     EVENTS + INIT
     ====================================================================== */
  function copyLink() {
    var url = joinUrl();
    var done = function () { toast('🔗 학생 참가 링크가 복사됐어요!'); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(done).catch(function () { fallbackCopy(url, done); });
    } else fallbackCopy(url, done);
  }
  function fallbackCopy(text, cb) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      document.execCommand('copy'); ta.remove(); cb();
    } catch (e) { toast('복사가 안 돼요. 링크를 길게 눌러 복사해 주세요.'); }
  }

  var resizeTimer = null;
  function onResize() {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () {
      if (B.phase === 'lobby') return;
      var act = B.activeId && findPlayer(B.activeId);
      buildBoard();
      if (act) highlightActiveCell(act);
      if (B.challenge && B.challenge.stage === 'ask') { /* modal unchanged */ }
    }, 180);
  }

  function bindEvents() {
    $('#selBook').addEventListener('change', function () {
      if (B.phase !== 'lobby') return;
      B.bookId = this.value; B.unitMode = 'ALL';
      fillUnitSelect();
      saveSettings(); syncUrl(); renderAll(); broadcastState();
    });
    $('#selUnit').addEventListener('change', function () {
      if (B.phase !== 'lobby') return;
      B.unitMode = this.value;
      saveSettings(); syncUrl(); renderAll(); broadcastState();
    });
    $('#selLen').addEventListener('change', function () {
      if (B.phase !== 'lobby') return;
      B.len = +this.value;
      saveSettings(); syncUrl(); renderAll(); broadcastState();
    });
    var selMode = $('#selMode');
    if (selMode) selMode.addEventListener('change', function () {
      if (B.phase !== 'lobby') { this.value = B.mode; return; }
      B.mode = GM.normMode(this.value);
      saveSettings(); syncUrl(); renderAll(); broadcastState();
      SFX.pop();
      toast('🎮 게임 옵션: ' + GM.modeLabel(B.mode), 1800);
    });
    var selTeam = $('#selTeam');
    if (selTeam) selTeam.addEventListener('change', function () {
      if (B.phase !== 'lobby') { this.value = String(B.teamCount || 0); return; }
      var v = +this.value;
      B.teamCount = [0, 2, 3, 4].indexOf(v) >= 0 ? v : 0;
      assignTeams();
      saveSettings(); syncUrl(); renderAll(); broadcastState();
      SFX.pop();
      toast(B.teamCount > 0 ? ('⚔️ 팀전 ' + B.teamCount + '팀! 입장 순서대로 팀이 나뉘어요!') : '👤 개인전으로 바꿨어요!', 1800);
    });
    var tLink = $('#tLink');
    if (tLink) tLink.addEventListener('click', function (e) {
      e.preventDefault();
      notifyRoomClosed('closed');
      var href = this.href;
      setTimeout(function () { location.href = href; }, 160);
    });
    // 🏠 플레이그라운드로 나가기: 학생 폰 전부 room_closed 로 정리한 뒤 이동
    var hallLink = $('#hallLink');
    if (hallLink) hallLink.addEventListener('click', function (e) {
      e.preventDefault();
      notifyRoomClosed('closed');
      var href = this.href;
      setTimeout(function () { location.href = href; }, 160);
    });
    window.addEventListener('pagehide', function () { notifyRoomClosed('closed'); });
    window.addEventListener('beforeunload', function () { notifyRoomClosed('closed'); });
    var chPlay = $('#chPlay');
    if (chPlay) chPlay.addEventListener('click', function (e) {
      if (e.target.closest('[data-tts]')) { if (B.challenge) speak(B.challenge.word.say); return; }
      if (e.target.closest('#sndListen')) { soundListen(); return; }
      if (e.target.closest('#sndHintBtn')) { soundSetOpt('hint'); return; }
      if (e.target.closest('#sndNextAlpha')) { soundNextAlpha(); return; }
      var ac = e.target.closest('[data-acase]');
      if (ac) { soundSetOpt('case', ac.dataset.acase); return; }
      var ar = e.target.closest('[data-arange]');
      if (ar) { soundSetOpt('range', ar.dataset.arange); return; }
      if (e.target.closest('#sndCard')) { soundListen(); return; }
    });
    var chPause = $('#chPauseBtn');
    if (chPause) chPause.addEventListener('click', function () { if (B.phase !== 'lobby') togglePause(); });
    $('#modeWrap').addEventListener('click', function (e) {
      var b = e.target.closest('.b-mode-btn');
      if (!b || B.phase !== 'lobby') return;
      B.turnMode = b.dataset.mode;
      saveSettings(); syncUrl(); renderAll(); broadcastState();
      SFX.pop();
    });
    $('#startBtn').addEventListener('click', startGame);
    $('#copyLinkBtn').addEventListener('click', copyLink);
    $('#passBtn').addEventListener('click', function () {
      if (B.challenge && B.challenge.mode === 'sound') { soundPass(); return; }
      judge(true);
    });
    $('#failBtn').addEventListener('click', function () {
      if (B.challenge && B.challenge.mode === 'sound') { soundAgain(); return; }
      judge(false);
    });
    $('#ttsBtn').addEventListener('click', function () { if (B.challenge) speak(B.challenge.word.say); });
    $('#nextBtn').addEventListener('click', onNext);
    $('#againBtn').addEventListener('click', onAgain);
    $('#lobbyBtn').addEventListener('click', toLobby);
    $('#skipBtn').addEventListener('click', skipTurn);
    $('#toLobbyBtn').addEventListener('click', toLobby);
    $('#pauseBtn').addEventListener('click', togglePause);
    $('#resumeBtn').addEventListener('click', function () { setPaused(false); });
    $('#newRoomBtn').addEventListener('click', askNewRoom);
    var bgmBtn = $('#bgmBtn');
    if (bgmBtn) bgmBtn.addEventListener('click', toggleBgm);
    $('#newRoomNo').addEventListener('click', function () { $('#newRoomModal').hidden = true; });
    $('#newRoomYes').addEventListener('click', newRoom);
    window.addEventListener('resize', onResize);
    document.addEventListener('click', function (e) {
      var b = e.target.closest && e.target.closest('.lc-x[data-kick]');
      if (!b) return;
      e.preventDefault();
      askKick(b.dataset.kick);
    });
    var kNo = $('#kickNo'), kYes = $('#kickYes'), kOv = $('#kickConfirm');
    if (kNo) kNo.addEventListener('click', closeKickConfirm);
    if (kYes) kYes.addEventListener('click', function () { if (B.kickTarget) kickPlayer(B.kickTarget); });
    if (kOv) kOv.addEventListener('click', function (e) { if (e.target === this) closeKickConfirm(); });
    window.addEventListener('keydown', function (e) { if (e.key === 'Escape' && B.kickTarget) closeKickConfirm(); });
    document.addEventListener('pointerdown', function () { try { SFX.warm(); } catch (e) { } }, { once: true });
  }

  function init() {
    MODE_NOTE_BASE = $('#modeNote') ? $('#modeNote').innerHTML : '';
    loadSettings();
    initBgm();
    bindBgmResumeEvents();
    fillBookSelect();
    fillUnitSelect();
    fillLenSelect();
    fillModeSelect();
    fillTeamSelect();
    buildDice();
    bindEvents();
    syncUrl();
    connectRt();
    renderAll();

    // debug / QA hooks
    window.__board = {
      B: B, publicState: publicState, judge: judge, onNext: onNext,
      handleLetter: handleLetter, handleChoice: handleChoice, handleSpellUndo: handleSpellUndo,
      makeChallenge: makeChallenge, spellSlotEl: spellSlotEl,
      startGame: startGame, onAgain: onAgain, toLobby: toLobby,
      askKick: askKick, kickPlayer: kickPlayer, renderLiveBar: renderLiveBar,
      toggleBgm: toggleBgm, setBgm: function (on) { B.bgmPref = !!on; try { localStorage.setItem(BGM_LS, B.bgmPref ? '1' : '0'); } catch (e) { } applyBgm(); },
      selectBgmTrack: selectBgmTrack, applyBgm: applyBgm, bgmPref: function () { return B.bgmPref; },
      setPaused: setPaused, togglePause: togglePause, newRoom: newRoom, doNewRoom: doNewRoom,
      assignTeams: assignTeams, teamBoardHTML: teamBoardHTML, renderTeamBoard: renderTeamBoard,
      notifyRoomClosed: notifyRoomClosed, showWinner: showWinner,
      joinUrl: joinUrl, getTransport: function () { return B.rt; },
      renderAll: renderAll, broadcastState: broadcastState, advanceTurn: advanceTurn, roulette: roulette,
      rebuildTokens: rebuildTokens,
      soundPass: soundPass, soundAgain: soundAgain, soundNextAlpha: soundNextAlpha, soundListen: soundListen,
      soundSetOpt: soundSetOpt, startSoundChallenge: startSoundChallenge, pickAlpha: pickAlpha, beginTurn: beginTurn,
      handleRoll: handleRoll, handleSaid: handleSaid,
      chunkSlotEl: chunkSlotEl, fillChunkSlot: fillChunkSlot
    };
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
