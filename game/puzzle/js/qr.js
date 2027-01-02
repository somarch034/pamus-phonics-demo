/*!
 * 단어 퍼즐 조립 · 로컬 QR 코드 생성기 (외부 API 0회 · 네트워크 0회)
 * ------------------------------------------------------------
 * - 외부 서비스(Google Chart, qrserver 등)를 부르지 않고 브라우저 안에서
 *   QR Code Model 2 (바이트 모드, 오류정정 M, 버전 1~10) 를 직접 계산합니다.
 * - 사용법:
 *     ChaeumQR.encode('https://...')           → { version, size, modules: [[true/false]] }
 *     ChaeumQR.toSvg('https://...', {size:220}) → '<svg ...>'
 *     ChaeumQR.drawToCanvas(canvas, text, {size:220})
 */
(function (global) {
  'use strict';

  /* ---------- 고정 표 (버전 1~10 · 오류정정 M) ---------- */
  var ECC_M = [-1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26];        // 블록당 EC 코드워드 수
  var BLOCKS_M = [-1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5];               // 블록 수
  var ALIGN = [
    null,
    [],
    [6, 18], [6, 22], [6, 26], [6, 30], [6, 34],
    [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]
  ];
  var MAX_VERSION = 10;
  var FORMAT_BITS_M = 0x00;   // 오류정정 등급 M = 00

  function getBit(x, i) { return ((x >>> i) & 1) !== 0; }

  function getNumRawDataModules(ver) {
    var result = (16 * ver + 128) * ver + 64;
    if (ver >= 2) {
      var numAlign = Math.floor(ver / 7) + 2;
      result -= (25 * numAlign - 10) * numAlign - 55;
      if (ver >= 7) result -= 36;
    }
    return result;
  }
  function getNumDataCodewords(ver) {
    return Math.floor(getNumRawDataModules(ver) / 8) - ECC_M[ver] * BLOCKS_M[ver];
  }

  /* ---------- 바이트 모드 데이터 인코딩 ---------- */
  function utf8Bytes(str) {
    var out = [];
    for (var i = 0; i < str.length; i++) {
      var c = str.charCodeAt(i);
      if (c < 0x80) out.push(c);
      else if (c < 0x800) { out.push(0xC0 | (c >> 6), 0x80 | (c & 63)); }
      else if (c >= 0xD800 && c <= 0xDBFF && i + 1 < str.length) {
        var c2 = str.charCodeAt(++i);
        var cp = 0x10000 + ((c - 0xD800) << 10) + (c2 - 0xDC00);
        out.push(0xF0 | (cp >> 18), 0x80 | ((cp >> 12) & 63), 0x80 | ((cp >> 6) & 63), 0x80 | (cp & 63));
      } else { out.push(0xE0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63)); }
    }
    return out;
  }

  function addEccAndInterleave(data, ver) {
    var numBlocks = BLOCKS_M[ver];
    var blockEccLen = ECC_M[ver];
    var rawCodewords = Math.floor(getNumRawDataModules(ver) / 8);
    var dataLen = rawCodewords - blockEccLen * numBlocks;
    var numShortBlocks = numBlocks - (dataLen % numBlocks);
    var shortDataLen = Math.floor(dataLen / numBlocks);

    var divisor = rsDivisor(blockEccLen);
    var blocks = [];
    var k = 0;
    for (var i = 0; i < numBlocks; i++) {
      var datLen = shortDataLen + (i < numShortBlocks ? 0 : 1);
      var dat = data.slice(k, k + datLen);
      k += datLen;
      var ecc = rsRemainder(dat, divisor);
      var blk = dat.slice();
      if (i < numShortBlocks) blk.push(0);
      for (var e = 0; e < ecc.length; e++) blk.push(ecc[e]);
      blocks.push(blk);
    }
    var out = [];
    for (var c = 0; c < blocks[0].length; c++) {
      for (var j = 0; j < numBlocks; j++) {
        if (c !== shortDataLen || j >= numShortBlocks) out.push(blocks[j][c]);
      }
    }
    return out;
  }

  function rsMultiply(x, y) {
    var z = 0;
    for (var i = 7; i >= 0; i--) {
      z = (z << 1) ^ ((z >>> 7) * 0x11D);
      z ^= ((y >>> i) & 1) * x;
    }
    return z & 0xFF;
  }
  function rsDivisor(degree) {
    var result = [];
    for (var i = 0; i < degree - 1; i++) result.push(0);
    result.push(1);
    var root = 1;
    for (var d = 0; d < degree; d++) {
      for (var j = 0; j < degree; j++) {
        result[j] = rsMultiply(result[j], root);
        if (j + 1 < degree) result[j] ^= result[j + 1];
      }
      root = rsMultiply(root, 0x02);
    }
    return result;
  }
  function rsRemainder(data, divisor) {
    var result = [];
    for (var i = 0; i < divisor.length; i++) result.push(0);
    for (var d = 0; d < data.length; d++) {
      var factor = data[d] ^ result[0];
      result.shift();
      result.push(0);
      for (var j = 0; j < divisor.length; j++) result[j] ^= rsMultiply(divisor[j], factor);
    }
    return result;
  }

  /* ---------- 행렬 구성 ---------- */
  function encode(text) {
    var bytes = utf8Bytes(String(text == null ? '' : text));

    // 버전 선택 (바이트 모드 · 오류정정 M)
    var ver = 1;
    for (; ver <= MAX_VERSION; ver++) {
      var ccBits = ver <= 9 ? 8 : 16;
      var capacityBytes = getNumDataCodewords(ver) - Math.ceil((4 + ccBits) / 8);
      if (bytes.length <= capacityBytes) break;
    }
    if (ver > MAX_VERSION) throw new Error('QR 데이터가 너무 깁니다 (최대 ' + (getNumDataCodewords(MAX_VERSION) - 3) + '바이트)');

    // 비트 스트림
    var bits = [];
    function appendBits(val, len) { for (var i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1); }
    appendBits(4, 4);
    appendBits(bytes.length, ver <= 9 ? 8 : 16);
    for (var i = 0; i < bytes.length; i++) appendBits(bytes[i], 8);
    var dataCapacityBits = getNumDataCodewords(ver) * 8;
    appendBits(0, Math.min(4, dataCapacityBits - bits.length));
    while (bits.length % 8 !== 0) bits.push(0);
    for (var pad = 0xEC; bits.length < dataCapacityBits; pad ^= 0xEC ^ 0x11) appendBits(pad, 8);
    var data = [];
    for (var b = 0; b < bits.length; b += 8) {
      var v = 0;
      for (var k = 0; k < 8; k++) v = (v << 1) | bits[b + k];
      data.push(v);
    }

    var allCodewords = addEccAndInterleave(data, ver);
    var totalBits = getNumRawDataModules(ver);
    var size = ver * 4 + 17;
    var modules = [], isFn = [];
    for (var y = 0; y < size; y++) {
      modules.push(new Array(size));
      isFn.push(new Array(size));
      for (var x = 0; x < size; x++) { modules[y][x] = false; isFn[y][x] = false; }
    }

    function setFn(x, y, dark) {
      if (x < 0 || y < 0 || x >= size || y >= size) return;
      modules[y][x] = !!dark; isFn[y][x] = true;
    }

    function drawFinder(cx, cy) {
      for (var dy = -4; dy <= 4; dy++) for (var dx = -4; dx <= 4; dx++) {
        var dist = Math.max(Math.abs(dx), Math.abs(dy));
        setFn(cx + dx, cy + dy, dist !== 2 && dist !== 4);
      }
    }
    function drawAlignment(cx, cy) {
      for (var dy = -2; dy <= 2; dy++) for (var dx = -2; dx <= 2; dx++) {
        setFn(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
      }
    }
    function drawFormat(mask) {
      var dataBits = (FORMAT_BITS_M << 3) | mask;
      var rem = dataBits;
      for (var r = 0; r < 10; r++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
      var fb = ((dataBits << 10) | rem) ^ 0x5412;
      for (var i1 = 0; i1 <= 5; i1++) setFn(8, i1, getBit(fb, i1));
      setFn(8, 7, getBit(fb, 6));
      setFn(8, 8, getBit(fb, 7));
      setFn(7, 8, getBit(fb, 8));
      for (var i2 = 9; i2 < 15; i2++) setFn(14 - i2, 8, getBit(fb, i2));
      for (var i3 = 0; i3 < 8; i3++) setFn(size - 1 - i3, 8, getBit(fb, i3));
      for (var i4 = 8; i4 < 15; i4++) setFn(8, size - 15 + i4, getBit(fb, i4));
      setFn(8, size - 8, true);
    }
    function drawVersion() {
      if (ver < 7) return;
      var rem = ver;
      for (var r = 0; r < 12; r++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1F25);
      var vb = (ver << 12) | rem;
      for (var i = 0; i < 18; i++) {
        var bit = getBit(vb, i);
        var a = size - 11 + (i % 3), b = Math.floor(i / 3);
        setFn(a, b, bit);
        setFn(b, a, bit);
      }
    }

    // 기능 패턴
    for (var t = 0; t < size; t++) { setFn(6, t, t % 2 === 0); setFn(t, 6, t % 2 === 0); }
    drawFinder(3, 3); drawFinder(size - 4, 3); drawFinder(3, size - 4);
    var pos = ALIGN[ver];
    for (var ai = 0; ai < pos.length; ai++) for (var aj = 0; aj < pos.length; aj++) {
      if ((ai === 0 && aj === 0) || (ai === 0 && aj === pos.length - 1) || (ai === pos.length - 1 && aj === 0)) continue;
      drawAlignment(pos[ai], pos[aj]);
    }
    drawFormat(0);
    drawVersion();

    // 데이터 배치 (지그재그)
    var bitIdx = 0;
    for (var right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (var vert = 0; vert < size; vert++) {
        for (var j = 0; j < 2; j++) {
          var xx = right - j;
          var upward = ((right + 1) & 2) === 0;
          var yy = upward ? size - 1 - vert : vert;
          if (!isFn[yy][xx] && bitIdx < totalBits) {
            modules[yy][xx] = getBit(allCodewords[bitIdx >>> 3], 7 - (bitIdx & 7));
            bitIdx++;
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
        case 5: return (x * y) % 2 + (x * y) % 3 === 0;
        case 6: return ((x * y) % 2 + (x * y) % 3) % 2 === 0;
        default: return ((x + y) % 2 + (x * y) % 3) % 2 === 0;
      }
    }
    function applyMask(mask) {
      for (var y2 = 0; y2 < size; y2++) for (var x2 = 0; x2 < size; x2++) {
        if (!isFn[y2][x2] && maskBit(mask, x2, y2)) modules[y2][x2] = !modules[y2][x2];
      }
    }
    function penalty() {
      var score = 0, x3, y3;
      // 규칙 1: 같은 색 연속 5개 이상
      for (y3 = 0; y3 < size; y3++) {
        var runColor = false, runLen = 0;
        for (x3 = 0; x3 < size; x3++) {
          if (modules[y3][x3] === runColor) { runLen++; if (runLen === 5) score += 3; else if (runLen > 5) score += 1; }
          else { runColor = modules[y3][x3]; runLen = 1; }
        }
      }
      for (x3 = 0; x3 < size; x3++) {
        var rc = false, rl = 0;
        for (y3 = 0; y3 < size; y3++) {
          if (modules[y3][x3] === rc) { rl++; if (rl === 5) score += 3; else if (rl > 5) score += 1; }
          else { rc = modules[y3][x3]; rl = 1; }
        }
      }
      // 규칙 2: 2x2 같은 색 블록
      for (y3 = 0; y3 < size - 1; y3++) for (x3 = 0; x3 < size - 1; x3++) {
        var c = modules[y3][x3];
        if (c === modules[y3][x3 + 1] && c === modules[y3 + 1][x3] && c === modules[y3 + 1][x3 + 1]) score += 3;
      }
      // 규칙 3: 1:1:3:1:1 패턴 (양방향)
      var pat1 = [true, false, true, true, true, false, true, false, false, false, false];
      var pat2 = [false, false, false, false, true, false, true, true, true, false, true];
      function matchAt(arr, i, pat) {
        for (var k = 0; k < 11; k++) if (arr[i + k] !== pat[k]) return false;
        return true;
      }
      for (y3 = 0; y3 < size; y3++) {
        var row = modules[y3];
        for (x3 = 0; x3 <= size - 11; x3++) {
          if (matchAt(row, x3, pat1) || matchAt(row, x3, pat2)) score += 40;
        }
      }
      for (x3 = 0; x3 < size; x3++) {
        var col = [];
        for (y3 = 0; y3 < size; y3++) col.push(modules[y3][x3]);
        for (y3 = 0; y3 <= size - 11; y3++) {
          if (matchAt(col, y3, pat1) || matchAt(col, y3, pat2)) score += 40;
        }
      }
      // 규칙 4: 어두운 모듈 비율
      var dark = 0;
      for (y3 = 0; y3 < size; y3++) for (x3 = 0; x3 < size; x3++) if (modules[y3][x3]) dark++;
      var total = size * size;
      var k5 = Math.ceil(Math.abs(dark * 20 - total * 10) / total) - 1;
      score += k5 * 10;
      return score;
    }

    var bestMask = 0, minPenalty = Infinity;
    for (var m = 0; m < 8; m++) {
      applyMask(m);
      drawFormat(m);
      var pen = penalty();
      if (pen < minPenalty) { minPenalty = pen; bestMask = m; }
      applyMask(m);
    }
    applyMask(bestMask);
    drawFormat(bestMask);

    return { version: ver, size: size, mask: bestMask, modules: modules };
  }

  function toSvg(text, opts) {
    opts = opts || {};
    var qr = encode(text);
    var quiet = opts.quiet == null ? 4 : opts.quiet;
    var n = qr.size + quiet * 2;
    var sizePx = opts.size || 220;
    var light = opts.light || '#ffffff';
    var dark = opts.dark || '#3d2c12';
    var rects = [];
    for (var y = 0; y < qr.size; y++) for (var x = 0; x < qr.size; x++) {
      if (qr.modules[y][x]) rects.push('M' + (x + quiet) + ',' + (y + quiet) + 'h1v1h-1z');
    }
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + n + ' ' + n + '" width="' + sizePx + '" height="' + sizePx + '" shape-rendering="crispEdges" role="img" aria-label="QR 코드">' +
      '<rect width="' + n + '" height="' + n + '" fill="' + light + '"/>' +
      '<path d="' + rects.join('') + '" fill="' + dark + '"/></svg>';
  }

  function drawToCanvas(canvas, text, opts) {
    opts = opts || {};
    var qr = encode(text);
    var quiet = opts.quiet == null ? 4 : opts.quiet;
    var n = qr.size + quiet * 2;
    var px = opts.size || 220;
    /* 모듈 1칸을 정수 픽셀로 그립니다 — 반올림으로 모듈 폭이 들쭉날쭉해지지 않게 */
    var cell = Math.max(1, Math.floor(px / n));
    canvas.width = n * cell; canvas.height = n * cell;
    var ctx = canvas.getContext('2d');
    if (!ctx) return qr;
    ctx.fillStyle = opts.light || '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = opts.dark || '#3d2c12';
    for (var y = 0; y < qr.size; y++) for (var x = 0; x < qr.size; x++) {
      if (qr.modules[y][x]) ctx.fillRect((x + quiet) * cell, (y + quiet) * cell, cell, cell);
    }
    return qr;
  }

  global.ChaeumQR = { encode: encode, toSvg: toSvg, drawToCanvas: drawToCanvas, MAX_VERSION: MAX_VERSION };
})(window);
