/* 채움 스펠링비 챔피언십 · Spelling Bee 서바이벌 5×5 — 공용 코어 (보드·폰·선생님 설정 공유) */
(function (global) {
  'use strict';
  var CFG = global.CHAEUM_BEE || {};
  var DATA = global.CHAEUM_BEE_DATA || { levels: [] };

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }
  function norm(s) {
    return String(s == null ? '' : s).trim().toLowerCase().replace(/\s+/g, ' ');
  }
  function clamp(n, a, b) { n = +n; if (!isFinite(n)) n = a; return Math.max(a, Math.min(b, n)); }

  /* ---------- 대회 구분 (학원 대회 | 반별 대회) ---------- */
  var DEFAULT_ACADEMY_TITLE = '제1회 채움 스펠링비 챔피언십';
  var DEFAULT_CLASS_TITLE = '우리 반 스펠링비';
  function cleanScope(s) { return s === 'class' ? 'class' : 'academy'; }
  function cleanLabel(s, scope) {
    var t = String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
    return t.slice(0, cleanScope(scope) === 'class' ? 18 : 24);
  }
  /* scopeInfo(scope, label) → 화면 곳곳에 뿌릴 대회 이름·배지·우승 문구를 한 곳에서 계산 */
  function scopeInfo(scope, label) {
    var sc = cleanScope(scope);
    var lb = cleanLabel(label, sc);
    if (sc === 'class') {
      var ct = !lb ? DEFAULT_CLASS_TITLE : (/스펠링비\s*$/.test(lb) ? lb : lb + ' 스펠링비');
      return {
        scope: 'class', isClass: true, label: lb, badge: '반별 대회',
        title: ct, winnerTitle: ct + ' 우승!',
        kicker: 'CHAEUM CLASS SPELLING BEE', defaultTitle: DEFAULT_CLASS_TITLE,
        placeholder: '예: Cornell반', max: 18
      };
    }
    var at = lb || DEFAULT_ACADEMY_TITLE;
    var wt = /챔피언십\s*$/.test(at) ? at.replace(/\s*챔피언십\s*$/, '').trim() + ' 챔피언!' : at + ' 챔피언!';
    return {
      scope: 'academy', isClass: false, label: lb, badge: '학원 대회',
      title: at, winnerTitle: wt,
      kicker: 'CHAEUM SPELLING BEE CHAMPIONSHIP', defaultTitle: DEFAULT_ACADEMY_TITLE,
      placeholder: '예: 제1회 · 2027 겨울방학', max: 24
    };
  }

  /* ---------- 경기 규칙 (서바이벌 | 다득점) ---------- */
  var ROUND_OPTIONS = [5, 10, 15, 20];
  function cleanMode(m) { return m === 'score' ? 'score' : 'survival'; }
  function cleanRounds(n) { n = +n; return ROUND_OPTIONS.indexOf(n) >= 0 ? n : 10; }
  function modeInfo(gameMode, totalRounds) {
    var md = cleanMode(gameMode), tr = cleanRounds(totalRounds);
    if (md === 'score') {
      return {
        mode: 'score', isScore: true, label: '다득점', badge: '다득점', totalRounds: tr,
        rule: '틀려도 탈락 없이 · 정답 많은 순', sub: '다득점 · ' + tr + '라운드 · 정답 많은 순!',
        winTitle: '다득점 시상식'
      };
    }
    return {
      mode: 'survival', isScore: false, label: '서바이벌', badge: '서바이벌', totalRounds: tr,
      rule: '틀리면 탈락 · 최후의 1인', sub: '서바이벌 · 최후의 1인', winTitle: '최후의 1인!'
    };
  }

  function levels() { return DATA.levels || []; }
  function levelById(id) {
    var ls = levels();
    for (var i = 0; i < ls.length; i++) if (ls[i].id === id) return ls[i];
    return null;
  }
  function setCountOf(levelId) { var lv = levelById(levelId); return lv ? lv.sets.length : 0; }
  function wordCountOf(levelId) { var lv = levelById(levelId); return lv ? lv.count : 0; }

  /* Set from~to (1-based, 양끝 포함)의 단어 펼친 목록 [{w,m,s}] */
  function rangeWords(levelId, from, to) {
    var lv = levelById(levelId);
    if (!lv) return [];
    var n = lv.sets.length;
    var a = clamp(from || 1, 1, n), b = clamp(to || n, 1, n);
    if (a > b) { var t = a; a = b; b = t; }
    var out = [];
    for (var s = a; s <= b; s++) {
      var arr = lv.sets[s - 1] || [];
      for (var i = 0; i < arr.length; i++) out.push({ w: arr[i][0], m: arr[i][1], s: s });
    }
    return out;
  }
  function rangeCount(levelId, from, to) { return rangeWords(levelId, from, to).length; }

  function shuffle(arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  /* 같은 라운드에서 n명에게 서로 다른 단어를 뽑아 줌. 각자 이미 본 단어(seenSet)는 뒤로 미룸. */
  function pickWords(pool, n, seenSet) {
    if (!pool.length || n <= 0) return [];
    var seen = seenSet || {};
    var fresh = [], old = [];
    for (var i = 0; i < pool.length; i++) {
      if (seen[norm(pool[i].w)]) old.push(pool[i]); else fresh.push(pool[i]);
    }
    var out = shuffle(fresh);
    if (out.length < n) out = out.concat(shuffle(old));
    // 같은 라운드 안에서 단어가 겹치지 않게 앞에서부터 n개 (풀이 모자라면 어쩔 수 없이 반복)
    var uniq = [], used = {}, rest = [];
    for (var k = 0; k < out.length; k++) {
      var key = norm(out[k].w);
      if (!used[key] && uniq.length < n) { used[key] = 1; uniq.push(out[k]); }
      else rest.push(out[k]);
    }
    var q = 0;
    while (uniq.length < n && rest.length) uniq.push(rest[q++ % rest.length]);
    return uniq;
  }

  /* ---------- 팀 ---------- */
  function teamDef(id) {
    var ts = CFG.teams || [];
    for (var i = 0; i < ts.length; i++) if (ts[i].id === id) return ts[i];
    return null;
  }
  function teamList(n) { return (CFG.teams || []).slice(0, n || 0); }
  function teamLabel(id) {
    var t = teamDef(id);
    return t ? (t.emoji + ' ' + t.name) : '';
  }
  /* 입장 순서(slot)대로 빨강 → 파랑 → 초록 → 노랑 라운드로빈 */
  function assignTeamsRoundRobin(players, teamCount) {
    if (!teamCount) { players.forEach(function (p) { p.team = -1; }); return; }
    var ordered = players.slice().sort(function (a, b) { return (a.slot || 0) - (b.slot || 0); });
    ordered.forEach(function (p, i) { p.team = i % teamCount; });
  }
  function leastFilledTeam(players, teamCount) {
    var cnt = [];
    for (var i = 0; i < teamCount; i++) cnt.push(0);
    players.forEach(function (p) { if (p.team >= 0 && p.team < teamCount) cnt[p.team]++; });
    var best = 0;
    for (var k = 1; k < teamCount; k++) if (cnt[k] < cnt[best]) best = k;
    return best;
  }
  function teamStats(players, teamCount) {
    if (!teamCount) return null;
    var out = teamList(teamCount).map(function (t) {
      return { id: t.id, name: t.name, short: t.short, emoji: t.emoji, color: t.color, bg: t.bg, alive: 0, total: 0, aliveNames: [] };
    });
    players.forEach(function (p) {
      if (p.team >= 0 && out[p.team]) {
        out[p.team].total++;
        if (p.alive) { out[p.team].alive++; out[p.team].aliveNames.push(p.name); }
      }
    });
    return out;
  }

  /* ---------- 설정 해석/URL ---------- */
  function isValidLevel(id) { return !!levelById(id); }
  function normalizeConfig(raw) {
    raw = raw || {};
    var lv = levelById(raw.levelId) || levels()[0] || null;
    var levelId = lv ? lv.id : 'basic1';
    var n = lv ? lv.sets.length : 1;
    var from = clamp(raw.from || 1, 1, n);
    var to = clamp(raw.to || n, 1, n);
    if (from > to) { var t = from; from = to; to = t; }
    var time = +(raw.time || 0);
    var okTime = (CFG.times || []).some(function (x) { return x.v === time; });
    if (!okTime) time = CFG.defaultTime || 20;
    var tc = +(raw.teamCount || 0);
    if ([0, 2, 3, 4].indexOf(tc) < 0) tc = 0;
    var scope = cleanScope(raw.scope);
    var label = cleanLabel(raw.label, scope);
    var gameMode = cleanMode(raw.gameMode);
    var totalRounds = cleanRounds(raw.totalRounds);
    var phonicsBlank = (raw.phonicsBlank === true || raw.phonicsBlank === 1 || raw.phonicsBlank === '1' || raw.phonicsBlank === 'true');
    return { levelId: levelId, from: from, to: to, time: time, teamCount: tc, scope: scope, label: label, gameMode: gameMode, totalRounds: totalRounds, phonicsBlank: phonicsBlank };
  }
  function parseQuery(search) {
    var p = new URLSearchParams(search || '');
    return normalizeConfig({
      levelId: p.get('level') || undefined,
      from: p.get('from') || undefined,
      to: p.get('to') || undefined,
      time: p.get('time') || undefined,
      teamCount: p.get('team') != null ? p.get('team') : undefined,
      scope: p.get('scope') || undefined,
      label: p.get('label') != null ? p.get('label') : undefined,
      gameMode: p.get('mode') || undefined,
      totalRounds: p.get('rounds') || undefined,
      phonicsBlank: p.get('phonics') != null ? p.get('phonics') : undefined
    });
  }
  function configQuery(cfg, room) {
    var c = normalizeConfig(cfg);
    var q = '';
    if (room) q += 'room=' + encodeURIComponent(room) + '&';
    q += 'level=' + encodeURIComponent(c.levelId) + '&from=' + c.from + '&to=' + c.to +
      '&time=' + c.time + '&team=' + c.teamCount +
      '&scope=' + c.scope;
    if (c.label) q += '&label=' + encodeURIComponent(c.label);
    q += '&mode=' + c.gameMode;
    if (c.gameMode === 'score') q += '&rounds=' + c.totalRounds;
    if (c.phonicsBlank) q += '&phonics=1';
    return q;
  }

  /* 벌집(허니컴) 띠 — 상단/하단 장식용 SVG 생성 (pointy-top 육각형 2줄 + 톱니 1줄) */
  function honeycomb(svgEl, opt) {
    if (!svgEl) return;
    opt = opt || {};
    var R = opt.R || 22;
    var W = opt.width || 1200;
    var mode = opt.mode || 'top';
    var color = opt.color || '#F5E03C';
    var alpha = opt.alpha == null ? 1 : +opt.alpha;
    var w = Math.sqrt(3) * R, vstep = 1.5 * R;
    var height = Math.round(R * 5);
    var ns = 'http://www.w3.org/2000/svg';
    svgEl.setAttribute('viewBox', '0 0 ' + W + ' ' + height);
    svgEl.setAttribute('preserveAspectRatio', 'xMidY' + (mode === 'top' ? 'Min' : 'Max') + ' slice');
    var g = document.createElementNS(ns, 'g');
    if (mode === 'bottom') g.setAttribute('transform', 'translate(0,' + height + ') scale(1,-1)');
    var r2 = R - (opt.gap == null ? 2.4 : opt.gap);
    var w2 = Math.sqrt(3) * r2;
    for (var row = 0; row < 3; row++) {
      var cy = R + row * vstep;
      var offset = (row % 2) ? w / 2 : 0;
      for (var i = -1; i * w + offset < W + w; i++) {
        if (row === 2 && (i % 2 !== 0)) continue;          // 톱니 줄: 한 칸 걸러
        var cx = i * w + offset;
        var pts = [
          [cx, cy - r2], [cx + w2 / 2, cy - r2 / 2], [cx + w2 / 2, cy + r2 / 2],
          [cx, cy + r2], [cx - w2 / 2, cy + r2 / 2], [cx - w2 / 2, cy - r2 / 2]
        ].map(function (p) { return p[0].toFixed(1) + ',' + p[1].toFixed(1); }).join(' ');
        var poly = document.createElementNS(ns, 'polygon');
        poly.setAttribute('points', pts);
        poly.setAttribute('fill', color);
        poly.setAttribute('fill-opacity', (row === 2 ? alpha * 0.72 : alpha).toFixed(3));
        g.appendChild(poly);
      }
    }
    while (svgEl.firstChild) svgEl.removeChild(svgEl.firstChild);
    svgEl.appendChild(g);
  }

  global.ChaeumBeeCore = {
    honeycomb: honeycomb,
    esc: esc, norm: norm, clamp: clamp,
    levels: levels, levelById: levelById, setCountOf: setCountOf, wordCountOf: wordCountOf,
    rangeWords: rangeWords, rangeCount: rangeCount, shuffle: shuffle, pickWords: pickWords,
    teamDef: teamDef, teamList: teamList, teamLabel: teamLabel,
    assignTeamsRoundRobin: assignTeamsRoundRobin, leastFilledTeam: leastFilledTeam, teamStats: teamStats,
    normalizeConfig: normalizeConfig, parseQuery: parseQuery, configQuery: configQuery,
    cleanScope: cleanScope, cleanLabel: cleanLabel, scopeInfo: scopeInfo,
    DEFAULT_ACADEMY_TITLE: DEFAULT_ACADEMY_TITLE, DEFAULT_CLASS_TITLE: DEFAULT_CLASS_TITLE,
    cleanMode: cleanMode, cleanRounds: cleanRounds, modeInfo: modeInfo, ROUND_OPTIONS: ROUND_OPTIONS
  };
})(window);
