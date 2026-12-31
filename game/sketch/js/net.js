/*!
 * 스피드 스케치 (그림으로 말해요!) · 통신 모듈 (chaeum-sketch- 네임스페이스)
 * ------------------------------------------------------------
 * 구조
 *  - 칠판 보드(host) 1대 + 학생 폰(player) 여러 대의 스타(star) 토폴로지.
 *  - 1순위 : PeerJS P2P (로컬 vendor/peerjs.min.js 로드, 실패/오프라인 시 자동으로 BroadcastChannel 폴백)
 *  - 폴백   : BroadcastChannel (같은 브라우저·같은 출처의 탭끼리 즉시 통신)
 *  - 두 경로가 동시에 살아 있으면 같은 메시지는 mid 로 중복 제거.
 *  - PeerJS 방 id : chaeum-sketch-host-{ROOMCODE}
 *    학생 peer id  : chaeum-sketch-c-{clientId}
 *    BroadcastChannel 이름 : chaeum-sketch-{ROOMCODE}
 *
 * 개인정보·DB 저장 0건
 *  - 서버 없음, localStorage/IndexedDB 저장 없음, 어떤 값도 외부로 전송/기록하지 않음.
 *  - 저장하는 것은 이 탭의 sessionStorage 에 임시 clientId 하나뿐(새로고침 시 같은 학생으로 인식).
 *
 * 테스트 모드
 *  - 주소에 ?local=1 (또는 window.CHAEUM_SKETCH_LOCAL_ONLY = true) 이면 PeerJS 를 아예
 *    불러오지 않고 BroadcastChannel 만으로 동작합니다. (오프라인 교실/스모크 테스트용)
 *
 * 사용법
 *  var host = SketchNet.host('ABCD2', { onMessage: fn(fromId, msg), onTransport: fn(info), onPeerLeave: fn(id) });
 *    host.broadcast(msg, exceptClientId);  host.send(clientId, msg);  host.close();
 *  var client = SketchNet.join('ABCD2', clientId, { onMessage: fn(msg), onTransport: fn(info) });
 *    client.send(msg);  client.close();
 */
(function (global) {
  'use strict';

  var NS = 'chaeum-sketch-';
  var HOST_ID = 'host';
  /* PeerJS 는 사이트 내장 벤더 파일(/game/sketch/vendor/peerjs.min.js)을 사용 (외부 CDN 0) */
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
    for (var i = 0; i < (len || 8); i++) out += chars.charAt(randomInt(chars.length));
    return out;
  }

  function localOnly() {
    if (global.CHAEUM_SKETCH_LOCAL_ONLY) return true;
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
      delete msg.to;
      if (handlers.onMessage) {
        try { handlers.onMessage(msg.from, msg); } catch (e) { /* ignore */ }
      }
    }

    if (global.BroadcastChannel) {
      try {
        bc = new global.BroadcastChannel(NS + roomCode);
        bc.onmessage = function (ev) { deliver(ev.data && ev.data.from, ev.data); };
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
              notify();
            });
            conn.on('data', function (data) { deliver(cid, data); });
            conn.on('close', function () {
              /* 같은 학생이 새 P2P 연결을 이미 열어 conns[cid] 가 새 conn 으로 바뀌었으면,
                 늦게 도착한 옛 conn 의 close 는 이탈이 아니다 → onPeerLeave 를 부르지 않는다.
                 (재연결 직후 옛 연결 close 가 늦게 오면 '입장한 학생' 수가 0 으로 굳던 버그) */
              var isCurrent = (conns[cid] === conn);
              if (isCurrent) delete conns[cid];
              notify();
              /* 지금 쓰이는 P2P 채널이 열렸다가 끊겼을 때만 이탈로 간주 (핸드셰이크 실패는 BroadcastChannel 폴백 유지) */
              if (isCurrent && wasOpen && handlers.onPeerLeave) { try { handlers.onPeerLeave(cid); } catch (e) { /* ignore */ } }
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

    return {
      isHost: true,
      roomCode: roomCode,
      id: HOST_ID,
      broadcast: function (msg, exceptId) {
        if (closed) return;
        var packet = clone(msg);
        packet.from = HOST_ID;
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
      send: function (clientId, msg) {
        if (closed) return;
        var packet = clone(msg);
        packet.from = HOST_ID;
        packet.to = clientId;
        packet.mid = HOST_ID + ':' + (++seq);
        postBC(packet);
        var c = conns[clientId];
        if (c && c.open) { try { c.send(packet); } catch (e) { /* ignore */ } }
      },
      close: function () {
        if (closed) return;
        closed = true;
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
    /* 재연결(Net.join 다시 생성) 때도 mid 가 겹치지 않도록 연결마다 고유한 꼬리표를 붙여요.
       (예전엔 clientId:1 부터 다시 시작해서, 호스트의 중복 제거에 걸려 재연결 join 이 통째로 버려졌음) */
    var sid = randomId(6);
    var reconnectTimer = null;
    var peerTried = false;

    function notify() {
      if (handlers.onTransport) {
        try { handlers.onTransport({ role: 'client', peerConnected: !!(conn && conn.open), broadcast: !!bc, localOnly: localOnly() }); } catch (e) { /* ignore */ }
      }
    }

    function deliver(data) {
      if (closed || !data || typeof data !== 'object') return;
      if (data.from !== HOST_ID) return;
      if (data.to && data.to !== clientId) return;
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
              /* 재연결 직후 옛 peer id 가 아직 서버에 남아 있으면 잠시 뒤 같은 id로 다시 시도 */
              try { peer.destroy(); } catch (e) { /* ignore */ }
              peer = null;
              setTimeout(function () { if (!closed) { peerTried = false; startPeer(); } }, 1200);
            } else if (type === 'network' || type === 'server-error' || type === 'socket-error' || type === 'socket-closed') {
              notify();
            }
          });
          peer.on('disconnected', function () { try { if (!closed && peer) peer.reconnect(); } catch (e) { /* ignore */ } });
        } catch (e) { peer = null; }
      });
    }

    setTimeout(startPeer, 0);

    return {
      isHost: false,
      roomCode: roomCode,
      id: clientId,
      send: function (msg) {
        if (closed) return;
        var packet = clone(msg);
        packet.from = clientId;
        packet.to = HOST_ID;
        packet.mid = clientId + ':' + sid + ':' + (++seq);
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
      transport: function () { return { peerConnected: !!(conn && conn.open), broadcast: !!bc, localOnly: localOnly() }; }
    };
  }

  global.SketchNet = {
    NS: NS,
    HOST_ID: HOST_ID,
    randomRoomCode: randomRoomCode,
    randomId: randomId,
    localOnly: localOnly,
    host: host,
    join: join
  };
})(window);
