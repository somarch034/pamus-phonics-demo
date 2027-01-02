/* ==========================================================================
   채움 게임관 · 스피드 단어 만들기 — 학생 폰 (솔로 연습 + 실시간 컨트롤러 ?room=XXXX)
   --------------------------------------------------------------------------
   ① 솔로 모드 (room 파라미터 없음): 교재/덱 고르고 혼자 10문제 연습
   ② 방 모드 (?room=XXXX): /game/speed/board/ 칠판과 realtime.js 로 연결
      · 입장(이름) → 로비 → 라운드마다 발음 듣고 알파벳 카드 탭 → [제출!]
      · 가장 먼저 정답 제출 = +1점 (칠판이 판정 · 선착순 1등)
      · 오답 = 부드러운 흔들림 + "다시 확인해 보세요!" (그대로 고쳐서 다시 제출)
      · 선생님이 방을 닫으면 room_closed → 입장 화면으로
   ========================================================================== */
(function () {
  'use strict';

  var CFG = window.CHAEUM_SPEED;
  var CORE = window.ChaeumSpeedCore;
  var SFX = window.ChaeumSfx;
  var RT = window.ChaeumRealtime;
  var PHON = window.ChaeumPhonics;   /* 🐣 파닉스 청크 모드 공용 도우미 (아래 청크 타일) */

  var $ = function (s, r) { return (r || document).querySelector(s); };
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }
  function connyById(id) { return CFG.connies.filter(function (c) { return c.id === id; })[0] || CFG.connies[0]; }
  function norm(s) { return CORE.norm(s); }

  /* ======================================================================
     🔊 TTS — 영어 단어 발음 (en-US · 조금 또박또박)
     ====================================================================== */
  var ttsVoice = null;
  function loadVoices() {
    try {
      if (!window.speechSynthesis) return;
      var vs = window.speechSynthesis.getVoices() || [];
      var pref = ['Samantha', 'Google US English', 'Karen', 'Daniel', 'Microsoft Zira', 'Microsoft Aria', 'Alex'];
      var en = vs.filter(function (v) { return /^en[-_]US/i.test(v.lang) || /^en[-_]GB/i.test(v.lang) || /^en/i.test(v.lang); });
      if (!en.length) return;
      for (var p = 0; p < pref.length; p++) {
        for (var i = 0; i < en.length; i++) {
          if (en[i].name.indexOf(pref[p]) >= 0) { ttsVoice = en[i]; return; }
        }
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
  function primeTTS() {
    try {
      if (!window.speechSynthesis) return;
      var u = new window.SpeechSynthesisUtterance(' ');
      u.lang = 'en-US'; u.volume = 0;
      window.speechSynthesis.speak(u);
    } catch (e) { }
  }

  var toastTimer = null;
  function toast(msg, ms) {
    var t = $('#toast');
    if (!t) return;
    t.textContent = msg; t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.hidden = true; }, ms || 2000);
  }

  function setTimerEl(el, sec) {
    if (!el) return;
    var s = Math.max(0, Math.round(sec || 0));
    el.innerHTML = '<b>' + s + '</b>초';
    el.classList.toggle('low', s <= 5);
  }

  function meaningLine(item) {
    if (!item) return '';
    if (item.m) return item.m;
    var bits = [];
    if (item.grp) bits.push(item.grp);
    if (item.ipa) bits.push(item.ipa);
    return bits.join(' · ');
  }

  function coverHTML(o) {
    return '<div class="round-cover-card' + (o.cls ? ' ' + o.cls : '') + '">' +
      '<div class="round-cover-stamp">' + o.stamp + '</div>' +
      '<p class="round-cover-title">' + esc(o.title) + '</p>' +
      '<p class="round-cover-word">' + esc(o.word || '') + '</p>' +
      (o.line ? '<p class="round-cover-sub">' + esc(o.line) + '</p>' : '') +
      (o.sub ? '<p class="round-cover-sub">' + esc(o.sub) + '</p>' : '') +
      (o.plus ? '<span class="round-cover-plus">' + esc(o.plus) + '</span>' : '') +
      '</div>';
  }

  /* ======================================================================
     🎧 SOLO MODE
     ====================================================================== */
  var SOLO_TOTAL = 10, SOLO_TIME = 15;
  var SOLO_LS = 'chaeum_speed_solo_v1';
  var SOLO_PHONICS_LS = 'chaeum_speed_solo_phonics';
  var BGM_LS = 'chaeum_speed_solo_bgm';
  var BGM_TRACK_LS = 'chaeum_speed_solo_bgm_track';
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
  function fillBgmTrackOptions() {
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
  var S = {
    deckId: 'sd1_u1', queue: [], idx: -1, score: 0, correct: 0, word: null,
    pool: [], cardById: {}, slots: [], used: {},
    phonics: false, chunks: null, slotCount: 0,
    timeLimit: SOLO_TIME, timeLeft: SOLO_TIME, deadline: 0,
    tickId: null, autoId: null, phase: 'join', revealed: false, lockUntil: 0
  };

  function soloShow(view) {
    S.phase = view;
    $('#soloJoin').hidden = view !== 'join';
    $('#soloGame').hidden = view !== 'game';
    $('#soloWin').hidden = view !== 'win';
    soloBgmSync();
  }
  function soloBgmSync() {
    try { if (SFX && SFX.bgmPause) SFX.bgmPause(S.phase !== 'game'); } catch (e) { }
  }
  function soloGroupFill() {
    var sel = $('#soloGroup'); sel.innerHTML = '';
    CORE.groups().forEach(function (g) {
      var o = document.createElement('option');
      o.value = g.id; o.textContent = g.label + ' (' + g.count + '단어)';
      sel.appendChild(o);
    });
    sel.value = CORE.deckById(S.deckId).group;
  }
  function soloDeckFill() {
    var group = CORE.deckById(S.deckId).group;
    var sel = $('#soloDeck'); sel.innerHTML = '';
    CORE.groupDecks(group).forEach(function (d) {
      var o = document.createElement('option');
      o.value = d.id; o.textContent = d.label + ' · ' + d.items.length + '단어';
      sel.appendChild(o);
    });
    sel.value = S.deckId;
    var d = CORE.deckById(S.deckId);
    $('#soloInfo').textContent = d.label + ' · ' + d.items.length + '단어 · ' + d.items.slice(0, 5).map(function (it) { return it.w; }).join(', ') + ' …';
  }
  function soloSave() { try { localStorage.setItem(SOLO_LS, JSON.stringify({ deckId: S.deckId, phonics: !!S.phonics })); } catch (e) { } }
  function soloPhonicsSync() {
    var btn = $('#soloPhonicsBtn');
    if (btn) {
      btn.classList.toggle('on', !!S.phonics);
      btn.setAttribute('aria-pressed', S.phonics ? 'true' : 'false');
    }
    var hint = $('#soloModeHint');
    if (hint) hint.textContent = S.phonics
      ? '10문제 · 한 단어 15초 · 🐣 소리 덩어리 큰 버튼을 순서대로 톡톡!'
      : '10문제 · 한 단어 15초 · 혼자 연습하는 모드예요';
  }
  function soloInit() {
    try {
      var o = JSON.parse(localStorage.getItem(SOLO_LS) || '{}') || {};
      if (o.deckId && CORE.decks().some(function (d) { return d.id === o.deckId; })) S.deckId = o.deckId;
      if (o.phonics != null) S.phonics = !!o.phonics;
      var sp = localStorage.getItem(SOLO_PHONICS_LS);
      if (sp != null) S.phonics = (sp === '1');
    } catch (e) { }
    soloGroupFill(); soloDeckFill(); soloPhonicsSync();
    var phBtn = $('#soloPhonicsBtn');
    if (phBtn) phBtn.addEventListener('click', function () {
      if (S.phase === 'game') return;
      S.phonics = !S.phonics;
      try { localStorage.setItem(SOLO_PHONICS_LS, S.phonics ? '1' : '0'); } catch (e) { }
      try { SFX.pop(); } catch (e) { }
      soloSave(); soloPhonicsSync();
    });
    $('#soloGroup').addEventListener('change', function () {
      var list = CORE.groupDecks(this.value);
      if (list.length) S.deckId = list[0].id;
      soloDeckFill(); soloSave();
    });
    $('#soloDeck').addEventListener('change', function () { S.deckId = this.value; soloDeckFill(); soloSave(); });
    $('#soloStartBtn').addEventListener('click', function () { primeTTS(); soloStart(); });
    $('#soloListen').addEventListener('click', function () { if (S.word) { speak(S.word.say || S.word.w); pulse($('#soloListen')); } });
    $('#soloErase').addEventListener('click', soloErase);
    $('#soloSubmit').addEventListener('click', soloSubmit);
    $('#soloAgainBtn').addEventListener('click', function () { primeTTS(); soloStart(); });
    $('#soloAgainDeck').addEventListener('click', function () { soloShow('join'); });
    $('#soloCards').addEventListener('click', function (e) {
      var b = e.target.closest('.acard'); if (!b) return;
      soloTapCard(+b.dataset.card, b);
    });
    $('#soloSlots').addEventListener('click', function (e) {
      var b = e.target.closest('[data-slot]'); if (!b) return;
      soloRemoveSlot(+b.dataset.slot);
    });
    /* 📱 학생 폰은 BGM 을 재생하지 않습니다 — 배경음악은 선생님 칠판 전용 (#98763) */
    soloShow('join');
    window.__phone = { S: S };
  }
  function pulse(el) { if (!el) return; el.classList.remove('playing'); void el.offsetWidth; el.classList.add('playing'); }

  /* 🔤 알파벳 타일 — 기본 3열 3×3 그리드(카드가 많으면 4~5열 자동) · 모음은 은은한 파스텔
     🐣 파닉스 청크 모드 — 소리 덩어리 큰 타일 4~6장(2~3열), 글자 크기 왕 크게 */
  function fillCardGrid(box, pool, phonics) {
    if (!box) return;
    box.innerHTML = '';
    var list = pool || [];
    var cols = phonics ? (list.length <= 4 ? 2 : 3) : (CORE.gridCols ? CORE.gridCols(list.length) : 3);
    box.classList.toggle('phonics', !!phonics);
    box.style.setProperty('--cols', String(cols));
    box.style.setProperty('--rows', String(Math.max(1, Math.ceil(list.length / cols))));
    list.forEach(function (c) {
      var b = document.createElement('button');
      b.type = 'button';
      var txt = String(c.ch);
      b.className = 'acard' + (!phonics && txt.length === 1 && 'aeiou'.indexOf(txt.toLowerCase()) >= 0 ? ' vowel' : '');
      b.dataset.card = String(c.id); b.textContent = txt;
      if (phonics) b.setAttribute('aria-label', '소리 덩어리 ' + txt);
      box.appendChild(b);
    });
    box.scrollLeft = 0; box.scrollTop = 0;
  }

  function soloStart() {
    var deck = CORE.deckById(S.deckId);
    S.queue = CORE.buildQueue(deck.items, SOLO_TOTAL);
    S.idx = -1; S.score = 0; S.correct = 0;
    try { applyBgmForStart(); } catch (e) { }   // 🔀 랜덤이면 게임 시작마다 새 곡부터!
    soloShow('game');
    try { SFX.warm(); } catch (e) { }
    soloNext();
  }
  function soloNext() {
    clearTimeout(S.autoId); clearInterval(S.tickId);
    S.idx++;
    if (S.idx >= S.queue.length) return soloFinish();
    S.word = S.queue[S.idx];
    if (S.phonics && PHON) {
      S.chunks = PHON.splitChunks(S.word.w);
      S.pool = PHON.makeChunkTiles(S.word.w, 2);
      S.slotCount = S.chunks.length;
    } else {
      S.chunks = null;
      S.pool = CORE.buildPool(S.word.w);
      S.slotCount = S.word.w.length;
    }
    S.cardById = {}; S.pool.forEach(function (c) { S.cardById[c.id] = c; });
    S.slots = []; S.used = {}; S.revealed = false; S.lockUntil = 0;
    S.timeLeft = S.timeLimit; S.deadline = Date.now() + S.timeLimit * 1000;
    $('#soloResult').hidden = true;
    setFb($('#soloFb'), soloPrompt(), '');
    fillCardGrid($('#soloCards'), S.pool, !!S.phonics);
    $('#soloSlots').classList.toggle('phonics', !!(S.phonics && S.chunks && S.chunks.length));
    renderSoloTop(); renderSoloSlots(); renderSoloCards();
    try { SFX.blip(); } catch (e) { }
    speak(S.word.say || S.word.w);
    startSoloTick();
  }
  function startSoloTick() {
    clearInterval(S.tickId);
    S.tickId = setInterval(function () {
      if (S.phase !== 'game' || S.revealed) return;
      var left = Math.max(0, Math.ceil((S.deadline - Date.now()) / 1000));
      if (left !== S.timeLeft) { S.timeLeft = left; renderSoloTop(); }
      if (Date.now() >= S.deadline) soloTimeout();
    }, 200);
  }
  function renderSoloTop() {
    $('#soloRound').textContent = 'ROUND ' + Math.min(S.idx + 1, SOLO_TOTAL) + '/' + SOLO_TOTAL;
    $('#soloScore').innerHTML = '⭐ <b>' + S.score + '</b>점';
    setTimerEl($('#soloTimer'), S.timeLeft);
  }
  function soloPrompt() { return (S.phonics && S.chunks) ? '듣고 소리 덩어리를 순서대로 톡톡!' : '듣고 알파벳 카드를 톡톡!'; }
  function renderSoloSlots() {
    var el = $('#soloSlots'); var w0 = S.word ? S.word.w : '';
    var n = S.slotCount || w0.length;
    el.style.setProperty('--n', n || 1);
    if (S.revealed && S.word) {
      var pieces = (S.phonics && S.chunks && S.chunks.length) ? S.chunks : String(S.word.w).toLowerCase().split('');
      el.innerHTML = pieces.map(function (ch) { return '<div class="slot ok">' + esc(ch) + '</div>'; }).join('');
      return;
    }
    var html = '';
    for (var i = 0; i < n; i++) {
      var cid = S.slots[i];
      if (cid == null) html += '<div class="slot empty' + (i === S.slots.length ? ' next' : '') + '">·</div>';
      else html += '<button type="button" class="slot filled" data-slot="' + i + '">' + esc(S.cardById[cid] ? S.cardById[cid].ch : '?') + '</button>';
    }
    el.innerHTML = html;
    $('#soloSubmit').disabled = !(S.slots.length === n && !S.revealed && Date.now() >= S.lockUntil);
    $('#soloErase').disabled = S.revealed || !S.slots.length;
  }
  function renderSoloCards() {
    var cards = $('#soloCards').children;
    for (var i = 0; i < cards.length; i++) {
      var id = +cards[i].dataset.card;
      cards[i].classList.toggle('used', !!S.used[id]);
    }
  }
  function setFb(el, text, cls) {
    el.textContent = text;
    el.className = 'play-feedback' + (cls ? ' ' + cls : '');
  }
  function shake(el) { if (!el) return; el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake'); }

  function soloTapCard(id, btn) {
    if (S.phase !== 'game' || S.revealed || !S.word) return;
    if (S.used[id]) return;
    var cap = S.slotCount || S.word.w.length;
    if (S.slots.length >= cap) { setFb($('#soloFb'), '칸이 다 찼어요! [제출!] 을 눌러요!', 'bad'); return; }
    /* 🐣 파닉스 청크 — 소리 덩어리를 순서대로! 틀린 조각을 누르면 흔들림 + 다시 시도 */
    if (S.phonics && S.chunks && S.chunks.length) {
      var want = S.chunks[S.slots.length];
      var got = S.cardById[id] ? S.cardById[id].ch : '';
      if (got !== want) {
        try { SFX.wrong(); } catch (e) { }
        setFb($('#soloFb'), '❌ 다시 생각해 봐요! 순서대로 톡톡!', 'bad');
        shake(btn); shake($('#soloSlots'));
        return;
      }
    }
    S.slots.push(id); S.used[id] = true;
    try { SFX.pop(); } catch (e) { }
    if (btn) { btn.classList.remove('pop'); void btn.offsetWidth; btn.classList.add('pop'); }
    setFb($('#soloFb'), S.slots.length === cap ? '다 만들었어요! [제출!] 을 눌러요!' : soloPrompt(), '');
    renderSoloSlots(); renderSoloCards();
  }
  function soloRemoveSlot(i) {
    if (S.phase !== 'game' || S.revealed) return;
    if (S.phonics && S.chunks && S.chunks.length && i !== S.slots.length - 1) return;   /* 청크는 마지막 조각부터 차례로 */
    var cid = S.slots[i];
    if (cid == null) return;
    S.slots.splice(i, 1); delete S.used[cid];
    try { SFX.flipBack(); } catch (e) { }
    setFb($('#soloFb'), soloPrompt(), '');
    renderSoloSlots(); renderSoloCards();
  }
  function soloErase() {
    if (S.phase !== 'game' || S.revealed || !S.slots.length) return;
    soloRemoveSlot(S.slots.length - 1);
  }
  function soloSubmit() {
    if (S.phase !== 'game' || S.revealed || !S.word) return;
    var cap = S.slotCount || S.word.w.length;
    if (S.slots.length !== cap) return;
    if (Date.now() < S.lockUntil) return;
    var text = S.slots.map(function (id) { return S.cardById[id].ch; }).join('');
    if (norm(text) === norm(S.word.w)) {
      S.revealed = true; clearInterval(S.tickId);
      S.score++; S.correct++;
      try { SFX.correct(); SFX.cheer(); } catch (e) { }
      renderSoloTop(); renderSoloSlots(); renderSoloCards();
      var line = meaningLine(S.word);
      $('#soloResult').innerHTML = coverHTML({
        stamp: '🏆', title: '정답! +1점!', word: S.word.w, line: line,
        sub: '다음 단어를 준비해요…', plus: '+1점', cls: 'win'
      });
      $('#soloResult').hidden = false;
      S.autoId = setTimeout(soloNext, 1750);
    } else {
      S.lockUntil = Date.now() + 400;
      try { SFX.wrong(); } catch (e) { }
      setFb($('#soloFb'), '❌ 다시 확인해 보세요!', 'bad');
      shake($('#soloSlots'));
      renderSoloSlots();
      setTimeout(function () { if (S.phase === 'game' && !S.revealed) renderSoloSlots(); }, 420);
    }
  }
  function soloTimeout() {
    if (S.revealed || !S.word) return;
    S.revealed = true; clearInterval(S.tickId);
    try { SFX.flipBack(); } catch (e) { }
    renderSoloSlots(); renderSoloCards();
    $('#soloResult').innerHTML = coverHTML({
      stamp: '⏰', title: '시간 초과!', word: S.word.w, line: meaningLine(S.word),
      sub: '다음 단어를 준비해요…'
    });
    $('#soloResult').hidden = false;
    S.autoId = setTimeout(soloNext, 1900);
  }
  function soloFinish() {
    clearInterval(S.tickId); clearTimeout(S.autoId);
    $('#soloResult').hidden = true;
    soloShow('win');
    var d = CORE.deckById(S.deckId);
    $('#soloWinScore').textContent = S.score + '점 / ' + SOLO_TOTAL + '문제';
    $('#soloWinSub').textContent = d.label + ' · 정답 ' + S.correct + '개';
    try { SFX.win(); } catch (e) { }
  }

  /* ======================================================================
     📱 ROOM MODE (?room=XXXX)
     ====================================================================== */
  function cleanRoom(r) { return String(r || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6); }
  var params = new URLSearchParams(location.search);
  var roomParam = cleanRoom(params.get('room')) || '';

  if (!roomParam) {
    soloInit();
    return;   // ── 솔로 모드 ──
  }

  /* ---------- room mode: hide solo screens -------------------------------- */
  document.body.classList.add('room-mode');
  ['soloJoin', 'soloGame', 'soloWin'].forEach(function (id) {
    var el = document.getElementById(id); if (el) el.hidden = true;
  });
  try { document.title = '📱 스피드 단어 만들기 · 채움 플레이그라운드'; } catch (e) { }

  var R = {
    room: roomParam, playerId: null, name: '', joined: false, joining: false, state: null,
    paused: false, rt: null, joinTimer: null, view: '', avKey: '', poolKey: '',
    slots: [], cardById: {}, used: {}, roundLen: 0, revealed: false,
    phonics: false, chunks: null,
    lockUntil: 0, lockTimer: null, leaveOpen: false, lastRound: -1,
    lastMsgAt: 0, lastSyncAt: 0, syncDueAt: 0, stale: false, recoverAt: 0, auto: false
  };
  var VIEW_IDS = { join: 'rmJoin', lobby: 'rmLobby', play: 'rmPlay', winner: 'rmWinner' };

  /* ---------- reliable state sync ----------------------------------------
     폰이 배경에 있다 돌아오면 WebRTC 연결이 소리 없이 끊겨 있는 경우가 있어요.
     그때 화면은 '연결됨' + 로비에 그대로 멈춰요.
     → 로비 대기 중에는 몇 초마다 상태를 다시 요청(sync_req)하고,
       응답이 없으면 연결이 끊긴 것으로 보고 조용히 다시 붙어요. */
  var SYNC_EVERY = 1800;     // 로비 대기 중 상태 재요청 주기
  var SYNC_WAIT = 2200;      // 재요청 응답 대기 한도 (넘으면 끊긴 것)
  var BEAT_AFTER = 3000;     // 라운드 진행 중에는 보드가 1초마다 상태를 보내요 — 이만큼 조용하면 확인
  var PROBE_AFTER = 6000;    // 정지·공개·우승 화면처럼 조용한 구간에서 상태 확인 주기
  var RECOVER_WAIT = 8000;   // 재연결 시도 후 다시 시도까지 기다리는 시간
  var ID_KEY = 'chaeum_speed_pid_' + roomParam;
  function saveIdentity() {
    try { sessionStorage.setItem(ID_KEY, JSON.stringify({ playerId: R.playerId, name: R.name })); } catch (e) { }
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

  /* ---------- realtime ---------------------------------------------------- */
  function connect() {
    var conn = RT.create({
      role: 'client', room: R.room, playerId: R.playerId,
      onMessage: function (msg) { if (conn !== R.rt) return; onRtMessage(msg); },
      onStatus: function () { if (conn === R.rt) updateConnUI(); },
      onPeerOpen: function () { if (conn === R.rt && (R.joined || R.joining)) sendHello(); },
      onPeerClose: function () { if (conn === R.rt) updateConnUI(); }
    });
    R.rt = conn;
  }
  function sendHello() {
    if (!R.playerId || !R.name || !R.rt) return;
    var m = { type: 'hello', playerId: R.playerId, name: R.name };
    if (R.joined || R.auto) m.resync = true;   // 조용한 재연결 — 보드는 환영 토스트 없이 상태만 다시 보내요
    try { R.rt.send(m); } catch (e) { }
  }
  function sendSyncReq() {
    if (!R.joined || !R.rt) return;
    try { R.rt.send({ type: 'sync_req' }); } catch (e) { }
    R.lastSyncAt = Date.now();
    if (!R.syncDueAt) R.syncDueAt = Date.now() + SYNC_WAIT;
  }
  function recoverConnection() {
    if (!R.joined) return;
    R.stale = true; R.syncDueAt = 0; R.lastMsgAt = Date.now(); R.recoverAt = Date.now();
    updateConnUI();
    try { if (R.rt) R.rt.close(); } catch (e) { }
    R.rt = null;
    connect();
    if (R.playerId && R.rt) R.rt.setPlayerId(R.playerId);
    // 같은 playerId·이름으로 다시 hello → 보드가 기존 자리(점수·팀) 그대로 이어 줘요
    setTimeout(function () { if (R.rt && (R.joined || R.joining)) sendHello(); }, 60);
  }
  function onResume() {
    if (!R.joined || !R.rt) return;
    if (document.visibilityState === 'hidden') return;
    if (R.stale) return;                       // 이미 다시 붙는 중
    if (Date.now() - R.lastMsgAt > 12000) { recoverConnection(); return; }
    R.lastSyncAt = 0;
    sendSyncReq();
  }
  function onRtMessage(msg) {
    R.lastMsgAt = Date.now();
    R.syncDueAt = 0;
    if (R.stale) { R.stale = false; updateConnUI(); }
    switch (msg.type) {
      case 'state':
        R.state = msg.state || null; afterState(); break;
      case 'welcome':
        if (msg.playerId !== R.playerId) break;
        R.joined = true; R.joining = false; R.auto = false;
        clearTimeout(R.joinTimer);
        if (msg.state) R.state = msg.state;
        if (!msg.resync) {
          try { SFX.blip(); } catch (e) { }
          toast(msg.rejoined ? '🔄 다시 입장! 이어서 플레이해요!' : '🎉 방에 입장했어요!', 1700);
        }
        afterState(); break;
      case 'replaced':
        R.joined = false; R.joining = false; R.auto = false; R.state = null;
        clearIdentity();
        joinError('다른 기기에서 같은 이름으로 다시 들어왔어요. 이 화면은 잠시 쉬어요!');
        render(); break;
      case 'full':
        R.joining = false; R.joined = false; R.auto = false;
        clearTimeout(R.joinTimer);
        clearIdentity();
        joinError('방이 가득 찼어요! 선생님께 말해 주세요.');
        render(); break;
      case 'kicked':
        R.joined = false; R.joining = false; R.auto = false; R.state = null;
        clearIdentity();
        joinError('선생님 화면에서 내보냈어요. 다시 입장할 수 있어요!');
        render(); break;
      case 'room_closed':
        R.leaveOpen = false;
        R.joined = false; R.joining = false; R.auto = false; R.state = null; R.view = '';
        R.playerId = null; R.poolKey = ''; R.lastRound = -1; R.slots = []; R.used = {};
        clearIdentity();
        try { if (R.rt) { R.rt.close(); R.rt = null; } } catch (e) { }
        joinError(msg.reason === 'newroom' ? '🆕 새 방이 열렸어요! QR을 다시 찍어 주세요.' : '🚪 선생님이 방을 종료했어요!');
        render();
        toast(msg.reason === 'newroom' ? '선생님이 새 방을 열었어요! QR을 다시 찍어 주세요.' : '선생님이 방을 종료했어요!', 2800);
        break;
      case 'wrong':
        onWrong(); break;
    }
  }
  function onWrong() {
    var st = R.state;
    if (!st || st.phase !== 'playing' || st.roundState !== 'active') return;
    R.lockUntil = Date.now() + 380;
    clearTimeout(R.lockTimer);
    try { SFX.wrong(); } catch (e) { }
    setFb($('#rmFb'), '❌ 다시 확인해 보세요!', 'bad');
    shake($('#rmSlots'));
    R.lockTimer = setTimeout(function () { if (R.view === 'play') renderRoomPlay(); }, 400);
  }
  function roomPrompt() { return (R.phonics && R.chunks) ? '듣고 소리 덩어리를 순서대로 톡톡!' : '듣고 알파벳 카드를 톡톡!'; }
  function afterState() {
    var st = R.state;
    R.paused = !!(st && st.paused);
    if (st && st.phase === 'playing' && st.round && st.round.slots) {
      var ph = !!(st.settings && st.settings.phonics);
      if (R.poolKey !== st.roundIndex || R.phonics !== ph) {
        R.poolKey = st.roundIndex;
        R.phonics = ph;
        R.chunks = (ph && st.round.chunks) ? st.round.chunks : null;
        R.slots = []; R.used = {}; R.revealed = false; R.lockUntil = 0;
        R.cardById = {};
        (st.round.pool || []).forEach(function (c) { R.cardById[c.id] = c; });
        R.roundLen = st.round.slots || 0;
        buildRoomPool(st);
        setFb($('#rmFb'), roomPrompt(), '');
        try { SFX.blip(); } catch (e) { }
        speak(st.round.say);
      }
      R.revealed = st.roundState === 'reveal';
    } else {
      R.poolKey = ''; R.lastRound = -1;
    }
    render();
  }

  /* ---------- join --------------------------------------------------------- */
  function joinError(msg) {
    var el = $('#rmJoinError'); if (el) el.textContent = msg || '';
  }
  function onEnterClick() {
    if (R.joining) return;
    var input = $('#rmName');
    var name = (input.value || '').trim();
    if (!name) { joinError('이름이나 별명을 입력해 주세요!'); input.focus(); return; }
    joinError('');
    primeTTS();
    R.name = name.slice(0, 10);
    R.playerId = 'p' + Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-3);
    R.auto = false;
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
    return 'play';
  }
  function render() {
    var view = deriveView(); R.view = view;
    Object.keys(VIEW_IDS).forEach(function (v) {
      var el = document.getElementById(VIEW_IDS[v]);
      if (el) el.hidden = v !== view;
    });
    switch (view) {
      case 'join': renderJoin(); break;
      case 'lobby': renderLobby(); break;
      case 'play': renderRoomPlay(); break;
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
  function renderJoin() {
    $('#rmJoinRoom').textContent = '📱 방 코드 ' + R.room;
    var btn = $('#rmEnterBtn');
    btn.disabled = R.joining;
    btn.textContent = R.joining ? '🟡 들어가는 중...' : '입장!';
  }
  function roomTags() {
    ['#rmLobbyRoom', '#rmPlayRoom', '#rmWinRoom'].forEach(function (s) {
      var el = $(s); if (el) el.textContent = '📱 방 코드 ' + R.room;
    });
  }
  function renderMiniRoster(el) {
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
        ' <span class="rm-mini-score">' + (p.score || 0) + '</span>';
      el.appendChild(span);
    });
  }
  function renderTeamBar(el) {
    if (!el) return;
    var st = R.state;
    if (!st || !st.teamCount || !st.teams) { el.hidden = true; el.innerHTML = ''; return; }
    el.hidden = false; el.innerHTML = '';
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
    var connyId = (me && me.conny) || 1;
    var c = connyById(connyId);
    $('#rmLobbyArt').style.setProperty('--cbg', c.bg);
    $('#rmLobbyImg').src = c.img; $('#rmLobbyImg').alt = c.name;
    $('#rmLobbyName').textContent = (me && me.name) || R.name;
    $('#rmLobbySub').textContent = st ? '방에 입장했어요! 🎉 (' + st.players.length + '명 참가 중)' : '방에 입장했어요! 🎉';
    var td = teamOf(me);
    var phOn = !!(st && st.settings && st.settings.phonics);
    var hint = phOn
      ? '🐣 소리 덩어리를 순서대로 톡톡 눌러 단어를 만들어요! 가장 먼저 제출하면 +1점!'
      : '단어 발음을 듣고 알파벳 카드를 톡톡 눌러 단어를 만들어요! 가장 먼저 제출하면 +1점!';
    if (td) hint = td.emoji + ' ' + td.name + ' 소속! 친구들과 힘을 합쳐 점수를 모아요!';
    if (st && st.settings) {
      hint += ' · ' + st.settings.short + ' · ' + st.totalRounds + '문제 · ' + st.settings.time + '초';
    }
    $('#rmLobbyHint').textContent = hint;
    renderTeamBar($('#rmLobbyTeams'));
    renderMiniRoster($('#rmLobbyRoster'));
  }

  /* ---------- room play (builder) ----------------------------------------- */
  function buildRoomPool(st) {
    fillCardGrid($('#rmCards'), st.round.pool || [], R.phonics);
    var sl = $('#rmSlots'); if (sl) sl.classList.toggle('phonics', !!(R.phonics && R.chunks && R.chunks.length));
  }
  function updateRoomSlots() {
    var el = $('#rmSlots'); var n = R.roundLen || 0;
    if (!n) { el.innerHTML = ''; return; }
    el.style.setProperty('--n', n);
    var st = R.state;
    if (R.revealed && st && st.reveal) {
      var w = String(st.reveal.word || '').toLowerCase();
      var pieces = (R.phonics && R.chunks && R.chunks.length) ? R.chunks : w.split('');
      el.innerHTML = pieces.map(function (ch) { return '<div class="slot ok">' + esc(ch) + '</div>'; }).join('');
      return;
    }
    var html = '';
    for (var i = 0; i < n; i++) {
      var cid = R.slots[i];
      if (cid == null) html += '<div class="slot empty' + (i === R.slots.length && !R.paused ? ' next' : '') + '">·</div>';
      else html += '<button type="button" class="slot filled" data-slot="' + i + '">' + esc(R.cardById[cid] ? R.cardById[cid].ch : '?') + '</button>';
    }
    el.innerHTML = html;
  }
  function updateRoomCards() {
    var cards = $('#rmCards').children;
    for (var i = 0; i < cards.length; i++) {
      var id = +cards[i].dataset.card;
      cards[i].classList.toggle('used', !!R.used[id]);
    }
  }
  function roomCoverHTML(st) {
    var w = st.roundWinner, rv = st.reveal || {};
    var line = rv.meaning || [rv.grp, rv.ipa].filter(Boolean).join(' · ');
    if (w && w.id === R.playerId) {
      return coverHTML({ stamp: '🏆', title: '정답! +1점!', word: rv.word, line: line, sub: '다음 단어를 준비해요…', plus: '+1점', cls: 'win' });
    }
    if (w) {
      var td = (w.team >= 0 && st.teamCount) ? CORE.teamDef(w.team) : null;
      return coverHTML({
        stamp: '🏆', title: (w.name || '친구') + '님 선착순 정답!', word: rv.word, line: line,
        sub: (td ? td.emoji + ' ' + td.name + ' +1점 · ' : '') + '다음 단어를 준비해요…', plus: '+1점'
      });
    }
    return coverHTML({ stamp: '⏰', title: '시간 초과!', word: rv.word, line: line, sub: '다음 단어를 준비해요…' });
  }
  function renderRoomPlay() {
    var st = R.state;
    if (!st || !st.players || !st.round) return;
    roomTags();
    var me = myPlayer();
    $('#rmRound').textContent = 'ROUND ' + (st.roundIndex || 0) + '/' + (st.totalRounds || 0) + (R.phonics ? ' · 🐣' : '');
    $('#rmScore').innerHTML = '⭐ <b>' + ((me && me.score) || 0) + '</b>점';
    setTimerEl($('#rmTimer'), st.timeLeft != null ? st.timeLeft : 0);
    renderTeamBar($('#rmTeams'));
    renderMiniRoster($('#rmPlayRoster'));
    updateRoomSlots();
    updateRoomCards();
    var cover = $('#rmResult');
    if (st.roundState === 'reveal') {
      cover.innerHTML = roomCoverHTML(st);
      cover.hidden = false;
    } else {
      cover.hidden = true;
    }
    $('#rmPaused').hidden = !(st.paused && st.roundState === 'active');
    var canSubmit = st.roundState === 'active' && !st.paused && R.slots.length === R.roundLen && Date.now() >= R.lockUntil;
    $('#rmSubmit').disabled = !canSubmit;
    $('#rmErase').disabled = !(st.roundState === 'active' && !st.paused && R.slots.length > 0);
  }
  function renderWinner() {
    var st = R.state, me = myPlayer();
    roomTags();
    if (!st) return;
    $('#rmWinWho').textContent = st.winnerLabel || '🏆 게임 끝!';
    $('#rmWinSub').textContent = (me ? me.name + ' · ' + (me.score || 0) + '점' : '') + (st.totalRounds ? ' · ' + st.totalRounds + '문제 완주' : '');
    var ol = $('#rmWinRank'); ol.innerHTML = '';
    (st.rank || []).forEach(function (r, i) {
      var li = document.createElement('li');
      if (i === 0) li.className = 'first';
      if (r.team >= 0) {
        var td = CORE.teamDef(r.team);
        li.innerHTML = '<span class="rk-pos">' + (i + 1) + '</span><span class="rk-dot" style="background:' + td.color + '"></span>' +
          '<span class="rk-name">' + td.name + '</span><span class="rk-score">' + r.score + '점</span>';
      } else {
        var cc = connyById(r.conny || 1);
        li.innerHTML = '<span class="rk-pos">' + (i + 1) + '</span><img class="rk-av" src="' + cc.img + '" alt="">' +
          '<span class="rk-name">' + esc(r.name) + '</span><span class="rk-score">' + r.score + '점</span>';
      }
      ol.appendChild(li);
    });
  }

  /* ---------- play interactions ------------------------------------------- */
  function tapCard(cardId, btn) {
    var st = R.state;
    if (!st || st.phase !== 'playing' || st.roundState !== 'active' || st.paused || R.revealed) return;
    if (R.used[cardId]) return;
    if (R.slots.length >= R.roundLen) { setFb($('#rmFb'), '칸이 다 찼어요! [제출!] 을 눌러요!', 'bad'); return; }
    /* 🐣 파닉스 청크 — 소리 덩어리를 순서대로! 틀린 조각을 누르면 흔들림 + 다시 시도 */
    if (R.phonics && R.chunks && R.chunks.length) {
      var want = R.chunks[R.slots.length];
      var got = R.cardById[cardId] ? R.cardById[cardId].ch : '';
      if (got !== want) {
        try { SFX.wrong(); } catch (e) { }
        setFb($('#rmFb'), '❌ 다시 생각해 봐요! 순서대로 톡톡!', 'bad');
        shake(btn); shake($('#rmSlots'));
        return;
      }
    }
    R.slots.push(cardId); R.used[cardId] = true;
    try { SFX.pop(); } catch (e) { }
    if (btn) { btn.classList.remove('pop'); void btn.offsetWidth; btn.classList.add('pop'); }
    setFb($('#rmFb'), R.slots.length === R.roundLen ? '다 만들었어요! [제출!] 을 눌러요!' : roomPrompt(), '');
    renderRoomPlay();
  }
  function removeSlot(i) {
    var st = R.state;
    if (!st || st.phase !== 'playing' || st.roundState !== 'active' || st.paused || R.revealed) return;
    if (R.phonics && R.chunks && R.chunks.length && i !== R.slots.length - 1) return;   /* 청크는 마지막 조각부터 차례로 */
    var cid = R.slots[i];
    if (cid == null) return;
    R.slots.splice(i, 1); delete R.used[cid];
    try { SFX.flipBack(); } catch (e) { }
    setFb($('#rmFb'), roomPrompt(), '');
    renderRoomPlay();
  }
  function eraseLast() {
    var st = R.state;
    if (!st || st.phase !== 'playing' || st.roundState !== 'active' || st.paused || R.revealed) return;
    if (!R.slots.length) return;
    removeSlot(R.slots.length - 1);
  }
  function submitRoom() {
    var st = R.state;
    if (!st || st.phase !== 'playing' || st.roundState !== 'active' || st.paused) return;
    if (R.slots.length !== R.roundLen) return;
    if (Date.now() < R.lockUntil) return;
    var text = R.slots.map(function (id) { return R.cardById[id] ? R.cardById[id].ch : ''; }).join('');
    R.lockUntil = Date.now() + 450;
    try { SFX.blip(); } catch (e) { }
    try { R.rt.send({ type: 'submit', text: text }); } catch (e) { }
    $('#rmSubmit').disabled = true;
    clearTimeout(R.lockTimer);
    R.lockTimer = setTimeout(function () { if (R.view === 'play') renderRoomPlay(); }, 900);
  }

  /* ---------- leave confirm ------------------------------------------------ */
  function renderConfirm() {
    var c = $('#rmConfirm'); if (c) c.hidden = !R.leaveOpen;
  }
  function openLeaveConfirm() { R.leaveOpen = true; renderConfirm(); }
  function closeLeaveConfirm() { R.leaveOpen = false; renderConfirm(); }
  function doLeave() {
    closeLeaveConfirm();
    try { if (R.rt && R.joined) R.rt.send({ type: 'bye', playerId: R.playerId }); } catch (e) { }
    R.joined = false; R.joining = false; R.auto = false; R.state = null; R.view = '';
    R.stale = false; R.syncDueAt = 0;
    R.playerId = null; R.poolKey = ''; R.slots = []; R.used = {};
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
  if (nameInput) nameInput.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); onEnterClick(); } });
  $('#rmEnterBtn').addEventListener('click', onEnterClick);
  $('#rmListen').addEventListener('click', function () {
    var st = R.state;
    if (st && st.round && st.round.say) { speak(st.round.say); pulse($('#rmListen')); }
  });
  $('#rmErase').addEventListener('click', eraseLast);
  $('#rmSubmit').addEventListener('click', submitRoom);
  $('#rmCards').addEventListener('click', function (e) {
    var b = e.target.closest('.acard'); if (!b) return;
    tapCard(+b.dataset.card, b);
  });
  $('#rmSlots').addEventListener('click', function (e) {
    var b = e.target.closest('[data-slot]'); if (!b) return;
    removeSlot(+b.dataset.slot);
  });
  window.addEventListener('pagehide', function () {
    if (R.joined && R.rt) { try { R.rt.send({ type: 'bye', playerId: R.playerId }); } catch (e) { } }
  });
  window.addEventListener('pointerdown', function once() {
    try { SFX.warm(); } catch (e) { }
    window.removeEventListener('pointerdown', once);
  });

  /* ---------- boot --------------------------------------------------------- */
  window.__phone = { R: R, sync: sendSyncReq, recover: recoverConnection };

  // 새로고침·탭 복귀 자동 재입장 — 같은 방에서 같은 이름(playerId)이면 보드가 자리를 그대로 돌려줘요
  var savedId = loadIdentity();
  if (savedId) {
    R.playerId = savedId.playerId; R.name = savedId.name; R.auto = true; R.joining = true;
    var nameEl = $('#rmName'); if (nameEl) nameEl.value = savedId.name;
  }
  connect();
  if (R.playerId && R.rt) R.rt.setPlayerId(R.playerId);
  if (savedId) {
    sendHello();
    clearTimeout(R.joinTimer);
    R.joinTimer = setTimeout(function () {
      if (R.joining && !R.joined) {
        R.joining = false; R.auto = false; R.playerId = null;
        joinError('선생님 화면과 다시 연결하지 못했어요. 이름을 확인하고 [입장!] 을 눌러 주세요!');
        render();
      }
    }, 6000);
  }

  // 상태 동기화 감시 — 로비 대기 중 재요청, 응답 없으면 조용히 재연결
  setInterval(function () {
    if (!R.joined || !R.rt) return;
    if (document.visibilityState === 'hidden') return;
    var now = Date.now();
    if (R.stale) {
      if (now - R.recoverAt > RECOVER_WAIT) recoverConnection();
      return;
    }
    if (R.syncDueAt && now > R.syncDueAt) { recoverConnection(); return; }
    if (R.view === 'lobby') {
      if (now - R.lastSyncAt >= SYNC_EVERY) sendSyncReq();
    } else {
      var st = R.state;
      var beatOn = !!(st && st.phase === 'playing' && st.roundState === 'active' && !st.paused);
      if (now - R.lastMsgAt >= (beatOn ? BEAT_AFTER : PROBE_AFTER)) sendSyncReq();
    }
  }, 700);
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') onResume(); });
  window.addEventListener('pageshow', onResume);
  window.addEventListener('focus', onResume);
  window.addEventListener('online', onResume);

  render();
})();
