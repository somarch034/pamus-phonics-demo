/* ════════════════════════════════════════════════════════════════
   채움 랩 (Chaeum Lab) — 학생용 검색 페이지 app.js  (v7 · 큰 탭 Grammar | English Holic + Grammar 레벨 알약 범위 검색)
   · 검색 카드 맨 위 큰 2탭 토글 — Grammar(Level 1 · 2 · 3) | English Holic(영어홀릭)
   · Grammar 선택 시 Level 1 · Level 2 · Level 3 알약 3개(기본 Level 1), English Holic 선택 시 알약 숨김
   · 검색은 고른 카테고리·레벨 안에서만 100% 범위 한정 검색(다른 레벨·트랙 결과 0)
   · 큰 검색창 하나 · 검색어를 입력하면 고른 레벨의 맞는 유닛 카드만 표시
   · ../data.js 의 모든 레벨(Level 1 · 2 · 3 …) + English Holic(Basic Structure · Bridge Writing Starter) 목차 전체 keywords + 공백 무시 매칭
   · 카드 클릭 → 플레이어 모달(이전/다음은 검색 결과 안에서만 이동)
   · 10분 미사용 자동 잠금(600,000ms) — 아래 잠금 블록은 v4 그대로 유지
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
    if (status === 'prep') return { kind: 'prep', text: '준비 중' };
    if (status === 'ready') return { kind: 'ready', text: '제작 완료 · 유튜브 업로드 대기' };
    return { kind: 'making', text: '제작 중' };
  }

  /* ── 데이터 펼치기: data.js 의 모든 레벨(Level 1 · 2 · 3 …) + English Holic 합치기 ── */
  var RAW_LEVELS = Array.isArray(DATA.levels) ? DATA.levels : [];
  var RAW_HOLIC = Array.isArray(DATA.holic) ? DATA.holic : [];
  var CHAPTERS = [];
  var UNITS = [], UNIT_BY_KEY = {};

  function addGroup(raw, levelNo, track, theme, prefix, hueFixed) {
    var levelName = raw.name || ('Level ' + levelNo);
    (raw.chapters || []).forEach(function (ch, ci) {
      var status = ch.status === 'ready' ? 'ready' : (ch.status === 'prep' ? 'prep' : 'making');
      var hue = typeof hueFixed === 'number' ? hueFixed : (ci % 8);
      var units = (ch.units || []).map(function (u) {
        var yt = String(u.yt || '').trim();
        var kw = Array.isArray(u.keywords) ? u.keywords.join(' ') : String(u.keywords || '');
        var label = u.label || ('UNIT ' + pad2(u.no));
        var chLabel = track === 'holic' ? ch.title : ((levelNo !== 1 ? levelName + ' · ' : '') + ch.title);
        var key = track === 'holic' ? (prefix + '-u' + pad2(u.no)) : (prefix + 'ch' + pad2(ch.no) + '-u' + pad2(u.no));
        return {
          key: key,
          no: u.no, label: label, title: u.title, hint: u.hint || '', yt: yt, keywords: kw,
          chKeywords: Array.isArray(ch.keywords) ? ch.keywords.join(' ') : String(ch.keywords || ''),
          chNo: ch.no, chTitle: ch.title, chLabel: chLabel, chSeries: raw.series || levelName,
          chStatus: status, hue: hue, theme: theme || '', track: track,
          level: levelNo, levelName: levelName,
          badge: badgeOf(status, yt)
        };
      });
      if (!units.length) return;
      CHAPTERS.push({
        key: levelNo + '-' + ch.no, level: levelNo, levelName: levelName, no: ch.no, title: ch.title,
        label: track === 'holic' ? ch.title : ((levelNo !== 1 ? levelName + ' · ' : '') + ch.title),
        theme: theme || '', track: track, units: units
      });
      units.forEach(function (u) {
        u.index = UNITS.length;
        UNITS.push(u);
        UNIT_BY_KEY[u.key] = u;
      });
    });
  }
  RAW_LEVELS.forEach(function (raw, li) {
    var levelNo = Number(raw.level) || (li + 1);
    var prefix = levelNo === 1 ? '' : 'l' + levelNo + '-';   // Level 1 은 기존 key 그대로(ch01-u01)
    addGroup(raw, levelNo, 'grammar', '', prefix);
  });
  RAW_HOLIC.forEach(function (raw, hi) {
    var levelNo = 101 + hi;
    var theme = raw.theme === 'teal' ? 'teal' : 'rose';
    var prefix = String(raw.key || ('holic-h' + hi));   // key: holic-bs-u01 (teacher 와 동일)
    addGroup(raw, levelNo, 'holic', theme, prefix, theme === 'teal' ? 6 : 4);
  });
  if (!UNITS.length) return;
  function chapLabel(u) { return u.chLabel || ((u.level !== 1 ? u.levelName + ' · ' : '') + u.chTitle); }

  /* ── DOM ──────────────────────────────────────────────────── */
  function $(id) { return document.getElementById(id); }
  var listEl = $('list'), qEl = $('q'), qClear = $('qClear');
  var resultNote = $('resultNote'), emptyEl = $('empty'), emptyReset = $('emptyReset');
  var guideEl = $('guide'), emptyT = $('emptyT'), emptyS = $('emptyS');
  var levelPills = Array.prototype.slice.call(document.querySelectorAll('#levelPills .lvl-pill'));
  var catTabs = Array.prototype.slice.call(document.querySelectorAll('#catSwitch .cat-tab'));
  var levelPillsWrap = $('levelPills');
  var modal = $('modal'), mScreen = $('mScreen'), mChap = $('mChap'), mBadge = $('mBadge');
  var mTitle = $('mTitle'), mHint = $('mHint'), mClose = $('mClose'), mPrev = $('mPrev'), mNext = $('mNext');

  var query = '';
  var results = [];
  var currentKey = null;
  var currentIndex = -1;
  var lastFocus = null;

  /* ── 카테고리·레벨 필터 (v7) ─────────────────────────────────
     · 큰 탭: Grammar(기본) | English Holic
     · Grammar 안: Level 1(기본) · Level 2 · Level 3 알약 3개만, '전체' 없음
     · English Holic 안: 알약 숨기고 Basic Structure + Bridge Writing Starter 전체
     · 검색은 고른 카테고리·레벨 안에서만 100% 한정 (다른 레벨·트랙 누수 0) */
  var FILTERS = {
    '1': { label: 'Level 1', placeholder: 'Level 1 문법을 검색해 보세요', guide: 'Level 1에서 찾을 문법을 입력해 보세요.' },
    '2': { label: 'Level 2', placeholder: 'Level 2 문법을 검색해 보세요', guide: 'Level 2에서 찾을 문법을 입력해 보세요.' },
    '3': { label: 'Level 3', placeholder: 'Level 3은 준비 중이에요', guide: 'Level 3는 아직 준비 중이에요. 곧 올라와요 ☁️' },
    'holic': { label: 'English Holic', placeholder: 'English Holic 문법·영작 검색', guide: 'English Holic에서 찾을 문법 · 영작을 입력해 보세요.' }
  };
  var currentFilter = '1';   // '1' | '2' | '3' | 'holic'
  var curTrack = 'grammar';  // 'grammar' | 'holic'
  var curLevel = '1';        // Grammar 안에서 기억하는 레벨 '1' | '2' | '3'
  function inFilter(u, f) {
    if (f === 'holic') return u.track === 'holic';
    return u.track === 'grammar' && u.level === Number(f);
  }
  function scopedUnits(f) {
    return UNITS.filter(function (u) { return inFilter(u, f || currentFilter); });
  }

  /* ── 10분 미사용 자동 잠금 (student 전용) ─────────────────────
     · 포인터·키·터치·스크롤·입력·클릭·유튜브 재생 클릭을 '활동'으로 보고
       마지막 활동이 10분(600,000ms)을 넘기면 검색 UI·목록·플레이어를 모두 지우고
       잠금 화면을 띄운다. 다시 보려면 학원 벽의 QR을 다시 찍어야 한다.
     · 탭을 벗어났다가 돌아오거나 새로고침했을 때도 경과 시간을 검사한다. */
  var IDLE_MS = 10 * 60 * 1000;                 // 600,000 ms
  var ACTIVE_KEY = 'chaeum_student_active_at';  // 세션(탭) 안에서만 유지
  var locked = false;
  var lastActive = Date.now();
  var idleTimer = 0;
  var activeSaveAt = 0;
  var lockScreen = $('lockScreen'), lockClose = $('lockClose'), lockCloseTip = $('lockCloseTip');

  try {
    var storedActive = Number(sessionStorage.getItem(ACTIVE_KEY) || 0);
    if (storedActive > 0 && storedActive <= Date.now()) lastActive = storedActive;
  } catch (e) {}

  function saveActive(force) {
    var now = Date.now();
    if (!force && now - activeSaveAt < 1000) return;
    activeSaveAt = now;
    try { sessionStorage.setItem(ACTIVE_KEY, String(lastActive)); } catch (e) {}
  }
  function clearActive() {
    try { sessionStorage.removeItem(ACTIVE_KEY); } catch (e) {}
  }
  function stripHash() {
    try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {}
  }
  function scheduleIdle() {
    clearTimeout(idleTimer);
    if (locked) return;
    var remain = IDLE_MS - (Date.now() - lastActive);
    if (remain <= 0) { lock(); return; }
    idleTimer = setTimeout(function () {
      if (locked) return;
      if (Date.now() - lastActive >= IDLE_MS) lock();
      else scheduleIdle();
    }, remain);
  }
  function markActive() {
    if (locked) return;
    lastActive = Date.now();
    saveActive(false);
    scheduleIdle();
  }
  function checkIdle() {
    if (locked) return;
    if (Date.now() - lastActive >= IDLE_MS) lock();
    else scheduleIdle();
  }
  function lock() {
    if (locked) return;
    locked = true;
    clearTimeout(idleTimer);
    // 열린 플레이어(유튜브 iframe 포함) 완전히 제거 → 재생 즉시 정지
    mScreen.innerHTML = '';
    modal.hidden = true;
    document.body.classList.remove('modal-open');
    currentKey = null;
    currentIndex = -1;
    lastFocus = null;
    // 검색어·결과 목록·빈 상태 모두 지우기
    qEl.value = '';
    query = '';
    qClear.hidden = true;
    results = [];
    listEl.innerHTML = '';
    listEl.hidden = true;
    resultNote.hidden = true;
    resultNote.innerHTML = '';
    emptyEl.hidden = true;
    // 주소에 남은 유닛 해시(#ch01-u01) 제거 → 새로고침·뒤로가기로도 영상이 다시 열리지 않음
    stripHash();
    // 잠금 상태에서 시간 기록을 지워, QR을 다시 찍어 새로 열면 바로 풀리게 함
    clearActive();
    document.body.classList.add('is-locked');
    lockScreen.hidden = false;
    lockCloseTip.hidden = true;
    try { lockClose.focus({ preventScroll: true }); } catch (e) {}
  }
  lockClose.addEventListener('click', function () {
    try { window.close(); } catch (e) {}
    setTimeout(function () { if (!document.hidden) lockCloseTip.hidden = false; }, 80);
  });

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
      u.title, u.label, u.hint, u.keywords, u.chTitle, u.chLabel, u.chSeries, u.chKeywords,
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
  function searchKeys(q, f) {
    var m = buildMatcher(q);
    return scopedUnits(f).filter(function (u) { return !m || m(u); }).map(function (u) { return u.key; });
  }

  /* ── 유닛 카드 ─────────────────────────────────────────────── */
  function cardHTML(u) {
    var kind = u.badge.kind;
    var glyph;
    if (kind === 'making' || kind === 'prep') {
      glyph = '<span class="thumb-play soon" aria-hidden="true"><svg viewBox="0 0 168 120"><use href="#ic-cloud"></use></svg></span>';
    } else {
      glyph = '<span class="thumb-play" aria-hidden="true"><svg viewBox="0 0 24 24"><use href="#ic-play"></use></svg></span>';
    }
    var lab = u.label || ('UNIT ' + pad2(u.no));
    return '<article class="card hue-' + u.hue + '" data-key="' + u.key + '">' +
      '<button class="card-open" type="button" data-open="' + u.key + '" aria-label="' + esc(chapLabel(u)) + ' · ' + esc(lab) + ' ' + esc(u.title) + ' 열기">' +
        '<span class="thumb">' +
          '<span class="thumb-no">' + esc(lab) + '</span>' +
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
    var f = FILTERS[currentFilter] || FILTERS['1'];
    var matcher = buildMatcher(query);
    if (!matcher) {
      results = [];
      listEl.hidden = true;
      listEl.innerHTML = '';
      resultNote.hidden = true;
      resultNote.innerHTML = '';
      emptyEl.hidden = true;
      return;
    }
    var q = query.trim();
    results = scopedUnits(currentFilter).filter(function (u) { return matcher(u); });
    var pending = 0;
    results.forEach(function (u) { if (!u.yt) pending++; });
    resultNote.hidden = false;
    resultNote.innerHTML = '<span class="rn-scope">' + esc(f.label) + '</span> · ‘<b>' + esc(q) + '</b>’ 검색 결과 · 유닛 <b>' + results.length + '</b>개' +
      (pending ? ' <span class="rn-pending">· 준비 중 <b>' + pending + '</b>개</span>' : '');
    if (!results.length) {
      listEl.hidden = true;
      listEl.innerHTML = '';
      emptyEl.hidden = false;
      if (currentFilter === '3') {
        emptyT.textContent = 'Level 3는 준비 중이에요';
        emptyS.textContent = 'Level 3 영상은 아직 준비 중이에요. 다른 레벨을 골라 보세요.';
      } else {
        emptyT.textContent = '검색 결과가 없어요';
        emptyS.textContent = f.label + '에 ‘' + q + '’와 맞는 유닛이 없어요. 다른 키워드로 다시 검색해 보세요.';
      }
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
      var label = ch.label || ((ch.level !== 1 ? ch.levelName + ' · ' : '') + ch.title);
      html += '<section class="chapter' + (ch.theme ? ' theme-' + ch.theme : '') + '" data-ch="' + ch.no + '" data-level="' + ch.level + '">' +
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
    var lab = u.label || ('UNIT ' + pad2(u.no));
    mChap.textContent = chapLabel(u);
    mTitle.textContent = lab + ' · ' + u.title;
    mHint.textContent = u.hint;
    mBadge.className = 'm-badge ' + u.badge.kind + (u.theme ? ' ' + u.theme : '');
    mBadge.textContent = u.badge.text;
    mPrev.disabled = currentIndex <= 0;
    mNext.disabled = currentIndex < 0 || currentIndex >= results.length - 1;

    if (u.yt) {
      mScreen.className = 'm-screen';
      mScreen.innerHTML = '<iframe src="https://www.youtube-nocookie.com/embed/' + encodeURIComponent(u.yt) +
        '?rel=0&modestbranding=1&playsinline=1&iv_load_policy=3&enablejsapi=1"' +
        ' title="' + esc(u.chTitle) + ' · ' + esc(lab) + ' ' + esc(u.title) + '"' +
        ' allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"' +
        ' referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe>';
      var ytFrame = mScreen.querySelector('iframe');
      if (ytFrame) hookYouTube(ytFrame);
    } else {
      mScreen.className = 'm-screen is-placeholder' + (u.theme ? ' is-' + u.theme : '');
      mScreen.innerHTML = '<div class="ph">' +
        '<svg class="cloud ph-cloud" viewBox="0 0 168 120" aria-hidden="true"><use href="#ic-cloud"></use></svg>' +
        '<div class="ph-copy">' +
          '<p class="ph-msg">영상 업로드 준비 중이에요! <span class="nowrap">곧 올라와요 ☁️</span></p>' +
          '<p class="ph-sub">' + esc(lab) + ' · ' + esc(u.title) + '</p>' +
        '</div>' +
      '</div>';
    }
  }

  function openUnit(key) {
    if (locked) return;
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

  function applyFilter() {
    var f = currentFilter;
    var meta = FILTERS[f];
    catTabs.forEach(function (b) {
      var on = b.getAttribute('data-track') === curTrack;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
      b.tabIndex = on ? 0 : -1;
    });
    levelPillsWrap.hidden = curTrack !== 'grammar';
    levelPills.forEach(function (b) {
      var on = b.getAttribute('data-filter') === curLevel;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    document.body.setAttribute('data-level', f);
    document.body.setAttribute('data-track', curTrack);
    if (guideEl) guideEl.textContent = meta.guide;
    qEl.placeholder = meta.placeholder;
    render();
  }
  function setFilter(f) {
    if (!FILTERS[f]) return;
    if (f === 'holic') {
      curTrack = 'holic';
    } else {
      curTrack = 'grammar';
      curLevel = f;
    }
    currentFilter = f;
    applyFilter();
  }
  function setTrack(track) {
    if (track !== 'grammar' && track !== 'holic') return;
    if (track === curTrack) return;
    curTrack = track;
    currentFilter = track === 'holic' ? 'holic' : curLevel;   // Grammar 로 돌아오면 기억해 둔 레벨 그대로
    applyFilter();
  }
  levelPills.forEach(function (b) {
    b.addEventListener('click', function () { setFilter(b.getAttribute('data-filter')); });
  });
  catTabs.forEach(function (b, i) {
    b.addEventListener('click', function () { setTrack(b.getAttribute('data-track')); });
    b.addEventListener('keydown', function (e) {
      var k = e.key;
      if (k !== 'ArrowLeft' && k !== 'ArrowRight' && k !== 'Home' && k !== 'End') return;
      e.preventDefault();
      var n = k === 'Home' ? 0 : (k === 'End' ? catTabs.length - 1 : (i + (k === 'ArrowRight' ? 1 : -1) + catTabs.length) % catTabs.length);
      var target = catTabs[n];
      try { target.focus(); } catch (err) {}
      setTrack(target.getAttribute('data-track'));
    });
  });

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
  function startPage() {
    setFilter(currentFilter);
    var h = String(location.hash || '').replace(/^#/, '');
    if (h && UNIT_BY_KEY[h]) openUnit(h);
  }
  function hookYouTube(iframe) {
    // 유튜브 플레이어와 postMessage 리스너 연결(재생 상태 변화 = 활동)
    iframe.addEventListener('load', function () {
      try {
        iframe.contentWindow.postMessage(JSON.stringify({ event: 'listening', id: 'chaeum-student', channel: 'widget' }), '*');
      } catch (e) {}
    });
  }
  var YT_ORIGINS = { 'https://www.youtube-nocookie.com': 1, 'https://www.youtube.com': 1 };
  window.addEventListener('message', function (e) {
    if (locked || !YT_ORIGINS[e.origin]) return;
    var d = e.data;
    if (typeof d === 'string') { try { d = JSON.parse(d); } catch (err) { return; } }
    if (!d || typeof d !== 'object') return;
    var playing = false;
    if (d.event === 'onStateChange') playing = (d.info === 1 || d.info === 3);
    else if (d.event === 'infoDelivery' && d.info) playing = (d.info.playerState === 1 || d.info.playerState === 3 || d.info.playing === true);
    if (playing) markActive();
  });
  // 유튜브 iframe(재생 버튼)을 눌러도 활동으로 인정
  window.addEventListener('blur', function () {
    if (locked) return;
    var ae = document.activeElement;
    if (ae && ae.tagName === 'IFRAME') markActive();
  });

  ['pointerdown', 'keydown', 'touchstart', 'scroll', 'input', 'click'].forEach(function (ev) {
    document.addEventListener(ev, markActive, { capture: true, passive: true });
  });
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) saveActive(true);
    else checkIdle();
  });
  window.addEventListener('pageshow', checkIdle);
  window.addEventListener('focus', checkIdle);
  window.addEventListener('hashchange', function () { if (locked) stripHash(); });
  // 백그라운드에서 타이머가 늦어져도 15초마다 경과 시간을 다시 확인
  setInterval(function () { if (!locked && Date.now() - lastActive >= IDLE_MS) lock(); }, 15000);

  if (Date.now() - lastActive >= IDLE_MS) {
    // 10분 넘게 지난 뒤 새로고침·복귀 → 주소의 유닛 해시도 지우고 잠금 화면부터
    stripHash();
    lock();
  } else {
    saveActive(true);
    startPage();
    scheduleIdle();
  }

  // 검증용 (읽기/열기만)
  window.ChaeumStudent = {
    units: UNITS,
    byKey: UNIT_BY_KEY,
    search: searchKeys,
    open: openUnit,
    close: closeModal,
    lock: lock,
    isLocked: function () { return locked; },
    idleMs: IDLE_MS,
    lastActive: function () { return lastActive; },
    filter: function () { return currentFilter; },
    setFilter: setFilter,
    track: function () { return curTrack; },
    setTrack: setTrack,
    level: function () { return curLevel; },
    results: function () { return results.map(function (u) { return u.key; }); }
  };
})();
