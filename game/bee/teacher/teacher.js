/* ==========================================================================
   채움 스펠링비 챔피언십 · 선생님 설정 (VOCA 단계 · Set 범위 · 라운드 시간 · 개인전/팀전 → 칠판 보드 링크 QR)
   ========================================================================== */
(function () {
  'use strict';
  var CFG = window.CHAEUM_BEE;
  var CORE = window.ChaeumBeeCore;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var esc = CORE.esc;
  var LS_KEY = 'chaeum_bee_teacher_v1';
  var gameBase = new URL('../', location.href).href;
  var boardBase = new URL('../board/', location.href).href;

  var st = {
    levelId: 'basic1', from: 1, to: 40, time: CFG.defaultTime || 20, teamCount: 0,
    scope: 'academy', labels: { academy: '', 'class': '' },
    gameMode: 'survival', totalRounds: 10
  };

  function setCount() { return CORE.setCountOf(st.levelId); }
  function pool() { return CORE.rangeWords(st.levelId, st.from, st.to); }
  function scopeInfo() { return CORE.scopeInfo(st.scope, st.labels[st.scope] || ''); }
  function modeInfo() { return CORE.modeInfo(st.gameMode, st.totalRounds); }
  function cfgNow() {
    return {
      levelId: st.levelId, from: st.from, to: st.to, time: st.time, teamCount: st.teamCount,
      scope: st.scope, label: st.labels[st.scope] || '', gameMode: st.gameMode, totalRounds: st.totalRounds
    };
  }
  function buildBoardUrl() { return boardBase + '?' + CORE.configQuery(cfgNow(), ''); }
  function buildStudentUrl() { return gameBase + '?' + CORE.configQuery(cfgNow(), ''); }

  var toastTimer = null;
  function toast(msg) {
    var t = $('#tToast'); if (!t) return;
    t.textContent = msg; t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.hidden = true; }, 1700);
  }
  function save() { try { localStorage.setItem(LS_KEY, JSON.stringify(st)); } catch (e) { } }
  function load() {
    try {
      var o = JSON.parse(localStorage.getItem(LS_KEY) || '{}') || {};
      if (o.levelId && CORE.levelById(o.levelId)) st.levelId = o.levelId;
      var n = setCount();
      if (+o.from >= 1 && +o.from <= n) st.from = +o.from;
      if (+o.to >= 1 && +o.to <= n) st.to = +o.to;
      if (st.from > st.to) { var t = st.from; st.from = st.to; st.to = t; }
      if (CFG.times.some(function (x) { return x.v === +o.time; })) st.time = +o.time;
      if ([0, 2, 3, 4].indexOf(+o.teamCount) >= 0) st.teamCount = +o.teamCount;
      /* 대회 구분 · 경기 규칙 */
      var ol = (o.labels && typeof o.labels === 'object') ? o.labels : {};
      st.labels = {
        academy: CORE.cleanLabel(ol.academy != null ? ol.academy : '', 'academy'),
        'class': CORE.cleanLabel(ol['class'] != null ? ol['class'] : '', 'class')
      };
      st.scope = CORE.cleanScope(o.scope || 'academy');
      if (o.label) st.labels[st.scope] = CORE.cleanLabel(o.label, st.scope);
      st.gameMode = CORE.cleanMode(o.gameMode || 'survival');
      st.totalRounds = CORE.cleanRounds(o.totalRounds || 10);
    } catch (e) { }
  }

  function fillLevelSelect() {
    var sel = $('#tLevel'); sel.innerHTML = '';
    CORE.levels().forEach(function (lv) {
      var o = document.createElement('option');
      o.value = lv.id;
      o.textContent = lv.name + ' · ' + lv.ko + ' (' + lv.count + '단어 · Set 1~' + lv.sets.length + ')';
      sel.appendChild(o);
    });
    sel.value = st.levelId;
  }
  function fillSetSelects() {
    var n = setCount();
    var from = $('#tFrom'), to = $('#tTo');
    from.innerHTML = ''; to.innerHTML = '';
    for (var i = 1; i <= n; i++) {
      var o1 = document.createElement('option'); o1.value = String(i); o1.textContent = 'Set ' + i; from.appendChild(o1);
      var o2 = document.createElement('option'); o2.value = String(i); o2.textContent = 'Set ' + i; to.appendChild(o2);
    }
    from.value = String(st.from); to.value = String(st.to);
  }
  function renderTimeSeg() {
    var seg = $('#timeSeg'); seg.innerHTML = '';
    CFG.times.forEach(function (t) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'len-btn' + (st.time === t.v ? ' on' : '');
      b.setAttribute('aria-pressed', st.time === t.v ? 'true' : 'false');
      b.innerHTML = '<b>' + t.label + '</b><small>' + t.sub + '</small>';
      b.addEventListener('click', function () { st.time = t.v; renderTimeSeg(); refresh(); });
      seg.appendChild(b);
    });
  }
  function fillTeamSelect() {
    var sel = $('#tTeam'); sel.innerHTML = '';
    CFG.teamOptions.forEach(function (m) {
      var o = document.createElement('option'); o.value = String(m.v); o.textContent = m.label; sel.appendChild(o);
    });
    sel.value = String(st.teamCount);
  }
  function renderPreview() {
    var lv = CORE.levelById(st.levelId);
    var list = pool();
    var n = list.length;
    $('#rangeCount').innerHTML = '이 범위 <b>' + n + '</b>단어 · ' + esc(lv.name) + ' (' + esc(lv.ko) + ') Set <b>' + st.from + '~' + st.to + '</b>' +
      ' (원본 ' + lv.totalRaw + '개 중 스펠링 가능한 단일 영단어)';
    var grid = $('#prevGrid');
    grid.innerHTML = '';
    var step = Math.max(1, Math.floor(n / 12));
    for (var i = 0, c = 0; i < n && c < 12; i += step, c++) {
      var it = list[i];
      var el = document.createElement('div');
      el.className = 'prev-card';
      el.innerHTML = '<b>' + esc(it.w) + '</b><small>' + esc(it.m) + '</small><span class="st">Set ' + it.s + '</span>';
      grid.appendChild(el);
    }
    $('#rangeNote').textContent = '※ 뜻이 있는 단일 영단어만 출제돼요. 구·숙어(예: "take place"), 하이픈·기호가 있는 표제어는 스펠링에 맞지 않아 빠집니다.';
  }
  function badgeHTML(si, mi) {
    return '<span class="scope-badge ' + si.scope + '"><svg class="sb-ico ico-academy" aria-hidden="true"><use href="#icoCrown"/></svg><svg class="sb-ico ico-class" aria-hidden="true"><use href="#icoClass"/></svg><b>' + esc(si.badge) + '</b></span>' +
      ' <span class="mode-badge ' + mi.mode + '"><svg class="sb-ico ico-survival" aria-hidden="true"><use href="#icoShield"/></svg><svg class="sb-ico ico-score" aria-hidden="true"><use href="#icoStar"/></svg><b>' + esc(mi.badge) + '</b></span>';
  }
  function renderCompUI() {
    var si = scopeInfo(), mi = modeInfo();
    var sb = $('#tScopeBadge'); if (sb) { sb.className = 'scope-badge ' + si.scope; var b1 = sb.querySelector('b'); if (b1) b1.textContent = si.badge; }
    var mb = $('#tModeBadge'); if (mb) { mb.className = 'mode-badge ' + mi.mode; var b2 = mb.querySelector('b'); if (b2) b2.textContent = mi.badge; }
    var rib = $('#tRibbon'); if (rib) { rib.className = 't-ribbon' + (si.isClass ? ' class' : ''); rib.textContent = si.title; }
    var scBar = $('#tScopeBar'); if (scBar) scBar.classList.toggle('is-class', si.isClass);
    ['tScopeAcademy', 'tScopeClass'].forEach(function (id) {
      var btn = $('#' + id); if (!btn) return;
      var on = btn.dataset.scope === si.scope;
      btn.classList.toggle('on', on); btn.setAttribute('aria-checked', on ? 'true' : 'false');
    });
    ['tModeSurvival', 'tModeScore'].forEach(function (id) {
      var btn = $('#' + id); if (!btn) return;
      var on = btn.dataset.mode === mi.mode;
      btn.classList.toggle('on', on); btn.setAttribute('aria-checked', on ? 'true' : 'false');
    });
    var inp = $('#tScopeLabel');
    if (inp) {
      if (document.activeElement !== inp) inp.value = si.label;
      inp.placeholder = si.placeholder; inp.maxLength = si.max;
    }
    var cap = $('#tScopeLabelCap');
    if (cap) cap.textContent = si.isClass ? '반 이름 (비워 두면 기본: 우리 반 스펠링비)' : '행사 이름 (비워 두면 기본: 제1회 채움 스펠링비 챔피언십)';
    var rf = $('#tRoundsField'); if (rf) rf.hidden = !mi.isScore;
    var rs = $('#tRounds'); if (rs) rs.value = String(st.totalRounds);
    var mh = $('#tModeHint');
    if (mh) mh.innerHTML = mi.isScore
      ? '다득점 = 틀려도 탈락 없이 <b>' + mi.totalRounds + '라운드</b> 뒤 정답 많은 순 <b>1·2·3등</b> 시상! (오답·시간 초과는 점수 변화 없음) · 동점은 정답 속도가 빠른 친구가 앞서요!'
      : '서바이벌 = 틀리거나 시간 초과면 X 탈락 → <b>최후의 1인</b> 우승! · 타일이 회색으로 가라앉아요.';
  }
  function renderQR() {
    var url = buildBoardUrl();
    try { window.ChaeumQR.draw($('#qrCanvas'), url, { target: 248, quiet: 4, dark: '#241F45', light: '#FFFFFF' }); }
    catch (e) { console.error('QR error', e); }
    $('#urlText').textContent = url;
    $('#urlText').title = url;
    var lv = CORE.levelById(st.levelId);
    var si = scopeInfo(), mi = modeInfo();
    $('#qrWho').innerHTML = '<b>' + esc(si.badge) + ' · ' + esc(si.title) + '</b><br><small style="color:var(--ink-soft)">칠판 보드 · ' + esc(lv.name) + ' · Set ' + st.from + '~' + st.to + ' · ' + st.time + '초 · ' +
      (st.teamCount ? st.teamCount + '팀전' : '개인전') + (mi.isScore ? ' · 다득점 ' + mi.totalRounds + '라운드' : ' · 서바이벌') + '</small>';
    $('#openBoard').href = url;
    $('#openStudent').href = buildStudentUrl();
    $('#tSummary').innerHTML = badgeHTML(si, mi) + ' <b>' + esc(si.title) + '</b><br>' +
      '<b>' + esc(lv.name) + '</b> (' + esc(lv.ko) + ') · Set <b>' + st.from + '~' + st.to + '</b> · ' +
      pool().length + '단어 · <b>' + st.time + '초</b> · ' + (st.teamCount ? CORE.teamList(st.teamCount).map(function (t) { return t.name; }).join(' · ') : '개인전') +
      ' · ' + (mi.isScore ? ('다득점 ' + mi.totalRounds + '라운드') : '서바이벌');
    renderCompUI();
  }
  function refresh() {
    renderPreview();
    renderQR();
    save();
  }
  function copyUrl() {
    var url = buildBoardUrl();
    var done = function () { toast('칠판 보드 링크가 복사됐어요!'); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(done).catch(function () { fallbackCopy(url, done); });
    } else fallbackCopy(url, done);
  }
  function fallbackCopy(text, cb) {
    try {
      var ta = document.createElement('textarea'); ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); cb();
    } catch (e) { toast('복사가 안 돼요. 링크를 길게 눌러 복사해 주세요.'); }
  }

  function band(svg, Rr, mode) {
    if (!svg || !CORE.honeycomb) return;
    var h = svg.clientHeight || 40;
    var w = Math.ceil(((svg.clientWidth || window.innerWidth) + 30) * (5 * Rr) / h);
    CORE.honeycomb(svg, { R: Rr, width: w, mode: mode, gap: Rr * 0.16, color: '#F4C95D', alpha: 0.30 });
  }
  function drawBands() { band($('#hcTop'), 9.5, 'top'); band($('#hcBottom'), 7, 'bottom'); }

  function fillRoundsSelect() {
    var sel = $('#tRounds'); if (!sel) return;
    sel.innerHTML = '';
    CORE.ROUND_OPTIONS.forEach(function (n) {
      var o = document.createElement('option'); o.value = String(n); o.textContent = n + '라운드'; sel.appendChild(o);
    });
    sel.value = String(st.totalRounds);
  }

  function init() {
    load();
    fillLevelSelect();
    fillSetSelects();
    fillTeamSelect();
    fillRoundsSelect();
    renderTimeSeg();

    $('#tLevel').addEventListener('change', function () {
      st.levelId = this.value;
      st.from = 1; st.to = setCount();
      fillSetSelects(); refresh();
    });
    $('#tFrom').addEventListener('change', function () {
      st.from = +this.value;
      if (st.from > st.to) { st.to = st.from; $('#tTo').value = String(st.to); }
      refresh();
    });
    $('#tTo').addEventListener('change', function () {
      st.to = +this.value;
      if (st.to < st.from) { st.from = st.to; $('#tFrom').value = String(st.from); }
      refresh();
    });
    $('#allSetsBtn').addEventListener('click', function () {
      st.from = 1; st.to = setCount();
      fillSetSelects(); refresh();
    });
    $('#tTeam').addEventListener('change', function () { st.teamCount = +this.value; refresh(); });

    /* ---- 대회 구분 ---- */
    function pickScope(sc) {
      sc = CORE.cleanScope(sc);
      if (st.scope === sc) return;
      st.scope = sc; refresh();
      var si = scopeInfo();
      toast(si.isClass ? ('반별 대회 — ' + si.title) : ('학원 대회 — ' + si.title));
    }
    $('#tScopeAcademy').addEventListener('click', function () { pickScope('academy'); });
    $('#tScopeClass').addEventListener('click', function () { pickScope('class'); });
    var labInp = $('#tScopeLabel');
    if (labInp) {
      labInp.addEventListener('input', function () {
        st.labels[st.scope] = CORE.cleanLabel(this.value, st.scope);
        refresh();
      });
      labInp.addEventListener('blur', function () { this.value = scopeInfo().label; });
    }

    /* ---- 경기 규칙 ---- */
    function pickMode(md) {
      md = CORE.cleanMode(md);
      if (st.gameMode === md) return;
      st.gameMode = md; refresh();
      var mi = modeInfo();
      toast(mi.isScore ? ('다득점 모드 · ' + mi.totalRounds + '라운드 · 정답 많은 순!') : '서바이벌 모드 · 최후의 1인!');
    }
    $('#tModeSurvival').addEventListener('click', function () { pickMode('survival'); });
    $('#tModeScore').addEventListener('click', function () { pickMode('score'); });
    $('#tRounds').addEventListener('change', function () {
      st.totalRounds = CORE.cleanRounds(this.value); refresh();
      toast('다득점 ' + st.totalRounds + '라운드로 바꿨어요!');
    });

    $('#copyBtn').addEventListener('click', copyUrl);
    var back = $('#backLink');
    if (back) back.addEventListener('click', function (e) {
      e.preventDefault();
      if (window.history.length > 1) window.history.back();
      else location.href = '../board/';
    });

    drawBands();
    window.addEventListener('resize', function () { clearTimeout(band._t); band._t = setTimeout(drawBands, 160); });

    refresh();
    window.__teacher = { st: st, buildBoardUrl: buildBoardUrl, buildStudentUrl: buildStudentUrl, scopeInfo: scopeInfo, modeInfo: modeInfo };
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
