/*!
 * 단어 퍼즐 조립 (Word Puzzle) · 통신 모듈 (chaeum-puzzle- 네임스페이스)
 * ------------------------------------------------------------
 * 구조
 *  - 칠판 보드(host) 1대 + 학생 폰(client) 여러 대의 스타(star) 토폴로지.
 *  - 1순위 : PeerJS P2P (CDN 선택 로드, 실패/오프라인 시 자동으로 BroadcastChannel 폴백)
 *  - 폴백   : BroadcastChannel (같은 브라우저·같은 출처의 탭끼리 즉시 통신)
 *  - 두 경로가 동시에 살아 있으면 같은 메시지는 mid 로 중복 제거.
 *  - PeerJS 방 id : chaeum-puzzle-host-{ROOMCODE}
 *    학생 peer id  : chaeum-puzzle-p-{playerId}
 *    BroadcastChannel 이름 : chaeum-puzzle-{ROOMCODE}
 *  - 모든 메시지에 playerId 를 붙여 누가 보냈는지 추적합니다.
 *  - 자동 재연결: P2P 채널이 끊기면 2초 간격으로 다시 연결을 시도합니다.
 *
 * 개인정보·DB 저장 0건
 *  - 서버 없음, localStorage/IndexedDB 저장 없음, 어떤 값도 외부로 전송/기록하지 않음.
 *  - 저장하는 것은 이 탭의 sessionStorage 에 임시 playerId·방 코드·별명뿐(새로고침 시 자동 재입장).
 *
 * 테스트 모드
 *  - 주소에 ?local=1 (또는 window.CHAEUM_PUZZLE_LOCAL_ONLY = true) 이면 PeerJS CDN 을 아예
 *    불러오지 않고 BroadcastChannel 만으로 동작합니다.
 *
 * 사용법
 *  var host = PuzzleNet.host('ABCD2', { onMessage: fn(fromId, msg), onTransport: fn(info), onPeerLeave: fn(id) });
 *    host.broadcast(msg, exceptPlayerId);  host.send(playerId, msg);  host.close();
 *  var client = PuzzleNet.join('ABCD2', playerId, { onMessage: fn(msg), onTransport: fn(info) });
 *    client.send(msg);  client.close();
 */
