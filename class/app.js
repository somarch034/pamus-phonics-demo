/* ════════════════════════════════════════════════════════════════
   채움 클래스 (Chaeum Class) — app.js
   · 챕터 칩 필터 · 검색 · 시청 완료(localStorage) · 진행률 · 플레이어 모달
   · AI 호출 0회 — 100% 브라우저 안에서만 동작
   ════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  var DATA = window.CHAEUM_CLASS_DATA;
  if (!DATA || !DATA.chapters) return;

  var STORE_KEY = 'chaeum-class:done:v1';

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

  /* ── 데이터 펼치기 ────────────────────────────────────────── */
  var chapters = DATA.chapters.map(function (ch, ci) {
    var status = ch.status === 'ready' ? 'ready' : 'making';
    var hue = ci % 8;
    return {
      no: ch.no, title: ch.title, status: status,
      units: ch.units.map(function (u) {
        var yt = String(u.yt || '').trim();
        return {
          key: 'ch' + pad2(ch.no) + '-u' + pad2(u.no),
          no: u.no, title: u.title, hint: u.hint || '', yt: yt,
          chNo: ch.no, chTitle: ch.title, chStatus: status, hue: hue,
          badge: badgeOf(status, yt)
        };
      })
    };
  });

  var ALL = [];
  var BY_KEY = {};
  var CH_BY_NO = {};
  chapters.forEach(function (ch) {
    CH_BY_NO[ch.no] = ch;
    ch.units.forEach(function (u) {
      u.index = ALL.length;
      ALL.push(u);
      BY_KEY[u.key] = u;
    });
  });
  var TOTAL = ALL.length;

  /* ── 시청 완료 상태 (localStorage) ────────────────────────── */
  function loadDone() {
    var set = {};
    try {
      var raw = JSON.parse(localStorage.getItem(STORE_KEY) || '[]');
      if (Array.isArray(raw)) raw.forEach(function (k) { if (BY_KEY[k]) set[k] = true; });
    } catch (e) {}
    return set;
  }
  function saveDone() {
    try {
      var arr = Object.keys(done);
      if (arr.length) localStorage.setItem(STORE_KEY, JSON.stringify(arr));
      else localStorage.removeItem(STORE_KEY);
    } catch (e) {}
  }
  function doneCount() { return Object.keys(done).length; }
  var done = loadDone();

  /* ── DOM ──────────────────────────────────────────────────── */
  function $(id) { return document.getElementById(id); }
  var listEl = $('list'), chipsEl = $('chips'), qEl = $('q'), qClear = $('qClear');
  var resultNote = $('resultNote'), emptyEl = $('empty'), emptyReset = $('emptyReset');
  var progNow = $('progNow'), progTotal = $('progTotal'), progTrack = $('progTrack'), progFill = $('progFill');
  var resumeBtn = $('resumeBtn'), resumeSub = $('resumeSub'), resetBtn = $('resetBtn');
  var modal = $('modal'), mScreen = $('mScreen'), mChap = $('mChap'), mBadge = $('mBadge');
  var mTitle = $('mTitle'), mHint = $('mHint'), mClose = $('mClose'), mPrev = $('mPrev'), mNext = $('mNext'), mDone = $('mDone');

  var filter = 0;       // 0 = 전체, 그 외 = 챕터 번호
  var query = '';
  var currentKey = null;
  var lastFocus = null;

  /* ── 챕터 칩 ──────────────────────────────────────────────── */
  function chipHTML(no, noText, title, n, on) {
    return '<button type="button" class="chip' + (on ? ' on' : '') + '" data-ch="' + no + '" aria-pressed="' + (on ? 'true' : 'false') + '">' +
      '<svg class="chip-ck" viewBox="0 0 24 24" aria-hidden="true"><use href="#ic-check"></use></svg>' +
      '<span class="chip-no">' + esc(noText) + '</span>' +
      (title ? '<span class="chip-t">' + esc(title) + '</span>' : '') +
      '<em class="chip-n">' + n + '</em>' +
    '</button>';
  }
  function renderChips() {
    var html = chipHTML(0, '전체', '', TOTAL, filter === 0);
    chapters.forEach(function (ch) {
      html += chipHTML(ch.no, 'Ch.' + pad2(ch.no), ch.title, ch.units.length, filter === ch.no);
    });
    chipsEl.innerHTML = html;
    paintChips();
  }
  function paintChips() {
    Array.prototype.forEach.call(chipsEl.children, function (btn) {
      var no = Number(btn.dataset.ch) || 0;
      var on = no === filter;
      btn.classList.toggle('on', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      var allDone;
      if (no === 0) allDone = TOTAL > 0 && doneCount() === TOTAL;
      else allDone = CH_BY_NO[no].units.every(function (u) { return !!done[u.key]; });
      btn.classList.toggle('all-done', allDone);
    });
  }

  /* ── 검색 매칭 ─────────────────────────────────────────────── */
  function tokenize(q) { return q.toLowerCase().split(/\s+/).filter(Boolean); }
  function haystack(u) {
    return [
      u.title, u.hint, u.chTitle,
      'chapter ' + pad2(u.chNo), 'ch.' + pad2(u.chNo), 'ch' + pad2(u.chNo),
      'unit ' + pad2(u.no), 'unit' + pad2(u.no), 'u' + pad2(u.no), u.key
    ].join(' ').toLowerCase();
  }
  function matches(u, tokens) {
    if (!tokens.length) return true;
    if (!u._hay) u._hay = haystack(u);
    return tokens.every(function (t) { return u._hay.indexOf(t) !== -1; });
  }

  /* ── 유닛 카드 ─────────────────────────────────────────────── */
  function cardHTML(u) {
    var isDone = !!done[u.key];
    var kind = u.badge.kind;
    var glyph;
    if (kind === 'making') {
      glyph = '<span class="thumb-play soon" aria-hidden="true"><svg viewBox="0 0 168 120"><use href="#ic-cloud"></use></svg></span>';
    } else {
      glyph = '<span class="thumb-play" aria-hidden="true"><svg viewBox="0 0 24 24"><use href="#ic-play"></use></svg></span>';
    }
    return '<article class="card hue-' + u.hue + (isDone ? ' done' : '') + '" data-key="' + u.key + '">' +
      '<button class="card-open" type="button" data-open="' + u.key + '" aria-label="Chapter ' + pad2(u.chNo) + ' UNIT ' + pad2(u.no) + ' ' + esc(u.title) + ' 열기">' +
        '<span class="thumb">' +
          '<span class="thumb-no">UNIT ' + pad2(u.no) + '</span>' +
          '<span class="thumb-done" aria-hidden="true"><svg viewBox="0 0 24 24"><use href="#ic-check"></use></svg></span>' +
          glyph +
          '<span class="thumb-badge ' + kind + '">' + esc(u.badge.text) + '</span>' +
        '</span>' +
        '<span class="card-body">' +
          '<strong class="card-title">' + esc(u.title) + '</strong>' +
          '<span class="card-hint">' + esc(u.hint) + '</span>' +
        '</span>' +
      '</button>' +
      '<div class="card-foot">' +
        '<label class="done-label"><input class="done-box" type="checkbox" data-done="' + u.key + '"' + (isDone ? ' checked' : '') + '><span>시청 완료</span></label>' +
      '</div>' +
    '</article>';
  }

  function renderList() {
    var tokens = tokenize(query.trim());
    var html = '', shown = 0;
    chapters.forEach(function (ch) {
      if (filter && ch.no !== filter) return;
      var units = ch.units.filter(function (u) { return matches(u, tokens); });
      if (!units.length) return;
      shown += units.length;
      var dn = ch.units.filter(function (u) { return !!done[u.key]; }).length;
      html += '<section class="chapter" data-ch="' + ch.no + '">' +
        '<header class="ch-head">' +
          '<div class="ch-title">' +
            '<span class="ch-no">Chapter ' + pad2(ch.no) + '</span>' +
            '<h3><span class="ch-bar" aria-hidden="true"></span>' + esc(ch.title) + '</h3>' +
          '</div>' +
          '<div class="ch-meta">' +
            '<span class="ch-count">' + ch.units.length + ' UNIT</span>' +
            '<span class="ch-prog" data-prog-ch="' + ch.no + '">' + dn + ' / ' + ch.units.length + ' 완료</span>' +
          '</div>' +
        '</header>' +
        '<div class="grid">' + units.map(cardHTML).join('') + '</div>' +
      '</section>';
    });
    listEl.innerHTML = html;
    emptyEl.hidden = shown > 0;
    if (tokens.length) {
      resultNote.hidden = false;
      resultNote.innerHTML = '‘<b>' + esc(query.trim()) + '</b>’ 검색 결과 · 유닛 <b>' + shown + '</b>개';
    } else {
      resultNote.hidden = true;
    }
  }

  /* ── 진행률 · 이어서 보기 ──────────────────────────────────── */
  function nextUpUnit() {
    var readyUndone = null, anyUndone = null;
    for (var i = 0; i < ALL.length; i++) {
      var u = ALL[i];
      if (done[u.key]) continue;
      if (!anyUndone) anyUndone = u;
      if (u.yt || u.chStatus === 'ready') { readyUndone = u; break; }
    }
    return readyUndone || anyUndone || ALL[0];
  }
  function updateProgress() {
    var n = doneCount();
    progNow.textContent = n;
    progTotal.textContent = TOTAL;
    var pct = TOTAL ? Math.round(n / TOTAL * 100) : 0;
    progFill.style.width = pct + '%';
    progTrack.setAttribute('aria-valuenow', n);
    progTrack.setAttribute('aria-valuemax', TOTAL);
    progTrack.classList.toggle('complete', TOTAL > 0 && n === TOTAL);
    resetBtn.hidden = n === 0;
    resetBtn.disabled = n === 0;
    paintChips();
    chapters.forEach(function (ch) {
      var el = listEl.querySelector('[data-prog-ch="' + ch.no + '"]');
      if (!el) return;
      var dn = ch.units.filter(function (u) { return !!done[u.key]; }).length;
      el.textContent = dn + ' / ' + ch.units.length + ' 완료';
    });
    var u = nextUpUnit();
    if (!u) { resumeBtn.hidden = true; return; }
    resumeBtn.hidden = false;
    resumeBtn.dataset.key = u.key;
    if (TOTAL > 0 && n === TOTAL) {
      resumeSub.innerHTML = '모든 유닛을 시청 완료했어요!';
    } else {
      resumeSub.innerHTML = 'Ch.' + pad2(u.chNo) + ' · UNIT ' + pad2(u.no) + ' <b>' + esc(u.title) + '</b>';
    }
  }

  function setDone(key, val) {
    if (!BY_KEY[key]) return;
    if (val) done[key] = true; else delete done[key];
    saveDone();
    syncCard(key);
    updateProgress();
    if (currentKey === key) mDone.checked = !!done[key];
  }
  function syncCard(key) {
    var card = listEl.querySelector('.card[data-key="' + key + '"]');
    if (!card) return;
    var isDone = !!done[key];
    card.classList.toggle('done', isDone);
    var box = card.querySelector('.done-box');
    if (box) box.checked = isDone;
  }

  /* ── 플레이어 모달 ─────────────────────────────────────────── */
  function fillModal(u) {
    mChap.textContent = 'Chapter ' + pad2(u.chNo) + ' · ' + u.chTitle;
    mTitle.textContent = 'UNIT ' + pad2(u.no) + ' · ' + u.title;
    mHint.textContent = u.hint;
    mBadge.className = 'm-badge ' + u.badge.kind;
    mBadge.textContent = u.badge.text;
    mDone.checked = !!done[u.key];
    mPrev.disabled = u.index <= 0;
    mNext.disabled = u.index >= TOTAL - 1;

    if (u.yt) {
      mScreen.className = 'm-screen';
      mScreen.innerHTML = '<iframe src="https://www.youtube-nocookie.com/embed/' + encodeURIComponent(u.yt) +
        '?rel=0&modestbranding=1&playsinline=1&iv_load_policy=3"' +
        ' title="채움 Grammar Level 1 · Chapter ' + pad2(u.chNo) + ' UNIT ' + pad2(u.no) + ' ' + esc(u.title) + '"' +
        ' allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"' +
        ' referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe>';
    } else {
      mScreen.className = 'm-screen is-placeholder';
      mScreen.innerHTML = '<div class="ph">' +
        '<svg class="cloud ph-cloud" viewBox="0 0 168 120" aria-hidden="true"><use href="#ic-cloud"></use></svg>' +
        '<div class="ph-copy">' +
          '<p class="ph-msg">영상 업로드 준비 중이에요! <span class="nowrap">곧 올라와요 ☁️</span></p>' +
          '<p class="ph-sub">Chapter ' + pad2(u.chNo) + ' · UNIT ' + pad2(u.no) + ' ' + esc(u.title) + '</p>' +
        '</div>' +
      '</div>';
    }
  }

  function openUnit(key) {
    var u = BY_KEY[key];
    if (!u) return;
    if (currentKey === null) lastFocus = document.activeElement;
    currentKey = key;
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
    try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {}
    if (lastFocus && lastFocus.focus) {
      try { lastFocus.focus({ preventScroll: true }); } catch (e) {}
    }
    lastFocus = null;
  }

  function stepUnit(dir) {
    if (currentKey === null) return;
    var u = BY_KEY[currentKey];
    var n = ALL[u.index + dir];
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
  chipsEl.addEventListener('click', function (e) {
    var btn = e.target.closest ? e.target.closest('.chip') : null;
    if (!btn) return;
    filter = Number(btn.dataset.ch) || 0;
    paintChips();
    renderList();
    var top = listEl.getBoundingClientRect().top + window.pageYOffset - 140;
    if (window.pageYOffset > top) window.scrollTo({ top: Math.max(top, 0), behavior: 'smooth' });
  });

  listEl.addEventListener('click', function (e) {
    var btn = e.target.closest ? e.target.closest('[data-open]') : null;
    if (btn) openUnit(btn.getAttribute('data-open'));
  });

  listEl.addEventListener('change', function (e) {
    var t = e.target;
    if (t && t.classList && t.classList.contains('done-box')) {
      setDone(t.getAttribute('data-done'), t.checked);
    }
  });

  qEl.addEventListener('input', function () {
    query = qEl.value;
    qClear.hidden = !query;
    renderList();
  });
  qEl.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && qEl.value) { e.preventDefault(); clearSearch(); }
  });
  function clearSearch() {
    qEl.value = ''; query = ''; qClear.hidden = true; renderList();
  }
  qClear.addEventListener('click', function () { clearSearch(); qEl.focus(); });

  emptyReset.addEventListener('click', function () {
    clearSearch();
    filter = 0;
    paintChips();
    renderList();
  });

  resetBtn.addEventListener('click', function () {
    if (!doneCount()) return;
    if (!window.confirm('시청 완료 기록을 모두 지울까요?')) return;
    done = {};
    saveDone();
    renderList();
    updateProgress();
  });

  resumeBtn.addEventListener('click', function () {
    var k = resumeBtn.dataset.key;
    if (k) openUnit(k);
  });

  mClose.addEventListener('click', closeModal);
  modal.addEventListener('click', function (e) {
    var t = e.target;
    if (t && t.getAttribute && t.getAttribute('data-close') !== null) closeModal();
  });
  mPrev.addEventListener('click', function () { stepUnit(-1); });
  mNext.addEventListener('click', function () { stepUnit(1); });
  mDone.addEventListener('change', function () { if (currentKey) setDone(currentKey, mDone.checked); });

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

  window.addEventListener('storage', function (e) {
    if (e.key === STORE_KEY) {
      done = loadDone();
      renderList();
      updateProgress();
    }
  });

  /* ── 스티키 툴바: 스크롤로 상단에 붙을 때만 배경·그림자 ────── */
  var toolbar = $('toolbar');
  var tbTop = 0;
  function measureToolbar() {
    var wasStuck = toolbar.classList.contains('stuck');
    toolbar.classList.remove('stuck');
    tbTop = toolbar.getBoundingClientRect().top + window.pageYOffset;
    if (wasStuck) onScrollToolbar();
  }
  function onScrollToolbar() {
    toolbar.classList.toggle('stuck', window.pageYOffset >= tbTop - 1);
  }
  window.addEventListener('scroll', onScrollToolbar, { passive: true });
  window.addEventListener('resize', measureToolbar);
  window.addEventListener('load', measureToolbar);
  measureToolbar();

  /* ── 시작 ─────────────────────────────────────────────────── */
  renderChips();
  renderList();
  updateProgress();
  measureToolbar();
  onScrollToolbar();

  var h = String(location.hash || '').replace(/^#/, '');
  if (h && BY_KEY[h]) openUnit(h);

  // 검증·확장용 (읽기/열기만)
  window.ChaeumClass = { units: ALL, byKey: BY_KEY, open: openUnit, close: closeModal };
})();
