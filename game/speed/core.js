/* 채움 게임관 · 스피드 단어 만들기 — 공용 순수 헬퍼 (0 deps · 솔로/폰/보드/선생님 공유) */
(function (global) {
  'use strict';
  var DATA = global.CHAEUM_SPEED_DATA || { decks: [], groups: [] };
  var CFG = global.CHAEUM_SPEED || {};
  var ALPHA = 'abcdefghijklmnopqrstuvwxyz'.split('');

  function shuffle(a) {
    var arr = a.slice();
    for (var i = arr.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    }
    return arr;
  }
  function norm(s) { return String(s == null ? '' : s).trim().toLowerCase(); }
  function decks() { return DATA.decks || []; }
  function groups() { return DATA.groups || []; }
  function deckById(id) {
    var all = decks();
    for (var i = 0; i < all.length; i++) if (all[i].id === id) return all[i];
    return all[0];
  }
  function groupById(id) {
    var gs = groups();
    for (var i = 0; i < gs.length; i++) if (gs[i].id === id) return gs[i];
    return gs[0] || null;
  }
  function groupDecks(group) {
    return decks().filter(function (d) { return d.group === group; });
  }

  /* 단어 → 스마트 셔플 카드 풀 (단어 알파벳 + 헷갈리지 않는 방해 알파벳) */
  function buildPool(word) {
    var w = String(word || '').toLowerCase().replace(/[^a-z]/g, '');
    var letters = w.split('');
    var inWord = {};
    letters.forEach(function (c) { inWord[c] = 1; });
    var extras = shuffle(ALPHA.filter(function (c) { return !inWord[c]; }));
    var dn = letters.length <= 4 ? 5 : (letters.length <= 7 ? 6 : 8);
    var pool = shuffle(letters.concat(extras.slice(0, dn)));
    return pool.map(function (ch, i) { return { id: i, ch: ch }; });
  }

  /* 라운드 단어 순서: 덱을 섞어 n개 (소진하면 다시 섞고, 바로 앞 단어와 겹치지 않게) */
  function buildQueue(items, n) {
    var src = (items || []).slice();
    var out = [];
    if (!src.length) return out;
    var bag = shuffle(src);
    var lastKey = null;
    while (out.length < n) {
      if (!bag.length) bag = shuffle(src);
      var idx = 0;
      if (bag.length > 1 && norm(bag[0].w) === lastKey) idx = 1;
      var it = bag.splice(idx, 1)[0];
      out.push(it);
      lastKey = norm(it.w);
    }
    return out;
  }

  /* ---------- 팀 ---------- */
  function teamDefs(teamCount) { return (CFG.teams || []).slice(0, teamCount || 0); }
  function teamDef(i) { return (CFG.teams || [])[i] || null; }
  function teamLabel(i) { var t = teamDef(i); return t ? (t.emoji + ' ' + t.name) : ''; }
  function leastFilledTeam(players, teamCount, exceptId) {
    if (!teamCount) return -1;
    var cnt = [];
    for (var t = 0; t < teamCount; t++) cnt.push(0);
    (players || []).forEach(function (p) {
      if (p.id === exceptId) return;
      if (p.team >= 0 && p.team < teamCount) cnt[p.team]++;
    });
    var best = 0;
    for (var k = 1; k < teamCount; k++) if (cnt[k] < cnt[best]) best = k;
    return best;
  }
  function assignTeamsRoundRobin(players, teamCount) {
    (players || []).forEach(function (p, i) { p.team = teamCount ? (i % teamCount) : -1; });
  }
  function teamScores(players, teamCount) {
    var out = [];
    for (var t = 0; t < (teamCount || 0); t++) out.push({ team: t, score: 0 });
    (players || []).forEach(function (p) {
      if (p.team >= 0 && p.team < out.length) out[p.team].score += (p.score || 0);
    });
    return out;
  }

  /* 알파벳 타일 그리드 열 수 — 기본 3열(3×3), 카드가 10장 이상으로 많을 때만 4~5열 (스크롤 0 유지) */
  function gridCols(n) { return n <= 9 ? 3 : (n <= 16 ? 4 : 5); }

  /* 알파벳 카드 글자 크기 보조 (긴 단어일수록 작게) */
  function slotSizeClass(n) {
    if (n <= 4) return 's1';
    if (n <= 6) return 's2';
    if (n <= 8) return 's3';
    if (n <= 11) return 's4';
    return 's5';
  }

  global.ChaeumSpeedCore = {
    shuffle: shuffle, norm: norm,
    decks: decks, groups: groups, deckById: deckById, groupById: groupById, groupDecks: groupDecks,
    buildPool: buildPool, buildQueue: buildQueue, gridCols: gridCols,
    teamDefs: teamDefs, teamDef: teamDef, teamLabel: teamLabel,
    leastFilledTeam: leastFilledTeam, assignTeamsRoundRobin: assignTeamsRoundRobin, teamScores: teamScores,
    slotSizeClass: slotSizeClass
  };
})(window);
