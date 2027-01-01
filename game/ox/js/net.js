/*!
 * O/X 퀴즈 서바이벌 · 통신 모듈 (chaeum-ox- 네임스페이스)
 * ------------------------------------------------------------
 * 구조
 *  - 칠판 보드(host) 1대 + 학생 폰(client) 여러 대의 스타(star) 토폴로지.
 *  - 1순위 : PeerJS P2P (CDN 선택 로드, 실패/오프라인 시 자동으로 BroadcastChannel 폴백)
 *  - 폴백   : BroadcastChannel (같은 브라우저·같은 출처의 탭끼리 즉시 통신)
 *  - 두 경로가 동시에 살아 있으면 mid 로 중복 제거.
 *  - PeerJS 방 id : chaeum-ox-host-{ROOMCODE} / 학생 peer id : chaeum-ox-c-{clientId}
 *  - BroadcastChannel 이름 : chaeum-ox-{ROOMCODE}
 *
 * 안정성(재연결)
 *  - 보드는 2.5초마다 sync_req 하트비트를 보내고, 학생은 받으면 sync_ack 로 응답합니다.
 *  - 학생은 4.5초 이상 보드 소식이 없으면 '다시 연결 중...' 상태(onLink.reconnecting=true)로
 *    바뀌고 sync_req 를 보내 상태를 다시 받아옵니다. 보드 소식이 오면 즉시 풀립니다.
 *  - 보드는 학생에게서 8초 이상 아무 메시지(playerId 기준)가 없으면 onPeerTimeout 으로 알립니다.
 *  - P2P DataConnection 이 끊기면 2초마다 자동 재연결을 시도합니다.
 *  - 새로고침 자동 재입장은 학생 앱(student.js)이 sessionStorage 의 같은 clientId 로 다시 join 합니다.
 *  - 모든 패킷에는 보낸 사람의 playerId 가 들어갑니다. (학생 → 자기 clientId, 보드 → 'host')
 *
 * 개인정보·DB 저장 0건
 *  - 서버 없음, localStorage/IndexedDB 저장 없음, 어떤 값도 외부로 전송/기록하지 않음.
 *  - 이 탭의 sessionStorage 에 임시 clientId 하나만 사용(새로고침 시 같은 학생으로 인식).
 *
 * 테스트 모드
 *  - 주소에 ?local=1 (또는 window.CHAEUM_OX_LOCAL_ONLY = true) 이면 PeerJS CDN 을 아예 불러오지 않고
 *    BroadcastChannel 만으로 동작합니다. (오프라인 교실/스모크 테스트용)
 *
 * 사용법
 *   var host = OXNet.host('ABCD2', { onMessage: fn(fromId, msg), onTransport: fn(info),
 *                                    onPeerLeave: fn(id), onPeerTimeout: fn(id), onSyncReq: fn(id) });
 *     host.broadcast(msg);  host.send(clientId, msg);  host.close();
 *   var client = OXNet.join('ABCD2', clientId, { onMessage: fn(msg), onTransport: fn(info), onLink: fn({reconnecting}) });
 *     client.send(msg);  client.close();
 */
