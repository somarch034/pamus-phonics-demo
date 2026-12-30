/* ==========================================================================
   채움 게임관 · 스피드 단어 만들기 — 선생님 설정
   (교재·덱 · 라운드 수 · 제한 시간 · 개인전/팀전 → 오프라인 QR)
   ========================================================================== */
(function () {
  'use strict';
  var CFG = window.CHAEUM_SPEED;
  var CORE = window.ChaeumSpeedCore;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }
  var LS_KEY = 'chaeum_speed_teacher_v1';
  var gameBase = new URL('../', location.href).href;          // /game/speed/
  var boardBase = new URL('../board/', location.href).href;   // /game/speed/board/

  var st = { deckId: 'sd1_u1', rounds: 10, time: 15, teamCount: 0 };

  function getDeck(id) { return CORE.deckById(id); }
  function buildUrl() {
    return gameBase + '?deck=' + encodeURIComponent(st.deckId) +
      '&rounds=' + st.rounds + '&time=' + st.time + '&team=' + st.teamCount;
  }
  function buildBoardUrl() {
    return boardBase + '?deck=' + encodeURIComponent(st.deckId) +
      '&rounds=' + st.rounds + '&time=' + st.time + '&team=' + st.teamCount;
  }

  var toastTimer = null;
  function toast(msg) {
    var t = $('#tToast');
    t.textContent = msg; t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.hidden = true; }, 1700);
  }

  function save() { try { localStorage.setItem(LS_KEY, JSON.stringify(st)); } catch (e) { } }
  function load() {
    try {
      var o = JSON.parse(localStorage.getItem(LS_KEY) || '{}') || {};
      if (o.deckId && window.CHAEUM_SPEED_DATA.decks.some(function (d) { return d.id === o.deckId; })) st.deckId = o.deckId;
      if (CFG.rounds.some(function (r) { return r.v === o.rounds; })) st.rounds = o.rounds;
      if (CFG.times.some(function (t) { return t.v === o.time; })) st.time = o.time;
      if ([0, 2, 3, 4].indexOf(o.teamCount) >= 0) st.teamCount = o.teamCount;
    } catch (e) { }
  }

  function fillGroupSelect() {
    var sel = $('#tGroup');
    sel.innerHTML = '';
    CORE.groups().forEach(function (g) {
      var o = document.createElement('option');
      o.value = g.id; o.textContent = g.label + ' (' + g.count + '단어 · ' + g.decks + g.unitWord + ')';
      sel.appendChild(o);
    });
    sel.value = getDeck(st.deckId).group;
  }
  function fillDeckSelect() {
    var group = getDeck(st.deckId).group;
    var sel = $('#tDeck');
    sel.innerHTML = '';
    CORE.groupDecks(group).forEach(function (d) {
      var o = document.createElement('option');
      o.value = d.id;
      o.textContent = d.label + (d.sub && d.sub !== d.book ? ' · ' + d.sub : '') + ' · ' + d.items.length + '단어';
      sel.appendChild(o);
    });
    sel.value = st.deckId;
  }
  function renderSeg(el, opts, cur, onPick) {
    el.innerHTML = '';
    opts.forEach(function (o) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'len-btn' + (cur === o.v ? ' on' : '');
      b.setAttribute('aria-pressed', cur === o.v ? 'true' : 'false');
      b.innerHTML = '<b>' + esc(o.label) + '</b><small>' + esc(o.sub) + '</small>';
      b.addEventListener('click', function () { onPick(o.v); });
      el.appendChild(b);
    });
  }
  function fillTeamSelect() {
    var sel = $('#tTeam');
    sel.innerHTML = '';
    CFG.teamModes.forEach(function (m) {
      var o = document.createElement('option');
      o.value = String(m.v); o.textContent = m.label;
      sel.appendChild(o);
    });
    sel.value = String(st.teamCount);
  }
  function renderPreview() {
    var deck = getDeck(st.deckId);
    $('#deckCount').innerHTML = '이 덱 <b>' + deck.items.length + '</b>단어 (' + esc(deck.label) + ')' +
      (deck.items.length < st.rounds ? ' · ⚠️ 단어가 라운드 수보다 적어 일부는 다시 나와요' : '');
    var grid = $('#prevGrid');
    grid.innerHTML = '';
    deck.items.slice(0, 12).forEach(function (it) {
      var sub = it.m || [it.grp, it.ipa].filter(Boolean).join(' ');
      var el = document.createElement('div');
      el.className = 'prev-card';
      el.innerHTML = '<span class="pc-text"><b>' + esc(it.w) + '</b><small>' + esc(sub || '&nbsp;') + '</small></span>';
      grid.appendChild(el);
    });
    if (deck.items.length > 12) {
      var more = document.createElement('div');
      more.className = 'prev-card';
      more.style.justifyContent = 'center';
      more.innerHTML = '<span class="pc-text"><b>+' + (deck.items.length - 12) + '</b><small>더 있어요</small></span>';
      grid.appendChild(more);
    }
  }
  function renderQR() {
    var url = buildUrl();
    var link = $('#boardLink');
    if (link) link.href = buildBoardUrl();
    try { window.ChaeumQR.draw($('#qrCanvas'), url, { target: 248, quiet: 4, dark: '#4A2E1B', light: '#FFFBF0' }); }
    catch (e) { console.error('QR error', e); }
    $('#urlText').textContent = url;
    $('#urlText').title = url;
    var deck = getDeck(st.deckId);
    var teamTxt = st.teamCount ? (st.teamCount + '팀전 · ' + CFG.teams.slice(0, st.teamCount).map(function (t) { return t.name; }).join('·')) : '개인전';
    $('#qrWho').innerHTML = esc(deck.short) + ' · ' + st.rounds + '문제 · ' + st.time + '초' +
      '<small id="qrWords">' + esc(teamTxt) + '</small>';
  }
  function refresh() {
    renderSeg($('#roundsSeg'), CFG.rounds, st.rounds, function (v) { st.rounds = v; refresh(); });
    renderSeg($('#timeSeg'), CFG.times, st.time, function (v) { st.time = v; refresh(); });
    renderPreview();
    renderQR();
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
    fillGroupSelect();
    fillDeckSelect();
    fillTeamSelect();

    $('#tGroup').addEventListener('change', function () {
      var list = CORE.groupDecks(this.value);
      if (list.length) st.deckId = list[0].id;
      fillDeckSelect();
      refresh();
    });
    $('#tDeck').addEventListener('change', function () { st.deckId = this.value; refresh(); });
    $('#tTeam').addEventListener('change', function () { st.teamCount = +this.value; refresh(); });
    $('#copyBtn').addEventListener('click', copyUrl);
    var back = $('#backLink');
    if (back) back.addEventListener('click', function (e) {
      e.preventDefault();
      if (window.history.length > 1) window.history.back();
      else location.href = '../';
    });
    $('#startBtn').addEventListener('click', function () { location.href = buildUrl(); });
    $('#openLink').addEventListener('click', function (e) { e.preventDefault(); location.href = buildUrl(); });

    refresh();
    window.__teacher = { st: st, buildUrl: buildUrl, buildBoardUrl: buildBoardUrl };
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