(function (global) {
  'use strict';

  var NS = 'chaeum-puzzle-';
  var HOST_ID = 'host';
  /* PeerJS 는 사이트 내장 벤더 파일(/game/puzzle/vendor/peerjs.min.js)을 사용 (외부 CDN 0) */
  var PEERJS_URL = (function () {
    var el = document.currentScript || document.querySelector('script[src*="net.js"]');
    try { return new URL('../vendor/peerjs.min.js', el.src).href; } catch (e) { return '../vendor/peerjs.min.js'; }
  })();
  var CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';   // 헷갈리는 I, L, O, 0, 1 제외
  var SEEN_LIMIT = 1500;

  function randomInt(n) {
    if (global.crypto && global.crypto.getRandomValues) {
      var a = new Uint32Array(1);
      global.crypto.getRandomValues(a);
      return a[0] % n;
    }
    return Math.floor(Math.random() * n);
  }
  function randomRoomCode(len) {
    len = len || 5;
    var out = '';
    for (var i = 0; i < len; i++) out += CODE_CHARS.charAt(randomInt(CODE_CHARS.length));
    return out;
  }
  function randomId(len) {
    var chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
    var out = '';
    for (var i = 0; i < (len || 10); i++) out += chars.charAt(randomInt(chars.length));
    return out;
  }
  function localOnly() {
    if (global.CHAEUM_PUZZLE_LOCAL_ONLY) return true;
    try { return /[?&](local|nopeer)=1(&|$)/.test(global.location.search); } catch (e) { return false; }
  }

  var peerJsLoading = false;
  /* PeerJS 스크립트를 불러오고, 로드될 때까지 짧게 폴링합니다.
     한 번 시간이 초과돼도 다음 재시도에서 이미 불러온 스크립트를 그대로 씁니다. */
  function loadPeerJS(timeoutMs) {
    if (localOnly()) return Promise.resolve(null);
    if (global.Peer) return Promise.resolve(global.Peer);
    if (!peerJsLoading) {
      peerJsLoading = true;
      try {
        var s = document.createElement('script');
        s.src = PEERJS_URL;
        s.async = true;
        s.onerror = function () { peerJsLoading = false; };
        document.head.appendChild(s);
      } catch (e) { peerJsLoading = false; return Promise.resolve(null); }
    }
    return new Promise(function (resolve) {
      var start = Date.now();
      var limit = timeoutMs || 4500;
      (function poll() {
        if (global.Peer) return resolve(global.Peer);
        if (Date.now() - start >= limit) return resolve(null);
        setTimeout(poll, 120);
      })();
    });
  }

  function makeSeen() {
    var map = {}, count = 0;
    return {
      check: function (mid) {
        if (!mid) return false;
        if (map[mid]) return true;
        map[mid] = 1;
        count++;
        if (count > SEEN_LIMIT) { map = {}; count = 0; }
        return false;
      }
    };
  }

  function clone(obj) {
    var out = {};
    for (var k in obj) if (Object.prototype.hasOwnProperty.call(obj, k)) out[k] = obj[k];
    return out;
  }

  /* ------------------------------------------------------------
   *  HOST (칠판 보드)
   * ------------------------------------------------------------ */
  function host(roomCode, handlers) {
    handlers = handlers || {};
    var closed = false;
    var bc = null, peer = null, peerReady = false;
    var conns = {};              // playerId → DataConnection
    var seen = makeSeen();
    var seq = 0;
    var nonce = randomId(4);      // 보드 새로고침 뒤에도 mid 가 겹치지 않도록
    var peerTried = false;

    function openCount() {
      var n = 0;
      Object.keys(conns).forEach(function (k) { if (conns[k] && conns[k].open) n++; });
      return n;
    }
    function notify() {
      if (handlers.onTransport) {
        try { handlers.onTransport({ role: 'host', peerReady: peerReady, peers: openCount(), pending: Object.keys(conns).length - openCount(), broadcast: !!bc, localOnly: localOnly() }); } catch (e) { /* ignore */ }
      }
    }
    function deliver(fromId, data) {
      if (closed || !data || typeof data !== 'object') return;
      if (data.from === HOST_ID) return;
      if (data.to && data.to !== HOST_ID) return;
      if (seen.check(data.mid)) return;
      var msg = clone(data);
      msg.from = fromId || data.from;
      msg.playerId = data.playerId || msg.from;
      delete msg.to;
      if (handlers.onMessage) {
        try { handlers.onMessage(msg.from, msg); } catch (e) { /* ignore */ }
      }
    }

    if (global.BroadcastChannel) {
      try {
        bc = new global.BroadcastChannel(NS + roomCode);
        bc.onmessage = function (ev) { deliver(ev.data && (ev.data.playerId || ev.data.from), ev.data); };
      } catch (e) { bc = null; }
    }

    function connectPeer() {
      if (closed || peerTried) return;
      peerTried = true;
      loadPeerJS(4500).then(function (Peer) {
        if (closed || !Peer) return;
        try {
          peer = new Peer(NS + 'host-' + roomCode, { debug: 0 });
          peer.on('open', function () { if (closed) return; peerReady = true; notify(); });
          peer.on('connection', function (conn) {
            var pid = conn.peer && conn.peer.indexOf(NS + 'p-') === 0 ? conn.peer.slice((NS + 'p-').length) : conn.peer;
            var wasOpen = false;
            conns[pid] = conn;
            conn.on('open', function () {
              if (closed) { try { conn.close(); } catch (e) { /* ignore */ } return; }
              wasOpen = true;
              conns[pid] = conn;
              notify();
            });
            conn.on('data', function (data) { deliver(pid, data); });
            conn.on('close', function () {
              var wasCurrent = (conns[pid] === conn);
              if (wasCurrent) delete conns[pid];
              notify();
              /* 지금 쓰는 연결이 끊겼을 때만 이탈로 간주 (새 연결로 교체된 예전 연결은 무시) */
              if (wasCurrent && wasOpen && handlers.onPeerLeave) { try { handlers.onPeerLeave(pid); } catch (e) { /* ignore */ } }
            });
            conn.on('error', function () { /* ignore */ });
            notify();
          });
          peer.on('error', function (err) {
            var type = err && err.type;
            if (type === 'unavailable-id') {
              try { peer.destroy(); } catch (e) { /* ignore */ }
              peer = null; peerReady = false; notify();
            } else if (type === 'network' || type === 'server-error' || type === 'socket-error' || type === 'socket-closed' || type === 'webrtc') {
              peerReady = false; notify();
            }
          });
          peer.on('disconnected', function () {
            peerReady = false; notify();
            try { if (!closed && peer) peer.reconnect(); } catch (e) { /* ignore */ }
          });
        } catch (e) { peer = null; }
      });
    }
    setTimeout(connectPeer, 0);

    function postBC(packet) {
      if (!bc) return;
      try { bc.postMessage(packet); } catch (e) { /* ignore */ }
    }

    return {
      isHost: true,
      roomCode: roomCode,
      id: HOST_ID,
      broadcast: function (msg, exceptId) {
        if (closed) return;
        var packet = clone(msg);
        packet.from = HOST_ID;
        packet.playerId = HOST_ID;
        packet.to = null;
        packet.mid = HOST_ID + '~' + nonce + ':' + (++seq);
        if (exceptId) packet.x = exceptId;
        postBC(packet);
        Object.keys(conns).forEach(function (pid) {
          if (pid === exceptId) return;
          var c = conns[pid];
          if (c && c.open) { try { c.send(packet); } catch (e) { /* ignore */ } }
        });
      },
      send: function (playerId, msg) {
        if (closed) return;
        var packet = clone(msg);
        packet.from = HOST_ID;
        packet.playerId = HOST_ID;
        packet.to = playerId;
        packet.mid = HOST_ID + '~' + nonce + ':' + (++seq);
        postBC(packet);
        var c = conns[playerId];
        if (c && c.open) { try { c.send(packet); } catch (e) { /* ignore */ } }
      },
      isOnline: function (playerId) {
        var c = conns[playerId];
        return !!(c && c.open);
      },
      /* 예전 연결을 정리합니다(같은 학생이 새 연결로 다시 들어올 때). */
      disconnect: function (playerId) {
        var c = conns[playerId];
        if (!c) return;
        delete conns[playerId];
        try { c.close(); } catch (e) { /* ignore */ }
        notify();
      },
      close: function () {
        if (closed) return;
        closed = true;
        try { if (bc) bc.close(); } catch (e) { /* ignore */ }
        Object.keys(conns).forEach(function (pid) { try { conns[pid].close(); } catch (e) { /* ignore */ } });
        conns = {};
        try { if (peer) peer.destroy(); } catch (e) { /* ignore */ }
        bc = null; peer = null; peerReady = false;
      },
      transport: function () { return { peerReady: peerReady, peers: openCount(), pending: Object.keys(conns).length - openCount(), broadcast: !!bc, localOnly: localOnly() }; }
    };
  }

  /* ------------------------------------------------------------
   *  CLIENT (학생 폰)
   * ------------------------------------------------------------ */
  function join(roomCode, playerId, handlers) {
    handlers = handlers || {};
    var closed = false;
    var bc = null, peer = null, conn = null;
    var seen = makeSeen();
    var seq = 0;
    var nonce = randomId(4);      // 새로고침(같은 playerId) 뒤에도 mid 가 겹치지 않도록
    var reconnectTimer = null;
    var peerTried = false;
    var peerOpen = false;

    function notify() {
      if (handlers.onTransport) {
        try { handlers.onTransport({ role: 'client', peerConnected: !!(conn && conn.open), peerOpen: peerOpen, broadcast: !!bc, localOnly: localOnly() }); } catch (e) { /* ignore */ }
      }
    }

    function deliver(data) {
      if (closed || !data || typeof data !== 'object') return;
      if (data.from !== HOST_ID) return;
      if (data.to && data.to !== playerId) return;
      if (seen.check(data.mid)) return;
      if (handlers.onMessage) {
        try { handlers.onMessage(data); } catch (e) { /* ignore */ }
      }
    }

    if (global.BroadcastChannel) {
      try {
        bc = new global.BroadcastChannel(NS + roomCode);
        bc.onmessage = function (ev) { deliver(ev.data); };
      } catch (e) { bc = null; }
    }

    function connectPeer() {
      if (closed || !peer || peer.destroyed) return;
      if (conn && conn.open) return;
      var c;
      try {
        c = peer.connect(NS + 'host-' + roomCode, { reliable: true });
      } catch (e) { conn = null; scheduleReconnect(); return; }
      conn = c;
      c.on('open', function () {
        if (closed) { try { c.close(); } catch (e) { /* ignore */ } return; }
        if (conn !== c) return;
        notify();
        if (handlers.onPeerOpen) { try { handlers.onPeerOpen(); } catch (e) { /* ignore */ } }
      });
      c.on('data', function (data) { deliver(data); });
      c.on('close', function () { if (conn === c) { conn = null; notify(); scheduleReconnect(); } });
      c.on('error', function () { if (conn === c) { conn = null; notify(); scheduleReconnect(); } });
    }

    function scheduleReconnect(delayMs) {
      if (closed) return;
      clearTimeout(reconnectTimer);
      reconnectTimer = setTimeout(function () {
        if (closed) return;
        if (peer && peer.open) {
          if (!(conn && conn.open)) connectPeer();
        } else if (!peer || peer.destroyed) {
          peer = null; peerTried = false; startPeer();
        } else {
          try { peer.reconnect(); } catch (e) { /* ignore */ }
        }
      }, delayMs || 2000);
    }

    /* 지금 바로 다시 붙어 봅니다(화면 복귀·네트워크 복구·하트비트 실패 시).
       force=true 면 열려 있는 것처럼 보이는 낡은 연결도 끊고 새로 맺습니다. */
    function reconnectNow(force) {
      if (closed) return;
      clearTimeout(reconnectTimer);
      if (!peer || peer.destroyed) {
        peer = null; peerTried = false; startPeer();
        return;
      }
      if (peer.open) {
        if (!(conn && conn.open)) {
          try { if (conn) conn.close(); } catch (e) { /* ignore */ }
          conn = null;
          connectPeer();
        } else if (force) {
          var old = conn;
          conn = null;
          try { old.close(); } catch (e) { /* ignore */ }
          connectPeer();
        }
      } else {
        try { peer.reconnect(); } catch (e) { /* ignore */ }
        scheduleReconnect(800);
      }
    }

    function startPeer() {
      if (closed || peerTried) return;
      peerTried = true;
      loadPeerJS(4500).then(function (Peer) {
        if (closed) return;
        if (!Peer) { peerTried = false; return; }   /* 스크립트 로드 실패 → 다음 재시도에서 다시 */
        try {
          peer = new Peer(NS + 'p-' + playerId, { debug: 0 });
          peer.on('open', function () { peerOpen = true; notify(); connectPeer(); });
          peer.on('error', function (err) {
            var type = err && err.type;
            if (type === 'peer-unavailable') {
              // 호스트가 아직 P2P 에 없음 → BroadcastChannel 폴백 유지, 잠시 뒤 재시도
              conn = null; notify(); scheduleReconnect();
            } else if (type === 'unavailable-id') {
              try { peer.destroy(); } catch (e) { /* ignore */ }
              peer = null; peerTried = false; peerOpen = false; notify(); scheduleReconnect();
            } else if (type === 'network' || type === 'server-error' || type === 'socket-error' || type === 'socket-closed') {
              peerOpen = false; notify(); scheduleReconnect();
            }
          });
          peer.on('disconnected', function () {
            peerOpen = false; notify();
            try { if (!closed && peer) peer.reconnect(); } catch (e) { /* ignore */ }
            scheduleReconnect(1200);
          });
        } catch (e) { peer = null; peerTried = false; }
      });
    }
    setTimeout(startPeer, 0);

    return {
      isHost: false,
      roomCode: roomCode,
      id: playerId,
      isConnected: function () { return !!(conn && conn.open); },
      reconnectNow: reconnectNow,
      send: function (msg) {
        if (closed) return;
        var packet = clone(msg);
        packet.from = playerId;
        packet.playerId = playerId;
        packet.to = HOST_ID;
        packet.mid = playerId + '~' + nonce + ':' + (++seq);
        if (bc) { try { bc.postMessage(packet); } catch (e) { /* ignore */ } }
        if (conn && conn.open) { try { conn.send(packet); } catch (e) { /* ignore */ } }
      },
      close: function () {
        if (closed) return;
        closed = true;
        clearTimeout(reconnectTimer);
        try { if (bc) bc.close(); } catch (e) { /* ignore */ }
        try { if (conn) conn.close(); } catch (e) { /* ignore */ }
        try { if (peer) peer.destroy(); } catch (e) { /* ignore */ }
        bc = null; conn = null; peer = null;
      },
      transport: function () { return { peerConnected: !!(conn && conn.open), peerOpen: peerOpen, broadcast: !!bc, localOnly: localOnly() }; }
    };
  }

  /* ------------------------------------------------------------
   *  sessionStorage (이 탭에서만 유지 · 새로고침 자동 재입장용)
   * ------------------------------------------------------------ */
  var SESSION_KEY = 'chaeum-puzzle-session-v1';
  function saveSession(obj) {
    try { global.sessionStorage.setItem(SESSION_KEY, JSON.stringify(obj)); } catch (e) { /* ignore */ }
  }
  function loadSession() {
    try {
      var raw = global.sessionStorage.getItem(SESSION_KEY);
      if (!raw) return null;
      var o = JSON.parse(raw);
      return (o && o.roomCode) ? o : null;
    } catch (e) { return null; }
  }
  function clearSession() {
    try { global.sessionStorage.removeItem(SESSION_KEY); } catch (e) { /* ignore */ }
  }

  global.PuzzleNet = {
    NS: NS,
    HOST_ID: HOST_ID,
    randomRoomCode: randomRoomCode,
    randomId: randomId,
    localOnly: localOnly,
    host: host,
    join: join,
    saveSession: saveSession,
    loadSession: loadSession,
    clearSession: clearSession
  };
})(window);
