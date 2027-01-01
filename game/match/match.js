/* ==========================================================================
   채움 게임관 2호 · 단어·그림 짝 맞추기 — 솔로 / 패스앤플레이 (같은 기기 1~10명)
   - 3D 코니 이디엄 150장 + Sound Doctor SD 1~6 (380단어) · VOCA 제외
   - 카드 뒤집어 단어 ↔ 그림 짝 맞추기 · 짝 성공 = +1점 + 한 번 더!
   - 개인전 / 팀전(2·3·4팀) · 난이도(미리보기·힌트·되돌림)
   - 0원 · 외부 CDN 0개 (sfx.js Web Audio 칩튠 4트랙 + qr.js 오프라인)
   ========================================================================== */
(function () {
  'use strict';

  var DATA = window.CHAEUM_MATCH_DATA;
  var CFG = window.CHAEUM_MATCH;
  var CORE = window.ChaeumMatchCore;
  var SFX = window.ChaeumSfx;

  var $ = function (s, r) { return (r || document).querySelector(s); };
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }
  function connyById(id) { return CFG.connies.filter(function (c) { return c.id === id; })[0] || CFG.connies[0]; }
  function connyImg(id) { return connyById(id).img; }

  /* ---------- state -------------------------------------------------------- */
  var LS_KEY = 'chaeum_match_solo_v1';
  var BGM_LS = 'chaeum_match_bgm';
  var BGM_TRACK_LS = 'chaeum_match_bgm_track';
  var params = new URLSearchParams(location.search);

  var state = {
    deckId: 'idiom_e1', pairs: 8, diff: 'normal', teamCount: 0,
    pickerOpen: false,
    roster: [], draft: { name: '', conny: null },
    inGame: false, players: [], turnIdx: 0,
    phase: 'join', previewLeft: 0, previewEndAt: 0,
    cards: [], firstIdx: -1, secondIdx: -1, busy: false, lock: true, peekOn: false,
    totalPairs: 0, matchedPairs: 0, moves: 0, startTime: 0,
    deck: null, diffDef: null, round: 0
  };
  var timers = { peek: null, wrong: null, match: null, flash: null, banner: null, sub: null, previewTick: null, pvHide: null };

  /* ---------- helpers ------------------------------------------------------ */
  function getDeck(id) { return CORE.deckById(id); }
  function effectivePairs(deck, want) { return Math.max(1, Math.min(want, deck.items.length)); }
  function deckPillText() {
    var d = state.deck;
    var n = effectivePairs(d, state.pairs);
    var t = ' · ' + d.short + ' · ' + n + '쌍 (' + (n * 2) + '장)';
    if (state.teamCount) t += ' · ' + state.teamCount + '팀전';
    return t.replace(/^ · /, '');
  }
  function deckTagText() {
    var d = state.deck;
    var n = effectivePairs(d, state.pairs);
    return d.short + ' · ' + n + '쌍' + (state.teamCount ? ' · ' + state.teamCount + '팀' : '');
  }

  var toastTimer = null;
  function toast(msg, ms) {
    var t = $('#toast');
    if (!t) return;
    t.textContent = msg; t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.hidden = true; }, ms || 1900);
  }
  function setBanner(txt, ms) {
    var b = $('#hintBanner');
    if (!b) return;
    clearTimeout(timers.banner);
    if (!txt) { b.hidden = true; return; }
    b.textContent = txt; b.hidden = false;
    if (ms) timers.banner = setTimeout(function () { b.hidden = true; }, ms);
  }

  /* ---------- settings ----------------------------------------------------- */
  function loadSettings() {
    var ls = {};
    try { ls = JSON.parse(localStorage.getItem(LS_KEY) || '{}') || {}; } catch (e) { ls = {}; }
    var pDeck = params.get('deck');
    var pPairs = +(params.get('pairs') || 0);
    var pDiff = params.get('diff');
    var pTeam = params.get('team');

    if (pDeck && DATA.decks.some(function (d) { return d.id === pDeck; })) state.deckId = pDeck;
    else if (ls.deckId && DATA.decks.some(function (d) { return d.id === ls.deckId; })) state.deckId = ls.deckId;
    else state.deckId = 'idiom_e1';

    if (pPairs && CFG.pairs.some(function (p) { return p.v === pPairs; })) state.pairs = pPairs;
    else if (CFG.pairs.some(function (p) { return p.v === ls.pairs; })) state.pairs = ls.pairs;
    else state.pairs = 8;

    if (pDiff && CFG.difficulties.some(function (d) { return d.id === pDiff; })) state.diff = pDiff;
    else if (CFG.difficulties.some(function (d) { return d.id === ls.diff; })) state.diff = ls.diff;
    else state.diff = 'normal';

    if (pTeam != null && ['0', '2', '3', '4'].indexOf(String(pTeam)) >= 0) state.teamCount = +pTeam;
    else if (ls.teamCount && [0, 2, 3, 4].indexOf(ls.teamCount) >= 0) state.teamCount = ls.teamCount;
    else state.teamCount = 0;

    state.deck = getDeck(state.deckId);
    state.diffDef = CORE.diffById(state.diff);
    state.pickerOpen = !(pDeck && pPairs && pDiff);
  }
  function saveSettings() {
    try {
      localStorage.setItem(LS_KEY, JSON.stringify({
        deckId: state.deckId, pairs: state.pairs, diff: state.diff, teamCount: state.teamCount
      }));
    } catch (e) { }
  }

  /* ======================================================================
     JOIN SCREEN
     ====================================================================== */
  function fillGroupSelect() {
    var sel = $('#joinGroup');
    if (!sel) return;
    var idiomN = CORE.groupDecks('idiom').reduce(function (a, d) { return a + d.items.length; }, 0);
    var sdN = CORE.groupDecks('sd').reduce(function (a, d) { return a + d.items.length; }, 0);
    sel.innerHTML = '<option value="idiom">💬 이디엄 (' + idiomN + '장 · 15세트)</option>' +
      '<option value="sd">🔤 파닉스 SD 1~6 (' + sdN + '단어 · 37유닛)</option>';
    sel.value = state.deck.group;
  }
  function fillDeckSelect(group) {
    var sel = $('#joinDeck');
    if (!sel) return;
    var list = CORE.groupDecks(group);
    sel.innerHTML = '';
    list.forEach(function (d) {
      var o = document.createElement('option');
      o.value = d.id;
      o.textContent = d.label + ' · ' + d.items.length + '장';
      sel.appendChild(o);
    });
    if (state.deck.group === group) sel.value = state.deck.id;
    else if (list.length) { state.deckId = list[0].id; state.deck = list[0]; sel.value = list[0].id; }
  }
  function fillPairsSeg() {
    var wrap = $('#joinPairs');
    if (!wrap) return;
    wrap.innerHTML = '';
    CFG.pairs.forEach(function (p) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'seg-btn' + (state.pairs === p.v ? ' on' : '');
      b.dataset.v = String(p.v);
      b.innerHTML = p.label + '<small>' + p.sub + '</small>';
      b.setAttribute('aria-pressed', state.pairs === p.v ? 'true' : 'false');
      b.addEventListener('click', function () {
        state.pairs = p.v; SFX.pop(); saveSettings(); syncPickerUI();
      });
      wrap.appendChild(b);
    });
  }
  function fillDiffSelect() {
    var sel = $('#joinDiff');
    if (!sel) return;
    sel.innerHTML = '';
    CFG.difficulties.forEach(function (d) {
      var o = document.createElement('option');
      o.value = d.id; o.textContent = d.label;
      sel.appendChild(o);
    });
    sel.value = state.diff;
  }
  function fillTeamSelect() {
    var sel = $('#joinTeam');
    if (!sel) return;
    sel.innerHTML = '';
    CFG.teamModes.forEach(function (m) {
      var o = document.createElement('option');
      o.value = String(m.v); o.textContent = m.label;
      sel.appendChild(o);
    });
    sel.value = String(state.teamCount);
  }
  function syncPickerUI() {
    state.deck = getDeck(state.deckId);
    state.diffDef = CORE.diffById(state.diff);
    $('#deckPill').textContent = deckPillText();
    $('#deckTag').textContent = deckTagText();
    $('#joinGroup').value = state.deck.group;
    fillDeckSelect(state.deck.group);
    var segs = document.querySelectorAll('#joinPairs .seg-btn');
    for (var i = 0; i < segs.length; i++) {
      var on = +segs[i].dataset.v === state.pairs;
      segs[i].classList.toggle('on', on);
      segs[i].setAttribute('aria-pressed', on ? 'true' : 'false');
    }
    $('#joinDiff').value = state.diff;
    $('#joinTeam').value = String(state.teamCount);
    var eff = effectivePairs(state.deck, state.pairs);
    var note = '이 덱은 ' + state.deck.items.length + '장 → 최대 ' + eff + '쌍 (' + (eff * 2) + '장)으로 놀아요.';
    if (state.deck.group === 'idiom') note += ' 그림 카드와 이디엄을 맞춰요!';
    else note += ' 단어 카드와 그림을 맞춰요!';
    if (state.deck.items.length < state.pairs) note = '⚠️ ' + state.deck.label + '은(는) ' + state.deck.items.length + '장이라 ' + eff + '쌍으로 자동 조정돼요. ' + note;
    $('#pairNote').textContent = note;
    renderRoster();
  }

  /* ---------- avatar grid + roster ---------------------------------------- */
  function takenConnies(exceptIdx) {
    var used = {};
    state.roster.forEach(function (r, i) { if (i !== exceptIdx) used[r.conny] = r.name; });
    return used;
  }
  function nextFreeConny() {
    var used = takenConnies();
    for (var i = 0; i < CFG.connies.length; i++) if (!used[CFG.connies[i].id]) return CFG.connies[i].id;
    return null;
  }
  // 코니 8마리를 모두 쓴 뒤(9·10번째 친구)에는 가장 적게 쓴 코니를 골라 겹쳐 써요
  function leastUsedConny() {
    var cnt = {};
    CFG.connies.forEach(function (c) { cnt[c.id] = 0; });
    state.roster.forEach(function (r) { if (cnt[r.conny] != null) cnt[r.conny]++; });
    var best = CFG.connies[0].id;
    for (var i = 0; i < CFG.connies.length; i++) if (cnt[CFG.connies[i].id] < cnt[best]) best = CFG.connies[i].id;
    return best;
  }
  function renderAvGrid() {
    var grid = $('#avGrid');
    if (!grid) return;
    var used = takenConnies();
    var allUsed = CFG.connies.every(function (c) { return !!used[c.id]; });
    var note = $('#avNote');
    if (note) {
      note.hidden = !allUsed;
      note.textContent = allUsed ? '코니는 8마리라 9·10번째 친구는 코니를 같이 써요! 원하는 코니를 골라 주세요.' : '';
    }
    if (state.draft.conny == null || (used[state.draft.conny] && !allUsed)) state.draft.conny = nextFreeConny() || leastUsedConny();
    var key = state.draft.conny + '|' + Object.keys(used).map(function (k) { return k + used[k]; }).join(',');
    if (grid.dataset.key === key) return;
    grid.dataset.key = key;
    grid.innerHTML = '';
    CFG.connies.forEach(function (c) {
      var takenBy = used[c.id];
      var locked = !!takenBy && !allUsed;   // 모두 사용 중이면 겹쳐 쓰기 허용 → 선택 가능
      var sel = state.draft.conny === c.id;
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'av-opt' + (sel ? ' selected' : '') + (locked ? ' used' : '');
      b.style.setProperty('--cbg', c.bg);
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-checked', sel ? 'true' : 'false');
      b.setAttribute('aria-label', c.name + (locked ? ' (' + takenBy + ' 사용 중)' : (takenBy ? ' (' + takenBy + '와 같이 씀)' : '')));
      if (locked) b.disabled = true;
      b.innerHTML = (locked ? '<span class="used-tag">' + esc(takenBy) + '</span>' : '') +
        '<span class="art"><img src="' + c.img + '" alt="" width="52" height="52"></span>' +
        '<span class="cname">' + esc(c.name) + '</span>';
      b.addEventListener('click', function () {
        if (locked) return;
        state.draft.conny = c.id; SFX.pop(); renderAvGrid();
      });
      grid.appendChild(b);
    });
  }
  function renderRoster() {
    var wrap = $('#roster');
    if (!wrap) return;
    if (!state.roster.length) { wrap.hidden = true; wrap.innerHTML = ''; return; }
    wrap.hidden = false;
    wrap.innerHTML = '';
    state.roster.forEach(function (r, i) {
      var c = connyById(r.conny);
      var chip = document.createElement('span');
      chip.className = 'roster-chip';
      var teamHtml = '';
      if (state.teamCount) {
        var td = CORE.teamDef(i % state.teamCount);
        teamHtml = '<span class="rc-team" style="background:' + td.bg + ';color:' + td.color + '">' + td.emoji + ' ' + td.name + '</span>';
      }
      chip.innerHTML = '<img src="' + c.img + '" alt="">' + esc(r.name) + teamHtml +
        '<button type="button" class="rc-x" aria-label="' + esc(r.name) + ' 빼기">✕</button>';
      chip.title = '눌러서 고치기';
      chip.addEventListener('click', function (e) {
        if (e.target.closest('.rc-x')) {
          state.roster.splice(i, 1); SFX.pop(); renderRoster(); renderAvGrid(); return;
        }
        // 고치기: 드래프트로 되돌림
        state.draft = { name: r.name, conny: r.conny };
        state.roster.splice(i, 1);
        $('#nameInput').value = state.draft.name;
        renderRoster(); renderAvGrid();
      });
      wrap.appendChild(chip);
    });
  }

  function addDraftToRoster() {
    var input = $('#nameInput');
    var name = (input.value || '').trim();
    if (!name) { $('#joinError').textContent = '이름이나 별명을 입력해 주세요!'; input.focus(); return false; }
    if (state.draft.conny == null) state.draft.conny = nextFreeConny() || leastUsedConny();
    // 코니 8마리 모두 사용 중(9·10번째)이면 고른 코니를 그대로 겹쳐 써요
    if (takenConnies()[state.draft.conny] && state.roster.length < CFG.connies.length) state.draft.conny = nextFreeConny() || leastUsedConny();
    state.roster.push({ name: name.slice(0, 10), conny: state.draft.conny });
    state.draft = { name: '', conny: null };
    input.value = '';
    $('#joinError').textContent = '';
    return true;
  }

  function onAddFriend() {
    if (state.roster.length >= CFG.maxPlayers - 1) { $('#joinError').textContent = '같이 할 친구는 최대 ' + CFG.maxPlayers + '명까지예요!'; return; }
    if (!addDraftToRoster()) return;
    SFX.pop();
    renderRoster(); renderAvGrid();
    $('#nameInput').focus();
    toast('🎟 ' + state.roster[state.roster.length - 1].name + ' 추가! 다음 친구 이름을 적어 주세요.', 1600);
  }

  function onEnter() {
    var input = $('#nameInput');
    if ((input.value || '').trim()) {
      if (!addDraftToRoster()) return;
    }
    if (!state.roster.length) {
      $('#joinError').textContent = '이름이나 별명을 입력해 주세요!';
      input.focus(); return;
    }
    $('#joinError').textContent = '';
    startWithRoster();
  }

  /* ======================================================================
     GAME
     ====================================================================== */
  function makePlayers() {
    return state.roster.map(function (r) {
      return { name: r.name, conny: r.conny, score: 0, team: -1 };
    });
  }
  function startWithRoster() {
    state.players = makePlayers();
    state.turnIdx = 0;
    if (state.teamCount) CORE.assignTeamsRoundRobin(state.players, state.teamCount);
    state.inGame = true;
    $('#joinScreen').hidden = true;
    $('#gameScreen').hidden = false;
    $('#winModal').hidden = true;
    try { history.replaceState(null, '', location.pathname + '?deck=' + encodeURIComponent(state.deckId) + '&pairs=' + state.pairs + '&diff=' + encodeURIComponent(state.diff) + (state.teamCount ? '&team=' + state.teamCount : '')); } catch (e) { }
    startRound();
  }

  function startRound() {
    clearRoundTimers();
    state.deck = getDeck(state.deckId);
    state.diffDef = CORE.diffById(state.diff);
    try { applyBgmForStart(); } catch (e) { }   // 🔀 랜덤이면 매 판 새 곡부터!
    try { if (SFX && SFX.bgmPause) SFX.bgmPause(true); } catch (e) { }   // ⏱️ 5초 미리보기 동안은 BGM OFF — "시작!" 때 켜져요
    var r = CORE.buildRound(state.deck, state.pairs);
    state.cards = r.cards;
    state.totalPairs = r.totalPairs;
    state.matchedPairs = 0;
    state.moves = 0;
    state.firstIdx = -1; state.secondIdx = -1;
    state.busy = false; state.lock = true; state.peekOn = true;
    state.startTime = 0;                       // ⏱️ 게임 시계는 미리보기가 끝나고 시작!
    state.round++;
    state.players.forEach(function (p) { p.score = 0; });
    if (state.teamCount) CORE.assignTeamsRoundRobin(state.players, state.teamCount);
    $('#winModal').hidden = true;
    $('#pairFlash').hidden = true;
    $('#deckTag').textContent = deckTagText();
    $('#restartBtn').disabled = false;
    renderGrid();
    updateTurnUI();
    updateScoreUI();
    // preload images so flips never flash blank
    state.cards.forEach(function (c) {
      if (c.kind === 'pic') { var im = new Image(); im.src = c.item.img; }
    });
    beginPreview();
  }

  function clearRoundTimers() {
    clearTimeout(timers.peek); clearTimeout(timers.wrong); clearTimeout(timers.match);
    clearTimeout(timers.flash); clearTimeout(timers.sub);
    clearTimeout(timers.banner);
    clearTimeout(timers.pvHide); timers.pvHide = null;
    clearInterval(timers.previewTick); timers.previewTick = null;
  }

  /* ======================================================================
     ⏱️ 시작 전 5초 외우기 미리보기 + 카운트다운
     - 모든 카드를 앞면(전체 그림 · contain)으로 보여주고 "외우세요! 5 → … → 1 → 시작!"
     - 미리보기 중 클릭 잠금 · 끝나면 카드가 뒤집히며 BGM·게임 시계 시작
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
    clearTimeout(timers.pvHide);
    timers.pvHide = setTimeout(function () { b.hidden = true; b.classList.remove('is-go'); }, 950);
  }
  function hidePreviewBadge() {
    var b = $('#previewBadge'); if (b) { b.hidden = true; b.classList.remove('is-go', 'is-tick', 'is-last'); }
    clearTimeout(timers.pvHide); timers.pvHide = null;
  }

  function beginPreview() {
    clearInterval(timers.previewTick);
    clearTimeout(timers.pvHide); timers.pvHide = null;
    state.phase = 'preview';
    state.lock = true; state.peekOn = true; state.busy = false;
    state.previewLeft = PREVIEW_SECS;
    state.previewEndAt = Date.now() + PREVIEW_SECS * 1000;
    var grid = $('#cardGrid');
    grid.classList.add('peek');
    grid.classList.add('locked');
    setBanner('');
    SFX.peek();
    showPreviewBadge(PREVIEW_SECS);
    setTurnSub('👀 외우세요! ' + PREVIEW_SECS + '초 동안 카드를 외워요!');
    timers.previewTick = setInterval(previewTick, 120);
  }

  function previewTick() {
    if (state.phase !== 'preview') return;
    var remain = state.previewEndAt - Date.now();
    var left = Math.max(0, Math.ceil(remain / 1000));
    if (left === state.previewLeft) return;
    var prev = state.previewLeft;
    state.previewLeft = left;
    if (left <= 0) { endPreview(false); return; }
    updatePreviewBadge(left);
    if (left < prev && left <= 3) { try { SFX.tick(); } catch (e) { } }   // 마지막 3초 또각또각
    setTurnSub('👀 외우세요! ' + left + '초 동안 카드를 외워요!');
  }

  function endPreview(skipped) {
    if (state.phase !== 'preview') return;
    clearInterval(timers.previewTick); timers.previewTick = null;
    state.phase = 'playing';
    state.previewLeft = 0;
    state.peekOn = false;
    state.lock = false;
    state.busy = false;
    state.startTime = Date.now();               // ⏱️ 게임 시계 시작!
    var grid = $('#cardGrid');
    grid.classList.remove('peek');
    grid.classList.remove('locked');
    SFX.flipBack(); SFX.blip();
    showGoBadge();
    try { if (SFX && SFX.bgmPause) SFX.bgmPause(false); } catch (e) { }   // 🎵 "시작!" 순간 BGM ON
    setBanner(skipped ? '🃏 바로 시작! 카드를 두 장 뒤집어 짝을 맞춰요!' : '🃏 시작! 카드를 두 장 뒤집어 짝을 맞춰요!', 1500);
    updateTurnUI();
  }

  function skipPreview() {
    if (state.phase !== 'preview') return;
    SFX.pop();
    endPreview(true);
  }

  function cardFaceHTML(c) {
    if (c.kind === 'pic') {
      var cap = '';
      if (state.diffDef.hint) {
        var hintTxt = state.deck.group === 'idiom' ? (c.item.meaning || '') : CORE.maskWord(c.item.text);
        if (hintTxt) cap = '<span class="pic-cap">' + esc(hintTxt) + '</span>';
      }
      return '<span class="pic-wrap"><img src="' + c.item.img + '" alt="" draggable="false" loading="eager">' + cap + '</span>';
    }
    var badge = state.deck.group === 'idiom' ? 'IDIOM' : ((c.item.grp || '') + (c.item.ipa ? ' · ' + c.item.ipa : '') || 'WORD');
    return '<span class="face-badge">' + esc(badge) + '</span>' +
      '<span class="ftext ' + CORE.fitClass(c.item.text) + '">' + esc(c.item.text) + '</span>';
  }

  function renderGrid() {
    var grid = $('#cardGrid');
    grid.className = 'mgrid n' + state.cards.length + ' grid-solo';
    grid.innerHTML = '';
    state.cards.forEach(function (c, i) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'mcard';
      b.dataset.i = String(i);
      b.setAttribute('aria-label', '카드 ' + (i + 1));
      b.innerHTML = '<span class="mcard-in">' +
        '<span class="mcard-back"><span class="studs"><i></i><i></i><i></i><i></i></span><span class="qmark">?</span></span>' +
        '<span class="mcard-face">' + cardFaceHTML(c) + '</span>' +
        '</span>';
      b.addEventListener('click', function () { onCardClick(i); });
      c.el = b;
      grid.appendChild(b);
    });
  }

  function updateCardEl(i) {
    var c = state.cards[i];
    if (!c || !c.el) return;
    c.el.classList.toggle('flipped', c.state === 'up');
    c.el.classList.toggle('matched', c.state === 'matched');
    if (c.state === 'matched') c.el.classList.remove('wrong');
    c.el.setAttribute('aria-disabled', c.state === 'down' ? 'false' : 'true');
  }

  function onCardClick(i) {
    if (!state.inGame || state.phase !== 'playing' || state.lock || state.busy || state.peekOn) return;
    var c = state.cards[i];
    if (!c || c.state !== 'down') return;
    try { SFX.warm(); } catch (e) { }
    SFX.flip();
    c.state = 'up';
    updateCardEl(i);
    if (state.firstIdx < 0) { state.firstIdx = i; return; }

    // 두 번째 카드
    state.secondIdx = i;
    state.busy = true;
    state.moves++;
    var a = state.cards[state.firstIdx];
    var b = c;
    var me = state.players[state.turnIdx] || state.players[0];

    if (a.pairId === b.pairId) {
      timers.match = setTimeout(function () {
        a.state = 'matched'; b.state = 'matched';
        updateCardEl(a.i); updateCardEl(b.i);
        state.matchedPairs++;
        me.score++;
        SFX.match();
        if (state.players.length > 1) SFX.cheer();
        burstAtCard(b.el, 26, 0.9);
        showPairFlash(a.item);
        updateScoreUI();
        state.firstIdx = -1; state.secondIdx = -1; state.busy = false;
        if (state.matchedPairs >= state.totalPairs) {
          timers.sub = setTimeout(finishGame, 800);
          return;
        }
        if (state.players.length > 1) {
          setTurnSub('✨ 짝 성공! ' + me.name + ' 한 번 더!');
        } else {
          setTurnSub('✨ 짝 성공! 계속 이어서!');
        }
        updateTurnUI(true);
      }, 430);
    } else {
      SFX.nomatch();
      a.el.classList.add('wrong'); b.el.classList.add('wrong');
      timers.wrong = setTimeout(function () {
        a.el.classList.remove('wrong'); b.el.classList.remove('wrong');
        SFX.flipBack();
        a.state = 'down'; b.state = 'down';
        updateCardEl(a.i); updateCardEl(b.i);
        state.firstIdx = -1; state.secondIdx = -1; state.busy = false;
        if (state.players.length > 1) nextPlayer();
        updateTurnUI();
      }, state.diffDef.flipBack || 1150);
    }
  }

  function nextPlayer() {
    if (state.players.length <= 1) return;
    state.turnIdx = (state.turnIdx + 1) % state.players.length;
  }

  function activePlayer() { return state.players[state.turnIdx] || state.players[0]; }

  function updateTurnUI(keepSub) {
    var p = activePlayer();
    var c = connyById(p.conny);
    var av = $('#turnAvatar');
    if (av) av.style.setProperty('--cbg', c.bg);
    $('#turnImg').src = c.img;
    $('#turnImg').alt = c.name;
    var who = p.name;
    $('#turnWho').textContent = who;
    if (!keepSub) {
      var teamPfx = state.teamCount ? CORE.teamLabel(p.team) + ' · ' : '';
      if (state.players.length === 1) setTurnSub(teamPfx + '카드를 두 장 뒤집어 짝을 맞춰요!');
      else setTurnSub(teamPfx + '내 차례! 카드를 두 장 뒤집어요!');
    }
    var chips = document.querySelectorAll('#scoreRow .score-chip');
    for (var i = 0; i < chips.length; i++) chips[i].classList.toggle('active', i === state.turnIdx);
  }
  function setTurnSub(txt) { $('#turnSub').textContent = txt; }

  function updateScoreUI() {
    var row = $('#scoreRow');
    if (!row) return;
    row.innerHTML = '';
    state.players.forEach(function (p, i) {
      var c = connyById(p.conny);
      var s = document.createElement('span');
      s.className = 'score-chip' + (i === state.turnIdx ? ' active' : '');
      if (state.teamCount) {
        var td = CORE.teamDef(p.team);
        if (td) s.style.setProperty('--team-color', td.color);
      }
      s.innerHTML = (state.teamCount ? '<span class="team-dot"></span>' : '') +
        '<img src="' + c.img + '" alt="">' + esc(p.name) + ' <b>' + p.score + '</b>';
      row.appendChild(s);
    });
    // 팀 바
    var tb = $('#teamBar');
    if (!tb) return;
    if (!state.teamCount) { tb.hidden = true; tb.innerHTML = ''; return; }
    tb.hidden = false;
    tb.innerHTML = '';
    var ts = CORE.teamScores(state.players, state.teamCount);
    var max = 0;
    ts.forEach(function (t) { if (t.score > max) max = t.score; });
    ts.forEach(function (t) {
      var td = CORE.teamDef(t.team);
      var mem = state.players.filter(function (p) { return p.team === t.team; }).map(function (p) { return p.name; });
      var el = document.createElement('span');
      el.className = 'team-chip' + (t.score === max && max > 0 ? ' lead' : '') +
        (activePlayer() && activePlayer().team === t.team ? ' active-team' : '');
      el.style.setProperty('--team-bg', td.bg);
      el.title = mem.join(', ') || '아직 팀원 없음';
      el.innerHTML = td.emoji + ' ' + td.name + ' <b>' + t.score + '</b>' +
        '<small style="font-size:11px;color:var(--ink-soft)">(' + mem.length + '명)</small>';
      tb.appendChild(el);
    });
  }

  /* ---------- pair flash --------------------------------------------------- */
  function showPairFlash(item) {
    var f = $('#pairFlash');
    if (!f) return;
    $('#pfImg').src = item.img;
    $('#pfText').textContent = item.text;
    var sub;
    if (state.deck.group === 'idiom') {
      sub = item.meaning + (item.example ? ' · ' + item.example : '');
    } else {
      sub = (item.grp ? item.grp + ' ' : '') + (item.ipa || '') + (item.say && item.say !== item.text ? ' · ' + item.say : '');
    }
    $('#pfSub').textContent = sub;
    f.hidden = false;
    // 다시 재생 애니메이션
    f.style.animation = 'none';
    void f.offsetWidth;
    f.style.animation = '';
    speak(item.say || item.text);
    clearTimeout(timers.flash);
    timers.flash = setTimeout(function () { f.hidden = true; }, 2600);
  }

  /* ======================================================================
     FINISH / WIN
     ====================================================================== */
  // 순위가 9줄 이상(최대 10명)이면 모달이 넘치지 않게 촘촘한 목록으로
  function markManyRanks(ol) {
    var n = ol ? ol.children.length : 0;
    var many = n >= 9 && !ol.hidden;
    if (ol && ol.classList) ol.classList.toggle('many', many);
    var card = ol && ol.closest ? ol.closest('.modal-card') : null;
    if (card && card.classList) card.classList.toggle('many-ranks', many);
  }

  function finishGame() {
    state.phase = 'winner';
    state.inGame = false;
    state.lock = true;
    try { if (SFX && SFX.bgmPause) SFX.bgmPause(true); } catch (e) { }   // 🏆 게임 끝 → BGM OFF
    var secs = Math.max(1, Math.round((Date.now() - state.startTime) / 1000));
    SFX.win();
    confetti.rain(90);
    var titleEl = $('#winTitle'), nameEl = $('#winName'), statsEl = $('#winStats'), avEl = $('.win-avatar'), ol = $('#rankList');
    ol.innerHTML = '';

    if (state.teamCount) {
      var ts = CORE.teamScores(state.players, state.teamCount).slice()
        .sort(function (a, b) { return b.score - a.score; });
      var top = ts[0].score;
      var winners = ts.filter(function (t) { return t.score === top; });
      titleEl.textContent = '🏆 팀 우승!';
      nameEl.textContent = winners.map(function (t) { return CORE.teamLabel(t.team); }).join(' · ') + ' 우승!';
      avEl.hidden = true;
      statsEl.textContent = state.totalPairs + '쌍 완성 · ' + state.moves + '번 뒤집기 · ' + secs + '초';
      ts.forEach(function (t, i) {
        var td = CORE.teamDef(t.team);
        var mem = state.players.filter(function (p) { return p.team === t.team; });
        var li = document.createElement('li');
        if (i === 0) li.className = 'first';
        li.innerHTML = '<span class="rk-pos">' + (i + 1) + '</span>' +
          '<span class="rk-dot" style="background:' + td.color + '"></span>' +
          '<span class="rk-name">' + td.emoji + ' ' + td.name + ' · ' + esc(mem.map(function (p) { return p.name; }).join(', ') || '-') + '</span>' +
          '<span class="rk-score">' + t.score + '쌍</span>';
        ol.appendChild(li);
      });
      ol.hidden = false;
    } else {
      var sorted = state.players.slice().sort(function (a, b) { return b.score - a.score; });
      var win = sorted[0];
      var wc = connyById(win.conny);
      avEl.hidden = false;
      $('#winImg').src = wc.img;
      $('#winImg').alt = wc.name;
      avEl.style.setProperty('--cbg', wc.bg);
      if (state.players.length === 1) {
        titleEl.textContent = '🎉 완성!';
        nameEl.textContent = win.name + ' · ' + wc.name;
        statsEl.textContent = state.totalPairs + '쌍 · ' + state.moves + '번 만에 · ' + secs + '초';
        ol.hidden = true;
        burstAtCard(state.cards[0] && state.cards[0].el, 50, 1.3);
      } else {
        titleEl.textContent = '🏆 우승!';
        nameEl.textContent = win.name + ' · ' + wc.name + ' · ' + win.score + '쌍';
        statsEl.textContent = state.totalPairs + '쌍 완성 · ' + state.moves + '번 뒤집기 · ' + secs + '초';
        ol.hidden = false;
        sorted.forEach(function (p, i) {
          var cc = connyById(p.conny);
          var li = document.createElement('li');
          if (i === 0) li.className = 'first';
          li.innerHTML = '<span class="rk-pos">' + (i + 1) + '</span>' +
            '<img class="rk-av" src="' + cc.img + '" alt="">' +
            '<span class="rk-name">' + esc(p.name) + ' · ' + esc(cc.name) + '</span>' +
            '<span class="rk-score">' + p.score + '쌍</span>';
          ol.appendChild(li);
        });
      }
    }
    $('#winModal').hidden = false;
    markManyRanks(ol);
  }

  function onAgain() {
    $('#winModal').hidden = true;
    state.turnIdx = 0;
    startRound();   // ⏱️ 다시 하기에도 5초 미리보기 다시!
  }
  function onOtherDeck() {
    $('#winModal').hidden = true;
    state.inGame = false;
    state.phase = 'join';
    hidePreviewBadge();
    state.lock = true; state.peekOn = false; state.busy = false;
    try { if (SFX && SFX.bgmPause) SFX.bgmPause(true); } catch (e) { }   // 📚 입장 화면 → BGM OFF
    state.roster = state.players.map(function (p) { return { name: p.name, conny: p.conny }; });
    state.draft = { name: '', conny: null };
    $('#nameInput').value = '';
    $('#gameScreen').hidden = true;
    $('#joinScreen').hidden = false;
    syncPickerUI(); renderAvGrid(); renderRoster();
    window.scrollTo(0, 0);
  }

  /* ======================================================================
     CONFETTI (canvas · 0 deps)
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
     TTS (English pronunciation · same voice logic as Game 1)
     ====================================================================== */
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
      if (SFX && SFX.bgmDuck) SFX.bgmDuck(true);
      u.onend = function () { if (SFX && SFX.bgmDuck) SFX.bgmDuck(false); };
      u.onerror = function () { if (SFX && SFX.bgmDuck) SFX.bgmDuck(false); };
      window.speechSynthesis.speak(u);
    } catch (e) { }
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
    try { SFX.bgmPause(true); } catch (e) { }   // 📚 입장 화면에서는 BGM 꺼둠 — 게임 시작하면 나와요!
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
      if (now && !state.inGame) toast('🎵 ' + bgmChoiceLabel() + ' 음악 준비 완료! 게임을 시작하면 나와요.', 1600);
      else toast(now ? ('🎵 ' + bgmChoiceLabel() + ' 음악을 켰어요!') : '🔇 배경음악을 껐어요.', 1400);
    });
  }

  /* ======================================================================
     INIT
     ====================================================================== */
  function init() {
    loadSettings();
    fillGroupSelect();
    fillDeckSelect(state.deck.group);
    fillPairsSeg();
    fillDiffSelect();
    fillTeamSelect();
    syncPickerUI();
    renderAvGrid();

    // picker
    var picker = $('#deckPicker');
    picker.hidden = !state.pickerOpen;
    $('#changeDeckBtn').setAttribute('aria-expanded', state.pickerOpen ? 'true' : 'false');
    $('#changeDeckBtn').addEventListener('click', function () {
      state.pickerOpen = !state.pickerOpen;
      picker.hidden = !state.pickerOpen;
      this.setAttribute('aria-expanded', state.pickerOpen ? 'true' : 'false');
      SFX.pop();
    });
    $('#joinGroup').addEventListener('change', function () {
      fillDeckSelect(this.value);
      state.deck = getDeck(state.deckId);
      saveSettings(); syncPickerUI(); renderAvGrid();
    });
    $('#joinDeck').addEventListener('change', function () {
      state.deckId = this.value;
      state.deck = getDeck(this.value);
      saveSettings(); syncPickerUI(); renderAvGrid();
    });
    $('#joinDiff').addEventListener('change', function () {
      state.diff = this.value; state.diffDef = CORE.diffById(state.diff); saveSettings(); syncPickerUI();
    });
    $('#joinTeam').addEventListener('change', function () {
      state.teamCount = +this.value; saveSettings(); syncPickerUI(); renderRoster();
    });
    $('#nameInput').addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); if (state.roster.length) onEnter(); else onAddFriend(); }
    });
    $('#addFriendBtn').addEventListener('click', onAddFriend);
    $('#enterBtn').addEventListener('click', onEnter);

    // game controls
    $('#restartBtn').addEventListener('click', function () {
      if (!state.inGame) return;
      var old = state.matchedPairs;
      if (old > 0 && state.matchedPairs < state.totalPairs) {
        if (!confirm('카드를 다시 섞어 처음부터 시작할까요?')) return;
      }
      SFX.pop();
      state.turnIdx = 0;
      startRound();
    });
    $('#backBtn').addEventListener('click', function () {
      if (state.inGame && state.matchedPairs > 0 && state.matchedPairs < state.totalPairs) {
        if (!confirm('게임을 그만두고 덱을 바꿀까요?')) return;
      }
      onOtherDeck();
    });
    $('#againBtn').addEventListener('click', onAgain);
    $('#otherDeckBtn').addEventListener('click', onOtherDeck);
    $('#pfSpeak').addEventListener('click', function () {
      var t = $('#pfText').textContent;
      speak(t);
    });
    var pvSkip = $('#pvSkip');
    if (pvSkip) pvSkip.addEventListener('click', skipPreview);

    if (!window.CHAEUM_NO_BGM) initBgm();   /* 📱 학생 폰 페이지(#98763): BGM 초기화 안 함 — 배경음악은 선생님 칠판 전용 */
    window.addEventListener('pointerdown', function once() {
      try { SFX.warm(); } catch (e) { }
      window.removeEventListener('pointerdown', once);
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
  window.__match = state;   // QC·디버그용 (게임 상태 읽기 전용)
})();
