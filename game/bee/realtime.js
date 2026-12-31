/* ==========================================================================
   채움 스펠링비 챔피언십 · Spelling Bee 5×5 실시간 전송 모듈 (pluggable transport · 0원)
   --------------------------------------------------------------------------
   · 기본(키 없음) : BroadcastChannel(같은 기기 탭) + PeerJS WebRTC P2P(폰 ↔ 칠판)
       - PeerJS 서버: 0.peerjs.com 기본 시그널링 (로컬 vendor/peerjs.min.js 사용)
       - 방 ID: chaeum-bee-<ROOM>  (호스트 peer id: chaeum-bee-<ROOM>-host)
   · 선택(키 있음) : config.js 의 CHAEUM_GAME.realtime.SUPABASE_URL +
       SUPABASE_ANON_KEY(anon public, 절대 service_role 금지!) 를 넣으면
       자동으로 Supabase Realtime Broadcast 로 전환. UI 변경 0.
   · 메시지 봉투: { _mid, _from:'host'|'client', _to?: 'host'|playerId, ...payload }
       - 중복 제거(_mid) 로 BC + PeerJS 동시 수신도 한 번만 처리.
   ========================================================================== */
(function (global) {
  'use strict';
  var CFG = global.CHAEUM_GAME || {};
  var RTCFG = CFG.realtime || {};

  var scriptUrl = (function () {
    if (document.currentScript && document.currentScript.src) return document.currentScript.src;
    var ss = document.querySelectorAll('script[src*="realtime.js"]');
    if (ss.length) return ss[ss.length - 1].src;
    return location.href;
  })();
  var PEERJS_URL = (function () {
    try { return new URL('vendor/peerjs.min.js', scriptUrl).href; } catch (e) { return 'vendor/peerjs.min.js'; }
  })();

  var ROOM_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  function newRoomCode(n) {
    n = n || 4;
    var out = '';
    try {
      var buf = new Uint32Array(n);
      (global.crypto || global.msCrypto).getRandomValues(buf);
      for (var i = 0; i < n; i++) out += ROOM_CHARS[buf[i] % ROOM_CHARS.length];
    } catch (e) {
      for (var j = 0; j < n; j++) out += ROOM_CHARS[Math.floor(Math.random() * ROOM_CHARS.length)];
    }
    return out;
  }
  function cleanRoom(r) {
    return String(r || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
  }
  function channelName(room) { return 'chaeum-bee-' + room; }
  function hostPeerId(room) { return 'chaeum-bee-' + room + '-host'; }
  function newMid() {
    return Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 9);
  }

  var scriptPromise = null;
  function loadPeerScript() {
    if (global.Peer) return Promise.resolve();
    if (scriptPromise) return scriptPromise;
    scriptPromise = new Promise(function (resolve, reject) {
      try {
        var s = document.createElement('script');
        s.src = PEERJS_URL;
        s.async = true;
        s.onload = function () { resolve(); };
        s.onerror = function () { scriptPromise = null; reject(new Error('peerjs load failed')); };
        (document.head || document.documentElement).appendChild(s);
      } catch (e) { scriptPromise = null; reject(e); }
    });
    return scriptPromise;
  }

  /* ------------------------------------------------------------------------
     create({ role, room, playerId, onMessage, onStatus, onPeerOpen,
              onPeerClose, onPeerDisconnect, onRoomTaken })
     ------------------------------------------------------------------------ */
  function create(opts) {
    opts = opts || {};
    var role = opts.role === 'host' ? 'host' : 'client';
    var room = cleanRoom(opts.room);
    var playerId = opts.playerId || null;
    var onMessage = opts.onMessage || function () { };
    var onStatus = opts.onStatus || function () { };
    var onPeerOpen = opts.onPeerOpen || function () { };
    var onPeerClose = opts.onPeerClose || function () { };
    var onPeerDisconnect = opts.onPeerDisconnect || function () { };
    var onRoomTaken = opts.onRoomTaken || function () { };
    var closed = false;

    /* ---- dedupe ---- */
    var seen = {}, seenOrder = [];
    function dup(m) {
      if (!m || !m._mid) return false;
      if (seen[m._mid]) return true;
      seen[m._mid] = 1; seenOrder.push(m._mid);
      if (seenOrder.length > 600) delete seen[seenOrder.shift()];
      return false;
    }

    /* ---- status ---- */
    var status = { state: 'connecting', transport: '', detail: '', peer: false, direct: 0 };
    function emitStatus() {
      try { onStatus(getStatus()); } catch (e) { }
    }
    function setStatus(patch) {
      var changed = false;
      for (var k in patch) if (status[k] !== patch[k]) changed = true;
      if (!changed) return;
      for (var k2 in patch) status[k2] = patch[k2];
      emitStatus();
    }
    function getStatus() {
      return {
        state: status.state, transport: status.transport,
        detail: status.detail, peer: status.peer, direct: status.direct
      };
    }
    function countDirect() {
      var n = 0;
      if (role === 'host') { for (var id in conns) if (conns[id] && conns[id].open) n++; }
      else if (hostConn && hostConn.open) n = 1;
      return n;
    }
    var peerSlow = false, peerFailed = false, peerReady = false, peerConnected = false;
    var bcOk = false, sbReady = false, hostHeard = false, supabaseTried = false;
    var lastPeerError = '', lastConnError = '';

    function refreshStatus() {
      if (closed) return;
      var direct = countDirect();
      if (sbReady) {
        return setStatus({ state: 'ready', transport: 'supabase', detail: 'Supabase Broadcast', peer: false, direct: direct });
      }
      if (role === 'host') {
        if (peerReady) return setStatus({ state: 'ready', transport: 'peerjs', detail: 'PeerJS P2P', peer: true, direct: direct });
        if (peerSlow || peerFailed) {
          if (bcOk) return setStatus({ state: 'local', transport: 'broadcast', detail: '같은 기기 탭만 연결됨 (인터넷 P2P 연결 실패)', peer: false, direct: direct });
          return setStatus({ state: 'offline', transport: '', detail: '연결 없음', peer: false, direct: direct });
        }
        return setStatus({ state: 'connecting', transport: bcOk ? 'broadcast' : '', detail: '실시간 연결 준비 중...', peer: false, direct: direct });
      } else {
        if (peerConnected) return setStatus({ state: 'ready', transport: 'peerjs', detail: 'PeerJS P2P', peer: true, direct: 1 });
        if (hostHeard) return setStatus({ state: 'ready', transport: 'broadcast', detail: '같은 기기 연결', peer: false, direct: 0 });
        return setStatus({ state: 'connecting', transport: '', detail: '선생님 화면에 연결 중...', peer: false, direct: 0 });
      }
    }

    /* ---- BroadcastChannel (같은 기기 탭, 항상 켜 둠) ---- */
    var bc = null;
    if (typeof global.BroadcastChannel === 'function') {
      try {
        bc = new global.BroadcastChannel(channelName(room));
        bc.onmessage = function (ev) { receive(ev.data, 'broadcast'); };
        bcOk = true;
      } catch (e) { bc = null; bcOk = false; }
    }

    /* ---- Supabase Realtime Broadcast (anon key 있을 때만) ---- */
    var sbChannel = null, sbClient = null;
    function startSupabase() {
      var url = RTCFG.SUPABASE_URL, key = RTCFG.SUPABASE_ANON_KEY;
      if (!url || !key || supabaseTried) return false;
      supabaseTried = true;
      var settled = false;
      var fallback = function () {
        if (settled || closed) return;
        settled = true;
        startPeer();
      };
      import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm').then(function (mod) {
        if (closed) return;
        var createClient = mod.createClient || (mod.default && mod.default.createClient);
        if (!createClient) throw new Error('no createClient');
        sbClient = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
        sbChannel = sbClient.channel(channelName(room), { config: { broadcast: { self: false, ack: false } } });
        sbChannel.on('broadcast', { event: 'msg' }, function (payload) {
          if (payload && payload.payload) receive(payload.payload, 'supabase');
        });
        sbChannel.subscribe(function (st) {
          if (st === 'SUBSCRIBED') {
            settled = true;
            sbReady = true;
            refreshStatus();
          }
        });
      }).catch(function () { fallback(); });
      setTimeout(function () { if (!sbReady) fallback(); }, 6000);
      return true;
    }
    function postSB(m) {
      if (!sbChannel || !sbReady) return;
      try {
        var p = sbChannel.send({ type: 'broadcast', event: 'msg', payload: m });
        if (p && p.catch) p.catch(function () { });
      } catch (e) { }
    }

    /* ---- PeerJS ---- */
    var peer = null, peerTried = false;
    var conns = {};            // host: conn.peer -> conn
    var hostConn = null;       // client: conn to host
    var retryT = null;

    function startPeer() {
      if (peerTried || closed) return;
      peerTried = true;
      loadPeerScript().then(function () {
        if (closed) return;
        var PeerCtor = global.Peer;
        if (!PeerCtor) { peerFailed = true; refreshStatus(); return; }
        if (role === 'host') startHostPeer(PeerCtor);
        else startClientPeer(PeerCtor);
      }).catch(function () { peerFailed = true; refreshStatus(); });
    }

    function peerOpts(extra) {
      var o = { debug: 0 };
      if (RTCFG.ICE_SERVERS && RTCFG.ICE_SERVERS.length) o.config = { iceServers: RTCFG.ICE_SERVERS };
      for (var k in extra) o[k] = extra[k];
      return o;
    }
    function startHostPeer(PeerCtor) {
      try { peer = new PeerCtor(hostPeerId(room), peerOpts()); }
      catch (e) { peerFailed = true; refreshStatus(); return; }
      peer.on('open', function () { peerReady = true; peerFailed = false; refreshStatus(); });
      peer.on('connection', function (conn) {
        conns[conn.peer] = conn;
        conn.on('data', function (data) { receive(data, 'peer', conn); });
        conn.on('close', function () { cleanupConn(conn); });
        conn.on('error', function () { cleanupConn(conn); });
      });
      peer.on('error', function (err) {
        var t = err && err.type;
        lastPeerError = String(t || err);
        if (t === 'unavailable-id') {
          peerReady = false;
          try { peer.destroy(); } catch (e) { }
          peer = null;
          peerTried = true; peerFailed = true;
          refreshStatus();
          try { onRoomTaken(room); } catch (e) { }
        }
      });
      peer.on('disconnected', function () {
        if (closed || !peer || peer.destroyed) return;
        peerReady = false;
        refreshStatus();
        setTimeout(function () {
          if (closed || !peer || peer.destroyed) return;
          try { peer.reconnect(); } catch (e) { }
        }, 1300);
      });
    }
    function cleanupConn(conn) {
      if (!conn) return;
      if (conns[conn.peer] === conn) delete conns[conn.peer];
      var pid = conn.__pid;
      if (pid) { try { onPeerDisconnect(pid); } catch (e) { } }
      refreshStatus();
    }

    function startClientPeer(PeerCtor) {
      try { peer = new PeerCtor(peerOpts()); }
      catch (e) { peerFailed = true; refreshStatus(); return; }
      peer.on('open', function () { peerFailed = false; connectHost(); });
      peer.on('error', function (err) {
        var t = err && err.type;
        lastPeerError = String(t || err);
        if (t === 'peer-unavailable') {
          peerConnected = false; refreshStatus(); scheduleRetry();
        } else if (t === 'network' || t === 'server-error' || t === 'socket-error' || t === 'socket-closed') {
          peerFailed = true; refreshStatus(); scheduleRetry();
        }
      });
      peer.on('disconnected', function () {
        if (closed || !peer || peer.destroyed) return;
        setTimeout(function () {
          if (closed || !peer || peer.destroyed) return;
          try { peer.reconnect(); } catch (e) { }
        }, 1300);
      });
    }
    function connectHost() {
      if (closed || !peer || peer.destroyed || !peer.open) return;
      if (hostConn && hostConn.open) return;
      var c;
      try { c = peer.connect(hostPeerId(room), { reliable: true, serialization: 'json' }); }
      catch (e) { scheduleRetry(); return; }
      hostConn = c;
      c.on('open', function () {
        if (c !== hostConn) return;
        peerConnected = true; refreshStatus();
        try { onPeerOpen(); } catch (e) { }
      });
      c.on('data', function (data) { receive(data, 'peer', c); });
      c.on('close', function () {
        if (c !== hostConn) return;
        peerConnected = false; refreshStatus();
        try { onPeerClose(); } catch (e) { }
        scheduleRetry();
      });
      c.on('error', function (err) {
        lastConnError = String((err && err.type) || err);
        peerConnected = false; refreshStatus();
        scheduleRetry();
      });
    }
    function scheduleRetry() {
      if (closed || role !== 'client') return;
      clearTimeout(retryT);
      retryT = setTimeout(function () {
        if (closed) return;
        if (peer && peer.open) connectHost();
        else if (peer && !peer.destroyed) { try { peer.reconnect(); } catch (e) { } }
      }, 2000);
    }

    /* ---- receive / send ---- */
    function receive(msg, via, conn) {
      if (closed || !msg || typeof msg !== 'object') return;
      if (role === 'host') {
        if (msg._from === 'host') return;
        if (msg._to && msg._to !== 'host') return;
        // hello 뿐 아니라 어떤 메시지든 playerId 가 실려 오면 그 conn 이 누구인지 기억
        // (코드 조회 lookup → hello 순서라서, hello 만 기억하면 lookup_ok 응답(_to)이 폰에 도착하지 않아요!)
        if (via === 'peer' && conn && msg.playerId) conn.__pid = msg.playerId;
      } else {
        if (msg._from !== 'host') return;
        if (msg._to && msg._to !== playerId) return;
        if (!hostHeard) { hostHeard = true; refreshStatus(); }
      }
      if (dup(msg)) return;
      try { onMessage(msg, via); } catch (e) { console.error('[realtime]', e); }
    }
    function postBC(m) {
      if (!bc) return;
      try { bc.postMessage(m); } catch (e) { }
    }
    function send(msg) {
      if (closed) return;
      var m = {}, k;
      for (k in msg) m[k] = msg[k];
      m._mid = newMid();
      m._from = role;
      if (role === 'client') {
        if (playerId) m.playerId = m.playerId || playerId;
        m._to = m._to || 'host';
        postBC(m);
        if (hostConn && hostConn.open) { try { hostConn.send(m); } catch (e) { } }
        postSB(m);
      } else {
        postBC(m);
        var target = m._to || null;
        for (var id in conns) {
          var c = conns[id];
          if (!c || !c.open) continue;
          if (target && c.__pid !== target) continue;
          try { c.send(m); } catch (e) { }
        }
        postSB(m);
      }
    }

    /* ---- start ---- */
    if (RTCFG.SUPABASE_URL && RTCFG.SUPABASE_ANON_KEY) startSupabase();
    else startPeer();

    if (role === 'host') {
      setTimeout(function () {
        if (closed || peerReady || sbReady) return;
        peerSlow = true;
        refreshStatus();
      }, 5000);
    }
    refreshStatus();

    return {
      room: room,
      role: role,
      send: send,
      getStatus: getStatus,
      setPlayerId: function (id) { playerId = id || null; },
      refresh: refreshStatus,
      _debug: function () {
        return {
          peerExists: !!peer, peerOpen: !!(peer && peer.open), peerDestroyed: !!(peer && peer.destroyed),
          hostConnOpen: !!(hostConn && hostConn.open), connCount: Object.keys(conns).length,
          sbReady: sbReady, bcOk: bcOk, peerTried: peerTried, peerFailed: peerFailed,
          lastPeerError: lastPeerError, lastConnError: lastConnError
        };
      },
      close: function () {
        closed = true;
        clearTimeout(retryT);
        try { if (bc) bc.close(); } catch (e) { }
        try { if (peer) peer.destroy(); } catch (e) { }
        try { if (sbClient && sbClient.removeAllChannels) sbClient.removeAllChannels(); } catch (e) { }
      }
    };
  }

  global.ChaeumRealtime = {
    create: create,
    newRoomCode: newRoomCode,
    cleanRoom: cleanRoom,
    channelName: channelName,
    hostPeerId: hostPeerId
  };
})(window);
