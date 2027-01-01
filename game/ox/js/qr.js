/*!
 * O/X 퀴즈 서바이벌 · 순수 로컬 QR 코드 생성기 (외부 API 없음 · 무료)
 * ------------------------------------------------------------
 * - 외부 QR 서비스 / 라이브러리 / 네트워크 요청 0건. 이 파일 하나로 QR 코드를 직접 인코딩합니다.
 * - 지원: Byte 모드, 오류정정 레벨 M, 버전 1~10 (약 213바이트까지).
 *     예) http://192.168.0.10:8080/index.html?room=ABCDE  (48자)
 * - 사용법:
 *     OXQr.toSvg('http://.../index.html?room=ABCDE', { size: 220, margin: 4, dark: '#3d2f38', light: '#ffffff' });
 *     OXQr.drawCanvas(canvasEl, 'http://...', { margin: 4, dark: '#3d2f38', light: '#ffffff' });
 *     OXQr.matrix('text')  → { size: N, version: V, modules: 2차원 0/1 배열 }
 * - 코드 구성은 ISO/IEC 18004 표준(Byte 모드 · Reed-Solomon GF(256) · 마스크 8종 패널티 평가)을
 *   그대로 구현했습니다.
 */
(function (global) {
  'use strict';

  /* 버전별(레벨 M) 오류정정 블록 표: ec = 블록당 EC 코드워드 수, blocks = [블록 수, 블록당 데이터 코드워드] */
  var ECC_M = {
    1:  { ec: 10, blocks: [[1, 16]], align: [] },
    2:  { ec: 16, blocks: [[1, 28]], align: [6, 18] },
    3:  { ec: 26, blocks: [[1, 44]], align: [6, 22] },
    4:  { ec: 18, blocks: [[2, 32]], align: [6, 26] },
    5:  { ec: 24, blocks: [[2, 43]], align: [6, 30] },
    6:  { ec: 16, blocks: [[4, 27]], align: [6, 34] },
    7:  { ec: 18, blocks: [[4, 31]], align: [6, 22, 38] },
    8:  { ec: 22, blocks: [[2, 38], [2, 39]], align: [6, 24, 42] },
    9:  { ec: 22, blocks: [[3, 36], [2, 37]], align: [6, 26, 46] },
    10: { ec: 26, blocks: [[4, 43], [1, 44]], align: [6, 28, 50] }
  };
  var MAX_VERSION = 10;

  /* ---------------- GF(256) · Reed-Solomon ---------------- */
  var EXP = new Array(512), LOG = new Array(256);
  (function () {
    var x = 1;
    for (var i = 0; i < 255; i++) {
      EXP[i] = x;
      LOG[x] = i;
      x <<= 1;
      if (x & 0x100) x ^= 0x11d;
    }
    for (var j = 255; j < 512; j++) EXP[j] = EXP[j - 255];
  })();

  function gmul(a, b) {
    if (a === 0 || b === 0) return 0;
    return EXP[LOG[a] + LOG[b]];
  }

  function rsGenerator(degree) {
    var gen = [1];
    for (var i = 0; i < degree; i++) {
      var next = [];
      for (var k = 0; k <= gen.length; k++) next.push(0);
      for (var j = 0; j < gen.length; j++) {
        next[j] ^= gmul(gen[j], EXP[i]);
        next[j + 1] ^= gen[j];
      }
      gen = next;
    }
    return gen;
  }

  function rsRemainder(data, gen) {
    var degree = gen.length - 1;
    var rem = [];
    for (var i = 0; i < degree; i++) rem.push(0);
    for (var n = 0; n < data.length; n++) {
      var factor = data[n] ^ rem[0];
      rem.shift();
      rem.push(0);
      /* gen 은 상수항부터 오름차순 → remainder 의 최고차항 자리에는 gen[degree-1] 부터 곱한다 */
      for (var j = 0; j < degree; j++) rem[j] ^= gmul(gen[degree - 1 - j], factor);
    }
    return rem;
  }

  /* ---------------- 데이터 인코딩 ---------------- */
  function utf8Bytes(str) {
    var out = [];
    for (var i = 0; i < str.length; i++) {
      var c = str.charCodeAt(i);
      if (c < 0x80) {
        out.push(c);
      } else if (c < 0x800) {
        out.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
      } else if (c >= 0xd800 && c <= 0xdbff && i + 1 < str.length) {
        var c2 = str.charCodeAt(++i);
        var cp = 0x10000 + ((c - 0xd800) << 10) + (c2 - 0xdc00);
        out.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3f), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
      } else {
        out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
      }
    }
    return out;
  }

  function dataCodewordsOf(ver) {
    var t = ECC_M[ver], n = 0;
    for (var i = 0; i < t.blocks.length; i++) n += t.blocks[i][0] * t.blocks[i][1];
    return n;
  }

  function chooseVersion(byteLen) {
    for (var v = 1; v <= MAX_VERSION; v++) {
      var countBits = v <= 9 ? 8 : 16;
      var needed = 4 + countBits + byteLen * 8;
      if (needed <= dataCodewordsOf(v) * 8) return v;
    }
    return 0;
  }

  function pushBits(bits, value, len) {
    for (var i = len - 1; i >= 0; i--) bits.push((value >>> i) & 1);
  }

  function buildCodewords(text) {
    var bytes = utf8Bytes(String(text));
    var ver = chooseVersion(bytes.length);
    if (!ver) throw new Error('QR 텍스트가 너무 깁니다 (최대 213바이트)');
    var cap = dataCodewordsOf(ver);
    var bits = [];
    pushBits(bits, 4, 4);                                  // Byte 모드 0100
    pushBits(bits, bytes.length, ver <= 9 ? 8 : 16);
    for (var i = 0; i < bytes.length; i++) pushBits(bits, bytes[i], 8);
    var capBits = cap * 8;
    var term = Math.min(4, capBits - bits.length);
    pushBits(bits, 0, term);
    while (bits.length % 8 !== 0) bits.push(0);
    var data = [];
    for (var b = 0; b < bits.length; b += 8) {
      var v = 0;
      for (var k = 0; k < 8; k++) v = (v << 1) | bits[b + k];
      data.push(v);
    }
    var padToggle = true;
    while (data.length < cap) {
      data.push(padToggle ? 0xec : 0x11);
      padToggle = !padToggle;
    }

    /* 블록 분할 */
    var spec = ECC_M[ver];
    var blocks = [], pos = 0;
    for (var g = 0; g < spec.blocks.length; g++) {
      var num = spec.blocks[g][0], len = spec.blocks[g][1];
      for (var n = 0; n < num; n++) {
        blocks.push(data.slice(pos, pos + len));
        pos += len;
      }
    }
    var gen = rsGenerator(spec.ec);
    var eccs = blocks.map(function (blk) { return rsRemainder(blk, gen); });

    /* 인터리브 */
    var out = [];
    var maxData = 0;
    blocks.forEach(function (blk) { if (blk.length > maxData) maxData = blk.length; });
    for (var c = 0; c < maxData; c++) {
      for (var bi = 0; bi < blocks.length; bi++) {
        if (c < blocks[bi].length) out.push(blocks[bi][c]);
      }
    }
    var maxEcc = eccs.length ? eccs[0].length : 0;
    for (var e = 0; e < maxEcc; e++) {
      for (var bj = 0; bj < eccs.length; bj++) out.push(eccs[bj][e]);
    }
    return { version: ver, codewords: out };
  }

  /* ---------------- 매트릭스 구성 ---------------- */
  function makeMatrix(version, codewords) {
    var size = 17 + version * 4;
    var modules = [], isFn = [];
    for (var y = 0; y < size; y++) {
      modules.push(new Array(size).fill(0));
      isFn.push(new Array(size).fill(false));
    }
    function setFn(x, yy, dark) {
      if (x < 0 || yy < 0 || x >= size || yy >= size) return;
      modules[yy][x] = dark ? 1 : 0;
      isFn[yy][x] = true;
    }

    /* 파인더 패턴 + 구분자 */
    var centers = [[3, 3], [size - 4, 3], [3, size - 4]];
    for (var ci = 0; ci < centers.length; ci++) {
      var cx = centers[ci][0], cy = centers[ci][1];
      for (var dy = -4; dy <= 4; dy++) {
        for (var dx = -4; dx <= 4; dx++) {
          var dist = Math.max(Math.abs(dx), Math.abs(dy));
          var dark = dist <= 3 && dist !== 2;
          setFn(cx + dx, cy + dy, dark);
        }
      }
    }

    /* 타이밍 패턴 */
    for (var i = 0; i < size; i++) {
      if (!isFn[6][i]) setFn(i, 6, i % 2 === 0);
      if (!isFn[i][6]) setFn(6, i, i % 2 === 0);
    }

    /* 정렬 패턴 */
    var align = ECC_M[version].align;
    var lastA = align.length - 1;
    for (var ai = 0; ai < align.length; ai++) {
      for (var aj = 0; aj < align.length; aj++) {
        var ax = align[ai], ay = align[aj];
        /* 파인더 3모서리와 겹치는 조합만 제외 (타이밍 줄 위의 정렬 패턴은 그려야 함 — 예전엔 isFn 검사로 v7~10이 깨졌음) */
        if ((ai === 0 && aj === 0) || (ai === 0 && aj === lastA) || (ai === lastA && aj === 0)) continue;
        for (var oy = -2; oy <= 2; oy++) {
          for (var ox = -2; ox <= 2; ox++) {
            var d2 = Math.max(Math.abs(ox), Math.abs(oy));
            setFn(ax + ox, ay + oy, d2 !== 1);
          }
        }
      }
    }

    /* 포맷 정보 자리 예약 */
    for (var f = 0; f <= 8; f++) {
      if (f !== 6) {
        setFn(8, f, false);
        setFn(f, 8, false);
      }
    }
    for (var g = 0; g < 8; g++) setFn(size - 1 - g, 8, false);
    for (var h = 0; h < 7; h++) setFn(8, size - 7 + h, false);
    setFn(8, size - 8, true);   // 다크 모듈

    /* 버전 정보 자리 예약 (버전 7 이상) */
    if (version >= 7) {
      for (var vi = 0; vi < 18; vi++) {
        var a = size - 11 + (vi % 3);
        var b = Math.floor(vi / 3);
        setFn(a, b, false);
        setFn(b, a, false);
      }
    }

    /* 데이터 비트 배치 (지그재그) */
    var bitIdx = 0;
    var totalBits = codewords.length * 8;
    for (var right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (var vert = 0; vert < size; vert++) {
        for (var j = 0; j < 2; j++) {
          var x = right - j;
          var upward = ((right + 1) & 2) === 0;
          var row = upward ? size - 1 - vert : vert;
          if (!isFn[row][x]) {
            var bit = 0;
            if (bitIdx < totalBits) {
              bit = (codewords[bitIdx >>> 3] >>> (7 - (bitIdx & 7))) & 1;
              bitIdx++;
            }
            modules[row][x] = bit;
          }
        }
      }
    }
    return { size: size, modules: modules, isFn: isFn };
  }

  function maskBit(mask, x, y) {
    switch (mask) {
      case 0: return (x + y) % 2 === 0;
      case 1: return y % 2 === 0;
      case 2: return x % 3 === 0;
      case 3: return (x + y) % 3 === 0;
      case 4: return (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0;
      case 5: return ((x * y) % 2) + ((x * y) % 3) === 0;
      case 6: return (((x * y) % 2) + ((x * y) % 3)) % 2 === 0;
      case 7: return (((x + y) % 2) + ((x * y) % 3)) % 2 === 0;
    }
    return false;
  }

  /* 레벨 M 의 EC 레벨 비트 = 00 */
  function formatBits(mask) {
    var data = (0 << 3) | mask;    // M=00
    var rem = data;
    for (var i = 0; i < 10; i++) {
      rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
    }
    return ((data << 10) | rem) ^ 0x5412;
  }

  function versionBits(ver) {
    var rem = ver;
    for (var i = 0; i < 12; i++) {
      rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
    }
    return (ver << 12) | rem;
  }

  function applyFormatAndVersion(base, mask, version) {
    var size = base.size;
    var m = base.modules.map(function (row) { return row.slice(); });
    function set(x, y, bit) {
      if (x < 0 || y < 0 || x >= size || y >= size) return;
      m[y][x] = bit ? 1 : 0;
    }
    var bits = formatBits(mask);
    for (var i = 0; i <= 5; i++) set(8, i, (bits >>> i) & 1);
    set(8, 7, (bits >>> 6) & 1);
    set(8, 8, (bits >>> 7) & 1);
    set(7, 8, (bits >>> 8) & 1);
    for (var j = 9; j < 15; j++) set(14 - j, 8, (bits >>> j) & 1);
    for (var k = 0; k < 8; k++) set(size - 1 - k, 8, (bits >>> k) & 1);
    for (var l = 8; l < 15; l++) set(8, size - 15 + l, (bits >>> l) & 1);
    set(8, size - 8, 1);

    if (version >= 7) {
      var vb = versionBits(version);
      for (var v = 0; v < 18; v++) {
        var bit = (vb >>> v) & 1;
        var a = size - 11 + (v % 3);
        var b = Math.floor(v / 3);
        set(a, b, bit);
        set(b, a, bit);
      }
    }
    return m;
  }

  function penalty(modules) {
    var size = modules.length;
    var score = 0;
    var x, y, run, color;

    /* 1) 같은 색 5칸 이상 연속 */
    for (y = 0; y < size; y++) {
      run = 1;
      for (x = 1; x < size; x++) {
        if (modules[y][x] === modules[y][x - 1]) {
          run++;
          if (run === 5) score += 3;
          else if (run > 5) score += 1;
        } else run = 1;
      }
    }
    for (x = 0; x < size; x++) {
      run = 1;
      for (y = 1; y < size; y++) {
        if (modules[y][x] === modules[y - 1][x]) {
          run++;
          if (run === 5) score += 3;
          else if (run > 5) score += 1;
        } else run = 1;
      }
    }

    /* 2) 2x2 같은 색 블록 */
    for (y = 0; y < size - 1; y++) {
      for (x = 0; x < size - 1; x++) {
        color = modules[y][x];
        if (color === modules[y][x + 1] && color === modules[y + 1][x] && color === modules[y + 1][x + 1]) score += 3;
      }
    }

    /* 3) 파인더 유사 패턴 */
    var p1 = [1, 0, 1, 1, 1, 0, 1, 0, 0, 0, 0];
    var p2 = [0, 0, 0, 0, 1, 0, 1, 1, 1, 0, 1];
    function matchAt(get, start) {
      var ok1 = true, ok2 = true;
      for (var i = 0; i < 11; i++) {
        var v = get(start + i);
        if (v !== p1[i]) ok1 = false;
        if (v !== p2[i]) ok2 = false;
      }
      return (ok1 ? 1 : 0) + (ok2 ? 1 : 0);
    }
    for (y = 0; y < size; y++) {
      for (x = 0; x <= size - 11; x++) {
        score += 40 * matchAt(function (i) { return modules[y][i]; }, x);
      }
    }
    for (x = 0; x < size; x++) {
      for (y = 0; y <= size - 11; y++) {
        score += 40 * matchAt(function (i) { return modules[i][x]; }, y);
      }
    }

    /* 4) 검은칸 비율 */
    var dark = 0;
    for (y = 0; y < size; y++) for (x = 0; x < size; x++) if (modules[y][x]) dark++;
    var total = size * size;
    score += Math.floor(Math.abs(dark * 20 - total * 10) / total) * 10;
    return score;
  }

  function encode(text, forceMask) {
    var built = buildCodewords(text);
    var base = makeMatrix(built.version, built.codewords);
    var best = null, bestScore = Infinity, bestMask = 0;
    for (var mask = 0; mask < 8; mask++) {
      if (forceMask != null && mask !== forceMask) continue;
      var m = base.modules.map(function (row) { return row.slice(); });
      for (var y = 0; y < base.size; y++) {
        for (var x = 0; x < base.size; x++) {
          if (!base.isFn[y][x] && maskBit(mask, x, y)) m[y][x] ^= 1;
        }
      }
      var withFmt = applyFormatAndVersion({ size: base.size, modules: m }, mask, built.version);
      var sc = penalty(withFmt);
      if (sc < bestScore) { bestScore = sc; best = withFmt; bestMask = mask; }
    }
    return { size: base.size, version: built.version, mask: bestMask, modules: best, penalty: bestScore };
  }

  /* ---------------- 렌더링 ---------------- */
  function toSvg(text, opts) {
    opts = opts || {};
    var qr = encode(text);
    var margin = opts.margin == null ? 4 : opts.margin;
    var px = opts.size || 220;
    var dark = opts.dark || '#3d2f38';
    var light = opts.light || '#ffffff';
    var n = qr.size + margin * 2;
    var d = '';
    for (var y = 0; y < qr.size; y++) {
      for (var x = 0; x < qr.size; x++) {
        if (qr.modules[y][x]) d += 'M' + (x + margin) + ' ' + (y + margin) + 'h1v1h-1z';
      }
    }
    return '<svg xmlns="http://www.w3.org/2000/svg" class="qr-svg" width="' + px + '" height="' + px + '" viewBox="0 0 ' + n + ' ' + n +
      '" shape-rendering="crispEdges" role="img" aria-label="QR 코드">' +
      '<rect width="' + n + '" height="' + n + '" fill="' + light + '"/>' +
      '<path d="' + d + '" fill="' + dark + '"/></svg>';
  }

  function drawCanvas(canvas, text, opts) {
    opts = opts || {};
    var qr = encode(text);
    var margin = opts.margin == null ? 4 : opts.margin;
    var n = qr.size + margin * 2;
    var scale = Math.max(1, Math.floor((opts.px || 240) / n));
    canvas.width = n * scale;
    canvas.height = n * scale;
    var ctx = canvas.getContext('2d');
    ctx.fillStyle = opts.light || '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = opts.dark || '#3d2f38';
    for (var y = 0; y < qr.size; y++) {
      for (var x = 0; x < qr.size; x++) {
        if (qr.modules[y][x]) ctx.fillRect((x + margin) * scale, (y + margin) * scale, scale, scale);
      }
    }
    return qr;
  }

  global.OXQr = { encode: encode, toSvg: toSvg, drawCanvas: drawCanvas };
})(window);