(function (global) {
  'use strict';

  var NS = 'chaeum-ox-';
  var HOST_ID = 'host';
  /* PeerJS 는 사이트 내장 벤더 파일(/game/ox/vendor/peerjs.min.js)을 사용 (외부 CDN 0) */
  var PEERJS_URL = (function () {
    var el = document.currentScript || document.querySelector('script[src*="net.js"]');
    try { return new URL('../vendor/peerjs.min.js', el.src).href; } catch (e) { return '../vendor/peerjs.min.js'; }
  })();
  var CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';   // 헷갈리는 I, L, O, 0, 1 제외
  var SEEN_LIMIT = 1500;

  var HOST_HEARTBEAT_MS = 2500;
  var HOST_TIMEOUT_MS = 8000;
  var CLIENT_STALE_MS = 4500;
  var CLIENT_SYNC_MS = 1200;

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
    for (var i = 0; i < (len || 8); i++) out += chars.charAt(randomInt(chars.length));
    return out;
  }

  function localOnly() {
    if (global.CHAEUM_OX_LOCAL_ONLY) return true;
    try { return /[?&](local|nopeer)=1(&|$)/.test(global.location.search); } catch (e) { return false; }
  }

  var peerJsPromise = null;
  function loadPeerJS(timeoutMs) {
    if (localOnly()) return Promise.resolve(null);
    if (global.Peer) return Promise.resolve(global.Peer);
    if (peerJsPromise) return peerJsPromise;
    peerJsPromise = new Promise(function (resolve) {
      var done = false;
      function finish(ok) {
        if (done) return;
        done = true;
        resolve(ok ? global.Peer : null);
      }
      try {
        var s = document.createElement('script');
        s.src = PEERJS_URL;
        s.async = true;
        s.onload = function () { finish(!!global.Peer); };
        s.onerror = function () { finish(false); };
        document.head.appendChild(s);
        setTimeout(function () { finish(!!global.Peer); }, timeoutMs || 4500);
      } catch (e) { finish(false); }
    });
    return peerJsPromise;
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
    var conns = {};              // clientId → DataConnection
    var seen = makeSeen();
    var seq = 0;
    var peerTried = false;
    var lastSeen = {};           // clientId → timestamp (playerId 기준 연결 추적)
    var heartbeatTimer = null;
    var heartbeatPaused = false;
    var silenced = false;        // 테스트용: 연결 두절 시뮬레이션 (송수신 모두 차단)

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

    function touch(pid) {
      if (!pid) return;
      lastSeen[pid] = Date.now();
    }

    function deliver(fromId, data) {
      if (closed || silenced || !data || typeof data !== 'object') return;
      if (data.from === HOST_ID) return;
      if (data.to && data.to !== HOST_ID) return;
      if (seen.check(data.mid)) return;
      var pid = data.playerId || fromId || data.from;
      fromId = fromId || pid;
      touch(pid);
      touch(fromId);
      if (data.t === 'sync_ack') return;          // 하트비트 응답 — 연결 확인만
      if (data.t === 'sync_req') {
        sendTo(fromId, { t: 'sync_pong', ts: data.ts || Date.now() });
        if (handlers.onSyncReq) { try { handlers.onSyncReq(fromId); } catch (e) { /* ignore */ } }
        return;
      }
      var msg = clone(data);
      msg.from = fromId;
      msg.playerId = pid;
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
            var cid = conn.peer && conn.peer.indexOf(NS + 'c-') === 0 ? conn.peer.slice((NS + 'c-').length) : conn.peer;
            var wasOpen = false;
            conns[cid] = conn;
            conn.on('open', function () {
              if (closed) { try { conn.close(); } catch (e) { /* ignore */ } return; }
              wasOpen = true;
              conns[cid] = conn;
              touch(cid);
              notify();
            });
            conn.on('data', function (data) { deliver(cid, data); });
            conn.on('close', function () {
              if (conns[cid] === conn) delete conns[cid];
              notify();
              /* 열렸던 P2P 채널이 끊겼을 때만 이탈로 간주 (핸드셰이크 실패는 BroadcastChannel 폴백 유지) */
              if (wasOpen && handlers.onPeerLeave) { try { handlers.onPeerLeave(cid); } catch (e) { /* ignore */ } }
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

    // PeerJS CDN 로드 후 연결 (실패해도 BroadcastChannel 로 계속 동작)
    setTimeout(connectPeer, 0);

    function postBC(packet) {
      if (!bc) return;
      try { bc.postMessage(packet); } catch (e) { /* ignore */ }
    }

    function sendTo(clientId, msg) {
      if (closed || silenced) return;
      var packet = clone(msg);
      packet.from = HOST_ID;
      packet.playerId = HOST_ID;
      packet.to = clientId;
      packet.mid = HOST_ID + ':' + (++seq);
      postBC(packet);
      var c = conns[clientId];
      if (c && c.open) { try { c.send(packet); } catch (e) { /* ignore */ } }
    }

    /* 하트비트: 2.5초마다 sync_req 브로드캐스트 + 8초 무소식 학생 timeout 통지 */
    heartbeatTimer = setInterval(function () {
      if (closed || silenced || heartbeatPaused) return;
      var t = Date.now();
      var packet = { t: 'sync_req', ts: t, from: HOST_ID, playerId: HOST_ID, to: null, mid: HOST_ID + ':' + (++seq) };
      postBC(packet);
      Object.keys(conns).forEach(function (cid) {
        var c = conns[cid];
        if (c && c.open) { try { c.send(packet); } catch (e) { /* ignore */ } }
      });
      Object.keys(lastSeen).forEach(function (pid) {
        if (t - lastSeen[pid] > HOST_TIMEOUT_MS) {
          lastSeen[pid] = t;   // 한 번만 통지
          if (handlers.onPeerTimeout) { try { handlers.onPeerTimeout(pid); } catch (e) { /* ignore */ } }
        }
      });
    }, HOST_HEARTBEAT_MS);

    return {
      isHost: true,
      roomCode: roomCode,
      id: HOST_ID,
      broadcast: function (msg, exceptId) {
        if (closed || silenced) return;
        var packet = clone(msg);
        packet.from = HOST_ID;
        packet.playerId = HOST_ID;
        packet.to = null;
        packet.mid = HOST_ID + ':' + (++seq);
        if (exceptId) packet.x = exceptId;
        postBC(packet);
        Object.keys(conns).forEach(function (cid) {
          if (cid === exceptId) return;
          var c = conns[cid];
          if (c && c.open) { try { c.send(packet); } catch (e) { /* ignore */ } }
        });
      },
      send: sendTo,
      touch: touch,
      lastSeenOf: function (pid) { return lastSeen[pid] || 0; },
      setHeartbeatPaused: function (b) { heartbeatPaused = !!b; },
      setSilent: function (b) { silenced = !!b; },
      close: function () {
        if (closed) return;
        closed = true;
        if (heartbeatTimer) { clearInterval(heartbeatTimer); heartbeatTimer = null; }
        try { if (bc) bc.close(); } catch (e) { /* ignore */ }
        Object.keys(conns).forEach(function (cid) { try { conns[cid].close(); } catch (e) { /* ignore */ } });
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
  function join(roomCode, clientId, handlers) {
    handlers = handlers || {};
    var closed = false;
    var bc = null, peer = null, conn = null;
    var seen = makeSeen();
    var seq = 0;
    var reconnectTimer = null;
    var peerTried = false;
    var lastHostSeen = 0;
    var everHeard = false;
    var reconnecting = false;
    var lastSyncSent = 0;
    var watchdogTimer = null;

    function notify() {
      if (handlers.onTransport) {
        try { handlers.onTransport({ role: 'client', peerConnected: !!(conn && conn.open), broadcast: !!bc, localOnly: localOnly() }); } catch (e) { /* ignore */ }
      }
    }

    function setReconnecting(flag) {
      if (reconnecting === flag) return;
      reconnecting = flag;
      if (handlers.onLink) { try { handlers.onLink({ reconnecting: reconnecting }); } catch (e) { /* ignore */ } }
    }

    function deliver(data) {
      if (closed || !data || typeof data !== 'object') return;
      if (data.from !== HOST_ID) return;
      if (data.to && data.to !== clientId) return;
      if (seen.check(data.mid)) return;
      lastHostSeen = Date.now();
      everHeard = true;
      if (reconnecting) setReconnecting(false);
      if (data.t === 'sync_req') {
        sendPacket({ t: 'sync_ack', ts: data.ts || Date.now() });
        return;
      }
      if (data.t === 'sync_pong') return;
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
      try {
        conn = peer.connect(NS + 'host-' + roomCode, { reliable: true });
        conn.on('open', function () {
          if (closed) return;
          notify();
          if (handlers.onPeerOpen) { try { handlers.onPeerOpen(); } catch (e) { /* ignore */ } }
        });
        conn.on('data', function (data) { deliver(data); });
        conn.on('close', function () { conn = null; notify(); scheduleReconnect(); });
        conn.on('error', function () { conn = null; notify(); scheduleReconnect(); });
      } catch (e) { conn = null; }
    }

    function scheduleReconnect() {
      if (closed) return;
      clearTimeout(reconnectTimer);
      reconnectTimer = setTimeout(function () {
        if (!closed && peer && peer.open && !conn) connectPeer();
      }, 2000);
    }

    function startPeer() {
      if (closed || peerTried) return;
      peerTried = true;
      loadPeerJS(4500).then(function (Peer) {
        if (closed || !Peer) return;
        try {
          peer = new Peer(NS + 'c-' + clientId, { debug: 0 });
          peer.on('open', function () { connectPeer(); });
          peer.on('error', function (err) {
            var type = err && err.type;
            if (type === 'peer-unavailable') {
              notify();   // 호스트가 아직 P2P 에 없음 → BroadcastChannel 폴백 유지
            } else if (type === 'unavailable-id') {
              try { peer.destroy(); } catch (e) { /* ignore */ }
              peer = null;
            } else if (type === 'network' || type === 'server-error' || type === 'socket-error' || type === 'socket-closed') {
              notify();
            }
          });
          peer.on('disconnected', function () { try { if (!closed && peer) peer.reconnect(); } catch (e) { /* ignore */ } });
        } catch (e) { peer = null; }
      });
    }

    setTimeout(startPeer, 0);

    function sendPacket(msg, to) {
      if (closed) return;
      var packet = clone(msg);
      packet.from = clientId;
      packet.playerId = clientId;
      packet.to = to || HOST_ID;
      packet.mid = clientId + ':' + (++seq);
      if (bc) { try { bc.postMessage(packet); } catch (e) { /* ignore */ } }
      if (conn && conn.open) { try { conn.send(packet); } catch (e) { /* ignore */ } }
    }

    /* 워치독: 4.5초 무소식이면 '다시 연결 중...' → 1.2초마다 sync_req 로 상태 재요청 */
    watchdogTimer = setInterval(function () {
      if (closed) return;
      var t = Date.now();
      if (everHeard && t - lastHostSeen > CLIENT_STALE_MS) {
        setReconnecting(true);
        if (t - lastSyncSent > CLIENT_SYNC_MS) {
          lastSyncSent = t;
          sendPacket({ t: 'sync_req', ts: t });
        }
      }
      /* P2P 가 끊겨 있으면 재연결 시도 */
      if (peer && peer.open && !conn) scheduleReconnect();
    }, 1000);

    return {
      isHost: false,
      roomCode: roomCode,
      id: clientId,
      send: function (msg) { sendPacket(msg); },
      isReconnecting: function () { return reconnecting; },
      close: function () {
        if (closed) return;
        closed = true;
        clearTimeout(reconnectTimer);
        if (watchdogTimer) { clearInterval(watchdogTimer); watchdogTimer = null; }
        try { if (bc) bc.close(); } catch (e) { /* ignore */ }
        try { if (conn) conn.close(); } catch (e) { /* ignore */ }
        try { if (peer) peer.destroy(); } catch (e) { /* ignore */ }
        bc = null; conn = null; peer = null;
      },
      transport: function () { return { peerConnected: !!(conn && conn.open), broadcast: !!bc, localOnly: localOnly() }; }
    };
  }

  global.OXNet = {
    NS: NS,
    HOST_ID: HOST_ID,
    randomRoomCode: randomRoomCode,
    randomId: randomId,
    localOnly: localOnly,
    host: host,
    join: join
  };
})(window);
