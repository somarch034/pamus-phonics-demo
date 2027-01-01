/*!
 * Catch Catch! (스피드 퀴즈) · 직접 그린 파스텔 SVG 아이콘 세트
 * ------------------------------------------------------------
 * - 시스템 이모지 0개. 모든 아이콘은 이 파일의 인라인 SVG 로만 그립니다.
 * - 사용법:
 *     HTML : <span data-icon="headphone"></span>   (DOMContentLoaded 시 자동 마운트)
 *     JS   : ListenIcons.svg('medal1', 28)         → SVG 문자열
 *            ListenIcons.mount(container)          → 동적 렌더 후 재마운트
 */
(function (global) {
  'use strict';

  var INK = '#3b3550';

  function wrap(inner) {
    return '<svg class="ico" viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">' +
      '<g fill="none" stroke="' + INK + '" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round">' + inner + '</g></svg>';
  }

  var SVG = {
    /* 구름 + 헤드폰 로고 */
    logo: wrap(
      '<path d="M18 44a10 10 0 0 1-1-19.9 13 13 0 0 1 24.6-3.6A9.5 9.5 0 0 1 47 44z" fill="#E9E1FF"/>' +
      '<path d="M17 42v-4a15 15 0 0 1 30 0v4" stroke="#7C6EE6"/>' +
      '<rect x="12" y="38" width="10" height="14" rx="5" fill="#7C6EE6"/>' +
      '<rect x="42" y="38" width="10" height="14" rx="5" fill="#7C6EE6"/>'
    ),

    headphone: wrap(
      '<path d="M12 36v-4a20 20 0 0 1 40 0v4" stroke="#7C6EE6" stroke-width="4"/>' +
      '<rect x="8" y="32" width="13" height="22" rx="6.5" fill="#B9A8FF"/>' +
      '<rect x="43" y="32" width="13" height="22" rx="6.5" fill="#B9A8FF"/>' +
      '<path d="M15 40v6M49 40v6" stroke="#fff" stroke-width="3"/>'
    ),

    speaker: wrap(
      '<path d="M9 24h10l13-11v38L19 40H9z" fill="#B9A8FF"/>' +
      '<path d="M40 23c4 5 4 13 0 18" stroke="#7C6EE6" stroke-width="3.6"/>' +
      '<path d="M47 15c8 10 8 24 0 34" stroke="#7C6EE6" stroke-width="3.6"/>' +
      '<circle cx="16" cy="32" r="3" fill="#fff" stroke="none"/>'
    ),

    wave: wrap(
      '<path d="M12 24c5-6 5 22 10 16" stroke="#7C6EE6" stroke-width="3.6"/>' +
      '<path d="M24 18c7-8 7 36 0 28" stroke="#7C6EE6" stroke-width="3.6"/>' +
      '<path d="M37 14c9-8 9 44 0 36" stroke="#B9A8FF" stroke-width="3.6"/>' +
      '<path d="M50 20c6-5 6 29 0 24" stroke="#B9A8FF" stroke-width="3.6"/>'
    ),

    ear: wrap(
      '<path d="M22 50c0-8 8-10 8-18a10 10 0 1 1 20 0c0 9-9 11-9 19 0 4-3 6-6 6-5 0-9-3-10-8" fill="#E9E1FF"/>' +
      '<path d="M33 32a6 6 0 0 1 11 1c0 5-5 6-5 11" stroke="#7C6EE6"/>' +
      '<circle cx="40" cy="30" r="2.4" fill="#7C6EE6" stroke="none"/>'
    ),

    cloud: wrap(
      '<path d="M17 46a11 11 0 0 1-1-21.9 14 14 0 0 1 26.5-3.9A10.5 10.5 0 0 1 47 46z" fill="#E9E1FF"/>' +
      '<path d="M24 38q4-3 8 0t8 0" stroke="#B9A8FF" stroke-width="2.6"/>'
    ),

    star: wrap(
      '<path d="M32 9l7 14.4 15.8 2.2-11.5 11.1 2.8 15.8L32 45.2 17.9 52.5l2.8-15.8L9.2 25.6 25 23.4z" fill="#FFE08A"/>' +
      '<path d="M26 31q2.5-3.5 6-3.5" stroke-width="2.4"/>'
    ),

    sparkle: wrap(
      '<path d="M25 10c1.7 8.4 4.2 10.9 12.6 12.6C29.2 24.3 26.7 26.8 25 35.2 23.3 26.8 20.8 24.3 12.4 22.6 20.8 20.9 23.3 18.4 25 10z" fill="#FFE08A"/>' +
      '<path d="M47 28c1.1 5 2.6 6.5 7.6 7.6-5 1.1-6.5 2.6-7.6 7.6-1.1-5-2.6-6.5-7.6-7.6 5-1.1 6.5-2.6 7.6-7.6z" fill="#B9A8FF"/>' +
      '<path d="M44 8c.6 3.2 1.6 4.2 4.8 4.8-3.2.6-4.2 1.6-4.8 4.8-.6-3.2-1.6-4.2-4.8-4.8 3.2-.6 4.2-1.6 4.8-4.8z" fill="#FFB3C7" stroke-width="2.4"/>'
    ),

    medal: wrap(
      '<path d="M21 8l7 15M43 8l-7 15" stroke="#FFB3C7" stroke-width="4.4"/>' +
      '<circle cx="32" cy="39" r="16" fill="#B9A8FF"/>' +
      '<circle cx="32" cy="39" r="10" fill="#fff"/>' +
      '<path d="M32 32l2.2 4.6 5 .7-3.6 3.5.9 5-4.5-2.4-4.5 2.4.9-5-3.6-3.5 5-.7z" fill="#FFE08A" stroke-width="2.4"/>'
    ),

    medal1: wrap(
      '<path d="M20 7l8 14M44 7l-8 14" stroke="#FF9BB8" stroke-width="4.4"/>' +
      '<circle cx="32" cy="40" r="17" fill="#FFD86B"/>' +
      '<circle cx="32" cy="40" r="11.5" fill="#FFF6DB"/>' +
      '<path d="M32 33.5l2.4 5 5.4.8-3.9 3.8 1 5.4-4.9-2.6-4.9 2.6 1-5.4-3.9-3.8 5.4-.8z" fill="#FFB3C7" stroke-width="2.4"/>'
    ),

    medal2: wrap(
      '<path d="M20 7l8 14M44 7l-8 14" stroke="#9ED0FF" stroke-width="4.4"/>' +
      '<circle cx="32" cy="40" r="17" fill="#CFE3FF"/>' +
      '<circle cx="32" cy="40" r="11.5" fill="#F5FAFF"/>' +
      '<path d="M27 34h10M32 34v13M27 47h10" stroke="#5A7FC4" stroke-width="3.2"/>'
    ),

    medal3: wrap(
      '<path d="M20 7l8 14M44 7l-8 14" stroke="#FFB98A" stroke-width="4.4"/>' +
      '<circle cx="32" cy="40" r="17" fill="#FFC9A3"/>' +
      '<circle cx="32" cy="40" r="11.5" fill="#FFF3E8"/>' +
      '<path d="M26 35q4-3 6 0t6 0M28 42h8M28 47h8" stroke="#C96A2E" stroke-width="3"/>'
    ),

    trophy: wrap(
      '<path d="M19 11h26v17c0 8.5-5.5 14-13 14s-13-5.5-13-14z" fill="#FFD86B"/>' +
      '<path d="M19 15h-8v6c0 6 3.5 9 9 9M45 15h8v6c0 6-3.5 9-9 9"/>' +
      '<path d="M32 42v9M21 54h22" stroke-width="3.4"/>' +
      '<path d="M32 21l2.3 4.7 5.2.7-3.8 3.7.9 5.2-4.6-2.5-4.6 2.5.9-5.2-3.8-3.7 5.2-.7z" fill="#FFB3C7" stroke-width="2.2"/>' +
      '<circle cx="19" cy="11" r="3" fill="#B9A8FF"/><circle cx="45" cy="11" r="3" fill="#B9A8FF"/>'
    ),

    crown: wrap(
      '<path d="M11 46L7 20l14 10L32 11l11 19 14-10-4 26z" fill="#FFD86B"/>' +
      '<path d="M11 46h42v7H11z" fill="#B9A8FF"/>' +
      '<circle cx="32" cy="32" r="3.4" fill="#FF9BB8"/><circle cx="18" cy="30" r="2.4" fill="#7C6EE6"/><circle cx="46" cy="30" r="2.4" fill="#5FC7A4"/>' +
      '<circle cx="7" cy="20" r="3" fill="#B9A8FF"/><circle cx="57" cy="20" r="3" fill="#B9A8FF"/><circle cx="32" cy="11" r="3.2" fill="#FF9BB8"/>'
    ),

    soundOn: wrap(
      '<path d="M9 25h9l12-9v32l-12-9H9z" fill="#B9A8FF"/>' +
      '<path d="M38 24q5 8 0 16" stroke="#7C6EE6"/>' +
      '<path d="M45 17q10 15 0 30" stroke="#7C6EE6"/>'
    ),

    soundOff: wrap(
      '<path d="M9 25h9l12-9v32l-12-9H9z" fill="#DDD6F3"/>' +
      '<path d="M39 25l13 14M52 25L39 39" stroke="#E07A9B"/>'
    ),

    lock: wrap(
      '<rect x="13" y="28" width="38" height="26" rx="7" fill="#FFE08A"/>' +
      '<path d="M21 28v-7a11 11 0 0 1 22 0v7" stroke="#C99A1C"/>' +
      '<circle cx="32" cy="40" r="4" fill="#3b3550"/><path d="M32 43v5" stroke-width="4"/>'
    ),

    check: wrap(
      '<circle cx="32" cy="32" r="22" fill="#A8E6CF"/>' +
      '<path d="M20 33l8 8 16-18" stroke="#1f8a63" stroke-width="4.4"/>'
    ),

    cross: wrap(
      '<circle cx="32" cy="32" r="22" fill="#FFC9D6"/>' +
      '<path d="M23 23l18 18M41 23 23 41" stroke="#c94a6a" stroke-width="4.4"/>'
    ),

    timer: wrap(
      '<circle cx="32" cy="35" r="21" fill="#B9A8FF"/>' +
      '<circle cx="32" cy="35" r="15" fill="#fff"/>' +
      '<path d="M27 8h10M32 8v6" />' +
      '<path d="M32 35V25M32 35l8 5" stroke="#7C6EE6"/>' +
      '<path d="M49 17l4-4" stroke-width="2.4"/>'
    ),

    users: wrap(
      '<circle cx="24" cy="22" r="9" fill="#FFB3C7"/>' +
      '<path d="M8 50c1-10 7-15 16-15s15 5 16 15" fill="#FFB3C7"/>' +
      '<circle cx="45" cy="25" r="7" fill="#B9A8FF"/>' +
      '<path d="M40 39c7 0 12 3 14 11H42" fill="#B9A8FF"/>'
    ),

    door: wrap(
      '<path d="M24 12h22a4 4 0 0 1 4 4v32a4 4 0 0 1-4 4H24z" fill="#FFC9A3"/>' +
      '<circle cx="42" cy="32" r="2.2" fill="#3b3550" stroke="none"/>' +
      '<path d="M8 32h20M20 24l-8 8 8 8" stroke="#E08A4B"/>'
    ),

    refresh: wrap(
      '<path d="M52 30a20 20 0 1 0 2 12" stroke="#5FC7A4"/>' +
      '<path d="M43 26l9 4 3-9" stroke="#5FC7A4"/>'
    ),

    shuffle: wrap(
      '<path d="M8 20h10l22 24h16" stroke="#7C6EE6"/>' +
      '<path d="M8 44h10l8-9" stroke="#7C6EE6"/>' +
      '<path d="M44 32l12 12M44 44l12-12" stroke="#7C6EE6"/>' +
      '<path d="M48 16l8 4-8 4" stroke="#B9A8FF"/>'
    ),

    copy: wrap(
      '<rect x="10" y="22" width="30" height="30" rx="6" fill="#E9E1FF"/>' +
      '<path d="M22 16v-2a4 4 0 0 1 4-4h22a4 4 0 0 1 4 4v26a4 4 0 0 1-4 4h-3" fill="#E9E1FF"/>' +
      '<path d="M19 32h13M19 40h9" stroke="#7C6EE6" stroke-width="2.6"/>'
    ),

    link: wrap(
      '<path d="M36 28l-8 8" stroke="#7C6EE6"/>' +
      '<path d="M27 41l-5 5a9 9 0 0 1-13-13l7-7a9 9 0 0 1 13 0" stroke="#7C6EE6"/>' +
      '<path d="M37 23l7-7a9 9 0 0 1 13 13l-5 5a9 9 0 0 1-13 0" stroke="#7C6EE6"/>'
    ),

    qr: wrap(
      '<rect x="10" y="10" width="18" height="18" rx="3" fill="#B9A8FF"/>' +
      '<rect x="36" y="10" width="18" height="18" rx="3" fill="#E9E1FF"/>' +
      '<rect x="10" y="36" width="18" height="18" rx="3" fill="#E9E1FF"/>' +
      '<rect x="16" y="16" width="6" height="6" fill="#3b3550" stroke="none"/>' +
      '<rect x="42" y="16" width="6" height="6" fill="#3b3550" stroke="none"/>' +
      '<rect x="16" y="42" width="6" height="6" fill="#3b3550" stroke="none"/>' +
      '<rect x="36" y="36" width="7" height="7" rx="1.5" fill="#7C6EE6"/>' +
      '<rect x="46" y="46" width="8" height="8" rx="1.5" fill="#7C6EE6"/>'
    ),

    play: wrap(
      '<circle cx="32" cy="32" r="22" fill="#A8E6CF"/>' +
      '<path d="M26 21l19 11-19 11z" fill="#fff"/>'
    ),

    back: wrap(
      '<circle cx="32" cy="32" r="22" fill="#B9A8FF"/>' +
      '<path d="M35 21 24 32l11 11M24 32h18" stroke="#4b3fb0" stroke-width="3.6"/>'
    ),

    bulb: wrap(
      '<path d="M32 8c10 0 17 7 17 16 0 7-4 10-7 14-1.5 2-2 3-2 5H24c0-2-.5-3-2-5-3-4-7-7-7-14 0-9 7-16 17-16z" fill="#FFE08A"/>' +
      '<path d="M25 50h14M27 56h10" />' +
      '<path d="M27 28l5-6 5 6" stroke="#C99A1C" stroke-width="2.6"/>'
    ),

    music: wrap(
      '<path d="M24 46V16l26-5v29" />' +
      '<ellipse cx="17" cy="46" rx="7" ry="5.5" fill="#B9A8FF"/>' +
      '<ellipse cx="43" cy="40" rx="7" ry="5.5" fill="#FFB3C7"/>' +
      '<path d="M24 24l26-5" stroke-width="2.4"/>'
    ),

    flag: wrap(
      '<path d="M16 10v44" stroke="#E08A4B" stroke-width="4"/>' +
      '<path d="M16 14h34l-8 9 8 9H16z" fill="#A8E6CF"/>' +
      '<circle cx="16" cy="10" r="3.4" fill="#FFE08A"/>'
    ),

    home: wrap(
      '<path d="M10 32L32 12l22 20" stroke="#7C6EE6" stroke-width="3.6"/>' +
      '<path d="M17 30v22h30V30" fill="#E9E1FF"/>' +
      '<path d="M27 52V38h10v14" fill="#B9A8FF"/>'
    ),

    eye: wrap(
      '<path d="M6 32c6-10 15-16 26-16s20 6 26 16c-6 10-15 16-26 16S12 42 6 32z" fill="#fff"/>' +
      '<circle cx="32" cy="32" r="10" fill="#B9A8FF"/>' +
      '<circle cx="32" cy="32" r="4.4" fill="#3b3550"/>' +
      '<circle cx="35" cy="29" r="1.8" fill="#fff" stroke="none"/>'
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

  global.ListenIcons = { names: Object.keys(SVG), svg: svg, mount: mount };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { mount(); });
  } else {
    mount();
  }
})(window);
