/*!
 * 단어 퍼즐 조립 (Word Puzzle) · 직접 그린 파스텔 SVG 아이콘 세트
 * ------------------------------------------------------------
 * - 기본 시스템 이모지 0개. 모든 아이콘은 이 파일의 인라인 SVG 로만 그립니다.
 * - 사용법:
 *     HTML  : <span data-icon="puzzle"></span>   (DOMContentLoaded 시 자동 마운트)
 *     JS    : ChaeumPuzzleIcons.svg('trophy', 28)   → SVG 문자열
 *             ChaeumPuzzleIcons.mount(container)    → 동적 렌더 후 재마운트
 */
(function (global) {
  'use strict';

  var INK = '#4a3b2a';

  function wrap(inner) {
    return '<svg class="ico" viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">' +
      '<g fill="none" stroke="' + INK + '" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round">' + inner + '</g></svg>';
  }

  var SVG = {
    /* 퍼즐 조각 두 개 로고 */
    logo: wrap(
      '<path d="M9 14h18v9a4.5 4.5 0 1 0 9 0v-9h4v16h-8a4.5 4.5 0 1 1 0 9h8v13H25v-8a4.5 4.5 0 1 0-9 0v8H9z" fill="#FFD58A"/>' +
      '<path d="M46 22h6v8h5a3.6 3.6 0 1 1 0 7.2h-5v6h8V50H42v-6.8h-5a3.6 3.6 0 1 1 0-7.2h5v-8h4z" fill="#FFB067"/>' +
      '<circle cx="50" cy="39" r="2.4" fill="#fffdf8" stroke-width="2"/>'
    ),

    puzzle: wrap(
      '<path d="M8 16h14v7a4 4 0 1 0 8 0v-7h14v12h7a4 4 0 1 1 0 8h-7v12H30v-7a4 4 0 1 0-8 0v7H8V36h7a4 4 0 1 0 0-8H8z" fill="#FFD58A"/>' +
      '<path d="M14 22h6M36 22h6" stroke="#E09A4B" stroke-width="2.4"/>'
    ),

    puzzleDone: wrap(
      '<path d="M8 16h14v7a4 4 0 1 0 8 0v-7h14v12h7a4 4 0 1 1 0 8h-7v12H30v-7a4 4 0 1 0-8 0v7H8V36h7a4 4 0 1 0 0-8H8z" fill="#FFE3A6"/>' +
      '<path d="M20 32l7 7 15-16" stroke="#C2721A" stroke-width="4.4"/>'
    ),

    crown: wrap(
      '<path d="M12 46 8 20l14 10L32 12l10 18 14-10-4 26z" fill="#FFD98A"/>' +
      '<path d="M12 46h40v6H12z" fill="#FFB067"/>' +
      '<circle cx="32" cy="32" r="3.4" fill="#F59E0B"/><circle cx="18" cy="30" r="2.4" fill="#7FB2F0"/><circle cx="46" cy="30" r="2.4" fill="#6FC9A8"/>' +
      '<circle cx="8" cy="20" r="3" fill="#FFC9A3"/><circle cx="56" cy="20" r="3" fill="#FFC9A3"/><circle cx="32" cy="12" r="3.2" fill="#FFB067"/>'
    ),

    star: wrap(
      '<path d="M32 10l6.6 13.6 15 2.1-10.8 10.6 2.6 15L32 44.2 18.6 51.3l2.6-15L10.4 25.7l15-2.1z" fill="#FFE08A"/>'
    ),

    sparkle: wrap(
      '<path d="M26 10c1.6 8 4 10.4 12 12-8 1.6-10.4 4-12 12-1.6-8-4-10.4-12-12 8-1.6 10.4-4 12-12z" fill="#FFD98A"/>' +
      '<path d="M46 30c1 4.6 2.4 6 7 7-4.6 1-6 2.4-7 7-1-4.6-2.4-6-7-7 4.6-1 6-2.4 7-7z" fill="#FFC9A3"/>' +
      '<path d="M44 10c.6 3 1.6 4 4.6 4.6-3 .6-4 1.6-4.6 4.6-.6-3-1.6-4-4.6-4.6 3-.6 4-1.6 4.6-4.6z" fill="#FFB067" stroke-width="2.4"/>'
    ),

    cloud: wrap(
      '<path d="M18 46h28a10 10 0 0 0 1-19.9A14 14 0 0 0 20.4 22 12 12 0 0 0 18 46z" fill="#FFF6E0"/>'
    ),

    soundOn: wrap(
      '<path d="M10 25h9l12-9v32l-12-9h-9z" fill="#FFD58A"/>' +
      '<path d="M39 24q5 8 0 16" stroke="#E08A1E"/>' +
      '<path d="M46 17q10 15 0 30" stroke="#E08A1E"/>'
    ),

    soundOff: wrap(
      '<path d="M10 25h9l12-9v32l-12-9h-9z" fill="#efe5d2"/>' +
      '<path d="M40 25l12 14M52 25 40 39" stroke="#E4645E"/>'
    ),

    timer: wrap(
      '<circle cx="32" cy="35" r="21" fill="#FFD58A"/>' +
      '<circle cx="32" cy="35" r="15" fill="#fffdf8"/>' +
      '<path d="M27 8h10M32 8v6" />' +
      '<path d="M32 35V25M32 35l8 5" stroke="#E08A1E"/>' +
      '<path d="M49 17l4-4" stroke-width="2.4"/>'
    ),

    /* 지우기(한 글자 지움) */
    backspace: wrap(
      '<path d="M22 14h32a4 4 0 0 1 4 4v28a4 4 0 0 1-4 4H22L8 32z" fill="#FFC9A3"/>' +
      '<path d="M30 24l14 16M44 24 30 40" stroke="#C2721A" stroke-width="4"/>'
    ),

    /* 전체 지우기 : 빗자루 */
    clear: wrap(
      '<path d="M46 10 30 36" stroke="#E08A1E"/>' +
      '<g transform="rotate(28 28 42)">' +
      '<path d="M22 36h14l3 16H19z" fill="#FFE08A"/>' +
      '<path d="M25 42v10M30 42v10" stroke-width="2.2"/>' +
      '</g>' +
      '<path d="M44 40c2 0 3 1.5 3 3.2 0 2.2-1.6 3.3-3 5-1.4-1.7-3-2.8-3-5 0-1.7 1-3.2 3-3.2z" fill="#CFE4FF" stroke-width="2.4"/>'
    ),

    check: wrap(
      '<circle cx="32" cy="32" r="22" fill="#BDEBD2"/>' +
      '<path d="M20 33l8 8 16-18" stroke="#1f8a63" stroke-width="4.4"/>'
    ),

    cross: wrap(
      '<circle cx="32" cy="32" r="22" fill="#FFC9C9"/>' +
      '<path d="M23 23l18 18M41 23 23 41" stroke="#c94a4a" stroke-width="4.4"/>'
    ),

    trophy: wrap(
      '<path d="M20 12h24v16c0 8-5 13-12 13s-12-5-12-13z" fill="#FFD98A"/>' +
      '<path d="M20 16h-7v6c0 5 3 8 8 8M44 16h7v6c0 5-3 8-8 8"/>' +
      '<path d="M32 41v9M22 52h20" />' +
      '<path d="M32 22l2 4.4 4.8.6-3.4 3.3.8 4.7L32 32.8 27.8 35l.8-4.7-3.4-3.3 4.8-.6z" fill="#FFB067" stroke-width="2.4"/>'
    ),

    medal: wrap(
      '<path d="M22 8l6 14M42 8l-6 14" stroke="#FFB067" stroke-width="4"/>' +
      '<circle cx="32" cy="38" r="16" fill="#FFD98A"/>' +
      '<circle cx="32" cy="38" r="9" fill="#fffdf8"/>' +
      '<path d="M31 30c1 4 2 5 6 6-4 1-5 2-6 6-1-4-2-5-6-6 4-1 5-2 6-6z" fill="#FF9E5E" stroke-width="2.2"/>'
    ),

    medalSilver: wrap(
      '<path d="M22 8l6 14M42 8l-6 14" stroke="#BFD3E8" stroke-width="4"/>' +
      '<circle cx="32" cy="38" r="16" fill="#DDE6F0"/>' +
      '<circle cx="32" cy="38" r="9" fill="#fffdf8"/>' +
      '<path d="M32 31l2 4 4.4.6-3.2 3 .8 4.4L32 40.8 28 43l.8-4.4-3.2-3 4.4-.6z" fill="#9FB6CF" stroke-width="2.2"/>'
    ),

    medalBronze: wrap(
      '<path d="M22 8l6 14M42 8l-6 14" stroke="#E0B38A" stroke-width="4"/>' +
      '<circle cx="32" cy="38" r="16" fill="#F4C9A3"/>' +
      '<circle cx="32" cy="38" r="9" fill="#fffdf8"/>' +
      '<path d="M32 31l2 4 4.4.6-3.2 3 .8 4.4L32 40.8 28 43l.8-4.4-3.2-3 4.4-.6z" fill="#C98A56" stroke-width="2.2"/>'
    ),

    play: wrap(
      '<circle cx="32" cy="32" r="22" fill="#BDEBD2"/>' +
      '<path d="M26 21l19 11-19 11z" fill="#fffdf8"/>'
    ),

    pause: wrap(
      '<circle cx="32" cy="32" r="22" fill="#FFD58A"/>' +
      '<path d="M25 21v22M39 21v22" stroke="#C2721A" stroke-width="6"/>'
    ),

    refresh: wrap(
      '<path d="M52 30a20 20 0 1 0 2 12" stroke="#2ea97c"/>' +
      '<path d="M43 26l9 4 3-9" stroke="#2ea97c"/>'
    ),

    back: wrap(
      '<circle cx="32" cy="32" r="22" fill="#FFD58A"/>' +
      '<path d="M35 21 24 32l11 11M24 32h18" stroke="#C2721A" stroke-width="3.6"/>'
    ),

    door: wrap(
      '<path d="M24 12h22a4 4 0 0 1 4 4v32a4 4 0 0 1-4 4H24z" fill="#FFC9A3"/>' +
      '<path d="M42 34a2 2 0 1 0 0-4 2 2 0 0 0 0 4z" fill="#4a3b2a"/>' +
      '<path d="M8 32h20M20 24l-8 8 8 8" stroke="#E08A1E"/>'
    ),

    users: wrap(
      '<circle cx="24" cy="22" r="9" fill="#FFC9A3"/>' +
      '<path d="M8 50c1-10 7-15 16-15s15 5 16 15" fill="#FFC9A3"/>' +
      '<circle cx="45" cy="25" r="7" fill="#FFD58A"/>' +
      '<path d="M40 39c7 0 12 3 14 11h-12" fill="#FFD58A"/>'
    ),

    flag: wrap(
      '<path d="M16 10v44" stroke="#E08A1E" stroke-width="4"/>' +
      '<path d="M16 14h34l-8 9 8 9H16z" fill="#BDEBD2"/>' +
      '<circle cx="16" cy="10" r="3.4" fill="#FFD58A"/>'
    ),

    music: wrap(
      '<path d="M24 46V16l26-5v29" />' +
      '<ellipse cx="17" cy="46" rx="7" ry="5.5" fill="#FFC9A3"/>' +
      '<ellipse cx="43" cy="40" rx="7" ry="5.5" fill="#FFD58A"/>' +
      '<path d="M24 24l26-5" stroke-width="2.4"/>'
    ),

    lock: wrap(
      '<rect x="13" y="28" width="38" height="26" rx="6" fill="#FFD58A"/>' +
      '<path d="M21 28v-7a11 11 0 0 1 22 0v7" stroke="#E08A1E"/>' +
      '<circle cx="32" cy="40" r="4" fill="#4a3b2a"/><path d="M32 43v5" stroke-width="4"/>'
    ),

    eye: wrap(
      '<path d="M6 32c6-10 15-16 26-16s20 6 26 16c-6 10-15 16-26 16S12 42 6 32z" fill="#fffdf8"/>' +
      '<circle cx="32" cy="32" r="10" fill="#FFD58A"/>' +
      '<circle cx="32" cy="32" r="4.4" fill="#4a3b2a"/>' +
      '<circle cx="35" cy="29" r="1.8" fill="#fffdf8" stroke="none"/>'
    ),

    bulb: wrap(
      '<path d="M32 8c10 0 17 7 17 16 0 7-4 10-7 14-1.5 2-2 3-2 5H24c0-2-.5-3-2-5-3-4-7-7-7-14 0-9 7-16 17-16z" fill="#FFE08A"/>' +
      '<path d="M25 50h14M27 56h10" />' +
      '<path d="M27 28l5-6 5 6" stroke="#E08A1E" stroke-width="2.6"/>'
    ),

    copy: wrap(
      '<rect x="10" y="22" width="30" height="30" rx="6" fill="#FFEFCE"/>' +
      '<path d="M22 16v-2a4 4 0 0 1 4-4h22a4 4 0 0 1 4 4v26a4 4 0 0 1-4 4h-3" fill="#FFEFCE"/>' +
      '<path d="M19 32h13M19 40h9" stroke="#E08A1E" stroke-width="2.6"/>'
    ),

    link: wrap(
      '<path d="M26 38l12-12" stroke="#E08A1E"/>' +
      '<path d="M21 43l-3 3a9 9 0 0 0 13 13l7-7a9 9 0 0 0 0-13" stroke="#E08A1E"/>' +
      '<path d="M43 21l3-3a9 9 0 0 0-13-13l-7 7a9 9 0 0 0 0 13" stroke="#E08A1E"/>'
    ),

    /* 보기 타일 모드 */
    tiles: wrap(
      '<rect x="8" y="10" width="21" height="21" rx="5" fill="#FFD58A"/>' +
      '<rect x="35" y="10" width="21" height="21" rx="5" fill="#FFC9A3"/>' +
      '<rect x="8" y="35" width="21" height="21" rx="5" fill="#FFC9A3"/>' +
      '<rect x="35" y="35" width="21" height="21" rx="5" fill="#FFD58A"/>' +
      '<path d="M15 20h7M42 45h7" stroke-width="2.6"/>'
    ),

    /* A~Z 패드 모드 */
    alphabet: wrap(
      '<rect x="6" y="14" width="52" height="36" rx="7" fill="#FFE7B8"/>' +
      '<path d="M14 24h4M24 24h4M34 24h4M44 24h4M14 34h4M24 34h4M34 34h4M44 34h4M22 44h20" stroke-width="2.6" stroke-linecap="round"/>'
    ),

    /* 연결이 끊겨 다시 연결 중 */
    wifiOff: wrap(
      '<path d="M10 24c12-10 32-10 44 0" stroke="#E4645E" stroke-width="3"/>' +
      '<path d="M18 34c8-6.5 20-6.5 28 0" stroke="#E4645E" stroke-width="3"/>' +
      '<circle cx="32" cy="46" r="3.4" fill="#E4645E"/>' +
      '<path d="M12 12l40 40" stroke="#E4645E" stroke-width="3.4"/>'
    ),

    /* 퍼즐 QR 코드 */
    qr: wrap(
      '<rect x="8" y="8" width="18" height="18" rx="3" fill="#FFD58A"/>' +
      '<rect x="38" y="8" width="18" height="18" rx="3" fill="#FFD58A"/>' +
      '<rect x="8" y="38" width="18" height="18" rx="3" fill="#FFD58A"/>' +
      '<rect x="30" y="30" width="9" height="9" rx="2" fill="#FFB067"/>' +
      '<rect x="44" y="32" width="6" height="6" rx="1.5" fill="#FFB067"/>' +
      '<rect x="32" y="44" width="8" height="6" rx="1.5" fill="#FFB067"/>' +
      '<rect x="44" y="46" width="8" height="8" rx="1.5" fill="#FFB067"/>' +
      '<rect x="14" y="14" width="6" height="6" fill="' + INK + '" stroke="none"/>' +
      '<rect x="44" y="14" width="6" height="6" fill="' + INK + '" stroke="none"/>' +
      '<rect x="14" y="44" width="6" height="6" fill="' + INK + '" stroke="none"/>'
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

  global.ChaeumPuzzleIcons = { names: Object.keys(SVG), svg: svg, mount: mount };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { mount(); });
  } else {
    mount();
  }
})(window);
