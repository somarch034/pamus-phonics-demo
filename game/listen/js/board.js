/*!
 * Catch Catch! (스피드 퀴즈) · 칠판 보드 (host / game master)
 * ------------------------------------------------------------
 * - 방 생성(room code) · 로비(QR · 입장 현황 · 설정 · 랜덤 BGM) · 라운드 진행
 *   (speechSynthesis en-US rate 0.92 발음 + 8초 카운트다운 바 + 실시간 정답 현황)
 *   · 정답 공개(정답 단어 + 한글 뜻 + 최속 정답 배너 + 점수판) · 최종 시상대(1·2·3등)
 * - 점수 규칙 : 정답 기본 10점 + 속도 보너스(최대 10점) → 빠를수록 높은 점수 (최대 20점)
 * - 단어 데이터 : window.CHAEUM_GAME_WORDS (books → units → words) 어댑터
 *   · m(한국어 뜻)이 있으면 공개 화면에 뜻을 표시, 없으면 grp/ipa 보조 표기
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

  var Icons = window.ListenIcons;
  var Snd = window.ListenAudio;
  var Net = window.ListenNet;
  var QR = window.ListenQR;
  var PHON = window.ChaeumPhonics;   /* 🐣 파닉스 빈칸 모드 공용 도우미 */
  var PHONICS_LS = 'chaeum_listen_phonics_v1';
  var BLANK_KINDS = ['first', 'middle', 'last'];   /* 라운드마다 첫소리 → 가운데 모음 → 끝소리 순환 */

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
  function bookUnits(book) { return book && Array.isArray(book.units) ? book.units : []; }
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
          ipa: w.ipa ? String(w.ipa) : ''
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

  /* ---------------- 🐣 파닉스 빈칸 모드 설정 (localStorage + URL ?phonics=1) ---------------- */
  function loadPhonicsPref() {
    var on = null;
    try {
      var q = new URLSearchParams(location.search).get('phonics');
      if (q != null) on = (q === '1' || q === 'true');
    } catch (e) { }
    if (on == null) {
      try { var ls = localStorage.getItem(PHONICS_LS); if (ls != null) on = (ls === '1'); } catch (e) { }
    }
    G.settings.phonics = !!on;
  }
  function savePhonicsPref() {
    try { localStorage.setItem(PHONICS_LS, G.settings.phonics ? '1' : '0'); } catch (e) { }
  }
  function syncPhonicsUrl() {
    try {
      var u = new URL(location.href);
      if (G.settings.phonics) u.searchParams.set('phonics', '1'); else u.searchParams.delete('phonics');
      history.replaceState(null, '', u.pathname + (u.search ? u.search : '') + u.hash);
    } catch (e) { }
  }

  /* ---------------- 상수 & 상태 ---------------- */
  var PHASE = { SETUP: 'setup', LOBBY: 'lobby', PLAYING: 'playing', REVEAL: 'reveal', RESULT: 'result' };
  var ROUND_MS = 8000;       // 8초 카운트다운
  var REVEAL_MS = 1500;      // 정답 공개 → 다음 라운드까지 (빠른 전환: 1.5초)
  function formatRevealSec(ms) { return (Math.max(0, ms) / 1000).toFixed(1); }
  var BASE_PTS = 10;         // 정답 기본 점수
  var BONUS_PTS = 10;        // 속도 보너스 최대
  var MAX_PLAYERS = 40;
  var ROUND_CHOICES = [5, 10, 15, 20];

  var G = {
    phase: PHASE.SETUP,
    roomCode: null,
    settings: { rounds: 10, difficulty: 'easy', bookId: '', unitId: 'all', singleWordOnly: false, phonics: false },
    players: [],
    round: null,
    roundSeq: 0,
    usedWords: {},
    host: null,
    transport: { peerReady: false, peers: 0, broadcast: false, localOnly: false },
    tickHandle: null,
    lastTickBroadcast: 0,
    lastBeepSec: 0,
    stateSeq: 0,
    lastQrCode: null
  };

  /* ---------------- 설정 폼 ---------------- */
  function settingSeg(label, key, opts, current, sub) {
    var html = '<div class="setting"><span class="setting-label">' + esc(label) + '</span><div class="seg">';
    opts.forEach(function (o) {
      html += '<button type="button" class="seg-btn' + (String(o[0]) === String(current) ? ' is-active' : '') + '" data-setting="' + key + '" data-value="' + o[0] + '">' + esc(o[1]) + '</button>';
    });
    html += '</div>' + (sub ? '<span class="setting-sub">' + esc(sub) + '</span>' : '') + '</div>';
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
      settingSeg('라운드 수', 'rounds', ROUND_CHOICES.map(function (n) { return [String(n), String(n)]; }), String(s.rounds)) +
      settingSeg('난이도', 'difficulty', [['easy', '쉬움'], ['normal', '보통']], s.difficulty,
        s.difficulty === 'normal' ? '첫 글자·길이가 비슷한 단어를 섞어요' : '서로 다른 단어를 무작위로 섞어요') +
      '<div class="setting"><span class="setting-label">단어 책</span><select class="select" data-setting-select="bookId" aria-label="단어 책">' + bookOptions + '</select></div>' +
      '<div class="setting"><span class="setting-label">유닛</span><select class="select" data-setting-select="unitId" aria-label="유닛">' + unitOptions + '</select></div>' +
      '<div class="setting setting-phonics"><span class="setting-label">🐣 파닉스</span>' +
        '<label class="toggle"><input type="checkbox" data-setting-check="phonics"' + (s.phonics ? ' checked' : '') + '>' +
        '<span class="toggle-track"></span><span class="toggle-text"><b>🐣 파닉스 빈칸 모드</b><small>듣고 빈칸 1글자 맞히기 (단어 4지선다 대신)</small></span></label></div>' +
      '<div class="setting setting-single"><span class="setting-label">출제 필터</span>' +
        '<label class="toggle"><input type="checkbox" data-setting-check="singleWordOnly"' + (s.singleWordOnly ? ' checked' : '') + '>' +
        '<span class="toggle-track"></span><span class="toggle-text"><b>단일 영단어만 출제</b><small>공백·하이픈이 있는 숙어/구 제외</small></span></label></div>';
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
  }

  function setSetting(key, value) {
    var s = G.settings;
    if (key === 'rounds') {
      var r = parseInt(value, 10);
      if (ROUND_CHOICES.indexOf(r) < 0) return;
      s.rounds = r;
    } else if (key === 'difficulty') {
      if (value !== 'easy' && value !== 'normal') return;
      s.difficulty = value;
    } else if (key === 'bookId') {
      if (!findBook(value)) return;
      s.bookId = value;
      s.unitId = 'all';
    } else if (key === 'unitId') {
      s.unitId = value || 'all';
    } else if (key === 'singleWordOnly') {
      s.singleWordOnly = !!value;
    } else if (key === 'phonics') {
      s.phonics = !!value;
      savePhonicsPref();
      syncPhonicsUrl();
    } else {
      return;
    }
    renderSettingsForms();
    if (G.phase === PHASE.LOBBY) renderLobby();
  }

  /* ---------------- 플레이어 ---------------- */
  function findPlayer(id) {
    for (var i = 0; i < G.players.length; i++) if (G.players[i].id === id) return G.players[i];
    return null;
  }
  function connectedPlayers() { return G.players.filter(function (p) { return p.connected; }); }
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

  /* ---------------- 방 생성 / 닫기 ---------------- */
  function createRoom() {
    if (G.host) { try { G.host.close(); } catch (e) { /* ignore */ } G.host = null; }
    var code = Net.randomRoomCode();
    G.roomCode = code;
    G.players = []; G.round = null; G.roundSeq = 0; G.usedWords = {}; G.stateSeq = 0; G.lastQrCode = null;
    G.phase = PHASE.LOBBY;
    G.transport = { role: 'host', peerReady: false, peers: 0, broadcast: !!window.BroadcastChannel, localOnly: Net.localOnly() };
    G.host = Net.host(code, {
      onMessage: onClientMessage,
      onTransport: function (info) { G.transport = info; updateNetChip(); },
      onPeerLeave: function (cid) { markDisconnected(cid); },
      onStale: function (cid) { markDisconnected(cid); }
    });
    stopTickLoop();
    render();
    applyBgmRule();
  }

  function closeHostWithReason(reason) {
    var host = G.host;
    if (host) {
      try { host.broadcast({ t: 'room_closed', reason: reason || 'closed' }); } catch (e) { /* ignore */ }
      setTimeout(function () { try { host.close(); } catch (e) { /* ignore */ } }, 220);
      G.host = null;
    }
    stopTickLoop();
    if (Snd) Snd.cancelSpeech();
  }

  function newRoom() {
    closeHostWithReason('new_room');
    createRoom();
  }

  function backToSetup() {
    closeHostWithReason('back_to_settings');
    G.phase = PHASE.SETUP;
    G.roomCode = null;
    G.players = []; G.round = null; G.roundSeq = 0; G.usedWords = {}; G.stateSeq = 0; G.lastQrCode = null;
    render();
    applyBgmRule();
  }

  function playgroundUrl() {
    if (window.CHAEUM_PLAYGROUND_URL) return window.CHAEUM_PLAYGROUND_URL;
    try {
      var q = new URLSearchParams(location.search).get('playground');
      if (q) return q;
    } catch (e) { /* ignore */ }
    try { return new URL('../../hall/', location.href).href; } catch (e) { return '../../hall/'; }
  }

  function goPlayground() {
    closeHostWithReason('playground');
    G.phase = PHASE.SETUP;
    render();
    applyBgmRule();
    setTimeout(function () {
      try { location.href = playgroundUrl(); } catch (e) { /* ignore */ }
    }, 380);
  }

  /* ---------------- 클라이언트 메시지 처리 ---------------- */
  function onClientMessage(fromId, msg) {
    var p = findPlayer(fromId);
    if (p) p.lastSeen = now();
    switch (msg.t) {
      case 'join': handleJoin(fromId, msg); break;
      case 'sync_req':
        if (!p || !p.connected) {
          handleJoin(fromId, msg);
        } else if (G.host) {
          if (msg.seq == null || msg.seq !== G.stateSeq) sendState(fromId);
          G.host.send(fromId, { t: 'sync_ack', at: now(), seq: G.stateSeq, no: G.round ? G.round.no : 0 });
        }
        break;
      case 'leave': markDisconnected(fromId); break;
      case 'answer': handleAnswer(fromId, msg); break;
    }
  }

  function handleJoin(fromId, msg) {
    if (G.phase === PHASE.SETUP || !G.host) return;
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
      p = { id: fromId, name: nm, score: 0, correctCount: 0, totalMs: 0, wrong: 0, connected: true, lastSeen: now(), joinedAt: now() };
      G.players.push(p);
    }
    sendState(fromId, true);
    broadcastState();
  }

  function sendState(clientId, welcome) {
    if (!G.host) return;
    G.stateSeq++;
    G.host.send(clientId, { t: 'state', state: publicState(), welcome: !!welcome });
  }

  function markDisconnected(cid) {
    var p = findPlayer(cid);
    if (!p || !p.connected) return;
    p.connected = false;
    if (G.phase === PHASE.PLAYING && G.round) {
      if (connectedPlayers().length === 0) { endRound('empty'); return; }
      checkAllCorrect();
      return;
    }
    broadcastState();
  }

  /* 🐣 파닉스 빈칸 문제 — 첫소리 → 가운데 모음 → 끝소리 순환 · 보기 4개 */
  function buildPhonicsRound(word) {
    if (!G.settings.phonics || !PHON) return null;
    var kind = BLANK_KINDS[(G.roundSeq - 1 + BLANK_KINDS.length) % BLANK_KINDS.length];
    var b = PHON.makeBlank(word.w, kind);
    if (!b) return null;
    return {
      display: b.display, answer: b.answer, choices: b.choices,
      blankIndex: b.blankIndex, kind: b.kind, word: b.word
    };
  }

  function handleAnswer(fromId, msg) {
    if (G.phase !== PHASE.PLAYING || !G.round || !G.host) return;
    var r = G.round;
    if (msg.no != null && msg.no !== r.no) return;
    var p = findPlayer(fromId);
    if (!p || !p.connected) return;
    if (r.correct.some(function (c) { return c.id === fromId; })) return;
    var pick = normalizeAnswer(msg.word);
    /* 🐣 파닉스 빈칸 모드: 보낸 글자(letter)가 빈칸 정답인지로 판정 */
    var ok = (r.phonics && r.phonics.answer)
      ? (pick !== '' && pick === normalizeAnswer(r.phonics.answer))
      : (pick !== '' && pick === normalizeAnswer(r.word));
    if (!ok) {
      p.wrong = (p.wrong || 0) + 1;
      G.host.send(fromId, { t: 'answer_result', ok: false, no: r.no, picked: String(msg.word == null ? '' : msg.word) });
      return;
    }
    var elapsedMs = clamp(now() - r.startedAt, 0, ROUND_MS);
    var sec = Math.round(elapsedMs / 10) / 100; // 0.01초 단위
    var pts = BASE_PTS + Math.round(BONUS_PTS * Math.max(0, 1 - sec / (ROUND_MS / 1000)));
    p.score += pts;
    p.correctCount += 1;
    p.totalMs += elapsedMs;
    var first = r.correct.length === 0;
    r.correct.push({ id: p.id, name: p.name, timeSec: sec, pts: pts, first: first });
    G.host.send(fromId, { t: 'answer_result', ok: true, pts: pts, timeSec: sec, first: first, no: r.no });
    checkAllCorrect();
  }

  function checkAllCorrect() {
    if (G.phase !== PHASE.PLAYING || !G.round) return;
    var r = G.round;
    var conn = connectedPlayers();
    var all = conn.length > 0 && conn.every(function (g) {
      return r.correct.some(function (c) { return c.id === g.id; });
    });
    if (all) endRound('all_correct');
    else broadcastState();
  }

  /* ---------------- 게임 진행 ---------------- */
  function pickWord(pool) {
    var avail = pool.filter(function (x) { return !G.usedWords[x.w.toLowerCase()]; });
    if (!avail.length) { G.usedWords = {}; avail = pool.slice(); }
    var w = avail[Math.floor(Math.random() * avail.length)];
    G.usedWords[w.w.toLowerCase()] = 1;
    return w;
  }

  /* 유사도: 첫 글자 같음 + 길이 비슷 + 앞 두 글자 같음 */
  function similarity(a, b) {
    var s = 0;
    var al = a.toLowerCase(), bl = b.toLowerCase();
    if (al.charAt(0) === bl.charAt(0)) s += 3;
    var d = Math.abs(al.length - bl.length);
    if (d === 0) s += 2; else if (d === 1) s += 1;
    if (al.length >= 2 && bl.length >= 2 && al.slice(0, 2) === bl.slice(0, 2)) s += 1;
    return s;
  }

  function buildOptions(word, pool, difficulty) {
    var seen = {};
    seen[word.w.toLowerCase()] = 1;
    var cands = [];
    function add(list) {
      list.forEach(function (c) {
        var k = c.w.toLowerCase();
        if (seen[k]) return;
        seen[k] = 1;
        cands.push(c);
      });
    }
    add(shuffle(pool.slice()));
    if (cands.length < 3) add(shuffle(buildPool(G.settings.bookId, 'all', G.settings.singleWordOnly)));
    if (cands.length < 3) add(shuffle(allBooksPool(G.settings.singleWordOnly)));

    cands.forEach(function (c) { c._sim = similarity(word.w, c.w); c._r = Math.random(); });
    if (difficulty === 'normal') {
      cands.sort(function (a, b) { return (b._sim - a._sim) || (a._r - b._r); });   // 비슷한 단어 먼저
    } else {
      cands.sort(function (a, b) { return (a._sim - b._sim) || (a._r - b._r); });   // 다른 단어 먼저
    }
    var head = shuffle(cands.slice(0, Math.min(6, cands.length))).slice(0, 3);
    var picks = head.map(function (c) { return c.w; });
    return shuffle(picks.concat([word.w]));
  }

  function startGame() {
    if (G.phase !== PHASE.LOBBY) return;
    var pool = buildPool(G.settings.bookId, G.settings.unitId, G.settings.singleWordOnly);
    var conn = connectedPlayers();
    if (pool.length < 4 || conn.length < 1) { renderLobby(); return; }
    G.players.forEach(function (p) { p.score = 0; p.correctCount = 0; p.totalMs = 0; p.wrong = 0; });
    G.usedWords = {};
    G.roundSeq = 0;
    startRound();
  }

  function startRound() {
    var pool = buildPool(G.settings.bookId, G.settings.unitId, G.settings.singleWordOnly);
    if (pool.length < 4) { backToLobby(); return; }
    var word = pickWord(pool);
    var options = buildOptions(word, pool, G.settings.difficulty);
    G.roundSeq += 1;
    var t0 = now();
    G.round = {
      no: G.roundSeq,
      word: word.w,
      say: word.say || word.w,
      meaning: word.m || '',
      grp: word.grp || '',
      ipa: word.ipa || '',
      options: options,
      phonics: buildPhonicsRound(word),   /* 🐣 파닉스 빈칸 모드일 때만 { display, choices, ... } */
      answerIdx: options.indexOf(word.w),
      difficulty: G.settings.difficulty,
      startedAt: t0,
      endsAt: t0 + ROUND_MS,
      correct: [],
      reason: null,
      revealEndsAt: null
    };
    G.phase = PHASE.PLAYING;
    G.lastTickBroadcast = 0;
    G.lastBeepSec = 0;
    startTickLoop();
    broadcastState();
    applyBgmRule();
    if (Snd) Snd.speak(G.round.say);
    render();
  }

  function endRound(reason) {
    if (G.phase !== PHASE.PLAYING || !G.round) return;
    G.round.reason = reason || 'manual';
    G.round.revealEndsAt = now() + REVEAL_MS;
    G.phase = PHASE.REVEAL;
    G.lastTickBroadcast = 0;
    if (Snd) {
      Snd.cancelSpeech();
      Snd.sfx(G.round.correct.length ? 'correct' : 'timeup');
    }
    broadcastState();
    applyBgmRule();
    hostTick();
  }

  function nextRound() {
    if (G.phase !== PHASE.REVEAL) return;
    if (G.roundSeq >= G.settings.rounds) { endGame(); return; }
    startRound();
  }

  function endGame() {
    if (G.phase !== PHASE.PLAYING && G.phase !== PHASE.REVEAL) return;
    stopTickLoop();
    if (Snd) Snd.cancelSpeech();
    G.phase = PHASE.RESULT;
    broadcastState();
    applyBgmRule();
    if (Snd) Snd.sfx('award');
  }

  function backToLobby() {
    stopTickLoop();
    G.phase = PHASE.LOBBY;
    G.round = null;
    broadcastState();
    applyBgmRule();
  }

  function playAgain() {
    if (G.phase !== PHASE.RESULT) return;
    stopTickLoop();
    G.players.forEach(function (p) { p.score = 0; p.correctCount = 0; p.totalMs = 0; p.wrong = 0; });
    G.round = null; G.roundSeq = 0; G.usedWords = {};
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

  function updateSpeakFx() {
    var stage = $('#listenStage');
    if (!stage) return;
    var speaking = !!(Snd && Snd.isSpeaking()) && G.phase === PHASE.PLAYING;
    stage.classList.toggle('is-speaking', speaking);
  }

  function hostTick() {
    var t = now();
    if (G.phase === PHASE.PLAYING && G.round) {
      var left = G.round.endsAt - t;
      renderTimer(Math.max(0, left), ROUND_MS);
      updateSpeakFx();
      var secLeft = Math.ceil(left / 1000);
      if (secLeft <= 3 && secLeft >= 1 && secLeft !== G.lastBeepSec) {
        G.lastBeepSec = secLeft;
        if (Snd) Snd.sfx('countdown');
      }
      if (left <= 0) { endRound('timeout'); return; }
      if (t - G.lastTickBroadcast >= 200) {
        G.lastTickBroadcast = t;
        if (G.host) G.host.broadcast({ t: 'tick', phase: 'playing', leftMs: Math.max(0, left), totalMs: ROUND_MS, no: G.round.no });
      }
    } else if (G.phase === PHASE.REVEAL && G.round) {
      var rleft = G.round.revealEndsAt - t;
      var rs = $('#revealSec');
      if (rs) rs.textContent = formatRevealSec(rleft);
      if (rleft <= 0) { nextRound(); return; }
      if (t - G.lastTickBroadcast >= 250) {
        G.lastTickBroadcast = t;
        if (G.host) G.host.broadcast({ t: 'tick', phase: 'reveal', leftMs: Math.max(0, rleft), totalMs: REVEAL_MS, no: G.round.no });
      }
    }
  }

  function applyBgmRule() {
    if (!Snd) return;
    /* 로비 · 라운드 진행 · 정답 공개에서 재생 (발음 중에는 자동 덕킹). 설정 · 시상대에서는 정지. */
    if (G.phase === PHASE.LOBBY || G.phase === PHASE.PLAYING || G.phase === PHASE.REVEAL) Snd.play();
    else Snd.pause();
  }

  /* ---------------- 상태 전송 ---------------- */
  function publicState() {
    var revealed = G.phase === PHASE.REVEAL || G.phase === PHASE.RESULT;
    var r = G.round;
    var round = null;
    if (r) {
      var leftMs = 0;
      if (G.phase === PHASE.PLAYING) leftMs = Math.max(0, r.endsAt - now());
      else if (G.phase === PHASE.REVEAL) leftMs = Math.max(0, r.revealEndsAt - now());
      round = {
        no: r.no,
        totalMs: ROUND_MS,
        leftMs: leftMs,
        options: r.options,
        correct: r.correct.map(function (c) { return { id: c.id, name: c.name, timeSec: c.timeSec, pts: c.pts, first: c.first }; }),
        reason: r.reason,
        word: revealed ? r.word : null,
        phonics: r.phonics ? {
          display: r.phonics.display,
          choices: r.phonics.choices,
          blankIndex: r.phonics.blankIndex,
          kind: r.phonics.kind
        } : null,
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
    return {
      seq: G.stateSeq,
      phase: G.phase,
      roomCode: G.roomCode,
      settings: {
        rounds: G.settings.rounds,
        difficulty: G.settings.difficulty,
        bookId: G.settings.bookId,
        bookName: book ? book.name : '',
        unitId: G.settings.unitId,
        unitLabel: unitLabel,
        singleWordOnly: G.settings.singleWordOnly,
        phonics: !!G.settings.phonics
      },
      players: G.players.map(function (p) {
        return { id: p.id, name: p.name, score: p.score, connected: p.connected, correctCount: p.correctCount };
      }),
      round: round
    };
  }

  function broadcastState() {
    G.stateSeq++;
    if (G.host) G.host.broadcast({ t: 'state', state: publicState() });
    render();
  }

  /* ---------------- 렌더링 ---------------- */
  function studentUrl(code) {
    var base;
    try { base = new URL('../index.html', location.href).href; } catch (e) { base = '../index.html'; }
    var q = '?room=' + encodeURIComponent(code);
    if (Net.localOnly()) q += '&local=1';
    if (G.settings.phonics) q += '&phonics=1';
    return base + q;
  }

  function renderQr(code) {
    var box = $('#qrBox');
    if (!box || !QR) return;
    var url = studentUrl(code);
    if (G.lastQrCode === url) return;
    G.lastQrCode = url;
    box.innerHTML = '';
    var r = QR.mount(box, url, { size: 190, margin: 3, dark: '#2a2344', light: '#ffffff' });
    box.setAttribute('data-qr-version', r ? String(r.version) : '0');
    box.setAttribute('data-qr-url', url);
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
    var labels = { lobby: '대기 중', playing: '듣는 중', reveal: '정답 공개', result: '시상식' };
    var cls = { playing: 'is-playing', reveal: 'is-reveal' };
    phaseChip.hidden = !inRoom;
    phaseChip.textContent = labels[phase] || '';
    phaseChip.className = 'chip chip-phase' + (cls[phase] ? ' ' + cls[phase] : '');
    roundChip.hidden = !inRoom || !G.round || phase === PHASE.LOBBY;
    roundChip.textContent = '라운드 ' + (G.round ? G.round.no : 0) + ' / ' + G.settings.rounds;

    $('#btnReveal').hidden = phase !== PHASE.PLAYING;
    $('#btnNewRoom').hidden = !inRoom;
    $('#btnBackSettings').hidden = !inRoom;
    renderBgmQuick();
    updateNetChip();
  }

  /* 게임 중 상단바 배경음악 음소거 아이콘 (규칙: 배경음악 카드는 게임 중 숨김 — 1탭 토글만 유지) */
  function renderBgmQuick() {
    var btn = $('#btnBgmMute');
    if (!btn) return;
    btn.hidden = !(G.phase === PHASE.PLAYING || G.phase === PHASE.REVEAL);
    var muted = !!(Snd && Snd.isMuted());
    var icon = btn.querySelector('[data-icon]');
    if (icon) {
      var want = muted ? 'soundOff' : 'soundOn';
      if (icon.getAttribute('data-icon') !== want) {
        icon.setAttribute('data-icon', want);
        icon.removeAttribute('data-icon-done');
        Icons.mount(btn);
      }
    }
    btn.classList.toggle('is-muted', muted);
    btn.setAttribute('aria-pressed', muted ? 'true' : 'false');
    btn.setAttribute('aria-label', muted ? '배경음악 음소거 해제' : '배경음악 음소거');
  }

  function renderLobby() {
    var code = G.roomCode || '-----';
    $('#roomCodeText').textContent = code;
    $('#joinUrl').textContent = studentUrl(code);
    renderQr(code);

    var conn = connectedPlayers();
    $('#rosterCount').textContent = String(conn.length);
    var hint = $('#rosterHint');
    if (conn.length >= 1) { hint.textContent = '준비 완료! 게임을 시작할 수 있어요'; hint.classList.add('is-ready'); }
    else { hint.textContent = '학생이 1명 이상 입장하면 시작할 수 있어요'; hint.classList.remove('is-ready'); }

    var roster = $('#rosterList');
    if (!G.players.length) {
      roster.innerHTML = '<li class="roster-empty">아직 입장한 학생이 없어요. 방 코드 <b>' + esc(code) + '</b> 를 알려 주거나 QR 코드를 찍게 해 주세요.</li>';
    } else {
      roster.innerHTML = G.players.map(function (p) {
        return '<li class="player-chip' + (p.connected ? '' : ' is-off') + '">' +
          '<span class="dot">' + esc(initialOf(p.name)) + '</span>' +
          '<span class="nm">' + esc(p.name) + '</span>' +
          '<span class="state">' + (p.connected ? '입장' : '연결 끊김') + '</span>' +
          '</li>';
      }).join('');
    }

    var pool = buildPool(G.settings.bookId, G.settings.unitId, G.settings.singleWordOnly);
    var poolInfo = $('#poolInfo');
    if (pool.length < 4) {
      poolInfo.innerHTML = '출제할 단어가 4개 미만이에요. 다른 책·유닛을 고르거나 "단일 영단어만 출제"를 꺼 주세요.';
    } else {
      var book = findBook(G.settings.bookId);
      poolInfo.innerHTML = '출제 가능 단어 <b>' + pool.length + '개</b> · ' + esc(book ? book.name : '') +
        ' · 난이도 ' + (G.settings.difficulty === 'normal' ? '보통' : '쉬움') + ' · ' + G.settings.rounds + '라운드' +
        (G.settings.phonics ? ' · 🐣 파닉스 빈칸' : '');
    }
    $('#btnStartGame').disabled = conn.length < 1 || pool.length < 4;
  }

  function renderTimer(leftMs, totalMs) {
    var el = $('#timerText');
    if (el) el.textContent = (Math.max(0, leftMs) / 1000).toFixed(1);
    var fill = $('#timerBarFill');
    var frac = totalMs > 0 ? clamp(leftMs / totalMs, 0, 1) : 0;
    if (fill) fill.style.width = (frac * 100).toFixed(1) + '%';
    var bar = $('#timerBar');
    if (bar) {
      bar.classList.toggle('is-warn', leftMs <= 3000 && leftMs > 0 && G.phase === PHASE.PLAYING);
      bar.classList.toggle('is-live', leftMs > 0 && G.phase === PHASE.PLAYING);
      bar.setAttribute('data-frac', frac.toFixed(3));
    }
    var num = $('.timer-num');
    if (num) num.classList.toggle('is-warn', leftMs <= 3000 && leftMs > 0 && G.phase === PHASE.PLAYING);
  }

  function renderScoreboard() {
    var list = $('#scoreList');
    if (!list) return;
    var arr = G.players.slice().sort(function (a, b) { return b.score - a.score || a.joinedAt - b.joinedAt; });
    var html = '';
    arr.forEach(function (p, i) {
      html += '<li class="score-row' + (i === 0 && p.score > 0 ? ' is-top' : '') + (p.connected ? '' : ' is-off') + '">' +
        '<span class="rk">' + (i + 1) + '</span>' +
        '<span class="nm">' + esc(p.name) + (p.connected ? '' : ' (나감)') + '</span>' +
        '<span class="sc">' + p.score + '</span></li>';
    });
    if (!html) html = '<li class="score-row"><span class="nm">학생을 기다리는 중...</span></li>';
    list.innerHTML = html;
  }

  function renderLiveList() {
    var list = $('#liveList');
    if (!list) return;
    var r = G.round;
    if (!r || !r.correct.length) {
      list.innerHTML = '<li class="live-empty">아직 아무도 못 잡았어요</li>';
      return;
    }
    list.innerHTML = r.correct.map(function (c, i) {
      return '<li class="live-item' + (i === 0 ? ' is-first' : '') + '">' +
        '<span class="live-rk">' + (i === 0 ? '<span data-icon="medal1"></span>' : (i + 1)) + '</span>' +
        '<span class="live-nm">' + esc(c.name) + '</span>' +
        '<span class="live-time">' + c.timeSec.toFixed(2) + 's</span>' +
        '<span class="live-pts">+' + c.pts + '</span></li>';
    }).join('');
    Icons.mount(list);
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

    var fb = $('#fastestBanner');
    if (r.correct.length) {
      var top = r.correct[0];
      $('#fastestText').textContent = top.name + ' · ' + top.timeSec.toFixed(2) + 's!';
      fb.hidden = false;
    } else {
      fb.hidden = true;
    }

    var html = '';
    r.correct.forEach(function (c, i) {
      html += '<li><span class="rk ' + (i === 0 ? 'r1' : i === 1 ? 'r2' : 'r3') + '">' + (i + 1) + '등</span>' +
        '<span>' + esc(c.name) + '</span><span class="tm">' + c.timeSec.toFixed(2) + 's</span><span class="pts">+' + c.pts + '점</span></li>';
    });
    if (!html) {
      html = '<li class="none">' + (r.reason === 'timeout' ? '시간 초과! 아무도 못 잡았어요' : '아무도 못 잡았어요') + '</li>';
    }
    $('#revealPoints').innerHTML = html;
  }

  function renderGame() {
    var r = G.round;
    var phase = G.phase;
    $('#roundLabel').textContent = '라운드 ' + (r ? r.no : 0) + ' / ' + G.settings.rounds;
    $('#difficultyChip').textContent = G.settings.difficulty === 'normal' ? '보통' : '쉬움';

    $('#revealOverlay').hidden = phase !== PHASE.REVEAL;

    renderScoreboard();
    renderLiveList();

    if (phase === PHASE.PLAYING && r) {
      renderTimer(Math.max(0, r.endsAt - now()), ROUND_MS);
    } else if (phase === PHASE.REVEAL && r) {
      renderRevealOverlay();
      var rs = $('#revealSec');
      if (rs) rs.textContent = formatRevealSec(r.revealEndsAt - now());
    }
  }

  function buildRankRows() {
    return G.players.slice()
      .sort(function (a, b) { return b.score - a.score || a.joinedAt - b.joinedAt; })
      .map(function (p) { return { id: p.id, name: p.name, score: p.score, correctCount: p.correctCount }; });
  }

  function renderResult() {
    var rows = buildRankRows();
    var top = rows[0];
    $('#resultTitle').textContent = (top && top.score > 0) ? (top.name + ' 우승!') : '시상식';
    var book = findBook(G.settings.bookId);
    $('#resultSub').textContent = '총 ' + G.roundSeq + '라운드 · ' + (G.settings.difficulty === 'normal' ? '보통' : '쉬움') + ' · ' + (book ? book.name : '');

    /* 시상대: 2등 · 1등 · 3등 순서로 배치 */
    var podium = $('#podium');
    var slots = [
      { rank: 2, row: rows[1], icon: 'medal2' },
      { rank: 1, row: rows[0], icon: 'trophy' },
      { rank: 3, row: rows[2], icon: 'medal3' }
    ];
    podium.innerHTML = slots.map(function (s) {
      if (!s.row) return '<div class="podium-col pos-' + s.rank + ' is-empty" aria-hidden="true"></div>';
      return '<div class="podium-col pos-' + s.rank + '">' +
        '<span class="podium-medal" data-icon="' + s.icon + '"></span>' +
        '<span class="podium-rank">' + s.rank + '등</span>' +
        '<span class="podium-name">' + esc(s.row.name) + '</span>' +
        '<span class="podium-score">' + s.row.score + '점</span>' +
        '<span class="podium-step"></span>' +
        '</div>';
    }).join('');
    Icons.mount(podium);

    var rest = rows.slice(3);
    $('#resultList').innerHTML = rest.map(function (row, i) {
      return '<li class="result-row"><span class="rank">' + (i + 4) + '</span>' +
        '<span class="nm">' + esc(row.name) + '</span>' +
        '<span class="sc">' + row.score + '점</span></li>';
    }).join('');
  }

  var lastRenderedPhase = null;

  function render() {
    var phase = G.phase;
    document.body.setAttribute('data-phase', phase);
    $('#viewSetup').hidden = phase !== PHASE.SETUP;
    $('#viewLobby').hidden = phase !== PHASE.LOBBY;
    $('#viewGame').hidden = !(phase === PHASE.PLAYING || phase === PHASE.REVEAL);
    $('#viewResult').hidden = phase !== PHASE.RESULT;

    if (phase !== lastRenderedPhase) {
      lastRenderedPhase = phase;
      try { window.scrollTo(0, 0); } catch (e) { /* ignore */ }
    }

    renderTopbar();
    if (phase === PHASE.LOBBY) renderLobby();
    if (phase === PHASE.PLAYING || phase === PHASE.REVEAL) renderGame();
    if (phase === PHASE.RESULT) renderResult();
  }

  /* ---------------- 이벤트 ---------------- */
  function copyJoinUrl() {
    var url = studentUrl(G.roomCode || '');
    var btn = $('#btnCopyUrl');
    function done(ok) {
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

  function bind() {
    $('#btnCreateRoom').addEventListener('click', function () {
      if (Snd) Snd.unlock();
      createRoom();
    });
    $('#btnCopyUrl').addEventListener('click', copyJoinUrl);
    $('#btnStartGame').addEventListener('click', function () {
      if (Snd) Snd.unlock();
      startGame();
    });
    $('#btnReveal').addEventListener('click', function () { endRound('manual'); });
    $('#btnNextRound').addEventListener('click', nextRound);
    $('#btnEndFromReveal').addEventListener('click', endGame);
    $('#btnBackSettings').addEventListener('click', backToSetup);
    $('#btnNewRoom').addEventListener('click', newRoom);
    $('#btnResultNewRoom').addEventListener('click', newRoom);
    $('#btnResultPlayground').addEventListener('click', goPlayground);
    $('#btnPlayAgain').addEventListener('click', playAgain);
    $('#btnReplay').addEventListener('click', function () {
      if (G.phase !== PHASE.PLAYING || !G.round || !Snd) return;
      Snd.speak(G.round.say);
      updateSpeakFx();
    });
    $('#btnBgmMute').addEventListener('click', function () {
      if (Snd) Snd.toggleMute();
      renderBgmQuick();
    });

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
      if (!document.hidden && G.phase !== PHASE.SETUP && G.phase !== PHASE.RESULT) applyBgmRule();
    });

    function announceClose() {
      if (G.host) {
        try { G.host.broadcast({ t: 'room_closed', reason: 'host_left' }); } catch (e) { /* ignore */ }
      }
    }
    window.addEventListener('pagehide', announceClose);
    window.addEventListener('beforeunload', announceClose);
  }

  function initSettings() {
    var books = allBooks();
    var vb = null;
    for (var i = 0; i < books.length; i++) if (/^VB/i.test(String(books[i].id))) { vb = books[i]; break; }
    G.settings.bookId = (vb || books[0] || {}).id || '';
    G.settings.unitId = 'all';
  }

  function init() {
    initSettings();
    loadPhonicsPref();
    syncPhonicsUrl();
    renderSettingsForms();
    if (Snd) {
      Snd.mount($('#lobbyBgm'));
      if (Snd.onChange) Snd.onChange(renderBgmQuick);
    }
    bind();
    render();

    /* debug / QA hooks (다른 게임 보드와 같은 방식) */
    window.__listenBoard = {
      G: G, publicState: publicState, startGame: startGame,
      endRound: endRound, nextRound: nextRound, buildPhonicsRound: buildPhonicsRound
    };
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
