/*!
 * 듣고 잡기 (Listen & Tap 스피드 퀴즈) · 로컬 QR 코드 생성기
 * ------------------------------------------------------------
 * - 외부 API / CDN / 라이브러리 0개. 이 파일 하나로 QR Code Model 2 (byte 모드, ECC level M,
 *   버전 1~10 자동 선택)를 직접 인코딩하고 SVG 로 그립니다.
 * - Reed-Solomon(GF(256), 0x11D) 오류정정 + 8가지 마스크 페널티 평가 + 포맷/버전 정보 BCH.
 * - 사용법:
 *     ListenQR.encode('http://.../index.html?room=ABCDE')
 *       → { version, size, mask, modules: [[0|1, ...], ...] }
 *     ListenQR.svg(text, { size: 240, margin: 4, dark: '#2a2344', light: '#ffffff' }) → SVG 문자열
 *     ListenQR.mount(el, text, opts)            → el 안에 SVG 삽입
 *   테스트용 옵션: { mask: 0..7, version: 1..10 } (지정하지 않으면 자동)
 */
(function (global) {
  'use strict';

  /* 버전 1~10 · ECC level M (15,11 등) 표 — 정수 테이블 10개 */
  var TOTAL_CODEWORDS = [26, 44, 70, 100, 134, 172, 196, 242, 292, 346];
  var ECC_PER_BLOCK_M = [10, 16, 26, 18, 24, 16, 18, 22, 22, 26];
  var NUM_BLOCKS_M = [1, 1, 1, 2, 2, 4, 4, 4, 5, 5];
  var ALIGN_CENTERS = [
    [], [6, 18], [6, 22], [6, 26], [6, 30],
    [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]
  ];
  var MAX_VERSION = 10;
  var ECL_M_BITS = 0; // L=1, M=0, Q=3, H=2

  /* ---------------- GF(256) · Reed-Solomon ---------------- */
  var GF_EXP = new Array(512);
  var GF_LOG = new Array(256);
  (function () {
    var x = 1;
    for (var i = 0; i < 255; i++) {
      GF_EXP[i] = x;
      GF_LOG[x] = i;
      x <<= 1;
      if (x & 0x100) x ^= 0x11d;
    }
    for (var j = 255; j < 512; j++) GF_EXP[j] = GF_EXP[j - 255];
  })();

  function gfMul(a, b) {
    if (a === 0 || b === 0) return 0;
    return GF_EXP[GF_LOG[a] + GF_LOG[b]];
  }

  function rsGenerator(degree) {
    var poly = [1];
    for (var i = 0; i < degree; i++) {
      var alpha = GF_EXP[i];
      var next = new Array(poly.length + 1);
      for (var k = 0; k < next.length; k++) next[k] = 0;
      for (var j = 0; j < poly.length; j++) {
        next[j] ^= poly[j];
        next[j + 1] ^= gfMul(poly[j], alpha);
      }
      poly = next;
    }
    return poly; // 길이 degree+1, 최고차항이 [0]
  }

  function rsRemainder(data, generator) {
    var n = generator.length - 1;
    var res = new Array(n);
    for (var i = 0; i < n; i++) res[i] = 0;
    for (var d = 0; d < data.length; d++) {
      var factor = data[d] ^ res[0];
      for (var s = 0; s < n - 1; s++) res[s] = res[s + 1];
      res[n - 1] = 0;
      for (var j = 0; j < n; j++) res[j] ^= gfMul(generator[j + 1], factor);
    }
    return res;
  }

  /* ---------------- 비트 버퍼 ---------------- */
  function BitBuffer() {
    this.bits = [];
  }
  BitBuffer.prototype.append = function (value, len) {
    for (var i = len - 1; i >= 0; i--) this.bits.push((value >>> i) & 1);
  };
  BitBuffer.prototype.byteLength = function () {
    return Math.floor(this.bits.length / 8);
  };

  function utf8Bytes(str) {
    str = String(str == null ? '' : str);
    var out = [];
    for (var i = 0; i < str.length; i++) {
      var c = str.charCodeAt(i);
      if (c < 0x80) out.push(c);
      else if (c < 0x800) {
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

  function dataCapacity(version) {
    return TOTAL_CODEWORDS[version - 1] - ECC_PER_BLOCK_M[version - 1] * NUM_BLOCKS_M[version - 1];
  }

  function pickVersion(byteLen, forcedVersion) {
    if (forcedVersion) {
      var need = 4 + (forcedVersion <= 9 ? 8 : 16) + byteLen * 8;
      if (need > dataCapacity(forcedVersion) * 8) return -1;
      return forcedVersion;
    }
    for (var v = 1; v <= MAX_VERSION; v++) {
      var countBits = v <= 9 ? 8 : 16;
      if (4 + countBits + byteLen * 8 <= dataCapacity(v) * 8) return v;
    }
    return -1;
  }

  /* ---------------- 코드워드 생성 (byte 모드) ---------------- */
  function makeCodewords(bytes, version) {
    var cap = dataCapacity(version);
    var bb = new BitBuffer();
    bb.append(0x4, 4);                                   // byte 모드 지시자 0100
    bb.append(bytes.length, version <= 9 ? 8 : 16);      // 글자 수
    for (var i = 0; i < bytes.length; i++) bb.append(bytes[i], 8);
    var maxBits = cap * 8;
    var term = Math.min(4, maxBits - bb.bits.length);
    bb.append(0, term);
    while (bb.bits.length % 8 !== 0) bb.bits.push(0);
    var data = [];
    for (var b = 0; b < bb.bits.length; b += 8) {
      var v = 0;
      for (var k = 0; k < 8; k++) v = (v << 1) | bb.bits[b + k];
      data.push(v);
    }
    var padBytes = [0xec, 0x11];
    var p = 0;
    while (data.length < cap) data.push(padBytes[p++ % 2]);

    /* 블록 분할 → 오류정정 → 인터리브 */
    var numBlocks = NUM_BLOCKS_M[version - 1];
    var eccLen = ECC_PER_BLOCK_M[version - 1];
    var raw = TOTAL_CODEWORDS[version - 1];
    var numShort = numBlocks - (raw % numBlocks);
    var shortLen = Math.floor(raw / numBlocks);

    var gen = rsGenerator(eccLen);
    var blocks = [];
    var offset = 0;
    for (var bi = 0; bi < numBlocks; bi++) {
      var dataLen = shortLen - eccLen + (bi < numShort ? 0 : 1);
      var chunk = data.slice(offset, offset + dataLen);
      offset += dataLen;
      var ecc = rsRemainder(chunk, gen);
      /* 모든 블록을 shortLen+1 길이로 맞추고 ECC 를 끝쪽에 놓는다 (짧은 블록은 자리 하나를 건너뜀) */
      var block = chunk.slice();
      while (block.length < shortLen + 1) block.push(0);
      for (var e = 0; e < eccLen; e++) block[shortLen + 1 - eccLen + e] = ecc[e];
      blocks.push(block);
    }

    var out = [];
    for (var r = 0; r <= shortLen; r++) {
      for (var bj = 0; bj < numBlocks; bj++) {
        if (r === shortLen - eccLen && bj < numShort) continue; // 짧은 블록의 더미 자리 건너뜀
        out.push(blocks[bj][r]);
      }
    }
    return out;
  }

  /* ---------------- QR 매트릭스 ---------------- */
  function Matrix(size) {
    this.size = size;
    this.modules = [];
    this.isFunc = [];
    for (var y = 0; y < size; y++) {
      var row = new Array(size), f = new Array(size);
      for (var x = 0; x < size; x++) { row[x] = 0; f[x] = 0; }
      this.modules.push(row);
      this.isFunc.push(f);
    }
  }

  function drawFunctionPatterns(m, version) {
    var size = m.size;
    var x, y;
    // 타이밍 패턴
    for (var i = 0; i < size; i++) {
      setFunc(m, 6, i, i % 2 === 0);
      setFunc(m, i, 6, i % 2 === 0);
    }
    // 파인더 + 분리자 (8x8 영역)
    drawFinder(m, 0, 0);
    drawFinder(m, size - 7, 0);
    drawFinder(m, 0, size - 7);
    // 얼라인먼트 패턴
    var centers = ALIGN_CENTERS[version - 1];
    var lastC = centers.length - 1;
    for (var i2 = 0; i2 < centers.length; i2++) {
      for (var j = 0; j < centers.length; j++) {
        var cx = centers[i2], cy = centers[j];
        // 파인더 3모서리와 겹치는 조합만 제외 (타이밍 줄 위의 얼라인먼트는 그려야 함)
        if ((i2 === 0 && j === 0) || (i2 === 0 && j === lastC) || (i2 === lastC && j === 0)) continue;
        for (y = -2; y <= 2; y++) {
          for (x = -2; x <= 2; x++) {
            setFunc(m, cx + x, cy + y, Math.max(Math.abs(x), Math.abs(y)) !== 1);
          }
        }
      }
    }
    // 포맷 정보 자리 예약 (마스크 0으로 먼저 그려 두고, 마스크 확정 후 다시 그림)
    drawFormatBits(m, 0);
    // 버전 정보 (버전 7 이상)
    if (version >= 7) {
      var rem = version;
      for (var k = 0; k < 12; k++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
      var bits = (version << 12) | rem;
      for (var v = 0; v < 18; v++) {
        var bit = (bits >>> v) & 1;
        var a = size - 11 + (v % 3);
        var b = Math.floor(v / 3);
        setFunc(m, a, b, bit);
        setFunc(m, b, a, bit);
      }
    }
  }

  function setFunc(m, x, y, dark) {
    if (x < 0 || y < 0 || x >= m.size || y >= m.size) return;
    m.modules[y][x] = dark ? 1 : 0;
    m.isFunc[y][x] = 1;
  }

  function drawFinder(m, ox, oy) {
    for (var dy = -1; dy <= 7; dy++) {
      for (var dx = -1; dx <= 7; dx++) {
        var x = ox + dx, y = oy + dy;
        if (x < 0 || y < 0 || x >= m.size || y >= m.size) continue;
        var dark = (dx >= 0 && dx <= 6 && dy >= 0 && dy <= 6) &&
          (dx === 0 || dx === 6 || dy === 0 || dy === 6 || (dx >= 2 && dx <= 4 && dy >= 2 && dy <= 4));
        setFunc(m, x, y, dark);
      }
    }
  }

  function drawFormatBits(m, mask) {
    var size = m.size;
    var data = (ECL_M_BITS << 3) | mask;
    var rem = data;
    for (var i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
    var bits = ((data << 10) | rem) ^ 0x5412;
    function bit(n) { return (bits >>> n) & 1; }
    for (var a = 0; a <= 5; a++) setFunc(m, 8, a, bit(a));
    setFunc(m, 8, 7, bit(6));
    setFunc(m, 8, 8, bit(7));
    setFunc(m, 7, 8, bit(8));
    for (var b = 9; b < 15; b++) setFunc(m, 14 - b, 8, bit(b));
    for (var c = 0; c < 8; c++) setFunc(m, size - 1 - c, 8, bit(c));
    for (var d = 8; d < 15; d++) setFunc(m, 8, size - 15 + d, bit(d));
    setFunc(m, 8, size - 8, 1); // 항상 검은 모듈
  }

  function drawCodewords(m, codewords) {
    var size = m.size;
    var totalBits = codewords.length * 8;
    var idx = 0;
    for (var right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5; // 타이밍 열 건너뜀
      for (var vert = 0; vert < size; vert++) {
        for (var j = 0; j < 2; j++) {
          var x = right - j;
          var upward = ((right + 1) & 2) === 0;
          var y = upward ? size - 1 - vert : vert;
          if (!m.isFunc[y][x] && idx < totalBits) {
            m.modules[y][x] = (codewords[idx >>> 3] >>> (7 - (idx & 7))) & 1;
            idx++;
          }
        }
      }
    }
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
      default: return (((x + y) % 2) + ((x * y) % 3)) % 2 === 0;
    }
  }

  function applyMask(m, mask) {
    var size = m.size;
    for (var y = 0; y < size; y++) {
      for (var x = 0; x < size; x++) {
        if (!m.isFunc[y][x] && maskBit(mask, x, y)) m.modules[y][x] ^= 1;
      }
    }
  }

  function penaltyScore(m) {
    var size = m.size;
    var mods = m.modules;
    var score = 0;
    var x, y, runColor, runLen;

    // 규칙 1: 같은 색 5개 이상 연속
    for (y = 0; y < size; y++) {
      runColor = mods[y][0]; runLen = 1;
      for (x = 1; x < size; x++) {
        if (mods[y][x] === runColor) {
          runLen++;
          if (runLen === 5) score += 3; else if (runLen > 5) score += 1;
        } else { runColor = mods[y][x]; runLen = 1; }
      }
    }
    for (x = 0; x < size; x++) {
      runColor = mods[0][x]; runLen = 1;
      for (y = 1; y < size; y++) {
        if (mods[y][x] === runColor) {
          runLen++;
          if (runLen === 5) score += 3; else if (runLen > 5) score += 1;
        } else { runColor = mods[y][x]; runLen = 1; }
      }
    }
    // 규칙 2: 2x2 동색 블록
    for (y = 0; y < size - 1; y++) {
      for (x = 0; x < size - 1; x++) {
        var c = mods[y][x];
        if (c === mods[y][x + 1] && c === mods[y + 1][x] && c === mods[y + 1][x + 1]) score += 3;
      }
    }
    // 규칙 3: 파인더 유사 패턴 (1:1:3:1:1 + 밝은 4칸)
    var P1 = [1, 0, 1, 1, 1, 0, 1, 0, 0, 0, 0];
    var P2 = [0, 0, 0, 0, 1, 0, 1, 1, 1, 0, 1];
    function matchLine(get, len) {
      for (var s = 0; s <= len - 11; s++) {
        var ok1 = true, ok2 = true;
        for (var k = 0; k < 11; k++) {
          var v = get(s + k);
          if (v !== P1[k]) ok1 = false;
          if (v !== P2[k]) ok2 = false;
        }
        if (ok1) score += 40;
        if (ok2) score += 40;
      }
    }
    for (y = 0; y < size; y++) {
      (function (row) { matchLine(function (i) { return mods[row][i]; }, size); })(y);
    }
    for (x = 0; x < size; x++) {
      (function (col) { matchLine(function (i) { return mods[i][col]; }, size); })(x);
    }
    // 규칙 4: 검은 모듈 비율 편차
    var dark = 0;
    for (y = 0; y < size; y++) for (x = 0; x < size; x++) dark += mods[y][x];
    var total = size * size;
    var k2 = Math.floor(Math.abs(dark * 100 / total - 50) / 5);
    score += k2 * 10;
    return score;
  }

  function encode(text, opts) {
    opts = opts || {};
    var bytes = utf8Bytes(text);
    var version = pickVersion(bytes.length, opts.version);
    if (version < 0) return null; // 이 글자 수는 버전 10(ECC M)으로 담을 수 없음
    var codewords = makeCodewords(bytes, version);
    var size = version * 4 + 17;

    var base = new Matrix(size);
    drawFunctionPatterns(base, version);
    drawCodewords(base, codewords);

    var masks = [];
    if (opts.mask != null) masks = [opts.mask];
    else for (var mk = 0; mk < 8; mk++) masks.push(mk);

    var best = null, bestScore = Infinity, bestMask = 0;
    for (var i = 0; i < masks.length; i++) {
      var trial = new Matrix(size);
      for (var yy = 0; yy < size; yy++) {
        for (var xx = 0; xx < size; xx++) {
          trial.modules[yy][xx] = base.modules[yy][xx];
          trial.isFunc[yy][xx] = base.isFunc[yy][xx];
        }
      }
      applyMask(trial, masks[i]);
      drawFormatBits(trial, masks[i]);
      var sc = penaltyScore(trial);
      if (sc < bestScore) { bestScore = sc; best = trial; bestMask = masks[i]; }
    }
    return {
      version: version,
      size: size,
      mask: bestMask,
      modules: best.modules.map(function (row) { return row.slice(); })
    };
  }

  function svg(text, opts) {
    opts = opts || {};
    var qr = encode(text, opts);
    if (!qr) return '';
    var margin = opts.margin == null ? 4 : opts.margin;
    var px = opts.size || 220;
    var dim = qr.size + margin * 2;
    var dark = opts.dark || '#2a2344';
    var light = opts.light || '#ffffff';
    var d = [];
    for (var y = 0; y < qr.size; y++) {
      for (var x = 0; x < qr.size; x++) {
        if (qr.modules[y][x]) d.push('M' + (x + margin) + ' ' + (y + margin) + 'h1v1h-1z');
      }
    }
    return '<svg class="qr-svg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + dim + ' ' + dim + '"' +
      ' width="' + px + '" height="' + px + '" role="img" aria-label="QR 코드" shape-rendering="crispEdges">' +
      '<rect width="' + dim + '" height="' + dim + '" fill="' + light + '"/>' +
      '<path d="' + d.join('') + '" fill="' + dark + '"/></svg>';
  }

  function mount(el, text, opts) {
    if (!el) return null;
    var out = svg(text, opts);
    el.innerHTML = out;
    return out ? encode(text, opts) : null;
  }

  global.ListenQR = {
    encode: encode,
    svg: svg,
    mount: mount,
    MAX_VERSION: MAX_VERSION,
    _debug: { makeCodewords: makeCodewords, utf8Bytes: utf8Bytes, rsGenerator: rsGenerator, rsRemainder: rsRemainder }
  };
})(typeof window !== 'undefined' ? window : this);
