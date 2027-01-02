/* ==========================================================================
   채움 게임관 1호 · 파닉스 주사위 레이스 — game logic (pure JS, 0 external deps)
   ========================================================================== */
(function () {
  'use strict';

  var WORDS = window.CHAEUM_GAME_WORDS;
  var CFG = window.CHAEUM_GAME;
  var GM = window.ChaeumGameModes;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }
  function connyById(id) { return CFG.connies.filter(function (c) { return c.id === id; })[0]; }
  function teamDef(t) { return (CFG.teams && CFG.teams[t]) || null; }
  function teamBadge(t, cls) {
    var d = teamDef(t);
    if (!d) return '';
    return '<span class="team-badge t' + d.id + (cls ? ' ' + cls : '') + '" style="--tc:' + d.color + ';--tbg:' + d.bg + '">' + d.emoji + ' ' + d.name + '</span>';
  }

  /* ---------- tiny pixel SVG icons (shape-rendering crispEdges) ------------- */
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
  var params = new URLSearchParams(location.search);
  var state = {
    bookId: 'SD1', unitIds: [], len: 18, urlLocked: false, mode: 'speak', teamCount: 0, bgmPref: true,
    alpha: { range: 'all', showCase: 'Aa', hint: true },
    roster: [], rosterEditIdx: -1, draft: { name: '', conny: null },
    inGame: false, players: [], turnIdx: 0, turnMode: 'random', active: null,
    busy: false, modalOpen: false, winner: null,
    pool: [], recent: [], cellEls: [], tokenEls: []
  };
  var pickLen = [12, 18, 24];
  /* ---------- 🔊 알파벳 소리 모드 설정 (보드와 같은 저장값) ------------------ */
  var ALPHA_LS = 'chaeum_game_alpha_v1';
  var ALPHA_CASES = ['Aa', 'A', 'a'];
  var ALPHA_RANGES = ['all', 'vowel', 'consonant'];
  function loadAlphaPrefs() {
    var ls = {};
    try { ls = JSON.parse(localStorage.getItem(ALPHA_LS) || '{}') || {}; } catch (e) { ls = {}; }
    state.alpha = {
      range: ALPHA_RANGES.indexOf(ls.range) >= 0 ? ls.range : 'all',
      showCase: ALPHA_CASES.indexOf(ls.showCase) >= 0 ? ls.showCase : 'Aa',
      hint: ls.hint !== false
    };
  }
  function saveAlphaPrefs() {
    try { localStorage.setItem(ALPHA_LS, JSON.stringify(state.alpha)); } catch (e) { }
  }
  function alphaRangeLabel() {
    return state.alpha.range === 'vowel' ? '모음 a e i o u' : (state.alpha.range === 'consonant' ? '자음' : 'A~Z');
  }
  function alphaWord(a) { return { w: GM.alphaLabel(a, state.alpha.showCase), alpha: a }; }
  function pickAlpha(excludeL) {
    var deck = GM.alphaDeck(state.alpha.range);
    if (!deck.length) deck = GM.alphaDeck('all');
    var cands = deck.filter(function (a) { return a.l !== excludeL && state.recent.indexOf('a:' + a.l) < 0; });
    if (!cands.length) cands = deck.filter(function (a) { return a.l !== excludeL; });
    if (!cands.length) cands = deck;
    var a = cands[Math.floor(Math.random() * cands.length)];
    state.recent.push('a:' + a.l);
    if (state.recent.length > 4) state.recent.shift();
    return a;
  }

  function getBook(id) {
    return WORDS.books.filter(function (b) { return b.id === id; })[0] || WORDS.books[0];
  }
  function allUnitIds(bookId) { return getBook(bookId).units.map(function (u) { return u.id; }); }
  function resolveUnits(bookId, unitParam) {
    var all = allUnitIds(bookId);
    if (!unitParam || unitParam === 'ALL') return all.slice();
    var sel = String(unitParam).split(',').map(function (s) { return s.trim().toUpperCase(); })
      .filter(function (u) { return all.indexOf(u) >= 0; });
    // de-dupe preserving book order
    return all.filter(function (u) { return sel.indexOf(u) >= 0; });
  }
  function buildPool(bookId, unitIds) {
    if (state.mode === 'sound') return GM.alphaDeck(state.alpha.range);   // 🔊 단어 세트 대신 A~Z 전용 덱
    var book = getBook(bookId), pool = [];
    book.units.forEach(function (u) {
      if (unitIds.indexOf(u.id) < 0) return;
      u.words.forEach(function (w) { pool.push(Object.assign({}, w, { unit: u.id, unitLabel: u.label })); });
    });
    return pool;
  }
  function poolLabel(bookId, unitIds) {
    if (state.mode === 'sound') return '알파벳 ' + alphaRangeLabel();
    var book = getBook(bookId);
    if (unitIds.length >= book.units.length) return book.name + ' · 전체 유닛';
    if (unitIds.length === 1) {
      var u = book.units.filter(function (x) { return x.id === unitIds[0]; })[0];
      return book.name + ' · ' + u.label;
    }
    return book.name + ' · ' + unitIds.length + '개 유닛';
  }
  function cellTypeAt(pos) {
    if (pos === 0) return 'start';
    if (pos === state.len) return 'finish';
    var b = CFG.bonus[state.len] || {};
    return b[pos] || 'num';
  }

  /* ======================================================================
     JOIN SCREEN
     ====================================================================== */
  function fillBookSelect(sel) {
    sel.innerHTML = '';
    WORDS.books.forEach(function (b) {
      var n = b.units.reduce(function (a, u) { return a + u.words.length; }, 0);
      var o = document.createElement('option');
      o.value = b.id; o.textContent = b.name + ' (' + n + '단어)';
      sel.appendChild(o);
    });
  }
  function fillUnitSelect(bookId, sel) {
    var book = getBook(bookId);
    var tot = book.units.reduce(function (a, u) { return a + u.words.length; }, 0);
    sel.innerHTML = '';
    var o = document.createElement('option');
    o.value = 'ALL'; o.textContent = '전체 유닛 (' + tot + '단어)';
    sel.appendChild(o);
    book.units.forEach(function (u) {
      var op = document.createElement('option');
      op.value = u.id; op.textContent = u.label + ' · ' + u.title + ' (' + u.words.length + ')';
      sel.appendChild(op);
    });
    if (state.unitIds.length > 1 && state.unitIds.length < book.units.length) {
      var oc = document.createElement('option');
      oc.value = 'CUSTOM'; oc.textContent = '직접 고른 유닛 (' + state.unitIds.length + '개)';
      sel.appendChild(oc);
    }
  }
  function fillModeSelect(sel) {
    if (!sel) return;
    sel.innerHTML = '';
    GM.MODES.forEach(function (m) {
      var o = document.createElement('option');
      o.value = m.id; o.textContent = m.label;
      sel.appendChild(o);
    });
    sel.value = GM.normMode(state.mode);
    sel.title = GM.NOTE;
  }
  function syncJoinSelectors() {
    $('#joinBook').value = state.bookId;
    fillUnitSelect(state.bookId, $('#joinUnit'));
    var all = allUnitIds(state.bookId);
    if (state.unitIds.length >= all.length) $('#joinUnit').value = 'ALL';
    else if (state.unitIds.length === 1) $('#joinUnit').value = state.unitIds[0];
    else $('#joinUnit').value = 'CUSTOM';
    $('#joinLen').value = String(state.len);
  }
  function updateBookPill() {
    var t = poolLabel(state.bookId, state.unitIds) + ' · ' + state.len + '칸';
    if (GM && state.mode) t += ' · ' + GM.modeShort(state.mode);
    if (state.teamCount > 0) t += ' · ' + (CFG.teamShort && CFG.teamShort[state.teamCount] || ('⚔️ ' + state.teamCount + '팀전'));
    $('#bookPill').textContent = t;
  }
  function nextFreeConny(exceptIdx) {
    var used = {};
    state.roster.forEach(function (p, i) { if (i !== exceptIdx) used[p.conny] = true; });
    for (var i = 0; i < CFG.connies.length; i++) if (!used[CFG.connies[i].id]) return CFG.connies[i].id;
    return null;
  }
  function showJoinError(msg) { $('#joinError').textContent = msg || ''; }

  function renderRoster() {
    var wrap = $('#roster');
    wrap.innerHTML = '';
    wrap.hidden = state.roster.length === 0;
    state.roster.forEach(function (p, i) {
      var c = connyById(p.conny);
      var chip = document.createElement('div');
      chip.className = 'roster-chip' + (state.rosterEditIdx === i ? ' editing' : '');
      chip.style.setProperty('--cbg', c.bg);
      chip.style.setProperty('--cc', c.color);
      chip.title = '눌러서 코니 바꾸기';
      var rTeam = state.teamCount > 0 ? i % state.teamCount : -1;
      chip.innerHTML = '<span class="rc-dot"></span><span>' + esc(p.name) + ' · ' + esc(c.name) + (teamDef(rTeam) ? ' ' + teamBadge(rTeam, 'sm') : '') + '</span>' +
        '<button type="button" class="rc-x" aria-label="' + esc(p.name) + ' 빼기">✕</button>';
      chip.addEventListener('click', function (e) {
        if (e.target.closest('.rc-x')) return;
        state.rosterEditIdx = state.rosterEditIdx === i ? -1 : i;
        renderRoster(); renderConnyGrid();
      });
      chip.querySelector('.rc-x').addEventListener('click', function (e) {
        e.stopPropagation();
        state.roster.splice(i, 1);
        if (state.rosterEditIdx === i) state.rosterEditIdx = -1;
        else if (state.rosterEditIdx > i) state.rosterEditIdx--;
        if (state.draft.conny == null) state.draft.conny = nextFreeConny();
        renderRoster(); renderConnyGrid();
      });
      wrap.appendChild(chip);
    });
  }

  function renderConnyGrid() {
    var grid = $('#connyGrid');
    grid.innerHTML = '';
    var editing = state.rosterEditIdx >= 0 ? state.roster[state.rosterEditIdx] : null;
    CFG.connies.forEach(function (c) {
      var ownerIdx = -1;
      state.roster.forEach(function (p, i) { if (p.conny === c.id) ownerIdx = i; });
      var isSel = editing ? editing.conny === c.id : (ownerIdx < 0 && state.draft.conny === c.id);
      var usedByOther = ownerIdx >= 0 && (!editing || ownerIdx !== state.rosterEditIdx);
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'conny-opt' + (isSel ? ' selected' : '') + (usedByOther ? ' used' : '');
      btn.style.setProperty('--cbg', c.bg);
      btn.style.setProperty('--cc', c.color);
      btn.setAttribute('role', 'radio');
      btn.setAttribute('aria-checked', isSel ? 'true' : 'false');
      btn.setAttribute('aria-label', c.name + (usedByOther ? ' (' + state.roster[ownerIdx].name + ' 사용 중)' : ''));
      if (usedByOther) btn.disabled = true;
      btn.innerHTML = (usedByOther ? '<span class="used-tag">' + esc(state.roster[ownerIdx].name) + '</span>' : '') +
        '<span class="art"><img src="assets/conny/conny' + c.id + '.png" alt="" width="' + c.w + '" height="' + c.h + '"></span>' +
        '<span class="cname">' + c.name + '</span>';
      btn.addEventListener('click', function () { onPickConny(c.id); });
      grid.appendChild(btn);
    });
  }
  function onPickConny(id) {
    if (state.rosterEditIdx >= 0) {
      var cur = state.roster[state.rosterEditIdx];
      var taken = state.roster.some(function (p, i) { return i !== state.rosterEditIdx && p.conny === id; });
      if (taken) return;
      cur.conny = id;
      state.rosterEditIdx = -1;
      renderRoster(); renderConnyGrid();
      return;
    }
    state.draft.conny = id;
    renderConnyGrid();
  }

  function onAddFriend() {
    var input = $('#nameInput');
    var name = (input.value || '').trim();
    if (!name) { showJoinError('이름이나 별명을 먼저 입력해 주세요!'); input.focus(); return; }
    if (state.roster.length >= 8) { showJoinError('최대 8명까지 함께 할 수 있어요!'); return; }
    if (state.draft.conny == null) state.draft.conny = nextFreeConny();
    state.roster.push({ name: name.slice(0, 10), conny: state.draft.conny });
    state.rosterEditIdx = -1;
    state.draft.name = ''; input.value = '';
    state.draft.conny = nextFreeConny();
    showJoinError('');
    renderRoster(); renderConnyGrid();
    input.focus();
  }
  function onEnter() {
    var input = $('#nameInput');
    var name = (input.value || '').trim();
    var roster = state.roster.slice();
    if (name) {
      if (roster.length >= 8) { showJoinError('최대 8명까지 함께 할 수 있어요!'); return; }
      if (state.draft.conny == null) state.draft.conny = nextFreeConny();
      roster.push({ name: name.slice(0, 10), conny: state.draft.conny });
    }
    if (!roster.length) { showJoinError('이름이나 별명을 입력해 주세요!'); input.focus(); return; }
    showJoinError('');
    startGame(roster);
  }

  /* ======================================================================
     GAME BOARD
     ====================================================================== */
  function startGame(roster) {
    state.players = roster.map(function (p, i) {
      return { idx: i, name: p.name, conny: p.conny, pos: 0, prevPos: 0, team: state.teamCount > 0 ? i % state.teamCount : -1 };
    });
    state.roster = roster.slice();
    state.turnIdx = 0; state.active = null; state.winner = null;
    state.recent = [];
    state.pool = buildPool(state.bookId, state.unitIds);
    state.inGame = true; state.modalOpen = false; state.busy = false;
    $('#bookSm').textContent = poolLabel(state.bookId, state.unitIds);
    $('#joinScreen').hidden = true;
    $('#gameScreen').hidden = false;
    $('#bookSm').textContent = poolLabel(state.bookId, state.unitIds) + ' · ' + GM.modeShort(state.mode) +
      (state.teamCount > 0 ? ' · ' + (CFG.teamShort && CFG.teamShort[state.teamCount] || ('⚔️ ' + state.teamCount + '팀전')) : '');
    window.scrollTo(0, 0);
    buildBoard();
    updateTurnBarIdle();
    updateControls();
    try { applyBgmForStart(); } catch (e) { }   // 🔀 랜덤이면 게임 시작마다 새 곡부터!
    applyBgm();               // 🎵 게임을 시작하면 그때부터 노래가 나와요!
  }

  function buildBoard() {
    var board = $('#board');
    var total = state.len + 1;
    var cols = window.innerWidth < 620 ? 5 : 7;
    board.style.setProperty('--cols', cols);
    board.innerHTML = '';
    var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', 'board-path');
    svg.setAttribute('aria-hidden', 'true');
    board.appendChild(svg);
    state.cellEls = [];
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
      else if (type === 'gift') cell.innerHTML = SVG.gift + '<span class="lbl">' + (state.mode === 'sound' ? '소리 패스' : '단어 패스') + '</span>';
      else cell.innerHTML = '<span class="num">' + k + '</span>';
      board.appendChild(cell);
      state.cellEls.push(cell);
    }
    var layer = document.createElement('div');
    layer.className = 'token-layer';
    board.appendChild(layer);
    state.tokenEls = state.players.map(function (p) { return createToken(p, layer); });
    // wait a frame for grid layout
    requestAnimationFrame(function () {
      drawPath();
      placeAllTokens(true);
      if (state.active) highlightActiveCell(state.active);
    });
  }

  function createToken(p, layer) {
    var c = connyById(p.conny);
    var el = document.createElement('div');
    el.className = 'token no-trans' + (teamDef(p.team) ? ' team-' + p.team : '');
    el.dataset.idx = String(p.idx);
    el.style.width = c.w + 'px';
    el.style.height = c.h + 'px';
    el.style.setProperty('--cc', c.color);
    el.innerHTML = '<div class="tok-inner" style="--cc:' + c.color + '">' +
      '<span class="tok-shadow"></span>' +
      '<img src="assets/conny/conny' + c.id + '.png" alt="' + c.name + '" width="' + c.w + '" height="' + c.h + '" draggable="false">' +
      '<span class="tok-badge">' + esc(p.name.slice(0, 1)) + '</span></div>';
    layer.appendChild(el);
    return el;
  }

  function cellFootPos(pos, p, spread, dy) {
    var cell = state.cellEls[pos];
    var c = connyById(p.conny);
    var cx = cell.offsetLeft + cell.offsetWidth / 2 + (spread || 0);
    var bottom = cell.offsetTop + cell.offsetHeight - 3 + (dy || 0);
    return { x: cx - c.w / 2, y: bottom - c.h };
  }
  function moveTokenEl(p, x, y, dur) {
    var el = state.tokenEls[p.idx];
    el.style.transitionDuration = (dur == null ? 160 : dur) + 'ms';
    el.style.transform = 'translate3d(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px,0)';
  }
  function placeAllTokens(instant) {
    var groups = {};
    state.players.forEach(function (p) { (groups[p.pos] = groups[p.pos] || []).push(p); });
    Object.keys(groups).forEach(function (posStr) {
      var pos = +posStr, arr = groups[posStr], cell = state.cellEls[pos];
      if (!cell) return;
      var n = arr.length;
      arr.forEach(function (p, i) {
        var spread = n > 1 ? Math.min(cell.offsetWidth * 0.32, 17) * (i - (n - 1) / 2) : 0;
        var dy = n > 1 ? ((i % 3) - 1) * 4 : 0;
        var fp = cellFootPos(pos, p, spread, dy);
        var el = state.tokenEls[p.idx];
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
    if (!svg || !state.cellEls.length) return;
    var W = board.clientWidth, H = board.clientHeight;
    svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
    var pts = [];
    for (var k = 0; k <= state.len; k++) {
      var c = state.cellEls[k];
      pts.push((c.offsetLeft + c.offsetWidth / 2).toFixed(1) + ',' + (c.offsetTop + c.offsetHeight / 2).toFixed(1));
    }
    var d = 'M' + pts.join(' L');
    var cw = state.cellEls[0].offsetWidth || 60;
    var w1 = Math.max(14, cw * 0.56);
    svg.innerHTML =
      '<path d="' + d + '" fill="none" stroke="#3B2A20" stroke-width="' + (w1 + 9) + '" stroke-linecap="round" stroke-linejoin="round" opacity=".9"/>' +
      '<path d="' + d + '" fill="none" stroke="#F1D9A6" stroke-width="' + w1 + '" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<path d="' + d + '" fill="none" stroke="#C9A36B" stroke-width="' + Math.max(2, cw * 0.075) + '" stroke-dasharray="' + Math.max(4, cw * 0.11) + ' ' + Math.max(6, cw * 0.17) + '" stroke-linecap="round" stroke-linejoin="round"/>';
  }

  function highlightActiveCell(p) {
    state.cellEls.forEach(function (el) { el.classList.remove('lit'); el.style.removeProperty('--cc'); });
    var cell = state.cellEls[p.pos];
    if (!cell) return;
    var c = connyById(p.conny);
    cell.style.setProperty('--cc', c.color);
    cell.classList.add('lit');
  }

  function celebrateCell(pos) {
    var cell = state.cellEls[pos];
    if (!cell) return;
    cell.classList.remove('celebrate');
    void cell.offsetWidth;
    cell.classList.add('celebrate');
    setTimeout(function () { cell.classList.remove('celebrate'); }, 620);
  }

  /* ---------- ⚔️ 팀전 실시간 팀 점수판 (솔로·같은 기기) ---------------------- */
  function teamStats() {
    if (!(state.teamCount > 0)) return [];
    var out = [];
    for (var t = 0; t < state.teamCount; t++) {
      var d = teamDef(t); if (!d) continue;
      var members = state.players.filter(function (p) { return p.team === t; });
      if (!members.length) continue;
      var score = members.reduce(function (a, p) { return a + (p.pos || 0); }, 0);
      out.push({ id: t, def: d, members: members, score: score, max: Math.max(1, state.len * members.length) });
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
        '<span class="tb-members">' + s.members.map(function (p) { return esc(p.name) + ' ' + (p.pos === state.len ? '🏁' : p.pos); }).join(' · ') + '</span>' +
        '</div>';
    });
    html += '</div>';
    return html;
  }
  function renderTeamBoard() {
    var el = $('#teamBoard');
    if (!el) return;
    if (!(state.teamCount > 0) || !state.inGame) { el.hidden = true; el.innerHTML = ''; return; }
    el.hidden = false;
    el.innerHTML = teamBoardHTML();
  }

  /* ======================================================================
     TURN FLOW
     ====================================================================== */
  function setActive(p) {
    state.active = p;
    state.turnIdx = p.idx;
    state.players.forEach(function (pl) {
      var el = state.tokenEls[pl.idx];
      if (el) el.classList.toggle('active', pl === p);
    });
    var c = connyById(p.conny);
    $('#turnAvatar').innerHTML = '<img src="assets/conny/conny' + c.id + '.png" alt="" width="' + c.w + '" height="' + c.h + '">';
    var td = teamDef(p.team);
    $('#turnWho').textContent = p.name + '님 차례!';
    $('#turnSub').textContent = td ? (td.emoji + ' ' + td.name + ' · 주사위를 던져요!') : '주사위를 던져요!';
    highlightActiveCell(p);
    renderTeamBoard();
  }
  function updateTurnBarIdle() {
    state.cellEls.forEach(function (el) { el.classList.remove('lit'); el.style.removeProperty('--cc'); });
    state.players.forEach(function (pl) {
      var el = state.tokenEls[pl.idx];
      if (el) el.classList.remove('active');
    });
    state.active = null;
    renderTeamBoard();
    if (state.players.length === 1) { setActive(state.players[0]); return; }
    if (state.turnMode === 'seq') { setActive(state.players[state.turnIdx]); return; }
    $('#turnAvatar').innerHTML = '<div class="qmark">🎲</div>';
    $('#turnWho').textContent = '누가 나올까요?';
    $('#turnSub').textContent = '주사위를 던져 차례를 뽑아요!';
  }
  function endTurn() {
    if (state.players.length > 1) state.turnIdx = (state.turnIdx + 1) % state.players.length;
    updateTurnBarIdle();
  }
  function updateControls() {
    var lock = state.busy || state.modalOpen || !!state.winner || !state.inGame;
    $('#rollBtn').disabled = lock;
    $('#rollBtn').textContent = state.busy ? '🎲 굴리는 중...' : '🎲 주사위 던지기';
  }

  async function roulette() {
    var players = state.players;
    var bar = $('#turnBar');
    bar.classList.add('roulette');
    var idx = Math.floor(Math.random() * players.length);
    var steps = 12 + Math.floor(Math.random() * 7);
    for (var s = 0; s < steps; s++) {
      idx = (idx + 1) % players.length;
      var p = players[idx];
      var c = connyById(p.conny);
      $('#turnAvatar').innerHTML = '<img src="assets/conny/conny' + c.id + '.png" alt="" width="' + c.w + '" height="' + c.h + '">';
      $('#turnWho').textContent = p.name + '님...?';
      $('#turnSub').textContent = '두구두구 두구두구...';
      sfx.tick();
      await wait(60 + s * 7);
    }
    bar.classList.remove('roulette');
    var win = players[idx];
    setActive(win);
    sfx.tick();
    await wait(180);
    return win;
  }

  var DICE_PIPS = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
  function buildDice() {
    var d = $('#dice');
    d.innerHTML = '';
    for (var i = 0; i < 9; i++) d.appendChild(document.createElement('i'));
    showDie(1);
  }
  function showDie(n) {
    var pips = DICE_PIPS[n] || [];
    var kids = $('#dice').children;
    for (var i = 0; i < kids.length; i++) kids[i].classList.toggle('on', pips.indexOf(i) >= 0);
  }
  async function animateDice(finalFace) {
    var d = $('#dice');
    d.classList.remove('landed');
    d.classList.add('rolling');
    sfx.dice();
    var t0 = performance.now();
    while (performance.now() - t0 < 640) {
      showDie(1 + Math.floor(Math.random() * 6));
      await wait(65);
    }
    d.classList.remove('rolling');
    showDie(finalFace);
    d.classList.add('landed');
    sfx.land();
    setTimeout(function () { d.classList.remove('landed'); }, 420);
    await wait(250);
  }

  async function hopTo(p, target) {
    for (var k = p.pos + 1; k <= target; k++) {
      var fp = cellFootPos(k, p);
      moveTokenEl(p, fp.x, fp.y, 150);
      sfx.hop();
      await wait(165);
    }
    p.pos = target;
    placeAllTokens(false);
  }
  function rollbackToken(p, toPos) {
    var fp = cellFootPos(toPos, p);
    var el = state.tokenEls[p.idx];
    el.classList.add('rollback', 'slideback');
    el.style.transitionDuration = '520ms';
    el.style.transform = 'translate3d(' + fp.x.toFixed(1) + 'px,' + fp.y.toFixed(1) + 'px,0)';
    p.pos = toPos;
    setTimeout(function () { el.classList.remove('rollback', 'slideback'); }, 560);
    setTimeout(function () { placeAllTokens(false); if (state.active === p) highlightActiveCell(p); }, 570);
  }
  /* ---------- 💥 탈락! 토큰 위에 떠오르는 스탬프 (제자리 롤백과 함께) ------- */
  function dropSoloStamp(p) {
    var el = state.tokenEls[p.idx];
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

  async function doRoll() {
    if (state.busy || state.modalOpen || state.winner || !state.inGame) return;
    state.busy = true;
    updateControls();
    var p = state.active;
    if (state.players.length > 1 && state.turnMode === 'random') {
      p = await roulette();
    } else {
      if (!p) p = state.players[state.turnIdx];
      setActive(p);
    }
    var roll = 1 + Math.floor(Math.random() * 6);
    await animateDice(roll);
    var prev = p.pos;
    var target = Math.min(state.len, prev + roll);
    p.prevPos = prev;
    await hopTo(p, target);
    var type = cellTypeAt(target);
    state.busy = false;
    if (type === 'gift') {
      sfx.bonus();
      toast('🎁 단어 패스! 읽지 않고 통과했어요!');
      celebrateCell(target);
      await wait(1100);
      endTurn();
      updateControls();
      return;
    }
    openChallenge(p, { prev: prev, target: target, type: type, roll: roll });
    updateControls();
  }

  /* ======================================================================
     WORD CHALLENGE
     ====================================================================== */
  var cur = null;

  function pickWord() {
    if (state.mode === 'sound') return alphaWord(pickAlpha(''));
    var pool = state.pool;
    var cands = pool.filter(function (w) { return state.recent.indexOf(w.w) < 0; });
    if (!cands.length) cands = pool;
    var w = cands[Math.floor(Math.random() * cands.length)];
    state.recent.push(w.w);
    if (state.recent.length > 3) state.recent.shift();
    return w;
  }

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
    } else {
      el.textContent = w;
    }
  }

  var sq = null;   // 로컬 퀴즈 상태 { mode, sf, tiles, used, placed, stack, picked }

  function buildSoloQuiz(word, mode) {
    var play = $('#chPlay');
    if (mode === 'spell') {
      var sf = GM.spellForm(word.w);
      sq = { mode: mode, sf: sf, tiles: GM.makeTiles(sf.letters), used: {}, placed: 0, stack: [], picked: null };
      var html = '<div class="sp-hint">';
      if (word.m) html += '<span class="sp-mean">뜻: ' + esc(word.m) + '</span>';
      else html += '<span class="sp-mean sd">🔊 듣고 스펠링!</span>';
      html += '<button type="button" class="pix-btn ghost small" data-tts="1">🔊 발음 듣기</button></div>';
      html += '<div class="sp-slots" id="soloSpSlots">' + GM.slotsMarkup(sf, 0) + '</div>';
      html += '<div class="sp-tiles" id="soloSpTiles">';
      sq.tiles.forEach(function (t, i) {
        html += '<button type="button" class="sp-tile" data-tile="' + i + '">' + esc(String(t.c).toUpperCase()) + '</button>';
      });
      html += '</div>';
      html += '<div class="sp-tools"><button type="button" class="pix-btn ghost small" id="soloSpUndo">⌫ 지우기</button>' +
        '<span class="sp-count" id="soloSpCount">0 / ' + sf.total + '</span></div>';
      play.innerHTML = html;
    } else if (mode === 'chunk') {
      var pz = GM.chunkOf(word.w);
      if (!pz) { buildSoloQuiz(word, 'spell'); return; }
      sq = { mode: mode, chunks: pz.chunks, tiles: pz.tiles, used: {}, placed: 0, total: pz.total };
      var htmlC = '<div class="sp-hint">';
      if (word.m) htmlC += '<span class="sp-mean">뜻: ' + esc(word.m) + '</span>';
      else htmlC += '<span class="sp-mean sd">🐣 소리 덩어리를 순서대로!</span>';
      htmlC += '<button type="button" class="pix-btn ghost small" data-tts="1">🔊 발음 듣기</button></div>';
      htmlC += '<div class="sp-slots chunk" id="soloSpSlots">' + GM.chunkSlotsMarkup(pz, 0) + '</div>';
      htmlC += '<div class="sp-tiles chunk" id="soloSpTiles">';
      pz.tiles.forEach(function (t, i) {
        htmlC += '<button type="button" class="sp-tile chunk-tile" data-chunk="' + i + '">' + esc(String(t.c).toLowerCase()) + '</button>';
      });
      htmlC += '</div>';
      htmlC += '<p class="sp-note" id="soloChunkNote">순서대로 톡톡! 틀려도 다시 할 수 있어요</p>';
      htmlC += '<div class="sp-tools"><span class="sp-count" id="soloSpCount">0 / ' + pz.total + '</span></div>';
      play.innerHTML = htmlC;
    } else if (mode === 'meaning') {
      var mc = GM.buildChoices(word, state.pool);
      if (!mc) { buildSoloQuiz(word, 'spell'); return; }
      sq = { mode: mode, choices: mc.choices, picked: null };
      var html2 = '<div class="sp-hint"><span class="sp-mean sd">뜻을 고르세요!</span>' +
        '<button type="button" class="pix-btn ghost small" data-tts="1">🔊 발음 듣기</button></div>';
      html2 += '<div class="mn-grid" id="soloMnGrid">';
      mc.choices.forEach(function (t, i) {
        html2 += '<button type="button" class="mn-card" data-i="' + i + '"><span class="mn-num">' + (i + 1) + '</span>' +
          '<span class="mn-txt">' + esc(t) + '</span><span class="mn-stamp"></span></button>';
      });
      html2 += '</div>';
      play.innerHTML = html2;
    } else {
      sq = null;
      play.innerHTML = '';
      play.hidden = true;
    }
  }
  function soloSlotEl(idx) { return document.querySelector('#soloSpSlots .sp-slot[data-idx="' + idx + '"]'); }
  function soloFillSlot(idx, letter) {
    var el = soloSlotEl(idx);
    if (!el) return;
    el.textContent = String(letter || '').toUpperCase();
    el.classList.add('filled');
  }
  function solospellCount() {
    var c = $('#soloSpCount');
    if (!c || !sq) return;
    var total = sq.sf ? sq.sf.total : (sq.total || 0);
    c.textContent = sq.placed + ' / ' + total;
  }
  /* 🐣 파닉스 청크 — 소리 덩어리를 순서대로! 틀리면 흔들림 + 다시 시도 (탈락 아님) */
  function onSoloChunkTile(ti) {
    if (!cur || cur.stage !== 'ask' || cur.mode !== 'chunk' || !sq || sq.mode !== 'chunk') return;
    if (sq.placed >= sq.total || sq.used[ti]) return;
    var tile = sq.tiles[ti]; if (!tile) return;
    var tileEl = document.querySelector('#soloSpTiles .chunk-tile[data-chunk="' + ti + '"]');
    var want = sq.chunks[sq.placed];
    var got = String(tile.c).toLowerCase();
    if (got === want) {
      var idx = sq.placed;
      sq.used[ti] = true; sq.placed++;
      if (tileEl) tileEl.classList.add('used');
      var slotEl = document.querySelector('#soloSpSlots .chunk-slot[data-idx="' + idx + '"]');
      if (slotEl) { slotEl.textContent = want; slotEl.classList.add('filled'); }
      solospellCount();
      try { sfx.pop(); } catch (e) { }
      if (sq.placed >= sq.total) {
        try { sfx.firework(); } catch (e) { }
        GM.fireworks(4);
        var c0 = cur;
        setTimeout(function () { if (cur === c0 && c0.stage === 'ask') judge(true, cur.word.w); }, 560);
      }
    } else {
      if (tileEl) {
        tileEl.classList.remove('wrong'); void tileEl.offsetWidth; tileEl.classList.add('wrong');
        setTimeout(function () { tileEl.classList.remove('wrong'); }, 520);
      }
      try { sfx.wrong(); } catch (e) { }
      GM.shake($('#challengeModal'), 0.55);
      var note = $('#soloChunkNote'); if (note) note.textContent = '❌ 다시! 순서대로 톡톡!';
    }
  }
  function onSoloTile(ti) {
    if (!cur || cur.stage !== 'ask' || cur.mode !== 'spell' || !sq) return;
    if (sq.placed >= sq.sf.total || sq.used[ti]) return;
    var tile = sq.tiles[ti]; if (!tile) return;
    var tileEl = document.querySelector('#soloSpTiles .sp-tile[data-tile="' + ti + '"]');
    var want = sq.sf.letters.charAt(sq.placed);
    if (String(tile.c).toLowerCase() === want) {
      var idx = sq.placed;
      sq.used[ti] = true; sq.stack.push({ ti: ti, idx: idx }); sq.placed++;
      if (tileEl) tileEl.classList.add('used');
      solospellCount();
      GM.slamLetter({
        ch: tile.c, targetEl: soloSlotEl(idx), size: 'phone', shakeEl: $('#challengeModal'),
        onLand: function () { soloFillSlot(idx, want); }
      });
      if (sq.placed >= sq.sf.total) {
        try { sfx.firework(); } catch (e) { }
        GM.fireworks(4);
        var c0 = cur;
        setTimeout(function () { if (cur === c0 && c0.stage === 'ask') judge(true, cur.word.w); }, 560);
      }
    } else {
      // ❌ 한 글자만 틀려도 그 자리에서 바로 탈락! (두 번째 기회 없음 · 제자리 롤백)
      if (tileEl) {
        tileEl.classList.remove('wrong'); void tileEl.offsetWidth; tileEl.classList.add('wrong');
        setTimeout(function () { tileEl.classList.remove('wrong'); }, 520);
      }
      sfx.wrong();
      GM.shake($('#challengeModal'), 0.8);
      cur.wrongLetter = String(tile.c).toUpperCase();
      judge(false, tile.c);
    }
  }
  function onSoloUndo() {
    if (!cur || cur.stage !== 'ask' || cur.mode !== 'spell' || !sq || !sq.placed) return;
    var last = sq.stack.pop();
    if (!last) return;
    delete sq.used[last.ti];
    sq.placed--;
    var tileEl = document.querySelector('#soloSpTiles .sp-tile[data-tile="' + last.ti + '"]');
    if (tileEl) tileEl.classList.remove('used');
    var slotEl = soloSlotEl(last.idx);
    if (slotEl) { slotEl.textContent = ''; slotEl.classList.remove('filled'); }
    solospellCount();
    sfx.pop();
  }
  function onSoloPick(i) {
    if (!cur || cur.stage !== 'ask' || cur.mode !== 'meaning' || !sq || sq.picked != null) return;
    var correct = sq.choices[i] === cur.word.m;
    sq.picked = i;
    var cards = document.querySelectorAll('#soloMnGrid .mn-card');
    for (var k = 0; k < cards.length; k++) {
      cards[k].disabled = true; cards[k].classList.add('locked');
      if (k === i) {
        cards[k].classList.add('picked', 'stamped', correct ? 'ok' : 'ng');
        var stEl = cards[k].querySelector('.mn-stamp');
        if (stEl) stEl.innerHTML = '<span class="st">' + (correct ? '⭕ 정답!' : '❌ 땡!') + '</span>';
      }
    }
    var el = document.querySelector('#soloMnGrid .mn-card[data-i="' + i + '"]');
    if (el) {
      var r = el.getBoundingClientRect();
      if (correct) {
        sfx.stamp();
        GM.burst(r.left + r.width / 2, r.top + r.height / 2, 'stars', 10, 120);
        GM.burst(r.left + r.width / 2, r.top + r.height / 2, 'hearts', 6, 90);
      } else {
        sfx.boing();
        GM.shake($('#challengeModal'), 0.75);
        GM.puff(r.left + r.width / 2, r.top + r.height / 2, 70, false);
      }
    }
    var c0 = cur;
    setTimeout(function () { if (cur === c0 && c0.stage === 'ask') judge(correct, sq.choices[i]); }, correct ? 640 : 820);
  }
  function jumpSoloAvatar() {
    var av = document.querySelector('#challengeModal .ch-avatar');
    if (!av) return;
    av.classList.remove('jump'); void av.offsetWidth; av.classList.add('jump');
    setTimeout(function () { av.classList.remove('jump'); }, 600);
  }

  /* ---------- 🔊 알파벳 소리 카드 (혼자하기) ------------------------------- */
  function soundPlayHTML(a) {
    var c = state.alpha.showCase, hintOn = !!state.alpha.hint;
    var html = '<div class="snd-board">';
    html += '<div class="snd-card' + (a.vowel ? ' vowel' : '') + '" id="sndCard">' + GM.alphaHTML(a, c) + '</div>';
    html += '<div class="snd-side">';
    html += '<div class="snd-hint" id="sndHint"' + (hintOn ? '' : ' hidden') + '>' +
      '<span class="snd-hint-ipa">' + esc(a.ipa) + '</span></div>';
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
      [['all', 'A–Z'], ['vowel', '모음'], ['consonant', '자음']].map(function (r) { return '<button type="button" class="snd-opt-btn' + (state.alpha.range === r[0] ? ' on' : '') + '" data-arange="' + r[0] + '">' + r[1] + '</button>'; }).join('') +
      '</span>' +
      '</div>';
    html += '</div></div>';
    return html;
  }
  function renderSoloSound(slam) {
    if (!cur || cur.mode !== 'sound' || !cur.alpha) return;
    var play = $('#chPlay');
    if (play) { play.hidden = false; play.innerHTML = soundPlayHTML(cur.alpha); }
    if (slam) {
      var card = document.getElementById('sndCard');
      setTimeout(function () { try { GM.slamLetter({ ch: cur.alpha.l.toUpperCase(), targetEl: card, size: 'phone', dur: 360 }); } catch (e) { } }, 30);
    }
  }
  function onSoloSoundListen() {
    if (!cur || cur.stage !== 'ask' || cur.mode !== 'sound' || !cur.alpha) return;
    var a = cur.alpha;
    if (GM.playAlphaSound && GM.playAlphaSound(a.l)) return;
    var m = $('#sndMsg');
    if (m) {
      m.hidden = false;
      m.innerHTML = '🔊 선생님/친구가 크게 <b>' + esc(a.ipa) + '</b> 소리를 들려주세요!' + (a.tip ? '<small>' + esc(a.tip) + '</small>' : '');
    }
    try { sfx.blip(); } catch (e) { }
    var card = document.getElementById('sndCard');
    if (card) { card.classList.remove('listen-pulse'); void card.offsetWidth; card.classList.add('listen-pulse'); }
  }
  function onSoloSoundOpt(kind, val) {
    if (kind === 'case') { if (ALPHA_CASES.indexOf(val) < 0) return; state.alpha.showCase = val; }
    else if (kind === 'hint') { state.alpha.hint = !state.alpha.hint; }
    else if (kind === 'range') {
      if (ALPHA_RANGES.indexOf(val) < 0) return;
      state.alpha.range = val;
    }
    if (cur && cur.mode === 'sound' && cur.alpha) {
      if (kind === 'range') {
        var inDeck = GM.alphaDeck(state.alpha.range).some(function (x) { return x.l === cur.alpha.l; });
        if (!inDeck) { cur.alpha = pickAlpha(cur.alpha.l); cur.word = alphaWord(cur.alpha); }
      }
      cur.word = alphaWord(cur.alpha);
    }
    saveAlphaPrefs();
    if (cur && cur.mode === 'sound') renderSoloSound(false);
    updateBookPill();
    if (state.inGame) { $('#bookSm').textContent = poolLabel(state.bookId, state.unitIds) + ' · ' + GM.modeShort(state.mode); }
    try { sfx.pop(); } catch (e) { }
  }
  function onSoloSoundNext() {
    if (!cur || cur.stage !== 'ask' || cur.mode !== 'sound') return;
    cur.alpha = pickAlpha(cur.alpha ? cur.alpha.l : '');
    cur.word = alphaWord(cur.alpha);
    renderSoloSound(true);
    sfx.pop();
  }

  function openChallenge(p, info) {
    var word = pickWord();
    var mode = GM.resolveMode(state.mode, word);
    sq = null;
    cur = { p: p, word: word, prev: info.prev, target: info.target, type: info.type, retryUsed: false, stage: 'ask', result: null, isRetryAttempt: false, mode: mode };
    if (mode === 'sound') cur.alpha = word.alpha;
    state.modalOpen = true;
    GM.clearFx();
    var c = connyById(p.conny);
    var av = $('#chImg');
    av.src = 'assets/conny/conny' + c.id + '.png'; av.width = c.w; av.height = c.h; av.alt = c.name;
    $('.ch-avatar').style.setProperty('--pbg', c.bg);
    $('#chName').textContent = p.name;
    var bonusTxt = info.type === 'star' ? ' · 🌟 한 번 더' : (info.type === 'finish' ? ' · 🏁 결승선!' : '');
    $('#chCell').textContent = info.target + '번 칸' + bonusTxt;
    var sb = $('#chSound');
    if (word.grp && word.ipa) {
      sb.hidden = false;
      sb.textContent = word.grp.replace('-', '') + ' · ' + word.ipa;
    } else if (word.m) {
      sb.hidden = false;
      sb.textContent = getBook(state.bookId).name + (word.unitLabel ? ' · ' + word.unitLabel : '');
    } else { sb.hidden = true; }
    var mb = $('#chModeBadge');
    if (mb) { mb.hidden = false; mb.textContent = GM.modeShort(mode); mb.className = 'mode-badge m-' + mode; }
    var wb = $('#chWordBox'), wm = $('#wordMean'), play = $('#chPlay');
    if (mode === 'spell' || mode === 'chunk' || mode === 'sound') {
      wb.hidden = true;
    } else {
      wb.hidden = false;
      renderWord(word);
      if (wm) {
        if (mode === 'meaning') { wm.hidden = true; wm.textContent = ''; }
        else if (word.m) { wm.hidden = false; wm.textContent = word.m; }
        else { wm.hidden = true; wm.textContent = ''; }
      }
    }
    if (mode === 'spell' || mode === 'chunk' || mode === 'meaning') {
      play.hidden = false; play.innerHTML = '';
      buildSoloQuiz(word, mode);
    } else if (mode === 'sound') {
      if (play) { play.hidden = false; play.innerHTML = soundPlayHTML(cur.alpha); }
    } else if (play) { play.hidden = true; play.innerHTML = ''; }
    if (mode === 'sound' && sb) sb.hidden = true;
    var pBtn = $('#passBtn'), fBtn = $('#failBtn');
    if (pBtn) pBtn.textContent = mode === 'sound' ? '⭕ 통과!' : '✅ 통과';
    if (fBtn) fBtn.textContent = mode === 'sound' ? '❌ 다시!' : '❌ 제자리';
    $('#chAsk').hidden = mode !== 'speak';
    $('#chResult').hidden = true;
    $('#judgeRow').hidden = false;
    $('#heardLine').textContent = '';
    $('#micNote').textContent = '';
    $('#retryBtn').hidden = true;
    $('#nextBtn').textContent = '다음 차례 ▶';
    stopMic();
    $('#challengeModal').hidden = false;
    if (sfx.bgmDuck) sfx.bgmDuck(mode === 'speak');   // 말하기 모달 동안 BGM 을 ~0.02 로 자동 감쇠
    if (mode === 'sound' && cur.alpha) {
      var sa = cur.alpha;
      setTimeout(function () {
        try { GM.slamLetter({ ch: sa.l.toUpperCase(), targetEl: document.getElementById('sndCard'), size: 'phone', dur: 360 }); } catch (e) { }
      }, 40);
    }
  }

  function showResult(ok, title, sub, nextLabel, icon) {
    $('#chAsk').hidden = true;
    if ($('#chPlay')) $('#chPlay').hidden = (!cur || cur.mode === 'speak' || !cur.mode);
    $('#chResult').hidden = false;
    $('#judgeRow').hidden = true;
    $('#resIcon').textContent = icon || (ok ? '✅' : '💥');
    var rt = $('#resTitle');
    rt.textContent = title;
    rt.className = 'res-title ' + (ok ? 'ok' : 'ng');
    $('#resSub').textContent = sub || '';
    $('#nextBtn').textContent = nextLabel;
  }

  /* ---------- 결과 화면 → 잠시 뒤 자동으로 다음 차례 (정답·오답 모두) ---------- */
  var autoNextTimer = null;
  function cancelAutoNext() {
    if (autoNextTimer) { clearTimeout(autoNextTimer); autoNextTimer = null; }
  }
  function scheduleAutoNext(hold) {
    cancelAutoNext();
    var c0 = cur;
    function fire() {
      autoNextTimer = null;
      if (!cur || cur !== c0 || cur.stage !== 'done' || !state.modalOpen) return;
      if (state.busy) { autoNextTimer = setTimeout(fire, 220); return; }
      onNext();
    }
    autoNextTimer = setTimeout(fire, hold || 1700);
  }

  function judge(ok, heard) {
    if (!cur || cur.stage !== 'ask') return;
    stopMic();
    cur.result = !!ok;
    cur.stage = 'done';
    var p = cur.p, word = cur.word;
    var isRetry = cur.isRetryAttempt;
    var mode = cur.mode || 'speak';
    if (ok) {
      sfx.correct();
      celebrateCell(p.pos);
      burstAtToken(p, 46);
      if (mode === 'speak') {
        GM.connyDance({ size: 'phone' });
        jumpSoloAvatar();
      } else if (mode === 'spell' || mode === 'chunk') {
        try { sfx.firework(); } catch (e) { }
        GM.fireworks(5);
        jumpSoloAvatar();
      } else if (mode === 'meaning') {
        var card = document.querySelector('#soloMnGrid .mn-card.picked');
        if (card) {
          var cr = card.getBoundingClientRect();
          GM.burst(cr.left + cr.width / 2, cr.top + cr.height / 2, 'stars', 12, 120);
        }
        jumpSoloAvatar();
      } else if (mode === 'sound') {
        try { sfx.firework(); } catch (e) { }
        GM.fireworks(4);
        jumpSoloAvatar();
      }
      if (isRetry) {
        showResult(true, '👍 좋아요!', '이제 다음 차례에 다시 도전!', '다음 차례 ▶');
      } else if (cur.target === state.len) {
        showResult(true, '정답! 결승선 통과!', word.w + ' — 완벽해요!', '🏆 우승 확인!', '🏆');
      } else if (cur.type === 'star') {
        showResult(true, '정답! 통과!', '🌟 한 번 더! ' + p.name + '님이 주사위를 한 번 더!', '🌟 한 번 더 던지기');
      } else {
        var okSub = mode === 'meaning' ? (word.w + ' = ' + word.m + ' — 정확해요!')
          : (mode === 'spell' ? (word.w + ' — 스펠링 완벽!')
            : (mode === 'chunk' ? (word.w + ' — 소리 덩어리 완벽!')
              : (mode === 'sound' ? (word.w + ' ' + word.alpha.ipa + ' — 소리 완벽!')
                : (word.w + ' — 잘 읽었어요!'))));
        showResult(true, '정답! 통과!', okSub, '다음 차례 ▶');
      }
    } else {
      sfx.wrong();
      rollbackToken(p, cur.prev);
      dropSoloStamp(p);                     // 💥 탈락! 스탠프가 내 말 위에 탁!
      var fromTxt = cur.prev === 0 ? '출발선' : (cur.prev + '번 칸');
      var ngSub = mode === 'meaning' ? ('정답은 “' + word.m + '” — 탈락! ' + fromTxt + '으로 슝~ 돌아갔어요!')
        : (mode === 'spell'
          ? ((cur.wrongLetter ? ('❌ “' + cur.wrongLetter + '” — 한 글자만 틀렸어요! ') : '아쉬워요! ') + '정답: ' + word.w + ' — 탈락! ' + fromTxt + '으로 슝~ 돌아갔어요!')
          : (mode === 'chunk'
            ? ('아쉬워요! 정답: ' + word.w + ' — 탈락! ' + fromTxt + '으로 슝~ 돌아갔어요!')
            : (mode === 'sound'
              ? ('아쉬워요! ' + word.w + ' ' + word.alpha.ipa + ' 소리였어요! — 탈락! ' + fromTxt + '으로 슝~ 돌아갔어요!')
              : ('탈락! ' + fromTxt + '으로 슝~ 돌아갔어요!'))));
      showResult(false, '탈락!', ngSub, '다음 차례 ▶', '💥');
      if (mode === 'speak' && !isRetry && !cur.retryUsed) $('#retryBtn').hidden = false;
    }
    renderTeamBoard();
    if (cur && cur.stage === 'done') scheduleAutoNext(ok ? (mode === 'speak' ? 1800 : 1650) : 1700);
  }

  function onRetry() {
    cancelAutoNext();
    if (!cur || cur.retryUsed) return;
    cur.retryUsed = true;
    cur.isRetryAttempt = true;
    cur.stage = 'ask';
    cur.result = null;
    $('#chAsk').hidden = false;
    $('#chResult').hidden = true;
    $('#judgeRow').hidden = false;
    $('#heardLine').textContent = '';
    $('#micNote').textContent = '한 번 더! ' + cur.word.w + '을(를) 읽어 보세요.';
    $('#retryBtn').hidden = true;
    stopMic();
  }

  function closeChallenge() {
    cancelAutoNext();
    state.modalOpen = false;
    $('#challengeModal').hidden = true;
    $('#chResult').hidden = true;
    if ($('#chPlay')) { $('#chPlay').hidden = true; $('#chPlay').innerHTML = ''; }
    if (sfx.bgmDuck) sfx.bgmDuck(false);
    GM.clearFx();
    sq = null;
    stopMic();
    var c = cur; cur = null;
    return c;
  }

  function onNext() {
    cancelAutoNext();
    if (!cur) return;
    var info = cur;
    closeChallenge();
    var p = info.p;
    if (info.result && !info.isRetryAttempt && info.target === state.len) { showWinner(p); updateControls(); return; }
    if (info.result && !info.isRetryAttempt && info.type === 'star' && info.target !== state.len) {
      setActive(p);
      toast('🌟 한 번 더! 다시 주사위를 던져요!');
      updateControls();
      return;
    }
    endTurn();
    updateControls();
  }

  /* ======================================================================
     WINNER
     ====================================================================== */
  function showWinner(p) {
    state.winner = p;
    applyBgm();                   // 🏆 우승 화면에서는 노래를 꺼요!
    sfx.win();
    confetti.rain(90);
    var c = connyById(p.conny);
    var td = teamDef(p.team);
    var img = $('#winImg');
    img.src = 'assets/conny/conny' + c.id + '.png'; img.width = c.w; img.height = c.h; img.alt = c.name;
    var wk = $('#winKicker'), wt = $('#winTitle'), wn = $('#winName');
    if (wk) wk.textContent = td ? '🏆 TEAM WIN! 🏆' : '🏆 FINISH! 🏆';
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
    var rest = state.players.filter(function (x) { return x !== p; })
      .sort(function (a, b) { return b.pos - a.pos || a.idx - b.idx; });
    var order = [p].concat(rest);
    var ol = $('#rankList');
    ol.innerHTML = '';
    order.forEach(function (pl, i) {
      var cc = connyById(pl.conny);
      var ptd = teamDef(pl.team);
      var li = document.createElement('li');
      if (i === 0) li.className = 'first';
      li.innerHTML = '<span class="rk-pos">' + (i + 1) + '</span>' +
        '<img src="assets/conny/conny' + cc.id + '.png" alt="" width="' + cc.w + '" height="' + cc.h + '">' +
        '<span class="rk-name">' + esc(pl.name) + ' · ' + cc.name + '</span>' +
        (ptd ? teamBadge(ptd.id, 'sm') : '') +
        '<span class="rk-pos-val">' + (pl.pos === state.len ? '🏁 완주!' : pl.pos + '번 칸') + '</span>';
      ol.appendChild(li);
    });
    $('#winnerModal').hidden = false;
    setTimeout(function () { burstAtToken(p, 60, 1.3); }, 220);
  }
  function onAgain() {
    state.winner = null;
    $('#winnerModal').hidden = true;
    state.players.forEach(function (p) { p.pos = 0; p.prevPos = 0; });
    state.turnIdx = 0; state.active = null;
    buildBoard();
    updateTurnBarIdle();
    updateControls();
    try { applyBgmForStart(); } catch (e) { }   // 🔀 랜덤이면 다시 하기에서도 새 곡!
    applyBgm();
  }
  function onOtherBook() {
    state.winner = null;
    $('#winnerModal').hidden = true;
    state.inGame = false;
    applyBgm();
    state.roster = state.players.map(function (p) { return { name: p.name, conny: p.conny }; });
    state.rosterEditIdx = -1;
    state.draft = { name: '', conny: nextFreeConny() };
    $('#gameScreen').hidden = true;
    $('#joinScreen').hidden = false;
    renderRoster(); renderConnyGrid();
    $('#bookPicker').hidden = false;
    $('#changeBookBtn').setAttribute('aria-expanded', 'true');
    updateControls();
    window.scrollTo(0, 0);
  }

  /* ======================================================================
     TOAST + CONFETTI
     ====================================================================== */
  var toastTimer = null;
  function toast(msg, ms) {
    var t = $('#toast');
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.hidden = true; }, ms || 1800);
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

  function burstAtToken(p, n, power) {
    var el = state.tokenEls[p.idx];
    if (!el) return;
    var r = el.getBoundingClientRect();
    confetti.burst(r.left + r.width / 2, r.top + r.height * 0.45, n || 40, power || 1);
  }

  /* ======================================================================
     CHIPTUNE SFX (Web Audio, guarded)
     ====================================================================== */
  var sfx = window.ChaeumSfx;   // 공용 칩튠 효과음 (sfx.js) — 쾅/도장/떼춤/불꽃놀이 포함

  /* ======================================================================
     SPEECH SYNTHESIS + RECOGNITION + FORGIVING MATCH
     ====================================================================== */
  var voices = [];
  function loadVoices() { try { voices = window.speechSynthesis.getVoices() || []; } catch (e) { voices = []; } }
  if ('speechSynthesis' in window) {
    loadVoices();
    try { window.speechSynthesis.addEventListener('voiceschanged', loadVoices); } catch (e) { }
  }
  function speak(text) {
    if (!('speechSynthesis' in window)) { $('#micNote').textContent = '이 브라우저는 소리를 지원하지 않아요.'; return; }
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

  var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  var micOn = false;

  function resetMicButton() {
    micOn = false;
    var b = $('#micBtn');
    if (!b) return;
    b.classList.remove('listening');
    $('#micLabel').textContent = '마이크 켜고 읽기';
  }
  function stopMic() {
    try { if (window.ChaeumMic) window.ChaeumMic.stop(); } catch (e) { }
    resetMicButton();
  }
  /* 🎤 마이크: ChaeumMic(하나만 만들어 재사용하는 SpeechRecognition) —
     · Android Chrome 권한 팝업이 단어마다 반복되지 않아요 (인스턴스 1개 재사용)
     · iOS Safari: interimResults=true — 말하는 도중 중간 결과도 즉시 판정!
     · 듣는 동안 BGM 완전 음소거(SFX.micMute) → 끝나면 원래대로 */
  function toggleMic() {
    if (!cur || cur.stage !== 'ask') return;
    if (micOn) { stopMic(); $('#micNote').textContent = ''; return; }
    var MIC = window.ChaeumMic;
    if (!MIC || !MIC.supports()) {
      $('#micNote').textContent = '이 브라우저는 마이크 읽기를 지원하지 않아요. 선생님 판정 버튼을 눌러 주세요!';
      return;
    }
    MIC.retryReset();
    $('#heardLine').textContent = '';
    $('#micNote').textContent = MIC.hint();   // 첫 요청이면 "팝업에서 '사이트 방문 시 허용'을 눌러 주세요!"
    micOn = true;
    var btn = $('#micBtn');
    btn.classList.add('listening');
    $('#micLabel').textContent = '듣고 있어요... 읽어 보세요!';
    var word = cur.word;
    var started = MIC.start(word, function (alts) {
      for (var q = 0; q < alts.length && q < 3; q++) { if (matchWord(alts[q], word)) return alts[q]; }
      return '';
    }, {
      onStart: function () { if (micOn) $('#micNote').textContent = ''; },
      onInterim: function (heard) {
        if (heard) $('#heardLine').innerHTML = '듣는 중: <b>“' + esc(heard) + '”</b>';
      },
      onMatch: function (matched) {
        resetMicButton();
        var shown = String(matched || '').trim();
        if (shown) $('#heardLine').innerHTML = '내가 말한 소리: <b>“' + esc(shown) + '”</b>';
        if (cur && cur.stage === 'ask') judge(true, matched);
      },
      onFail: function (heard) {
        resetMicButton();
        var shown = String(heard || '').trim();
        if (shown) $('#heardLine').innerHTML = '내가 말한 소리: <b>“' + esc(shown) + '”</b>';
        if (cur && cur.stage === 'ask') judge(false, heard);
      },
      onError: function (code) {
        resetMicButton();
        var msg = MIC.errText(code);
        if (msg) $('#micNote').textContent = msg;
      },
      onEnd: function () { resetMicButton(); }
    });
    if (!started) resetMicButton();
  }

  /* ---------- speech matching (ChaeumSpeech.strictMatch) -------------------
     숫자↔영어(0~1000 · 서수) · 정해진 동음이의어만 같은 키로 정규화하고,
     나머지는 '정확히 같은 단어'(복수형 포함)만 통과해요.
     비슷하게 들리는 다른 단어(bear↔there · cat↔bat · dog↔log)는 절대 통과하지 않아요! */
  function matchWord(heard, word) {
    var SP = window.ChaeumSpeech;
    if (!SP || !SP.strictMatch) return false;
    try { return SP.strictMatch(heard, word); } catch (e) { return false; }
  }

  /* ======================================================================
     SHAKE TO ROLL (DeviceMotion)
     ====================================================================== */
  function setupShake() {
    var btn = $('#shakeBtn');
    if (!('DeviceMotionEvent' in window)) { btn.hidden = true; return; }
    btn.hidden = false;
    var listening = false, lastShake = 0, lx = null, ly = null, lz = null;
    function onMotion(e) {
      var a = e.accelerationIncludingGravity || e.acceleration;
      if (!a) return;
      var x = a.x || 0, y = a.y || 0, z = a.z || 0;
      if (lx !== null) {
        var delta = Math.abs(x - lx) + Math.abs(y - ly) + Math.abs(z - lz);
        var now = Date.now();
        if (delta > 26 && now - lastShake > 900) {
          lastShake = now;
          if (state.busy || state.modalOpen || state.winner || !state.inGame) return;
          var p = state.active || (state.players.length ? state.players[state.turnIdx] : null);
          if (p && state.tokenEls[p.idx]) {
            var el = state.tokenEls[p.idx];
            el.classList.remove('jump'); void el.offsetWidth; el.classList.add('jump');
            setTimeout(function () { el.classList.remove('jump'); }, 480);
          }
          sfx.hop();
          doRoll();
        }
      }
      lx = x; ly = y; lz = z;
    }
    btn.addEventListener('click', function () {
      if (listening) {
        window.removeEventListener('devicemotion', onMotion);
        listening = false; lx = ly = lz = null;
        btn.setAttribute('aria-pressed', 'false');
        return;
      }
      var attach = function () {
        window.addEventListener('devicemotion', onMotion);
        listening = true; lx = ly = lz = null;
        btn.setAttribute('aria-pressed', 'true');
        toast('📳 휴대폰을 흔들어 주사위를 던져요!');
      };
      try {
        if (typeof window.DeviceMotionEvent.requestPermission === 'function') {
          window.DeviceMotionEvent.requestPermission().then(function (res) {
            if (res === 'granted') attach();
            else toast('흔들기 권한이 없어요. 주사위 버튼을 눌러 주세요!');
          }).catch(function () { toast('흔들기를 켤 수 없어요. 주사위 버튼을 눌러 주세요!'); });
        } else {
          attach();
        }
      } catch (err) { toast('이 기기에서는 흔들기를 쓸 수 없어요.'); }
    });
  }

  /* ======================================================================
     EVENTS + INIT
     ====================================================================== */
  var resizeTimer = null;
  function onResize() {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () {
      if (state.inGame) {
        buildBoard();
      }
    }, 160);
  }

  function bindEvents() {
    var input = $('#nameInput');
    input.addEventListener('input', function () {
      state.draft.name = input.value;
      if (input.value.trim()) showJoinError('');
    });
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); onEnter(); }
    });
    $('#addFriendBtn').addEventListener('click', onAddFriend);
    $('#enterBtn').addEventListener('click', onEnter);

    $('#changeBookBtn').addEventListener('click', function () {
      var p = $('#bookPicker');
      p.hidden = !p.hidden;
      this.setAttribute('aria-expanded', p.hidden ? 'false' : 'true');
    });
    $('#joinBook').addEventListener('change', function () {
      state.bookId = this.value;
      state.unitIds = allUnitIds(state.bookId);
      state.rosterEditIdx = -1;
      syncJoinSelectors();
      updateBookPill();
    });
    $('#joinUnit').addEventListener('change', function () {
      var v = this.value;
      if (v === 'CUSTOM') return;
      state.unitIds = (v === 'ALL') ? allUnitIds(state.bookId) : [v];
      updateBookPill();
    });
    $('#joinLen').addEventListener('change', function () {
      state.len = +this.value;
      updateBookPill();
    });
    var jm = $('#joinMode');
    if (jm) jm.addEventListener('change', function () {
      state.mode = GM.normMode(this.value);
      updateBookPill();
      sfx.pop();
    });
    // 퀴즈 영역(스펠링 타일 · 뜻 카드 · 지우기 · 발음) — 위임 클릭
    var chPlay = $('#chPlay');
    if (chPlay) chPlay.addEventListener('click', function (e) {
      if (e.target.closest('[data-tts]')) { if (cur) speak(cur.word.say); return; }
      var tile = e.target.closest('.sp-tile');
      if (tile) {
        if (tile.classList.contains('chunk-tile')) onSoloChunkTile(+tile.dataset.chunk);
        else onSoloTile(+tile.dataset.tile);
        return;
      }
      if (e.target.closest('#soloSpUndo')) { onSoloUndo(); return; }
      var card = e.target.closest('#soloMnGrid .mn-card');
      if (card) { onSoloPick(+card.dataset.i); return; }
      if (e.target.closest('#sndListen')) { onSoloSoundListen(); return; }
      if (e.target.closest('#sndHintBtn')) { onSoloSoundOpt('hint'); return; }
      if (e.target.closest('#sndNextAlpha')) { onSoloSoundNext(); return; }
      var ac = e.target.closest('[data-acase]');
      if (ac) { onSoloSoundOpt('case', ac.dataset.acase); return; }
      var ar = e.target.closest('[data-arange]');
      if (ar) { onSoloSoundOpt('range', ar.dataset.arange); return; }
      if (e.target.closest('#sndCard')) { onSoloSoundListen(); return; }
    });

    $('#rollBtn').addEventListener('click', doRoll);
    $('#turnModeWrap').addEventListener('click', function (e) {
      var b = e.target.closest('.mode-btn');
      if (!b || state.busy || state.modalOpen) return;
      state.turnMode = b.dataset.mode;
      syncModeButtons();
      updateTurnBarIdle();
    });

    $('#ttsBtn').addEventListener('click', function () { if (cur) speak(cur.word.say); });
    $('#micBtn').addEventListener('click', toggleMic);
    $('#passBtn').addEventListener('click', function () { judge(true); });
    $('#failBtn').addEventListener('click', function () { judge(false); });
    $('#retryBtn').addEventListener('click', onRetry);
    $('#nextBtn').addEventListener('click', onNext);

    $('#againBtn').addEventListener('click', onAgain);
    $('#otherBookBtn').addEventListener('click', onOtherBook);

    window.addEventListener('resize', onResize);
    document.addEventListener('pointerdown', function () { try { sfx.warm(); } catch (e) { } }, { once: true });
  }
  function syncModeButtons() {
    var btns = document.querySelectorAll('#turnModeWrap .mode-btn');
    for (var i = 0; i < btns.length; i++) btns[i].classList.toggle('on', btns[i].dataset.mode === state.turnMode);
  }

  /* ---------- 🎵 배경음악 토글 · 곡 고르기 (솔로 · 기본 ON · 🔀 랜덤 기본 · localStorage 기억) ---------- */
  var BGM_LS = 'chaeum_game_solo_bgm';
  var BGM_TRACK_LS = 'chaeum_game_solo_bgm_track';
  var BGM_RANDOM = 'random';
  var bgmChoice = BGM_RANDOM;            // 'random' 또는 구체 트랙 id
  function bgmTrackList() { return (sfx && sfx.bgmTracks ? sfx.bgmTracks() : []) || []; }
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
    if (bgmChoice === BGM_RANDOM) return '🔀 랜덤 (' + bgmTrackName(sfx && sfx.bgmGetTrack ? sfx.bgmGetTrack() : '') + ')';
    return bgmTrackName(bgmChoice);
  }
  /* 게임을 시작할 때마다: 🔀 랜덤이면 4트랙 중 지난 곡과 다른 곡을 골라 첫 음부터 재생 */
  function applyBgmForStart() {
    if (!sfx || !sfx.bgmTrack) return;
    if (bgmChoice !== BGM_RANDOM) { sfx.bgmTrack(bgmChoice); return; }
    var cur = sfx.bgmGetTrack ? sfx.bgmGetTrack() : '';
    var pick = bgmPickRandom(cur);
    if (pick) sfx.bgmTrack(pick);
    var sel = $('#bgmTrackSel');
    if (sel && sel.value !== BGM_RANDOM) sel.value = BGM_RANDOM;
  }
  function fillBgmTracks() {
    var sel = $('#bgmTrackSel');
    if (!sel || !sfx || !sfx.bgmTracks) return;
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
    if (!sfx || !sfx.bgmTrack) return;
    if (id === BGM_RANDOM) {
      bgmChoice = BGM_RANDOM;
      try { localStorage.setItem(BGM_TRACK_LS, BGM_RANDOM); } catch (e) { }
      var cur = sfx.bgmGetTrack ? sfx.bgmGetTrack() : '';
      var pick = bgmPickRandom(cur);
      if (pick) sfx.bgmTrack(pick);
      var selR = $('#bgmTrackSel');
      if (selR) selR.value = BGM_RANDOM;
      if (!silent) {
        try { sfx.warm(); } catch (e) { }
        toast('🔀 랜덤! 게임을 시작할 때마다 4곡 중 하나가 무작위로 나와요' + (sfx.bgmIsOn && sfx.bgmIsOn() ? ' (이번엔 ' + bgmTrackName(pick) + ')' : ' (게임 시작하면 나와요)'), 1700);
      }
      return;
    }
    bgmChoice = id;
    var picked = sfx.bgmTrack(id);
    try { localStorage.setItem(BGM_TRACK_LS, picked); } catch (e) { }
    var sel = $('#bgmTrackSel');
    if (sel && sel.value !== picked) sel.value = picked;
    if (!silent) {
      try { sfx.warm(); } catch (e) { }
      toast('🎵 ' + bgmTrackName(picked) + ' 로 바꿨어요!' + (sfx.bgmIsOn && sfx.bgmIsOn() ? '' : ' (게임 시작하면 나와요)'), 1500);
    }
  }
  function updateBgmBtn() {
    var btn = $('#bgmBtn'); if (!btn) return;
    var pref = !!state.bgmPref;
    var playing = (sfx && sfx.bgmIsOn) ? sfx.bgmIsOn() : false;
    btn.textContent = pref ? '🎵' : '🔇';
    btn.setAttribute('aria-pressed', pref ? 'true' : 'false');
    btn.title = pref ? (playing ? '배경음악 끄기' : '배경음악 켜짐 — 게임을 시작하면 나와요!') : '배경음악 켜기';
    btn.classList.toggle('on', pref);
  }
  /* 🎵 게임 노래는 '게임 중'일 때만! 입장 화면·우승 화면은 자동으로 꺼요 */
  function bgmActivePhase() { return !!(state.inGame && !state.winner); }
  function applyBgm() {
    if (!sfx || !sfx.bgmEnable) return;
    var want = !!state.bgmPref && bgmActivePhase();
    if (sfx.bgmIsOn && sfx.bgmIsOn() !== want) {
      if (want) { try { sfx.warm(); } catch (e) { } }
      sfx.bgmEnable(want);
    }
    updateBgmBtn();
  }
  function initBgm() {
    if (!sfx || !sfx.bgmEnable) return;
    var saved = '1';
    try { saved = localStorage.getItem(BGM_LS); } catch (e) { }
    state.bgmPref = saved !== '0';
    sfx.bgmEnable(false);          // 🎵 입장 화면에서는 켜지 않아요 (게임 시작하면 켜짐)
    // 🔀 랜덤이 기본값 — 저장된 값(구체 트랙 id 또는 'random')이 있으면 그대로 존중
    var savedTrack = BGM_RANDOM;
    try { savedTrack = localStorage.getItem(BGM_TRACK_LS) || BGM_RANDOM; } catch (e) { }
    var ids = bgmTrackList().map(function (t) { return t.id; });
    bgmChoice = (savedTrack === BGM_RANDOM || ids.indexOf(savedTrack) >= 0) ? savedTrack : BGM_RANDOM;
    if (bgmChoice !== BGM_RANDOM) sfx.bgmTrack(bgmChoice);
    fillBgmTracks();
    var sel = $('#bgmTrackSel');
    if (sel) sel.addEventListener('change', function () { selectBgmTrack(sel.value); });
    updateBgmBtn();
    var btn = $('#bgmBtn');
    if (btn) btn.addEventListener('click', function () {
      state.bgmPref = !state.bgmPref;
      try { localStorage.setItem(BGM_LS, state.bgmPref ? '1' : '0'); } catch (e) { }
      try { sfx.warm(); } catch (e) { }
      applyBgm();
      var nm = bgmChoiceLabel();
      if (!bgmActivePhase()) {
        toast(state.bgmPref ? ('🎵 ' + nm + ' 준비 완료! 게임을 시작하면 나와요!') : '🔇 배경음악을 껐어요.', 1500);
      } else {
        toast(state.bgmPref ? ('🎵 ' + nm + ' 음악을 켰어요!') : '🔇 배경음악을 껐어요.', 1400);
      }
    });
  }

  /* 🔉 iOS Safari: 배경·잠금을 갔다 돌아오면 AudioContext 가 멈춰 음악이 꺼져요.
     → 돌아오자마자(visibilitychange·pageshow·focus) + 다음 터치(pointerdown·touchstart)에 resume + BGM 재개.
     게임 중이고 🔇 음소거가 아니면 그대로 다시 들려요. */
  function resumeBgmOnReturn() {
    if (!sfx) return;
    try { applyBgm(); } catch (e) { }
    try { if (sfx.audioResume) sfx.audioResume(); } catch (e) { }
  }
  function init() {
    // 실시간 방 모드(?room=XXXX)는 room.js 가 전담 — 솔로/같은 기기 모드는 그대로 동작
    // 📱 학생 폰에서는 BGM 을 절대 켜지 않아요 (BGM 은 선생님 칠판(board) 전용 · #98763)
    if (params.get('room')) {
      try { if (sfx && sfx.bgmEnable) sfx.bgmEnable(false); } catch (e) { }
      return;
    }
    loadAlphaPrefs();
    initBgm();
    document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') resumeBgmOnReturn(); });
    window.addEventListener('pageshow', resumeBgmOnReturn);
    window.addEventListener('focus', resumeBgmOnReturn);
    document.addEventListener('pointerdown', resumeBgmOnReturn, true);
    document.addEventListener('touchstart', resumeBgmOnReturn, true);
    // URL params
    var pBook = params.get('book');
    if (pBook && WORDS.books.some(function (b) { return b.id === pBook; })) state.bookId = pBook;
    var pLen = +params.get('len');
    if (pickLen.indexOf(pLen) >= 0) state.len = pLen;
    var pTeam = +params.get('team');
    state.teamCount = [0, 2, 3, 4].indexOf(pTeam) >= 0 ? pTeam : 0;
    state.mode = GM.normMode(params.get('mode'));
    state.unitIds = resolveUnits(state.bookId, params.get('unit'));
    state.urlLocked = !!(pBook || params.get('len') || params.get('unit') || params.get('mode'));

    var pNames = params.get('p');
    if (pNames) {
      var names = pNames.split('.').map(function (s) { return s.trim(); }).filter(Boolean).slice(0, 8);
      state.roster = names.map(function (n, i) { return { name: n.slice(0, 10), conny: CFG.connies[i].id }; });
    }
    state.draft.conny = nextFreeConny();

    // join selects
    fillBookSelect($('#joinBook'));
    fillModeSelect($('#joinMode'));
    var lenSel = $('#joinLen');
    CFG.lengths.forEach(function (l) {
      var o = document.createElement('option');
      o.value = String(l.v); o.textContent = l.label + ' (' + l.sub + ')';
      lenSel.appendChild(o);
    });
    syncJoinSelectors();
    updateBookPill();
    if (state.urlLocked) {
      $('#bookPicker').hidden = true;
      $('#changeBookBtn').setAttribute('aria-expanded', 'false');
    } else {
      $('#bookPicker').hidden = false;
      $('#changeBookBtn').setAttribute('aria-expanded', 'true');
    }

    syncModeButtons();
    renderRoster();
    renderConnyGrid();
    bindEvents();
    setupShake();
    buildDice();
    updateControls();

    // debug hooks for QA (harmless)
    window.__game = {
      state: state, matchWord: matchWord, judge: judge, doRoll: doRoll, onNext: onNext,
      onSoloTile: onSoloTile, onSoloChunkTile: onSoloChunkTile, onSoloPick: onSoloPick, onSoloUndo: onSoloUndo,
      onSoloSoundListen: onSoloSoundListen, onSoloSoundOpt: onSoloSoundOpt, onSoloSoundNext: onSoloSoundNext,
      startGame: startGame, showWinner: showWinner, applyBgm: applyBgm,
      getCur: function () { return cur; }
    };
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
