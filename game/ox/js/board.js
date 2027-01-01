/*!
 * O/X 퀴즈 서바이벌 · 칠판 보드 (host / game master)
 * ------------------------------------------------------------
 * - 방 생성(room code) · 로비(QR·학생 목록·설정·BGM) · 게임 진행(문제·타이머·실시간 응답 수) ·
 *   라운드 공개(정답 O/X + 올바른 한글 뜻 + 생존/탈락·점수) · 최종 시상대 · 새 방 / 같은 방 다시 하기
 * - 모드 2종 : 서바이벌(오답·시간초과 즉시 탈락 → 관전) / 다득점(탈락 없음 · 정답+속도 보너스)
 * - 점수 : 정답 10점 + 속도 보너스 최대 10점 (남은 시간 비율)
 * - 단어 데이터 : window.CHAEUM_GAME_WORDS (books → units → words) — 한글 뜻(m)이 있는 단어만 출제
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
  function fillIcon(el, name) {
    if (!el) return;
    el.setAttribute('data-icon', name);
    el.removeAttribute('data-icon-done');
    if (window.OXIcon) window.OXIcon.mount(el.parentNode || el);
  }

  var Icons = window.OXIcon;
  var Audio = window.OXAudio;
  var Net = window.OXNet;
  var Qr = window.OXQr;

  /* ---------------- 단어 덱 어댑터 (window.CHAEUM_GAME_WORDS) ---------------- */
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
  function deckName(deckId) {
    if (deckId === 'all') return '전체 덱';
    var b = findBook(deckId);
    return b ? b.name : '전체 덱';
  }
  function flattenBook(book, out) {
    if (!book || !Array.isArray(book.units)) return out;
    book.units.forEach(function (u) {
      if (!u || !Array.isArray(u.words)) return;
      u.words.forEach(function (w) {
        if (!w || !w.w) return;
        var m = w.m == null ? '' : String(w.m).trim();
        if (!m) return;                       // 한글 뜻이 없는 단어는 O/X 출제에서 제외
        out.push({ w: String(w.w).trim(), say: w.say ? String(w.say) : String(w.w).trim(), m: m });
      });
    });
    return out;
  }
  function buildPool(deckId) {
    var list = [];
    if (deckId === 'all') {
      allBooks().forEach(function (b) { flattenBook(b, list); });
    } else {
      flattenBook(findBook(deckId), list);
    }
    var seen = {}, out = [];
    list.forEach(function (it) {
      var k = it.w.toLowerCase() + '|' + it.m;
      if (seen[k]) return;
      seen[k] = 1;
      out.push(it);
    });
    return out;
  }

  /* 라운드 수만큼 문제 만들기 : 정확히 절반은 맞는 짝(O), 절반은 같은 덱의 다른 뜻을 붙인 틀린 짝(X) */
  function buildQuestions(pool, count) {
    if (!pool.length) return [];
    var order = shuffle(pool.slice());
    var flags = [];
    for (var i = 0; i < count; i++) flags.push(i % 2 === 0);
    shuffle(flags);

    var questions = [];
    var cursor = 0;
    for (var n = 0; n < count; n++) {
      var w = order[cursor % order.length];
      cursor++;
      if (order.length > 1 && questions.length && questions[questions.length - 1].word === w.w) {
        w = order[cursor % order.length];
        cursor++;
      }
      var isTrue = flags[n];
      var meaning = w.m;
      if (!isTrue) {
        var cands = pool.filter(function (x) { return x.w.toLowerCase() !== w.w.toLowerCase() && x.m !== w.m; });
        if (cands.length) meaning = cands[Math.floor(Math.random() * cands.length)].m;
        else isTrue = true;
      }
      questions.push({
        word: w.w,
        say: w.say || w.w,
        correctMeaning: w.m,
        meaning: meaning,
        isTrue: isTrue
      });
    }
    return questions;
  }

  /* ---------------- 상수 & 상태 ---------------- */
  var PHASE = { SETUP: 'setup', LOBBY: 'lobby', PLAYING: 'playing', REVEAL: 'reveal', PODIUM: 'podium' };
  var REVEAL_MS = 1500;
  var MAX_PLAYERS = 40;
  var MAX_ROUNDS = 20;

  var G = {
    phase: PHASE.SETUP,
    roomCode: null,
    settings: { mode: 'survival', deckId: 'all', rounds: 10, timeLimit: 5 },
    bgm: { track: Audio ? Audio.getTrack() : 'berry' },
    players: [],
    order: [],
    questions: [],
    roundIndex: 0,
    round: null,
    host: null,
    transport: { peerReady: false, peers: 0, broadcast: false, localOnly: false },
    tickHandle: null,
    lastTickBroadcast: 0,
    lastTickSec: 0
  };

  /* ---------------- 설정 폼 ---------------- */
  function settingSeg(label, key, opts, current) {
    var html = '<div class="setting"><span class="setting-label">' + esc(label) + '</span><div class="seg">';
    opts.forEach(function (o) {
      html += '<button type="button" class="seg-btn' + (String(o[0]) === String(current) ? ' is-active' : '') +
        '" data-setting="' + key + '" data-value="' + o[0] + '" aria-pressed="' + (String(o[0]) === String(current) ? 'true' : 'false') + '">' + esc(o[1]) + '</button>';
    });
    html += '</div></div>';
    return html;
  }

  function settingsHtml() {
    var s = G.settings;
    var books = allBooks();
    var deckOptions = '<option value="all">전체 덱 (한글 뜻이 있는 단어)</option>' + books.map(function (b) {
      var n = buildPool(b.id).length;   // O/X 는 한글 뜻(m)이 있는 단어만 출제
      return '<option value="' + esc(b.id) + '"' + (n < 2 ? ' disabled' : '') + '>' + esc(b.name + (b.sub ? ' · ' + b.sub : '') + (n < 2 ? ' (한글 뜻 없음)' : ' (' + n + ')')) + '</option>';
    }).join('');
    return '' +
      settingSeg('게임 모드', 'mode', [['survival', '서바이벌'], ['points', '다득점']], s.mode) +
      settingSeg('라운드 (문제 수)', 'rounds', [['5', '5'], ['10', '10'], ['15', '15'], ['20', '20']], String(s.rounds)) +
      settingSeg('제한 시간', 'timeLimit', [['3', '3초'], ['5', '5초'], ['7', '7초']], String(s.timeLimit)) +
      '<div class="setting"><span class="setting-label">단어 덱</span>' +
        '<select class="select" data-setting-select="deckId" aria-label="단어 덱">' + deckOptions + '</select></div>';
  }

  function renderSettingsForms() {
    var html = settingsHtml();
    [$('#setupSettings'), $('#lobbySettings')].forEach(function (c) {
      if (!c) return;
      c.innerHTML = html;
      var sel = c.querySelector('select[data-setting-select="deckId"]');
      if (sel) sel.value = G.settings.deckId;
    });
    renderPoolInfo();
  }

  function renderPoolInfo() {
    var pool = buildPool(G.settings.deckId);
    var msg;
    if (pool.length < 2) {
      msg = '이 덱에는 한글 뜻(m)이 있는 단어가 2개 미만이라 O/X 문제를 만들 수 없어요. 다른 덱을 골라 주세요.';
    } else {
      msg = '출제 가능 단어 <b>' + pool.length + '개</b> · 맞는 짝(O)과 같은 덱의 다른 뜻을 붙인 틀린 짝(X)을 반반씩 냅니다.';
    }
    var a = $('#setupPoolInfo'), b = $('#poolInfo');
    if (a) a.innerHTML = msg;
    if (b) b.innerHTML = msg;
  }

  function setSetting(key, value) {
    var s = G.settings;
    if (key === 'mode') {
      if (value !== 'survival' && value !== 'points') return;
      s.mode = value;
    } else if (key === 'rounds') {
      var r = parseInt(value, 10);
      if ([5, 10, 15, 20].indexOf(r) < 0) return;
      s.rounds = r;
    } else if (key === 'timeLimit') {
      var tl = parseInt(value, 10);
      if ([3, 5, 7].indexOf(tl) < 0) return;
      s.timeLimit = tl;
    } else if (key === 'deckId') {
      if (value !== 'all' && !findBook(value)) return;
      s.deckId = value;
    } else {
      return;
    }
    renderSettingsForms();
    if (G.phase === PHASE.LOBBY) broadcastState();
  }

  /* ---------------- 플레이어 ---------------- */
  function findPlayer(id) {
    for (var i = 0; i < G.players.length; i++) if (G.players[i].id === id) return G.players[i];
    return null;
  }
  function connectedPlayers() { return G.players.filter(function (p) { return p.connected; }); }
  function alivePlayers() { return G.players.filter(function (p) { return p.alive; }); }
  function sanitizeName(v) { return String(v == null ? '' : v).replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 10); }
  function uniqueName(base, exceptId) {
    base = base || '학생';
    var taken = {};
    G.players.forEach(function (p) { if (p.id !== exceptId) taken[p.name.toLowerCase()] = 1; });
    if (!taken[base.toLowerCase()]) return base;
    for (var n = 2; n < 100; n++) {
      var cand = base + ' ' + n;
      if (!taken[cand.toLowerCase()]) return cand.slice(0, 12);
    }
    return base;
  }
  function initialOf(name) {
    var s = String(name || '').trim();
    return s ? s.charAt(0) : '?';
  }
  function ranking() {
    var list = G.players.slice();
    if (G.settings.mode === 'survival') {
      list.sort(function (a, b) {
        if (a.alive !== b.alive) return a.alive ? -1 : 1;
        if (!a.alive && (a.outRound || 0) !== (b.outRound || 0)) return (b.outRound || 0) - (a.outRound || 0);
        if (b.score !== a.score) return b.score - a.score;
        if (b.correct !== a.correct) return b.correct - a.correct;
        return (a.totalTimeMs || 1e9) - (b.totalTimeMs || 1e9);
      });
    } else {
      list.sort(function (a, b) {
        if (b.score !== a.score) return b.score - a.score;
        if (b.correct !== a.correct) return b.correct - a.correct;
        return (a.totalTimeMs || 1e9) - (b.totalTimeMs || 1e9);
      });
    }
    return list;
  }

  /* ---------------- 방 생성 / 닫기 ---------------- */
  function createRoom() {
    if (G.host) { try { G.host.close(); } catch (e) { /* ignore */ } G.host = null; }
    var code = Net.randomRoomCode();
    G.roomCode = code;
    G.players = []; G.order = []; G.questions = []; G.roundIndex = 0; G.round = null;
    G.phase = PHASE.LOBBY;
    G.transport = { role: 'host', peerReady: false, peers: 0, broadcast: !!window.BroadcastChannel, localOnly: Net.localOnly() };
    G.host = Net.host(code, {
      onMessage: onClientMessage,
      onTransport: function (info) { G.transport = info; updateNetChip(); },
      onPeerTimeout: function (pid) { markDisconnected(pid); },
      onSyncReq: function (fromId) {
        var p = findPlayer(fromId);
        if (!p) { if (G.host) G.host.send(fromId, { t: 'need_join' }); return; }
        if (!p.connected) { p.connected = true; }
        sendWelcome(fromId);
        broadcastState();
      }
    });
    stopTickLoop();
    G.bgm.track = Audio ? Audio.getTrack() : G.bgm.track;
    render();
    applyBgmRule();
  }

  function closeRoom(reason) {
    var host = G.host;
    if (host) {
      try { host.broadcast({ t: 'room_closed', reason: reason || 'closed' }); } catch (e) { /* ignore */ }
      (function (h) { setTimeout(function () { try { h.close(); } catch (e) { /* ignore */ } }, 200); })(host);
      G.host = null;
    }
    stopTickLoop();
    G.phase = PHASE.SETUP;
    G.roomCode = null;
    G.players = []; G.order = []; G.questions = []; G.roundIndex = 0; G.round = null;
    render();
    applyBgmRule();
  }

  function newRoom() {
    var host = G.host;
    if (host) {
      try { host.broadcast({ t: 'room_closed', reason: 'new_room' }); } catch (e) { /* ignore */ }
      (function (h) { setTimeout(function () { try { h.close(); } catch (e) { /* ignore */ } }, 200); })(host);
      G.host = null;
    }
    stopTickLoop();
    createRoom();
  }

  /* ---------------- 클라이언트 메시지 ---------------- */
  function onClientMessage(fromId, msg) {
    switch (msg.t) {
      case 'join': handleJoin(fromId, msg); break;
      case 'leave': markDisconnected(fromId); break;
      case 'answer': handleAnswer(fromId, msg); break;
      case 'ping': {
        var p = findPlayer(fromId);
        if (p) { if (!p.connected) { p.connected = true; broadcastState(); } }
        break;
      }
    }
  }

  function handleJoin(fromId, msg) {
    if (G.phase === PHASE.SETUP || !G.host) return;
    var p = findPlayer(fromId);
    var rawName = sanitizeName(msg && msg.name);
    if (p) {
      if (!p.connected) p.connected = true;
      if (G.phase === PHASE.LOBBY && rawName && rawName !== p.name) p.name = uniqueName(rawName, fromId);
    } else {
      if (G.players.length >= MAX_PLAYERS) {
        G.host.send(fromId, { t: 'room_full' });
        return;
      }
      var nm = uniqueName(rawName || ('학생' + (G.players.length + 1)));
      p = {
        id: fromId, name: nm, connected: true, alive: true, score: 0, correct: 0,
        totalTimeMs: 0, answer: null, answerRound: 0, lastResult: null, lastPts: 0,
        outRound: 0, joinedAt: now()
      };
      G.players.push(p);
      G.order.push(p.id);
    }
    sendWelcome(fromId);
    broadcastState();
  }

  function sendWelcome(clientId) {
    if (!G.host) return;
    G.host.send(clientId, { t: 'state', state: publicState(), welcome: true });
  }

  function markDisconnected(cid) {
    var p = findPlayer(cid);
    if (!p || !p.connected) return;
    p.connected = false;
    broadcastState();
  }

  /* ---------------- 응답 처리 ---------------- */
  function handleAnswer(fromId, msg) {
    if (G.phase !== PHASE.PLAYING || !G.round || !G.host) return;
    var r = G.round;
    if (msg.no != null && msg.no !== r.no) return;
    var p = findPlayer(fromId);
    if (!p || !p.connected) return;
    if (G.settings.mode === 'survival' && !p.alive) return;     // 탈락자는 관전만
    if (p.answerRound === r.no) return;                         // 이미 냈으면 무시 (한 번만)
    var choice = msg.choice === 'O' ? 'O' : (msg.choice === 'X' ? 'X' : null);
    if (!choice) return;
    p.answer = choice;
    p.answerRound = r.no;
    p.answeredAt = now();
    r.answers[fromId] = choice;
    G.host.send(fromId, { t: 'answer_ack', no: r.no, choice: choice });
    if (allPendingAnswered()) { evaluateRound('all_answered'); return; }
    broadcastState();
  }

  function pendingPlayers() {
    if (G.settings.mode === 'survival') return alivePlayers();
    return alivePlayers().slice();       // 다득점 모드에서도 alive 는 항상 true
  }
  function answeredCount(list) {
    if (!G.round) return 0;
    var n = 0;
    for (var i = 0; i < list.length; i++) if (list[i].answerRound === G.round.no) n++;
    return n;
  }
  function allPendingAnswered() {
    var list = pendingPlayers();
    if (!list.length) return false;
    return list.every(function (p) { return p.answerRound === G.round.no; });
  }

  /* ---------------- 게임 진행 ---------------- */
  function startGame() {
    if (G.phase !== PHASE.LOBBY) return;
    var pool = buildPool(G.settings.deckId);
    var connected = connectedPlayers();
    if (pool.length < 2 || connected.length < 1) { renderLobby(); return; }
    G.players.forEach(function (p) {
      p.score = 0; p.correct = 0; p.alive = true; p.totalTimeMs = 0;
      p.answer = null; p.answerRound = 0; p.lastResult = null; p.lastPts = 0; p.outRound = 0;
    });
    G.questions = buildQuestions(pool, G.settings.rounds);
    G.roundIndex = 0;
    if (!G.questions.length) { renderLobby(); return; }
    startRound();
  }

  function startRound() {
    if (G.roundIndex >= G.questions.length) { endGame(); return; }
    var q = G.questions[G.roundIndex];
    var timeLimit = G.settings.timeLimit;
    G.players.forEach(function (p) { p.answer = null; p.answerRound = 0; p.lastResult = null; p.lastPts = 0; p.answeredAt = 0; });
    G.round = {
      no: G.roundIndex + 1,
      q: q,
      timeLimit: timeLimit,
      startedAt: now(),
      endsAt: now() + timeLimit * 1000,
      answers: {},
      results: null,
      reason: null,
      revealEndsAt: 0
    };
    G.phase = PHASE.PLAYING;
    G.lastTickBroadcast = 0;
    G.lastTickSec = 0;
    startTickLoop();
    broadcastState();
    applyBgmRule();
  }

  function evaluateRound(reason) {
    if (G.phase !== PHASE.PLAYING || !G.round) return;
    var r = G.round;
    var q = r.q;
    r.reason = reason || 'timeout';
    var totalMs = r.timeLimit * 1000;
    var anyCorrect = false, anyEliminated = false, anyWrong = false;
    var results = [];

    G.players.forEach(function (p) {
      var res = { id: p.id, name: p.name, answer: null, result: 'spectator', correct: false, out: false, pts: 0, score: p.score, alive: p.alive };
      if (!p.alive) { results.push(res); return; }              // 이미 탈락한 관전자
      var answered = p.answerRound === r.no && p.answer;
      if (answered) {
        res.answer = p.answer;
        var isCorrect = (p.answer === 'O') === !!q.isTrue;
        if (isCorrect) {
          var leftMs = clamp(r.endsAt - (p.answeredAt || now()), 0, totalMs);
          var pts = 10 + Math.round(10 * (leftMs / totalMs));
          p.score += pts;
          p.correct += 1;
          p.totalTimeMs += Math.max(0, (p.answeredAt || now()) - r.startedAt);
          p.lastPts = pts;
          p.lastResult = 'correct';
          res.result = 'correct'; res.correct = true; res.pts = pts; res.score = p.score;
          anyCorrect = true;
        } else {
          p.lastResult = 'wrong';
          p.lastPts = 0;
          res.result = 'wrong'; res.pts = 0; res.score = p.score;
          anyWrong = true;
          if (G.settings.mode === 'survival') {
            p.alive = false; p.outRound = r.no; res.out = true; res.alive = false; anyEliminated = true;
          }
        }
      } else {
        p.lastResult = 'timeout';
        p.lastPts = 0;
        res.result = 'timeout'; res.pts = 0; res.score = p.score;
        if (G.settings.mode === 'survival') {
          p.alive = false; p.outRound = r.no; res.out = true; res.alive = false; anyEliminated = true;
        }
      }
      results.push(res);
    });

    r.results = results;
    r.revealEndsAt = now() + REVEAL_MS;
    G.phase = PHASE.REVEAL;
    G.lastTickBroadcast = 0;

    /* 효과음 (보드에서 한 번) */
    if (anyEliminated) Audio.sfx('eliminated');
    else if (anyWrong) Audio.sfx('wrong');
    if (anyCorrect) setTimeout(function () { Audio.sfx('correct'); }, anyWrong || anyEliminated ? 260 : 0);

    broadcastState();
    applyBgmRule();
    hostTick();
  }

  function afterReveal() {
    if (G.phase !== PHASE.REVEAL) return;
    if (G.settings.mode === 'survival' && alivePlayers().length === 0) { endGame(); return; }
    if (G.roundIndex + 1 >= G.questions.length) { endGame(); return; }
    G.roundIndex += 1;
    startRound();
  }

  function endGame() {
    if (G.phase === PHASE.SETUP || G.phase === PHASE.LOBBY) return;
    stopTickLoop();
    G.phase = PHASE.PODIUM;
    broadcastState();
    applyBgmRule();
    Audio.sfx('podium');
  }

  function playAgain() {
    if (G.phase !== PHASE.PODIUM) return;
    G.players.forEach(function (p) {
      p.score = 0; p.correct = 0; p.alive = true; p.totalTimeMs = 0;
      p.answer = null; p.answerRound = 0; p.lastResult = null; p.lastPts = 0; p.outRound = 0;
    });
    G.questions = [];
    G.roundIndex = 0;
    G.round = null;
    G.phase = PHASE.LOBBY;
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
      var r = G.round;
      var left = r.endsAt - t;
      var total = r.timeLimit * 1000;
      renderTimer(left, total);
      var sec = Math.max(0, Math.ceil(left / 1000));
      if (sec <= 3 && sec >= 1 && sec !== G.lastTickSec) {
        G.lastTickSec = sec;
        Audio.sfx('tick');
      }
      if (left <= 0) { evaluateRound('timeout'); return; }
      if (t - G.lastTickBroadcast >= 500) {
        G.lastTickBroadcast = t;
        if (G.host) G.host.broadcast({ t: 'tick', phase: 'playing', no: r.no, leftMs: Math.max(0, left), totalMs: total });
      }
    } else if (G.phase === PHASE.REVEAL && G.round) {
      var rleft = G.round.revealEndsAt - t;
      var rs = $('#revealSec');
      if (rs) rs.textContent = String(Math.max(0, Math.ceil(rleft / 1000)));
      if (rleft <= 0) { afterReveal(); return; }
      if (t - G.lastTickBroadcast >= 500) {
        G.lastTickBroadcast = t;
        if (G.host) G.host.broadcast({ t: 'tick', phase: 'reveal', no: G.round.no, leftMs: Math.max(0, rleft), totalMs: REVEAL_MS });
      }
    }
  }

  function applyBgmRule() {
    if (!Audio) return;
    /* BGM 은 방을 만든 뒤부터는 끊기지 않는다 — 답을 고르거나 정답 공개·다음 라운드로 넘어가도 계속 재생.
       (예전에는 REVEAL/PODIUM 에서 pause() → 답을 고르는 순간 음악이 멈췄음) */
    if (G.phase === PHASE.SETUP) Audio.pause();
    else Audio.play();
  }

  /* ---------------- 상태 전송 ---------------- */
  function roundCounts() {
    var r = G.round;
    var pending = pendingPlayers();
    var o = 0, x = 0;
    for (var i = 0; i < pending.length; i++) {
      if (pending[i].answerRound === r.no) {
        if (pending[i].answer === 'O') o++; else if (pending[i].answer === 'X') x++;
      }
    }
    return { o: o, x: x, wait: Math.max(0, pending.length - o - x), pending: pending.length };
  }

  function publicState() {
    var revealed = G.phase === PHASE.REVEAL;
    var r = G.round;
    var round = null;
    if (r && (G.phase === PHASE.PLAYING || G.phase === PHASE.REVEAL)) {
      var leftMs = G.phase === PHASE.PLAYING ? Math.max(0, r.endsAt - now()) : Math.max(0, r.revealEndsAt - now());
      var counts = G.phase === PHASE.PLAYING ? roundCounts() : { o: 0, x: 0, wait: 0, pending: 0 };
      round = {
        no: r.no,
        total: G.questions.length,
        word: r.q.word,
        say: r.q.say,
        meaning: r.q.meaning,
        timeLimit: r.timeLimit,
        totalMs: r.timeLimit * 1000,
        leftMs: leftMs,
        counts: counts,
        reason: r.reason,
        revealMs: REVEAL_MS
      };
      if (revealed) {
        round.isTrue = r.q.isTrue;
        round.correctMeaning = r.q.correctMeaning;
        round.results = (r.results || []).map(function (x) {
          return { id: x.id, name: x.name, answer: x.answer, result: x.result, correct: x.correct, out: x.out, pts: x.pts, score: x.score, alive: x.alive };
        });
      }
    }
    return {
      phase: G.phase,
      roomCode: G.roomCode,
      settings: {
        mode: G.settings.mode,
        deckId: G.settings.deckId,
        deckName: deckName(G.settings.deckId),
        rounds: G.settings.rounds,
        timeLimit: G.settings.timeLimit
      },
      bgm: { track: G.bgm.track },
      players: G.players.map(function (p) {
        return {
          id: p.id, name: p.name, connected: p.connected, alive: p.alive, score: p.score, correct: p.correct,
          answered: G.round ? p.answerRound === G.round.no : false,
          answer: (revealed || G.phase === PHASE.PODIUM) ? p.answer : null,
          lastResult: p.lastResult, lastPts: p.lastPts, outRound: p.outRound
        };
      }),
      order: G.order.slice(),
      round: round,
      totalRounds: G.questions.length,
      roundIndex: G.roundIndex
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
    var q = 'index.html?room=' + encodeURIComponent(code);
    if (Net.localOnly()) q += '&local=1';
    return base + q;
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
    var labels = { lobby: '대기 중', playing: '게임 진행 중', reveal: '정답 공개', podium: '시상대' };
    var cls = { playing: 'is-playing', reveal: 'is-reveal', podium: 'is-result' };
    phaseChip.hidden = !inRoom;
    phaseChip.textContent = labels[phase] || '';
    phaseChip.className = 'chip chip-phase' + (cls[phase] ? ' ' + cls[phase] : '');
    roundChip.hidden = !inRoom || phase === PHASE.LOBBY || phase === PHASE.PODIUM;
    roundChip.textContent = '라운드 ' + (G.round ? G.round.no : 0) + ' / ' + G.questions.length;

    $('#btnReveal').hidden = phase !== PHASE.PLAYING;
    $('#btnEndGame').hidden = !(phase === PHASE.PLAYING || phase === PHASE.REVEAL);
    $('#btnNewRoom').hidden = !(phase === PHASE.LOBBY || phase === PHASE.PODIUM);
    $('#btnBackSettings').hidden = !(phase === PHASE.LOBBY || phase === PHASE.PODIUM);
    updateNetChip();

    var viewId = { setup: 'viewSetup', lobby: 'viewLobby', playing: 'viewGame', reveal: 'viewGame', podium: 'viewPodium' };
    var showId = viewId[phase] || 'viewSetup';
    ['viewSetup', 'viewLobby', 'viewGame', 'viewPodium'].forEach(function (id) {
      var el = $('#' + id);
      if (el) el.hidden = id !== showId;
    });
  }

  function render() {
    renderTopbar();
    if (G.phase === PHASE.SETUP) { renderSetupSettings(); return; }
    if (G.phase === PHASE.LOBBY) { renderLobby(); return; }
    if (G.phase === PHASE.PLAYING || G.phase === PHASE.REVEAL) { renderGame(); return; }
    if (G.phase === PHASE.PODIUM) { renderPodium(); return; }
  }

  function renderSetupSettings() {
    if (!$('#setupSettings').children.length) renderSettingsForms();
    renderPoolInfo();
  }

  /* ---- 로비 ---- */
  function renderQr() {
    var box = $('#qrBox');
    if (!box || !G.roomCode) return;
    var url = studentUrl(G.roomCode);
    try {
      box.innerHTML = Qr.toSvg(url, { size: 300, margin: 3, dark: '#4a3540', light: '#ffffff' });
      box.setAttribute('data-qr-url', url);
    } catch (e) {
      box.innerHTML = '<span class="pool-info">QR을 만들 수 없어요</span>';
    }
  }

  function renderLobby() {
    $('#roomCodeText').textContent = G.roomCode || '-----';
    $('#joinUrl').textContent = studentUrl(G.roomCode || '');
    renderQr();

    var connected = connectedPlayers();
    $('#rosterCount').textContent = String(connected.length);
    var hint = $('#rosterHint');
    hint.textContent = connected.length >= 1 ? '시작할 수 있어요!' : '학생 1명 이상 입장하면 시작할 수 있어요';
    hint.classList.toggle('is-ready', connected.length >= 1);

    var list = $('#rosterList');
    if (!G.players.length) {
      list.innerHTML = '<li class="roster-empty">아직 입장한 학생이 없어요. QR을 찍거나 방 코드를 입력하게 해 주세요.</li>';
    } else {
      list.innerHTML = G.order.map(function (id) {
        var p = findPlayer(id);
        if (!p) return '';
        return '<li class="player-chip' + (p.connected ? '' : ' is-offline') + '">' +
          '<span class="player-avatar">' + esc(initialOf(p.name)) + '</span>' +
          '<span class="player-name">' + esc(p.name) + '</span>' +
          (p.connected ? '<span class="player-state-dot"></span>' : '<span class="player-conn-tag">연결 끊김</span>') +
          '</li>';
      }).join('');
    }

    var pool = buildPool(G.settings.deckId);
    var canStart = connected.length >= 1 && pool.length >= 2;
    $('#btnStartGame').disabled = !canStart;
    $('#startHint').textContent = !pool.length || pool.length < 2 ? '이 덱에는 출제할 단어가 부족해요'
      : (connected.length >= 1 ? '학생 ' + connected.length + '명 준비 완료!' : '학생을 기다리는 중...');
    renderPoolInfo();
    if (Audio && !$('#lobbyBgm').children.length) Audio.mount($('#lobbyBgm'));
  }

  /* ---- 게임 / 공개 ---- */
  function renderGame() {
    var r = G.round;
    if (!r) return;
    var revealed = G.phase === PHASE.REVEAL;
    var modeLabel = G.settings.mode === 'survival' ? '서바이벌' : '다득점';
    $('#modeChip').textContent = modeLabel;
    $('#deckChip').textContent = deckName(G.settings.deckId);
    var alive = alivePlayers().length;
    $('#aliveChip').textContent = G.settings.mode === 'survival' ? ('생존 ' + alive + '명') : ('참가 ' + G.players.length + '명');

    var q = r.q;
    $('#qWord').textContent = q.word;
    $('#qWord').classList.toggle('is-long', q.word.length > 9);
    $('#qMeaning').textContent = q.meaning;
    $('#qKicker').textContent = '라운드 ' + r.no + ' / ' + G.questions.length + ' · 이 짝이 맞을까요?';

    var timerPill = $('#timerPill');
    var counts = revealed ? { o: 0, x: 0, wait: 0 } : roundCounts();
    $('#sumO').textContent = String(counts.o);
    $('#sumX').textContent = String(counts.x);
    $('#sumWait').textContent = String(counts.wait);

    /* 점수판 */
    var rank = ranking();
    var sl = $('#scoreList');
    if (!rank.length) {
      sl.innerHTML = '<li class="score-empty">입장한 학생이 없어요</li>';
    } else {
      sl.innerHTML = rank.map(function (p, i) {
        var stateIcon = '';
        if (G.settings.mode === 'survival' && !p.alive) stateIcon = 'heartBroken';
        else if (!revealed && G.round && p.answerRound === G.round.no) stateIcon = 'check';
        else if (G.settings.mode === 'survival') stateIcon = 'heart';
        var cls = 'score-row' + (p.alive ? '' : ' is-out') + (!revealed && p.answerRound === G.round.no ? ' is-answered' : '');
        return '<li class="' + cls + '" data-pid="' + esc(p.id) + '">' +
          '<span class="score-rank">' + (i + 1) + '</span>' +
          '<span class="score-name">' + esc(p.name) + '</span>' +
          (stateIcon ? '<span class="score-state" data-icon="' + stateIcon + '"></span>' : '') +
          '<span class="score-pts">' + p.score + '</span>' +
          '</li>';
      }).join('');
    }
    Icons.mount(sl);
    $('#footAlive').textContent = String(alive);
    $('#footOut').textContent = String(G.players.filter(function (p) { return !p.alive; }).length);
    $('#footRound').textContent = '라운드 ' + r.no + '/' + G.questions.length;

    var meta = $('#roundMeta');
    if (meta) meta.innerHTML =
      '<span>모드 <b>' + modeLabel + '</b></span>' +
      '<span>제한 시간 <b>' + r.timeLimit + '초</b></span>' +
      '<span>정답하면 <b>10점 + 속도 보너스</b></span>' +
      (G.settings.mode === 'survival'
        ? '<span>오답·시간 초과는 <b>바로 탈락</b> (다음 문제는 관전)</span>'
        : '<span>탈락 없이 <b>점수</b>로 겨룹니다</span>');

    /* 오버레이 */
    var overlay = $('#revealOverlay');
    overlay.hidden = !revealed;
    if (revealed) {
      var isTrue = !!r.q.isTrue;
      var mark = $('#revealMark');
      mark.textContent = isTrue ? 'O' : 'X';
      mark.className = 'reveal-mark ' + (isTrue ? 'is-o' : 'is-x');
      $('#revealBig').textContent = isTrue ? '정답은 O!' : '정답은 X!';
      $('#revealWord').textContent = r.q.word;
      $('#revealMeaning').textContent = r.q.correctMeaning;
      var note = $('#revealNote');
      if (!isTrue) {
        note.hidden = false;
        note.innerHTML = '칠판에 보여 준 뜻은 <b>' + esc(r.q.meaning) + '</b> — 짝이 맞지 않았어요. 올바른 뜻은 <b>' + esc(r.q.correctMeaning) + '</b>!';
      } else {
        note.hidden = true;
        note.innerHTML = '';
      }
      var res = (r.results || []).slice().sort(function (a, b) { return b.score - a.score; });
      $('#revealList').innerHTML = res.map(function (x) {
        var cls = 'rev-item', icon = 'eye', tag = '관전';
        if (x.result === 'correct') { cls += ' is-correct'; icon = 'check'; tag = '+' + x.pts + '점' + (G.settings.mode === 'survival' ? ' · 생존' : ''); }
        else if (x.result === 'wrong') { cls += ' is-wrong'; icon = 'cross'; tag = '오답' + (x.out ? ' · 탈락' : ''); }
        else if (x.result === 'timeout') { cls += ' is-wrong'; icon = 'timer'; tag = '시간 초과' + (x.out ? ' · 탈락' : ''); }
        else { cls += ' is-out'; }
        return '<li class="' + cls + '"><span data-icon="' + icon + '"></span><span class="rev-name">' + esc(x.name) + '</span><span class="rev-tag">' + tag + '</span></li>';
      }).join('');
      Icons.mount($('#revealList'));
      $('#revealSec').textContent = String(Math.max(0, Math.ceil((r.revealEndsAt - now()) / 1000)));
    }
    if (!revealed) {
      renderTimer(Math.max(0, r.endsAt - now()), r.timeLimit * 1000);
    }
  }

  function renderTimer(leftMs, totalMs) {
    var sec = Math.max(0, Math.ceil(leftMs / 1000));
    var ts = $('#timerSec');
    if (ts) ts.textContent = String(sec);
    var pill = $('#timerPill');
    if (pill) pill.classList.toggle('is-low', leftMs <= 2000 && leftMs > 0);
    var fill = $('#countFill');
    if (fill) fill.style.width = (totalMs > 0 ? clamp(leftMs / totalMs, 0, 1) * 100 : 0) + '%';
  }

  /* ---- 시상대 ---- */
  function renderPodium() {
    var rank = ranking();
    var mode = G.settings.mode;
    var title = $('#podiumTitle'), sub = $('#podiumSub');
    if (mode === 'survival') {
      var alive = rank.filter(function (p) { return p.alive; });
      title.textContent = alive.length ? '최후의 생존자!' : '오늘의 챔피언!';
    } else {
      title.textContent = '오늘의 챔피언!';
    }
    sub.textContent = (mode === 'survival' ? '서바이벌' : '다득점') + ' · ' + G.questions.length + '라운드 · 참가 ' + G.players.length + '명';

    var stage = $('#podiumStage');
    if (!rank.length) {
      stage.innerHTML = '<div class="podium-empty">참가한 학생이 없어요.</div>';
    } else {
      var orderShow = [1, 0, 2];   // 2등 · 1등 · 3등 배치
      var medalIcons = ['medal', 'medal'];
      var html = '';
      orderShow.forEach(function (idx) {
        if (idx >= rank.length) return;
        var p = rank[idx];
        var place = idx + 1;
        var icon = place === 1 ? 'crown' : 'medal';
        html += '<div class="podium-col place-' + place + '" data-place="' + place + '" data-pid="' + esc(p.id) + '">' +
          '<div class="podium-player">' +
            '<span class="podium-medal" data-icon="' + icon + '"></span>' +
            '<span class="podium-name">' + esc(p.name) + '</span>' +
            '<span class="podium-score">' + p.score + '점 · 정답 ' + p.correct + '</span>' +
          '</div>' +
          '<div class="podium-block">' + place + '등</div>' +
          '</div>';
      });
      stage.innerHTML = html;
      Icons.mount(stage);
    }
    var rest = rank.slice(3);
    $('#podiumRest').innerHTML = rest.length ? rest.map(function (p, i) {
      return '<span class="rest-chip"><b>' + (i + 4) + '등</b> ' + esc(p.name) + ' <small>' + p.score + '점</small></span>';
    }).join('') : '';
  }

  /* ---------------- 이벤트 바인딩 ---------------- */
  function syncBoardMuteIcon() {
    var btn = $('#btnBoardMute');
    if (!btn || !Audio) return;
    var slot = btn.querySelector('[data-icon]');
    if (!slot) return;
    var want = Audio.isMuted() ? 'soundOff' : 'soundOn';
    if (slot.getAttribute('data-icon') !== want) {
      slot.setAttribute('data-icon', want);
      slot.removeAttribute('data-icon-done');
      if (window.OXIcon) window.OXIcon.mount(btn);
    }
    btn.classList.toggle('is-muted', Audio.isMuted());
    btn.setAttribute('aria-pressed', Audio.isMuted() ? 'true' : 'false');
  }

  function bind() {
    document.addEventListener('click', function (ev) {
      var seg = ev.target.closest ? ev.target.closest('.seg-btn') : null;
      if (seg) {
        var key = seg.getAttribute('data-setting');
        var val = seg.getAttribute('data-value');
        if (key) { Audio.sfx('click'); setSetting(key, val); }
      }
    });
    document.addEventListener('change', function (ev) {
      var sel = ev.target;
      if (sel && sel.getAttribute && sel.getAttribute('data-setting-select') === 'deckId') {
        setSetting('deckId', sel.value);
      }
    });

    $('#btnCreateRoom').addEventListener('click', function () { Audio.sfx('click'); createRoom(); });

    $('#btnCopyUrl').addEventListener('click', function () {
      var url = studentUrl(G.roomCode || '');
      var btn = $('#btnCopyUrl');
      function done() {
        var label = btn.querySelector('span:last-child') || btn;
        var old = label.textContent;
        label.textContent = '복사됨!';
        setTimeout(function () { label.textContent = old; }, 1400);
      }
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(url).then(done, fallback);
        } else fallback();
      } catch (e) { fallback(); }
      function fallback() {
        try {
          var ta = document.createElement('textarea');
          ta.value = url; ta.style.position = 'fixed'; ta.style.opacity = '0';
          document.body.appendChild(ta); ta.select();
          document.execCommand('copy');
          document.body.removeChild(ta);
          done();
        } catch (e2) { /* ignore */ }
      }
    });

    $('#btnStartGame').addEventListener('click', function () { Audio.sfx('click'); startGame(); });
    $('#btnReveal').addEventListener('click', function () { if (G.phase === PHASE.PLAYING) evaluateRound('manual'); });
    $('#btnNextRound').addEventListener('click', function () { if (G.phase === PHASE.REVEAL) afterReveal(); });
    $('#btnToPodium').addEventListener('click', function () { if (G.phase === PHASE.REVEAL) endGame(); });
    $('#btnEndGame').addEventListener('click', function () {
      if (G.phase === PHASE.PLAYING || G.phase === PHASE.REVEAL) endGame();
    });
    $('#btnNewRoom').addEventListener('click', function () { newRoom(); });
    $('#btnPodiumNewRoom').addEventListener('click', function () { newRoom(); });
    $('#btnPlayAgain').addEventListener('click', function () { Audio.sfx('click'); playAgain(); });
    $('#btnBackSettings').addEventListener('click', function () { closeRoom('closed'); });

    var playLink = $('#btnPlayground');
    if (playLink) {
      playLink.addEventListener('click', function () {
        if (G.host) { try { G.host.broadcast({ t: 'room_closed', reason: 'playground' }); } catch (e) { /* ignore */ } }
      });
    }

    /* 탭 닫기/이동 시 전원 닫기 */
    window.addEventListener('pagehide', function () {
      if (G.host && G.phase !== PHASE.SETUP) {
        try { G.host.broadcast({ t: 'room_closed', reason: 'closed' }); } catch (e) { /* ignore */ }
      }
    });
    window.addEventListener('beforeunload', function () {
      if (G.host && G.phase !== PHASE.SETUP) {
        try { G.host.broadcast({ t: 'room_closed', reason: 'closed' }); } catch (e) { /* ignore */ }
      }
    });

    /* BGM 곡이 바뀌면 학생 폰에 동기화 */
    if (Audio && Audio.onChange) {
      Audio.onChange(function (st) {
        if (st.trackId !== G.bgm.track) {
          G.bgm.track = st.trackId;
          if (G.phase !== PHASE.SETUP && G.host) broadcastState();
        }
      });
    }
    /* 사용자 제스처 때 오디오 깨우기 */
    document.addEventListener('pointerdown', function () { if (Audio) Audio.unlock(); }, { passive: true });

    /* 상단 작은 음소거 아이콘 (로비·게임 어느 화면에서도 항상 보임) */
    var boardMute = $('#btnBoardMute');
    if (boardMute) {
      boardMute.addEventListener('click', function () {
        if (!Audio) return;
        Audio.toggleMute();
        syncBoardMuteIcon();
      });
    }
    if (Audio && Audio.onChange) Audio.onChange(syncBoardMuteIcon);

    /* 다른 탭과 합이 맞도록 로컬 테스트 안내 */
    if (Net.localOnly()) {
      var note = $('#phaseChip');
      if (note) note.title = 'local=1 모드: PeerJS 없이 BroadcastChannel 로만 연결합니다.';
    }
  }

  /* ---------------- 디버그 / 테스트 훅 ---------------- */
  window.OXBoard = {
    debugState: function () {
      return {
        phase: G.phase, roomCode: G.roomCode, settings: G.settings, players: G.players,
        questions: G.questions, roundIndex: G.roundIndex, round: G.round, bgm: G.bgm,
        transport: G.transport
      };
    },
    setHeartbeatPaused: function (b) { if (G.host) G.host.setHeartbeatPaused(b); },
    setHostSilent: function (b) { if (G.host) G.host.setSilent(b); }
  };

  /* ---------------- 시작 ---------------- */
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else init();

  function init() {
    Icons.mount();
    bind();
    renderSettingsForms();
    render();
    syncBoardMuteIcon();
    if (Audio) Audio.onChange(function () { render(); });
  }
})();
