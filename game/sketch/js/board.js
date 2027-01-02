/*!
 * 스피드 스케치 (그림으로 말해요!) · 칠판 보드 (host / game master)
 * ------------------------------------------------------------
 * - 방 생성(room code) · 로비(설정/입장 현황) · 게임 진행(라운드/타이머/점수) ·
 *   정답 공개 · 일시정지(정지) · 결과 · 새 방 · ← 설정(room_closed 동시 퇴장)
 * - 점수 규칙 : 첫 번째 정답자 +2점 · 이후 정답자 +1점 · 출제자(누군가 맞혔을 때) +1점
 * - 게임 방식 : 개인전 / 팀전(2·3·4팀) · 제한시간 45/60/90초 · 객관식 4지선다 / 직접 쓰기
 * - 단어 데이터 : window.CHAEUM_GAME_WORDS (books → units → words) 어댑터
 *   · m(한국어 뜻)이 있을 때만 뜻 힌트, 없으면 grp/ipa 보조 표기
 *   · "단일 영단어만 출제" 토글 (/^[A-Za-z]+$/)
 * - 개인정보·DB 저장 0건
 */
(function () {
  'use strict';

  /* ---------------- 유틸 ---------------- */
  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };
  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function now() { return Date.now(); }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function shuffle(arr) {
    for (var i = arr.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    }
    return arr;
  }

  var Icons = window.SketchIcons;
  var Bgm = window.SketchBgm;
  var Net = window.SketchNet;

  /* ---------------- 단어 덱 어댑터 (window.CHAEUM_GAME_WORDS) ---------------- */
  var SINGLE_WORD_RE = /^[A-Za-z]+$/;

  function allBooks() {
    var root = window.CHAEUM_GAME_WORDS;
    if (!root || !Array.isArray(root.books)) return [];
    return root.books;
  }
  function findBook(id) {
    var books = allBooks();
    for (var i = 0; i < books.length; i++) if (books[i].id === id) return books[i];
    return null;
  }
  function bookUnits(book) {
    return book && Array.isArray(book.units) ? book.units : [];
  }
  function flattenUnits(units, unitIdOnly) {
    var out = [];
    (units || []).forEach(function (u) {
      if (!u || !Array.isArray(u.words)) return;
      if (unitIdOnly && u.id !== unitIdOnly) return;
      u.words.forEach(function (w) {
        if (!w || !w.w) return;
        out.push({
          w: String(w.w),
          say: w.say ? String(w.say) : String(w.w),
          m: w.m ? String(w.m) : '',
          grp: w.grp ? String(w.grp) : '',
          ipa: w.ipa ? String(w.ipa) : '',
          unitId: u.id || ''
        });
      });
    });
    return out;
  }
  function dedupePool(list) {
    var seen = {}, out = [];
    list.forEach(function (it) {
      var k = it.w.toLowerCase();
      if (seen[k]) return;
      seen[k] = 1;
      out.push(it);
    });
    return out;
  }
  function buildPool(bookId, unitId, singleOnly) {
    var book = findBook(bookId);
    if (!book) return [];
    var list = (unitId && unitId !== 'all')
      ? flattenUnits(bookUnits(book), unitId)
      : flattenUnits(bookUnits(book), null);
    if (singleOnly) list = list.filter(function (x) { return SINGLE_WORD_RE.test(x.w); });
    return dedupePool(list);
  }
  function allBooksPool(singleOnly) {
    var list = [];
    allBooks().forEach(function (b) { list = list.concat(flattenUnits(bookUnits(b), null)); });
    if (singleOnly) list = list.filter(function (x) { return SINGLE_WORD_RE.test(x.w); });
    return dedupePool(list);
  }
  function normalizeAnswer(s) {
    return String(s == null ? '' : s).trim().toLowerCase().replace(/\s+/g, ' ');
  }
  /* 글자 수 빈칸 패턴: 글자 → '_', 공백·하이픈은 그대로 구분 */
  function buildPattern(word) {
    return String(word || '').split('').map(function (ch) {
      if (ch === ' ') return ' ';
      if (ch === '-') return '-';
      return '_';
    });
  }

  /* ---------------- 상수 & 상태 ---------------- */
  var PHASE = { SETUP: 'setup', LOBBY: 'lobby', PLAYING: 'playing', REVEAL: 'reveal', PAUSED: 'paused', RESULT: 'result' };
  var REVEAL_MS = 1500;   /* 정답 공개 → 다음 라운드 자동 전환 1.5초 (#98763 · 8게임 표준) */
  var COLORS = ['#2b2b33', '#e5484d', '#2f6fed', '#f5b301', '#2fa84f', 'erase'];
  var PEN_SIZE = 0.014;
  var MAX_PLAYERS = 40;

  var G = {
    phase: PHASE.SETUP,
    roomCode: null,
    settings: { mode: 'solo', teams: 2, timeLimit: 60, difficulty: 'choice', bookId: '', unitId: 'all', singleWordOnly: false },
    bgm: { track: 'marimba' },
    players: [],
    order: [],
    round: null,
    roundSeq: 0,
    usedWords: {},
    strokes: [],
    paperAr: 1.6,          /* 출제자 그림 종이의 가로÷세로 비율 — 출제자 폰이 알려줘요(가로 16:10, 세로는 더 길쭉). 기본은 칠판 비율 16:10 (#101732) */
    host: null,
    transport: { peerReady: false, peers: 0, broadcast: false, localOnly: false },
    leaveTimers: {},
    tickHandle: null,
    lastTickBroadcast: 0,
    pausedLeftMs: 0,
    qrKey: ''
  };

  var boardCanvas = null, boardCtx = null;
  var BW = 1600, BH = 1000;
  var DEFAULT_PAPER_AR = 1.6;   /* 칠판 캔버스 비율 1600:1000 = 16:10 */

  /* ---------------- 캔버스 그리기 ----------------
     출제자 폰 그림칸 비율(G.paperAr)에 맞춘 '종이 사각형'을 칠판 버퍼(1600×1000) 안에 contain 으로 잡아요.
     → 가로(16:10 근처)면 캔버스 전체, 세로로 계속 그린 그림이면 가운데 세로 기둥.
     정규화 좌표(0~1)는 늘 종이 기준이라 어떤 비율이어도 늘어나지 않아요(찌그러짐 0 · #101732). */
  function boardPaperRect(W, H) {
    var ar = Number(G.paperAr) || DEFAULT_PAPER_AR;
    var canvasAr = W / H;
    if (Math.abs(canvasAr - ar) < 0.002) return { x: 0, y: 0, w: W, h: H };
    if (canvasAr > ar) { var w = H * ar; return { x: (W - w) / 2, y: 0, w: w, h: H }; }
    var h = W / ar; return { x: 0, y: (H - h) / 2, w: W, h: h };
  }

  function paintSegment(ctx2, W, H, color, size, a, b) {
    var r = boardPaperRect(W, H);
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

  function paintStrokes(ctx2, W, H, strokes) {
    ctx2.clearRect(0, 0, W, H);
    for (var i = 0; i < strokes.length; i++) {
      var st = strokes[i];
      var pts = st.pts;
      if (!pts || !pts.length) continue;
      if (pts.length === 1) { paintSegment(ctx2, W, H, st.color, st.size, pts[0], null); continue; }
      for (var j = 1; j < pts.length; j++) paintSegment(ctx2, W, H, st.color, st.size, pts[j - 1], pts[j]);
    }
  }

  function renderBoardCanvas() {
    if (boardCtx) paintStrokes(boardCtx, BW, BH, G.strokes);
  }

  function updatePaperEmpty() {
    var el = $('#paperEmpty');
    if (!el) return;
    el.hidden = !(G.phase === PHASE.PLAYING && G.strokes.length === 0);
  }

  /* ---------------- 설정 폼 ---------------- */
  function settingSeg(label, key, opts, current, extra) {
    var html = '<div class="setting"' + (extra ? ' ' + extra : '') + '><span class="setting-label">' + esc(label) + '</span><div class="seg">';
    opts.forEach(function (o) {
      html += '<button type="button" class="seg-btn' + (String(o[0]) === String(current) ? ' is-active' : '') + '" data-setting="' + key + '" data-value="' + o[0] + '">' + esc(o[1]) + '</button>';
    });
    html += '</div></div>';
    return html;
  }

  function settingsHtml() {
    var books = allBooks();
    var s = G.settings;
    var bookOptions = books.map(function (b) {
      return '<option value="' + esc(b.id) + '">' + esc(b.name + (b.sub ? ' · ' + b.sub : '')) + '</option>';
    }).join('');
    var book = findBook(s.bookId) || books[0];
    var unitOptions = '<option value="all">전체 유닛</option>' + bookUnits(book).map(function (u) {
      return '<option value="' + esc(u.id) + '">' + esc((u.label || u.id) + ' · ' + (u.title || '')) + '</option>';
    }).join('');

    return '' +
      settingSeg('게임 방식', 'mode', [['solo', '개인전'], ['team', '팀전']], s.mode) +
      settingSeg('팀 수', 'teams', [['2', '2팀'], ['3', '3팀'], [4, '4팀']], String(s.teams), 'data-when="team"') +
      settingSeg('제한 시간', 'timeLimit', [['45', '45초'], ['60', '60초'], ['90', '90초']], String(s.timeLimit)) +
      settingSeg('답 입력 방식', 'difficulty', [['choice', '객관식 4지선다'], ['write', '직접 쓰기']], s.difficulty) +
      '<div class="setting"><span class="setting-label">단어 책</span><select class="select" data-setting-select="bookId" aria-label="단어 책">' + bookOptions + '</select></div>' +
      '<div class="setting"><span class="setting-label">유닛</span><select class="select" data-setting-select="unitId" aria-label="유닛">' + unitOptions + '</select></div>' +
      '<div class="setting"><span class="setting-label">출제 필터</span>' +
        '<label class="toggle"><input type="checkbox" data-setting-check="singleWordOnly"' + (s.singleWordOnly ? ' checked' : '') + '>' +
        '<span class="toggle-track"></span><span class="toggle-text"><b>단일 영단어만 출제</b><small>공백·하이픈이 있는 숙어/구 제외</small></span></label>' +
      '</div>';
  }

  function renderSettingsForms() {
    var html = settingsHtml();
    [$('#setupSettings'), $('#lobbySettings')].forEach(function (c) {
      if (!c) return;
      c.innerHTML = html;
      var bs = c.querySelector('select[data-setting-select="bookId"]');
      if (bs) bs.value = G.settings.bookId;
      var us = c.querySelector('select[data-setting-select="unitId"]');
      if (us) us.value = G.settings.unitId;
    });
    updateSettingVisibility();
  }

  function updateSettingVisibility() {
    var showTeam = G.settings.mode === 'team';
    $$('[data-when="team"]').forEach(function (el) { el.classList.toggle('is-hidden', !showTeam); });
  }

  function setSetting(key, value) {
    var s = G.settings;
    if (key === 'mode') {
      if (value !== 'solo' && value !== 'team') return;
      s.mode = value;
    } else if (key === 'teams') {
      s.teams = clamp(parseInt(value, 10) || 2, 2, 4);
    } else if (key === 'timeLimit') {
      var tl = parseInt(value, 10);
      if (tl !== 45 && tl !== 60 && tl !== 90) return;
      s.timeLimit = tl;
    } else if (key === 'difficulty') {
      if (value !== 'choice' && value !== 'write') return;
      s.difficulty = value;
    } else if (key === 'bookId') {
      var b = findBook(value);
      if (!b) return;
      s.bookId = value;
      s.unitId = 'all';
    } else if (key === 'unitId') {
      s.unitId = value || 'all';
    } else if (key === 'singleWordOnly') {
      s.singleWordOnly = !!value;
    } else {
      return;
    }

    if (G.phase === PHASE.LOBBY) {
      if (key === 'mode' || key === 'teams') assignTeams();
      renderSettingsForms();
      broadcastState();
    } else {
      renderSettingsForms();
    }
  }

  /* ---------------- 플레이어/팀 ---------------- */
  function findPlayer(id) {
    for (var i = 0; i < G.players.length; i++) if (G.players[i].id === id) return G.players[i];
    return null;
  }
  function nameOf(id) { var p = findPlayer(id); return p ? p.name : '?'; }
  function connectedPlayers() { return G.players.filter(function (p) { return p.connected; }); }
  function sanitizeName(v) { return String(v == null ? '' : v).replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 10); }
  function uniqueName(base, exceptId) {
    base = base || '학생';
    var taken = {};
    G.players.forEach(function (p) { if (p.id !== exceptId) taken[p.name.toLowerCase()] = 1; });
    if (!taken[base.toLowerCase()]) return base;
    for (var n = 2; n < 100; n++) {
      var cand = (base + ' ' + n);
      if (!taken[cand.toLowerCase()]) return cand.slice(0, 12);
    }
    return base;
  }
  function assignTeams() {
    var n = clamp(G.settings.teams, 2, 4);
    G.players.forEach(function (p) { p.team = 0; });
    if (G.settings.mode !== 'team') return;
    var counts = {};
    G.order.forEach(function (id) {
      var p = findPlayer(id);
      if (!p) return;
      var best = 1, bestCount = Infinity;
      for (var t = 1; t <= n; t++) {
        var c = counts[t] || 0;
        if (c < bestCount) { bestCount = c; best = t; }
      }
      p.team = best;
      counts[best] = (counts[best] || 0) + 1;
    });
  }
  function initialOf(name) {
    var s = String(name || '').trim();
    return s ? s.charAt(0) : '?';
  }

  /* ---------------- 방 생성 / 닫기 ---------------- */
  function createRoom() {
    if (G.host) { try { G.host.close(); } catch (e) { /* ignore */ } G.host = null; }
    var code = Net.randomRoomCode();
    G.roomCode = code;
    G.players = []; G.order = []; G.round = null; G.roundSeq = 0; G.usedWords = {}; G.strokes = []; G.paperAr = DEFAULT_PAPER_AR;
    G.qrKey = '';
    G.phase = PHASE.LOBBY;
    G.transport = { role: 'host', peerReady: false, peers: 0, broadcast: !!window.BroadcastChannel, localOnly: Net.localOnly() };
    G.host = Net.host(code, {
      onMessage: onClientMessage,
      onTransport: function (info) { G.transport = info; updateNetChip(); },
      onPeerLeave: function (cid) { markDisconnected(cid); }
    });    stopTickLoop();
    renderBoardCanvas();
    render();
    applyBgmRule();
  }

  function closeRoom(reason) {
    var host = G.host;
    if (host) {
      try { host.broadcast({ t: 'room_closed', reason: reason || 'closed' }); } catch (e) { /* ignore */ }
      setTimeout(function () { try { host.close(); } catch (e) { /* ignore */ } }, 150);
      G.host = null;
    }
    stopTickLoop();
    G.phase = PHASE.SETUP;
    G.roomCode = null;
    G.qrKey = '';
    G.players = []; G.order = []; G.round = null; G.roundSeq = 0; G.strokes = []; G.usedWords = {}; G.paperAr = DEFAULT_PAPER_AR;
    renderBoardCanvas();
    render();
    applyBgmRule();
  }

  function newRoom() {
    var host = G.host;
    if (host) {
      try { host.broadcast({ t: 'room_closed', reason: 'new_room' }); } catch (e) { /* ignore */ }
      setTimeout(function () { try { host.close(); } catch (e) { /* ignore */ } }, 150);
      G.host = null;
    }
    stopTickLoop();
    createRoom();
  }

  /* 학생 폰에 room_closed 를 알리고 바로 페이지를 옮겨요 (플레이그라운드 링크 등) */
  function closeRoomBroadcastAndGo(href) {
    if (G.host) {
      try { G.host.broadcast({ t: 'room_closed', reason: 'closed' }); } catch (e) { /* ignore */ }
    }
    try { if (Bgm) Bgm.pause(); } catch (e) { /* ignore */ }
    setTimeout(function () { location.href = href; }, 160);
  }

  /* ---------------- 클라이언트 메시지 처리 ---------------- */
  function onClientMessage(fromId, msg) {
    if (!msg || typeof msg !== 'object') return;
    /* 살아있는 학생의 메시지가 도착하면 곧 '연결됨' — P2P 가 잠깐 끊겼다 돌아온 학생이
       연결 해제로 남아 '입장한 학생' 수 · [게임 시작] 이 잠긴 채 되지 않도록 스스로 복구 */
    if (msg.t !== 'leave') reviveIfDisconnected(fromId);
    switch (msg.t) {
      case 'join': handleJoin(fromId, msg); break;
      case 'leave': markDisconnected(fromId); break;
      case 'ping': {
        var p = findPlayer(fromId);
        if (p) p.lastSeen = now();
        if (G.host) G.host.send(fromId, { t: 'pong' });   // 살아있음 응답 — 폰의 하트비트가 조용한 끊김을 알아채요
        break;
      }
      case 'sync_req': {
        // 배경에 있다 돌아온 폰이 최신 상태·그림·비밀 단어를 다시 받아요
        var sq = findPlayer(fromId);
        if (sq) sq.lastSeen = now();
        if (G.host) {
          sendWelcome(fromId);
          if (G.phase !== PHASE.LOBBY && G.round && G.round.scribeId === fromId) sendSecret(fromId);
        }
        break;
      }
      case 'answer': handleAnswer(fromId, msg); break;
      case 'draw': handleDraw(fromId, msg); break;
      case 'paper': handlePaperAr(fromId, msg); break;
      case 'undo_req': handleUndoReq(fromId); break;
      case 'clear_req': handleClearReq(fromId); break;
    }
  }

  function handleJoin(fromId, msg) {
    if (G.phase === PHASE.SETUP || !G.host) return;
    clearLeaveTimer(fromId);
    var p = findPlayer(fromId);
    var rawName = sanitizeName(msg && msg.name);
    if (p) {
      p.connected = true;
      p.lastSeen = now();
      if (G.phase === PHASE.LOBBY && rawName && rawName !== p.name) p.name = uniqueName(rawName, fromId);
    } else {
      if (G.players.length >= MAX_PLAYERS) {
        G.host.send(fromId, { t: 'room_full' });
        return;
      }
      var nm = uniqueName(rawName || ('학생' + (G.players.length + 1)));
      p = { id: fromId, name: nm, team: 0, score: 0, connected: true, lastSeen: now(), joinedAt: now() };
      G.players.push(p);
      G.order.push(p.id);
    }
    assignTeams();
    sendWelcome(fromId);
    if (G.phase === PHASE.PLAYING && G.round && G.round.scribeId === fromId) sendSecret(fromId);
    broadcastState();
    if (G.phase === PHASE.PLAYING && G.round && fromId !== G.round.scribeId) checkAllCorrect();
  }

  function sendWelcome(clientId) {
    if (!G.host) return;
    G.host.send(clientId, { t: 'state', state: publicState(), welcome: true });
    /* 그림 스냅샷은 다시 붙은 '출제자 폰'에만 — 맞히는 학생 폰은 이제 그림 없이 단어만 봐요 (#99101) */
    if (G.phase === PHASE.PLAYING && G.round && G.round.scribeId === clientId) {
      G.host.send(clientId, { t: 'canvas_snapshot', strokes: G.strokes, ar: G.paperAr });
    }
  }

  /* 연결 해제 표시였던 학생이 다시 살아있는 메시지를 보내면 즉시 '연결됨'(connected=true)으로 복구하고
     로비의 '입장한 학생' 수 · [게임 시작] 버튼을 그 자리에서 다시 계산 */
  function reviveIfDisconnected(cid) {
    var p = findPlayer(cid);
    if (!p || p.connected) return;
    p.connected = true;
    p.lastSeen = now();
    clearLeaveTimer(cid);
    if (G.phase === PHASE.LOBBY) assignTeams();
    broadcastState();
  }
  function clearLeaveTimer(cid) {
    if (G.leaveTimers[cid]) { clearTimeout(G.leaveTimers[cid]); delete G.leaveTimers[cid]; }
  }

  function markDisconnected(cid) {
    var p = findPlayer(cid);
    if (!p || !p.connected) return;
    p.connected = false;
    if (G.phase === PHASE.LOBBY) assignTeams();
    if (G.phase === PHASE.PLAYING && G.round) {
      if (G.round.scribeId === cid || connectedPlayers().length < 2) {
        /* 폰 새로고침·재연결로 잠깐 끊긴 것일 수 있으니 바로 끝내지 않고 잠시 기다려요.
           그 사이 같은 학생이 다시 join 하면 라운드를 그대로 이어가요. */
        if (!G.leaveTimers[cid]) {
          G.leaveTimers[cid] = setTimeout(function () {
            delete G.leaveTimers[cid];
            if (G.phase !== PHASE.PLAYING || !G.round) return;
            var q = findPlayer(cid);
            if (q && q.connected) return;
            if (G.round.scribeId === cid) { endRound('scribe_left'); return; }
            if (connectedPlayers().length < 2) endRound('insufficient');
          }, 4000);
        }
        broadcastState();
        return;
      }
      checkAllCorrect();
      return;
    }
    broadcastState();
  }

  function handleAnswer(fromId, msg) {
    if (G.phase !== PHASE.PLAYING || !G.round || !G.host) return;
    var r = G.round;
    if (msg.no != null && msg.no !== r.no) return;
    var p = findPlayer(fromId);
    if (!p || !p.connected) return;
    if (fromId === r.scribeId) return;
    if (r.correct.some(function (c) { return c.id === fromId; })) return;
    var guess = normalizeAnswer(msg.text);
    if (!guess || guess !== normalizeAnswer(r.word)) {
      G.host.send(fromId, { t: 'answer_result', ok: false, no: r.no });
      return;
    }
    var pts = r.correct.length === 0 ? 2 : 1;
    p.score += pts;
    r.correct.push({ id: p.id, name: p.name, pts: pts, team: p.team });
    var first = r.correct.length === 1;
    if (first) {
      var scribe = findPlayer(r.scribeId);
      if (scribe) scribe.score += 1;
      r.scribeBonus = 1;
    }
    G.host.send(fromId, { t: 'answer_result', ok: true, pts: pts, first: first, no: r.no });
    showToast(p.name + ' +' + pts + '점' + (first ? ' · 첫 정답!' : ''), first ? 'is-first' : '');
    checkAllCorrect();
  }

  var toastTimer = null;
  function showToast(text, cls) {
    var el = $('#boardToast');
    if (!el) return;
    el.textContent = text;
    el.className = 'board-toast' + (cls ? ' ' + cls : '');
    el.hidden = false;
    void el.offsetWidth;
    el.classList.add('is-show');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('is-show'); el.hidden = true; }, 2200);
  }

  function checkAllCorrect() {
    if (G.phase !== PHASE.PLAYING || !G.round) return;
    var r = G.round;
    var guessers = connectedPlayers().filter(function (p) { return p.id !== r.scribeId; });
    var all = guessers.length > 0 && guessers.every(function (g) {
      return r.correct.some(function (c) { return c.id === g.id; });
    });
    if (all) endRound('all_correct');
    else broadcastState();
  }

  function findStroke(id) {
    for (var i = G.strokes.length - 1; i >= 0; i--) if (G.strokes[i].id === id) return G.strokes[i];
    return null;
  }

  /* 출제자 폰 그림칸의 종이 비율을 받아요(가로 16:10 · 세로 플레이). 바뀌면 이미 그린 획까지 새 비율로 다시 그려요. */
  function applyPaperAr(ar) {
    var n = Number(ar);
    if (!isFinite(n) || n < 0.3 || n > 4) return false;
    n = Math.round(n * 1000) / 1000;
    if (Math.abs(n - G.paperAr) < 0.004) return false;
    G.paperAr = n;
    renderBoardCanvas();
    updatePaperEmpty();
    return true;
  }

  function handlePaperAr(fromId, msg) {
    if (!G.round || !G.host) return;
    if (G.phase !== PHASE.PLAYING && G.phase !== PHASE.PAUSED) return;
    if (fromId !== G.round.scribeId) return;
    applyPaperAr(msg && msg.ar);
  }

  function handleDraw(fromId, msg) {
    if (G.phase !== PHASE.PLAYING || !G.round || !G.host) return;
    if (fromId !== G.round.scribeId) return;
    var id = String(msg.id || '').slice(0, 48);
    if (!id) return;
    var color = COLORS.indexOf(msg.color) >= 0 ? msg.color : '#2b2b33';
    var size = Number(msg.size);
    if (!isFinite(size)) size = PEN_SIZE;
    size = clamp(size, 0.004, 0.09);
    /* 한 번에 여러 점(ps — 프레임 단위 묶음 전송) 또는 한 점(p)을 받아요 */
    var rawPts = (Array.isArray(msg.ps) && msg.ps.length) ? msg.ps : [msg.p];
    var clean = [];
    for (var i = 0; i < rawPts.length; i++) {
      var arr = rawPts[i];
      if (!Array.isArray(arr) || arr.length < 2) continue;
      var nx = Number(arr[0]), ny = Number(arr[1]);
      if (!isFinite(nx) || !isFinite(ny)) continue;
      clean.push([Math.round(clamp(nx, 0, 1) * 10000) / 10000, Math.round(clamp(ny, 0, 1) * 10000) / 10000]);
    }
    if (!clean.length) return;
    applyPaperAr(msg.ar);   /* 출제자 그림칸 비율이 다르면 먼저 종이 사각형을 바꾸고 기존 획을 다시 그려요 */

    var st = findStroke(id);
    if (!st) {
      st = { id: id, color: color, size: size, pts: [] };
      G.strokes.push(st);
    }
    var prev = st.pts.length ? st.pts[st.pts.length - 1] : null;
    for (var k = 0; k < clean.length; k++) {
      st.pts.push(clean[k]);
      if (!prev) paintSegment(boardCtx, BW, BH, st.color, st.size, clean[k], null);
      else paintSegment(boardCtx, BW, BH, st.color, st.size, prev, clean[k]);
      prev = clean[k];
    }
    /* 칠판에만 그려요 — 맞히는 학생 폰은 그림을 미러하지 않으므로 draw 브로드캐스트를 끊었어요
       (학생 40명일 때 초당 수십 번 × 39대 전송하던 부하도 함께 사라짐 · #99101) */
    updatePaperEmpty();
  }

  function handleUndoReq(fromId) {
    if (G.phase !== PHASE.PLAYING || !G.round || !G.host) return;
    if (fromId !== G.round.scribeId) return;
    if (!G.strokes.length) return;
    var removed = G.strokes.pop();
    G.host.broadcast({ t: 'undo', id: removed.id });
    renderBoardCanvas();
    updatePaperEmpty();
  }

  function handleClearReq(fromId) {
    if (G.phase !== PHASE.PLAYING || !G.round || !G.host) return;
    if (fromId !== G.round.scribeId) return;
    if (!G.strokes.length) return;
    G.strokes = [];
    G.host.broadcast({ t: 'clear' });
    renderBoardCanvas();
    updatePaperEmpty();
  }

  /* ---------------- 게임 진행 ---------------- */
  function pickWord(pool) {
    var avail = pool.filter(function (x) { return !G.usedWords[x.w.toLowerCase()]; });
    if (!avail.length) { G.usedWords = {}; avail = pool.slice(); }
    var w = avail[Math.floor(Math.random() * avail.length)];
    G.usedWords[w.w.toLowerCase()] = 1;
    return w;
  }

  function buildOptions(word, pool) {
    var seen = {};
    seen[word.w.toLowerCase()] = 1;
    var picks = [];
    function pull(list) {
      var cand = shuffle(list.slice());
      for (var i = 0; i < cand.length && picks.length < 3; i++) {
        var k = cand[i].w.toLowerCase();
        if (seen[k]) continue;
        seen[k] = 1;
        picks.push(cand[i].w);
      }
    }
    pull(pool);
    if (picks.length < 3) pull(buildPool(G.settings.bookId, 'all', G.settings.singleWordOnly));
    if (picks.length < 3) pull(allBooksPool(G.settings.singleWordOnly));
    return shuffle(picks.concat([word.w]));
  }

  function startGame() {
    if (G.phase !== PHASE.LOBBY) return;
    var pool = buildPool(G.settings.bookId, G.settings.unitId, G.settings.singleWordOnly);
    var connected = connectedPlayers();
    if (!pool.length || connected.length < 2) { renderLobby(); return; }
    G.players.forEach(function (p) { p.score = 0; });
    G.usedWords = {};
    G.roundSeq = 0;
    assignTeams();
    /* 🔀 랜덤 BGM: 게임을 시작할 때마다 4곡 중 직전 곡과 다른 곡을 골라 첫 음부터 */
    if (Bgm && Bgm.pickForStart) { try { Bgm.pickForStart(); } catch (e) { /* ignore */ } }
    startRound(connected[0].id);
  }

  function startRound(scribeId) {
    var pool = buildPool(G.settings.bookId, G.settings.unitId, G.settings.singleWordOnly);
    if (!pool.length || !findPlayer(scribeId)) { backToLobby(); return; }
    var word = pickWord(pool);
    G.roundSeq += 1;
    var timeLimit = G.settings.timeLimit;
    G.round = {
      no: G.roundSeq,
      scribeId: scribeId,
      word: word.w,
      say: word.say || word.w,
      meaning: word.m || '',
      grp: word.grp || '',
      ipa: word.ipa || '',
      difficulty: G.settings.difficulty,
      timeLimit: timeLimit,
      options: G.settings.difficulty === 'choice' ? buildOptions(word, pool) : null,
      pattern: G.settings.difficulty === 'write' ? buildPattern(word.w) : null,
      startedAt: now(),
      endsAt: now() + timeLimit * 1000,
      correct: [],
      scribeBonus: 0,
      reason: null,
      revealEndsAt: null,
      pausedLeftMs: 0
    };
    G.phase = PHASE.PLAYING;
    G.strokes = [];
    G.paperAr = DEFAULT_PAPER_AR;   /* 새 라운드 = 새 종이. 첫 draw·paper 메시지에서 출제자 폰 비율로 바뀝니다 */
    renderBoardCanvas();
    sendSecret(scribeId);
    G.lastTickBroadcast = 0;
    startTickLoop();
    broadcastState();
    applyBgmRule();
  }

  function sendSecret(clientId) {
    if (!G.host || !G.round) return;
    G.host.send(clientId, {
      t: 'secret', no: G.round.no, word: G.round.word, say: G.round.say,
      meaning: G.round.meaning, grp: G.round.grp, ipa: G.round.ipa
    });
  }

  function endRound(reason) {
    if (G.phase !== PHASE.PLAYING || !G.round) return;
    G.round.reason = reason || 'manual';
    G.round.revealEndsAt = now() + REVEAL_MS;
    G.phase = PHASE.REVEAL;
    G.lastTickBroadcast = 0;
    broadcastState();
    applyBgmRule();
    hostTick();
  }

  function nextScribeId(currentId) {
    var connected = connectedPlayers();
    if (connected.length < 2) return null;
    var idx = G.order.indexOf(currentId);
    for (var step = 1; step <= G.order.length; step++) {
      var id = G.order[(idx + step + G.order.length) % G.order.length];
      if (id === currentId && connected.length > 1) continue;
      var p = findPlayer(id);
      if (p && p.connected) return id;
    }
    return connected[0].id;
  }

  function afterReveal() {
    if (G.phase !== PHASE.REVEAL) return;
    var nextId = nextScribeId(G.round ? G.round.scribeId : null);
    if (!nextId) { backToLobby(); return; }
    startRound(nextId);
  }

  function backToLobby() {
    stopTickLoop();
    G.phase = PHASE.LOBBY;
    G.round = null;
    G.strokes = [];
    G.paperAr = DEFAULT_PAPER_AR;
    renderBoardCanvas();
    broadcastState();
    applyBgmRule();
  }

  function pauseGame() {
    if (G.phase !== PHASE.PLAYING || !G.round) return;
    G.pausedLeftMs = Math.max(0, G.round.endsAt - now());
    G.round.pausedLeftMs = G.pausedLeftMs;
    G.phase = PHASE.PAUSED;
    broadcastState();
    applyBgmRule();
  }

  function resumeGame() {
    if (G.phase !== PHASE.PAUSED || !G.round) return;
    G.round.endsAt = now() + (G.round.pausedLeftMs || 0);
    G.round.pausedLeftMs = 0;
    G.phase = PHASE.PLAYING;
    G.lastTickBroadcast = 0;
    broadcastState();
    applyBgmRule();
    hostTick();
  }

  function endGame() {
    if (G.phase !== PHASE.PLAYING && G.phase !== PHASE.PAUSED && G.phase !== PHASE.REVEAL) return;
    stopTickLoop();
    if (G.round) G.round.reason = 'ended';
    G.phase = PHASE.RESULT;
    broadcastState();
    applyBgmRule();
  }

  function startTickLoop() {
    stopTickLoop();
    G.tickHandle = setInterval(hostTick, 100);
  }
  function stopTickLoop() {
    if (G.tickHandle) { clearInterval(G.tickHandle); G.tickHandle = null; }
  }

  function hostTick() {
    var t = now();
    if (G.phase === PHASE.PLAYING && G.round) {
      var left = G.round.endsAt - t;
      var total = G.round.timeLimit * 1000;
      renderTimer(left, total);
      if (left <= 0) { endRound('timeout'); return; }
      if (t - G.lastTickBroadcast >= 500) {
        G.lastTickBroadcast = t;
        if (G.host) G.host.broadcast({ t: 'tick', phase: 'playing', leftMs: Math.max(0, left), totalMs: total, no: G.round.no });
      }
    } else if (G.phase === PHASE.REVEAL && G.round) {
      var rleft = G.round.revealEndsAt - t;
      var rs = $('#revealSec');
      if (rs) rs.textContent = String(Math.max(0, Math.ceil(rleft / 1000)));
      if (rleft <= 0) { afterReveal(); return; }
      if (t - G.lastTickBroadcast >= 500) {
        G.lastTickBroadcast = t;
        if (G.host) G.host.broadcast({ t: 'tick', phase: 'reveal', leftMs: Math.max(0, rleft), totalMs: REVEAL_MS, no: G.round.no });
      }
    }
  }

  function applyBgmRule() {
    if (!Bgm) return;
    /* BGM 은 방을 만든 뒤부터는 끊기지 않는다 — 답을 말하거나 정답 공개·다음 라운드·일시정지·결과로
       넘어가도 계속 재생. (예전에는 PLAYING 에서만 재생하고 REVEAL·LOBBY·PAUSED·RESULT 에서 pause() 해서
       정답이 나오는 순간 음악이 멈췄음 · #98750 · #98763)
       탭 숨김(document.hidden)은 bgm.js 가 직접 감시해 즉시 정지합니다. */
    if (G.phase === PHASE.SETUP) Bgm.pause();
    else Bgm.play();
  }

  /* ---------------- 상태 전송 ---------------- */
  function publicState() {
    var revealed = G.phase === PHASE.REVEAL || G.phase === PHASE.RESULT;
    var r = G.round;
    var round = null;
    if (r) {
      var leftMs = 0;
      if (G.phase === PHASE.PLAYING) leftMs = Math.max(0, r.endsAt - now());
      else if (G.phase === PHASE.PAUSED) leftMs = r.pausedLeftMs || 0;
      else if (G.phase === PHASE.REVEAL) leftMs = Math.max(0, r.revealEndsAt - now());
      var nextId = (G.phase === PHASE.PLAYING || G.phase === PHASE.PAUSED || G.phase === PHASE.REVEAL)
        ? nextScribeId(r.scribeId) : null;
      round = {
        no: r.no,
        scribeId: r.scribeId,
        scribeName: nameOf(r.scribeId),
        nextScribeId: nextId,
        nextScribeName: nextId ? nameOf(nextId) : '',
        difficulty: r.difficulty,
        timeLimit: r.timeLimit,
        totalMs: r.timeLimit * 1000,
        leftMs: leftMs,
        options: r.difficulty === 'choice' ? r.options : null,
        pattern: r.difficulty === 'write' ? (r.pattern || buildPattern(r.word)) : null,
        correct: r.correct.map(function (c) { return { id: c.id, name: c.name, pts: c.pts, team: c.team }; }),
        scribeBonus: r.scribeBonus,
        reason: r.reason,
        word: revealed ? r.word : null,
        say: revealed ? r.say : null,
        meaning: revealed ? r.meaning : null,
        grp: revealed ? r.grp : null,
        ipa: revealed ? r.ipa : null
      };
    }
    var book = findBook(G.settings.bookId);
    var unitLabel = '전체 유닛';
    if (book && G.settings.unitId !== 'all') {
      var us = bookUnits(book).filter(function (u) { return u.id === G.settings.unitId; });
      if (us.length) unitLabel = (us[0].label || us[0].id) + ' · ' + (us[0].title || '');
    }
    var pool = G.phase === PHASE.LOBBY ? buildPool(G.settings.bookId, G.settings.unitId, G.settings.singleWordOnly) : null;
    return {
      phase: G.phase,
      roomCode: G.roomCode,
      settings: {
        mode: G.settings.mode,
        teams: G.settings.teams,
        timeLimit: G.settings.timeLimit,
        difficulty: G.settings.difficulty,
        bookId: G.settings.bookId,
        bookName: book ? book.name : '',
        unitId: G.settings.unitId,
        unitLabel: unitLabel,
        singleWordOnly: G.settings.singleWordOnly
      },
      bgm: { track: G.bgm.track },
      players: G.players.map(function (p) { return { id: p.id, name: p.name, team: p.team, score: p.score, connected: p.connected }; }),
      order: G.order.slice(),
      round: round,
      poolCount: pool ? pool.length : 0
    };
  }

  function broadcastState() {
    if (G.host) G.host.broadcast({ t: 'state', state: publicState() });
    render();
  }

  /* ---------------- 렌더링 ---------------- */
  function studentUrl(code) {
    var base;
    try { base = new URL('../', location.href).href; } catch (e) { base = '../'; }
    var q = '?room=' + encodeURIComponent(code);
    if (Net.localOnly()) q += '&local=1';
    return base + q;
  }

  /* ---------------- 로비 QR 코드 (로컬 qr.js · 외부 API 0) ---------------- */
  function renderQR() {
    var canvas = $('#qrCanvas');
    if (!canvas) return;
    var url = studentUrl(G.roomCode || '');
    if (G.qrKey === url) return;
    try {
      if (!window.ChaeumQR) throw new Error('ChaeumQR not loaded');
      window.ChaeumQR.draw(canvas, url, { target: 640, quiet: 4, dark: '#3d3a4b', light: '#ffffff' });
      canvas.setAttribute('data-qr-url', url);
      G.qrKey = url;
    } catch (e) {
      console.error('QR error', e);
    }
  }

  function updateNetChip() {
    var chip = $('#netChip');
    if (!chip) return;
    if (G.phase === PHASE.SETUP) { chip.hidden = true; return; }
    chip.hidden = false;
    var t = G.transport || {};
    if (t.localOnly) chip.textContent = '연결: BroadcastChannel (로컬 테스트)';
    else if (t.peerReady) chip.textContent = '연결: P2P(PeerJS) + BroadcastChannel';
    else chip.textContent = '연결: BroadcastChannel (같은 브라우저)';
    chip.setAttribute('data-peer-ready', t.peerReady ? '1' : '0');
    chip.setAttribute('data-peers', String(t.peers || 0));
  }

  function renderTopbar() {
    var phase = G.phase;
    var inRoom = phase !== PHASE.SETUP;
    var phaseChip = $('#phaseChip'), roundChip = $('#roundChip');
    var labels = { lobby: '대기 중', playing: '게임 진행 중', reveal: '정답 공개', paused: '일시정지', result: '결과' };
    var cls = { playing: 'is-playing', reveal: 'is-reveal', paused: 'is-paused' };
    phaseChip.hidden = !inRoom;
    phaseChip.textContent = labels[phase] || '';
    phaseChip.className = 'chip chip-phase' + (cls[phase] ? ' ' + cls[phase] : '');
    roundChip.hidden = !inRoom || !G.round || phase === PHASE.LOBBY;
    roundChip.textContent = '라운드 ' + (G.round ? G.round.no : 0);

    $('#btnReveal').hidden = phase !== PHASE.PLAYING;
    $('#btnPause').hidden = phase !== PHASE.PLAYING;
    $('#btnResume').hidden = phase !== PHASE.PAUSED;
    $('#btnNewRoom').hidden = !inRoom;
    $('#btnBackSettings').hidden = !inRoom;
    updateNetChip();
  }

  function renderLobby() {
    var code = G.roomCode || '-----';
    $('#roomCodeText').textContent = code;
    $('#joinUrl').textContent = studentUrl(code);
    renderQR();

    var conn = connectedPlayers();
    $('#rosterCount').textContent = String(conn.length);
    var hint = $('#rosterHint');
    if (conn.length >= 2) { hint.textContent = '준비 완료! 게임을 시작할 수 있어요'; hint.classList.add('is-ready'); }
    else { hint.textContent = '학생 2명 이상 입장하면 시작할 수 있어요'; hint.classList.remove('is-ready'); }

    var roster = $('#rosterList');
    if (!G.players.length) {
      roster.innerHTML = '<li class="roster-empty">아직 입장한 학생이 없어요. 방 코드 <b>' + esc(code) + '</b> 를 학생들에게 알려 주세요.</li>';
    } else {
      roster.innerHTML = G.players.map(function (p) {
        return '<li class="player-chip' + (G.settings.mode === 'team' ? ' t' + p.team : '') + (p.connected ? '' : ' is-off') + '">' +
          '<span class="dot">' + esc(initialOf(p.name)) + '</span>' +
          '<span class="nm">' + esc(p.name) + '</span>' +
          (G.settings.mode === 'team' ? '<span class="tflag">' + p.team + '팀</span>' : '') +
          '</li>';
      }).join('');
    }

    var pool = buildPool(G.settings.bookId, G.settings.unitId, G.settings.singleWordOnly);
    var poolInfo = $('#poolInfo');
    if (!pool.length) {
      poolInfo.innerHTML = '출제할 단어가 없어요. 다른 책·유닛을 고르거나 "단일 영단어만 출제"를 꺼 주세요.';
    } else {
      var book = findBook(G.settings.bookId);
      poolInfo.innerHTML = '출제 가능 단어 <b>' + pool.length + '개</b> · ' +
        esc((book ? book.name : '') + (G.settings.singleWordOnly ? ' · 단일 영단어만' : ''));
    }
    $('#btnStartGame').disabled = conn.length < 2 || pool.length === 0;
  }

  function renderTimer(leftMs, totalMs) {
    var sec = Math.max(0, Math.ceil(leftMs / 1000));
    var el = $('#timerSec');
    if (el) el.textContent = String(sec);
    var ring = $('#timerRing'), fg = $('#ringFg');
    var frac = totalMs > 0 ? clamp(leftMs / totalMs, 0, 1) : 0;
    var C = 2 * Math.PI * 42;
    if (fg) fg.style.strokeDashoffset = String(C * (1 - frac));
    if (ring) {
      ring.classList.toggle('is-warn', sec <= 10 && leftMs > 0 && G.phase === PHASE.PLAYING);
      ring.classList.toggle('is-stopped', G.phase === PHASE.PAUSED);
    }
  }

  function renderScoreboard() {
    var list = $('#scoreList');
    var title = $('#scoreTitle');
    var isTeam = G.settings.mode === 'team';
    title.innerHTML = '<span data-icon="trophy"></span>' + (isTeam ? '팀 점수판' : '점수판');
    Icons.mount(title);

    var html = '';
    if (isTeam) {
      var n = clamp(G.settings.teams, 2, 4);
      var teams = [];
      for (var t = 1; t <= n; t++) teams.push({ team: t, score: 0, members: [] });
      G.players.forEach(function (p) {
        if (p.team >= 1 && p.team <= n) {
          teams[p.team - 1].score += p.score;
          teams[p.team - 1].members.push(p.name);
        }
      });
      teams.sort(function (a, b) { return b.score - a.score || a.team - b.team; });
      teams.forEach(function (tm, i) {
        html += '<li class="score-row team-' + tm.team + (i === 0 && tm.score > 0 ? ' is-top' : '') + '">' +
          '<span class="rk">' + (i + 1) + '</span>' +
          '<span class="nm">' + tm.team + '팀</span>' +
          '<span class="members">' + esc(tm.members.join(', ') || '아직 없음') + '</span>' +
          '<span class="sc">' + tm.score + '</span></li>';
      });
    } else {
      var arr = G.players.slice().sort(function (a, b) { return b.score - a.score || a.joinedAt - b.joinedAt; });
      arr.forEach(function (p, i) {
        html += '<li class="score-row' + (i === 0 && p.score > 0 ? ' is-top' : '') + (p.connected ? '' : ' is-off') + '">' +
          '<span class="rk">' + (i + 1) + '</span>' +
          '<span class="nm">' + esc(p.name) + (p.connected ? '' : ' (나감)') + '</span>' +
          '<span class="sc">' + p.score + '</span></li>';
      });
    }
    if (!html) html = '<li class="score-row"><span class="members">학생을 기다리는 중...</span></li>';
    list.innerHTML = html;
  }

  function renderRoundCard() {
    /* 게임 중 오른쪽은 실시간 점수판만 — '이번 라운드' 카드는 화면에서 제거됨(#98802) */
    var meta = $('#roundMeta'), cl = $('#correctList');
    if (!meta || !cl) return;
    var r = G.round;
    if (!r) { meta.textContent = '-'; cl.innerHTML = ''; return; }
    var diff = r.difficulty === 'write' ? '직접 쓰기' : '객관식 4지선다';
    var nextId = nextScribeId(r.scribeId);
    meta.innerHTML = '출제자 <b>' + esc(nameOf(r.scribeId)) + '</b> · ' + r.timeLimit + '초 · ' + diff +
      (nextId ? ' · 다음 출제자 <b>' + esc(nameOf(nextId)) + '</b>' : '') +
      '<br>첫 정답 <b>+2</b> · 이후 정답 <b>+1</b> · 출제자 <b>+1</b>';
    var html = '';
    r.correct.forEach(function (c, i) {
      html += '<li><span class="ord">' + (i + 1) + '</span><span>' + esc(c.name) + '</span><span class="plus">+' + c.pts + '</span></li>';
    });
    if (r.scribeBonus) {
      html += '<li class="scribe-bonus"><span class="ord">출</span><span>' + esc(nameOf(r.scribeId)) + ' (출제자)</span><span class="plus">+' + r.scribeBonus + '</span></li>';
    }
    if (!r.correct.length) html += '<li class="empty">아직 정답자가 없어요</li>';
    cl.innerHTML = html;
  }

  function renderRevealOverlay() {
    var r = G.round;
    if (!r) return;
    $('#revealWord').textContent = r.word || '';
    var mEl = $('#revealMeaning');
    if (r.meaning) { mEl.textContent = r.meaning; mEl.hidden = false; } else { mEl.hidden = true; }
    var chips = [];
    if (r.grp) chips.push('<span class="chip">' + esc(r.grp) + '</span>');
    if (r.ipa) chips.push('<span class="chip">' + esc(r.ipa) + '</span>');
    $('#revealChips').innerHTML = chips.join('');

    var html = '';
    r.correct.forEach(function (c, i) {
      html += '<li><span class="rk ' + (i === 0 ? 'r1' : i === 1 ? 'r2' : 'r3') + '">' + (i === 0 ? '첫 정답' : (i + 1) + '번째') + '</span>' +
        '<span>' + esc(c.name) + '</span><span class="pts">+' + c.pts + '점</span></li>';
    });
    if (r.scribeBonus) {
      html += '<li><span class="rk scribe">출제자</span><span>' + esc(nameOf(r.scribeId)) + '</span><span class="pts">+' + r.scribeBonus + '점</span></li>';
    }
    if (!html) {
      html = '<li class="none">' + (r.reason === 'timeout' ? '시간 초과! 아무도 못 맞혔어요' : '아무도 못 맞혔어요') + '</li>';
    }
    $('#revealPoints').innerHTML = html;
  }

  function renderBlankBar() {
    var bar = $('#blankBar');
    if (!bar) return;
    var r = G.round;
    var show = !!(r && r.difficulty === 'write' && r.pattern && (G.phase === PHASE.PLAYING || G.phase === PHASE.REVEAL || G.phase === PHASE.PAUSED));
    bar.hidden = !show;
    if (!show) { bar.innerHTML = ''; return; }
    var revealed = G.phase === PHASE.REVEAL;
    var word = String(r.word || '');
    var html = '<span class="blank-label"><span data-icon="pencil"></span>정답 칸 <b>' + word.length + '글자</b></span><span class="blank-boxes">';
    var wi = 0;
    r.pattern.forEach(function (p) {
      if (p === ' ') { html += '<span class="blank-gap"></span>'; wi++; return; }
      if (p === '-') { html += '<span class="blank-box blank-dash">-</span>'; wi++; return; }
      html += '<span class="blank-box' + (revealed ? ' is-revealed' : '') + '">' + (revealed ? esc(word.charAt(wi)) : '') + '</span>';
      wi++;
    });
    html += '</span>';
    bar.innerHTML = html;
    Icons.mount(bar);
  }

  function renderGame() {
    var r = G.round;
    var phase = G.phase;
    $('#scribeName').textContent = r ? nameOf(r.scribeId) : '-';
    $('#difficultyChip').textContent = r && r.difficulty === 'write' ? '직접 쓰기' : '객관식 4지선다';
    var nextChip = $('#nextScribeChip');
    if (nextChip) {
      if (r) {
        var nid = nextScribeId(r.scribeId);
        nextChip.hidden = !nid;
        if (nid) nextChip.textContent = '다음: ' + nameOf(nid);
      } else {
        nextChip.hidden = true;
      }
    }

    $('#revealOverlay').hidden = phase !== PHASE.REVEAL;
    $('#pauseOverlay').hidden = phase !== PHASE.PAUSED;

    renderScoreboard();
    renderRoundCard();
    renderBlankBar();
    updatePaperEmpty();

    if (phase === PHASE.PLAYING && r) {
      renderTimer(Math.max(0, r.endsAt - now()), r.timeLimit * 1000);
    } else if (phase === PHASE.PAUSED && r) {
      renderTimer(r.pausedLeftMs || 0, r.timeLimit * 1000);
    } else if (phase === PHASE.REVEAL && r) {
      renderRevealOverlay();
      var rs = $('#revealSec');
      if (rs) rs.textContent = String(Math.max(0, Math.ceil((r.revealEndsAt - now()) / 1000)));
    }
  }

  function buildRankRows() {
    var isTeam = G.settings.mode === 'team';
    var rows = [];
    if (isTeam) {
      var n = clamp(G.settings.teams, 2, 4);
      for (var t = 1; t <= n; t++) rows.push({ name: t + '팀', score: 0, members: [] });
      G.players.forEach(function (p) {
        if (p.team >= 1 && p.team <= n) {
          rows[p.team - 1].score += p.score;
          rows[p.team - 1].members.push(p.name + ' ' + p.score + '점');
        }
      });
      rows.sort(function (a, b) { return b.score - a.score; });
    } else {
      rows = G.players.slice()
        .sort(function (a, b) { return b.score - a.score || a.joinedAt - b.joinedAt; })
        .map(function (p) { return { name: p.name, score: p.score, members: [] }; });
    }
    return rows;
  }

  function renderResult() {
    var isTeam = G.settings.mode === 'team';
    var rows = buildRankRows();
    var top = rows[0];
    $('#resultTitle').textContent = (top && top.score > 0) ? (top.name + ' 우승!') : '게임 결과';
    $('#resultSub').textContent = '총 ' + G.roundSeq + '라운드 · ' +
      (isTeam ? '팀전 ' + G.settings.teams + '팀' : '개인전') + ' · ' +
      (G.settings.difficulty === 'write' ? '직접 쓰기' : '객관식 4지선다') + ' · ' +
      (findBook(G.settings.bookId) ? findBook(G.settings.bookId).name : '');
    $('#resultList').innerHTML = rows.map(function (row, i) {
      return '<li class="result-row' + (i < 3 ? ' r' + (i + 1) : '') + '">' +
        '<span class="rank">' + (i + 1) + '</span>' +
        '<span class="nm">' + esc(row.name) +
          (row.members.length ? '<br><span class="members">' + esc(row.members.join(' · ')) + '</span>' : '') +
        '</span>' +
        '<span class="sc">' + row.score + '점</span></li>';
    }).join('') || '<li class="result-row"><span class="nm">참가한 학생이 없어요</span></li>';
  }

  var lastRenderedPhase = null;

  function render() {
    var phase = G.phase;
    document.body.setAttribute('data-phase', phase);
    $('#viewSetup').hidden = phase !== PHASE.SETUP;
    $('#viewLobby').hidden = phase !== PHASE.LOBBY;
    $('#viewGame').hidden = !(phase === PHASE.PLAYING || phase === PHASE.REVEAL || phase === PHASE.PAUSED);
    $('#viewResult').hidden = phase !== PHASE.RESULT;

    if (phase !== lastRenderedPhase) {
      lastRenderedPhase = phase;
      try { window.scrollTo(0, 0); } catch (e) { /* ignore */ }
    }

    renderTopbar();
    if (phase === PHASE.LOBBY) renderLobby();
    if (phase === PHASE.PLAYING || phase === PHASE.REVEAL || phase === PHASE.PAUSED) renderGame();
    if (phase === PHASE.RESULT) renderResult();
  }

  /* ---------------- 이벤트 ---------------- */
  function copyJoinUrl() {
    var url = studentUrl(G.roomCode || '');
    var btn = $('#btnCopyUrl');
    function done(ok) {
      btn.textContent = '';
      btn.innerHTML = '<span data-icon="' + (ok ? 'check' : 'copy') + '"></span>' + (ok ? '복사됨!' : '주소를 길게 눌러 복사');
      Icons.mount(btn);
      setTimeout(function () {
        btn.innerHTML = '<span data-icon="copy"></span>복사';
        Icons.mount(btn);
      }, 1600);
    }
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(url).then(function () { done(true); }, function () { done(false); });
      } else { done(false); }
    } catch (e) { done(false); }
  }

  function syncBoardMuteIcon() {
    var btn = $('#btnBoardMute');
    if (!btn || !Bgm) return;
    var slot = btn.querySelector('[data-icon]');
    if (!slot) return;
    var want = Bgm.isMuted() ? 'soundOff' : 'soundOn';
    if (slot.getAttribute('data-icon') !== want) {
      slot.setAttribute('data-icon', want);
      slot.removeAttribute('data-icon-done');
      if (window.SketchIcons) window.SketchIcons.mount(btn);
    }
    btn.classList.toggle('is-muted', Bgm.isMuted());
    btn.setAttribute('aria-pressed', Bgm.isMuted() ? 'true' : 'false');
  }

  function bind() {
    $('#btnCreateRoom').addEventListener('click', function () {
      if (Bgm) Bgm.unlock();
      createRoom();
    });
    $('#btnCopyUrl').addEventListener('click', copyJoinUrl);
    $('#btnStartGame').addEventListener('click', function () {
      if (Bgm) Bgm.unlock();
      startGame();
    });
    $('#btnReveal').addEventListener('click', function () { endRound('manual'); });
    $('#btnPause').addEventListener('click', pauseGame);
    $('#btnResume').addEventListener('click', resumeGame);
    $('#btnResumeBig').addEventListener('click', resumeGame);
    $('#btnNextRound').addEventListener('click', afterReveal);
    $('#btnEndFromReveal').addEventListener('click', endGame);
    $('#btnEndFromPause').addEventListener('click', endGame);
    $('#btnBackFromPause').addEventListener('click', function () { closeRoom('back_to_settings'); });
    $('#btnBackSettings').addEventListener('click', function () { closeRoom('back_to_settings'); });
    $('#btnNewRoom').addEventListener('click', newRoom);
    $('#btnResultNewRoom').addEventListener('click', newRoom);
    $('#btnResultBack').addEventListener('click', function () { closeRoom('back_to_settings'); });

    /* 설정 폼 (setup / lobby 공용 — 이벤트 위임) */
    document.addEventListener('click', function (ev) {
      var btn = ev.target && ev.target.closest ? ev.target.closest('[data-setting]') : null;
      if (btn) setSetting(btn.getAttribute('data-setting'), btn.getAttribute('data-value'));
    });
    document.addEventListener('change', function (ev) {
      var t = ev.target;
      if (!t || !t.getAttribute) return;
      var sel = t.getAttribute('data-setting-select');
      if (sel) { setSetting(sel, t.value); return; }
      var chk = t.getAttribute('data-setting-check');
      if (chk) setSetting(chk, !!t.checked);
    });

    document.addEventListener('visibilitychange', function () {
      if (!document.hidden && G.phase !== PHASE.SETUP && Bgm) Bgm.play();
    });

    /* 상단 작은 음소거 아이콘 (로비·게임 어느 화면에서도 항상 보임 · 1탭 음소거) */
    var boardMute = $('#btnBoardMute');
    if (boardMute) {
      boardMute.addEventListener('click', function () {
        if (!Bgm) return;
        Bgm.unlock();
        Bgm.toggleMute();
        syncBoardMuteIcon();
      });
    }
    if (Bgm && Bgm.onChange) Bgm.onChange(syncBoardMuteIcon);

    /* 🏠 플레이그라운드로 나가기 → 학생 폰 전부 room_closed 로 정리 */
    var hallLink = document.querySelector('.topbar .hall-link');
    if (hallLink) hallLink.addEventListener('click', function (ev) {
      var href = hallLink.getAttribute('href');
      if (G.host) {
        ev.preventDefault();
        closeRoomBroadcastAndGo(href);
      }
    });

    window.addEventListener('pagehide', function () {
      if (G.host) {
        try { G.host.broadcast({ t: 'room_closed', reason: 'host_left' }); } catch (e) { /* ignore */ }
      }
    });
    window.addEventListener('beforeunload', function () {
      if (G.host) {
        try { G.host.broadcast({ t: 'room_closed', reason: 'host_left' }); } catch (e) { /* ignore */ }
      }
    });

    if (Bgm && Bgm.onChange) {
      Bgm.onChange(function (st) {
        if (st.trackId && st.trackId !== G.bgm.track) {
          G.bgm.track = st.trackId;
          if (G.phase && G.phase !== PHASE.SETUP) broadcastState();
        }
      });
    }
  }

  function initSettings() {
    var books = allBooks();
    var vb = null;
    for (var i = 0; i < books.length; i++) if (/^VB/i.test(String(books[i].id))) { vb = books[i]; break; }
    G.settings.bookId = (vb || books[0] || {}).id || '';
    G.settings.unitId = 'all';
    if (Bgm && Bgm.getTrack) G.bgm.track = Bgm.getTrack();
  }

  function init() {
    boardCanvas = $('#boardCanvas');
    boardCtx = boardCanvas.getContext('2d');
    initSettings();
    renderSettingsForms();
    if (Bgm) {
      Bgm.mount($('#lobbyBgm'));
    }
    bind();
    render();
    syncBoardMuteIcon();
    applyBgmRule();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
  window.__sketchBoard = G;   // QC·디버그용 (보드 상태 읽기 전용)
})();
