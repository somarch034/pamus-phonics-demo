/* 채움 게임관 2호 · 단어·그림 짝 맞추기 — 솔로/보드 공용 순수 헬퍼 (0 deps) */
(function (global) {
  'use strict';
  var DATA = global.CHAEUM_MATCH_DATA || { decks: [] };
  var CFG = global.CHAEUM_MATCH || {};

  function shuffle(a) {
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  function decks() { return DATA.decks || []; }
  function deckById(id) {
    var all = decks();
    for (var i = 0; i < all.length; i++) if (all[i].id === id) return all[i];
    return all[0];
  }
  function groupDecks(group) {
    return decks().filter(function (d) { return d.group === group; });
  }
  function diffById(id) {
    var list = CFG.difficulties || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return list[1] || list[0];
  }
  function fitClass(text) {
    var n = String(text || '').length;
    if (n <= 4) return 't1';
    if (n <= 7) return 't2';
    if (n <= 11) return 't3';
    if (n <= 16) return 't4';
    return 't5';
  }
  /* 쉬움 힌트용 : 첫 글자만 보여주고 나머지는 빈칸 (pig → p _ _) */
  function maskWord(text) {
    var s = String(text || '');
    if (!s) return '';
    var out = s[0];
    for (var i = 1; i < s.length; i++) out += (s[i] === ' ' || s[i] === '-') ? s[i] : ' _';
    return out;
  }
  /* 덱에서 pairsWanted 쌍을 뽑아 카드 2×N장을 섞어 돌려줍니다. (덱이 작으면 있는 만큼) */
  function buildRound(deck, pairsWanted) {
    var pool = shuffle(deck.items.slice());
    var n = Math.max(1, Math.min(pairsWanted || 8, pool.length));
    var picked = pool.slice(0, n);
    var cards = [];
    picked.forEach(function (it, k) {
      cards.push({ pairId: k, kind: 'text', item: it });
      cards.push({ pairId: k, kind: 'pic', item: it });
    });
    shuffle(cards);
    cards.forEach(function (c, i) { c.i = i; c.state = 'down'; c.matchedBy = null; });
    return { cards: cards, totalPairs: n };
  }
  function teamDefs(teamCount) {
    return (CFG.teams || []).slice(0, teamCount || 0);
  }
  function teamDef(i) {
    return (CFG.teams || [])[i] || null;
  }
  function teamLabel(i) {
    var t = teamDef(i);
    return t ? (t.emoji + ' ' + t.name) : '';
  }
  /* 인원이 가장 적은 팀(동점이면 앞 팀) → 새로 들어온 학생을 고르게 배정 */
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
  /* 순서대로 팀 개수만큼 돌아가며 배정 (로스터/팀 수 변경 시) */
  function assignTeamsRoundRobin(players, teamCount) {
    (players || []).forEach(function (p, i) { p.team = teamCount ? (i % teamCount) : -1; });
  }
  /* 팀별 합계 점수 */
  function teamScores(players, teamCount) {
    var out = [];
    for (var t = 0; t < (teamCount || 0); t++) out.push({ team: t, score: 0 });
    (players || []).forEach(function (p) {
      if (p.team >= 0 && p.team < out.length) out[p.team].score += (p.score || 0);
    });
    return out;
  }

  global.ChaeumMatchCore = {
    shuffle: shuffle, decks: decks, deckById: deckById, groupDecks: groupDecks,
    diffById: diffById, fitClass: fitClass, maskWord: maskWord,
    buildRound: buildRound, teamDefs: teamDefs, teamDef: teamDef, teamLabel: teamLabel,
    leastFilledTeam: leastFilledTeam, assignTeamsRoundRobin: assignTeamsRoundRobin,
    teamScores: teamScores
  };
})(window);
