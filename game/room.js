/* ==========================================================================
   채움 게임관 1호 · 학생 폰 주사위 컨트롤러 모드 (?room=XXXX)
   - /game/?room=XXXX 로 열리면 솔로 화면을 숨기고 이 모드가 동작 (솔로는 그대로!)
   - 칠판 보드(/game/board/)와 realtime.js 로 연결:
       · 내 차례: 화면 가득한 주사위를 "위로 휙!" (스와이프/탭/흔들기)
       · 단어 도전: 마이크로 읽으면 보드에 실시간 전달 + 자동 판정
       · 대기/우승 화면도 보드 상태와 100% 동기화
   ========================================================================== */
(function () {
  'use strict';

  var params = new URLSearchParams(location.search);
  var roomParam = RT_clean(params.get('room')) || '';
  if (!roomParam) return; // ── 솔로 / 같은 기기 모드: 기존 game.js 가 그대로 동작 ──

  var WORDS = window.CHAEUM_GAME_WORDS;
  var CFG = window.CHAEUM_GAME;
  var SFX = window.ChaeumSfx;
  var RT = window.ChaeumRealtime;

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }
  function RT_clean(r) { return String(r || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6); }
  function connyById(id) { return CFG.connies.filter(function (c) { return c.id === id; })[0] || CFG.connies[0]; }
  function connyImg(id) { return 'assets/conny/conny' + id + '.png'; }

  /* ---------- hide solo UI, add room root -------------------------------- */
  ['joinScreen', 'gameScreen', 'challengeModal', 'winnerModal'].forEach(function (id) {
    var el = document.getElementById(id);
    if (el) el.hidden = true;
  });
  document.body.classList.add('room-mode');
  try { document.title = '📱 주사위 컨트롤러 · 채움 게임관 1호'; } catch (e) { }

  var root = document.createElement('div');
  root.id = 'roomRoot';
  root.innerHTML =
    '<!-- JOIN -->' +
    '<section id="rmJoin" class="screen join-screen rm-join" hidden>' +
    '  <header class="join-head">' +
    '    <div class="top-links">' +
    '      <span class="rm-room-pill" id="rmJoinRoom">📱 방 코드 ----</span>' +
    '    </div>' +
    '    <p class="kicker">CHAEUM GAME HALL · 1호 · 실시간</p>' +
    '    <h1 class="join-title">파닉스 주사위 레이스</h1>' +
    '    <div class="book-row"><span class="book-pill" id="rmBookPill">SD 1 · 전체 유닛 · 18칸</span></div>' +
    '    <p class="rm-conn-line connecting" id="rmJoinConn">🟡 선생님 화면에 연결 중...</p>' +
    '  </header>' +
    '  <main class="join-card">' +
    '    <div class="join-form">' +
    '      <label class="field-label" for="rmName">이름이나 별명</label>' +
    '      <input id="rmName" class="name-input" type="text" maxlength="10" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="이름이나 별명을 입력하세요" enterkeyhint="done">' +
    '      <p class="pick-title">달릴 코니를 골라요! <small>8마리 중 1마리</small></p>' +
    '      <div class="conny-grid" id="rmConnyGrid" role="radiogroup" aria-label="코니 8마리 선택"></div>' +
    '      <p class="join-error" id="rmJoinError" role="alert"></p>' +
    '    </div>' +
    '    <div class="join-actions">' +
    '      <button type="button" class="pix-btn primary big" id="rmEnterBtn">🎮 방 입장!</button>' +
    '    </div>' +
    '  </main>' +
    '  <p class="foot">© 2026 리더스채움학원 · CHAEUM STUDIOS</p>' +
    '</section>' +

    '<!-- LOBBY -->' +
    '<section id="rmLobby" class="rm-screen" hidden>' +
    '  <header class="rm-top"><span class="rm-tag" id="rmLobbyRoom">방 코드 ----</span><span class="rm-conn">🟡 연결 중...</span></header>' +
    '  <div class="rm-card rm-me-card">' +
    '    <div class="rm-me-art" id="rmLobbyArt"><img id="rmLobbyImg" alt=""></div>' +
    '    <h2 class="rm-me-name" id="rmLobbyName">민수</h2>' +
    '    <p class="rm-me-sub" id="rmLobbySub">방에 입장했어요! 🎉</p>' +
    '    <p class="rm-wait-hint">선생님이 <b>🚀 게임 시작!</b>을 누르면<br>이 폰이 주사위 컨트롤러로 바뀌어요!</p>' +
    '    <div class="rm-mini-roster" id="rmLobbyRoster"></div>' +
    '  </div>' +
    '  <p class="foot">© 2026 리더스채움학원 · CHAEUM STUDIOS</p>' +
    '</section>' +

    '<!-- WAIT -->' +
    '<section id="rmWait" class="rm-screen" hidden>' +
    '  <header class="rm-top"><span class="rm-tag" id="rmWaitRoom">방 코드 ----</span><span class="rm-conn">🟡 연결 중...</span></header>' +
    '  <div class="rm-card rm-me-card">' +
    '    <div class="rm-me-art" id="rmWaitArt"><img id="rmWaitImg" alt=""></div>' +
    '    <h2 class="rm-me-name" id="rmWaitName">민수</h2>' +
    '    <p class="rm-wait-who" id="rmWaitWho">차례를 기다리는 중...</p>' +
    '    <p class="rm-wait-hint" id="rmWaitHint">조금만 기다려요~</p>' +
    '    <div class="rm-pos-chip" id="rmWaitPos">📍 지금 출발선</div>' +
    '    <div class="rm-mini-roster" id="rmWaitRoster"></div>' +
    '  </div>' +
    '  <p class="foot">© 2026 리더스채움학원 · CHAEUM STUDIOS</p>' +
    '</section>' +

    '<!-- DICE CONTROLLER -->' +
    '<section id="rmDice" class="rm-screen rm-dice-screen" hidden>' +
    '  <header class="rm-top"><span class="rm-tag" id="rmDiceRoom">방 코드 ----</span><span class="rm-conn">🟡 연결 중...</span></header>' +
    '  <div class="rm-dice-wrap">' +
    '    <div class="rm-turn-badge">🔥 내 차례!</div>' +
    '    <h2 class="rm-dice-title" id="rmDiceTitle">주사위를 위로 휙!</h2>' +
    '    <p class="rm-dice-sub" id="rmDiceSub">화면을 위로 쓸어올려요 (톡 눌러도 OK!)</p>' +
    '    <div class="rm-stage" id="rmStage">' +
    '      <div class="rm-swipe-hint" aria-hidden="true">⬆</div>' +
    '      <div class="rd-dice" id="gdice" aria-label="주사위"><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i></div>' +
    '      <div class="rm-swipe-hint bottom" aria-hidden="true">⬆</div>' +
    '    </div>' +
    '    <div class="rm-dice-result" id="rmDiceResult" hidden></div>' +
    '    <button type="button" class="shake-pill" id="rmShakeBtn" aria-pressed="false" hidden>📳 흔들어서 던지기</button>' +
    '    <div class="rm-mini-roster" id="rmDiceRoster"></div>' +
    '  </div>' +
    '  <p class="foot">© 2026 리더스채움학원 · CHAEUM STUDIOS</p>' +
    '</section>' +

    '<!-- CHALLENGE -->' +
    '<section id="rmChallenge" class="rm-screen" hidden>' +
    '  <header class="rm-top"><span class="rm-tag" id="rmChRoom">방 코드 ----</span><span class="rm-conn">🟡 연결 중...</span></header>' +
    '  <div class="rm-card challenge-card rm-ch-card">' +
    '    <div class="ch-head">' +
    '      <div class="ch-avatar"><img id="rmChImg" alt=""></div>' +
    '      <div class="ch-who"><strong id="rmChName">민수</strong><span id="rmChCell">8번 칸</span></div>' +
    '      <span class="sound-badge" id="rmChSound">a_e · /eɪ/</span>' +
    '    </div>' +
    '    <div class="word-box"><div class="word" id="rmChWord">cake</div><div class="word-mean" id="rmChMean" hidden></div></div>' +
    '    <div id="rmChAsk">' +
    '      <p class="rm-ch-say">큰 소리로 읽어 보세요!</p>' +
    '      <div class="ask-row">' +
    '        <button type="button" class="pix-btn ghost small" id="rmTtsBtn">🔊 발음 듣기</button>' +
    '        <span class="ask-hint">선생님 화면에도 보여요!</span>' +
    '      </div>' +
    '      <button type="button" class="pix-btn mic" id="rmMicBtn"><span class="mic-ico">🎤</span><span id="rmMicLabel">마이크 켜고 읽기</span></button>' +
    '      <p class="heard" id="rmHeard" aria-live="polite"></p>' +
    '      <p class="mic-note" id="rmNote" role="status"></p>' +
    '    </div>' +
    '    <div id="rmChResult" class="ch-result" hidden>' +
    '      <div class="res-icon" id="rmResIcon">✅</div>' +
    '      <strong class="res-title" id="rmResTitle">정답! 통과!</strong>' +
    '      <p class="res-sub" id="rmResSub">선생님 화면을 봐요!</p>' +
    '    </div>' +
    '  </div>' +
    '  <p class="foot">© 2026 리더스채움학원 · CHAEUM STUDIOS</p>' +
    '</section>' +

    '<!-- WINNER -->' +
    '<section id="rmWinner" class="rm-screen" hidden>' +
    '  <div class="rm-card rm-me-card rm-win-card">' +
    '    <p class="win-kicker">🏆 FINISH! 🏆</p>' +
    '    <h2 class="win-title" id="rmWinTitle">우승!</h2>' +
    '    <div class="rm-me-art big" id="rmWinArt"><img id="rmWinImg" alt=""></div>' +
    '    <p class="rm-me-sub" id="rmWinSub">축하해요!</p>' +
    '    <div class="rm-mini-roster" id="rmWinRoster"></div>' +
    '    <p class="rm-wait-hint">선생님이 <b>🔁 다시 하기</b>를 누르면<br>새 판이 시작돼요!</p>' +
    '  </div>' +
    '  <p class="foot">© 2026 리더스채움학원 · CHAEUM STUDIOS</p>' +
    '</section>' +

    '<div class="toast rm-toast" id="rmToast" role="status" aria-live="polite" hidden></div>' +
    '<div class="rm-flash" id="rmFlash" hidden></div>' +

    '<!-- TEACHER PAUSE (선생님 화면에서만 누름 · 학생 폰은 잠겨요) -->' +
    '<div class="rm-pause" id="rmPause" role="dialog" aria-modal="true" aria-label="게임 잠깐 멈춤" hidden>' +
    '  <div class="rm-pause-card">' +
    '    <div class="rm-pause-ico" aria-hidden="true">⏸</div>' +
    '    <strong class="rm-pause-title">잠깐 멈춤!</strong>' +
    '    <p class="rm-pause-sub">선생님을 봐 주세요~</p>' +
    '  </div>' +
    '</div>';
  document.body.appendChild(root);

  /* ---------- state -------------------------------------------------------- */
  var R = {
    room: roomParam,
    playerId: null, name: '', pickConny: null, myConny: null,
    joined: false, joining: false,
    state: null,
    view: '',
    gridKey: '',
    joinTimer: null, toastTimer: null, flashTimer: null,
    confettiKey: '',
    local: {
      thrown: false, dice: 0, chKey: '', resultSent: false,
      micOn: false, rec: null, micWord: null
    },
    paused: false,
    rt: null
  };

  function myPlayer() {
    var st = R.state; if (!st) return null;
    for (var i = 0; i < st.players.length; i++) if (st.players[i].id === R.playerId) return st.players[i];
    return null;
  }
  function playerById(id) {
    var st = R.state; if (!st) return null;
    for (var i = 0; i < st.players.length; i++) if (st.players[i].id === id) return st.players[i];
    return null;
  }

  var toastTimer = null;
  function toast(msg, ms) {
    var t = $('#rmToast');
    t.textContent = msg; t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.hidden = true; }, ms || 2000);
  }
  function flash(msg) {
    var el = $('#rmFlash');
    el.textContent = msg; el.hidden = false;
    clearTimeout(R.flashTimer);
    R.flashTimer = setTimeout(function () { el.hidden = true; }, 1900);
  }

  /* ======================================================================
     REALTIME (client)
     ====================================================================== */
  function connect() {
    R.rt = RT.create({
      role: 'client',
      room: R.room,
      onMessage: onRtMessage,
      onStatus: function () { updateConnUI(); },
      onPeerOpen: function () { if (R.joined || R.joining) sendHello(); },
      onPeerClose: function () { updateConnUI(); }
    });
  }
  function sendHello() {
    if (!R.playerId || !R.name) return;
    if (R.pickConny == null) R.pickConny = 1;
    R.rt.send({ type: 'hello', playerId: R.playerId, name: R.name, conny: R.myConny || R.pickConny });
  }
  function onRtMessage(msg) {
    switch (msg.type) {
      case 'state':
        R.state = msg.state || null;
        afterState();
        break;
      case 'welcome':
        if (msg.playerId !== R.playerId) break;
        R.joined = true; R.joining = false;
        clearTimeout(R.joinTimer);
        if (msg.conny && msg.conny !== R.pickConny && R.pickConny != null) {
          toast('코니가 겹쳐서 ' + connyById(msg.conny).name + '로 바뀌었어요!', 2200);
        }
        R.myConny = msg.conny || R.pickConny;
        R.pickConny = R.myConny;
        if (msg.state) R.state = msg.state;
        SFX.blip();
        flash('🎉 방에 입장했어요!');
        afterState();
        break;
      case 'full':
        R.joining = false; R.joined = false;
        clearTimeout(R.joinTimer);
        joinError('방이 가득 찼어요! (최대 8명) 선생님께 말해 주세요.');
        render();
        break;
      case 'kicked':
        R.joined = false; R.joining = false;
        R.local = { thrown: false, dice: 0, chKey: '', resultSent: false, micOn: false, rec: null, micWord: null };
        stopMic(); resetDiceVisual();
        joinError('선생님 화면에서 내보냈어요. 다시 입장할 수 있어요!');
        render();
        break;
      case 'pause':
        R.paused = !!msg.paused;
        if (R.paused) { try { stopMic(); } catch (e) { } }
        renderPause();
        break;
    }
  }
  function renderPause() {
    var el = $('#rmPause');
    if (el) el.hidden = !(R.joined && R.paused);
  }
  function afterState() {
    var st = R.state;
    R.paused = !!(st && st.paused);
    if (st && st.challenge) {
      var key = (st.round || 0) + '|' + st.challenge.playerId + '|' + st.challenge.word.w + '|' + st.challenge.target + '|' + st.challenge.dice;
      if (R.local.chKey !== key) {
        R.local.chKey = key;
        R.local.resultSent = false;
      }
    } else if (!st || !st.challenge) {
      R.local.chKey = '';
    }
    render();
  }

  /* ======================================================================
     JOIN SCREEN
     ====================================================================== */
  function joinError(msg) {
    var el = $('#rmJoinError');
    if (el) el.textContent = msg || '';
  }
  function bookPillText() {
    var st = R.state;
    if (st && st.settings) return st.settings.label + ' · ' + st.settings.len + '칸';
    var b = params.get('book') || 'SD1';
    var book = WORDS.books.filter(function (x) { return x.id === b; })[0] || WORDS.books[0];
    var len = params.get('len') || '18';
    var unit = (params.get('unit') || 'ALL').toUpperCase();
    var ul = '전체 유닛';
    if (unit !== 'ALL') {
      var first = unit.split(',')[0];
      var u = book.units.filter(function (x) { return x.id === first; })[0];
      if (u) ul = u.label + ' (' + u.title + ')';
    }
    return book.name + ' · ' + ul + ' · ' + len + '칸';
  }
  function takenConnies() {
    var used = {};
    if (R.state && R.state.players) {
      R.state.players.forEach(function (p) {
        if (p.id !== R.playerId) used[p.conny] = p.name;
      });
    }
    if (R.pickConny == null) {
      for (var i = 0; i < CFG.connies.length; i++) {
        if (!used[CFG.connies[i].id]) { R.pickConny = CFG.connies[i].id; break; }
      }
      if (R.pickConny == null) R.pickConny = CFG.connies[0].id;
    }
    return used;
  }
  function renderJoin() {
    $('#rmJoinRoom').textContent = '📱 방 코드 ' + R.room;
    $('#rmBookPill').textContent = bookPillText();
    var used = takenConnies();
    var key = R.pickConny + '|' + Object.keys(used).map(function (k) { return k + used[k]; }).join(',');
    if (key !== R.gridKey) {
      R.gridKey = key;
      var grid = $('#rmConnyGrid');
      grid.innerHTML = '';
      CFG.connies.forEach(function (c) {
        var takenBy = used[c.id];
        var isSel = R.pickConny === c.id;
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'conny-opt' + (isSel ? ' selected' : '') + (takenBy ? ' used' : '');
        btn.style.setProperty('--cbg', c.bg);
        btn.style.setProperty('--cc', c.color);
        btn.setAttribute('role', 'radio');
        btn.setAttribute('aria-checked', isSel ? 'true' : 'false');
        btn.setAttribute('aria-label', c.name + (takenBy ? ' (' + takenBy + ' 사용 중)' : ''));
        if (takenBy) btn.disabled = true;
        btn.innerHTML = (takenBy ? '<span class="used-tag">' + esc(takenBy) + '</span>' : '') +
          '<span class="art"><img src="' + connyImg(c.id) + '" alt="" width="' + c.w + '" height="' + c.h + '"></span>' +
          '<span class="cname">' + c.name + '</span>';
        btn.addEventListener('click', function () {
          if (takenBy) return;
          R.pickConny = c.id;
          SFX.pop();
          renderJoin();
        });
        grid.appendChild(btn);
      });
    }
    var btnEnter = $('#rmEnterBtn');
    btnEnter.disabled = R.joining;
    btnEnter.textContent = R.joining ? '🟡 들어가는 중...' : '🎮 방 입장!';
  }
  function onEnterClick() {
    if (R.joining) return;
    var input = $('#rmName');
    var name = (input.value || '').trim();
    if (!name) { joinError('이름이나 별명을 입력해 주세요!'); input.focus(); return; }
    joinError('');
    takenConnies();
    R.name = name.slice(0, 10);
    R.myConny = null;
    R.playerId = 'p' + Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-3);
    R.rt.setPlayerId(R.playerId);
    R.joining = true;
    sendHello();
    render();
    clearTimeout(R.joinTimer);
    R.joinTimer = setTimeout(function () {
      if (R.joining && !R.joined) {
        R.joining = false;
        joinError('선생님 화면(칠판)과 연결이 안 돼요. 칠판이 켜져 있는지 확인해 주세요!');
        render();
      }
    }, 6000);
  }

  /* ======================================================================
     RENDER — view switching
     ====================================================================== */
  function deriveView() {
    if (!R.joined) return 'join';
    var st = R.state;
    if (!st) return 'lobby';
    if (st.phase === 'lobby') return 'lobby';
    if (st.phase === 'winner') return 'winner';
    if (st.phase === 'challenge' && st.challenge && st.challenge.playerId === R.playerId) return 'challenge';
    if (st.phase === 'playing' && st.activeId === R.playerId) return 'dice';
    return 'wait';
  }
  var VIEW_IDS = { join: 'rmJoin', lobby: 'rmLobby', wait: 'rmWait', dice: 'rmDice', challenge: 'rmChallenge', winner: 'rmWinner' };

  function render() {
    var view = deriveView();
    var prev = R.view;
    R.view = view;
    Object.keys(VIEW_IDS).forEach(function (v) {
      var el = document.getElementById(VIEW_IDS[v]);
      if (el) el.hidden = v !== view;
    });
    if (view !== prev) {
      if (prev === 'challenge') { stopMic(); }
      if (prev === 'dice') { resetDiceVisual(); }
      if (view === 'dice') prepareDiceView();
      if (view === 'challenge') prepareChallengeView();
      window.scrollTo(0, 0);
    }
    switch (view) {
      case 'join': renderJoin(); break;
      case 'lobby': renderLobby(); break;
      case 'wait': renderWait(); break;
      case 'dice': updateDiceView(); break;
      case 'challenge': updateChallengeView(); break;
      case 'winner': renderWinner(); break;
    }
    updateConnUI();
    renderPause();
  }

  function updateConnUI() {
    var st = R.rt ? R.rt.getStatus() : { state: 'connecting' };
    var cls = 'connecting', txt = '🟡 연결 중...';
    if (st.state === 'ready') { cls = 'ready'; txt = '🟢 연결됨'; }
    else if (st.state === 'local') { cls = 'local'; txt = '🟠 같은 기기 연결'; }
    else if (st.state === 'offline') { cls = 'offline'; txt = '🔴 연결 안 됨'; }
    var conns = document.querySelectorAll('.rm-conn');
    for (var i = 0; i < conns.length; i++) {
      conns[i].className = 'rm-conn ' + cls;
      conns[i].textContent = txt;
    }
    var j = $('#rmJoinConn');
    if (j) {
      var c2 = cls, t2 = txt;
      if (R.joining) { c2 = 'connecting'; t2 = '🟡 방에 들어가는 중...'; }
      else if (st.state === 'ready') { c2 = 'ready'; t2 = '🟢 선생님 화면에 연결됐어요!'; }
      else if (st.state === 'connecting') { c2 = 'connecting'; t2 = '🟡 선생님 화면에 연결 중...'; }
      j.className = 'rm-conn-line ' + c2;
      j.textContent = t2;
    }
  }

  function renderMiniRoster(el, opts) {
    opts = opts || {};
    if (!el) return;
    var st = R.state; if (!st) { el.innerHTML = ''; return; }
    var list = st.players.slice().sort(function (a, b) { return b.pos - a.pos; });
    el.innerHTML = '';
    list.forEach(function (p) {
      var c = connyById(p.conny);
      var span = document.createElement('span');
      span.className = 'rm-mini' + (p.id === R.playerId ? ' me' : '') + (p.id === st.winnerId ? ' win' : '');
      span.innerHTML = '<img src="' + connyImg(c.id) + '" alt="">' + esc(p.name) +
        (opts.noPos ? '' : ' <span class="rm-mini-pos">' + p.pos + '칸</span>');
      el.appendChild(span);
    });
  }

  function roomTags() {
    ['#rmLobbyRoom', '#rmWaitRoom', '#rmDiceRoom', '#rmChRoom'].forEach(function (s) {
      var el = $(s); if (el) el.textContent = '방 코드 ' + R.room;
    });
  }

  function renderLobby() {
    var st = R.state, me = myPlayer();
    roomTags();
    var connyId = (me && me.conny) || R.myConny || R.pickConny || 1;
    var c = connyById(connyId);
    var art = $('#rmLobbyArt');
    art.style.setProperty('--cbg', c.bg);
    $('#rmLobbyImg').src = connyImg(c.id);
    $('#rmLobbyName').textContent = (me && me.name) || R.name;
    $('#rmLobbySub').textContent = st ? '방에 입장했어요! 🎉 (' + st.players.length + '명 참가 중)' : '방에 입장했어요! 🎉';
    renderMiniRoster($('#rmLobbyRoster'), { noPos: true });
  }

  function renderWait() {
    var st = R.state, me = myPlayer();
    roomTags();
    if (!st || !me) return;
    var connyId = me.conny || R.myConny || R.pickConny || 1;
    var c = connyById(connyId);
    var art = $('#rmWaitArt');
    art.style.setProperty('--cbg', c.bg);
    $('#rmWaitImg').src = connyImg(c.id);
    $('#rmWaitName').textContent = me.name;
    var who = $('#rmWaitWho'), hint = $('#rmWaitHint');
    var ch = st.challenge;
    if (st.phase === 'challenge' && ch) {
      var cp = playerById(ch.playerId);
      who.textContent = (cp ? cp.name : '친구') + '님이 단어를 읽고 있어요!';
      hint.textContent = '주사위는 이미 굴렸어요. 잠깐만 기다려요~';
    } else if (st.phase === 'winner') {
      var wp = playerById(st.winnerId);
      who.textContent = (wp ? wp.name : '친구') + '님이 우승했어요!';
      hint.textContent = '다음 판도 기대해요!';
    } else {
      var tp = playerById(st.activeId);
      if (tp && tp.connected === false) {
        who.textContent = tp.name + '님 차례를 기다리는 중...';
        hint.textContent = '선생님이 차례를 넘기면 내 차례이니 조금만 기다려요~';
      } else if (tp) {
        who.textContent = tp.name + '님 차례예요!';
        hint.textContent = '조금만 기다려요~ 곧 내 차례가 와요!';
      } else {
        who.textContent = '차례를 정하는 중...';
        hint.textContent = '두구두구 두구두구...';
      }
    }
    var len = st.settings ? st.settings.len : 18;
    var rank = 1;
    (st.players || []).forEach(function (p) { if (p.pos > me.pos) rank++; });
    var pillTxt;
    if (me.pos === 0) pillTxt = '📍 지금 출발선';
    else pillTxt = '📍 현재 ' + rank + '위 · ' + (me.pos === len ? '🏁 결승선!' : me.pos + '번 칸');
    $('#rmWaitPos').textContent = pillTxt;
    renderMiniRoster($('#rmWaitRoster'));
  }

  /* ======================================================================
     GIANT DICE CONTROLLER
     ====================================================================== */
  var DICE_PIPS = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
  function showGiantDie(n) {
    var pips = DICE_PIPS[n] || [];
    var kids = $('#gdice').children;
    for (var i = 0; i < kids.length; i++) kids[i].classList.toggle('on', pips.indexOf(i) >= 0);
  }
  function resetDiceVisual() {
    var g = $('#gdice'); if (!g) return;
    g.classList.remove('thrown', 'rolling');
    g.style.transform = '';
    var stage = $('#rmStage'); if (stage) stage.classList.remove('armed', 'dragging');
    var res = $('#rmDiceResult'); if (res) { res.hidden = true; res.innerHTML = ''; }
  }
  function prepareDiceView() {
    R.local.thrown = false; R.local.dice = 0;
    resetDiceVisual();
    showGiantDie(1 + Math.floor(Math.random() * 6));
    $('#rmDiceTitle').textContent = '주사위를 위로 휙!';
    $('#rmDiceSub').textContent = '화면을 위로 쓸어올려요 (톡 눌러도 OK!)';
    var g = $('#gdice'); if (g) g.style.opacity = '';
    SFX.blip();
  }
  function updateDiceView() {
    roomTags();
    var st = R.state, me = myPlayer();
    if (!st || !me) return;
    renderMiniRoster($('#rmDiceRoster'));
    if (!R.local.thrown) {
      var tp = playerById(st.activeId);
      if (tp && tp.id === R.playerId) {
        $('#rmDiceSub').textContent = '화면을 위로 쓸어올려요 (톡 눌러도 OK!)';
      }
    }
  }
  function toss() {
    if (R.view !== 'dice' || R.local.thrown || !R.joined || R.paused) return;
    R.local.thrown = true;
    var dice = 1 + Math.floor(Math.random() * 6);
    R.local.dice = dice;
    SFX.warm(); SFX.whoosh();
    var g = $('#gdice');
    g.style.transform = '';
    g.classList.remove('thrown');
    void g.offsetWidth;
    g.classList.add('thrown');
    $('#rmDiceTitle').textContent = '위로 휙~!';
    $('#rmDiceSub').textContent = '주사위가 하늘로 날아갔어요!';
    var spin = setInterval(function () { showGiantDie(1 + Math.floor(Math.random() * 6)); }, 55);
    setTimeout(function () { clearInterval(spin); showGiantDie(dice); }, 420);
    R.rt.send({ type: 'roll', dice: dice });
    setTimeout(function () {
      if (R.view !== 'dice') return;
      var res = $('#rmDiceResult');
      res.hidden = false;
      res.innerHTML = '🎲 <b>' + dice + '</b>!';
      $('#rmDiceTitle').textContent = '던졌어요!';
      $('#rmDiceSub').textContent = '코니가 달려가요... 잠깐!';
    }, 540);
    // 보드 응답이 없을 때 한 번 더 던질 수 있게 (7초)
    setTimeout(function () {
      if (R.view !== 'dice' || !R.local.thrown) return;
      var st = R.state;
      if (st && st.phase === 'playing' && st.activeId === R.playerId) {
        R.local.thrown = false;
        resetDiceVisual();
        showGiantDie(1 + Math.floor(Math.random() * 6));
        $('#rmDiceTitle').textContent = '주사위를 위로 휙!';
        $('#rmDiceSub').textContent = '응답이 없어요... 한 번 더 던져 보세요!';
      }
    }, 7000);
  }

  function bindDiceGestures() {
    var stage = $('#rmStage');
    var sx = 0, sy = 0, st = 0, active = false;
    stage.addEventListener('pointerdown', function (e) {
      if (R.view !== 'dice' || R.local.thrown || R.paused) return;
      active = true;
      sx = e.clientX; sy = e.clientY; st = performance.now();
      stage.classList.add('dragging');
      try { stage.setPointerCapture(e.pointerId); } catch (err) { }
      e.preventDefault();
    });
    stage.addEventListener('pointermove', function (e) {
      if (!active) return;
      var dy = e.clientY - sy;
      if (dy < 0) {
        var g = $('#gdice');
        g.style.transform = 'translateY(' + Math.max(dy, -150) + 'px) rotate(' + (dy * 0.35) + 'deg)';
        stage.classList.toggle('armed', dy <= -60);
      }
    });
    function finish(e) {
      if (!active) return;
      active = false;
      stage.classList.remove('dragging');
      var g = $('#gdice');
      if (g && !R.local.thrown) g.style.transform = '';
      if (R.view !== 'dice' || R.local.thrown) { stage.classList.remove('armed'); return; }
      var dy = (e && typeof e.clientY === 'number') ? e.clientY - sy : 0;
      var dx = (e && typeof e.clientX === 'number') ? Math.abs(e.clientX - sx) : 0;
      var dt = performance.now() - st;
      var swipe = dy <= -60;
      var tap = Math.abs(dy) < 16 && dx < 16 && dt < 480;
      stage.classList.remove('armed');
      if (swipe || tap) toss();
    }
    stage.addEventListener('pointerup', finish);
    stage.addEventListener('pointercancel', function () {
      active = false;
      stage.classList.remove('dragging', 'armed');
      var g = $('#gdice'); if (g && !R.local.thrown) g.style.transform = '';
    });
  }

  /* ---------- shake to roll (DeviceMotion) -------------------------------- */
  function setupShake() {
    var btn = $('#rmShakeBtn');
    if (!('DeviceMotionEvent' in window)) { btn.hidden = true; return; }
    btn.hidden = false;
    var listening = false, lastShake = 0, lx = null, ly = null, lz = null;
    function onMotion(e) {
      var a = e.accelerationIncludingGravity || e.acceleration;
      if (!a) return;
      var x = a.x || 0, y = a.y || 0, z = a.z || 0;
      if (lx !== null) {
        var delta = Math.abs(x - lx) + Math.abs(y - ly) + Math.abs(z - lz);
        var now = Date.now();
        if (delta > 24 && now - lastShake > 900) {
          lastShake = now;
          if (R.view === 'dice' && !R.local.thrown) toss();
        }
      }
      lx = x; ly = y; lz = z;
    }
    btn.addEventListener('click', function () {
      if (listening) {
        window.removeEventListener('devicemotion', onMotion);
        listening = false; lx = ly = lz = null;
        btn.setAttribute('aria-pressed', 'false');
        return;
      }
      var attach = function () {
        window.addEventListener('devicemotion', onMotion);
        listening = true; lx = ly = lz = null;
        btn.setAttribute('aria-pressed', 'true');
        toast('📳 휴대폰을 흔들어 주사위를 던져요!');
      };
      try {
        if (typeof window.DeviceMotionEvent.requestPermission === 'function') {
          window.DeviceMotionEvent.requestPermission().then(function (res) {
            if (res === 'granted') attach();
            else toast('흔들기 권한이 없어요. 주사위를 위로 쓸어올려 주세요!');
          }).catch(function () { toast('흔들기를 켤 수 없어요. 주사위를 위로 쓸어올려 주세요!'); });
        } else attach();
      } catch (err) { toast('이 기기에서는 흔들기를 쓸 수 없어요.'); }
    });
  }

  /* ======================================================================
     CHALLENGE (word + mic + TTS)
     ====================================================================== */
  function renderWordTo(el, word) {
    el.innerHTML = '';
    el.className = 'word' + (word.m ? ' voca' : '');
    var w = word.w, hi = word.hi;
    if (hi && hi[0] >= 0) {
      el.appendChild(document.createTextNode(w.slice(0, hi[0])));
      var s = document.createElement('span');
      s.className = 'hl';
      s.textContent = w.slice(hi[0], hi[1]);
      el.appendChild(s);
      el.appendChild(document.createTextNode(w.slice(hi[1])));
    } else el.textContent = w;
  }
  function prepareChallengeView() {
    stopMic();
    R.local.resultSent = false;
    $('#rmHeard').innerHTML = '';
    $('#rmNote').textContent = '';
    $('#rmChAsk').hidden = false;
    $('#rmChResult').hidden = true;
  }
  function updateChallengeView() {
    roomTags();
    var st = R.state; if (!st || !st.challenge) return;
    var ch = st.challenge;
    if (ch.playerId !== R.playerId) return;
    var me = myPlayer();
    var c = connyById(me ? me.conny : (R.myConny || 1));
    var av = $('#rmChImg');
    av.src = connyImg(c.id); av.alt = c.name;
    $('.ch-avatar').style.setProperty('--pbg', c.bg);
    $('#rmChName').textContent = me ? me.name : R.name;
    var bonusTxt = ch.type === 'star' ? ' · 🌟 한 번 더' : (ch.type === 'finish' ? ' · 🏁 결승선!' : '');
    $('#rmChCell').textContent = '🎲 ' + ch.dice + ' → ' + ch.target + '번 칸' + bonusTxt;
    var sb = $('#rmChSound');
    if (ch.word.grp && ch.word.ipa) { sb.hidden = false; sb.textContent = ch.word.grp.replace('-', '') + ' · ' + ch.word.ipa; }
    else if (ch.word.m) {
      sb.hidden = false;
      var bkN = (st.settings && st.settings.label) ? String(st.settings.label).split(' · ')[0] : '';
      sb.textContent = bkN + (ch.word.unitLabel ? ' · ' + ch.word.unitLabel : '');
    }
    else sb.hidden = true;
    renderWordTo($('#rmChWord'), ch.word);
    var wm = $('#rmChMean');
    if (wm) {
      if (ch.word.m) { wm.hidden = false; wm.textContent = ch.word.m; }
      else { wm.hidden = true; wm.textContent = ''; }
    }
    if (st.result) {
      stopMic();
      $('#rmChAsk').hidden = true;
      $('#rmChResult').hidden = false;
      var pass = !!st.result.pass;
      $('#rmResIcon').textContent = pass ? '✅' : '❌';
      var rt = $('#rmResTitle');
      rt.textContent = pass ? (st.result.finish ? '정답! 결승선 통과!' : '정답! 통과!') : '아쉬워요!';
      rt.className = 'res-title ' + (pass ? 'ok' : 'ng');
      $('#rmResSub').textContent = pass
        ? ch.word.w + ' — 잘 읽었어요! 잠시 후 자동으로 넘어가요!'
        : '말이 제자리로 슝~ 돌아가요! 선생님 화면을 봐요!';
      if (!R.local.cued || R.local.cued !== R.local.chKey + '|r') {
        R.local.cued = R.local.chKey + '|r';
        if (pass) SFX.correct(); else SFX.wrong();
      }
    } else {
      $('#rmChAsk').hidden = false;
      $('#rmChResult').hidden = true;
    }
  }

  /* ---------- TTS + speech recognition + forgiving match ------------------ */
  var voices = [];
  function loadVoices() { try { voices = window.speechSynthesis.getVoices() || []; } catch (e) { voices = []; } }
  if ('speechSynthesis' in window) {
    loadVoices();
    try { window.speechSynthesis.addEventListener('voiceschanged', loadVoices); } catch (e) { }
  }
  function speak(text) {
    if (!('speechSynthesis' in window)) { $('#rmNote').textContent = '이 브라우저는 소리를 지원하지 않아요.'; return; }
    try {
      window.speechSynthesis.cancel();
      var u = new SpeechSynthesisUtterance(text);
      u.lang = 'en-US'; u.rate = 0.82; u.pitch = 1.05;
      var v = voices.filter(function (x) { return /en[-_]US/i.test(x.lang) && /Samantha|Google US|Aria|Jenny|Zira|Michelle|Alex/i.test(x.name); })[0] ||
        voices.filter(function (x) { return /en[-_]US/i.test(x.lang); })[0] ||
        voices.filter(function (x) { return /^en/i.test(x.lang); })[0];
      if (v) u.voice = v;
      window.speechSynthesis.speak(u);
    } catch (e) { }
  }

  var SR = window.SpeechRecognition || window.webkitSpeechRecognition;

  function resetMicButton() {
    R.local.micOn = false;
    var b = $('#rmMicBtn');
    if (!b) return;
    b.classList.remove('listening');
    $('#rmMicLabel').textContent = '마이크 켜고 읽기';
  }
  function stopMic() {
    try {
      if (R.local.rec) {
        R.local.rec.onresult = null; R.local.rec.onerror = null; R.local.rec.onend = null;
        R.local.rec.abort();
      }
    } catch (e) { }
    R.local.rec = null;
    resetMicButton();
  }
  function sendResult(pass, heard) {
    if (R.local.resultSent || R.paused) return;
    R.local.resultSent = true;
    R.rt.send({ type: 'result', pass: !!pass, heard: heard || '' });
    $('#rmNote').textContent = pass ? '통과! 선생님 화면에서 확인해요...' : '아쉬워요... 선생님 화면에서 확인해요...';
    resetMicButton();
  }
  function toggleMic() {
    var st = R.state, ch = st && st.challenge;
    if (R.view !== 'challenge' || !ch || st.result || R.paused) return;
    if (R.local.micOn) { stopMic(); $('#rmNote').textContent = ''; return; }
    if (R.local.resultSent) return;
    if (!SR) {
      $('#rmNote').textContent = '이 브라우저는 마이크 읽기를 지원하지 않아요. 선생님 화면에서 통과를 눌러 주세요!';
      return;
    }
    $('#rmNote').textContent = '';
    $('#rmHeard').textContent = '';
    var rec;
    try { rec = new SR(); } catch (e) { $('#rmNote').textContent = '마이크를 켤 수 없어요. 선생님 화면에서 통과를 눌러 주세요!'; return; }
    rec.lang = 'en-US';
    rec.interimResults = true;
    rec.continuous = false;
    rec.maxAlternatives = 5;
    R.local.rec = rec;
    R.local.micOn = true;
    R.local.micWord = ch.word;
    var btn = $('#rmMicBtn');
    btn.classList.add('listening');
    $('#rmMicLabel').textContent = '듣고 있어요... 읽어 보세요!';
    var resolved = false;
    rec.onresult = function (e) {
      var interim = '', finals = [];
      for (var i = e.resultIndex; i < e.results.length; i++) {
        var res = e.results[i];
        if (res.isFinal) {
          for (var a = 0; a < res.length; a++) finals.push(res[a].transcript);
        } else if (res[0] && res[0].transcript) {
          interim += res[0].transcript;
        }
      }
      var shown = (finals[0] || interim || '').trim();
      if (shown) {
        $('#rmHeard').innerHTML = '내가 말한 소리: <b>“' + esc(shown) + '”</b>';
        R.rt.send({ type: 'heard', text: shown.slice(0, 80) });
      }
      if (finals.length && !resolved && ch) {
        resolved = true;
        var ok = finals.some(function (t) { return matchWord(t, ch.word); });
        var heard = finals[0];
        stopMic();
        sendResult(ok, heard);
      }
    };
    rec.onerror = function (ev) {
      var err = ev && ev.error;
      if (err === 'not-allowed' || err === 'service-not-allowed') $('#rmNote').textContent = '마이크 권한을 허용해 주세요. (주소창의 🎤 아이콘)';
      else if (err === 'no-speech') $('#rmNote').textContent = '잘 안 들렸어요. 한 번 더 눌러 보세요!';
      else if (err === 'network') $('#rmNote').textContent = '음성 인식을 쓸 수 없어요. 선생님 화면에서 통과를 눌러 주세요!';
      else if (err !== 'aborted') $('#rmNote').textContent = '잘 안 들렸어요. 다시 눌러 보세요!';
    };
    rec.onend = function () { if (R.local.micOn) resetMicButton(); };
    try { rec.start(); } catch (e) { resetMicButton(); $('#rmNote').textContent = '마이크를 다시 켜 주세요.'; }
  }

  /* ---------- forgiving match (same rules as solo game.js) ----------------- */
  var ALL_SAY = (function () {
    var s = {};
    WORDS.books.forEach(function (b) { b.units.forEach(function (u) { u.words.forEach(function (w) { s[w.say.toLowerCase()] = 1; s[w.w.toLowerCase()] = 1; }); }); });
    return s;
  })();
  var ALIAS_RAW = {
    night: ['knight', 'nite'], knight: ['night'], blue: ['blew', 'bloo'], sun: ['son'], son: ['sun'],
    see: ['sea', 'c'], sea: ['see'], bee: ['be'], meat: ['meet'], meet: ['meat'], read: ['reed', 'red'],
    red: ['read'], right: ['write', 'rite'], whale: ['wail'], white: ['wight'], wheel: ['weal'],
    new: ['gnu', 'knew'], mail: ['male'], rain: ['reign', 'rein'], owl: ['all', 'owel', 'howl'],
    oil: ['oyl'], flower: ['flour'], flour: ['flower'], week: ['weak'], wood: ['would'],
    piece: ['peace'], plain: ['plane'], plane: ['plain'], pair: ['pear'], tail: ['tale'], tale: ['tail'],
    sail: ['sale'], sale: ['sail'], hole: ['whole'], whole: ['hole'], eight: ['ate'],
    two: ['to', 'too'], four: ['for', 'fore'], one: ['won']
  };
  var ALIAS = {};
  Object.keys(ALIAS_RAW).forEach(function (k) {
    ALIAS[k] = ALIAS_RAW[k].filter(function (a) { return a === k || !ALL_SAY[a]; });
  });
  function norm(s) {
    return String(s).toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
  }
  function stripFillers(s) {
    var t = s, guard = 0;
    var fill = ['it is ', 'its ', 'this is ', 'that is ', 'i see a ', 'i see ', 'a ', 'an ', 'the ', 'uh ', 'um ', 'ah ', 'and ', 'is '];
    while (guard++ < 6) {
      var hit = false;
      for (var i = 0; i < fill.length; i++) {
        if (t.indexOf(fill[i]) === 0) { t = t.slice(fill[i].length); hit = true; break; }
      }
      if (!hit) break;
    }
    return t.trim();
  }
  function lev(a, b) {
    var m = a.length, n = b.length;
    if (!m) return n; if (!n) return m;
    var prev = [];
    for (var j = 0; j <= n; j++) prev[j] = j;
    for (var i = 1; i <= m; i++) {
      var cur = [i];
      for (var j2 = 1; j2 <= n; j2++) {
        cur[j2] = Math.min(prev[j2] + 1, cur[j2 - 1] + 1, prev[j2 - 1] + (a[i - 1] === b[j2 - 1] ? 0 : 1));
      }
      prev = cur;
    }
    return prev[n];
  }
  function matchWord(heard, word) {
    var tset = {};
    tset[norm(word.w)] = 1; tset[norm(word.say)] = 1;
    var targets = Object.keys(tset).filter(Boolean);
    var h0 = stripFillers(norm(heard));
    if (!h0) return false;
    var cands = [h0];
    if (/s$/.test(h0)) cands.push(h0.slice(0, -1));
    if (/es$/.test(h0)) cands.push(h0.slice(0, -2));
    var toks = h0.split(' ');
    for (var ti = 0; ti < targets.length; ti++) {
      var t = targets[ti];
      for (var ci = 0; ci < cands.length; ci++) {
        var c = cands[ci];
        if (c === t) return true;
        if (c === t + 's' || c === t + 'es') return true;
        if (toks.indexOf(t) >= 0) return true;
        var als = ALIAS[t] || [];
        for (var ai = 0; ai < als.length; ai++) if (c === als[ai]) return true;
        var maxd = t.length >= 7 ? 2 : (t.length >= 4 ? 1 : 0);
        if (maxd > 0 && lev(c, t) <= maxd) return true;
      }
    }
    return false;
  }

  /* ======================================================================
     WINNER
     ====================================================================== */
  function party() {
    var wrap = document.createElement('div');
    wrap.className = 'rm-party';
    var emo = ['🎉', '🎊', '⭐', '🏆', '✨', '🥳'];
    for (var i = 0; i < 26; i++) {
      var s = document.createElement('span');
      s.textContent = emo[i % emo.length];
      s.style.left = (Math.random() * 96) + 'vw';
      s.style.animationDuration = (1.6 + Math.random() * 1.6) + 's';
      s.style.animationDelay = (Math.random() * 0.5) + 's';
      wrap.appendChild(s);
    }
    document.body.appendChild(wrap);
    setTimeout(function () { try { wrap.remove(); } catch (e) { } }, 4200);
  }
  function renderWinner() {
    var st = R.state; if (!st) return;
    var me = myPlayer();
    var winner = playerById(st.winnerId);
    var isMe = winner && me && winner.id === me.id;
    $('#rmWinTitle').textContent = isMe ? '우승!' : 'FINISH!';
    var c = connyById(isMe ? me.conny : (winner ? winner.conny : 1));
    var art = $('#rmWinArt'); art.style.setProperty('--cbg', c.bg);
    $('#rmWinImg').src = connyImg(c.id);
    $('#rmWinSub').textContent = isMe
      ? (me.name + ' · ' + c.name + ' — 축하해요! 🎉')
      : (winner ? winner.name + '님이 우승했어요!' + (me ? ' (내 자리: ' + me.pos + '번 칸)' : '') : '축하해요!');
    renderMiniRoster($('#rmWinRoster'));
    var key = (st.round || 0) + '|' + st.winnerId;
    if (R.confettiKey !== key) {
      R.confettiKey = key;
      if (isMe) { SFX.win(); party(); }
      else SFX.bonus();
    }
  }

  /* ======================================================================
     INIT
     ====================================================================== */
  function bindEvents() {
    $('#rmEnterBtn').addEventListener('click', onEnterClick);
    $('#rmName').addEventListener('input', function () { if (this.value.trim()) joinError(''); });
    $('#rmName').addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); onEnterClick(); }
    });
    $('#rmTtsBtn').addEventListener('click', function () {
      var st = R.state;
      if (st && st.challenge && st.challenge.word) speak(st.challenge.word.say);
    });
    $('#rmMicBtn').addEventListener('click', toggleMic);
    bindDiceGestures();
    setupShake();

    document.addEventListener('pointerdown', function () { try { SFX.warm(); } catch (e) { } }, { once: true });

    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible' && R.joined && R.rt) {
        // 돌아왔을 때 보드와 다시 동기화 (hello 재전송은 idempotent)
        R.rt.send({ type: 'hello', playerId: R.playerId, name: R.name, conny: R.myConny || R.pickConny });
      }
    });
    window.addEventListener('pagehide', function () {
      if (R.joined && R.rt) { try { R.rt.send({ type: 'bye' }); } catch (e) { } }
    });
  }

  function init() {
    bindEvents();
    connect();
    render();
    // 입장 화면에서도 현재 방 상태(교재·사용 중인 코니)를 받기 위해 가볍게 요청
    setTimeout(function () { if (R.rt && !R.state) R.rt.send({ type: 'peek' }); }, 350);
    var peekTimer = setInterval(function () {
      if (R.state) { clearInterval(peekTimer); return; }
      if (R.rt) { try { R.rt.send({ type: 'peek' }); } catch (e) { } }
    }, 1500);
    // debug / QA hooks
    window.__room = {
      R: R, toss: toss, sendResult: sendResult, matchWord: matchWord, render: render,
      getTransport: function () { return R.rt; }
    };
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
