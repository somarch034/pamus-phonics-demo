/* Tiny pure-JS QR Code encoder (byte mode · ECC level M · versions 1~12 · auto mask)
 * Zero dependencies, works offline. Returns a boolean matrix; helper draws to canvas.
 * Based on ISO/IEC 18004 (QR Code Model 2). */
(function (global) {
  'use strict';

  // ---- GF(256) with primitive polynomial 0x11D ---------------------------
  var EXP = new Uint8Array(512), LOG = new Uint8Array(256);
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
  function gmul(a, b) { return (a === 0 || b === 0) ? 0 : EXP[LOG[a] + LOG[b]]; }

  function rsGeneratorPoly(degree) {
    var poly = [1];
    for (var i = 0; i < degree; i++) {
      var next = new Array(poly.length + 1).fill(0);
      for (var j = 0; j < poly.length; j++) {
        next[j] ^= poly[j];
        next[j + 1] ^= gmul(poly[j], EXP[i]);
      }
      poly = next;
    }
    return poly;
  }

  function rsEncode(data, ecLen) {
    var gen = rsGeneratorPoly(ecLen);
    var res = new Array(ecLen).fill(0);
    for (var i = 0; i < data.length; i++) {
      var factor = data[i] ^ res[0];
      res.shift();
      res.push(0);
      for (var j = 0; j < ecLen; j++) res[j] ^= gmul(gen[j + 1], factor);
    }
    return res;
  }

  // ---- version tables (ECC M) -------------------------------------------
  // [totalCodewords, ecPerBlock, [ [blocks, dataPerBlock], ... ]]
  var RS_M = {
    1:  [26, 10, [[1, 16]]],
    2:  [44, 16, [[1, 28]]],
    3:  [70, 26, [[1, 44]]],
    4:  [100, 18, [[2, 32]]],
    5:  [134, 24, [[2, 43]]],
    6:  [172, 16, [[4, 27]]],
    7:  [196, 18, [[4, 31]]],
    8:  [242, 22, [[2, 38], [2, 39]]],
    9:  [292, 22, [[3, 36], [2, 37]]],
    10: [346, 26, [[4, 43], [1, 44]]],
    11: [404, 30, [[1, 50], [4, 51]]],
    12: [466, 22, [[6, 36], [2, 37]]]
  };
  var ALIGN = {
    1: [], 2: [6, 18], 3: [6, 22], 4: [6, 26], 5: [6, 30], 6: [6, 34],
    7: [6, 22, 38], 8: [6, 24, 42], 9: [6, 26, 46], 10: [6, 28, 50],
    11: [6, 30, 54], 12: [6, 32, 58]
  };
  var REMAINDER = { 1: 0, 2: 7, 3: 7, 4: 7, 5: 7, 6: 7, 7: 0, 8: 0, 9: 0, 10: 0, 11: 0, 12: 0 };
  var MAXV = 12;

  function totalDataCodewords(v) {
    var t = RS_M[v];
    var d = 0;
    for (var i = 0; i < t[2].length; i++) d += t[2][i][0] * t[2][i][1];
    return d;
  }

  function dataCapacityBytes(v) {
    var bits = totalDataCodewords(v) * 8 - 4 - (v >= 10 ? 16 : 8);
    return Math.floor(bits / 8);
  }

  function utf8Bytes(str) {
    var out = [];
    for (var i = 0; i < str.length; i++) {
      var c = str.codePointAt(i);
      if (c > 0xffff) i++;
      if (c < 0x80) out.push(c);
      else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
      else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
      else out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    }
    return out;
  }

  function makeBitBuffer() {
    var bits = [];
    return {
      bits: bits,
      put: function (val, len) { for (var i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1); }
    };
  }

  function buildCodewords(bytes, v) {
    var totalData = totalDataCodewords(v);
    var bb = makeBitBuffer();
    bb.put(4, 4);                    // byte mode
    bb.put(bytes.length, v >= 10 ? 16 : 8);
    for (var i = 0; i < bytes.length; i++) bb.put(bytes[i], 8);
    // terminator
    for (var t = 0; t < 4 && bb.bits.length < totalData * 8; t++) bb.bits.push(0);
    while (bb.bits.length % 8 !== 0) bb.bits.push(0);
    var words = [];
    for (var b = 0; b < bb.bits.length; b += 8) {
      var w = 0;
      for (var k = 0; k < 8; k++) w = (w << 1) | bb.bits[b + k];
      words.push(w);
    }
    var pads = [0xec, 0x11], pi = 0;
    while (words.length < totalData) { words.push(pads[pi]); pi ^= 1; }
    return words;
  }

  function interleave(codewords, v) {
    var spec = RS_M[v], ecLen = spec[1], groups = spec[2];
    var blocks = [], off = 0, i, j;
    for (i = 0; i < groups.length; i++) {
      for (j = 0; j < groups[i][0]; j++) {
        var dlen = groups[i][1];
        var dat = codewords.slice(off, off + dlen);
        off += dlen;
        blocks.push({ data: dat, ec: rsEncode(dat, ecLen) });
      }
    }
    var maxD = 0;
    blocks.forEach(function (b) { maxD = Math.max(maxD, b.data.length); });
    var out = [];
    for (i = 0; i < maxD; i++) {
      for (j = 0; j < blocks.length; j++) if (i < blocks[j].data.length) out.push(blocks[j].data[i]);
    }
    for (i = 0; i < ecLen; i++) {
      for (j = 0; j < blocks.length; j++) out.push(blocks[j].ec[i]);
    }
    return out;
  }

  function bchFormat(ecBits, mask) {
    var data = (ecBits << 3) | mask; // 5 bits: 00 (M) -> ecBits = 0
    var rem = data;
    for (var i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
    var bits = ((data << 10) | rem) ^ 0x5412;
    return bits;
  }

  function bchVersion(v) {
    var rem = v;
    for (var i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
    return (v << 12) | rem;
  }

  function makeMatrix(v) {
    var size = 17 + 4 * v;
    var m = [], fn = [];
    var r, c;
    for (r = 0; r < size; r++) {
      m.push(new Uint8Array(size));
      fn.push(new Uint8Array(size));
    }
    function setFn(rr, cc, val) {
      if (rr < 0 || cc < 0 || rr >= size || cc >= size) return;
      m[rr][cc] = val ? 1 : 0;
      fn[rr][cc] = 1;
    }
    function finder(r0, c0) {
      for (var dr = -1; dr <= 7; dr++) for (var dc = -1; dc <= 7; dc++) {
        var rr = r0 + dr, cc = c0 + dc;
        if (rr < 0 || cc < 0 || rr >= size || cc >= size) continue;
        var inRing = (dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6) &&
          ((dr === 0 || dr === 6 || dc === 0 || dc === 6) || (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4));
        setFn(rr, cc, inRing);
      }
    }
    finder(0, 0); finder(0, size - 7); finder(size - 7, 0);
    // timing
    for (var i = 8; i < size - 8; i++) {
      setFn(6, i, i % 2 === 0);
      setFn(i, 6, i % 2 === 0);
    }
    // alignment
    var al = ALIGN[v];
    for (var a = 0; a < al.length; a++) for (var b = 0; b < al.length; b++) {
      var ar = al[a], ac = al[b];
      if ((ar === 6 && ac === 6) || (ar === 6 && ac === size - 7) || (ar === size - 7 && ac === 6)) continue;
      for (var dr = -2; dr <= 2; dr++) for (var dc = -2; dc <= 2; dc++) {
        setFn(ar + dr, ac + dc, Math.max(Math.abs(dr), Math.abs(dc)) !== 1);
      }
    }
    // dark module
    setFn(size - 8, 8, 1);
    // reserve format info areas
    for (var k = 0; k <= 8; k++) {
      if (k !== 6) { setFn(8, k, 0); setFn(k, 8, 0); }
    }
    for (var k2 = 0; k2 < 8; k2++) {
      setFn(8, size - 1 - k2, 0);
      setFn(size - 1 - k2, 8, 0);
    }
    // (6,8)·(8,6) 은 형식 정보 자리가 아니라 타이밍 패턴(짝수 → 검정) 자리라 건드리지 않는다
    // — 예전에 여기를 0으로 덮어 v5(37×37) QR 이 복호화에 실패했음
    // reserve version info
    if (v >= 7) {
      for (var vi = 0; vi < 6; vi++) for (var vj = 0; vj < 3; vj++) {
        setFn(size - 11 + vj, vi, 0);
        setFn(vi, size - 11 + vj, 0);
      }
    }
    return { m: m, fn: fn, size: size };
  }

  function placeData(mat, bits) {
    var size = mat.size, m = mat.m, fn = mat.fn;
    var bi = 0;
    for (var right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (var vert = 0; vert < size; vert++) {
        for (var j = 0; j < 2; j++) {
          var col = right - j;
          var upward = ((right + 1) & 2) === 0;
          var row = upward ? size - 1 - vert : vert;
          if (!fn[row][col]) {
            var bit = bi < bits.length ? bits[bi] : 0;
            bi++;
            m[row][col] = bit;
          }
        }
      }
    }
  }

  var MASK_FN = [
    function (i, j) { return (i + j) % 2 === 0; },
    function (i, j) { return i % 2 === 0; },
    function (i, j) { return j % 3 === 0; },
    function (i, j) { return (i + j) % 3 === 0; },
    function (i, j) { return (Math.floor(i / 2) + Math.floor(j / 3)) % 2 === 0; },
    function (i, j) { return (i * j) % 2 + (i * j) % 3 === 0; },
    function (i, j) { return ((i * j) % 2 + (i * j) % 3) % 2 === 0; },
    function (i, j) { return ((i + j) % 2 + (i * j) % 3) % 2 === 0; }
  ];

  function applyMask(src, fn, size, mask) {
    var out = [];
    for (var r = 0; r < size; r++) {
      out.push(new Uint8Array(size));
      for (var c = 0; c < size; c++) {
        var v = src[r][c];
        if (!fn[r][c] && MASK_FN[mask](r, c)) v ^= 1;
        out[r][c] = v;
      }
    }
    return out;
  }

  function putFormat(m, size, mask) {
    var bits = bchFormat(0, mask); // ECC M -> ecBits 0 · 15 bits, bit 0 = LSB
    for (var i = 0; i < 15; i++) {
      var b = (bits >>> i) & 1;
      // vertical copy (col 8, skips timing row 6)
      if (i < 6) m[i][8] = b;
      else if (i < 8) m[i + 1][8] = b;
      else m[size - 15 + i][8] = b;
      // horizontal copy (row 8, skips timing col 6)
      if (i < 8) m[8][size - i - 1] = b;
      else if (i === 8) m[8][7] = b;
      else m[8][15 - i - 1] = b;
    }
    m[size - 8][8] = 1; // dark module
  }

  function putVersion(m, size, v) {
    if (v < 7) return;
    var bits = bchVersion(v);
    for (var i = 0; i < 18; i++) {
      var b = (bits >>> i) & 1;
      var a = Math.floor(i / 3), c = i % 3;
      m[size - 11 + c][a] = b;
      m[a][size - 11 + c] = b;
    }
  }

  function penalty(m, size) {
    var score = 0, r, c, k, run, prev;
    // rule 1 rows
    for (r = 0; r < size; r++) {
      run = 1; prev = m[r][0];
      for (c = 1; c < size; c++) {
        if (m[r][c] === prev) run++;
        else { if (run >= 5) score += 3 + run - 5; run = 1; prev = m[r][c]; }
      }
      if (run >= 5) score += 3 + run - 5;
    }
    // rule 1 cols
    for (c = 0; c < size; c++) {
      run = 1; prev = m[0][c];
      for (r = 1; r < size; r++) {
        if (m[r][c] === prev) run++;
        else { if (run >= 5) score += 3 + run - 5; run = 1; prev = m[r][c]; }
      }
      if (run >= 5) score += 3 + run - 5;
    }
    // rule 2 2x2 blocks
    for (r = 0; r < size - 1; r++) for (c = 0; c < size - 1; c++) {
      var v = m[r][c];
      if (v === m[r][c + 1] && v === m[r + 1][c] && v === m[r + 1][c + 1]) score += 3;
    }
    // rule 3 patterns
    var pat1 = [1, 0, 1, 1, 1, 0, 1, 0, 0, 0, 0];
    var pat2 = [0, 0, 0, 0, 1, 0, 1, 1, 1, 0, 1];
    function hasPat(arr, start, pat) {
      for (var i = 0; i < 11; i++) if (arr[start + i] !== pat[i]) return false;
      return true;
    }
    for (r = 0; r < size; r++) {
      var row = m[r];
      for (c = 0; c <= size - 11; c++) {
        if (hasPat(row, c, pat1) || hasPat(row, c, pat2)) score += 40;
      }
    }
    for (c = 0; c < size; c++) {
      var col = [];
      for (r = 0; r < size; r++) col.push(m[r][c]);
      for (r = 0; r <= size - 11; r++) {
        if (hasPat(col, r, pat1) || hasPat(col, r, pat2)) score += 40;
      }
    }
    // rule 4 balance
    var dark = 0;
    for (r = 0; r < size; r++) for (c = 0; c < size; c++) dark += m[r][c];
    var pct = dark * 100 / (size * size);
    var kstep = Math.floor(Math.abs(pct - 50) / 5);
    score += kstep * 10;
    return score;
  }

  /** Encode text -> { size, version, mask, modules: Uint8Array[] } */
  function encode(text) {
    var bytes = utf8Bytes(String(text));
    var v = 1;
    while (v <= MAXV && dataCapacityBytes(v) < bytes.length) v++;
    if (v > MAXV) throw new Error('QR data too long');
    var codewords = buildCodewords(bytes, v);
    var inter = interleave(codewords, v);
    // to bits
    var bits = [];
    for (var i = 0; i < inter.length; i++) {
      for (var k = 7; k >= 0; k--) bits.push((inter[i] >>> k) & 1);
    }
    for (var r = 0; r < REMAINDER[v]; r++) bits.push(0);

    var mat = makeMatrix(v);
    placeData(mat, bits);

    var best = null, bestScore = Infinity, bestMask = 0;
    for (var mask = 0; mask < 8; mask++) {
      var cand = applyMask(mat.m, mat.fn, mat.size, mask);
      putFormat(cand, mat.size, mask);
      putVersion(cand, mat.size, v);
      var sc = penalty(cand, mat.size);
      if (sc < bestScore) { bestScore = sc; best = cand; bestMask = mask; }
    }
    return { size: mat.size, version: v, mask: bestMask, modules: best };
  }

  /** Draw matrix to a canvas with quiet zone (module px = size px) */
  function draw(canvas, text, opts) {
    opts = opts || {};
    var quiet = opts.quiet == null ? 4 : opts.quiet;
    var dark = opts.dark || '#1b1530';
    var light = opts.light || '#ffffff';
    var res = encode(text);
    var total = res.size + quiet * 2;
    var scale = opts.scale || Math.max(2, Math.floor((opts.target || 280) / total));
    canvas.width = total * scale;
    canvas.height = total * scale;
    var ctx = canvas.getContext('2d');
    ctx.fillStyle = light;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = dark;
    for (var r = 0; r < res.size; r++) {
      for (var c = 0; c < res.size; c++) {
        if (res.modules[r][c]) ctx.fillRect((c + quiet) * scale, (r + quiet) * scale, scale, scale);
      }
    }
    canvas.style.imageRendering = 'pixelated';
    return res;
  }

  /** Vector SVG QR — crisp on any zoom · square 1:1 viewBox with quiet zone */
  function toSvg(text, opts) {
    opts = opts || {};
    var qr = encode(text);
    var quiet = opts.quiet == null ? 4 : opts.quiet;
    var n = qr.size + quiet * 2;
    var sizePx = opts.size || 320;
    var light = opts.light || '#ffffff';
    var dark = opts.dark || '#241F45';
    var d = [];
    for (var y = 0; y < qr.size; y++) for (var x = 0; x < qr.size; x++) {
      if (qr.modules[y][x]) d.push('M' + (x + quiet) + ',' + (y + quiet) + 'h1v1h-1z');
    }
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + n + ' ' + n + '" width="' + sizePx + '" height="' + sizePx + '" shape-rendering="crispEdges" role="img" aria-label="QR 코드">' +
      '<rect width="' + n + '" height="' + n + '" fill="' + light + '"/>' +
      '<path d="' + d.join('') + '" fill="' + dark + '"/></svg>';
  }

  global.ChaeumQR = { encode: encode, draw: draw, toSvg: toSvg };
})(typeof window !== 'undefined' ? window : this);
