/* ════════════════════════════════════════════════════════════════
   채움 랩 (Chaeum Lab) — 학생용 검색 페이지 app.js  (v2 · Level 1·2 통합 검색)
   · 큰 검색창 하나 · 검색어를 입력하면 맞는 유닛 카드만 표시
   · ../data.js 의 모든 레벨(Level 1 · 2 · 3 …) 목차 전체 keywords + 공백 무시 매칭
   · 카드 클릭 → 플레이어 모달(이전/다음은 검색 결과 안에서만 이동)
   · AI 호출 0회 — 100% 브라우저 안에서만 동작
   ════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  var DATA = window.CHAEUM_CLASS_DATA;
  if (!DATA) return;

  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }
  function badgeOf(status, yt) {
    if (yt) return { kind: 'live', text: '시청 가능' };
    if (status === 'ready') return { kind: 'ready', text: '제작 완료 · 유튜브 업로드 대기' };
    return { kind: 'making', text: '제작 중' };
  }

  /* ── 데이터 펼치기: data.js 의 모든 레벨(Level 1 · 2 · 3 …) 합치기 ── */
  var RAW_LEVELS = Array.isArray(DATA.levels) ? DATA.levels : [];
  var CHAPTERS = [];
  var UNITS = [], UNIT_BY_KEY = {};
  RAW_LEVELS.forEach(function (raw, li) {
    var levelNo = Number(raw.level) || (li + 1);
    var levelName = raw.name || ('Level ' + levelNo);
    var prefix = levelNo === 1 ? '' : 'l' + levelNo + '-';   // Level 1 은 기존 key 그대로(ch01-u01)
    (raw.chapters || []).forEach(function (ch, ci) {
      var status = ch.status === 'ready' ? 'ready' : 'making';
      var hue = ci % 8;
      var units = (ch.units || []).map(function (u) {
        var yt = String(u.yt || '').trim();
        var kw = Array.isArray(u.keywords) ? u.keywords.join(' ') : String(u.keywords || '');
        return {
          key: prefix + 'ch' + pad2(ch.no) + '-u' + pad2(u.no),
          no: u.no, title: u.title, hint: u.hint || '', yt: yt, keywords: kw,
          chKeywords: Array.isArray(ch.keywords) ? ch.keywords.join(' ') : String(ch.keywords || ''),
          chNo: ch.no, chTitle: ch.title, chStatus: status, hue: hue,
          level: levelNo, levelName: levelName,
          badge: badgeOf(status, yt)
        };
      });
      if (!units.length) return;
      CHAPTERS.push({ key: levelNo + '-' + ch.no, level: levelNo, levelName: levelName, no: ch.no, title: ch.title, units: units });
      units.forEach(function (u) {
        u.index = UNITS.length;
        UNITS.push(u);
        UNIT_BY_KEY[u.key] = u;
      });
    });
  });
  if (!UNITS.length) return;
  function chapLabel(u) { return (u.level !== 1 ? u.levelName + ' · ' : '') + u.chTitle; }

  /* ── DOM ──────────────────────────────────────────────────── */
  function $(id) { return document.getElementById(id); }
  var listEl = $('list'), qEl = $('q'), qClear = $('qClear');
  var resultNote = $('resultNote'), emptyEl = $('empty'), emptyReset = $('emptyReset');
  var modal = $('modal'), mScreen = $('mScreen'), mChap = $('mChap'), mBadge = $('mBadge');
  var mTitle = $('mTitle'), mHint = $('mHint'), mClose = $('mClose'), mPrev = $('mPrev'), mNext = $('mNext');

  var query = '';
  var results = [];
  var currentKey = null;
  var currentIndex = -1;
  var lastFocus = null;

  /* ── 검색 매칭 (채움 랩 공통 규칙) ──────────────────────────
     · keywords(목차 전체 키워드) 포함 · 대소문자 무시
     · 공백 무시 매칭: '종속 접속사' ↔ '종속접속사', 'to 부정사' ↔ 'to부정사'
     · 영문+한글 붙여쓰기: 'if접속사' → 'if' + '접속사' 낱개로도 확인
     · 영문·숫자 토큰은 단어 경계에서만 매칭 ('an' → 'can' 오탐 방지)   */
  var ASCII_TOKEN = /^[a-z0-9]+$/;
  var RE_CACHE = {};
  function escRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
  function compact(s) { return String(s == null ? '' : s).toLowerCase().replace(/[\s·,./+→():\-]+/g, ''); }
  function asciiBoundaryHit(hay, token) {
    var re = RE_CACHE[token];
    if (!re) {
      re = RE_CACHE[token] = new RegExp('(^|[^a-z0-9])' + escRe(token) + '($|[^a-z0-9])');
    }
    return re.test(hay);
  }
  function tokenHit(hay, hayC, token, allowCompact) {
    if (!token) return true;
    if (ASCII_TOKEN.test(token)) return asciiBoundaryHit(hay, token);
    if (hay.indexOf(token) !== -1) return true;
    if (allowCompact) {
      var ct = compact(token);
      if (ct && hayC.indexOf(ct) !== -1) return true;
    }
    var parts = token.match(/[a-z0-9]+|[^a-z0-9]+/g) || [];
    var pieces = parts.filter(function (p) { return /[a-z0-9가-힣]/.test(p); });
    if (pieces.length > 1) {
      return pieces.every(function (p) { return tokenHit(hay, hayC, p, false); });
    }
    return false;
  }
  function haystack(u) {
    return [
      u.title, u.hint, u.keywords, u.chTitle, u.chKeywords,
      'chapter ' + pad2(u.chNo), 'ch.' + pad2(u.chNo), 'ch' + pad2(u.chNo),
      'unit ' + pad2(u.no), 'unit' + pad2(u.no), 'u' + pad2(u.no), u.key
    ].join(' ').toLowerCase();
  }
  function buildMatcher(q) {
    var s = String(q == null ? '' : q).toLowerCase().trim();
    if (!s) return null;
    var tokens = s.split(/\s+/).filter(Boolean);
    var compactQ = tokens.length > 1 ? compact(s) : '';
    return function (u) {
      if (!u._hay) { u._hay = haystack(u); u._hayC = compact(u._hay); }
      if (compactQ && u._hayC.indexOf(compactQ) !== -1) return true;
      var allowCompact = tokens.length > 1;
      return tokens.every(function (t) { return tokenHit(u._hay, u._hayC, t, allowCompact); });
    };
  }
  function searchKeys(q) {
    var m = buildMatcher(q);
    return UNITS.filter(function (u) { return !m || m(u); }).map(function (u) { return u.key; });
  }

  /* ── 유닛 카드 ─────────────────────────────────────────────── */
  function cardHTML(u) {
    var kind = u.badge.kind;
    var glyph;
    if (kind === 'making') {
      glyph = '<span class="thumb-play soon" aria-hidden="true"><svg viewBox="0 0 168 120"><use href="#ic-cloud"></use></svg></span>';
    } else {
      glyph = '<span class="thumb-play" aria-hidden="true"><svg viewBox="0 0 24 24"><use href="#ic-play"></use></svg></span>';
    }
    return '<article class="card hue-' + u.hue + '" data-key="' + u.key + '">' +
      '<button class="card-open" type="button" data-open="' + u.key + '" aria-label="' + esc(chapLabel(u)) + ' · UNIT ' + pad2(u.no) + ' ' + esc(u.title) + ' 열기">' +
        '<span class="thumb">' +
          '<span class="thumb-no">UNIT ' + pad2(u.no) + '</span>' +
          glyph +
          '<span class="thumb-badge ' + kind + '">' + esc(u.badge.text) + '</span>' +
        '</span>' +
        '<span class="card-body">' +
          '<strong class="card-title">' + esc(u.title) + '</strong>' +
          '<span class="card-hint">' + esc(u.hint) + '</span>' +
        '</span>' +
      '</button>' +
    '</article>';
  }

  /* ── 검색 결과 그리기 ─────────────────────────────────────── */
  function render() {
    var matcher = buildMatcher(query);
    if (!matcher) {
      results = [];
      listEl.hidden = true;
      listEl.innerHTML = '';
      resultNote.hidden = true;
      emptyEl.hidden = true;
      return;
    }
    results = UNITS.filter(function (u) { return matcher(u); });
    resultNote.hidden = false;
    resultNote.innerHTML = '‘<b>' + esc(query.trim()) + '</b>’ 검색 결과 · 유닛 <b>' + results.length + '</b>개';
    if (!results.length) {
      listEl.hidden = true;
      listEl.innerHTML = '';
      emptyEl.hidden = false;
      return;
    }
    emptyEl.hidden = true;
    var byCh = {};
    results.forEach(function (u) {
      var k = u.level + '-' + u.chNo;
      if (!byCh[k]) byCh[k] = [];
      byCh[k].push(u);
    });
    var html = '';
    CHAPTERS.forEach(function (ch) {
      var units = byCh[ch.key];
      if (!units) return;
      var label = (ch.level !== 1 ? ch.levelName + ' · ' : '') + ch.title;
      html += '<section class="chapter" data-ch="' + ch.no + '" data-level="' + ch.level + '">' +
        '<header class="ch-head">' +
          '<div class="ch-title"><h3><span class="ch-bar" aria-hidden="true"></span>' + esc(label) + '</h3></div>' +
        '</header>' +
        '<div class="grid">' + units.map(cardHTML).join('') + '</div>' +
      '</section>';
    });
    listEl.innerHTML = html;
    listEl.hidden = false;
  }

  /* ── 플레이어 모달 ─────────────────────────────────────────── */
  function fillModal(u) {
    mChap.textContent = chapLabel(u);
    mTitle.textContent = 'UNIT ' + pad2(u.no) + ' · ' + u.title;
    mHint.textContent = u.hint;
    mBadge.className = 'm-badge ' + u.badge.kind;
    mBadge.textContent = u.badge.text;
    mPrev.disabled = currentIndex <= 0;
    mNext.disabled = currentIndex < 0 || currentIndex >= results.length - 1;

    if (u.yt) {
      mScreen.className = 'm-screen';
      mScreen.innerHTML = '<iframe src="https://www.youtube-nocookie.com/embed/' + encodeURIComponent(u.yt) +
        '?rel=0&modestbranding=1&playsinline=1&iv_load_policy=3"' +
        ' title="' + esc(u.chTitle) + ' · UNIT ' + pad2(u.no) + ' ' + esc(u.title) + '"' +
        ' allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"' +
        ' referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe>';
    } else {
      mScreen.className = 'm-screen is-placeholder';
      mScreen.innerHTML = '<div class="ph">' +
        '<svg class="cloud ph-cloud" viewBox="0 0 168 120" aria-hidden="true"><use href="#ic-cloud"></use></svg>' +
        '<div class="ph-copy">' +
          '<p class="ph-msg">영상 업로드 준비 중이에요! <span class="nowrap">곧 올라와요 ☁️</span></p>' +
          '<p class="ph-sub">UNIT ' + pad2(u.no) + ' · ' + esc(u.title) + '</p>' +
        '</div>' +
      '</div>';
    }
  }

  function openUnit(key) {
    var u = UNIT_BY_KEY[key];
    if (!u) return;
    if (currentKey === null) lastFocus = document.activeElement;
    currentKey = key;
    currentIndex = results.indexOf(u);
    modal.hidden = false;
    document.body.classList.add('modal-open');
    fillModal(u);
    try { history.replaceState(null, '', '#' + key); } catch (e) {}
    try { mClose.focus({ preventScroll: true }); } catch (e) { mClose.focus(); }
  }

  function closeModal() {
    if (currentKey === null) return;
    mScreen.innerHTML = '';
    modal.hidden = true;
    document.body.classList.remove('modal-open');
    currentKey = null;
    currentIndex = -1;
    try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {}
    if (lastFocus && lastFocus.focus) {
      try { lastFocus.focus({ preventScroll: true }); } catch (e) {}
    }
    lastFocus = null;
  }

  function stepUnit(dir) {
    if (currentKey === null || currentIndex < 0) return;
    var n = results[currentIndex + dir];
    if (n) openUnit(n.key);
  }

  function isTyping(el) {
    if (!el) return false;
    var tag = (el.tagName || '').toLowerCase();
    return tag === 'input' || tag === 'textarea' || el.isContentEditable;
  }
  function trapFocus(e) {
    var card = modal.querySelector('.modal-card');
    if (!card) return;
    var f = card.querySelectorAll('button:not([disabled]), input:not([disabled]), [href], iframe, [tabindex]:not([tabindex="-1"])');
    if (!f.length) return;
    var first = f[0], last = f[f.length - 1];
    if (!card.contains(document.activeElement)) { e.preventDefault(); first.focus(); return; }
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }

  /* ── 이벤트 ───────────────────────────────────────────────── */
  qEl.addEventListener('input', function () {
    query = qEl.value;
    qClear.hidden = !query;
    render();
  });
  qEl.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && qEl.value) { e.preventDefault(); clearSearch(); }
  });
  function clearSearch() {
    qEl.value = ''; query = ''; qClear.hidden = true; render(); qEl.focus();
  }
  qClear.addEventListener('click', clearSearch);

  emptyReset.addEventListener('click', function () {
    qEl.value = ''; query = ''; qClear.hidden = true; render();
    try { qEl.focus(); } catch (err) {}
  });

  listEl.addEventListener('click', function (e) {
    var btn = e.target.closest ? e.target.closest('[data-open]') : null;
    if (btn) openUnit(btn.getAttribute('data-open'));
  });

  mClose.addEventListener('click', closeModal);
  modal.addEventListener('click', function (e) {
    var t = e.target;
    if (t && t.getAttribute && t.getAttribute('data-close') !== null) closeModal();
  });
  mPrev.addEventListener('click', function () { stepUnit(-1); });
  mNext.addEventListener('click', function () { stepUnit(1); });

  document.addEventListener('keydown', function (e) {
    if (currentKey !== null) {
      if (e.key === 'Escape') { e.preventDefault(); closeModal(); return; }
      if (e.key === 'Tab') { trapFocus(e); return; }
      if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && !isTyping(document.activeElement)) {
        e.preventDefault();
        stepUnit(e.key === 'ArrowLeft' ? -1 : 1);
      }
    }
  });

  /* ── 시작 ─────────────────────────────────────────────────── */
  render();
  var h = String(location.hash || '').replace(/^#/, '');
  if (h && UNIT_BY_KEY[h]) openUnit(h);

  // 검증용 (읽기/열기만)
  window.ChaeumStudent = {
    units: UNITS,
    byKey: UNIT_BY_KEY,
    search: searchKeys,
    open: openUnit,
    close: closeModal
  };
})();
