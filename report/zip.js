/* =====================================================================
   ChaeumZip — 아주 작은 순수 JS ZIP 쓰기 도구 (외부 라이브러리 0 · CDN 0)
   - 압축 없음(store) · CRC32 · UTF-8 파일명 플래그(0x0800)
   - PNG 는 이미 압축돼 있어서 store 만으로도 충분히 작고 빠릅니다.
   사용법: window.ChaeumZip.buildZip([{ name: '파일.png', data: Uint8Array }]) → Blob
   ===================================================================== */
(function (global) {
  'use strict';

  /* CRC32 (IEEE 802.3, 다항식 0xEDB88320) */
  var CRC_TABLE = (function () {
    var t = new Uint32Array(256);
    for (var n = 0; n < 256; n++) {
      var c = n;
      for (var k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      t[n] = c >>> 0;
    }
    return t;
  })();

  function crc32(u8) {
    var c = 0xFFFFFFFF;
    for (var i = 0; i < u8.length; i++) c = CRC_TABLE[(c ^ u8[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }

  function dosTime(d) {
    var time = ((d.getHours() & 0x1F) << 11) | ((d.getMinutes() & 0x3F) << 5) | ((d.getSeconds() >> 1) & 0x1F);
    var date = (((Math.max(1980, d.getFullYear()) - 1980) & 0x7F) << 9) | (((d.getMonth() + 1) & 0x0F) << 5) | (d.getDate() & 0x1F);
    return { time: time & 0xFFFF, date: date & 0xFFFF };
  }

  function buildZip(files, when) {
    var enc = new TextEncoder();
    var dt = dosTime(when || new Date());
    var parts = [];        // 로컬 헤더 + 데이터
    var central = [];      // 센트럴 디렉터리 레코드
    var offset = 0;

    for (var i = 0; i < files.length; i++) {
      var f = files[i];
      var nameBytes = enc.encode(String(f.name));
      var data = f.data instanceof Uint8Array ? f.data : new Uint8Array(f.data);
      var crc = crc32(data);

      var lh = new Uint8Array(30 + nameBytes.length);
      var lv = new DataView(lh.buffer);
      lv.setUint32(0, 0x04034B50, true);   // local file header signature
      lv.setUint16(4, 20, true);           // version needed
      lv.setUint16(6, 0x0800, true);       // UTF-8 파일명
      lv.setUint16(8, 0, true);            // method 0 = store
      lv.setUint16(10, dt.time, true);
      lv.setUint16(12, dt.date, true);
      lv.setUint32(14, crc, true);
      lv.setUint32(18, data.length, true); // compressed size
      lv.setUint32(22, data.length, true); // uncompressed size
      lv.setUint16(26, nameBytes.length, true);
      lv.setUint16(28, 0, true);           // extra len
      lh.set(nameBytes, 30);

      parts.push(lh, data);

      var cd = new Uint8Array(46 + nameBytes.length);
      var cv = new DataView(cd.buffer);
      cv.setUint32(0, 0x02014B50, true);   // central directory signature
      cv.setUint16(4, 20, true);           // version made by
      cv.setUint16(6, 20, true);           // version needed
      cv.setUint16(8, 0x0800, true);       // flags
      cv.setUint16(10, 0, true);           // method
      cv.setUint16(12, dt.time, true);
      cv.setUint16(14, dt.date, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, data.length, true);
      cv.setUint32(24, data.length, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint16(30, 0, true);           // extra
      cv.setUint16(32, 0, true);           // comment
      cv.setUint16(34, 0, true);           // disk number start
      cv.setUint16(36, 0, true);           // internal attrs
      cv.setUint32(38, 0, true);           // external attrs
      cv.setUint32(42, offset, true);      // local header offset
      cd.set(nameBytes, 46);
      central.push(cd);

      offset += lh.length + data.length;
    }

    var cdSize = 0;
    for (var c = 0; c < central.length; c++) cdSize += central[c].length;

    var eocd = new Uint8Array(22);
    var ev = new DataView(eocd.buffer);
    ev.setUint32(0, 0x06054B50, true);     // end of central directory
    ev.setUint16(4, 0, true);
    ev.setUint16(6, 0, true);
    ev.setUint16(8, files.length & 0xFFFF, true);
    ev.setUint16(10, files.length & 0xFFFF, true);
    ev.setUint32(12, cdSize, true);
    ev.setUint32(16, offset, true);
    ev.setUint16(20, 0, true);             // comment length

    var all = parts.concat(central);
    all.push(eocd);
    return new Blob(all, { type: 'application/zip' });
  }

  global.ChaeumZip = { buildZip: buildZip, crc32: crc32 };
})(window);
