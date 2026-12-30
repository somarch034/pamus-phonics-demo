/* 채움 플레이그라운드 · 시한폭탄 돌리기 — 공용 순수 헬퍼 + 몽글몽글 손그림 SVG
   (0 deps · 솔로/폰/보드/선생님 공유 · 0원 · AI 0회) */
(function (global) {
  'use strict';
  var DATA = global.CHAEUM_BOMB_DATA || { decks: [], groups: [] };
  var CFG = global.CHAEUM_BOMB || {};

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

  /* 단어 주머니 — 덱을 섞어 뽑되, 방금 나온 단어(최근 4개)는 피해서 다시 출제 */
  function makeBag(items) {
    var src = (items || []).slice();
    var bag = [], recent = [];
    var maxRecent = Math.min(4, Math.max(0, src.length - 1));
    return {
      size: function () { return src.length; },
      next: function () {
        if (!src.length) return null;
        if (!bag.length) bag = shuffle(src);
        var pick = 0;
        for (var i = 0; i < bag.length; i++) {
          if (recent.indexOf(norm(bag[i].w)) < 0) { pick = i; break; }
        }
        var it = bag.splice(pick, 1)[0];
        recent.push(norm(it.w));
        while (recent.length > maxRecent) recent.shift();
        return it;
      }
    };
  }

  /* ---------- 폭탄 도화선 길이 (ms) ---------- */
  function fuseMs(fuseKey) {
    var r = (CFG.fuseRange || {})[fuseKey] || (CFG.fuseRange || {}).rand || [12, 25];
    var sec = r[0] + Math.random() * (r[1] - r[0]);
    return Math.round(sec * 1000);
  }
  function fuseLabel(fuseKey) {
    return (CFG.fuseLabel || {})[fuseKey] || '랜덤 12~25초';
  }

  /* ---------- 🎤 발음 매칭 (Web Speech API 결과 → 정답 여부) ---------- */
  function cleanSpeech(s) {
    return String(s == null ? '' : s).toLowerCase().replace(/[^a-z' ]+/g, ' ').replace(/\s+/g, ' ').trim();
  }
  /* 대소문자·기호를 무시하고, "apple" 처럼 단어 한 토큰이 정확히 일치할 때만 통과.
     (maxAlternatives = 3 이라서 엉뚱한 오인식이 섞여도 정답 단어가 정확히 들렸을 때만 패스!
      iOS Safari 의 interimResults 중간 결과도 그대로 matchAlternatives 로 검사해요.) */
  function speechMatches(word, transcript) {
    var w = String(word == null ? '' : word).toLowerCase().replace(/[^a-z']/g, '');
    if (!w) return false;
    var t = cleanSpeech(transcript);
    if (!t) return false;
    if (t.replace(/ /g, '') === w) return true;
    var toks = t.split(' ');
    for (var i = 0; i < toks.length; i++) {
      var tk = toks[i].replace(/^'+|'+$/g, '');
      if (tk === w) return true;
    }
    return false;
  }
  /* alts: ['apple', 'apples'] 같은 인식 후보 배열 → { ok, heard } */
  function matchAlternatives(word, alts) {
    var list = (alts || []).map(function (a) { return String(a == null ? '' : a); }).filter(Boolean);
    for (var i = 0; i < list.length; i++) {
      if (speechMatches(word, list[i])) return { ok: true, heard: list[i], matched: list[i] };
    }
    return { ok: false, heard: list[0] || '' };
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
  /* 팀 점수 = 폭탄이 터진 횟수(booms, 적을수록 좋아요!) 와 패스 수(passes) */
  function teamStats(players, teamCount) {
    var out = [];
    for (var t = 0; t < (teamCount || 0); t++) out.push({ team: t, booms: 0, passes: 0, members: [] });
    (players || []).forEach(function (p) {
      if (p.team >= 0 && p.team < out.length) {
        out[p.team].booms += (p.booms || 0);
        out[p.team].passes += (p.passes || 0);
        out[p.team].members.push(p.name);
      }
    });
    return out;
  }
  /* 순위: 폭탄 덜 터진 순 → 패스 많은 순 → 이름 순 */
  function rankPlayers(players) {
    return (players || []).slice().sort(function (a, b) {
      if ((a.booms || 0) !== (b.booms || 0)) return (a.booms || 0) - (b.booms || 0);
      if ((a.passes || 0) !== (b.passes || 0)) return (b.passes || 0) - (a.passes || 0);
      return String(a.name).localeCompare(String(b.name));
    });
  }
  function rankTeams(players, teamCount) {
    return teamStats(players, teamCount).sort(function (a, b) {
      if (a.booms !== b.booms) return a.booms - b.booms;
      if (a.passes !== b.passes) return b.passes - a.passes;
      return a.team - b.team;
    });
  }

  /* ======================================================================
     🎨 몽글몽글 손그림 SVG — 폭탄 & 펑! 구름 (게임 그림은 전부 SVG!)
     ====================================================================== */
  var _seq = 0;
  function bombSvg(opts) {
    opts = opts || {};
    var uid = 'bmb' + (++_seq);
    var cls = 'bomb-art' + (opts.cls ? ' ' + opts.cls : '');
    return '' +
      '<svg class="' + cls + '" viewBox="0 0 220 220" role="img" aria-label="시한폭탄">' +
        '<defs>' +
          '<radialGradient id="' + uid + 'g" cx="50%" cy="50%" r="50%">' +
            '<stop offset="0%" stop-color="#FFB38F" stop-opacity=".78"/>' +
            '<stop offset="48%" stop-color="#FF9C7C" stop-opacity=".42"/>' +
            '<stop offset="100%" stop-color="#FF8F73" stop-opacity="0"/>' +
          '</radialGradient>' +
          '<radialGradient id="' + uid + 'b" cx="36%" cy="28%" r="82%">' +
            '<stop offset="0%" stop-color="#9A88A8"/>' +
            '<stop offset="46%" stop-color="#71608A"/>' +
            '<stop offset="100%" stop-color="#544566"/>' +
          '</radialGradient>' +
          '<radialGradient id="' + uid + 's" cx="50%" cy="50%" r="50%">' +
            '<stop offset="0%" stop-color="#FFF3B0" stop-opacity=".95"/>' +
            '<stop offset="100%" stop-color="#FFE08A" stop-opacity="0"/>' +
          '</radialGradient>' +
        '</defs>' +
        /* 빨갛게 달아오르는 몽글 후광 — CSS 가 타이밍에 맞춰 쿵쿵 뛰게 함 */
        '<circle class="bom-glow" cx="110" cy="130" r="104" fill="url(#' + uid + 'g)"/>' +
        /* 폭신한 그림자 */
        '<ellipse cx="110" cy="208" rx="64" ry="9.5" fill="#8A6E5B" opacity=".16"/>' +
        /* 도화선 (꼬불꼬불) */
        '<path class="bom-fuse" d="M148 62 C 170 50, 182 38, 176 20" fill="none" stroke="#8A6E5B" stroke-width="9" stroke-linecap="round"/>' +
        '<path d="M150 60 C 168 49, 177 39, 173 24" fill="none" stroke="#C9AD94" stroke-width="3.4" stroke-linecap="round" opacity=".85"/>' +
        /* 반짝이는 불꽃 (도화선 끝) */
        '<g class="bom-spark" transform="translate(176 18)">' +
          '<circle class="bom-spark-glow" r="24" fill="url(#' + uid + 's)"/>' +
          '<path d="M0 -16 L4.6 -4.6 L16 0 L4.6 4.6 L0 16 L-4.6 4.6 L-16 0 L-4.6 -4.6 Z" fill="#FFC93C" stroke="#E3AE45" stroke-width="2.6" stroke-linejoin="round"/>' +
          '<circle r="6.2" fill="#FF8F73"/>' +
          '<circle r="2.8" fill="#FFF6D6"/>' +
        '</g>' +
        /* 고리 캡 */
        '<g transform="rotate(32 150 64)">' +
          '<rect x="126" y="48" width="48" height="25" rx="12" fill="#C7A78E" stroke="#8A6E5B" stroke-width="6"/>' +
          '<path d="M134 55 q9 -4 18 -2" fill="none" stroke="#FFFFFF" stroke-width="4" stroke-linecap="round" opacity=".65"/>' +
        '</g>' +
        /* 동글동글 몸통 — 코코아-자두빛 말랑 몸 */
        '<circle cx="110" cy="130" r="71" fill="url(#' + uid + 'b)" stroke="#4B3E5C" stroke-width="7"/>' +
        /* 반짝 하이라이트 */
        '<path d="M63 107 q9 -31 40 -38" fill="none" stroke="#FFFFFF" stroke-width="10" stroke-linecap="round" opacity=".5"/>' +
        '<circle cx="56" cy="121" r="5" fill="#FFFFFF" opacity=".45"/>' +
        /* 발그레 볼 */
        '<ellipse class="bom-cheek" cx="74" cy="152" rx="13" ry="7.8" fill="#FFAFC5" opacity=".9"/>' +
        '<ellipse class="bom-cheek" cx="146" cy="152" rx="13" ry="7.8" fill="#FFAFC5" opacity=".9"/>' +
        /* 초롱초롱 눈 */
        '<g class="bom-eyes">' +
          '<ellipse cx="87" cy="132" rx="8.8" ry="11.2" fill="#2E2438"/>' +
          '<ellipse cx="133" cy="132" rx="8.8" ry="11.2" fill="#2E2438"/>' +
          '<circle cx="90.4" cy="127.6" r="3.3" fill="#FFFFFF"/>' +
          '<circle cx="136.4" cy="127.6" r="3.3" fill="#FFFFFF"/>' +
          '<circle cx="84" cy="136.4" r="1.6" fill="#FFFFFF" opacity=".85"/>' +
          '<circle cx="130" cy="136.4" r="1.6" fill="#FFFFFF" opacity=".85"/>' +
        '</g>' +
        /* 방긋 입 */
        '<path d="M101 150 q9 9.5 18 0" fill="none" stroke="#2E2438" stroke-width="4.4" stroke-linecap="round"/>' +
        '<ellipse cx="110" cy="157.6" rx="5.2" ry="3.2" fill="#FF8FA8" opacity=".9"/>' +
        /* 두근두근 손가락 */
        '<path d="M42 150 q-9 -5 -12 -15" fill="none" stroke="#4B3E5C" stroke-width="8" stroke-linecap="round"/>' +
        '<path d="M178 150 q9 -5 12 -15" fill="none" stroke="#4B3E5C" stroke-width="8" stroke-linecap="round"/>' +
      '</svg>';
  }

  function starPts(cx, cy, n, r1, r2) {
    var pts = [];
    for (var i = 0; i < n * 2; i++) {
      var a = Math.PI * i / n - Math.PI / 2;
      var r = (i % 2 === 0) ? r1 : r2;
      pts.push((cx + Math.cos(a) * r).toFixed(1) + ',' + (cy + Math.sin(a) * r).toFixed(1));
    }
    return pts.join(' ');
  }

  /* 💥 펑!! — 무섭지 않은 몽글몽글 구름 폭발 (100% 손그림 SVG · 이모지 0) */
  function puffSvg(opts) {
    opts = opts || {};
    var uid = 'puf' + (++_seq);
    var cls = 'puff-art' + (opts.cls ? ' ' + opts.cls : '');
    var label = opts.label == null ? '펑!' : opts.label;
    return '' +
      '<svg class="' + cls + '" viewBox="0 0 280 240" role="img" aria-label="펑!">' +
        '<defs>' +
          '<radialGradient id="' + uid + 'a" cx="42%" cy="34%" r="80%">' +
            '<stop offset="0%" stop-color="#FFF4C9"/>' +
            '<stop offset="100%" stop-color="#FFC93C"/>' +
          '</radialGradient>' +
          '<radialGradient id="' + uid + 'b" cx="42%" cy="32%" r="80%">' +
            '<stop offset="0%" stop-color="#FFFDF4"/>' +
            '<stop offset="100%" stop-color="#FFE2C4"/>' +
          '</radialGradient>' +
        '</defs>' +
        /* 바깥 콤콤 별 폭발 */
        '<polygon points="' + starPts(140, 122, 13, 128, 92) + '" fill="url(#' + uid + 'a)" stroke="#8A6E5B" stroke-width="7" stroke-linejoin="round"/>' +
        /* 포근구름 (한 덩어리 손그림 구름 · 속 선 없이 깔끔하게) */
        '<g transform="translate(35 42) scale(3.5)">' +
          '<path d="M11 38C5 38 1 33.6 1 28.4c0-4.8 3.6-8.7 8.4-9.1C10.6 13 15.6 8 22 8c4.4-5.2 13-5.5 17.4.4 5.6-1.2 11.8 1.8 13 7.4 5.2.4 9.6 4.6 9.6 10.2 0 5.6-4.2 10.4-10.2 10.4z" fill="url(#' + uid + 'b)" stroke="#8A6E5B" stroke-width="1.9" stroke-linejoin="round"/>' +
          '<path d="M16 15q4-5 11-6" fill="none" stroke="#FFFFFF" stroke-width="2.2" stroke-linecap="round" opacity=".9"/>' +
        '</g>' +
        /* 펑! 글자 */
        '<text x="140" y="145" text-anchor="middle" font-family="Jua, Pretendard, sans-serif" font-size="68" fill="#FF8F73" stroke="#8A6E5B" stroke-width="7" stroke-linejoin="round" paint-order="stroke" style="letter-spacing:-1px">' + label + '</text>' +
        /* 반짝이 별가루 */
        '<path d="M32 46 l2.6 6 6 2.6 -6 2.6 -2.6 6 -2.6 -6 -6 -2.6 6 -2.6 z" fill="#FFE08A" stroke="#E3AE45" stroke-width="1.6" stroke-linejoin="round"/>' +
        '<path d="M248 54 l2.2 5 5 2.2 -5 2.2 -2.2 5 -2.2 -5 -5 -2.2 5 -2.2 z" fill="#FFD3C2" stroke="#E3AE45" stroke-width="1.4" stroke-linejoin="round"/>' +
        '<circle cx="250" cy="176" r="6" fill="#BFE3FF" stroke="#8A6E5B" stroke-width="2.4"/>' +
        '<circle cx="30" cy="170" r="5" fill="#FFC9D8" stroke="#8A6E5B" stroke-width="2.4"/>' +
      '</svg>';
  }

  /* 🏆 우승 트로피 손그림 SVG (우승 모달 아트워크) */
  function trophySvg(opts) {
    opts = opts || {};
    var cls = 'trophy-art' + (opts.cls ? ' ' + opts.cls : '');
    return '' +
      '<svg class="' + cls + '" viewBox="0 0 140 140" role="img" aria-label="우승 트로피">' +
        '<ellipse cx="70" cy="130" rx="40" ry="6" fill="#8A6E5B" opacity=".16"/>' +
        '<path d="M40 24 h60 v22 c0 19 -13 33 -30 33 s-30 -14 -30 -33 z" fill="#FFD65C" stroke="#8A6E5B" stroke-width="5.5" stroke-linejoin="round"/>' +
        '<path d="M40 30 h-14 c0 16 6 26 18 28" fill="none" stroke="#8A6E5B" stroke-width="5.5" stroke-linecap="round"/>' +
        '<path d="M100 30 h14 c0 16 -6 26 -18 28" fill="none" stroke="#8A6E5B" stroke-width="5.5" stroke-linecap="round"/>' +
        '<rect x="60" y="78" width="20" height="18" fill="#FFC93C" stroke="#8A6E5B" stroke-width="5"/>' +
        '<rect x="44" y="96" width="52" height="16" rx="7" fill="#FFB84D" stroke="#8A6E5B" stroke-width="5.5"/>' +
        '<path d="M52 30 q4 -8 13 -9" fill="none" stroke="#FFFFFF" stroke-width="5" stroke-linecap="round" opacity=".8"/>' +
        '<path d="M70 40 l4.6 9.2 10.2 1.5 -7.4 7.2 1.8 10.2 -9.2 -4.8 -9.2 4.8 1.8 -10.2 -7.4 -7.2 10.2 -1.5 z" fill="#FFF6D6" stroke="#E3AE45" stroke-width="2.4" stroke-linejoin="round"/>' +
      '</svg>';
  }

  global.ChaeumBombCore = {
    shuffle: shuffle, norm: norm,
    decks: decks, groups: groups, deckById: deckById, groupById: groupById, groupDecks: groupDecks,
    makeBag: makeBag, fuseMs: fuseMs, fuseLabel: fuseLabel,
    cleanSpeech: cleanSpeech, speechMatches: speechMatches, matchAlternatives: matchAlternatives,
    teamDefs: teamDefs, teamDef: teamDef, teamLabel: teamLabel,
    leastFilledTeam: leastFilledTeam, assignTeamsRoundRobin: assignTeamsRoundRobin,
    teamStats: teamStats, rankPlayers: rankPlayers, rankTeams: rankTeams,
    bombSvg: bombSvg, puffSvg: puffSvg, trophySvg: trophySvg
  };
})(window);
