/*!
 * O/X 퀴즈 서바이벌 · 직접 그린 몽글몽글 파스텔 SVG 아이콘 세트
 * ------------------------------------------------------------
 * - 기본 시스템 이모지 0개. 모든 아이콘은 이 파일의 인라인 SVG 로만 그립니다.
 * - 사용법:
 *     HTML  : <span data-icon="heart"></span>      (DOMContentLoaded 시 자동 마운트)
 *     JS    : OXIcon.svg('trophy', 28)             → SVG 문자열
 *             OXIcon.mount(container)              → 동적 렌더 후 재마운트
 */
(function (global) {
  'use strict';

  var INK = '#4a3540';
  var CORAL = '#ff6b81';
  var MINT = '#2ec4b6';
  var BUTTER = '#ffe08a';
  var PINK = '#ffc2cf';
  var SKY = '#a9d6ff';
  var LILAC = '#cdbdf7';
  var CREAM = '#fff7f2';

  function wrap(inner) {
    return '<svg class="ico" viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">' +
      '<g fill="none" stroke="' + INK + '" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round">' + inner + '</g></svg>';
  }

  var SVG = {
    /* 구름 + O / X 로고 */
    logo: wrap(
      '<path d="M14 44c-6 0-9-4-9-9 0-5 3-8 7-9 0-7 5-12 12-12 5 0 9 3 11 7 2-1 4-1 6-1 7 0 12 5 12 12v1c4 1 7 4 7 8 0 5-4 9-10 9z" fill="' + CREAM + '"/>' +
      '<circle cx="23" cy="33" r="7" fill="' + MINT + '" stroke-width="3"/>' +
      '<path d="M39 27l9 12M48 27 39 39" stroke="' + CORAL + '" stroke-width="4.4"/>' +
      '<circle cx="19" cy="17" r="3" fill="' + PINK + '"/><circle cx="49" cy="12" r="2.4" fill="' + SKY + '"/>'
    ),

    cloud: wrap(
      '<path d="M12 43c-5 0-8-4-8-8 0-4 3-7 6-8 0-6 4-10 10-10 4 0 8 2 9 6 2-1 4-1 5-1 6 0 10 4 10 10v1c4 1 6 3 6 7 0 4-3 7-8 7z" fill="#ffffff"/>' +
      '<path d="M24 35q4 3 8 0" stroke-width="2.4" stroke="#ff9fb1"/>'
    ),

    /* 생존 하트 */
    heart: wrap(
      '<path d="M32 53S10 40 10 24c0-8 6-13 12-13 5 0 8 3 10 6 2-3 5-6 10-6 6 0 12 5 12 13 0 16-22 29-22 29z" fill="' + CORAL + '"/>' +
      '<path d="M21 23q2-4 6-4" stroke="#fff" stroke-width="3"/>'
    ),

    /* 탈락 : 갈라진 하트 */
    heartBroken: wrap(
      '<path d="M32 53S10 40 10 24c0-8 6-13 12-13 4 0 7 2 9 5l-5 9 7 4-5 8 6 6" fill="#e9dde3"/>' +
      '<path d="M32 53s22-13 22-29c0-8-6-13-12-13-4 0-8 3-10 6l4 8-7 4 6 9-5 7" fill="#e9dde3"/>' +
      '<path d="M32 16l-5 9 7 4-4 9" stroke="' + CORAL + '" stroke-width="2.8"/>'
    ),

    /* 관전 : 눈 */
    eye: wrap(
      '<path d="M6 32c6-10 15-16 26-16s20 6 26 16c-6 10-15 16-26 16S12 42 6 32z" fill="' + CREAM + '"/>' +
      '<circle cx="32" cy="32" r="10" fill="' + SKY + '"/>' +
      '<circle cx="32" cy="32" r="4.6" fill="' + INK + '"/>' +
      '<circle cx="35" cy="29" r="1.8" fill="#fff" stroke="none"/>'
    ),

    /* 탈락 유령 */
    ghost: wrap(
      '<path d="M14 50V28c0-10 8-18 18-18s18 8 18 18v22l-6-5-6 5-6-5-6 5-6-5z" fill="#f2e9f0"/>' +
      '<circle cx="25" cy="30" r="2.6" fill="' + INK + '" stroke="none"/><circle cx="39" cy="30" r="2.6" fill="' + INK + '" stroke="none"/>' +
      '<path d="M28 39q4 3 8 0" stroke="' + CORAL + '" stroke-width="2.6"/>'
    ),

    trophy: wrap(
      '<path d="M20 10h24v17c0 8-5 13-12 13s-12-5-12-13z" fill="' + BUTTER + '"/>' +
      '<path d="M20 15h-7v6c0 5 3 8 8 8M44 15h7v6c0 5-3 8-8 8"/>' +
      '<path d="M32 40v10M22 52h20"/>' +
      '<path d="M32 20l2.2 4.5 5 .7-3.6 3.5.9 5L32 31.3l-4.5 2.4.9-5-3.6-3.5 5-.7z" fill="' + CORAL + '" stroke-width="2.2"/>'
    ),

    medal: wrap(
      '<path d="M22 7l6 14M42 7l-6 14" stroke="' + CORAL + '" stroke-width="4"/>' +
      '<circle cx="32" cy="38" r="16" fill="' + BUTTER + '"/>' +
      '<circle cx="32" cy="38" r="9.5" fill="' + CREAM + '"/>' +
      '<path d="M31 30c1 4 2 5 6 6-4 1-5 2-6 6-1-4-2-5-6-6 4-1 5-2 6-6z" fill="' + PINK + '" stroke-width="2.2"/>'
    ),

    crown: wrap(
      '<path d="M11 45 8 19l13 10L32 11l11 18 13-10-3 26z" fill="' + BUTTER + '"/>' +
      '<path d="M12 45h40v7H12z" fill="' + PINK + '"/>' +
      '<circle cx="32" cy="31" r="3.2" fill="' + CORAL + '"/><circle cx="19" cy="30" r="2.3" fill="' + MINT + '"/><circle cx="45" cy="30" r="2.3" fill="' + SKY + '"/>' +
      '<circle cx="8" cy="19" r="3" fill="' + LILAC + '"/><circle cx="56" cy="19" r="3" fill="' + LILAC + '"/><circle cx="32" cy="11" r="3.2" fill="' + PINK + '"/>'
    ),

    star: wrap(
      '<path d="M32 9l6.8 13.8 15.2 2.2-11 10.7 2.6 15.2L32 43.7 18.4 50.9 21 35.7 10 25l15.2-2.2z" fill="' + BUTTER + '"/>' +
      '<path d="M26 29q2.5-3 5.5-3" stroke-width="2.4"/>'
    ),

    sparkle: wrap(
      '<path d="M24 9c1.7 8.4 4.2 10.9 12.6 12.6C28.2 23.3 25.7 25.8 24 34.2 22.3 25.8 19.8 23.3 11.4 21.6 19.8 19.9 22.3 17.4 24 9z" fill="' + BUTTER + '"/>' +
      '<path d="M45 29c1 4.8 2.5 6.3 7.3 7.3-4.8 1-6.3 2.5-7.3 7.3-1-4.8-2.5-6.3-7.3-7.3 4.8-1 6.3-2.5 7.3-7.3z" fill="' + LILAC + '"/>' +
      '<path d="M44 8c.7 3.2 1.7 4.2 4.9 4.9-3.2.7-4.2 1.7-4.9 4.9-.7-3.2-1.7-4.2-4.9-4.9 3.2-.7 4.2-1.7 4.9-4.9z" fill="' + PINK + '" stroke-width="2.2"/>'
    ),

    soundOn: wrap(
      '<path d="M9 25h9l12-9v32l-12-9H9z" fill="' + SKY + '"/>' +
      '<path d="M38 24q5 8 0 16" stroke="' + MINT + '"/>' +
      '<path d="M45 17q10 15 0 30" stroke="' + MINT + '"/>'
    ),

    soundOff: wrap(
      '<path d="M9 25h9l12-9v32l-12-9H9z" fill="#e8dde3"/>' +
      '<path d="M39 24l13 16M52 24 39 40" stroke="' + CORAL + '"/>'
    ),

    music: wrap(
      '<path d="M24 46V15l26-5v29"/>' +
      '<ellipse cx="17" cy="46" rx="7" ry="5.5" fill="' + LILAC + '"/>' +
      '<ellipse cx="43" cy="40" rx="7" ry="5.5" fill="' + PINK + '"/>' +
      '<path d="M24 24l26-5" stroke-width="2.4"/>'
    ),

    timer: wrap(
      '<circle cx="32" cy="35" r="21" fill="' + SKY + '"/>' +
      '<circle cx="32" cy="35" r="15" fill="#fff"/>' +
      '<path d="M27 8h10M32 8v6"/>' +
      '<path d="M32 35V25M32 35l8 5" stroke="' + CORAL + '"/>' +
      '<path d="M49 17l4-4" stroke-width="2.4"/>'
    ),

    users: wrap(
      '<circle cx="24" cy="22" r="9" fill="' + PINK + '"/>' +
      '<path d="M8 50c1-10 7-15 16-15s15 5 16 15" fill="' + PINK + '"/>' +
      '<circle cx="45" cy="25" r="7" fill="' + SKY + '"/>' +
      '<path d="M40 39c7 0 12 3 14 11H42" fill="' + SKY + '"/>'
    ),

    link: wrap(
      '<path d="M26 38l12-12" stroke="' + MINT + '"/>' +
      '<path d="M21 43l-3 3a9 9 0 0 0 13 13l7-7a9 9 0 0 0 0-13" stroke="' + MINT + '"/>' +
      '<path d="M43 21l3-3a9 9 0 0 0-13-13l-7 7a9 9 0 0 0 0 13" stroke="' + MINT + '"/>'
    ),

    copy: wrap(
      '<rect x="10" y="22" width="30" height="30" rx="6" fill="' + CREAM + '"/>' +
      '<path d="M22 16v-2a4 4 0 0 1 4-4h22a4 4 0 0 1 4 4v26a4 4 0 0 1-4 4h-3" fill="' + CREAM + '"/>' +
      '<path d="M19 32h13M19 40h9" stroke="' + MINT + '" stroke-width="2.6"/>'
    ),

    qr: wrap(
      '<rect x="9" y="9" width="18" height="18" rx="4" fill="' + CREAM + '"/>' +
      '<rect x="37" y="9" width="18" height="18" rx="4" fill="' + CREAM + '"/>' +
      '<rect x="9" y="37" width="18" height="18" rx="4" fill="' + CREAM + '"/>' +
      '<rect x="15" y="15" width="6" height="6" fill="' + CORAL + '" stroke="none"/>' +
      '<rect x="43" y="15" width="6" height="6" fill="' + CORAL + '" stroke="none"/>' +
      '<rect x="15" y="43" width="6" height="6" fill="' + CORAL + '" stroke="none"/>' +
      '<rect x="39" y="39" width="6" height="6" fill="' + MINT + '" stroke="none"/>' +
      '<rect x="49" y="49" width="6" height="6" fill="' + MINT + '" stroke="none"/>' +
      '<path d="M49 39h6M39 49v6" stroke="' + MINT + '" stroke-width="4"/>'
    ),

    back: wrap(
      '<circle cx="32" cy="32" r="22" fill="' + LILAC + '"/>' +
      '<path d="M35 21 24 32l11 11M24 32h18" stroke="' + INK + '" stroke-width="3.6"/>'
    ),

    refresh: wrap(
      '<path d="M52 30a20 20 0 1 0 2 12" stroke="' + MINT + '"/>' +
      '<path d="M43 26l9 4 3-9" stroke="' + MINT + '"/>'
    ),

    play: wrap(
      '<circle cx="32" cy="32" r="22" fill="' + MINT + '"/>' +
      '<path d="M26 21l19 11-19 11z" fill="#fff"/>'
    ),

    flag: wrap(
      '<path d="M16 10v44" stroke="' + CORAL + '" stroke-width="4"/>' +
      '<path d="M16 14h34l-8 9 8 9H16z" fill="' + MINT + '"/>' +
      '<circle cx="16" cy="10" r="3.4" fill="' + BUTTER + '"/>'
    ),

    door: wrap(
      '<path d="M24 12h22a4 4 0 0 1 4 4v32a4 4 0 0 1-4 4H24z" fill="' + PINK + '"/>' +
      '<circle cx="42" cy="32" r="2.4" fill="' + INK + '" stroke="none"/>' +
      '<path d="M8 32h20M20 24l-8 8 8 8" stroke="' + CORAL + '"/>'
    ),

    home: wrap(
      '<path d="M10 31 32 11l22 20" stroke="' + CORAL + '"/>' +
      '<path d="M16 28v22a3 3 0 0 0 3 3h26a3 3 0 0 0 3-3V28" fill="' + CREAM + '"/>' +
      '<path d="M27 53V38h10v15" fill="' + MINT + '"/>'
    ),

    book: wrap(
      '<path d="M10 14c8-3 15-2 22 2v36c-7-4-14-5-22-2z" fill="' + SKY + '"/>' +
      '<path d="M54 14c-8-3-15-2-22 2v36c7-4 14-5 22-2z" fill="' + PINK + '"/>' +
      '<path d="M16 24q6-1 10 1M16 33q6-1 10 1M38 25q6-2 10-1M38 34q6-2 10-1" stroke-width="2.2"/>'
    ),

    bolt: wrap(
      '<path d="M36 6 14 36h14l-4 22 26-32H36z" fill="' + BUTTER + '"/>'
    ),

    check: wrap(
      '<circle cx="32" cy="32" r="22" fill="' + MINT + '"/>' +
      '<path d="M20 33l8 8 16-18" stroke="#fff" stroke-width="4.6"/>'
    ),

    cross: wrap(
      '<circle cx="32" cy="32" r="22" fill="' + CORAL + '"/>' +
      '<path d="M22 22l20 20M42 22 22 42" stroke="#fff" stroke-width="4.8"/>'
    ),

    /* 동그란 O 표시 */
    markO: wrap(
      '<circle cx="32" cy="32" r="22" fill="' + MINT + '"/>' +
      '<circle cx="32" cy="32" r="11" fill="#fff"/>'
    ),

    /* X 표시 */
    markX: wrap(
      '<circle cx="32" cy="32" r="22" fill="' + CORAL + '"/>' +
      '<path d="M21 21l22 22M43 21 21 43" stroke="#fff" stroke-width="6"/>'
    ),

    shield: wrap(
      '<path d="M32 8l20 7v16c0 13-9 21-20 25-11-4-20-12-20-25V15z" fill="' + MINT + '"/>' +
      '<path d="M22 32l7 7 13-14" stroke="#fff" stroke-width="4"/>'
    ),

    bulb: wrap(
      '<path d="M32 8c10 0 17 7 17 16 0 7-4 10-7 14-1.5 2-2 3-2 5H24c0-2-.5-3-2-5-3-4-7-7-7-14 0-9 7-16 17-16z" fill="' + BUTTER + '"/>' +
      '<path d="M25 50h14M27 56h10"/>' +
      '<path d="M27 28l5-6 5 6" stroke="#c98a00" stroke-width="2.6"/>'
    ),

    /* 반짝이는 손가락(탭) */
    tap: wrap(
      '<circle cx="32" cy="32" r="20" fill="none" stroke="' + PINK + '" stroke-width="3" stroke-dasharray="2 6"/>' +
      '<path d="M22 52V30l-5-8c-1.5-2.5 1.5-5 4-3l5 5V13a3.5 3.5 0 0 1 7 0v12l1-13a3.5 3.5 0 0 1 7 0l0 13 2-9a3.5 3.5 0 0 1 7 1l-2 16c-1 10-7 19-16 21-4 1-10 0-10 0z" fill="' + CREAM + '"/>'
    )
  };

  function svg(name, size, cls) {
    var s = SVG[name];
    if (!s) return '';
    if (size || cls) {
      return s.replace('<svg class="ico"', '<svg class="ico' + (cls ? ' ' + cls : '') + '"' + (size ? ' width="' + size + '" height="' + size + '"' : ''));
    }
    return s;
  }

  function mount(root) {
    root = root || document;
    var list = root.querySelectorAll ? root.querySelectorAll('[data-icon]') : [];
    for (var i = 0; i < list.length; i++) {
      var el = list[i];
      var name = el.getAttribute('data-icon');
      if (!name || el.getAttribute('data-icon-done') === name) continue;
      el.innerHTML = SVG[name] || '';
      el.setAttribute('data-icon-done', name);
      el.classList.add('ico-slot');
    }
  }

  global.OXIcon = { names: Object.keys(SVG), svg: svg, mount: mount };

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', function () { mount(); });
    } else {
      mount();
    }
  }
})(window);
