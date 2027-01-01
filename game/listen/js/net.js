/*!
 * Catch Catch! (스피드 퀴즈) · 통신 모듈 (chaeum-listen- 네임스페이스)
 * ------------------------------------------------------------
 * 구조
 *  - 칠판 보드(host) 1대 + 학생 폰(client) 여러 대의 스타(star) 토폴로지.
 *  - 1순위 : PeerJS P2P (CDN 선택 로드, 실패/오프라인 시 자동으로 BroadcastChannel 폴백)
 *  - 폴백   : BroadcastChannel (같은 브라우저·같은 출처의 탭끼리 즉시 통신)
 *  - 두 경로가 동시에 살아 있으면 같은 메시지는 mid 로 중복 제거.
 *  - PeerJS 방 id : chaeum-listen-host-{ROOMCODE}
 *    학생 peer id  : chaeum-listen-c-{clientId}
 *    BroadcastChannel 이름 : chaeum-listen-{ROOMCODE}
 *
 * 연결 추적 · 자동 재연결
 *  - 모든 메시지에 playerId(보내는 쪽 id) 포함.
 *  - 학생은 2초마다 sync_req 하트비트를 보내고, 보드가 sync_ack 로 응답.
 *  - 학생이 보드 메시지를 4.5초 넘게 못 받으면 상태를 'reconnecting' 으로 바꿔
 *    화면에 "다시 연결 중..." 배지를 띄울 수 있게 onStatus 로 알려 줌.
 *  - PeerJS 연결이 끊기면 2초 간격으로 자동 재연결, Peer 객체가 망가지면 새로 만듦.
 *  - 보드는 학생별 마지막 수신 시각(lastSeen)을 추적해 12초 동안 조용하면
 *    연결이 끊긴 것으로 보고 handlers.onStale(clientId) 로 알려 줌.
 *
 * 개인정보·DB 저장 0건
 *  - 서버 없음, localStorage/IndexedDB 저장 없음, 어떤 값도 외부로 전송/기록하지 않음.
 *
 * 테스트 모드
 *  - 주소에 ?local=1 (또는 window.CHAEUM_LISTEN_LOCAL_ONLY = true) 이면 PeerJS CDN 을 아예
 *    불러오지 않고 BroadcastChannel 만으로 동작합니다. (오프라인 교실/스모크 테스트용)
 */
