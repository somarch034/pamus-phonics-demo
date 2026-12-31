/* =====================================================================
   학부모 월간 리포트 카드 생성기 + 학생 기록장
   - 100% 브라우저 로컬: 서버 전송 0 · 외부 요청 0 · 기록은 localStorage 에만
   - 미리보기(canvas)와 저장 PNG(2160×2700) · ZIP 일괄 저장이 "같은 렌더러"로
     그려져 100% 동일한 결과가 나옵니다.
   ===================================================================== */
(function () {
  'use strict';

  /* =====================================================================
     0. 기본 도우미 · 공용 상태
     ===================================================================== */
  const $ = (id) => document.getElementById(id);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const pad2 = (n) => String(n).padStart(2, '0');
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const BOOK_TITLE_MAX = 32;
  const CUSTOM_BOOK = '__custom__';
  const DB_KEY = 'chaeum_monthly_report_v1';
  const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

  function monthKeyOf(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1); }
  function monthLabel(mk) { const p = String(mk || '').split('-'); return `${p[0]}년 ${parseInt(p[1], 10)}월`; }
  function shiftMonth(mk, delta) { const p = String(mk || '').split('-').map(Number); const d = new Date(p[0], p[1] - 1 + delta, 1); return monthKeyOf(d); }

  let db = { v: 1, students: [], records: {} };
  const ui = { tab: 'roster', month: monthKeyOf(new Date()), filterClass: 'ALL', query: '', curStudentId: null, expanded: new Set() };
  const state = { suffix: '학생' };

  /* =====================================================================
     0-B. 교재 카탈로그 — 파머스(PAMUS) · 영어홀릭 본사 교재
       · 학원 관리 앱에 들어 있는 실제 교재 목록(englishTextbooks.ts)을 그대로 옮겼어요.
       · 목록에 없는 책은 「✏️ 직접 입력…」으로 적을 수 있어요.
       · 목록이 코드 안에 들어 있어 외부 요청은 0건입니다.
     ===================================================================== */
  const BOOK_BRAND_LABEL = { pamus: '파머스', holic: '영어홀릭', custom: '' };
  const _vol = (a, b) => { const r = []; for (let i = a; i <= b; i++) r.push(i); return r; };
  const _ser = (pre, a, b) => _vol(a, b).map((n) => pre + n);
  const _aristos = (lv) => [`ARISTOS Reading ${lv}`, `ARISTOS Grammar ${lv}`, `ARISTOS 서술형글쓰기 ${lv}`];
  const _bones = (lv) => _ser(`Bones ${lv} `, 1, 6);
  const _theClass = (lv) => _vol(1, 3).reduce((a, s) => a.concat([`The Class ${lv}-${s} Reading`, `The Class ${lv}-${s} Listening`]), []);
  const _theClassBridge = _vol(1, 3).reduce((a, lv) => a.concat([`The Class Bridge ${lv} Reading`, `The Class Bridge ${lv} Listening`]), []);
  const _vocatap = _vol(1, 6).reduce((a, lv) => a.concat([`VOCATAP ${lv}-1`, `VOCATAP ${lv}-2`]), []);
  const _syntax = _ser('Syntax 구문독해 ', 1, 3).concat(_ser('Syntax 구문영작 ', 1, 3));

  const BOOK_GROUPS = [
    /* ── 파머스(PAMUS) ── */
    { brand: 'pamus', label: '뉴로포닉스 · Sound Doctor', items: _ser('Sound Doctor Vol.', 1, 6) },
    { brand: 'pamus', label: '뉴로포닉스 · Tooth Phonics', items: _ser('Tooth Phonics Vol.', 1, 6) },
    { brand: 'pamus', label: 'Lv.1 Pre Stella A', items: _ser('Pre Stella A', 1, 6) },
    { brand: 'pamus', label: 'Lv.2 Pre Stella B', items: _ser('Pre Stella B', 1, 6) },
    { brand: 'pamus', label: 'Lv.3 Silver Stella A', items: _ser('Silver Stella A', 1, 6) },
    { brand: 'pamus', label: 'Lv.4 Silver Stella B', items: _ser('Silver Stella B', 1, 6) },
    { brand: 'pamus', label: 'Lv.5 Inter Bridge', items: _ser('Inter Bridge ', 1, 3) },
    { brand: 'pamus', label: 'Lv.6 Inter Stella', items: ['Inter Stella S1', 'Inter Stella S2'].concat(_ser('Inter Stella ', 3, 6)) },
    { brand: 'pamus', label: 'Lv.7 Gold Stella', items: _ser('Gold Stella ', 1, 5) },
    { brand: 'pamus', label: 'Lv.8 Super Nova', items: _ser('Super Nova Vol.', 1, 4) },
    { brand: 'pamus', label: 'Lv.9 Super Nova PLUS', items: _ser('Super Nova PLUS Vol.', 1, 2) },
    { brand: 'pamus', label: '중등 ARISTOS A1', items: _aristos('A1') },
    { brand: 'pamus', label: '중등 ARISTOS A2', items: _aristos('A2') },
    { brand: 'pamus', label: '중등 ARISTOS A3', items: _aristos('A3') },
    { brand: 'pamus', label: '중등 THE CLASS · Bridge', items: _theClassBridge },
    { brand: 'pamus', label: '중등 SYNTAX · 구문독해·구문영작', items: _syntax },
    { brand: 'pamus', label: '중등 THE CLASS · Level 7', items: _theClass(7) },
    { brand: 'pamus', label: '중등 THE CLASS · Level 8', items: _theClass(8) },
    { brand: 'pamus', label: '중등 THE CLASS · Level 9', items: _theClass(9) },
    { brand: 'pamus', label: '중등 THE CLASS · Level 10', items: _theClass(10) },
    { brand: 'pamus', label: '부가 교재 · 구문비', items: _ser('구문비 Vol.', 1, 4) },
    { brand: 'pamus', label: '부가 교재 · 서술형 대비 Grammar', items: ['서술형 대비 Grammar 120', '서술형 대비 Grammar 240', '서술형 대비 Grammar 360', '서술형 대비 Grammar 480'] },
    { brand: 'pamus', label: '부가 교재 · 수행마스터', items: ['수행마스터 실버 A1', '수행마스터 실버 B1'] },
    { brand: 'pamus', label: '부가 교재 · I Pattern', items: ['I Pattern Starter', 'I Pattern Hopper', 'I Pattern Skipper', 'I Pattern Jumper&Runner'] },
    { brand: 'pamus', label: '부가 교재 · VOCATAP', items: _vocatap },
    { brand: 'pamus', label: '초등 BONES · Lv.1 Starter', items: _bones('Starter') },
    { brand: 'pamus', label: '초등 BONES · Lv.2 Hopper', items: _bones('Hopper') },
    { brand: 'pamus', label: '초등 BONES · Lv.3 Skipper', items: _bones('Skipper') },
    { brand: 'pamus', label: '초등 BONES · Lv.4 Jumper', items: _bones('Jumper') },
    { brand: 'pamus', label: '초등 BONES · Lv.5 Runner', items: _bones('Runner') },
    /* ── 영어홀릭(English Holic) ── */
    { brand: 'holic', label: 'Reading · Training Book for Reading', items: _ser('Training Book for Reading S', 1, 4) },
    { brand: 'holic', label: 'Holic Step', items: _ser('Holic Step ', 1, 2) },
    { brand: 'holic', label: 'OK Writing (초등 문장쓰기)', items: ['Basic Structure'].concat(_ser('OK Writing ', 1, 7)) },
    { brand: 'holic', label: 'Bridge Writing (초등 문장쓰기)', items: ['Bridge Writing Starter', 'Bridge Writing 1', 'Bridge Writing 2', 'Bridge Writing 3', 'Bridge Writing 4-1', 'Bridge Writing 4-2', 'Bridge Writing 5', 'Bridge Writing 6-1', 'Bridge Writing 6-2'] },
    { brand: 'holic', label: '영어문장쓰기설명서', items: _ser('영어문장쓰기설명서 ', 1, 5) },
    { brand: 'holic', label: 'Writing Holic', items: _ser('Writing Holic ', 1, 8) },
    { brand: 'holic', label: 'Holic Grammar (중등 문법)', items: _vol(1, 20).map((v) => `Holic Grammar ${String(v).padStart(2, '0')}`) },
  ];

  const BOOK_BRAND_OF = new Map();
  BOOK_GROUPS.forEach((g) => g.items.forEach((t) => { if (!BOOK_BRAND_OF.has(t)) BOOK_BRAND_OF.set(t, g.brand); }));

  function cleanBook(v) { return String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, BOOK_TITLE_MAX); }
  function bookBrandOf(title) { return BOOK_BRAND_OF.get(title) || 'custom'; }
  function bookPillLabel(title) {
    const b = bookBrandOf(title);
    return b === 'pamus' ? '파머스 · ' + title : b === 'holic' ? '영어홀릭 · ' + title : title;
  }
  function bookCls(title) { return title ? 'b-' + bookBrandOf(title) : 'is-empty'; }

  let _bookOpts = null;
  function bookOptionsHtml(withCustom, isSub) {
    const key = (withCustom ? 'c' : 'n') + (isSub ? '2' : '1');
    if (_bookOpts && _bookOpts[key]) return _bookOpts[key];
    let h = `<option value="">${isSub ? '＋ 부 교재 (선택)' : '— 교재 선택 —'}</option>`;
    BOOK_GROUPS.forEach((g) => {
      h += `<optgroup label="${esc(BOOK_BRAND_LABEL[g.brand])} · ${esc(g.label)}">`;
      g.items.forEach((t) => { h += `<option value="${esc(t)}">${esc(t)}</option>`; });
      h += '</optgroup>';
    });
    if (withCustom) h += `<option value="${CUSTOM_BOOK}">✏️ 직접 입력…</option>`;
    _bookOpts = _bookOpts || {};
    _bookOpts[key] = h;
    return h;
  }

  /* =====================================================================
     1. 폰트 · 이미지 준비
     ===================================================================== */
  const FONT_SPECS = [
    '400 16px Pretendard', '500 16px Pretendard', '600 16px Pretendard',
    '700 16px Pretendard', '800 16px Pretendard', '400 16px Jua',
  ];
  let assetsReady = false;
  let conyImg = null;

  function loadImage(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('image load failed: ' + src));
      img.src = src;
    });
  }

  async function ensureAssets() {
    if (!conyImg) conyImg = await loadImage('assets/cony_2d.png');
    if (!assetsReady) {
      try {
        await Promise.all(FONT_SPECS.map((s) => document.fonts.load(s, '가나다 ABC 123 ✨')));
      } catch (e) { /* 폰트 로드 실패해도 시스템 폰트로 그립니다 */ }
      try { await document.fonts.ready; } catch (e) { /* noop */ }
      assetsReady = true;
    }
  }

  /* =====================================================================
     2. 캔버스 텍스트 도우미
     ===================================================================== */
  const W = 1080, H = 1350;
  const EMOJI = '"Noto Color Emoji","Apple Color Emoji","Segoe UI Emoji"';
  const pf = (w, s) => `${w} ${s}px Pretendard, ${EMOJI}, sans-serif`;
  const jf = (s) => `400 ${s}px Jua, ${EMOJI}, sans-serif`;

  const mctx = document.createElement('canvas').getContext('2d');
  const HAS_LS = 'letterSpacing' in mctx;
  const mCache = new Map();

  function met(font) {
    let m = mCache.get(font);
    if (!m) {
      mctx.font = font;
      const t = mctx.measureText('가');
      let asc = t.fontBoundingBoxAscent, desc = t.fontBoundingBoxDescent;
      if (!isFinite(asc) || !isFinite(desc) || !asc) {
        const px = parseFloat((font.match(/([\d.]+)px/) || [0, 16])[1]);
        asc = px * 0.95; desc = px * 0.24;
      }
      m = { asc, desc };
      mCache.set(font, m);
    }
    return m;
  }

  /** 한 줄 박스(line-height L)의 세로 가운데를 기준으로 한 baseline */
  function baseAtCenter(font, cy) {
    const m = met(font);
    return cy + (m.asc - m.desc) / 2;
  }
  /** line box top + line-height 를 줄 때의 baseline (CSS half-leading 방식) */
  function baseInBox(font, top, lh) {
    const m = met(font);
    return top + (lh - (m.asc + m.desc)) / 2 + m.asc;
  }

  function setLS(ctx, px) {
    if (HAS_LS) ctx.letterSpacing = (px || 0) + 'px';
  }

  /** 텍스트 폭 측정 */
  function tw(ctx, s, font, ls) {
    ctx.font = font;
    setLS(ctx, ls || 0);
    const w = ctx.measureText(s).width;
    setLS(ctx, 0);
    return w;
  }

  /** 텍스트 그리기 (alphabetic baseline). 그린 폭을 반환 */
  function txt(ctx, s, x, y, font, color, align, ls) {
    ctx.font = font;
    ctx.fillStyle = color;
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = align || 'left';
    setLS(ctx, ls || 0);
    ctx.fillText(s, x, y);
    const w = ctx.measureText(s).width;
    setLS(ctx, 0);
    ctx.textAlign = 'left';
    return w;
  }

  /** 숫자표가 고정폭인 글꼴(nav)을 흉내 낸다: CSS font-variant-numeric: tabular-nums
      캔버스에는 이 기능이 없어서, 숫자 글리프를 '0'의 전진폭 칸 안에 가운데로 그린다. */
  const NUM_RE = /[0-9]/;
  function numWidth(ctx, str, font, ls) {
    ctx.font = font; setLS(ctx, 0);
    const dAdv = ctx.measureText('0').width;
    let w = 0;
    for (const ch of Array.from(str)) {
      if (NUM_RE.test(ch)) w += dAdv + (ls || 0);
      else w += ctx.measureText(ch).width + (ls || 0);
    }
    return w;
  }
  function drawNum(ctx, str, x, y, font, color, ls, align) {
    ls = ls || 0; align = align || 'left';
    ctx.font = font; ctx.fillStyle = color; ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
    setLS(ctx, 0);
    const chars = Array.from(str);
    const dAdv = ctx.measureText('0').width;
    const ws = chars.map((ch) => (NUM_RE.test(ch) ? dAdv : ctx.measureText(ch).width));
    let total = 0; for (const w of ws) total += w + ls;
    let cx = align === 'center' ? x - total / 2 : align === 'right' ? x - total : x;
    for (let i = 0; i < chars.length; i++) {
      const ch = chars[i], w = ws[i];
      if (NUM_RE.test(ch)) {
        const m = ctx.measureText(ch);
        const inkL = -m.actualBoundingBoxLeft, inkR = m.actualBoundingBoxRight;
        const inkW = inkR - inkL;
        let dx = (dAdv - w) / 2;
        if (isFinite(inkW) && inkW > 0) dx = (dAdv - inkW) / 2 - inkL;
        ctx.fillText(ch, cx + dx, y);
      } else {
        ctx.fillText(ch, cx, y);
      }
      cx += w + ls;
    }
    setLS(ctx, 0);
    return total;
  }

  /* =====================================================================
     3. 그리기 기본 요소
     ===================================================================== */
  function rrPath(ctx, x, y, w, h, r) {
    let tl, tr, br, bl;
    if (Array.isArray(r)) { tl = r[0]; tr = r[1]; br = r[2]; bl = r[3]; }
    else { tl = tr = br = bl = r || 0; }
    const m = Math.min(Math.abs(w), Math.abs(h)) / 2;
    tl = Math.min(tl, m); tr = Math.min(tr, m); br = Math.min(br, m); bl = Math.min(bl, m);
    ctx.moveTo(x + tl, y);
    ctx.lineTo(x + w - tr, y); ctx.arcTo(x + w, y, x + w, y + tr, tr);
    ctx.lineTo(x + w, y + h - br); ctx.arcTo(x + w, y + h, x + w - br, y + h, br);
    ctx.lineTo(x + bl, y + h); ctx.arcTo(x, y + h, x, y + h - bl, bl);
    ctx.lineTo(x, y + tl); ctx.arcTo(x, y, x + tl, y, tl);
    ctx.closePath();
  }
  function rr(ctx, x, y, w, h, r) { ctx.beginPath(); rrPath(ctx, x, y, w, h, r); }

  /** CSS radial-gradient (ellipse at cx cy, 크기 rx ry) */
  function radial(ctx, cx, cy, rx, ry, rgb, alpha, stop) {
    ctx.save();
    ctx.translate(cx, cy); ctx.scale(rx, ry);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    g.addColorStop(0, `rgba(${rgb},${alpha})`);
    g.addColorStop(stop, `rgba(${rgb},0)`);
    g.addColorStop(1, `rgba(${rgb},0)`);
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(0, 0, 1, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  /** CSS linear-gradient(deg, stops) — 박스(x,y,w,h) 기준 */
  function linGrad(ctx, deg, x, y, w, h, stops) {
    const rad = (deg - 90) * Math.PI / 180;
    const dx = Math.cos(rad), dy = Math.sin(rad);
    const len = Math.abs(w * dx) + Math.abs(h * dy);
    const cx = x + w / 2, cy = y + h / 2;
    const g = ctx.createLinearGradient(cx - dx * len / 2, cy - dy * len / 2, cx + dx * len / 2, cy + dy * len / 2);
    for (const s of stops) g.addColorStop(s[0], s[1]);
    return g;
  }

  const STAR_PATH = new Path2D('M12 0C13.2 8 16 10.8 24 12C16 13.2 13.2 16 12 24C10.8 16 8 13.2 0 12C8 10.8 10.8 8 12 0Z');
  const LOCK_PATH = new Path2D('M12 2a5 5 0 0 0-5 5v3H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8a2 2 0 0 0-2-2h-1V7a5 5 0 0 0-5-5Zm-3 8V7a3 3 0 0 1 6 0v3H9Z');
  const CHECK_PATH = new Path2D('M5 12.5 10 17.5 19 7.5');

  function star(ctx, x, y, w, h, color, shadow) {
    ctx.save();
    if (shadow) { ctx.shadowColor = shadow[0]; ctx.shadowBlur = shadow[1]; ctx.shadowOffsetY = shadow[2]; }
    ctx.translate(x, y); ctx.scale(w / 24, h / 24);
    ctx.fillStyle = color;
    ctx.fill(STAR_PATH);
    ctx.restore();
  }

  /** 구름 (viewBox 220×100, preserveAspectRatio meet) */
  function cloud(ctx, x, y, w, h, alpha) {
    const s = Math.min(w / 220, h / 100);
    const ox = x + (w - 220 * s) / 2, oy = y + (h - 100 * s) / 2;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(ox, oy); ctx.scale(s, s);
    ctx.beginPath();
    ctx.moveTo(52 + 34, 60); ctx.arc(52, 60, 34, 0, Math.PI * 2);
    ctx.moveTo(98 + 40, 42); ctx.arc(98, 42, 40, 0, Math.PI * 2);
    ctx.moveTo(152 + 34, 58); ctx.arc(152, 58, 34, 0, Math.PI * 2);
    ctx.moveTo(188 + 22, 70); ctx.arc(188, 70, 22, 0, Math.PI * 2);
    rrPath(ctx, 30, 58, 176, 34, 17);
    ctx.fillStyle = '#fff';
    ctx.fill();
    ctx.restore();
  }

  /* =====================================================================
     4. 데이터 정리
     ===================================================================== */
  const PRAISE_TPL = {
    phonics: '이번 달 **파닉스 소리**를 또박또박 아주 자신 있게 읽었어요! 집에서도 하루 5분 따라 읽기 덕분에 발음이 쑥쑥 좋아졌어요. 다음 달도 화이팅! ✨',
    grammar: '이번 달 **문법 규칙**을 스스로 정리하며 문제를 척척 풀어 냈어요! 틀린 문제도 끝까지 다시 풀어 보는 모습이 정말 멋졌어요. ✨',
    habit: '이번 달 **숙제를 한 번도 빠짐없이** 끝냈어요! 꾸준히 해 온 덕분에 정답률이 쑥쑥 올랐어요. 이 흐름 그대로 다음 달도 가요! ✨',
    newyear: '새해 첫 달, **1월부터** 멋지게 출발했어요! 올 한 해 실력이 쑥쑥 자랄 모습이 벌써 기대돼요. 새해 복 많이 받아요! ✨',
  };

  const BADGES = [
    { badge: '🔥 꾸준상 도전 중!', sub: '이번 달 5일 연속 복습하면 획득!' },
    { badge: '🎯 최다 정답상!', sub: '이번 달 가장 많은 정답을 맞혔어요!' },
    { badge: '🚀 급성장상!', sub: '지난달보다 정답률이 쑥쑥 올랐어요!' },
  ];

  function intOrNull(v) {
    const s = String(v == null ? '' : v).replace(/[^\d-]/g, '');
    if (s === '' || s === '-') return null;
    const n = parseInt(s, 10);
    return Number.isFinite(n) ? n : null;
  }
  function intOrZero(v) { const n = intOrNull(v); return n === null ? 0 : n; }

  function parseBadge(raw) {
    let t = String(raw || '').trim();
    let emoji = '';
    try {
      const m = t.match(/^((?:\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic})*|[0-9#*]\uFE0F?\u20E3))\s*/u);
      if (m) { emoji = m[1]; t = t.slice(m[0].length).trim(); }
    } catch (e) { /* 구형 브라우저: 이모지 분리 생략 */ }
    let sm = '';
    const tm = t.match(/^(.*?)\s*(도전 중!|도전 중|획득!)\s*$/);
    if (tm && tm[1].trim()) { t = tm[1].trim(); sm = tm[2]; }
    return { emoji: emoji, main: t, sm: sm };
  }

  function avatarChar(name) {
    const s = String(name || '').replace(/[\s*]/g, '');
    if (!s) return '?';
    const arr = Array.from(s);
    return arr[arr.length - 1];
  }

  /** 레코드/폼에서 읽은 원천 값(src)을 카드 렌더러가 쓰는 G 로 정리 */
  function buildG(src) {
    src = src || {};
    const name = String(src.name == null ? '' : src.name).trim();
    const suffix = src.suffix === '' ? '' : (src.suffix || '학생');

    const hwD = intOrZero(src.hwD), hwT = intOrZero(src.hwT);
    const hwPct = hwT > 0 ? clamp(Math.round(hwD / hwT * 100), 0, 100) : 0;

    // 교재: 주 교재(tb1) + 부 교재(tb2) — 비어 있거나 같은 책이면 하나만
    const books = [];
    [src.tb1, src.tb2].forEach((raw) => {
      const t = cleanBook(raw);
      if (t && books.indexOf(t) < 0) books.push(t);
    });

    const playCount = clamp(intOrZero(src.play), 0, 99);
    const acc = clamp(intOrZero(src.acc), 0, 100);
    const delta = intOrNull(src.delta);

    return {
      name: name, suffix: suffix, cls: src.cls || '',
      monthKey: src.monthKey, monthLabel: src.monthLabel,
      avatarChar: avatarChar(name),
      hwD: hwD, hwT: hwT, hwPct: hwPct,
      hwText: hwT > 0 ? `${hwPct}%` : '—',
      hwSub: hwT > 0 ? `${hwD} / ${hwT} 완료` : '숙제 기록 없음',
      books: books.map((t) => ({ title: t, brand: bookBrandOf(t), text: bookPillLabel(t) })),
      playCount: playCount,
      playSub: playCount > 0 ? `게임 ${playCount}판 참여!` : '이번 달은 아직 기록 전!',
      acc: acc, delta: delta,
      badge: parseBadge(src.badge),
      badgeSub: String(src.badgeSub || '').trim(),
      praise: String(src.praise || ''),
    };
  }

  /* =====================================================================
     5. 레이아웃 (내용이 늘어나면 글자·간격을 자동으로 맞춤)
     ===================================================================== */
  const CX0 = 79, CW = 922, CRIGHT = 1001;
  const BLOCKS_TOP = 255;
  const BOTTOM_LIMIT = 1235.4;   // 4번째 블록이 끝나야 하는 최대 y (푸터 1237)
  const PILLS_AVAIL = 862;
  const PILL_H = 62, PILL_GAP = 14, PILL_ROW_GAP = 10;

  const PRESETS = [
    { padT: 26, padBot: 24, gap: 19, hwGap: 20, booksGap: 20, playGap: 20, praiseGap: 18, quotePadT: 22, quotePadB: 16, tileH: 136, avalGap: 5, pbarGap: 11 },
    { padT: 22, padBot: 20, gap: 15, hwGap: 16, booksGap: 18, playGap: 16, praiseGap: 14, quotePadT: 18, quotePadB: 13, tileH: 131, avalGap: 4, pbarGap: 9 },
    { padT: 19, padBot: 17, gap: 12, hwGap: 13, booksGap: 15, playGap: 14, praiseGap: 12, quotePadT: 15, quotePadB: 11, tileH: 128, avalGap: 3, pbarGap: 8 },
    { padT: 16, padBot: 15, gap: 10, hwGap: 10, booksGap: 12, playGap: 12, praiseGap: 10, quotePadT: 12, quotePadB: 9, tileH: 126, avalGap: 2, pbarGap: 6 },
  ];
  const PRAISE_SIZES = [23.5, 22.5, 21.5, 20.5, 19.5, 18.5, 17.5, 16.5, 15.5, 15];
  const BOOK_SIZES = [22, 21, 20, 19, 18, 17, 16];
  const HW_LABEL_LH = 20;
  const HW_NUM_LH = 54;         // 46px * 1.17
  const HW_BAR_H = 18;
  const QBODY_SIGN_GAP = 10, QSIGN_LH = 21;
  const QUOTE_BORDER = 2;

  let measureCtx = document.createElement('canvas').getContext('2d');

  function pillWidth(text, s) {
    return tw(measureCtx, text, pf(800, s), -0.01 * s) + 86;
  }

  /** 알약 하나가 가로 폭을 넘으면 글자를 줄여 '…'로 자른다 */
  function fitPillText(text, s) {
    if (pillWidth(text, s) <= PILLS_AVAIL) return text;
    let t = text;
    while (t.length > 1 && pillWidth(t + '…', s) > PILLS_AVAIL) t = t.slice(0, -1);
    return t + '…';
  }

  /** 교재 알약 배치 — 두 권까지는 한 줄에 나란히 들어가게 글씨를 맞춘다 */
  function layoutBooks(books) {
    if (!books.length) return { s: 20, rows: [], h: PILL_H, empty: true };
    const mk = (s) => books.map((b, i) => {
      const text = fitPillText(b.text, s);
      return { text: text, brand: b.brand, i: i, w: pillWidth(text, s) };
    });
    for (const s of BOOK_SIZES) {
      const rows = packRows(mk(s), PILLS_AVAIL);
      if (rows.length === 1) return { s: s, rows: rows, h: PILL_H };
    }
    for (const s of BOOK_SIZES) {
      const rows = packRows(mk(s), PILLS_AVAIL);
      if (rows.length <= 2) return { s: s, rows: rows, h: rows.length * PILL_H + (rows.length - 1) * PILL_ROW_GAP };
    }
    const s = BOOK_SIZES[BOOK_SIZES.length - 1];
    const rows = packRows(mk(s), PILLS_AVAIL);
    return { s: s, rows: rows, h: rows.length * PILL_H + (rows.length - 1) * PILL_ROW_GAP };
  }

  function packRows(pills, avail) {
    const rows = []; let cur = [], w = 0;
    for (const p of pills) {
      const add = cur.length ? PILL_GAP + p.w : p.w;
      if (cur.length && w + add > avail) { rows.push(cur); cur = []; w = 0; }
      w += cur.length ? PILL_GAP + p.w : p.w;
      cur.push(p);
    }
    if (cur.length) rows.push(cur);
    return rows;
  }

  /* ---------- 한 줄 칭찬: **굵게** 파싱 + 줄바꿈 ---------- */
  function parseRich(raw) {
    const str = String(raw == null ? '' : raw).replace(/\r\n?/g, '\n');
    const parts = str.split('**');
    const segs = [];
    if (parts.length % 2 === 1) {
      parts.forEach((p, i) => { if (p) segs.push({ text: p, bold: i % 2 === 1 }); });
    } else {
      parts.forEach((p, i) => {
        if (!p) return;
        segs.push({ text: p, bold: i % 2 === 1 && i < parts.length - 1 });
      });
    }
    return segs;
  }

  function toUnits(segs) {
    const units = [];
    for (const s of segs) {
      const str = s.text; let i = 0;
      while (i < str.length) {
        const ch = str[i];
        if (ch === '\n') { units.push({ br: true }); i++; continue; }
        if (ch === ' ' || ch === '\t') { units.push({ t: ' ', sp: true, b: s.bold }); i++; continue; }
        if (/[A-Za-z0-9]/.test(ch)) {
          let j = i;
          while (j < str.length && /[A-Za-z0-9'’.,%+\-&/:]/.test(str[j])) j++;
          units.push({ t: str.slice(i, j), b: s.bold }); i = j; continue;
        }
        const cp = str.codePointAt(i); const len = cp > 0xFFFF ? 2 : 1;
        units.push({ t: str.slice(i, i + len), b: s.bold }); i += len;
      }
    }
    return units;
  }

  const NO_LEAD = new Set(Array.from('!?,.:;)]}~…%」』”）'));

  function wrapUnits(units, maxW, ps) {
    const fB = pf(800, ps), fM = pf(500, ps), ls = -0.015 * ps;
    const fontOf = (u) => (u.b ? fB : fM);
    const lines = []; let line = [], w = 0;
    const flush = () => {
      while (line.length && line[line.length - 1].sp) { w -= line.pop().w; }
      lines.push({ units: line, w: w });
      line = []; w = 0;
    };
    for (const u0 of units) {
      if (u0.br) { flush(); continue; }
      if (u0.sp) {
        if (!line.length) continue;
        const u = { t: ' ', sp: true, b: u0.b, w: tw(measureCtx, ' ', fontOf(u0), ls) };
        line.push(u); w += u.w; continue;
      }
      const f = fontOf(u0);
      const u = { t: u0.t, b: u0.b, w: tw(measureCtx, u0.t, f, ls) };
      if (w + u.w > maxW + 0.05 && line.length) {
        if (u.t.length === 1 && NO_LEAD.has(u.t)) { line.push(u); w += u.w; continue; }
        // 한글은 낱자 사이에서도 줄이 바뀌지만, CSS처럼 가까운 띄어쓰기 경계를 먼저 찾는다
        let spIdx = -1;
        for (let k = line.length - 1; k >= 0; k--) { if (line[k].sp) { spIdx = k; break; } }
        let carry = [], carryW = 0;
        if (spIdx >= 0) {
          const tail = line.slice(spIdx + 1);
          let tW = 0; for (const x of tail) tW += x.w;
          if (tail.length && tW <= maxW * 0.55) { carry = tail; carryW = tW; }
        }
        if (carry.length) {
          while (line.length && line[line.length - 1].sp) line.pop();
          line = line.slice(0, spIdx);
          w = 0; for (const x of line) w += x.w;
          flush();
          line = carry; w = carryW;
        } else {
          flush();
        }
      }
      if (u.w > maxW + 0.05 && Array.from(u.t).length > 1) {
        // 한 덩어리가 너무 길면 글자 단위로 쪼갬
        let cur = '';
        for (const ch of Array.from(u.t)) {
          const cw = tw(measureCtx, cur + ch, f, ls);
          if (cw > maxW && cur) {
            line.push({ t: cur, b: u.b, w: tw(measureCtx, cur, f, ls) }); flush(); cur = ch;
          } else cur += ch;
        }
        if (cur) { const cu = { t: cur, b: u.b, w: tw(measureCtx, cur, f, ls) }; line.push(cu); w += cu.w; }
        continue;
      }
      line.push(u); w += u.w;
    }
    if (line.length) flush();
    if (!lines.length) lines.push({ units: [], w: 0 });
    return lines;
  }

  function truncateLines(lines, maxLines, maxW, ps) {
    if (lines.length <= maxLines) return lines;
    const fB = pf(800, ps), fM = pf(500, ps), ls = -0.015 * ps;
    const out = lines.slice(0, maxLines);
    const last = out[maxLines - 1];
    const units = last.units.slice();
    const ellW = tw(measureCtx, '…', fM, ls);
    let w = units.reduce((a, u) => a + u.w, 0);
    while (units.length && w + ellW > maxW) { w -= units.pop().w; }
    units.push({ t: '…', b: false, w: ellW });
    out[maxLines - 1] = { units: units, w: w + ellW };
    return out;
  }

  function layoutPraise(raw, ps, maxLines) {
    const lineH = ps * 1.66;
    const maxW = 732;
    let lines = wrapUnits(toUnits(parseRich(raw)), maxW, ps);
    if (maxLines && lines.length > maxLines) lines = truncateLines(lines, maxLines, maxW, ps);
    return { ps: ps, lineH: lineH, lines: lines, h: lines.length * lineH };
  }

  function computeLayout(G) {
    const u = layoutBooks(G.books);
    // 글씨 크기를 최대로 유지하는 것을 우선하고, 모자라면 간격을 단계적으로 좁힌다.
    for (const ps of PRAISE_SIZES) {
      const pr = layoutPraise(G.praise, ps, 0);
      const qbodyH = pr.h + QBODY_SIGN_GAP + QSIGN_LH;
      for (let c = 0; c < PRESETS.length; c++) {
        const P = PRESETS[c];
        const hwGridH = HW_LABEL_LH + P.avalGap + HW_NUM_LH + P.pbarGap + HW_BAR_H;
        const hHw = 4 + P.padT + 46 + P.hwGap + hwGridH + P.padBot;
        const hBooks = 4 + P.padT + 46 + P.booksGap + u.h + P.padBot;
        const hPlay = 4 + P.padT + 46 + P.playGap + P.tileH + P.padBot;
        const quoteH = QUOTE_BORDER * 2 + P.quotePadT + qbodyH + P.quotePadB;
        const hPraise = 4 + P.padT + 46 + P.praiseGap + quoteH + P.padBot;
        const total = hHw + hBooks + hPlay + hPraise + P.gap * 3;
        if (BLOCKS_TOP + total <= BOTTOM_LIMIT) {
          return buildLayout(G, P, u, c, pr, hHw, hBooks, hPlay, hPraise, quoteH);
        }
      }
    }
    // 최후 fallback: 가장 좁은 간격 + 최소 글자 + 줄 수 제한
    const P = PRESETS[PRESETS.length - 1];
    const hwGridH = HW_LABEL_LH + P.avalGap + HW_NUM_LH + P.pbarGap + HW_BAR_H;
    const hHw = 4 + P.padT + 46 + P.hwGap + hwGridH + P.padBot;
    const hBooks = 4 + P.padT + 46 + P.booksGap + u.h + P.padBot;
    const hPlay = 4 + P.padT + 46 + P.playGap + P.tileH + P.padBot;
    const fixed = hHw + hBooks + hPlay + P.gap * 3 + 4 + P.padT + 46 + P.praiseGap + QUOTE_BORDER * 2 + P.quotePadT + QBODY_SIGN_GAP + QSIGN_LH + P.quotePadB + P.padBot;
    const room = BOTTOM_LIMIT - BLOCKS_TOP - fixed;
    const ps = 15;
    const maxLines = Math.max(1, Math.floor(room / (ps * 1.66)));
    const pr = layoutPraise(G.praise, ps, maxLines);
    const quoteH = QUOTE_BORDER * 2 + P.quotePadT + pr.h + QBODY_SIGN_GAP + QSIGN_LH + P.quotePadB;
    const hPraise = 4 + P.padT + 46 + P.praiseGap + quoteH + P.padBot;
    return buildLayout(G, P, u, PRESETS.length - 1, pr, hHw, hBooks, hPlay, hPraise, quoteH);
  }

  function buildLayout(G, P, u, level, pr, hHw, hBooks, hPlay, hPraise, quoteH) {
    const L = { P: P, level: level, booksData: u, praiseData: pr };
    let y = BLOCKS_TOP;
    L.hw = { y: y, h: hHw }; y += hHw + P.gap;
    L.books = { y: y, h: hBooks }; y += hBooks + P.gap;
    L.play = { y: y, h: hPlay }; y += hPlay + P.gap;
    L.praise = { y: y, h: hPraise };
    pr.quoteH = quoteH;
    L.bottom = y + hPraise;
    return L;
  }

  /* =====================================================================
     6. 카드 그리기 (1080×1350 좌표계)
     ===================================================================== */
  const INK = '#3A2C26';

  function drawStage(ctx) {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#FFF6EA'); g.addColorStop(0.46, '#FFEDF3'); g.addColorStop(1, '#EAF3FF');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    radial(ctx, W * 0.94, H * -0.04, 520, 380, '255,196,146', 0.90, 0.66);
    radial(ctx, 0, H * 0.04, 460, 360, '206,186,255', 0.80, 0.66);
    radial(ctx, W * 1.04, H * 0.52, 520, 400, '162,216,255', 0.78, 0.68);
    radial(ctx, W * -0.04, H * 0.96, 460, 360, '255,186,216', 0.80, 0.70);
    radial(ctx, W * 0.54, H * 1.06, 460, 340, '170,230,204', 0.74, 0.70);
  }

  function drawDeco(ctx) {
    cloud(ctx, -30, -18, 210, 98, 0.85);
    cloud(ctx, W + 34 - 190, 380, 190, 88, 0.60);
    cloud(ctx, -40, H - 120 - 96, 210, 96, 0.62);
    cloud(ctx, W + 30 - 220, H + 16 - 100, 220, 100, 0.72);
  }

  function drawCardBase(ctx) {
    // 그림자
    ctx.save();
    ctx.shadowColor = 'rgba(150,100,130,.42)';
    ctx.shadowBlur = 44; ctx.shadowOffsetY = 26;
    rr(ctx, 34, 34, 1012, 1282, 46); ctx.fillStyle = '#FFFDF8'; ctx.fill();
    ctx.restore();

    // 카드 그라데이션
    const g = ctx.createLinearGradient(0, 34, 0, 1316);
    g.addColorStop(0, '#FFFDF8'); g.addColorStop(0.40, '#FFF9F2'); g.addColorStop(1, '#F2FBF5');
    rr(ctx, 34, 34, 1012, 1282, 46); ctx.fillStyle = g; ctx.fill();

    // 카드 안쪽(밴드 + 구름 + 별)
    ctx.save();
    rr(ctx, 34, 34, 1012, 1282, 46); ctx.clip();
    const bx = 37, by = 37, bw = 1006, bh = 236;
    ctx.save();
    ctx.beginPath(); ctx.rect(bx, by, bw, bh); ctx.clip();
    radial(ctx, bx + bw, by, 430, 200, '255,196,146', 0.62, 0.68);
    radial(ctx, bx, by, 360, 190, '206,186,255', 0.48, 0.66);
    const bg = ctx.createLinearGradient(0, by, 0, by + bh);
    bg.addColorStop(0, 'rgba(255,240,226,.85)'); bg.addColorStop(1, 'rgba(255,253,248,0)');
    ctx.fillStyle = bg; ctx.fillRect(bx, by, bw, bh);
    ctx.restore();
    cloud(ctx, 773, 43, 150, 70, 0.55);
    cloud(ctx, 19, 141, 132, 62, 0.50);
    star(ctx, 441, 55, 20, 20, '#FFC24A');
    star(ctx, 485, 81, 13, 13, '#FFB7D2');
    star(ctx, 1001, 187, 16, 16, '#9FD4FF');
    ctx.restore();

    // 테두리
    rr(ctx, 35.5, 35.5, 1009, 1279, 44.5);
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.stroke();
  }

  /* ---------- 헤더 ---------- */
  function drawHero(ctx, G, A) {
    // 워드마크
    star(ctx, 79, 72, 15, 15, '#FFB13B');
    {
      const f = pf(800, 14.5);
      const base = baseInBox(f, 71, 17);
      const ls = 14.5 * 0.15;
      ctx.font = f; ctx.fillStyle = '#E2623F'; ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
      let x = 102;
      setLS(ctx, ls); ctx.fillText('LEADERS CHAEUM', x, base);
      x += ctx.measureText('LEADERS CHAEUM').width + 8;
      setLS(ctx, 0); ctx.fillStyle = '#F2AE93';
      ctx.fillText('·', x + 2, base);
      x += ctx.measureText('·').width + 4 + 8;
      ctx.fillStyle = '#E2623F'; setLS(ctx, ls); ctx.fillText('MONTHLY REPORT', x, base);
      setLS(ctx, 0);
    }

    // 타이틀
    {
      const s = 52, lh = 59.28, ls = -0.015 * s;
      const f = jf(s);
      const base = baseInBox(f, 100, lh);
      const wA = tw(ctx, '우리 아이 ', f, ls);
      const wB = tw(ctx, '이번 달 성장', f, ls);
      const hlX = 79 + wA;
      const barY = 159.3 - 3 - 14;
      const bg = ctx.createLinearGradient(hlX - 2, 0, hlX + wB + 2, 0);
      bg.addColorStop(0, 'rgba(255,214,120,.75)');
      bg.addColorStop(1, 'rgba(255,170,190,.65)');
      rr(ctx, hlX - 2, barY, wB + 4, 14, 8); ctx.fillStyle = bg; ctx.fill();
      txt(ctx, '우리 아이 ', 79, base, f, INK, 'left', ls);
      txt(ctx, '이번 달 성장', hlX, base, f, '#E9512B', 'left', ls);
      txt(ctx, ' 리포트', hlX + wB, base, f, INK, 'left', ls);
    }

    // 학생 칩
    {
      const t1 = G.suffix ? `${G.name} ${G.suffix}` : G.name;
      const t2 = '·';
      const t3 = G.monthLabel;
      const maxW = 744;
      const chipW = (s) => {
        const f = pf(800, s), ls = -0.01 * s;
        return 4 + 8 + 32 + 10 + tw(ctx, t1, f, ls) + 10 + tw(ctx, t2, f, ls) + 10 + tw(ctx, t3, f, ls) + 18;
      };
      let cs = 19;
      while (cs > 14.5 && chipW(cs) > maxW) cs -= 0.5;
      const f = pf(800, cs), ls = -0.01 * cs;
      const cw = chipW(cs);
      const chY = 174.3, chH = 46;
      const w1 = tw(ctx, t1, f, ls), w2 = tw(ctx, t2, f, ls);
      ctx.save();
      ctx.shadowColor = 'rgba(190,120,110,.30)'; ctx.shadowBlur = 18; ctx.shadowOffsetY = 10;
      rr(ctx, 79, chY, cw, chH, 23); ctx.fillStyle = '#fff'; ctx.fill();
      ctx.restore();
      rr(ctx, 80, chY + 1, cw - 2, chH - 2, 22);
      ctx.strokeStyle = '#FFE2D2'; ctx.lineWidth = 2; ctx.stroke();

      // 아바타
      const ax = 79 + 2 + 8, ay = chY + (chH - 32) / 2;
      const ag = linGrad(ctx, 140, ax, ay, 32, 32, [[0, '#FFC97A'], [1, '#FF9E6B']]);
      ctx.beginPath(); ctx.arc(ax + 16, ay + 16, 16, 0, Math.PI * 2); ctx.fillStyle = ag; ctx.fill();
      const fAva = jf(17);
      txt(ctx, G.avatarChar, ax + 16, baseAtCenter(fAva, ay + 16), fAva, '#fff', 'center');

      const base = baseAtCenter(f, chY + chH / 2);
      let x = 79 + 2 + 8 + 32 + 10;
      txt(ctx, t1, x, base, f, '#4A3A36', 'left', ls); x += w1 + 10;
      txt(ctx, t2, x, base, f, '#E8B7A6', 'left', ls); x += w2 + 10;
      txt(ctx, t3, x, base, f, '#4A3A36', 'left', ls);
    }

    // 코니 배지
    {
      const bx = 839, by = 69, bs = 156;
      const cx = bx + bs / 2, cy = by + bs / 2;
      ctx.save();
      ctx.shadowColor = 'rgba(190,120,150,.55)'; ctx.shadowBlur = 30; ctx.shadowOffsetY = 16;
      ctx.beginPath(); ctx.arc(cx, cy, bs / 2, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill();
      ctx.restore();
      // 안쪽 원 (지름 144)
      const g = linGrad(ctx, 160, bx + 6, by + 6, 144, 144, [[0, '#FFE7D2'], [0.52, '#FFD6E4'], [1, '#D9E8FF']]);
      ctx.beginPath(); ctx.arc(cx, cy, 72, 0, Math.PI * 2); ctx.fillStyle = g; ctx.fill();
      // 코니 (disc 안쪽으로 클립)
      if (A) {
        ctx.save();
        ctx.beginPath(); ctx.arc(cx, cy, 72, 0, Math.PI * 2); ctx.clip();
        const iw = 124, ih = iw * A.naturalHeight / A.naturalWidth;
        const ix = cx - iw / 2, iy = (by + bs - 6 + 16) - ih;  // bottom:-16 (패딩박스 기준)
        ctx.shadowColor = 'rgba(160,100,120,.22)'; ctx.shadowBlur = 6; ctx.shadowOffsetY = 4;
        ctx.drawImage(A, ix, iy, iw, ih);
        ctx.restore();
      }
      // 흰 테두리 6px
      ctx.beginPath(); ctx.arc(cx, cy, 75, 0, Math.PI * 2);
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 6; ctx.stroke();

      // 이름표
      const ft = jf(14.5);
      const label = '코니 마스코트';
      const lw = tw(ctx, label, ft, 0);
      const pw = lw + 24 + 4;
      const px = cx - pw / 2, py = 233 - 28;
      ctx.save();
      ctx.shadowColor = 'rgba(190,110,140,.45)'; ctx.shadowBlur = 14; ctx.shadowOffsetY = 8;
      rr(ctx, px, py, pw, 28, 14); ctx.fillStyle = '#fff'; ctx.fill();
      ctx.restore();
      rr(ctx, px + 1, py + 1, pw - 2, 26, 13);
      ctx.strokeStyle = '#FFD9E6'; ctx.lineWidth = 2; ctx.stroke();
      txt(ctx, label, cx, baseAtCenter(ft, py + 14), ft, '#D2557B', 'center');

      // 반짝이
      star(ctx, 971, 65, 26, 26, '#FFC24A', ['rgba(220,160,40,.35)', 5, 3]);
    }
  }

  /* ---------- 블록 공통 ---------- */
  function drawBlock(ctx, x, y, w, h, tintTo) {
    const g = ctx.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, '#FFFFFF'); g.addColorStop(1, tintTo);
    ctx.save();
    ctx.shadowColor = 'rgba(150,100,130,.30)';
    ctx.shadowBlur = 26; ctx.shadowOffsetY = 14;
    rr(ctx, x, y, w, h, 32); ctx.fillStyle = g; ctx.fill();
    ctx.restore();
    rr(ctx, x + 1, y + 1, w - 2, h - 2, 31);
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke();
  }

  function drawBh(ctx, y, icon, iconBg, title, sub) {
    rr(ctx, 109, y, 46, 46, 15); ctx.fillStyle = iconBg; ctx.fill();
    const fe = pf(400, 24);
    ctx.font = fe; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#3A2C26';
    ctx.fillText(icon, 109 + 23, y + 23 + 1);
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    const ft = jf(28);
    txt(ctx, title, 167, baseAtCenter(ft, y + 23), ft, INK);
    if (sub) {
      const fs = pf(700, 14);
      txt(ctx, sub, CRIGHT, baseAtCenter(fs, y + 23), fs, '#B4A29A', 'right');
    }
  }

  function pbar(ctx, x, y, w, pct, c1, c2, h) {
    h = h || 16;
    rr(ctx, x, y, w, h, h / 2); ctx.fillStyle = '#F1ECE8'; ctx.fill();
    const fw = clamp(w * pct / 100, 0, w);
    if (fw < 0.75) return;
    ctx.save();
    rr(ctx, x, y, w, h, h / 2); ctx.clip();
    const g = ctx.createLinearGradient(x, 0, x + w, 0);
    g.addColorStop(0, c1); g.addColorStop(1, c2);
    rr(ctx, x, y, fw, h, Math.min(h / 2, fw / 2)); ctx.fillStyle = g; ctx.fill();
    if (fw > 46) { rr(ctx, x + 9, y + (h - 6) / 2, 32, 3, 1.5); ctx.fillStyle = 'rgba(255,255,255,.6)'; ctx.fill(); }
    ctx.restore();
  }

  /* ---------- 1. 이번 달 숙제 ---------- */
  function drawHw(ctx, G, L) {
    const P = L.P, B = L.hw;
    drawBlock(ctx, CX0, B.y, CW, B.h, '#FFFCF7');
    const bhY = B.y + 2 + P.padT;
    drawBh(ctx, bhY, '✅', '#FFEBDC', '이번 달 숙제', G.hwT > 0 ? '이번 달 완료율' : '');
    const gy = bhY + 46 + P.hwGap;
    const fb = pf(800, 46), fsp = pf(800, 22), fl = pf(800, 16.5);

    // 라벨
    ctx.beginPath(); ctx.arc(109 + 4, gy + 10, 4, 0, Math.PI * 2); ctx.fillStyle = '#FFA36C'; ctx.fill();
    txt(ctx, '숙제 완료', 109 + 15, baseAtCenter(fl, gy + 10), fl, '#7A6559');

    // 큰 숫자: 90%  ·  18 / 20 완료
    const numTop = gy + HW_LABEL_LH + P.avalGap;
    const base = baseInBox(fb, numTop, HW_NUM_LH);
    const lsB = -0.02 * 46, lsS = -0.02 * 22;
    let x = 109;
    x += drawNum(ctx, G.hwText, x, base, fb, INK, lsB) + 12;
    drawNum(ctx, G.hwSub, x, base, fsp, '#D2552F', lsS);

    // 진행 바 (한 줄 가득)
    pbar(ctx, 109, numTop + HW_NUM_LH + P.pbarGap, 862, G.hwPct, '#FFC792', '#FF9A62', HW_BAR_H);
  }

  /* ---------- 2. 이번 달 교재 ---------- */
  const BOOK_THEME = {
    pamus: { bg: '#E6F8EF', bd: '#C8EEDB', tx: '#1B7B52', ck: '#2AA873' },
    holic: { bg: '#FDEAF2', bd: '#F7C9DC', tx: '#B23A6E', ck: '#E05A92' },
    custom: { bg: '#EEF0FF', bd: '#D8DCFF', tx: '#4A55A8', ck: '#6C7BE0' },
  };

  function drawBooks(ctx, G, L) {
    const P = L.P, B = L.books, U = L.booksData;
    drawBlock(ctx, CX0, B.y, CW, B.h, '#F8FBFF');
    const bhY = B.y + 2 + P.padT;
    const n = G.books.length;
    drawBh(ctx, bhY, '📚', '#E4F0FF', '이번 달 교재', n ? `${n}권` : '');
    const ry = bhY + 46 + P.booksGap;
    if (!n) {
      const f = pf(700, 19);
      txt(ctx, '이번 달 교재를 선택해 보세요', 109, baseAtCenter(f, ry + PILL_H / 2), f, '#C4B4AC');
      return;
    }
    U.rows.forEach((row, ri) => {
      const y = ry + ri * (PILL_H + PILL_ROW_GAP);
      let x = 109;
      row.forEach((p) => {
        const T = BOOK_THEME[p.brand] || BOOK_THEME.custom;
        rr(ctx, x, y, p.w, PILL_H, PILL_H / 2); ctx.fillStyle = T.bg; ctx.fill();
        rr(ctx, x + 1, y + 1, p.w - 2, PILL_H - 2, PILL_H / 2 - 1);
        ctx.strokeStyle = T.bd; ctx.lineWidth = 2; ctx.stroke();
        // 체크 원
        const ccx = x + 16 + 17, ccy = y + PILL_H / 2;
        ctx.beginPath(); ctx.arc(ccx, ccy, 17, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill();
        ctx.save();
        ctx.translate(ccx - 9, ccy - 9); ctx.scale(18 / 24, 18 / 24);
        ctx.strokeStyle = T.ck; ctx.lineWidth = 4;
        ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        ctx.stroke(CHECK_PATH);
        ctx.restore();
        const ft = pf(800, U.s);
        txt(ctx, p.text, x + 60, baseAtCenter(ft, ccy) + 0.5, ft, T.tx, 'left', -0.01 * U.s);
        x += p.w + PILL_GAP;
      });
    });
  }

  /* ---------- 3. 플레이그라운드 & 영단어 ---------- */
  function drawTile(ctx, x, y, w, h, bg, border) {
    rr(ctx, x, y, w, h, 24); ctx.fillStyle = bg; ctx.fill();
    rr(ctx, x + 1, y + 1, w - 2, h - 2, 23); ctx.strokeStyle = border; ctx.lineWidth = 2; ctx.stroke();
  }

  function drawDonut(ctx, cx, cy, pct) {
    const R = 35.65, LW = 11.5;
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.strokeStyle = '#D6F0E2'; ctx.lineWidth = LW; ctx.stroke();
    if (pct > 0) {
      ctx.save();
      ctx.lineCap = 'round'; ctx.strokeStyle = '#3CB985'; ctx.lineWidth = LW;
      ctx.beginPath();
      const a0 = -Math.PI / 2;
      ctx.arc(cx, cy, R, a0, a0 + Math.PI * 2 * (pct / 100));
      ctx.stroke();
      ctx.restore();
    }
    const f = pf(800, 23);
    txt(ctx, pct + '%', cx, baseAtCenter(f, cy + 1.15), f, '#1E8C64', 'center');
  }

  function drawPlay(ctx, G, L) {
    const P = L.P, B = L.play;
    drawBlock(ctx, CX0, B.y, CW, B.h, '#FBF9FF');
    const bhY = B.y + 2 + P.padT;
    drawBh(ctx, bhY, '🎮', '#FFEBDC', '플레이그라운드 & 영단어', '채움 플레이그라운드');
    const gy = bhY + 46 + P.playGap;
    const th = P.tileH;
    const unit = (862 - 28) / 3.32;
    const colA = unit, colB = unit * 1.32, colC = unit;
    const ax = 109, bx = ax + colA + 14, cx = bx + colB + 14;

    /* ── 타일 A: 월간 참여 */
    drawTile(ctx, ax, gy, colA, th, '#FFF3E6', '#FFE2C6');
    {
      const ix = ax + 2 + 18, iw = colA - 4 - 36;
      const fL = pf(800, 15.5), fB = pf(800, 40), fU = pf(800, 18), fSub = pf(700, 15);
      const lhL = 19, lhB = 46.4, lhSub = 18;
      const hasSub = !!G.playSub;
      const ch = lhL + 4 + lhB + (hasSub ? 4 + lhSub : 0);
      let y = gy + (th - ch) / 2;
      txt(ctx, '월간 참여', ix, baseAtCenter(fL, y + lhL / 2), fL, '#8E7C72'); y += lhL + 4;
      const base = baseInBox(fB, y, lhB);
      let x = ix;
      x += drawNum(ctx, String(G.playCount), x, base, fB, INK, -0.02 * 40) + 5;
      txt(ctx, '회', x, base, fU, '#8E7C72', 'left', -0.02 * 18);
      y += lhB + 4;
      if (hasSub) {
        let fs = 15, fsub = fSub;
        let wS = tw(ctx, G.playSub, fsub, 0);
        while (wS > iw && fs > 11) { fs -= 1; fsub = pf(700, fs); wS = tw(ctx, G.playSub, fsub, 0); }
        if (wS > iw) {
          let s = G.playSub; while (s.length > 1 && tw(ctx, s + '…', fsub, 0) > iw) s = s.slice(0, -1);
          txt(ctx, s + '…', ix, baseAtCenter(fsub, y + lhSub / 2), fsub, '#A8948A');
        } else {
          txt(ctx, G.playSub, ix, baseAtCenter(fsub, y + lhSub / 2), fsub, '#A8948A');
        }
      }
    }

    /* ── 타일 B: 평균 정답률 + 도넛 */
    drawTile(ctx, bx, gy, colB, th, '#EAF8F1', '#CFEEDD');
    {
      const ix = bx + 2 + 16, iw = colB - 4 - 32;   // 295.6
      const fL = pf(800, 15.5);
      const label = '평균 정답률';
      const labelW = tw(ctx, label, fL, 0);
      // 도우미 문구
      let dText = '', dArrow = '', neutral = false;
      if (G.delta !== null) {
        if (G.delta > 0) { dText = `지난달 대비 +${G.delta}%`; dArrow = '↑'; }
        else if (G.delta < 0) { dText = `지난달 대비 ${G.delta}%`; dArrow = '↓'; neutral = true; }
        else { dText = '지난달 대비 0%'; neutral = true; }
      }
      let ds = 14.5;
      const deltaW = (s) => {
        const fd = pf(800, s);
        let w = 3 + 24 + numWidth(ctx, dText, fd, -0.01 * s);
        if (dArrow) w += 4 + tw(ctx, dArrow, pf(800, Math.min(s, 14)), 0);
        return w;
      };
      while (ds > 11 && deltaW(ds) > iw) ds -= 0.5;
      const hasDelta = !!dText;
      const deltaWv = hasDelta ? deltaW(ds) : 0;
      const pinfoW = Math.max(labelW, deltaWv);
      const total = 92 + 14 + pinfoW;
      const x0 = ix + (iw - total) / 2;
      const donutX = x0, donutY = gy + (th - 92) / 2;
      drawDonut(ctx, donutX + 46, donutY + 46, G.acc);

      const ph = hasDelta ? 19 + 6 + 31 : 19;
      const py = gy + (th - ph) / 2;
      const px = x0 + 92 + 14;
      txt(ctx, label, px, baseAtCenter(fL, py + 19 / 2), fL, '#3C7A62');
      if (hasDelta) {
        const dy = py + 19 + 6;
        const bw = deltaWv;
        rr(ctx, px, dy, bw, 31, 15.5); ctx.fillStyle = '#fff'; ctx.fill();
        rr(ctx, px + 0.75, dy + 0.75, bw - 1.5, 31 - 1.5, 14.75);
        ctx.strokeStyle = neutral ? '#E5DDD8' : '#BFE7D3'; ctx.lineWidth = 1.5; ctx.stroke();
        const fd = pf(800, ds);
        const col = neutral ? '#8E7C72' : '#1E8C64';
        const base = baseAtCenter(fd, dy + 15.5);
        let tx = px + 1.5 + 12;
        tx += drawNum(ctx, dText, tx, base, fd, col, -0.01 * ds) + 4;
        if (dArrow) txt(ctx, dArrow, tx, base, pf(800, Math.min(ds, 14)), col, 'left', 0);
      }
    }

    /* ── 타일 C: 이번 달 배지 */
    drawTile(ctx, cx, gy, colC, th, '#F4EEFF', '#E4D8FF');
    {
      const ix = cx + 2 + 18, iw = colC - 4 - 36;   // 211.2
      const fL = pf(800, 15.5);
      const lhL = 19, pillH = 40, lhSub = 18;
      const bd = G.badge;
      const hasBadge = !!(bd.emoji || bd.main || bd.sm);
      const hasSub = !!G.badgeSub;
      const ch = lhL + (hasBadge ? 5 + pillH : 0) + (hasSub ? 4 + lhSub : 0);
      let y = gy + (th - ch) / 2;
      txt(ctx, '이번 달 배지', ix, baseAtCenter(fL, y + lhL / 2), fL, '#8E7C72');
      y += lhL + 5;

      if (hasBadge) {
        rr(ctx, ix, y, iw, pillH, 20); ctx.fillStyle = '#fff'; ctx.fill();
        rr(ctx, ix + 1, y + 1, iw - 2, pillH - 2, 19);
        ctx.strokeStyle = '#E0D0FF'; ctx.lineWidth = 2; ctx.stroke();
        const ccy = y + pillH / 2;
        const inner = iw - 4 - 28;   // 좌우 border 2 + padding 14
        const meas = (k) => {
          const fm = jf(21 * k), fsm = pf(400, 14.5 * k);
          let w = 0;
          if (bd.emoji) w += tw(ctx, bd.emoji, fm, 0);
          if (bd.main) w += (bd.emoji ? 6 : 0) + tw(ctx, bd.main, fm, 0);
          if (bd.sm) w += (bd.main || bd.emoji ? 6 + 2 : 0) + tw(ctx, bd.sm, fsm, 0);
          return w;
        };
        let k = 1;
        while (k > 0.62 && meas(k) > inner) k -= 0.03;
        const fm = jf(21 * k), fsm = pf(400, 14.5 * k);
        let bx2 = ix + 2 + 14;
        if (bd.emoji) { bx2 += txt(ctx, bd.emoji, bx2, baseAtCenter(fm, ccy + 0.5), fm, '#6A4FBF') + 6; }
        if (bd.main) { bx2 += txt(ctx, bd.main, bx2, baseAtCenter(fm, ccy + 0.5), fm, '#6A4FBF') + (bd.sm ? 8 : 0); }
        if (bd.sm) txt(ctx, bd.sm, bx2, baseAtCenter(fsm, ccy), fsm, '#9A85C9');
      }
      if (hasSub) {
        let fs = 15;
        while (fs > 10.5 && tw(ctx, G.badgeSub, pf(700, fs), 0) > iw) fs -= 0.5;
        const fsub = pf(700, fs);
        let s = G.badgeSub;
        if (tw(ctx, s, fsub, 0) > iw) { while (s.length > 1 && tw(ctx, s + '…', fsub, 0) > iw) s = s.slice(0, -1); s += '…'; }
        txt(ctx, s, ix, baseAtCenter(fsub, y + pillH + 4 + lhSub / 2), fsub, '#A8948A');
      }
    }
  }

  /* ---------- 4. 한 줄 칭찬 ---------- */
  function drawPraise(ctx, G, L, A) {
    const P = L.P, B = L.praise, PR = L.praiseData;
    drawBlock(ctx, CX0, B.y, CW, B.h, '#FFFCF6');
    const bhY = B.y + 2 + P.padT;
    drawBh(ctx, bhY, '💬', '#EFE7FF', '코니 & 선생님의 한 줄 칭찬', '이번 달 하이라이트');
    const qy = bhY + 46 + P.praiseGap;
    const qh = PR.quoteH;

    // 말풍선 박스
    const g = ctx.createLinearGradient(0, qy, 0, qy + qh);
    g.addColorStop(0, '#FFF8EE'); g.addColorStop(1, '#FFF4E6');
    rr(ctx, 109, qy, 862, qh, 26); ctx.fillStyle = g; ctx.fill();
    rr(ctx, 110, qy + 1, 860, qh - 2, 25); ctx.strokeStyle = '#FFE8CE'; ctx.lineWidth = 2; ctx.stroke();

    // 코니 아바타
    const ax = 135, ay = qy + 2 + P.quotePadT;
    const acx = ax + 31, acy = ay + 31;
    ctx.save();
    ctx.shadowColor = 'rgba(190,120,140,.45)'; ctx.shadowBlur = 14; ctx.shadowOffsetY = 8;
    ctx.beginPath(); ctx.arc(acx, acy, 31, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill();
    ctx.restore();
    const ag = linGrad(ctx, 160, ax + 3, ay + 3, 56, 56, [[0, '#FFE3CB'], [1, '#FFCBDD']]);
    ctx.beginPath(); ctx.arc(acx, acy, 28, 0, Math.PI * 2); ctx.fillStyle = ag; ctx.fill();
    if (A) {
      ctx.save();
      ctx.beginPath(); ctx.arc(acx, acy, 28, 0, Math.PI * 2); ctx.clip();
      const iw = 58, ih = iw * A.naturalHeight / A.naturalWidth;
      const ix = acx - iw / 2, iy = (ay + 62 + 9) - ih;
      ctx.drawImage(A, ix, iy, iw, ih);
      ctx.restore();
    }
    ctx.beginPath(); ctx.arc(acx, acy, 29.5, 0, Math.PI * 2);
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.stroke();

    // 본문 (리치 텍스트 줄바꿈)
    const ps = PR.ps, lh = PR.lineH;
    const fB = pf(800, ps), fM = pf(500, ps), ls = -0.015 * ps;
    const tx0 = 213, tw0 = 732;
    let ly = ay;
    const isEmpty = PR.lines.every((ln) => !ln.units.length);
    if (isEmpty) {
      txt(ctx, '이번 달 칭찬 한 줄을 적어 보세요', tx0, baseInBox(fM, ly, lh), fM, '#CDBDB4', 'left', ls);
      ly += lh;
    } else {
      for (const line of PR.lines) {
        const base = baseInBox(fM, ly, lh);
        let cx = tx0;
        ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
        setLS(ctx, ls);
        for (const u of line.units) {
          ctx.font = u.b ? fB : fM;
          ctx.fillStyle = u.b ? '#D2552F' : '#46362F';
          ctx.fillText(u.t, cx, base);
          cx += u.w;
        }
        setLS(ctx, 0);
        ly += lh;
      }
    }

    // 서명
    const fs = pf(800, 17.5);
    const signY = ly + QBODY_SIGN_GAP;
    txt(ctx, '— 코니 & 선생님', tx0 + tw0 - tw(ctx, '— 코니 & 선생님', fs, 0), baseInBox(fs, signY, QSIGN_LH), fs, '#A8856E');
  }

  /* ---------- 하단 푸터 ---------- */
  function drawFooter(ctx) {
    const f1 = pf(700, 15), f2 = pf(600, 12.5);
    const ls1 = 0.005 * 15, ls2 = 0.02 * 12.5;
    const t1 = '개인 맞춤 월간 성장 리포트 · 외부 비공개';
    const t2 = '© 2027 리더스채움학원 · CHAEUM STUDIOS';
    const w1 = tw(ctx, t1, f1, ls1), icon = 14, gap = 7;
    const total = icon + gap + w1;
    const x0 = 540 - total / 2;
    ctx.save();
    ctx.translate(x0, 1254.5); ctx.scale(14 / 24, 14 / 24);
    ctx.fillStyle = '#C6B3A8'; ctx.fill(LOCK_PATH);
    ctx.restore();
    txt(ctx, t1, x0 + icon + gap, baseAtCenter(f1, 1253 + 9), f1, '#8B7A70', 'left', ls1);
    const w2 = tw(ctx, t2, f2, ls2);
    txt(ctx, t2, 540 - w2 / 2, baseAtCenter(f2, 1276 + 7.5), f2, '#B2A099', 'left', ls2);
  }

  /* ---------- 카드 전체 ---------- */
  function drawCard(ctx, G, L, A) {
    ctx.save();
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
    drawStage(ctx);
    drawDeco(ctx);
    drawCardBase(ctx);
    drawHero(ctx, G, A);
    drawHw(ctx, G, L);
    drawBooks(ctx, G, L);
    drawPlay(ctx, G, L);
    drawPraise(ctx, G, L, A);
    drawFooter(ctx);
    ctx.restore();
  }

  /* =====================================================================
     7. 미리보기 렌더 · 저장
     ===================================================================== */
  let cardCanvas, pctx;
  let rafPending = false;

  function renderNow() {
    if (!assetsReady || !cardCanvas) return;
    if (!ui.curStudentId) return;
    const G = readForm();
    const L = computeLayout(G);
    pctx.setTransform(1, 0, 0, 1, 0, 0);
    pctx.clearRect(0, 0, W, H);
    drawCard(pctx, G, L, conyImg);
    updateCalcs(G);
    return { G: G, L: L };
  }

  function scheduleRender() {
    if (rafPending) return;
    rafPending = true;
    requestAnimationFrame(() => { rafPending = false; renderNow(); });
  }

  function updateCalcs(G) {
    const h = $('hwCalc');
    if (h) h.textContent = G.hwT > 0 ? G.hwPct + '%' : '—';
    const cnt = $('praiseCnt');
    if (cnt) cnt.textContent = $('fPraise').value.length + ' / 200';
  }

  function sanitizeForFile(s) {
    return String(s == null ? '' : s)
      .replace(/\*\*/g, ' ')
      .replace(/\*/g, '')
      .replace(/[\\/:?"<>|\u0000-\u001f]/g, ' ')
      .replace(/\s+/g, ' ')
      .replace(/^[. ]+|[. ]+$/g, '')
      .slice(0, 40)
      .trim();
  }

  function buildFileName(G) {
    const n = sanitizeForFile(G.name) || '학생';
    return '월간리포트_' + n + '_' + G.monthKey + '.png';
  }

  async function renderExportCanvas() {
    await ensureAssets();
    const G = readForm();
    const L = computeLayout(G);
    const oc = document.createElement('canvas');
    oc.width = 2160; oc.height = 2700;
    const octx = oc.getContext('2d');
    octx.scale(2, 2);
    drawCard(octx, G, L, conyImg);
    return { oc: oc, G: G, name: buildFileName(G) };
  }

  function canvasToBlob(canvas) {
    return new Promise((resolve, reject) => {
      if (canvas.toBlob) {
        canvas.toBlob((b) => { if (b) resolve(b); else reject(new Error('PNG 생성 실패')); }, 'image/png');
      } else {
        try {
          const url = canvas.toDataURL('image/png');
          const bin = atob(url.split(',')[1]);
          const arr = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
          resolve(new Blob([arr], { type: 'image/png' }));
        } catch (e) { reject(e); }
      }
    });
  }

  function triggerDownload(blob, name) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = name; a.rel = 'noopener';
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { a.remove(); URL.revokeObjectURL(url); }, 30000);
  }

  let busy = false;
  async function doSave() {
    if (busy) return;
    if (!ui.curStudentId) { toast('먼저 학생을 추가해 주세요'); return; }
    busy = true;
    const b1 = $('btnSave'), b2 = $('btnSaveM');
    const o1 = b1 ? b1.innerHTML : '', o2 = b2 ? b2.textContent : '';
    if (b1) { b1.classList.add('busy'); b1.disabled = true; const l = $('btnSaveLbl'); if (l) l.textContent = '만드는 중…'; }
    if (b2) { b2.classList.add('busy'); b2.disabled = true; b2.textContent = '만드는 중…'; }
    try {
      flushEditorSave();
      const { oc, name } = await renderExportCanvas();
      const blob = await canvasToBlob(oc);
      triggerDownload(blob, name);
      toast('✅ 저장했어요 · ' + name + ' (2160×2700)');
    } catch (e) {
      toast('⚠️ 저장에 실패했어요. 화면을 한 번 눌러 다시 시도해 주세요.');
    } finally {
      busy = false;
      if (b1) { b1.classList.remove('busy'); b1.disabled = false; b1.innerHTML = o1; }
      if (b2) { b2.classList.remove('busy'); b2.disabled = false; b2.textContent = o2; }
    }
  }

  async function doShare() {
    if (busy) return;
    if (!ui.curStudentId) return;
    busy = true;
    try {
      flushEditorSave();
      const { oc, name } = await renderExportCanvas();
      const blob = await canvasToBlob(oc);
      const file = new File([blob], name, { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: name, text: '우리 아이 월간 성장 리포트' });
        toast('📤 공유 창을 열었어요');
      } else {
        triggerDownload(blob, name);
        toast('✅ 저장했어요 · ' + name);
      }
    } catch (e) {
      if (!e || e.name !== 'AbortError') toast('⚠️ 공유를 열지 못했어요. PNG 저장을 눌러 주세요.');
    } finally {
      busy = false;
    }
  }

  /* =====================================================================
     8. 저장소 (localStorage) — 서버 전송 0 · 이 브라우저에만
     ===================================================================== */
  let saveTimer = null;

  function persistNow() {
    if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; }
    try { localStorage.setItem(DB_KEY, JSON.stringify(db)); } catch (e) { /* 저장 불가 환경이어도 화면은 계속 */ }
  }
  function scheduleSaveDB() {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => { saveTimer = null; try { localStorage.setItem(DB_KEY, JSON.stringify(db)); } catch (e) {} }, 120);
  }
  function flushSaveDB() { if (saveTimer) persistNow(); }
  window.addEventListener('beforeunload', flushSaveDB);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushSaveDB(); });

  function genId() { return 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }

  function emptyRec() {
    return { tb1: '', tb2: '', hwD: '', hwT: '', play: '', acc: '', delta: '', badge: '', badgeSub: '', praise: '', updatedAt: 0 };
  }
  function recKey(sid, mk) { return sid + '|' + mk; }
  function recOf(sid, mk) { return (sid && db.records[recKey(sid, mk)]) || null; }
  function ensureRec(sid, mk) {
    const k = recKey(sid, mk);
    if (!db.records[k]) db.records[k] = emptyRec();
    return db.records[k];
  }

  function normStudent(s) {
    s = s || {};
    return {
      id: String(s.id || genId()),
      name: String(s.name == null ? '' : s.name).replace(/\s+/g, ' ').trim().slice(0, 16),
      suffix: s.suffix === '' ? '' : '학생',
      cls: String(s.cls == null ? '' : s.cls).replace(/\s+/g, ' ').trim().slice(0, 16),
      sample: !!s.sample,
    };
  }

  function normRec(r) {
    r = r || {};
    const num = (v) => String(v == null ? '' : v).replace(/[^\d]/g, '').slice(0, 3);
    // 예전 버전(v1) 의 지금은 안 쓰는 칸(옛 기록)은 조용히 버리고, 교재·숙제·나머지만 남긴다
    let badge = String(r.badge == null ? '' : r.badge).slice(0, 24);
    let badgeSub = String(r.badgeSub == null ? '' : r.badgeSub).slice(0, 30);
    // 옛 배지 프리셋 '👑 완벽 출석왕!' 은 없어진 출석 칸과 한 묶음이라 조용히 비운다
    if (/출석왕/.test(badge)) { badge = ''; badgeSub = ''; }
    return {
      tb1: cleanBook(r.tb1), tb2: cleanBook(r.tb2),
      hwD: num(r.hwD), hwT: num(r.hwT), play: num(r.play).slice(0, 2), acc: num(r.acc),
      delta: String(r.delta == null ? '' : r.delta).replace(/[^\d+\-]/g, '').slice(0, 4),
      badge: badge,
      badgeSub: badgeSub,
      praise: String(r.praise == null ? '' : r.praise).slice(0, 200),
      updatedAt: Number(r.updatedAt) || 0,
    };
  }

  function isFilled(rec) {
    if (!rec) return false;
    return !!(
      String(rec.praise || '').trim() || String(rec.tb1 || '').trim() || String(rec.tb2 || '').trim() ||
      (+rec.hwT > 0) || (+rec.hwD > 0) ||
      String(rec.play || '').trim() !== '' || String(rec.acc || '').trim() !== '' || String(rec.badge || '').trim() !== ''
    );
  }
  function isBlankRec(rec) {
    if (!rec) return true;
    return !rec.hwD && !rec.hwT && !rec.play && !rec.acc && !rec.delta &&
      !String(rec.tb1 || '').trim() && !String(rec.tb2 || '').trim() &&
      !String(rec.badge || '').trim() && !String(rec.badgeSub || '').trim() && !String(rec.praise || '').trim();
  }

  function loadDB() {
    try {
      const raw = localStorage.getItem(DB_KEY);
      if (!raw) return false;
      const d = JSON.parse(raw);
      if (!d || !Array.isArray(d.students)) return false;
      const seen = new Set();
      const students = [];
      d.students.forEach((rawS) => {
        const s = normStudent(rawS);
        if (seen.has(s.id)) s.id = genId();
        seen.add(s.id);
        if (s.name) students.push(s);
      });
      const records = {};
      const src = (d.records && typeof d.records === 'object') ? d.records : {};
      Object.keys(src).forEach((k) => {
        const i = k.indexOf('|');
        if (i < 1) return;
        const sid = k.slice(0, i), mk = k.slice(i + 1);
        if (!seen.has(sid) || !MONTH_RE.test(mk)) return;
        const r = normRec(src[k]);
        if (!isBlankRec(r)) records[k] = r;
      });
      db = { v: 1, students: students, records: records };
      return true;
    } catch (e) { return false; }
  }

  function autoDeltaFor(sid, mk, accStr) {
    const prev = recOf(sid, shiftMonth(mk, -1));
    if (!prev) return null;
    const pa = intOrNull(prev.acc), ca = intOrNull(accStr);
    if (pa === null || ca === null) return null;
    return clamp(ca - pa, -100, 100);
  }

  function deltaTipText(sid, mk, rec) {
    const prev = recOf(sid, shiftMonth(mk, -1));
    const pa = prev ? intOrNull(prev.acc) : null;
    const ca = intOrNull(rec ? rec.acc : '');
    const manual = String((rec && rec.delta) || '').trim() !== '';
    if (pa === null) return '지난달 기록이 없어 자동 계산이 안 돼요 — 직접 적거나 비워 두세요';
    if (ca === null) return `지난달 정답률 ${pa}% — 이번 달 정답률을 넣으면 자동 계산돼요`;
    const d = clamp(ca - pa, -100, 100);
    const t = d > 0 ? `+${d}%` : `${d}%`;
    return `지난달 ${pa}% → 이번 달 ${ca}% = 자동 ${t}` + (manual ? ' (직접 입력이 우선)' : '');
  }

  /* ---- 샘플 학생: 첫 방문에만 보이고 🧹 샘플 지우기로 한 번에 삭제 ---- */
  const SAMPLE_STU = [
    { id: 's_sample1', name: '김*서', suffix: '학생', cls: '파닉스 A반', sample: true },
    { id: 's_sample2', name: '박*우', suffix: '학생', cls: '파닉스 A반', sample: true },
    { id: 's_sample3', name: '이*연', suffix: '학생', cls: '문법 B반', sample: true },
    { id: 's_sample4', name: '최*민', suffix: '학생', cls: '문법 B반', sample: true },
  ];

  function seedSamples() {
    const mk = ui.month, pm = shiftMonth(mk, -1);
    db.students = SAMPLE_STU.map((s) => normStudent(s));
    db.records = {};
    const put = (sid, m, rec) => { db.records[recKey(sid, m)] = normRec(Object.assign({ updatedAt: Date.now() }, rec)); };

    put('s_sample1', pm, { tb1: 'Sound Doctor Vol.2', hwD: '14', hwT: '16', play: '5', acc: '84', badge: '', badgeSub: '', praise: '이번 달도 **파닉스 소리**를 꾸준히 연습했어요!' });
    put('s_sample1', mk, { tb1: 'Sound Doctor Vol.3', hwD: '18', hwT: '20', play: '8', acc: '92', delta: '', badge: '🔥 꾸준상 도전 중!', badgeSub: '이번 달 5일 연속 복습하면 획득!', praise: '이번 달 **동사 표현**을 소리 내어 아주 자신 있게 읽었어요! 집에서도 하루 5분 복습 덕분에 정답률이 쑥쑥 올랐어요. 다음 달도 화이팅! ✨' });

    put('s_sample2', pm, { tb1: 'Pre Stella A2', hwD: '12', hwT: '16', play: '4', acc: '80', praise: '지난달도 열심히 따라와 줬어요!' });
    put('s_sample2', mk, { tb1: 'Pre Stella A3', tb2: 'OK Writing 2', hwD: '16', hwT: '18', play: '6', acc: '88', badge: '🎯 최다 정답상!', badgeSub: '이번 달 가장 많은 정답을 맞혔어요!', praise: '이번 달 **문법 규칙**을 스스로 정리하며 문제를 척척 풀어 냈어요! 틀린 문제도 끝까지 다시 풀어 보는 모습이 정말 멋졌어요. ✨' });

    put('s_sample3', pm, { tb1: 'ARISTOS Grammar A2', hwD: '10', hwT: '10', play: '6', acc: '90', praise: '차분하게 끝까지 해내는 모습이 좋아요!' });
    put('s_sample3', mk, { tb1: 'ARISTOS Grammar A3', tb2: 'Holic Grammar 05', hwD: '20', hwT: '20', play: '10', acc: '95', badge: '🚀 급성장상!', badgeSub: '지난달보다 정답률이 쑥쑥 올랐어요!', praise: '이번 달 **숙제를 한 번도 빠짐없이** 끝냈어요! 꾸준히 해 온 덕분에 정답률이 쑥쑥 올랐어요. 이 흐름 그대로 다음 달도 가요! ✨' });

    /* s_sample4 최*민: 이번 달 기록 없음 → ⏳ 입력전 */
  }

  /* =====================================================================
     9. 학생 기록장 (Tab 1)
     ===================================================================== */
  function ensureSelection() {
    if (!db.students.length) { ui.curStudentId = null; return; }
    if (!ui.curStudentId || !db.students.some((s) => s.id === ui.curStudentId)) ui.curStudentId = db.students[0].id;
  }

  function filteredStudents() {
    const q = ui.query.trim().toLowerCase();
    return db.students.filter((s) => {
      if (ui.filterClass !== 'ALL' && s.cls !== ui.filterClass) return false;
      if (q) {
        const hay = ((s.name || '') + ' ' + (s.cls || '')).toLowerCase();
        if (hay.indexOf(q) < 0) return false;
      }
      return true;
    });
  }

  function navList() {
    const f = filteredStudents();
    return f.length ? f : db.students;
  }

  function detailHtml(stu, rec) {
    const badges = BADGES.map((b) =>
      `<button type="button" class="qchip" data-act="badge-pick" data-badge="${esc(b.badge)}" data-sub="${esc(b.sub)}">${esc(b.badge)}</button>`
    ).join('');
    return `<div class="rd-grid">
      <div class="rd-2 full">
        <div class="field">
          <label>주 교재 <small>파머스 · 영어홀릭</small></label>
          <select class="inp det-sel det-tb" data-k="tb1" aria-label="주 교재">${bookOptionsHtml(true, false)}</select>
          <input class="inp det-tb-cus" data-k="tb1" type="text" maxlength="32" autocomplete="off" spellcheck="false" placeholder="교재 이름 직접 입력" hidden>
        </div>
        <div class="field">
          <label>부 교재 <small>선택</small></label>
          <select class="inp det-sel det-tb" data-k="tb2" aria-label="부 교재">${bookOptionsHtml(true, true)}</select>
          <input class="inp det-tb-cus" data-k="tb2" type="text" maxlength="32" autocomplete="off" spellcheck="false" placeholder="교재 이름 직접 입력" hidden>
        </div>
      </div>
      <div class="field">
        <label>지난달 대비 <small>비우면 자동 계산</small></label>
        <div class="num"><input class="inp det-in" data-k="delta" type="text" maxlength="4" value="${esc(rec.delta)}" placeholder="자동"><span>%</span></div>
        <p class="tip det-delta-tip">${esc(deltaTipText(stu.id, ui.month, rec))}</p>
      </div>
      <div class="field">
        <label>이번 달 배지</label>
        <input class="inp det-in" data-k="badge" type="text" maxlength="24" value="${esc(rec.badge)}" placeholder="예: 🔥 꾸준상 도전 중!">
        <div class="qchips">${badges}</div>
      </div>
      <div class="field">
        <label>배지 아래 작은 문구 <small>비우면 표시 안 함</small></label>
        <input class="inp det-in" data-k="badgeSub" type="text" maxlength="30" value="${esc(rec.badgeSub)}">
      </div>
      <div class="field full">
        <label>코니 &amp; 선생님의 한 줄 칭찬 <span class="cnt det-praise-cnt">${(rec.praise || '').length} / 200</span></label>
        <textarea class="inp ta det-in" data-k="praise" rows="3" maxlength="200" placeholder="이번 달 아이가 잘한 점을 한두 문장으로 적어 주세요">${esc(rec.praise)}</textarea>
      </div>
      <div class="det-acts">
        <button type="button" class="btn mini go" data-act="go">🎨 카드 보기</button>
        <button type="button" class="btn mini danger" data-act="clear-month">🧽 이 학생 이 달 기록 비우기</button>
        <button type="button" class="btn mini danger" data-act="del">🗑 학생 삭제</button>
      </div>
    </div>`;
  }

  function buildRowHtml(stu) {
    const rec = recOf(stu.id, ui.month) || emptyRec();
    const filled = isFilled(rec);
    const badge = String(rec.badge || '').trim();
    const expanded = ui.expanded.has(stu.id);
    const nmSuffix = stu.suffix ? `<em>${esc(stu.suffix)}</em>` : '';
    const clsTag = `${esc(stu.cls || '')}${stu.sample ? '<i class="smp">샘플</i>' : ''}`;
    const inp = (k, val, label, max) =>
      `<input class="mi" data-k="${k}" type="text" inputmode="numeric" maxlength="${max || 3}" value="${esc(val)}" aria-label="${esc(label)}">`;
    const bookOpts1 = bookOptionsHtml(false, false);
    const bookOpts2 = bookOptionsHtml(false, true);
    return `<div class="rrow${stu.sample ? ' is-sample' : ''}${expanded ? ' open' : ''}" data-id="${esc(stu.id)}">
      <div class="rc rc-name">
        <span class="ava" aria-hidden="true">${esc(avatarChar(stu.name))}</span>
        <div class="nmeta">
          <b class="nm" title="${esc(stu.name)}">${esc(stu.name)}${nmSuffix}</b>
          <span class="cls-tag" title="${esc(stu.cls || '')}">${clsTag}</span>
        </div>
      </div>
      <div class="rc rc-hw"><span class="m-lbl">숙제</span><div class="frac2">${inp('hwD', rec.hwD, '완료한 숙제')}<i>/</i>${inp('hwT', rec.hwT, '전체 숙제')}</div></div>
      <div class="rc rc-books"><span class="m-lbl">교재</span>
        <div class="tb-stack">
          <select class="tb-sel" data-k="tb1" aria-label="주 교재">${bookOpts1}</select>
          <select class="tb-sel tb-slot2" data-k="tb2" aria-label="부 교재"${rec.tb1 ? '' : ' hidden'}>${bookOpts2}</select>
        </div>
      </div>
      <div class="rc rc-play"><span class="m-lbl">참여</span><div class="num2">${inp('play', rec.play, '월간 참여 횟수', 2)}<i>회</i></div></div>
      <div class="rc rc-acc"><span class="m-lbl">정답률</span><div class="num2">${inp('acc', rec.acc, '평균 정답률')}<i>%</i></div></div>
      <div class="rc rc-badge"><span class="m-lbl">배지</span><span class="b-sum${badge ? '' : ' mute'}" title="${esc(badge)}">${badge ? esc(badge) : '—'}</span></div>
      <div class="rc rc-state"><span class="st ${filled ? 'ok' : 'no'}" data-role="state">${filled ? '✅ 작성완료' : '⏳ 입력전'}</span></div>
      <div class="rc rc-act">
        <button type="button" class="btn mini go" data-act="go">🎨 카드 보기</button>
        <button type="button" class="btn mini more" data-act="more" aria-expanded="${expanded ? 'true' : 'false'}">${expanded ? '접기 ▴' : '자세히 ▾'}</button>
        <button type="button" class="btn mini del" data-act="del" aria-label="${esc(stu.name)} 삭제" title="학생 삭제">🗑</button>
      </div>
      <div class="rdetail"${expanded ? '' : ' hidden'}>${detailHtml(stu, rec)}</div>
    </div>`;
  }

  function updateRosterCounts() {
    const all = db.students;
    const filledN = all.filter((s) => isFilled(recOf(s.id, ui.month))).length;
    const sc = $('stuCount');
    if (sc) sc.textContent = `${all.length}명 · 작성완료 ${filledN}명`;
    const zipBtn = $('btnZip');
    if (zipBtn) {
      zipBtn.disabled = filledN === 0 || zipBusy;
      zipBtn.textContent = filledN ? `📦 완료된 카드 일괄 저장 (ZIP) · ${filledN}명` : '📦 완료된 카드 일괄 저장 (ZIP)';
    }
    const w = $('btnWipeSamples');
    if (w) w.hidden = !all.some((s) => s.sample);
  }

  function renderRoster() {
    const all = db.students;
    const classes = [];
    all.forEach((s) => { if (s.cls && classes.indexOf(s.cls) < 0) classes.push(s.cls); });
    if (ui.filterClass !== 'ALL' && classes.indexOf(ui.filterClass) < 0) ui.filterClass = 'ALL';

    const chips = [`<button type="button" class="cchip${ui.filterClass === 'ALL' ? ' on' : ''}" data-cls="ALL">전체 ${all.length}</button>`]
      .concat(classes.map((c) => {
        const n = all.filter((s) => s.cls === c).length;
        return `<button type="button" class="cchip${ui.filterClass === c ? ' on' : ''}" data-cls="${esc(c)}">${esc(c)} ${n}</button>`;
      }));
    $('clsChips').innerHTML = chips.join('');
    $('clsList').innerHTML = classes.map((c) => `<option value="${esc(c)}"></option>`).join('');

    const list = filteredStudents();
    const box = $('rosterList');
    const empty = $('rosterEmpty');
    if (!list.length) {
      box.innerHTML = '';
      empty.hidden = false;
      const b = empty.querySelector('b');
      if (b) b.textContent = all.length ? '조건에 맞는 학생이 없어요' : '아직 학생이 없어요';
    } else {
      empty.hidden = true;
      box.innerHTML = list.map(buildRowHtml).join('');
      decorateRosterBooks(box);
    }
    updateRosterCounts();
  }

  function updateRowSummary(row, sid) {
    const rec = recOf(sid, ui.month) || emptyRec();
    const filled = isFilled(rec);
    const st = row.querySelector('[data-role="state"]');
    if (st) { st.className = 'st ' + (filled ? 'ok' : 'no'); st.textContent = filled ? '✅ 작성완료' : '⏳ 입력전'; }
    const bSum = row.querySelector('.b-sum');
    if (bSum) {
      const b = String(rec.badge || '').trim();
      bSum.textContent = b || '—';
      bSum.className = 'b-sum' + (b ? '' : ' mute');
      bSum.title = b;
    }
    const tip = row.querySelector('.det-delta-tip');
    if (tip) tip.textContent = deltaTipText(sid, ui.month, rec);
    updateRosterCounts();
  }

  function pruneBlank(sid, mk) {
    const k = recKey(sid, mk);
    const r = db.records[k];
    if (r && isBlankRec(r)) delete db.records[k];
  }

  /* ---------- 교재 드롭다운 (기록장 행 · 자세히) ---------- */
  function setRowBookSelect(sel, v) {
    sel.querySelectorAll('option[data-dyn]').forEach((o) => o.remove());
    if (v && !BOOK_BRAND_OF.has(v)) {
      const o = document.createElement('option');
      o.value = v; o.textContent = '✏️ ' + v; o.setAttribute('data-dyn', '1');
      sel.insertBefore(o, sel.children[1] || null);
    }
    sel.value = v || '';
    sel.className = 'tb-sel' + (sel.dataset.k === 'tb2' ? ' tb-slot2' : '') + (v ? ' ' + bookCls(v) : ' is-empty');
    sel.title = v ? bookPillLabel(v) : (sel.dataset.k === 'tb2' ? '부 교재를 고르세요 (선택)' : '주 교재를 고르세요');
  }

  function syncDetBook(row, k, v) {
    const sel = row.querySelector('.rdetail select.det-tb[data-k="' + k + '"]');
    const ci = row.querySelector('.rdetail .det-tb-cus[data-k="' + k + '"]');
    const inputActive = !!(ci && !ci.hidden && document.activeElement === ci);
    const isCus = !!v && (!BOOK_BRAND_OF.has(v) || inputActive);
    if (sel) {
      sel.value = isCus ? CUSTOM_BOOK : (v || '');
      sel.classList.remove('b-pamus', 'b-holic', 'b-custom', 'has-val');
      if (v) { sel.classList.add(bookCls(v)); sel.classList.add('has-val'); }
    }
    if (ci) {
      ci.hidden = !isCus;
      if (isCus) { if (document.activeElement !== ci) ci.value = v; } else ci.value = '';
    }
  }

  function refreshRowBooks(row, sid, opts) {
    if (!row) return;
    const rec = recOf(sid, ui.month) || emptyRec();
    const v1 = cleanBook(rec.tb1), v2 = cleanBook(rec.tb2);
    row.querySelectorAll('.rc-books select.tb-sel').forEach((sel) => {
      setRowBookSelect(sel, sel.dataset.k === 'tb2' ? v2 : v1);
    });
    const slot2 = row.querySelector('.rc-books select[data-k="tb2"]');
    if (slot2) slot2.hidden = !v1;
    const skipK = opts && opts.skipK;
    if (skipK !== 'tb1') syncDetBook(row, 'tb1', v1);
    if (skipK !== 'tb2') syncDetBook(row, 'tb2', v2);
  }

  function decorateRosterBooks(scope) {
    scope.querySelectorAll('.rrow').forEach((row) => refreshRowBooks(row, row.dataset.id));
  }

  function applyBookSelect(row, sid, k, el) {
    const rec = ensureRec(sid, ui.month);
    const oldV = cleanBook(rec[k]);
    const isCusInput = el.classList.contains('det-tb-cus');
    const isDetSel = el.classList.contains('det-tb');
    let v = oldV;
    let skipK = null;
    if (isCusInput) {
      v = cleanBook(el.value);
    } else if (isDetSel) {
      if (el.value === CUSTOM_BOOK) {
        const ci = row.querySelector('.rdetail .det-tb-cus[data-k="' + k + '"]');
        if (ci) { ci.hidden = false; ci.focus(); v = cleanBook(ci.value); } else v = '';
        skipK = k;
      } else {
        v = cleanBook(el.value);
        const ci = row.querySelector('.rdetail .det-tb-cus[data-k="' + k + '"]');
        if (ci) { ci.hidden = true; ci.value = ''; }
      }
    } else {
      v = cleanBook(el.value);
    }
    if (v !== oldV) {
      rec[k] = v;
      rec.updatedAt = Date.now();
      pruneBlank(sid, ui.month);
      scheduleSaveDB();
    }
    refreshRowBooks(row, sid, skipK ? { skipK: skipK } : null);
    updateRowSummary(row, sid);
  }

  function onRosterInput(e) {
    const el = e.target.closest('[data-k]');
    if (!el) return;
    const row = el.closest('.rrow');
    if (!row) return;
    const sid = row.dataset.id;
    const k = el.dataset.k;
    if (k === 'tb1' || k === 'tb2') { applyBookSelect(row, sid, k, el); return; }
    const rec = ensureRec(sid, ui.month);
    let v = el.value;
    if (k === 'praise') v = v.slice(0, 200);
    else if (k === 'badge') v = v.slice(0, 24);
    else if (k === 'badgeSub') v = v.slice(0, 30);
    else if (k === 'delta') v = v.replace(/[^\d+\-]/g, '').slice(0, 4);
    else v = v.replace(/[^\d]/g, '').slice(0, 3);
    if (el.value !== v) el.value = v;
    rec[k] = v;
    rec.updatedAt = Date.now();
    if (k === 'praise') {
      const c = row.querySelector('.det-praise-cnt');
      if (c) c.textContent = v.length + ' / 200';
    }
    pruneBlank(sid, ui.month);
    scheduleSaveDB();
    updateRowSummary(row, sid);
  }

  function onRosterKey(e) {
    if (e.key !== 'Enter') return;
    const t = e.target;
    if (t.classList.contains('mi') || t.classList.contains('det-in') || t.classList.contains('det-tb-cus')) {
      if (t.tagName === 'TEXTAREA') return;
      e.preventDefault();
      t.blur();
    }
  }

  function onRosterClick(e) {
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    const row = btn.closest('.rrow');
    if (!row) return;
    const sid = row.dataset.id;
    const act = btn.dataset.act;
    if (act === 'go') { gotoCard(sid); return; }
    if (act === 'more') { toggleDetail(row, sid); return; }
    if (act === 'del') { deleteStudent(sid); return; }
    if (act === 'clear-month') { clearStudentMonth(sid); return; }
    if (act === 'badge-pick') { pickBadgeForRow(row, sid, btn.dataset.badge, btn.dataset.sub); return; }
  }

  function toggleDetail(row, sid) {
    const det = row.querySelector('.rdetail');
    const btn = row.querySelector('[data-act="more"]');
    if (!det) return;
    const open = det.hidden;
    det.hidden = !open;
    row.classList.toggle('open', open);
    if (open) ui.expanded.add(sid); else ui.expanded.delete(sid);
    if (btn) {
      btn.textContent = open ? '접기 ▴' : '자세히 ▾';
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    }
  }

  function pickBadgeForRow(row, sid, badge, sub) {
    const rec = ensureRec(sid, ui.month);
    rec.badge = badge || '';
    rec.badgeSub = sub || '';
    rec.updatedAt = Date.now();
    scheduleSaveDB();
    const bi = row.querySelector('[data-k="badge"]');
    const si = row.querySelector('[data-k="badgeSub"]');
    if (bi) bi.value = rec.badge;
    if (si) si.value = rec.badgeSub;
    updateRowSummary(row, sid);
  }

  function addStudentObj(name, cls) {
    const stu = normStudent({ id: genId(), name: name, suffix: '학생', cls: cls });
    db.students.push(stu);
    return stu;
  }

  function addSingleStudent() {
    const nameEl = $('addName'), clsEl = $('addCls');
    const name = nameEl.value.replace(/\s+/g, ' ').trim().slice(0, 16);
    const cls = clsEl.value.replace(/\s+/g, ' ').trim().slice(0, 16);
    if (!name) { toast('학생 이름(또는 별명)을 먼저 적어 주세요'); nameEl.focus(); return; }
    if (db.students.some((s) => s.name === name && (s.cls || '') === cls)) { toast(`이미 명단에 있는 학생이에요 · ${name}`); nameEl.focus(); return; }
    addStudentObj(name, cls);
    persistNow();
    nameEl.value = '';
    ui.query = ''; if ($('searchQ')) $('searchQ').value = '';
    ui.filterClass = 'ALL';
    renderRoster();
    if (!ui.curStudentId) { ensureSelection(); updateCardPanel(); }
    toast(`👧 ${name}${cls ? ' · ' + cls : ''} 추가했어요`);
    nameEl.focus();
  }

  function addBulkStudents() {
    const ta = $('bulkText');
    const raw = ta.value;
    if (!raw.trim()) { toast('붙여넣을 이름을 먼저 적어 주세요'); ta.focus(); return; }
    let added = 0, dup = 0;
    raw.split(/\r?\n/).forEach((line) => {
      const t = line.replace(/\s+/g, ' ').trim();
      if (!t) return;
      const parts = t.split(/\s*[,，\t|;]\s*/).filter((x) => x !== '');
      let name = (parts[0] || '').slice(0, 16);
      let cls = parts.slice(1).join(' ').trim().slice(0, 16);
      if (!name) return;
      if (db.students.some((s) => s.name === name && (s.cls || '') === cls)) { dup++; return; }
      addStudentObj(name, cls);
      added++;
    });
    if (!added) { toast(dup ? `이미 명단에 있는 학생만 있어요 (${dup}명 건너뜀)` : '추가할 이름이 없어요'); return; }
    persistNow();
    ta.value = '';
    ui.query = ''; if ($('searchQ')) $('searchQ').value = '';
    ui.filterClass = 'ALL';
    renderRoster();
    if (!ui.curStudentId) { ensureSelection(); updateCardPanel(); }
    toast(`👧 ${added}명 추가 완료${dup ? ` · 중복 ${dup}명 건너뜀` : ''}`);
  }

  function deleteStudent(sid) {
    const stu = db.students.find((s) => s.id === sid);
    if (!stu) return;
    if (!confirm(`'${stu.name}' 학생을 명단에서 지울까요?\n이 학생의 모든 달 기록도 함께 지워져요.`)) return;
    db.students = db.students.filter((s) => s.id !== sid);
    Object.keys(db.records).forEach((k) => { if (k.indexOf(sid + '|') === 0) delete db.records[k]; });
    ui.expanded.delete(sid);
    if (ui.curStudentId === sid) ui.curStudentId = db.students[0] ? db.students[0].id : null;
    persistNow();
    renderRoster();
    updateCardPanel();
    if (ui.curStudentId) loadEditor(ui.curStudentId, ui.month);
    toast(`🗑 ${stu.name} 학생을 지웠어요`);
  }

  function clearStudentMonth(sid) {
    const stu = db.students.find((s) => s.id === sid);
    if (!stu) return;
    const k = recKey(sid, ui.month);
    if (!db.records[k]) { toast('이 달에 비울 기록이 없어요'); return; }
    if (!confirm(`${stu.name} 학생의 ${monthLabel(ui.month)} 기록을 비울까요?`)) return;
    delete db.records[k];
    persistNow();
    renderRoster();
    if (ui.curStudentId === sid) loadEditor(sid, ui.month);
    toast(`🧽 ${stu.name} · ${monthLabel(ui.month)} 기록을 비웠어요`);
  }

  function clearMonthAll() {
    const mk = ui.month;
    const keys = Object.keys(db.records).filter((k) => k.slice(k.indexOf('|') + 1) === mk);
    if (!keys.length) { toast('이 달에 비울 기록이 없어요'); return; }
    if (!confirm(`${monthLabel(mk)} 기록 ${keys.length}건을 모두 비울까요?\n학생 명단은 그대로 남아요.`)) return;
    keys.forEach((k) => delete db.records[k]);
    persistNow();
    renderRoster();
    if (ui.curStudentId) loadEditor(ui.curStudentId, mk);
    toast(`🧽 ${monthLabel(mk)} 기록 ${keys.length}건을 비웠어요`);
  }

  function wipeSamples() {
    const sids = db.students.filter((s) => s.sample).map((s) => s.id);
    if (!sids.length) return;
    db.students = db.students.filter((s) => !s.sample);
    Object.keys(db.records).forEach((k) => {
      const sid = k.slice(0, k.indexOf('|'));
      if (sids.indexOf(sid) >= 0) delete db.records[k];
    });
    if (ui.curStudentId && sids.indexOf(ui.curStudentId) >= 0) ui.curStudentId = db.students[0] ? db.students[0].id : null;
    ui.expanded.clear();
    persistNow();
    renderRoster();
    updateCardPanel();
    if (ui.curStudentId) loadEditor(ui.curStudentId, ui.month);
    toast(`🧹 샘플 ${sids.length}명을 지웠어요`);
  }

  /* =====================================================================
     10. 카드 편집기 (Tab 2) — 입력하면 그 학생·그 달 기록에 자동 저장
     ===================================================================== */
  let editorSaveTimer = null;

  function readForm() {
    const manualDelta = $('fDelta').value.trim();
    const auto = autoDeltaFor(ui.curStudentId, ui.month, $('fAcc').value);
    const deltaStr = manualDelta !== '' ? manualDelta : (auto === null ? '' : String(auto));
    return buildG({
      name: $('fName').value, suffix: state.suffix, cls: $('fCls').value,
      monthKey: ui.month, monthLabel: monthLabel(ui.month),
      hwD: $('fHwD').value, hwT: $('fHwT').value,
      tb1: editorBookVal('fTb1', 'fTb1C'), tb2: editorBookVal('fTb2', 'fTb2C'),
      play: $('fPlay').value, acc: $('fAcc').value,
      delta: deltaStr,
      badge: $('fBadge').value, badgeSub: $('fBadgeSub').value, praise: $('fPraise').value,
    });
  }

  function srcFromRecord(stu, mk, rec) {
    const r = rec || emptyRec();
    const manual = String(r.delta == null ? '' : r.delta).trim();
    const auto = autoDeltaFor(stu.id, mk, r.acc);
    const delta = manual !== '' ? manual : (auto === null ? '' : String(auto));
    return {
      name: stu.name, suffix: stu.suffix, cls: stu.cls, monthKey: mk, monthLabel: monthLabel(mk),
      hwD: r.hwD, hwT: r.hwT, tb1: r.tb1, tb2: r.tb2, play: r.play, acc: r.acc, delta: delta,
      badge: r.badge, badgeSub: r.badgeSub, praise: r.praise,
    };
  }

  function setSaveInd(mode) {
    const el = $('saveInd');
    if (!el) return;
    if (mode === 'saving') el.textContent = '저장 중…';
    else if (mode === 'loaded') el.textContent = '✓ 불러옴';
    else el.textContent = '✓ 자동 저장됨';
  }

  function applySuffixUI() {
    document.querySelectorAll('.seg-b').forEach((b) => {
      b.classList.toggle('on', b.getAttribute('data-suffix') === state.suffix);
    });
  }

  /* ---------- 편집기 교재 드롭다운 ---------- */
  function editorBookVal(selId, cusId) {
    const s = $(selId);
    if (!s) return '';
    if (s.value === CUSTOM_BOOK) return cleanBook($(cusId) ? $(cusId).value : '');
    return cleanBook(s.value);
  }

  function setEditorBook(selId, cusId, v) {
    const s = $(selId), ci = $(cusId);
    if (!s) return;
    v = cleanBook(v);
    const isCus = !!v && !BOOK_BRAND_OF.has(v);
    s.value = isCus ? CUSTOM_BOOK : v;
    s.classList.remove('b-pamus', 'b-holic', 'b-custom');
    if (v) s.classList.add(bookCls(v));
    if (ci) { ci.hidden = !isCus; ci.value = isCus ? v : ''; }
  }

  function fillEditorBooks() {
    ['fTb1', 'fTb2'].forEach((id, i) => {
      const s = $(id);
      if (s && !s.options.length) s.innerHTML = bookOptionsHtml(true, i === 1);
    });
  }

  function renderTbPreview() {
    const box = $('tbPreview');
    if (!box) return;
    const vals = [editorBookVal('fTb1', 'fTb1C'), editorBookVal('fTb2', 'fTb2C')].filter(Boolean);
    const uniq = vals.filter((v, i) => vals.indexOf(v) === i);
    if (!uniq.length) {
      box.innerHTML = '<span class="chips-empty">교재를 고르면 카드에 이렇게 알약으로 들어가요</span>';
      return;
    }
    box.innerHTML = uniq.map((t) => `<span class="tbp ${bookCls(t)}"><i aria-hidden="true">✓</i>${esc(bookPillLabel(t))}</span>`).join('');
  }

  function onEditorBookSelect(id) {
    const s = $(id), ci = $(id + 'C');
    if (!s || !ci) return;
    if (s.value === CUSTOM_BOOK) { ci.hidden = false; ci.focus(); }
    else { ci.hidden = true; ci.value = ''; }
    s.classList.remove('b-pamus', 'b-holic', 'b-custom');
    const v = editorBookVal(id, id + 'C');
    if (v) s.classList.add(bookCls(v));
    renderTbPreview();
    onEditorInput();
  }

  function onEditorBookInput() {
    renderTbPreview();
    onEditorInput();
  }

  function updateDeltaHint() {
    const el = $('deltaHint');
    if (!el) return;
    const sid = ui.curStudentId, mk = ui.month;
    const prev = sid ? recOf(sid, shiftMonth(mk, -1)) : null;
    const pa = prev ? intOrNull(prev.acc) : null;
    const ca = intOrNull($('fAcc').value);
    const manual = $('fDelta').value.trim() !== '';
    if (pa === null) {
      el.innerHTML = '지난달 기록이 없어 자동 계산이 안 돼요 — 원하면 <b>+8</b>, <b>-5</b>처럼 <b>+</b>/<b>-</b>를 붙여 직접 적어 주세요 · 비우면 아예 나오지 않아요';
      return;
    }
    if (ca === null) {
      el.innerHTML = `지난달 평균 정답률은 <b>${pa}%</b> — 이번 달 정답률을 넣으면 <b>자동 계산</b>돼요`;
      return;
    }
    const d = clamp(ca - pa, -100, 100);
    const t = d > 0 ? `+${d}%` : `${d}%`;
    el.innerHTML = manual
      ? `지난달 ${pa}% 기준 자동 계산은 <b>${t}</b> · 지금은 직접 적은 값을 써요`
      : `지난달 <b>${pa}%</b> → 이번 달 <b>${ca}%</b> = <b>자동 ${t}</b> 적용 중`;
  }

  function updateStuBar() {
    const stu = db.students.find((s) => s.id === ui.curStudentId);
    const chip = $('stuChip');
    const bp = $('btnPrevStu'), bn = $('btnNextStu');
    if (!stu) {
      if (chip) chip.textContent = '학생 없음';
      if (bp) bp.disabled = true;
      if (bn) bn.disabled = true;
      return;
    }
    const list = navList();
    const i = list.findIndex((s) => s.id === stu.id);
    const suf = stu.id === ui.curStudentId ? state.suffix : stu.suffix;
    if (chip) chip.textContent = `${stu.name}${suf ? ' ' + suf : ''}${stu.cls ? ' · ' + stu.cls : ''}  (${i >= 0 ? i + 1 : 1}/${list.length})`;
    if (bp) bp.disabled = list.length < 2;
    if (bn) bn.disabled = list.length < 2;
    const cm = $('cardMonth');
    if (cm) cm.textContent = monthLabel(ui.month);
  }

  function updateCardPanel() {
    ensureSelection();
    const has = !!ui.curStudentId;
    const lay = $('cardLayout'), emp = $('cardEmpty');
    if (lay) lay.hidden = !has;
    if (emp) emp.hidden = has;
    updateStuBar();
  }

  function loadEditor(sid, mk) {
    const stu = db.students.find((s) => s.id === sid);
    if (!stu) return;
    ui.curStudentId = sid;
    if (mk && MONTH_RE.test(mk)) ui.month = mk;
    const rec = recOf(sid, ui.month) || emptyRec();

    $('fName').value = stu.name || '';
    $('fCls').value = stu.cls || '';
    state.suffix = stu.suffix === '' ? '' : '학생';
    applySuffixUI();

    $('fHwD').value = rec.hwD || ''; $('fHwT').value = rec.hwT || '';
    setEditorBook('fTb1', 'fTb1C', rec.tb1);
    setEditorBook('fTb2', 'fTb2C', rec.tb2);
    renderTbPreview();
    $('fPlay').value = rec.play || ''; $('fAcc').value = rec.acc || '';
    $('fDelta').value = rec.delta || '';
    $('fBadge').value = rec.badge || ''; $('fBadgeSub').value = rec.badgeSub || '';
    $('fPraise').value = rec.praise || '';

    updateDeltaHint();
    updateCalcs(readForm());
    updateStuBar();
    setSaveInd('loaded');
    scheduleRender();
  }

  function saveEditorNow() {
    const sid = ui.curStudentId;
    if (!sid) return;
    const stu = db.students.find((s) => s.id === sid);
    if (!stu) return;
    const nameVal = $('fName').value.replace(/\s+/g, ' ').trim().slice(0, 16);
    if (nameVal) stu.name = nameVal;
    stu.cls = $('fCls').value.replace(/\s+/g, ' ').trim().slice(0, 16);
    stu.suffix = state.suffix === '' ? '' : '학생';

    const rec = normRec({
      hwD: $('fHwD').value, hwT: $('fHwT').value,
      tb1: editorBookVal('fTb1', 'fTb1C'), tb2: editorBookVal('fTb2', 'fTb2C'),
      play: $('fPlay').value, acc: $('fAcc').value,
      delta: $('fDelta').value, badge: $('fBadge').value,
      badgeSub: $('fBadgeSub').value, praise: $('fPraise').value, updatedAt: Date.now(),
    });
    const k = recKey(sid, ui.month);
    if (isBlankRec(rec)) delete db.records[k];
    else db.records[k] = rec;
    persistNow();
    setSaveInd('saved');
    updateStuBar();
    const cm = $('cardMonth'); if (cm) cm.textContent = monthLabel(ui.month);
  }

  function scheduleEditorSave() {
    setSaveInd('saving');
    if (editorSaveTimer) clearTimeout(editorSaveTimer);
    editorSaveTimer = setTimeout(() => { editorSaveTimer = null; saveEditorNow(); }, 280);
  }
  function flushEditorSave() {
    if (editorSaveTimer) { clearTimeout(editorSaveTimer); editorSaveTimer = null; saveEditorNow(); }
  }

  function onEditorInput() {
    const stu = db.students.find((s) => s.id === ui.curStudentId);
    if (stu) {
      const nv = $('fName').value.replace(/\s+/g, ' ').trim().slice(0, 16);
      const cv = $('fCls').value.replace(/\s+/g, ' ').trim().slice(0, 16);
      if (nv) stu.name = nv;
      stu.cls = cv;
    }
    updateDeltaHint();
    updateCalcs(readForm());
    updateStuBar();
    scheduleRender();
    scheduleEditorSave();
  }

  function gotoCard(sid) {
    flushEditorSave();
    const stu = db.students.find((s) => s.id === sid);
    if (!stu) return;
    ui.curStudentId = sid;
    loadEditor(sid, ui.month);
    if (ui.tab !== 'card') { ui.tab = 'card'; }
    applyTabUI();
    updateCardPanel();
    scheduleRender();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function navStudent(dir) {
    const list = navList();
    if (!list.length) return;
    flushEditorSave();
    let i = list.findIndex((s) => s.id === ui.curStudentId);
    i = (i < 0 ? 0 : i + dir + list.length) % list.length;
    ui.curStudentId = list[i].id;
    loadEditor(ui.curStudentId, ui.month);
    updateCardPanel();
    scheduleRender();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function applyTabUI() {
    const t = ui.tab;
    document.body.classList.toggle('tab-roster', t === 'roster');
    document.body.classList.toggle('tab-card', t === 'card');
    $('tabRoster').classList.toggle('on', t === 'roster');
    $('tabCard').classList.toggle('on', t === 'card');
    $('tabRoster').setAttribute('aria-selected', t === 'roster' ? 'true' : 'false');
    $('tabCard').setAttribute('aria-selected', t === 'card' ? 'true' : 'false');
    $('panelRoster').hidden = t !== 'roster';
    $('panelCard').hidden = t !== 'card';
  }

  function switchTab(t) {
    if (t !== 'roster' && t !== 'card') return;
    if (t === ui.tab) { applyTabUI(); return; }
    flushEditorSave();
    ui.tab = t;
    if (t === 'roster') {
      renderRoster();
    } else {
      ensureSelection();
      updateCardPanel();
      if (ui.curStudentId) loadEditor(ui.curStudentId, ui.month);
      scheduleRender();
    }
    applyTabUI();
  }

  function setMonth(mk, opts) {
    if (!MONTH_RE.test(String(mk || ''))) { renderMonthUI(); return; }
    if (mk === ui.month) { renderMonthUI(); return; }
    flushEditorSave();
    ui.month = mk;
    renderMonthUI();
    renderRoster();
    if (ui.tab === 'card' && ui.curStudentId) { loadEditor(ui.curStudentId, ui.month); scheduleRender(); }
    if (opts && opts.toast) toast(`📅 ${monthLabel(mk)}로 이동했어요`);
  }

  function renderMonthUI() {
    const ml = $('monthLabel');
    if (ml) ml.textContent = monthLabel(ui.month);
    const fm = $('fMonth');
    if (fm) fm.value = ui.month;
    const cm = $('cardMonth');
    if (cm) cm.textContent = monthLabel(ui.month);
  }

  /* =====================================================================
     11. ZIP 일괄 저장 · JSON 백업 (외부 요청 0)
     ===================================================================== */
  let zipBusy = false;
  let zipCanvas = null;

  function nextPaint() {
    return new Promise((res) => requestAnimationFrame(() => setTimeout(res, 0)));
  }

  function setZipUI(on, done, total, name) {
    const p = $('zipProg');
    if (!p) return;
    p.hidden = !on;
    if (!on) return;
    const pct = total ? Math.round(done / total * 100) : 0;
    const fill = $('zipProgFill'); if (fill) fill.style.width = pct + '%';
    const txt = $('zipProgTxt'); if (txt) txt.textContent = total ? `${done} / ${total}${name ? ' · ' + name : ''}` : '';
  }

  async function doZip() {
    if (zipBusy) return;
    const mk = ui.month;
    const list = db.students.filter((s) => isFilled(recOf(s.id, mk)));
    if (!list.length) { toast('이 달에 저장할 카드가 없어요 — 먼저 기록을 입력해 주세요'); return; }
    zipBusy = true;
    const zipBtn = $('btnZip'); if (zipBtn) zipBtn.disabled = true;
    setZipUI(true, 0, list.length, '');
    try {
      await ensureAssets();
      if (!zipCanvas) { zipCanvas = document.createElement('canvas'); zipCanvas.width = 2160; zipCanvas.height = 2700; }
      const octx = zipCanvas.getContext('2d');
      const files = [];
      const nameCount = new Map();
      const failed = [];
      for (let i = 0; i < list.length; i++) {
        const stu = list[i];
        setZipUI(true, i, list.length, stu.name);
        await nextPaint();
        try {
          const rec = recOf(stu.id, mk);
          const G = buildG(srcFromRecord(stu, mk, rec));
          const L = computeLayout(G);
          octx.setTransform(1, 0, 0, 1, 0, 0);
          octx.clearRect(0, 0, 2160, 2700);
          octx.scale(2, 2);
          drawCard(octx, G, L, conyImg);
          const blob = await canvasToBlob(zipCanvas);
          const buf = new Uint8Array(await blob.arrayBuffer());
          let fn = buildFileName(G);
          if (nameCount.has(fn)) {
            const c = nameCount.get(fn) + 1;
            nameCount.set(fn, c);
            fn = fn.replace(/\.png$/i, `_${c}.png`);
          } else {
            nameCount.set(fn, 1);
          }
          files.push({ name: fn, data: buf });
        } catch (e) {
          failed.push(stu.name);
        }
      }
      if (!files.length) { toast('⚠️ 카드를 만들지 못했어요'); return; }
      setZipUI(true, list.length, list.length, 'ZIP 만드는 중…');
      await nextPaint();
      const zipBlob = window.ChaeumZip.buildZip(files);
      const zipName = `월간리포트_${mk}_전체.zip`;
      triggerDownload(zipBlob, zipName);
      toast(`📦 ${files.length}명 카드 ZIP 저장 완료 · ${zipName}${failed.length ? ` (${failed.length}명 실패)` : ''}`);
    } catch (e) {
      toast('⚠️ ZIP 저장에 실패했어요. 다시 시도해 주세요.');
    } finally {
      zipBusy = false;
      setZipUI(false);
      updateRosterCounts();
    }
  }

  function doExport() {
    const payload = {
      app: 'chaeum-monthly-report', v: 1,
      exportedAt: new Date().toISOString(),
      students: db.students, records: db.records,
    };
    const blob = new Blob([JSON.stringify(payload, null, 1)], { type: 'application/json' });
    const d = new Date();
    const name = `월간리포트_백업_${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}.json`;
    triggerDownload(blob, name);
    toast(`💾 백업 파일 저장 완료 · 학생 ${db.students.length}명 · 기록 ${Object.keys(db.records).length}건`);
  }

  async function onImportFile() {
    const inp = $('fileImport');
    const f = inp && inp.files && inp.files[0];
    if (inp) inp.value = '';
    if (!f) return;
    try {
      const text = await f.text();
      const data = JSON.parse(text);
      if (!data || !Array.isArray(data.students) || typeof data.records !== 'object' || data.records === null) {
        throw new Error('bad backup');
      }
      const seen = new Set();
      const students = [];
      data.students.forEach((rawS) => {
        const s = normStudent(rawS);
        if (seen.has(s.id)) s.id = genId();
        seen.add(s.id);
        if (s.name) students.push(s);
      });
      const records = {};
      Object.keys(data.records).forEach((k) => {
        const i = k.indexOf('|');
        if (i < 1) return;
        const sid = k.slice(0, i), mk = k.slice(i + 1);
        if (!seen.has(sid) || !MONTH_RE.test(mk)) return;
        const r = normRec(data.records[k]);
        if (!isBlankRec(r)) records[k] = r;
      });
      const nStu = students.length, nRec = Object.keys(records).length;
      const ok = confirm(`백업 파일의 학생 ${nStu}명 · 기록 ${nRec}건으로 지금 내용을 바꿀까요?\n(지금 기록은 백업 파일 내용으로 덮어써요)`);
      if (!ok) return;
      db = { v: 1, students: students, records: records };
      persistNow();
      ui.expanded.clear();
      ui.query = ''; if ($('searchQ')) $('searchQ').value = '';
      ui.filterClass = 'ALL';
      ensureSelection();
      renderRoster();
      updateCardPanel();
      if (ui.curStudentId) loadEditor(ui.curStudentId, ui.month);
      toast(`📂 백업 불러오기 완료 · 학생 ${nStu}명 · 기록 ${nRec}건`);
    } catch (e) {
      toast('⚠️ 백업 파일을 읽을 수 없어요 (JSON 형식 확인)');
    }
  }

  /* =====================================================================
     12. 이벤트 연결 · 초기화
     ===================================================================== */
  let toastTimer = null;
  function toast(msg) {
    const el = $('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('on'), 3400);
  }

  function wireTabsAndMonth() {
    $('tabRoster').addEventListener('click', () => switchTab('roster'));
    $('tabCard').addEventListener('click', () => switchTab('card'));
    $('btnPrevM').addEventListener('click', () => setMonth(shiftMonth(ui.month, -1)));
    $('btnNextM').addEventListener('click', () => setMonth(shiftMonth(ui.month, 1)));
    $('fMonth').addEventListener('change', () => setMonth($('fMonth').value));
  }

  function wireRoster() {
    $('btnAddStu').addEventListener('click', addSingleStudent);
    $('addName').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addSingleStudent(); } });
    $('addCls').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addSingleStudent(); } });
    $('btnBulkAdd').addEventListener('click', addBulkStudents);
    $('searchQ').addEventListener('input', () => { ui.query = $('searchQ').value; renderRoster(); });
    $('clsChips').addEventListener('click', (e) => {
      const b = e.target.closest('[data-cls]');
      if (!b) return;
      ui.filterClass = b.dataset.cls;
      renderRoster();
    });
    const list = $('rosterList');
    list.addEventListener('input', onRosterInput);
    list.addEventListener('change', onRosterInput);
    list.addEventListener('keydown', onRosterKey);
    list.addEventListener('click', onRosterClick);
    list.addEventListener('focusout', (e) => {
      const t = e.target;
      if (!t || !t.classList || !t.classList.contains('det-tb-cus')) return;
      const row = t.closest('.rrow');
      if (!row) return;
      setTimeout(() => { if (document.activeElement !== t) refreshRowBooks(row, row.dataset.id); }, 0);
    });
    $('btnZip').addEventListener('click', doZip);
    $('btnExport').addEventListener('click', doExport);
    $('btnImport').addEventListener('click', () => $('fileImport').click());
    $('fileImport').addEventListener('change', onImportFile);
    $('btnClearMonth').addEventListener('click', clearMonthAll);
    $('btnWipeSamples').addEventListener('click', wipeSamples);
  }

  function wireEditor() {
    ['fName', 'fCls', 'fHwD', 'fHwT', 'fPlay', 'fAcc', 'fDelta', 'fBadge', 'fBadgeSub', 'fPraise']
      .forEach((id) => {
        const el = $(id);
        if (!el) return;
        el.addEventListener('input', onEditorInput);
      });
    ['fHwD', 'fHwT', 'fPlay', 'fAcc'].forEach((id) => {
      const el = $(id);
      if (el) el.addEventListener('input', () => { el.value = el.value.replace(/[^\d]/g, '').slice(0, 3); });
    });
    $('fDelta').addEventListener('input', () => { $('fDelta').value = $('fDelta').value.replace(/[^\d+\-]/g, '').slice(0, 4); });

    document.querySelectorAll('.seg-b').forEach((b) => {
      b.addEventListener('click', () => { state.suffix = b.getAttribute('data-suffix'); applySuffixUI(); updateStuBar(); scheduleRender(); scheduleEditorSave(); });
    });

    ['fTb1', 'fTb2'].forEach((id) => {
      const s = $(id);
      if (!s) return;
      s.addEventListener('input', () => onEditorBookSelect(id));
      s.addEventListener('change', () => onEditorBookSelect(id));
    });
    ['fTb1C', 'fTb2C'].forEach((id) => {
      const ci = $(id);
      if (ci) ci.addEventListener('input', onEditorBookInput);
    });

    document.querySelectorAll('#badgeChips .qchip').forEach((b) => {
      b.addEventListener('click', () => {
        $('fBadge').value = b.getAttribute('data-badge');
        $('fBadgeSub').value = b.getAttribute('data-sub') || '';
        scheduleRender(); scheduleEditorSave();
      });
    });

    document.querySelectorAll('#tplChips .qchip').forEach((b) => {
      b.addEventListener('click', () => {
        $('fPraise').value = PRAISE_TPL[b.getAttribute('data-tpl')] || '';
        updateCalcs(readForm());
        scheduleRender(); scheduleEditorSave();
        $('fPraise').focus();
      });
    });

    $('btnSave').addEventListener('click', doSave);
    $('btnSaveM').addEventListener('click', doSave);
    $('btnBackRoster').addEventListener('click', () => switchTab('roster'));
    $('btnGoAdd').addEventListener('click', () => { switchTab('roster'); const el = $('addName'); if (el) { el.focus(); el.scrollIntoView({ behavior: 'smooth', block: 'center' }); } });
    $('btnPrevStu').addEventListener('click', () => navStudent(-1));
    $('btnNextStu').addEventListener('click', () => navStudent(1));

    if ($('btnShare') && navigator.canShare) {
      let can = false;
      try { can = navigator.canShare({ files: [new File(['x'], 'a.png', { type: 'image/png' })] }); } catch (e) { can = false; }
      if (can) { $('btnShare').hidden = false; $('btnShare').addEventListener('click', doShare); }
    }

    if ($('btnJump')) {
      $('btnJump').addEventListener('click', () => {
        const el = $('pvCol');
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    }

    const lb = $('lb'), big = $('cardBig');
    const openLb = () => {
      if (!assetsReady || !ui.curStudentId) return;
      const G = readForm(), L = computeLayout(G);
      const bctx = big.getContext('2d');
      bctx.setTransform(1, 0, 0, 1, 0, 0);
      bctx.clearRect(0, 0, W, H);
      drawCard(bctx, G, L, conyImg);
      lb.hidden = false;
      requestAnimationFrame(() => lb.classList.add('on'));
    };
    const closeLb = () => { lb.classList.remove('on'); setTimeout(() => { lb.hidden = true; }, 180); };
    if ($('btnZoom')) $('btnZoom').addEventListener('click', openLb);
    if ($('pvFrame')) $('pvFrame').addEventListener('click', openLb);
    if ($('lbClose')) $('lbClose').addEventListener('click', closeLb);
    if (lb) lb.addEventListener('click', (e) => { if (e.target === lb) closeLb(); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && lb && !lb.hidden) closeLb(); });
  }

  async function init() {
    ui.month = monthKeyOf(new Date());
    ui.tab = 'roster';
    cardCanvas = $('card');
    pctx = cardCanvas.getContext('2d');

    const had = loadDB();
    if (!had) { seedSamples(); persistNow(); }
    ensureSelection();

    wireTabsAndMonth();
    wireRoster();
    fillEditorBooks();
    wireEditor();

    renderMonthUI();
    applyTabUI();
    renderRoster();
    updateCardPanel();
    if (ui.curStudentId) loadEditor(ui.curStudentId, ui.month);

    try {
      await ensureAssets();
    } catch (e) { /* 이미지 실패해도 나머지는 그림 */ }
    const loading = $('pvLoading');
    if (loading) loading.classList.add('hide');
    renderNow();
    if (loading) setTimeout(() => { loading.style.display = 'none'; }, 350);
    document.body.classList.add('ready');
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  // QC · 디버그용(읽기 전용 위주): 페이지 안에서 상태를 확인할 수 있게
  window.__report = {
    renderNow: renderNow,
    readForm: readForm,
    buildG: buildG,
    computeLayout: computeLayout,
    exportBlob: async () => { const r = await renderExportCanvas(); const b = await canvasToBlob(r.oc); return { blob: b, name: r.name, size: [r.oc.width, r.oc.height] }; },
    exportStudent: async (sid, mk) => {
      await ensureAssets();
      const stu = db.students.find((s) => s.id === sid);
      const G = buildG(srcFromRecord(stu, mk || ui.month, recOf(sid, mk || ui.month)));
      const L = computeLayout(G);
      const oc = document.createElement('canvas'); oc.width = 2160; oc.height = 2700;
      const octx = oc.getContext('2d'); octx.scale(2, 2);
      drawCard(octx, G, L, conyImg);
      const blob = await canvasToBlob(oc);
      return { blob: blob, name: buildFileName(G), size: [oc.width, oc.height] };
    },
    zipList: () => db.students.filter((s) => isFilled(recOf(s.id, ui.month))).map((s) => s.name),
    db: () => JSON.parse(JSON.stringify(db)),
    ui: () => ({ tab: ui.tab, month: ui.month, cur: ui.curStudentId, filter: ui.filterClass, query: ui.query }),
    goStudent: gotoCard,
    setMonth: setMonth,
    layout: () => { const G = readForm(); return computeLayout(G); },
    _dbg: { PRESETS: PRESETS, HW_LABEL_LH: HW_LABEL_LH, HW_NUM_LH: HW_NUM_LH, layoutBooks: layoutBooks, layoutPraise: layoutPraise, computeLayout: computeLayout, BOOK_GROUPS: BOOK_GROUPS, BOOK_BRAND_OF: BOOK_BRAND_OF },
  };
})();
