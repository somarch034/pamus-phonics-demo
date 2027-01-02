/*!
 * 단어 퍼즐 조립 (Word Puzzle) · 칠판 보드 (host / game master)
 * ------------------------------------------------------------
 * - 방 생성(room code) · 로비(QR/학생 목록/설정) · 라운드 진행(뜻 힌트 + 빈칸 단어 + 타이머 + 속도 보너스)
 * - 라운드 공개 · 최종 시상대 · 같은 방으로 다시 하기 · 새 방 · ← 설정(room_closed 전원 종료)
 * - 점수 규칙 : 완성 기본 60점 + 속도 보너스(남은 시간 비율 × 40, 반올림) + 순위 보너스(1등 +30 / 2등 +20 / 3등 +10)
 * - 단어 데이터 : window.CHAEUM_GAME_WORDS (books → units → words) 어댑터
 *   · 알파벳 A~Z 로만 된 단어(/^[A-Za-z]+$/, 3글자 이상)만 출제
 *   · m(한국어 뜻) 우선, 없으면 grp / ipa(파닉스 소리)를 힌트로 표시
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
  function shuffle(arr, rng) {
    rng = rng || Math.random;
    for (var i = arr.length - 1; i > 0; i--) {
      var j = Math.floor(rng() * (i + 1));
      var t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    }
    return arr;
  }
  function hashSeed(str) {
    var h = 2166136261 >>> 0;
    for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function seededRng(seed) {
    var h = seed >>> 0;
    return function () {
      h = (h + 0x6D2B79F5) >>> 0;
      var t = h;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  var Icons = window.ChaeumPuzzleIcons;
  var Audio = window.ChaeumPuzzleAudio;
  var Net = window.PuzzleNet;
  var QR = window.ChaeumQR;
  var PHON = window.ChaeumPhonics;      /* 🐣 파닉스 청크 공용 도우미 (phonics_mode.js) */
  var PHONICS_LS = 'chaeum_puzzle_phonics_v1';

  var ALPHA = 'abcdefghijklmnopqrstuvwxyz'.split('');

  /* ---------------- 단어 덱 어댑터 (window.CHAEUM_GAME_WORDS) ---------------- */
  var ALPHA_WORD_RE = /^[A-Za-z]+$/;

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
  function hintOf(w) {
    if (w.m) return String(w.m);
    var bits = [];
    if (w.grp) bits.push(String(w.grp));
    if (w.ipa) bits.push(String(w.ipa));
    if (bits.length) return '소리 ' + bits.join(' ');
    return '';
  }
  function flattenBook(book) {
    var out = [];
    if (!book || !Array.isArray(book.units)) return out;
    book.units.forEach(function (u) {
      if (!u || !Array.isArray(u.words)) return;
      u.words.forEach(function (w) {
        if (!w || !w.w) return;
        out.push({ w: String(w.w), hint: hintOf(w), grp: w.grp ? String(w.grp) : '', ipa: w.ipa ? String(w.ipa) : '' });
      });
    });
    return out;
  }
  function buildPool(deck) {
    var books = deck === 'all' ? allBooks() : [findBook(deck)].filter(Boolean);
    var seen = {}, out = [];
    books.forEach(function (b) {
      flattenBook(b).forEach(function (it) {
        var w = it.w.trim();
        if (!ALPHA_WORD_RE.test(w)) return;          // 알파벳만 된 단어 (숙어·하이픈 제외)
        if (w.length < 3 || w.length > 12) return;
        if (!it.hint) return;                          // 힌트가 없는 단어는 출제하지 않음
        var key = w.toLowerCase();
        if (seen[key]) return;
        seen[key] = 1;
        out.push({ w: key, hint: it.hint });
      });
    });
    return out;
  }

  /* ---------------- 상수 & 상태 ---------------- */
  var PHASE = { SETUP: 'setup', LOBBY: 'lobby', PLAYING: 'playing', REVEAL: 'reveal', PODIUM: 'podium' };
  var REVEAL_MS = 1500;
  var HEARTBEAT_TIMEOUT = 11000;
  var MAX_PLAYERS = 40;
  var DIFF_LABEL = { easy: '쉬움 · 빈칸 1~2칸', normal: '보통 · 빈칸 2~3칸', hard: '어려움 · 절반 이상' };

  var G = {
    phase: PHASE.SETUP,
    roomCode: null,
    settings: { deck: 'all', rounds: 10, difficulty: 'normal', timeLimit: 15, phonics: false },
    players: [],
    playerSeq: 0,
    roundNo: 0,
    roundSeq: 0,
    round: null,
    reveal: null,
    podium: null,
    usedWords: {},
    host: null,
    transport: { peerReady: false, peers: 0, broadcast: false, localOnly: false },
    tickTimer: null,
    heartbeatTimer: null,
    revealTimer: null,
    revealLeft: 0,
    lastTickSent: 0,
    countdownSec: -1,
    lastBgmTrack: null,
    verifyPing: {}
  };

  /* ---------------- 🐣 파닉스 청크 모드 설정 (localStorage + URL ?phonics=1) ---------------- */
  function loadPhonicsPref() {
    var on = null;
    try {
      var q = new URLSearchParams(location.search).get('phonics');
      if (q != null) on = (q === '1' || q === 'true');
    } catch (e) { }
    if (on == null) {
      try { var ls = localStorage.getItem(PHONICS_LS); if (ls != null) on = (ls === '1'); } catch (e) { }
    }
    G.settings.phonics = !!on && !!PHON;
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
  /* 단어 → 소리 덩어리 배열 (2~4조각). 영단어가 아니거나 조각이 1개면 null */
  function chunkOfWord(word) {
    if (!PHON) return null;
    var raw = String(word == null ? '' : word).trim();
    if (!/^[A-Za-z]+$/.test(raw) || raw.length < 2) return null;
    var chunks = PHON.splitChunks(raw);
    if (!chunks || chunks.length < 2) return null;
    return chunks;
  }
  /* 학생별 청크 타일 (정답 조각 + 방해 조각 2장, 총 4~6장) — 문자열 배열 */
  function chunkTilesFor(word) {
    if (!PHON) return [];
    var list = PHON.makeChunkTiles(word) || [];
    return list.map(function (t) { return String(t.ch).toLowerCase(); });
  }

  /* ---------------- 화면 전환 ---------------- */
  function showView(name) {
    $('#viewSetup').hidden = name !== 'setup';
    $('#viewLobby').hidden = name !== 'lobby';
    $('#viewGame').hidden = name !== 'game';
    $('#viewPodium').hidden = name !== 'podium';
    $('#phaseChip').hidden = name === 'setup';
    $('#roundChip').hidden = !(name === 'game' || name === 'podium');
    $('#btnReveal').hidden = !(name === 'game' && G.phase === PHASE.PLAYING);
    $('#btnNewRoomTop').hidden = !(name === 'lobby' || name === 'podium');
    $('#btnBackSettings').hidden = name === 'setup';
    updatePhaseChip();
  }
  function updatePhaseChip() {
    var el = $('#phaseChip');
    if (!el) return;
    var label = { setup: '설정', lobby: '로비', playing: '진행 중', reveal: '정답 공개', podium: '시상대' }[G.phase] || G.phase;
    el.textContent = label;
    el.className = 'chip chip-phase is-' + G.phase;
  }
  function showToast(text) {
    var el = $('#boardToast');
    if (!el) return;
    el.textContent = text;
    el.hidden = false;
    el.classList.remove('show');
    void el.offsetWidth;
    el.classList.add('show');
    clearTimeout(el._t);
    el._t = setTimeout(function () { el.hidden = true; el.classList.remove('show'); }, 1900);
  }

  /* ---------------- 설정 폼 ---------------- */
  function settingSeg(label, key, opts, current) {
    var html = '<div class="setting"><span class="setting-label">' + esc(label) + '</span><div class="seg">';
    opts.forEach(function (o) {
      html += '<button type="button" class="seg-btn' + (String(o[0]) === String(current) ? ' is-active' : '') + '" data-setting="' + key + '" data-value="' + o[0] + '">' + esc(o[1]) + '</button>';
    });
    html += '</div></div>';
    return html;
  }
  function settingsHtml() {
    var books = allBooks();
    var s = G.settings;
    var deckOptions = '<option value="all">전체 덱 (모든 책)</option>' + books.map(function (b) {
      return '<option value="' + esc(b.id) + '">' + esc(b.name + (b.sub ? ' · ' + b.sub : '')) + '</option>';
    }).join('');
    return '' +
      settingSeg('라운드 수', 'rounds', [['5', '5라운드'], ['10', '10라운드'], ['15', '15라운드'], ['20', '20라운드']], String(s.rounds)) +
      settingSeg('빈칸 난이도', 'difficulty', [['easy', '쉬움'], ['normal', '보통'], ['hard', '어려움']], s.difficulty) +
      settingSeg('제한 시간', 'timeLimit', [['10', '10초'], ['15', '15초'], ['20', '20초']], String(s.timeLimit)) +
      '<div class="setting"><span class="setting-label">단어 덱</span><select class="select" data-setting-select="deck" aria-label="단어 덱">' + deckOptions + '</select></div>' +
      '<div class="setting setting-phonics"><span class="setting-label">🐣 파닉스</span>' +
        '<label class="toggle"><input type="checkbox" data-setting-check="phonics"' + (s.phonics ? ' checked' : '') + '>' +
        '<span class="toggle-track"></span><span class="toggle-text"><b>🐣 파닉스 청크</b><small>1글자씩 대신 소리 덩어리 큰 타일을 순서대로 톡톡!</small></span></label></div>';
  }
  function renderSettingsForms() {
    var html = settingsHtml();
    [$('#setupSettings'), $('#lobbySettings')].forEach(function (c) {
      if (!c) return;
      c.innerHTML = html;
      var sel = c.querySelector('select[data-setting-select="deck"]');
      if (sel) sel.value = G.settings.deck;
    });
    updatePoolInfo();
  }
  function updatePoolInfo() {
    var el = $('#poolInfo');
    if (!el) return;
    var pool = buildPool(G.settings.deck);
    el.innerHTML = '출제 가능한 단어 <b>' + pool.length + '</b>개 · 라운드 <b>' + G.settings.rounds + '</b> · ' + esc(DIFF_LABEL[G.settings.difficulty]) + ' · 제한시간 <b>' + G.settings.timeLimit + '초</b>' + (G.settings.phonics ? ' · <b>🐣 파닉스 청크</b>' : '');
  }
  function setSetting(key, value) {
    var s = G.settings;
    if (key === 'rounds') {
      var r = parseInt(value, 10);
      if ([5, 10, 15, 20].indexOf(r) < 0) return;
      s.rounds = r;
    } else if (key === 'difficulty') {
      if (['easy', 'normal', 'hard'].indexOf(value) < 0) return;
      s.difficulty = value;
    } else if (key === 'timeLimit') {
      var tl = parseInt(value, 10);
      if ([10, 15, 20].indexOf(tl) < 0) return;
      s.timeLimit = tl;
    } else if (key === 'deck') {
      if (value !== 'all' && !findBook(value)) return;
      s.deck = value;
    } else if (key === 'phonics') {
      s.phonics = !!value && !!PHON;
      savePhonicsPref();
      syncPhonicsUrl();
    } else {
      return;
    }
    renderSettingsForms();
    if (G.phase === PHASE.LOBBY) {
      renderLobbyRoom();
      broadcastState();
    }
    if (G.phase === PHASE.PLAYING && G.round) {
      $('#difficultyChip').textContent = DIFF_LABEL[s.difficulty];
      broadcastState();
    }
  }

  /* ---------------- 퍼즐 생성 ---------------- */
  function makeHidden(word, difficulty) {
    var n = word.length, k;
    if (difficulty === 'easy') k = n <= 3 ? 1 : (Math.random() < 0.5 ? 1 : 2);
    else if (difficulty === 'normal') k = n <= 3 ? 2 : (Math.random() < 0.5 ? 2 : 3);
    else {
      var lo = Math.ceil(n / 2), hi = n - 1;
      if (hi < lo) hi = lo;
      k = lo + Math.floor(Math.random() * (hi - lo + 1));
    }
    k = clamp(k, 1, n - 1);
    var idx = [];
    for (var i = 0; i < n; i++) idx.push(i);
    shuffle(idx);
    var hidden = new Array(n);
    for (var j = 0; j < n; j++) hidden[j] = false;
    for (var m = 0; m < k; m++) hidden[idx[m]] = true;
    return hidden;
  }
  function hiddenIndexes(hidden) {
    var out = [];
    for (var i = 0; i < hidden.length; i++) if (hidden[i]) out.push(i);
    return out;
  }
  var DUMMY_COUNT = { easy: 4, normal: 4, hard: 3 };
  function tilesFor(round, playerId) {
    var rng = seededRng(hashSeed(round.id + ':' + playerId));
    var word = round.word;
    var hidden = hiddenIndexes(round.hidden);
    var tiles = hidden.map(function (i) { return word.charAt(i); });
    var inWord = {};
    for (var i = 0; i < word.length; i++) inWord[word.charAt(i)] = 1;
    var pool = ALPHA.filter(function (ch) { return !inWord[ch]; });
    shuffle(pool, rng);
    var dummies = Math.min(DUMMY_COUNT[round.difficulty] || 3, pool.length);
    for (var d = 0; d < dummies; d++) tiles.push(pool[d]);
    // 오답 더미가 정답과 섞이도록 한 번 더 섞기
    shuffle(tiles, rng);
    return tiles;
  }
  function pickWord() {
    var pool = buildPool(G.settings.deck);
    if (!pool.length) return null;
    var unused = pool.filter(function (x) { return !G.usedWords[x.w]; });
    if (!unused.length) { G.usedWords = {}; unused = pool; }
    var item = unused[Math.floor(Math.random() * unused.length)];
    G.usedWords[item.w] = 1;
    return item;
  }
  function buildRound() {
    var item = pickWord();
    if (!item) return null;
    var word = item.w;
    var phonics = !!G.settings.phonics && !!PHON;
    var chunks = phonics ? chunkOfWord(word) : null;
    if (phonics && !chunks) phonics = false;
    var hidden = makeHidden(word, G.settings.difficulty);
    var pattern = word.split('').map(function (ch, i) { return hidden[i] ? '_' : ch; });
    return {
      id: 'r' + (++G.roundSeq),
      index: G.roundNo + 1,
      total: G.settings.rounds,
      word: word,
      hint: item.hint,
      difficulty: G.settings.difficulty,
      hidden: hidden,
      pattern: pattern,
      phonics: phonics,
      chunks: chunks,
      timeLimitMs: G.settings.timeLimit * 1000,
      startedAt: 0,
      endsAt: 0,
      completed: []
    };
  }

  /* ---------------- 플레이어 & 점수 ---------------- */
  function findPlayer(id) {
    for (var i = 0; i < G.players.length; i++) if (G.players[i].id === id) return G.players[i];
    return null;
  }
  function connectedPlayers() { return G.players.filter(function (p) { return p.connected; }); }
  function rankedPlayers() {
    return G.players.slice().sort(function (a, b) {
      if (b.score !== a.score) return b.score - a.score;
      if (b.correct !== a.correct) return b.correct - a.correct;
      if (a.timeMs !== b.timeMs) return a.timeMs - b.timeMs;
      return a.order - b.order;
    });
  }
  function sanitizeName(name) {
    return String(name == null ? '' : name).replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 10) || '친구';
  }

  /* ---------------- 상태 동기화 ---------------- */
  function buildState() {
    var st = {
      phase: G.phase,
      roomCode: G.roomCode,
      settings: { deck: G.settings.deck, rounds: G.settings.rounds, difficulty: G.settings.difficulty, timeLimit: G.settings.timeLimit, phonics: !!G.settings.phonics },
      rounds: G.settings.rounds,
      roundNo: G.roundNo + 1,
      bgmTrack: Audio.getTrack(),
      players: rankedPlayers().map(function (p) { return { id: p.id, name: p.name, score: p.score, connected: p.connected, correct: p.correct }; }),
      round: null,
      reveal: null,
      podium: null,
      remainingMs: 0
    };
    if (G.phase === PHASE.PLAYING && G.round) {
      st.round = {
        id: G.round.id, index: G.round.index, total: G.round.total, hint: G.round.hint,
        pattern: G.round.pattern, hiddenIdx: hiddenIndexes(G.round.hidden),
        completed: G.round.completed, difficulty: G.round.difficulty,
        phonics: !!G.round.phonics, chunks: G.round.chunks || null
      };
      st.remainingMs = Math.max(0, G.round.endsAt - now());
    } else if (G.phase === PHASE.REVEAL) {
      st.reveal = G.reveal;
    } else if (G.phase === PHASE.PODIUM) {
      st.podium = G.podium;
    }
    return st;
  }
  function broadcastState() {
    if (!G.host) return;
    G.host.broadcast({ type: 'state', state: buildState() });
    G.lastBgmTrack = Audio.getTrack();
  }
  function broadcast(msg, exceptId) {
    if (!G.host) return;
    G.host.broadcast(msg, exceptId);
  }
  function sendRoundTo(pid) {
    if (!G.host || G.phase !== PHASE.PLAYING || !G.round) return;
    var r = G.round;
    G.host.send(pid, {
      type: 'round_start',
      roundId: r.id, index: r.index, total: r.total,
      hint: r.hint, pattern: r.pattern, hiddenIdx: hiddenIndexes(r.hidden),
      difficulty: r.difficulty,
      phonics: !!r.phonics, chunks: r.chunks || null,
      timeLimitMs: r.timeLimitMs,
      remainingMs: Math.max(0, r.endsAt - now()),
      tiles: r.phonics ? chunkTilesFor(r.word) : tilesFor(r, pid)
    });
  }

  /* ---------------- 호스트 연결 ---------------- */
  function openHost(code) {
    G.roomCode = code;
    G.host = Net.host(code, {
      onMessage: onMessage,
      onTransport: onTransport,
      onPeerLeave: function (pid) {
        var p = findPlayer(pid);
        if (p && p.connected) { p.connected = false; renderAll(); broadcastState(); }
      }
    });
  }
  function onTransport(info) {
    G.transport = info;
    var el = $('#netChip');
    if (!el) return;
    el.hidden = false;
    if (info.localOnly) el.textContent = '로컬 연결 모드';
    else if (info.peerReady) el.textContent = 'P2P 연결 · ' + info.peers + '명';
    else if (info.broadcast) el.textContent = '같은 기기 연결 · ' + info.peers + '명';
    else el.textContent = '연결 준비 중...';
  }
  function closeHostAndNotify(reason, extra) {
    if (G.host) {
      G.host.broadcast(Object.assign({ type: 'room_closed', reason: reason || 'closed' }, extra || {}));
      G.host.close();
      G.host = null;
    }
    clearInterval(G.tickTimer); G.tickTimer = null;
    clearInterval(G.heartbeatTimer); G.heartbeatTimer = null;
    clearTimeout(G.revealTimer); G.revealTimer = null;
  }

  /* ---------------- 메시지 처리 ---------------- */
  function onMessage(fromId, msg) {
    if (!msg || !msg.type) return;
    var pid = msg.playerId || fromId;
    var p = findPlayer(pid);
    if (p) p.lastSeen = now();
    if (msg.type === 'hello') onHello(pid, msg);
    else if (msg.type === 'sync_req') onSyncReq(pid, msg);
    else if (msg.type === 'guess') onGuess(pid, msg);
  }
  function sameNick(a, b) {
    return String(a == null ? '' : a).trim().toLowerCase() === String(b == null ? '' : b).trim().toLowerCase();
  }
  /* 튕겼다가 같은 별명으로 다시 들어온 학생에게 기존 슬롯(점수·순위·완성 기록)을
     그대로 돌려줍니다. 슬롯의 id를 새 연결의 id로 바꾸고, 라운드 완성 기록·시상대에 남은
     예전 id도 함께 이어 줍니다. */
  function adoptSlot(p, newPid) {
    var oldId = p.id;
    if (oldId === newPid) return;
    p.id = newPid;
    p.connected = true;
    p.lastSeen = now();
    if (G.round && G.round.completed) G.round.completed.forEach(function (c) { if (c.playerId === oldId) c.playerId = newPid; });
    if (G.reveal && G.reveal.completed) G.reveal.completed.forEach(function (c) { if (c.playerId === oldId) c.playerId = newPid; });
    if (G.reveal && G.reveal.scores) G.reveal.scores.forEach(function (s) { if (s.id === oldId) s.id = newPid; });
    if (G.podium && G.podium.players) G.podium.players.forEach(function (s) { if (s.id === oldId) s.id = newPid; });
    if (G.host && G.host.disconnect) { try { G.host.disconnect(oldId); } catch (e) { /* ignore */ } }
  }
  function onHello(pid, msg) {
    if (!pid) return;
    var p = findPlayer(pid);
    if (p) {
      p.connected = true;
      p.lastSeen = now();
      if (msg.name) p.name = sanitizeName(msg.name);
      greetPlayer(pid);
      return;
    }
    /* 같은 별명의 기존 슬롯이 있으면 먼저 살펴봅니다. */
    var nm = sanitizeName(msg.name);
    var cands = G.players.filter(function (x) { return x.id !== pid && sameNick(x.name, nm); });
    if (cands.length) {
      /* 1) 이미 '끊김'으로 표시된 슬롯 → 그대로 되살림 */
      var offline = cands.filter(function (x) { return !x.connected; });
      if (offline.length) {
        var slot = offline.sort(function (a, b) { return (a.order || 0) - (b.order || 0); })[0];
        adoptSlot(slot, pid);
        slot.connected = true;
        slot.lastSeen = now();
        if (msg.name) slot.name = nm;
        greetPlayer(pid);
        return;
      }
      /* 2) '연결됨'으로 보이는 같은 별명 슬롯들 → 진짜 살아 있는지 핑으로 확인하고,
            대답 없는 유적 슬롯은 이 학생이 이어받습니다. */
      if (!G.verifyPing[pid]) {
        var t0 = now();
        G.verifyPing[pid] = { name: msg.name, ids: cands.map(function (x) { return x.id; }), before: t0, ts: t0 };
        cands.forEach(function (c) {
          if (G.host) { try { G.host.send(c.id, { type: 'ping', ts: t0 }); } catch (e) { /* ignore */ } }
        });
        setTimeout(function () { resolvePendingHello(pid); }, 900);
      }
      return;   /* 핑 응답을 기다리는 동안의 hello 재전송은 조용히 무시 */
    }
    p = addNewPlayer(pid, msg.name);
    if (!p) return;
    greetPlayer(pid);
  }
  function addNewPlayer(pid, name) {
    if (G.players.length >= MAX_PLAYERS) return null;
    var p = {
      id: pid, name: sanitizeName(name), score: 0, connected: true, correct: 0, timeMs: 0,
      order: ++G.playerSeq, lastSeen: now(), roundDone: false, joinedAt: now()
    };
    G.players.push(p);
    return p;
  }
  function greetPlayer(pid) {
    renderAll();
    if (G.host) G.host.send(pid, { type: 'state', state: buildState() });
    if (G.phase === PHASE.PLAYING && G.round) sendRoundTo(pid);
    broadcastState();
  }
  function resolvePendingHello(pid) {
    var pend = G.verifyPing[pid];
    if (!pend) return;
    delete G.verifyPing[pid];
    if (findPlayer(pid)) return;
    var dead = null;
    pend.ids.forEach(function (id) {
      var cur = findPlayer(id);
      if (!cur) return;
      var answered = cur.connected && cur.lastSeen > pend.before;   /* pong 받음 = 살아 있음 */
      if (!answered && !dead) dead = cur;
    });
    if (dead) {
      adoptSlot(dead, pid);
      dead.connected = true;
      dead.lastSeen = now();
      if (pend.name) dead.name = sanitizeName(pend.name);
      greetPlayer(pid);
      return;
    }
    var np = addNewPlayer(pid, pend.name);
    if (np) greetPlayer(pid);
  }
  function onSyncReq(pid, msg) {
    if (!pid || !G.host) return;
    var p = findPlayer(pid);
    /* 아직 hello 를 못 받은 학생이 상태를 물어오면 이름으로 새로 등록 (P2P 첫 hello 유실 자가 회복) */
    if (!p && msg.name) { onHello(pid, { name: msg.name, resume: true }); return; }
    if (p && !p.connected) { p.connected = true; renderAll(); broadcastState(); }
    G.host.send(pid, { type: 'state', state: buildState() });
    if (msg.needRound !== false && G.phase === PHASE.PLAYING && G.round && (!msg.roundId || msg.roundId !== G.round.id)) sendRoundTo(pid);
  }
  function onGuess(pid, msg) {
    if (G.phase !== PHASE.PLAYING || !G.round) return;
    if (msg.roundId && msg.roundId !== G.round.id) return;
    var p = findPlayer(pid);
    if (!p) return;
    if (p.roundDone) {
      if (G.host) G.host.send(pid, { type: 'guess_result', roundId: G.round.id, correct: false, already: true });
      return;
    }
    var guess = String(msg.word == null ? '' : msg.word).trim().toLowerCase();
    var r = G.round;
    if (guess === r.word) {
      var t = now();
      var rank = r.completed.length;
      var remaining = Math.max(0, r.endsAt - t);
      var ratio = clamp(remaining / r.timeLimitMs, 0, 1);
      var base = 60;
      var speed = Math.round(40 * ratio);
      var rankBonus = [30, 20, 10][rank] || 0;
      var points = base + speed + rankBonus;
      var timeMs = r.timeLimitMs - remaining;
      p.roundDone = true;
      p.score += points;
      p.correct += 1;
      p.timeMs += timeMs;
      var entry = { playerId: pid, name: p.name, rank: rank + 1, points: points, base: base, speed: speed, rankBonus: rankBonus, timeMs: timeMs };
      r.completed.push(entry);
      if (G.host) G.host.send(pid, {
        type: 'guess_result', roundId: r.id, correct: true, rank: rank + 1, points: points,
        breakdown: { base: base, speed: speed, rankBonus: rankBonus }, totalScore: p.score, timeMs: timeMs
      });
      broadcast({ type: 'progress', roundId: r.id, completed: r.completed });
      renderPlayingProgress();
      renderScoreboard();
      Audio.sfx('complete');
      showToast(p.name + ' · ' + (rank + 1) + '등 완성! +' + points + '점');
      broadcastState();
      var waiting = connectedPlayers().filter(function (x) { return !x.roundDone; });
      if (waiting.length === 0) finishRound('all');
    } else {
      Audio.sfx('wrong');
      if (G.host) G.host.send(pid, { type: 'guess_result', roundId: r.id, correct: false });
    }
  }

  /* ---------------- 라운드 진행 ---------------- */
  function startGame() {
    if (!G.host) return;
    if (!buildPool(G.settings.deck).length) { showToast('출제할 수 있는 단어가 없어요. 덱을 바꿔 주세요.'); return; }
    G.players.forEach(function (p) { p.score = 0; p.correct = 0; p.timeMs = 0; p.roundDone = false; });
    G.usedWords = {};
    G.roundNo = 0;
    G.reveal = null;
    G.podium = null;
    G.verifyPing = {};
    startRound();
  }
  function startRound() {
    var r = buildRound();
    if (!r) { goPodium(); return; }
    G.round = r;
    G.phase = PHASE.PLAYING;
    r.startedAt = now();
    r.endsAt = r.startedAt + r.timeLimitMs;
    G.players.forEach(function (p) { p.roundDone = false; });
    $('#revealOverlay').hidden = true;
    showView('game');
    renderPlaying();
    G.players.forEach(function (p) { sendRoundTo(p.id); });
    broadcastState();
    startTick();
    Audio.play();
    Audio.sfx('pop');
  }
  function startTick() {
    clearInterval(G.tickTimer);
    G.countdownSec = -1;
    G.lastTickSent = 0;
    G.tickTimer = setInterval(function () {
      if (G.phase !== PHASE.PLAYING || !G.round) return;
      var r = G.round;
      var left = Math.max(0, r.endsAt - now());
      renderTimer(left, r.timeLimitMs);
      var sec = Math.ceil(left / 1000);
      if (left <= 3000 && left > 0 && sec !== G.countdownSec) { G.countdownSec = sec; Audio.sfx('tick'); }
      if (now() - G.lastTickSent > 240) {
        G.lastTickSent = now();
        broadcast({ type: 'tick', roundId: r.id, remainingMs: left });
      }
      if (left <= 0) finishRound('timeout');
    }, 100);
  }
  function renderTimer(left, limit) {
    var sec = Math.ceil(left / 1000);
    $('#timerSec').textContent = String(sec);
    var ratio = clamp(left / limit, 0, 1);
    var ring = $('#ringFg');
    var circ = 2 * Math.PI * 42;
    ring.style.strokeDasharray = circ.toFixed(1);
    ring.style.strokeDashoffset = (circ * (1 - ratio)).toFixed(1);
    $('#timerRing').classList.toggle('is-low', sec <= 3);
  }
  function finishRound(reason) {
    if (G.phase !== PHASE.PLAYING || !G.round) return;
    clearInterval(G.tickTimer); G.tickTimer = null;
    var r = G.round;
    G.phase = PHASE.REVEAL;
    var scores = rankedPlayers().map(function (p) { return { id: p.id, name: p.name, score: p.score, correct: p.correct, connected: p.connected }; });
    G.reveal = {
      roundId: r.id, index: r.index, total: r.total, word: r.word, hint: r.hint, reason: reason,
      phonics: !!r.phonics, chunks: r.chunks || null,
      completed: r.completed.slice(), scores: scores, isLast: G.roundNo + 1 >= G.settings.rounds
    };
    renderReveal(G.reveal);
    broadcast(Object.assign({ type: 'round_reveal' }, G.reveal));
    broadcastState();
    renderScoreboard();
    updatePhaseChip();
    $('#btnReveal').hidden = true;
    Audio.sfx(r.completed.length ? 'complete' : 'wrong');
    startRevealTimer(REVEAL_MS);
  }
  function startRevealTimer(ms) {
    clearInterval(G.revealTimer);
    G.revealLeft = ms;
    var tick = function () {
      var sec = Math.max(0, Math.ceil(G.revealLeft / 1000));
      var el = $('#revealSec');
      if (el) el.textContent = String(sec);
      if (G.revealLeft <= 0) { clearInterval(G.revealTimer); G.revealTimer = null; nextRound(); return; }
      G.revealLeft -= 100;
    };
    tick();
    G.revealTimer = setInterval(tick, 100);
  }
  function nextRound() {
    if (G.phase !== PHASE.REVEAL) return;
    clearInterval(G.revealTimer); G.revealTimer = null;
    G.roundNo += 1;
    if (G.roundNo >= G.settings.rounds) { goPodium(); return; }
    startRound();
  }
  function goPodium() {
    clearInterval(G.revealTimer); G.revealTimer = null;
    clearInterval(G.tickTimer); G.tickTimer = null;
    G.phase = PHASE.PODIUM;
    G.round = null;
    G.podium = {
      rounds: G.settings.rounds,
      players: rankedPlayers().map(function (p) { return { id: p.id, name: p.name, score: p.score, correct: p.correct, connected: p.connected }; })
    };
    renderPodium(G.podium);
    broadcast(Object.assign({ type: 'podium' }, G.podium));
    broadcastState();
    showView('podium');
    Audio.play();
    Audio.sfx('award');
  }

  /* ---------------- 그리기: 로비 ---------------- */
  function joinUrlFor(code) {
    var q = '?room=' + code + (G.settings.phonics ? '&phonics=1' : '');
    try { return new URL('../' + q, window.location.href).href; } catch (e) { return '../' + q; }
  }
  function renderLobbyRoom() {
    var url = joinUrlFor(G.roomCode);
    $('#roomCodeText').textContent = G.roomCode;
    $('#joinUrl').textContent = url;
    var box = $('#qrSvg');
    try {
      /* O/X·Catch Catch!과 같은 벡터(SVG) QR — 모바일 카메라에서도 모듈 경계가 선명하게 */
      box.innerHTML = QR.toSvg(url, { size: 320, quiet: 4, dark: '#3d2c12', light: '#ffffff' });
      $('#qrNote').textContent = '카메라로 찍으면 방 코드가 자동으로 들어가요';
    } catch (e) {
      box.innerHTML = '';
      $('#qrNote').textContent = 'QR을 만들 수 없어요. 주소를 직접 입력해 주세요.';
    }
  }
  function renderRoster() {
    var list = $('#rosterList');
    var count = connectedPlayers().length;
    $('#rosterCount').textContent = String(count);
    var hint = $('#rosterHint');
    hint.textContent = count ? '학생이 입장하면 바로 게임을 시작할 수 있어요' : '학생이 입장하면 여기에 보여요';
    hint.classList.toggle('is-ready', count > 0);
    $('#btnStartGame').disabled = count < 1;
    if (!G.players.length) {
      list.innerHTML = '<li class="roster-empty">아직 입장한 학생이 없어요. QR 코드를 찍거나 방 코드를 알려 주세요!</li>';
      return;
    }
    list.innerHTML = G.players.map(function (p, i) {
      var cls = 'player-chip' + (p.connected ? '' : ' is-off');
      return '<li class="' + cls + '"><span class="dot">' + (i + 1) + '</span><span class="nm">' + esc(p.name) + '</span>' +
        (p.connected ? '' : '<span class="tflag">오프라인</span>') + '</li>';
    }).join('');
  }

  /* ---------------- 그리기: 진행 화면 ---------------- */
  function patternHtml(pattern, big) {
    return pattern.map(function (ch) {
      if (ch === '_') return '<span class="pz-cell is-blank' + (big ? ' is-big' : '') + '" aria-label="빈칸">?</span>';
      return '<span class="pz-cell is-given' + (big ? ' is-big' : '') + '">' + esc(ch) + '</span>';
    }).join('');
  }
  /* 🐣 파닉스 청크 — 소리 덩어리 칸 (2~4칸) */
  function chunkPatternHtml(chunks) {
    return chunks.map(function (c, i) {
      return '<span class="pz-cell is-blank is-big is-chunk" data-chunk="' + i + '" aria-label="소리 덩어리 ' + (i + 1) + '">?</span>';
    }).join('');
  }
  function renderPlaying() {
    var r = G.round;
    if (!r) return;
    $('#hintMeaning').textContent = r.hint;
    var sub = $('#hintSub');
    sub.hidden = true;
    if (r.phonics && r.chunks) {
      $('#difficultyChip').textContent = '🐣 파닉스 청크 · 소리 덩어리';
      $('#boardPattern').innerHTML = chunkPatternHtml(r.chunks);
    } else {
      $('#difficultyChip').textContent = DIFF_LABEL[r.difficulty] || '';
      $('#boardPattern').innerHTML = patternHtml(r.pattern, true);
    }
    $('#roundChip').textContent = '라운드 ' + r.index + ' / ' + r.total;
    $('#roundChip').hidden = false;
    $('#finishedStrip').hidden = true;
    $('#finishedStrip').innerHTML = '';
    renderTimer(r.timeLimitMs, r.timeLimitMs);
    renderPlayingProgress();
    renderScoreboard();
    updatePhaseChip();
  }
  function renderPlayingProgress() {
    var r = G.round;
    if (!r) return;
    var strip = $('#finishedStrip');
    if (!r.completed.length) {
      strip.hidden = true;
      strip.innerHTML = '';
    } else {
      strip.hidden = false;
      strip.innerHTML = r.completed.slice().sort(function (a, b) { return b.points - a.points; }).map(function (c) {
        return '<span class="finish-chip rank-' + c.rank + '">' + Icons.svg(c.rank === 1 ? 'medal' : 'star', 22) +
          '<b>' + c.rank + '등</b> ' + esc(c.name) + ' <em>+' + c.points + '점</em></span>';
      }).join('');
    }
    var list = $('#correctList');
    if (!list) return;   /* 게임 화면에는 등수판만 (완성 현황은 무대 위 finishedStrip 으로 충분) */
    var done = {};
    r.completed.forEach(function (c) { done[c.playerId] = c; });
    var pending = G.players.filter(function (p) { return !done[p.id]; });
    var html = r.completed.slice().sort(function (a, b) { return a.rank - b.rank; }).map(function (c) {
      return '<li class="correct-item is-done"><span class="ck">' + Icons.svg('check', 22) + '</span><span class="nm">' + esc(c.name) + '</span><span class="pt">+' + c.points + '점 · ' + (c.timeMs / 1000).toFixed(1) + '초</span></li>';
    }).join('');
    pending.forEach(function (p) {
      html += '<li class="correct-item' + (p.connected ? '' : ' is-off') + '"><span class="ck">' + Icons.svg('puzzle', 20) + '</span><span class="nm">' + esc(p.name) + '</span><span class="pt">생각 중...</span></li>';
    });
    if (!html) html = '<li class="correct-empty">아직 입장한 학생이 없어요</li>';
    list.innerHTML = html;
  }
  function renderScoreboard() {
    var list = $('#scoreList');
    var players = rankedPlayers();
    if (!players.length) { list.innerHTML = '<li class="score-empty">학생이 입장하면 점수가 여기에 보여요</li>'; return; }
    list.innerHTML = players.map(function (p, i) {
      var mine = G.round && G.phase === PHASE.PLAYING ? '' : '';
      return '<li class="score-item' + (i < 3 ? ' top-' + (i + 1) : '') + (p.connected ? '' : ' is-off') + '">' +
        '<span class="rank">' + (i + 1) + '</span>' +
        '<span class="nm">' + esc(p.name) + '</span>' +
        '<span class="pts">' + p.score + '<small>점</small></span>' +
        '</li>';
    }).join('');
  }
  function renderReveal(rv) {
    $('#revealOverlay').hidden = false;
    $('#revealWord').textContent = rv.word;
    var m = $('#revealMeaning');
    m.hidden = false;
    m.textContent = '뜻 · ' + rv.hint;
    var fast = $('#revealFastest');
    if (rv.completed.length) {
      var first = rv.completed[0];
      fast.hidden = false;
      fast.innerHTML = '<span class="medal-ico">' + Icons.svg('medal', 40) + '</span>' +
        '<div><b>' + esc(first.name) + '</b> · 1등 완성! <em>' + (first.timeMs / 1000).toFixed(2) + '초</em></div>' +
        '<small>+' + first.points + '점 (기본 ' + first.base + ' + 속도 ' + first.speed + ' + 1등 ' + first.rankBonus + ')</small>';
    } else {
      fast.hidden = false;
      fast.classList.add('is-none');
      fast.innerHTML = '<span class="medal-ico">' + Icons.svg('timer', 36) + '</span><div>아무도 완성하지 못했어요. 다음 단어는 더 쉬울 거예요!</div>';
    }
    if (rv.completed.length) fast.classList.remove('is-none');
    var points = $('#revealPoints');
    if (rv.completed.length) {
      points.innerHTML = rv.completed.slice().sort(function (a, b) { return a.rank - b.rank; }).map(function (c) {
        return '<li class="reveal-point-item"><span class="rp-rank">' + c.rank + '등</span><b>' + esc(c.name) + '</b>' +
          '<span class="rp-calc">기본 ' + c.base + ' + 속도 ' + c.speed + (c.rankBonus ? ' + 순위 ' + c.rankBonus : '') + '</span>' +
          '<span class="rp-pts">+' + c.points + '점</span></li>';
      }).join('');
    } else {
      points.innerHTML = '<li class="reveal-point-item is-none">정답은 <b>' + esc(rv.word) + '</b> (' + esc(rv.hint) + ') 이었어요!</li>';
    }
    $('#btnNextRound').innerHTML = rv.isLast ? '<span data-icon="trophy"></span>최종 시상대' : '<span data-icon="play"></span>다음 라운드';
    Icons.mount($('#btnNextRound'));
    $('#revealSec').textContent = String(Math.ceil(REVEAL_MS / 1000));
  }

  /* ---------------- 그리기: 시상대 ---------------- */
  function renderPodium(pd) {
    var ranked = pd.players || [];
    var title = $('#podiumTitle'), sub = $('#podiumSub');
    if (!ranked.length) {
      title.textContent = '게임 끝!';
      sub.textContent = '참가한 학생이 없었어요';
    } else {
      title.textContent = ranked[0].name + ' 학생, 단어 퍼즐왕!';
      sub.textContent = '총 ' + pd.rounds + '라운드 · 참가 ' + ranked.length + '명';
    }
    var medalFor = ['medal', 'medalSilver', 'medalBronze'];
    var steps = $('#podiumSteps');
    var top = ranked.slice(0, 3);
    // 시상대 배치: 2등 · 1등 · 3등
    var order = [1, 0, 2];
    var html = '';
    order.forEach(function (idx) {
      var p = top[idx];
      if (!p) {
        html += '<div class="podium-step place-' + (idx + 1) + ' is-empty"><div class="podium-name">-</div><div class="podium-block"><span class="podium-place">' + (idx + 1) + '</span></div></div>';
        return;
      }
      html += '<div class="podium-step place-' + (idx + 1) + '">' +
        '<div class="podium-medal">' + Icons.svg(medalFor[idx], 54) + '</div>' +
        '<div class="podium-name">' + esc(p.name) + '</div>' +
        '<div class="podium-score">' + p.score + '점' + (p.correct ? ' · ' + p.correct + '개 완성' : '') + '</div>' +
        '<div class="podium-block"><span class="podium-place">' + (idx + 1) + '등</span></div>' +
        '</div>';
    });
    steps.innerHTML = html;
    var rest = ranked.slice(3);
    var restEl = $('#podiumRest');
    restEl.innerHTML = rest.length ? rest.map(function (p, i) {
      return '<li class="podium-rest-item"><span class="rank">' + (i + 4) + '</span><span class="nm">' + esc(p.name) + '</span><span class="pts">' + p.score + '점</span></li>';
    }).join('') : '';
  }

  /* ---------------- 방 전환 ---------------- */
  function createRoom() {
    if (G.host) closeHostAndNotify('closed');
    var code = Net.randomRoomCode(5);
    openHost(code);
    G.phase = PHASE.LOBBY;
    G.players = [];
    G.playerSeq = 0;
    G.round = null; G.reveal = null; G.podium = null; G.roundNo = 0; G.usedWords = {};
    G.verifyPing = {};
    renderSettingsForms();
    renderLobbyRoom();
    renderRoster();
    renderScoreboard();
    showView('lobby');
    startHeartbeatWatch();
    Audio.play();
    broadcastState();
  }
  function startHeartbeatWatch() {
    clearInterval(G.heartbeatTimer);
    G.heartbeatTimer = setInterval(function () {
      var changed = false;
      G.players.forEach(function (p) {
        if (p.connected && now() - p.lastSeen > HEARTBEAT_TIMEOUT) { p.connected = false; changed = true; }
      });
      if (changed) { renderAll(); broadcastState(); }
    }, 2000);
  }
  function backToSettings() {
    if (G.host) closeHostAndNotify('closed');
    G.phase = PHASE.SETUP;
    G.players = [];
    G.verifyPing = {};
    G.round = null; G.reveal = null; G.podium = null;
    Audio.pause();
    showView('setup');
    $('#phaseChip').hidden = true;
    renderSettingsForms();
  }
  function newRoom(reason) {
    var oldHost = G.host;
    var newCode = Net.randomRoomCode(5);
    if (oldHost) {
      oldHost.broadcast({ type: 'room_closed', reason: reason || 'new_room', newRoomCode: newCode });
      oldHost.close();
      G.host = null;
    }
    clearInterval(G.tickTimer); G.tickTimer = null;
    clearInterval(G.heartbeatTimer); G.heartbeatTimer = null;
    clearInterval(G.revealTimer); G.revealTimer = null;
    G.roomCode = newCode;
    openHost(newCode);
    G.phase = PHASE.LOBBY;
    G.players = [];
    G.playerSeq = 0;
    G.round = null; G.reveal = null; G.podium = null; G.roundNo = 0; G.usedWords = {};
    G.verifyPing = {};
    renderLobbyRoom();
    renderRoster();
    renderScoreboard();
    $('#revealOverlay').hidden = true;
    showView('lobby');
    startHeartbeatWatch();
    Audio.play();
    broadcastState();
  }
  function againSameRoom() {
    if (!G.host) return;
    clearInterval(G.tickTimer); G.tickTimer = null;
    clearInterval(G.revealTimer); G.revealTimer = null;
    G.phase = PHASE.LOBBY;
    G.round = null; G.reveal = null; G.podium = null;
    G.roundNo = 0; G.usedWords = {};
    G.players.forEach(function (p) { p.score = 0; p.correct = 0; p.timeMs = 0; p.roundDone = false; });
    renderLobbyRoom();
    renderRoster();
    renderScoreboard();
    showView('lobby');
    broadcast({ type: 'lobby', roomCode: G.roomCode });
    broadcastState();
  }
  function renderAll() {
    if (G.phase === PHASE.LOBBY) { renderRoster(); }
    else if (G.phase === PHASE.PLAYING) { renderPlayingProgress(); renderScoreboard(); }
    else if (G.phase === PHASE.REVEAL || G.phase === PHASE.PODIUM) { renderScoreboard(); }
  }

  /* ---------------- 초기화 ---------------- */
  function syncBoardMuteIcon() {
    var btn = $('#btnBoardMute');
    if (!btn || !Audio) return;
    var slot = btn.querySelector('[data-icon]');
    if (!slot) return;
    var want = Audio.isMuted() ? 'soundOff' : 'soundOn';
    if (slot.getAttribute('data-icon') !== want) {
      slot.setAttribute('data-icon', want);
      slot.removeAttribute('data-icon-done');
      if (window.ChaeumPuzzleIcons) window.ChaeumPuzzleIcons.mount(btn);
    }
    btn.classList.toggle('is-muted', Audio.isMuted());
    btn.setAttribute('aria-pressed', Audio.isMuted() ? 'true' : 'false');
  }

  function bind() {
    document.addEventListener('click', function (ev) {
      var t = ev.target.closest ? ev.target.closest('[data-setting]') : null;
      if (t) { setSetting(t.getAttribute('data-setting'), t.getAttribute('data-value')); return; }
      var t2 = ev.target.closest ? ev.target.closest('.bgm-track, .bgm-mute, .bgm-random') : null;
      if (t2) return; // BGM 패널 내부 버튼은 Audio 가 직접 처리
    });
    document.addEventListener('change', function (ev) {
      var chk = ev.target.closest ? ev.target.closest('input[data-setting-check]') : null;
      if (chk) { setSetting(chk.getAttribute('data-setting-check'), chk.checked); return; }
      var sel = ev.target.closest ? ev.target.closest('select[data-setting-select]') : null;
      if (sel) setSetting(sel.getAttribute('data-setting-select'), sel.value);
    });

    $('#btnCreateRoom').addEventListener('click', function () {
      Audio.unlock(); Audio.play();
      createRoom();
    });
    $('#btnStartGame').addEventListener('click', function () { startGame(); });
    $('#btnCopyUrl').addEventListener('click', function () {
      var url = joinUrlFor(G.roomCode);
      var done = function () { showToast('입장 주소를 복사했어요!'); };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(url).then(done, function () { showToast(url); });
      } else { showToast(url); }
    });
    $('#btnReveal').addEventListener('click', function () { finishRound('teacher'); });
    $('#btnNextRound').addEventListener('click', function () { nextRound(); });
    $('#btnEndFromReveal').addEventListener('click', function () { clearInterval(G.revealTimer); G.revealTimer = null; goPodium(); });
    $('#btnNewRoomTop').addEventListener('click', function () { newRoom('new_room'); });
    $('#btnBackSettings').addEventListener('click', function () { backToSettings(); });
    $('#btnAgainSameRoom').addEventListener('click', function () { againSameRoom(); });
    $('#btnNewRoomPodium').addEventListener('click', function () { newRoom('new_room'); });
    var link = $('#linkPlayground');
    if (link) {
      link.addEventListener('click', function (ev) {
        ev.preventDefault();
        var href = link.getAttribute('href');
        if (G.host) closeHostAndNotify('closed');
        setTimeout(function () { window.location.href = href; }, 80);
      });
    }
    window.addEventListener('pagehide', function () {
      if (G.host) { try { G.host.broadcast({ type: 'room_closed', reason: 'closed' }); } catch (e) { /* ignore */ } try { G.host.close(); } catch (e) { /* ignore */ } G.host = null; }
    });
    window.addEventListener('beforeunload', function () {
      if (G.host) { try { G.host.broadcast({ type: 'room_closed', reason: 'closed' }); } catch (e) { /* ignore */ } G.host = null; }
    });
    window.addEventListener('pageshow', function (ev) { if (ev.persisted) window.location.reload(); });
  }

  function init() {
    bind();
    if (Audio && Audio.mount) {
      Audio.mount($('#lobbyBgm'));
    }
    if (Audio && Audio.onChange) {
      Audio.onChange(function (st) {
        syncBoardMuteIcon();
        if (G.host && st.trackId !== G.lastBgmTrack) broadcastState();
      });
    }
    var boardMute = $('#btnBoardMute');
    if (boardMute) {
      boardMute.addEventListener('click', function () {
        if (!Audio) return;
        Audio.toggleMute();
        syncBoardMuteIcon();
      });
    }
    syncBoardMuteIcon();
    if (window.ChaeumPuzzleIcons) window.ChaeumPuzzleIcons.mount();
    loadPhonicsPref();
    renderSettingsForms();
    renderScoreboard();
    showView('setup');
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  /* 디버그/테스트용 (읽기 전용) */
  window.ChaeumPuzzleBoard = {
    state: function () { return G; },
    chunkOfWord: chunkOfWord
  };
})();
