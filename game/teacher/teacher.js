/* ==========================================================================
   채움 게임관 1호 · 선생님 설정 (교재·유닛·보드·학생명단 → 오프라인 QR 생성)
   ========================================================================== */
(function () {
  'use strict';
  var WORDS = window.CHAEUM_GAME_WORDS;
  var CFG = window.CHAEUM_GAME;
  var GM = window.ChaeumGameModes;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var LS_KEY = 'chaeum_game_teacher_v1';
  var gameBase = new URL('../', location.href).href;

  var st = {
    bookId: 'SD1',
    unitMode: 'ALL',       // 'ALL' | unit id | 'CUSTOM'
    custom: {},            // {U1:true,...} for CUSTOM
    len: 18,
    mode: 'speak',         // speak | spell | meaning | mix
    teamCount: 0,          // 0 = 👤 개인전 | 2·3·4 = ⚔️ 팀전
    namesRaw: '',
    includeNames: false
  };
  function teamShortLabel() {
    return (CFG.teamShort && CFG.teamShort[st.teamCount]) || (st.teamCount > 0 ? ('⚔️ ' + st.teamCount + '팀전') : '👤 개인전');
  }

  function getBook(id) { return WORDS.books.filter(function (b) { return b.id === id; })[0] || WORDS.books[0]; }
  function allUnits(bookId) { return getBook(bookId).units.map(function (u) { return u.id; }); }
  function currentUnitIds() {
    var book = getBook(st.bookId);
    if (st.unitMode === 'ALL') return book.units.map(function (u) { return u.id; });
    if (st.unitMode === 'CUSTOM') {
      var sel = book.units.map(function (u) { return u.id; }).filter(function (id) { return st.custom[id]; });
      return sel.length ? sel : book.units.map(function (u) { return u.id; });
    }
    return [st.unitMode];
  }
  function currentUnitParam() {
    var book = getBook(st.bookId);
    var ids = currentUnitIds();
    if (ids.length >= book.units.length) return 'ALL';
    return ids.join(',');
  }
  function parseNames(raw) {
    return String(raw || '').split(/[,\n、;]+/).map(function (s) { return s.trim(); })
      .filter(Boolean).map(function (s) { return s.slice(0, 10); }).slice(0, 8);
  }
  function currentWords() {
    var book = getBook(st.bookId), ids = currentUnitIds(), out = [];
    book.units.forEach(function (u) {
      if (ids.indexOf(u.id) < 0) return;
      u.words.forEach(function (w) { out.push(w.w); });
    });
    return out;
  }
  function label() {
    var book = getBook(st.bookId), ids = currentUnitIds();
    if (ids.length >= book.units.length) return book.name + ' · 전체 유닛';
    if (ids.length === 1) {
      var u = book.units.filter(function (x) { return x.id === ids[0]; })[0];
      return book.name + ' · ' + u.label + ' (' + u.title + ')';
    }
    return book.name + ' · 유닛 ' + ids.length + '개 (' + ids.join(', ') + ')';
  }
  function buildUrl() {
    var url = gameBase + '?book=' + encodeURIComponent(st.bookId) +
      '&unit=' + encodeURIComponent(currentUnitParam()) + '&len=' + st.len +
      '&mode=' + encodeURIComponent(GM.normMode(st.mode)) +
      (st.teamCount > 0 ? '&team=' + st.teamCount : '');
    var names = parseNames(st.namesRaw);
    if (st.includeNames && names.length) {
      url += '&p=' + names.map(encodeURIComponent).join('.');
    }
    return url;
  }

  var toastTimer = null;
  function toast(msg) {
    var t = $('#tToast');
    t.textContent = msg; t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.hidden = true; }, 1700);
  }

  function save() {
    try { localStorage.setItem(LS_KEY, JSON.stringify(st)); } catch (e) { }
  }
  function load() {
    try {
      var raw = localStorage.getItem(LS_KEY);
      if (!raw) return;
      var o = JSON.parse(raw);
      if (o && typeof o === 'object') {
        if (typeof o.bookId === 'string') st.bookId = o.bookId;
        if (typeof o.unitMode === 'string') st.unitMode = o.unitMode;
        if (o.custom && typeof o.custom === 'object') st.custom = o.custom;
        if (o.len === 12 || o.len === 18 || o.len === 24) st.len = o.len;
        if (typeof o.mode === 'string') st.mode = GM.normMode(o.mode);
        if ([0, 2, 3, 4].indexOf(+o.teamCount) >= 0) st.teamCount = +o.teamCount;
        if (typeof o.namesRaw === 'string') st.namesRaw = o.namesRaw;
        st.includeNames = !!o.includeNames;
      }
    } catch (e) { }
    if (!WORDS.books.some(function (b) { return b.id === st.bookId; })) { st.bookId = 'SD1'; st.unitMode = 'ALL'; }
    var all = allUnits(st.bookId);
    if (st.unitMode !== 'ALL' && st.unitMode !== 'CUSTOM' && all.indexOf(st.unitMode) < 0) st.unitMode = 'ALL';
  }

  function fillBookSelect() {
    var sel = $('#tBook');
    sel.innerHTML = '';
    WORDS.books.forEach(function (b) {
      var n = b.units.reduce(function (a, u) { return a + u.words.length; }, 0);
      var o = document.createElement('option');
      o.value = b.id; o.textContent = b.name + ' — ' + b.sub + ' (' + b.units.length + '유닛 · ' + n + '단어)';
      sel.appendChild(o);
    });
    sel.value = st.bookId;
  }
  function fillUnitSelect() {
    var book = getBook(st.bookId);
    var sel = $('#tUnit');
    sel.innerHTML = '';
    var tot = book.units.reduce(function (a, u) { return a + u.words.length; }, 0);
    var oAll = document.createElement('option');
    oAll.value = 'ALL'; oAll.textContent = '전체 유닛 (' + tot + '단어)';
    sel.appendChild(oAll);
    book.units.forEach(function (u) {
      var o = document.createElement('option');
      o.value = u.id; o.textContent = u.label + ' · ' + u.title + ' (' + u.words.length + '단어)';
      sel.appendChild(o);
    });
    var oC = document.createElement('option');
    oC.value = 'CUSTOM'; oC.textContent = '직접 고르기 (복수 선택)…';
    sel.appendChild(oC);
    sel.value = st.unitMode;
  }
  function renderUnitChips() {
    var book = getBook(st.bookId);
    var wrap = $('#unitChips');
    var show = st.unitMode === 'CUSTOM';
    wrap.hidden = !show;
    if (!show) return;
    wrap.innerHTML = '';
    book.units.forEach(function (u) {
      var on = !!st.custom[u.id];
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'u-chip' + (on ? ' on' : '');
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      b.innerHTML = '<span class="box">' + (on ? '✔' : '') + '</span><span>' + u.label + ' · ' + u.title +
        '<small>' + u.words.length + '단어</small></span>';
      b.addEventListener('click', function () {
        st.custom[u.id] = !st.custom[u.id];
        renderUnitChips(); refresh();
      });
      wrap.appendChild(b);
    });
  }
  function renderLenSeg() {
    var seg = $('#lenSeg');
    seg.innerHTML = '';
    CFG.lengths.forEach(function (l) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'len-btn' + (st.len === l.v ? ' on' : '');
      b.setAttribute('aria-pressed', st.len === l.v ? 'true' : 'false');
      b.innerHTML = '<b>' + l.label + '</b><small>' + l.sub + '</small>';
      b.addEventListener('click', function () { st.len = l.v; renderLenSeg(); refresh(); });
      seg.appendChild(b);
    });
  }
  function renderWords() {
    var words = currentWords();
    $('#wordCount').innerHTML = '이 교재 단어 <b>' + words.length + '</b>개 · 게임에 이 단어들만 나와요!';
    var box = $('#wordChips');
    box.innerHTML = '';
    words.slice(0, 12).forEach(function (w) {
      var s = document.createElement('span');
      s.textContent = w;
      box.appendChild(s);
    });
    if (words.length > 12) {
      var more = document.createElement('span');
      more.style.background = '#FFE9A8';
      more.textContent = '+' + (words.length - 12);
      box.appendChild(more);
    }
  }
  function fillModeSelect() {
    var sel = $('#tMode');
    if (!sel) return;
    sel.innerHTML = '';
    GM.MODES.forEach(function (m) {
      var o = document.createElement('option');
      o.value = m.id; o.textContent = m.label;
      sel.appendChild(o);
    });
    sel.value = GM.normMode(st.mode);
    sel.title = GM.NOTE;
  }
  function fillTeamSelect() {
    var sel = $('#tTeam');
    if (!sel) return;
    sel.innerHTML = '';
    (CFG.teamOptions || []).forEach(function (o) {
      var op = document.createElement('option');
      op.value = String(o.v); op.textContent = o.label;
      sel.appendChild(op);
    });
    sel.value = String(st.teamCount || 0);
  }
  function buildBoardUrl() {
    return '../board/?book=' + encodeURIComponent(st.bookId) +
      '&unit=' + encodeURIComponent(currentUnitParam()) + '&len=' + st.len +
      '&mode=' + encodeURIComponent(GM.normMode(st.mode)) +
      (st.teamCount > 0 ? '&team=' + st.teamCount : '');
  }
  function renderQR() {
    var url = buildUrl();
    var link = $('#boardLink');
    if (link) link.href = buildBoardUrl();
    var cv = $('#qrCanvas');
    try {
      window.ChaeumQR.draw(cv, url, { target: 248, quiet: 4, dark: '#3B2A20', light: '#FFFDF4' });
    } catch (e) {
      console.error('QR error', e);
    }
    $('#urlText').textContent = url;
    $('#urlText').title = url;
    var wTxt = (GM.normMode(st.mode) === 'sound') ? 'A~Z 26자 소리' : ('단어 ' + currentWords().length + '개');
    $('#qrWho').innerHTML = label() + ' · ' + st.len + '칸 · ' + GM.modeShort(st.mode) + ' · ' + teamShortLabel() + '<small id="qrWords">' + wTxt +
      (st.includeNames && parseNames(st.namesRaw).length ? ' · 명단 ' + parseNames(st.namesRaw).length + '명' : '') + '</small>';
  }
  function refresh() {
    renderUnitChips();
    renderWords();
    renderQR();
    $('#nameHint').textContent = '쉼표·줄바꿈으로 구분 · 최대 8명 (' + parseNames(st.namesRaw).length + '/8) · 이 기기에서 바로 게임할 때 써요';
    save();
  }

  function copyUrl() {
    var url = buildUrl();
    var done = function () { toast('🔗 링크가 복사됐어요!'); };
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

  function init() {
    load();
    fillBookSelect();
    fillUnitSelect();
    fillModeSelect();
    fillTeamSelect();
    renderLenSeg();
    $('#tNames').value = st.namesRaw;
    $('#incNames').checked = st.includeNames;
    if (st.unitMode === 'CUSTOM') {
      // default: all checked if custom is empty
      var any = allUnits(st.bookId).some(function (id) { return st.custom[id]; });
      if (!any) allUnits(st.bookId).forEach(function (id) { st.custom[id] = true; });
    }

    $('#tBook').addEventListener('change', function () {
      st.bookId = this.value;
      st.unitMode = 'ALL'; st.custom = {};
      fillUnitSelect();
      refresh();
    });
    $('#tUnit').addEventListener('change', function () {
      st.unitMode = this.value;
      if (st.unitMode === 'CUSTOM') {
        var any = allUnits(st.bookId).some(function (id) { return st.custom[id]; });
        if (!any) allUnits(st.bookId).forEach(function (id) { st.custom[id] = true; });
      }
      refresh();
    });
    $('#tNames').addEventListener('input', function () { st.namesRaw = this.value; refresh(); });
    $('#incNames').addEventListener('change', function () { st.includeNames = this.checked; refresh(); });
    if ($('#tMode')) $('#tMode').addEventListener('change', function () {
      st.mode = GM.normMode(this.value);
      refresh();
    });
    if ($('#tTeam')) $('#tTeam').addEventListener('change', function () {
      var v = +this.value;
      st.teamCount = [0, 2, 3, 4].indexOf(v) >= 0 ? v : 0;
      refresh();
    });
    $('#presetBtn').addEventListener('click', function () {
      st.namesRaw = '플레이어 1, 플레이어 2';
      $('#tNames').value = st.namesRaw;
      refresh();
    });
    $('#copyBtn').addEventListener('click', copyUrl);
    var back = $('#backLink');
    if (back) back.addEventListener('click', function (e) {
      e.preventDefault();
      if (window.history.length > 1) window.history.back();
      else location.href = '../';
    });
    $('#startBtn').addEventListener('click', function () { location.href = buildUrl(); });
    $('#openLink').addEventListener('click', function (e) {
      e.preventDefault(); location.href = buildUrl();
    });
    refresh();

    window.__teacher = { st: st, buildUrl: buildUrl, buildBoardUrl: buildBoardUrl };
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