(function (global) {
  'use strict';

  var NS = 'chaeum-listen-';
  var HOST_ID = 'host';
  /* PeerJS 는 사이트 내장 벤더 파일(/game/listen/vendor/peerjs.min.js)을 사용 (외부 CDN 0) */
  var PEERJS_URL = (function () {
    var el = document.currentScript || document.querySelector('script[src*="net.js"]');
    try { return new URL('../vendor/peerjs.min.js', el.src).href; } catch (e) { return '../vendor/peerjs.min.js'; }
  })();
  var CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';   // 헷갈리는 I, L, O, 0, 1 제외
  var SEEN_LIMIT = 1500;
  var HEARTBEAT_MS = 2000;
  var RECONNECT_AFTER_MS = 4500;
  var STALE_MS = 12000;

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
    if (global.CHAEUM_LISTEN_LOCAL_ONLY) return true;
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
    var inst = randomId(4);
    var peerTried = false;
    var lastSeen = {};           // clientId → timestamp
    var staleSweep = null;

    function openCount() {
      var n = 0;
      Object.keys(conns).forEach(function (k) { if (conns[k] && conns[k].open) n++; });
      return n;
    }

    function notify() {
      if (handlers.onTransport) {
        try {
          handlers.onTransport({
            role: 'host', peerReady: peerReady, peers: openCount(),
            pending: Object.keys(conns).length - openCount(), broadcast: !!bc, localOnly: localOnly()
          });
        } catch (e) { /* ignore */ }
      }
    }

    function markSeen(id, data) {
      if (!id || id === HOST_ID) return;
      lastSeen[id] = Date.now();
    }

    function deliver(fromId, data) {
      if (closed || !data || typeof data !== 'object') return;
      var pid = data.playerId || fromId;
      if (!pid || pid === HOST_ID) return;
      if (data.to && data.to !== HOST_ID) return;
      if (seen.check(data.mid)) return;
      markSeen(pid, data);
      var msg = clone(data);
      msg.playerId = pid;
      delete msg.to;
      if (handlers.onMessage) {
        try { handlers.onMessage(pid, msg); } catch (e) { /* ignore */ }
      }
    }

    if (global.BroadcastChannel) {
      try {
        bc = new global.BroadcastChannel(NS + roomCode);
        bc.onmessage = function (ev) { deliver(ev.data && ev.data.playerId, ev.data); };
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
            var raw = String(conn.peer || '');
            var cid = raw.indexOf(NS + 'c-') === 0 ? raw.slice((NS + 'c-').length) : raw;
            var wasOpen = false;
            conns[cid] = conn;
            conn.on('open', function () {
              if (closed) { try { conn.close(); } catch (e) { /* ignore */ } return; }
              wasOpen = true;
              conns[cid] = conn;
              markSeen(cid);
              notify();
            });
            conn.on('data', function (data) { deliver(cid, data); });
            conn.on('close', function () {
              if (conns[cid] === conn) delete conns[cid];
              notify();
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
              // 같은 방 코드로 다시 잡히도록 잠시 뒤 재시도
              setTimeout(function () { peerTried = false; connectPeer(); }, 3000);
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

    // 12초 넘게 조용한 학생은 끊긴 것으로 간주 (하트비트로 다시 살아나면 재입장)
    staleSweep = setInterval(function () {
      if (closed) return;
      var t = Date.now();
      Object.keys(lastSeen).forEach(function (id) {
        if (t - lastSeen[id] > STALE_MS) {
          delete lastSeen[id];
          if (handlers.onStale) { try { handlers.onStale(id); } catch (e) { /* ignore */ } }
        }
      });
    }, 3000);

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
        packet.playerId = HOST_ID;
        packet.to = null;
        packet.mid = HOST_ID + ':' + inst + ':' + (++seq);
        postBC(packet);
        Object.keys(conns).forEach(function (cid) {
          if (cid === exceptId) return;
          var c = conns[cid];
          if (c && c.open) { try { c.send(packet); } catch (e) { /* ignore */ } }
        });
      },
      send: function (clientId, msg) {
        if (closed) return;
        var packet = clone(msg);
        packet.playerId = HOST_ID;
        packet.to = clientId;
        packet.mid = HOST_ID + ':' + inst + ':' + (++seq);
        postBC(packet);
        var c = conns[clientId];
        if (c && c.open) { try { c.send(packet); } catch (e) { /* ignore */ } }
      },
      close: function () {
        if (closed) return;
        closed = true;
        if (staleSweep) { clearInterval(staleSweep); staleSweep = null; }
        try { if (bc) bc.close(); } catch (e) { /* ignore */ }
        Object.keys(conns).forEach(function (cid) { try { conns[cid].close(); } catch (e) { /* ignore */ } });
        conns = {};
        try { if (peer) peer.destroy(); } catch (e) { /* ignore */ }
        bc = null; peer = null; peerReady = false;
      },
      transport: function () {
        return { peerReady: peerReady, peers: openCount(), pending: Object.keys(conns).length - openCount(), broadcast: !!bc, localOnly: localOnly() };
      }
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
    /* 페이지 인스턴스마다 다른 nonce — 새로고침 후 mid 가 이전 페이지와 겹치지 않게 */
    var inst = randomId(4);
    var reconnectTimer = null;
    var peerTried = false;
    var peerRestarts = 0;
    var hbTimer = null;
    var statusTimer = null;
    var lastHostAt = 0;
    var status = 'connecting';
    var joinedOnce = false;
    var startAt = Date.now();

    function transportInfo() {
      return { role: 'client', peerConnected: !!(conn && conn.open), broadcast: !!bc, localOnly: localOnly(), status: status };
    }

    function setStatus(s) {
      if (status === s) return;
      status = s;
      if (handlers.onStatus) { try { handlers.onStatus(transportInfo()); } catch (e) { /* ignore */ } }
    }

    function notify() {
      if (handlers.onTransport) { try { handlers.onTransport(transportInfo()); } catch (e) { /* ignore */ } }
    }

    function deliver(data) {
      if (closed || !data || typeof data !== 'object') return;
      if (data.playerId !== HOST_ID) return;
      if (data.to && data.to !== clientId) return;
      if (seen.check(data.mid)) return;
      lastHostAt = Date.now();
      setStatus('connected');
      if (handlers.onMessage) { try { handlers.onMessage(data); } catch (e) { /* ignore */ } }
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
          peerRestarts = 0;
          notify();
          if (handlers.onPeerOpen) { try { handlers.onPeerOpen(); } catch (e) { /* ignore */ } }
          sendSync();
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
        if (closed) return;
        if (peer && !peer.destroyed && peer.open && !conn) connectPeer();
        else if (peer && peer.destroyed) startPeer(true);
      }, 2000);
    }

    function startPeer(force) {
      if (closed) return;
      if (peerTried && !force) return;
      peerTried = true;
      loadPeerJS(4500).then(function (Peer) {
        if (closed || !Peer) return;
        try {
          if (peer) { try { peer.destroy(); } catch (e) { /* ignore */ } }
          peer = new Peer(NS + 'c-' + clientId, { debug: 0 });
          peer.on('open', function () { connectPeer(); });
          peer.on('error', function (err) {
            var type = err && err.type;
            if (type === 'peer-unavailable') {
              notify();   // 호스트가 아직 P2P 에 없음 → BroadcastChannel 폴백 유지, 잠시 후 재시도
              scheduleReconnect();
            } else if (type === 'unavailable-id') {
              try { peer.destroy(); } catch (e) { /* ignore */ }
              peer = null; peerTried = false;
              peerRestarts++;
              if (peerRestarts < 8) setTimeout(function () { startPeer(true); }, 2500);
            } else if (type === 'network' || type === 'server-error' || type === 'socket-error' || type === 'socket-closed') {
              peerRestarts++;
              notify();
              if (peerRestarts < 8) setTimeout(function () { startPeer(true); }, 3000);
            }
          });
          peer.on('disconnected', function () { try { if (!closed && peer) peer.reconnect(); } catch (e) { /* ignore */ } });
        } catch (e) { peer = null; }
      });
    }

    function sendSync() {
      if (closed) return;
      var packet = { t: 'sync_req', at: Date.now(), name: handlers.name || '', mid: clientId + ':' + inst + ':' + (++seq), playerId: clientId };
      if (bc) { try { bc.postMessage(packet); } catch (e) { /* ignore */ } }
      if (conn && conn.open) { try { conn.send(packet); } catch (e) { /* ignore */ } }
    }

    setTimeout(startPeer, 0);

    // 하트비트: 2초마다 sync_req
    hbTimer = setInterval(function () {
      if (closed) return;
      sendSync();
    }, HEARTBEAT_MS);

    // 4.5초 넘게 보드 소식이 없으면 'reconnecting'
    statusTimer = setInterval(function () {
      if (closed) return;
      if (lastHostAt && Date.now() - lastHostAt > RECONNECT_AFTER_MS) setStatus('reconnecting');
      if (!lastHostAt && Date.now() - startAt > RECONNECT_AFTER_MS) setStatus('reconnecting');
      if (status === 'reconnecting' && !conn && peer && peer.open && !peer.destroyed) connectPeer();
    }, 1000);

    return {
      isHost: false,
      roomCode: roomCode,
      id: clientId,
      send: function (msg) {
        if (closed) return;
        var packet = clone(msg);
        packet.playerId = clientId;
        packet.to = HOST_ID;
        packet.mid = clientId + ':' + inst + ':' + (++seq);
        if (bc) { try { bc.postMessage(packet); } catch (e) { /* ignore */ } }
        if (conn && conn.open) { try { conn.send(packet); } catch (e) { /* ignore */ } }
      },
      sync: sendSync,
      close: function () {
        if (closed) return;
        closed = true;
        clearTimeout(reconnectTimer);
        clearInterval(hbTimer);
        clearInterval(statusTimer);
        try { if (bc) bc.close(); } catch (e) { /* ignore */ }
        try { if (conn) conn.close(); } catch (e) { /* ignore */ }
        try { if (peer) peer.destroy(); } catch (e) { /* ignore */ }
        bc = null; conn = null; peer = null;
      },
      status: function () { return status; },
      lastHostAt: function () { return lastHostAt; },
      transport: transportInfo
    };
  }

  global.ListenNet = {
    NS: NS,
    HOST_ID: HOST_ID,
    HEARTBEAT_MS: HEARTBEAT_MS,
    randomRoomCode: randomRoomCode,
    randomId: randomId,
    localOnly: localOnly,
    host: host,
    join: join
  };
})(window);
