/* ==========================================================================
   채움 스펠링비 챔피언십 · Spelling Bee 5×5 서바이벌 — 실시간 칠판 보드 (HOST)
   /game/bee/board/?level=basic1&from=1&to=40&time=20&team=0&room=ABCD
   · 로비 5×5 = 참가자 명단(이름 + #4자리 코드 + 단계/Set 배지) → 코드로 입장하면 황금 글로우 + ✓ 입장 완료
   · 학생별 VOCA 단계·Set 범위 지정 (기본값은 위 전체 설정을 따라감, 타일을 눌러 수정)
   · localStorage(chaeum_bee_roster_v1)에 명단·코드·범위 영구 저장 + 학생별/전체 리셋
   · 라운드마다 생존자 전원에게 같은 제한시간 + 각자의 범위에서 서로 다른 랜덤 단어 → O 생존 / X 탈락
   · 정답 streak(연속 정답) · BGM 4트랙은 라운드 진행 중(!paused)에만 · room_closed 일괄 알림
   ========================================================================== */
(function () {
  'use strict';

  var DATA = window.CHAEUM_BEE_DATA;
  var CFG = window.CHAEUM_BEE;
  var CORE = window.ChaeumBeeCore;
  var SFX = window.ChaeumSfx;
  var RT = window.ChaeumRealtime;
  var PHON = window.ChaeumPhonics;   /* 🐣 파닉스 빈칸 모드 공용 도우미 */

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var esc = CORE.esc;
  var params = new URLSearchParams(location.search);
  var LS_KEY = 'chaeum_bee_board_v1';
  var LS_ROSTER = 'chaeum_bee_roster_v1';
  var LS_STEP = 'chaeum_bee_step';      // STEP 1 준비 모드 | STEP 2 대회 칠판 (sessionStorage)
  var LS_SAVES = 'chaeum_bee_saves_v1'; // 이름 붙인 저장 목록(반·선생님별 프리셋)
  var BGM_LS = 'chaeum_bee_bgm';
  var BGM_TRACK_LS = 'chaeum_bee_bgm_track';
  var MAX = CFG.maxPlayers || 25;
  var COLS = CFG.cols || 5, ROWS = CFG.rows || 5;

  /* ---------------------------------------------------------------- state */
  var B = {
    room: '', levelId: 'basic1', from: 1, to: 40, timeSec: 20, teamCount: 0,
    scope: 'academy', labels: { academy: '', 'class': '' },   // 대회 구분: 학원 대회 | 반별 대회
    gameMode: 'survival', totalRounds: 10,                   // 경기 규칙: survival 최후의 1인 | score 다득점
    phonicsBlank: false,        // 🐣 파닉스 빈칸 모드 — 학생 폰이 큰 보기 4개 터치로 답해요 (타이핑 0%)
    _lsPhonics: false, _urlPhonics: false,
    phase: 'lobby',             // lobby | round | reveal | winner
    round: 0, pool: [],
    roster: [],                 // [{rid, code, name, slot, levelId, from, to, custom}]
    players: [],                // {id, rid, code, name, slot, team, levelId, from, to, custom, alive, connected, answered, result, hasWord, correctCount, streak, eliminatedRound, seen, lastAnswer}
    current: {},                // pid -> { w, m, s }   (이번 라운드 개인 단어 — 비공개)
    roundEndsAt: 0, remainMs: 0, paused: false,
    winners: [], coWin: false, finale: false, ranking: [], finishEarly: false,
    rt: null, qrKey: '', goneTimers: {}, tickTimer: null, lastTickSec: -1,
    kickTarget: null, toastTimer: null, winnerTimer: null, cellMarks: {},
    bgmInit: false, applying: false,
    reEditRid: null, reDeleteArm: 0,
    roundStartedAt: 0, pausedAt: 0, finishArm: false, finishArmTimer: null,
    _urlScope: false, _lsScope: false, _urlMode: false, _lsMode: false,
    uiStep: 'setup',            // lobby 단계의 화면: setup(선생님 준비 모드) | hall(대회 열기 5×5 칠판)
    qrOpen: false,              // [📱 QR 열기] 전용 입장 창이 떠 있는지
    savedAt: 0, _lastRosterJson: '', _lastSettingsJson: '',
    activeSaveId: null, svDelId: null, svDelArm: 0
  };

  /* ---------------------------------------------------------------- helpers */
  function scopeInfo() { return CORE.scopeInfo(B.scope, B.labels[B.scope] || ''); }
  function modeInfo() { return CORE.modeInfo(B.gameMode, B.totalRounds); }
  function cfg() {
    return {
      levelId: B.levelId, from: B.from, to: B.to, time: B.timeSec, teamCount: B.teamCount,
      scope: B.scope, label: B.labels[B.scope] || '', gameMode: B.gameMode, totalRounds: B.totalRounds,
      phonicsBlank: !!B.phonicsBlank
    };
  }
  function scopeBadgeHTML(si) {
    return '<span class="scope-badge ' + si.scope + '"><svg class="sb-ico ico-academy" aria-hidden="true"><use href="#icoCrown"/></svg><svg class="sb-ico ico-class" aria-hidden="true"><use href="#icoClass"/></svg><b>' + esc(si.badge) + '</b></span>';
  }
  function modeBadgeHTML(mi) {
    return '<span class="mode-badge ' + mi.mode + '"><svg class="sb-ico ico-survival" aria-hidden="true"><use href="#icoShield"/></svg><svg class="sb-ico ico-score" aria-hidden="true"><use href="#icoStar"/></svg><b>' + esc(mi.badge) + '</b></span>';
  }
  function paintBadge(el, si) {
    if (!el) return;
    el.className = 'scope-badge ' + si.scope;
    var t = el.querySelector('b'); if (t) t.textContent = si.badge;
  }
  function paintModeBadge(el, mi) {
    if (!el) return;
    el.className = 'mode-badge ' + mi.mode;
    var t = el.querySelector('b'); if (t) t.textContent = mi.badge;
  }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function findPlayer(id) {
    for (var i = 0; i < B.players.length; i++) if (B.players[i].id === id) return B.players[i];
    return null;
  }
  function nameKey(s) { return String(s || '').trim().replace(/\s+/g, ' ').toLowerCase(); }
  function findPlayerByName(name, exceptId) {
    var key = nameKey(name); if (!key) return null;
    for (var i = 0; i < B.players.length; i++) {
      if (B.players[i].id !== exceptId && nameKey(B.players[i].name) === key) return B.players[i];
    }
    return null;
  }
  function playerBySlot(slot) {
    for (var i = 0; i < B.players.length; i++) if (B.players[i].slot === slot) return B.players[i];
    return null;
  }
  function playerByRid(rid) {
    if (!rid) return null;
    for (var i = 0; i < B.players.length; i++) if (B.players[i].rid === rid) return B.players[i];
    return null;
  }
  function findRosterByRid(rid) {
    for (var i = 0; i < B.roster.length; i++) if (B.roster[i].rid === rid) return B.roster[i];
    return null;
  }
  function findRosterByCode(code) {
    code = String(code || '').replace(/\D/g, '');
    if (code.length !== 4) return null;
    for (var i = 0; i < B.roster.length; i++) if (B.roster[i].code === code) return B.roster[i];
    return null;
  }
  function rosterBySlot(slot) {
    for (var i = 0; i < B.roster.length; i++) if (B.roster[i].slot === slot) return B.roster[i];
    return null;
  }
  function firstFreeSlot() {
    var used = {};
    B.roster.forEach(function (e) { used[e.slot] = 1; });
    B.players.forEach(function (p) { used[p.slot] = 1; });
    for (var s = 0; s < MAX; s++) if (!used[s]) return s;
    return -1;
  }
  function genRid() { return 'r' + Date.now().toString(36).slice(-5) + Math.random().toString(36).slice(2, 7); }
  function genCode() {
    for (var i = 0; i < 400; i++) {
      var c = String(1000 + Math.floor(Math.random() * 9000));
      if (!findRosterByCode(c)) return c;
    }
    for (var n = 1000; n <= 9999; n++) if (!findRosterByCode(String(n))) return String(n);
    return '4821';
  }
  function alivePlayers() { return B.players.filter(function (p) { return p.alive; }).sort(function (a, b) { return a.slot - b.slot; }); }
  function toast(msg, ms) {
    var t = $('#toast'); if (!t) return;
    t.textContent = msg; t.hidden = false;
    clearTimeout(B.toastTimer);
    B.toastTimer = setTimeout(function () { t.hidden = true; }, ms || 2000);
  }
  function levelNameOf(id) { var lv = CORE.levelById(id); return lv ? lv.name : ''; }
  function levelKoOf(id) { var lv = CORE.levelById(id); return lv ? lv.ko : ''; }
  function deckShort(lvId, from, to) { return levelNameOf(lvId) + ' · ' + from + '~' + to; }
  function syncPlayerFromEntry(p, e) {
    if (!p || !e) return;
    p.rid = e.rid; p.code = e.code; p.name = e.name;
    p.levelId = e.levelId; p.from = e.from; p.to = e.to; p.custom = !!e.custom;
  }

  /* ======================================================================
     ROSTER PERSISTENCE (이 브라우저에 영구 저장 · 리셋 전까지 유지)
     ====================================================================== */
  function rosterPayload() {
    if (!B.savedAt) B.savedAt = Date.now();
    return {
      v: 2, savedAt: B.savedAt,
      config: {
        levelId: B.levelId, from: B.from, to: B.to,
        scope: B.scope, label: B.labels[B.scope] || '',
        labels: { academy: B.labels.academy || '', 'class': B.labels['class'] || '' },
        gameMode: B.gameMode, totalRounds: B.totalRounds, phonicsBlank: !!B.phonicsBlank
      },
      roster: B.roster.map(function (e) {
        return { rid: e.rid, code: e.code, name: e.name, slot: e.slot, levelId: e.levelId, from: e.from, to: e.to, custom: !!e.custom, group: e.group || '' };
      })
    };
  }
  function saveRoster() {
    try {
      var p = rosterPayload();
      var js = JSON.stringify(p);
      if (B._lastRosterJson && js !== B._lastRosterJson) { B.savedAt = Date.now(); p.savedAt = B.savedAt; js = JSON.stringify(p); }
      B._lastRosterJson = js;
      localStorage.setItem(LS_ROSTER, js);
      updateSaveStatus();
    } catch (e) { }
  }
  function loadRoster() {
    var o = null;
    try { o = JSON.parse(localStorage.getItem(LS_ROSTER) || 'null'); } catch (e) { o = null; }
    if (!o) return;
    if (o.savedAt) B.savedAt = +o.savedAt || 0;
    if (o.config && params.get('level') == null) {
      var c = CORE.normalizeConfig({
        levelId: o.config.levelId,
        from: params.get('from') != null ? params.get('from') : o.config.from,
        to: params.get('to') != null ? params.get('to') : o.config.to,
        time: B.timeSec, teamCount: B.teamCount
      });
      B.levelId = c.levelId; B.from = c.from; B.to = c.to;
      rebuildPool();
    }
    if (o.config) {
      /* 대회 구분·경기 규칙: URL에도 저장된 설정에도 없을 때만 명단 파일의 값을 살려요 */
      if (!B._urlScope && !B._lsScope) {
        B.scope = CORE.cleanScope(o.config.scope || B.scope);
        var ol = (o.config.labels && typeof o.config.labels === 'object') ? o.config.labels : null;
        if (ol) {
          B.labels.academy = CORE.cleanLabel(ol.academy != null ? ol.academy : '', 'academy');
          B.labels['class'] = CORE.cleanLabel(ol['class'] != null ? ol['class'] : '', 'class');
        } else if (o.config.label) {
          B.labels[B.scope] = CORE.cleanLabel(o.config.label, B.scope);
        }
      }
      if (!B._urlMode && !B._lsMode) {
        B.gameMode = CORE.cleanMode(o.config.gameMode || B.gameMode);
        B.totalRounds = CORE.cleanRounds(o.config.totalRounds || B.totalRounds);
      }
      if (!B._urlPhonics && !B._lsPhonics && o.config.phonicsBlank != null) B.phonicsBlank = !!o.config.phonicsBlank;
    }
    if (Array.isArray(o.roster)) {
      var want = [];
      o.roster.forEach(function (r) {
        if (!r || !r.name) return;
        var lv = CORE.levelById(r.levelId); if (!lv) return;
        var n = lv.sets.length;
        var from = CORE.clamp(r.from || 1, 1, n), to = CORE.clamp(r.to || n, 1, n);
        if (from > to) { var t = from; from = to; to = t; }
        var code = String(r.code || '').replace(/\D/g, '').slice(0, 4);
        want.push({
          rid: r.rid || genRid(), code: code, name: String(r.name).slice(0, 10), slot: +r.slot,
          levelId: lv.id, from: from, to: to, custom: !!r.custom, group: String(r.group || '').slice(0, 14)
        });
      });
      B.roster = [];
      var used = {};
      want.forEach(function (e) {
        if (B.roster.some(function (x) { return nameKey(x.name) === nameKey(e.name); })) return;
        if (e.code.length !== 4 || B.roster.some(function (x) { return x.code === e.code; })) e.code = genCode();
        if (!(e.slot >= 0 && e.slot < MAX) || used[e.slot]) e.slot = -1;
        else used[e.slot] = 1;
        B.roster.push(e);
      });
      B.roster.forEach(function (e) { if (e.slot < 0) e.slot = firstFreeSlot(); });
      saveRoster();
    }
  }
  function applyRoomDefaultsToRoster() {
    B.roster.forEach(function (e) {
      if (e.custom) return;
      e.levelId = B.levelId; e.from = B.from; e.to = B.to;
      var p = playerByRid(e.rid);
      if (p) { p.levelId = e.levelId; p.from = e.from; p.to = e.to; }
    });
    B.players.forEach(function (p) { if (!p.rid) { p.levelId = B.levelId; p.from = B.from; p.to = B.to; } });
  }

  /* ======================================================================
     SETTINGS + URL
     ====================================================================== */
  function loadSettings() {
    var ls = {};
    try { ls = JSON.parse(localStorage.getItem(LS_KEY) || '{}') || {}; } catch (e) { ls = {}; }
    var pRoom = RT.cleanRoom(params.get('room'));
    B.room = (pRoom && pRoom.length === 4) ? pRoom : RT.newRoomCode();

    /* ---- 대회 구분 (학원 대회 | 반별 대회) ---- */
    var lsLabels = (ls.labels && typeof ls.labels === 'object') ? ls.labels : {};
    var lsScope = (ls.scope === 'class' || ls.scope === 'academy') ? ls.scope : null;
    var lsLabel = ls.label != null ? String(ls.label) : '';
    B.labels = {
      academy: CORE.cleanLabel(lsLabels.academy != null ? lsLabels.academy : (lsScope !== 'class' ? lsLabel : ''), 'academy'),
      'class': CORE.cleanLabel(lsLabels['class'] != null ? lsLabels['class'] : (lsScope === 'class' ? lsLabel : ''), 'class')
    };
    B._lsScope = !!lsScope; B._urlScope = params.get('scope') != null || params.get('label') != null;
    B.scope = CORE.cleanScope(params.get('scope') || lsScope || 'academy');
    if (params.get('label') != null) B.labels[B.scope] = CORE.cleanLabel(params.get('label'), B.scope);

    /* ---- 경기 규칙 (서바이벌 | 다득점) + 라운드 수 ---- */
    B._lsMode = !!ls.gameMode; B._urlMode = params.get('mode') != null;
    B.gameMode = CORE.cleanMode(params.get('mode') || ls.gameMode || 'survival');
    B.totalRounds = CORE.cleanRounds(params.get('rounds') || ls.totalRounds || 10);

    /* ---- 🐣 파닉스 빈칸 모드 (타이핑 0% · 큰 보기 4개) ---- */
    B._lsPhonics = ls.phonicsBlank != null;
    B._urlPhonics = params.get('phonics') != null;
    var pPh = params.get('phonics');
    if (pPh != null) B.phonicsBlank = (pPh === '1' || pPh === 'true');
    else if (ls.phonicsBlank != null) B.phonicsBlank = !!ls.phonicsBlank;
    else B.phonicsBlank = false;

    var raw = {
      levelId: params.get('level') || ls.levelId || 'basic1',
      from: params.get('from') || ls.from || 1,
      to: params.get('to') || ls.to || 0,
      time: params.get('time') || ls.time || CFG.defaultTime || 20,
      teamCount: params.get('team') != null ? params.get('team') : (ls.teamCount != null ? ls.teamCount : 0)
    };
    if (!CORE.levelById(raw.levelId)) raw.levelId = 'basic1';
    if (!raw.to) raw.to = CORE.setCountOf(raw.levelId);
    var c = CORE.normalizeConfig(raw);
    B.levelId = c.levelId; B.from = c.from; B.to = c.to; B.timeSec = c.time; B.teamCount = c.teamCount;
    rebuildPool();
  }
  function settingsPayload() {
    return {
      levelId: B.levelId, from: B.from, to: B.to, time: B.timeSec, teamCount: B.teamCount,
      scope: B.scope, label: B.labels[B.scope] || '',
      labels: { academy: B.labels.academy || '', 'class': B.labels['class'] || '' },
      gameMode: B.gameMode, totalRounds: B.totalRounds, phonicsBlank: !!B.phonicsBlank
    };
  }
  function saveSettings() {
    try {
      var js = JSON.stringify(settingsPayload());
      if (B._lastSettingsJson && js !== B._lastSettingsJson) B.savedAt = Date.now();
      B._lastSettingsJson = js;
      localStorage.setItem(LS_KEY, js);
      updateSaveStatus();
    } catch (e) { }
  }
  function rebuildPool() { B.pool = CORE.rangeWords(B.levelId, B.from, B.to); }
  function syncUrl() {
    var q = '?' + CORE.configQuery(cfg(), B.room);
    try { history.replaceState(null, '', location.pathname + q); } catch (e) { }
  }
  function joinUrl() {
    var base = new URL('../', location.href).href;   // /game/bee/
    return base + '?' + CORE.configQuery(cfg(), B.room);
  }
  function renderQR() {
    var url = joinUrl();
    if (B.qrKey !== url) {
      var box = $('#qrSvgBox');
      if (box) {
        try { box.innerHTML = window.ChaeumQR.toSvg(url, { size: 720, quiet: 4, dark: '#241F45', light: '#FFFFFF' }); }
        catch (e) { console.error('QR error', e); }
      }
      B.qrKey = url;
    }
    var ut = $('#qrUrlText'); if (ut) { ut.textContent = url; ut.title = url; }
    var rc = $('#qrRoomCode'); if (rc) rc.textContent = B.room;
    var hr = $('#hallRoomTag'); if (hr) hr.textContent = '방 코드 ' + B.room;
  }
  function copyJoinUrl() {
    var url = joinUrl();
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url);
      else { var ta = document.createElement('textarea'); ta.value = url; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); }
      toast('링크를 복사했어요!', 1400);
    } catch (e) { toast('복사가 안 돼요. 링크를 길게 눌러 복사해 주세요.', 2000); }
  }

  /* ---------- 저장 시각 배지 ---------- */
  function fmtClock(ts) {
    var d = new Date(ts); var hh = d.getHours(), mm = d.getMinutes();
    var ampm = hh < 12 ? '오전' : '오후'; var h12 = hh % 12 || 12;
    return ampm + ' ' + h12 + ':' + pad2(mm);
  }
  function fmtSavedAgo(ts) {
    if (!ts) return '아직 저장 전';
    if (Date.now() - ts < 60000) return '방금';
    return fmtClock(ts);
  }
  function fmtStamp(ts) {
    if (!ts) return '';
    var d = new Date(ts);
    return d.getFullYear() + '.' + pad2(d.getMonth() + 1) + '.' + pad2(d.getDate()) + ' ' + fmtClock(ts);
  }
  function updateSaveStatus() {
    var el = $('#saveStatus'); if (!el) return;
    el.textContent = '💾 저장됨 · ' + fmtSavedAgo(B.savedAt);
    var cur = $('#saveCurSummary');
    if (cur && $('#saveModal') && !$('#saveModal').hidden) renderSaveCurrentSummary();
  }
  function flashSaveStatus() {
    var el = $('#saveStatus'); if (!el) return;
    el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash');
  }

  /* select 채우기 */
  function fillLevelSelect() {
    var sel = $('#selLevel'); sel.innerHTML = '';
    CORE.levels().forEach(function (lv) {
      var o = document.createElement('option');
      o.value = lv.id;
      o.textContent = lv.name;
      o.title = lv.name + ' (' + lv.ko + ') · ' + lv.count + '단어';
      sel.appendChild(o);
    });
    sel.value = B.levelId;
    var cur = CORE.levelById(B.levelId);
    if (cur) sel.title = cur.name + ' · ' + cur.ko + ' (' + cur.count + '단어 · Set 1~' + cur.sets.length + ')';
  }
  function fillSetSelects() {
    var n = CORE.setCountOf(B.levelId);
    var from = $('#selFrom'), to = $('#selTo');
    from.innerHTML = ''; to.innerHTML = '';
    for (var i = 1; i <= n; i++) {
      var o1 = document.createElement('option'); o1.value = String(i); o1.textContent = 'Set ' + i;
      from.appendChild(o1);
      var o2 = document.createElement('option'); o2.value = String(i); o2.textContent = 'Set ' + i;
      to.appendChild(o2);
    }
    from.value = String(B.from);
    to.value = String(B.to);
  }
  function fillTimeSelect() {
    var sel = $('#selTime'); sel.innerHTML = '';
    CFG.times.forEach(function (t) {
      var o = document.createElement('option'); o.value = String(t.v);
      o.textContent = t.label + ' (' + t.sub + ')';
      sel.appendChild(o);
    });
    sel.value = String(B.timeSec);
  }
  function fillTeamSelect() {
    var sel = $('#selTeam'); sel.innerHTML = '';
    CFG.teamOptions.forEach(function (m) {
      var o = document.createElement('option'); o.value = String(m.v); o.textContent = m.label;
      sel.appendChild(o);
    });
    sel.value = String(B.teamCount);
  }

  /* ======================================================================
     REALTIME (host)
     ====================================================================== */
  function onStatus(st) {
    var el = $('#connBadge'); if (!el) return;
    var cls = 'connecting', txt = '연결 중...';
    if (st.state === 'ready') { cls = 'ready'; txt = '실시간 연결됨'; }
    else if (st.state === 'local') { cls = 'local'; txt = '같은 기기만 연결'; }
    else if (st.state === 'offline') { cls = 'offline'; txt = '연결 안 됨'; }
    el.className = 'conn-badge ' + cls;
    el.textContent = txt;
    el.title = (st.detail || '') + (st.direct ? ' · 직접 연결 ' + st.direct + '대' : '');
  }
  function connectRt() {
    if (B.rt) { try { B.rt.close(); } catch (e) { } }
    B.rt = RT.create({
      role: 'host', room: B.room,
      onMessage: onRtMessage, onStatus: onStatus,
      onPeerDisconnect: function (pid) { handleGone(pid); },
      onRoomTaken: onRoomTaken
    });
  }
  function onRoomTaken(oldRoom) {
    if (B.room !== oldRoom || B.phase !== 'lobby') return;
    B.room = RT.newRoomCode();
    B.qrKey = '';
    syncUrl(); connectRt(); renderAll();
    toast('방 코드가 새 코드로 바뀌었어요: ' + B.room, 2200);
  }
  function onRtMessage(msg) {
    switch (msg.type) {
      case 'hello': handleHello(msg); break;
      case 'lookup': handleLookup(msg); break;
      case 'answer': handleAnswer(msg.playerId, msg.answer); break;
      case 'bye': handleBye(msg.playerId); break;
      case 'sync':
        var sp = findPlayer(String(msg.playerId || ''));
        if (sp) { sp.connected = true; sp.lastSeenAt = Date.now(); resendWord(sp); }
        broadcastState();
        break;
      case 'ping': case 'sync_req':
        handlePing(msg);
        break;
    }
  }
  /* 폰이 보낸 확인 핑 — 조용히 끊겼는지 확인하는 용도라 요청한 폰(_to)에게만 바로 응답해요.
     (BroadcastChannel 이 아닌 PeerJS 경로에서도 폰의 conn.__pid 가 실려 오므로 도착해요) */
  function handlePing(msg) {
    var pid = String(msg.playerId || '').slice(0, 32);
    var wasOff = false;
    if (pid) {
      var p = findPlayer(pid);
      if (p) {
        p.lastSeenAt = Date.now();
        if (p.connected === false) { p.connected = true; wasOff = true; }
      }
    }
    if (!B.rt) return;
    var m = { type: 'state', state: publicState() };
    if (pid) m._to = pid;
    try { B.rt.send(m); } catch (e) { }
    if (wasOff) renderAll();
  }
  function handleLookup(msg) {
    var pid = String(msg.playerId || '').slice(0, 32);
    if (!pid) return;
    var code = String(msg.code || '').replace(/\D/g, '').slice(0, 4);
    var entry = findRosterByCode(code);
    if (!entry) {
      try { B.rt.send({ type: 'lookup_err', _to: pid, playerId: pid, code: code, message: '등록되지 않은 코드예요. 칠판 5×5에서 내 이름 아래 #코드번호를 다시 확인해 주세요!' }); } catch (e) { }
      return;
    }
    var linked = playerByRid(entry.rid);
    var lv = CORE.levelById(entry.levelId);
    var lkSi = scopeInfo(), lkMi = modeInfo();
    try {
      B.rt.send({
        type: 'lookup_ok', _to: pid, playerId: pid, code: code,
        scope: lkSi.scope, eventTitle: lkSi.title, gameMode: lkMi.mode, totalRounds: lkMi.totalRounds,
        entry: {
          rid: entry.rid, code: entry.code, name: entry.name,
          levelId: entry.levelId, levelName: lv ? lv.name : '', levelKo: lv ? lv.ko : '',
          from: entry.from, to: entry.to, wordCount: CORE.rangeCount(entry.levelId, entry.from, entry.to),
          joined: !!linked, alive: linked ? !!linked.alive : null
        }
      });
    } catch (e) { }
  }
  function currentRemain() {
    if (B.phase !== 'round') return 0;
    if (B.paused) return Math.max(0, B.remainMs);
    return Math.max(0, B.roundEndsAt - Date.now());
  }
  function publicState() {
    var lv = CORE.levelById(B.levelId);
    var si = scopeInfo(), mi = modeInfo();
    return {
      room: B.room, phase: B.phase, round: B.round, paused: !!B.paused, teamCount: B.teamCount,
      timeSec: B.timeSec, remainMs: currentRemain(), roundEndsAt: B.roundEndsAt,
      /* 대회 구분 + 경기 규칙 — 폰이 hello/state를 받으면 바로 배지·리본을 그려요 */
      scope: si.scope, scopeLabel: si.label, eventTitle: si.title, winnerTitle: si.winnerTitle, scopeBadge: si.badge,
      gameMode: mi.mode, totalRounds: mi.totalRounds, finishEarly: !!B.finishEarly,
      phonicsBlank: !!B.phonicsBlank,
      config: {
        levelId: B.levelId, levelName: lv ? lv.name : '', levelKo: lv ? lv.ko : '',
        from: B.from, to: B.to, wordCount: B.pool.length, time: B.timeSec, teamCount: B.teamCount,
        scope: si.scope, eventTitle: si.title, gameMode: mi.mode, totalRounds: mi.totalRounds,
        phonicsBlank: !!B.phonicsBlank
      },
      players: B.players.slice().sort(function (a, b) { return a.slot - b.slot; }).map(function (p) {
        var pLv = CORE.levelById(p.levelId || B.levelId);
        return {
          id: p.id, rid: p.rid || null, code: p.code || '', name: p.name, slot: p.slot, team: p.team,
          levelId: p.levelId || B.levelId, levelName: pLv ? pLv.name : '', levelKo: pLv ? pLv.ko : '',
          from: p.from || B.from, to: p.to || B.to, custom: !!p.custom,
          alive: !!p.alive,
          connected: p.connected !== false, answered: !!p.answered, result: p.result || null,
          hasWord: !!p.hasWord, correctCount: p.correctCount || 0, streak: p.streak || 0, eliminatedRound: p.eliminatedRound || null
        };
      }),
      aliveCount: alivePlayers().length, totalCount: B.players.length,
      teams: B.teamCount ? CORE.teamStats(B.players, B.teamCount) : null,
      winners: B.winners.map(function (p) { return { id: p.id, name: p.name, team: p.team, slot: p.slot, correctCount: p.correctCount || 0, streak: p.streak || 0 }; }),
      ranking: (B.ranking || []).map(function (r) { return { id: r.id, name: r.name, team: r.team, slot: r.slot, correctCount: r.correctCount || 0, speedMs: r.speedMs || 0, rank: r.rank, co: !!r.co }; }),
      coWin: !!B.coWin, finale: !!B.finale
    };
  }
  function broadcastState() {
    if (!B.rt) return;
    try { B.rt.send({ type: 'state', state: publicState() }); } catch (e) { }
  }
  /* BGM: 라운드가 실제로 진행 중(!paused)일 때만 재생 — 로비·정지·결과 공개·우승 화면에서는 자동 음소거 */
  function syncBgm() {
    try { if (SFX && SFX.bgmPause) SFX.bgmPause(!(B.phase === 'round' && !B.paused)); } catch (e) { }
  }
  function closeRoomBroadcast(reason) {
    if (!B.rt) return;
    try { B.rt.send({ type: 'room_closed', reason: reason || 'closed' }); } catch (e) { }
  }

  /* ---------- players ------------------------------------------------------ */
  function sendWelcome(p, extra) {
    var m = { type: 'welcome', _to: p.id, playerId: p.id, slot: p.slot, rejoined: !!(extra && extra.rejoined), state: publicState() };
    try { B.rt.send(m); } catch (e) { }
  }
  function sendWord(p) {
    var cur = B.current[p.id]; if (!cur) return;
    try {
      B.rt.send({
        type: 'word', _to: p.id, playerId: p.id, round: B.round,
        w: cur.w, m: cur.m, s: cur.s, leftMs: currentRemain(),
        phonicsBlank: !!B.phonicsBlank, blank: cur.blank || null
      });
    } catch (e) { }
  }
  function resendWord(p) {
    if (B.phase === 'round' && p.alive && !p.answered && B.current[p.id]) sendWord(p);
  }
  /* 이미 답한 학생이 다시 붙었을 때 — 이번 라운드 결과(O/X · 정답 단어 · 점수/생존)를 바로 보여 줘요 */
  function resendResult(p) {
    if (B.phase !== 'round' && B.phase !== 'reveal') return;
    if (!p.answered || !p.result || !B.current[p.id]) return;
    sendResult(p, p.result === 'O', !p.lastAnswer);
  }
  /* 재접속 스냅샷 — 현재 라운드 · 문제 · 남은 시간 · 점수 · 생존/탈락 · 제출 여부를 한번에 */
  function sendResumeSnapshot(p) {
    if (B.phase === 'round') {
      if (p.alive && p.hasWord && !p.answered && B.current[p.id]) sendWord(p);
      else if (p.answered) resendResult(p);
    } else if (B.phase === 'reveal' && p.answered) {
      resendResult(p);
    }
  }
  function sendResult(p, correct, timeout) {
    var cur = B.current[p.id] || {};
    try {
      B.rt.send({
        type: 'result', _to: p.id, playerId: p.id, round: B.round,
        correct: !!correct, timeout: !!timeout, word: cur.w || '', meaning: cur.m || '',
        answer: p.lastAnswer || '', alive: !!p.alive, streak: p.streak || 0
      });
    } catch (e) { }
  }
  function clearGoneTimer(pid) { if (B.goneTimers[pid]) { clearTimeout(B.goneTimers[pid]); delete B.goneTimers[pid]; } }
  function dropFromRoom(pid) {
    for (var k = 0; k < B.players.length; k++) if (B.players[k].id === pid) { B.players.splice(k, 1); break; }
    delete B.current[pid];
    if (B.teamCount && B.phase === 'lobby') CORE.assignTeamsRoundRobin(B.players, B.teamCount);
  }
  function rebindPlayerId(oldId, newId) {
    if (!oldId || !newId || oldId === newId) return null;
    var p = findPlayer(oldId); if (!p) return null;
    p.id = newId;
    if (B.current[oldId]) { B.current[newId] = B.current[oldId]; delete B.current[oldId]; }
    if (B.goneTimers[oldId]) { clearTimeout(B.goneTimers[oldId]); delete B.goneTimers[oldId]; }
    return p;
  }

  function newPlayerRecord(pid, name, slot, rid, code, deck, custom) {
    var team = -1;
    if (B.teamCount) team = (B.phase === 'lobby') ? 0 : CORE.leastFilledTeam(B.players, B.teamCount);
    return {
      id: pid, rid: rid || null, code: code || '', name: name, slot: slot, team: team,
      clientId: '', lastSeenAt: Date.now(),
      levelId: deck.levelId, from: deck.from, to: deck.to, custom: !!custom,
      alive: true, connected: true, answered: false, result: null, hasWord: false,
      correctCount: 0, streak: 0, eliminatedRound: null, seen: {}, lastAnswer: ''
    };
  }

  function handleHello(msg) {
    var pid = String(msg.playerId || '').slice(0, 32);
    if (!pid) return;
    var code = String(msg.code || '').replace(/\D/g, '').slice(0, 4);
    var name = String(msg.name || '').trim().replace(/\s+/g, ' ').slice(0, 10) || '친구';

    /* ---------- 개인 코드번호 입장 (명단의 학생) ---------- */
    if (code) {
      var entry = findRosterByCode(code);
      if (!entry) {
        try { B.rt.send({ type: 'code_err', _to: pid, playerId: pid, message: '등록되지 않은 코드예요. 칠판에서 내 코드번호를 다시 확인해 주세요!' }); } catch (e) { }
        return;
      }
      var ep = playerByRid(entry.rid);
      if (ep) {
        if (ep.id !== pid) {
          var oldId = ep.id;
          clearGoneTimer(oldId);
          rebindPlayerId(oldId, pid);
          try { B.rt.send({ type: 'replaced', _to: oldId }); } catch (e) { }
        }
        clearGoneTimer(pid);
        ep.connected = true;
        ep.lastSeenAt = Date.now();
        ep.clientId = String(msg.clientId || '').slice(0, 40) || ep.clientId || '';
        syncPlayerFromEntry(ep, entry);
        try { SFX.blip(); } catch (e) { }
        sendWelcome(ep, { rejoined: true });
        sendResumeSnapshot(ep);
        broadcastState(); renderAll();
        toast(ep.name + '님이 다시 들어왔어요! ' + (ep.alive ? '생존 상태 그대로 이어가요!' : '탈락 상태 그대로예요.'), 2200);
        return;
      }
      if (B.players.length >= MAX) {
        try { B.rt.send({ type: 'full', _to: pid }); } catch (e) { }
        return;
      }
      var np = newPlayerRecord(pid, entry.name, entry.slot, entry.rid, entry.code,
        { levelId: entry.levelId, from: entry.from, to: entry.to }, entry.custom);
      np.clientId = String(msg.clientId || '').slice(0, 40);
      B.players.push(np);
      if (B.teamCount && B.phase === 'lobby') CORE.assignTeamsRoundRobin(B.players, B.teamCount);
      try { SFX.blip(); } catch (e) { }
      sendWelcome(np, {});
      broadcastState(); renderAll();
      toast(np.name + '님 입장! (#' + entry.code + ') 코드로 입장했어요', 1700);
      return;
    }

    /* ---------- 이름으로 입장 (게스트 — 코드가 없는 돌발 손님) ---------- */
    var p = findPlayer(pid);
    if (p) {
      clearGoneTimer(pid);
      p.name = name; p.connected = true; p.lastSeenAt = Date.now();
      p.clientId = String(msg.clientId || '').slice(0, 40) || p.clientId || '';
      sendWelcome(p, { rejoined: true });
      sendResumeSnapshot(p);
      broadcastState(); renderAll();
      return;
    }
    var reg = null;
    for (var ri = 0; ri < B.roster.length; ri++) if (nameKey(B.roster[ri].name) === nameKey(name)) { reg = B.roster[ri]; break; }
    if (reg) {
      try { B.rt.send({ type: 'code_err', _to: pid, playerId: pid, message: '이 이름은 선생님이 등록한 학생이에요! 칠판 5×5에서 내 이름 아래 #코드번호(4자리)로 입장해 주세요.' }); } catch (e) { }
      return;
    }
    var same = findPlayerByName(name, pid);
    if (same) {
      var oldId2 = same.id;
      clearGoneTimer(oldId2);
      rebindPlayerId(oldId2, pid);
      same.name = name; same.connected = true; same.lastSeenAt = Date.now();
      same.clientId = String(msg.clientId || '').slice(0, 40) || same.clientId || '';
      try { B.rt.send({ type: 'replaced', _to: oldId2 }); } catch (e) { }
      try { SFX.blip(); } catch (e) { }
      sendWelcome(same, { rejoined: true });
      sendResumeSnapshot(same);
      broadcastState(); renderAll();
      toast(same.name + '님이 다시 들어왔어요! ' + (same.alive ? '생존 상태 그대로 이어가요!' : '탈락 상태 그대로예요.'), 2200);
      return;
    }
    if (B.players.length >= MAX) {
      try { B.rt.send({ type: 'full', _to: pid }); } catch (e) { }
      return;
    }
    var slot = firstFreeSlot();
    if (slot < 0) { try { B.rt.send({ type: 'full', _to: pid }); } catch (e) { } return; }
    p = newPlayerRecord(pid, name, slot, null, '', { levelId: B.levelId, from: B.from, to: B.to }, false);
    B.players.push(p);
    if (B.teamCount && B.phase === 'lobby') CORE.assignTeamsRoundRobin(B.players, B.teamCount);
    try { SFX.blip(); } catch (e) { }
    sendWelcome(p, {});
    broadcastState(); renderAll();
    toast(p.name + '님 입장! (이름 입장 · 기본 범위)', 1700);
  }

  function handleBye(pid) {
    var p = findPlayer(pid); if (!p) return;
    clearGoneTimer(pid);
    if (B.phase === 'lobby') {
      dropFromRoom(pid);
      try { SFX.tick(); } catch (e) { }
      broadcastState(); renderAll();
      toast(p.name + '님이 나갔어요', 1400);
      return;
    }
    p.connected = false;
    broadcastState(); renderAll();
    toast(p.name + '님이 나갔어요 — 같은 코드로 다시 들어오면 그대로 이어가요!', 2400);
  }
  function handleGone(pid) {
    var p = findPlayer(pid); if (!p) return;
    /* 새로고침·순간 끊김일 수 있으니 바로 빼지 않고 1.5초 기다려요.
       그 사이 같은 슬롯으로 다시 hello(또는 ping·answer)가 오면 그대로 이어가요 — 유령 카드 0건! */
    clearGoneTimer(pid);
    B.goneTimers[pid] = setTimeout(function () {
      delete B.goneTimers[pid];
      var q = findPlayer(pid); if (!q) return;
      if (Date.now() - (q.lastSeenAt || 0) < 2500) return;   /* 새 연결로 이미 살아 있음 */
      if (B.phase === 'lobby') {
        dropFromRoom(pid);
        broadcastState(); renderAll();
        return;
      }
      q.connected = false;
      broadcastState(); renderAll();
    }, 1500);
  }

  /* ---------- kick (teacher only) ----------------------------------------- */
  function askKick(pid) {
    var p = findPlayer(pid); if (!p) return;
    B.kickTarget = pid;
    $('#kickMsg').textContent = p.name + '님을 뺄까요?';
    $('#kickSub').textContent = (B.phase === 'round' && p.alive && !p.answered)
      ? '아직 답하지 않은 학생이에요. 빼면 이번 라운드에서 사라져요.'
      : (p.connected === false ? '연결이 끊긴 학생이에요.' : '보드와 명단에서 빠지고, 그 학생 폰은 입장 화면으로 돌아가요.');
    $('#kickConfirm').hidden = false;
    try { SFX.pop(); } catch (e) { }
  }
  function closeKickConfirm() { B.kickTarget = null; $('#kickConfirm').hidden = true; }
  function dropPlayer(pid) {
    var p = findPlayer(pid); if (!p) return null;
    try { B.rt.send({ type: 'kicked', _to: pid, playerId: pid }); } catch (e) { }
    clearGoneTimer(pid);
    dropFromRoom(pid);
    if (B.phase === 'round' && B.players.filter(function (x) { return B.current[x.id] && !x.answered; }).length === 0) {
      endRound();
    } else {
      broadcastState(); renderAll();
    }
    return p;
  }
  function kickPlayer(pid) {
    closeKickConfirm();
    var p = dropPlayer(pid);
    if (p) toast(p.name + '님을 내보냈어요', 1400);
  }

  /* ======================================================================
     ROSTER UI (로비 5×5 명단 · 코드 발급 · 학생별 범위 편집)
     ====================================================================== */
  function addRosterNames(text) {
    var raw = String(text || '').trim();
    if (!raw) { toast('추가할 이름을 적어 주세요!', 1600); return 0; }
    var names = raw.split(/[\s,，、;；]+/).map(function (s) { return s.trim(); }).filter(Boolean);
    var added = 0, skipped = 0;
    names.forEach(function (nm) {
      if (B.roster.length >= MAX) { skipped++; return; }
      nm = nm.replace(/\s+/g, '').slice(0, 10);
      if (!nm) return;
      if (B.roster.some(function (r) { return nameKey(r.name) === nameKey(nm); })) { skipped++; return; }
      var slot = firstFreeSlot(); if (slot < 0) { skipped++; return; }
      B.roster.push({ rid: genRid(), code: genCode(), name: nm, slot: slot, levelId: B.levelId, from: B.from, to: B.to, custom: false, group: '' });
      added++;
    });
    if (added) { saveRoster(); broadcastState(); renderAll(); }
    var msg = added ? (added + '명 명단에 추가! 4자리 코드가 자동 발급됐어요.') : '추가된 학생이 없어요.';
    if (skipped) msg += ' (' + skipped + '명 건너뜀 — 중복 이름·정원 초과)';
    toast(msg, 2300);
    return added;
  }

  /* ---- 학생별·반별 이름 → 위 단계·Set 범위로 카드·#4자리 번호 생성 ----
     입력 예: "효효, 지우, 서연"  또는  "초등 A반: 민수, 지우, 서연" (여러 반은 ; 또는 / 로 구분) */
  function parseNameGroups(text) {
    var out = [];
    var raw = String(text || '').replace(/\r/g, '');
    var segments = raw.split(/[\n;；]+|\s\/\s|\//);
    segments.forEach(function (seg) {
      seg = String(seg || '').trim();
      if (!seg) return;
      var m = seg.match(/^(.{1,16}?)\s*[:：]\s*(.+)$/);
      var group = '', namesPart = seg;
      if (m) { group = m[1].trim().replace(/\s+/g, ' ').slice(0, 14); namesPart = m[2]; }
      var names;
      if (group) names = /[,，、]/.test(namesPart) ? namesPart.split(/[,，、]+/) : namesPart.split(/\s+/);
      else names = /[,，、]/.test(namesPart) ? namesPart.split(/[,，、]+/) : [namesPart];
      names.forEach(function (nm) {
        nm = String(nm || '').trim().replace(/\s+/g, ' ').slice(0, 10);
        if (nm) out.push({ name: nm, group: group });
      });
    });
    return out;
  }
  function addStudentsFromInput(text, silent) {
    var list = parseNameGroups(text);
    var added = 0, updated = 0, skipped = 0, newCodes = [];
    list.forEach(function (it) {
      var exist = null;
      for (var i = 0; i < B.roster.length; i++) if (nameKey(B.roster[i].name) === nameKey(it.name)) { exist = B.roster[i]; break; }
      if (exist) {
        exist.levelId = B.levelId; exist.from = B.from; exist.to = B.to; exist.custom = false;
        if (it.group) exist.group = it.group;
        var ep = playerByRid(exist.rid);
        if (ep) syncPlayerFromEntry(ep, exist);
        updated++;
        return;
      }
      if (B.roster.length >= MAX) { skipped++; return; }
      var slot = firstFreeSlot(); if (slot < 0) { skipped++; return; }
      var code = genCode();
      B.roster.push({ rid: genRid(), code: code, name: it.name, slot: slot, levelId: B.levelId, from: B.from, to: B.to, custom: false, group: it.group || '' });
      added++; newCodes.push(code);
    });
    if (added || updated) { saveRoster(); broadcastState(); renderAll(); }
    if (!silent) {
      var msg = added ? (added + '명 카드·번호 생성! ' + newCodes.map(function (c) { return '#' + c; }).join(' ')) : '';
      if (updated) msg += (msg ? ' · ' : '') + updated + '명 범위 업데이트(번호 유지)';
      if (!msg) msg = '추가된 학생이 없어요.';
      if (skipped) msg += ' (' + skipped + '명 건너뜀 — 정원 25명)';
      toast(msg, 2400);
    }
    return { added: added, updated: updated, skipped: skipped, codes: newCodes };
  }
  function saveAndGenerate() {
    if (B.phase !== 'lobby') return;
    var inp = $('#addNamesInput');
    var raw = inp ? inp.value : '';
    var res = (raw && raw.trim()) ? addStudentsFromInput(raw, true) : { added: 0, updated: 0, skipped: 0 };
    saveNow(true);
    flashSaveStatus();
    if (inp) inp.value = '';
    var msg = '저장됐어요! (방금)';
    if (res.added) msg += ' · ' + res.added + '명 번호 생성!';
    if (res.updated) msg += ' · ' + res.updated + '명 범위 업데이트(번호 유지)';
    if (res.skipped) msg += ' (' + res.skipped + '명 건너뜀 — 정원 25명)';
    toast(msg, 2600);
    if ($('#saveModal') && !$('#saveModal').hidden) renderSaveCurrentSummary();
  }

  function fillReSetSelects(levelId, from, to) {
    var n = CORE.setCountOf(levelId);
    var f = $('#reFrom'), t = $('#reTo');
    f.innerHTML = ''; t.innerHTML = '';
    for (var i = 1; i <= n; i++) {
      var o1 = document.createElement('option'); o1.value = String(i); o1.textContent = 'Set ' + i; f.appendChild(o1);
      var o2 = document.createElement('option'); o2.value = String(i); o2.textContent = 'Set ' + i; t.appendChild(o2);
    }
    f.value = String(Math.max(1, Math.min(from, n)));
    t.value = String(Math.max(1, Math.min(to, n)));
  }
  function openRosterEdit(rid) {
    B.reEditRid = rid || null;
    B.reDeleteArm = 0;
    var e = rid ? findRosterByRid(rid) : null;
    var selL = $('#reLevel'); selL.innerHTML = '';
    CORE.levels().forEach(function (lv) {
      var o = document.createElement('option');
      o.value = lv.id; o.textContent = lv.name + ' · ' + lv.ko + ' (' + lv.count + '단어)';
      selL.appendChild(o);
    });
    var lvl = e ? e.levelId : B.levelId, fr = e ? e.from : B.from, to = e ? e.to : B.to;
    selL.value = lvl;
    fillReSetSelects(lvl, fr, to);
    $('#reName').value = e ? e.name : '';
    $('#reCode').value = e ? e.code : genCode();
    $('#reHeading').textContent = e ? (e.name + ' 설정') : '학생 추가';
    $('#reTitle').textContent = e ? 'STUDENT · 학생 설정' : 'NEW STUDENT · 학생 추가';
    $('#reDeleteBtn').hidden = !e;
    $('#reResetBtn').hidden = !e;
    $('#reDeleteBtn').textContent = '✕ 학생 삭제';
    var note = $('#reNote');
    note.className = 're-note';
    note.textContent = e ? (e.custom ? '이 학생은 개별 범위로 지정돼 있어요.' : '기본값(전체 설정)을 따라가는 중이에요.') : '이름만 넣으면 기본값(전체 설정)으로 추가되고 코드가 자동 발급돼요.';
    $('#rosterEdit').hidden = false;
    setTimeout(function () { try { $('#reName').focus(); } catch (er) { } }, 30);
  }
  function closeRosterEdit() { $('#rosterEdit').hidden = true; B.reEditRid = null; }
  function saveRosterEdit() {
    var note = $('#reNote');
    function err(m) { note.className = 're-note'; note.textContent = m; return; }
    var name = ($('#reName').value || '').trim().replace(/\s+/g, ' ').slice(0, 10);
    var code = ($('#reCode').value || '').replace(/\D/g, '').slice(0, 4);
    var levelId = $('#reLevel').value;
    var from = +$('#reFrom').value, to = +$('#reTo').value;
    if (!name) return err('학생 이름을 입력해 주세요!');
    if (code.length !== 4) return err('코드번호는 숫자 4자리로 해 주세요!');
    if (!CORE.levelById(levelId)) return err('VOCA 단계를 골라 주세요!');
    if (from > to) { var t = from; from = to; to = t; }
    if (B.roster.some(function (r) { return r.rid !== B.reEditRid && nameKey(r.name) === nameKey(name); }))
      return err('같은 이름의 학생이 이미 명단에 있어요!');
    if (B.roster.some(function (r) { return r.rid !== B.reEditRid && r.code === code; }))
      return err('이미 다른 학생이 쓰는 코드예요! 다른 4자리를 써 주세요.');
    var custom = !(levelId === B.levelId && from === B.from && to === B.to);
    if (B.reEditRid) {
      var e = findRosterByRid(B.reEditRid);
      if (!e) { closeRosterEdit(); return; }
      e.name = name; e.code = code; e.levelId = levelId; e.from = from; e.to = to; e.custom = custom;
      var p = playerByRid(e.rid);
      if (p) syncPlayerFromEntry(p, e);
      toast(e.name + '님 설정을 저장했어요! (' + deckShort(levelId, from, to) + ')', 1800);
    } else {
      if (B.roster.length >= MAX) return err('정원(25명 = 5×5)이 가득 찼어요!');
      var slot = firstFreeSlot();
      if (slot < 0) return err('빈 자리가 없어요! (최대 25명 = 5×5)');
      var entry = { rid: genRid(), code: code, name: name, slot: slot, levelId: levelId, from: from, to: to, custom: custom, group: '' };
      B.roster.push(entry);
      toast(entry.name + '님 추가! 코드 #' + entry.code + ' · ' + deckShort(levelId, from, to), 2000);
    }
    closeRosterEdit();
    saveRoster(); broadcastState(); renderAll();
  }
  function onReDeleteClick() {
    var rid = B.reEditRid; if (!rid) return;
    var btn = $('#reDeleteBtn');
    if (!B.reDeleteArm) {
      B.reDeleteArm = 1;
      btn.textContent = '정말 삭제? 한 번 더 누르기';
      setTimeout(function () { if (B.reEditRid === rid) { B.reDeleteArm = 0; btn.textContent = '✕ 학생 삭제'; } }, 2600);
      return;
    }
    B.reDeleteArm = 0;
    closeRosterEdit();
    removeRoster(rid);
  }
  function removeRoster(rid) {
    var e = findRosterByRid(rid); if (!e) return;
    var name = e.name;
    var p = playerByRid(rid);
    B.roster = B.roster.filter(function (x) { return x.rid !== rid; });
    saveRoster();
    if (p) dropPlayer(p.id);
    else { broadcastState(); renderAll(); }
    toast(name + '님을 명단에서 삭제했어요', 1600);
  }
  function openResetModal() {
    $('#resetConfirm').hidden = true;
    $('#resetCancelRow').hidden = false;
    $('#resetModal').hidden = false;
    var none = !B.roster.length;
    $('#resetRangesBtn').disabled = none;
    $('#resetRosterBtn').disabled = none;
  }
  function resetAllRanges() {
    B.roster.forEach(function (e) { e.levelId = B.levelId; e.from = B.from; e.to = B.to; e.custom = false; });
    B.players.forEach(function (p) {
      if (p.rid) { var e = findRosterByRid(p.rid); if (e) syncPlayerFromEntry(p, e); }
      else { p.levelId = B.levelId; p.from = B.from; p.to = B.to; }
    });
    $('#resetModal').hidden = true;
    saveRoster(); broadcastState(); renderAll();
    toast('모든 학생의 범위를 기본값으로 리셋했어요! (이름·코드는 그대로)', 2200);
  }
  function resetAllRoster() {
    var pids = B.players.map(function (p) { return p.id; });
    B.roster = [];
    saveRoster();
    pids.forEach(function (pid) {
      try { B.rt.send({ type: 'kicked', _to: pid, playerId: pid }); } catch (e) { }
      clearGoneTimer(pid);
    });
    B.players = []; B.current = {}; B.cellMarks = {};
    $('#resetModal').hidden = true;
    broadcastState(); renderAll();
    toast('명단을 전체 삭제했어요!', 1800);
  }

  /* ======================================================================
     ROUNDS
     ====================================================================== */
  function assignWords(alive) {
    var usedThisRound = {};
    var poolCache = {};
    alive.forEach(function (p) {
      var lvId = p.levelId || B.levelId, fr = p.from || B.from, to = p.to || B.to;
      var key = lvId + '|' + fr + '|' + to;
      var pool = poolCache[key];
      if (!pool) {
        pool = CORE.rangeWords(lvId, fr, to);
        if (!pool.length) pool = B.pool;
        poolCache[key] = pool;
      }
      var fresh = [], notUsed = [];
      for (var i = 0; i < pool.length; i++) {
        var it = pool[i], k = CORE.norm(it.w);
        if (usedThisRound[k]) continue;
        notUsed.push(it);
        if (!p.seen[k]) fresh.push(it);
      }
      var cand = fresh.length ? fresh : (notUsed.length ? notUsed : pool);
      var pick = cand[Math.floor(Math.random() * cand.length)];
      var pk = CORE.norm(pick.w);
      p.seen[pk] = 1;
      usedThisRound[pk] = 1;
      /* 🐣 파닉스 빈칸 — 라운드마다 빈칸 위치를 돌려가며(first → middle → last → auto) 핵심 1글자 */
      var blank = null;
      if (B.phonicsBlank && PHON) {
        var kinds = ['first', 'middle', 'last', 'auto'];
        var kind = kinds[(Math.max(1, B.round) - 1) % kinds.length];
        blank = PHON.makeBlank(pick.w, kind);
        if (!blank || blank.answer == null || blank.display.indexOf('_') < 0) blank = null;
      }
      B.current[p.id] = { w: pick.w, m: pick.m, s: pick.s, blank: blank };
      p.hasWord = true; p.answered = false; p.result = null; p.lastAnswer = '';
    });
  }

  function roundPlayers() {
    if (B.gameMode === 'score') return B.players.slice().sort(function (a, b) { return a.slot - b.slot; });
    return alivePlayers();
  }
  /* 다득점: 정답 수 내림차순 → 누적 정답 속도(빠른 순) → 같으면 공동 등수 */
  function computeScoreRanking() {
    var list = B.players.slice().sort(function (a, b) {
      var ca = a.correctCount || 0, cb = b.correctCount || 0;
      if (cb !== ca) return cb - ca;
      var sa = a.speedMs || 0, sb = b.speedMs || 0;
      if (sa !== sb) return sa - sb;
      return (a.slot || 0) - (b.slot || 0);
    });
    var rank = 0, prevKey = null;
    list.forEach(function (p) {
      var key = (p.correctCount || 0) + '|' + Math.round((p.speedMs || 0) / 50);
      if (prevKey === null || key !== prevKey) rank++;
      p._rank = rank; prevKey = key;
    });
    var rankCount = {};
    list.forEach(function (p) { rankCount[p._rank] = (rankCount[p._rank] || 0) + 1; });
    B.ranking = list.map(function (p) {
      return {
        id: p.id, rid: p.rid || null, name: p.name, team: p.team, slot: p.slot,
        correctCount: p.correctCount || 0, speedMs: p.speedMs || 0, streak: p.streak || 0,
        rank: p._rank, co: rankCount[p._rank] > 1
      };
    });
    B.winners = B.ranking.filter(function (r) { return r.rank === 1; });
    B.coWin = B.winners.length > 1;
  }
  /* 다득점 모드: 선생님이 [경기 종료]로 지금 점수 그대로 시상 */
  function finishScoreNow() {
    if (B.gameMode !== 'score' || (B.phase !== 'round' && B.phase !== 'reveal')) return;
    if (B.phase === 'round') {
      B.players.forEach(function (p) { if (B.current[p.id] && !p.answered) { p.answered = true; p.result = null; } });
    }
    B.paused = false; B.remainMs = 0; B.finishArm = false; clearTimeout(B.finishArmTimer);
    B.phase = 'reveal'; B.finale = true; B.finishEarly = true;
    computeScoreRanking();
    syncBgm(); broadcastState(); renderAll();
    clearTimeout(B.winnerTimer);
    B.winnerTimer = setTimeout(function () { enterWinner(); }, 900);
    try { SFX.timeUp(); } catch (e) { }
  }

  function startRound() {
    if (B.phase === 'round') return;
    B.qrOpen = false;
    if (B.phase === 'lobby' || B.phase === 'winner') {
      B.players.forEach(function (p) {
        p.alive = true; p.result = null; p.answered = false; p.hasWord = false;
        p.correctCount = 0; p.streak = 0; p.eliminatedRound = null; p.seen = {}; p.lastAnswer = ''; p.speedMs = 0;
      });
      B.round = 0; B.winners = []; B.coWin = false; B.finale = false; B.ranking = []; B.finishEarly = false;
      B.finishArm = false; clearTimeout(B.finishArmTimer);
      if (B.teamCount) CORE.assignTeamsRoundRobin(B.players, B.teamCount);
      hideWinnerModal();
    }
    clearTimeout(B.winnerTimer);
    rebuildPool();
    var alive = roundPlayers();
    if (!alive.length) { toast('먼저 학생이 입장해야 시작할 수 있어요!', 1800); return; }
    if (!B.pool.length) { toast('이 Set 범위에 단어가 없어요. 설정을 확인해 주세요!', 2200); return; }
    B.round++;
    B.paused = false; B.remainMs = 0; B.current = {};
    assignWords(alive);
    B.phase = 'round';
    B.roundStartedAt = Date.now(); B.pausedAt = 0;
    B.roundEndsAt = B.roundStartedAt + B.timeSec * 1000;
    B.lastTickSec = -1;
    try { SFX.warm(); } catch (e) { }
    syncBgm();
    broadcastState();
    alive.forEach(function (p) { sendWord(p); });
    renderAll();
    try { SFX.beeStart(); } catch (e) { }
  }

  function handleAnswer(pid, answer) {
    var p = findPlayer(pid); if (!p) return;
    if (B.phase !== 'round' || B.paused) return;
    if (!p.alive || p.answered || !B.current[pid]) return;
    p.lastSeenAt = Date.now();
    var cur = B.current[pid];
    var ans = String(answer == null ? '' : answer).trim().slice(0, 40);
    var correct = CORE.norm(ans) === CORE.norm(cur.w);
    p.answered = true; p.lastAnswer = ans;
    if (correct) {
      p.result = 'O'; p.correctCount = (p.correctCount || 0) + 1;
      p.streak = (p.streak || 0) + 1;
      var elapsed = Math.max(0, Date.now() - (B.roundStartedAt || Date.now()));
      p.speedMs = (p.speedMs || 0) + Math.min(elapsed, B.timeSec * 1000);
      try { SFX.oCorrect(); } catch (e) { }
    } else {
      p.result = 'X'; p.streak = 0;
      /* 다득점 모드에서는 오답이어도 탈락하지 않아요! */
      if (B.gameMode !== 'score') { p.alive = false; p.eliminatedRound = B.round; }
      try { SFX.xWrong(); } catch (e) { }
    }
    sendResult(p, correct, false);
    broadcastState(); renderAll();
    var pending = B.players.filter(function (x) { return B.current[x.id] && !x.answered; });
    if (pending.length === 0) endRound();
  }

  function endRound() {
    if (B.phase !== 'round') return;
    var timedOut = [];
    B.players.forEach(function (p) {
      if (B.current[p.id] && !p.answered) {
        p.answered = true; p.result = 'X'; p.lastAnswer = ''; p.streak = 0;
        if (B.gameMode !== 'score') { p.alive = false; p.eliminatedRound = B.round; }
        timedOut.push(p);
      }
    });
    B.paused = false; B.remainMs = 0;
    B.phase = 'reveal';
    if (B.gameMode === 'score') {
      B.finale = (B.round >= B.totalRounds);
      B.winners = []; B.coWin = false; B.ranking = [];
      if (B.finale) computeScoreRanking();
    } else {
      var survivors = alivePlayers();
      B.finale = survivors.length <= 1;
      if (survivors.length === 1) { B.winners = survivors.slice(); B.coWin = false; }
      else if (survivors.length === 0) {
        B.winners = B.players.filter(function (p) { return B.current[p.id] && p.eliminatedRound === B.round; });
        B.coWin = true;
      } else { B.winners = []; B.coWin = false; }
    }
    timedOut.forEach(function (p) { sendResult(p, false, true); });
    try { SFX.timeUp(); } catch (e) { }
    syncBgm();
    broadcastState(); renderAll();
    if (B.finale) {
      clearTimeout(B.winnerTimer);
      B.winnerTimer = setTimeout(function () { enterWinner(); }, 2300);
    }
  }

  function enterWinner() {
    if (B.phase === 'winner') return;
    if (B.phase !== 'reveal' || !B.finale) return;
    B.phase = 'winner';
    B.paused = false;
    syncBgm();
    broadcastState(); renderAll();
    try { SFX.win(); SFX.dance(); } catch (e) { }
    confetti.rain(150);
    setTimeout(function () { if (B.phase === 'winner') confetti.rain(120); }, 750);
    showWinnerModal();
  }

  function togglePause() {
    if (B.phase !== 'round') return;
    if (!B.paused) {
      B.remainMs = Math.max(0, B.roundEndsAt - Date.now());
      B.paused = true; B.pausedAt = Date.now();
    } else {
      B.roundEndsAt = Date.now() + B.remainMs;
      if (B.pausedAt) B.roundStartedAt += (Date.now() - B.pausedAt);
      B.paused = false; B.remainMs = 0; B.pausedAt = 0;
    }
    try { SFX.pop(); } catch (e) { }
    syncBgm();
    broadcastState(); renderAll();
    toast(B.paused ? '라운드를 잠깐 멈췄어요' : '다시 이어서!', 1300);
  }

  function onAgain() {
    hideWinnerModal();
    clearTimeout(B.winnerTimer);
    B.phase = 'lobby';
    B.round = 0; B.winners = []; B.coWin = false; B.finale = false; B.current = {}; B.cellMarks = {}; B.ranking = []; B.finishEarly = false;
    B.players.forEach(function (p) {
      p.alive = true; p.result = null; p.answered = false; p.hasWord = false;
      p.correctCount = 0; p.streak = 0; p.eliminatedRound = null; p.seen = {}; p.lastAnswer = ''; p.speedMs = 0;
    });
    if (B.teamCount) CORE.assignTeamsRoundRobin(B.players, B.teamCount);
    startRound();
  }
  function toLobby() {
    hideWinnerModal();
    clearTimeout(B.winnerTimer);
    B.phase = 'lobby';
    B.uiStep = 'hall'; saveStep();
    B.round = 0; B.winners = []; B.coWin = false; B.finale = false; B.current = {}; B.cellMarks = {}; B.ranking = []; B.finishEarly = false;
    B.paused = false; B.remainMs = 0; B.finishArm = false; clearTimeout(B.finishArmTimer);
    B.players.forEach(function (p) {
      p.alive = true; p.result = null; p.answered = false; p.hasWord = false;
      p.correctCount = 0; p.streak = 0; p.eliminatedRound = null; p.seen = {}; p.lastAnswer = ''; p.speedMs = 0;
    });
    if (B.teamCount) CORE.assignTeamsRoundRobin(B.players, B.teamCount);
    syncBgm();
    broadcastState(); renderAll();
  }

  /* ---------- tick ---------------------------------------------------------- */
  function tick() {
    if (B.phase !== 'round') return;
    if (B.paused) { updateTimerUI(); return; }
    var remain = B.roundEndsAt - Date.now();
    updateTimerUI(Math.max(0, remain));
    if (remain <= -350) { endRound(); return; }
    var sec = Math.ceil(Math.max(0, remain) / 1000);
    if (remain <= 5000 && sec !== B.lastTickSec && sec > 0) {
      B.lastTickSec = sec;
      try { SFX.tick(); } catch (e) { }
    }
  }

  /* ======================================================================
     RENDER
     ====================================================================== */
  /* ======================================================================
     SAVE · 명시적 [💾 저장] + 이름별 저장 목록(프리셋) + JSON 파일 백업
     ====================================================================== */
  function currentSnapshot() {
    return {
      config: {
        levelId: B.levelId, from: B.from, to: B.to, time: B.timeSec, teamCount: B.teamCount,
        scope: B.scope, label: B.labels[B.scope] || '',
        labels: { academy: B.labels.academy || '', 'class': B.labels['class'] || '' },
        gameMode: B.gameMode, totalRounds: B.totalRounds, phonicsBlank: !!B.phonicsBlank
      },
      roster: B.roster.map(function (e) {
        return { rid: e.rid, code: e.code, name: e.name, slot: e.slot, levelId: e.levelId, from: e.from, to: e.to, custom: !!e.custom, group: e.group || '' };
      })
    };
  }
  function loadSaves() {
    try {
      var o = JSON.parse(localStorage.getItem(LS_SAVES) || '[]');
      if (!Array.isArray(o)) o = (o && Array.isArray(o.items)) ? o.items : [];
      return o.filter(function (p) { return p && p.name && p.data; });
    } catch (e) { return []; }
  }
  function persistSaves(list) {
    try { localStorage.setItem(LS_SAVES, JSON.stringify(list)); } catch (e) { }
  }
  function configSummaryOf(c) {
    if (!c) return '';
    var lv = CORE.levelById(c.levelId);
    var si = CORE.scopeInfo(c.scope, (c.labels && c.labels[c.scope]) || c.label || '');
    var mi = CORE.modeInfo(c.gameMode, c.totalRounds);
    return si.title + ' · ' + (lv ? lv.name : c.levelId) + ' Set ' + c.from + '~' + c.to + ' · ' + c.time + '초 · ' +
      (c.teamCount ? ('팀전 ' + c.teamCount + '팀') : '개인전') + ' · ' + (mi.isScore ? ('다득점 ' + mi.totalRounds + 'R') : '서바이벌') +
      (c.phonicsBlank ? ' · 🐣 파닉스 빈칸' : '');
  }
  function saveNow(silent) {
    if (B.phase !== 'lobby') return;
    B.savedAt = Date.now();
    saveSettings(); saveRoster();
    try {
      var p = rosterPayload(); p.savedAt = B.savedAt;
      B._lastRosterJson = JSON.stringify(p);
      localStorage.setItem(LS_ROSTER, B._lastRosterJson);
    } catch (e) { }
    updateSaveStatus();
    flashSaveStatus();
    if (!silent) toast('저장됐어요! (방금)', 1800);
    if ($('#saveModal') && !$('#saveModal').hidden) renderSaveCurrentSummary();
  }
  function renderSaveCurrentSummary() {
    var el = $('#saveCurSummary'); if (!el) return;
    el.textContent = '지금 세팅: ' + configSummaryOf(currentSnapshot().config) + ' · 학생 ' + B.roster.length + '/' + MAX + '명 · 💾 ' + fmtSavedAgo(B.savedAt) + ' 저장';
  }
  function renderSaveList() {
    var list = loadSaves();
    var box = $('#saveList'); if (!box) return;
    if (!list.length) {
      box.innerHTML = '<div class="sv-empty">아직 저장된 세팅이 없어요 — 위에 이름(예: 켈리쌤 초등 A반)을 적고 <b>[💾 이 이름으로 저장]</b>을 눌러 보세요!</div>';
      return;
    }
    var html = '';
    list.forEach(function (p) {
      var snap = p.data || {};
      var n = (snap.roster || []).length;
      html += '<div class="sv-item' + (B.activeSaveId === p.id ? ' active' : '') + '" data-sid="' + esc(p.id) + '">' +
        '<div class="sv-item-main">' +
          '<div class="sv-item-name">' + esc(p.name) + (B.activeSaveId === p.id ? '<span class="sv-on">지금 적용 중</span>' : '') + '</div>' +
          (p.memo ? '<div class="sv-item-memo">📝 ' + esc(p.memo) + '</div>' : '') +
          '<div class="sv-item-meta">학생 ' + n + '명 · ' + esc(configSummaryOf(snap.config)) + ' · ' + esc(fmtStamp(p.at)) + '</div>' +
        '</div>' +
        '<div class="sv-item-btns">' +
          '<button type="button" class="btn primary sv-load" data-load="' + esc(p.id) + '">불러오기</button>' +
          '<button type="button" class="btn danger sv-del" data-del="' + esc(p.id) + '">삭제</button>' +
        '</div>' +
      '</div>';
    });
    box.innerHTML = html;
    Array.prototype.forEach.call(box.querySelectorAll('[data-load]'), function (btn) {
      btn.addEventListener('click', function () { loadPreset(this.dataset.load); });
    });
    Array.prototype.forEach.call(box.querySelectorAll('[data-del]'), function (btn) {
      btn.addEventListener('click', function () { onDeletePreset(this); });
    });
  }
  function svMsg(m, ok) {
    var err = $('#saveErr'); if (!err) return;
    err.style.color = ok ? '#9FE6B4' : '#FFB3B3';
    err.textContent = m || '';
  }
  function openSaveModal() {
    if (B.phase !== 'lobby') return;
    svMsg('');
    renderSaveCurrentSummary(); renderSaveList();
    $('#saveModal').hidden = false;
    try { $('#saveNameInput').focus(); } catch (e) { }
  }
  function closeSaveModal() {
    var m = $('#saveModal'); if (m) m.hidden = true;
    B.svDelId = null; B.svDelArm = 0;
  }
  function savePreset() {
    var nameEl = $('#saveNameInput'), memoEl = $('#saveMemoInput');
    var name = ((nameEl && nameEl.value) || '').trim().replace(/\s+/g, ' ').slice(0, 30);
    var memo = ((memoEl && memoEl.value) || '').trim().replace(/\s+/g, ' ').slice(0, 40);
    if (!name) { svMsg('저장 이름을 적어 주세요! (예: 켈리쌤 초등 A반)'); try { nameEl.focus(); } catch (e) { } return; }
    var list = loadSaves();
    var same = null;
    for (var i = 0; i < list.length; i++) if (nameKey(list[i].name) === nameKey(name)) { same = list[i]; break; }
    var snap = currentSnapshot();
    var item;
    if (same) {
      same.name = name; same.memo = memo; same.at = Date.now(); same.data = snap; item = same;
    } else {
      item = { id: 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name: name, memo: memo, at: Date.now(), data: snap };
      list.unshift(item);
    }
    list.sort(function (a, b) { return (b.at || 0) - (a.at || 0); });
    persistSaves(list);
    B.activeSaveId = item.id;
    saveNow(true);
    if (nameEl) nameEl.value = '';
    if (memoEl) memoEl.value = '';
    renderSaveList(); renderSaveCurrentSummary();
    svMsg(same ? ("'" + item.name + "' 저장을 새 내용으로 바꿨어요!") : ("'" + item.name + "' 저장 완료!"), true);
    toast("'" + item.name + "' 저장됐어요!", 1900);
  }
  function onDeletePreset(btn) {
    var id = btn.dataset.del;
    if (B.svDelId !== id || !B.svDelArm) {
      B.svDelId = id; B.svDelArm = 1;
      btn.textContent = '정말 삭제?';
      var cur = btn, cid = id;
      setTimeout(function () {
        if (B.svDelId === cid && B.svDelArm) { B.svDelId = null; B.svDelArm = 0; try { if (cur.isConnected) cur.textContent = '삭제'; } catch (e) { } }
      }, 2800);
      return;
    }
    B.svDelId = null; B.svDelArm = 0;
    var list = loadSaves().filter(function (p) { return p.id !== id; });
    persistSaves(list);
    if (B.activeSaveId === id) B.activeSaveId = null;
    renderSaveList();
    svMsg('저장을 삭제했어요.', true);
    toast('저장을 삭제했어요', 1400);
  }
  function normRosterArray(arr) {
    var out = [], usedSlot = {};
    (Array.isArray(arr) ? arr : []).forEach(function (r) {
      if (!r || !r.name) return;
      var lv = CORE.levelById(r.levelId) || CORE.levels()[0];
      if (!lv) return;
      var n = lv.sets.length;
      var from = CORE.clamp(r.from || 1, 1, n), to = CORE.clamp(r.to || n, 1, n);
      if (from > to) { var t = from; from = to; to = t; }
      var name = String(r.name).trim().replace(/\s+/g, ' ').slice(0, 10);
      if (!name || out.some(function (x) { return nameKey(x.name) === nameKey(name); })) return;
      var code = String(r.code || '').replace(/\D/g, '').slice(0, 4);
      if (code.length !== 4 || out.some(function (x) { return x.code === code; })) {
        do { code = String(1000 + Math.floor(Math.random() * 9000)); } while (out.some(function (x) { return x.code === code; }));
      }
      var slot = +r.slot;
      if (!(slot >= 0 && slot < MAX) || usedSlot[slot]) slot = -1; else usedSlot[slot] = 1;
      out.push({ rid: r.rid || genRid(), code: code, name: name, slot: slot, levelId: lv.id, from: from, to: to, custom: !!r.custom, group: String(r.group || '').slice(0, 14) });
    });
    out.forEach(function (e) {
      if (e.slot >= 0) return;
      for (var s = 0; s < MAX; s++) if (!usedSlot[s]) { e.slot = s; usedSlot[s] = 1; break; }
    });
    return out;
  }
  function applySnapshot(snap) {
    if (!snap) return;
    var c = snap.config || {};
    var labels = (c.labels && typeof c.labels === 'object') ? c.labels : null;
    var rawLabel = labels ? (labels[c.scope] != null ? labels[c.scope] : '') : (c.label || '');
    var nc = CORE.normalizeConfig({
      levelId: c.levelId, from: c.from, to: c.to, time: c.time, teamCount: c.teamCount,
      scope: c.scope, label: rawLabel, gameMode: c.gameMode, totalRounds: c.totalRounds,
      phonicsBlank: c.phonicsBlank
    });
    B.levelId = nc.levelId; B.from = nc.from; B.to = nc.to; B.timeSec = nc.time; B.teamCount = nc.teamCount;
    B.scope = nc.scope; B.gameMode = nc.gameMode; B.totalRounds = nc.totalRounds;
    B.phonicsBlank = !!nc.phonicsBlank;
    B.labels = {
      academy: CORE.cleanLabel(labels ? labels.academy : (nc.scope !== 'class' ? c.label : ''), 'academy'),
      'class': CORE.cleanLabel(labels ? labels['class'] : (nc.scope === 'class' ? c.label : ''), 'class')
    };
    rebuildPool();
    B.roster = normRosterArray(snap.roster);
    var keep = B.roster.map(function (x) { return x.rid; });
    var gone = B.players.filter(function (p) { return p.rid && keep.indexOf(p.rid) < 0; });
    gone.forEach(function (p) {
      try { B.rt.send({ type: 'kicked', _to: p.id, playerId: p.id }); } catch (e) { }
      clearGoneTimer(p.id);
    });
    if (gone.length) B.players = B.players.filter(function (p) { return !(p.rid && keep.indexOf(p.rid) < 0); });
    B.players.forEach(function (p) {
      if (p.rid) { var e = findRosterByRid(p.rid); if (e) syncPlayerFromEntry(p, e); }
      else { p.levelId = B.levelId; p.from = B.from; p.to = B.to; }
    });
    if (B.teamCount) CORE.assignTeamsRoundRobin(B.players, B.teamCount);
    else B.players.forEach(function (p) { p.team = -1; });
    fillLevelSelect(); fillSetSelects(); fillTimeSelect(); fillTeamSelect();
    B.qrKey = '';
    saveSettings(); saveRoster(); syncUrl();
    broadcastState(); renderAll();
  }
  function loadPreset(id) {
    var list = loadSaves(), p = null;
    for (var i = 0; i < list.length; i++) if (list[i].id === id) { p = list[i]; break; }
    if (!p || !p.data) return;
    applySnapshot(p.data);
    B.activeSaveId = p.id;
    saveNow(true);
    closeSaveModal();
    toast("'" + p.name + "' 저장을 불러왔어요!", 2000);
  }
  function exportSaves() {
    var payload = {
      app: 'chaeum-spelling-bee-saves', v: 1, exportedAt: new Date().toISOString(),
      current: currentSnapshot(), presets: loadSaves()
    };
    var d = new Date();
    var fname = '채움_스펠링비_저장_' + d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + '.json';
    try {
      var blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url; a.download = fname;
      document.body.appendChild(a); a.click();
      setTimeout(function () { try { a.remove(); URL.revokeObjectURL(url); } catch (e) { } }, 900);
      svMsg('⬇ ' + fname + ' 내보내기 완료!', true);
      toast('저장 목록과 지금 세팅을 파일로 내보냈어요!', 2200);
    } catch (e) { svMsg('내보내기가 안 돼요: ' + (e && e.message ? e.message : e)); }
  }
  function importSavesFile(file) {
    if (!file) return;
    var rd = new FileReader();
    rd.onload = function () {
      var o = null;
      try { o = JSON.parse(String(rd.result || '')); } catch (e) { o = null; }
      if (!o || typeof o !== 'object') return svMsg('JSON 파일을 읽지 못했어요. 내보낸 파일(.json)을 골라 주세요.');
      var presets = Array.isArray(o.presets) ? o.presets : (Array.isArray(o.items) ? o.items : []);
      var cur = o.current || ((o.config && o.roster) ? { config: o.config, roster: o.roster } : null);
      if (!presets.length && !cur) return svMsg('이 파일에는 불러올 세팅이 없어요.');
      var list = loadSaves();
      var added = 0, updated = 0;
      presets.forEach(function (p) {
        if (!p || !p.name || !p.data) return;
        var idx = -1;
        for (var i = 0; i < list.length; i++) if (list[i].name === p.name || (p.id && list[i].id === p.id)) { idx = i; break; }
        var item = {
          id: p.id || ('s' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6)),
          name: String(p.name).slice(0, 30), memo: String(p.memo || '').slice(0, 40), at: +p.at || Date.now(), data: p.data
        };
        if (idx >= 0) { list[idx] = item; updated++; } else { list.push(item); added++; }
      });
      list.sort(function (a, b) { return (b.at || 0) - (a.at || 0); });
      persistSaves(list);
      if (cur) applySnapshot(cur);
      saveNow(true);
      renderSaveList(); renderSaveCurrentSummary();
      svMsg('파일에서 저장 ' + (added + updated) + '개' + (cur ? ' + 지금 세팅' : '') + '을 가져왔어요!', true);
      toast('파일에서 저장 목록을 가져왔어요!' + (cur ? ' 지금 세팅도 적용!' : ''), 2300);
    };
    rd.onerror = function () { svMsg('파일을 읽지 못했어요.'); };
    rd.readAsText(file);
  }

  /* ======================================================================
     STEP 1 (선생님 준비 모드) ↔ STEP 2 (대회 열기 5×5 칠판)
     ====================================================================== */
  function saveStep() { try { sessionStorage.setItem(LS_STEP, B.uiStep); } catch (e) { } }
  function isHall() { return B.phase === 'lobby' && B.uiStep === 'hall'; }
  function openQr() {
    if (B.phase !== 'lobby') return;
    B.qrOpen = true;
    closeSaveModal();
    renderAll();
    try { SFX.blip(); } catch (e) { }
  }
  function closeQr() {
    if (!B.qrOpen) return;
    B.qrOpen = false; B.uiStep = 'setup'; saveStep();
    renderAll();
    try { SFX.pop(); } catch (e) { }
  }
  function qrStartHall() {
    if (B.phase !== 'lobby') return;
    B.qrOpen = false; B.uiStep = 'hall'; saveStep(); B.qrKey = '';
    renderAll();
    try { SFX.blip(); } catch (e) { }
    toast('대회 칠판을 열었어요! 학생이 다 들어왔으면 [🎮 대회 시작!]을 눌러요.', 2200);
  }
  function editSettings() {
    if (B.phase !== 'lobby') return;
    B.qrOpen = false; B.uiStep = 'setup'; saveStep();
    renderAll();
    try { SFX.pop(); } catch (e) { }
    toast('설정 수정 — 학생 명단·코드는 그대로예요!', 1700);
  }

  function renderAll() {
    var lobby = B.phase === 'lobby';
    var hall = isHall();
    var qrOpen = lobby && !!B.qrOpen;
    $('#setupView').hidden = !(lobby && !hall && !qrOpen);
    $('#hallView').hidden = !(lobby && hall);
    $('#gameView').hidden = lobby;
    $('#qrView').hidden = !qrOpen;
    document.body.classList.toggle('in-lobby', lobby);
    document.body.classList.toggle('qr-open', qrOpen);
    var r2 = $('#bRow2'); if (r2) r2.hidden = lobby;
    if (lobby) { renderQR(); renderLobbyGrid(); renderHallGrid(); if (qrOpen) renderQrGrid(); }
    renderHeader();
    renderSettingsUI();
    if (!lobby) {
      renderTeamStrip();
      renderGrid();
      renderLiveBar();
    } else {
      $('#liveBar').hidden = true;
    }
    updateControls();
    updateTimerUI();
  }

  function renderHeader() {
    var mi = modeInfo();
    $('#roundNum').textContent = String(B.round);
    var rtw = $('#roundTotalWrap'); if (rtw) rtw.hidden = !mi.isScore;
    var rt = $('#roundTotal'); if (rt) rt.textContent = String(B.totalRounds);
    var ast = $('#aliveStat'); if (ast) ast.hidden = mi.isScore;
    $('#aliveNum').textContent = String(alivePlayers().length);
    $('#totalNum').textContent = String(B.players.length);
    var tag = $('#phaseTag');
    if (B.phase === 'lobby') tag.textContent = mi.isScore
      ? '학생 입장을 기다려요 · 다득점 ' + B.totalRounds + '라운드 · 틀려도 계속 도전!'
      : '학생 입장을 기다려요 · 최대 25명 (5×5) · 코드번호로 입장!';
    else if (B.phase === 'round') tag.textContent = B.paused ? '라운드를 잠깐 멈췄어요'
      : (mi.isScore ? ('ROUND ' + B.round + ' / ' + B.totalRounds + ' 진행 중 — 틀려도 계속! 정답 많은 순!') : ('ROUND ' + B.round + ' 진행 중 — 제출한 학생부터 O / X!'));
    else if (B.phase === 'reveal') tag.textContent = B.finale
      ? (mi.isScore ? (B.finishEarly ? '경기 종료! 다득점 시상식 준비 중...' : '마지막 라운드 끝! 시상식 준비 중...') : '최후의 1인이 가려졌어요!')
      : ('ROUND ' + B.round + ' / ' + B.totalRounds + ' 결과 — 다음 라운드를 눌러 계속!');
    else tag.textContent = mi.isScore ? '대회 끝! 정답 많은 순 시상식!' : '대회 끝! 최후의 1인 탄생!';
  }

  /* 대회 구분 · 경기 규칙 배지·토글·리본을 한쌍에 그리기 */
  function renderCompUI() {
    var si = scopeInfo(), mi = modeInfo();
    paintBadge($('#brandScopeBadge'), si); paintModeBadge($('#brandModeBadge'), mi);
    var bt = $('#brandTitle'); if (bt) { bt.textContent = si.title; bt.title = si.title; }
    var rib = $('#lobbyRibbon'); if (rib) rib.className = 'b-comp-ribbon ' + si.scope;
    paintBadge($('#lobbyScopeBadge'), si); paintModeBadge($('#lobbyModeBadge'), mi);
    var lct = $('#lobbyCompTitle'); if (lct) { lct.textContent = si.title; lct.title = si.title; }
    /* STEP 2 대회 칠판 헤더 — 대회 배지 · 규칙 배지 · 대회 이름 */
    paintBadge($('#hallScopeBadge'), si); paintModeBadge($('#hallModeBadge'), mi);
    var hr = $('#hallRibbon'); if (hr) hr.className = 'hall-ribbon ' + si.scope + (mi.isScore ? ' is-score' : '');
    var ht = $('#hallTitle'); if (ht) { ht.textContent = si.title; ht.title = si.title; }
    document.title = si.title + (mi.isScore ? ' · 다득점 ' + mi.totalRounds + '라운드' : ' · 서바이벌') + ' · 칠판 보드';

    var editable = B.phase === 'lobby';
    var sbBar = $('#scopeBar'); if (sbBar) sbBar.classList.toggle('is-class', si.isClass);
    ['scopeAcademyBtn', 'scopeClassBtn'].forEach(function (id) {
      var btn = $('#' + id); if (!btn) return;
      var on = btn.dataset.scope === si.scope;
      btn.classList.toggle('on', on); btn.setAttribute('aria-checked', on ? 'true' : 'false'); btn.disabled = !editable;
    });
    ['modeSurvivalBtn', 'modeScoreBtn'].forEach(function (id) {
      var btn = $('#' + id); if (!btn) return;
      var on = btn.dataset.mode === mi.mode;
      btn.classList.toggle('on', on); btn.setAttribute('aria-checked', on ? 'true' : 'false'); btn.disabled = !editable;
    });
    var inp = $('#scopeLabelInput');
    if (inp) {
      if (document.activeElement !== inp) inp.value = si.label;
      inp.placeholder = si.placeholder; inp.maxLength = si.max; inp.disabled = !editable;
      inp.setAttribute('aria-label', si.isClass ? '반 이름' : '행사 이름');
    }
    var cap = $('#scopeLabelCaption'); if (cap) cap.textContent = si.isClass ? '반 이름' : '행사 이름';
    var rsel = $('#selRounds');
    if (rsel) { rsel.hidden = !mi.isScore; rsel.value = String(B.totalRounds); rsel.disabled = !editable; }
  }

  function renderSettingsUI() {
    var editable = B.phase === 'lobby';
    ['selLevel', 'selFrom', 'selTo', 'selTime', 'selTeam'].forEach(function (id) {
      var el = $('#' + id); if (el) el.disabled = !editable;
    });
    renderCompUI();
    var lv = CORE.levelById(B.levelId);
    var mi = modeInfo();
    var note = B.phonicsBlank ? ' · 🐣 파닉스 빈칸' : '';
    var sum = (lv ? lv.name + ' (' + lv.ko + ')' : B.levelId) + ' · Set ' + B.from + '~' + B.to +
      ' · ' + B.pool.length + '단어 · ' + B.timeSec + '초 · ' +
      (B.teamCount ? ('팀전 ' + B.teamCount + '팀') : '개인전') +
      ' · ' + (mi.isScore ? ('다득점 ' + mi.totalRounds + '라운드') : '서바이벌') +
      ' · 최대 ' + MAX + '명' + note;
    var pt = $('#phonicsToggle');
    if (pt) {
      pt.disabled = !editable;
      pt.classList.toggle('on', !!B.phonicsBlank);
      pt.setAttribute('aria-pressed', B.phonicsBlank ? 'true' : 'false');
    }
    var pbadge = $('#phonicsBadge');
    if (pbadge) pbadge.hidden = !B.phonicsBlank;
    document.body.classList.toggle('phonics-mode', !!B.phonicsBlank);
    var ac = $('#addRangeChip');
    if (ac) {
      var rt = (lv ? (lv.name + ' (' + lv.ko + ')') : B.levelId) + ' · Set ' + B.from + '~' + B.to + ' · ' + B.pool.length + '단어';
      ac.textContent = '📚 ' + rt;
      ac.title = '지금 단계·Set 범위: ' + rt + ' — [💾 저장 · 번호 생성]하면 이 범위로 카드가 만들어져요!';
    }
    $('#setSummary').textContent = sum;
    var hm = $('#hallMeta');
    if (hm) {
      hm.textContent = (lv ? lv.name : B.levelId) + ' · Set ' + B.from + '~' + B.to + ' · ' + B.timeSec + '초 · ' +
        (B.teamCount ? ('팀전 ' + B.teamCount + '팀') : '개인전') +
        ' · ' + (mi.isScore ? ('다득점 ' + mi.totalRounds + '라운드') : '서바이벌') +
        (B.phonicsBlank ? ' · 🐣 파닉스 빈칸' : '');
    }
  }

  function renderLobbyGrid() {
    var grid = $('#lobbyGrid');
    if (grid) {
      var firstEmpty = -1;
      for (var s0 = 0; s0 < COLS * ROWS; s0++) {
        if (!rosterBySlot(s0) && !playerBySlot(s0)) { firstEmpty = s0; break; }
      }
      var html = '';
      for (var slot = 0; slot < COLS * ROWS; slot++) {
        var e = rosterBySlot(slot);
        var gue = e ? null : playerBySlot(slot);
        if (e) {
          var p = playerByRid(e.rid);
          var joined = !!p;
          html += '<div class="lcell ' + (joined ? 'lcell-in' : 'lcell-wait') + '" data-slot="' + slot + '" data-rid="' + esc(e.rid) + '">' +
            '<div class="lcell-top">' +
              '<span class="lcell-slot">' + pad2(slot + 1) + '</span>' +
              '<span class="lcell-deck' + (e.custom ? ' custom' : '') + '">' + esc(deckShort(e.levelId, e.from, e.to)) + '</span>' +
              '<button type="button" class="lcell-edit" data-edit="' + esc(e.rid) + '" aria-label="' + esc(e.name) + ' 설정">✎</button>' +
            '</div>' +
            '<div class="lcell-name">' + esc(e.name) + '</div>' +
            '<div class="lcell-code"># ' + esc(e.code) + '</div>' +
            '<div class="lcell-state">' + (joined ? '<span class="in-badge">✓ 입장 완료</span>' : '대기 중') + '</div>' +
          '</div>';
        } else if (gue) {
          html += '<div class="lcell lcell-in lcell-guest" data-slot="' + slot + '">' +
            '<div class="lcell-top">' +
              '<span class="lcell-slot">' + pad2(slot + 1) + '</span>' +
              '<span class="lcell-deck">' + esc(deckShort(gue.levelId || B.levelId, gue.from || B.from, gue.to || B.to)) + '</span>' +
              '<button type="button" class="lcell-edit" data-kick="' + esc(gue.id) + '" aria-label="' + esc(gue.name) + ' 빼기">✕</button>' +
            '</div>' +
            '<div class="lcell-name">' + esc(gue.name) + '</div>' +
            '<div class="lcell-code">이름 입장 · 게스트</div>' +
            '<div class="lcell-state"><span class="in-badge">✓ 입장 완료</span></div>' +
          '</div>';
        } else {
          html += '<div class="lcell lcell-empty' + (slot === firstEmpty ? ' has-add' : '') + '" data-slot="' + slot + '">' +
            '<span class="lcell-slot">' + pad2(slot + 1) + '</span>' +
            (slot === firstEmpty ? '<button type="button" class="lcell-add" data-add="1">+ 학생 추가</button>' : '') +
          '</div>';
        }
      }
      grid.innerHTML = html;
      Array.prototype.forEach.call(grid.querySelectorAll('[data-edit]'), function (btn) {
        btn.addEventListener('click', function (ev) { ev.stopPropagation(); openRosterEdit(this.dataset.edit); });
      });
      Array.prototype.forEach.call(grid.querySelectorAll('[data-kick]'), function (btn) {
        btn.addEventListener('click', function (ev) { ev.stopPropagation(); askKick(this.dataset.kick); });
      });
      Array.prototype.forEach.call(grid.querySelectorAll('.lcell[data-rid]'), function (cell) {
        cell.addEventListener('click', function () { openRosterEdit(this.dataset.rid); });
      });
      Array.prototype.forEach.call(grid.querySelectorAll('[data-add]'), function (btn) {
        btn.addEventListener('click', function (ev) { ev.stopPropagation(); openRosterEdit(null); });
      });
    }
    var rc = $('#rosterCount'); if (rc) rc.textContent = B.roster.length + '/' + MAX;
    var ic = $('#rosterInCount');
    if (ic) {
      var inN = B.players.length;
      ic.textContent = '입장 ' + inN + '명';
      ic.style.opacity = inN ? '1' : '.65';
    }
  }

  /* STEP 2 · 대회가 열린 5×5 칠판 — 이름 + #4자리 코드 + 입장 배지 (설정/입력 없음, 크고 깨끗하게!) */
  function renderHallGrid() {
    var grid = $('#hallGrid'); if (!grid) return;
    var html = '';
    for (var slot = 0; slot < COLS * ROWS; slot++) {
      var e = rosterBySlot(slot);
      var gue = e ? null : playerBySlot(slot);
      if (e) {
        var p = playerByRid(e.rid);
        var joined = !!p;
        html += '<div class="hcell ' + (joined ? 'hcell-in' : 'hcell-wait') + '" data-slot="' + slot + '" data-rid="' + esc(e.rid) + '">' +
          '<span class="hcell-slot">' + pad2(slot + 1) + (e.group ? ' · ' + esc(e.group) : '') + '</span>' +
          '<div class="hcell-name">' + esc(e.name) + '</div>' +
          '<div class="hcell-code"># ' + esc(e.code) + '</div>' +
          '<div class="hcell-state">' + (joined ? '<span class="in-badge">✓ 입장 완료</span>' : '대기 중') + '</div>' +
        '</div>';
      } else if (gue) {
        html += '<div class="hcell hcell-in hcell-guest" data-slot="' + slot + '">' +
          '<button type="button" class="hcell-kick" data-kick="' + esc(gue.id) + '" aria-label="' + esc(gue.name) + ' 빼기">✕</button>' +
          '<span class="hcell-slot">' + pad2(slot + 1) + '</span>' +
          '<div class="hcell-name">' + esc(gue.name) + '</div>' +
          '<div class="hcell-code hcell-guest-tag">이름 입장 · 게스트</div>' +
          '<div class="hcell-state"><span class="in-badge">✓ 입장 완료</span></div>' +
        '</div>';
      } else {
        html += '<div class="hcell hcell-empty" data-slot="' + slot + '"><span class="hcell-slot">' + pad2(slot + 1) + '</span></div>';
      }
    }
    grid.innerHTML = html;
    Array.prototype.forEach.call(grid.querySelectorAll('[data-kick]'), function (btn) {
      btn.addEventListener('click', function (ev) { ev.stopPropagation(); askKick(this.dataset.kick); });
    });
    var hc = $('#hallCount');
    if (hc) hc.innerHTML = '입장 <b>' + B.players.length + '</b>명 · 명단 <b>' + B.roster.length + '</b>명';
  }

  /* STEP 1.5 · [📱 QR 열기] 입장 창 — 학생이 교실 뒤에서도 보이는 큰 번호 카드 5×5 */
  function renderQrGrid() {
    var grid = $('#qrGrid'); if (!grid) return;
    var html = '';
    for (var slot = 0; slot < COLS * ROWS; slot++) {
      var e = rosterBySlot(slot);
      var gue = e ? null : playerBySlot(slot);
      if (e) {
        var p = playerByRid(e.rid);
        var joined = !!p;
        html += '<div class="qcell ' + (joined ? 'qcell-in' : 'qcell-wait') + '" data-slot="' + slot + '">' +
          '<span class="qcell-slot">' + pad2(slot + 1) + (e.group ? ' · ' + esc(e.group) : '') + '</span>' +
          '<span class="qcell-deck' + (e.custom ? ' custom' : '') + '">' + esc(deckShort(e.levelId, e.from, e.to)) + '</span>' +
          '<div class="qcell-name">' + esc(e.name) + '</div>' +
          '<div class="qcell-code"># ' + esc(e.code) + '</div>' +
          '<div class="qcell-state">' + (joined ? '<span class="in-badge">✓ 입장 완료</span>' : '대기 중') + '</div>' +
        '</div>';
      } else if (gue) {
        html += '<div class="qcell qcell-in qcell-guest" data-slot="' + slot + '">' +
          '<span class="qcell-slot">' + pad2(slot + 1) + '</span>' +
          '<span class="qcell-deck">' + esc(deckShort(gue.levelId || B.levelId, gue.from || B.from, gue.to || B.to)) + '</span>' +
          '<div class="qcell-name">' + esc(gue.name) + '</div>' +
          '<div class="qcell-code">게스트</div>' +
          '<div class="qcell-state"><span class="in-badge">✓ 입장 완료</span></div>' +
        '</div>';
      } else {
        html += '<div class="qcell qcell-empty" data-slot="' + slot + '"><span class="qcell-slot">' + pad2(slot + 1) + '</span></div>';
      }
    }
    grid.innerHTML = html;
    var qc = $('#qrCount');
    if (qc) qc.innerHTML = '입장 <b>' + B.players.length + '</b>명 · 명단 <b>' + B.roster.length + '</b>명';
  }

  function renderTeamStrip() {
    var el = $('#teamStrip');
    if (!el) return;
    if (!B.teamCount) { el.hidden = true; el.innerHTML = ''; return; }
    el.hidden = false;
    var isScore = B.gameMode === 'score';
    var stats = CORE.teamStats(B.players, B.teamCount);
    var pts = {};
    if (isScore) B.players.forEach(function (p) { if (p.team >= 0) pts[p.team] = (pts[p.team] || 0) + (p.correctCount || 0); });
    var max = 0, active = 0;
    stats.forEach(function (t) {
      var v = isScore ? (pts[t.id] || 0) : t.alive;
      if (v > max) max = v;
      if (isScore ? t.total > 0 : t.alive > 0) active++;
    });
    var leadOpen = active > 1;
    el.innerHTML = '';
    stats.forEach(function (t) {
      var v = isScore ? (pts[t.id] || 0) : t.alive;
      var span = document.createElement('span');
      span.className = 'team-chip' + (leadOpen && v === max && max > 0 ? ' lead' : '');
      span.style.setProperty('--tb-bg', t.bg);
      span.innerHTML = '<i class="team-dot" style="background:' + t.color + '"></i> ' + esc(t.name) + ' <b>' + v + '</b><small>' + (isScore ? '점' : '/' + t.total + ' 생존') + '</small>';
      el.appendChild(span);
    });
  }

  function cellKey(p, isWinner) {
    var isScore = B.gameMode === 'score';
    return p.id + '|' + (isScore ? 'S' : (p.alive ? 'A' : 'D')) + '|' + (p.result || '') + '|' + (p.answered ? '1' : '0') + '|' + (isWinner ? 'W' : '') + '|' + (p.correctCount || 0);
  }
  function cellHTML(slot) {
    var p = playerBySlot(slot);
    if (!p) return '<div class="cell cell-empty" data-slot="' + slot + '"></div>';
    var isScore = B.gameMode === 'score';
    var td = (p.team >= 0 && B.teamCount) ? CORE.teamDef(p.team) : null;
    var dot = td ? '<span class="cell-dot" style="background:' + td.color + '"></span>' : '';
    var isWinner = B.phase === 'winner' && B.winners.some(function (w) { return w.id === p.id; });
    var cls = 'cell' + (isScore ? ' cell-score-mode' : '');
    var mark = '';
    if (isScore) {
      if (p.result === 'O') { cls += ' cell-ok'; mark = '<span class="cell-mark mark-o">O</span>'; }
      else if (p.result === 'X') { cls += ' cell-miss'; mark = '<span class="cell-mark mark-x-soft">X</span>'; }
      else { cls += ' cell-wait'; mark = '<span class="cell-mark mark-wait"><i></i><i></i><i></i></span>'; }
    } else if (!p.alive) {
      cls += ' cell-dead';
      mark = '<span class="cell-mark mark-x">X</span>';
    } else if (p.result === 'O') {
      cls += ' cell-ok';
      mark = '<span class="cell-mark mark-o">O</span>';
    } else {
      cls += ' cell-wait';
      mark = '<span class="cell-mark mark-wait"><i></i><i></i><i></i></span>';
    }
    if (isWinner) cls += ' cell-win';
    var count = p.correctCount || 0;
    if (B.cellMarks[slot] !== cellKey(p, isWinner) && (p.result === 'O' || p.result === 'X')) cls += ' fresh';
    var deck = deckShort(p.levelId || B.levelId, p.from || B.from, p.to || B.to);
    var streak = (p.alive && (p.streak || 0) >= 2) ? '<span class="cell-streak">' + p.streak + '연속</span>' : '';
    var badge;
    if (isScore) {
      badge = '<span class="cell-score' + (isWinner ? ' champion' : '') + '">' +
        (isWinner ? '<img src="../img/crown.svg?v=2" alt="1등 왕관">' : '') +
        '<b>' + count + '</b>점</span>';
    } else {
      badge = isWinner
        ? '<img class="cell-crown" src="../img/crown.svg?v=2" alt="우승 왕관">'
        : (p.alive ? '<img class="cell-badge" src="../img/bee_badge.svg?v=2" alt="생존">' : '');
    }
    return '<div class="' + cls + '" data-slot="' + slot + '" data-pid="' + esc(p.id) + '">' +
      '<div class="cell-top">' + dot + '<span class="cell-name">' + esc(p.name) + '</span>' +
      (p.connected === false ? '<span class="cell-off">끊김</span>' : '') + '</div>' +
      badge +
      '<div class="cell-body">' + mark + '</div>' +
      (deck ? '<span class="cell-deck">' + esc(deck) + '</span>' : '') + streak +
      '</div>';
  }

  function renderGrid() {
    var grid = $('#grid'); if (!grid) return;
    var next = {};
    var html = '';
    for (var s = 0; s < COLS * ROWS; s++) {
      var p = playerBySlot(s);
      if (p) {
        var isWinner = B.phase === 'winner' && B.winners.some(function (w) { return w.id === p.id; });
        next[s] = cellKey(p, isWinner);
      } else next[s] = '';
      html += cellHTML(s);
    }
    grid.innerHTML = html;
    B.cellMarks = next;
  }

  function renderLiveBar() {
    var bar = $('#liveBar'); if (!bar) return;
    if (!B.players.length) { bar.hidden = true; bar.innerHTML = ''; return; }
    bar.hidden = false;
    var ps = B.players.slice().sort(function (a, b) { return a.slot - b.slot; });
    var html = '';
    ps.forEach(function (p) {
      var td = (p.team >= 0 && B.teamCount) ? CORE.teamDef(p.team) : null;
      html += '<span class="b-live-chip' + (p.connected === false ? ' gone' : '') + '">' +
        (td ? '<i class="team-dot" style="background:' + td.color + '"></i> ' : '') + esc(p.name) +
        (B.gameMode === 'score' ? (' · ' + (p.correctCount || 0) + '점') : (p.alive ? '' : ' · OUT')) +
        '<button type="button" class="bx" data-kick="' + esc(p.id) + '" aria-label="' + esc(p.name) + ' 빼기">✕</button></span>';
    });
    bar.innerHTML = html;
    var xs = bar.querySelectorAll('[data-kick]');
    for (var i = 0; i < xs.length; i++) xs[i].addEventListener('click', function () { askKick(this.dataset.kick); });
  }

  function updateControls() {
    var nb = $('#nextBtn'), pb = $('#pauseBtn'), nr = $('#newRoomBtn'), fb = $('#finishBtn');
    var mi = modeInfo();
    if (fb) {
      fb.hidden = !mi.isScore;
      fb.textContent = B.finishArm ? '한 번 더 누르면 종료!' : '경기 종료';
    }
    if (B.phase === 'lobby') {
      nb.textContent = '대회 시작';
      nb.disabled = !B.players.length;
      pb.disabled = true; pb.textContent = '정지'; pb.classList.remove('on');
      if (fb) fb.disabled = true;
      nr.disabled = false;
    } else if (B.phase === 'round') {
      nb.textContent = '라운드 진행 중'; nb.disabled = true;
      pb.disabled = false; pb.textContent = B.paused ? '▶ 계속' : '정지'; pb.classList.toggle('on', !!B.paused);
      if (fb) fb.disabled = false;
      nr.disabled = true;
    } else if (B.phase === 'reveal') {
      nb.textContent = B.finale ? (mi.isScore ? '시상식 준비 중...' : '우승자 발표 중...') : '▶ 다음 라운드';
      nb.disabled = !!B.finale;
      pb.disabled = true; pb.textContent = '정지'; pb.classList.remove('on');
      if (fb) fb.disabled = !!B.finale;
      nr.disabled = true;
    } else {
      nb.textContent = '다시 하기'; nb.disabled = false;
      pb.disabled = true; pb.textContent = '정지'; pb.classList.remove('on');
      if (fb) fb.disabled = true;
      nr.disabled = false;
    }
  }

  function updateTimerUI(remain) {
    var box = $('#timerBox'), num = $('#timerNum');
    if (!box || !num) return;
    if (B.phase === 'round') {
      if (remain == null) remain = currentRemain();
      var sec = Math.max(0, Math.ceil(remain / 1000));
      num.textContent = String(sec);
      box.style.setProperty('--p', Math.max(0, Math.min(100, remain / (B.timeSec * 1000) * 100)).toFixed(1));
      box.classList.toggle('low', remain <= 5000 && !B.paused);
      box.classList.toggle('paused', !!B.paused);
    } else {
      var lobby = B.phase === 'lobby';
      num.textContent = B.phase === 'winner' ? '★' : (lobby ? String(B.timeSec) : '–');
      box.style.setProperty('--p', (B.phase === 'winner' || !lobby) ? '0' : '100');
      box.classList.remove('low', 'paused');
      box.classList.toggle('done', !lobby);
    }
  }

  function renderAwardList() {
    var ol = $('#awardList'); if (!ol) return;
    ol.innerHTML = '';
    B.ranking.forEach(function (r) {
      var td = (r.team >= 0 && B.teamCount) ? CORE.teamDef(r.team) : null;
      var cls = 'award-item r' + (r.rank <= 3 ? r.rank : 'x') + (r.co ? ' co' : '');
      var li = document.createElement('li');
      li.className = cls;
      li.innerHTML = '<span class="award-medal">' + (r.rank <= 3 ? '<b>' + r.rank + '</b>등' : r.rank + '등') + '</span>' +
        (td ? '<span class="cell-dot" style="background:' + td.color + '"></span>' : '') +
        '<b class="award-name">' + esc(r.name) + '</b>' +
        (r.co ? '<span class="award-co">공동 ' + r.rank + '등</span>' : '') +
        (r.rank === 1 ? '<img class="award-crown" src="../img/crown.svg?v=2" alt="1등 왕관">' : '') +
        '<span class="award-score"><b>' + (r.correctCount || 0) + '</b>점</span>';
      ol.appendChild(li);
    });
  }

  function showWinnerModal() {
    var si = scopeInfo(), mi = modeInfo();
    var card = $('#winnerCard');
    if (card) card.className = 'modal-card winb-card frame-royal ' + (si.isClass ? 'is-class' : 'is-academy') + (mi.isScore ? ' is-score' : ' is-survival');
    paintBadge($('#winScopeBadge'), si); paintModeBadge($('#winModeBadge'), mi);
    var rib = $('#winRibbonText'); if (rib) rib.textContent = si.winnerTitle;
    var kick = $('#winKicker');
    if (mi.isScore) {
      if (kick) kick.textContent = 'FINAL AWARD!';
      $('#winSurvivalBody').hidden = true;
      $('#winScoreBody').hidden = false;
      $('#winScoreTitle').textContent = B.finishEarly ? '경기 종료! 다득점 시상식' : '다득점 시상식';
      renderAwardList();
      $('#winScoreSub').textContent = '총 ' + B.round + '라운드 진행' + (B.finishEarly ? ' (조기 마감)' : '') + ' · 동점은 정답 속도가 빠른 친구가 앞서요!';
      $('#winnerModal').hidden = false;
      return;
    }
    if (kick) kick.textContent = B.coWin ? 'CO-CHAMPIONS!' : 'CHAMPION!';
    $('#winSurvivalBody').hidden = false;
    $('#winScoreBody').hidden = true;
    var wins = B.winners;
    var tr = $('#winTrophy');
    if (tr) tr.innerHTML = '<img src="../img/trophy.svg?v=2" alt="챔피언 트로피">';
    $('#winTitle').textContent = B.coWin ? '공동 우승!' : '최후의 1인!';
    $('#winName').textContent = wins.map(function (w) { return w.name; }).join(' · ') || '—';
    var parts = [];
    if (B.teamCount && wins.length && wins[0].team >= 0) {
      var tdef = CORE.teamDef(wins[0].team);
      parts.push('우승 팀 ' + (tdef ? tdef.name : ''));
    }
    if (wins.length > 4) {
      parts.push('공동 우승 ' + wins.length + '명 · 정답 ' + (wins[0].correctCount || 0) + '개');
    } else {
      wins.forEach(function (w) { parts.push(w.name + ' 정답 ' + (w.correctCount || 0) + '개'); });
    }
    parts.push('ROUND ' + B.round + ' 종료');
    $('#winSub').textContent = parts.join(' · ');
    $('#winnerModal').hidden = false;
  }
  function hideWinnerModal() { var m = $('#winnerModal'); if (m) m.hidden = true; }

  /* ======================================================================
     CONFETTI (황금 색종이)
     ====================================================================== */
  var confetti = (function () {
    var cv = $('#confetti');
    if (!cv) return { burst: function () { }, rain: function () { } };
    var ctx = cv.getContext('2d');
    var parts = [], raf = null;
    var COLORS = ['#FFD86B', '#F4C95D', '#FFF3C4', '#D99B26', '#FFE9A8', '#FFF6DC', '#FFB8C8', '#B9A2FF'];
    function resize() {
      var dpr = Math.min(window.devicePixelRatio || 1, 2);
      cv.width = Math.floor(innerWidth * dpr);
      cv.height = Math.floor(innerHeight * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    window.addEventListener('resize', resize);
    resize();
    function spawn(x, y, n, power) {
      for (var i = 0; i < n; i++) {
        var ang = Math.random() * Math.PI * 2, sp = (2 + Math.random() * 7) * (power || 1);
        parts.push({
          x: x, y: y, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp - 4,
          w: 5 + Math.random() * 7, h: 5 + Math.random() * 7,
          c: COLORS[(Math.random() * COLORS.length) | 0],
          round: Math.random() < 0.4,
          rot: Math.random() * 6, vr: (Math.random() - 0.5) * 0.4,
          life: 80 + Math.random() * 50
        });
      }
      if (!raf) raf = requestAnimationFrame(loop);
    }
    function loop() {
      ctx.clearRect(0, 0, innerWidth, innerHeight);
      for (var i = parts.length - 1; i >= 0; i--) {
        var p = parts[i];
        p.vy += 0.26; p.x += p.vx; p.y += p.vy; p.vx *= 0.99; p.rot += p.vr; p.life--;
        if (p.life <= 0 || p.y > innerHeight + 20) { parts.splice(i, 1); continue; }
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
        ctx.fillStyle = p.c;
        if (p.round) { ctx.beginPath(); ctx.arc(0, 0, p.w / 2, 0, Math.PI * 2); ctx.fill(); }
        else ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        ctx.restore();
      }
      if (parts.length) raf = requestAnimationFrame(loop);
      else { raf = null; ctx.clearRect(0, 0, innerWidth, innerHeight); }
    }
    return {
      burst: function (x, y, n, power) { spawn(x, y, n || 40, power || 1); },
      rain: function (n) {
        for (var i = 0; i < (n || 80); i++) {
          spawn(Math.random() * innerWidth, -10, 1, 0.5);
          var p = parts[parts.length - 1];
          p.vy = 2 + Math.random() * 3; p.vx = (Math.random() - 0.5) * 2.4;
        }
        if (!raf) raf = requestAnimationFrame(loop);
      }
    };
  })();

  /* ======================================================================
     BGM (sfx.js · 4 tracks)
     ====================================================================== */
  function bgmTrackName(id) {
    var list = (SFX && SFX.bgmTracks ? SFX.bgmTracks() : []) || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i].name;
    return list.length ? list[0].name : '배경음악';
  }
  function fillBgmTracks() {
    var sel = $('#bgmTrackSel');
    if (!sel || !SFX || !SFX.bgmTracks) return;
    var list = SFX.bgmTracks() || [];
    var html = '';
    for (var i = 0; i < list.length; i++) html += '<option value="' + list[i].id + '">' + esc(list[i].name) + '</option>';
    sel.innerHTML = html;
    sel.value = SFX.bgmGetTrack ? SFX.bgmGetTrack() : 'marimba';
  }
  function selectBgmTrack(id, silent) {
    if (!SFX || !SFX.bgmTrack) return;
    var picked = SFX.bgmTrack(id);
    try { localStorage.setItem(BGM_TRACK_LS, picked); } catch (e) { }
    var sel = $('#bgmTrackSel');
    if (sel && sel.value !== picked) sel.value = picked;
    if (!silent) {
      try { SFX.warm(); } catch (e) { }
      toast(bgmTrackName(picked) + ' 로 바꿨어요!' + (SFX.bgmIsOn && SFX.bgmIsOn() ? '' : ' (꺼짐 상태)'), 1500);
    }
  }
  function updateBgmBtn() {
    var btn = $('#bgmBtn'); if (!btn) return;
    var on = (SFX && SFX.bgmIsOn) ? SFX.bgmIsOn() : false;
    btn.textContent = on ? '♪' : '✕';
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    btn.title = on ? '배경음악 끄기' : '배경음악 켜기';
    btn.classList.toggle('on', on);
  }
  function initBgm() {
    if (!SFX || !SFX.bgmEnable) return;
    var saved = '1';
    try { saved = localStorage.getItem(BGM_LS) || '1'; } catch (e) { }
    SFX.bgmEnable(saved !== '0');
    try { SFX.bgmPause(true); } catch (e) { }
    var savedTrack = 'marimba';
    try { savedTrack = localStorage.getItem(BGM_TRACK_LS) || 'marimba'; } catch (e) { }
    if (SFX.bgmTrack) SFX.bgmTrack(savedTrack);
    fillBgmTracks();
    var sel = $('#bgmTrackSel');
    if (sel) sel.addEventListener('change', function () { selectBgmTrack(sel.value); });
    updateBgmBtn();
    var btn = $('#bgmBtn');
    if (btn) btn.addEventListener('click', function () {
      var now = SFX.bgmEnable(!SFX.bgmIsOn());
      try { localStorage.setItem(BGM_LS, now ? '1' : '0'); } catch (e) { }
      try { SFX.warm(); } catch (e) { }
      updateBgmBtn();
      if (now && !(B.phase === 'round' && !B.paused)) toast(bgmTrackName(SFX.bgmGetTrack ? SFX.bgmGetTrack() : '') + ' 음악 준비 완료! 라운드를 시작하면 나와요.', 1600);
      else toast(now ? (bgmTrackName(SFX.bgmGetTrack ? SFX.bgmGetTrack() : '') + ' 음악을 켰어요!') : '배경음악을 껐어요.', 1400);
    });
  }

  /* ======================================================================
     INIT
     ====================================================================== */
  function init() {
    loadSettings();
    loadRoster();
    applyRoomDefaultsToRoster();
    saveRoster();
    try { B.uiStep = sessionStorage.getItem(LS_STEP) === 'hall' ? 'hall' : 'setup'; } catch (e) { B.uiStep = 'setup'; }
    fillLevelSelect();
    fillSetSelects();
    fillTimeSelect();
    fillTeamSelect();
    syncUrl();
    B._lastSettingsJson = JSON.stringify(settingsPayload());
    updateSaveStatus();

    $('#selLevel').addEventListener('change', function () {
      B.levelId = this.value;
      var n = CORE.setCountOf(B.levelId);
      B.from = 1; B.to = n;
      fillSetSelects(); rebuildPool();
      applyRoomDefaultsToRoster();
      saveSettings(); saveRoster(); syncUrl(); B.qrKey = '';
      broadcastState(); renderAll();
    });
    $('#selFrom').addEventListener('change', function () {
      B.from = +this.value;
      if (B.from > B.to) { B.to = B.from; $('#selTo').value = String(B.to); }
      rebuildPool(); applyRoomDefaultsToRoster(); saveSettings(); saveRoster(); syncUrl(); B.qrKey = '';
      broadcastState(); renderAll();
    });
    $('#selTo').addEventListener('change', function () {
      B.to = +this.value;
      if (B.to < B.from) { B.from = B.to; $('#selFrom').value = String(B.from); }
      rebuildPool(); applyRoomDefaultsToRoster(); saveSettings(); saveRoster(); syncUrl(); B.qrKey = '';
      broadcastState(); renderAll();
    });
    $('#selTime').addEventListener('change', function () {
      B.timeSec = +this.value; saveSettings(); syncUrl(); B.qrKey = ''; broadcastState(); renderAll();
    });
    $('#selTeam').addEventListener('change', function () {
      B.teamCount = +this.value;
      if (B.teamCount) CORE.assignTeamsRoundRobin(B.players, B.teamCount);
      else B.players.forEach(function (p) { p.team = -1; });
      saveSettings(); syncUrl(); B.qrKey = ''; broadcastState(); renderAll();
      toast(B.teamCount ? ('팀전 ' + B.teamCount + '팀! 입장 순서대로 팀을 나눴어요') : '개인전으로 바꿨어요', 1800);
    });

    /* ---- 대회 구분 (학원 대회 | 반별 대회) + 이름 입력 ---- */
    function onScopePick(sc) {
      if (B.phase !== 'lobby') return;
      sc = CORE.cleanScope(sc);
      if (B.scope === sc) return;
      B.scope = sc;
      saveSettings(); saveRoster(); syncUrl(); B.qrKey = '';
      broadcastState(); renderAll();
      var si = scopeInfo();
      toast(si.isClass ? ('반별 대회로 바꿨어요 — ' + si.title) : ('학원 대회로 바꿨어요 — ' + si.title), 1800);
    }
    $('#scopeAcademyBtn').addEventListener('click', function () { onScopePick('academy'); });
    $('#scopeClassBtn').addEventListener('click', function () { onScopePick('class'); });
    var labInp = $('#scopeLabelInput');
    if (labInp) {
      labInp.addEventListener('input', function () {
        if (B.phase !== 'lobby') return;
        B.labels[B.scope] = CORE.cleanLabel(this.value, B.scope);
        saveSettings(); saveRoster(); syncUrl(); B.qrKey = '';
        broadcastState(); renderAll();
      });
      labInp.addEventListener('blur', function () { this.value = scopeInfo().label; });
    }

    /* ---- 경기 규칙 (서바이벌 | 다득점) + 라운드 수 ---- */
    function onModePick(md) {
      if (B.phase !== 'lobby') return;
      md = CORE.cleanMode(md);
      if (B.gameMode === md) return;
      B.gameMode = md;
      saveSettings(); saveRoster(); syncUrl(); B.qrKey = '';
      broadcastState(); renderAll();
      var mi = modeInfo();
      toast(mi.isScore ? ('다득점 모드! ' + mi.totalRounds + '라운드 · 틀려도 탈락 없이 정답 많은 순!') : '서바이벌 모드! 틀리면 탈락 · 최후의 1인!', 2000);
    }
    $('#modeSurvivalBtn').addEventListener('click', function () { onModePick('survival'); });
    $('#modeScoreBtn').addEventListener('click', function () { onModePick('score'); });

    /* ---- 🐣 파닉스 빈칸 모드 토글 (타이핑 0% · 학생 폰이 큰 보기 4개 터치로 답해요) ---- */
    var phBtn = $('#phonicsToggle');
    if (phBtn) phBtn.addEventListener('click', function () {
      if (B.phase !== 'lobby') return;
      B.phonicsBlank = !B.phonicsBlank;
      saveSettings(); saveRoster(); syncUrl(); B.qrKey = '';
      broadcastState(); renderAll();
      try { SFX.warm(); SFX.pop(); } catch (e) { }
      toast(B.phonicsBlank
        ? '🐣 파닉스 빈칸 모드 ON — 학생 폰이 빈칸 단어 + 큰 보기 4개 터치로 바뀌어요!'
        : '⌨️ 일반 타이핑 모드로 돌아왔어요!', 2200);
    });
    $('#selRounds').addEventListener('change', function () {
      if (B.phase !== 'lobby') return;
      B.totalRounds = CORE.cleanRounds(this.value);
      saveSettings(); saveRoster(); syncUrl(); B.qrKey = '';
      broadcastState(); renderAll();
      toast('다득점 ' + B.totalRounds + '라운드로 바꿨어요!', 1400);
    });
    $('#finishBtn').addEventListener('click', function () {
      if (B.gameMode !== 'score' || (B.phase !== 'round' && B.phase !== 'reveal')) return;
      if (!B.finishArm) {
        B.finishArm = true;
        toast('지금 점수로 바로 시상할까요? 한 번 더 누르면 경기가 종료돼요!', 2200);
        clearTimeout(B.finishArmTimer);
        B.finishArmTimer = setTimeout(function () { B.finishArm = false; updateControls(); }, 2800);
        updateControls();
        return;
      }
      finishScoreNow();
    });

    /* ---- [📱 QR 열기] 전용 입장 창 · [💾 저장] · [📂 저장 목록] ---- */
    $('#qrCopyBtn').addEventListener('click', copyJoinUrl);
    $('#openQrBtn').addEventListener('click', openQr);
    $('#hallQrBtn').addEventListener('click', openQr);
    $('#qrBackBtn').addEventListener('click', closeQr);
    $('#qrStartBtn').addEventListener('click', qrStartHall);
    $('#saveGenBtn').addEventListener('click', saveAndGenerate);
    var addInp = $('#addNamesInput');
    if (addInp) addInp.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); saveAndGenerate(); } });
    $('#saveNowBtn2').addEventListener('click', function () { saveNow(); });
    $('#openSavesBtn').addEventListener('click', openSaveModal);
    $('#saveCloseBtn').addEventListener('click', closeSaveModal);
    $('#savePresetBtn').addEventListener('click', savePreset);
    $('#exportSavesBtn').addEventListener('click', exportSaves);
    $('#importSavesBtn').addEventListener('click', function () { $('#saveFileInput').click(); });
    $('#saveFileInput').addEventListener('change', function () { importSavesFile(this.files && this.files[0]); this.value = ''; });
    ['#saveNameInput', '#saveMemoInput'].forEach(function (sel) {
      var inp = $(sel); if (!inp) return;
      inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); savePreset(); } });
    });

    /* ---- 명단 · 코드 발급 ---- */
    var bulkInput = $('#rosterBulkInput');
    $('#rosterAddBtn').addEventListener('click', function () {
      var n = addRosterNames(bulkInput ? bulkInput.value : '');
      if (n && bulkInput) { bulkInput.value = ''; bulkInput.focus(); }
    });
    if (bulkInput) bulkInput.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); var n = addRosterNames(this.value); if (n) { this.value = ''; } }
    });

    /* ---- 학생 설정 모달 ---- */
    $('#reLevel').addEventListener('change', function () { fillReSetSelects(this.value, 1, CORE.setCountOf(this.value)); });
    $('#reCancelBtn').addEventListener('click', closeRosterEdit);
    $('#reSaveBtn').addEventListener('click', saveRosterEdit);
    $('#reResetBtn').addEventListener('click', function () {
      $('#reLevel').value = B.levelId;
      fillReSetSelects(B.levelId, B.from, B.to);
      var note = $('#reNote');
      note.className = 're-note ok';
      note.textContent = '기본값(VOCA ' + levelNameOf(B.levelId) + ' · Set ' + B.from + '~' + B.to + ')으로 맞췄어요 — [저장]을 눌러요!';
    });
    $('#reDeleteBtn').addEventListener('click', onReDeleteClick);
    $('#reCode').addEventListener('input', function () {
      var v = this.value.replace(/\D/g, '').slice(0, 4);
      if (this.value !== v) this.value = v;
    });

    /* ---- 초기화 모달 ---- */
    $('#resetAllBtn').addEventListener('click', openResetModal);
    $('#resetRangesBtn').addEventListener('click', resetAllRanges);
    $('#resetRosterBtn').addEventListener('click', function () {
      $('#resetConfirmMsg').textContent = '정말 ' + B.roster.length + '명의 명단 전체를 삭제할까요? 이름·코드·범위가 모두 사라져요.';
      $('#resetConfirm').hidden = false;
      $('#resetCancelRow').hidden = true;
    });
    $('#resetConfirmNo').addEventListener('click', function () {
      $('#resetConfirm').hidden = true;
      $('#resetCancelRow').hidden = false;
    });
    $('#resetConfirmYes').addEventListener('click', resetAllRoster);
    $('#resetCancelBtn').addEventListener('click', function () { $('#resetModal').hidden = true; });

    $('#nextBtn').addEventListener('click', function () {
      if (B.phase === 'lobby') startRound();
      else if (B.phase === 'reveal' && !B.finale) startRound();
      else if (B.phase === 'winner') onAgain();
    });
    /* STEP 1 ↔ QR 입장 창 ↔ STEP 2 (대회 열기! 버튼은 QR 입장 창에만 있어요) */
    $('#hallEditBtn').addEventListener('click', editSettings);
    $('#hallStartBtn').addEventListener('click', function () {
      if (B.phase !== 'lobby') return;
      if (!B.players.length) { toast('먼저 학생이 입장해야 시작할 수 있어요! 칠판의 QR·방 코드를 알려 주세요.', 2200); return; }
      startRound();
    });
    $('#pauseBtn').addEventListener('click', togglePause);
    $('#againBtn').addEventListener('click', onAgain);
    $('#toLobbyBtn').addEventListener('click', toLobby);

    function makeNewRoom() {
      if (B.phase === 'round' || B.phase === 'reveal') { toast('대회 중에는 새 방을 만들 수 없어요. 로비나 우승 화면에서 눌러 주세요!', 2000); return; }
      closeRoomBroadcast('newroom');
      clearTimeout(B.winnerTimer);
      hideWinnerModal(); closeKickConfirm();
      B.players = []; B.current = {}; B.cellMarks = {}; B.round = 0; B.phase = 'lobby';
      B.winners = []; B.coWin = false; B.finale = false; B.paused = false; B.remainMs = 0;
      B.ranking = []; B.finishEarly = false; B.finishArm = false; clearTimeout(B.finishArmTimer);
      renderAll();
      setTimeout(function () {
        B.room = RT.newRoomCode(); B.qrKey = '';
        syncUrl(); connectRt(); broadcastState(); renderAll();
        toast('새 방이 열렸어요! 방 코드: ' + B.room + ' — 학생은 새 QR을 찍어 주세요! (명단·코드는 그대로!)', 2600);
      }, 180);
    }
    $('#newRoomBtn').addEventListener('click', makeNewRoom);
    $('#qrNewRoomBtn').addEventListener('click', makeNewRoom);

    $('#kickCancelBtn').addEventListener('click', closeKickConfirm);
    $('#kickOkBtn').addEventListener('click', function () { if (B.kickTarget) kickPlayer(B.kickTarget); });

    initBgm();
    window.addEventListener('pointerdown', function once() {
      try { SFX.warm(); } catch (e) { }
      window.removeEventListener('pointerdown', once);
    });
    window.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        closeKickConfirm(); closeRosterEdit();
        var rm = $('#resetModal'); if (rm) rm.hidden = true;
        closeSaveModal(); closeQr();
      }
    });

    // ← 뒤로가기 / 플레이그라운드: 학생 폰 전부 room_closed 로 정리 후 이동
    ['#tLink', '#hallLink'].forEach(function (sel) {
      var a = $(sel);
      if (!a) return;
      a.addEventListener('click', function (e) {
        e.preventDefault();
        closeRoomBroadcast('closed');
        var href = a.getAttribute('href');
        setTimeout(function () { location.href = href; }, 160);
      });
    });
    window.addEventListener('pagehide', function () { closeRoomBroadcast('closed'); });
    window.addEventListener('beforeunload', function () { closeRoomBroadcast('closed'); });

    // 허니컴 띠
    drawBands();
    window.addEventListener('resize', function () {
      clearTimeout(B._bandT);
      B._bandT = setTimeout(drawBands, 160);
    });

    connectRt();
    renderAll();
    broadcastState();
    B.tickTimer = setInterval(tick, 100);
    setInterval(updateSaveStatus, 20000);
  }

  function band(svg, Rr, mode) {
    if (!svg || !CORE.honeycomb) return;
    var h = svg.clientHeight || 30;
    var w = Math.ceil(((svg.clientWidth || window.innerWidth) + 30) * (5 * Rr) / h);
    CORE.honeycomb(svg, { R: Rr, width: w, mode: mode, gap: Rr * 0.16, color: '#F4C95D', alpha: 0.30 });
  }
  function drawBands() {
    band($('#hcTop'), 7.6, 'top');
    band($('#hcBottom'), 6.4, 'bottom');
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
  window.__board = B;   // QC·디버그용 (읽기 전용)
})();
