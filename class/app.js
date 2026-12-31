/* ════════════════════════════════════════════════════════════════
   채움 랩 (Chaeum Lab) — app.js  (v6 · Grammar / English Holic 카테고리 + 히어로 레벨 드롭다운 + 목차 전체 키워드 검색)
   · 히어로 카테고리 스위치: Grammar(Level 1·2·3) / English Holic(Basic Structure · Bridge Writing Starter)
   · 히어로 큰 제목 = 레벨 드롭다운 (카테고리별 묶음) — 아래 레벨 드롭다운과 양방향 동기화
   · 레벨 드롭다운 (현재 카테고리의 레벨/시리즈)
   · 문법 파트 드롭다운 (챕터 번호 없이 파트명만 · 챕터가 하나뿐인 시리즈는 숨김)
   · 검색 · 플레이어 모달(이전/다음 유닛)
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

  /* ── 데이터 펼치기: LEVELS 배열 기반 ────────────────────────── */
  var RAW_LEVELS = Array.isArray(DATA.levels)
    ? DATA.levels
    : [{ level: 1, name: 'Level 1', series: DATA.series || '채움 Grammar Level 1', chapters: DATA.chapters || [] }];

  function countLive(units) {
    var n = 0;
    units.forEach(function (u) { if (u.live) n++; });
    return n;
  }
  function indexChapters(chapters) {
    var units = [], chByNo = {}, byKey = {};
    chapters.forEach(function (ch) {
      chByNo[ch.no] = ch;
      ch.units.forEach(function (u) {
        u.index = units.length;
        units.push(u);
        byKey[u.key] = u;
      });
    });
    return { units: units, chByNo: chByNo, byKey: byKey };
  }

  /* ── 채움 Grammar (Level 1 · 2 · 3) ─────────────────────────── */
  var GRAMMAR_LEVELS = RAW_LEVELS.map(function (raw, li) {
    var levelNo = Number(raw.level) || (li + 1);
    var levelName = raw.name || ('Level ' + levelNo);
    var prefix = levelNo === 1 ? '' : 'l' + levelNo + '-';   // Level 1 은 기존 key 그대로(ch01-u01)
    var chapters = (raw.chapters || []).map(function (ch, ci) {
      var status = ch.status === 'ready' ? 'ready' : (ch.status === 'prep' ? 'prep' : 'making');
      var hue = ci % 8;
      return {
        no: ch.no, title: ch.title, status: status,
        units: (ch.units || []).map(function (u) {
          var yt = String(u.yt || '').trim();
          var kw = Array.isArray(u.keywords) ? u.keywords.join(' ') : String(u.keywords || '');
          var label = u.label || ('UNIT ' + pad2(u.no));
          return {
            key: prefix + 'ch' + pad2(ch.no) + '-u' + pad2(u.no),
            no: u.no, label: label, title: u.title, hint: u.hint || '', yt: yt, keywords: kw,
            chKeywords: Array.isArray(ch.keywords) ? ch.keywords.join(' ') : String(ch.keywords || ''),
            chNo: ch.no, chTitle: ch.title, chLabel: (levelNo !== 1 ? levelName + ' · ' : '') + ch.title,
            chStatus: status, hue: hue, theme: '', track: 'grammar', level: levelNo, live: !!yt,
            badge: badgeOf(status, yt)
          };
        })
      };
    });
    var idx = indexChapters(chapters);
    return {
      level: levelNo,
      name: levelName,
      series: raw.series || ('채움 Grammar ' + levelName),
      track: 'grammar', theme: '',
      chapters: chapters, chByNo: idx.chByNo, byKey: idx.byKey, units: idx.units,
      total: idx.units.length, live: countLive(idx.units), ready: idx.units.length > 0
    };
  });

  /* ── 다음 레벨(준비 중) 자리표시자 ─────────────────────────────
     data.js 에 아직 목차가 없는 레벨은 계획(총 유닛 수)만 채워,
     히어로·레벨 드롭다운에서 Level 1·2·3 을 고를 수 있게 합니다.
     (data.js 에 해당 레벨 chapters 가 채워지면 그 레벨이 그대로 우선합니다.) */
  var LEVEL_PLAN = [
    { level: 2, name: 'Level 2', series: '채움 Grammar Level 2', total: 63 },
    { level: 3, name: 'Level 3', series: '채움 Grammar Level 3', total: 65 }
  ];
  LEVEL_PLAN.forEach(function (plan) {
    var lv = null;
    GRAMMAR_LEVELS.forEach(function (x) { if (x.level === plan.level) lv = x; });
    if (!lv) {
      GRAMMAR_LEVELS.push({
        level: plan.level, name: plan.name, series: plan.series,
        track: 'grammar', theme: '',
        chapters: [], chByNo: {}, byKey: {}, units: [],
        total: plan.total, live: 0, ready: false
      });
    } else if (!lv.ready) {
      if (!lv.total) lv.total = plan.total;
      if (!lv.series) lv.series = plan.series;
    }
  });
  GRAMMAR_LEVELS.sort(function (a, b) { return a.level - b.level; });

  /* ── English Holic (Basic Structure · Bridge Writing Starter) ──
     data.js 의 holic 배열. levels 와 같은 chapter/unit 모양이고
     theme(teal/rose) 으로 히어로·섹션·카드 색을 입힙니다. key 는 holic-bs-u01 처럼. */
  var RAW_HOLIC = Array.isArray(DATA.holic) ? DATA.holic : [];
  var HOLIC_LEVELS = RAW_HOLIC.map(function (raw, hi) {
    var levelNo = 101 + hi;
    var levelName = raw.name || ('English Holic ' + (hi + 1));
    var prefix = String(raw.key || ('holic-h' + hi));
    var theme = raw.theme === 'teal' ? 'teal' : 'rose';
    var hue = theme === 'teal' ? 6 : 4;   // hue-6 파스텔 스카이 / hue-4 파스텔 핑크
    var chapters = (raw.chapters || []).map(function (ch) {
      var status = ch.status === 'ready' ? 'ready' : (ch.status === 'prep' ? 'prep' : 'making');
      return {
        no: ch.no, title: ch.title, status: status,
        units: (ch.units || []).map(function (u) {
          var yt = String(u.yt || '').trim();
          var kw = Array.isArray(u.keywords) ? u.keywords.join(' ') : String(u.keywords || '');
          var label = u.label || ('UNIT ' + pad2(u.no));
          return {
            key: prefix + '-u' + pad2(u.no),
            no: u.no, label: label, title: u.title, hint: u.hint || '', yt: yt, keywords: kw,
            chKeywords: Array.isArray(ch.keywords) ? ch.keywords.join(' ') : String(ch.keywords || ''),
            chNo: ch.no, chTitle: ch.title, chLabel: ch.title,
            chStatus: status, hue: hue, theme: theme, track: 'holic', level: levelNo, live: !!yt,
            badge: badgeOf(status, yt)
          };
        })
      };
    });
    var idx = indexChapters(chapters);
    return {
      level: levelNo,
      name: levelName,
      series: raw.series || ('English Holic · ' + levelName),
      track: 'holic', theme: theme,
      chapters: chapters, chByNo: idx.chByNo, byKey: idx.byKey, units: idx.units,
      total: idx.units.length, live: countLive(idx.units), ready: idx.units.length > 0
    };
  });

  var LEVELS = GRAMMAR_LEVELS.concat(HOLIC_LEVELS);
  LEVELS.sort(function (a, b) { return a.level - b.level; });
  if (!LEVELS.length) return;

  /* ── 카테고리(트랙): Grammar / English Holic ─────────────────── */
  var TRACKS = [
    { id: 'grammar', name: 'Grammar', kicker: '채움 teacher 수업 영상' },
    { id: 'holic', name: 'English Holic', kicker: 'English Holic · 영어홀릭 수업 영상' }
  ].map(function (t) {
    t.levels = LEVELS.filter(function (lv) { return lv.track === t.id; });
    return t;
  }).filter(function (t) { return t.levels.length > 0; });
  var TRACK_BY_ID = {};
  TRACKS.forEach(function (t) { TRACK_BY_ID[t.id] = t; });

  var LEVEL_BY_NO = {};
  var UNIT_BY_KEY = {};
  LEVELS.forEach(function (lv) {
    LEVEL_BY_NO[lv.level] = lv;
    lv.units.forEach(function (u) { UNIT_BY_KEY[u.key] = u; });
  });

  var curLevel = LEVELS[0].level;   // 기본 선택: Level 1
  var curTrack = LEVEL_BY_NO[curLevel].track;
  var lastLevelByTrack = {};
  var filter = 0;                   // 0 = 전체 문법 파트, 그 외 = 파트 번호(챕터 no)
  var query = '';
  var currentKey = null;
  var lastFocus = null;

  function CUR() { return LEVEL_BY_NO[curLevel]; }

  /* ── DOM ──────────────────────────────────────────────────── */
  function $(id) { return document.getElementById(id); }
  var listEl = $('list'), qEl = $('q'), qClear = $('qClear');
  var levelSel = $('levelSel'), partSel = $('partSel');
  var soonEl = $('soon'), soonTitle = $('soonTitle'), soonSub = $('soonSub'), soonBack = $('soonBack');
  var heroTitle = $('heroTitle'), heroDesc = $('heroDesc');
  var heroPick = $('heroPick'), heroMenu = $('heroMenu');
  var resultNote = $('resultNote'), emptyEl = $('empty'), emptyReset = $('emptyReset');
  var modal = $('modal'), mScreen = $('mScreen'), mChap = $('mChap'), mBadge = $('mBadge');
  var mTitle = $('mTitle'), mHint = $('mHint'), mClose = $('mClose'), mPrev = $('mPrev'), mNext = $('mNext');
  var heroEl = $('hero'), heroKicker = $('heroKicker'), filtersEl = $('filters');
  var catTabs = Array.prototype.slice.call(document.querySelectorAll('#catSwitch .cat-tab'));

  var HERO_DESC_READY = '유닛을 누르면 수업 영상이 열려요.<br>문법 파트를 골라 차례대로 보세요.';
  var HERO_DESC_HOLIC = 'English Holic 수업 영상이에요.<br>유튜브 업로드가 끝나면 유닛을 눌러 바로 볼 수 있어요.';
  var HERO_DESC_SOON = '수업 영상이 곧 올라와요.<br>조금만 기다려 주세요 ☁️';

  /* ── 카테고리 스위치 (Grammar / English Holic) ─────────────── */
  function renderCatTabs() {
    catTabs.forEach(function (b) {
      var on = b.getAttribute('data-track') === curTrack;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
      b.tabIndex = on ? 0 : -1;
    });
  }
  function setTrack(id) {
    if (!TRACK_BY_ID[id] || CUR().track === id) return;
    var n = lastLevelByTrack[id] || TRACK_BY_ID[id].levels[0].level;
    setLevel(n, { scrollTop: true });
  }

  /* ── 드롭다운 ──────────────────────────────────────────────── */
  function levelLabel(lv) {
    if (lv.track === 'holic') return lv.name + ' (' + lv.total + ')';
    return lv.ready ? lv.name : lv.name + ' · 준비 중';
  }
  function renderLevelSel() {
    var tr = TRACK_BY_ID[CUR().track];
    levelSel.innerHTML = tr.levels.map(function (lv) {
      return '<option value="' + lv.level + '">' + esc(levelLabel(lv)) + '</option>';
    }).join('');
    levelSel.value = String(curLevel);
  }

  /* ── 히어로 제목 = 레벨 드롭다운 메뉴 ───────────────────────────
     · #heroPick(제목 + ▾) 클릭 → #heroMenu(body 바로 아래, position:fixed)
     · 레벨을 고르면 setLevel() → 아래 레벨 드롭다운(levelSel)도 같이 바뀜
     · 레벨 드롭다운(levelSel)·soonBack 에서 바꿔도 heroTitle 이 함께 바뀜 (applyLevel) */
  var heroOpen = false;
  function heroMenuMeta(lv) {
    if (!lv.total) return lv.ready ? '' : '준비 중';
    return lv.live + '/' + lv.total + (lv.ready ? '' : ' · 준비 중');
  }
  function renderHeroMenu() {
    if (!heroMenu) return;
    heroMenu.innerHTML = TRACKS.map(function (tr) {
      var opts = tr.levels.map(function (lv) {
        var on = lv.level === curLevel;
        var nm = lv.track === 'holic' ? lv.name : lv.series;
        return '<button class="hero-opt' + (on ? ' is-on' : '') + '" type="button" role="option" data-level="' + lv.level + '" data-track="' + lv.track + '"' + (lv.theme ? ' data-theme="' + lv.theme + '"' : '') + ' aria-selected="' + (on ? 'true' : 'false') + '">' +
          '<span class="hero-opt-name">' + esc(nm) + '</span>' +
          '<span class="hero-opt-meta' + (lv.ready ? '' : ' is-soon') + '">' + esc(heroMenuMeta(lv)) + '</span>' +
          '<svg class="hero-opt-tick" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>' +
        '</button>';
      }).join('');
      return '<div class="hero-group" role="presentation">' + esc(tr.id === 'holic' ? 'ENGLISH HOLIC' : 'GRAMMAR') + '</div>' + opts;
    }).join('');
  }
  function heroOptions() {
    return heroMenu ? Array.prototype.slice.call(heroMenu.querySelectorAll('.hero-opt')) : [];
  }
  function placeHeroMenu() {
    if (!heroOpen || !heroMenu || !heroPick) return;
    var r = heroPick.getBoundingClientRect();
    var vw = document.documentElement.clientWidth || window.innerWidth;
    var vh = window.innerHeight || document.documentElement.clientHeight;
    heroMenu.style.minWidth = Math.max(320, Math.round(r.width)) + 'px';   // 데스크톱은 제목 너비에 맞춤
    var mw = heroMenu.offsetWidth, mh = heroMenu.offsetHeight;
    var left = Math.max(12, Math.min(r.left, vw - 12 - mw));
    var top = r.bottom + 8;
    if (top + mh > vh - 12) top = Math.max(12, r.top - 8 - mh);   // 아래 자리가 없으면 위로 펼침
    heroMenu.style.left = Math.round(left) + 'px';
    heroMenu.style.top = Math.round(top) + 'px';
  }
  function openHeroMenu(focusOpt) {
    if (!heroMenu || !heroPick) return;
    renderHeroMenu();
    heroMenu.hidden = false;
    heroOpen = true;
    heroPick.setAttribute('aria-expanded', 'true');
    placeHeroMenu();
    if (focusOpt) {
      var cur = heroMenu.querySelector('.hero-opt.is-on') || heroOptions()[0];
      if (cur) { try { cur.focus({ preventScroll: true }); } catch (e) { cur.focus(); } }
    }
  }
  function closeHeroMenu(refocus) {
    if (!heroOpen || !heroMenu) return;
    heroOpen = false;
    heroMenu.hidden = true;
    heroPick.setAttribute('aria-expanded', 'false');
    if (refocus) { try { heroPick.focus({ preventScroll: true }); } catch (e) { heroPick.focus(); } }
  }
  function pickHeroLevel(n) {
    closeHeroMenu(true);
    if (!LEVEL_BY_NO[n] || n === curLevel) return;
    setLevel(n, { scrollTop: true });
  }

  function renderParts() {
    var cur = CUR();
    if (!cur.ready) {
      if (filtersEl) filtersEl.classList.remove('is-single');
      partSel.innerHTML = '<option value="0">문법 파트 준비 중</option>';
      partSel.disabled = true;
      return;
    }
    var multi = cur.chapters.length > 1;
    if (filtersEl) filtersEl.classList.toggle('is-single', !multi);
    if (!multi) {
      partSel.innerHTML = '';
      partSel.disabled = true;
      partSel.value = '0';
      return;
    }
    partSel.disabled = false;
    var html = '<option value="0">' + (cur.track === 'holic' ? '전체 유닛' : '전체 문법 파트') + ' (' + cur.total + ')</option>';
    cur.chapters.forEach(function (ch) {
      html += '<option value="' + ch.no + '">' + esc(ch.title) + ' (' + ch.units.length + ')</option>';
    });
    partSel.innerHTML = html;
    partSel.value = String(filter);
  }

  /* ── 레벨 적용 ─────────────────────────────────────────────── */
  function applyLevel() {
    var cur = CUR();
    curTrack = cur.track;
    lastLevelByTrack[curTrack] = cur.level;
    renderLevelSel();
    renderCatTabs();
    if (heroKicker) heroKicker.textContent = TRACK_BY_ID[curTrack].kicker;
    heroTitle.textContent = cur.track === 'holic' ? cur.name : cur.series;
    if (heroEl) {
      heroEl.classList.toggle('is-teal', cur.theme === 'teal');
      heroEl.classList.toggle('is-rose', cur.theme === 'rose');
    }
    heroDesc.innerHTML = cur.ready ? (cur.track === 'holic' ? HERO_DESC_HOLIC : HERO_DESC_READY) : HERO_DESC_SOON;
    document.title = '채움 teacher · ' + cur.series;

    if (!cur.ready) {
      listEl.hidden = true;
      emptyEl.hidden = true;
      resultNote.hidden = true;
      soonTitle.innerHTML = esc(cur.series) + ' 준비 중이에요! <span class="nowrap">곧 올라와요 ☁️</span>';
      soonSub.textContent = (cur.total ? '총 ' + cur.total + '유닛 ' : '') + '수업 영상이 올라오면 이 화면에서 바로 볼 수 있어요.';
      soonEl.hidden = false;
      renderParts();
      return;
    }
    soonEl.hidden = true;
    listEl.hidden = false;
    renderParts();
    renderList();
  }

  function setLevel(levelNo, opts) {
    opts = opts || {};
    if (!LEVEL_BY_NO[levelNo]) return;
    if (heroOpen) closeHeroMenu(false);
    curLevel = levelNo;
    curTrack = LEVEL_BY_NO[levelNo].track;
    filter = 0;
    if (!opts.keepSearch) {
      query = '';
      qEl.value = '';
      qClear.hidden = true;
    }
    applyLevel();
    measureToolbar();
    onScrollToolbar();
    if (opts.scrollTop) window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  /* ── 검색 매칭 ─────────────────────────────────────────────────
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
    var cur = CUR();
    return cur.units.filter(function (u) { return !m || m(u); }).map(function (u) { return u.key; });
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
      '<button class="card-open" type="button" data-open="' + u.key + '" aria-label="' + esc(u.chTitle) + ' · ' + esc(lab) + ' ' + esc(u.title) + ' 열기">' +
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

  function renderList() {
    var cur = CUR();
    if (!cur.ready) return;
    var matcher = buildMatcher(query);
    var html = '', shown = 0;
    cur.chapters.forEach(function (ch) {
      if (filter && ch.no !== filter) return;
      var units = ch.units.filter(function (u) { return !matcher || matcher(u); });
      if (!units.length) return;
      shown += units.length;
      html += '<section class="chapter' + (cur.theme ? ' theme-' + cur.theme : '') + '" data-ch="' + ch.no + '">' +
        '<header class="ch-head">' +
          '<div class="ch-title">' +
            '<h3><span class="ch-bar" aria-hidden="true"></span>' + esc(ch.title) + '</h3>' +
          '</div>' +
          '<div class="ch-meta">' +
            '<span class="ch-count">' + ch.units.length + ' UNIT</span>' +
          '</div>' +
        '</header>' +
        '<div class="grid">' + units.map(cardHTML).join('') + '</div>' +
      '</section>';
    });
    listEl.innerHTML = html;
    emptyEl.hidden = shown > 0;
    if (matcher) {
      resultNote.hidden = false;
      resultNote.innerHTML = '‘<b>' + esc(query.trim()) + '</b>’ 검색 결과 · 유닛 <b>' + shown + '</b>개';
    } else {
      resultNote.hidden = true;
    }
  }

  /* ── 플레이어 모달 ─────────────────────────────────────────── */
  function fillModal(u) {
    var lv = LEVEL_BY_NO[u.level];
    var lab = u.label || ('UNIT ' + pad2(u.no));
    mChap.textContent = u.chLabel || u.chTitle;
    mTitle.textContent = lab + ' · ' + u.title;
    mHint.textContent = u.hint;
    mBadge.className = 'm-badge ' + u.badge.kind + (u.theme ? ' ' + u.theme : '');
    mBadge.textContent = u.badge.text;
    mPrev.disabled = u.index <= 0;
    mNext.disabled = u.index >= lv.total - 1;

    if (u.yt) {
      mScreen.className = 'm-screen';
      mScreen.innerHTML = '<iframe src="https://www.youtube-nocookie.com/embed/' + encodeURIComponent(u.yt) +
        '?rel=0&modestbranding=1&playsinline=1&iv_load_policy=3"' +
        ' title="' + esc(u.chTitle) + ' · ' + esc(lab) + ' ' + esc(u.title) + '"' +
        ' allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"' +
        ' referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe>';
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
    var u = UNIT_BY_KEY[key];
    if (!u) return;
    if (u.level !== curLevel) { curLevel = u.level; curTrack = LEVEL_BY_NO[u.level].track; filter = 0; applyLevel(); }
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
    var u = UNIT_BY_KEY[currentKey];
    var lv = LEVEL_BY_NO[u.level];
    var n = lv.units[u.index + dir];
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
  catTabs.forEach(function (btn) {
    btn.addEventListener('click', function () { setTrack(btn.getAttribute('data-track')); });
    btn.addEventListener('keydown', function (e) {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      e.preventDefault();
      var i = catTabs.indexOf(btn);
      var next = catTabs[(i + (e.key === 'ArrowRight' ? 1 : catTabs.length - 1)) % catTabs.length];
      if (next) { try { next.focus(); } catch (err) {} setTrack(next.getAttribute('data-track')); }
    });
  });
  if (!TRACK_BY_ID.holic) catTabs.forEach(function (btn) { if (btn.getAttribute('data-track') === 'holic') btn.hidden = true; });

  levelSel.addEventListener('change', function () {
    setLevel(Number(levelSel.value) || LEVELS[0].level, { scrollTop: true });
  });

  if (heroPick && heroMenu) {
    heroPick.addEventListener('click', function (e) {
      if (heroOpen) { closeHeroMenu(false); return; }
      openHeroMenu(e.detail === 0);   // 키보드(Enter·Space)로 열면 현재 레벨에 포커스
    });
    heroPick.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (!heroOpen) openHeroMenu(true); }
      else if (e.key === 'Escape' && heroOpen) { e.preventDefault(); closeHeroMenu(false); }
    });
    heroMenu.addEventListener('click', function (e) {
      var opt = e.target.closest ? e.target.closest('.hero-opt') : null;
      if (opt) pickHeroLevel(Number(opt.getAttribute('data-level')));
    });
    heroMenu.addEventListener('keydown', function (e) {
      var opts = heroOptions();
      if (!opts.length) return;
      var i = opts.indexOf(document.activeElement);
      if (e.key === 'ArrowDown') { e.preventDefault(); opts[(i + 1) % opts.length].focus(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); opts[(i - 1 + opts.length) % opts.length].focus(); }
      else if (e.key === 'Home') { e.preventDefault(); opts[0].focus(); }
      else if (e.key === 'End') { e.preventDefault(); opts[opts.length - 1].focus(); }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeHeroMenu(true); }
      else if (e.key === 'Tab') { closeHeroMenu(false); }
    });
    document.addEventListener('pointerdown', function (e) {
      if (!heroOpen) return;
      if (heroMenu.contains(e.target) || heroPick.contains(e.target)) return;
      closeHeroMenu(false);
    });
    document.addEventListener('focusin', function (e) {
      if (!heroOpen) return;
      if (heroMenu.contains(e.target) || heroPick.contains(e.target)) return;
      closeHeroMenu(false);
    });
    window.addEventListener('resize', placeHeroMenu);
    window.addEventListener('scroll', function () { if (heroOpen) placeHeroMenu(); }, { passive: true });
  }

  partSel.addEventListener('change', function () {
    filter = Number(partSel.value) || 0;
    renderList();
    var top = listEl.getBoundingClientRect().top + window.pageYOffset - 150;
    if (window.pageYOffset > top) window.scrollTo({ top: Math.max(top, 0), behavior: 'smooth' });
  });

  soonBack.addEventListener('click', function () {
    setLevel(LEVELS[0].level, { scrollTop: true });
  });

  listEl.addEventListener('click', function (e) {
    var btn = e.target.closest ? e.target.closest('[data-open]') : null;
    if (btn) openUnit(btn.getAttribute('data-open'));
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
    partSel.value = '0';
    renderList();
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

  /* ── 시작 ─────────────────────────────────────────────────── */
  applyLevel();
  measureToolbar();
  onScrollToolbar();

  var h = String(location.hash || '').replace(/^#/, '');
  if (h && UNIT_BY_KEY[h]) openUnit(h);

  // 검증·확장용 (읽기/열기만)
  window.ChaeumClass = {
    levels: LEVELS,
    tracks: TRACKS,
    units: LEVELS[0].units,
    byKey: UNIT_BY_KEY,
    currentLevel: function () { return curLevel; },
    currentTrack: function () { return curTrack; },
    setLevel: function (n) { setLevel(Number(n)); },
    setTrack: setTrack,
    search: searchKeys,
    open: openUnit,
    close: closeModal
  };
})();
