/* ==========================================================================
   채움 게임관 2호 · 선생님 설정 (덱 · 쌍 수 · 난이도 · 개인전/팀전 → 오프라인 QR)
   ========================================================================== */
(function () {
  'use strict';
  var CFG = window.CHAEUM_MATCH;
  var CORE = window.ChaeumMatchCore;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }
  var LS_KEY = 'chaeum_match_teacher_v1';
  var gameBase = new URL('../', location.href).href;          // /game/match/
  var boardBase = new URL('../board/', location.href).href;   // /game/match/board/

  var st = { deckId: 'idiom_e1', pairs: 8, diff: 'normal', teamCount: 0 };

  function getDeck(id) { return CORE.deckById(id); }
  function effPairs() { return Math.max(1, Math.min(st.pairs, getDeck(st.deckId).items.length)); }
  function buildUrl() {
    return gameBase + '?deck=' + encodeURIComponent(st.deckId) +
      '&pairs=' + st.pairs + '&diff=' + encodeURIComponent(st.diff) +
      '&team=' + st.teamCount;
  }
  function buildBoardUrl() {
    return boardBase + '?deck=' + encodeURIComponent(st.deckId) +
      '&pairs=' + st.pairs + '&diff=' + encodeURIComponent(st.diff) +
      '&team=' + st.teamCount;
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
      if (o.deckId && window.CHAEUM_MATCH_DATA.decks.some(function (d) { return d.id === o.deckId; })) st.deckId = o.deckId;
      if (CFG.pairs.some(function (p) { return p.v === o.pairs; })) st.pairs = o.pairs;
      if (CFG.difficulties.some(function (d) { return d.id === o.diff; })) st.diff = o.diff;
      if ([0, 2, 3, 4].indexOf(o.teamCount) >= 0) st.teamCount = o.teamCount;
    } catch (e) { }
  }

  function fillGroupSelect() {
    var sel = $('#tGroup');
    var idiomN = CORE.groupDecks('idiom').reduce(function (a, d) { return a + d.items.length; }, 0);
    var sdN = CORE.groupDecks('sd').reduce(function (a, d) { return a + d.items.length; }, 0);
    sel.innerHTML = '<option value="idiom">💬 이디엄 (' + idiomN + '장 · 15세트)</option>' +
      '<option value="sd">🔤 파닉스 SD 1~6 (' + sdN + '단어 · 37유닛)</option>';
    sel.value = getDeck(st.deckId).group;
  }
  function fillDeckSelect() {
    var group = getDeck(st.deckId).group;
    var sel = $('#tDeck');
    sel.innerHTML = '';
    CORE.groupDecks(group).forEach(function (d) {
      var o = document.createElement('option');
      o.value = d.id;
      o.textContent = d.label + ' · ' + d.items.length + '장';
      sel.appendChild(o);
    });
    sel.value = st.deckId;
  }
  function renderPairsSeg() {
    var seg = $('#pairsSeg');
    seg.innerHTML = '';
    CFG.pairs.forEach(function (p) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'len-btn' + (st.pairs === p.v ? ' on' : '');
      b.setAttribute('aria-pressed', st.pairs === p.v ? 'true' : 'false');
      b.innerHTML = '<b>' + p.label + '</b><small>' + p.sub + '</small>';
      b.addEventListener('click', function () { st.pairs = p.v; renderPairsSeg(); refresh(); });
      seg.appendChild(b);
    });
    var deck = getDeck(st.deckId);
    $('#pairsHint').textContent = deck.items.length < st.pairs
      ? '⚠️ 이 덱은 ' + deck.items.length + '장이라 최대 ' + deck.items.length + '쌍으로 자동 조정돼요. (짝 = 단어 카드 + 그림 카드)'
      : '짝 하나 = 단어 카드 1장 + 그림 카드 1장. 6쌍 = 12장 · 8쌍 = 16장 · 10쌍 = 20장';
  }
  function fillDiffSelect() {
    var sel = $('#tDiff');
    sel.innerHTML = '';
    CFG.difficulties.forEach(function (d) {
      var o = document.createElement('option');
      o.value = d.id; o.textContent = d.label;
      sel.appendChild(o);
    });
    sel.value = st.diff;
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
    var n = effPairs();
    $('#deckCount').innerHTML = '이 덱 <b>' + deck.items.length + '</b>장 (' + deck.label + ') · 이번 판 <b>' + n + '</b>쌍 + 그림 ' + n + '장 = 카드 <b>' + (n * 2) + '</b>장';
    var grid = $('#prevGrid');
    grid.innerHTML = '';
    deck.items.slice(0, 10).forEach(function (it) {
      var el = document.createElement('div');
      el.className = 'prev-card';
      el.innerHTML = '<img src="../' + it.img + '" alt="" loading="lazy">' +
        '<span class="pc-text"><b>' + esc(it.text) + '</b><small>' + esc(deck.group === 'idiom' ? it.meaning : ((it.grp || '') + ' ' + (it.ipa || '')).trim()) + '</small></span>';
      grid.appendChild(el);
    });
    if (deck.items.length > 10) {
      var more = document.createElement('div');
      more.className = 'prev-card';
      more.style.justifyContent = 'center';
      more.innerHTML = '<span class="pc-text"><b>+' + (deck.items.length - 10) + '</b><small>더 있어요</small></span>';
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
    var dd = CORE.diffById(st.diff);
    var n = effPairs();
    $('#qrWho').innerHTML = esc(deck.short) + ' · ' + n + '쌍 · ' + dd.short +
      (st.teamCount ? ' · ' + st.teamCount + '팀전' : ' · 개인전') +
      '<small id="qrWords">카드 ' + (n * 2) + '장' + (st.teamCount ? ' · ' + CFG.teams.slice(0, st.teamCount).map(function (t) { return t.name; }).join('·') : '') + '</small>';
  }
  function refresh() {
    renderPairsSeg();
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
    fillDiffSelect();
    fillTeamSelect();

    $('#tGroup').addEventListener('change', function () {
      var list = CORE.groupDecks(this.value);
      if (list.length) st.deckId = list[0].id;
      fillDeckSelect();
      refresh();
    });
    $('#tDeck').addEventListener('change', function () { st.deckId = this.value; refresh(); });
    $('#tDiff').addEventListener('change', function () { st.diff = this.value; refresh(); });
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
